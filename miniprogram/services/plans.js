const { get, post, put } = require('../utils/request');

module.exports = {
  list(params = {}) {
    return get('/api/plans', params);
  },
  detail(id) {
    return get(`/api/plans/${id}`);
  },
  create(data) {
    return post('/api/plans', data);
  },
  update(id, data) {
    return put(`/api/plans/${id}`, data);
  },
  submit(id) {
    return post(`/api/plans/${id}/submit`);
  },
  confirm(id, consent) {
    return post(`/api/plans/${id}/confirm`, { consent: Boolean(consent) });
  },
  reject(id, reason) {
    return post(`/api/plans/${id}/reject`, { reason });
  },
  terminate(id, reason) {
    return post(`/api/plans/${id}/terminate`, { reason });
  },
};
