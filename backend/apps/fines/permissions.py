from rest_framework.permissions import BasePermission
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
        return (
            user
            and user.is_authenticated
            and getattr(user, "role", None) in PERSONAL_FINE_ROLES
        )


class CanSubmitFineReport(BasePermission):
    """Allow authorized users to submit reports."""

    message = "Your role cannot submit fine reports."

    def has_permission(self, request, view):
        user = request.user
        return (
            user
            and user.is_authenticated
            and getattr(user, "role", None) in REPORT_SUBMISSION_ROLES
        )


class IsLibrarian(BasePermission):
    """Only librarians and admins with overdue_fines access can review reports, manage fines, etc."""

    message = "Only authorized librarians or admins can perform this action."

    def has_permission(self, request, view):
        return user_has_module_access(request.user, "overdue_fines")


class IsLibrarianOrReportRecipient(BasePermission):
    """Librarians manage reports; admins see only reports sent to them."""

    message = "You cannot access this administrative fine report."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if getattr(user, "role", None) == "admin" or user.is_superuser:
            return True
        return user_has_module_access(user, "overdue_fines")

    def has_object_permission(self, request, view, obj):
        if getattr(request.user, "role", None) != "admin" and not request.user.is_superuser:
            return user_has_module_access(request.user, "overdue_fines")

        return obj.recipients.filter(pk=request.user.pk).exists()


class IsAdminRole(BasePermission):
    """Only admins can manage payment accounts (Telebirr, CBE, etc.)."""

    message = "Only administrators can manage payment methods."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        return user.is_superuser or getattr(user, "role", None) == "admin"