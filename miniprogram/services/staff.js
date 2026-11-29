const { get, post, put } = require('../utils/request');

module.exports = {
  list(params = {}) {
    return get('/api/staff', params);
  },
  create(data) {
    return post('/api/staff', data);
  },
  update(id, data) {
    return put(`/api/staff/${id}`, data);
  },
  toggle(id) {
    return post(`/api/staff/${id}/toggle`);
  },
  resetPassword(id, password) {
    return post(`/api/staff/${id}/reset-password`, password ? { password } : {});
  },
};
