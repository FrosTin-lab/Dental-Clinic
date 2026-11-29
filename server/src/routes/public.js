import express from 'express';
import { config } from '../config.js';
import { all, one } from '../db.js';
import { badRequest, notFound } from '../lib/errors.js';
import { mapStore, mapUser, mapService } from '../lib/mappers.js';
import { addDays, todayStr, weekdayOf } from '../domain/time.js';
import { buildDayAvailability } from '../lib/appointments.js';

const router = express.Router();

router.get('/stores', (req, res) => {
  const rows = all("SELECT * FROM stores WHERE status = 'active' ORDER BY id");
  res.json({ code: 0, data: { list: rows.map(mapStore) } });
});

router.get('/stores/:id', (req, res, next) => {
  try {
    const store = one('SELECT * FROM stores WHERE id = ? AND status = \'active\'', Number(req.params.id));
    if (!store) throw notFound('门店不存在');
    const doctors = all(
      `SELECT u.* FROM users u
       WHERE u.role = 'doctor' AND u.status = 'active' AND u.store_id = ?
       ORDER BY u.id`,
      store.id,
    ).map(mapUser);
    const chairs = all("SELECT * FROM chairs WHERE store_id = ? AND status = 'active'", store.id);
    res.json({ code: 0, data: { store: mapStore(store), doctors, chairCount: chairs.length } });
  } catch (error) {
    next(error);
  }
});

router.get('/doctors', (req, res) => {
  const storeId = req.query.storeId ? Number(req.query.storeId) : null;
  const params = [];
  let where = "u.role = 'doctor' AND u.status = 'active'";
  if (storeId) {
    where += ' AND u.store_id = ?';
    params.push(storeId);
  }
  const rows = all(
    `SELECT u.*, s.name AS store_name FROM users u
     LEFT JOIN stores s ON s.id = u.store_id
     WHERE ${where} ORDER BY u.store_id, u.id`,
    ...params,
  );
  res.json({
    code: 0,
    data: {
      list: rows.map((row) => ({ ...mapUser(row), storeName: row.store_name })),
    },
  });
});

router.get('/doctors/:id', (req, res, next) => {
  try {
    const row = one(
      `SELECT u.*, s.name AS store_name, s.address AS store_address
       FROM users u LEFT JOIN stores s ON s.id = u.store_id
       WHERE u.id = ? AND u.role = 'doctor' AND u.status = 'active'`,
      Number(req.params.id),
    );
    if (!row) throw notFound('牙医不存在');
    res.json({
      code: 0,
      data: {
        doctor: { ...mapUser(row), storeName: row.store_name, storeAddress: row.store_address },
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/services', (req, res) => {
  const rows = all("SELECT * FROM service_items WHERE status = 'active' ORDER BY sort, id");
  res.json({ code: 0, data: { list: rows.map(mapService) } });
});

router.get('/availability', (req, res, next) => {
  try {
    const doctorId = Number(req.query.doctorId);
    if (!doctorId) throw badRequest('缺少 doctorId');
    const doctor = one(
      "SELECT * FROM users WHERE id = ? AND role = 'doctor' AND status = 'active'",
      doctorId,
    );
    if (!doctor) throw notFound('牙医不存在');
    const storeId = req.query.storeId ? Number(req.query.storeId) : doctor.store_id;
    const date = req.query.date ? String(req.query.date) : null;
    const days = Math.min(Math.max(Number(req.query.days || 1), 1), 14);
    const from = date || todayStr(config.timezone);
    const dates = Array.from({ length: date ? 1 : days }, (_, i) => addDays(from, i));
    const result = dates.map((d) => buildDayAvailability({ doctorId, storeId, date: d }));
    if (date) {
      res.json({ code: 0, data: result[0] });
      return;
    }
    res.json({ code: 0, data: { days: result } });
  } catch (error) {
    next(error);
  }
});

router.get('/settings', (req, res) => {
  const settings = {};
  for (const row of all('SELECT key, value FROM settings')) settings[row.key] = row.value;
  res.json({
    code: 0,
    data: {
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
    },
  });
});

router.get('/weekdays', (req, res) => {
  res.json({ code: 0, data: { today: todayStr(config.timezone), weekday: weekdayOf(todayStr(config.timezone)) } });
});

export default router;
