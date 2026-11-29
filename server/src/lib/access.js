import { forbidden } from './errors.js';
import { one } from '../db.js';
import { isStoreRole } from '../domain/permissions.js';

export function isAdmin(user) {
  return user?.role === 'admin';
}

export function isFront(user) {
  return user?.role === 'front';
}

export function isDoctor(user) {
  return user?.role === 'doctor';
}

export function isPatient(user) {
  return user?.role === 'patient';
}

/** 管理者：可选按查询参数筛店；前台/牙医：强制本店；患者：无门店视角。 */
export function effectiveStoreId(user, queryStoreId) {
  if (isAdmin(user)) return queryStoreId ? Number(queryStoreId) : null;
  if (isStoreRole(user?.role)) return Number(user.store_id);
  return null;
}

export function assertStoreAccess(user, storeId) {
  if (isAdmin(user)) return;
  if (!isStoreRole(user?.role)) throw forbidden('当前角色没有门店数据权限');
  if (Number(user.store_id) !== Number(storeId)) throw forbidden('只能访问本门店的数据');
}

export function assertPatientAccess(user, patient) {
  if (!patient) throw forbidden('患者不存在');
  if (isPatient(user)) {
    if (Number(user.patient_id) !== Number(patient.id)) throw forbidden('只能查看自己的资料');
    return;
  }
  if (isDoctor(user)) {
    const linked = one(
      `SELECT 1 AS ok FROM appointments WHERE doctor_id = ? AND patient_id = ?
       UNION SELECT 1 FROM visits WHERE doctor_id = ? AND patient_id = ? LIMIT 1`,
      Number(user.id), Number(patient.id), Number(user.id), Number(patient.id),
    );
    if (!linked) throw forbidden('只能查看自己接诊的患者');
    return;
  }
  assertStoreAccess(user, patient.store_id);
}

export function assertDoctorSelf(user, doctorId) {
  if (isDoctor(user) && Number(user.id) !== Number(doctorId)) {
    throw forbidden('只能操作自己的排班与患者');
  }
}

export function scopeStoreId(user, requestedStoreId) {
  if (isAdmin(user)) return requestedStoreId ? Number(requestedStoreId) : null;
  return Number(user.store_id);
}
