import json

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.notifications.models import Notification
from apps.notifications.realtime import subscribe, unsubscribe

User = get_user_model()


class NotificationViewAndStreamTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='notif_user',
            email='notif_user@example.com',
            password='Password123!',
            role='student',
            is_active=True,
            is_email_verified=True,
        )
        self.other_user = User.objects.create_user(
            username='other_user',
            email='other_user@example.com',
            password='Password123!',
            role='student',
            is_active=True,
            is_email_verified=True,
        )
        self.client.force_authenticate(user=self.user)

    def test_mark_read_and_unread_and_unread_count(self):
        n1 = Notification.objects.create(
            user=self.user,
            type='book_available',
            title='Book Available',
            message='Book 1 is available',
            link='/books/1',
        )
        n2 = Notification.objects.create(
            user=self.user,
            type='borrow_due',
            title='Book Due Soon',
            message='Book 2 due soon',
            link='/borrowings',
        )

        count_res = self.client.get(reverse('unread-count'))
        self.assertEqual(count_res.status_code, status.HTTP_200_OK)
        self.assertEqual(count_res.data['unread_count'], 2)

        # Mark n1 as read
        patch_read = self.client.patch(
            reverse('notification-detail', kwargs={'id': n1.id}),
            {'is_read': True},
            format='json',
        )
        self.assertEqual(patch_read.status_code, status.HTTP_200_OK)
        self.assertTrue(patch_read.data['is_read'])
        self.assertEqual(patch_read.data['unread_count'], 1)
        self.assertEqual(patch_read.data['link'], '/books/1')

        # Mark n1 back as unread
        patch_unread = self.client.patch(
            reverse('notification-detail', kwargs={'id': n1.id}),
            {'is_read': False},
            format='json',
        )
        self.assertEqual(patch_unread.status_code, status.HTTP_200_OK)
        self.assertFalse(patch_unread.data['is_read'])
        self.assertEqual(patch_unread.data['unread_count'], 2)

        # Explicit mark-read / mark-unread actions
        self.client.post(reverse('notification-mark-read', kwargs={'id': n2.id}))
        n2.refresh_from_db()
        self.assertTrue(n2.is_read)

        self.client.post(reverse('notification-mark-unread', kwargs={'id': n2.id}))
        n2.refresh_from_db()
        self.assertFalse(n2.is_read)

        # Mark all read
        mark_all = self.client.post(reverse('mark-all-read'), {}, format='json')
        self.assertEqual(mark_all.status_code, status.HTTP_200_OK)
        self.assertEqual(mark_all.data['unread_count'], 0)
        self.assertEqual(
            Notification.objects.filter(user=self.user, is_read=False).count(),
            0,
        )

    def test_delete_clear_read_and_bulk_actions(self):
        n1 = Notification.objects.create(
            user=self.user,
            type='system',
            title='Sys 1',
            message='Msg 1',
            is_read=False,
        )
        n2 = Notification.objects.create(
            user=self.user,
            type='system',
            title='Sys 2',
            message='Msg 2',
            is_read=True,
        )
        other_notif = Notification.objects.create(
            user=self.other_user,
            type='system',
            title='Other',
            message='Other user',
        )

        # Cannot delete another user's notification
        forbidden_del = self.client.delete(
            reverse('notification-detail', kwargs={'id': other_notif.id})
        )
        self.assertEqual(forbidden_del.status_code, status.HTTP_404_NOT_FOUND)

        # Bulk mark_read
        bulk_res = self.client.post(
            reverse('notification-bulk-action'),
            {'action': 'mark_read', 'notification_ids': [n1.id]},
            format='json',
        )
        self.assertEqual(bulk_res.status_code, status.HTTP_200_OK)
        self.assertEqual(bulk_res.data['unread_count'], 0)

        # Clear read
        clear_res = self.client.delete(reverse('notification-clear-read'))
        self.assertEqual(clear_res.status_code, status.HTTP_200_OK)
        self.assertEqual(clear_res.data['deleted_count'], 2)
        self.assertEqual(Notification.objects.filter(user=self.user).count(), 0)

        # Single delete
        n3 = Notification.objects.create(
            user=self.user,
            type='system',
            title='Sys 3',
            message='Msg 3',
        )
        del_res = self.client.delete(
            reverse('notification-detail', kwargs={'id': n3.id})
        )
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Notification.objects.filter(pk=n3.id).exists())

    def test_history_pagination_and_filters(self):
        for idx in range(25):
            Notification.objects.create(
                user=self.user,
                type='book_available' if idx % 2 == 0 else 'borrow_due',
                title=f'Notif {idx}',
                message=f'Message {idx}',
                is_read=(idx < 10),
                data={'book_id': idx + 1} if idx % 2 == 0 else {},
            )

        page1 = self.client.get(reverse('notifications'))
        self.assertEqual(page1.status_code, status.HTTP_200_OK)
        self.assertEqual(page1.data['count'], 25)
        self.assertEqual(len(page1.data['results']), 20)
        self.assertIsNotNone(page1.data['next'])

        unread_only = self.client.get(reverse('notifications'), {'status': 'unread'})
        self.assertEqual(unread_only.status_code, status.HTTP_200_OK)
        self.assertEqual(unread_only.data['count'], 15)

        books_only = self.client.get(reverse('notifications'), {'category': 'books'})
        self.assertEqual(books_only.status_code, status.HTTP_200_OK)
        self.assertEqual(books_only.data['count'], 13)

    def test_sse_stream_endpoint_and_realtime_pubsub(self):
        first = Notification.objects.create(
            user=self.user,
            type='book_available',
            title='First Book',
            message='First',
            data={'book_id': 1},
        )
        second = Notification.objects.create(
            user=self.user,
            type='book_available',
            title='Second Book',
            message='Second',
            data={'book_id': 2},
        )

        # Test SSE stream with once=1 and last_id=first.id
        response = self.client.get(
            reverse('notification-stream'),
            {'once': '1', 'last_id': str(first.id)},
            HTTP_ACCEPT='text/event-stream',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('text/event-stream', response['Content-Type'])
        body = b''.join(response.streaming_content).decode('utf-8')
        self.assertIn('event: connected', body)
        self.assertIn('event: notification_created', body)
        self.assertIn('Second Book', body)
        self.assertNotIn('First Book', body)

        # Test in-process realtime pubsub delivery on commit
        sub_queue = subscribe(self.user.id)
        try:
            with self.captureOnCommitCallbacks(execute=True):
                created = Notification.objects.create(
                    user=self.user,
                    type='book_available',
                    title='Instant Book',
                    message='Instant delivery',
                    data={'book_id': 42},
                )
            event = sub_queue.get(timeout=1.0)
            self.assertEqual(event['event'], 'notification_created')
            self.assertEqual(event['data']['notification']['id'], created.id)
            self.assertEqual(event['data']['notification']['link'], '/books/42')
        finally:
            unsubscribe(self.user.id, sub_queue)

    def test_user_preferred_language_update_via_profile(self):
        for lang in ('am', 'om', 'en'):
            res = self.client.patch(
                reverse('users:auth-profile'),
                {'preferred_language': lang},
                format='json',
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertEqual(res.data['preferred_language'], lang)
            self.user.refresh_from_db()
            self.assertEqual(self.user.preferred_language, lang)
