import bcrypt from 'bcryptjs';
import express from 'express';
import { all, getDb, one } from '../db.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { mapUser } from '../lib/mappers.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { nowIso } from '../domain/time.js';
import { audit } from '../lib/audit.js';

const router = express.Router();
router.use(authRequired, requireRole('admin'));

router.get('/', (req, res, next) => {
  try {
    const where = ["u.role IN ('front','doctor','admin')"];
    const params = [];
    if (req.query.role) {
      where.push('u.role = ?');
      params.push(String(req.query.role));
    }
    if (req.query.storeId) {
      where.push('u.store_id = ?');
      params.push(Number(req.query.storeId));
    }
    if (req.query.status) {
      where.push('u.status = ?');
      params.push(String(req.query.status));
    }
    if (req.query.keyword) {
      where.push('(u.name LIKE ? OR u.account LIKE ? OR u.phone LIKE ?)');
      const keyword = `%${String(req.query.keyword).trim()}%`;
      params.push(keyword, keyword, keyword);
    }
    const rows = all(
      `SELECT u.*, s.name AS store_name FROM users u
       LEFT JOIN stores s ON s.id = u.store_id
       WHERE ${where.join(' AND ')}
       ORDER BY CASE u.role WHEN 'admin' THEN 0 WHEN 'front' THEN 1 ELSE 2 END, u.id`,
      ...params,
    );
    res.json({
      code: 0,
      data: { list: rows.map((row) => ({ ...mapUser(row), storeName: row.store_name || null })) },
    });
  } catch (error) {
    next(error);
  }
});

router.post('/', (req, res, next) => {
  try {
    const body = req.body || {};
    const account = String(body.account || '').trim();
    const password = String(body.password || '123456');
    const role = String(body.role || '');
    const name = String(body.name || '').trim();
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(account)) throw badRequest('账号需为 3-20 位字母、数字或下划线');
    if (password.length < 6) throw badRequest('密码至少 6 位');
    if (!['front', 'doctor', 'admin'].includes(role)) throw badRequest('角色不正确');
    if (!name) throw badRequest('请输入姓名');
    const storeId = role === 'admin' ? (body.storeId ? Number(body.storeId) : null) : Number(body.storeId);
    if (role !== 'admin' && !storeId) throw badRequest('前台/牙医必须归属门店');
    if (one('SELECT id FROM users WHERE account = ?', account)) throw conflict('账号已存在');
    const now = nowIso();
    const result = getDb().prepare(
      `INSERT INTO users (account, password_hash, role, name, phone, store_id, title, intro, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
    ).run(
      account, bcrypt.hashSync(password, 10), role, name, String(body.phone || '').slice(0, 20),
      storeId, String(body.title || '').slice(0, 50), String(body.intro || '').slice(0, 500), now,
    );
    const user = one(
      'SELECT u.*, s.name AS store_name FROM users u LEFT JOIN stores s ON s.id=u.store_id WHERE u.id=?',
      Number(result.lastInsertRowid),
    );
    res.status(201).json({ code: 0, data: { user: { ...mapUser(user), storeName: user.store_name } } });
  } catch (error) {
    next(error);
  }
});

router.put('/:id', (req, res, next) => {
  try {
    const user = one('SELECT * FROM users WHERE id = ?', Number(req.params.id));
    if (!user) throw notFound('账号不存在');
    const body = req.body || {};
    const name = body.name !== undefined ? String(body.name).trim() : user.name;
    if (!name) throw badRequest('姓名不能为空');
    const storeId = body.storeId !== undefined ? Number(body.storeId) : user.store_id;
    if (user.role !== 'admin' && !storeId) throw badRequest('前台/牙医必须归属门店');
    getDb().prepare(
      'UPDATE users SET name=?, phone=?, store_id=?, title=?, intro=? WHERE id=?',
    ).run(
      name, String(body.phone ?? user.phone).slice(0, 20), storeId,
      String(body.title ?? user.title).slice(0, 50), String(body.intro ?? user.intro).slice(0, 500), user.id,
    );
    const updated = one(
      'SELECT u.*, s.name AS store_name FROM users u LEFT JOIN stores s ON s.id=u.store_id WHERE u.id=?',
      user.id,
    );
    res.json({ code: 0, data: { user: { ...mapUser(updated), storeName: updated.store_name } } });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/toggle', (req, res, next) => {
  try {
    const user = one('SELECT * FROM users WHERE id = ?', Number(req.params.id));
    if (!user) throw notFound('账号不存在');
    if (Number(user.id) === Number(req.user.id)) throw badRequest('不能停用当前登录账号');
    const nextStatus = user.status === 'active' ? 'disabled' : 'active';
    getDb().prepare('UPDATE users SET status=? WHERE id=?').run(nextStatus, user.id);
    audit(req.user, nextStatus === 'active' ? 'staff.enable' : 'staff.disable', 'user', user.id);
    res.json({ code: 0, data: { status: nextStatus } });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/reset-password', (req, res, next) => {
  try {
    const user = one('SELECT * FROM users WHERE id = ?', Number(req.params.id));
    if (!user) throw notFound('账号不存在');
    const password = String(req.body?.password || '123456');
    if (password.length < 6) throw badRequest('密码至少 6 位');
    getDb().prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(password, 10), user.id);
    res.json({ code: 0, data: { ok: true, password } });
  } catch (error) {
    next(error);
  }
});

export default router;
