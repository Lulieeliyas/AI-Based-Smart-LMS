from django.urls import path
from rest_framework.routers import DefaultRouter
from .views import BorrowViewSet
from .reports_views import LibrarianReportsView

router = DefaultRouter()
router.register("borrows", BorrowViewSet, basename="borrow")

urlpatterns = [
    path("reports/", LibrarianReportsView.as_view(), name="librarian-reports"),
] + router.urls
