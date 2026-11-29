import bcrypt from 'bcryptjs';
import express from 'express';
import { all, getDb, one, transaction } from '../db.js';
import { assertPatientAccess, assertStoreAccess } from '../lib/access.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { mapPatient } from '../lib/mappers.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { nowIso } from '../domain/time.js';

const router = express.Router();

function scopeWhere(req) {
  const user = req.user;
  if (user.role === 'patient') return { clause: 'p.id = ?', params: [Number(user.patient_id)] };
  if (user.role === 'front') return { clause: 'p.store_id = ?', params: [Number(user.store_id)] };
  if (user.role === 'doctor') {
    return {
      clause: `(EXISTS (SELECT 1 FROM appointments a WHERE a.patient_id = p.id AND a.doctor_id = ?)
        OR EXISTS (SELECT 1 FROM visits v WHERE v.patient_id = p.id AND v.doctor_id = ?))`,
      params: [Number(user.id), Number(user.id)],
    };
  }
  if (req.query.storeId) return { clause: 'p.store_id = ?', params: [Number(req.query.storeId)] };
  return { clause: '1=1', params: [] };
}

router.get('/', authRequired, (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize || 20)));
    const offset = (page - 1) * pageSize;
    const scope = scopeWhere(req);
    const where = [scope.clause];
    const params = [...scope.params];
    if (req.query.keyword) {
      const keyword = `%${String(req.query.keyword).trim()}%`;
      where.push('(p.name LIKE ? OR p.phone LIKE ?)');
      params.push(keyword, keyword);
    }
    const whereSql = where.join(' AND ');
    const total = Number(one(`SELECT COUNT(*) AS c FROM patients p WHERE ${whereSql}`, ...params).c);
    const rows = all(
      `SELECT p.*, s.name AS store_name,
        (SELECT COUNT(*) FROM visits v WHERE v.patient_id = p.id) AS visit_count,
        (SELECT MAX(v.date) FROM visits v WHERE v.patient_id = p.id) AS last_visit_date
       FROM patients p LEFT JOIN stores s ON s.id = p.store_id
       WHERE ${whereSql}
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT ? OFFSET ?`,
      ...params, pageSize, offset,
    );
    res.json({
      code: 0,
      data: {
        list: rows.map((row) => ({
          ...mapPatient(row),
          visitCount: Number(row.visit_count || 0),
          lastVisitDate: row.last_visit_date || null,
        })),
        total, page, pageSize,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.post('/', authRequired, requireRole('front', 'admin'), (req, res, next) => {
  try {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    const phone = String(body.phone || '').trim();
    if (!name) throw badRequest('请输入患者姓名');
    if (!/^1\d{10}$/.test(phone)) throw badRequest('请输入正确的 11 位手机号');
    const storeId = req.user.role === 'front' ? Number(req.user.store_id) : Number(body.storeId);
    if (!storeId) throw badRequest('请选择建档门店');
    const store = one('SELECT * FROM stores WHERE id = ?', storeId);
    if (!store) throw notFound('门店不存在');
    const gender = ['male', 'female', 'unknown'].includes(body.gender) ? body.gender : 'unknown';
    const birthDate = String(body.birthDate || '').slice(0, 10);
    const allergy = String(body.allergy || '').slice(0, 200);
    const historySummary = String(body.historySummary || '').slice(0, 500);
    const createAccount = Boolean(body.createAccount);
    const now = nowIso();

    const result = transaction((db) => {
      if (createAccount) {
        const exists = db.prepare('SELECT id FROM users WHERE account = ?').get(phone);
        if (exists) throw conflict('该手机号已开通登录账号，请直接使用该账号登录');
      }
      const insertResult = db.prepare(
        `INSERT INTO patients (name, gender, birth_date, phone, allergy, history_summary, store_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(name, gender, birthDate, phone, allergy, historySummary, storeId, now, now);
      const patientId = Number(insertResult.lastInsertRowid);
      let account = null;
      if (createAccount) {
        const password = String(body.password || phone.slice(-6));
        db.prepare(
          `INSERT INTO users (account, password_hash, role, name, phone, store_id, patient_id, status, created_at)
           VALUES (?, ?, 'patient', ?, ?, ?, ?, 'active', ?)`,
        ).run(phone, bcrypt.hashSync(password, 10), name, phone, storeId, patientId, now);
        account = { account: phone, initialPassword: password };
      }
      return { patientId, account };
    });

    const patient = one(
      'SELECT p.*, s.name AS store_name FROM patients p LEFT JOIN stores s ON s.id = p.store_id WHERE p.id = ?',
      result.patientId,
    );
    res.status(201).json({ code: 0, data: { patient: mapPatient(patient), account: result.account } });
  } catch (error) {
    next(error);
  }
});

router.get('/:id/overview', authRequired, (req, res, next) => {
  try {
    const patient = one(
      'SELECT p.*, s.name AS store_name FROM patients p LEFT JOIN stores s ON s.id = p.store_id WHERE p.id = ?',
      Number(req.params.id),
    );
    if (!patient) throw notFound('患者不存在');
    assertPatientAccess(req.user, patient);
    const db = getDb();
    const counts = {
      appointments: Number(db.prepare('SELECT COUNT(*) AS c FROM appointments WHERE patient_id = ?').get(patient.id).c),
      visits: Number(db.prepare('SELECT COUNT(*) AS c FROM visits WHERE patient_id = ?').get(patient.id).c),
      plans: Number(db.prepare('SELECT COUNT(*) AS c FROM treatment_plans WHERE patient_id = ?').get(patient.id).c),
      unpaidBills: Number(db.prepare("SELECT COUNT(*) AS c FROM bills WHERE patient_id = ? AND status='unpaid'").get(patient.id).c),
    };
    const lastVisit = db.prepare(
      'SELECT v.*, d.name AS doctor_name FROM visits v JOIN users d ON d.id = v.doctor_id WHERE v.patient_id = ? ORDER BY v.date DESC, v.id DESC LIMIT 1',
    ).get(patient.id);
    const appointments = db.prepare(
      `SELECT a.id, a.no, a.date, a.start_time, a.status, d.name AS doctor_name
       FROM appointments a JOIN users d ON d.id = a.doctor_id
       WHERE a.patient_id = ? ORDER BY a.date DESC, a.start_time DESC LIMIT 5`,
    ).all(patient.id);
    const bills = db.prepare(
      `SELECT id, no, type, payable_cents, status, created_at FROM bills
       WHERE patient_id = ? ORDER BY created_at DESC LIMIT 5`,
    ).all(patient.id);
    const plans = db.prepare(
      `SELECT id, no, title, status, total_cents, paid_cents FROM treatment_plans
       WHERE patient_id = ? ORDER BY created_at DESC LIMIT 5`,
    ).all(patient.id);
    const account = db.prepare(
      "SELECT account, status FROM users WHERE role='patient' AND patient_id = ?",
    ).get(patient.id);
    res.json({
      code: 0,
      data: {
        patient: mapPatient(patient),
        counts,
        lastVisit: lastVisit ? {
          id: lastVisit.id, date: lastVisit.date, diagnosis: lastVisit.diagnosis,
          doctorName: lastVisit.doctor_name,
        } : null,
        appointments,
        bills,
        plans,
        account: account ? { account: account.account, status: account.status } : null,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', authRequired, (req, res, next) => {
  try {
    const patient = one(
      'SELECT p.*, s.name AS store_name FROM patients p LEFT JOIN stores s ON s.id = p.store_id WHERE p.id = ?',
      Number(req.params.id),
    );
    if (!patient) throw notFound('患者不存在');
    assertPatientAccess(req.user, patient);
    res.json({ code: 0, data: { patient: mapPatient(patient) } });
  } catch (error) {
    next(error);
  }
});

router.put('/:id', authRequired, requireRole('front', 'admin'), (req, res, next) => {
  try {
    const patient = one('SELECT * FROM patients WHERE id = ?', Number(req.params.id));
    if (!patient) throw notFound('患者不存在');
    assertStoreAccess(req.user, patient.store_id);
    const body = req.body || {};
    const name = body.name !== undefined ? String(body.name).trim() : patient.name;
    if (!name) throw badRequest('患者姓名不能为空');
    const phone = body.phone !== undefined ? String(body.phone).trim() : patient.phone;
    if (!/^1\d{10}$/.test(phone)) throw badRequest('请输入正确的 11 位手机号');
    const gender = ['male', 'female', 'unknown'].includes(body.gender) ? body.gender : patient.gender;
    const storeId = req.user.role === 'admin' && body.storeId ? Number(body.storeId) : patient.store_id;
    const now = nowIso();
    getDb().prepare(
      `UPDATE patients SET name=?, gender=?, birth_date=?, phone=?, allergy=?, history_summary=?, store_id=?, updated_at=?
       WHERE id=?`,
    ).run(
      name, gender, String(body.birthDate ?? patient.birth_date).slice(0, 10), phone,
      String(body.allergy ?? patient.allergy).slice(0, 200),
      String(body.historySummary ?? patient.history_summary).slice(0, 500),
      storeId, now, patient.id,
    );
    const updated = one(
      'SELECT p.*, s.name AS store_name FROM patients p LEFT JOIN stores s ON s.id = p.store_id WHERE p.id = ?',
      patient.id,
    );
    res.json({ code: 0, data: { patient: mapPatient(updated) } });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/account', authRequired, requireRole('front', 'admin'), (req, res, next) => {
  try {
    const patient = one('SELECT * FROM patients WHERE id = ?', Number(req.params.id));
    if (!patient) throw notFound('患者不存在');
    assertStoreAccess(req.user, patient.store_id);
    if (!/^1\d{10}$/.test(patient.phone)) throw badRequest('患者手机号不合法，无法开通账号');
    const existing = one("SELECT id, account FROM users WHERE role='patient' AND patient_id = ?", patient.id);
    if (existing) {
      res.json({ code: 0, data: { account: { account: existing.account, initialPassword: null } } });
      return;
    }
    const phoneOwner = one('SELECT id FROM users WHERE account = ?', patient.phone);
    if (phoneOwner) throw conflict('该手机号已被其他账号使用');
    const password = String(req.body?.password || patient.phone.slice(-6));
    const now = nowIso();
    transaction((db) => {
      db.prepare(
        `INSERT INTO users (account, password_hash, role, name, phone, store_id, patient_id, status, created_at)
         VALUES (?, ?, 'patient', ?, ?, ?, ?, 'active', ?)`,
      ).run(patient.phone, bcrypt.hashSync(password, 10), patient.name, patient.phone, patient.store_id, patient.id, now);
    });
    res.status(201).json({ code: 0, data: { account: { account: patient.phone, initialPassword: password } } });
  } catch (error) {
    next(error);
  }
});

export default router;
