from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.books.models import Book
from apps.notifications.models import Notification
from apps.notifications.services import NotificationService

User = get_user_model()


class NotificationModelAndServiceTests(TestCase):
    def setUp(self):
        self.student = User.objects.create_user(
            username='notif_student',
            email='notif_student@example.com',
            password='Password123!',
            role='student',
            is_active=True,
            is_email_verified=True,
        )
        self.librarian = User.objects.create_user(
            username='notif_librarian',
            email='notif_librarian@example.com',
            password='Password123!',
            role='librarian',
            is_active=True,
            is_email_verified=True,
        )
        self.book = Book.objects.create(
            title='Clean Architecture',
            author='Robert C. Martin',
            access_type=Book.AccessType.PUBLIC,
            total_copies=3,
            available_copies=3,
        )

    def test_resolve_link_for_book_and_other_types(self):
        book_notif = Notification.objects.create(
            user=self.student,
            type='book_available',
            title='Book Available',
            message='Available now',
            data={'book_id': self.book.id},
        )
        self.assertEqual(book_notif.resolve_link(), f'/books/{self.book.id}')

        deleted_book_notif = Notification.objects.create(
            user=self.librarian,
            type='book_deleted',
            title='Book Deleted',
            message='Deleted',
            data={'book_id': 999, 'event': 'deleted'},
        )
        self.assertEqual(deleted_book_notif.resolve_link(), '/books/manage')

        fine_ext = Notification.objects.create(
            user=self.librarian,
            type='fine_extension_request',
            title='Extension',
            message='Extension requested',
            data={'fine_id': 12, 'extension_request_id': 4},
        )
        self.assertEqual(
            fine_ext.resolve_link(),
            '/fines?tab=extensions&fine_id=12&extension_id=4',
        )

        report_notif = Notification.objects.create(
            user=self.librarian,
            type='system',
            title='New report submitted',
            message='Report',
            data={'kind': 'report_submission', 'submission_id': 88},
        )
        self.assertEqual(report_notif.resolve_link(), '/reports?submission_id=88')

        section_notif = Notification.objects.create(
            user=self.student,
            type='system',
            title='Section updated',
            message='Check section',
            data={'section_id': 5},
        )
        self.assertEqual(section_notif.resolve_link(), '/books?section=5')

    def test_priority_and_category_resolution(self):
        overdue = Notification.objects.create(
            user=self.student,
            type='overdue',
            title='Overdue',
            message='Overdue book',
        )
        self.assertEqual(overdue.resolve_priority(), 'urgent')
        self.assertEqual(overdue.resolve_category(), 'borrowing')

        digital = Notification.objects.create(
            user=self.student,
            type='new_resource',
            title='Digital',
            message='Digital resource',
            data={'resource_id': 7},
        )
        self.assertEqual(digital.resolve_category(), 'digital')

    def test_notify_members_book_available_creates_book_detail_links(self):
        count = NotificationService.notify_members_book_available(
            self.book,
            event='added',
        )
        self.assertEqual(count, 1)
        notif = Notification.objects.get(user=self.student, type='book_available')
        self.assertEqual(notif.resolve_link(), f'/books/{self.book.id}')
        self.assertEqual(notif.data['i18n']['key'], 'book_newly_added_available')

    def test_user_preferred_language_defaults_to_en(self):
        self.assertEqual(self.student.preferred_language, 'en')
