const { get, post } = require('../utils/request');

module.exports = {
  list(params = {}) {
    return get('/api/appointments', params);
  },
  detail(id) {
    return get(`/api/appointments/${id}`);
  },
  create(data) {
    return post('/api/appointments', data);
  },
  confirm(id) {
    return post(`/api/appointments/${id}/confirm`);
  },
  cancel(id, reason) {
    return post(`/api/appointments/${id}/cancel`, { reason });
  },
  reschedule(id, date, startTime) {
    return post(`/api/appointments/${id}/reschedule`, { date, startTime });
  },
  checkin(id) {
    return post(`/api/appointments/${id}/checkin`);
  },
  noShow(id) {
    return post(`/api/appointments/${id}/no-show`);
  },
  start(id) {
    return post(`/api/appointments/${id}/start`);
  },
  queue(date) {
    return get('/api/appointments/queue/today', date ? { date } : null);
  },
};
