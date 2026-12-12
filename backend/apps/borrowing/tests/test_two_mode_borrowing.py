from datetime import timedelta
from io import BytesIO
from unittest.mock import patch

from PIL import Image
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.books.models import Book
from apps.borrowing.models import BorrowRecord, BookWaitlist
from apps.borrowing.services import finalize_return
from apps.notifications.models import Notification
from apps.notifications.services import NotificationService
from apps.users.models import User


def _make_test_image(name="photo.png"):
    buffer = BytesIO()
    Image.new("RGB", (10, 10), color="blue").save(buffer, format="PNG")
    buffer.seek(0)
    return SimpleUploadedFile(name, buffer.read(), content_type="image/png")


class TwoModeBorrowingTests(APITestCase):
    def setUp(self):
        self.student1 = User.objects.create_user(
            username="borrow_student1",
            email="borrow_student1@example.com",
            password="TestPassword123!",
            role="student",
            is_active=True,
            is_email_verified=True,
        )
        self.student2 = User.objects.create_user(
            username="borrow_student2",
            email="borrow_student2@example.com",
            password="TestPassword123!",
            role="student",
            is_active=True,
            is_email_verified=True,
        )
        self.librarian = User.objects.create_user(
            username="borrow_librarian",
            email="borrow_librarian@example.com",
            password="TestPassword123!",
            role="librarian",
            is_active=True,
            is_email_verified=True,
        )
        self.book = Book.objects.create(
            title="Clean Architecture",
            author="Robert Martin",
            isbn="9780134494166",
            access_type=Book.AccessType.PRIVATE,
            total_copies=1,
            available_copies=1,
        )
        self.second_book = Book.objects.create(
            title="Design Patterns",
            author="GoF",
            isbn="9780201633610",
            access_type=Book.AccessType.PRIVATE,
            total_copies=2,
            available_copies=2,
        )

    def test_online_borrow_immediate_issue_and_single_book_limit(self):
        self.client.force_authenticate(user=self.student1)
        res = self.client.post(
            reverse("borrow-issue"),
            {
                "book_id": self.book.id,
                "full_name": "Student One",
                "id_number": "UGR/1001/15",
                "email": "borrow_student1@example.com",
                "phone": "+251911000001",
                "selfie_photo": _make_test_image("selfie1.png"),
                "id_photo": _make_test_image("id1.png"),
            },
            format="multipart",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data["status"], BorrowRecord.Status.ISSUED)
        self.assertEqual(res.data["borrow_mode"], BorrowRecord.BorrowMode.ONLINE)

        self.book.refresh_from_db()
        self.assertEqual(self.book.available_copies, 0)

        # Single-book limit: cannot borrow a second book while first is active
        res2 = self.client.post(
            reverse("borrow-issue"),
            {
                "book_id": self.second_book.id,
                "full_name": "Student One",
                "id_number": "UGR/1001/15",
                "email": "borrow_student1@example.com",
                "phone": "+251911000001",
                "selfie_photo": _make_test_image("selfie2.png"),
                "id_photo": _make_test_image("id2.png"),
            },
            format="multipart",
        )
        self.assertEqual(res2.status_code, status.HTTP_400_BAD_REQUEST)

    def test_unavailable_book_queues_waitlist_and_auto_issues_on_return(self):
        # Student 1 borrows the only copy
        self.client.force_authenticate(user=self.student1)
        res1 = self.client.post(
            reverse("borrow-issue"),
            {
                "book_id": self.book.id,
                "full_name": "Student One",
                "id_number": "UGR/1001/15",
                "email": "borrow_student1@example.com",
                "phone": "+251911000001",
                "selfie_photo": _make_test_image("s1.png"),
                "id_photo": _make_test_image("id1.png"),
            },
            format="multipart",
        )
        self.assertEqual(res1.status_code, status.HTTP_201_CREATED, res1.data)
        borrow_id = res1.data["id"]

        # Student 2 requests the unavailable book -> placed in waitlist
        self.client.force_authenticate(user=self.student2)
        res2 = self.client.post(
            reverse("borrow-issue"),
            {
                "book_id": self.book.id,
                "full_name": "Student Two",
                "id_number": "UGR/2002/15",
                "email": "borrow_student2@example.com",
                "phone": "+251911000002",
                "selfie_photo": _make_test_image("s2.png"),
                "id_photo": _make_test_image("id2.png"),
            },
            format="multipart",
        )
        self.assertEqual(res2.status_code, status.HTTP_201_CREATED)
        self.assertTrue(res2.data.get("queued"))
        waitlist_entry = BookWaitlist.objects.get(user=self.student2, book=self.book)
        self.assertEqual(waitlist_entry.status, BookWaitlist.Status.WAITING)

        # Return Student 1's book -> Student 2 is immediately auto-issued
        finalize_return(borrow_id, self.librarian)

        waitlist_entry.refresh_from_db()
        self.assertEqual(waitlist_entry.status, BookWaitlist.Status.FULFILLED)
        auto_borrow = BorrowRecord.objects.filter(
            user=self.student2,
            book=self.book,
            status=BorrowRecord.Status.ISSUED,
        ).first()
        self.assertIsNotNone(auto_borrow)
        self.book.refresh_from_db()
        self.assertEqual(self.book.available_copies, 0)

    def test_physical_walkin_registration_creates_borrow_and_stores_identity(self):
        self.client.force_authenticate(user=self.librarian)
        res = self.client.post(
            reverse("borrow-direct-issue"),
            {
                "book_id": self.second_book.id,
                "full_name": "Abebe Kebede",
                "id_number": "ET-998877",
                "email": "abebe.walkin@example.com",
                "phone": "+251922334455",
                "book_code": "BK-CODE-42",
                "due_days": 14,
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data["borrow_mode"], BorrowRecord.BorrowMode.PHYSICAL)
        self.assertEqual(res.data["book_code"], "BK-CODE-42")
        self.assertEqual(res.data["borrower_full_name"], "Abebe Kebede")
        self.assertEqual(res.data["borrower_id_number"], "ET-998877")
        self.assertTrue(
            User.objects.filter(email="abebe.walkin@example.com").exists()
        )

    @patch("apps.notifications.services.send_email_and_sms_alert")
    def test_due_reminders_send_one_day_left_and_due_today_alerts(self, mock_alert):
        today = timezone.localdate()
        BorrowRecord.objects.create(
            user=self.student1,
            book=self.book,
            status=BorrowRecord.Status.ISSUED,
            due_date=today + timedelta(days=1),
            borrow_mode=BorrowRecord.BorrowMode.PHYSICAL,
            borrower_email="borrow_student1@example.com",
            borrower_phone="+251911000001",
        )
        BorrowRecord.objects.create(
            user=self.student2,
            book=self.second_book,
            status=BorrowRecord.Status.ISSUED,
            due_date=today,
            borrow_mode=BorrowRecord.BorrowMode.ONLINE,
            borrower_email="borrow_student2@example.com",
            borrower_phone="+251911000002",
        )

        sent_count = NotificationService.send_borrow_due_reminders()
        self.assertGreaterEqual(sent_count, 2)
        self.assertEqual(mock_alert.call_count, 2)
        self.assertEqual(
            Notification.objects.filter(type="borrow_due").count(),
            2,
        )
