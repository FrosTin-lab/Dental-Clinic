import express from 'express';
import { all, getDb, one, transaction } from '../db.js';
import { nextCode } from '../lib/codes.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { mapVisit, mapVisitItem } from '../lib/mappers.js';
import { notify, notifyFrontOfStore, notifyPatientOfAppointment } from '../lib/notify.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { nowIso, todayStr } from '../domain/time.js';

const router = express.Router();

const VISIT_FROM = `
  FROM visits v
  JOIN patients p ON p.id = v.patient_id
  JOIN users d ON d.id = v.doctor_id
  JOIN stores s ON s.id = v.store_id
  LEFT JOIN bills b ON b.visit_id = v.id
`;
const VISIT_FIELDS = `
  v.*, p.name AS patient_name, p.allergy AS patient_allergy, p.birth_date AS patient_birth,
  d.name AS doctor_name, s.name AS store_name,
  b.id AS bill_id, b.status AS bill_status
`;

function getVisitRow(id) {
  return one(`SELECT ${VISIT_FIELDS} ${VISIT_FROM} WHERE v.id = ?`, Number(id));
}

function assertVisitVisible(user, row) {
  if (!row) throw notFound('就诊记录不存在');
  if (user.role === 'patient' && Number(row.patient_id) !== Number(user.patient_id)) {
    throw forbidden('只能查看自己的病历');
  }
  if (user.role === 'doctor' && Number(row.doctor_id) !== Number(user.id)) {
    throw forbidden('只能查看自己接诊的病历');
  }
  if (user.role === 'front' && Number(row.store_id) !== Number(user.store_id)) {
    throw forbidden('只能查看本门店的病历');
  }
}

function visitWhere(req) {
  const user = req.user;
  const where = [];
  const params = [];
  if (user.role === 'patient') {
    where.push('v.patient_id = ?');
    params.push(Number(user.patient_id));
  } else if (user.role === 'doctor') {
    where.push('v.doctor_id = ?');
    params.push(Number(user.id));
  } else if (user.role === 'front') {
    where.push('v.store_id = ?');
    params.push(Number(user.store_id));
  } else if (req.query.storeId) {
    where.push('v.store_id = ?');
    params.push(Number(req.query.storeId));
  }
  if (req.query.patientId) {
    where.push('v.patient_id = ?');
    params.push(Number(req.query.patientId));
  }
  if (req.query.dateFrom) {
    where.push('v.date >= ?');
    params.push(String(req.query.dateFrom));
  }
  if (req.query.dateTo) {
    where.push('v.date <= ?');
    params.push(String(req.query.dateTo));
  }
  if (req.query.status) {
    where.push('v.status = ?');
    params.push(String(req.query.status));
  }
  return { clause: where.length ? where.join(' AND ') : '1=1', params };
}

function loadVisitExtras(visitId) {
  const db = getDb();
  const toothExams = db.prepare(
    'SELECT tooth_code, result, suggestion FROM tooth_exams WHERE visit_id = ? ORDER BY id',
  ).all(visitId).map((row) => ({
    toothCode: row.tooth_code, result: row.result, suggestion: row.suggestion,
  }));
  const items = db.prepare(
    'SELECT * FROM visit_items WHERE visit_id = ? ORDER BY id',
  ).all(visitId).map(mapVisitItem);
  const plan = db.prepare(
    'SELECT id, no, title, status, total_cents, paid_cents FROM treatment_plans WHERE id = ?',
  ).get(one('SELECT plan_id FROM visits WHERE id = ?', visitId)?.plan_id || 0);
  return { toothExams, items, plan: plan || null };
}

router.get('/', authRequired, (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize || 20)));
    const offset = (page - 1) * pageSize;
    const { clause, params } = visitWhere(req);
    const total = Number(one(`SELECT COUNT(*) AS c ${VISIT_FROM} WHERE ${clause}`, ...params).c);
    const rows = all(
      `SELECT ${VISIT_FIELDS} ${VISIT_FROM} WHERE ${clause}
       ORDER BY v.date DESC, v.id DESC LIMIT ? OFFSET ?`,
      ...params, pageSize, offset,
    );
    res.json({
      code: 0,
      data: { list: rows.map(mapVisit), total, page, pageSize },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', authRequired, (req, res, next) => {
  try {
    const row = getVisitRow(req.params.id);
    assertVisitVisible(req.user, row);
    res.json({ code: 0, data: { visit: mapVisit(row), ...loadVisitExtras(row.id) } });
  } catch (error) {
    next(error);
  }
});

function saveVisitContent(db, visitId, body) {
  const toothExams = Array.isArray(body.toothExams) ? body.toothExams : [];
  const items = Array.isArray(body.items) ? body.items : [];
  db.prepare('DELETE FROM tooth_exams WHERE visit_id = ?').run(visitId);
  const usedTeeth = new Set();
  for (const exam of toothExams) {
    const toothCode = String(exam.toothCode || '').trim();
    if (!toothCode || usedTeeth.has(toothCode)) continue;
    usedTeeth.add(toothCode);
    db.prepare('INSERT INTO tooth_exams (visit_id, tooth_code, result, suggestion) VALUES (?, ?, ?, ?)')
      .run(visitId, toothCode, String(exam.result || '').slice(0, 50), String(exam.suggestion || '').slice(0, 200));
  }
  db.prepare('DELETE FROM visit_items WHERE visit_id = ?').run(visitId);
  for (const item of items) {
    const service = db.prepare("SELECT * FROM service_items WHERE id = ? AND status='active'").get(Number(item.serviceId));
    if (!service) throw badRequest('诊疗项目不存在或已停用');
    const quantity = Math.max(1, Number(item.quantity || 1));
    const amount = service.price_cents * quantity;
    db.prepare(
      `INSERT INTO visit_items (visit_id, service_id, name_snapshot, tooth_code, quantity, unit_price_cents, amount_cents)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      visitId, service.id, service.name, String(item.toothCode || '').slice(0, 10),
      quantity, service.price_cents, amount,
    );
  }
}

router.put('/:id', authRequired, requireRole('doctor'), (req, res, next) => {
  try {
    const row = getVisitRow(req.params.id);
    assertVisitVisible(req.user, row);
    if (row.status !== 'draft') throw badRequest('已完成的病历不可直接修改');
    const body = req.body || {};
    const now = nowIso();
    transaction((db) => {
      db.prepare(
        `UPDATE visits SET chief_complaint=?, exam_result=?, diagnosis=?, advice=?, photos=?, updated_at=?
         WHERE id=?`,
      ).run(
        String(body.chiefComplaint ?? row.chief_complaint).slice(0, 500),
        String(body.examResult ?? row.exam_result).slice(0, 1000),
        String(body.diagnosis ?? row.diagnosis).slice(0, 500),
        String(body.advice ?? row.advice).slice(0, 1000),
        JSON.stringify(Array.isArray(body.photos) ? body.photos.filter((p) => typeof p === 'string').slice(0, 6) : JSON.parse(row.photos || '[]')),
        now, row.id,
      );
      saveVisitContent(db, row.id, body);
    });
    const updated = getVisitRow(row.id);
    res.json({ code: 0, data: { visit: mapVisit(updated), ...loadVisitExtras(row.id) } });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/photos', authRequired, requireRole('doctor'), (req, res, next) => {
  try {
    const row = getVisitRow(req.params.id);
    assertVisitVisible(req.user, row);
    const photos = Array.isArray(req.body?.photos)
      ? req.body.photos.filter((p) => typeof p === 'string' && p.startsWith('/uploads/')).slice(0, 6)
      : [];
    getDb().prepare('UPDATE visits SET photos=?, updated_at=? WHERE id=?')
      .run(JSON.stringify(photos), nowIso(), row.id);
    res.json({ code: 0, data: { photos } });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/complete', authRequired, requireRole('doctor'), (req, res, next) => {
  try {
    const row = getVisitRow(req.params.id);
    assertVisitVisible(req.user, row);
    if (row.status !== 'draft') throw badRequest('该病历已完成，不能重复提交');
    const db = getDb();
    const items = db.prepare('SELECT * FROM visit_items WHERE visit_id = ?').all(row.id);
    const total = items.reduce((sum, item) => sum + Number(item.amount_cents), 0);
    const now = nowIso();
    let billId = null;
    let planCompleted = false;

    transaction((dbConn) => {
      dbConn.prepare("UPDATE visits SET status='completed', updated_at=? WHERE id=?").run(now, row.id);
      if (row.appointment_id) {
        dbConn.prepare("UPDATE appointments SET status='completed', completed_at=?, updated_at=? WHERE id=?")
          .run(now, now, row.appointment_id);
      }
      if (total > 0) {
        const existing = dbConn.prepare('SELECT id FROM bills WHERE visit_id = ?').get(row.id);
        if (existing) {
          billId = existing.id;
        } else {
          const billNo = nextCode(dbConn, 'B', todayStr());
          const result = dbConn.prepare(
            `INSERT INTO bills (no, type, patient_id, visit_id, plan_id, store_id, total_cents,
              discount_cents, deposit_cents, payable_cents, status, created_by, created_at)
             VALUES (?, 'treatment', ?, ?, ?, ?, ?, 0, 0, ?, 'unpaid', ?, ?)`,
          ).run(billNo, row.patient_id, row.id, row.plan_id, row.store_id, total, total, req.user.id, now);
          billId = Number(result.lastInsertRowid);
          for (const item of items) {
            dbConn.prepare(
              `INSERT INTO bill_items (bill_id, service_id, name_snapshot, tooth_code, quantity, unit_price_cents, amount_cents)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
            ).run(billId, item.service_id, item.name_snapshot, item.tooth_code, item.quantity, item.unit_price_cents, item.amount_cents);
          }
        }
      }
      if (row.plan_id) {
        const plan = dbConn.prepare('SELECT * FROM treatment_plans WHERE id = ?').get(row.plan_id);
        if (plan) {
          const steps = dbConn.prepare('SELECT DISTINCT step FROM plan_items WHERE plan_id = ? ORDER BY step').all(plan.id);
          const step = Number(row.plan_step || 1);
          const isLast = steps.length === 0 || step >= Number(steps[steps.length - 1].step);
          const nextStatus = isLast ? 'completed' : 'active';
          planCompleted = isLast;
          dbConn.prepare('UPDATE treatment_plans SET status=?, updated_at=? WHERE id=?').run(nextStatus, now, plan.id);
        }
      }
    });

    notifyPatientOfAppointment(getDb(), row.patient_id, {
      type: 'visit_completed',
      title: '就诊完成',
      content: billId
        ? `您 ${row.date} 的就诊已完成，本次费用待前台结算，可在「缴费记录」查看。`
        : `您 ${row.date} 的就诊已完成，感谢您的配合。`,
      relatedType: 'visit', relatedId: row.id,
    });
    if (billId) {
      notifyFrontOfStore(getDb(), row.store_id, {
        type: 'bill_pending',
        title: '有待收费单据',
        content: `${row.patient_name} 的就诊已完成，请及时收费。`,
        relatedType: 'bill', relatedId: billId,
      });
    }
    if (planCompleted) {
      notifyPatientOfAppointment(getDb(), row.patient_id, {
        type: 'plan_completed',
        title: '治疗方案已完成',
        content: '您的治疗方案已全部执行完毕，感谢配合。',
        relatedType: 'plan', relatedId: row.plan_id,
      });
    }

    res.json({
      code: 0,
      data: {
        visit: mapVisit(getVisitRow(row.id)),
        billId,
        totalCents: total,
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
