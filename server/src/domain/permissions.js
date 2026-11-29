export const ROLE_LABELS = {
  patient: '患者',
  front: '前台',
  doctor: '牙医',
  admin: '管理者',
};

export const ROLE_HOME = {
  patient: '/pages/home/home',
  front: '/pages/home/home',
  doctor: '/pages/home/home',
  admin: '/pages/home/home',
};

/**
 * 功能级权限（数据范围另由 SQL/路由控制）。
 * 用于单测与前端菜单显示。
 */
export const ROLE_CAPABILITIES = {
  patient: [
    'catalog.read', 'appointment.create', 'appointment.read.own', 'appointment.cancel.own',
    'record.read.own', 'plan.read.own', 'plan.confirm.own', 'bill.read.own', 'notification.read',
  ],
  front: [
    'catalog.read', 'appointment.create.any', 'appointment.read.store', 'appointment.confirm.store',
    'appointment.reschedule.store', 'appointment.cancel.store', 'appointment.checkin.store',
    'appointment.no_show.store', 'patient.read.store', 'patient.write.store', 'record.read.store',
    'plan.read.store', 'bill.read.store', 'bill.create.store', 'bill.pay.store', 'queue.read.store',
    'roster.read.store', 'template.read.store', 'notification.read', 'dashboard.front',
  ],
  doctor: [
    'catalog.read', 'appointment.read.own', 'appointment.confirm.own', 'appointment.reschedule.own',
    'appointment.cancel.own', 'appointment.start.own', 'patient.read.own', 'record.write.own',
    'record.read.own', 'plan.write.own', 'plan.read.own', 'bill.read.own', 'roster.read.own',
    'template.read.own', 'schedule_request.create.own', 'schedule_request.read.own',
    'notification.read', 'dashboard.doctor',
  ],
  admin: [
    'catalog.read', 'catalog.write', 'appointment.read.all', 'appointment.manage.all',
    'patient.read.all', 'patient.write.all', 'record.read.all', 'plan.read.all', 'bill.read.all',
    'bill.reverse.all', 'bill.summary.all', 'roster.read.all', 'roster.write.all',
    'template.read.all', 'template.write.all', 'schedule_request.approve.all',
    'staff.read.all', 'staff.write.all', 'dashboard.all', 'notification.read', 'settings.write',
    'demo.reset',
  ],
};

export function roleCan(role, capability) {
  return (ROLE_CAPABILITIES[role] || []).includes(capability);
}

export function isStoreRole(role) {
  return role === 'front' || role === 'doctor';
}
