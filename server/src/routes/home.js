import express from 'express';
import { all, one } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import { mapUser } from '../lib/mappers.js';
import { addDays, nowHm, todayStr } from '../domain/time.js';

const router = express.Router();
router.use(authRequired);

function unread(userId) {
  return Number(one(
    'SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0', Number(userId),
  ).c);
}

router.get('/summary', (req, res, next) => {
  try {
    const user = req.user;
    const today = todayStr();
    const nowTime = nowHm();
    const base = {
      role: user.role,
      user: mapUser(user),
      today,
      unread: unread(user.id),
    };

    if (user.role === 'patient') {
      const nextAppointment = one(
        `SELECT a.*, d.name AS doctor_name, d.title AS doctor_title, s.name AS store_name, c.name AS chair_name
         FROM appointments a JOIN users d ON d.id=a.doctor_id JOIN stores s ON s.id=a.store_id
         LEFT JOIN chairs c ON c.id=a.chair_id
         WHERE a.patient_id = ? AND a.status IN ('pending','confirmed','checked_in')
           AND (a.date > ? OR (a.date = ? AND a.start_time >= ?))
         ORDER BY a.date, a.start_time LIMIT 1`,
        Number(user.patient_id), today, today, nowTime,
      );
      const counts = {
        upcoming: Number(one(
          "SELECT COUNT(*) AS c FROM appointments WHERE patient_id=? AND status IN ('pending','confirmed','checked_in') AND date >= ?",
          Number(user.patient_id), today,
        ).c),
        visits: Number(one('SELECT COUNT(*) AS c FROM visits WHERE patient_id = ?', Number(user.patient_id)).c),
        plans: Number(one(
          "SELECT COUNT(*) AS c FROM treatment_plans WHERE patient_id=? AND status IN ('draft','agreed','active')",
          Number(user.patient_id),
        ).c),
        unpaidBills: Number(one(
          "SELECT COUNT(*) AS c FROM bills WHERE patient_id=? AND status='unpaid'", Number(user.patient_id),
        ).c),
      };
      const notifications = all(
        'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 3',
        Number(user.id),
      ).map((n) => ({ id: n.id, title: n.title, content: n.content, isRead: Boolean(n.is_read), createdAt: n.created_at }));
      res.json({
        code: 0,
        data: {
          ...base,
          nextAppointment: nextAppointment ? {
            id: nextAppointment.id, no: nextAppointment.no, date: nextAppointment.date,
            startTime: nextAppointment.start_time, endTime: nextAppointment.end_time,
            status: nextAppointment.status, doctorName: nextAppointment.doctor_name,
            doctorTitle: nextAppointment.doctor_title, storeName: nextAppointment.store_name,
            chairName: nextAppointment.chair_name,
          } : null,
          counts,
          notifications,
        },
      });
      return;
    }

    if (user.role === 'front') {
      const storeId = Number(user.store_id);
      const count = (statuses) => Number(one(
        `SELECT COUNT(*) AS c FROM appointments WHERE store_id=? AND date=? AND status IN (${statuses.map(() => '?').join(',')})`,
        storeId, today, ...statuses,
      ).c);
      const unpaid = one(
        "SELECT COUNT(*) AS cnt, COALESCE(SUM(payable_cents),0) AS amount FROM bills WHERE store_id=? AND status='unpaid'",
        storeId,
      );
      const queue = all(
        `SELECT a.id, a.no, a.start_time, a.status, a.checked_in_at, p.name AS patient_name, d.name AS doctor_name
         FROM appointments a JOIN patients p ON p.id=a.patient_id JOIN users d ON d.id=a.doctor_id
         WHERE a.store_id=? AND a.date=? AND a.status IN ('checked_in','in_progress')
         ORDER BY a.checked_in_at, a.start_time LIMIT 4`,
        storeId, today,
      );
      res.json({
        code: 0,
        data: {
          ...base,
          storeName: one('SELECT name FROM stores WHERE id=?', storeId)?.name || '',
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
      return;
    }

    if (user.role === 'doctor') {
      const shifts = all(
        'SELECT * FROM roster_shifts WHERE doctor_id=? AND date=? ORDER BY start_time',
        Number(user.id), today,
      ).map((row) => ({
        id: row.id, period: row.period, startTime: row.start_time, endTime: row.end_time, status: row.status,
      }));
      const todayAppointments = all(
        `SELECT a.id, a.no, a.date, a.start_time, a.status, p.name AS patient_name, p.allergy,
           (SELECT v.id FROM visits v WHERE v.appointment_id = a.id) AS visit_id
         FROM appointments a JOIN patients p ON p.id=a.patient_id
         WHERE a.doctor_id=? AND a.date=? ORDER BY a.start_time`,
        Number(user.id), today,
      );
      res.json({
        code: 0,
        data: {
          ...base,
          counts: {
            todayAppointments: todayAppointments.length,
            waiting: todayAppointments.filter((row) => ['pending', 'confirmed', 'checked_in'].includes(row.status)).length,
            inProgress: todayAppointments.filter((row) => row.status === 'in_progress').length,
            completed: todayAppointments.filter((row) => row.status === 'completed').length,
            pendingRequests: Number(one(
              "SELECT COUNT(*) AS c FROM schedule_requests WHERE doctor_id=? AND status='pending'", Number(user.id),
            ).c),
          },
          shifts,
          todayAppointments,
        },
      });
      return;
    }

    // admin
    const todayAppointments = Number(one(
      'SELECT COUNT(*) AS c FROM appointments WHERE date=?', today,
    ).c);
    const todayVisits = Number(one(
      "SELECT COUNT(*) AS c FROM visits WHERE date=? AND status='completed'", today,
    ).c);
    const todayRevenue = Number(one(
      "SELECT COALESCE(SUM(payable_cents),0) AS s FROM bills WHERE status='paid' AND substr(paid_at,1,10)=?", today,
    ).s);
    res.json({
      code: 0,
      data: {
        ...base,
        counts: {
          todayAppointments,
          todayVisits,
          todayRevenueCents: todayRevenue,
          pendingRequests: Number(one("SELECT COUNT(*) AS c FROM schedule_requests WHERE status='pending'").c),
          unpaidBills: Number(one("SELECT COUNT(*) AS c FROM bills WHERE status='unpaid'").c),
          doctors: Number(one("SELECT COUNT(*) AS c FROM users WHERE role='doctor' AND status='active'").c),
          patients: Number(one('SELECT COUNT(*) AS c FROM patients').c),
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
