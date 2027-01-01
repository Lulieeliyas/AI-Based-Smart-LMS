from django.contrib import admin
from django.urls import path, include, re_path
from django.conf import settings
from django.conf.urls.static import static
from django.db.models import Q
from django.http import FileResponse, Http404, HttpResponseForbidden
from django.views.static import serve as django_static_serve
from rest_framework import permissions
from rest_framework_simplejwt.authentication import JWTAuthentication
from apps.users.views import SingleSessionTokenRefreshView
from drf_yasg.views import get_schema_view
from drf_yasg import openapi


def protected_book_media_serve(request, subpath):
    """
    Guard /media/books/... requests so private book PDFs cannot be accessed
    anonymously and download-restricted books cannot be fetched directly by
    unprivileged callers bypassing /api/books/books/<id>/read-pdf/.
    """
    rel_path = f"books/{subpath}".lstrip("/")
    if rel_path.startswith("books/pdfs/") or rel_path.startswith("books/watermarked/"):
        from apps.books.models import Book

        book = Book.objects.filter(
            Q(pdf_file=rel_path) | Q(watermarked_pdf=rel_path)
        ).first()
        if book:
            user = getattr(request, "user", None)
            if not user or not user.is_authenticated:
                try:
                    auth_res = JWTAuthentication().authenticate(request)
                    if auth_res:
                        user = auth_res[0]
                except Exception:
                    user = None

            is_guest = getattr(user, "role", None) == "guest"
            if book.is_private and (not user or not user.is_authenticated or is_guest):
                return HttpResponseForbidden("Authentication with a registered account is required to access private book files.")

            is_staff = bool(
                user and user.is_authenticated and getattr(user, "role", "") in ("librarian", "admin")
            )
            if not book.allow_download and not is_staff:
                return HttpResponseForbidden("Direct file download is restricted for this book.")

    return django_static_serve(request, rel_path, document_root=settings.MEDIA_ROOT)

schema_view = get_schema_view(
    openapi.Info(
        title="AI-Based Smart Library Management API",
        default_version='v1',
        description="API documentation for the AI-Based Smart Library Management and Recommendation System",
        terms_of_service="https://www.google.com/policies/terms/",
        contact=openapi.Contact(email="contact@library.com"),
        license=openapi.License(name="BSD License"),
    ),
    public=True,
    permission_classes=[permissions.AllowAny],
)

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/users/public/', include('apps.users.public_urls')),
    # API URLs
    path('api/users/', include('apps.users.urls')),
    path('api/users/token/refresh/', SingleSessionTokenRefreshView.as_view(), name='token_refresh'),
    path('api/books/', include('apps.books.urls')),
    path('api/borrowing/', include('apps.borrowing.urls')),
    path('api/recommendations/', include('apps.ai_recommendations.urls')),
    path('api/fines/', include('apps.fines.urls')),
    path('api/digital/', include('apps.digital_resources.urls')),
    path("api/digital-resources/", include("apps.digital_resources.urls")),
    path('api/reports/', include('apps.reports.urls')),
    path('api/notifications/', include('apps.notifications.urls')),
    path('api/admin/', include('apps.admin_panel.urls')),
    path('api/rbac/', include('apps.rbac.urls')),
    # Swagger/API Documentation
    path('swagger/', schema_view.with_ui('swagger', cache_timeout=0), name='schema-swagger-ui'),
    path('redoc/', schema_view.with_ui('redoc', cache_timeout=0), name='schema-redoc'),
]

urlpatterns += [
    path('media/books/<path:subpath>', protected_book_media_serve, name='protected-book-media'),
    re_path(r'^media/(?P<path>.*)$', django_static_serve, {'document_root': settings.MEDIA_ROOT}),
]

if settings.DEBUG:
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)
