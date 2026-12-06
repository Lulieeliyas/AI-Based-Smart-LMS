import React, { useMemo, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useNotifications } from '../../context/NotificationContext';
import {
  formatFullDateTime,
  formatRelativeTime,
  getNotificationCategory,
  getNotificationIcon,
  getNotificationPriority,
  getPriorityColor,
  resolveNotificationLink,
  translateNotification,
} from '../../utils/notificationUtils';

const CATEGORY_OPTIONS = [
  'all',
  'books',
  'borrowing',
  'fines',
  'digital',
  'reports',
  'users',
  'system',
];

const Notifications = () => {
  const { language, languages, setLanguage, t } = useLanguage();
  const {
    notifications,
    totalCount,
    unreadCount,
    hasMore,
    isLoading,
    isLoadingMore,
    error,
    streamStatus,
    markAllAsRead,
    toggleReadStatus,
    deleteNotification,
    clearReadNotifications,
    bulkAction,
    openNotification,
    refreshNotifications,
    loadMoreNotifications,
  } = useNotifications();

  const [filter, setFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [busyAction, setBusyAction] = useState(false);

  const readCount = useMemo(
    () => notifications.filter((item) => item.is_read).length,
    [notifications]
  );

  const filteredNotifications = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return notifications.filter((notification) => {
      if (filter === 'unread' && notification.is_read) return false;
      if (filter === 'read' && !notification.is_read) return false;

      if (categoryFilter !== 'all') {
        const category = getNotificationCategory(notification);
        if (category !== categoryFilter) return false;
      }

      if (query) {
        const translated = translateNotification(notification, language);
        const typeLabel = t(`notifications.types.${notification.type}`);
        const haystack = [
          translated.title,
          translated.message,
          notification.title,
          notification.message,
          typeLabel,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });
  }, [notifications, filter, categoryFilter, searchQuery, language, t]);

  const visibleIds = useMemo(
    () => filteredNotifications.map((item) => item.id),
    [filteredNotifications]
  );

  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleBulkAction = async (action) => {
    if (selectedIds.length === 0) return;
    if (action === 'delete' && !window.confirm(t('notifications.confirmDelete'))) {
      return;
    }
    setBusyAction(true);
    try {
      await bulkAction(action, selectedIds);
      setSelectedIds([]);
    } finally {
      setBusyAction(false);
    }
  };

  const handleClearRead = async () => {
    if (readCount === 0) return;
    if (!window.confirm(t('notifications.confirmClearRead'))) return;
    setBusyAction(true);
    try {
      await clearReadNotifications({ silentToast: false });
      setSelectedIds([]);
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteOne = async (id) => {
    setBusyAction(true);
    try {
      await deleteNotification(id, { silentToast: false });
      setSelectedIds((prev) => prev.filter((item) => item !== id));
    } finally {
      setBusyAction(false);
    }
  };

  if (isLoading && notifications.length === 0) {
    return (
      <div className="text-center mt-5 py-5">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">{t('notifications.loading')}</span>
        </div>
        <p className="mt-2 text-muted">{t('notifications.loading')}</p>
      </div>
    );
  }

  const hasActiveFilters =
    filter !== 'all' || categoryFilter !== 'all' || searchQuery.trim() !== '';

  return (
    <div className="notifications-page container py-3">
      {/* Header */}
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-3 mb-4">
        <div>
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <h2 className="mb-0">🔔 {t('notifications.title')}</h2>
            <span className="badge bg-danger">
              {t('notifications.unreadCount', { count: unreadCount })}
            </span>
            <span
              className={`badge ${
                streamStatus === 'connected' ? 'bg-success' : 'bg-warning text-dark'
              }`}
            >
              {streamStatus === 'connected'
                ? t('notifications.liveConnected')
                : t('notifications.liveReconnecting')}
            </span>
          </div>
          <p className="text-muted small mt-1 mb-0">
            {t('notifications.subtitle')}
          </p>
        </div>

        <div className="d-flex flex-wrap align-items-center gap-2">
          <div className="input-group input-group-sm" style={{ width: 'auto' }}>
            <span className="input-group-text">
              <i className="bi bi-translate" />
            </span>
            <select
              className="form-select form-select-sm"
              aria-label={t('language.label')}
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            >
              {languages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeLabel}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            onClick={() => refreshNotifications()}
            disabled={isLoading || busyAction}
          >
            <i className="bi bi-arrow-clockwise me-1" />
            {t('notifications.refresh')}
          </button>

          {unreadCount > 0 && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => markAllAsRead({ silentToast: false })}
              disabled={busyAction}
            >
              <i className="bi bi-check2-all me-1" />
              {t('notifications.markAllRead')}
            </button>
          )}

          {readCount > 0 && (
            <button
              type="button"
              className="btn btn-outline-danger btn-sm"
              onClick={handleClearRead}
              disabled={busyAction}
            >
              <i className="bi bi-trash me-1" />
              {t('notifications.clearRead')}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          className="alert alert-danger d-flex justify-content-between align-items-center"
          role="alert"
        >
          <span>{error}</span>
          <button
            type="button"
            className="btn btn-sm btn-outline-danger"
            onClick={() => refreshNotifications()}
          >
            {t('notifications.retry')}
          </button>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="card shadow-sm mb-3">
        <div className="card-body py-3">
          <div className="row g-2 align-items-center">
            <div className="col-lg-4">
              <div className="btn-group btn-group-sm w-100" role="group">
                <button
                  type="button"
                  className={`btn btn-outline-secondary ${
                    filter === 'all' ? 'active' : ''
                  }`}
                  onClick={() => setFilter('all')}
                >
                  {t('notifications.filters.all')} ({notifications.length})
                </button>

                <button
                  type="button"
                  className={`btn btn-outline-secondary ${
                    filter === 'unread' ? 'active' : ''
                  }`}
                  onClick={() => setFilter('unread')}
                >
                  {t('notifications.filters.unread')} ({unreadCount})
                </button>

                <button
                  type="button"
                  className={`btn btn-outline-secondary ${
                    filter === 'read' ? 'active' : ''
                  }`}
                  onClick={() => setFilter('read')}
                >
                  {t('notifications.filters.read')} ({readCount})
                </button>
              </div>
            </div>

            <div className="col-md-6 col-lg-4">
              <select
                className="form-select form-select-sm"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label={t('notifications.categories.all')}
              >
                {CATEGORY_OPTIONS.map((cat) => (
                  <option key={cat} value={cat}>
                    {t(`notifications.categories.${cat}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-md-6 col-lg-4">
              <div className="input-group input-group-sm">
                <span className="input-group-text">
                  <i className="bi bi-search" />
                </span>
                <input
                  type="search"
                  className="form-control"
                  placeholder={t('notifications.searchPlaceholder')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Selection & Bulk Actions */}
          {filteredNotifications.length > 0 && (
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 pt-2 border-top">
              <div className="form-check mb-0">
                <input
                  id="select-all-notifications"
                  type="checkbox"
                  className="form-check-input"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAll}
                />
                <label
                  htmlFor="select-all-notifications"
                  className="form-check-label small"
                >
                  {allVisibleSelected
                    ? t('notifications.deselectAll')
                    : t('notifications.selectAll')}
                </label>
                {selectedIds.length > 0 && (
                  <span className="badge bg-primary ms-2">
                    {t('notifications.selectedCount', {
                      count: selectedIds.length,
                    })}
                  </span>
                )}
              </div>

              <div className="d-flex flex-wrap align-items-center gap-2">
                {selectedIds.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-success"
                      disabled={busyAction}
                      onClick={() => handleBulkAction('mark_read')}
                    >
                      {t('notifications.markSelectedRead')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary"
                      disabled={busyAction}
                      onClick={() => handleBulkAction('mark_unread')}
                    >
                      {t('notifications.markSelectedUnread')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-danger"
                      disabled={busyAction}
                      onClick={() => handleBulkAction('delete')}
                    >
                      {t('notifications.deleteSelected')}
                    </button>
                  </>
                )}

                <small className="text-muted">
                  {t('notifications.showingCount', {
                    shown: notifications.length,
                    total: Math.max(totalCount, notifications.length),
                  })}
                </small>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* List */}
      {filteredNotifications.length === 0 ? (
        <div className="text-center py-5 bg-light rounded border">
          <div style={{ fontSize: '2.5rem' }}>🔔</div>
          <h4 className="mt-2">
            {hasActiveFilters
              ? t('notifications.emptyFilteredTitle')
              : t('notifications.emptyTitle')}
          </h4>
          <p className="text-muted mb-0">
            {hasActiveFilters
              ? t('notifications.emptyFilteredSubtitle')
              : t('notifications.emptySubtitle')}
          </p>
        </div>
      ) : (
        <div className="list-group shadow-sm">
          {filteredNotifications.map((notification) => {
            const priority = getNotificationPriority(notification);
            const category = getNotificationCategory(notification);
            const { title, message } = translateNotification(
              notification,
              language
            );
            const targetLink = resolveNotificationLink(notification);
            const hasTarget = targetLink && targetLink !== '/notifications';
            const typeKey = `notifications.types.${notification.type}`;
            const translatedType = t(typeKey);
            const typeLabel =
              translatedType === typeKey
                ? String(notification.type || 'notification').replaceAll('_', ' ')
                : translatedType;
            const isSelected = selectedIds.includes(notification.id);

            return (
              <div
                key={notification.id}
                className={`list-group-item list-group-item-action ${
                  !notification.is_read ? 'bg-light' : ''
                }`}
                style={{
                  borderLeft: `4px solid ${getPriorityColor(priority)}`,
                  cursor: 'pointer',
                }}
                onClick={() => openNotification(notification)}
              >
                <div className="d-flex align-items-start gap-3">
                  <div
                    className="pt-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      className="form-check-input"
                      checked={isSelected}
                      onChange={() => toggleSelect(notification.id)}
                      aria-label={title}
                    />
                  </div>

                  <span style={{ fontSize: '24px', lineHeight: 1.2 }}>
                    {getNotificationIcon(notification)}
                  </span>

                  <div className="flex-grow-1 min-w-0">
                    <div className="d-flex flex-wrap justify-content-between align-items-start gap-2">
                      <h6 className="mb-1 fw-bold">
                        {title}
                        {!notification.is_read && (
                          <span className="badge bg-primary ms-2">
                            {t('notifications.newBadge')}
                          </span>
                        )}
                      </h6>

                      <div className="text-end flex-shrink-0">
                        <small className="text-muted d-block">
                          {formatRelativeTime(notification.created_at, language)}
                        </small>
                        <small
                          className="text-muted"
                          style={{ fontSize: '0.72rem' }}
                        >
                          {formatFullDateTime(notification.created_at, language)}
                        </small>
                      </div>
                    </div>

                    <p className="mb-2">{message}</p>

                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                      <div className="d-flex flex-wrap gap-1 align-items-center">
                        <span className="badge bg-light text-dark border">
                          {typeLabel}
                        </span>
                        <span className="badge bg-secondary">
                          {t(`notifications.categories.${category}`)}
                        </span>
                        <span
                          className="badge text-white"
                          style={{ backgroundColor: getPriorityColor(priority) }}
                        >
                          {t(`notifications.priorities.${priority}`)}
                        </span>
                      </div>

                      {/* FIX: stopPropagation moved from wrapper to each button */}
                      <div className="d-flex flex-wrap gap-2">
                        {hasTarget && (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-primary"
                            onClick={(e) => {
                              e.stopPropagation();
                              openNotification(notification);
                            }}
                          >
                            <i className="bi bi-box-arrow-up-right me-1" />
                            {t('notifications.openTarget')}
                          </button>
                        )}

                        <button
                          type="button"
                          className={`btn btn-sm ${
                            notification.is_read
                              ? 'btn-outline-secondary'
                              : 'btn-outline-success'
                          }`}
                          disabled={busyAction}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleReadStatus(notification);
                          }}
                        >
                          <i
                            className={`bi ${
                              notification.is_read
                                ? 'bi-envelope'
                                : 'bi-check2'
                            } me-1`}
                          />
                          {notification.is_read
                            ? t('notifications.markAsUnread')
                            : t('notifications.markAsRead')}
                        </button>

                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger"
                          disabled={busyAction}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteOne(notification.id);
                          }}
                          aria-label={t('notifications.delete')}
                        >
                          <i className="bi bi-trash me-1" />
                          {t('notifications.delete')}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* History Pagination */}
      {hasMore && (
        <div className="text-center mt-4">
          <button
            type="button"
            className="btn btn-outline-primary"
            onClick={() => loadMoreNotifications()}
            disabled={isLoadingMore}
          >
            {isLoadingMore ? (
              <>
                <span className="spinner-border spinner-border-sm me-2" />
                {t('notifications.loading')}
              </>
            ) : (
              t('notifications.loadMore', {
                remaining: Math.max(0, totalCount - notifications.length),
              })
            )}
          </button>
        </div>
      )}
    </div>
  );
};

export default Notifications;