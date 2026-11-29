const authService = require('../../services/auth');
const publicService = require('../../services/public');
const { setSession, clearSession, getUser } = require('../../utils/auth');
const { setBaseUrl, getBaseUrl } = require('../../config/index');

const ACCOUNTS = [
  { role: 'patient', roleLabel: '患者', account: 'patient01', name: '陈静', desc: '预约 / 记录 / 缴费', icon: 'user' },
  { role: 'front', roleLabel: '前台', account: 'front01', name: '前台小雅', desc: '代约 / 签到 / 收费', icon: 'store' },
  { role: 'doctor', roleLabel: '牙医', account: 'doctor01', name: '王医生', desc: '服务 / 记录 / 排班', icon: 'tooth' },
  { role: 'admin', roleLabel: '管理者', account: 'admin', name: '周院长', desc: '审批 / 看板 / 配置', icon: 'shield' },
];

const ALL_ACCOUNTS = [
  ...ACCOUNTS,
  { role: 'front', roleLabel: '前台', account: 'front02', name: '前台小陈', desc: '后湖店前台', icon: 'store' },
  { role: 'doctor', roleLabel: '牙医', account: 'doctor02', name: '李医生', desc: '种植修复 · 麓南店', icon: 'tooth' },
  { role: 'doctor', roleLabel: '牙医', account: 'doctor03', name: '张医生', desc: '口腔正畸 · 后湖店', icon: 'tooth' },
  { role: 'doctor', roleLabel: '牙医', account: 'doctor04', name: '赵医生', desc: '综合 / 儿牙 · 后湖店', icon: 'tooth' },
  { role: 'patient', roleLabel: '患者', account: 'patient02', name: '刘洋', desc: '后湖店患者', icon: 'user' },
  { role: 'patient', roleLabel: '患者', account: 'patient03', name: '周敏', desc: '麓南店患者', icon: 'user' },
];

Page({
  data: {
    chainName: '牙牙-FT',
    announcement: '',
    account: '',
    password: '',
    loading: false,
    accounts: ACCOUNTS,
    allAccounts: ALL_ACCOUNTS,
    showAll: false,
    currentUser: null,
    currentInitial: '',
    baseUrl: '',
    showServer: false,
    serverInput: '',
    version: 'v1.0.2',
  },

  onLoad() {
    const user = getUser();
    this.setData({
      currentUser: user,
      currentInitial: user && user.name ? String(user.name).slice(0, 1) : '',
      baseUrl: getBaseUrl(),
      serverInput: getBaseUrl(),
    });
    publicService.settings()
      .then((settings) => {
        this.setData({
          chainName: settings.chainName || '牙牙-FT',
          announcement: settings.announcement || '',
        });
      })
      .catch(() => {});
  },

  onAccountInput(event) {
    this.setData({ account: event.detail.value });
  },

  onPasswordInput(event) {
    this.setData({ password: event.detail.value });
  },

  fillAccount(event) {
    const { account } = event.currentTarget.dataset;
    this.setData({ account, password: '123456' });
  },

  toggleAll() {
    this.setData({ showAll: !this.data.showAll });
  },

  async login() {
    const account = String(this.data.account || '').trim();
    const password = String(this.data.password || '');
    if (!account || !password) {
      wx.showToast({ title: '请输入账号和密码', icon: 'none' });
      return;
    }
    this.setData({ loading: true });
    try {
      const session = await authService.login(account, password);
      setSession(session);
      wx.showToast({ title: `欢迎，${session.user.name}`, icon: 'success' });
      setTimeout(() => {
        wx.reLaunch({ url: '/pages/home/home' });
      }, 400);
    } catch (error) {
      wx.showToast({ title: error.message || '登录失败', icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },

  continueAs() {
    wx.reLaunch({ url: '/pages/home/home' });
  },

  logoutCurrent() {
    clearSession();
    this.setData({ currentUser: null });
    wx.showToast({ title: '已退出登录', icon: 'none' });
  },

  openServer() {
    this.setData({ showServer: true, serverInput: getBaseUrl() });
  },

  closeServer() {
    this.setData({ showServer: false });
  },

  noop() {},

  onServerInput(event) {
    this.setData({ serverInput: event.detail.value });
  },

  async saveServer() {
    const url = String(this.data.serverInput || '').trim();
    if (!/^https?:\/\/.+/i.test(url)) {
      wx.showToast({ title: '请填写 http(s):// 开头的地址', icon: 'none' });
      return;
    }
    setBaseUrl(url);
    this.setData({ baseUrl: getBaseUrl(), showServer: false });
    wx.showLoading({ title: '测试连接', mask: true });
    try {
      const settings = await publicService.settings();
      wx.hideLoading();
      wx.showModal({
        title: '连接成功',
        content: `服务器：${getBaseUrl()}\n诊所：${settings.chainName || '未命名'}`,
        showCancel: false,
      });
    } catch (error) {
      wx.hideLoading();
      wx.showToast({ title: '已保存，但连接失败', icon: 'none' });
    }
  },

  resetServer() {
    setBaseUrl('');
    this.setData({ serverInput: getBaseUrl(), baseUrl: getBaseUrl() });
    wx.showToast({ title: '已恢复默认地址', icon: 'none' });
  },
});

