const scheduleService = require('../../services/schedule');
const { requireRole, getUser } = require('../../utils/auth');
const {
  todayString, parseDate, addDays, nextDays, weekdayLabel, dateLabel,
  PERIOD_LABELS, statusMeta, relativeTime,
} = require('../../utils/format');

const REQUEST_TYPES = { leave: '请假', swap: '调班', extra: '新增班次' };
const WEEKDAY_NAMES = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function mondayOf(dateStr) {
  const day = parseDate(dateStr).getDay();
  return addDays(dateStr, day === 0 ? -6 : 1 - day);
}

function buildCalendar(today) {
  return nextDays(7, mondayOf(today)).map((date) => ({
    date,
    weekday: weekdayLabel(date),
    dayNum: date.slice(8, 10),
    dateText: dateLabel(date, false),
    isToday: date === today,
  }));
}

function decorateTemplate(template) {
  const active = template.status === 'active';
  return {
    ...template,
    weekdayLabel: WEEKDAY_NAMES[Number(template.weekday)] || '',
    periodLabel: PERIOD_LABELS[template.period] || template.period,
    timeText: `${template.startTime}-${template.endTime}`,
    effectiveText: `${template.effectiveFrom} 至 ${template.effectiveTo}`,
    statusLabel: active ? '生效中' : '已停用',
    tone: active ? 'green' : 'gray',
  };
}

function decorateRequest(item) {
  const meta = statusMeta('request', item.status);
  const affected = Number(item.affectedCount) || 0;
  let affectedText = '';
  if (affected > 0 && item.type !== 'extra') {
    affectedText = item.status === 'approved'
      ? `已取消 ${affected} 条预约并通知患者改约`
      : `涉及 ${affected} 条预约，审批通过后将被取消`;
  }
  const reviewText = item.status === 'pending'
    ? '等待管理者审批'
    : `${item.reviewerName || '管理者'}${item.status === 'approved' ? '已通过' : '已驳回'}${item.reviewedAt ? ` · ${relativeTime(item.reviewedAt)}` : ''}`;
  return {
    ...item,
    typeLabel: REQUEST_TYPES[item.type] || item.type,
    targetText: `${dateLabel(item.targetDate, false)} ${PERIOD_LABELS[item.targetPeriod] || ''}`,
    timeText: `${item.targetStartTime}-${item.targetEndTime}`,
    statusLabel: meta.label,
    statusTone: meta.tone,
    createdText: relativeTime(item.createdAt),
    reviewText,
    reviewNote: item.reviewNote || '',
    affectedText,
  };
}

Page({
  data: {
    loading: true,
    week: [],
    selectedDate: '',
    weekRangeText: '',
    weekSubText: '',
    userTitle: '',
    storeName: '',
    templates: [],
    requests: [],
    summary: { shiftCount: 0, onCount: 0, appointmentCount: 0, adjustCount: 0 },
    hasShifts: false,
  },

  onLoad() {
    this.setData({ selectedDate: todayString() });
  },

  onShow() {
    if (!requireRole('doctor')) return;
    this.load();
  },

  async load() {
    const user = getUser() || {};
    const today = todayString();
    const week = buildCalendar(today);
    const dateFrom = week[0].date;
    const dateTo = week[6].date;
    this.setData({ loading: true, userTitle: user.title || '牙医' });
    try {
      const [roster, templateResult, requestResult] = await Promise.all([
        scheduleService.roster({ dateFrom, dateTo }),
        scheduleService.templates(),
        scheduleService.requests(),
      ]);
      const shifts = roster.list || [];
      const templates = templateResult.list || [];
      const shiftByDate = {};
      for (const shift of shifts) {
        shiftByDate[shift.date] = shiftByDate[shift.date] || {};
        shiftByDate[shift.date][shift.period] = shift;
      }
      let shiftCount = 0;
      let onCount = 0;
      let appointmentCount = 0;
      const weekData = week.map((day) => {
        const periods = ['AM', 'PM'].map((period) => {
          const shift = (shiftByDate[day.date] || {})[period];
          if (!shift) {
            return { period, periodLabel: PERIOD_LABELS[period], hasShift: false };
          }
          const meta = statusMeta('shift', shift.status);
          return {
            period,
            periodLabel: PERIOD_LABELS[period],
            hasShift: true,
            id: shift.id,
            status: shift.status,
            statusLabel: meta.label,
            statusTone: meta.tone,
            timeText: `${shift.startTime}-${shift.endTime}`,
            appointmentCount: Number(shift.appointmentCount) || 0,
            note: shift.note || '',
            sourceLabel: shift.source === 'override' ? '管理者调整' : '模板生成',
          };
        });
        const activePeriods = periods.filter((item) => item.hasShift);
        const dayAppointments = activePeriods.reduce((sum, item) => sum + item.appointmentCount, 0);
        shiftCount += activePeriods.length;
        onCount += activePeriods.filter((item) => item.status === 'on').length;
        appointmentCount += dayAppointments;
        return {
          ...day,
          periods,
          dayAppointments,
          hasShift: activePeriods.length > 0,
        };
      });
      const storeName = shifts.find((item) => item.storeName)?.storeName
        || templates.find((item) => item.storeName)?.storeName
        || '';
      const weekRangeText = `${dateLabel(dateFrom, false)} - ${dateLabel(dateTo, false)}`;
      const selectedDate = weekData.some((item) => item.date === this.data.selectedDate)
        ? this.data.selectedDate
        : today;
      this.setData({
        loading: false,
        week: weekData,
        selectedDate,
        weekRangeText,
        weekSubText: storeName ? `${weekRangeText} · ${storeName}` : weekRangeText,
        storeName,
        templates: templates.map(decorateTemplate),
        requests: (requestResult.list || []).slice(0, 3).map(decorateRequest),
        summary: {
          shiftCount,
          onCount,
          appointmentCount,
          adjustCount: shiftCount - onCount,
        },
        hasShifts: shiftCount > 0,
      });
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  selectDate(event) {
    const { date } = event.currentTarget.dataset;
    if (date) this.setData({ selectedDate: date });
  },

  goRequest() {
    wx.navigateTo({ url: '/pages/doc/request' });
  },
});

