// 服务器地址：开发时为本机；部署后改成 https://你的域名，或在小程序登录页长按 logo 修改（保存在本机）。
// 2026-11-29：备案通过、HTTPS 已上线，正式地址为 https://api.frostin.cn
const DEFAULT_BASE_URL = 'http://127.0.0.1:3000';
const PROD_BASE_URL = 'https://api.frostin.cn';
const STORAGE_KEY = 'api_base_url';

function getBaseUrl() {
  const saved = wx.getStorageSync(STORAGE_KEY);
  if (saved && typeof saved === 'string') return saved.replace(/\/+$/, '');
  return (PROD_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

function setBaseUrl(url) {
  const clean = String(url || '').trim().replace(/\/+$/, '');
  if (!clean) {
    wx.removeStorageSync(STORAGE_KEY);
  } else {
    wx.setStorageSync(STORAGE_KEY, clean);
  }
  const app = getApp();
  if (app && app.refreshBaseUrl) app.refreshBaseUrl();
  return getBaseUrl();
}

module.exports = {
  DEFAULT_BASE_URL,
  PROD_BASE_URL,
  getBaseUrl,
  setBaseUrl,
};
