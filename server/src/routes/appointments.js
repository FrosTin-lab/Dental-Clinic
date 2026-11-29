import express from 'express';
import { config } from '../config.js';
import { all, getDb, one, transaction } from '../db.js';
import { nextCode } from '../lib/codes.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { mapAppointment } from '../lib/mappers.js';
import { notify, notifyDoctor, notifyFrontOfStore, notifyPatientOfAppointment } from '../lib/notify.js';
import {
  APPOINTMENT_FIELDS, APPOINTMENT_FROM, appointmentVisibilityWhere, findShift,
  getAppointmentRow, patientConflict, pickFreeChair, validateSlot,
} from '../lib/appointments.js';
import {
  assertAppointmentPermission, assertPatientCancelWindow, assertStatusTransition, loadSettings,
} from '../lib/appointmentGuards.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { nowHm, todayStr, toMin } from '../domain/time.js';
import { canMarkNoShow, canStartVisit } from '../domain/appointment.js';

const router = express.Router();

function patientUser(patientId) {
  return one("SELECT id FROM users WHERE role='patient' AND patient_id = ? AND status='active'", Number(patientId));
}

function parsePage(req) {
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize || 20)));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

function addFilters(where, params, req, options = {}) {
  const { skipStatus = false } = options;
  if (req.query.date) {
    where.push('a.date = ?');
    params.push(String(req.query.date));
  }
  if (req.query.dateFrom) {
    where.push('a.date >= ?');
    params.push(String(req.query.dateFrom));
  }
  if (req.query.dateTo) {
    where.push('a.date <= ?');
    params.push(String(req.query.dateTo));
  }
  if (req.query.status && !skipStatus) {
    const statuses = String(req.query.status).split(',').filter(Boolean);
    if (statuses.length) {
      where.push(`a.status IN (${statuses.map(() => '?').join(',')})`);
      params.push(...statuses);
    }
  }
  if (req.query.doctorId) {
    where.push('a.doctor_id = ?');
    params.push(Number(req.query.doctorId));
  }
  if (req.query.patientId) {
    where.push('a.patient_id = ?');
    params.push(Number(req.query.patientId));
  }
}

router.get('/', authRequired, (req, res, next) => {
  try {
    const { page, pageSize, offset } = parsePage(req);
    const scope = appointmentVisibilityWhere(req.user, req.query.storeId);
    const where = [scope.clause];
    const params = [...scope.params];
    addFilters(where, params, req);
    const whereSql = where.join(' AND ');

    const total = Number(one(`SELECT COUNT(*) AS c ${APPOINTMENT_FROM} WHERE ${whereSql}`, ...params).c);
    const rows = all(
      `SELECT ${APPOINTMENT_FIELDS} ${APPOINTMENT_FROM}
       WHERE ${whereSql}
       ORDER BY a.date DESC, a.start_time DESC, a.id DESC
       LIMIT ? OFFSET ?`,
      ...params, pageSize, offset,
    );

    const summaryWhere = [scope.clause];
    const summaryParams = [...scope.params];
    addFilters(summaryWhere, summaryParams, req, { skipStatus: true });
    const summaryRows = all(
      `SELECT a.status, COUNT(*) AS c ${APPOINTMENT_FROM} WHERE ${summaryWhere.join(' AND ')} GROUP BY a.status`,
      ...summaryParams,
    );
    const summary = {};
    for (const row of summaryRows) summary[row.status] = Number(row.c);

    res.json({
      code: 0,
      data: { list: rows.map(mapAppointment), total, page, pageSize, summary },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/queue/today', authRequired, requireRole('front', 'admin', 'doctor'), (req, res, next) => {
  try {
    const date = String(req.query.date || todayStr(config.timezone));
    const where = ["a.date = ?", "a.status IN ('pending','confirmed','checked_in','in_progress')"];
    const params = [date];
    if (req.user.role === 'front') {
      where.push('a.store_id = ?');
      params.push(Number(req.user.store_id));
    } else if (req.user.role === 'doctor') {
      where.push('a.doctor_id = ?');
      params.push(Number(req.user.id));
    } else if (req.query.storeId) {
      where.push('a.store_id = ?');
      params.push(Number(req.query.storeId));
    }
    const rows = all(
      `SELECT ${APPOINTMENT_FIELDS} ${APPOINTMENT_FROM}
       WHERE ${where.join(' AND ')}
       ORDER BY a.start_time, a.id`,
      ...params,
    ).map(mapAppointment);
    const checkedInOrder = [...rows]
      .filter((row) => row.checkedInAt)
      .sort((a, b) => String(a.checkedInAt).localeCompare(String(b.checkedInAt)));
    const queueMap = new Map(checkedInOrder.map((row, index) => [row.id, index + 1]));
    const list = rows.map((row) => ({ ...row, queueNo: queueMap.get(row.id) || null }));
    res.json({
      code: 0,
      data: {
        date,
        list,
        counts: {
          waiting: list.filter((row) => row.status === 'confirmed' || row.status === 'pending').length,
          checkedIn: list.filter((row) => row.status === 'checked_in').length,
          inProgress: list.filter((row) => row.status === 'in_progress').length,
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', authRequired, (req, res, next) => {
  try {
    const row = getAppointmentRow(req.params.id);
    assertAppointmentPermission(req.user, row);
    const settings = loadSettings();
    const canCancel = req.user.role !== 'patient'
      ? ['pending', 'confirmed', 'checked_in'].includes(row.status)
      : ['pending', 'confirmed'].includes(row.status);
    res.json({ code: 0, data: { appointment: mapAppointment(row), canCancel, settings: {
      cancelLimitHours: Number(settings.cancel_limit_hours || 1),
    } } });
  } catch (error) {
    next(error);
  }
});

router.post('/', authRequired, requireRole('patient', 'front', 'admin'), (req, res, next) => {
  try {
    const settings = loadSettings();
    const doctorId = Number(req.body?.doctorId);
    const doctor = one("SELECT * FROM users WHERE id = ? AND role='doctor' AND status='active'", doctorId);
    if (!doctor) throw notFound('牙医不存在');
    const date = String(req.body?.date || '');
    const startTime = String(req.body?.startTime || '');
    if (!date || !startTime) throw badRequest('请选择预约日期和时段');

    let patientId;
    if (req.user.role === 'patient') {
      patientId = Number(req.user.patient_id);
    } else {
      patientId = Number(req.body?.patientId);
    }
    if (!patientId) throw badRequest('请选择患者');
    const patient = one('SELECT * FROM patients WHERE id = ?', patientId);
    if (!patient) throw notFound('患者不存在');
    if (req.user.role === 'front' && Number(patient.store_id) !== Number(req.user.store_id)) {
      throw forbidden('只能为本门店患者预约');
    }
    if (patientConflict(patientId, date, startTime)) {
      throw conflict('该患者同一时段已有预约');
    }

    const slot = validateSlot({ doctorId, date, startTime, settings });
    if (!slot.ok) throw conflict(slot.message);
    const shift = slot.shift;
    const type = ['initial', 'followup', 'cleaning', 'emergency'].includes(req.body?.type)
      ? req.body.type : 'initial';
    const reason = String(req.body?.reason || '').slice(0, 100);
    const status = req.user.role === 'patient' ? 'pending' : 'confirmed';
    const source = req.user.role === 'patient' ? 'patient' : 'front';

    const appointmentId = transaction((db) => {
      const chair = pickFreeChair(db, doctor.store_id, date, startTime);
      if (!chair) throw conflict('该时段牙椅已满，请选择其他时段');
      const no = nextCode(db, 'A', date);
      const now = new Date().toISOString();
      const result = db.prepare(
        `INSERT INTO appointments
          (no, patient_id, doctor_id, store_id, chair_id, shift_id, date, start_time, end_time, period,
           type, reason, status, source, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        no, patientId, doctorId, doctor.store_id, chair.id, shift.id, date, startTime,
        `${String(Math.floor((toMin(startTime) + 30) / 60)).padStart(2, '0')}:${String((toMin(startTime) + 30) % 60).padStart(2, '0')}`,
        shift.period, type, reason, status, source, req.user.id, now, now,
      );
      return Number(result.lastInsertRowid);
    });

    const doctorName = doctor.name;
    const patientName = patient.name;
    const dateLabel = `${date} ${startTime}`;
    if (status === 'pending') {
      notifyPatientOfAppointment(getDb(), patientId, {
        type: 'appointment_success',
        title: '预约提交成功',
        content: `您已预约 ${doctorName} 医生 ${dateLabel} 的时段，等待牙医确认。`,
        relatedType: 'appointment', relatedId: appointmentId,
      });
      notifyDoctor(getDb(), doctorId, {
        type: 'appointment_new',
        title: '新预约待确认',
        content: `${patientName} 预约了 ${dateLabel}，请及时确认。`,
        relatedType: 'appointment', relatedId: appointmentId,
      });
      notifyFrontOfStore(getDb(), doctor.store_id, {
        type: 'appointment_new',
        title: '新预约待确认',
        content: `${patientName} 预约了 ${doctorName} 医生 ${dateLabel}。`,
        relatedType: 'appointment', relatedId: appointmentId,
      });
    } else {
      notifyPatientOfAppointment(getDb(), patientId, {
        type: 'appointment_success',
        title: '预约成功',
        content: `您已预约 ${doctorName} 医生 ${dateLabel}，请提前 10 分钟到店签到。`,
        relatedType: 'appointment', relatedId: appointmentId,
      });
      notifyDoctor(getDb(), doctorId, {
        type: 'appointment_new',
        title: '新预约已确认',
        content: `${patientName} 已预约 ${dateLabel}。`,
        relatedType: 'appointment', relatedId: appointmentId,
      });
    }

    res.status(201).json({ code: 0, data: { appointment: mapAppointment(getAppointmentRow(appointmentId)) } });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/confirm', authRequired, requireRole('front', 'doctor', 'admin'), (req, res, next) => {
  try {
    const row = getAppointmentRow(req.params.id);
    assertAppointmentPermission(req.user, row);
    assertStatusTransition(row.status, 'confirmed');
    if (!['pending'].includes(row.status)) throw badRequest('只有待确认预约可以确认');
    const now = new Date().toISOString();
    getDb().prepare("UPDATE appointments SET status='confirmed', updated_at=? WHERE id=?").run(now, row.id);
    notifyPatientOfAppointment(getDb(), row.patient_id, {
      type: 'appointment_confirmed',
      title: '牙医已确认预约',
      content: `${row.doctor_name} 医生已确认您 ${row.date} ${row.start_time} 的预约，请按时到店。`,
      relatedType: 'appointment', relatedId: row.id,
    });
    res.json({ code: 0, data: { appointment: mapAppointment(getAppointmentRow(row.id)) } });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/cancel', authRequired, (req, res, next) => {
  try {
    const row = getAppointmentRow(req.params.id);
    assertAppointmentPermission(req.user, row);
    if (!['pending', 'confirmed', 'checked_in'].includes(row.status)) {
      throw badRequest('当前状态不能取消');
    }
    const settings = loadSettings();
    if (req.user.role === 'patient') assertPatientCancelWindow(row, settings);
    const reason = String(req.body?.reason || (req.user.role === 'patient' ? '患者取消' : '前台取消')).slice(0, 100);
    const now = new Date().toISOString();
    getDb().prepare(
      "UPDATE appointments SET status='cancelled', cancel_reason=?, cancelled_by=?, updated_at=? WHERE id=?",
    ).run(reason, req.user.id, now, row.id);
    if (req.user.role !== 'patient') {
      notifyPatientOfAppointment(getDb(), row.patient_id, {
        type: 'appointment_cancelled',
        title: '预约已取消',
        content: `您 ${row.date} ${row.start_time} 的预约已取消。原因：${reason}`,
        relatedType: 'appointment', relatedId: row.id,
      });
    }
    if (req.user.role !== 'doctor') {
      notifyDoctor(getDb(), row.doctor_id, {
        type: 'appointment_cancelled',
        title: '预约已取消',
        content: `${row.patient_name} ${row.date} ${row.start_time} 的预约已取消。`,
        relatedType: 'appointment', relatedId: row.id,
      });
    }
    if (req.user.role !== 'front') {
      notifyFrontOfStore(getDb(), row.store_id, {
        type: 'appointment_cancelled',
        title: '预约已取消',
        content: `${row.patient_name} ${row.date} ${row.start_time} 的预约已取消。`,
        relatedType: 'appointment', relatedId: row.id,
      });
    }
    res.json({ code: 0, data: { appointment: mapAppointment(getAppointmentRow(row.id)) } });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/reschedule', authRequired, (req, res, next) => {
  try {
    const row = getAppointmentRow(req.params.id);
    assertAppointmentPermission(req.user, row);
    if (!['pending', 'confirmed'].includes(row.status)) throw badRequest('当前状态不能改约');
    if (req.user.role === 'patient') assertPatientCancelWindow(row, loadSettings());
    const date = String(req.body?.date || '');
    const startTime = String(req.body?.startTime || '');
    if (!date || !startTime) throw badRequest('请选择新的日期和时段');
    const slot = validateSlot({ doctorId: row.doctor_id, date, startTime, settings: loadSettings() });
    if (!slot.ok) throw conflict(slot.message);
    if (patientConflict(row.patient_id, date, startTime)) throw conflict('该患者同一时段已有预约');
    const doctor = one('SELECT * FROM users WHERE id = ?', row.doctor_id);
    const now = new Date().toISOString();
    transaction((db) => {
      const chair = pickFreeChair(db, row.store_id, date, startTime);
      if (!chair) throw conflict('该时段牙椅已满，请选择其他时段');
      db.prepare(
        `UPDATE appointments SET date=?, start_time=?, end_time=?, period=?, shift_id=?, chair_id=?,
         status='confirmed', updated_at=? WHERE id=?`,
      ).run(
        date, startTime,
        `${String(Math.floor((toMin(startTime) + 30) / 60)).padStart(2, '0')}:${String((toMin(startTime) + 30) % 60).padStart(2, '0')}`,
        slot.shift.period, slot.shift.id, chair.id, now, row.id,
      );
    });
    notifyPatientOfAppointment(getDb(), row.patient_id, {
      type: 'appointment_rescheduled',
      title: '预约已改期',
      content: `您的预约已改到 ${date} ${startTime}，医生：${doctor?.name || row.doctor_name}。`,
      relatedType: 'appointment', relatedId: row.id,
    });
    notifyDoctor(getDb(), row.doctor_id, {
      type: 'appointment_rescheduled',
      title: '预约已改期',
      content: `${row.patient_name} 的预约改到 ${date} ${startTime}。`,
      relatedType: 'appointment', relatedId: row.id,
    });
    res.json({ code: 0, data: { appointment: mapAppointment(getAppointmentRow(row.id)) } });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/checkin', authRequired, requireRole('front', 'admin'), (req, res, next) => {
  try {
    const row = getAppointmentRow(req.params.id);
    assertAppointmentPermission(req.user, row);
    if (!['pending', 'confirmed'].includes(row.status)) throw badRequest('当前状态不能签到');
    const now = new Date().toISOString();
    transaction((db) => {
      db.prepare("UPDATE appointments SET status='checked_in', checked_in_at=?, updated_at=? WHERE id=?")
        .run(now, now, row.id);
    });
    const queueNo = Number(one(
      `SELECT COUNT(*) AS c FROM appointments
       WHERE store_id = ? AND date = ? AND checked_in_at IS NOT NULL AND checked_in_at <= ?
         AND status IN ('checked_in','in_progress','completed')`,
      row.store_id, row.date, now,
    ).c);
    notifyDoctor(getDb(), row.doctor_id, {
      type: 'patient_arrived',
      title: '患者已到店',
      content: `${row.patient_name} 已签到，候诊号 ${queueNo}。`,
      relatedType: 'appointment', relatedId: row.id,
    });
    notifyPatientOfAppointment(getDb(), row.patient_id, {
      type: 'checkin_success',
      title: '签到成功',
      content: `您已签到，候诊号 ${queueNo}，请在候诊区等候叫号。`,
      relatedType: 'appointment', relatedId: row.id,
    });
    res.json({ code: 0, data: { appointment: { ...mapAppointment(getAppointmentRow(row.id)), queueNo } } });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/no-show', authRequired, requireRole('front', 'admin'), (req, res, next) => {
  try {
    const row = getAppointmentRow(req.params.id);
    assertAppointmentPermission(req.user, row);
    if (row.status !== 'confirmed') throw badRequest('只有已确认的预约可以标记未到');
    const ok = canMarkNoShow(
      row.status, row.date, row.end_time, todayStr(config.timezone), nowHm(config.timezone),
    );
    if (!ok) throw badRequest('预约时段尚未结束，暂不能标记未到');
    const now = new Date().toISOString();
    getDb().prepare("UPDATE appointments SET status='no_show', updated_at=? WHERE id=?").run(now, row.id);
    notifyPatientOfAppointment(getDb(), row.patient_id, {
      type: 'appointment_no_show',
      title: '预约未到',
      content: `您 ${row.date} ${row.start_time} 的预约未按时到店，已记录爽约，请及时联系前台。`,
      relatedType: 'appointment', relatedId: row.id,
    });
    res.json({ code: 0, data: { appointment: mapAppointment(getAppointmentRow(row.id)) } });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/start', authRequired, requireRole('doctor'), (req, res, next) => {
  try {
    const row = getAppointmentRow(req.params.id);
    assertAppointmentPermission(req.user, row);
    if (!canStartVisit(row.status)) throw badRequest('当前状态不能开始就诊');
    const now = new Date().toISOString();
    const visitId = transaction((db) => {
      const existing = db.prepare('SELECT id FROM visits WHERE appointment_id = ?').get(row.id);
      let id = existing?.id;
      if (!id) {
        const result = db.prepare(
          `INSERT INTO visits
            (patient_id, doctor_id, appointment_id, store_id, date, chief_complaint, exam_result,
             diagnosis, advice, photos, plan_id, plan_step, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, '', '', '', '', '[]', ?, ?, 'draft', ?, ?)`,
        ).run(row.patient_id, row.doctor_id, row.id, row.store_id, row.date, row.plan_id, null, now, now);
        id = Number(result.lastInsertRowid);
      }
      db.prepare("UPDATE appointments SET status='in_progress', in_progress_at=?, updated_at=? WHERE id=?")
        .run(now, now, row.id);
      if (!row.checked_in_at) {
        db.prepare('UPDATE appointments SET checked_in_at=? WHERE id=?').run(now, row.id);
      }
      return id;
    });
    res.json({
      code: 0,
      data: { visitId, appointment: mapAppointment(getAppointmentRow(row.id)) },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
