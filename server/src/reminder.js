import { all, getDb, one } from './db.js';
import { addDays, todayStr } from './domain/time.js';
import { notifyPatientOfAppointment } from './lib/notify.js';

export function runReminders() {
  try {
    const tomorrow = addDays(todayStr(), 1);
    const appointments = all(
      `SELECT * FROM appointments
       WHERE date = ? AND status IN ('confirmed','checked_in')
       ORDER BY start_time`,
      tomorrow,
    );
    let created = 0;
    for (const appointment of appointments) {
      const count = notifyPatientOfAppointment(getDb(), appointment.patient_id, {
        type: 'appointment_reminder',
        title: '预约提醒',
        content: `您明天 ${appointment.start_time} 有预约，请提前 10 分钟到店签到。`,
        relatedType: 'appointment',
        relatedId: appointment.id,
        dedupeKey: `reminder:appointment:${appointment.id}:${tomorrow}`,
      });
      if (count) created += 1;
    }
    if (created) console.log(`[reminder] 已生成 ${created} 条预约提醒`);
    return created;
  } catch (error) {
    console.error('[reminder] 生成提醒失败', error.message);
    return 0;
  }
}

export function startReminderJob() {
  runReminders();
  const timer = setInterval(runReminders, 60 * 60 * 1000);
  timer.unref?.();
  return timer;
}
