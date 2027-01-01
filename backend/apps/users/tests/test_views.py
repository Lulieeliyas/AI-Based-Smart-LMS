
from datetime import timedelta
from unittest.mock import patch

from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.users.models import (
    User,
    AuthorizedUser,
    EmailVerification,
    PasswordResetToken,
)


class UserAuthenticationAPITests(TestCase):

    def setUp(self):
        self.client = APIClient()

        self.authorized_user = AuthorizedUser.objects.create(
            student_id="MAU1001",
            first_name="Abebe",
            last_name="Kebede",
            email="roster@example.com",
            department="Software Engineering",
            role="student",
            is_authorized=True,
        )

        self.register_url = reverse("users:register")
        self.login_url = reverse("users:login")
        self.verify_url = reverse("users:verify-email-otp")
        self.change_password_url = reverse("users:change-password")
        self.reset_url = reverse("users:password-reset")
        self.reset_confirm_url = reverse("users:password-reset-confirm")

    def create_active_user(self, username="activeuser"):
        return User.objects.create_user(
            username=username,
            email=f"{username}@example.com",
            password="Sqa-Test-Pass!2026",
            role="student",
            is_active=True,
            is_email_verified=True,
        )

    @patch("apps.users.utils.send_otp_both", return_value=True)
    def test_registration_creates_inactive_unverified_account(self, mock_send):
        response = self.client.post(
            self.register_url,
            {
                "username": "newstudent",
                "student_id": "MAU1001",
                "email": "newstudent@example.com",
                "phone": "0912345678",
                "password": "Sqa-Test-Pass!2026",
                "password2": "Sqa-Test-Pass!2026",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)

        user = User.objects.get(username="newstudent")

        self.assertFalse(user.is_active)
        self.assertFalse(user.is_email_verified)
        self.assertEqual(user.student_id, "MAU1001")
        self.assertTrue(
            EmailVerification.objects.filter(user=user).exists()
        )
        mock_send.assert_called_once()

    def test_registration_rejects_unauthorized_student_id(self):
        response = self.client.post(
            self.register_url,
            {
                "username": "unknownstudent",
                "student_id": "UNKNOWN100",
                "email": "unknown@example.com",
                "phone": "0912345678",
                "password": "Sqa-Test-Pass!2026",
                "password2": "Sqa-Test-Pass!2026",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertFalse(
            User.objects.filter(username="unknownstudent").exists()
        )

    def test_registration_rejects_password_mismatch(self):
        response = self.client.post(
            self.register_url,
            {
                "username": "mismatchuser",
                "student_id": "MAU1001",
                "email": "mismatch@example.com",
                "phone": "0912345678",
                "password": "Sqa-Test-Pass!2026",
                "password2": "Different-Test-Pass!2026",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)

    @patch("apps.users.utils.send_otp_both", return_value=False)
    def test_registration_removes_account_if_otp_delivery_fails(
        self, mock_send
    ):
        response = self.client.post(
            self.register_url,
            {
                "username": "deliveryfailure",
                "student_id": "MAU1001",
                "email": "failure@example.com",
                "phone": "0912345678",
                "password": "Sqa-Test-Pass!2026",
                "password2": "Sqa-Test-Pass!2026",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 500)
        self.assertFalse(
            User.objects.filter(username="deliveryfailure").exists()
        )

    def test_unverified_user_cannot_login(self):
        User.objects.create_user(
            username="unverified",
            email="unverified@example.com",
            password="Sqa-Test-Pass!2026",
            is_active=True,
            is_email_verified=False,
        )

        response = self.client.post(
            self.login_url,
            {
                "username": "unverified",
                "password": "Sqa-Test-Pass!2026",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 403)
        self.assertTrue(response.data["requires_verification"])

    def test_verified_user_can_login(self):
        self.create_active_user("verifieduser")

        response = self.client.post(
            self.login_url,
            {
                "username": "verifieduser",
                "password": "Sqa-Test-Pass!2026",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)

    def test_email_verification_activates_account(self):
        user = User.objects.create_user(
            username="pendinguser",
            email="pending@example.com",
            password="Sqa-Test-Pass!2026",
            is_active=False,
            is_email_verified=False,
        )

        EmailVerification.objects.create(
            user=user,
            otp="123456",
            expires_at=timezone.now() + timedelta(minutes=10),
        )

        response = self.client.post(
            self.verify_url,
            {
                "email": user.email,
                "otp": "123456",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)

        user.refresh_from_db()
        self.assertTrue(user.is_active)
        self.assertTrue(user.is_email_verified)
        self.assertFalse(
            EmailVerification.objects.filter(user=user).exists()
        )

    def test_email_verification_rejects_incorrect_otp(self):
        user = User.objects.create_user(
            username="wrongotp",
            email="wrongotp@example.com",
            password="Sqa-Test-Pass!2026",
            is_active=False,
            is_email_verified=False,
        )

        EmailVerification.objects.create(
            user=user,
            otp="123456",
            expires_at=timezone.now() + timedelta(minutes=10),
        )

        response = self.client.post(
            self.verify_url,
            {
                "email": user.email,
                "otp": "999999",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)

        user.refresh_from_db()
        self.assertFalse(user.is_active)
        self.assertFalse(user.is_email_verified)

    def test_email_verification_rejects_expired_otp(self):
        user = User.objects.create_user(
            username="expireduser",
            email="expired@example.com",
            password="Sqa-Test-Pass!2026",
            is_active=False,
            is_email_verified=False,
        )

        EmailVerification.objects.create(
            user=user,
            otp="123456",
            expires_at=timezone.now() - timedelta(minutes=1),
        )

        response = self.client.post(
            self.verify_url,
            {
                "email": user.email,
                "otp": "123456",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)

        user.refresh_from_db()
        self.assertFalse(user.is_active)

    def test_authenticated_user_can_change_password(self):
        user = self.create_active_user("passworduser")
        self.client.force_authenticate(user=user)

        response = self.client.post(
            self.change_password_url,
            {
                "old_password": "Sqa-Test-Pass!2026",
                "new_password": "New-Sqa-Pass!2026",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)

        user.refresh_from_db()
        self.assertTrue(user.check_password("New-Sqa-Pass!2026"))
        self.assertFalse(user.check_password("Sqa-Test-Pass!2026"))

    def test_password_change_rejects_incorrect_old_password(self):
        user = self.create_active_user("incorrectold")
        self.client.force_authenticate(user=user)

        response = self.client.post(
            self.change_password_url,
            {
                "old_password": "Wrong-Old-Pass!2026",
                "new_password": "New-Sqa-Pass!2026",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)

        user.refresh_from_db()
        self.assertTrue(user.check_password("Sqa-Test-Pass!2026"))

    def test_password_change_requires_authentication(self):
        response = self.client.post(
            self.change_password_url,
            {
                "old_password": "Sqa-Test-Pass!2026",
                "new_password": "New-Sqa-Pass!2026",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 401)

    @patch("apps.users.utils.send_otp_both", return_value=True)
    def test_password_reset_request_creates_token(self, mock_send):
        user = self.create_active_user("resetuser")

        response = self.client.post(
            self.reset_url,
            {"email": user.email},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(
            PasswordResetToken.objects.filter(user=user).exists()
        )
        mock_send.assert_called_once()

    def test_password_reset_rejects_unknown_email(self):
        response = self.client.post(
            self.reset_url,
            {"email": "missing@example.com"},
            format="json",
        )

        self.assertEqual(response.status_code, 404)

    def test_valid_password_reset_changes_password(self):
        user = self.create_active_user("validreset")

        PasswordResetToken.objects.create(
            user=user,
            otp="123456",
            expires_at=timezone.now() + timedelta(hours=1),
        )

        response = self.client.post(
            self.reset_confirm_url,
            {
                "email": user.email,
                "otp": "123456",
                "new_password": "Updated-Sqa-Pass!2026",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)

        user.refresh_from_db()
        self.assertTrue(user.check_password("Updated-Sqa-Pass!2026"))
        self.assertFalse(user.check_password("Sqa-Test-Pass!2026"))

        token = PasswordResetToken.objects.get(user=user)
        self.assertTrue(token.used)

    def test_password_reset_otp_cannot_be_reused(self):
        user = self.create_active_user("reusedreset")

        PasswordResetToken.objects.create(
            user=user,
            otp="123456",
            expires_at=timezone.now() + timedelta(hours=1),
        )

        payload = {
            "email": user.email,
            "otp": "123456",
            "new_password": "Updated-Sqa-Pass!2026",
        }

        first_response = self.client.post(
            self.reset_confirm_url,
            payload,
            format="json",
        )
        self.assertEqual(first_response.status_code, 200)

        second_response = self.client.post(
            self.reset_confirm_url,
            payload,
            format="json",
        )
        self.assertEqual(second_response.status_code, 400)

    def test_password_reset_rejects_expired_otp(self):
        user = self.create_active_user("expiredreset")

        PasswordResetToken.objects.create(
            user=user,
            otp="123456",
            expires_at=timezone.now() - timedelta(minutes=1),
        )

        response = self.client.post(
            self.reset_confirm_url,
            {
                "email": user.email,
                "otp": "123456",
                "new_password": "Updated-Sqa-Pass!2026",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)

        user.refresh_from_db()
        self.assertTrue(user.check_password("Sqa-Test-Pass!2026"))


class LibrarianAndAdminUserManagementAPITests(TestCase):

    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="adminuser",
            email="adminuser@example.com",
            password="Sqa-Test-Pass!2026",
            role="admin",
            is_active=True,
            is_staff=True,
            is_email_verified=True,
        )
        self.librarian = User.objects.create_user(
            username="librarianuser",
            email="librarianuser@example.com",
            password="Sqa-Test-Pass!2026",
            role="librarian",
            is_active=True,
            is_staff=False,
            is_email_verified=True,
        )
        self.student = User.objects.create_user(
            username="studentuser",
            email="studentuser@example.com",
            password="Sqa-Test-Pass!2026",
            first_name="Student",
            last_name="One",
            role="student",
            is_active=True,
            is_email_verified=True,
        )
        self.student_detail_url = reverse("users:user-detail", kwargs={"pk": self.student.pk})
        self.admin_detail_url = reverse("users:user-detail", kwargs={"pk": self.admin.pk})
        self.librarian_detail_url = reverse("users:user-detail", kwargs={"pk": self.librarian.pk})

    def test_librarian_can_deactivate_and_activate_non_admin_user(self):
        self.client.force_authenticate(user=self.librarian)

        deactivate_res = self.client.patch(
            self.student_detail_url,
            {"is_active": False},
            format="json",
        )
        self.assertEqual(deactivate_res.status_code, 200)
        self.student.refresh_from_db()
        self.assertFalse(self.student.is_active)

        activate_res = self.client.patch(
            self.student_detail_url,
            {"is_active": True},
            format="json",
        )
        self.assertEqual(activate_res.status_code, 200)
        self.student.refresh_from_db()
        self.assertTrue(self.student.is_active)

    def test_librarian_cannot_update_user_details(self):
        self.client.force_authenticate(user=self.librarian)

        response = self.client.patch(
            self.student_detail_url,
            {"first_name": "Modified"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)
        self.student.refresh_from_db()
        self.assertEqual(self.student.first_name, "Student")

        mixed_response = self.client.patch(
            self.student_detail_url,
            {"is_active": False, "first_name": "Modified"},
            format="json",
        )
        self.assertEqual(mixed_response.status_code, 403)
        self.student.refresh_from_db()
        self.assertTrue(self.student.is_active)

    def test_librarian_cannot_delete_user(self):
        self.client.force_authenticate(user=self.librarian)

        response = self.client.delete(self.student_detail_url)
        self.assertEqual(response.status_code, 403)
        self.assertTrue(User.objects.filter(pk=self.student.pk).exists())

    def test_librarian_cannot_modify_admin_or_self(self):
        self.client.force_authenticate(user=self.librarian)

        admin_res = self.client.patch(
            self.admin_detail_url,
            {"is_active": False},
            format="json",
        )
        self.assertEqual(admin_res.status_code, 403)
        self.admin.refresh_from_db()
        self.assertTrue(self.admin.is_active)

        self_res = self.client.patch(
            self.librarian_detail_url,
            {"is_active": False},
            format="json",
        )
        self.assertEqual(self_res.status_code, 403)
        self.librarian.refresh_from_db()
        self.assertTrue(self.librarian.is_active)

    def test_admin_can_update_and_delete_user(self):
        self.client.force_authenticate(user=self.admin)

        update_res = self.client.patch(
            self.student_detail_url,
            {"first_name": "UpdatedByAdmin", "is_active": False},
            format="json",
        )
        self.assertEqual(update_res.status_code, 200)
        self.student.refresh_from_db()
        self.assertEqual(self.student.first_name, "UpdatedByAdmin")
        self.assertFalse(self.student.is_active)

        delete_res = self.client.delete(self.student_detail_url)
        self.assertEqual(delete_res.status_code, 200)
        self.assertFalse(User.objects.filter(pk=self.student.pk).exists())
