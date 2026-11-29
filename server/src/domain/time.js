const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function todayStr(timeZone = 'Asia/Shanghai', date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function nowHm(timeZone = 'Asia/Shanghai', date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('hour')}:${get('minute')}`;
}

export function parseDate(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatDate(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr, days) {
  const date = parseDate(dateStr);
  date.setUTCDate(date.getUTCDate() + days);
  return formatDate(date);
}

export function weekdayOf(dateStr) {
  const day = parseDate(dateStr).getUTCDay();
  return day === 0 ? 7 : day;
}

export function toMin(hm) {
  const [h, m] = String(hm).split(':').map(Number);
  return h * 60 + m;
}

export function toHm(minutes) {
  const total = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function eachSlot(startTime, endTime, stepMinutes) {
  const out = [];
  const step = Math.max(5, Number(stepMinutes) || 30);
  for (let m = toMin(startTime); m + step <= toMin(endTime); m += step) {
    out.push(toHm(m));
  }
  return out;
}

export function inDateRange(dateStr, from, to) {
  return (!from || dateStr >= from) && (!to || dateStr <= to);
}

export function dateRange(from, to) {
  const out = [];
  let current = from;
  while (current <= to && out.length < 400) {
    out.push(current);
    current = addDays(current, 1);
  }
  return out;
}

export function compareDateTime(dateA, timeA, dateB, timeB) {
  if (dateA !== dateB) return dateA < dateB ? -1 : 1;
  const a = toMin(timeA);
  const b = toMin(timeB);
  return a === b ? 0 : a < b ? -1 : 1;
}

export function isPastDateTime(dateStr, timeStr, timeZone = 'Asia/Shanghai', now = new Date()) {
  return compareDateTime(dateStr, timeStr, todayStr(timeZone, now), nowHm(timeZone, now)) <= 0;
}

export function isToday(dateStr, timeZone = 'Asia/Shanghai', now = new Date()) {
  return dateStr === todayStr(timeZone, now);
}

export function formatDateCn(dateStr) {
  if (!dateStr) return '';
  const date = parseDate(dateStr);
  return `${date.getUTCMonth() + 1}月${date.getUTCDate()}日`;
}

export function formatDateWithWeek(dateStr) {
  if (!dateStr) return '';
  return `${formatDateCn(dateStr)} ${WEEKDAYS[parseDate(dateStr).getUTCDay()]}`;
}

export function nextDays(count, from = todayStr()) {
  return Array.from({ length: count }, (_, i) => addDays(from, i));
}

export function minutesBetween(startHm, endHm) {
  return toMin(endHm) - toMin(startHm);
}

export function weekdayLabel(weekday) {
  return WEEKDAYS[Number(weekday) % 7];
}

export function nowIso() {
  return new Date().toISOString();
}
