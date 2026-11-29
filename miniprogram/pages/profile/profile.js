const authService = require('../../services/auth');
const publicService = require('../../services/public');
const { requireLogin, getUser, clearSession, roleLabel } = require('../../utils/auth');
const { setBaseUrl, getBaseUrl } = require('../../config/index');

const MENUS = {
  patient: [
    { icon: 'clipboard', label: '我的病历', url: '/pages/record/list' },
    { icon: 'shield', label: '治疗方案', url: '/pages/plan/list' },
    { icon: 'credit-card', label: '缴费记录', url: '/pages/bill/list' },
    { icon: 'calendar', label: '我的预约', url: '/pages/appointment/list' },
  ],
  front: [
    { icon: 'megaphone', label: '今日队列', url: '/pages/front/queue' },
    { icon: 'calendar', label: '值班表', url: '/pages/front/roster' },
    { icon: 'users', label: '患者管理', url: '/pages/patient/list' },
  ],
  doctor: [
    { icon: 'calendar', label: '我的排班', url: '/pages/doc/schedule' },
    { icon: 'swap', label: '排班申请', url: '/pages/doc/request' },
    { icon: 'calendar-check', label: '我的预约', url: '/pages/appointment/list' },
  ],
  admin: [
    { icon: 'chart', label: '数据看板', url: '/pages/admin/dashboard' },
    { icon: 'check-circle', label: '排班审批', url: '/pages/admin/requests' },
    { icon: 'users', label: '账号管理', url: '/pages/admin/staff' },
    { icon: 'sliders', label: '基础配置', url: '/pages/admin/settings' },
    { icon: 'wallet', label: '财务与日结', url: '/pages/admin/finance' },
  ],
};

Page({
  data: {
    user: {},
    initial: '',
    roleName: '',
    storeName: '',
    menus: [],
    version: 'v1.0.2',
    baseUrl: '',
    showPwd: false,
    oldPassword: '',
    newPassword: '',
    confirmPassword: '',
    showServer: false,
    serverInput: '',
  },

  onShow() {
    if (!requireLogin()) return;
    const user = getUser();
    this.setData({
      user,
      initial: (user.name || 'U').slice(0, 1),
      roleName: roleLabel(user.role),
      menus: MENUS[user.role] || [],
      baseUrl: getBaseUrl(),
      serverInput: getBaseUrl(),
    });
    if (user.storeId) {
      publicService.stores()
        .then((result) => {
          const store = (result.list || []).find((item) => Number(item.id) === Number(user.storeId));
          if (store) this.setData({ storeName: store.name });
        })
        .catch(() => {});
    }
  },

  nav(event) {
    const { url } = event.currentTarget.dataset;
    if (url) wx.navigateTo({ url });
  },

  copyAccount() {
    wx.setClipboardData({ data: this.data.user.account || '' });
  },

  openPwd() {
    this.setData({ showPwd: true, oldPassword: '', newPassword: '', confirmPassword: '' });
  },

  closePwd() {
    this.setData({ showPwd: false });
  },

  noop() {},

  onOldPwd(event) { this.setData({ oldPassword: event.detail.value }); },
  onNewPwd(event) { this.setData({ newPassword: event.detail.value }); },
  onConfirmPwd(event) { this.setData({ confirmPassword: event.detail.value }); },

  async savePwd() {
    const { oldPassword, newPassword, confirmPassword } = this.data;
    if (!oldPassword || !newPassword) {
      wx.showToast({ title: '请填写原密码和新密码', icon: 'none' });
      return;
    }
    if (newPassword.length < 6) {
      wx.showToast({ title: '新密码至少 6 位', icon: 'none' });
      return;
    }
    if (newPassword !== confirmPassword) {
      wx.showToast({ title: '两次输入的新密码不一致', icon: 'none' });
      return;
    }
    try {
      await authService.changePassword(oldPassword, newPassword);
      wx.showToast({ title: '密码已修改', icon: 'success' });
      this.setData({ showPwd: false });
    } catch (error) {
      wx.showToast({ title: error.message || '修改失败', icon: 'none' });
    }
  },

  about() {
    wx.showModal({
      title: '牙牙-FT',
      content: '微信小程序 + Node.js 后端，覆盖预约、排班、就诊、病历、收费与经营看板。\n\n演示账号密码均为 123456。',
      showCancel: false,
    });
  },

  openServer() {
    this.setData({ showServer: true, serverInput: getBaseUrl() });
  },

  closeServer() {
    this.setData({ showServer: false });
  },

  onServerInput(event) {
    this.setData({ serverInput: event.detail.value });
  },

  saveServer() {
    const url = String(this.data.serverInput || '').trim();
    if (!/^https?:\/\/.+/i.test(url)) {
      wx.showToast({ title: '请填写 http(s):// 开头的地址', icon: 'none' });
      return;
    }
    setBaseUrl(url);
    this.setData({ baseUrl: getBaseUrl(), showServer: false });
    wx.showToast({ title: '服务地址已更新', icon: 'none' });
  },

  logout() {
    wx.showModal({
      title: '退出登录',
      content: '退出后需要重新输入账号密码，确定退出吗？',
      success: (res) => {
        if (!res.confirm) return;
        clearSession();
        wx.reLaunch({ url: '/pages/login/login' });
      },
    });
  },
});

