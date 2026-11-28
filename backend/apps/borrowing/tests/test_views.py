from datetime import timedelta

from django.urls import reverse
from django.utils import timezone

from rest_framework import status
from rest_framework.test import APITestCase

from apps.users.models import User
from apps.books.models import Book
from apps.borrowing.models import BorrowRecord


class BorrowingPermissionTests(APITestCase):
    def setUp(self):
        self.student = self.create_user("student", "student1")
        self.admin = self.create_user("admin", "admin1")
        self.digital_officer = self.create_user(
            "digital_officer", "digital1"
        )
        self.librarian = self.create_user("librarian", "librarian1")

        self.student_record = self.create_record(
            self.student, "Student Book", BorrowRecord.Status.PENDING
        )
        self.admin_record = self.create_record(
            self.admin, "Admin Book", BorrowRecord.Status.ISSUED
        )
        self.digital_record = self.create_record(
            self.digital_officer,
            "Digital Officer Book",
            BorrowRecord.Status.PENDING,
        )

    def create_user(self, role, username):
        return User.objects.create_user(
            username=username,
            email=f"{username}@example.com",
            password="TestPassword123!",
            role=role,
            is_active=True,
            is_email_verified=True,
        )

    def create_record(self, user, title, record_status):
        book = Book.objects.create(
            title=title,
            author="Test Author",
            total_copies=5,
            available_copies=5,
        )
        return BorrowRecord.objects.create(
            user=user,
            book=book,
            due_date=timezone.localdate() + timedelta(days=14),
            status=record_status,
        )

    def authenticate_as(self, user):
        self.client.force_authenticate(user=user)

    def test_librarian_can_list_all_borrowing_records(self):
        self.authenticate_as(self.librarian)

        response = self.client.get(reverse("borrow-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["results"]), 3)

    def test_admin_can_list_only_own_borrowing_records(self):
        self.authenticate_as(self.admin)

        response = self.client.get(reverse("borrow-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["results"]), 1)

    def test_digital_officer_can_list_only_own_records(self):
        self.authenticate_as(self.digital_officer)

        response = self.client.get(reverse("borrow-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["results"]), 1)

    def test_student_can_list_only_own_records(self):
        self.authenticate_as(self.student)

        response = self.client.get(reverse("borrow-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["results"]), 1)

    def test_librarian_can_access_all_borrowings_endpoint(self):
        self.authenticate_as(self.librarian)

        response = self.client.get(reverse("borrow-all-borrowings"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 3)

    def test_admin_all_borrowings_endpoint_is_scoped_to_own_records(self):
        self.authenticate_as(self.admin)

        response = self.client.get(reverse("borrow-all-borrowings"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)

    def test_digital_officer_all_borrowings_endpoint_is_scoped(self):
        self.authenticate_as(self.digital_officer)

        response = self.client.get(reverse("borrow-all-borrowings"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)

    def test_student_cannot_access_all_borrowings_endpoint(self):
        self.authenticate_as(self.student)

        response = self.client.get(reverse("borrow-all-borrowings"))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_statistics_include_only_own_records(self):
        self.authenticate_as(self.admin)

        response = self.client.get(reverse("borrow-statistics"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["total_borrowings"], 1)
        self.assertEqual(response.data["active_borrowings"], 1)

    def test_librarian_statistics_include_all_records(self):
        self.authenticate_as(self.librarian)

        response = self.client.get(reverse("borrow-statistics"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["total_borrowings"], 3)
        self.assertEqual(response.data["pending_requests"], 2)
        self.assertEqual(response.data["active_borrowings"], 1)

    def test_admin_cannot_approve_another_users_record(self):
        self.authenticate_as(self.admin)

        url = reverse(
            "borrow-approve-request",
            kwargs={"pk": self.digital_record.pk},
        )
        response = self.client.post(url, {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_digital_officer_cannot_approve_another_users_record(self):
        self.authenticate_as(self.digital_officer)

        url = reverse(
            "borrow-approve-request",
            kwargs={"pk": self.student_record.pk},
        )
        response = self.client.post(url, {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_student_cannot_use_staff_approval_action(self):
        self.authenticate_as(self.student)

        url = reverse(
            "borrow-approve-request",
            kwargs={"pk": self.student_record.pk},
        )
        response = self.client.post(url, {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_cannot_retrieve_another_users_record(self):
        self.authenticate_as(self.admin)

        url = reverse(
            "borrow-detail",
            kwargs={"pk": self.digital_record.pk},
        )
        response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
