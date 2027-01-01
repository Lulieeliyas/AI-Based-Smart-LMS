
from unittest.mock import patch

from django.test import TestCase
from rest_framework.test import APIClient

from apps.books.models import Book, Category, Rating
from apps.users.models import User


class BookAPITests(TestCase):

    def setUp(self):
        self.client = APIClient()

        self.student = User.objects.create_user(
            username="student1",
            email="student1@example.com",
            password="TestPass!2026",
            role="student",
        )

        self.librarian = User.objects.create_user(
            username="librarian1",
            email="librarian1@example.com",
            password="TestPass!2026",
            role="librarian",
        )

        self.public_book = Book.objects.create(
            title="Python Programming",
            author="John Smith",
            access_type=Book.AccessType.PUBLIC,
        )

        self.private_book = Book.objects.create(
            title="Advanced Database Systems",
            author="Jane Smith",
            access_type=Book.AccessType.PRIVATE,
        )

    def test_anonymous_users_only_see_public_books(self):
        response = self.client.get("/api/books/books/")

        self.assertEqual(response.status_code, 200)

        books = (
            response.data["results"]
            if isinstance(response.data, dict)
            else response.data
        )

        book_ids = [book["id"] for book in books]

        self.assertIn(self.public_book.id, book_ids)
        self.assertNotIn(self.private_book.id, book_ids)

    def test_anonymous_user_cannot_view_private_book_details(self):
        response = self.client.get(
            f"/api/books/books/{self.private_book.id}/"
        )

        self.assertEqual(response.status_code, 403)

    def test_guest_user_only_sees_public_books_and_cannot_access_private_book(self):
        guest = User.objects.create_user(
            username="guest1",
            email="guest1@example.com",
            password="TestPass!2026",
            role="guest",
        )
        self.client.force_authenticate(user=guest)

        list_res = self.client.get("/api/books/books/")
        self.assertEqual(list_res.status_code, 200)
        books = list_res.data["results"] if isinstance(list_res.data, dict) else list_res.data
        book_ids = [book["id"] for book in books]
        self.assertIn(self.public_book.id, book_ids)
        self.assertNotIn(self.private_book.id, book_ids)

        detail_res = self.client.get(f"/api/books/books/{self.private_book.id}/")
        self.assertEqual(detail_res.status_code, 403)

    def test_student_can_view_books(self):
        self.client.force_authenticate(user=self.student)

        response = self.client.get("/api/books/books/")

        self.assertEqual(response.status_code, 200)

    def test_student_cannot_create_book(self):
        self.client.force_authenticate(user=self.student)

        response = self.client.post(
            "/api/books/books/",
            {
                "title": "New Test Book",
                "author": "Test Author",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    @patch("apps.books.views.NotificationService.notify_librarians_book_event")
    def test_librarian_can_create_book(self, mock_notification):
        self.client.force_authenticate(user=self.librarian)

        response = self.client.post(
            "/api/books/books/",
            {
                "title": "Software Testing",
                "author": "Robert Smith",
                "total_copies": 5,
                "available_copies": 5,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertTrue(
            Book.objects.filter(title="Software Testing").exists()
        )
        mock_notification.assert_called_once()

    def test_student_cannot_update_book(self):
        self.client.force_authenticate(user=self.student)

        response = self.client.patch(
            f"/api/books/books/{self.public_book.id}/",
            {"title": "Unauthorized Update"},
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    @patch("apps.books.views.NotificationService.notify_librarians_book_event")
    def test_librarian_can_update_book(self, mock_notification):
        self.client.force_authenticate(user=self.librarian)

        response = self.client.patch(
            f"/api/books/books/{self.public_book.id}/",
            {"title": "Updated Python Programming"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)

        self.public_book.refresh_from_db()
        self.assertEqual(
            self.public_book.title,
            "Updated Python Programming",
        )
        mock_notification.assert_called_once()

    def test_categories_are_publicly_accessible(self):
        Category.objects.create(name="Computer Science")

        response = self.client.get("/api/books/categories/")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(
            any(
                category["name"] == "Computer Science"
                for category in response.data
            )
        )

    def test_student_cannot_create_category(self):
        self.client.force_authenticate(user=self.student)

        response = self.client.post(
            "/api/books/categories/",
            {"name": "Unauthorized Category"},
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    def test_anonymous_user_can_view_book_reviews(self):
        response = self.client.get(
            f"/api/books/books/{self.public_book.id}/reviews/"
        )

        self.assertEqual(response.status_code, 200)

    def test_student_can_create_book_review(self):
        self.client.force_authenticate(user=self.student)

        response = self.client.post(
            f"/api/books/books/{self.public_book.id}/reviews/",
            {
                "score": 5,
                "review": "Excellent book.",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)

        rating = Rating.objects.get(
            book=self.public_book,
            user=self.student,
        )

        self.assertEqual(rating.score, 5)
        self.assertEqual(rating.review, "Excellent book.")

    def test_book_search_filters_by_title(self):
        self.client.force_authenticate(user=self.student)
        response = self.client.get(
            "/api/books/books/search/?q=Python"
        )

        self.assertEqual(response.status_code, 200)

        books = (
            response.data["results"]
            if isinstance(response.data, dict) and "results" in response.data
            else response.data
        )
        self.assertIsInstance(books, list, msg=str(response.data))

        titles = [book["title"] for book in books]

        self.assertEqual(titles, ["Python Programming"])

    def test_book_search_filters_by_author(self):
        self.client.force_authenticate(user=self.student)

        response = self.client.get(
            "/api/books/books/search/?author=Jane"
        )

        self.assertEqual(response.status_code, 200)

        books = (
            response.data["results"]
            if isinstance(response.data, dict) and "results" in response.data
            else response.data
        )
        self.assertIsInstance(books, list, msg=str(response.data))

        titles = [book["title"] for book in books]

        self.assertEqual(titles, ["Advanced Database Systems"])
