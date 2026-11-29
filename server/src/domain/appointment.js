import { toMin } from './time.js';

export const ACTIVE_STATUSES = ['pending', 'confirmed', 'checked_in', 'in_progress'];
export const FINAL_STATUSES = ['completed', 'cancelled', 'no_show'];

export const APPOINTMENT_TRANSITIONS = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['checked_in', 'cancelled', 'no_show'],
  checked_in: ['in_progress', 'completed', 'cancelled'],
  in_progress: ['completed'],
  completed: [],
  cancelled: [],
  no_show: [],
};

export function canTransition(from, to) {
  return Boolean(APPOINTMENT_TRANSITIONS[from]?.includes(to));
}

export function isActiveStatus(status) {
  return ACTIVE_STATUSES.includes(status);
}

/**
 * 患者端取消规则：距开始不足 limitHours 小时不允许线上取消。
 */
export function canPatientCancel({ date, startTime, nowDate, nowTime, limitHours = 1 }) {
  if (date > nowDate) return true;
  if (date < nowDate) return false;
  return toMin(startTime) - toMin(nowTime) >= Number(limitHours) * 60;
}

export function canConfirm(status) {
  return status === 'pending';
}

export function canCheckin(status) {
  return status === 'confirmed' || status === 'pending';
}

export function canStartVisit(status) {
  return status === 'checked_in' || status === 'confirmed';
}

export function canMarkNoShow(status, date, endTime, nowDate, nowTime) {
  return status === 'confirmed' && (date < nowDate || (date === nowDate && toMin(nowTime) >= toMin(endTime)));
}
