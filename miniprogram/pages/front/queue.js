const appointmentService = require('../../services/appointments');
const { requireLogin, getUser } = require('../../utils/auth');
const { dateLabel, statusMeta } = require('../../utils/format');

const REFRESH_MS = 30000;

function nowHm() {
  const date = new Date();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

Page({
  data: {
    role: '',
    date: '',
    dateText: '',
    countItems: [],
    groups: [],
    loading: true,
    hasLoaded: false,
    loadFailed: false,
    autoStopped: false,
    refreshing: false,
    lastUpdated: '',
    checkingId: 0,
  },

  onLoad() {
    if (!requireLogin()) return;
    const user = getUser();
    if (!['front', 'admin'].includes(user.role)) {
      wx.showToast({ title: '当前账号没有此页面权限', icon: 'none' });
      wx.reLaunch({ url: '/pages/home/home' });
      return;
    }
    this.ready = true;
    this.setData({ role: user.role });
  },

  onShow() {
    if (!this.ready || !requireLogin()) return;
    this.load({ silent: this.data.hasLoaded });
    this.startTimer();
  },

  onHide() {
    this.stopTimer();
  },

  onUnload() {
    this.stopTimer();
  },

  startTimer() {
    this.stopTimer();
    this.timer = setInterval(() => {
      if (this.loadingLock) return;
      this.load({ silent: true, auto: true });
    }, REFRESH_MS);
  },

  stopTimer() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  },

  onPullRefresh() {
    this.setData({ refreshing: true });
    this.load({ silent: true }).then(() => {
      this.setData({ refreshing: false });
      this.startTimer();
    });
  },

  manualRefresh() {
    this.failCount = 0;
    this.setData({ autoStopped: false });
    this.startTimer();
    this.load({ silent: this.data.hasLoaded }).then(() => {
      if (!this.data.loadFailed) {
        wx.showToast({ title: '队列已刷新', icon: 'none', duration: 1200 });
      }
    });
  },

  async load(options = {}) {
    if (this.loadingLock) return;
    this.loadingLock = true;
    if (!options.silent) this.setData({ loading: true });
    try {
      const result = await appointmentService.queue();
      const list = (result.list || []).map((row) => {
        const meta = statusMeta('appointment', row.status);
        return {
          id: row.id,
          no: row.no || '',
          queueNo: row.queueNo ? String(row.queueNo) : '—',
          patientName: row.patientName || '患者',
          allergyWarning: row.patientAllergy && row.patientAllergy !== '无' ? row.patientAllergy : '',
          timeRange: row.startTime ? `${row.startTime}-${row.endTime}` : '',
          doctorText: `${row.doctorName || ''}${row.doctorTitle ? ' ' + row.doctorTitle : ''}`,
          status: row.status,
          statusLabel: meta.label,
          canCheckin: row.status === 'confirmed' || row.status === 'pending',
          isCheckedIn: row.status === 'checked_in',
          isInProgress: row.status === 'in_progress',
        };
      });
      const groups = [
        {
          key: 'in_progress',
          title: '诊疗中',
          hint: '牙医正在接诊',
          items: list.filter((row) => row.status === 'in_progress'),
        },
        {
          key: 'checked_in',
          title: '已签到 · 候诊中',
          hint: '请引导患者到诊室候诊',
          items: list.filter((row) => row.status === 'checked_in'),
        },
        {
          key: 'waiting',
          title: '待签到',
          hint: '到店后点击签到',
          items: list.filter((row) => row.status === 'confirmed' || row.status === 'pending'),
        },
      ].filter((group) => group.items.length);
      const counts = result.counts || {};
      this.setData({
        date: result.date || '',
        dateText: result.date ? dateLabel(result.date) : '',
        countItems: [
          { label: '候诊', value: Number(counts.waiting || 0) },
          { label: '已签到', value: Number(counts.checkedIn || 0) },
          { label: '诊疗中', value: Number(counts.inProgress || 0) },
        ],
        groups,
        loading: false,
        hasLoaded: true,
        loadFailed: false,
        lastUpdated: nowHm(),
      });
      this.failCount = 0;
    } catch (error) {
      this.setData({ loading: false, loadFailed: true });
      if (options.auto) {
        this.stopTimer();
        this.setData({ autoStopped: true });
      }
    } finally {
      this.loadingLock = false;
    }
  },

  async checkin(event) {
    const id = Number(event.currentTarget.dataset.id);
    if (!id || this.data.checkingId) return;
    this.setData({ checkingId: id });
    try {
      const result = await appointmentService.checkin(id);
      const queueNo = result && result.appointment ? result.appointment.queueNo : null;
      wx.showToast({
        title: queueNo ? `签到成功，候诊号 ${queueNo}` : '签到成功',
        icon: 'none',
        duration: 1800,
      });
      this.load({ silent: true });
    } catch (error) {
      // 错误提示由请求层统一处理
    } finally {
      this.setData({ checkingId: 0 });
    }
  },

  remind(event) {
    const name = event.currentTarget.dataset.name || '该患者';
    wx.showModal({
      title: '候诊提醒',
      content: `请提醒 ${name} 到诊室候诊，医生准备好后会按候诊号叫号。`,
      showCancel: false,
      confirmText: '知道了',
    });
  },

  openDetail(event) {
    const { id } = event.currentTarget.dataset;
    if (id) wx.navigateTo({ url: `/pages/appointment/detail?id=${id}` });
  },
});
