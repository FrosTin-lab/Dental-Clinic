const { getBaseUrl } = require('../config/index');

let redirectingToLogin = false;

function toast(message) {
  if (!message) return;
  wx.showToast({ title: String(message).slice(0, 40), icon: 'none', duration: 2200 });
}

function handleUnauthorized() {
  if (redirectingToLogin) return;
  redirectingToLogin = true;
  wx.removeStorageSync('token');
  wx.removeStorageSync('user');
  const app = getApp();
  if (app && app.clearSession) app.clearSession();
  wx.reLaunch({
    url: '/pages/login/login',
    complete() {
      setTimeout(() => { redirectingToLogin = false; }, 800);
    },
  });
}

/**
 * 统一请求封装：成功时直接返回后端 data 字段。
 * options: { url, method, data, auth, showLoading, loadingText, toastError }
 */
function request(options = {}) {
  const {
    url,
    method = 'GET',
    data,
    auth = true,
    showLoading = false,
    loadingText = '加载中',
    toastError = true,
  } = options;

  const token = wx.getStorageSync('token');
  const header = { 'content-type': 'application/json' };
  if (auth && token) header.Authorization = `Bearer ${token}`;

  if (showLoading) wx.showLoading({ title: loadingText, mask: true });

  return new Promise((resolve, reject) => {
    wx.request({
      url: `${getBaseUrl()}${url}`,
      method,
      data,
      header,
      timeout: 15000,
      success(res) {
        const payload = res.data || {};
        if (res.statusCode === 401) {
          handleUnauthorized();
          reject({ status: 401, message: payload.message || '登录已过期' });
          return;
        }
        if (res.statusCode >= 200 && res.statusCode < 300 && (payload.code === 0 || payload.code === undefined)) {
          resolve(payload.data);
          return;
        }
        const message = payload.message || `请求失败（${res.statusCode}）`;
        if (toastError) toast(message);
        reject({ status: res.statusCode, message });
      },
      fail(error) {
        const message = '无法连接服务器，请检查网络或服务器地址';
        if (toastError) toast(message);
        reject({ status: 0, message, error });
      },
      complete() {
        if (showLoading) wx.hideLoading();
      },
    });
  });
}

function get(url, data, options = {}) {
  const query = data
    ? `?${Object.entries(data)
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
      .join('&')}`
    : '';
  return request({ ...options, url: `${url}${query}`, method: 'GET' });
}

function post(url, data, options = {}) {
  return request({ ...options, url, method: 'POST', data });
}

function put(url, data, options = {}) {
  return request({ ...options, url, method: 'PUT', data });
}

function del(url, data, options = {}) {
  return request({ ...options, url, method: 'DELETE', data });
}

function uploadImage(filePath) {
  const token = wx.getStorageSync('token');
  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: `${getBaseUrl()}/api/uploads`,
      filePath,
      name: 'file',
      header: token ? { Authorization: `Bearer ${token}` } : {},
      success(res) {
        let payload = {};
        try { payload = JSON.parse(res.data || '{}'); } catch { /* ignore */ }
        if (res.statusCode === 401) {
          handleUnauthorized();
          reject({ status: 401, message: '登录已过期' });
          return;
        }
        if (res.statusCode >= 200 && res.statusCode < 300 && payload.code === 0) {
          resolve(payload.data);
          return;
        }
        const message = payload.message || '上传失败';
        toast(message);
        reject({ status: res.statusCode, message });
      },
      fail(error) {
        toast('图片上传失败，请检查网络');
        reject({ status: 0, message: '上传失败', error });
      },
    });
  });
}

module.exports = { request, get, post, put, del, uploadImage, toast };
