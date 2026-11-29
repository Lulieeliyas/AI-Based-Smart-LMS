
from datetime import timedelta

from django.test import TestCase
from django.utils import timezone

from apps.users.models import (
    User,
    EmailVerification,
    PasswordResetToken,
    UserActivityLog,
)


class UserModelTests(TestCase):

    def setUp(self):
        self.user = User.objects.create_user(
            username="student01",
            email="student01@example.com",
            password="Sqa-Test-Pass!2026",
            role="student",
            is_active=True,
            is_email_verified=True,
        )

    def test_default_max_books_allowed(self):
        self.assertEqual(self.user.max_books_allowed, 5)

    def test_get_full_name(self):
        self.user.first_name = "Abebe"
        self.user.last_name = "Kebede"
        self.assertEqual(self.user.get_full_name(), "Abebe Kebede")

    def test_get_full_name_falls_back_to_username(self):
        self.assertEqual(self.user.get_full_name(), "student01")

    def test_approved_member_requires_active_verified_account(self):
        self.assertTrue(self.user.is_approved_member())

        self.user.is_active = False
        self.assertFalse(self.user.is_approved_member())

        self.user.is_active = True
        self.user.is_email_verified = False
        self.assertFalse(self.user.is_approved_member())

    def test_guest_is_not_an_approved_member(self):
        guest = User.objects.create_user(
            username="guest01",
            email="guest01@example.com",
            password="Sqa-Test-Pass!2026",
            role="guest",
            is_active=True,
            is_email_verified=True,
        )
        self.assertFalse(guest.is_approved_member())

    def test_superuser_is_automatically_admin_and_active(self):
        admin = User.objects.create_superuser(
            username="systemadmin",
            email="admin@example.com",
            password="Sqa-Test-Pass!2026",
        )

        self.assertEqual(admin.role, "admin")
        self.assertTrue(admin.is_active)
        self.assertTrue(admin.is_email_verified)

    def test_email_verification_accepts_valid_otp(self):
        verification = EmailVerification.objects.create(
            user=self.user,
            otp="123456",
            expires_at=timezone.now() + timedelta(minutes=10),
        )

        self.assertTrue(verification.is_valid())
        self.assertTrue(verification.verify_otp("123456"))
        self.assertFalse(verification.verify_otp("654321"))

    def test_email_verification_rejects_expired_otp(self):
        verification = EmailVerification.objects.create(
            user=self.user,
            otp="123456",
            expires_at=timezone.now() - timedelta(minutes=1),
        )

        self.assertFalse(verification.is_valid())
        self.assertFalse(verification.verify_otp("123456"))

    def test_password_reset_token_validity(self):
        token = PasswordResetToken.objects.create(
            user=self.user,
            otp="123456",
            expires_at=timezone.now() + timedelta(hours=1),
        )

        self.assertTrue(token.is_valid())

        token.used = True
        token.save()

        self.assertFalse(token.is_valid())

    def test_expired_password_reset_token_is_invalid(self):
        token = PasswordResetToken.objects.create(
            user=self.user,
            otp="123456",
            expires_at=timezone.now() - timedelta(minutes=1),
        )

        self.assertFalse(token.is_valid())

    def test_user_activity_log_creation(self):
        activity = UserActivityLog.objects.create(
            user=self.user,
            action="login",
            description="Successful login",
        )

        self.assertEqual(activity.user, self.user)
        self.assertEqual(activity.action, "login")
