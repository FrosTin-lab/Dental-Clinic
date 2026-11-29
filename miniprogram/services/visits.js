const { get, post, put } = require('../utils/request');

module.exports = {
  list(params = {}) {
    return get('/api/visits', params);
  },
  detail(id) {
    return get(`/api/visits/${id}`);
  },
  save(id, data) {
    return put(`/api/visits/${id}`, data);
  },
  complete(id) {
    return post(`/api/visits/${id}/complete`);
  },
  savePhotos(id, photos) {
    return post(`/api/visits/${id}/photos`, { photos });
  },
};
