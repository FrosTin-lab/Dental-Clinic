import express from 'express';
import { all, getDb, one, transaction } from '../db.js';
import { addDays, dateRange, eachSlot, nowIso, todayStr, toMin, weekdayOf } from '../domain/time.js';
import { generateShifts } from '../domain/schedule.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { mapScheduleRequest, mapShift, mapTemplate } from '../lib/mappers.js';
import { notify, notifyDoctor, notifyFrontOfStore, notifyPatientOfAppointment } from '../lib/notify.js';
import { audit } from '../lib/audit.js';
import { authRequired, requireRole } from '../middleware/auth.js';

const router = express.Router();

const SHIFT_FROM = `
  FROM roster_shifts rs
  JOIN users d ON d.id = rs.doctor_id
  JOIN stores s ON s.id = rs.store_id
`;
const SHIFT_FIELDS = `
  rs.*, d.name AS doctor_name, d.title AS doctor_title, s.name AS store_name,
  (SELECT COUNT(*) FROM appointments a
     WHERE a.doctor_id = rs.doctor_id AND a.date = rs.date AND a.period = rs.period
       AND a.status IN ('pending','confirmed','checked_in','in_progress')) AS appointment_count
`;

function getShiftRow(id) {
  return one(`SELECT ${SHIFT_FIELDS} ${SHIFT_FROM} WHERE rs.id = ?`, Number(id));
}

function shiftWhere(req) {
  const where = [];
  const params = [];
  if (req.user.role === 'front') {
    where.push('rs.store_id = ?');
    params.push(Number(req.user.store_id));
  } else if (req.user.role === 'doctor') {
    where.push('rs.doctor_id = ?');
    params.push(Number(req.user.id));
  } else if (req.query.storeId) {
    where.push('rs.store_id = ?');
    params.push(Number(req.query.storeId));
  }
  if (req.query.doctorId) {
    where.push('rs.doctor_id = ?');
    params.push(Number(req.query.doctorId));
  }
  return { clause: where.length ? where.join(' AND ') : '1=1', params };
}

function activeAppointmentsOfShift(db, shift) {
  return db.prepare(
    `SELECT * FROM appointments
     WHERE doctor_id = ? AND date = ? AND period = ?
       AND status IN ('pending','confirmed','checked_in','in_progress')`,
  ).all(shift.doctor_id, shift.date, shift.period);
}

function cancelAppointments(db, appointments, reason, actorId, now) {
  const stmt = db.prepare(
    "UPDATE appointments SET status='cancelled', cancel_reason=?, cancelled_by=?, updated_at=? WHERE id=?",
  );
  for (const appointment of appointments) {
    stmt.run(reason, actorId, now, appointment.id);
  }
}

function notifyAffected(appointments, reason) {
  for (const appointment of appointments) {
    notifyPatientOfAppointment(getDb(), appointment.patient_id, {
      type: 'appointment_cancelled',
      title: '预约改期通知',
      content: `因医生排班调整，您 ${appointment.date} ${appointment.start_time} 的预约需要改期，请重新预约或联系前台。`,
      relatedType: 'appointment', relatedId: appointment.id,
    });
  }
}

function assertTemplateAccess(user, row) {
  if (user.role === 'admin') return;
  if (user.role === 'front' && Number(row.store_id) !== Number(user.store_id)) throw forbidden('只能查看本门店排班');
  if (user.role === 'doctor' && Number(row.doctor_id) !== Number(user.id)) throw forbidden('只能查看自己的排班');
}

// ---------- 排班模板 ----------
router.get('/templates', authRequired, requireRole('front', 'doctor', 'admin'), (req, res, next) => {
  try {
    const where = [];
    const params = [];
    if (req.user.role === 'front') {
      where.push('t.store_id = ?');
      params.push(Number(req.user.store_id));
    } else if (req.user.role === 'doctor') {
      where.push('t.doctor_id = ?');
      params.push(Number(req.user.id));
    } else if (req.query.storeId) {
      where.push('t.store_id = ?');
      params.push(Number(req.query.storeId));
    }
    if (req.query.doctorId) {
      where.push('t.doctor_id = ?');
      params.push(Number(req.query.doctorId));
    }
    const clause = where.length ? where.join(' AND ') : '1=1';
    const rows = all(
      `SELECT t.*, d.name AS doctor_name, d.title AS doctor_title, s.name AS store_name
       FROM schedule_templates t
       JOIN users d ON d.id = t.doctor_id
       JOIN stores s ON s.id = t.store_id
       WHERE ${clause}
       ORDER BY t.store_id, t.doctor_id, t.weekday, t.period`,
      ...params,
    );
    res.json({ code: 0, data: { list: rows.map(mapTemplate) } });
  } catch (error) {
    next(error);
  }
});

function validateTemplateBody(body) {
  const weekday = Number(body.weekday);
  if (!(weekday >= 1 && weekday <= 7)) throw badRequest('星期取值应为 1-7');
  const period = body.period === 'PM' ? 'PM' : 'AM';
  const startTime = String(body.startTime || '');
  const endTime = String(body.endTime || '');
  if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) throw badRequest('时间格式应为 HH:MM');
  if (toMin(endTime) <= toMin(startTime)) throw badRequest('结束时间必须晚于开始时间');
  const effectiveFrom = String(body.effectiveFrom || todayStr());
  const effectiveTo = String(body.effectiveTo || addDays(effectiveFrom, 90));
  if (effectiveTo < effectiveFrom) throw badRequest('生效结束日期不能早于开始日期');
  return {
    weekday, period, startTime, endTime,
    slotMinutes: Math.max(10, Math.min(120, Number(body.slotMinutes || 30))),
    effectiveFrom, effectiveTo,
  };
}

router.post('/templates', authRequired, requireRole('admin'), (req, res, next) => {
  try {
    const doctorId = Number(req.body?.doctorId);
    const doctor = one("SELECT * FROM users WHERE id = ? AND role='doctor'", doctorId);
    if (!doctor) throw notFound('牙医不存在');
    const fields = validateTemplateBody(req.body || {});
    const storeId = Number(req.body?.storeId || doctor.store_id);
    const now = nowIso();
    try {
      const result = getDb().prepare(
        `INSERT INTO schedule_templates
          (doctor_id, store_id, weekday, period, start_time, end_time, slot_minutes,
           effective_from, effective_to, status, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      ).run(
        doctorId, storeId, fields.weekday, fields.period, fields.startTime, fields.endTime,
        fields.slotMinutes, fields.effectiveFrom, fields.effectiveTo, req.user.id, now,
      );
      res.status(201).json({ code: 0, data: { template: mapTemplate(one(
        `SELECT t.*, d.name AS doctor_name, d.title AS doctor_title, s.name AS store_name
         FROM schedule_templates t JOIN users d ON d.id=t.doctor_id JOIN stores s ON s.id=t.store_id
         WHERE t.id = ?`, Number(result.lastInsertRowid),
      )) } });
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) throw conflict('同一医生同一天同一时段的模板已存在');
      throw error;
    }
  } catch (error) {
    next(error);
  }
});

router.put('/templates/:id', authRequired, requireRole('admin'), (req, res, next) => {
  try {
    const row = one('SELECT * FROM schedule_templates WHERE id = ?', Number(req.params.id));
    if (!row) throw notFound('排班模板不存在');
    const fields = validateTemplateBody({
      weekday: row.weekday,
      period: row.period,
      startTime: row.start_time,
      endTime: row.end_time,
      slotMinutes: row.slot_minutes,
      effectiveFrom: row.effective_from,
      effectiveTo: row.effective_to,
      ...req.body,
    });
    const now = nowIso();
    getDb().prepare(
      `UPDATE schedule_templates SET weekday=?, period=?, start_time=?, end_time=?, slot_minutes=?,
       effective_from=?, effective_to=?, status=? WHERE id=?`,
    ).run(
      fields.weekday, fields.period, fields.startTime, fields.endTime, fields.slotMinutes,
      fields.effectiveFrom, fields.effectiveTo,
      req.body?.status === 'disabled' ? 'disabled' : row.status, row.id,
    );
    res.json({ code: 0, data: { template: mapTemplate(one(
      `SELECT t.*, d.name AS doctor_name, d.title AS doctor_title, s.name AS store_name
       FROM schedule_templates t JOIN users d ON d.id=t.doctor_id JOIN stores s ON s.id=t.store_id
       WHERE t.id = ?`, row.id,
    )) } });
  } catch (error) {
    next(error);
  }
});

router.delete('/templates/:id', authRequired, requireRole('admin'), (req, res, next) => {
  try {
    const row = one('SELECT * FROM schedule_templates WHERE id = ?', Number(req.params.id));
    if (!row) throw notFound('排班模板不存在');
    getDb().prepare("UPDATE schedule_templates SET status='disabled' WHERE id=?").run(row.id);
    res.json({ code: 0, data: { ok: true } });
  } catch (error) {
    next(error);
  }
});

router.post('/generate', authRequired, requireRole('admin'), (req, res, next) => {
  try {
    const from = String(req.body?.from || todayStr());
    const to = String(req.body?.to || addDays(from, 13));
    if (to < from) throw badRequest('结束日期不能早于开始日期');
    if (dateRange(from, to).length > 92) throw badRequest('单次最多生成 92 天');
    const templates = all(
      `SELECT * FROM schedule_templates WHERE status='active'
       ${req.body?.storeId ? 'AND store_id = ?' : ''}`,
      ...(req.body?.storeId ? [Number(req.body.storeId)] : []),
    );
    if (!templates.length) throw badRequest('没有可用的排班模板');
    let created = 0;
    let skipped = 0;
    const now = nowIso();
    transaction((db) => {
      const stmt = db.prepare(
        `INSERT OR IGNORE INTO roster_shifts
          (doctor_id, store_id, date, period, start_time, end_time, status, source, template_id, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'on', 'template', ?, '', ?)`,
      );
      for (const template of templates) {
        for (const shift of generateShifts(template, from, to)) {
          const result = stmt.run(
            shift.doctorId, shift.storeId, shift.date, shift.period,
            shift.startTime, shift.endTime, shift.templateId, now,
          );
          if (result.changes) created += 1;
          else skipped += 1;
        }
      }
    });
    audit(req.user, 'schedule.generate', 'roster_shift', null, `${from}~${to} created=${created}`);
    res.json({ code: 0, data: { from, to, created, skipped } });
  } catch (error) {
    next(error);
  }
});

// ---------- 值班表 ----------
router.get('/roster', authRequired, requireRole('front', 'doctor', 'admin'), (req, res, next) => {
  try {
    const from = String(req.query.dateFrom || todayStr());
    const to = String(req.query.dateTo || addDays(from, 6));
    if (dateRange(from, to).length > 31) throw badRequest('查询范围最多 31 天');
    const scope = shiftWhere(req);
    const where = [scope.clause, 'rs.date >= ?', 'rs.date <= ?'];
    const params = [...scope.params, from, to];
    const rows = all(
      `SELECT ${SHIFT_FIELDS} ${SHIFT_FROM}
       WHERE ${where.join(' AND ')}
       ORDER BY rs.date, rs.period, rs.start_time, rs.doctor_id`,
      ...params,
    );
    res.json({ code: 0, data: { list: rows.map(mapShift), dateFrom: from, dateTo: to } });
  } catch (error) {
    next(error);
  }
});

router.post('/shifts', authRequired, requireRole('admin'), (req, res, next) => {
  try {
    const doctor = one(
      "SELECT * FROM users WHERE id = ? AND role='doctor' AND status='active'",
      Number(req.body?.doctorId),
    );
    if (!doctor) throw notFound('牙医不存在');
    const date = String(req.body?.date || '');
    const period = req.body?.period === 'PM' ? 'PM' : 'AM';
    const startTime = String(req.body?.startTime || '');
    const endTime = String(req.body?.endTime || '');
    if (!date || toMin(endTime) <= toMin(startTime)) throw badRequest('请填写正确的日期与时间');
    const existing = one(
      'SELECT * FROM roster_shifts WHERE doctor_id = ? AND date = ? AND period = ?',
      doctor.id, date, period,
    );
    if (existing) throw conflict('该医生当日该时段已有值班安排');
    const now = nowIso();
    const result = getDb().prepare(
      `INSERT INTO roster_shifts (doctor_id, store_id, date, period, start_time, end_time, status, source, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'on', 'override', ?, ?)`,
    ).run(doctor.id, doctor.store_id, date, period, startTime, endTime, String(req.body?.note || ''), now);
    res.status(201).json({ code: 0, data: { shift: mapShift(getShiftRow(Number(result.lastInsertRowid))) } });
  } catch (error) {
    next(error);
  }
});

router.post('/shifts/:id/suspend', authRequired, requireRole('admin'), (req, res, next) => {
  try {
    const shift = one('SELECT * FROM roster_shifts WHERE id = ?', Number(req.params.id));
    if (!shift) throw notFound('班次不存在');
    const now = nowIso();
    let affected = [];
    transaction((db) => {
      db.prepare("UPDATE roster_shifts SET status='suspended' WHERE id=?").run(shift.id);
      affected = activeAppointmentsOfShift(db, shift);
      cancelAppointments(db, affected, '医生停诊，预约已取消', req.user.id, now);
    });
    notifyAffected(affected, '医生停诊');
    audit(req.user, 'schedule.suspend', 'roster_shift', shift.id, `affected=${affected.length}`);
    notifyFrontOfStore(getDb(), shift.store_id, {
      type: 'reschedule_task',
      title: '停诊待改约',
      content: `${affected.length} 条预约因停诊被取消，请跟进改约。`,
      relatedType: 'shift', relatedId: shift.id,
    });
    res.json({ code: 0, data: { affected: affected.length } });
  } catch (error) {
    next(error);
  }
});

router.post('/requests', authRequired, requireRole('doctor'), (req, res, next) => {
  try {
    const type = req.body?.type;
    if (!['leave', 'swap', 'extra'].includes(type)) throw badRequest('申请类型不正确');
    const targetDate = String(req.body?.targetDate || '');
    const targetPeriod = req.body?.targetPeriod === 'PM' ? 'PM' : 'AM';
    const targetStart = String(req.body?.targetStartTime || '');
    const targetEnd = String(req.body?.targetEndTime || '');
    if (!targetDate || !/^\d{2}:\d{2}$/.test(targetStart) || !/^\d{2}:\d{2}$/.test(targetEnd)) {
      throw badRequest('请填写完整的日期与时间');
    }
    if (toMin(targetEnd) <= toMin(targetStart)) throw badRequest('结束时间必须晚于开始时间');
    if (targetDate < todayStr()) throw badRequest('不能申请过去的日期');
    const duplicate = one(
      "SELECT id FROM schedule_requests WHERE doctor_id = ? AND target_date = ? AND target_period = ? AND status='pending'",
      req.user.id, targetDate, targetPeriod,
    );
    if (duplicate) throw conflict('该时段已有待审批申请，请勿重复提交');

    let fromShift = null;
    if (type === 'leave' || type === 'swap') {
      const fromShiftId = type === 'swap' ? Number(req.body?.fromShiftId) : null;
      fromShift = fromShiftId
        ? one('SELECT * FROM roster_shifts WHERE id = ? AND doctor_id = ?', fromShiftId, req.user.id)
        : one(
          "SELECT * FROM roster_shifts WHERE doctor_id = ? AND date = ? AND period = ? AND status='on'",
          req.user.id, targetDate, targetPeriod,
        );
      if (!fromShift) throw badRequest('没有找到对应的在岗班次');
    }
    if (type === 'extra') {
      const existing = one(
        'SELECT id FROM roster_shifts WHERE doctor_id = ? AND date = ? AND period = ?',
        req.user.id, targetDate, targetPeriod,
      );
      if (existing) throw conflict('该时段已有值班安排，无需新增');
    }
    const affected = fromShift
      ? Number(one(
        `SELECT COUNT(*) AS c FROM appointments
         WHERE doctor_id = ? AND date = ? AND period = ?
           AND status IN ('pending','confirmed','checked_in','in_progress')`,
        req.user.id, fromShift.date, fromShift.period,
      ).c)
      : 0;
    const now = nowIso();
    const result = getDb().prepare(
      `INSERT INTO schedule_requests
        (doctor_id, store_id, type, from_shift_id, target_date, target_period, target_start_time,
         target_end_time, reason, status, affected_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    ).run(
      req.user.id, req.user.store_id, type, fromShift?.id || null, targetDate, targetPeriod,
      targetStart, targetEnd, String(req.body?.reason || '').slice(0, 200), affected, now,
    );
    const requestId = Number(result.lastInsertRowid);
    for (const admin of all("SELECT id FROM users WHERE role='admin' AND status='active'")) {
      notify(getDb(), {
        userId: admin.id,
        type: 'schedule_request',
        title: '新的排班申请',
        content: `${req.user.name} 提交了${type === 'leave' ? '请假' : type === 'swap' ? '调班' : '新增班次'}申请，请审批。`,
        relatedType: 'schedule_request', relatedId: requestId,
      });
    }
    res.status(201).json({ code: 0, data: { request: mapScheduleRequest(one(
      `SELECT r.*, d.name AS doctor_name, d.title AS doctor_title, s.name AS store_name
       FROM schedule_requests r JOIN users d ON d.id=r.doctor_id JOIN stores s ON s.id=r.store_id
       WHERE r.id = ?`, requestId,
    )) } });
  } catch (error) {
    next(error);
  }
});

router.get('/requests', authRequired, requireRole('doctor', 'admin'), (req, res, next) => {
  try {
    const where = [];
    const params = [];
    if (req.user.role === 'doctor') {
      where.push('r.doctor_id = ?');
      params.push(Number(req.user.id));
    } else if (req.query.storeId) {
      where.push('r.store_id = ?');
      params.push(Number(req.query.storeId));
    }
    if (req.query.status) {
      where.push('r.status = ?');
      params.push(String(req.query.status));
    }
    const clause = where.length ? where.join(' AND ') : '1=1';
    const rows = all(
      `SELECT r.*, d.name AS doctor_name, d.title AS doctor_title, s.name AS store_name,
              rv.name AS reviewer_name, fs.date AS from_shift_date, fs.period AS from_shift_period
       FROM schedule_requests r
       JOIN users d ON d.id = r.doctor_id
       JOIN stores s ON s.id = r.store_id
       LEFT JOIN users rv ON rv.id = r.reviewed_by
       LEFT JOIN roster_shifts fs ON fs.id = r.from_shift_id
       WHERE ${clause}
       ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC`,
      ...params,
    );
    res.json({ code: 0, data: { list: rows.map(mapScheduleRequest) } });
  } catch (error) {
    next(error);
  }
});

router.get('/requests/:id', authRequired, requireRole('doctor', 'admin'), (req, res, next) => {
  try {
    const row = one(
      `SELECT r.*, d.name AS doctor_name, d.title AS doctor_title, s.name AS store_name,
              rv.name AS reviewer_name, fs.date AS from_shift_date, fs.period AS from_shift_period
       FROM schedule_requests r
       JOIN users d ON d.id = r.doctor_id
       JOIN stores s ON s.id = r.store_id
       LEFT JOIN users rv ON rv.id = r.reviewed_by
       LEFT JOIN roster_shifts fs ON fs.id = r.from_shift_id
       WHERE r.id = ?`, Number(req.params.id),
    );
    if (!row) throw notFound('申请不存在');
    if (req.user.role === 'doctor' && Number(row.doctor_id) !== Number(req.user.id)) throw forbidden('只能查看自己的申请');
    res.json({ code: 0, data: { request: mapScheduleRequest(row) } });
  } catch (error) {
    next(error);
  }
});

router.post('/requests/:id/approve', authRequired, requireRole('admin'), (req, res, next) => {
  try {
    const request = one('SELECT * FROM schedule_requests WHERE id = ?', Number(req.params.id));
    if (!request) throw notFound('申请不存在');
    if (request.status !== 'pending') throw badRequest('该申请已处理');
    const now = nowIso();
    let affected = [];
    let createdShiftId = null;
    transaction((db) => {
      if (request.type === 'leave' || request.type === 'swap') {
        const shift = request.from_shift_id
          ? db.prepare('SELECT * FROM roster_shifts WHERE id = ?').get(request.from_shift_id)
          : db.prepare(
            "SELECT * FROM roster_shifts WHERE doctor_id=? AND date=? AND period=? AND status='on'",
            request.doctor_id, request.target_date, request.target_period,
          ).get();
        if (!shift) throw badRequest('原班次已不存在，无法审批');
        affected = activeAppointmentsOfShift(db, shift);
        cancelAppointments(db, affected, '医生排班调整，预约已取消', req.user.id, now);
        db.prepare("UPDATE roster_shifts SET status=? WHERE id=?")
          .run(request.type === 'leave' ? 'leave' : 'swapped', shift.id);
      }
      if (request.type === 'swap' || request.type === 'extra') {
        const existing = db.prepare(
          'SELECT * FROM roster_shifts WHERE doctor_id=? AND date=? AND period=?',
          request.doctor_id, request.target_date, request.target_period,
        ).get();
        if (existing) {
          db.prepare(
            "UPDATE roster_shifts SET start_time=?, end_time=?, status='on', source='override', note=? WHERE id=?",
          ).run(request.target_start_time, request.target_end_time, '管理员审批调整', existing.id);
          createdShiftId = existing.id;
        } else {
          const result = db.prepare(
            `INSERT INTO roster_shifts
              (doctor_id, store_id, date, period, start_time, end_time, status, source, note, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 'on', 'override', ?, ?)`,
          ).run(
            request.doctor_id, request.store_id, request.target_date, request.target_period,
            request.target_start_time, request.target_end_time, '管理员审批新增', now,
          );
          createdShiftId = Number(result.lastInsertRowid);
        }
      }
      db.prepare(
        "UPDATE schedule_requests SET status='approved', reviewed_by=?, reviewed_at=?, review_note=?, affected_count=? WHERE id=?",
      ).run(req.user.id, now, String(req.body?.note || '').slice(0, 200), affected.length, request.id);
    });
    notifyAffected(affected, '医生排班调整');
    notifyDoctor(getDb(), request.doctor_id, {
      type: 'schedule_approved',
      title: '排班申请已通过',
      content: `您的${request.type === 'leave' ? '请假' : request.type === 'swap' ? '调班' : '新增班次'}申请已通过。`,
      relatedType: 'schedule_request', relatedId: request.id,
    });
    if (affected.length) {
      notifyFrontOfStore(getDb(), request.store_id, {
        type: 'reschedule_task',
        title: '排班变更待改约',
        content: `${affected.length} 条预约因医生排班调整被取消，请跟进改约。`,
        relatedType: 'schedule_request', relatedId: request.id,
      });
    }
    audit(req.user, 'schedule.approve', 'schedule_request', request.id, `affected=${affected.length}`);
    const updated = one(
      `SELECT r.*, d.name AS doctor_name, d.title AS doctor_title, s.name AS store_name,
              rv.name AS reviewer_name, fs.date AS from_shift_date, fs.period AS from_shift_period
       FROM schedule_requests r JOIN users d ON d.id=r.doctor_id JOIN stores s ON s.id=r.store_id
       LEFT JOIN users rv ON rv.id=r.reviewed_by LEFT JOIN roster_shifts fs ON fs.id=r.from_shift_id
       WHERE r.id = ?`, request.id,
    );
    res.json({ code: 0, data: { request: mapScheduleRequest(updated), affected: affected.length, createdShiftId } });
  } catch (error) {
    next(error);
  }
});

router.post('/requests/:id/reject', authRequired, requireRole('admin'), (req, res, next) => {
  try {
    const request = one('SELECT * FROM schedule_requests WHERE id = ?', Number(req.params.id));
    if (!request) throw notFound('申请不存在');
    if (request.status !== 'pending') throw badRequest('该申请已处理');
    const now = nowIso();
    getDb().prepare(
      "UPDATE schedule_requests SET status='rejected', reviewed_by=?, reviewed_at=?, review_note=? WHERE id=?",
    ).run(req.user.id, now, String(req.body?.note || '').slice(0, 200), request.id);
    audit(req.user, 'schedule.reject', 'schedule_request', request.id, String(req.body?.note || ''));
    notifyDoctor(getDb(), request.doctor_id, {
      type: 'schedule_rejected',
      title: '排班申请被驳回',
      content: `您的申请被驳回。${req.body?.note ? `原因：${req.body.note}` : ''}`,
      relatedType: 'schedule_request', relatedId: request.id,
    });
    res.json({ code: 0, data: { ok: true } });
  } catch (error) {
    next(error);
  }
});

export default router;
