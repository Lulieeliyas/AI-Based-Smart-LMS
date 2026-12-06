from rest_framework import permissions

from .services import user_has_any_permission, user_has_permission


class IsRbacAdmin(permissions.BasePermission):
    """Allows access to administrators or users with admin_panel.manage permission."""

    message = 'Administrator or RBAC management permission is required.'

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated or not user.is_active:
            return False
        if getattr(user, 'is_superuser', False) or getattr(user, 'role', None) == 'admin':
            return True
        return user_has_permission(user, 'admin_panel.manage')


def require_permission(permission_code):
    class DynamicPermission(permissions.BasePermission):
        message = f"Permission '{permission_code}' is required for this operation."

        def has_permission(self, request, view):
            return user_has_permission(request.user, permission_code)

        def has_object_permission(self, request, view, obj):
            return self.has_permission(request, view)

    DynamicPermission.__name__ = f"Require_{permission_code.replace('.', '_')}"
    return DynamicPermission


def require_any_permission(*permission_codes):
    class DynamicAnyPermission(permissions.BasePermission):
        message = f"One of permissions {', '.join(permission_codes)} is required."

        def has_permission(self, request, view):
            return user_has_any_permission(request.user, permission_codes)

        def has_object_permission(self, request, view, obj):
            return self.has_permission(request, view)

    DynamicAnyPermission.__name__ = 'Require_Any_Permission'
    return DynamicAnyPermission
