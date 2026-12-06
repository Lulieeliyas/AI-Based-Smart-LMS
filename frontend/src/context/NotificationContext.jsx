import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';

import { useAuth } from './AuthContext';
import { useLanguage } from './LanguageContext';
import apiClient from '../services/apiClient';
import notificationService from '../services/notificationService';
import {
  getNotificationIcon,
  resolveNotificationLink,
  translateNotification,
} from '../utils/notificationUtils';

const NOTIFICATION_SYNC_CHANNEL = 'notifications_sync_channel';

export const NotificationContext = createContext(null);

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error(
      'useNotifications must be used within a NotificationProvider'
    );
  }
  return context;
};

function extractListAndMeta(responseData) {
  if (Array.isArray(responseData)) {
    return {
      items: responseData,
      count: responseData.length,
      hasNext: false,
    };
  }
  if (responseData && Array.isArray(responseData.results)) {
    return {
      items: responseData.results,
      count: Number(responseData.count ?? responseData.results.length),
      hasNext: Boolean(responseData.next),
    };
  }
  return { items: [], count: 0, hasNext: false };
}

function mergeById(existing, incoming, prepend = false) {
  const map = new Map();
  if (prepend) {
    incoming.forEach((item) => {
      if (item && item.id !== undefined) map.set(item.id, item);
    });
    existing.forEach((item) => {
      if (item && item.id !== undefined && !map.has(item.id)) map.set(item.id, item);
    });
  } else {
    existing.forEach((item) => {
      if (item && item.id !== undefined) map.set(item.id, item);
    });
    incoming.forEach((item) => {
      if (item && item.id !== undefined) map.set(item.id, item);
    });
  }
  return Array.from(map.values()).sort((a, b) => {
    const timeDiff = new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) return timeDiff;
    return (b.id || 0) - (a.id || 0);
  });
}

export const NotificationProvider = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const { language, t } = useLanguage();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [streamStatus, setStreamStatus] = useState('idle');

  const languageRef = useRef(language);
  const tRef = useRef(t);
  const notificationsRef = useRef(notifications);
  const lastEventIdRef = useRef(null);
  const channelRef = useRef(null);
  const lastVisibilitySyncRef = useRef(0);

  useEffect(() => {
    languageRef.current = language;
    tRef.current = t;
  }, [language, t]);

  useEffect(() => {
    notificationsRef.current = notifications;
    if (notifications.length > 0) {
      const maxId = notifications.reduce(
        (acc, item) => (typeof item.id === 'number' && item.id > acc ? item.id : acc),
        lastEventIdRef.current || 0
      );
      if (maxId > 0) lastEventIdRef.current = maxId;
    }
  }, [notifications]);

  const broadcastTabSync = useCallback((payload) => {
    if (!channelRef.current) return;
    try {
      channelRef.current.postMessage(payload);
    } catch {
      // Ignore BroadcastChannel errors
    }
  }, []);

  const refreshNotifications = useCallback(
    async ({ silent = false, pageSize = 20 } = {}) => {
      if (!isAuthenticated || !user) {
        setNotifications([]);
        setUnreadCount(0);
        setTotalCount(0);
        setHasMore(false);
        setError('');
        return [];
      }

      if (!silent) {
        setIsLoading(true);
      }
      setError('');

      try {
        const [countResponse, notificationResponse] = await Promise.all([
          notificationService.getUnreadCount(),
          notificationService.getNotifications({ page: 1, page_size: pageSize }),
        ]);

        const { items, count, hasNext } = extractListAndMeta(
          notificationResponse?.data
        );

        setNotifications(items);
        setTotalCount(count);
        setCurrentPage(1);
        setHasMore(hasNext);
        setUnreadCount(countResponse?.data?.unread_count ?? 0);

        if (items.length > 0) {
          const maxId = items.reduce(
            (acc, item) => (typeof item.id === 'number' && item.id > acc ? item.id : acc),
            0
          );
          if (maxId > 0) lastEventIdRef.current = maxId;
        }

        return items;
      } catch (err) {
        console.error('Failed to refresh notifications:', err);
        setError(tRef.current('notifications.loadError'));
        return [];
      } finally {
        if (!silent) {
          setIsLoading(false);
        }
      }
    },
    [isAuthenticated, user]
  );

  const loadMoreNotifications = useCallback(
    async (pageSize = 20) => {
      if (!isAuthenticated || !hasMore || isLoadingMore) return [];
      const nextPage = currentPage + 1;
      setIsLoadingMore(true);

      try {
        const response = await notificationService.getNotifications({
          page: nextPage,
          page_size: pageSize,
        });
        const { items, count, hasNext } = extractListAndMeta(response?.data);
        setNotifications((previous) => mergeById(previous, items, false));
        setTotalCount(count);
        setCurrentPage(nextPage);
        setHasMore(hasNext);
        return items;
      } catch (err) {
        console.error('Failed to load more notifications:', err);
        toast.error(tRef.current('notifications.loadError'));
        return [];
      } finally {
        setIsLoadingMore(false);
      }
    },
    [isAuthenticated, hasMore, isLoadingMore, currentPage]
  );

  const addNotification = useCallback((notification) => {
    if (!notification || notification.id === undefined) return;
    let wasInserted = false;

    setNotifications((previous) => {
      if (previous.some((item) => item.id === notification.id)) {
        return previous;
      }
      wasInserted = true;
      return mergeById(previous, [notification], true);
    });

    if (wasInserted) {
      setTotalCount((previous) => previous + 1);
      if (!notification.is_read) {
        setUnreadCount((previous) => previous + 1);
      }
    }
  }, []);

  const markAsRead = useCallback(
    async (id, { silentToast = true } = {}) => {
      const selected = notificationsRef.current.find((item) => item.id === id);
      if (selected && selected.is_read) {
        return selected;
      }

      try {
        const response = await notificationService.markAsRead(id);
        const updated = response?.data || { ...(selected || {}), id, is_read: true };

        setNotifications((previous) =>
          previous.map((item) =>
            item.id === id ? { ...item, ...updated, is_read: true } : item
          )
        );

        if (typeof updated.unread_count === 'number') {
          setUnreadCount(updated.unread_count);
        } else {
          setUnreadCount((previous) => Math.max(0, previous - 1));
        }

        broadcastTabSync({
          type: 'notification_updated',
          notification: { ...updated, id, is_read: true },
          unreadCount: updated.unread_count,
        });

        if (!silentToast) {
          toast.success(tRef.current('notifications.markedRead'));
        }
        return updated;
      } catch (err) {
        console.error('Failed to mark notification as read:', err);
        toast.error(tRef.current('notifications.actionFailed'));
        throw err;
      }
    },
    [broadcastTabSync]
  );

  const markAsUnread = useCallback(
    async (id, { silentToast = false } = {}) => {
      const selected = notificationsRef.current.find((item) => item.id === id);
      if (selected && !selected.is_read) {
        return selected;
      }

      try {
        const response = await notificationService.markAsUnread(id);
        const updated = response?.data || {
          ...(selected || {}),
          id,
          is_read: false,
          read_at: null,
        };

        setNotifications((previous) =>
          previous.map((item) =>
            item.id === id
              ? { ...item, ...updated, is_read: false, read_at: null }
              : item
          )
        );

        if (typeof updated.unread_count === 'number') {
          setUnreadCount(updated.unread_count);
        } else {
          setUnreadCount((previous) => previous + 1);
        }

        broadcastTabSync({
          type: 'notification_updated',
          notification: { ...updated, id, is_read: false, read_at: null },
          unreadCount: updated.unread_count,
        });

        if (!silentToast) {
          toast.info(tRef.current('notifications.markedUnread'));
        }
        return updated;
      } catch (err) {
        console.error('Failed to mark notification as unread:', err);
        toast.error(tRef.current('notifications.actionFailed'));
        throw err;
      }
    },
    [broadcastTabSync]
  );

  const toggleReadStatus = useCallback(
    async (notification) => {
      if (!notification) return null;
      return notification.is_read
        ? markAsUnread(notification.id, { silentToast: false })
        : markAsRead(notification.id, { silentToast: false });
    },
    [markAsRead, markAsUnread]
  );

  const markAllAsRead = useCallback(
    async ({ silentToast = false } = {}) => {
      if (unreadCount === 0) return;

      try {
        const response = await notificationService.markAllAsRead();
        const serverUnread = response?.data?.unread_count;

        setNotifications((previous) =>
          previous.map((item) => ({ ...item, is_read: true }))
        );
        setUnreadCount(typeof serverUnread === 'number' ? serverUnread : 0);

        broadcastTabSync({
          type: 'mark_all_read',
          unreadCount: typeof serverUnread === 'number' ? serverUnread : 0,
        });

        if (!silentToast) {
          toast.success(tRef.current('notifications.allMarkedRead'));
        }
      } catch (err) {
        console.error('Failed to mark all notifications as read:', err);
        toast.error(tRef.current('notifications.actionFailed'));
        throw err;
      }
    },
    [unreadCount, broadcastTabSync]
  );

  const deleteNotification = useCallback(
    async (id, { silentToast = false } = {}) => {
      const target = notificationsRef.current.find((item) => item.id === id);

      try {
        await notificationService.deleteNotification(id);

        setNotifications((previous) => previous.filter((item) => item.id !== id));
        setTotalCount((previous) => Math.max(0, previous - 1));
        if (target && !target.is_read) {
          setUnreadCount((previous) => Math.max(0, previous - 1));
        }

        broadcastTabSync({
          type: 'notification_deleted',
          id,
          wasUnread: Boolean(target && !target.is_read),
        });

        if (!silentToast) {
          toast.success(tRef.current('notifications.deleted'));
        }
      } catch (err) {
        console.error('Failed to delete notification:', err);
        toast.error(tRef.current('notifications.actionFailed'));
        throw err;
      }
    },
    [broadcastTabSync]
  );

  const clearReadNotifications = useCallback(
    async ({ silentToast = false } = {}) => {
      try {
        const response = await notificationService.clearReadNotifications();
        const remainingUnread = response?.data?.unread_count;

        setNotifications((previous) => previous.filter((item) => !item.is_read));
        setTotalCount((previous) => {
          const deleted = Number(response?.data?.deleted_count ?? 0);
          return Math.max(0, previous - deleted);
        });
        if (typeof remainingUnread === 'number') {
          setUnreadCount(remainingUnread);
        }

        broadcastTabSync({
          type: 'clear_read',
          unreadCount: remainingUnread,
        });

        if (!silentToast) {
          toast.success(tRef.current('notifications.clearedRead'));
        }
      } catch (err) {
        console.error('Failed to clear read notifications:', err);
        toast.error(tRef.current('notifications.actionFailed'));
        throw err;
      }
    },
    [broadcastTabSync]
  );

  const bulkAction = useCallback(
    async (action, notificationIds) => {
      if (!Array.isArray(notificationIds) || notificationIds.length === 0) return;

      try {
        const response = await notificationService.bulkAction(action, notificationIds);
        const serverUnread = response?.data?.unread_count;
        const idSet = new Set(notificationIds);

        if (action === 'mark_read') {
          setNotifications((previous) =>
            previous.map((item) =>
              idSet.has(item.id) ? { ...item, is_read: true } : item
            )
          );
        } else if (action === 'mark_unread') {
          setNotifications((previous) =>
            previous.map((item) =>
              idSet.has(item.id) ? { ...item, is_read: false, read_at: null } : item
            )
          );
        } else if (action === 'delete') {
          setNotifications((previous) =>
            previous.filter((item) => !idSet.has(item.id))
          );
          setTotalCount((previous) =>
            Math.max(0, previous - Number(response?.data?.affected_count || 0))
          );
        }

        if (typeof serverUnread === 'number') {
          setUnreadCount(serverUnread);
        }

        broadcastTabSync({
          type: 'bulk_action',
          action,
          notificationIds,
          unreadCount: serverUnread,
        });

        toast.success(tRef.current('notifications.bulkUpdated'));
      } catch (err) {
        console.error('Bulk notification action failed:', err);
        toast.error(tRef.current('notifications.actionFailed'));
        throw err;
      }
    },
    [broadcastTabSync]
  );

  const openNotification = useCallback(
    async (notification) => {
      if (!notification) return;

      if (!notification.is_read && notification.id !== undefined) {
        try {
          await markAsRead(notification.id, { silentToast: true });
        } catch {
          // Do not block navigation if marking read encounters a transient network error
        }
      }

      const targetLink = resolveNotificationLink(notification);
      if (targetLink && typeof targetLink === 'string' && targetLink.startsWith('/')) {
        navigate(targetLink);
      }
    },
    [markAsRead, navigate]
  );

  const showRealtimeToast = useCallback(
    (notification) => {
      if (!notification || notification.is_read) return;
      const currentLang = languageRef.current;
      const { title, message } = translateNotification(notification, currentLang);
      const icon = getNotificationIcon(notification);

      toast.info(
        <div
          style={{ cursor: 'pointer' }}
          onClick={() => openNotification(notification)}
        >
          <div className="fw-semibold small">
            {icon} {title}
          </div>
          {message && (
            <div className="small text-muted" style={{ lineHeight: 1.3 }}>
              {message}
            </div>
          )}
        </div>,
        {
          toastId: `realtime-notif-${notification.id}`,
          autoClose: 5000,
        }
      );
    },
    [openNotification]
  );

  // Initial load & reset on auth changes
  useEffect(() => {
    if (!isAuthenticated || !user) {
      setNotifications([]);
      setUnreadCount(0);
      setTotalCount(0);
      setHasMore(false);
      setError('');
      setStreamStatus('idle');
      lastEventIdRef.current = null;
      return;
    }

    refreshNotifications();
  }, [isAuthenticated, user, refreshNotifications]);

  // Cross-tab BroadcastChannel synchronization
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const channel = new BroadcastChannel(NOTIFICATION_SYNC_CHANNEL);
    channelRef.current = channel;

    channel.onmessage = (event) => {
      const msg = event?.data;
      if (!msg || !msg.type) return;

      if (msg.type === 'notification_updated' && msg.notification) {
        const updated = msg.notification;
        setNotifications((previous) =>
          previous.map((item) =>
            item.id === updated.id ? { ...item, ...updated } : item
          )
        );
        if (typeof msg.unreadCount === 'number') {
          setUnreadCount(msg.unreadCount);
        }
      } else if (msg.type === 'notification_deleted') {
        setNotifications((previous) =>
          previous.filter((item) => item.id !== msg.id)
        );
        setTotalCount((previous) => Math.max(0, previous - 1));
        if (msg.wasUnread) {
          setUnreadCount((previous) => Math.max(0, previous - 1));
        }
      } else if (msg.type === 'mark_all_read') {
        setNotifications((previous) =>
          previous.map((item) => ({ ...item, is_read: true }))
        );
        setUnreadCount(typeof msg.unreadCount === 'number' ? msg.unreadCount : 0);
      } else if (msg.type === 'clear_read') {
        setNotifications((previous) => previous.filter((item) => !item.is_read));
        if (typeof msg.unreadCount === 'number') {
          setUnreadCount(msg.unreadCount);
        }
      } else if (msg.type === 'bulk_action') {
        const idSet = new Set(msg.notificationIds || []);
        if (msg.action === 'mark_read') {
          setNotifications((previous) =>
            previous.map((item) =>
              idSet.has(item.id) ? { ...item, is_read: true } : item
            )
          );
        } else if (msg.action === 'mark_unread') {
          setNotifications((previous) =>
            previous.map((item) =>
              idSet.has(item.id) ? { ...item, is_read: false, read_at: null } : item
            )
          );
        } else if (msg.action === 'delete') {
          setNotifications((previous) =>
            previous.filter((item) => !idSet.has(item.id))
          );
        }
        if (typeof msg.unreadCount === 'number') {
          setUnreadCount(msg.unreadCount);
        }
      }
    };

    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, []);

  // Real-time Server-Sent Events (SSE) stream with JWT auth & auto-reconnect
  useEffect(() => {
    if (!isAuthenticated || !user) return undefined;

    let cancelled = false;
    let abortController = null;
    let reconnectTimer = null;
    let backoffMs = 1500;

    const refreshAccessToken = async () => {
      const refreshToken = localStorage.getItem('refresh_token');
      if (!refreshToken) return null;
      const baseUrl = String(apiClient.defaults.baseURL || '/api').replace(/\/+$/, '');
      const res = await fetch(`${baseUrl}/users/token/refresh/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ refresh: refreshToken }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.access) {
        localStorage.setItem('access_token', data.access);
        apiClient.defaults.headers.common.Authorization = `Bearer ${data.access}`;
        return data.access;
      }
      return null;
    };

    const handleSseEvent = (eventName, rawData, eventId) => {
      if (eventId) {
        const parsedId = Number(eventId);
        if (!Number.isNaN(parsedId)) {
          lastEventIdRef.current = Math.max(lastEventIdRef.current || 0, parsedId);
        }
      }
      if (!rawData) return;

      let payload;
      try {
        payload = JSON.parse(rawData);
      } catch {
        return;
      }

      if (eventName === 'connected') {
        setStreamStatus('connected');
        backoffMs = 1500;
        if (typeof payload.unread_count === 'number') {
          setUnreadCount(payload.unread_count);
        }
        if (typeof payload.latest_id === 'number' && payload.latest_id > 0) {
          lastEventIdRef.current = Math.max(
            lastEventIdRef.current || 0,
            payload.latest_id
          );
        }
      } else if (eventName === 'notification_created') {
        const notification = payload.notification;
        if (notification && notification.id !== undefined) {
          let isNew = false;
          setNotifications((previous) => {
            if (previous.some((item) => item.id === notification.id)) {
              return previous.map((item) =>
                item.id === notification.id ? notification : item
              );
            }
            isNew = true;
            return mergeById(previous, [notification], true);
          });
          if (isNew) {
            setTotalCount((previous) => previous + 1);
            showRealtimeToast(notification);
          }
          lastEventIdRef.current = Math.max(
            lastEventIdRef.current || 0,
            Number(notification.id) || 0
          );
        }
        if (typeof payload.unread_count === 'number') {
          setUnreadCount(payload.unread_count);
        }
      } else if (eventName === 'notification_updated') {
        const notification = payload.notification;
        if (notification && notification.id !== undefined) {
          setNotifications((previous) =>
            previous.map((item) =>
              item.id === notification.id ? notification : item
            )
          );
        }
        if (typeof payload.unread_count === 'number') {
          setUnreadCount(payload.unread_count);
        }
      } else if (eventName === 'notification_deleted') {
        const deletedId = payload.id;
        if (deletedId !== undefined) {
          setNotifications((previous) =>
            previous.filter((item) => item.id !== deletedId)
          );
          setTotalCount((previous) => Math.max(0, previous - 1));
        }
        if (typeof payload.unread_count === 'number') {
          setUnreadCount(payload.unread_count);
        }
      } else if (eventName === 'notifications_sync') {
        if (typeof payload.unread_count === 'number') {
          setUnreadCount(payload.unread_count);
        }
        if (payload.action === 'mark_all_read') {
          const ids = payload.notification_ids;
          if (Array.isArray(ids) && ids.length > 0) {
            const idSet = new Set(ids);
            setNotifications((previous) =>
              previous.map((item) =>
                idSet.has(item.id) ? { ...item, is_read: true } : item
              )
            );
          } else {
            setNotifications((previous) =>
              previous.map((item) => ({ ...item, is_read: true }))
            );
          }
        } else if (payload.action === 'clear_read') {
          setNotifications((previous) =>
            previous.filter((item) => !item.is_read)
          );
        } else {
          refreshNotifications({ silent: true });
        }
      }
    };

    const connect = async () => {
      if (cancelled) return;
      let token = localStorage.getItem('access_token');
      if (!token) return;

      setStreamStatus((prev) => (prev === 'connected' ? 'connected' : 'connecting'));
      abortController = new AbortController();

      try {
        const streamUrl = notificationService.getStreamUrl(lastEventIdRef.current);
        let response = await fetch(streamUrl, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'text/event-stream',
          },
          signal: abortController.signal,
        });

        if (response.status === 401 && !cancelled) {
          const freshToken = await refreshAccessToken();
          if (freshToken) {
            token = freshToken;
            response = await fetch(streamUrl, {
              method: 'GET',
              headers: {
                Authorization: `Bearer ${token}`,
                Accept: 'text/event-stream',
              },
              signal: abortController.signal,
            });
          }
        }

        if (!response.ok || !response.body) {
          throw new Error(`SSE stream status ${response.status}`);
        }

        setStreamStatus('connected');
        backoffMs = 1500;

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
          let boundary = buffer.indexOf('\n\n');

          while (boundary !== -1) {
            const rawEvent = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);

            if (rawEvent.trim() && !rawEvent.startsWith(':')) {
              let eventName = 'message';
              let eventId = null;
              const dataLines = [];

              rawEvent.split('\n').forEach((line) => {
                if (line.startsWith(':')) return;
                if (line.startsWith('event:')) {
                  eventName = line.slice(6).trim();
                } else if (line.startsWith('id:')) {
                  eventId = line.slice(3).trim();
                } else if (line.startsWith('data:')) {
                  dataLines.push(line.slice(5).trimStart());
                }
              });

              if (dataLines.length > 0) {
                handleSseEvent(eventName, dataLines.join('\n'), eventId);
              }
            }

            boundary = buffer.indexOf('\n\n');
          }
        }

        if (!cancelled) {
          // Normal server cycle completion (50s window) -> reconnect promptly
          reconnectTimer = setTimeout(connect, 150);
        }
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setStreamStatus('reconnecting');
        const delay = backoffMs;
        backoffMs = Math.min(15000, backoffMs * 2);
        reconnectTimer = setTimeout(connect, delay);
      }
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (abortController) abortController.abort();
    };
  }, [isAuthenticated, user, refreshNotifications, showRealtimeToast]);

  // Fallback polling when stream is reconnecting + tab focus/visibility sync
  useEffect(() => {
    if (!isAuthenticated || !user) return undefined;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') {
        return;
      }
      const now = Date.now();
      if (now - lastVisibilitySyncRef.current < 5000) return;
      lastVisibilitySyncRef.current = now;
      refreshNotifications({ silent: true });
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    const fallbackInterval = setInterval(() => {
      if (streamStatus !== 'connected') {
        refreshNotifications({ silent: true });
      }
    }, 10000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      clearInterval(fallbackInterval);
    };
  }, [isAuthenticated, user, streamStatus, refreshNotifications]);

  const value = useMemo(
    () => ({
      notifications,
      totalCount,
      unreadCount,
      hasMore,
      isLoading,
      isLoadingMore,
      error,
      streamStatus,
      addNotification,
      markAsRead,
      markAsUnread,
      toggleReadStatus,
      markAllAsRead,
      deleteNotification,
      clearReadNotifications,
      bulkAction,
      openNotification,
      refreshNotifications,
      loadMoreNotifications,
    }),
    [
      notifications,
      totalCount,
      unreadCount,
      hasMore,
      isLoading,
      isLoadingMore,
      error,
      streamStatus,
      addNotification,
      markAsRead,
      markAsUnread,
      toggleReadStatus,
      markAllAsRead,
      deleteNotification,
      clearReadNotifications,
      bulkAction,
      openNotification,
      refreshNotifications,
      loadMoreNotifications,
    ]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
};

export default NotificationProvider;
