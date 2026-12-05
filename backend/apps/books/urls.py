from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    BookListCreateView, BookDetailView, BookSearchView,
    CategoryListCreateView, CategoryDetailView, BookReviewListCreateView,
    LibrarySectionViewSet, LibraryShelfViewSet,
    BookWatermarkView, BookPdfStreamView,
    ActiveSealView, UploadSealView, SealHistoryView,
)

router = DefaultRouter()
router.register(r'sections', LibrarySectionViewSet, basename='section')
router.register(r'shelves', LibraryShelfViewSet, basename='shelf')

urlpatterns = [
    path("", include(router.urls)),
    path("books/", BookListCreateView.as_view(), name="book-list-create"),
    path("books/<int:pk>/", BookDetailView.as_view(), name="book-detail"),
    path("books/<int:pk>/watermark/", BookWatermarkView.as_view(), name="book-watermark"),
    path("books/<int:pk>/read-pdf/", BookPdfStreamView.as_view(), name="book-read-pdf"),
    path("books/search/", BookSearchView.as_view(), name="book-search"),
    path(
        "books/<int:book_id>/reviews/",
        BookReviewListCreateView.as_view(),
        name="book-reviews",
    ),
    path("categories/", CategoryListCreateView.as_view(), name="category-list-create"),
    path("categories/<int:pk>/", CategoryDetailView.as_view(), name="category-detail"),
    path("seal/active/", ActiveSealView.as_view(), name="seal-active"),
    path("seal/upload/", UploadSealView.as_view(), name="seal-upload"),
    path("seal/history/", SealHistoryView.as_view(), name="seal-history"),
]
