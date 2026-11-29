import express from 'express';
import { all, getDb, one, transaction } from '../db.js';
import { seedDatabase } from '../../db/seed.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { nowIso } from '../domain/time.js';
import { audit } from '../lib/audit.js';

const router = express.Router();
router.use(authRequired, requireRole('admin'));

const SETTING_KEYS = [
  ['chainName', 'chain_name'],
  ['announcement', 'announcement'],
  ['clinicPhone', 'clinic_phone'],
  ['slotMinutes', 'slot_minutes'],
  ['cancelLimitHours', 'cancel_limit_hours'],
  ['bookingDaysAhead', 'booking_days_ahead'],
  ['morningStart', 'morning_start'],
  ['morningEnd', 'morning_end'],
  ['afternoonStart', 'afternoon_start'],
  ['afternoonEnd', 'afternoon_end'],
];

function readSettings() {
  const settings = {};
  for (const row of all('SELECT key, value FROM settings')) settings[row.key] = row.value;
  return {
    chainName: settings.chain_name || '牙牙-FT',
    announcement: settings.announcement || '',
    clinicPhone: settings.clinic_phone || '',
    slotMinutes: Number(settings.slot_minutes || 30),
    cancelLimitHours: Number(settings.cancel_limit_hours || 1),
    bookingDaysAhead: Number(settings.booking_days_ahead || 14),
    morningStart: settings.morning_start || '08:30',
    morningEnd: settings.morning_end || '12:00',
    afternoonStart: settings.afternoon_start || '14:00',
    afternoonEnd: settings.afternoon_end || '18:00',
    demoMode: settings.demo_mode !== 'false',
  };
}

function fullSettings() {
  const stores = all('SELECT * FROM stores ORDER BY id').map((store) => ({
    id: store.id, name: store.name, address: store.address, phone: store.phone,
    hours: store.hours, intro: store.intro, status: store.status,
    chairs: all('SELECT * FROM chairs WHERE store_id = ? ORDER BY id', store.id).map((chair) => ({
      id: chair.id, storeId: chair.store_id, name: chair.name, status: chair.status,
    })),
  }));
  return {
    settings: readSettings(),
    stores,
    services: all('SELECT * FROM service_items ORDER BY sort, id').map((row) => ({
      id: row.id, code: row.code, name: row.name, category: row.category,
      priceCents: row.price_cents, unit: row.unit, durationMin: row.duration_min,
      isHighRisk: Boolean(row.is_high_risk), status: row.status, sort: row.sort,
    })),
  };
}

router.get('/settings', (req, res, next) => {
  try {
    res.json({ code: 0, data: fullSettings() });
  } catch (error) {
    next(error);
  }
});

router.put('/settings', (req, res, next) => {
  try {
    const body = req.body || {};
    const values = [];
    for (const [camel, key] of SETTING_KEYS) {
      if (body[camel] !== undefined) values.push([key, String(body[camel])]);
    }
    if (body.slotMinutes !== undefined) {
      const minutes = Number(body.slotMinutes);
      if (!(minutes >= 10 && minutes <= 120)) throw badRequest('时段粒度应在 10-120 分钟');
    }
    if (body.cancelLimitHours !== undefined) {
      const hours = Number(body.cancelLimitHours);
      if (!(hours >= 0 && hours <= 72)) throw badRequest('取消时限应在 0-72 小时');
    }
    if (body.bookingDaysAhead !== undefined) {
      const days = Number(body.bookingDaysAhead);
      if (!(days >= 1 && days <= 30)) throw badRequest('可约天数应在 1-30 天');
    }
    transaction((db) => {
      const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
      for (const [key, value] of values) stmt.run(key, value);
    });
    res.json({ code: 0, data: fullSettings() });
  } catch (error) {
    next(error);
  }
});

router.post('/stores', (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) throw badRequest('请输入门店名称');
    const now = nowIso();
    const result = getDb().prepare(
      `INSERT INTO stores (name, address, phone, hours, intro, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?)`,
    ).run(
      name, String(req.body?.address || '').slice(0, 200), String(req.body?.phone || '').slice(0, 30),
      String(req.body?.hours || '08:30-18:00').slice(0, 50), String(req.body?.intro || '').slice(0, 500), now,
    );
    res.status(201).json({ code: 0, data: fullSettings() });
  } catch (error) {
    next(error);
  }
});

router.put('/stores/:id', (req, res, next) => {
  try {
    const store = one('SELECT * FROM stores WHERE id = ?', Number(req.params.id));
    if (!store) throw notFound('门店不存在');
    const body = req.body || {};
    getDb().prepare(
      'UPDATE stores SET name=?, address=?, phone=?, hours=?, intro=?, status=? WHERE id=?',
    ).run(
      body.name !== undefined ? String(body.name).trim() : store.name,
      String(body.address ?? store.address).slice(0, 200),
      String(body.phone ?? store.phone).slice(0, 30),
      String(body.hours ?? store.hours).slice(0, 50),
      String(body.intro ?? store.intro).slice(0, 500),
      body.status === 'disabled' ? 'disabled' : 'active',
      store.id,
    );
    res.json({ code: 0, data: fullSettings() });
  } catch (error) {
    next(error);
  }
});

router.post('/chairs', (req, res, next) => {
  try {
    const storeId = Number(req.body?.storeId);
    const name = String(req.body?.name || '').trim();
    if (!storeId || !name) throw badRequest('请选择门店并填写牙椅名称');
    getDb().prepare('INSERT INTO chairs (store_id, name, status) VALUES (?, ?, \'active\')').run(storeId, name.slice(0, 50));
    res.status(201).json({ code: 0, data: fullSettings() });
  } catch (error) {
    next(error);
  }
});

router.put('/chairs/:id', (req, res, next) => {
  try {
    const chair = one('SELECT * FROM chairs WHERE id = ?', Number(req.params.id));
    if (!chair) throw notFound('牙椅不存在');
    getDb().prepare('UPDATE chairs SET name=?, status=? WHERE id=?').run(
      String(req.body?.name ?? chair.name).slice(0, 50),
      req.body?.status === 'disabled' ? 'disabled' : 'active',
      chair.id,
    );
    res.json({ code: 0, data: fullSettings() });
  } catch (error) {
    next(error);
  }
});

router.post('/services', (req, res, next) => {
  try {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    if (!/^[A-Z0-9_-]{2,20}$/.test(code)) throw badRequest('项目编码需为 2-20 位大写字母/数字');
    if (!name) throw badRequest('请输入项目名称');
    if (one('SELECT id FROM service_items WHERE code = ?', code)) throw conflict('项目编码已存在');
    const now = nowIso();
    getDb().prepare(
      `INSERT INTO service_items (code, name, category, price_cents, unit, duration_min, is_high_risk, status, sort, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
    ).run(
      code, name.slice(0, 100), String(req.body?.category || '综合').slice(0, 30),
      Math.max(0, Number(req.body?.priceCents || 0)), String(req.body?.unit || '次').slice(0, 10),
      Math.max(10, Number(req.body?.durationMin || 30)), req.body?.isHighRisk ? 1 : 0,
      Number(req.body?.sort || 999), now,
    );
    res.status(201).json({ code: 0, data: fullSettings() });
  } catch (error) {
    next(error);
  }
});

router.put('/services/:id', (req, res, next) => {
  try {
    const service = one('SELECT * FROM service_items WHERE id = ?', Number(req.params.id));
    if (!service) throw notFound('诊疗项目不存在');
    const body = req.body || {};
    getDb().prepare(
      `UPDATE service_items SET name=?, category=?, price_cents=?, unit=?, duration_min=?, is_high_risk=?, status=? WHERE id=?`,
    ).run(
      String(body.name ?? service.name).slice(0, 100),
      String(body.category ?? service.category).slice(0, 30),
      Math.max(0, Number(body.priceCents ?? service.price_cents)),
      String(body.unit ?? service.unit).slice(0, 10),
      Math.max(10, Number(body.durationMin ?? service.duration_min)),
      body.isHighRisk !== undefined ? (body.isHighRisk ? 1 : 0) : service.is_high_risk,
      body.status === 'disabled' ? 'disabled' : 'active',
      service.id,
    );
    res.json({ code: 0, data: fullSettings() });
  } catch (error) {
    next(error);
  }
});

router.post('/reset-demo', (req, res, next) => {
  try {
    if (String(req.body?.confirm || '') !== 'RESET') throw badRequest('请输入 RESET 确认重置');
    const result = seedDatabase({ reset: true });
    audit(req.user, 'demo.reset', 'database', null, JSON.stringify(result));
    res.json({ code: 0, data: { result, relogin: true } });
  } catch (error) {
    next(error);
  }
});

export default router;
