import { config } from '../config.js';
import { getDb } from '../db.js';
import { compareDateTime, nowHm, todayStr } from '../domain/time.js';
import { canPatientCancel, canTransition } from '../domain/appointment.js';
import { badRequest, conflict, forbidden, notFound } from './errors.js';

export function loadSettings() {
  const settings = {};
  try {
    for (const row of getDb().prepare('SELECT key, value FROM settings').all()) {
      settings[row.key] = row.value;
    }
  } catch {
    // 数据库尚未初始化时返回空配置
  }
  return settings;
}

export function assertAppointmentPermission(user, appointment) {
  if (!appointment) throw notFound('预约不存在');
  if (user.role === 'patient') {
    if (Number(appointment.patient_id) !== Number(user.patient_id)) throw forbidden('只能操作自己的预约');
    return;
  }
  if (user.role === 'doctor') {
    if (Number(appointment.doctor_id) !== Number(user.id)) throw forbidden('只能操作自己的预约');
    return;
  }
  if (user.role === 'front') {
    if (Number(appointment.store_id) !== Number(user.store_id)) throw forbidden('只能操作本门店的预约');
    return;
  }
  if (user.role !== 'admin') throw forbidden('没有预约操作权限');
}

export function assertStatusTransition(from, to) {
  if (!canTransition(from, to)) {
    throw badRequest(`预约状态不允许从「${from}」变更为「${to}」`);
  }
}

export function assertPatientCancelWindow(appointment, settings = {}) {
  const limitHours = Number(settings.cancel_limit_hours || 1);
  const ok = canPatientCancel({
    date: appointment.date,
    startTime: appointment.start_time,
    nowDate: todayStr(config.timezone),
    nowTime: nowHm(config.timezone),
    limitHours,
  });
  if (!ok) throw conflict(`距预约开始不足 ${limitHours} 小时，请联系前台取消或改约`);
}

export function ensureNotPast(date, startTime) {
  if (compareDateTime(date, startTime, todayStr(config.timezone), nowHm(config.timezone)) < 0) {
    throw badRequest('不能操作已过去的时段');
  }
}
