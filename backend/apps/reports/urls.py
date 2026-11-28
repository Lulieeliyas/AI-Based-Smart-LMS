from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    ReportListView, ReportDetailView, ReportStatisticsView,
    ReportScheduleViewSet
)
from .submission_views import (
    ReportSubmissionListCreateView,
    ReportSubmissionDetailView,
    LibrarianReviewSubmissionView,
    LibrarianExportSubmissionView,
    LibrarianForwardSubmissionView,
    ForwardedReportsListView,
    AdminReceiveSubmissionView,
    ReportSubmissionFileView,
)

router = DefaultRouter()
router.register(r'schedules', ReportScheduleViewSet, basename='report-schedule')

urlpatterns = [
    path('submissions/', ReportSubmissionListCreateView.as_view(), name='report-submission-list'),
    path(
        'submissions/<int:pk>/',
        ReportSubmissionDetailView.as_view(),
        name='report-submission-detail'),
    path('submissions/<int:pk>/review/',
         LibrarianReviewSubmissionView.as_view(),
         name='report-submission-review'),
    path('submissions/<int:pk>/export/',
         LibrarianExportSubmissionView.as_view(),
         name='report-submission-export'),
    path('submissions/<int:pk>/forward/',
         LibrarianForwardSubmissionView.as_view(),
         name='report-submission-forward'),
    path('forwarded/', ForwardedReportsListView.as_view(), name='forwarded-report-list'),
    path('forwarded/<int:pk>/receive/',
         AdminReceiveSubmissionView.as_view(),
         name='forwarded-report-receive'),
    path(
        'submissions/<int:pk>/files/<str:file_type>/',
        ReportSubmissionFileView.as_view(),
        name='report-submission-file'),
    path('reports/', ReportListView.as_view(), name='report-list'),
    path('reports/<int:id>/', ReportDetailView.as_view(), name='report-detail'),
    path('reports/statistics/', ReportStatisticsView.as_view(), name='report-statistics'),
    path('', include(router.urls)),
]
