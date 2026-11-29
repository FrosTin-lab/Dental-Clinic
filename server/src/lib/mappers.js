function safeJsonArray(value) {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function mapStore(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    phone: row.phone,
    hours: row.hours,
    intro: row.intro,
    status: row.status,
  };
}

export function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    account: row.account,
    role: row.role,
    name: row.name,
    phone: row.phone,
    storeId: row.store_id,
    title: row.title,
    intro: row.intro,
    avatar: row.avatar,
    patientId: row.patient_id,
    status: row.status,
  };
}

export function mapPatient(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    gender: row.gender,
    birthDate: row.birth_date,
    phone: row.phone,
    allergy: row.allergy,
    historySummary: row.history_summary,
    storeId: row.store_id,
    storeName: row.store_name || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapService(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    priceCents: row.price_cents,
    unit: row.unit,
    durationMin: row.duration_min,
    isHighRisk: Boolean(row.is_high_risk),
    status: row.status,
    sort: row.sort,
  };
}

export function mapAppointment(row) {
  if (!row) return null;
  return {
    id: row.id,
    no: row.no,
    patientId: row.patient_id,
    patientName: row.patient_name || null,
    patientPhone: row.patient_phone || null,
    patientGender: row.patient_gender || null,
    patientBirth: row.patient_birth || null,
    patientAllergy: row.patient_allergy || null,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name || null,
    doctorTitle: row.doctor_title || null,
    storeId: row.store_id,
    storeName: row.store_name || null,
    chairId: row.chair_id,
    chairName: row.chair_name || null,
    shiftId: row.shift_id,
    date: row.date,
    startTime: row.start_time,
    endTime: row.end_time,
    period: row.period,
    type: row.type,
    reason: row.reason,
    planId: row.plan_id,
    planTitle: row.plan_title || null,
    status: row.status,
    source: row.source,
    createdBy: row.created_by,
    cancelReason: row.cancel_reason,
    checkedInAt: row.checked_in_at,
    inProgressAt: row.in_progress_at,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    visitId: row.visit_id || null,
    queueNo: row.queue_no || null,
  };
}

export function mapVisit(row) {
  if (!row) return null;
  return {
    id: row.id,
    patientId: row.patient_id,
    patientName: row.patient_name || null,
    patientAllergy: row.patient_allergy || null,
    patientBirth: row.patient_birth || null,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name || null,
    appointmentId: row.appointment_id,
    storeId: row.store_id,
    storeName: row.store_name || null,
    date: row.date,
    chiefComplaint: row.chief_complaint,
    examResult: row.exam_result,
    diagnosis: row.diagnosis,
    advice: row.advice,
    photos: safeJsonArray(row.photos),
    planId: row.plan_id,
    planStep: row.plan_step,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    billId: row.bill_id || null,
    billStatus: row.bill_status || null,
  };
}

export function mapPlan(row) {
  if (!row) return null;
  return {
    id: row.id,
    no: row.no,
    patientId: row.patient_id,
    patientName: row.patient_name || null,
    patientPhone: row.patient_phone || null,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name || null,
    doctorTitle: row.doctor_title || null,
    storeId: row.store_id,
    storeName: row.store_name || null,
    title: row.title,
    totalCents: row.total_cents,
    paidCents: row.paid_cents,
    status: row.status,
    submittedAt: row.submitted_at,
    confirmedAt: row.confirmed_at,
    rejectedReason: row.rejected_reason,
    terminatedReason: row.terminated_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    itemCount: row.item_count || null,
    stepCount: row.step_count || null,
    requiresConsent: Boolean(row.requires_consent),
    hasConsent: Boolean(row.has_consent),
  };
}

export function mapBill(row) {
  if (!row) return null;
  return {
    id: row.id,
    no: row.no,
    type: row.type,
    patientId: row.patient_id,
    patientName: row.patient_name || null,
    patientPhone: row.patient_phone || null,
    visitId: row.visit_id,
    planId: row.plan_id,
    planTitle: row.plan_title || null,
    storeId: row.store_id,
    storeName: row.store_name || null,
    originalBillId: row.original_bill_id,
    totalCents: row.total_cents,
    discountCents: row.discount_cents,
    depositCents: row.deposit_cents,
    payableCents: row.payable_cents,
    status: row.status,
    createdBy: row.created_by,
    paidAt: row.paid_at,
    createdAt: row.created_at,
    itemCount: row.item_count || null,
  };
}

export function mapBillItem(row) {
  return {
    id: row.id,
    serviceId: row.service_id,
    name: row.name_snapshot,
    toothCode: row.tooth_code,
    quantity: row.quantity,
    unitPriceCents: row.unit_price_cents,
    amountCents: row.amount_cents,
  };
}

export function mapVisitItem(row) {
  return {
    id: row.id,
    serviceId: row.service_id,
    name: row.name_snapshot,
    toothCode: row.tooth_code,
    quantity: row.quantity,
    unitPriceCents: row.unit_price_cents,
    amountCents: row.amount_cents,
  };
}

export function mapNotification(row) {
  if (!row) return null;
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    content: row.content,
    relatedType: row.related_type,
    relatedId: row.related_id,
    isRead: Boolean(row.is_read),
    createdAt: row.created_at,
  };
}

export function mapShift(row) {
  if (!row) return null;
  return {
    id: row.id,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name || null,
    doctorTitle: row.doctor_title || null,
    storeId: row.store_id,
    storeName: row.store_name || null,
    date: row.date,
    period: row.period,
    startTime: row.start_time,
    endTime: row.end_time,
    status: row.status,
    source: row.source,
    templateId: row.template_id,
    note: row.note,
    appointmentCount: Number(row.appointment_count || 0),
  };
}

export function mapScheduleRequest(row) {
  if (!row) return null;
  return {
    id: row.id,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name || null,
    doctorTitle: row.doctor_title || null,
    storeId: row.store_id,
    storeName: row.store_name || null,
    type: row.type,
    fromShiftId: row.from_shift_id,
    fromShiftDate: row.from_shift_date || null,
    fromShiftPeriod: row.from_shift_period || null,
    targetDate: row.target_date,
    targetPeriod: row.target_period,
    targetStartTime: row.target_start_time,
    targetEndTime: row.target_end_time,
    reason: row.reason,
    status: row.status,
    reviewedBy: row.reviewed_by,
    reviewerName: row.reviewer_name || null,
    reviewedAt: row.reviewed_at,
    reviewNote: row.review_note,
    affectedCount: row.affected_count,
    createdAt: row.created_at,
  };
}

export function mapTemplate(row) {
  if (!row) return null;
  return {
    id: row.id,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name || null,
    doctorTitle: row.doctor_title || null,
    storeId: row.store_id,
    storeName: row.store_name || null,
    weekday: row.weekday,
    period: row.period,
    startTime: row.start_time,
    endTime: row.end_time,
    slotMinutes: row.slot_minutes,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to,
    status: row.status,
  };
}

export const ROLE_LABELS = {
  patient: '患者',
  front: '前台',
  doctor: '牙医',
  admin: '管理者',
};
