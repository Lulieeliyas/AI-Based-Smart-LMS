from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

User = get_user_model()


class SingleSessionAuthTests(APITestCase):
    def setUp(self):
        self.username = "session_user"
        self.password = "StrongPass123!"
        self.user = User.objects.create_user(
            username=self.username,
            email="session_user@example.com",
            password=self.password,
            is_email_verified=True,
            is_active=True,
        )
        self.login_url = reverse("users:login")
        self.session_check_url = reverse("users:session-check")
        self.refresh_url = reverse("token_refresh")
        self.logout_url = reverse("users:logout")

    def test_second_browser_login_invalidates_first_browser_session(self):
        # Browser 1 signs in
        res1 = self.client.post(self.login_url, {
            "username": self.username,
            "password": self.password,
        })
        self.assertEqual(res1.status_code, status.HTTP_200_OK)
        access1 = res1.data["access"]
        refresh1 = res1.data["refresh"]

        # Browser 1 session check succeeds
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access1}")
        check1 = self.client.get(self.session_check_url)
        self.assertEqual(check1.status_code, status.HTTP_200_OK)
        self.assertTrue(check1.data["active"])

        # Browser 2 signs in with the same credentials
        self.client.credentials()
        res2 = self.client.post(self.login_url, {
            "username": self.username,
            "password": self.password,
        })
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        access2 = res2.data["access"]
        self.assertNotEqual(res1.data["session_id"], res2.data["session_id"])

        # Browser 1 access token is now rejected with 401 session_invalidated
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access1}")
        rejected_check = self.client.get(self.session_check_url)
        self.assertEqual(rejected_check.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(rejected_check.data.get("code"), "session_invalidated")

        # Browser 1 refresh token is also rejected
        self.client.credentials()
        rejected_refresh = self.client.post(self.refresh_url, {"refresh": refresh1})
        self.assertEqual(rejected_refresh.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(rejected_refresh.data.get("code"), "session_invalidated")

        # Browser 2 remains active
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access2}")
        check2 = self.client.get(self.session_check_url)
        self.assertEqual(check2.status_code, status.HTTP_200_OK)
        self.assertTrue(check2.data["active"])

        # Browser 2 logout clears active_session_id
        logout_res = self.client.post(self.logout_url, {"refresh": res2.data["refresh"]})
        self.assertEqual(logout_res.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertIsNone(self.user.active_session_id)

        # Non-admin login & logout are recorded in AuditLog
        from apps.admin_panel.models import AuditLog
        login_logs = AuditLog.objects.filter(actor=self.user, action="USER_LOGIN")
        logout_logs = AuditLog.objects.filter(actor=self.user, action="USER_LOGOUT")
        self.assertEqual(login_logs.count(), 2)
        self.assertEqual(logout_logs.count(), 1)
