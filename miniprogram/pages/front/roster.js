const scheduleService = require('../../services/schedule');
const { requireLogin, getUser } = require('../../utils/auth');
const {
  dateLabel, weekdayLabel, timeRange, PERIOD_LABELS, statusMeta, todayString, parseDate, addDays,
} = require('../../utils/format');

const TABS = [
  { key: 'today', label: '今日值班' },
  { key: 'week', label: '本周' },
  { key: 'templates', label: '排班模板' },
];
const WEEK_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const TEMPLATE_STATUS = {
  active: { label: '启用', tone: 'green' },
  disabled: { label: '停用', tone: 'gray' },
};

function weekStartOf(dateStr) {
  const date = parseDate(dateStr) || new Date();
  const day = date.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  return addDays(dateStr, offset);
}

function mapShiftRow(shift) {
  const meta = statusMeta('shift', shift.status);
  return {
    id: shift.id,
    initial: (shift.doctorName || '医').slice(0, 1),
    doctorName: shift.doctorName || '未安排',
    doctorTitle: shift.doctorTitle || '',
    metaText: [PERIOD_LABELS[shift.period] || shift.period, timeRange(shift.startTime, shift.endTime), shift.storeName]
      .filter(Boolean)
      .join(' · '),
    note: shift.note || '',
    status: shift.status,
    statusLabel: meta.label,
    statusTone: meta.tone,
    slotText: '',
    effectiveText: '',
    appointmentText: `预约 ${Number(shift.appointmentCount || 0)}`,
  };
}

function mapTemplateRow(template) {
  const meta = TEMPLATE_STATUS[template.status] || TEMPLATE_STATUS.disabled;
  return {
    id: template.id,
    initial: (template.doctorName || '医').slice(0, 1),
    doctorName: template.doctorName || '未安排',
    doctorTitle: template.doctorTitle || '',
    metaText: [PERIOD_LABELS[template.period] || template.period, timeRange(template.startTime, template.endTime), template.storeName]
      .filter(Boolean)
      .join(' · '),
    note: '',
    statusLabel: meta.label,
    statusTone: meta.tone,
    slotText: `每号 ${Number(template.slotMinutes || 30)} 分钟`,
    effectiveText: `${template.effectiveFrom || ''} 至 ${template.effectiveTo || ''}`,
    appointmentText: '',
  };
}

Page({
  data: {
    tabs: TABS,
    activeTab: 'today',
    loading: true,
    hasLoaded: false,
    isAdmin: false,
    subtitle: '',
    readonlyHint: '',
    today: '',
    todayText: '',
    todayShifts: [],
    weekGroups: [],
    templateGroups: [],
    weekRangeText: '',
  },

  onLoad() {
    if (!requireLogin()) return;
    const user = getUser();
    if (!['front', 'admin'].includes(user.role)) {
      wx.showToast({ title: '当前账号没有此页面权限', icon: 'none' });
      wx.reLaunch({ url: '/pages/home/home' });
      return;
    }
    const today = todayString();
    const isAdmin = user.role === 'admin';
    this.ready = true;
    this.setData({
      isAdmin,
      today,
      todayText: dateLabel(today),
      subtitle: isAdmin ? '全连锁值班安排 · 只读' : '本店值班安排 · 只读',
      readonlyHint: isAdmin
        ? '此页面只读，如需调整医生班次请到「值班表管理」操作。'
        : '前台只读，修改排班请联系管理者。',
    });
  },

  onShow() {
    if (!this.ready || !requireLogin()) return;
    this.load();
  },

  async load() {
    if (this.loadingLock) return;
    this.loadingLock = true;
    const today = this.data.today;
    const weekStart = weekStartOf(today);
    const weekEnd = addDays(weekStart, 6);
    if (!this.data.hasLoaded) this.setData({ loading: true });
    try {
      const results = await Promise.all([
        scheduleService.roster({ dateFrom: today, dateTo: today }),
        scheduleService.roster({ dateFrom: weekStart, dateTo: weekEnd }),
        scheduleService.templates(),
      ]);
      const todayList = results[0] && results[0].list ? results[0].list : [];
      const weekList = results[1] && results[1].list ? results[1].list : [];
      const templateList = results[2] && results[2].list ? results[2].list : [];
      const todayShifts = todayList.map(mapShiftRow);
      const weekMap = {};
      for (const shift of weekList) {
        if (!weekMap[shift.date]) weekMap[shift.date] = [];
        weekMap[shift.date].push(shift);
      }
      const weekGroups = Object.keys(weekMap)
        .sort()
        .map((date) => ({
          key: date,
          dateText: dateLabel(date),
          weekday: weekdayLabel(date),
          isToday: date === today,
          items: weekMap[date].map(mapShiftRow),
        }));
      const templateGroups = WEEK_LABELS.map((label, index) => {
        const weekday = index + 1;
        const items = templateList
          .filter((template) => Number(template.weekday) === weekday)
          .map(mapTemplateRow);
        return { key: `weekday-${weekday}`, title: label, items };
      }).filter((group) => group.items.length);
      this.setData({
        todayShifts,
        weekGroups,
        templateGroups,
        weekRangeText: `${dateLabel(weekStart, false)} - ${dateLabel(weekEnd, false)}`,
        loading: false,
        hasLoaded: true,
      });
    } catch (error) {
      this.setData({ loading: false });
    } finally {
      this.loadingLock = false;
    }
  },

  onTabTap(event) {
    const key = event.currentTarget.dataset.tab;
    if (!key || key === this.data.activeTab) return;
    this.setData({ activeTab: key });
  },

  async refresh() {
    if (this.loadingLock) return;
    await this.load();
    if (this.data.hasLoaded) wx.showToast({ title: '排班已刷新', icon: 'none', duration: 1200 });
  },
});
