const homeService = require('../../services/home');
const publicService = require('../../services/public');
const appointmentService = require('../../services/appointments');
const { requireLogin, getUser, roleLabel } = require('../../utils/auth');
const { setUnread } = require('../../utils/badge');
const {
  dateLabel, money, statusMeta, PERIOD_LABELS, APPOINTMENT_TYPE,
} = require('../../utils/format');

const ACTIONS = {
  patient: [
    { icon: 'calendar-check', label: '预约挂号', url: '/pages/booking/create' },
    { icon: 'calendar', label: '我的预约', url: '/pages/appointment/list' },
    { icon: 'clipboard', label: '我的病历', url: '/pages/record/list' },
    { icon: 'file-chart', label: '检查报告', url: '/pages/record/list?tab=report' },
    { icon: 'shield', label: '治疗方案', url: '/pages/plan/list' },
    { icon: 'credit-card', label: '缴费记录', url: '/pages/bill/list' },
  ],
  front: [
    { icon: 'plus', label: '新建预约', url: '/pages/booking/create?mode=front' },
    { icon: 'megaphone', label: '今日队列', url: '/pages/front/queue' },
    { icon: 'user-plus', label: '患者建档', url: '/pages/patient/form' },
    { icon: 'credit-card', label: '收费开单', url: '/pages/front/bill-create' },
    { icon: 'users', label: '患者管理', url: '/pages/patient/list' },
    { icon: 'calendar', label: '值班表', url: '/pages/front/roster' },
  ],
  doctor: [
    { icon: 'calendar', label: '我的排班', url: '/pages/doc/schedule' },
    { icon: 'swap', label: '排班申请', url: '/pages/doc/request' },
    { icon: 'calendar-check', label: '我的预约', url: '/pages/appointment/list' },
    { icon: 'users', label: '我的患者', url: '/pages/patient/list?scope=doctor' },
  ],
  admin: [
    { icon: 'chart', label: '数据看板', url: '/pages/admin/dashboard' },
    { icon: 'calendar', label: '排班模板', url: '/pages/admin/template' },
    { icon: 'calendar-check', label: '值班表', url: '/pages/admin/roster' },
    { icon: 'check-circle', label: '排班审批', url: '/pages/admin/requests' },
    { icon: 'users', label: '账号管理', url: '/pages/admin/staff' },
    { icon: 'sliders', label: '基础配置', url: '/pages/admin/settings' },
    { icon: 'wallet', label: '财务日结', url: '/pages/admin/finance' },
    { icon: 'grid', label: '预约总览', url: '/pages/appointment/list' },
  ],
};

function greeting() {
  const hour = new Date().getHours();
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

Page({
  data: {
    role: '',
    user: {},
    roleName: '',
    greeting: '',
    storeName: '',
    announcement: '',
    loading: true,
    unread: 0,
    nextAppointment: null,
    counts: {},
    queue: [],
    todayAppointments: [],
    shifts: [],
    statCards: [],
    actions: [],
    pendingRequests: 0,
    todayRevenue: '0.00',
  },

  onShow() {
    if (!requireLogin()) return;
    this.load();
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh());
  },

  onLoad() {
    publicService.settings()
      .then((settings) => this.setData({ announcement: settings.announcement || '' }))
      .catch(() => {});
  },

  async load() {
    const user = getUser();
    this.setData({ user, role: user.role, roleName: roleLabel(user.role), actions: ACTIONS[user.role] || [], greeting: greeting() });
    try {
      const summary = await homeService.summary();
      setUnread(summary.unread || 0);
      const data = {
        loading: false,
        unread: summary.unread || 0,
        roleName: roleLabel(summary.role),
        storeName: summary.storeName || summary.user?.storeName || '',
      };
      if (summary.role === 'patient') {
        const next = summary.nextAppointment;
        data.nextAppointment = next ? {
          ...next,
          dateText: dateLabel(next.date),
          typeLabel: APPOINTMENT_TYPE[next.type] || '预约',
          statusLabel: statusMeta('appointment', next.status).label,
        } : null;
        data.counts = summary.counts || {};
        data.statCards = [
          { label: '待就诊', value: summary.counts?.upcoming || 0, unit: '次' },
          { label: '历史病历', value: summary.counts?.visits || 0, unit: '份' },
          { label: '在管方案', value: summary.counts?.plans || 0, unit: '个' },
          { label: '待缴费', value: summary.counts?.unpaidBills || 0, unit: '笔', tone: 'orange' },
        ];
      } else if (summary.role === 'front') {
        data.counts = summary.counts || {};
        data.queue = (summary.queue || []).map((item) => ({
          ...item,
          time: item.start_time,
          statusLabel: statusMeta('appointment', item.status).label,
        }));
        data.statCards = [
          { label: '今日预约', value: summary.counts?.appointments || 0, unit: '人' },
          { label: '待签到', value: summary.counts?.waiting || 0, unit: '人', tone: 'orange' },
          { label: '诊疗中', value: summary.counts?.inProgress || 0, unit: '人', tone: 'teal' },
          { label: '待收费', value: summary.counts?.unpaidBills || 0, unit: '笔', tone: 'red' },
        ];
      } else if (summary.role === 'doctor') {
        data.counts = summary.counts || {};
        data.shifts = (summary.shifts || []).map((shift) => ({
          ...shift,
          periodLabel: PERIOD_LABELS[shift.period] || shift.period,
          statusLabel: statusMeta('shift', shift.status).label,
        }));
        data.todayAppointments = (summary.todayAppointments || []).map((item) => ({
          ...item,
          time: item.start_time,
          typeLabel: APPOINTMENT_TYPE[item.type] || '',
          statusLabel: statusMeta('appointment', item.status).label,
        }));
        data.statCards = [
          { label: '今日预约', value: summary.counts?.todayAppointments || 0, unit: '人' },
          { label: '待接诊', value: summary.counts?.waiting || 0, unit: '人', tone: 'orange' },
          { label: '进行中', value: summary.counts?.inProgress || 0, unit: '人', tone: 'teal' },
          { label: '已完成', value: summary.counts?.completed || 0, unit: '人', tone: 'green' },
        ];
        data.pendingRequests = summary.counts?.pendingRequests || 0;
      } else {
        data.counts = summary.counts || {};
        data.pendingRequests = summary.counts?.pendingRequests || 0;
        data.todayRevenue = money(summary.counts?.todayRevenueCents || 0);
        data.statCards = [
          { label: '今日预约', value: summary.counts?.todayAppointments || 0, unit: '人' },
          { label: '今日接诊', value: summary.counts?.todayVisits || 0, unit: '人', tone: 'teal' },
          { label: '今日营收', value: money(summary.counts?.todayRevenueCents || 0), unit: '元', tone: 'green' },
          { label: '待审批', value: summary.counts?.pendingRequests || 0, unit: '条', tone: 'orange' },
        ];
      }
      this.setData(data);
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  goMessages() {
    wx.switchTab({ url: '/pages/messages/messages' });
  },

  nav(event) {
    const { url } = event.currentTarget.dataset;
    if (!url) return;
    if (url === '/pages/messages/messages' || url === '/pages/profile/profile') {
      wx.switchTab({ url });
      return;
    }
    wx.navigateTo({ url });
  },

  openAppointment(event) {
    const { id } = event.currentTarget.dataset;
    wx.navigateTo({ url: `/pages/appointment/detail?id=${id}` });
  },

  async startVisit(event) {
    const { id, visitid } = event.currentTarget.dataset;
    if (visitid) {
      wx.navigateTo({ url: `/pages/doc/visit?id=${visitid}` });
      return;
    }
    try {
      const result = await appointmentService.start(id);
      wx.navigateTo({ url: `/pages/doc/visit?id=${result.visitId}` });
    } catch (error) {
      // 错误提示已由请求层处理
    }
  },

  openQueue() {
    wx.navigateTo({ url: '/pages/front/queue' });
  },

  openRequests() {
    wx.navigateTo({ url: '/pages/admin/requests' });
  },
});
