import express from 'express';
import { all, getDb, one } from '../db.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { addDays, nowHm, todayStr } from '../domain/time.js';

const router = express.Router();

function rangeParams(req) {
  const days = Math.min(Math.max(Number(req.query.days || 7), 1), 90);
  const dateTo = String(req.query.dateTo || todayStr());
  const dateFrom = String(req.query.dateFrom || addDays(dateTo, -(days - 1)));
  const storeId = req.query.storeId ? Number(req.query.storeId) : null;
  return { days, dateTo, dateFrom, storeId };
}

router.get('/overview', authRequired, requireRole('admin'), (req, res, next) => {
  try {
    const { dateFrom, dateTo, storeId } = rangeParams(req);
    const params = [dateFrom, dateTo];
    const storeClause = storeId ? ' AND store_id = ?' : '';
    const storeParams = storeId ? [storeId] : [];
    const today = todayStr();

    const appointmentCount = Number(one(
      `SELECT COUNT(*) AS c FROM appointments WHERE date >= ? AND date <= ?${storeClause}`,
      ...params, ...storeParams,
    ).c);
    const completedVisits = Number(one(
      `SELECT COUNT(*) AS c FROM visits WHERE status='completed' AND date >= ? AND date <= ?${storeClause}`,
      ...params, ...storeParams,
    ).c);
    const revenueRow = one(
      `SELECT COALESCE(SUM(payable_cents),0) AS revenue, COUNT(*) AS cnt FROM bills
       WHERE status='paid' AND substr(paid_at,1,10) >= ? AND substr(paid_at,1,10) <= ?${storeClause}`,
      ...params, ...storeParams,
    );
    const noShow = Number(one(
      `SELECT COUNT(*) AS c FROM appointments WHERE status='no_show' AND date >= ? AND date <= ?${storeClause}`,
      ...params, ...storeParams,
    ).c);
    const todayAppointments = Number(one(
      `SELECT COUNT(*) AS c FROM appointments WHERE date = ?${storeClause}`,
      today, ...storeParams,
    ).c);
    const pendingRequests = Number(one(
      "SELECT COUNT(*) AS c FROM schedule_requests WHERE status='pending'",
    ).c);
    const unpaid = one(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(payable_cents),0) AS amount FROM bills
       WHERE status='unpaid'${storeClause}`,
      ...storeParams,
    );

    const appointmentTrend = all(
      `SELECT date, COUNT(*) AS c FROM appointments WHERE date >= ? AND date <= ?${storeClause}
       GROUP BY date ORDER BY date`,
      ...params, ...storeParams,
    );
    const visitTrend = all(
      `SELECT date, COUNT(*) AS c FROM visits WHERE status='completed' AND date >= ? AND date <= ?${storeClause}
       GROUP BY date ORDER BY date`,
      ...params, ...storeParams,
    );
    const revenueTrend = all(
      `SELECT substr(paid_at,1,10) AS date, COALESCE(SUM(payable_cents),0) AS revenue FROM bills
       WHERE status='paid' AND substr(paid_at,1,10) >= ? AND substr(paid_at,1,10) <= ?${storeClause}
       GROUP BY substr(paid_at,1,10) ORDER BY date`,
      ...params, ...storeParams,
    );
    const trendMap = new Map();
    for (let i = 0; i < 100; i += 1) {
      const date = addDays(dateFrom, i);
      if (date > dateTo) break;
      trendMap.set(date, { date, appointments: 0, visits: 0, revenueCents: 0 });
    }
    for (const row of appointmentTrend) if (trendMap.has(row.date)) trendMap.get(row.date).appointments = Number(row.c);
    for (const row of visitTrend) if (trendMap.has(row.date)) trendMap.get(row.date).visits = Number(row.c);
    for (const row of revenueTrend) if (trendMap.has(row.date)) trendMap.get(row.date).revenueCents = Number(row.revenue);

    const stores = all(
      `SELECT s.id, s.name,
        (SELECT COUNT(*) FROM appointments a WHERE a.store_id=s.id AND a.date >= ? AND a.date <= ?) AS appointments,
        (SELECT COUNT(*) FROM visits v WHERE v.store_id=s.id AND v.status='completed' AND v.date >= ? AND v.date <= ?) AS visits,
        (SELECT COALESCE(SUM(b.payable_cents),0) FROM bills b WHERE b.store_id=s.id AND b.status='paid'
           AND substr(b.paid_at,1,10) >= ? AND substr(b.paid_at,1,10) <= ?) AS revenue
       FROM stores s WHERE s.status='active' ORDER BY s.id`,
      dateFrom, dateTo, dateFrom, dateTo, dateFrom, dateTo,
    ).map((row) => ({
      storeId: row.id, storeName: row.name, appointments: Number(row.appointments),
      visits: Number(row.visits), revenueCents: Number(row.revenue),
    }));

    const doctors = all(
      `SELECT u.id, u.name, u.title, s.name AS store_name,
        (SELECT COUNT(*) FROM appointments a WHERE a.doctor_id=u.id AND a.date >= ? AND a.date <= ?) AS appointments,
        (SELECT COUNT(*) FROM visits v WHERE v.doctor_id=u.id AND v.status='completed' AND v.date >= ? AND v.date <= ?) AS visits,
        (SELECT COALESCE(SUM(b.payable_cents),0) FROM bills b JOIN visits v2 ON v2.id=b.visit_id
           WHERE v2.doctor_id=u.id AND b.status='paid' AND substr(b.paid_at,1,10) >= ? AND substr(b.paid_at,1,10) <= ?) AS revenue
       FROM users u JOIN stores s ON s.id=u.store_id
       WHERE u.role='doctor' AND u.status='active'
       ORDER BY visits DESC, u.id`,
      dateFrom, dateTo, dateFrom, dateTo, dateFrom, dateTo,
    ).map((row) => ({
      doctorId: row.id, doctorName: row.name, doctorTitle: row.title, storeName: row.store_name,
      appointments: Number(row.appointments), visits: Number(row.visits), revenueCents: Number(row.revenue),
    }));

    const services = all(
      `SELECT bi.name_snapshot AS name, SUM(bi.quantity) AS quantity, SUM(bi.amount_cents) AS amount
       FROM bill_items bi JOIN bills b ON b.id = bi.bill_id
       WHERE b.status='paid' AND substr(b.paid_at,1,10) >= ? AND substr(b.paid_at,1,10) <= ?${storeId ? ' AND b.store_id = ?' : ''}
       GROUP BY bi.name_snapshot ORDER BY amount DESC LIMIT 12`,
      ...params, ...storeParams,
    ).map((row) => ({ name: row.name, quantity: Number(row.quantity), amountCents: Number(row.amount) }));

    res.json({
      code: 0,
      data: {
        dateFrom, dateTo, today,
        cards: {
          appointments: appointmentCount,
          completedVisits,
          revenueCents: Number(revenueRow.revenue),
          paidBills: Number(revenueRow.cnt),
          noShow,
          noShowRate: appointmentCount ? Number((noShow / appointmentCount * 100).toFixed(1)) : 0,
          todayAppointments,
          pendingRequests,
          unpaidCount: Number(unpaid.cnt),
          unpaidCents: Number(unpaid.amount),
        },
        trend: [...trendMap.values()],
        stores,
        doctors,
        services,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/front', authRequired, requireRole('front'), (req, res, next) => {
  try {
    const today = todayStr();
    const storeId = Number(req.user.store_id);
    const count = (statuses) => Number(one(
      `SELECT COUNT(*) AS c FROM appointments WHERE store_id = ? AND date = ? AND status IN (${statuses.map(() => '?').join(',')})`,
      storeId, today, ...statuses,
    ).c);
    const unpaid = one(
      "SELECT COUNT(*) AS cnt, COALESCE(SUM(payable_cents),0) AS amount FROM bills WHERE store_id = ? AND status='unpaid'",
      storeId,
    );
    const queue = all(
      `SELECT a.id, a.no, a.start_time, a.status, a.checked_in_at, p.name AS patient_name, d.name AS doctor_name
       FROM appointments a JOIN patients p ON p.id=a.patient_id JOIN users d ON d.id=a.doctor_id
       WHERE a.store_id = ? AND a.date = ? AND a.status IN ('checked_in','in_progress')
       ORDER BY a.checked_in_at, a.start_time LIMIT 6`,
      storeId, today,
    );
    res.json({
      code: 0,
      data: {
        today,
        counts: {
          appointments: count(['pending', 'confirmed', 'checked_in', 'in_progress', 'completed']),
          waiting: count(['pending', 'confirmed']),
          checkedIn: count(['checked_in']),
          inProgress: count(['in_progress']),
          completed: count(['completed']),
          unpaidBills: Number(unpaid.cnt),
          unpaidCents: Number(unpaid.amount),
        },
        queue,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/doctor', authRequired, requireRole('doctor'), (req, res, next) => {
  try {
    const today = todayStr();
    const monthFrom = `${today.slice(0, 7)}-01`;
    const todayAppointments = Number(one(
      "SELECT COUNT(*) AS c FROM appointments WHERE doctor_id = ? AND date = ?",
      req.user.id, today,
    ).c);
    const todayCompleted = Number(one(
      "SELECT COUNT(*) AS c FROM visits WHERE doctor_id = ? AND date = ? AND status='completed'",
      req.user.id, today,
    ).c);
    const monthVisits = Number(one(
      "SELECT COUNT(*) AS c FROM visits WHERE doctor_id = ? AND status='completed' AND date >= ?",
      req.user.id, monthFrom,
    ).c);
    const pendingRequests = Number(one(
      "SELECT COUNT(*) AS c FROM schedule_requests WHERE doctor_id = ? AND status='pending'",
      req.user.id,
    ).c);
    const shifts = all(
      `SELECT * FROM roster_shifts WHERE doctor_id = ? AND date = ? ORDER BY start_time`,
      req.user.id, today,
    ).map((row) => ({
      id: row.id, date: row.date, period: row.period, startTime: row.start_time,
      endTime: row.end_time, status: row.status,
    }));
    const nextAppointments = all(
      `SELECT a.id, a.no, a.date, a.start_time, a.status, p.name AS patient_name
       FROM appointments a JOIN patients p ON p.id=a.patient_id
       WHERE a.doctor_id = ? AND a.date >= ? AND a.status IN ('pending','confirmed','checked_in','in_progress')
       ORDER BY a.date, a.start_time LIMIT 5`,
      req.user.id, today,
    );
    res.json({
      code: 0,
      data: {
        today,
        counts: { todayAppointments, todayCompleted, monthVisits, pendingRequests },
        shifts,
        nextAppointments,
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
