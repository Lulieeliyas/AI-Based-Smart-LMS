from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import (
    LIBRARIAN_RESPONSIBILITY_CHOICES,
    VALID_LIBRARIAN_RESPONSIBILITIES,
    ExternalDashboardMember,
    LibrarianAssignment,
    LibrarianRole,
)

User = get_user_model()


def _is_admin(user):
    return bool(
        user
        and user.is_authenticated
        and (getattr(user, "role", None) == "admin" or user.is_superuser)
    )


def _serialize_role(role):
    return {
        "id": role.id,
        "name": role.name,
        "description": role.description,
        "responsibilities": role.responsibilities or [],
        "assigned_count": role.assignments.filter(is_active=True).count(),
        "created_at": role.created_at.isoformat() if role.created_at else None,
        "updated_at": role.updated_at.isoformat() if role.updated_at else None,
    }


def _serialize_assignment(assignment):
    user = assignment.user
    full_name = f"{user.first_name} {user.last_name}".strip()
    return {
        "id": assignment.id,
        "user_id": user.id,
        "username": user.username,
        "full_name": full_name or user.username,
        "email": user.email,
        "role_id": assignment.role_id,
        "role_name": assignment.role.name if assignment.role else None,
        "custom_responsibilities": assignment.custom_responsibilities or [],
        "effective_responsibilities": assignment.get_effective_responsibilities(),
        "is_active": assignment.is_active,
        "assigned_by": assignment.assigned_by.username if assignment.assigned_by else None,
        "assigned_at": assignment.assigned_at.isoformat() if assignment.assigned_at else None,
        "updated_at": assignment.updated_at.isoformat() if assignment.updated_at else None,
    }


class LibrarianRoleListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not _is_admin(request.user):
            return Response({"detail": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)
        roles = LibrarianRole.objects.all()
        return Response({
            "roles": [_serialize_role(r) for r in roles],
            "available_responsibilities": [
                {"key": k, "label": lbl} for k, lbl in LIBRARIAN_RESPONSIBILITY_CHOICES
            ],
        })

    def post(self, request):
        if not _is_admin(request.user):
            return Response({"detail": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)

        name = (request.data.get("name") or "").strip()
        if not name:
            return Response({"detail": "Role name is required."}, status=status.HTTP_400_BAD_REQUEST)

        if LibrarianRole.objects.filter(name__iexact=name).exists():
            return Response({"detail": "A role with this name already exists."}, status=status.HTTP_400_BAD_REQUEST)

        raw_resp = request.data.get("responsibilities") or []
        responsibilities = [str(r).strip() for r in raw_resp if str(r).strip()]
        description = (request.data.get("description") or "").strip()

        role = LibrarianRole.objects.create(
            name=name,
            description=description,
            responsibilities=responsibilities,
            created_by=request.user,
        )
        return Response(_serialize_role(role), status=status.HTTP_201_CREATED)


class LibrarianRoleDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def put(self, request, pk):
        return self._update(request, pk)

    def patch(self, request, pk):
        return self._update(request, pk)

    def _update(self, request, pk):
        if not _is_admin(request.user):
            return Response({"detail": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)
        role = LibrarianRole.objects.filter(pk=pk).first()
        if not role:
            return Response({"detail": "Role not found."}, status=status.HTTP_404_NOT_FOUND)

        if "name" in request.data:
            name = (request.data.get("name") or "").strip()
            if not name:
                return Response({"detail": "Role name cannot be empty."}, status=status.HTTP_400_BAD_REQUEST)
            role.name = name
        if "description" in request.data:
            role.description = (request.data.get("description") or "").strip()
        if "responsibilities" in request.data:
            raw_resp = request.data.get("responsibilities") or []
            role.responsibilities = [str(r).strip() for r in raw_resp if str(r).strip()]
        role.save()
        return Response(_serialize_role(role))

    def delete(self, request, pk):
        if not _is_admin(request.user):
            return Response({"detail": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)
        role = LibrarianRole.objects.filter(pk=pk).first()
        if not role:
            return Response({"detail": "Role not found."}, status=status.HTTP_404_NOT_FOUND)
        role.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class LibrarianAssignmentListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not _is_admin(request.user):
            return Response({"detail": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)

        assignments = LibrarianAssignment.objects.select_related("user", "role", "assigned_by").all()
        librarians = User.objects.filter(role="librarian", is_active=True).order_by("username")
        staff_list = [
            {
                "id": u.id,
                "username": u.username,
                "full_name": f"{u.first_name} {u.last_name}".strip() or u.username,
                "email": u.email,
            }
            for u in librarians
        ]
        return Response({
            "assignments": [_serialize_assignment(a) for a in assignments],
            "librarians": staff_list,
        })

    def post(self, request):
        if not _is_admin(request.user):
            return Response({"detail": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)

        user_id = request.data.get("user_id")
        if not user_id:
            return Response({"detail": "user_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        staff_user = User.objects.filter(pk=user_id, role="librarian").first()
        if not staff_user:
            return Response({"detail": "Registered librarian staff member not found."}, status=status.HTTP_404_NOT_FOUND)

        role_id = request.data.get("role_id")
        role = LibrarianRole.objects.filter(pk=role_id).first() if role_id else None

        raw_custom = request.data.get("custom_responsibilities") or []
        custom_resp = [r for r in raw_custom if r in VALID_LIBRARIAN_RESPONSIBILITIES]
        is_active = bool(request.data.get("is_active", True))

        assignment, _ = LibrarianAssignment.objects.update_or_create(
            user=staff_user,
            defaults={
                "role": role,
                "custom_responsibilities": custom_resp,
                "is_active": is_active,
                "assigned_by": request.user,
            },
        )
        return Response(_serialize_assignment(assignment), status=status.HTTP_201_CREATED)


class LibrarianAssignmentDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        if not _is_admin(request.user):
            return Response({"detail": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)
        assignment = LibrarianAssignment.objects.filter(pk=pk).first()
        if not assignment:
            return Response({"detail": "Assignment not found."}, status=status.HTTP_404_NOT_FOUND)
        assignment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MyLibrarianPermissionsView(APIView):
    """Returns the logged-in user's librarian/external dashboard permissions & routing."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        user_role = getattr(user, "role", None)
        all_keys = [k for k, _ in LIBRARIAN_RESPONSIBILITY_CHOICES]

        if user_role == "admin" or user.is_superuser:
            return Response({
                "is_admin": True,
                "has_assignment": False,
                "has_external_dashboard": False,
                "restrict_main_librarian": False,
                "default_external_dashboard": None,
                "external_dashboards": [],
                "role_name": "Administrator",
                "responsibilities": all_keys,
                "available_responsibilities": [
                    {"key": k, "label": lbl} for k, lbl in LIBRARIAN_RESPONSIBILITY_CHOICES
                ],
            })

        memberships = list(
            ExternalDashboardMember.objects.select_related("dashboard", "role")
            .filter(user=user)
            .order_by("-is_default_dashboard", "-is_manager", "dashboard__name")
        )
        external_dashboards = [
            {
                "id": m.dashboard_id,
                "name": m.dashboard.name,
                "slug": m.dashboard.slug,
                "external_url": m.dashboard.get_external_url(),
                "is_manager": m.is_manager,
                "is_default_dashboard": m.is_default_dashboard,
                "work_status": m.work_status,
                "is_currently_working": m.is_currently_working(),
                "block_reason": m.get_block_reason(),
                "effective_modules": m.get_effective_modules(),
                "restrict_main_librarian": m.restrict_main_librarian,
            }
            for m in memberships
        ]
        default_ext = next(
            (d for d in external_dashboards if d["is_default_dashboard"] and d["is_currently_working"]),
            None,
        ) or next((d for d in external_dashboards if d["is_default_dashboard"]), None) or (
            external_dashboards[0] if external_dashboards else None
        )
        restrict_main = any(m.restrict_main_librarian for m in memberships) or (
            bool(memberships) and not any(m.is_currently_working() for m in memberships)
        )

        if user_role != "librarian" and not memberships:
            return Response({"detail": "Librarian access required."}, status=status.HTTP_403_FORBIDDEN)

        assignment = LibrarianAssignment.objects.select_related("role").filter(user=user).first()
        if not assignment and not memberships:
            return Response({
                "is_admin": False,
                "has_assignment": False,
                "has_external_dashboard": False,
                "restrict_main_librarian": False,
                "default_external_dashboard": None,
                "external_dashboards": [],
                "role_name": "General Librarian",
                "responsibilities": all_keys,
                "available_responsibilities": [
                    {"key": k, "label": lbl} for k, lbl in LIBRARIAN_RESPONSIBILITY_CHOICES
                ],
            })

        combined_resps = set()
        if assignment and assignment.is_active:
            combined_resps.update(assignment.get_effective_responsibilities())
        for m in memberships:
            if m.is_currently_working():
                combined_resps.update(m.get_effective_modules())

        role_name = (
            default_ext["name"]
            if default_ext
            else (assignment.role.name if assignment and assignment.role else "Custom Assigned Librarian")
        )

        return Response({
            "is_admin": False,
            "has_assignment": bool(assignment or memberships),
            "has_external_dashboard": bool(external_dashboards),
            "restrict_main_librarian": restrict_main,
            "default_external_dashboard": default_ext,
            "external_dashboards": external_dashboards,
            "is_active": assignment.is_active if assignment else any(m.is_currently_working() for m in memberships),
            "role_name": role_name,
            "responsibilities": sorted(combined_resps),
            "available_responsibilities": [
                {"key": k, "label": lbl} for k, lbl in LIBRARIAN_RESPONSIBILITY_CHOICES
            ],
        })


class CreateSubLibrarianView(APIView):
    """Admin-only endpoint to create a new sub-librarian account with username, password, and role."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not _is_admin(request.user):
            return Response({"detail": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)

        username = (request.data.get("username") or "").strip()
        password = request.data.get("password") or ""
        email = (request.data.get("email") or "").strip()
        first_name = (request.data.get("first_name") or "").strip()
        last_name = (request.data.get("last_name") or "").strip()
        phone = (request.data.get("phone") or "").strip()
        role_id = request.data.get("role_id")
        raw_custom = request.data.get("custom_responsibilities") or []

        if not username or not password:
            return Response(
                {"detail": "Username and password are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(password) < 6:
            return Response(
                {"detail": "Password must be at least 6 characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if User.objects.filter(username__iexact=username).exists():
            return Response(
                {"detail": f"Username '{username}' is already taken."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not email:
            email = f"{username.lower()}@mau-library.local"
        if User.objects.filter(email__iexact=email).exists():
            return Response(
                {"detail": f"Email '{email}' is already registered."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = User(
            username=username,
            email=email,
            first_name=first_name,
            last_name=last_name,
            role="librarian",
            is_active=True,
            is_email_verified=True,
        )
        if hasattr(user, "phone"):
            user.phone = phone or None
        elif hasattr(user, "phone_number"):
            user.phone_number = phone or None
        user.set_password(password)
        user.save()

        role = LibrarianRole.objects.filter(pk=role_id).first() if role_id else None
        custom_resp = [r for r in raw_custom if r in VALID_LIBRARIAN_RESPONSIBILITIES]
        assignment = LibrarianAssignment.objects.create(
            user=user,
            role=role,
            custom_responsibilities=custom_resp,
            is_active=True,
            assigned_by=request.user,
        )

        return Response(_serialize_assignment(assignment), status=status.HTTP_201_CREATED)
