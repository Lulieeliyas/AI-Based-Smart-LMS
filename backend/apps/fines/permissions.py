from rest_framework.permissions import BasePermission
from apps.rbac.services import user_has_any_permission, user_has_permission
from apps.users.permissions import user_has_module_access


PERSONAL_FINE_ROLES = {
    "student",
    "academic_staff",
    "librarian",
    "digital_officer",
    "admin",
}

REPORT_SUBMISSION_ROLES = {
    "student",
    "academic_staff",
    "librarian",
    "digital_officer",
    "admin",
}

LIBRARIAN_ROLE = "librarian"


class IsFineUser(BasePermission):
    """Allow authenticated, non-guest users to access personal fine features."""

    message = "You are not authorized to access Fine Management."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        return getattr(user, "role", None) in PERSONAL_FINE_ROLES or user_has_any_permission(
            user, ["fines.view", "fines.manage", "fines.approve"]
        )


class CanSubmitFineReport(BasePermission):
    """Allow authorized users to submit reports."""

    message = "Your role cannot submit fine reports."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        return getattr(user, "role", None) in REPORT_SUBMISSION_ROLES or user_has_any_permission(
            user, ["fines.create", "fines.report", "fines.manage"]
        )


class IsLibrarian(BasePermission):
    """Only librarians, admins, or RBAC roles with fines management/approval access."""

    message = "Only authorized librarians, finance managers, or admins can perform this action."

    def has_permission(self, request, view):
        return user_has_module_access(request.user, "overdue_fines") or user_has_any_permission(
            request.user, ["fines.manage", "fines.approve", "fines.edit"]
        )


class IsLibrarianOrReportRecipient(BasePermission):
    """Librarians/finance managers manage reports; admins see only reports sent to them."""

    message = "You cannot access this administrative fine report."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if getattr(user, "role", None) == "admin" or user.is_superuser:
            return True
        return user_has_module_access(user, "overdue_fines") or user_has_any_permission(
            user, ["fines.manage", "fines.report"]
        )

    def has_object_permission(self, request, view, obj):
        if getattr(request.user, "role", None) != "admin" and not request.user.is_superuser:
            return user_has_module_access(request.user, "overdue_fines") or user_has_any_permission(
                request.user, ["fines.manage", "fines.report"]
            )

        return obj.recipients.filter(pk=request.user.pk).exists()


class IsAdminRole(BasePermission):
    """Only admins or RBAC roles with fines.manage can manage payment accounts (Telebirr, CBE, etc.)."""

    message = "Only administrators or authorized finance managers can manage payment methods."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        return (
            user.is_superuser
            or getattr(user, "role", None) == "admin"
            or user_has_permission(user, "fines.manage")
        )