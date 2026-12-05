import io
from django.test import TestCase
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient
from rest_framework import status
from reportlab.pdfgen import canvas
from pypdf import PdfReader

from apps.books.models import Book, Category, LibrarySection, LibraryShelf
from apps.books.services.shelving import (
    suggest_shelf_for_category,
    resolve_shelf_for_book,
    seed_standard_shelving,
)
from apps.books.services.watermark import (
    apply_mau_seal_to_pdf,
    process_book_pdf_watermark,
)
from apps.borrowing.services import issue_book

User = get_user_model()


def create_test_pdf(num_pages=3):
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(612, 792))
    for i in range(1, num_pages + 1):
        c.drawString(100, 700, f"Page {i} of University Academic Text")
        c.showPage()
    c.save()
    return buf.getvalue()


class BookEnhancementsTestCase(TestCase):
    def setUp(self):
        self.client = APIClient()

        # Users
        self.librarian = User.objects.create_user(
            username="testlibrarian",
            email="librarian@mau.edu.et",
            password="Password123!",
            role="librarian",
            is_email_verified=True,
        )
        self.student = User.objects.create_user(
            username="teststudent",
            email="student@mau.edu.et",
            password="Password123!",
            role="student",
            is_email_verified=True,
        )

        # Standard Sections and Shelves
        self.section_a = LibrarySection.objects.create(
            name="Section A – Programming",
            code="Section A",
            description="Software Engineering & Programming",
        )
        self.shelf_1 = LibraryShelf.objects.create(
            section=self.section_a,
            shelf_number="Shelf 1",
            label="Programming Books",
        )
        self.shelf_2 = LibraryShelf.objects.create(
            section=self.section_a,
            shelf_number="Shelf 2",
            label="Database Management",
        )

        # Categories
        self.cat_python = Category.objects.create(
            name="Python Programming",
            shelf=self.shelf_1,
        )
        self.cat_db = Category.objects.create(
            name="MySQL",
            shelf=self.shelf_2,
        )

        # Books
        self.public_book = Book.objects.create(
            title="Introduction to Python Programming",
            author="Guido van Rossum",
            isbn="978-0111111111",
            category=self.cat_python,
            shelf=self.shelf_1,
            access_type=Book.AccessType.PUBLIC,
            total_copies=5,
            available_copies=5,
        )
        self.private_book = Book.objects.create(
            title="Advanced Database Architecture",
            author="C.J. Date",
            isbn="978-0222222222",
            category=self.cat_db,
            shelf=self.shelf_2,
            access_type=Book.AccessType.PRIVATE,
            total_copies=3,
            available_copies=3,
        )

    def test_public_book_accessible_by_anonymous_users(self):
        # Anonymous client can access public book detail
        response = self.client.get(f"/api/books/books/{self.public_book.id}/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["access_type"], "public")

        # Anonymous client can access public book in public catalog
        res_public = self.client.get("/api/users/public/books/")
        self.assertEqual(res_public.status_code, status.HTTP_200_OK)
        results = res_public.data.get("results", res_public.data)
        ids = [b["id"] for b in results]
        self.assertIn(self.public_book.id, ids)

    def test_private_book_restricted_from_anonymous_users(self):
        # Anonymous client accessing private book detail receives 403 Forbidden
        response = self.client.get(f"/api/books/books/{self.private_book.id}/")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        # Anonymous client in public list MUST NOT see private book
        res_public = self.client.get("/api/users/public/books/")
        self.assertEqual(res_public.status_code, status.HTTP_200_OK)
        results = res_public.data.get("results", res_public.data)
        ids = [b["id"] for b in results]
        self.assertNotIn(self.private_book.id, ids)

    def test_authenticated_user_can_access_private_book(self):
        self.client.force_authenticate(user=self.student)
        response = self.client.get(f"/api/books/books/{self.private_book.id}/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["title"], "Advanced Database Architecture")

    def test_public_book_cannot_be_borrowed(self):
        # Attempting to borrow a public open-access book must raise ValueError
        with self.assertRaises(ValueError) as ctx:
            issue_book(self.student, self.public_book.id)
        self.assertIn("cannot be borrowed", str(ctx.exception).lower())

    def test_private_book_can_be_borrowed_by_authorized_member(self):
        record = issue_book(self.student, self.private_book.id)
        self.assertEqual(record.book.id, self.private_book.id)
        self.assertEqual(record.user.id, self.student.id)

    def test_auto_shelf_assignment_from_category(self):
        # Creating a book without shelf should automatically assign category's shelf
        book = Book.objects.create(
            title="Clean Python Code",
            author="Robert Martin",
            isbn="978-0333333333",
            category=self.cat_python,
            shelf=None,
        )
        self.assertEqual(book.shelf, self.shelf_1)
        self.assertEqual(book.shelf.section, self.section_a)

    def test_shelf_suggestion_service(self):
        suggested = suggest_shelf_for_category(self.cat_db)
        self.assertEqual(suggested, self.shelf_2)

    def test_shelf_filtering_api(self):
        response = self.client.get(f"/api/books/books/?shelf={self.shelf_1.id}")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        results = response.data.get("results", response.data)
        book_ids = [b["id"] for b in results]
        self.assertIn(self.public_book.id, book_ids)

    def test_seed_standard_shelving(self):
        result = seed_standard_shelving()
        self.assertGreaterEqual(result["total_sections"], 2)
        self.assertGreaterEqual(result["total_shelves"], 5)

        # Verify Section B exists
        sec_b = LibrarySection.objects.filter(code="Section B").first()
        self.assertIsNotNone(sec_b)
        ai_shelf = LibraryShelf.objects.filter(section=sec_b, label__icontains="Artificial Intelligence").first()
        self.assertIsNotNone(ai_shelf)

    def test_multi_page_pdf_watermarking(self):
        raw_pdf = create_test_pdf(num_pages=4)
        sealed_pdf, page_count, was_stamped = apply_mau_seal_to_pdf(raw_pdf)

        self.assertEqual(page_count, 4)
        self.assertTrue(was_stamped)

        # Verify metadata
        reader = PdfReader(io.BytesIO(sealed_pdf))
        self.assertEqual(len(reader.pages), 4)
        self.assertEqual(reader.metadata.get("/MAUSealApplied"), "true")
        self.assertEqual(reader.metadata.get("/MAUInstitution"), "Mekdela Amba University")

        # Test idempotency (no duplicate stamp)
        re_sealed, count2, newly2 = apply_mau_seal_to_pdf(sealed_pdf)
        self.assertFalse(newly2)
        self.assertEqual(count2, 4)

    def test_book_pdf_upload_automatic_watermark_integration(self):
        raw_pdf = create_test_pdf(num_pages=3)
        uploaded = SimpleUploadedFile("sample_coursebook.pdf", raw_pdf, content_type="application/pdf")

        book = Book.objects.create(
            title="Digital Signal Processing",
            author="Alan Oppenheim",
            isbn="978-0444444444",
            access_type=Book.AccessType.PUBLIC,
            pdf_file=uploaded,
        )

        success = process_book_pdf_watermark(book, force=True)
        self.assertTrue(success)
        book.refresh_from_db()

        self.assertTrue(book.is_watermarked)
        self.assertEqual(book.pdf_page_count, 3)
        self.assertTrue(bool(book.watermarked_pdf))

        # Check API serializer output
        response = self.client.get(f"/api/books/books/{book.id}/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["is_watermarked"])
        self.assertEqual(response.data["pdf_page_count"], 3)
        self.assertIn("_mau_sealed.pdf", response.data["pdf_url"])
        self.assertIn(f"/api/books/books/{book.id}/read-pdf/", response.data["reader_pdf_url"])

    def test_protected_pdf_stream_permissions_and_download_restriction(self):
        raw_pdf = create_test_pdf(num_pages=2)
        pub_file = SimpleUploadedFile("open_access.pdf", raw_pdf, content_type="application/pdf")
        priv_file = SimpleUploadedFile("private_text.pdf", raw_pdf, content_type="application/pdf")

        pub_restricted = Book.objects.create(
            title="Public Restricted Download",
            author="Author A",
            isbn="978-0555555551",
            access_type=Book.AccessType.PUBLIC,
            allow_download=False,
            pdf_file=pub_file,
        )
        priv_book = Book.objects.create(
            title="Private Courseware",
            author="Author B",
            isbn="978-0555555552",
            access_type=Book.AccessType.PRIVATE,
            allow_download=True,
            pdf_file=priv_file,
        )

        # Anonymous can stream public book inline
        res_pub = self.client.get(f"/api/books/books/{pub_restricted.id}/read-pdf/")
        self.assertEqual(res_pub.status_code, status.HTTP_200_OK)
        self.assertEqual(res_pub["Content-Type"], "application/pdf")

        # Anonymous CANNOT download when allow_download=False
        res_pub_dl = self.client.get(f"/api/books/books/{pub_restricted.id}/read-pdf/?download=1")
        self.assertEqual(res_pub_dl.status_code, status.HTTP_403_FORBIDDEN)

        # Anonymous CANNOT stream private book PDF
        res_priv_anon = self.client.get(f"/api/books/books/{priv_book.id}/read-pdf/")
        self.assertIn(res_priv_anon.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))

        # Authenticated student CAN stream private book PDF
        self.client.force_authenticate(user=self.student)
        res_priv_auth = self.client.get(f"/api/books/books/{priv_book.id}/read-pdf/")
        self.assertEqual(res_priv_auth.status_code, status.HTTP_200_OK)
        self.assertEqual(res_priv_auth["Content-Type"], "application/pdf")

        # Verify streamed PDF is MAU-watermarked on every page
        pdf_bytes = b"".join(res_priv_auth.streaming_content)
        reader = PdfReader(io.BytesIO(pdf_bytes))
        self.assertEqual(len(reader.pages), 2)
        self.assertEqual(reader.metadata.get("/MAUSealApplied"), "true")

    def test_category_shelf_assignment_and_invalid_pdf_validation(self):
        self.client.force_authenticate(user=self.librarian)

        # Update category shelf assignment via PATCH
        new_cat = Category.objects.create(name="Web Frameworks")
        res_patch = self.client.patch(
            f"/api/books/categories/{new_cat.id}/",
            {"shelf": self.shelf_1.id},
            format="json",
        )
        self.assertEqual(res_patch.status_code, status.HTTP_200_OK)
        self.assertEqual(res_patch.data["shelf"], self.shelf_1.id)

        # Reject invalid non-PDF upload on book creation
        bad_file = SimpleUploadedFile("fake.pdf", b"not a pdf", content_type="application/pdf")
        res_bad = self.client.post(
            "/api/books/books/",
            {
                "title": "Invalid Upload",
                "author": "Tester",
                "isbn": "978-0999999991",
                "category": new_cat.id,
                "access_type": "public",
                "pdf_file": bad_file,
            },
            format="multipart",
        )
        self.assertEqual(res_bad.status_code, status.HTTP_400_BAD_REQUEST)
