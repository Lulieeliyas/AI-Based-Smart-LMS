from rest_framework import generics, filters, status
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated, IsAdminUser, AllowAny,IsAuthenticatedOrReadOnly
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from django_filters.rest_framework import DjangoFilterBackend
from django.db import models
from .models import Book, Category, Rating
from .serializers import (
    BookSerializer,
    BookListSerializer,
    CategorySerializer,
    RatingSerializer,
)
from apps.users.permissions import IsLibrarianUser
from rest_framework.exceptions import ValidationError
from apps.notifications.services import NotificationService

class BookListCreateView(generics.ListCreateAPIView):
    """
    View to list and create books.
    - GET: List all books with filters and search
    - POST: Create a new book (Librarian/Admin only)
    """
    # Base queryset includes all books; we'll filter in get_queryset based on authentication
    def get_queryset(self):
        qs = Book.objects.all()
        if self.request.user.is_anonymous:
            qs = qs.filter(access_type=Book.AccessType.PUBLIC)
        return qs
    permission_classes = [IsAuthenticated]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['title', 'author', 'isbn', 'publisher', 'description']
    filterset_fields = ['category', 'author', 'access_type']
    ordering_fields = ['title', 'author', 'published_year', 'created_at']

    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.request.method == 'POST':
            return [IsAuthenticated(), IsLibrarianUser()]
        return [IsAuthenticatedOrReadOnly()]

    def get_serializer_class(self):
        return BookSerializer if self.request.method == 'POST' else BookListSerializer

    def perform_create(self, serializer):
        book = serializer.save()
        try:
            NotificationService.notify_librarians_book_event(
                book=book,
                event='added',
            )
        except Exception as exc:
            import logging
            logging.getLogger(__name__).warning("Notification error on book added: %s", exc)


class BookDetailView(generics.RetrieveUpdateDestroyAPIView):
    """
    View to retrieve, update, or delete a book.
    - GET: View book details (Authenticated users)
    - PUT/PATCH: Update book (Librarian/Admin only)
    - DELETE: Delete book (Librarian/Admin only)
    """
    # Base queryset includes all books; we'll filter in get_queryset based on authentication
    def get_queryset(self):
        qs = Book.objects.all()
        if self.request.user.is_anonymous:
            qs = qs.filter(access_type=Book.AccessType.PUBLIC)
        return qs
    serializer_class = BookSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.request.method in ['PUT', 'PATCH', 'DELETE']:
            return [IsAuthenticated(), IsLibrarianUser()]
        return [IsAuthenticatedOrReadOnly()]

    def get_object(self):
        obj = super().get_object()
        if self.request.user.is_anonymous and obj.is_private:
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Private book cannot be accessed by anonymous users.")
        return obj

    def perform_update(self, serializer):
        book = serializer.save()
        try:
            NotificationService.notify_librarians_book_event(
                book=book,
                event='updated',
            )
        except Exception as exc:
            import logging
            logging.getLogger(__name__).warning("Notification error on book updated: %s", exc)

    def perform_destroy(self, instance):
        # Save the book details before deleting the database record.
        try:
            NotificationService.notify_librarians_book_event(
                book=instance,
                event='deleted',
            )
        except Exception as exc:
            import logging
            logging.getLogger(__name__).warning("Notification error on book deleted: %s", exc)

        instance.delete()


class BookSearchView(generics.ListAPIView):
    """
    View to search books by title, author, ISBN, or category.
    """
    serializer_class = BookListSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        query = self.request.query_params.get('q', '')
        category = self.request.query_params.get('category', '')
        author = self.request.query_params.get('author', '')

        # Base queryset includes all books; we'll filter in get_queryset based on authentication
    def get_queryset(self):
        qs = Book.objects.all()
        if self.request.user.is_anonymous:
            qs = qs.filter(access_type=Book.AccessType.PUBLIC)
        return qs

        if query:
            queryset = queryset.filter(
                models.Q(title__icontains=query) |
                models.Q(author__icontains=query) |
                models.Q(isbn__icontains=query) |
                models.Q(publisher__icontains=query)
            )
        if category:
            queryset = queryset.filter(category__name__icontains=category)
        if author:
            queryset = queryset.filter(author__icontains=author)

        return queryset.distinct()

class CategoryListCreateView(generics.ListCreateAPIView):
    """
    GET  /api/books/categories/ — list all categories (public)
    POST /api/books/categories/ — create a new category (librarian/admin only)
    """
    queryset = Category.objects.all().order_by('name')
    serializer_class = CategorySerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    pagination_class = None   # return plain array

    def get_permissions(self):
        if self.request.method == 'POST':
            return [IsAuthenticated(), IsLibrarianUser()]
        return [AllowAny()]

class BookReviewListCreateView(generics.ListCreateAPIView):
    serializer_class = RatingSerializer

    def get_queryset(self):
        return Rating.objects.filter(
            book_id=self.kwargs["book_id"]
        ).select_related("user", "book").order_by("-created_at")

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated()]
        return [AllowAny()]

    def perform_create(self, serializer):
        book_id = self.kwargs["book_id"]

        if not Book.objects.filter(pk=book_id).exists():
            raise ValidationError({"detail": "Book not found."})

        serializer.save(
            user=self.request.user,
            book_id=book_id,
        )
