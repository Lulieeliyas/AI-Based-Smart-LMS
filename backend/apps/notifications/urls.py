from django.urls import path
from .views import (
    ClearReadNotificationsView,
    MarkAllReadView,
    NotificationBulkActionView,
    NotificationDetailView,
    NotificationListView,
    NotificationMarkReadView,
    NotificationMarkUnreadView,
    NotificationStreamView,
    UnreadCountView,
)

urlpatterns = [
    path('notifications/', NotificationListView.as_view(), name='notifications'),
    path('notifications/stream/', NotificationStreamView.as_view(), name='notification-stream'),
    path('notifications/mark-all-read/', MarkAllReadView.as_view(), name='mark-all-read'),
    path('notifications/bulk-action/', NotificationBulkActionView.as_view(), name='notification-bulk-action'),
    path('notifications/clear-read/', ClearReadNotificationsView.as_view(), name='notification-clear-read'),
    path('notifications/unread-count/', UnreadCountView.as_view(), name='unread-count'),
    path('notifications/<int:id>/', NotificationDetailView.as_view(), name='notification-detail'),
    path('notifications/<int:id>/mark-read/', NotificationMarkReadView.as_view(), name='notification-mark-read'),
    path('notifications/<int:id>/mark-unread/', NotificationMarkUnreadView.as_view(), name='notification-mark-unread'),
]
