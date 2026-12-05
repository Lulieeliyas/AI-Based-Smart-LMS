from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from apps.books.models import Book, Category, LibrarySection, LibraryShelf

User = get_user_model()


class ExternalDashboardWorkflowTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        self.admin = User.objects.create_user(
            username="sysadmin",
            email="admin@mau.edu.et",
            password="Password123!",
            role="admin",
            is_email_verified=True,
        )
        self.main_librarian = User.objects.create_user(
            username="mainlib",
            email="mainlib@mau.edu.et",
            password="Password123!",
            role="librarian",
            is_email_verified=True,
        )
        self.staff_user = User.objects.create_user(
            username="staff1",
            email="staff1@mau.edu.et",
            password="Password123!",
            role="academic_staff",
            is_email_verified=True,
        )
        self.other_staff = User.objects.create_user(
            username="staff2",
            email="staff2@mau.edu.et",
            password="Password123!",
            role="librarian",
            is_email_verified=True,
        )

        # Sample book structure to verify module restrictions vs unrestricted librarian
        self.section = LibrarySection.objects.create(name="Sec A", code="A")
        self.shelf = LibraryShelf.objects.create(section=self.section, shelf_number="1")
        self.category = Category.objects.create(name="CS", shelf=self.shelf)
        self.book = Book.objects.create(
            title="Test Book",
            author="Tester",
            isbn="978-0000000001",
            category=self.category,
            shelf=self.shelf,
            total_copies=2,
            available_copies=2,
        )

    def test_admin_creates_agenda_seated_dashboard_with_new_manager_and_manager_workflow(self):
        self.client.force_authenticate(user=self.admin)

        res = self.client.post(
            "/api/users/external-dashboards/",
            {
                "preset_key": "agenda_seated",
                "name": "Agenda Seated Dashboard",
                "new_manager": {
                    "username": "agenda_mgr",
                    "password": "Password123!",
                    "email": "agenda_mgr@mau.edu.et",
                    "first_name": "Agenda",
                    "last_name": "Manager",
                    "role": "librarian",
                },
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data["slug"], "agenda-seated-dashboard")
        self.assertEqual(res.data["external_url"], "/external-dashboard/agenda-seated-dashboard")
        self.assertEqual(res.data["manager"]["username"], "agenda_mgr")

        manager = User.objects.get(username="agenda_mgr")
        self.assertTrue(manager.is_email_verified)
        self.assertTrue(manager.is_active)

        # Manager logs in via JWT LoginView (verifies email verification works!)
        login_res = self.client.post(
            "/api/users/auth/login/",
            {"username": "agenda_mgr", "password": "Password123!"},
            format="json",
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)

        # Manager checks routing & permissions
        self.client.force_authenticate(user=manager)
        my_ext = self.client.get("/api/users/my-external-dashboards/")
        self.assertEqual(my_ext.status_code, status.HTTP_200_OK)
        self.assertTrue(my_ext.data["has_external_dashboard"])
        self.assertTrue(my_ext.data["restrict_main_librarian"])
        self.assertEqual(
            my_ext.data["default_external_dashboard"]["external_url"],
            "/external-dashboard/agenda-seated-dashboard",
        )

        # Manager is restricted from main librarian modules not in Agenda Seated Dashboard
        book_create = self.client.post(
            "/api/books/books/",
            {"title": "Unauthorized", "author": "X", "isbn": "978-0000000099"},
            format="json",
        )
        self.assertEqual(book_create.status_code, status.HTTP_403_FORBIDDEN)

        # Manager creates Agenda item & Seat linked to it
        agenda_res = self.client.post(
            "/api/users/external-dashboards/agenda-seated-dashboard/agenda/",
            {
                "title": "Morning Reading Session",
                "location": "Hall A",
                "scheduled_date": "2026-12-10",
                "start_time": "09:00",
                "end_time": "11:00",
                "status": "scheduled",
            },
            format="json",
        )
        self.assertEqual(agenda_res.status_code, status.HTTP_201_CREATED, agenda_res.data)
        agenda_id = agenda_res.data["id"]

        seat_res = self.client.post(
            "/api/users/external-dashboards/agenda-seated-dashboard/seats/",
            {
                "seat_code": "A-01",
                "zone": "Main Hall",
                "capacity": 1,
                "status": "reserved",
                "occupant_name": "Student One",
                "agenda_item_id": agenda_id,
            },
            format="json",
        )
        self.assertEqual(seat_res.status_code, status.HTTP_201_CREATED, seat_res.data)
        self.assertEqual(seat_res.data["agenda_item_title"], "Morning Reading Session")

        # Manager adds a custom role and assigns staff1
        role_res = self.client.post(
            "/api/users/external-dashboards/agenda-seated-dashboard/roles/",
            {
                "name": "Seat Attendant",
                "description": "Manages seats only",
                "modules": ["seating_management"],
                "can_view": True,
                "can_create": True,
                "can_edit": True,
                "can_delete": False,
                "can_manage_team": False,
                "is_working": True,
            },
            format="json",
        )
        self.assertEqual(role_res.status_code, status.HTTP_201_CREATED, role_res.data)
        seat_role_id = role_res.data["id"]

        assign_res = self.client.post(
            "/api/users/external-dashboards/agenda-seated-dashboard/members/",
            {
                "user_id": str(self.staff_user.id),
                "role_id": seat_role_id,
                "work_status": "working",
            },
            format="json",
        )
        self.assertEqual(assign_res.status_code, status.HTTP_201_CREATED, assign_res.data)
        member_id = assign_res.data["id"]

        # staff1 works on seating, cannot delete seat, cannot access agenda
        self.client.force_authenticate(user=self.staff_user)
        staff_seats = self.client.get("/api/users/external-dashboards/agenda-seated-dashboard/seats/")
        self.assertEqual(staff_seats.status_code, status.HTTP_200_OK)

        staff_new_seat = self.client.post(
            "/api/users/external-dashboards/agenda-seated-dashboard/seats/",
            {"seat_code": "A-02", "zone": "Main Hall", "status": "available"},
            format="json",
        )
        self.assertEqual(staff_new_seat.status_code, status.HTTP_201_CREATED)

        staff_del_seat = self.client.delete(
            f"/api/users/external-dashboards/agenda-seated-dashboard/seats/{staff_new_seat.data['id']}/"
        )
        self.assertEqual(staff_del_seat.status_code, status.HTTP_403_FORBIDDEN)

        staff_agenda = self.client.get("/api/users/external-dashboards/agenda-seated-dashboard/agenda/")
        self.assertEqual(staff_agenda.status_code, status.HTTP_403_FORBIDDEN)

        # Manager pauses the Seat Attendant role ("not worked")
        self.client.force_authenticate(user=manager)
        pause_role = self.client.patch(
            f"/api/users/external-dashboards/agenda-seated-dashboard/roles/{seat_role_id}/",
            {"is_working": False},
            format="json",
        )
        self.assertEqual(pause_role.status_code, status.HTTP_200_OK)

        self.client.force_authenticate(user=self.staff_user)
        blocked_res = self.client.get("/api/users/external-dashboards/agenda-seated-dashboard/")
        self.assertEqual(blocked_res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(blocked_res.data["access_blocked"])

        # Manager re-activates role, then explicitly restricts staff1
        self.client.force_authenticate(user=manager)
        self.client.patch(
            f"/api/users/external-dashboards/agenda-seated-dashboard/roles/{seat_role_id}/",
            {"is_working": True},
            format="json",
        )
        restrict_res = self.client.patch(
            f"/api/users/external-dashboards/agenda-seated-dashboard/members/{member_id}/",
            {"work_status": "restricted", "restriction_reason": "Shift ended"},
            format="json",
        )
        self.assertEqual(restrict_res.status_code, status.HTTP_200_OK)

        self.client.force_authenticate(user=self.staff_user)
        restricted_dash = self.client.get("/api/users/external-dashboards/agenda-seated-dashboard/")
        self.assertEqual(restricted_dash.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(restricted_dash.data["block_reason"], "Shift ended")

    def test_dashboard_isolation_and_unrestricted_main_librarian_works(self):
        self.client.force_authenticate(user=self.admin)
        d1 = self.client.post(
            "/api/users/external-dashboards/",
            {
                "name": "External One",
                "modules": ["custom_tasks", "team_management"],
                "manager_id": str(self.other_staff.id),
            },
            format="json",
        )
        self.assertEqual(d1.status_code, status.HTTP_201_CREATED)

        d2 = self.client.post(
            "/api/users/external-dashboards/",
            {
                "name": "External Two",
                "modules": ["agenda_management"],
            },
            format="json",
        )
        self.assertEqual(d2.status_code, status.HTTP_201_CREATED)

        # Manager of External One cannot view or modify External Two
        self.client.force_authenticate(user=self.other_staff)
        res_d2 = self.client.get(f"/api/users/external-dashboards/{d2.data['slug']}/")
        self.assertEqual(res_d2.status_code, status.HTTP_403_FORBIDDEN)

        res_d2_role = self.client.post(
            f"/api/users/external-dashboards/{d2.data['slug']}/roles/",
            {"name": "HackRole"},
            format="json",
        )
        self.assertEqual(res_d2_role.status_code, status.HTTP_403_FORBIDDEN)

        # Unrestricted main librarian retains full library module access
        self.client.force_authenticate(user=self.main_librarian)
        perms = self.client.get("/api/users/my-librarian-permissions/")
        self.assertEqual(perms.status_code, status.HTTP_200_OK)
        self.assertFalse(perms.data["has_external_dashboard"])
        self.assertFalse(perms.data["restrict_main_librarian"])

        report_res = self.client.get("/api/borrowing/reports/?type=borrowed")
        self.assertEqual(report_res.status_code, status.HTTP_200_OK)
