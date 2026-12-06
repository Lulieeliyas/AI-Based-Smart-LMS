from collections import defaultdict
import logging
import queue
import threading

logger = logging.getLogger(__name__)

_LOCK = threading.Lock()
_SUBSCRIBERS = defaultdict(set)
_MAX_QUEUE_SIZE = 100


def subscribe(user_id):
    """Register a new subscriber queue for a user and return it."""
    key = str(user_id)
    sub_queue = queue.Queue(maxsize=_MAX_QUEUE_SIZE)
    with _LOCK:
        _SUBSCRIBERS[key].add(sub_queue)
    return sub_queue


def unsubscribe(user_id, sub_queue):
    """Remove a subscriber queue for a user."""
    key = str(user_id)
    with _LOCK:
        queues = _SUBSCRIBERS.get(key)
        if not queues:
            return
        queues.discard(sub_queue)
        if not queues:
            _SUBSCRIBERS.pop(key, None)


def get_subscriber_count(user_id):
    """Return active subscriber count for diagnostics/tests."""
    with _LOCK:
        return len(_SUBSCRIBERS.get(str(user_id), ()))


def publish_user_event(user_id, event_type, payload, event_id=None):
    """Push a real-time event to all active connections for the given user."""
    key = str(user_id)
    with _LOCK:
        queues = list(_SUBSCRIBERS.get(key, ()))

    if not queues:
        return 0

    message = {
        'event': event_type,
        'data': payload,
        'id': event_id,
    }
    delivered = 0
    for sub_queue in queues:
        try:
            sub_queue.put_nowait(message)
            delivered += 1
        except queue.Full:
            try:
                sub_queue.get_nowait()
                sub_queue.put_nowait(message)
                delivered += 1
            except Exception:
                logger.debug('Dropped notification SSE event due to full queue for user %s', key)
    return delivered


def _get_unread_count(user_id):
    from .models import Notification

    return Notification.objects.filter(user_id=user_id, is_read=False).count()


def publish_notification_created(notification):
    """Serialize and broadcast a newly created Notification instance."""
    from .serializers import NotificationSerializer

    serialized = NotificationSerializer(notification).data
    unread_count = _get_unread_count(notification.user_id)
    publish_user_event(
        notification.user_id,
        'notification_created',
        {
            'notification': serialized,
            'unread_count': unread_count,
        },
        event_id=notification.id,
    )


def publish_notifications_created(notifications):
    """Broadcast a list of newly created notifications."""
    for notification in notifications:
        if getattr(notification, 'pk', None) is not None:
            publish_notification_created(notification)


def publish_notification_updated(notification):
    """Serialize and broadcast an updated Notification instance."""
    from .serializers import NotificationSerializer

    serialized = NotificationSerializer(notification).data
    unread_count = _get_unread_count(notification.user_id)
    publish_user_event(
        notification.user_id,
        'notification_updated',
        {
            'notification': serialized,
            'unread_count': unread_count,
        },
        event_id=notification.id,
    )


def publish_notification_deleted(user_id, notification_id, unread_count=None):
    """Broadcast deletion of a Notification to all active user sessions."""
    if unread_count is None:
        unread_count = _get_unread_count(user_id)
    publish_user_event(
        user_id,
        'notification_deleted',
        {
            'id': notification_id,
            'unread_count': unread_count,
        },
    )


def publish_notifications_sync(user_id, action, extra=None):
    """Broadcast bulk state sync event (mark_all_read, clear_read, bulk_action)."""
    payload = {
        'action': action,
        'unread_count': _get_unread_count(user_id),
    }
    if extra:
        payload.update(extra)
    publish_user_event(user_id, 'notifications_sync', payload)
