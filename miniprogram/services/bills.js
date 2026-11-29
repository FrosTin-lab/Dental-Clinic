const { get, post } = require('../utils/request');

module.exports = {
  list(params = {}) {
    return get('/api/bills', params);
  },
  detail(id) {
    return get(`/api/bills/${id}`);
  },
  create(data) {
    return post('/api/bills', data);
  },
  pay(id, method, note) {
    return post(`/api/bills/${id}/pay`, { method, note });
  },
  cancel(id) {
    return post(`/api/bills/${id}/cancel`);
  },
  reverse(id) {
    return post(`/api/bills/${id}/reverse`);
  },
  summary(params = {}) {
    return get('/api/bills/summary', params);
  },
};
