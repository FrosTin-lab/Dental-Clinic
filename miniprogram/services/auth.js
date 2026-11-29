const { get, post } = require('../utils/request');

module.exports = {
  login(account, password) {
    return post('/api/auth/login', { account, password }, { auth: false, toastError: false });
  },
  me() {
    return get('/api/auth/me');
  },
  changePassword(oldPassword, newPassword) {
    return post('/api/auth/password', { oldPassword, newPassword });
  },
};
