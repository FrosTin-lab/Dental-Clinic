const { getBaseUrl } = require('./config/index');

App({
  globalData: {
    baseUrl: getBaseUrl(),
    user: wx.getStorageSync('user') || null,
    token: wx.getStorageSync('token') || '',
  },
  onLaunch() {
    this.globalData.baseUrl = getBaseUrl();
    this.globalData.token = wx.getStorageSync('token') || '';
    this.globalData.user = wx.getStorageSync('user') || null;
  },
  setSession(session) {
    this.globalData.token = session.token;
    this.globalData.user = session.user;
    wx.setStorageSync('token', session.token);
    wx.setStorageSync('user', session.user);
  },
  clearSession() {
    this.globalData.token = '';
    this.globalData.user = null;
    wx.removeStorageSync('token');
    wx.removeStorageSync('user');
  },
  refreshBaseUrl() {
    this.globalData.baseUrl = getBaseUrl();
  },
});
