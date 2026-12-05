
from rest_framework import permissions


def user_is_restricted_from_main_librarian(user):
    """Return True if the user is restricted to external dashboards (or deactivated/paused)."""
    if not user or not user.is_authenticated or not user.is_active:
        return True
    if getattr(user, "role", None) == "admin" or user.is_superuser:
        return False

    from .models import ExternalDashboardMember, LibrarianAssignment

    memberships = list(
        ExternalDashboardMember.objects.select_related("dashboard", "role").filter(user=user)
    )
    if memberships:
        # If any membership explicitly restricts them from main librarian dashboard,
        # or if all memberships are restricted/not_working, keep them out of main librarian console.
        if any(m.restrict_main_librarian for m in memberships):
            return True
        if not any(m.is_currently_working() for m in memberships):
            return True

    assignment = LibrarianAssignment.objects.filter(user=user).first()
    if assignment:
        return True

    return getattr(user, "role", None) != "librarian"


def user_has_module_access(user, module_key):
    """
    Determine whether `user` has active, unrestricted permission for `module_key`.
    - Admins & superusers always pass.
    - Users with ExternalDashboardMember records must have at least one currently-working
      membership that includes `module_key` (unless they are unrestricted main librarians
      with no `restrict_main_librarian` flag and no explicit denial of `module_key`).
    - Users with legacy LibrarianAssignment must be active and include `module_key`.
    - Standard unrestricted librarians (`role == 'librarian'` with no assignments) pass.
    """
    if not user or not user.is_authenticated or not user.is_active:
        return False
    if getattr(user, "role", None) == "admin" or user.is_superuser:
        return True

    from .models import ExternalDashboardMember, LibrarianAssignment

    memberships = list(
        ExternalDashboardMember.objects.select_related("dashboard", "role").filter(user=user)
    )
    if memberships:
        # Explicit denial anywhere blocks access to that module
        if any(module_key in (m.denied_modules or []) for m in memberships):
            return False

        # If any currently-working external membership grants this module, allow
        for m in memberships:
            if m.is_currently_working() and module_key in m.get_effective_modules():
                return True

        # If user is restricted to external dashboards (default) or non-librarian, deny
        if any(m.restrict_main_librarian for m in memberships) or getattr(user, "role", None) != "librarian":
            return False

        # Even if restrict_main_librarian is False, if all memberships are blocked/restricted, deny
        if not any(m.is_currently_working() for m in memberships):
            return False

    assignment = LibrarianAssignment.objects.select_related("role").filter(user=user).first()
    if assignment:
        if not assignment.is_active:
            return False
        return module_key in assignment.get_effective_responsibilities()

    return getattr(user, "role", None) == "librarian"


def require_module_permission(module_key):
    class ModulePermission(permissions.BasePermission):
        message = f"Access restricted: you do not have active permission for '{module_key}'."

        def has_permission(self, request, view):
            return user_has_module_access(request.user, module_key)

        def has_object_permission(self, request, view, obj):
            return self.has_permission(request, view)

    ModulePermission.__name__ = f"Require_{module_key}_Permission"
    return ModulePermission


class IsAdminUser(permissions.BasePermission):
    """Allows access only to admin users."""

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and (request.user.role == 'admin' or request.user.is_superuser)
        )

    def has_object_permission(self, request, view, obj):
        return self.has_permission(request, view)


class IsLibrarianUser(permissions.BasePermission):
    """
    Allows access to unrestricted librarians, admins, or working external staff
    who have not been globally paused/restricted.
    """
    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated or not user.is_active:
            return False
        if getattr(user, 'role', None) == 'admin' or user.is_superuser:
            return True
        if getattr(user, 'role', None) != 'librarian':
            return False
        from .models import ExternalDashboardMember, LibrarianAssignment
        memberships = list(
            ExternalDashboardMember.objects.select_related("dashboard", "role").filter(user=user)
        )
        if memberships and not any(m.is_currently_working() for m in memberships):
            return False
        assignment = LibrarianAssignment.objects.filter(user=user).first()
        if assignment and not assignment.is_active:
            return False
        return True

    def has_object_permission(self, request, view, obj):
        return self.has_permission(request, view)


class IsDigitalOfficer(permissions.BasePermission):
    """Allows access to digital officers and admins."""

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role in ['admin', 'digital_officer']
        )

    def has_object_permission(self, request, view, obj):
        return self.has_permission(request, view)


class IsStudentOrStaff(permissions.BasePermission):
    """Allows access to students and academic staff."""

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role in ['student', 'academic_staff']
        )

    def has_object_permission(self, request, view, obj):
        return self.has_permission(request, view)


class IsGuest(permissions.BasePermission):
    """Allows access only to guest users."""

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role == 'guest'
        )

    def has_object_permission(self, request, view, obj):
        return self.has_permission(request, view)


class IsAuthenticatedReadOnly(permissions.BasePermission):
    """
    Allows all authenticated users to read.
    Only admins and librarians can modify.
    """

    SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS']

    def has_permission(self, request, view):
        if request.method in self.SAFE_METHODS:
            return bool(request.user and request.user.is_authenticated)
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role in ['admin', 'librarian']
        )

    def has_object_permission(self, request, view, obj):
        return self.has_permission(request, view)
