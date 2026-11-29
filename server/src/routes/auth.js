import bcrypt from 'bcryptjs';
import express from 'express';
import { one, run } from '../db.js';
import { badRequest, unauthorized } from '../lib/errors.js';
import { mapUser } from '../lib/mappers.js';
import { authRequired, signToken } from '../middleware/auth.js';

const router = express.Router();

router.post('/login', (req, res, next) => {
  try {
    const account = String(req.body?.account || '').trim();
    const password = String(req.body?.password || '');
    if (!account || !password) throw badRequest('请输入账号和密码');
    const user = one('SELECT * FROM users WHERE account = ?', account);
    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      throw unauthorized('账号或密码错误');
    }
    if (user.status !== 'active') throw unauthorized('账号已停用，请联系管理者');
    const token = signToken(user);
    res.json({ code: 0, data: { token, user: mapUser(user) } });
  } catch (error) {
    next(error);
  }
});

router.get('/me', authRequired, (req, res) => {
  res.json({ code: 0, data: { user: mapUser(req.user) } });
});

router.post('/password', authRequired, (req, res, next) => {
  try {
    const oldPassword = String(req.body?.oldPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 6) throw badRequest('新密码至少 6 位');
    const user = one('SELECT * FROM users WHERE id = ?', Number(req.user.id));
    if (!bcrypt.compareSync(oldPassword, user.password_hash)) throw badRequest('原密码不正确');
    run('UPDATE users SET password_hash = ? WHERE id = ?', bcrypt.hashSync(newPassword, 10), user.id);
    res.json({ code: 0, data: { ok: true } });
  } catch (error) {
    next(error);
  }
});

export default router;
