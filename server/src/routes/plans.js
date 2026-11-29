import express from 'express';
import { all, getDb, one, transaction } from '../db.js';
import { nextCode } from '../lib/codes.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { mapPlan } from '../lib/mappers.js';
import { notify, notifyDoctor, notifyPatientOfAppointment } from '../lib/notify.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { nowIso } from '../domain/time.js';

const router = express.Router();

const PLAN_FROM = `
  FROM treatment_plans tp
  JOIN patients p ON p.id = tp.patient_id
  JOIN users d ON d.id = tp.doctor_id
  JOIN stores s ON s.id = tp.store_id
`;
const PLAN_FIELDS = `
  tp.*, p.name AS patient_name, p.phone AS patient_phone,
  d.name AS doctor_name, d.title AS doctor_title, s.name AS store_name,
  (SELECT COUNT(*) FROM plan_items pi WHERE pi.plan_id = tp.id) AS item_count,
  (SELECT COUNT(DISTINCT pi.step) FROM plan_items pi WHERE pi.plan_id = tp.id) AS step_count,
  (SELECT COUNT(*) FROM plan_items pi JOIN service_items si ON si.id = pi.service_id
     WHERE pi.plan_id = tp.id AND si.is_high_risk = 1) AS high_risk_count,
  (SELECT COUNT(*) FROM consent_records c WHERE c.plan_id = tp.id) AS consent_count
`;

function getPlanRow(id) {
  return one(`SELECT ${PLAN_FIELDS} ${PLAN_FROM} WHERE tp.id = ?`, Number(id));
}

function mapPlanRow(row) {
  if (!row) return null;
  return mapPlan({
    ...row,
    requires_consent: Number(row.high_risk_count || 0) > 0,
    has_consent: Number(row.consent_count || 0) > 0,
  });
}

function assertPlanVisible(user, row) {
  if (!row) throw notFound('治疗方案不存在');
  if (user.role === 'patient' && Number(row.patient_id) !== Number(user.patient_id)) {
    throw forbidden('只能查看自己的治疗方案');
  }
  if (user.role === 'doctor' && Number(row.doctor_id) !== Number(user.id)) {
    throw forbidden('只能查看自己的治疗方案');
  }
  if (user.role === 'front' && Number(row.store_id) !== Number(user.store_id)) {
    throw forbidden('只能查看本门店的治疗方案');
  }
}

function doctorHasPatient(doctorId, patientId) {
  return Boolean(one(
    `SELECT 1 AS ok FROM appointments WHERE doctor_id = ? AND patient_id = ?
     UNION SELECT 1 FROM visits WHERE doctor_id = ? AND patient_id = ? LIMIT 1`,
    Number(doctorId), Number(patientId), Number(doctorId), Number(patientId),
  ));
}

function planItems(planId) {
  return all(
    `SELECT pi.*, si.code AS service_code, si.is_high_risk
     FROM plan_items pi LEFT JOIN service_items si ON si.id = pi.service_id
     WHERE pi.plan_id = ? ORDER BY pi.step, pi.id`,
    Number(planId),
  ).map((row) => ({
    id: row.id,
    serviceId: row.service_id,
    serviceCode: row.service_code,
    name: row.name_snapshot,
    toothCode: row.tooth_code,
    step: row.step,
    quantity: row.quantity,
    unitPriceCents: row.unit_price_cents,
    amountCents: row.amount_cents,
    intervalDays: row.interval_days,
    isHighRisk: Boolean(row.is_high_risk),
  }));
}

function planProgress(planId) {
  const steps = all(
    'SELECT DISTINCT step FROM plan_items WHERE plan_id = ? ORDER BY step',
    Number(planId),
  ).map((row) => Number(row.step));
  const completed = all(
    "SELECT DISTINCT plan_step FROM visits WHERE plan_id = ? AND status='completed' AND plan_step IS NOT NULL",
    Number(planId),
  ).map((row) => Number(row.plan_step));
  return {
    totalSteps: steps.length,
    completedSteps: completed.filter((step) => steps.includes(step)).length,
    completedStepList: completed,
    currentStep: steps.find((step) => !completed.includes(step)) || null,
  };
}

function replacePlanItems(db, planId, items) {
  db.prepare('DELETE FROM plan_items WHERE plan_id = ?').run(planId);
  let total = 0;
  for (const item of items) {
    const service = db.prepare("SELECT * FROM service_items WHERE id = ? AND status='active'").get(Number(item.serviceId));
    if (!service) throw badRequest('诊疗项目不存在或已停用');
    const step = Math.max(1, Number(item.step || 1));
    const quantity = Math.max(1, Number(item.quantity || 1));
    const amount = service.price_cents * quantity;
    total += amount;
    db.prepare(
      `INSERT INTO plan_items (plan_id, service_id, name_snapshot, tooth_code, step, quantity,
        unit_price_cents, amount_cents, interval_days)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      planId, service.id, service.name, String(item.toothCode || '').slice(0, 10), step,
      quantity, service.price_cents, amount, Math.max(0, Number(item.intervalDays || 0)),
    );
  }
  return total;
}

router.get('/', authRequired, (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize || 20)));
    const offset = (page - 1) * pageSize;
    const where = [];
    const params = [];
    if (req.user.role === 'patient') {
      where.push('tp.patient_id = ?');
      params.push(Number(req.user.patient_id));
    } else if (req.user.role === 'doctor') {
      where.push('tp.doctor_id = ?');
      params.push(Number(req.user.id));
    } else if (req.user.role === 'front') {
      where.push('tp.store_id = ?');
      params.push(Number(req.user.store_id));
    } else if (req.query.storeId) {
      where.push('tp.store_id = ?');
      params.push(Number(req.query.storeId));
    }
    if (req.query.patientId) {
      where.push('tp.patient_id = ?');
      params.push(Number(req.query.patientId));
    }
    if (req.query.status) {
      where.push('tp.status = ?');
      params.push(String(req.query.status));
    }
    const clause = where.length ? where.join(' AND ') : '1=1';
    const total = Number(one(`SELECT COUNT(*) AS c FROM treatment_plans tp WHERE ${clause}`, ...params).c);
    const rows = all(
      `SELECT ${PLAN_FIELDS} ${PLAN_FROM} WHERE ${clause}
       ORDER BY tp.created_at DESC, tp.id DESC LIMIT ? OFFSET ?`,
      ...params, pageSize, offset,
    );
    res.json({ code: 0, data: { list: rows.map(mapPlanRow), total, page, pageSize } });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', authRequired, (req, res, next) => {
  try {
    const row = getPlanRow(req.params.id);
    assertPlanVisible(req.user, row);
    const consent = one(
      'SELECT * FROM consent_records WHERE plan_id = ? ORDER BY id DESC LIMIT 1',
      row.id,
    );
    const visits = all(
      `SELECT id, date, diagnosis, plan_step FROM visits WHERE plan_id = ? ORDER BY date, id`,
      row.id,
    );
    res.json({
      code: 0,
      data: {
        plan: mapPlanRow(row),
        items: planItems(row.id),
        consent: consent ? {
          confirmedAt: consent.confirmed_at,
          contentVersion: consent.content_version,
        } : null,
        progress: planProgress(row.id),
        visits,
        canConfirm: req.user.role === 'patient' && row.status === 'draft' && Boolean(row.submitted_at),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.post('/', authRequired, requireRole('doctor'), (req, res, next) => {
  try {
    const patientId = Number(req.body?.patientId);
    if (!patientId) throw badRequest('请选择患者');
    const patient = one('SELECT * FROM patients WHERE id = ?', patientId);
    if (!patient) throw notFound('患者不存在');
    if (!doctorHasPatient(req.user.id, patientId)) throw forbidden('只能为自己接诊的患者创建方案');
    const title = String(req.body?.title || '').trim();
    if (!title) throw badRequest('请输入方案名称');
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!items.length) throw badRequest('请至少添加一个治疗项目');
    const now = nowIso();
    const planId = transaction((db) => {
      const result = db.prepare(
        `INSERT INTO treatment_plans
          (no, patient_id, doctor_id, store_id, title, total_cents, paid_cents, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, 0, 'draft', ?, ?)`,
      ).run(nextCode(db, 'P'), patientId, req.user.id, req.user.store_id, title, now, now);
      const id = Number(result.lastInsertRowid);
      const total = replacePlanItems(db, id, items);
      db.prepare('UPDATE treatment_plans SET total_cents = ? WHERE id = ?').run(total, id);
      return id;
    });
    res.status(201).json({ code: 0, data: { plan: mapPlanRow(getPlanRow(planId)), items: planItems(planId) } });
  } catch (error) {
    next(error);
  }
});

router.put('/:id', authRequired, requireRole('doctor'), (req, res, next) => {
  try {
    const row = getPlanRow(req.params.id);
    assertPlanVisible(req.user, row);
    if (row.status !== 'draft') throw badRequest('已提交或已确认的方案不可修改');
    const title = String(req.body?.title || row.title).trim();
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!items.length) throw badRequest('请至少添加一个治疗项目');
    const now = nowIso();
    transaction((db) => {
      const total = replacePlanItems(db, row.id, items);
      db.prepare('UPDATE treatment_plans SET title=?, total_cents=?, updated_at=? WHERE id=?')
        .run(title, total, now, row.id);
    });
    res.json({ code: 0, data: { plan: mapPlanRow(getPlanRow(row.id)), items: planItems(row.id) } });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/submit', authRequired, requireRole('doctor'), (req, res, next) => {
  try {
    const row = getPlanRow(req.params.id);
    assertPlanVisible(req.user, row);
    if (row.status !== 'draft') throw badRequest('当前方案状态不能提交');
    if (!Number(row.item_count)) throw badRequest('方案还没有治疗项目');
    const now = nowIso();
    getDb().prepare('UPDATE treatment_plans SET submitted_at=?, updated_at=? WHERE id=?').run(now, now, row.id);
    notifyPatientOfAppointment(getDb(), row.patient_id, {
      type: 'plan_pending',
      title: '治疗方案待确认',
      content: `${row.doctor_name} 医生为您提交了「${row.title}」，请查看并确认。`,
      relatedType: 'plan', relatedId: row.id,
    });
    res.json({ code: 0, data: { plan: mapPlanRow(getPlanRow(row.id)) } });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/confirm', authRequired, requireRole('patient'), (req, res, next) => {
  try {
    const row = getPlanRow(req.params.id);
    assertPlanVisible(req.user, row);
    if (row.status !== 'draft') throw conflict('该方案当前不能确认');
    if (!row.submitted_at) throw conflict('医生尚未提交方案，请稍后再试');
    const highRisk = Number(row.high_risk_count || 0) > 0;
    if (highRisk && !req.body?.consent) throw badRequest('含高风险项目，请先阅读并勾选知情同意');
    const now = nowIso();
    transaction((db) => {
      if (highRisk) {
        db.prepare(
          `INSERT INTO consent_records (plan_id, patient_user_id, content_version, confirmed_at)
           VALUES (?, ?, 'v1', ?)`,
        ).run(row.id, req.user.id, now);
      }
      db.prepare("UPDATE treatment_plans SET status='agreed', confirmed_at=?, updated_at=? WHERE id=?")
        .run(now, now, row.id);
    });
    notifyDoctor(getDb(), row.doctor_id, {
      type: 'plan_confirmed',
      title: '患者已确认方案',
      content: `${row.patient_name} 已确认「${row.title}」。`,
      relatedType: 'plan', relatedId: row.id,
    });
    res.json({ code: 0, data: { plan: mapPlanRow(getPlanRow(row.id)) } });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/reject', authRequired, requireRole('patient'), (req, res, next) => {
  try {
    const row = getPlanRow(req.params.id);
    assertPlanVisible(req.user, row);
    if (row.status !== 'draft') throw conflict('该方案当前不能拒绝');
    const reason = String(req.body?.reason || '患者暂不接受该方案').slice(0, 200);
    const now = nowIso();
    getDb().prepare("UPDATE treatment_plans SET status='rejected', rejected_reason=?, updated_at=? WHERE id=?")
      .run(reason, now, row.id);
    notifyDoctor(getDb(), row.doctor_id, {
      type: 'plan_rejected',
      title: '患者未接受方案',
      content: `${row.patient_name} 拒绝了「${row.title}」。原因：${reason}`,
      relatedType: 'plan', relatedId: row.id,
    });
    res.json({ code: 0, data: { plan: mapPlanRow(getPlanRow(row.id)) } });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/terminate', authRequired, requireRole('doctor', 'admin'), (req, res, next) => {
  try {
    const row = getPlanRow(req.params.id);
    assertPlanVisible(req.user, row);
    if (!['agreed', 'active'].includes(row.status)) throw badRequest('只有已同意或执行中的方案可以终止');
    const reason = String(req.body?.reason || '治疗方案终止').slice(0, 200);
    const now = nowIso();
    getDb().prepare("UPDATE treatment_plans SET status='terminated', terminated_reason=?, updated_at=? WHERE id=?")
      .run(reason, now, row.id);
    notifyPatientOfAppointment(getDb(), row.patient_id, {
      type: 'plan_terminated',
      title: '治疗方案已终止',
      content: `「${row.title}」已终止。原因：${reason}`,
      relatedType: 'plan', relatedId: row.id,
    });
    res.json({ code: 0, data: { plan: mapPlanRow(getPlanRow(row.id)) } });
  } catch (error) {
    next(error);
  }
});

export default router;
