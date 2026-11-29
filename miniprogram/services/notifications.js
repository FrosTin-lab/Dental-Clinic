const { get, post } = require('../utils/request');

module.exports = {
  list(params = {}) {
    return get('/api/notifications', params);
  },
  unreadCount() {
    return get('/api/notifications/unread-count');
  },
  markRead(ids) {
    return post('/api/notifications/read', { ids });
  },
  markAllRead() {
    return post('/api/notifications/read-all');
  },
};
