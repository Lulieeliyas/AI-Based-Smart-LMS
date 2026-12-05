from django.urls import path, include
from .payment_views import ChapaFineWebhookView
from rest_framework.routers import DefaultRouter
from . import views

from .views import (
    FineReportListCreateView,
    FineReportReviewView,
    FineExtensionRequestListCreateView,
    FineExtensionRequestReviewView,
    FineCreateView,
    FineWaiveView,
    FineManualPaymentView,
)

from .payment_views import (
    FinePaymentInitializeView,
    FinePaymentVerifyView,
    FinePaymentHistoryView,
    FineListView,
    FineReceiptUploadView,
    FineReceiptReviewView,
)

# ✅ 1. Initialize the router and register the viewset
router = DefaultRouter()
router.register(
    r'admin/payment-methods', 
    views.PaymentMethodAdminViewSet, 
    basename='admin-payment-methods'
)

urlpatterns = [
    # Fine reports
    path("reports/", FineReportListCreateView.as_view(), name="fine-report-list-create"),
    path("reports/<int:pk>/review/", FineReportReviewView.as_view(), name="fine-report-review"),
    
    # Payment methods (Public list for users, Router for admin CRUD)
    path('payment-methods/', views.PaymentMethodListAPIView.as_view(), name='payment-methods-list'),
    path('', include(router.urls)), # ✅ 2. THIS line makes the admin routes work!

    # Chapa payments
    path("payments/initialize/", FinePaymentInitializeView.as_view(), name="fine-payment-initialize"),
    path("payments/verify/", FinePaymentVerifyView.as_view(), name="fine-payment-verify"),
    path("payments/history/", FinePaymentHistoryView.as_view(), name="fine-payment-history"),
    path("payments/upload-receipt/", FineReceiptUploadView.as_view(), name="fine-payment-upload-receipt"),
    path("payments/<int:pk>/review-receipt/", FineReceiptReviewView.as_view(), name="fine-payment-review-receipt"),

    # Fines
    path("", FineListView.as_view(), name="fine-list"),
    path("create/", FineCreateView.as_view(), name="fine-create"),
    path("<int:pk>/waive/", FineWaiveView.as_view(), name="fine-waive"),
    path("<int:pk>/record-payment/", FineManualPaymentView.as_view(), name="fine-record-payment"),

    # Webhook
    path("payments/webhook/", ChapaFineWebhookView.as_view(), name="chapa-fine-webhook"),

    # Fine payment extensions
    path("extensions/", FineExtensionRequestListCreateView.as_view(), name="fine-extension-list-create"),
    path("extensions/<int:pk>/review/", FineExtensionRequestReviewView.as_view(), name="fine-extension-review"),
]
