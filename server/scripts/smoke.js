/**
 * 端到端冒烟测试：需要后端已启动。
 * 用法：node --no-warnings scripts/smoke.js
 * 结束后会重置演示数据。
 */
const BASE = process.env.SMOKE_BASE || 'http://127.0.0.1:3000';

let passed = 0;
let failed = 0;
const failures = [];

function check(condition, label, extra = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${label}`);
  } else {
    failed += 1;
    failures.push(label);
    console.log(`  FAIL  ${label}${extra ? ` -> ${extra}` : ''}`);
  }
}

async function api(method, path, { token, body, expect } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let payload = null;
  try { payload = await response.json(); } catch { /* ignore */ }
  if (expect && response.status !== expect) {
    throw new Error(`${method} ${path} 期望 ${expect}，实际 ${response.status}: ${JSON.stringify(payload)}`);
  }
  return { status: response.status, body: payload };
}

async function login(account, password = '123456') {
  const result = await api('POST', '/api/auth/login', { body: { account, password }, expect: 200 });
  return result.body.data;
}

const client = {
  admin: null, front: null, doctor: null, patient: null, patient3: null,
};

async function main() {
  console.log(`\n== 冒烟测试 ${BASE} ==\n`);
  const health = await api('GET', '/api/health', { expect: 200 });
  check(health.body?.data?.ok === true, '健康检查');

  const admin = await login('admin');
  const front = await login('front01');
  const doctor = await login('doctor01');
  const patient = await login('patient01');
  const patient3 = await login('patient03');
  check(admin.user.role === 'admin' && front.user.role === 'front' && doctor.user.role === 'doctor' && patient.user.role === 'patient', '四角色登录');
  client.admin = admin; client.front = front; client.doctor = doctor; client.patient = patient; client.patient3 = patient3;

  const stores = await api('GET', '/api/public/stores', { expect: 200 });
  check(stores.body.data.list.length === 2, '门店列表');

  const services = await api('GET', '/api/public/services', { expect: 200 });
  check(services.body.data.list.length >= 20, '诊疗项目');
  const service = services.body.data.list.find((s) => s.code === 'RESIN1') || services.body.data.list[0];

  const availability = await api('GET', `/api/public/availability?doctorId=${doctor.user.id}&days=7`, { expect: 200 });
  const day = availability.body.data.days.find((d) => d.availableCount > 0);
  check(Boolean(day), '可约时段');
  const slot = day?.slots.find((s) => s.status === 'available');
  check(Boolean(slot), '找到空闲时段');

  const created = await api('POST', '/api/appointments', {
    token: patient.token,
    body: { doctorId: doctor.user.id, date: day.date, startTime: slot.startTime, type: 'followup', reason: '冒烟测试预约' },
    expect: 201,
  });
  const appointmentId = created.body.data.appointment.id;
  check(created.body.data.appointment.status === 'pending', '患者预约生成待确认');

  const confirmed = await api('POST', `/api/appointments/${appointmentId}/confirm`, { token: doctor.token, expect: 200 });
  check(confirmed.body.data.appointment.status === 'confirmed', '牙医确认预约');

  const checked = await api('POST', `/api/appointments/${appointmentId}/checkin`, { token: front.token, expect: 200 });
  check(checked.body.data.appointment.status === 'checked_in' && checked.body.data.appointment.queueNo > 0, '前台签到并生成候诊号');

  const started = await api('POST', `/api/appointments/${appointmentId}/start`, { token: doctor.token, expect: 200 });
  const visitId = started.body.data.visitId;
  check(Boolean(visitId), '牙医开始就诊并创建病历草稿');

  const saved = await api('PUT', `/api/visits/${visitId}`, {
    token: doctor.token,
    body: {
      chiefComplaint: '右下后牙冷热刺激痛 3 天',
      examResult: '46 牙合面深龋，探痛（+）',
      diagnosis: '46 慢性牙髓炎',
      advice: '建议根管治疗，避免患侧咀嚼。',
      toothExams: [{ toothCode: '46', result: '深龋', suggestion: '根管治疗' }],
      items: [{ serviceId: service.id, toothCode: '46', quantity: 1 }],
      photos: [],
    },
    expect: 200,
  });
  check(saved.body.data.visit.chiefComplaint.includes('冷热'), '保存病历与牙位检查');

  const completed = await api('POST', `/api/visits/${visitId}/complete`, { token: doctor.token, expect: 200 });
  const billId = completed.body.data.billId;
  check(completed.body.data.visit.status === 'completed', '完成就诊');
  check(Boolean(billId) && completed.body.data.totalCents > 0, '生成待支付收费单');

  const paid = await api('POST', `/api/bills/${billId}/pay`, { token: front.token, body: { method: 'cash' }, expect: 200 });
  check(paid.body.data.bill.status === 'paid', '前台确认线下收款');

  const billDetail = await api('GET', `/api/bills/${billId}`, { token: patient.token, expect: 200 });
  check(billDetail.body.data.bill.status === 'paid' && billDetail.body.data.payments.length === 1, '患者查看缴费记录');

  const visits = await api('GET', '/api/visits', { token: patient.token, expect: 200 });
  check(visits.body.data.list.some((v) => v.id === visitId), '患者病历列表');

  const otherDoctorVisit = await api('GET', `/api/visits/${visitId}`, { token: globalThis.__doctor02Token });
  check(otherDoctorVisit.status === 403, '牙医禁止查看其他医生的病历');

  const notifications = await api('GET', '/api/notifications', { token: patient.token, expect: 200 });
  check(notifications.body.data.list.length > 0, '患者站内消息');

  const overview = await api('GET', '/api/dashboard/overview?days=7', { token: admin.token, expect: 200 });
  check(overview.body.data.cards.appointments > 0 && overview.body.data.doctors.length === 4, '管理者看板');

  const frontForbidden = await api('GET', '/api/dashboard/overview', { token: front.token });
  check(frontForbidden.status === 403, '前台禁止查看全局财务看板');

  const draftPlans = await api('GET', '/api/plans?status=draft', { token: patient3.token, expect: 200 });
  const draftPlan = draftPlans.body.data.list[0];
  check(Boolean(draftPlan) && draftPlan.requiresConsent, '待确认高风险方案');
  if (draftPlan) {
    const noConsent = await api('POST', `/api/plans/${draftPlan.id}/confirm`, { token: patient3.token, body: {} });
    check(noConsent.status === 400, '高风险方案未勾选知情同意被拦截');
    const withConsent = await api('POST', `/api/plans/${draftPlan.id}/confirm`, {
      token: patient3.token, body: { consent: true }, expect: 200,
    });
    check(withConsent.body.data.plan.status === 'agreed' && withConsent.body.data.plan.hasConsent, '患者勾选知情同意后方案生效');
  }

  const requests = await api('GET', '/api/schedule/requests?status=pending', { token: admin.token, expect: 200 });
  const request = requests.body.data.list.find((r) => r.type === 'leave');
  check(Boolean(request), '存在待审批请假申请');
  if (request) {
    const approved = await api('POST', `/api/schedule/requests/${request.id}/approve`, {
      token: admin.token, body: { note: '冒烟测试通过' }, expect: 200,
    });
    check(approved.body.data.request.status === 'approved' && approved.body.data.affected >= 1, '审批请假并自动处理受影响预约');
    const roster = await api('GET', `/api/schedule/roster?dateFrom=${request.targetDate}&dateTo=${request.targetDate}`, {
      token: admin.token, expect: 200,
    });
    const leaveShift = roster.body.data.list.find((s) => s.doctorId === request.doctorId && s.period === request.targetPeriod);
    check(leaveShift?.status === 'leave', '值班表自动变更为请假');
  }

  const queue = await api('GET', '/api/appointments/queue/today', { token: front.token, expect: 200 });
  check(Array.isArray(queue.body.data.list), '前台今日队列');

  const reset = await api('POST', '/api/admin/reset-demo', { token: admin.token, body: { confirm: 'RESET' }, expect: 200 });
  check(reset.body.data.result?.stores === 2, '演示数据重置');

  console.log(`\n== 结果：${passed} 通过，${failed} 失败 ==\n`);
  if (failed) {
    console.log('失败项：', failures.join(' | '));
    process.exitCode = 1;
  }
}

async function prepare() {
  const doctor02 = await login('doctor02');
  globalThis.__doctor02Token = doctor02.token;
}

prepare().then(main).catch((error) => {
  console.error('\n冒烟测试异常：', error.message);
  process.exitCode = 1;
});
