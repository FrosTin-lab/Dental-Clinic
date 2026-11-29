const notificationService = require('../../services/notifications');
const { requireLogin, getUser } = require('../../utils/auth');
const { relativeTime } = require('../../utils/format');
const { setUnread } = require('../../utils/badge');

const TYPE_META = {
  appointment_success: { icon: 'calendar-check', tone: 'teal' },
  appointment_confirmed: { icon: 'check-circle', tone: 'teal' },
  appointment_reminder: { icon: 'clock', tone: 'orange' },
  appointment_rescheduled: { icon: 'swap', tone: 'blue' },
  appointment_cancelled: { icon: 'x', tone: 'red' },
  appointment_new: { icon: 'calendar', tone: 'blue' },
  appointment_no_show: { icon: 'warning', tone: 'red' },
  checkin_success: { icon: 'location', tone: 'teal' },
  patient_arrived: { icon: 'location', tone: 'teal' },
  plan_pending: { icon: 'clipboard', tone: 'orange' },
  plan_confirmed: { icon: 'check-circle', tone: 'green' },
  plan_rejected: { icon: 'x', tone: 'gray' },
  plan_completed: { icon: 'check', tone: 'green' },
  plan_terminated: { icon: 'warning', tone: 'red' },
  visit_completed: { icon: 'clipboard-check', tone: 'green' },
  bill_created: { icon: 'credit-card', tone: 'orange' },
  bill_pending: { icon: 'wallet', tone: 'orange' },
  payment_success: { icon: 'check-circle', tone: 'green' },
  bill_reversed: { icon: 'swap', tone: 'red' },
  schedule_request: { icon: 'megaphone', tone: 'orange' },
  schedule_approved: { icon: 'check-circle', tone: 'green' },
  schedule_rejected: { icon: 'x', tone: 'red' },
  reschedule_task: { icon: 'swap', tone: 'orange' },
};

Page({
  data: {
    role: '',
    list: [],
    unread: 0,
    onlyUnread: false,
    loading: true,
  },

  onShow() {
    if (!requireLogin()) return;
    this.setData({ role: getUser().role });
    this.load();
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh());
  },

  async load() {
    this.setData({ loading: true });
    try {
      const result = await notificationService.list({
        page: 1,
        pageSize: 50,
        unread: this.data.onlyUnread ? 1 : '',
      });
      const list = (result.list || []).map((item) => {
        const meta = TYPE_META[item.type] || { icon: 'bell', tone: 'gray' };
        return {
          ...item,
          icon: meta.icon,
          tone: meta.tone,
          timeText: relativeTime(item.createdAt),
        };
      });
      this.setData({ list, unread: result.unread || 0, loading: false });
      setUnread(result.unread || 0);
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  toggleFilter(event) {
    const onlyUnread = event.currentTarget.dataset.value === 'unread';
    this.setData({ onlyUnread }, () => this.load());
  },

  async open(event) {
    const { id, read, relatedtype, relatedid } = event.currentTarget.dataset;
    if (!read) {
      try {
        const result = await notificationService.markRead([Number(id)]);
        const list = this.data.list.map((item) => (item.id === Number(id) ? { ...item, isRead: true } : item));
        this.setData({ list, unread: result.unread || 0 });
        setUnread(result.unread || 0);
      } catch (error) {
        // ignore
      }
    }
    const url = this.routeFor(relatedtype, relatedid);
    if (url) wx.navigateTo({ url });
  },

  routeFor(type, relatedId) {
    const role = this.data.role;
    if (type === 'schedule_request') {
      return role === 'admin' ? '/pages/admin/requests' : '/pages/doc/request';
    }
    if (type === 'shift') {
      return role === 'front' ? '/pages/front/roster' : '/pages/doc/schedule';
    }
    if (!relatedId) return '';
    if (type === 'appointment') return `/pages/appointment/detail?id=${relatedId}`;
    if (type === 'plan') return `/pages/plan/detail?id=${relatedId}`;
    if (type === 'bill') return `/pages/bill/detail?id=${relatedId}`;
    if (type === 'visit') return `/pages/record/detail?id=${relatedId}`;
    return '';
  },

  async markAll() {
    try {
      await notificationService.markAllRead();
      const list = this.data.list.map((item) => ({ ...item, isRead: true }));
      this.setData({ list, unread: 0 });
      setUnread(0);
      wx.showToast({ title: '已全部标记已读', icon: 'none' });
    } catch (error) {
      // ignore
    }
  },
});
