const { get, post, put } = require('../utils/request');

module.exports = {
  getSettings() {
    return get('/api/admin/settings');
  },
  saveSettings(data) {
    return put('/api/admin/settings', data);
  },
  createStore(data) {
    return post('/api/admin/stores', data);
  },
  updateStore(id, data) {
    return put(`/api/admin/stores/${id}`, data);
  },
  createChair(data) {
    return post('/api/admin/chairs', data);
  },
  updateChair(id, data) {
    return put(`/api/admin/chairs/${id}`, data);
  },
  createService(data) {
    return post('/api/admin/services', data);
  },
  updateService(id, data) {
    return put(`/api/admin/services/${id}`, data);
  },
  resetDemo(confirm) {
    return post('/api/admin/reset-demo', { confirm });
  },
};
