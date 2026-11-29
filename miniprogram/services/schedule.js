const { get, post, put, del } = require('../utils/request');

module.exports = {
  templates(params = {}) {
    return get('/api/schedule/templates', params);
  },
  createTemplate(data) {
    return post('/api/schedule/templates', data);
  },
  updateTemplate(id, data) {
    return put(`/api/schedule/templates/${id}`, data);
  },
  deleteTemplate(id) {
    return del(`/api/schedule/templates/${id}`);
  },
  generate(data) {
    return post('/api/schedule/generate', data);
  },
  roster(params = {}) {
    return get('/api/schedule/roster', params);
  },
  createShift(data) {
    return post('/api/schedule/shifts', data);
  },
  suspendShift(id) {
    return post(`/api/schedule/shifts/${id}/suspend`);
  },
  createRequest(data) {
    return post('/api/schedule/requests', data);
  },
  requests(params = {}) {
    return get('/api/schedule/requests', params);
  },
  requestDetail(id) {
    return get(`/api/schedule/requests/${id}`);
  },
  approveRequest(id, note) {
    return post(`/api/schedule/requests/${id}/approve`, { note });
  },
  rejectRequest(id, note) {
    return post(`/api/schedule/requests/${id}/reject`, { note });
  },
};
