function getToken() {
  return wx.getStorageSync('token') || '';
}

function getUser() {
  return wx.getStorageSync('user') || null;
}

function setSession(session) {
  wx.setStorageSync('token', session.token);
  wx.setStorageSync('user', session.user);
  const app = getApp();
  if (app) {
    app.globalData.token = session.token;
    app.globalData.user = session.user;
  }
}

function clearSession() {
  wx.removeStorageSync('token');
  wx.removeStorageSync('user');
  const app = getApp();
  if (app && app.clearSession) app.clearSession();
}

function isLoggedIn() {
  return Boolean(getToken() && getUser());
}

function requireLogin() {
  if (isLoggedIn()) return true;
  wx.reLaunch({ url: '/pages/login/login' });
  return false;
}

function requireRole(roles) {
  if (!requireLogin()) return false;
  const user = getUser();
  const list = Array.isArray(roles) ? roles : [roles];
  if (!list.includes(user.role)) {
    wx.showToast({ title: '当前账号没有此页面权限', icon: 'none' });
    wx.reLaunch({ url: '/pages/home/home' });
    return false;
  }
  return true;
}

function roleLabel(role) {
  return { patient: '患者', front: '前台', doctor: '牙医', admin: '管理者' }[role] || '用户';
}

function goLogin() {
  wx.reLaunch({ url: '/pages/login/login' });
}

module.exports = {
  getToken, getUser, setSession, clearSession, isLoggedIn, requireLogin, requireRole, roleLabel, goLogin,
};
