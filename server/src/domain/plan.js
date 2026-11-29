export const PLAN_STATUSES = ['draft', 'agreed', 'active', 'completed', 'rejected', 'terminated'];

export const PLAN_TRANSITIONS = {
  draft: ['agreed', 'rejected'],
  agreed: ['active', 'terminated'],
  active: ['completed', 'terminated'],
  completed: [],
  rejected: [],
  terminated: [],
};

export function canTransitionPlan(from, to) {
  return Boolean(PLAN_TRANSITIONS[from]?.includes(to));
}

export function planRequiresConsent(items = [], highRiskServiceIds = new Set()) {
  return items.some((item) => highRiskServiceIds.has(Number(item.service_id ?? item.serviceId)));
}

export function canPatientConfirmPlan({ status, requiresConsent, hasConsent }) {
  if (status !== 'draft') return { ok: false, reason: '方案状态不允许确认' };
  if (requiresConsent && !hasConsent) return { ok: false, reason: '含高风险项目，请先阅读并勾选知情同意' };
  return { ok: true, reason: '' };
}

export function groupedSteps(items = []) {
  const map = new Map();
  for (const item of items) {
    const step = Number(item.step) || 1;
    if (!map.has(step)) map.set(step, []);
    map.get(step).push(item);
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([step, list]) => ({ step, items: list }));
}

export function nextStepAfter(step) {
  return Number(step) + 1;
}

export function planStatusAfterVisit({ currentStatus, completedStep, totalSteps }) {
  if (Number(completedStep) >= Number(totalSteps)) return 'completed';
  if (currentStatus === 'agreed') return 'active';
  return currentStatus === 'active' ? 'active' : 'active';
}

export function planProgress(items = [], completedThroughStep = 0) {
  const steps = groupedSteps(items);
  return {
    totalSteps: steps.length,
    completedSteps: Math.min(steps.length, Number(completedThroughStep) || 0),
    steps,
  };
}
