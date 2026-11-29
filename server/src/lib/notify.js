import { one } from '../db.js';

/**
 * 写入站内消息。dedupeKey 用于去重（如每日预约提醒），重复时静默忽略。
 */
export function notify(db, {
  userId,
  type,
  title,
  content = '',
  relatedType = '',
  relatedId = null,
  dedupeKey = null,
}) {
  if (!userId) return null;
  try {
    const result = db
      .prepare(
        `INSERT INTO notifications
           (user_id, type, title, content, related_type, related_id, dedupe_key, is_read, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      )
      .run(Number(userId), type, title, content, relatedType, relatedId, dedupeKey, new Date().toISOString());
    return Number(result.lastInsertRowid);
  } catch (error) {
    if (String(error.message).includes('UNIQUE')) return null;
    throw error;
  }
}

export function notifyPatientOfAppointment(db, patientId, payload) {
  const user = one(
    "SELECT id FROM users WHERE role='patient' AND patient_id = ? AND status='active'",
    Number(patientId),
  );
  if (!user) return null;
  return notify(db, { userId: user.id, ...payload });
}

export function notifyDoctor(db, doctorId, payload) {
  return notify(db, { userId: doctorId, ...payload });
}

export function notifyFrontOfStore(db, storeId, payload) {
  const rows = db
    .prepare("SELECT id FROM users WHERE role='front' AND store_id = ? AND status='active'")
    .all(Number(storeId));
  return rows.map((row) => notify(db, { userId: row.id, ...payload }));
}

export function unreadCount(userId) {
  const row = one('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0', Number(userId));
  return Number(row?.c || 0);
}
