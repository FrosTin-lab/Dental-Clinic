const { get } = require('../utils/request');

module.exports = {
  overview(params = {}) {
    return get('/api/dashboard/overview', params);
  },
  front() {
    return get('/api/dashboard/front');
  },
  doctor() {
    return get('/api/dashboard/doctor');
  },
};
