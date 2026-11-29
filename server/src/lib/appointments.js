import { one, all } from '../db.js';
import { config } from '../config.js';
import { addDays, eachSlot, todayStr, weekdayOf, nowHm, toMin } from '../domain/time.js';
import { buildSlots } from '../domain/schedule.js';

export const APPOINTMENT_FROM = `
  FROM appointments a
  JOIN patients p ON p.id = a.patient_id
  JOIN users d ON d.id = a.doctor_id
  JOIN stores s ON s.id = a.store_id
  LEFT JOIN chairs c ON c.id = a.chair_id
`;

export const APPOINTMENT_FIELDS = `
  a.*,
  p.name AS patient_name, p.phone AS patient_phone, p.gender AS patient_gender,
  p.birth_date AS patient_birth, p.allergy AS patient_allergy,
  d.name AS doctor_name, d.title AS doctor_title,
  s.name AS store_name,
  c.name AS chair_name,
  (SELECT v.id FROM visits v WHERE v.appointment_id = a.id LIMIT 1) AS visit_id
`;

export function getAppointmentRow(id) {
  return one(`SELECT ${APPOINTMENT_FIELDS} ${APPOINTMENT_FROM} WHERE a.id = ?`, Number(id));
}

export function findShift(doctorId, date, startTime) {
  const period = toMin(startTime) < toMin('12:00') ? 'AM' : 'PM';
  return one(
    "SELECT * FROM roster_shifts WHERE doctor_id = ? AND date = ? AND period = ? AND status = 'on'",
    Number(doctorId), date, period,
  );
}

export function activeAppointmentsOfSlot(doctorId, date, startTime) {
  return all(
    `SELECT * FROM appointments
     WHERE doctor_id = ? AND date = ? AND start_time = ?
       AND status IN ('pending','confirmed','checked_in','in_progress')`,
    Number(doctorId), date, startTime,
  );
}

export function patientConflict(patientId, date, startTime) {
  return one(
    `SELECT id FROM appointments
     WHERE patient_id = ? AND date = ? AND start_time = ?
       AND status IN ('pending','confirmed','checked_in','in_progress')`,
    Number(patientId), date, startTime,
  );
}

export function pickFreeChair(db, storeId, date, startTime) {
  const chairs = db.prepare("SELECT * FROM chairs WHERE store_id = ? AND status='active' ORDER BY id").all(Number(storeId));
  for (const chair of chairs) {
    const busy = db.prepare(
      `SELECT id FROM appointments
       WHERE chair_id = ? AND date = ? AND start_time = ?
         AND status IN ('pending','confirmed','checked_in','in_progress')`,
    ).get(chair.id, date, startTime);
    if (!busy) return chair;
  }
  return null;
}

export function validateSlot({ doctorId, date, startTime, settings }) {
  if (date < todayStr(config.timezone)) return { ok: false, message: '不能预约过去的日期' };
  const maxDays = Number(settings?.booking_days_ahead || 14);
  const maxDate = addDays(todayStr(config.timezone), maxDays);
  if (date > maxDate) return { ok: false, message: `最多可预约未来 ${maxDays} 天` };
  const shift = findShift(doctorId, date, startTime);
  if (!shift) return { ok: false, message: '该时段医生没有排班，请重新选择' };
  const slots = eachSlot(shift.start_time, shift.end_time, shift.slot_minutes || 30);
  if (!slots.includes(startTime)) return { ok: false, message: '该时段不是可预约时段' };
  const now = { date: todayStr(config.timezone), time: nowHm(config.timezone) };
  if (date === now.date && toMin(startTime) <= toMin(now.time)) {
    return { ok: false, message: '该时段已过，请选择更晚的时间' };
  }
  if (activeAppointmentsOfSlot(doctorId, date, startTime).length) {
    return { ok: false, message: '该时段已被预约，请重新选择' };
  }
  return { ok: true, shift };
}

export function buildDayAvailability({ doctorId, storeId, date }) {
  const shifts = all(
    "SELECT * FROM roster_shifts WHERE doctor_id = ? AND date = ? AND status = 'on' ORDER BY start_time",
    Number(doctorId), date,
  ).filter((shift) => !storeId || Number(shift.store_id) === Number(storeId));
  const appointments = all(
    `SELECT start_time FROM appointments
     WHERE doctor_id = ? AND date = ?
       AND status IN ('pending','confirmed','checked_in','in_progress')`,
    Number(doctorId), date,
  ).map((row) => row.start_time);
  const slots = shifts.flatMap((shift) => buildSlots({
    date,
    startTime: shift.start_time,
    endTime: shift.end_time,
    slotMinutes: shift.slot_minutes || 30,
    bookedTimes: appointments,
    nowDate: todayStr(config.timezone),
    nowTime: nowHm(config.timezone),
  }).map((slot) => ({ ...slot, shiftId: shift.id, period: shift.period })));
  const availableCount = slots.filter((slot) => slot.status === 'available').length;
  return { date, weekday: weekdayOf(date), slots, availableCount };
}

export function appointmentVisibilityWhere(user, requestedStoreId) {
  if (user.role === 'patient') {
    return { clause: 'a.patient_id = ?', params: [Number(user.patient_id)] };
  }
  if (user.role === 'doctor') {
    return { clause: 'a.doctor_id = ?', params: [Number(user.id)] };
  }
  if (user.role === 'front') {
    return { clause: 'a.store_id = ?', params: [Number(user.store_id)] };
  }
  if (requestedStoreId) {
    return { clause: 'a.store_id = ?', params: [Number(requestedStoreId)] };
  }
  return { clause: '1=1', params: [] };
}
