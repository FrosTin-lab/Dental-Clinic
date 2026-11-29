const { get } = require('../utils/request');

module.exports = {
  stores() {
    return get('/api/public/stores', null, { auth: false });
  },
  store(id) {
    return get(`/api/public/stores/${id}`, null, { auth: false });
  },
  doctors(storeId) {
    return get('/api/public/doctors', storeId ? { storeId } : null, { auth: false });
  },
  doctor(id) {
    return get(`/api/public/doctors/${id}`, null, { auth: false });
  },
  services() {
    return get('/api/public/services', null, { auth: false });
  },
  availability(doctorId, options = {}) {
    return get('/api/public/availability', { doctorId, ...options }, { auth: false });
  },
  settings() {
    return get('/api/public/settings', null, { auth: false });
  },
};
