import apiClient from './apiClient';

const notificationService = {
  getNotifications: (params = {}) =>
    apiClient.get('/notifications/notifications/', { params }),

  getUnreadCount: () =>
    apiClient.get('/notifications/notifications/unread-count/'),

  markAsRead: (id) =>
    apiClient.patch(`/notifications/notifications/${id}/`, {
      is_read: true,
    }),

  markAsUnread: (id) =>
    apiClient.patch(`/notifications/notifications/${id}/`, {
      is_read: false,
    }),

  setReadStatus: (id, isRead) =>
    apiClient.patch(`/notifications/notifications/${id}/`, {
      is_read: Boolean(isRead),
    }),

  markAllAsRead: (notificationIds) =>
    apiClient.post(
      '/notifications/notifications/mark-all-read/',
      Array.isArray(notificationIds) && notificationIds.length > 0
        ? { notification_ids: notificationIds }
        : {}
    ),

  bulkAction: (action, notificationIds) =>
    apiClient.post('/notifications/notifications/bulk-action/', {
      action,
      notification_ids: notificationIds,
    }),

  deleteNotification: (id) =>
    apiClient.delete(`/notifications/notifications/${id}/`),

  clearReadNotifications: () =>
    apiClient.delete('/notifications/notifications/clear-read/'),

  getStreamUrl: (lastId = null) => {
    const base = String(apiClient.defaults.baseURL || '/api').replace(/\/+$/, '');
    const query = lastId !== null && lastId !== undefined ? `?last_id=${encodeURIComponent(lastId)}` : '';
    return `${base}/notifications/notifications/stream/${query}`;
  },
};

export default notificationService;
