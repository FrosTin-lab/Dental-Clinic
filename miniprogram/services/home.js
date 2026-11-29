const { get } = require('../utils/request');

module.exports = {
  summary() {
    return get('/api/home/summary');
  },
  health() {
    return get('/api/health', null, { auth: false });
  },
};
