import { getDb } from '../db.js';

/**
 * 关键操作留痕：审批、停诊、冲正、重置、启停账号。
 * 失败不影响主流程。
 */
export function audit(user, action, targetType = '', targetId = null, detail = '') {
  try {
    getDb().prepare(
      `INSERT INTO audit_logs (user_id, role, action, target_type, target_id, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      Number(user?.id) || null,
      user?.role || '',
      action,
      targetType,
      targetId === null || targetId === undefined ? null : Number(targetId),
      String(detail || '').slice(0, 500),
      new Date().toISOString(),
    );
  } catch (error) {
    console.error('[audit] 写入失败', error.message);
  }
}
