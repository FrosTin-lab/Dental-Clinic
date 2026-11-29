import bcrypt from 'bcryptjs';
import { config } from '../src/config.js';
import { clearAllData, getDb } from '../src/db.js';
import { nextCode } from '../src/lib/codes.js';
import { notify } from '../src/lib/notify.js';
import { addDays, eachSlot, nowHm, todayStr, toHm, toMin, weekdayOf } from '../src/domain/time.js';
import { generateShifts } from '../src/domain/schedule.js';

const PASSWORD = '123456';

function mulberry32(seed) {
  let a = seed;
  return function random() {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = mulberry32(20261116);
const pick = (list) => list[Math.floor(random() * list.length)];
const rnd = (min, max) => min + Math.floor(random() * (max - min + 1));
const iso = () => new Date().toISOString();

function insert(db, table, data) {
  const keys = Object.keys(data);
  const sql = `INSERT INTO ${table} (${keys.map((k) => `"${k}"`).join(',')}) VALUES (${keys.map(() => '?').join(',')})`;
  return Number(db.prepare(sql).run(...keys.map((k) => data[k])).lastInsertRowid);
}

function update(db, table, id, data) {
  const keys = Object.keys(data);
  const sql = `UPDATE ${table} SET ${keys.map((k) => `"${k}" = ?`).join(',')} WHERE id = ?`;
  db.prepare(sql).run(...keys.map((k) => data[k]), id);
}

const SERVICES = [
  ['EXAM', '初诊检查', '检查', 5000, '次', 20, 0],
  ['XRAY', '口腔全景片', '检查', 12000, '次', 15, 0],
  ['CBCT', '口腔 CBCT', '检查', 38000, '次', 20, 0],
  ['CLEAN', '超声波洁牙', '洁牙', 19800, '次', 40, 0],
  ['SAND', '喷砂抛光', '洁牙', 12000, '次', 30, 0],
  ['RESIN1', '树脂充填（单面）', '补牙', 38000, '颗', 40, 0],
  ['RESIN2', '树脂充填（多面）', '补牙', 58000, '颗', 50, 0],
  ['GI', '玻璃离子充填', '补牙', 28000, '颗', 40, 0],
  ['RCT-F', '根管治疗（前牙）', '牙体牙髓', 120000, '颗', 60, 1],
  ['RCT-M', '根管治疗（后牙）', '牙体牙髓', 180000, '颗', 80, 1],
  ['RCT-R', '根管再治疗', '牙体牙髓', 260000, '颗', 90, 1],
  ['MIRC', '显微根管治疗', '牙体牙髓', 320000, '颗', 120, 1],
  ['POST', '桩核冠修复', '修复', 180000, '颗', 60, 1],
  ['ZIR', '全瓷冠修复', '修复', 280000, '颗', 60, 0],
  ['PFM', '烤瓷冠修复', '修复', 150000, '颗', 60, 0],
  ['INLAY', '嵌体修复', '修复', 220000, '颗', 60, 0],
  ['ORTHO-EX', '正畸初诊设计', '正畸', 30000, '次', 40, 0],
  ['ORTHO-M', '金属自锁托槽矫正', '正畸', 1280000, '例', 60, 1],
  ['ORTHO-I', '隐形矫正', '正畸', 2680000, '例', 60, 1],
  ['RETAINER', '正畸保持器', '正畸', 80000, '副', 30, 0],
  ['IMPLANT-C', '种植咨询设计', '种植', 10000, '次', 30, 0],
  ['IMPLANT', '种植体植入（单颗）', '种植', 980000, '颗', 90, 1],
  ['IMPLANT-CR', '种植修复冠', '种植', 380000, '颗', 60, 1],
  ['SINUS', '上颌窦提升术', '种植', 450000, '次', 90, 1],
  ['EXT-S', '简单拔牙', '外科', 28000, '颗', 30, 0],
  ['EXT-C', '复杂拔牙', '外科', 68000, '颗', 45, 1],
  ['EXT-I', '阻生齿拔除', '外科', 128000, '颗', 60, 1],
  ['SEAL', '儿童窝沟封闭', '儿牙', 12000, '颗', 20, 0],
  ['FLUO', '儿童全口涂氟', '儿牙', 15000, '次', 20, 0],
  ['SSC', '乳牙预成冠', '儿牙', 60000, '颗', 40, 0],
].map(([code, name, category, price, unit, duration, highRisk], index) => ({
  code, name, category, price_cents: price, unit, duration_min: duration, is_high_risk: highRisk, sort: index + 1,
}));

const COMPLAINTS = [
  '右下后牙冷热刺激痛一周', '左上后牙咬物不适', '刷牙出血伴口臭', '要求洗牙',
  '复诊换药', '正畸复诊加力', '种植术后复查', '牙齿敏感', '要求检查牙齿',
];
const DIAGNOSES = [
  '慢性牙髓炎', '深龋', '牙周炎', '牙体缺损', '正畸复诊', '种植术后恢复良好',
  '牙龈炎', '阻生齿', '牙本质敏感',
];
const ADVICE = [
  '注意口腔卫生，避免过冷过热饮食，一周后复诊。',
  '按时服药，若疼痛加重及时就诊。',
  '保持口腔清洁，使用软毛牙刷。',
  '避免患侧咀嚼，两周后复查。',
];
const TEETH = ['11', '12', '16', '17', '26', '27', '36', '37', '46', '47', '14', '24', '34', '44'];

export function seedDatabase({ reset = false } = {}) {
  const db = getDb();
  if (reset) clearAllData();

  const today = todayStr(config.timezone);
  const hash = bcrypt.hashSync(PASSWORD, 8);
  const ts = iso();

  const stores = [];
  const chairs = [];
  const patients = [];
  const users = { admin: null, fronts: [], doctors: [], patientUsers: [] };
  const services = [];
  const templates = [];
  const shifts = [];
  const plans = [];
  const planItems = [];
  const bills = [];

  db.exec('BEGIN IMMEDIATE');
  try {
    // 门店
    const storeRows = [
      ['麓南店', '长沙市岳麓区麓山南路 88 号（演示地址）', '0731-8888-0001', '08:30-18:00', '麓南旗舰店，擅长牙体牙髓与种植修复。'],
      ['后湖店', '长沙市岳麓区后湖路 66 号（演示地址）', '0731-8888-0002', '08:30-18:00', '后湖店，擅长口腔正畸与儿童齿科。'],
    ];
    for (const [name, address, phone, hours, intro] of storeRows) {
      const id = insert(db, 'stores', { name, address, phone, hours, intro, status: 'active', created_at: ts });
      stores.push({ id, name, address, phone, hours, intro });
    }
    for (let i = 0; i < stores.length; i += 1) {
      for (let j = 1; j <= 2; j += 1) {
        const id = insert(db, 'chairs', { store_id: stores[i].id, name: `${['A', 'B'][i]}${j} 牙椅`, status: 'active' });
        chairs.push({ id, store_id: stores[i].id, name: `${['A', 'B'][i]}${j} 牙椅` });
      }
    }

    // 患者档案
    const patientRows = [
      ['陈静', 'female', '1988-04-12', '13800000001', '青霉素过敏', '高血压，规律服药', 0],
      ['刘洋', 'male', '1995-09-03', '13800000002', '无', '无特殊病史', 1],
      ['周敏', 'female', '2001-12-20', '13800000003', '磺胺类过敏', '正畸治疗中', 0],
      ['黄磊', 'male', '1979-06-15', '13800000004', '无', '吸烟，牙周较差', 1],
      ['何雨', 'female', '2015-03-08', '13800000005', '无', '乳牙期，家长陪同', 1],
      ['孙浩', 'male', '1990-11-11', '13800000006', '无', '无特殊病史', 0],
      ['吴倩', 'female', '1986-02-28', '13800000007', '头孢过敏', '备孕中', 0],
      ['郑凯', 'male', '1998-07-07', '13800000008', '无', '智齿反复发炎', 1],
    ];
    for (const [name, gender, birth, phone, allergy, history, storeIndex] of patientRows) {
      const id = insert(db, 'patients', {
        name, gender, birth_date: birth, phone, allergy, history_summary: history,
        store_id: stores[storeIndex].id, created_at: ts, updated_at: ts,
      });
      patients.push({ id, name, phone, store_id: stores[storeIndex].id, storeIndex });
    }

    // 员工账号
    users.admin = insert(db, 'users', {
      account: 'admin', password_hash: hash, role: 'admin', name: '周院长',
      phone: '13900000001', store_id: null, title: '连锁管理者',
      intro: '负责麓南、后湖两店的整体运营与排班审批。', status: 'active', created_at: ts,
    });
    const frontRows = [
      ['front01', '前台小雅', '13900000011', 0],
      ['front02', '前台小陈', '13900000012', 1],
    ];
    for (const [account, name, phone, storeIndex] of frontRows) {
      const id = insert(db, 'users', {
        account, password_hash: hash, role: 'front', name, phone,
        store_id: stores[storeIndex].id, title: '前台接待', intro: '负责预约、建档、收费与到店服务。',
        status: 'active', created_at: ts,
      });
      users.fronts.push({ id, name, storeIndex, store_id: stores[storeIndex].id });
    }
    const doctorRows = [
      ['doctor01', '王医生', '13900000021', 0, '牙体牙髓', '擅长根管治疗、显微根管与牙体修复。'],
      ['doctor02', '李医生', '13900000022', 0, '种植修复', '擅长种植牙、全瓷冠与美学修复。'],
      ['doctor03', '张医生', '13900000023', 1, '口腔正畸', '擅长青少年及成人正畸、隐形矫正。'],
      ['doctor04', '赵医生', '13900000024', 1, '综合/儿牙', '擅长儿童齿科、拔牙与综合治疗。'],
    ];
    for (const [account, name, phone, storeIndex, title, intro] of doctorRows) {
      const id = insert(db, 'users', {
        account, password_hash: hash, role: 'doctor', name, phone,
        store_id: stores[storeIndex].id, title, intro, status: 'active', created_at: ts,
      });
      users.doctors.push({ id, name, storeIndex, store_id: stores[storeIndex].id, title, account });
    }

    // 患者登录账号（仅 3 个演示患者）
    const accountPatients = [
      ['patient01', 0, '陈静'],
      ['patient02', 1, '刘洋'],
      ['patient03', 2, '周敏'],
    ];
    for (const [account, patientIndex, name] of accountPatients) {
      const patient = patients[patientIndex];
      const id = insert(db, 'users', {
        account, password_hash: hash, role: 'patient', name, phone: patient.phone,
        store_id: patient.store_id, patient_id: patient.id, title: '', intro: '',
        status: 'active', created_at: ts,
      });
      users.patientUsers.push({ id, account, patientIndex, patient_id: patient.id, name });
    }

    // 诊疗项目
    for (const service of SERVICES) {
      const id = insert(db, 'service_items', {
        code: service.code, name: service.name, category: service.category,
        price_cents: service.price_cents, unit: service.unit, duration_min: service.duration_min,
        is_high_risk: service.is_high_risk, status: 'active', sort: service.sort, created_at: ts,
      });
      services.push({ ...service, id });
    }
    const serviceByCode = new Map(services.map((s) => [s.code, s]));

    // 周排班模板
    const templateRows = [
      [0, 0, 1, 'AM', '08:30', '12:00'],
      [0, 0, 3, 'AM', '08:30', '12:00'],
      [0, 0, 5, 'AM', '08:30', '12:00'],
      [0, 0, 2, 'PM', '14:00', '18:00'],
      [0, 0, 4, 'PM', '14:00', '18:00'],
      [1, 0, 2, 'AM', '08:30', '12:00'],
      [1, 0, 4, 'AM', '08:30', '12:00'],
      [1, 0, 6, 'AM', '08:30', '12:00'],
      [1, 0, 3, 'PM', '14:00', '18:00'],
      [2, 1, 1, 'PM', '14:00', '18:00'],
      [2, 1, 3, 'PM', '14:00', '18:00'],
      [2, 1, 5, 'PM', '14:00', '18:00'],
      [2, 1, 6, 'AM', '08:30', '12:00'],
      [3, 1, 2, 'AM', '08:30', '12:00'],
      [3, 1, 4, 'AM', '08:30', '12:00'],
      [3, 1, 7, 'AM', '08:30', '12:00'],
      [3, 1, 1, 'PM', '14:00', '18:00'],
      [3, 1, 4, 'PM', '14:00', '18:00'],
    ];
    for (const [doctorIndex, storeIndex, weekday, period, startTime, endTime] of templateRows) {
      const doctor = users.doctors[doctorIndex];
      const id = insert(db, 'schedule_templates', {
        doctor_id: doctor.id, store_id: stores[storeIndex].id, weekday, period,
        start_time: startTime, end_time: endTime, slot_minutes: 30,
        effective_from: addDays(today, -30), effective_to: addDays(today, 90),
        status: 'active', created_by: users.admin, created_at: ts,
      });
      templates.push({
        id, doctor_id: doctor.id, store_id: stores[storeIndex].id, weekday, period,
        start_time: startTime, end_time: endTime, slot_minutes: 30,
        effective_from: addDays(today, -30), effective_to: addDays(today, 90),
        status: 'active',
      });
    }

    // 生成值班表：过去 30 天 ~ 未来 21 天
    for (const template of templates) {
      for (const shift of generateShifts(template, addDays(today, -30), addDays(today, 21))) {
        const id = insert(db, 'roster_shifts', {
          doctor_id: shift.doctorId, store_id: shift.storeId, date: shift.date,
          period: shift.period, start_time: shift.startTime, end_time: shift.endTime,
          status: 'on', source: 'template', template_id: shift.templateId, note: '', created_at: ts,
        });
        shifts.push({
          id,
          doctor_id: shift.doctorId,
          store_id: shift.storeId,
          date: shift.date,
          period: shift.period,
          start_time: shift.startTime,
          end_time: shift.endTime,
          status: 'on',
          source: 'template',
          storeIndex: stores.findIndex((s) => s.id === shift.storeId),
        });
      }
    }

    const shiftBy = new Map(shifts.map((s) => [`${s.doctor_id}|${s.date}|${s.period}`, s]));
    const usedDoctorSlot = new Set();
    const usedPatientSlot = new Set();
    const usedChairSlot = new Set();
    const visitByAppointment = new Map();

    const appointmentTypeFor = (serviceCode) => {
      if (serviceCode === 'CLEAN' || serviceCode === 'SAND') return 'cleaning';
      if (serviceCode?.startsWith('ORTHO') || serviceCode === 'RETAINER') return 'followup';
      return random() < 0.35 ? 'followup' : 'initial';
    };

    function freeChair(storeId, date, time) {
      return chairs.find((c) => c.store_id === storeId && !usedChairSlot.has(`${c.id}|${date}|${time}`));
    }

    function createAppointment({ date, doctor, patient, time, status, source = 'front', reason = '', type, createdBy }) {
      const period = toMin(time) < toMin('12:00') ? 'AM' : 'PM';
      const shift = shiftBy.get(`${doctor.id}|${date}|${period}`);
      if (!shift) return null;
      const doctorSlot = `${doctor.id}|${date}|${time}`;
      const patientSlot = `${patient.id}|${date}|${time}`;
      if (usedDoctorSlot.has(doctorSlot) || usedPatientSlot.has(patientSlot)) return null;
      const chair = freeChair(doctor.store_id, date, time);
      if (!chair) return null;
      usedDoctorSlot.add(doctorSlot);
      usedPatientSlot.add(patientSlot);
      usedChairSlot.add(`${chair.id}|${date}|${time}`);
      const no = nextCode(db, 'A', date);
      const appointmentId = insert(db, 'appointments', {
        no, patient_id: patient.id, doctor_id: doctor.id, store_id: doctor.store_id,
        chair_id: chair.id, shift_id: shift.id, date, start_time: time,
        end_time: toHm(toMin(time) + 30), period,
        type: type || appointmentTypeFor(), reason: reason || pick(['复查', '洗牙', '牙痛', '正畸复诊', '咨询']),
        status, source, created_by: createdBy, cancel_reason: status === 'cancelled' ? '患者临时有事取消' : '',
        cancelled_by: status === 'cancelled' ? createdBy : null, created_at: ts, updated_at: ts,
        completed_at: status === 'completed' ? ts : null,
        checked_in_at: status === 'checked_in' ? ts : null,
      });
      return { id: appointmentId, no, date, time, doctor, patient, store_id: doctor.store_id, status, chair };
    }

    function createVisitAndBill({ appointment, patient, doctor, paid, planId = null, planStep = null }) {
      const appointmentTs = `${appointment.date}T${appointment.time}:00+08:00`;
      const visitId = insert(db, 'visits', {
        patient_id: patient.id, doctor_id: doctor.id, appointment_id: appointment.id,
        store_id: doctor.store_id, date: appointment.date,
        chief_complaint: pick(COMPLAINTS), exam_result: '口腔卫生一般，未见明显黏膜异常。',
        diagnosis: pick(DIAGNOSES), advice: pick(ADVICE), photos: '[]',
        plan_id: planId, plan_step: planStep, status: 'completed', created_at: appointmentTs, updated_at: appointmentTs,
      });
      const usedTeeth = new Set();
      for (let i = 0; i < rnd(1, 2); i += 1) {
        let tooth = pick(TEETH);
        let guard = 0;
        while (usedTeeth.has(tooth) && guard < 20) {
          tooth = pick(TEETH);
          guard += 1;
        }
        if (usedTeeth.has(tooth)) continue;
        usedTeeth.add(tooth);
        db.prepare('INSERT INTO tooth_exams (visit_id, tooth_code, result, suggestion) VALUES (?, ?, ?, ?)')
          .run(visitId, tooth, pick(['龋坏', '充填体完好', '牙龈轻度红肿', '缺失', '待观察']), pick(['建议充填', '定期复查', '建议洁牙', '无需处理']));
      }
      const itemCount = rnd(1, 2);
      let total = 0;
      const chosen = [];
      for (let i = 0; i < itemCount; i += 1) {
        const service = pick(services.filter((s) => s.is_high_risk === 0 && s.category !== '种植' && s.category !== '正畸'));
        if (chosen.some((c) => c.code === service.code)) continue;
        chosen.push(service);
        const quantity = 1;
        const amount = service.price_cents * quantity;
        total += amount;
        db.prepare('INSERT INTO visit_items (visit_id, service_id, name_snapshot, tooth_code, quantity, unit_price_cents, amount_cents) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(visitId, service.id, service.name, pick(TEETH), quantity, service.price_cents, amount);
      }
      if (total <= 0) return visitId;
      const billNo = nextCode(db, 'B', appointment.date);
      const billStatus = paid ? 'paid' : 'unpaid';
      const billId = insert(db, 'bills', {
        no: billNo, type: 'treatment', patient_id: patient.id, visit_id: visitId,
        plan_id: planId, store_id: doctor.store_id,
        total_cents: total, discount_cents: 0, deposit_cents: 0, payable_cents: total,
        status: billStatus, created_by: doctor.id, paid_at: paid ? appointmentTs : null,
        created_at: appointmentTs,
      });
      for (const service of chosen) {
        db.prepare('INSERT INTO bill_items (bill_id, service_id, name_snapshot, tooth_code, quantity, unit_price_cents, amount_cents) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(billId, service.id, service.name, '', 1, service.price_cents, service.price_cents);
      }
      if (paid) {
        const front = users.fronts.find((f) => f.store_id === doctor.store_id);
        db.prepare('INSERT INTO payments (bill_id, method, amount_cents, received_by, received_at, note) VALUES (?, ?, ?, ?, ?, ?)')
          .run(billId, pick(['cash', 'wechat', 'alipay', 'card']), total, front.id, appointmentTs, '');
      }
      bills.push({ id: billId, total, paid, patient_id: patient.id, store_id: doctor.store_id, planId });
      return visitId;
    }

    // 历史预约与就诊：过去 28 天
    for (let offset = -28; offset <= 0; offset += 1) {
      const date = addDays(today, offset);
      const dayShifts = shifts.filter((s) => s.date === date);
      if (!dayShifts.length) continue;
      const target = offset === 0 ? 5 : rnd(2, 4);
      const chosenShifts = [...dayShifts].sort(() => random() - 0.5).slice(0, Math.min(target, dayShifts.length));
      for (const shift of chosenShifts) {
        const doctor = users.doctors.find((d) => d.id === shift.doctor_id);
        if (!doctor) continue;
        const slots = eachSlot(shift.start_time, shift.end_time, 30);
        const slot = pick(slots);
        const patient = pick(patients);
        const activeByTime = offset === 0 && slot >= nowHm(config.timezone);
        let status;
        if (offset < 0) status = random() < 0.82 ? 'completed' : random() < 0.5 ? 'no_show' : 'cancelled';
        else if (activeByTime) status = random() < 0.55 ? 'confirmed' : 'pending';
        else status = random() < 0.6 ? 'completed' : random() < 0.5 ? 'checked_in' : 'confirmed';
        const appointment = createAppointment({
          date, doctor, patient, time: slot, status, source: random() < 0.5 ? 'front' : 'patient',
          createdBy: doctor.id,
        });
        if (!appointment) continue;
        if (status === 'completed') {
          const paid = !(offset === 0 && random() < 0.5);
          const visitId = createVisitAndBill({ appointment, patient, doctor, paid });
          visitByAppointment.set(appointment.id, visitId);
        }
      }
    }

    // 未来 7 天预约
    for (let offset = 1; offset <= 7; offset += 1) {
      const date = addDays(today, offset);
      const dayShifts = shifts.filter((s) => s.date === date);
      if (!dayShifts.length) continue;
      for (let i = 0; i < 2; i += 1) {
        const shift = pick(dayShifts);
        const doctor = users.doctors.find((d) => d.id === shift.doctor_id);
        const patient = pick(patients);
        const slot = pick(eachSlot(shift.start_time, shift.end_time, 30));
        createAppointment({
          date, doctor, patient, time: slot,
          status: random() < 0.7 ? 'confirmed' : 'pending',
          source: random() < 0.5 ? 'patient' : 'front',
          createdBy: doctor.id,
        });
      }
    }

    // 今日就诊队列演示数据：优先给麓南店当天值班医生制造“已签到/已确认/已完成未收费”
    const todayShifts = shifts.filter((s) => s.date === today);
    if (todayShifts.length) {
      const queueShift = todayShifts.find((s) => s.store_id === stores[0].id) || todayShifts[0];
      const queueDoctor = users.doctors.find((d) => d.id === queueShift.doctor_id);
      const queueSlots = eachSlot(queueShift.start_time, queueShift.end_time, 30);
      const demoStatuses = ['checked_in', 'checked_in', 'completed', 'confirmed'];
      for (let i = 0; i < demoStatuses.length; i += 1) {
        const patient = patients[(i + 1) % patients.length];
        const appointment = createAppointment({
          date: today, doctor: queueDoctor, patient, time: queueSlots[i],
          status: demoStatuses[i], source: 'front', createdBy: users.fronts[0].id,
          type: i === 2 ? 'cleaning' : 'followup',
        });
        if (appointment && demoStatuses[i] === 'completed') {
          createVisitAndBill({ appointment, patient, doctor: queueDoctor, paid: false });
        }
      }
    }

    // 给三个演示患者各补一条未来预约，保证患者端首页有“下一次预约”
    const demoFuture = [
      { patientIndex: 0, doctorIndex: 1 },
      { patientIndex: 1, doctorIndex: 2 },
      { patientIndex: 2, doctorIndex: 0 },
    ];
    for (const demo of demoFuture) {
      const doctor = users.doctors[demo.doctorIndex];
      const patient = patients[demo.patientIndex];
      for (let offset = 1; offset <= 7; offset += 1) {
        const date = addDays(today, offset);
        const shift = shifts.find((s) => s.doctor_id === doctor.id && s.date === date && s.status === 'on');
        if (!shift) continue;
        const slot = eachSlot(shift.start_time, shift.end_time, 30).find((time) => (
          !usedDoctorSlot.has(`${doctor.id}|${date}|${time}`) &&
          !usedPatientSlot.has(`${patient.id}|${date}|${time}`)
        ));
        if (!slot) continue;
        const created = createAppointment({
          date, doctor, patient, time: slot, status: 'confirmed', source: 'front',
          createdBy: users.fronts[0].id, type: 'followup',
        });
        if (created) break;
      }
    }

    // 治疗方案
    function createPlan({ patientIndex, doctorIndex, title, status, items, submitted = false, confirmed = false, rejectedReason = '' }) {
      const patient = patients[patientIndex];
      const doctor = users.doctors[doctorIndex];
      let total = 0;
      const rows = items.map((item) => {
        const service = serviceByCode.get(item.serviceCode);
        const amount = service.price_cents * (item.quantity || 1);
        total += amount;
        return {
          service, tooth_code: item.tooth || '', step: item.step || 1,
          quantity: item.quantity || 1, amount, interval_days: item.intervalDays || 0,
        };
      });
      const planId = insert(db, 'treatment_plans', {
        no: nextCode(db, 'P', today), patient_id: patient.id, doctor_id: doctor.id,
        store_id: doctor.store_id, title, total_cents: total, paid_cents: 0, status,
        submitted_at: submitted ? ts : null, confirmed_at: confirmed ? ts : null,
        rejected_reason: rejectedReason, terminated_reason: '', created_at: ts, updated_at: ts,
      });
      for (const row of rows) {
        insert(db, 'plan_items', {
          plan_id: planId, service_id: row.service.id, name_snapshot: row.service.name,
          tooth_code: row.tooth_code, step: row.step, quantity: row.quantity,
          unit_price_cents: row.service.price_cents, amount_cents: row.amount,
          interval_days: row.interval_days,
        });
      }
      plans.push({ id: planId, patientIndex, doctorIndex, status, total, patientId: patient.id, doctorId: doctor.id });
      return planId;
    }

    const planActive = createPlan({
      patientIndex: 0, doctorIndex: 1, title: '右下后牙种植修复方案', status: 'active',
      items: [
        { serviceCode: 'IMPLANT', tooth: '46', step: 1, intervalDays: 90 },
        { serviceCode: 'IMPLANT-CR', tooth: '46', step: 2 },
      ],
      submitted: true, confirmed: true,
    });
    const planAgreed = createPlan({
      patientIndex: 1, doctorIndex: 2, title: '下颌牙列拥挤正畸方案', status: 'agreed',
      items: [
        { serviceCode: 'ORTHO-M', step: 1, intervalDays: 30 },
        { serviceCode: 'RETAINER', step: 2, intervalDays: 0 },
      ],
      submitted: true, confirmed: true,
    });
    const planDraft = createPlan({
      patientIndex: 2, doctorIndex: 0, title: '左上后牙根管治疗 + 全瓷冠修复', status: 'draft',
      items: [
        { serviceCode: 'RCT-M', tooth: '26', step: 1, intervalDays: 7 },
        { serviceCode: 'ZIR', tooth: '26', step: 2 },
      ],
      submitted: true,
    });
    const planCompleted = createPlan({
      patientIndex: 4, doctorIndex: 3, title: '儿童全口防龋方案', status: 'completed',
      items: [
        { serviceCode: 'SEAL', step: 1 },
        { serviceCode: 'FLUO', step: 1 },
      ],
      submitted: true, confirmed: true,
    });
    createPlan({
      patientIndex: 5, doctorIndex: 0, title: '显微根管治疗', status: 'rejected',
      items: [{ serviceCode: 'MIRC', tooth: '17', step: 1 }],
      submitted: true, rejectedReason: '患者考虑费用，暂不治疗',
    });

    // 已同意/执行中的高风险方案需有知情同意记录，保证数据一致
    const consentRows = [
      { planId: planActive, patientIndex: 0 },
      { planId: planAgreed, patientIndex: 1 },
    ];
    for (const row of consentRows) {
      const patientUser = users.patientUsers.find((u) => u.patientIndex === row.patientIndex);
      if (patientUser) {
        insert(db, 'consent_records', {
          plan_id: row.planId, patient_user_id: patientUser.id,
          content_version: 'v1', confirmed_at: ts,
        });
      }
    }

    // 给方案关联一次就诊（种植第 1 步、儿童防龋）
    function linkPlanVisit(planId, planStep, patientIndex, doctorIndex) {
      const row = db.prepare(
        'SELECT id FROM visits WHERE patient_id = ? AND doctor_id = ? ORDER BY date DESC LIMIT 1',
      ).get(patients[patientIndex].id, users.doctors[doctorIndex].id);
      if (row) {
        update(db, 'visits', row.id, { plan_id: planId, plan_step: planStep });
        return row.id;
      }
      return null;
    }
    linkPlanVisit(planActive, 1, 0, 1);
    linkPlanVisit(planCompleted, 1, 4, 3);

    // 审批中的请假申请
    const targetDate = addDays(today, 3);
    const targetShift = shifts.find((s) => s.doctor_id === users.doctors[2].id && s.date === targetDate && s.status === 'on');
    let requestShift = targetShift;
    if (!requestShift) {
      requestShift = shifts.find((s) => s.doctor_id === users.doctors[2].id && s.date > today && s.status === 'on');
    }
    let affected = 0;
    if (requestShift) {
      affected = Number(db.prepare(
        "SELECT COUNT(*) AS c FROM appointments WHERE doctor_id = ? AND date = ? AND period = ? AND status IN ('pending','confirmed','checked_in','in_progress')",
      ).get(requestShift.doctor_id, requestShift.date, requestShift.period).c);
    }
    const requestId = insert(db, 'schedule_requests', {
      doctor_id: users.doctors[2].id, store_id: users.doctors[2].store_id, type: 'leave',
      from_shift_id: requestShift?.id || null, target_date: requestShift?.date || targetDate,
      target_period: requestShift?.period || 'PM',
      target_start_time: requestShift?.start_time || '14:00',
      target_end_time: requestShift?.end_time || '18:00',
      reason: '周四下午需参加正畸学术会议，申请停诊一次。',
      status: 'pending', affected_count: affected, created_at: ts,
    });

    // 确保请假审批有可演示的受影响预约
    if (requestShift && affected === 0) {
      const shiftDoctor = users.doctors.find((d) => d.id === requestShift.doctor_id);
      const slots = eachSlot(requestShift.start_time, requestShift.end_time, 30);
      for (const slot of slots) {
        const appointment = createAppointment({
          date: requestShift.date, doctor: shiftDoctor, patient: patients[3], time: slot,
          status: 'confirmed', source: 'front', createdBy: users.fronts[1].id,
        });
        if (appointment) {
          affected = 1;
          db.prepare('UPDATE schedule_requests SET affected_count = 1 WHERE id = ?').run(requestId);
          break;
        }
      }
    }

    // 保证有 2 张待支付收费单（前台收费演示），从历史已支付单里取，避免影響今日营收
    const paidBills = db.prepare(
      "SELECT id FROM bills WHERE status='paid' AND substr(paid_at,1,10) < date('now','localtime') ORDER BY id DESC LIMIT 2",
    ).all();
    for (const bill of paidBills) {
      db.prepare("DELETE FROM payments WHERE bill_id = ?").run(bill.id);
      db.prepare("UPDATE bills SET status='unpaid', paid_at=NULL WHERE id = ?").run(bill.id);
    }

    // 站内消息
    const p1User = users.patientUsers[0];
    const p2User = users.patientUsers[1];
    const p3User = users.patientUsers[2];
    notify(db, {
      userId: p1User.id, type: 'appointment_success', title: '预约提交成功',
      content: '您已成功预约麓南店李医生，请提前 10 分钟到店签到。', relatedType: 'appointment', relatedId: null,
    });
    notify(db, {
      userId: p1User.id, type: 'appointment_confirmed', title: '牙医已确认预约',
      content: '李医生已确认您的预约，请按时到店。',
    });
    notify(db, {
      userId: p2User.id, type: 'plan_pending', title: '治疗方案待确认',
      content: '张医生为您提交了「下颌牙列拥挤正畸方案」，请查看并确认。', relatedType: 'plan', relatedId: null,
    });
    notify(db, {
      userId: p3User.id, type: 'plan_pending', title: '治疗方案待确认',
      content: '王医生为您提交了「左上后牙根管治疗 + 全瓷冠修复」，含高风险项目，请先阅读知情同意。',
      relatedType: 'plan', relatedId: planDraft,
    });
    notify(db, {
      userId: p1User.id, type: 'payment_success', title: '缴费成功',
      content: '您的治疗费用已结算，可在「缴费记录」中查看电子凭证。',
    });
    notify(db, {
      userId: users.doctors[0].id, type: 'appointment_new', title: '新预约待确认',
      content: '今天有新的患者预约，请在「我的预约」中确认。',
    });
    notify(db, {
      userId: users.admin, type: 'schedule_request', title: '新的请假申请',
      content: `${users.doctors[2].name} 提交了请假申请，请及时审批。`, relatedType: 'schedule_request', relatedId: requestId,
    });
    notify(db, {
      userId: users.fronts[0].id, type: 'reschedule_task', title: '有待改约的预约',
      content: '医生请假审批通过后将自动通知患者，请关注待办。',
    });

    // 系统设置
    const settings = {
      chain_name: '牙牙-FT',
      announcement: '欢迎使用牙牙-FT 预约系统，营业时间 08:30-18:00。',
      slot_minutes: '30',
      morning_start: '08:30',
      morning_end: '12:00',
      afternoon_start: '14:00',
      afternoon_end: '18:00',
      cancel_limit_hours: '1',
      booking_days_ahead: '14',
      clinic_phone: '0731-8888-0000',
      demo_mode: 'true',
    };
    for (const [key, value] of Object.entries(settings)) {
      db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run(key, String(value));
    }

    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw error;
  }

  return {
    stores: stores.length,
    patients: patients.length,
    doctors: users.doctors.length,
    patientAccounts: users.patientUsers.length,
    services: services.length,
    templates: templates.length,
    shifts: shifts.length,
    plans: plans.length,
    bills: bills.length,
  };
}
