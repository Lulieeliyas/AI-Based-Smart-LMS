
from django.test import TestCase
from apps.books.models import Book, Category, Rating
from apps.users.models import User


class CategoryModelTests(TestCase):

    def test_category_creation(self):
        category = Category.objects.create(name="Computer Science")
        self.assertEqual(category.name, "Computer Science")

    def test_category_string_representation(self):
        category = Category.objects.create(name="Programming")
        self.assertEqual(str(category), "Programming")


class BookModelTests(TestCase):

    def setUp(self):
        self.category = Category.objects.create(name="Technology")

    def test_book_creation(self):
        book = Book.objects.create(
            title="Python Programming",
            author="John Smith",
            isbn="9781234567890",
            category=self.category,
        )
        self.assertEqual(book.title, "Python Programming")
        self.assertEqual(book.author, "John Smith")
        self.assertEqual(book.category, self.category)

    def test_book_string_representation(self):
        book = Book.objects.create(
            title="Database Systems",
            author="Jane Smith",
        )
        self.assertEqual(str(book), "Database Systems")

    def test_available_copies_initialized_from_total_copies(self):
        book = Book.objects.create(
            title="Software Engineering",
            author="John Smith",
            total_copies=5,
        )
        self.assertEqual(book.available_copies, 5)

    def test_explicit_available_copies_are_preserved(self):
        book = Book.objects.create(
            title="Computer Networks",
            author="Jane Smith",
            total_copies=5,
            available_copies=3,
        )
        self.assertEqual(book.available_copies, 3)

    def test_book_availability_property(self):
        book = Book.objects.create(
            title="Operating Systems",
            author="John Smith",
            total_copies=2,
            available_copies=1,
        )
        self.assertTrue(book.is_available)

        book.available_copies = 0
        self.assertFalse(book.is_available)

    def test_public_and_private_properties(self):
        public_book = Book.objects.create(
            title="Public Book",
            author="Author A",
            access_type=Book.AccessType.PUBLIC,
        )
        private_book = Book.objects.create(
            title="Private Book",
            author="Author B",
            access_type=Book.AccessType.PRIVATE,
        )

        self.assertTrue(public_book.is_public)
        self.assertFalse(public_book.is_private)

        self.assertTrue(private_book.is_private)
        self.assertFalse(private_book.is_public)


class RatingModelTests(TestCase):

    def setUp(self):
        self.user = User.objects.create_user(
            username="bookreviewer",
            email="reviewer@example.com",
            password="TestPass!2026",
        )
        self.book = Book.objects.create(
            title="Clean Code",
            author="Robert Martin",
        )

    def test_rating_creation(self):
        rating = Rating.objects.create(
            user=self.user,
            book=self.book,
            score=5,
            review="Excellent book.",
        )

        self.assertEqual(rating.user, self.user)
        self.assertEqual(rating.book, self.book)
        self.assertEqual(rating.score, 5)
        self.assertEqual(rating.review, "Excellent book.")

    def test_rating_string_representation(self):
        rating = Rating.objects.create(
            user=self.user,
            book=self.book,
            score=4,
        )
        self.assertEqual(
            str(rating),
            f"{self.user} -> {self.book} (4)",
        )
