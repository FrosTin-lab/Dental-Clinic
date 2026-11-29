const STATUS_META = {
  appointment: {
    pending: { label: '待确认', tone: 'orange' },
    confirmed: { label: '已确认', tone: 'blue' },
    checked_in: { label: '已签到', tone: 'teal' },
    in_progress: { label: '诊疗中', tone: 'purple' },
    completed: { label: '已完成', tone: 'green' },
    cancelled: { label: '已取消', tone: 'gray' },
    no_show: { label: '未到', tone: 'red' },
  },
  plan: {
    draft: { label: '待确认', tone: 'orange' },
    agreed: { label: '已同意', tone: 'blue' },
    active: { label: '执行中', tone: 'teal' },
    completed: { label: '已完成', tone: 'green' },
    rejected: { label: '已拒绝', tone: 'gray' },
    terminated: { label: '已终止', tone: 'red' },
  },
  bill: {
    unpaid: { label: '待支付', tone: 'orange' },
    paid: { label: '已支付', tone: 'green' },
    cancelled: { label: '已作废', tone: 'gray' },
    reversed: { label: '已冲正', tone: 'red' },
  },
  visit: {
    draft: { label: '草稿', tone: 'gray' },
    completed: { label: '已完成', tone: 'green' },
  },
  shift: {
    on: { label: '在岗', tone: 'green' },
    suspended: { label: '停诊', tone: 'red' },
    leave: { label: '请假', tone: 'orange' },
    swapped: { label: '调班', tone: 'blue' },
  },
  request: {
    pending: { label: '待审批', tone: 'orange' },
    approved: { label: '已通过', tone: 'green' },
    rejected: { label: '已驳回', tone: 'red' },
  },
};

const ROLE_LABELS = { patient: '患者', front: '前台', doctor: '牙医', admin: '管理者' };
const APPOINTMENT_TYPE = { initial: '初诊', followup: '复诊', cleaning: '洁牙', emergency: '急诊' };
const PERIOD_LABELS = { AM: '上午', PM: '下午' };
const BILL_TYPE = { treatment: '治疗费', reversal: '冲正单' };
const PAYMENT_METHODS = {
  cash: '现金', wechat: '微信（线下）', alipay: '支付宝（线下）', card: '刷卡',
};
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const PLAN_STATUS_ORDER = ['draft', 'agreed', 'active', 'completed', 'rejected', 'terminated'];

function statusMeta(kind, value) {
  return (STATUS_META[kind] && STATUS_META[kind][value]) || { label: value || '', tone: 'gray' };
}

function roleLabel(role) {
  return ROLE_LABELS[role] || '用户';
}

function money(cents, withSymbol = false) {
  const value = Number(cents || 0);
  const text = (value / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return withSymbol ? `¥${text}` : text;
}

function parseDate(dateStr) {
  if (!dateStr) return null;
  const [year, month, day] = String(dateStr).slice(0, 10).split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

function weekdayLabel(dateStr) {
  const date = parseDate(dateStr);
  return date ? WEEKDAYS[date.getDay()] : '';
}

function dateLabel(dateStr, withWeekday = true) {
  const date = parseDate(dateStr);
  if (!date) return '';
  const text = `${date.getMonth() + 1}月${date.getDate()}日`;
  return withWeekday ? `${text} ${WEEKDAYS[date.getDay()]}` : text;
}

function shortDate(dateStr) {
  const date = parseDate(dateStr);
  if (!date) return '';
  return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function timeRange(start, end) {
  if (!start) return '';
  return end ? `${start}-${end}` : start;
}

function maskPhone(phone) {
  if (!phone || phone.length < 7) return phone || '';
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

function relativeTime(isoString) {
  if (!isoString) return '';
  const time = new Date(isoString).getTime();
  if (Number.isNaN(time)) return '';
  const diff = Date.now() - time;
  if (diff < 60 * 1000) return '刚刚';
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)}小时前`;
  if (diff < 7 * 24 * 60 * 60 * 1000) return `${Math.floor(diff / 86400000)}天前`;
  return dateLabel(isoString.slice(0, 10));
}

function calcAge(birthDate) {
  const date = parseDate(birthDate);
  if (!date) return '';
  const now = new Date();
  let age = now.getFullYear() - date.getFullYear();
  const monthDiff = now.getMonth() - date.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < date.getDate())) age -= 1;
  return age >= 0 ? age : '';
}

function toDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(dateStr, days) {
  const date = parseDate(dateStr) || new Date();
  date.setDate(date.getDate() + days);
  return toDateString(date);
}

function todayString() {
  return toDateString(new Date());
}

function nextDays(count, from = todayString()) {
  return Array.from({ length: count }, (_, index) => addDays(from, index));
}

function fillTemplate(template, data) {
  return template.replace(/\{(\w+)\}/g, (match, key) => (data[key] === undefined ? match : data[key]));
}

module.exports = {
  STATUS_META,
  ROLE_LABELS,
  APPOINTMENT_TYPE,
  PERIOD_LABELS,
  BILL_TYPE,
  PAYMENT_METHODS,
  PLAN_STATUS_ORDER,
  statusMeta,
  roleLabel,
  money,
  dateLabel,
  weekdayLabel,
  shortDate,
  timeRange,
  maskPhone,
  relativeTime,
  calcAge,
  todayString,
  addDays,
  nextDays,
  parseDate,
  fillTemplate,
};
