const { get, post, put } = require('../utils/request');

module.exports = {
  list(params = {}) {
    return get('/api/patients', params);
  },
  create(data) {
    return post('/api/patients', data);
  },
  overview(id) {
    return get(`/api/patients/${id}/overview`);
  },
  detail(id) {
    return get(`/api/patients/${id}`);
  },
  update(id, data) {
    return put(`/api/patients/${id}`, data);
  },
  openAccount(id, password) {
    return post(`/api/patients/${id}/account`, password ? { password } : {});
  },
};
