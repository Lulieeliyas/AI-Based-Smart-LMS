import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useNotifications } from '../../context/NotificationContext';
import {
  formatRelativeTime,
  getNotificationIcon,
  getNotificationPriority,
  getPriorityColor,
  resolveNotificationLink,
  translateNotification,
} from '../../utils/notificationUtils';

const NotificationBell = () => {
  const { user, isAuthenticated } = useAuth();
  const { language, t } = useLanguage();
  const {
    notifications,
    unreadCount,
    isLoading,
    error,
    streamStatus,
    markAllAsRead,
    toggleReadStatus,
    deleteNotification,
    openNotification,
    refreshNotifications,
  } = useNotifications();

  const [showDropdown, setShowDropdown] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  if (!isAuthenticated || !user) {
    return (
      <div style={{ position: 'relative' }}>
        <Link
          to="/login"
          className="nav-link text-white position-relative"
          style={{ display: 'inline-block' }}
          aria-label={t('nav.notifications')}
        >
          <i className="bi bi-bell" style={{ fontSize: '1.2rem' }} />
        </Link>
      </div>
    );
  }

  const recentNotifications = notifications.slice(0, 6);

  const handleToggleDropdown = () => {
    const nextOpen = !showDropdown;
    setShowDropdown(nextOpen);
    if (nextOpen) {
      refreshNotifications({ silent: true });
    }
  };

  const handleItemClick = async (notification) => {
    setShowDropdown(false);
    await openNotification(notification);
  };

  return (
    <div ref={dropdownRef} style={{ position: 'relative' }}>
      <button
        type="button"
        className="nav-link btn btn-link text-white position-relative"
        onClick={handleToggleDropdown}
        style={{ fontSize: '1.2rem', padding: '0.5rem' }}
        aria-label={t('notifications.title')}
        aria-expanded={showDropdown}
      >
        <i className="bi bi-bell" />

        {unreadCount > 0 && (
          <span
            className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger"
            style={{ fontSize: '0.68rem' }}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {showDropdown && (
        <div
          className="dropdown-menu show notification-bell-dropdown"
          style={{
            position: 'absolute',
            right: 0,
            left: 'auto',
            width: '400px',
            maxWidth: 'calc(100vw - 24px)',
            maxHeight: '480px',
            overflowY: 'auto',
            padding: 0,
            borderRadius: '12px',
            boxShadow: '0 10px 32px rgba(0,0,0,0.18)',
            zIndex: 1055,
            top: '100%',
          }}
        >
          {/* Header */}
          <div className="dropdown-header d-flex justify-content-between align-items-center py-3 px-3 border-bottom gap-2">
            <div className="d-flex align-items-center flex-wrap gap-1">
              <h6 className="mb-0 fw-bold d-flex align-items-center gap-2">
                <i className="bi bi-bell" />
                <span>{t('notifications.title')}</span>
              </h6>
              {unreadCount > 0 && (
                <span className="badge bg-danger ms-1">
                  {t('notifications.newCount', { count: unreadCount })}
                </span>
              )}
              <span
                title={
                  streamStatus === 'connected'
                    ? t('notifications.liveConnected')
                    : t('notifications.liveReconnecting')
                }
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  display: 'inline-block',
                  marginLeft: 4,
                  backgroundColor:
                    streamStatus === 'connected' ? '#22c55e' : '#f59e0b',
                }}
              />
            </div>

            <div className="d-flex align-items-center gap-1 flex-shrink-0">
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-link text-decoration-none p-1"
                  onClick={(e) => {
                    e.stopPropagation();
                    markAllAsRead({ silentToast: false });
                  }}
                >
                  {t('notifications.markAllRead')}
                </button>
              )}
              <Link
                to="/notifications"
                className="btn btn-sm btn-link text-decoration-none p-1"
                onClick={() => setShowDropdown(false)}
              >
                {t('notifications.viewAll')}
              </Link>
            </div>
          </div>

          {/* Body */}
          {isLoading && recentNotifications.length === 0 ? (
            <div className="text-center py-4">
              <div
                className="spinner-border spinner-border-sm text-primary"
                role="status"
              >
                <span className="visually-hidden">
                  {t('notifications.loading')}
                </span>
              </div>
              <p className="mt-2 text-muted small mb-0">
                {t('notifications.loading')}
              </p>
            </div>
          ) : recentNotifications.length === 0 ? (
            <div className="text-center py-5 px-4">
              <span style={{ fontSize: '2.5rem' }}>🔔</span>
              <p className="text-muted mt-2 mb-1 fw-semibold">
                {t('notifications.emptyTitle')}
              </p>
              <small className="text-muted">
                {t('notifications.emptySubtitle')}
              </small>
            </div>
          ) : (
            recentNotifications.map((notification) => {
              const priority = getNotificationPriority(notification);
              const { title, message } = translateNotification(
                notification,
                language
              );
              const targetLink = resolveNotificationLink(notification);
              const hasTarget = targetLink && targetLink !== '/notifications';

              return (
                <div
                  key={notification.id}
                  className={`dropdown-item border-bottom ${
                    !notification.is_read ? 'bg-light' : ''
                  }`}
                  style={{
                    borderLeft: `4px solid ${getPriorityColor(priority)}`,
                    padding: '12px 14px',
                    cursor: 'pointer',
                    whiteSpace: 'normal',
                    transition: 'background-color 0.2s',
                  }}
                  onClick={() => handleItemClick(notification)}
                >
                  <div className="d-flex align-items-start gap-2">
                    <span style={{ fontSize: '1.15rem', lineHeight: 1.2 }}>
                      {getNotificationIcon(notification)}
                    </span>

                    <div className="flex-grow-1 min-w-0">
                      <div className="d-flex justify-content-between align-items-start gap-2">
                        <div className="fw-bold small text-wrap">{title}</div>
                        <small
                          className="text-muted flex-shrink-0"
                          style={{ fontSize: '0.72rem' }}
                        >
                          {formatRelativeTime(notification.created_at, language)}
                        </small>
                      </div>

                      <div
                        className="small text-muted mt-1"
                        style={{
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {message}
                      </div>

                      <div className="mt-2 d-flex align-items-center justify-content-between gap-2">
                        <div className="d-flex gap-1 flex-wrap align-items-center">
                          {!notification.is_read && (
                            <span className="badge bg-primary">
                              {t('notifications.newBadge')}
                            </span>
                          )}
                          <span
                            className="badge text-white"
                            style={{
                              backgroundColor: getPriorityColor(priority),
                            }}
                          >
                            {t(`notifications.priorities.${priority}`)}
                          </span>
                          {hasTarget && (
                            <span className="badge bg-light text-dark border">
                              <i className="bi bi-arrow-right-circle me-1" />
                              {t('notifications.openTarget')}
                            </span>
                          )}
                        </div>

                        <div
                          className="d-flex align-items-center gap-1 flex-shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary py-0 px-1"
                            title={
                              notification.is_read
                                ? t('notifications.markAsUnread')
                                : t('notifications.markAsRead')
                            }
                            aria-label={
                              notification.is_read
                                ? t('notifications.markAsUnread')
                                : t('notifications.markAsRead')
                            }
                            onClick={() => toggleReadStatus(notification)}
                          >
                            <i
                              className={`bi ${
                                notification.is_read
                                  ? 'bi-envelope'
                                  : 'bi-envelope-open'
                              }`}
                            />
                          </button>

                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger py-0 px-1"
                            title={t('notifications.delete')}
                            aria-label={t('notifications.delete')}
                            onClick={() =>
                              deleteNotification(notification.id, {
                                silentToast: false,
                              })
                            }
                          >
                            <i className="bi bi-trash" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {error && (
            <div className="text-center py-2 px-3 border-top">
              <small className="text-danger">{error}</small>
            </div>
          )}

          <div className="text-center py-2 border-top">
            <Link
              to="/notifications"
              className="text-decoration-none small fw-semibold"
              onClick={() => setShowDropdown(false)}
            >
              <i className="bi bi-arrow-right me-1" />
              {t('notifications.seeAll')}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationBell;
