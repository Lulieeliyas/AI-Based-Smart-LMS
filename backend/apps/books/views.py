import logging
from pathlib import Path
from rest_framework import generics, filters, viewsets, status
from rest_framework.decorators import action
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.exceptions import ValidationError, PermissionDenied
from rest_framework.views import APIView
from django_filters.rest_framework import DjangoFilterBackend
from django.core.files.storage import default_storage
from django.db import models
from django.db.models import Count
from django.http import FileResponse, Http404

from .models import Book, Category, Rating, LibrarySection, LibraryShelf
from .serializers import (
    BookSerializer, BookListSerializer, CategorySerializer,
    RatingSerializer, LibrarySectionSerializer, LibraryShelfSerializer,
)
from .services.shelving import (
    suggest_shelf_for_category,
    seed_standard_shelving,
)
from .services.watermark import process_book_pdf_watermark
from apps.users.permissions import (
    require_module_permission,
    user_has_module_access,
)
from apps.notifications.services import NotificationService

IsBookModuleUser = require_module_permission("book_management")
IsShelvingModuleUser = require_module_permission("shelving")

logger = logging.getLogger(__name__)


class BookPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = 'page_size'
    max_page_size = 1000


class LibrarySectionViewSet(viewsets.ModelViewSet):
    queryset = LibrarySection.objects.all().order_by('name')
    serializer_class = LibrarySectionSerializer

    def get_permissions(self):
        if self.request.method in ['POST', 'PUT', 'PATCH', 'DELETE']:
            return [IsAuthenticated(), IsShelvingModuleUser()]
        return [AllowAny()]


class LibraryShelfViewSet(viewsets.ModelViewSet):
    queryset = LibraryShelf.objects.all().select_related('section').prefetch_related('categories', 'books')
    serializer_class = LibraryShelfSerializer

    def get_permissions(self):
        if self.request.method in ['POST', 'PUT', 'PATCH', 'DELETE']:
            return [IsAuthenticated(), IsShelvingModuleUser()]
        return [AllowAny()]

    @action(detail=False, methods=['get'])
    def suggest(self, request):
        """
        Suggest the appropriate shelf for a given category.
        GET /api/books/shelves/suggest/?category_id=<id> or ?category_name=<name>
        """
        category_id = request.query_params.get('category_id')
        category_name = request.query_params.get('category_name')

        category = None
        if category_id:
            category = Category.objects.filter(id=category_id).first()
        elif category_name:
            category = Category.objects.filter(name__iexact=category_name.strip()).first()

        if not category:
            return Response(
                {'detail': 'Category not found or parameter missing.', 'suggested_shelf': None},
                status=status.HTTP_200_OK
            )

        suggested = suggest_shelf_for_category(category)
        if not suggested:
            return Response({
                'category_id': category.id,
                'category_name': category.name,
                'suggested_shelf': None,
            })

        return Response({
            'category_id': category.id,
            'category_name': category.name,
            'suggested_shelf': LibraryShelfSerializer(suggested).data,
            'section': {
                'id': suggested.section.id,
                'name': suggested.section.name,
                'code': suggested.section.code,
            }
        })

    @action(detail=False, methods=['post'], permission_classes=[IsAuthenticated, IsShelvingModuleUser])
    def seed_defaults(self, request):
        """
        Seed standard Section A (Programming) & Section B (Computer Science)
        shelving blueprint with clean category linkages.
        """
        result = seed_standard_shelving()
        return Response({
            'message': 'Standard shelving structure synchronized successfully.',
            **result,
        })

    @action(detail=False, methods=['get'], permission_classes=[AllowAny])
    def layout_stats(self, request):
        sections = LibrarySection.objects.annotate(
            shelf_count=Count('shelves', distinct=True),
            book_count=Count('shelves__books', distinct=True)
        ).values('id', 'name', 'code', 'shelf_count', 'book_count')

        return Response({
            'total_sections': LibrarySection.objects.count(),
            'total_shelves': LibraryShelf.objects.count(),
            'total_books_placed': Book.objects.filter(shelf__isnull=False).count(),
            'sections': sections,
        })


def _is_guest_or_anonymous(user):
    """Return True for unauthenticated visitors and guest accounts."""
    return (
        not user
        or not user.is_authenticated
        or getattr(user, "role", None) == "guest"
    )


class BookListCreateView(generics.ListCreateAPIView):
    """
    View to list and create books.
    - GET: List all books with filters and search
    - POST: Create a new book (Librarian/Admin only)
    """
    pagination_class = BookPagination

    def get_queryset(self):
        qs = Book.objects.all().select_related('category', 'shelf', 'shelf__section').prefetch_related('ratings', 'digital_resources')
        if _is_guest_or_anonymous(self.request.user):
            qs = qs.filter(access_type=Book.AccessType.PUBLIC)

        # Shelf & Section filtering
        shelf_id = self.request.query_params.get('shelf')
        if shelf_id:
            qs = qs.filter(shelf_id=shelf_id)

        section_id = self.request.query_params.get('section')
        if section_id:
            qs = qs.filter(shelf__section_id=section_id)

        category_id = self.request.query_params.get('category')
        if category_id:
            qs = qs.filter(category_id=category_id)

        access_type = self.request.query_params.get('access_type')
        if access_type:
            qs = qs.filter(access_type=access_type)

        has_pdf = self.request.query_params.get('has_pdf')
        if has_pdf is not None:
            if has_pdf.lower() in ('true', '1'):
                qs = qs.filter(
                    models.Q(pdf_file__isnull=False) | models.Q(watermarked_pdf__isnull=False)
                ).exclude(pdf_file='', watermarked_pdf='')
            elif has_pdf.lower() in ('false', '0'):
                qs = qs.filter(
                    models.Q(pdf_file='') | models.Q(pdf_file__isnull=True),
                    models.Q(watermarked_pdf='') | models.Q(watermarked_pdf__isnull=True),
                )

        return qs

    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['title', 'author', 'isbn', 'publisher', 'description']
    filterset_fields = ['category', 'author', 'access_type', 'shelf']
    ordering_fields = ['title', 'author', 'published_year', 'created_at']
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.request.method == 'POST':
            return [IsAuthenticated(), IsBookModuleUser()]
        return [AllowAny()]

    def get_serializer_class(self):
        return BookSerializer if self.request.method == 'POST' else BookListSerializer

    def perform_create(self, serializer):
        book = serializer.save()

        # Automatically watermark uploaded PDF book pages with official MAU seal
        if book.pdf_file:
            try:
                process_book_pdf_watermark(book, force=True)
            except Exception as exc:
                logger.error("Watermark processing failed on book create for %s: %s", book.pk, exc)

        try:
            NotificationService.notify_librarians_book_event(book=book, event='added')
            if getattr(book, 'available_copies', 0) > 0:
                NotificationService.notify_members_book_available(book=book, event='added')
        except Exception as exc:
            logger.warning("Notification error on book added: %s", exc)


class BookDetailView(generics.RetrieveUpdateDestroyAPIView):
    """
    View to retrieve, update, or delete a book.
    - GET: View book details (Public books open; private books require authentication)
    - PUT/PATCH: Update book (Librarian/Admin only)
    - DELETE: Delete book (Librarian/Admin only)
    """
    def get_queryset(self):
        return Book.objects.all().select_related('category', 'shelf', 'shelf__section')

    serializer_class = BookSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.request.method in ['PUT', 'PATCH', 'DELETE']:
            return [IsAuthenticated(), IsBookModuleUser()]
        return [AllowAny()]

    def get_object(self):
        obj = super().get_object()
        if _is_guest_or_anonymous(self.request.user) and obj.is_private:
            raise PermissionDenied("Private books are restricted to registered members only. Please login with a member account.")
        return obj

    def perform_update(self, serializer):
        existing = self.get_object()
        old_pdf = getattr(existing, 'pdf_file', None)
        old_available = getattr(existing, 'available_copies', 0)
        book = serializer.save()

        # If PDF changed or was added, re-apply the MAU university seal watermark
        if book.pdf_file and (not old_pdf or old_pdf != book.pdf_file or not book.is_watermarked):
            try:
                process_book_pdf_watermark(book, force=True)
            except Exception as exc:
                logger.error("Watermark processing failed on book update for %s: %s", book.pk, exc)

        try:
            NotificationService.notify_librarians_book_event(book=book, event='updated')
            if old_available <= 0 and getattr(book, 'available_copies', 0) > 0:
                NotificationService.notify_members_book_available(book=book, event='available')
        except Exception as exc:
            logger.warning("Notification error on book updated: %s", exc)

    def perform_destroy(self, instance):
        try:
            NotificationService.notify_librarians_book_event(book=instance, event='deleted')
        except Exception as exc:
            logger.warning("Notification error on book deleted: %s", exc)
        instance.delete()


class BookWatermarkView(generics.GenericAPIView):
    """Trigger or re-process the MAU university seal on every page of a book PDF."""
    permission_classes = [IsAuthenticated, IsBookModuleUser]

    def post(self, request, pk=None):
        book = generics.get_object_or_404(Book, pk=pk)
        if not book.pdf_file:
            return Response(
                {'detail': 'This book has no attached PDF file to watermark.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        success = process_book_pdf_watermark(book, force=True)
        book.refresh_from_db()
        return Response({
            'success': success,
            'is_watermarked': book.is_watermarked,
            'pdf_page_count': book.pdf_page_count,
            'watermarked_pdf_url': request.build_absolute_uri(book.watermarked_pdf.url) if book.watermarked_pdf else None,
            'watermarked_at': book.watermarked_at,
        })


class BookSearchView(generics.ListAPIView):
    serializer_class = BookListSerializer
    permission_classes = [AllowAny]
    pagination_class = BookPagination

    def get_queryset(self):
        query = (
            self.request.query_params.get('q', '')
            or self.request.query_params.get('search', '')
        ).strip()
        category = self.request.query_params.get('category', '').strip()
        author = self.request.query_params.get('author', '').strip()
        shelf = self.request.query_params.get('shelf', '').strip()
        section = self.request.query_params.get('section', '').strip()
        access_type = self.request.query_params.get('access_type', '').strip()

        qs = Book.objects.all().select_related('category', 'shelf', 'shelf__section')
        if _is_guest_or_anonymous(self.request.user):
            qs = qs.filter(access_type=Book.AccessType.PUBLIC)

        if access_type:
            qs = qs.filter(access_type=access_type)

        if query:
            qs = qs.filter(
                models.Q(title__icontains=query) |
                models.Q(author__icontains=query) |
                models.Q(isbn__icontains=query) |
                models.Q(publisher__icontains=query)
            )

        if category:
            qs = qs.filter(category__name__icontains=category)
        if author:
            qs = qs.filter(author__icontains=author)
        if shelf:
            qs = qs.filter(shelf_id=shelf)
        if section:
            qs = qs.filter(shelf__section_id=section)

        return qs.distinct()


class BookPdfStreamView(APIView):
    """
    Protected PDF streaming endpoint for the online reader.
    - Public books: accessible to all visitors without login.
    - Private books: strictly requires authentication.
    - Enforces librarian's `allow_download` restriction when `?download=1` is requested.
    - Guarantees the MAU-watermarked PDF is served.
    """
    permission_classes = [AllowAny]

    def get(self, request, pk=None):
        book = generics.get_object_or_404(Book, pk=pk)

        if book.is_private and _is_guest_or_anonymous(request.user):
            raise PermissionDenied(
                "Private books are restricted to registered members only. Please login with a member account."
            )

        download_requested = (
            request.query_params.get('download', '').lower() in ('1', 'true', 'yes')
        )
        is_staff = bool(
            request.user
            and request.user.is_authenticated
            and getattr(request.user, 'role', '') in ('librarian', 'admin')
        )
        if download_requested and not book.allow_download and not is_staff:
            return Response(
                {'detail': 'Downloading this book has been restricted by the librarian.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Ensure watermarked PDF is generated (or refreshed if a newer seal was uploaded)
        if book.pdf_file and default_storage.exists(book.pdf_file.name):
            from .models import UniversitySeal
            active_seal = UniversitySeal.objects.filter(is_active=True).order_by("-created_at").first()
            seal_updated = bool(
                active_seal and (not book.watermarked_at or active_seal.created_at > book.watermarked_at)
            )
            needs_wm = (
                not book.is_watermarked
                or not book.watermarked_pdf
                or not default_storage.exists(book.watermarked_pdf.name)
                or seal_updated
            )
            if needs_wm:
                try:
                    process_book_pdf_watermark(book, force=True)
                    book.refresh_from_db()
                except Exception as exc:
                    logger.error("On-demand watermark failed for book %s: %s", book.pk, exc)

        target_file = None
        if book.watermarked_pdf and default_storage.exists(book.watermarked_pdf.name):
            target_file = book.watermarked_pdf
        elif book.pdf_file and default_storage.exists(book.pdf_file.name):
            target_file = book.pdf_file
        else:
            dr = book.digital_resources.filter(
                resource_type__in=['ebook', 'pdf']
            ).first()
            if dr and dr.file and default_storage.exists(dr.file.name):
                target_file = dr.file

        if not target_file:
            raise Http404("No PDF file is attached to this book.")

        filename = Path(target_file.name).name
        disposition = 'attachment' if download_requested else 'inline'
        response = FileResponse(
            target_file.open('rb'),
            content_type='application/pdf',
        )
        response['Content-Disposition'] = f'{disposition}; filename="{filename}"'
        response['X-Content-Type-Options'] = 'nosniff'
        if book.is_private or not book.allow_download:
            response['Cache-Control'] = 'private, no-store'
        return response



class CategoryListCreateView(generics.ListCreateAPIView):
    queryset = Category.objects.all().select_related('shelf', 'shelf__section').order_by('name')
    serializer_class = CategorySerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    pagination_class = None

    def get_permissions(self):
        if self.request.method == 'POST':
            return [IsAuthenticated(), IsBookModuleUser()]
        return [AllowAny()]


class CategoryDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = Category.objects.all().select_related('shelf', 'shelf__section')
    serializer_class = CategorySerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.request.method in ['PUT', 'PATCH', 'DELETE']:
            return [IsAuthenticated(), IsBookModuleUser()]
        return [AllowAny()]


class BookReviewListCreateView(generics.ListCreateAPIView):
    serializer_class = RatingSerializer

    def get_queryset(self):
        book_id = self.kwargs["book_id"]
        if _is_guest_or_anonymous(self.request.user):
            book = Book.objects.filter(pk=book_id).first()
            if book and book.is_private:
                raise PermissionDenied("Private book reviews require registered member authentication.")
        return Rating.objects.filter(
            book_id=book_id
        ).select_related("user", "book").order_by("-created_at")

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated()]
        return [AllowAny()]

    def perform_create(self, serializer):
        book_id = self.kwargs["book_id"]
        if not Book.objects.filter(pk=book_id).exists():
            raise ValidationError({"detail": "Book not found."})
        serializer.save(user=self.request.user, book_id=book_id)


def _serialize_seal(seal, request=None):
    image_url = None
    if seal.image:
        try:
            url = seal.image.url
            image_url = request.build_absolute_uri(url) if request else url
        except Exception:
            image_url = None
    uploaded_by_name = None
    if seal.uploaded_by:
        full_name = f"{seal.uploaded_by.first_name} {seal.uploaded_by.last_name}".strip()
        uploaded_by_name = full_name or seal.uploaded_by.username
    return {
        "id": seal.id,
        "name": seal.name,
        "short_label": seal.short_label,
        "image_url": image_url,
        "is_active": seal.is_active,
        "notes": seal.notes,
        "uploaded_by": seal.uploaded_by_id,
        "uploaded_by_name": uploaded_by_name,
        "uploaded_by_username": seal.uploaded_by.username if seal.uploaded_by else None,
        "created_at": seal.created_at.isoformat() if seal.created_at else None,
    }


class ActiveSealView(APIView):
    """Public endpoint returning the currently active university seal."""
    permission_classes = [AllowAny]

    def get(self, request):
        from .models import UniversitySeal
        seal = UniversitySeal.objects.filter(is_active=True).order_by("-created_at").first()
        if seal:
            return Response(_serialize_seal(seal, request=request))
        return Response({
            "id": None,
            "name": "Mekdela Amba University",
            "short_label": "MAU",
            "image_url": None,
            "is_active": True,
            "notes": "Default system seal",
            "uploaded_by": None,
            "uploaded_by_name": "System Default",
            "uploaded_by_username": None,
            "created_at": None,
        })


class UploadSealView(APIView):
    """Allow only Librarians and Administrators with seal_management permission to update the university seal."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not user_has_module_access(request.user, "seal_management"):
            return Response(
                {"detail": "Only authorized Librarians and Administrators can update the university seal."},
                status=status.HTTP_403_FORBIDDEN,
            )

        image = request.FILES.get("image")
        if not image:
            return Response(
                {"detail": "Please upload a seal image file (PNG, JPG, or WEBP)."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        name = (request.data.get("name") or "Mekdela Amba University").strip()
        short_label = (request.data.get("short_label") or "MAU").strip()[:32]
        notes = (request.data.get("notes") or "").strip()[:255]

        from .models import UniversitySeal
        from .services.watermark import clear_seal_cache

        UniversitySeal.objects.filter(is_active=True).update(is_active=False)
        new_seal = UniversitySeal.objects.create(
            name=name,
            short_label=short_label,
            image=image,
            is_active=True,
            notes=notes,
            uploaded_by=request.user,
        )
        clear_seal_cache()

        return Response(_serialize_seal(new_seal, request=request), status=status.HTTP_201_CREATED)


class SealHistoryView(APIView):
    """Return the audit history of all university seal changes (Librarian/Admin only)."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not user_has_module_access(request.user, "seal_management"):
            return Response(
                {"detail": "Only authorized Librarians and Administrators can view seal change history."},
                status=status.HTTP_403_FORBIDDEN,
            )

        from .models import UniversitySeal
        seals = UniversitySeal.objects.select_related("uploaded_by").order_by("-created_at")
        return Response([_serialize_seal(s, request=request) for s in seals])
