import express from 'express';
import { all, getDb, one, transaction } from '../db.js';
import { nextCode } from '../lib/codes.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { mapBill, mapBillItem } from '../lib/mappers.js';
import { notify, notifyFrontOfStore, notifyPatientOfAppointment } from '../lib/notify.js';
import { audit } from '../lib/audit.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { addDays, nowIso, todayStr } from '../domain/time.js';
import { computePayable } from '../domain/billing.js';

const router = express.Router();

const BILL_FROM = `
  FROM bills b
  JOIN patients p ON p.id = b.patient_id
  JOIN stores s ON s.id = b.store_id
  LEFT JOIN treatment_plans tp ON tp.id = b.plan_id
`;
const BILL_FIELDS = `
  b.*, p.name AS patient_name, p.phone AS patient_phone, s.name AS store_name,
  tp.title AS plan_title,
  (SELECT COUNT(*) FROM bill_items bi WHERE bi.bill_id = b.id) AS item_count
`;

function getBillRow(id) {
  return one(`SELECT ${BILL_FIELDS} ${BILL_FROM} WHERE b.id = ?`, Number(id));
}

function assertBillVisible(user, row) {
  if (!row) throw notFound('收费单不存在');
  if (user.role === 'patient' && Number(row.patient_id) !== Number(user.patient_id)) {
    throw badRequest('只能查看自己的收费单');
  }
  if (user.role === 'front' && Number(row.store_id) !== Number(user.store_id)) {
    throw badRequest('只能查看本门店的收费单');
  }
}

function loadBillDetail(id) {
  const row = getBillRow(id);
  const items = all('SELECT * FROM bill_items WHERE bill_id = ? ORDER BY id', Number(id)).map(mapBillItem);
  const payments = all(
    'SELECT pay.*, u.name AS receiver_name FROM payments pay LEFT JOIN users u ON u.id = pay.received_by WHERE pay.bill_id = ? ORDER BY pay.id',
    Number(id),
  ).map((pay) => ({
    id: pay.id, method: pay.method, amountCents: pay.amount_cents,
    receivedBy: pay.received_by, receiverName: pay.receiver_name, receivedAt: pay.received_at, note: pay.note,
  }));
  const visit = row.visit_id
    ? one('SELECT id, date, doctor_id FROM visits WHERE id = ?', row.visit_id)
    : null;
  return { bill: mapBill(row), items, payments, visit };
}

router.get('/summary', authRequired, requireRole('admin'), (req, res, next) => {
  try {
    const dateTo = String(req.query.dateTo || todayStr());
    const dateFrom = String(req.query.dateFrom || addDays(dateTo, -29));
    const storeFilter = req.query.storeId ? ' AND b.store_id = ?' : '';
    const storeParams = req.query.storeId ? [Number(req.query.storeId)] : [];
    const base = ["b.status = 'paid'", 'substr(b.paid_at,1,10) >= ?', 'substr(b.paid_at,1,10) <= ?'];
    const params = [dateFrom, dateTo, ...storeParams];
    const totals = one(
      `SELECT
         COALESCE(SUM(CASE WHEN b.type='treatment' THEN b.payable_cents ELSE 0 END),0) AS treatment,
         COALESCE(SUM(CASE WHEN b.type='reversal' THEN b.payable_cents ELSE 0 END),0) AS reversal,
         COALESCE(SUM(b.payable_cents),0) AS revenue,
         COUNT(*) AS cnt
       FROM bills b WHERE ${base.join(' AND ')}${storeFilter}`,
      ...params,
    );
    const pending = one(
      `SELECT COALESCE(SUM(b.payable_cents),0) AS amount, COUNT(*) AS cnt
       FROM bills b WHERE b.status='unpaid'${storeFilter}`,
      ...storeParams,
    );
    const byMethod = all(
      `SELECT pay.method, COALESCE(SUM(pay.amount_cents),0) AS amount, COUNT(*) AS cnt
       FROM payments pay JOIN bills b ON b.id = pay.bill_id
       WHERE ${base.join(' AND ')}${storeFilter}
       GROUP BY pay.method`,
      ...params,
    ).map((row) => ({ method: row.method, amountCents: Number(row.amount), count: Number(row.cnt) }));
    const daily = all(
      `SELECT substr(b.paid_at,1,10) AS date, COALESCE(SUM(b.payable_cents),0) AS revenue, COUNT(*) AS cnt
       FROM bills b WHERE ${base.join(' AND ')}${storeFilter}
       GROUP BY substr(b.paid_at,1,10) ORDER BY date`,
      ...params,
    ).map((row) => ({ date: row.date, revenueCents: Number(row.revenue), count: Number(row.cnt) }));
    const byStore = all(
      `SELECT s.id, s.name, COALESCE(SUM(b.payable_cents),0) AS revenue, COUNT(*) AS cnt
       FROM bills b JOIN stores s ON s.id = b.store_id
       WHERE ${base.join(' AND ')}${storeFilter}
       GROUP BY s.id, s.name ORDER BY s.id`,
      ...params,
    ).map((row) => ({ storeId: row.id, storeName: row.name, revenueCents: Number(row.revenue), count: Number(row.cnt) }));
    res.json({
      code: 0,
      data: {
        dateFrom, dateTo,
        totals: {
          treatmentCents: Number(totals.treatment),
          reversalCents: Number(totals.reversal),
          revenueCents: Number(totals.revenue),
          count: Number(totals.cnt),
          pendingCents: Number(pending.amount),
          pendingCount: Number(pending.cnt),
        },
        byMethod, daily, byStore,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/', authRequired, requireRole('patient', 'front', 'admin'), (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize || 20)));
    const offset = (page - 1) * pageSize;
    const where = [];
    const params = [];
    if (req.user.role === 'patient') {
      where.push('b.patient_id = ?');
      params.push(Number(req.user.patient_id));
    } else if (req.user.role === 'front') {
      where.push('b.store_id = ?');
      params.push(Number(req.user.store_id));
    } else if (req.query.storeId) {
      where.push('b.store_id = ?');
      params.push(Number(req.query.storeId));
    }
    if (req.query.patientId) {
      where.push('b.patient_id = ?');
      params.push(Number(req.query.patientId));
    }
    if (req.query.status) {
      where.push('b.status = ?');
      params.push(String(req.query.status));
    }
    if (req.query.type) {
      where.push('b.type = ?');
      params.push(String(req.query.type));
    }
    if (req.query.dateFrom) {
      where.push('substr(b.created_at,1,10) >= ?');
      params.push(String(req.query.dateFrom));
    }
    if (req.query.dateTo) {
      where.push('substr(b.created_at,1,10) <= ?');
      params.push(String(req.query.dateTo));
    }
    const clause = where.length ? where.join(' AND ') : '1=1';
    const total = Number(one(`SELECT COUNT(*) AS c ${BILL_FROM} WHERE ${clause}`, ...params).c);
    const rows = all(
      `SELECT ${BILL_FIELDS} ${BILL_FROM} WHERE ${clause}
       ORDER BY b.created_at DESC, b.id DESC LIMIT ? OFFSET ?`,
      ...params, pageSize, offset,
    );
    const summaryRows = all(
      `SELECT b.status, COUNT(*) AS c, COALESCE(SUM(b.payable_cents),0) AS amount
       ${BILL_FROM} WHERE ${clause} GROUP BY b.status`,
      ...params,
    );
    const summary = {};
    for (const row of summaryRows) summary[row.status] = { count: Number(row.c), amountCents: Number(row.amount) };
    res.json({ code: 0, data: { list: rows.map(mapBill), total, page, pageSize, summary } });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', authRequired, requireRole('patient', 'front', 'admin'), (req, res, next) => {
  try {
    const row = getBillRow(req.params.id);
    assertBillVisible(req.user, row);
    res.json({ code: 0, data: loadBillDetail(row.id) });
  } catch (error) {
    next(error);
  }
});

router.post('/', authRequired, requireRole('front', 'admin'), (req, res, next) => {
  try {
    const patientId = Number(req.body?.patientId);
    const patient = one('SELECT * FROM patients WHERE id = ?', patientId);
    if (!patient) throw notFound('患者不存在');
    if (req.user.role === 'front' && Number(patient.store_id) !== Number(req.user.store_id)) {
      throw badRequest('只能为本门店患者开单');
    }
    const visitId = req.body?.visitId ? Number(req.body.visitId) : null;
    const planId = req.body?.planId ? Number(req.body.planId) : null;
    const storeId = req.user.role === 'front' ? Number(req.user.store_id) : Number(req.body?.storeId || patient.store_id);
    let items = [];
    if (visitId) {
      const visit = one('SELECT * FROM visits WHERE id = ?', visitId);
      if (!visit) throw notFound('就诊记录不存在');
      if (Number(visit.patient_id) !== patientId) throw badRequest('就诊记录与患者不匹配');
      if (Number(visit.store_id) !== storeId) throw badRequest('就诊记录与门店不匹配');
      const existing = one('SELECT id FROM bills WHERE visit_id = ?', visitId);
      if (existing) throw conflict('该就诊记录已生成收费单');
      items = all('SELECT * FROM visit_items WHERE visit_id = ?', visitId);
      if (!items.length) throw badRequest('该就诊记录没有治疗项目，无法开单');
    } else {
      if (!Array.isArray(req.body?.items) || !req.body.items.length) throw badRequest('请至少添加一个收费项目');
      items = req.body.items.map((item) => {
        const service = one("SELECT * FROM service_items WHERE id = ? AND status='active'", Number(item.serviceId));
        if (!service) throw badRequest('诊疗项目不存在或已停用');
        const quantity = Math.max(1, Number(item.quantity || 1));
        return {
          service_id: service.id, name_snapshot: service.name, tooth_code: String(item.toothCode || '').slice(0, 10),
          quantity, unit_price_cents: service.price_cents, amount_cents: service.price_cents * quantity,
        };
      });
    }
    if (planId) {
      const plan = one('SELECT * FROM treatment_plans WHERE id = ?', planId);
      if (!plan) throw notFound('治疗方案不存在');
      if (Number(plan.patient_id) !== patientId) throw badRequest('治疗方案与患者不匹配');
    }
    const total = items.reduce((sum, item) => sum + Number(item.amount_cents), 0);
    const discount = Math.max(0, Math.min(Number(req.body?.discountCents || 0), total));
    const payable = computePayable(total, discount, 0);
    const now = nowIso();
    const billId = transaction((db) => {
      const no = nextCode(db, 'B');
      const result = db.prepare(
        `INSERT INTO bills (no, type, patient_id, visit_id, plan_id, store_id, total_cents,
          discount_cents, deposit_cents, payable_cents, status, created_by, created_at)
         VALUES (?, 'treatment', ?, ?, ?, ?, ?, ?, 0, ?, 'unpaid', ?, ?)`,
      ).run(no, patientId, visitId, planId, storeId, total, discount, payable, req.user.id, now);
      const id = Number(result.lastInsertRowid);
      for (const item of items) {
        db.prepare(
          `INSERT INTO bill_items (bill_id, service_id, name_snapshot, tooth_code, quantity, unit_price_cents, amount_cents)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(id, item.service_id, item.name_snapshot, item.tooth_code, item.quantity, item.unit_price_cents, item.amount_cents);
      }
      return id;
    });
    notifyPatientOfAppointment(getDb(), patientId, {
      type: 'bill_created',
      title: '待缴费通知',
      content: `您有一张待支付收费单，金额 ${(payable / 100).toFixed(2)} 元，请到前台结算。`,
      relatedType: 'bill', relatedId: billId,
    });
    res.status(201).json({ code: 0, data: loadBillDetail(billId) });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/pay', authRequired, requireRole('front', 'admin'), (req, res, next) => {
  try {
    const row = getBillRow(req.params.id);
    assertBillVisible(req.user, row);
    if (row.status !== 'unpaid') throw badRequest('该收费单当前不能收款');
    const method = String(req.body?.method || 'cash');
    if (!['cash', 'wechat', 'alipay', 'card'].includes(method)) throw badRequest('支付方式不正确');
    const now = nowIso();
    transaction((db) => {
      db.prepare(
        'INSERT INTO payments (bill_id, method, amount_cents, received_by, received_at, note) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(row.id, method, row.payable_cents, req.user.id, now, String(req.body?.note || '').slice(0, 100));
      db.prepare("UPDATE bills SET status='paid', paid_at=? WHERE id=?").run(now, row.id);
      if (row.plan_id) {
        const paid = db.prepare(
          "SELECT COALESCE(SUM(payable_cents),0) AS s FROM bills WHERE plan_id = ? AND status='paid' AND type='treatment'",
        ).get(row.plan_id).s;
        db.prepare('UPDATE treatment_plans SET paid_cents = ?, updated_at = ? WHERE id = ?').run(paid, now, row.plan_id);
      }
    });
    notifyPatientOfAppointment(getDb(), row.patient_id, {
      type: 'payment_success',
      title: '缴费成功',
      content: `您的 ${row.no} 收费单已结算，金额 ${(row.payable_cents / 100).toFixed(2)} 元。`,
      relatedType: 'bill', relatedId: row.id,
    });
    res.json({ code: 0, data: loadBillDetail(row.id) });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/cancel', authRequired, requireRole('front', 'admin'), (req, res, next) => {
  try {
    const row = getBillRow(req.params.id);
    assertBillVisible(req.user, row);
    if (row.status !== 'unpaid') throw badRequest('只有未支付的收费单可以作废');
    getDb().prepare("UPDATE bills SET status='cancelled' WHERE id=?").run(row.id);
    res.json({ code: 0, data: loadBillDetail(row.id) });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/reverse', authRequired, requireRole('admin'), (req, res, next) => {
  try {
    const row = getBillRow(req.params.id);
    if (row.type !== 'treatment') throw badRequest('只有治疗收费单可以冲正');
    if (row.status !== 'paid') throw badRequest('只有已支付收费单可以冲正');
    const now = nowIso();
    let reversalId;
    transaction((db) => {
      const no = nextCode(db, 'B');
      const result = db.prepare(
        `INSERT INTO bills (no, type, patient_id, visit_id, plan_id, store_id, original_bill_id,
          total_cents, discount_cents, deposit_cents, payable_cents, status, created_by, paid_at, created_at)
         VALUES (?, 'reversal', ?, ?, ?, ?, ?, ?, 0, 0, ?, 'paid', ?, ?, ?)`,
      ).run(
        no, row.patient_id, row.visit_id, row.plan_id, row.store_id, row.id,
        -Math.abs(row.total_cents), -Math.abs(row.payable_cents), req.user.id, now, now,
      );
      reversalId = Number(result.lastInsertRowid);
      const items = db.prepare('SELECT * FROM bill_items WHERE bill_id = ?').all(row.id);
      for (const item of items) {
        db.prepare(
          `INSERT INTO bill_items (bill_id, service_id, name_snapshot, tooth_code, quantity, unit_price_cents, amount_cents)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(reversalId, item.service_id, item.name_snapshot, item.tooth_code, item.quantity, item.unit_price_cents, -Math.abs(item.amount_cents));
      }
      const payments = db.prepare('SELECT * FROM payments WHERE bill_id = ?').all(row.id);
      if (payments.length) {
        for (const pay of payments) {
          db.prepare(
            'INSERT INTO payments (bill_id, method, amount_cents, received_by, received_at, note) VALUES (?, ?, ?, ?, ?, ?)',
          ).run(reversalId, pay.method, -Math.abs(pay.amount_cents), req.user.id, now, `冲正 ${row.no}`);
        }
      } else {
        db.prepare(
          'INSERT INTO payments (bill_id, method, amount_cents, received_by, received_at, note) VALUES (?, ?, ?, ?, ?, ?)',
        ).run(reversalId, 'cash', -Math.abs(row.payable_cents), req.user.id, now, `冲正 ${row.no}`);
      }
      db.prepare("UPDATE bills SET status='reversed' WHERE id=?").run(row.id);
      if (row.plan_id) {
        const paid = db.prepare(
          "SELECT COALESCE(SUM(payable_cents),0) AS s FROM bills WHERE plan_id = ? AND status='paid' AND type='treatment'",
        ).get(row.plan_id).s;
        db.prepare('UPDATE treatment_plans SET paid_cents = ?, updated_at = ? WHERE id = ?').run(paid, now, row.plan_id);
      }
    });
    audit(req.user, 'bill.reverse', 'bill', row.id, `reversal=${reversalId}`);
    notifyPatientOfAppointment(getDb(), row.patient_id, {
      type: 'bill_reversed',
      title: '费用已冲正',
      content: `收费单 ${row.no} 已冲正，款项将按原路退回。`,
      relatedType: 'bill', relatedId: reversalId,
    });
    res.json({ code: 0, data: { original: loadBillDetail(row.id), reversal: loadBillDetail(reversalId) } });
  } catch (error) {
    next(error);
  }
});

export default router;
