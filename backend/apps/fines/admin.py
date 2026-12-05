from django.contrib import admin
from django.utils import timezone

from .models import (
    Fine,
    FineReport,
    FinePayment,
    FineExtensionRequest,
    FineAdminReport,
    PaymentMethod,
)


# ---------------------------------------------------------------------------
# PaymentMethod  (admin-managed bank / wallet / gateway accounts)
# ---------------------------------------------------------------------------
@admin.register(PaymentMethod)
class PaymentMethodAdmin(admin.ModelAdmin):
    """
    Admins can create, update, and delete payment accounts.
    Regular users only read the active ones via the API.
    """

    list_display = (
        "name",
        "code",
        "account_number",
        "account_holder",
        "is_online_gateway",
        "is_active",
        "display_order",
    )
    list_filter = ("is_active", "is_online_gateway")
    search_fields = ("name", "code", "account_number", "account_holder")
    list_editable = ("is_active", "display_order")
    ordering = ("display_order", "name")

    fieldsets = (
        ("Identity", {"fields": ("name", "code")}),
        (
            "Account Details",
            {"fields": ("account_number", "account_holder", "instructions")},
        ),
        (
            "Behaviour",
            {"fields": ("is_online_gateway", "is_active", "display_order")},
        ),
    )

    # -- Permission helpers -------------------------------------------------
    def _is_admin(self, request):
        return (
            request.user.is_superuser
            or getattr(request.user, "role", None) == "admin"
        )

    def has_module_permission(self, request):
        return self._is_admin(request)

    def has_view_permission(self, request, obj=None):
        return self._is_admin(request)

    def has_add_permission(self, request):
        return self._is_admin(request)

    def has_change_permission(self, request, obj=None):
        return self._is_admin(request)

    def has_delete_permission(self, request, obj=None):
        return self._is_admin(request)


# ---------------------------------------------------------------------------
# Fine
# ---------------------------------------------------------------------------
@admin.register(Fine)
class FineAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "user",
        "reason",
        "amount",
        "paid_amount",
        "balance_display",
        "status",
        "payment_due_date",
        "is_overdue",
    )
    list_filter = ("status", "reason", "payment_due_date")
    search_fields = ("user__username", "user__email", "description")
    readonly_fields = ("created_at", "updated_at", "outstanding_balance")
    autocomplete_fields = ("user", "borrow_record", "overdue_borrow_record")

    @admin.display(description="Balance")
    def balance_display(self, obj):
        if obj is None:
            return "—"
        return f"{obj.outstanding_balance} ETB"

    @admin.display(description="Overdue?", boolean=True)
    def is_overdue(self, obj):
        if obj is None or not obj.payment_due_date:
            return False
        return (
            obj.payment_due_date < timezone.localdate()
            and obj.status not in (Fine.Status.PAID, Fine.Status.WAIVED)
        )


# ---------------------------------------------------------------------------
# FinePayment
# ---------------------------------------------------------------------------
@admin.register(FinePayment)
class FinePaymentAdmin(admin.ModelAdmin):
    list_display = (
        "tx_ref",
        "fine",
        "user",
        "amount",
        "currency",
        "provider",
        "payment_method",
        "status",
        "created_at",
    )
    list_filter = ("status", "provider", "payment_method", "currency")
    search_fields = ("tx_ref", "provider_reference", "user__username")
    readonly_fields = ("created_at", "updated_at", "verified_at")
    autocomplete_fields = ("fine", "user", "payment_method")


# ---------------------------------------------------------------------------
# FineReport
# ---------------------------------------------------------------------------
@admin.register(FineReport)
class FineReportAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "reason",
        "reported_by",
        "subject_user",
        "status",
        "created_at",
    )
    list_filter = ("status", "reason")
    search_fields = (
        "reported_by__username",
        "subject_user__username",
        "description",
    )
    autocomplete_fields = ("reported_by", "subject_user", "borrow_record", "generated_fine")


# ---------------------------------------------------------------------------
# FineExtensionRequest
# ---------------------------------------------------------------------------
@admin.register(FineExtensionRequest)
class FineExtensionRequestAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "fine",
        "requested_by",
        "status",
        "requested_until",
        "approved_until",
        "created_at",
    )
    list_filter = ("status",)
    search_fields = ("requested_by__username", "fine__id")
    autocomplete_fields = ("fine", "requested_by", "reviewed_by")


# ---------------------------------------------------------------------------
# FineAdminReport
# ---------------------------------------------------------------------------
@admin.register(FineAdminReport)
class FineAdminReportAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "title",
        "created_by",
        "export_format",
        "created_at",
        "sent_at",
    )
    list_filter = ("export_format",)
    search_fields = ("title", "description")
    autocomplete_fields = ("created_by",)
    filter_horizontal = ("recipients",)