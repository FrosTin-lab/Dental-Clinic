import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { one } from '../db.js';
import { forbidden, unauthorized } from '../lib/errors.js';

export function signToken(user) {
  return jwt.sign({ uid: user.id, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpires });
}

export function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return next(unauthorized());
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    const user = one('SELECT * FROM users WHERE id = ?', Number(payload.uid));
    if (!user || user.status !== 'active') return next(unauthorized('账号已停用或不存在'));
    req.user = user;
    return next();
  } catch {
    return next(unauthorized('登录已过期，请重新登录'));
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden('当前角色没有此操作权限'));
    return next();
  };
}
