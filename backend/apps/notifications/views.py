import json
import queue
import time

from django.db import close_old_connections, transaction
from django.db.models import Q
from django.http import StreamingHttpResponse
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.renderers import BaseRenderer, JSONRenderer
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Notification
from .realtime import (
    publish_notification_deleted,
    publish_notification_updated,
    publish_notifications_sync,
    subscribe,
    unsubscribe,
)
from .serializers import (
    NotificationBulkActionSerializer,
    NotificationMarkReadSerializer,
    NotificationSerializer,
)


class NotificationPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 100


class ServerSentEventRenderer(BaseRenderer):
    media_type = 'text/event-stream'
    format = 'sse'
    charset = 'utf-8'

    def render(self, data, accepted_media_type=None, renderer_context=None):
        return data


def _coerce_bool(value):
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized in ('true', '1', 'yes'):
            return True
        if normalized in ('false', '0', 'no'):
            return False
    if isinstance(value, int) and value in (0, 1):
        return bool(value)
    return None


def _format_sse(event_name, payload, event_id=None):
    lines = []
    if event_id is not None:
        lines.append(f'id: {event_id}')
    if event_name:
        lines.append(f'event: {event_name}')
    lines.append(f'data: {json.dumps(payload, default=str)}')
    return '\n'.join(lines) + '\n\n'


class NotificationListView(generics.ListAPIView):
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = NotificationPagination

    def get_queryset(self):
        queryset = Notification.objects.filter(
            user=self.request.user
        ).order_by('-created_at', '-id')

        params = self.request.query_params
        status_param = (params.get('status') or '').strip().lower()
        is_read_param = params.get('is_read')
        notif_type = (params.get('type') or '').strip()
        category = (params.get('category') or '').strip().lower()
        search = (params.get('search') or '').strip()

        if status_param == 'unread':
            queryset = queryset.filter(is_read=False)
        elif status_param == 'read':
            queryset = queryset.filter(is_read=True)
        elif is_read_param is not None:
            parsed = _coerce_bool(is_read_param)
            if parsed is not None:
                queryset = queryset.filter(is_read=parsed)

        if notif_type and notif_type != 'all':
            queryset = queryset.filter(type=notif_type)

        if category and category != 'all':
            category_filters = {
                'books': Q(
                    type__in=[
                        'book_added',
                        'book_updated',
                        'book_deleted',
                        'book_available',
                    ]
                ) | Q(type='new_resource', data__book_id__isnull=False),
                'borrowing': Q(
                    type__in=[
                        'borrow_due',
                        'overdue',
                        'return_confirmation',
                        'borrow_activity',
                    ]
                ),
                'fines': Q(
                    type__in=[
                        'fine_update',
                        'fine_issued',
                        'fine_waived',
                        'fine_payment_successful',
                        'fine_payment_received',
                        'payment_confirmation',
                        'payment_received',
                        'fine_extension_request',
                        'fine_extension_update',
                        'damage_report',
                    ]
                ),
                'digital': Q(
                    type__in=[
                        'digital_resource_added',
                        'digital_resource_updated',
                        'digital_resource_deleted',
                        'digital_resource_status',
                    ]
                ) | Q(type='new_resource', data__resource_id__isnull=False),
                'reports': Q(
                    data__kind__in=[
                        'report_submission',
                        'report_reviewed',
                        'report_forwarded',
                        'report_received',
                    ]
                ) | Q(data__submission_id__isnull=False),
                'users': Q(type='new_registration') | Q(data__kind='new_registration'),
                'system': Q(type='system') & Q(data__submission_id__isnull=True),
            }
            if category in category_filters:
                queryset = queryset.filter(category_filters[category])

        if search:
            queryset = queryset.filter(
                Q(title__icontains=search) | Q(message__icontains=search)
            )

        return queryset


class NotificationDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]
    lookup_field = 'id'

    def get_queryset(self):
        return Notification.objects.filter(user=self.request.user)

    def _update_read_status(self, request, desired_read):
        notification = self.get_object()
        notification.is_read = desired_read
        notification.read_at = timezone.now() if desired_read else None
        notification.save(update_fields=['is_read', 'read_at'])

        user_id = request.user.id
        notif_id = notification.pk

        def _notify_sync():
            try:
                fresh = Notification.objects.get(pk=notif_id)
                publish_notification_updated(fresh)
            except Notification.DoesNotExist:
                pass

        transaction.on_commit(_notify_sync)

        unread_count = Notification.objects.filter(
            user_id=user_id,
            is_read=False,
        ).count()
        payload = NotificationSerializer(notification).data
        payload['unread_count'] = unread_count
        payload['message'] = (
            'Notification marked as read'
            if desired_read
            else 'Notification marked as unread'
        )
        return Response(payload, status=status.HTTP_200_OK)

    def patch(self, request, *args, **kwargs):
        if 'is_read' in request.data:
            desired_read = _coerce_bool(request.data.get('is_read'))
            if desired_read is None:
                return Response(
                    {'detail': 'is_read must be a boolean value.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        else:
            desired_read = True

        return self._update_read_status(request, desired_read)

    def put(self, request, *args, **kwargs):
        return self.patch(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        notification = self.get_object()
        notif_id = notification.pk
        user_id = request.user.id
        notification.delete()

        unread_count = Notification.objects.filter(
            user_id=user_id,
            is_read=False,
        ).count()
        transaction.on_commit(
            lambda: publish_notification_deleted(user_id, notif_id, unread_count)
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class NotificationMarkReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, id):
        notification = generics.get_object_or_404(
            Notification,
            id=id,
            user=request.user,
        )
        notification.is_read = True
        notification.read_at = notification.read_at or timezone.now()
        notification.save(update_fields=['is_read', 'read_at'])
        notif_id = notification.pk
        transaction.on_commit(
            lambda: publish_notification_updated(Notification.objects.get(pk=notif_id))
        )
        unread_count = Notification.objects.filter(
            user=request.user,
            is_read=False,
        ).count()
        data = NotificationSerializer(notification).data
        data['unread_count'] = unread_count
        return Response(data, status=status.HTTP_200_OK)


class NotificationMarkUnreadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, id):
        notification = generics.get_object_or_404(
            Notification,
            id=id,
            user=request.user,
        )
        notification.is_read = False
        notification.read_at = None
        notification.save(update_fields=['is_read', 'read_at'])
        notif_id = notification.pk
        transaction.on_commit(
            lambda: publish_notification_updated(Notification.objects.get(pk=notif_id))
        )
        unread_count = Notification.objects.filter(
            user=request.user,
            is_read=False,
        ).count()
        data = NotificationSerializer(notification).data
        data['unread_count'] = unread_count
        return Response(data, status=status.HTTP_200_OK)


class MarkAllReadView(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = NotificationMarkReadSerializer

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        notification_ids = serializer.validated_data.get('notification_ids')

        queryset = Notification.objects.filter(user=request.user, is_read=False)
        if notification_ids:
            queryset = queryset.filter(id__in=notification_ids)

        updated_count = queryset.update(is_read=True, read_at=timezone.now())
        unread_count = Notification.objects.filter(
            user=request.user,
            is_read=False,
        ).count()

        user_id = request.user.id
        transaction.on_commit(
            lambda: publish_notifications_sync(
                user_id,
                'mark_all_read',
                {'notification_ids': notification_ids or []},
            )
        )
        return Response({
            'message': 'All notifications marked as read',
            'updated_count': updated_count,
            'unread_count': unread_count,
        })


class NotificationBulkActionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = NotificationBulkActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        action = serializer.validated_data['action']
        notification_ids = serializer.validated_data['notification_ids']

        queryset = Notification.objects.filter(
            user=request.user,
            id__in=notification_ids,
        )

        affected_count = 0
        if action == 'mark_read':
            affected_count = queryset.filter(is_read=False).update(
                is_read=True,
                read_at=timezone.now(),
            )
        elif action == 'mark_unread':
            affected_count = queryset.filter(is_read=True).update(
                is_read=False,
                read_at=None,
            )
        elif action == 'delete':
            affected_count, _ = queryset.delete()

        unread_count = Notification.objects.filter(
            user=request.user,
            is_read=False,
        ).count()

        user_id = request.user.id
        transaction.on_commit(
            lambda: publish_notifications_sync(
                user_id,
                f'bulk_{action}',
                {'notification_ids': notification_ids},
            )
        )

        return Response({
            'action': action,
            'affected_count': affected_count,
            'unread_count': unread_count,
        })


class ClearReadNotificationsView(APIView):
    permission_classes = [IsAuthenticated]

    def _clear_read(self, request):
        deleted_count, _ = Notification.objects.filter(
            user=request.user,
            is_read=True,
        ).delete()
        unread_count = Notification.objects.filter(
            user=request.user,
            is_read=False,
        ).count()

        user_id = request.user.id
        transaction.on_commit(
            lambda: publish_notifications_sync(user_id, 'clear_read')
        )
        return Response({
            'message': 'Read notifications cleared',
            'deleted_count': deleted_count,
            'unread_count': unread_count,
        })

    def delete(self, request):
        return self._clear_read(request)

    def post(self, request):
        return self._clear_read(request)


class UnreadCountView(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        count = Notification.objects.filter(
            user=request.user,
            is_read=False,
        ).count()
        return Response({'unread_count': count})


class NotificationStreamView(APIView):
    permission_classes = [IsAuthenticated]
    renderer_classes = [ServerSentEventRenderer, JSONRenderer]

    def get(self, request):
        user_id = request.user.id
        raw_last_id = (
            request.headers.get('Last-Event-ID')
            or request.query_params.get('last_id')
            or request.query_params.get('since_id')
        )
        try:
            last_id = int(raw_last_id) if raw_last_id is not None else None
        except (TypeError, ValueError):
            last_id = None

        once = str(request.query_params.get('once', '')).lower() in ('1', 'true', 'yes')
        max_seconds = 50.0

        def event_stream():
            sub_queue = subscribe(user_id)
            sent_ids = set()
            try:
                yield 'retry: 2000\n\n'

                # Initial snapshot metadata + missed notification replay
                latest = Notification.objects.filter(user_id=user_id).order_by('-id').first()
                latest_id = latest.id if latest else 0
                unread_count = Notification.objects.filter(
                    user_id=user_id,
                    is_read=False,
                ).count()
                close_old_connections()

                yield _format_sse(
                    'connected',
                    {
                        'unread_count': unread_count,
                        'latest_id': latest_id,
                    },
                )

                current_last_id = last_id if last_id is not None else latest_id
                last_seen_unread = unread_count

                if last_id is not None:
                    missed = list(
                        Notification.objects.filter(
                            user_id=user_id,
                            id__gt=last_id,
                        ).order_by('id')[:50]
                    )
                    close_old_connections()
                    for item in missed:
                        sent_ids.add(item.id)
                        current_last_id = max(current_last_id, item.id)
                        yield _format_sse(
                            'notification_created',
                            {
                                'notification': NotificationSerializer(item).data,
                                'unread_count': unread_count,
                            },
                            event_id=item.id,
                        )

                if once:
                    return

                started_at = time.monotonic()
                last_ping_at = started_at

                while (time.monotonic() - started_at) < max_seconds:
                    try:
                        msg = sub_queue.get(timeout=2.0)
                        event_name = msg.get('event')
                        data = msg.get('data') or {}
                        event_id = msg.get('id')
                        if event_name == 'notification_created':
                            notif = data.get('notification') or {}
                            nid = notif.get('id')
                            if nid:
                                if nid in sent_ids:
                                    continue
                                sent_ids.add(nid)
                                current_last_id = max(current_last_id, nid)
                        if 'unread_count' in data:
                            last_seen_unread = data['unread_count']
                        yield _format_sse(event_name, data, event_id=event_id)
                    except queue.Empty:
                        # Cross-worker DB fallback check without holding DB connection open
                        new_items = list(
                            Notification.objects.filter(
                                user_id=user_id,
                                id__gt=current_last_id,
                            ).order_by('id')[:25]
                        )
                        current_unread = Notification.objects.filter(
                            user_id=user_id,
                            is_read=False,
                        ).count()
                        close_old_connections()

                        if new_items:
                            for item in new_items:
                                current_last_id = max(current_last_id, item.id)
                                if item.id in sent_ids:
                                    continue
                                sent_ids.add(item.id)
                                yield _format_sse(
                                    'notification_created',
                                    {
                                        'notification': NotificationSerializer(item).data,
                                        'unread_count': current_unread,
                                    },
                                    event_id=item.id,
                                )
                            last_seen_unread = current_unread
                        elif current_unread != last_seen_unread:
                            last_seen_unread = current_unread
                            yield _format_sse(
                                'notifications_sync',
                                {
                                    'action': 'count_changed',
                                    'unread_count': current_unread,
                                },
                            )

                        now = time.monotonic()
                        if (now - last_ping_at) >= 15.0:
                            last_ping_at = now
                            yield ': keepalive\n\n'
            finally:
                unsubscribe(user_id, sub_queue)
                close_old_connections()

        response = StreamingHttpResponse(
            event_stream(),
            content_type='text/event-stream; charset=utf-8',
        )
        response['Cache-Control'] = 'no-cache, no-transform'
        response['X-Accel-Buffering'] = 'no'
        return response
