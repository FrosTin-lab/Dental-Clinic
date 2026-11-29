import express from 'express';
import { all, getDb, one } from '../db.js';
import { mapNotification } from '../lib/mappers.js';
import { authRequired } from '../middleware/auth.js';

const router = express.Router();
router.use(authRequired);

router.get('/', (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize || 20)));
    const offset = (page - 1) * pageSize;
    const where = ['user_id = ?'];
    const params = [Number(req.user.id)];
    if (String(req.query.unread || '') === '1') where.push('is_read = 0');
    const clause = where.join(' AND ');
    const total = Number(one(`SELECT COUNT(*) AS c FROM notifications WHERE ${clause}`, ...params).c);
    const rows = all(
      `SELECT * FROM notifications WHERE ${clause}
       ORDER BY is_read ASC, created_at DESC, id DESC LIMIT ? OFFSET ?`,
      ...params, pageSize, offset,
    );
    const unread = Number(one(
      'SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0', Number(req.user.id),
    ).c);
    res.json({ code: 0, data: { list: rows.map(mapNotification), total, unread, page, pageSize } });
  } catch (error) {
    next(error);
  }
});

router.get('/unread-count', (req, res, next) => {
  try {
    const unread = Number(one(
      'SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0', Number(req.user.id),
    ).c);
    res.json({ code: 0, data: { unread } });
  } catch (error) {
    next(error);
  }
});

router.post('/read', (req, res, next) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Boolean) : [];
    if (ids.length) {
      getDb().prepare(
        `UPDATE notifications SET is_read = 1 WHERE user_id = ? AND id IN (${ids.map(() => '?').join(',')})`,
      ).run(Number(req.user.id), ...ids);
    }
    const unread = Number(one(
      'SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0', Number(req.user.id),
    ).c);
    res.json({ code: 0, data: { unread } });
  } catch (error) {
    next(error);
  }
});

router.post('/read-all', (req, res, next) => {
  try {
    getDb().prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(Number(req.user.id));
    res.json({ code: 0, data: { unread: 0 } });
  } catch (error) {
    next(error);
  }
});

export default router;
