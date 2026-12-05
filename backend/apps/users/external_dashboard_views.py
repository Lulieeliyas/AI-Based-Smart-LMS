from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils.dateparse import parse_date, parse_time
from django.utils.text import slugify
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import (
    DEFAULT_DASHBOARD_PRESETS,
    EXTERNAL_DASHBOARD_MODULE_CHOICES,
    AgendaItem,
    DashboardTask,
    ExternalDashboard,
    ExternalDashboardMember,
    ExternalDashboardRole,
    SeatAllocation,
)

User = get_user_model()

ALLOWED_STAFF_USER_ROLES = {"librarian", "academic_staff", "digital_officer", "student"}


def _is_admin(user):
    return bool(
        user
        and user.is_authenticated
        and (getattr(user, "role", None) == "admin" or user.is_superuser)
    )


def _user_summary(user):
    if not user:
        return None
    full_name = f"{user.first_name} {user.last_name}".strip()
    return {
        "id": str(user.id),
        "username": user.username,
        "full_name": full_name or user.username,
        "email": user.email,
        "role": getattr(user, "role", ""),
        "is_active": user.is_active,
    }


def _serialize_role(role):
    return {
        "id": role.id,
        "dashboard_id": role.dashboard_id,
        "name": role.name,
        "description": role.description,
        "modules": role.modules or [],
        "can_view": role.can_view,
        "can_create": role.can_create,
        "can_edit": role.can_edit,
        "can_delete": role.can_delete,
        "can_manage_team": role.can_manage_team,
        "is_working": role.is_working,
        "member_count": role.members.count(),
        "created_at": role.created_at.isoformat() if role.created_at else None,
        "updated_at": role.updated_at.isoformat() if role.updated_at else None,
    }


def _serialize_member(member):
    user = member.user
    full_name = f"{user.first_name} {user.last_name}".strip()
    block_reason = member.get_block_reason()
    return {
        "id": member.id,
        "dashboard_id": member.dashboard_id,
        "dashboard_name": member.dashboard.name,
        "dashboard_slug": member.dashboard.slug,
        "external_url": member.dashboard.get_external_url(),
        "user_id": str(user.id),
        "username": user.username,
        "full_name": full_name or user.username,
        "email": user.email,
        "user_role": getattr(user, "role", ""),
        "user_is_active": user.is_active,
        "role_id": member.role_id,
        "role_name": member.role.name if member.role else ("Dashboard Manager" if member.is_manager else "Member"),
        "role_is_working": member.role.is_working if member.role else True,
        "is_manager": member.is_manager,
        "is_default_dashboard": member.is_default_dashboard,
        "work_status": member.work_status,
        "is_currently_working": block_reason is None,
        "block_reason": block_reason,
        "restriction_reason": member.restriction_reason,
        "custom_allowed_modules": member.custom_allowed_modules or [],
        "denied_modules": member.denied_modules or [],
        "effective_modules": member.get_effective_modules(),
        "effective_actions": member.get_effective_actions(),
        "can_view": member.can_view,
        "can_create": member.can_create,
        "can_edit": member.can_edit,
        "can_delete": member.can_delete,
        "can_manage_team": member.can_manage_team,
        "restrict_main_librarian": member.restrict_main_librarian,
        "assigned_by": member.assigned_by.username if member.assigned_by else None,
        "created_at": member.created_at.isoformat() if member.created_at else None,
        "updated_at": member.updated_at.isoformat() if member.updated_at else None,
    }


def _serialize_dashboard(dashboard, include_details=False):
    members = list(dashboard.members.select_related("user", "role", "assigned_by").all())
    roles = list(dashboard.roles.all())
    working_count = sum(1 for m in members if m.is_currently_working())
    restricted_count = sum(1 for m in members if m.work_status in ("restricted", "not_working"))
    data = {
        "id": dashboard.id,
        "name": dashboard.name,
        "slug": dashboard.slug,
        "external_url": dashboard.get_external_url(),
        "description": dashboard.description,
        "dashboard_type": dashboard.dashboard_type,
        "modules": dashboard.modules or [],
        "manager": _user_summary(dashboard.manager),
        "manager_id": str(dashboard.manager_id) if dashboard.manager_id else None,
        "is_default_template": dashboard.is_default_template,
        "is_active": dashboard.is_active,
        "manager_can_manage_roles": dashboard.manager_can_manage_roles,
        "restrict_members_from_main_librarian": dashboard.restrict_members_from_main_librarian,
        "member_count": len(members),
        "working_count": working_count,
        "restricted_count": restricted_count,
        "role_count": len(roles),
        "created_at": dashboard.created_at.isoformat() if dashboard.created_at else None,
        "updated_at": dashboard.updated_at.isoformat() if dashboard.updated_at else None,
    }
    if include_details:
        data["roles"] = [_serialize_role(r) for r in roles]
        data["members"] = [_serialize_member(m) for m in members]
    return data


def _parse_optional_date(value):
    if value in (None, ""):
        return None, None
    parsed = parse_date(str(value).strip())
    if parsed is None:
        return None, "Invalid date format. Use YYYY-MM-DD."
    return parsed, None


def _parse_optional_time(value):
    if value in (None, ""):
        return None, None
    parsed = parse_time(str(value).strip())
    if parsed is None:
        return None, "Invalid time format. Use HH:MM."
    return parsed, None


def _serialize_agenda(item):
    return {
        "id": item.id,
        "dashboard_id": item.dashboard_id,
        "title": item.title,
        "description": item.description,
        "scheduled_date": item.scheduled_date.isoformat() if hasattr(item.scheduled_date, "isoformat") else item.scheduled_date,
        "start_time": item.start_time.strftime("%H:%M") if hasattr(item.start_time, "strftime") else item.start_time,
        "end_time": item.end_time.strftime("%H:%M") if hasattr(item.end_time, "strftime") else item.end_time,
        "location": item.location,
        "status": item.status,
        "priority": item.priority,
        "assigned_to": _user_summary(item.assigned_to),
        "assigned_to_id": str(item.assigned_to_id) if item.assigned_to_id else None,
        "created_by": item.created_by.username if item.created_by else None,
        "seat_count": item.seats.count(),
        "created_at": item.created_at.isoformat() if item.created_at else None,
        "updated_at": item.updated_at.isoformat() if item.updated_at else None,
    }


def _serialize_seat(seat):
    return {
        "id": seat.id,
        "dashboard_id": seat.dashboard_id,
        "seat_code": seat.seat_code,
        "zone": seat.zone,
        "capacity": seat.capacity,
        "status": seat.status,
        "occupant_name": seat.occupant_name,
        "occupant_user": _user_summary(seat.occupant_user),
        "occupant_user_id": str(seat.occupant_user_id) if seat.occupant_user_id else None,
        "agenda_item_id": seat.agenda_item_id,
        "agenda_item_title": seat.agenda_item.title if seat.agenda_item else None,
        "notes": seat.notes,
        "updated_by": seat.updated_by.username if seat.updated_by else None,
        "created_at": seat.created_at.isoformat() if seat.created_at else None,
        "updated_at": seat.updated_at.isoformat() if seat.updated_at else None,
    }


def _serialize_task(task):
    return {
        "id": task.id,
        "dashboard_id": task.dashboard_id,
        "title": task.title,
        "details": task.details,
        "status": task.status,
        "priority": task.priority,
        "assigned_to": _user_summary(task.assigned_to),
        "assigned_to_id": str(task.assigned_to_id) if task.assigned_to_id else None,
        "due_date": task.due_date.isoformat() if hasattr(task.due_date, "isoformat") else task.due_date,
        "created_by": task.created_by.username if task.created_by else None,
        "created_at": task.created_at.isoformat() if task.created_at else None,
        "updated_at": task.updated_at.isoformat() if task.updated_at else None,
    }


def _get_dashboard(identifier):
    if str(identifier).isdigit():
        found = ExternalDashboard.objects.select_related("manager").filter(pk=int(identifier)).first()
        if found:
            return found
    return ExternalDashboard.objects.select_related("manager").filter(slug=str(identifier)).first()


def _create_staff_user(data):
    """Create an active, email-verified user account for dashboard management/staff."""
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    email = (data.get("email") or "").strip().lower()
    first_name = (data.get("first_name") or "").strip()
    last_name = (data.get("last_name") or "").strip()
    phone = (data.get("phone") or "").strip()
    role = (data.get("role") or "librarian").strip().lower()
    if role not in ALLOWED_STAFF_USER_ROLES:
        role = "librarian"

    if not username or not password:
        return None, "Username and password are required for the new user account."
    if len(password) < 6:
        return None, "Password must be at least 6 characters."
    if User.objects.filter(username__iexact=username).exists():
        return None, f"Username '{username}' is already taken."

    if not email:
        email = f"{username.lower()}@mau-library.local"
    if User.objects.filter(email__iexact=email).exists():
        return None, f"Email '{email}' is already registered."

    user = User(
        username=username,
        email=email,
        first_name=first_name,
        last_name=last_name,
        role=role,
        phone=phone or None,
        is_active=True,
        is_email_verified=True,
    )
    user.set_password(password)
    user.save()
    return user, None


def _seed_default_roles(dashboard, actor=None):
    """Create sensible default roles inside a newly created external dashboard."""
    mods = list(dashboard.modules or [])
    op_mods = [m for m in mods if m != "team_management"]
    manager_role, _ = ExternalDashboardRole.objects.get_or_create(
        dashboard=dashboard,
        name="Dashboard Manager",
        defaults={
            "description": f"Full operational and team management control for {dashboard.name}.",
            "modules": mods or ["agenda_management", "seating_management", "custom_tasks", "team_management"],
            "can_view": True,
            "can_create": True,
            "can_edit": True,
            "can_delete": True,
            "can_manage_team": True,
            "is_working": True,
            "created_by": actor,
        },
    )
    ExternalDashboardRole.objects.get_or_create(
        dashboard=dashboard,
        name="Operator",
        defaults={
            "description": f"Handles day-to-day operations inside {dashboard.name}.",
            "modules": op_mods,
            "can_view": True,
            "can_create": True,
            "can_edit": True,
            "can_delete": False,
            "can_manage_team": False,
            "is_working": True,
            "created_by": actor,
        },
    )
    ExternalDashboardRole.objects.get_or_create(
        dashboard=dashboard,
        name="Viewer",
        defaults={
            "description": f"Read-only access to {dashboard.name}.",
            "modules": op_mods,
            "can_view": True,
            "can_create": False,
            "can_edit": False,
            "can_delete": False,
            "can_manage_team": False,
            "is_working": True,
            "created_by": actor,
        },
    )
    return manager_role


def _sync_manager_membership(dashboard, manager_user, actor=None):
    """Ensure dashboard.manager has an active working manager membership."""
    if not manager_user:
        return None
    manager_role = dashboard.roles.filter(name="Dashboard Manager").first()
    if not manager_role:
        manager_role = _seed_default_roles(dashboard, actor=actor)
    member, _ = ExternalDashboardMember.objects.update_or_create(
        dashboard=dashboard,
        user=manager_user,
        defaults={
            "role": manager_role,
            "is_manager": True,
            "is_default_dashboard": True,
            "work_status": "working",
            "restriction_reason": "",
            "restrict_main_librarian": dashboard.restrict_members_from_main_librarian,
            "assigned_by": actor,
        },
    )
    return member


def _resolve_workspace_access(user, dashboard):
    """
    Returns dict:
    {
      "allowed": bool,
      "is_admin": bool,
      "member": ExternalDashboardMember | None,
      "actions": {...},
      "modules": [...],
      "block_reason": str | None,
    }
    """
    if _is_admin(user):
        all_mods = list(dict.fromkeys([*(dashboard.modules or []), "team_management"]))
        return {
            "allowed": True,
            "is_admin": True,
            "member": None,
            "actions": {
                "can_view": True,
                "can_create": True,
                "can_edit": True,
                "can_delete": True,
                "can_manage_team": True,
            },
            "modules": all_mods,
            "block_reason": None,
        }

    member = (
        ExternalDashboardMember.objects.select_related("dashboard", "role", "user")
        .filter(dashboard=dashboard, user=user)
        .first()
    )
    if not member and dashboard.manager_id == user.id:
        member = _sync_manager_membership(dashboard, user, actor=dashboard.created_by)

    if not member:
        return {
            "allowed": False,
            "is_admin": False,
            "member": None,
            "actions": {},
            "modules": [],
            "block_reason": "You are not assigned to this external dashboard.",
        }

    reason = member.get_block_reason()
    if reason:
        return {
            "allowed": False,
            "is_admin": False,
            "member": member,
            "actions": member.get_effective_actions(),
            "modules": [],
            "block_reason": reason,
        }

    return {
        "allowed": True,
        "is_admin": False,
        "member": member,
        "actions": member.get_effective_actions(),
        "modules": member.get_effective_modules(),
        "block_reason": None,
    }


def _check_module_and_action(user, dashboard, module_key, action_key):
    ctx = _resolve_workspace_access(user, dashboard)
    if not ctx["allowed"]:
        return ctx, Response(
            {
                "detail": ctx["block_reason"],
                "access_blocked": True,
                "block_reason": ctx["block_reason"],
            },
            status=status.HTTP_403_FORBIDDEN,
        )
    if not ctx["is_admin"] and module_key not in ctx["modules"]:
        return ctx, Response(
            {"detail": f"Your role does not have access to '{module_key}' on this dashboard."},
            status=status.HTTP_403_FORBIDDEN,
        )
    if not ctx["actions"].get(action_key, False):
        return ctx, Response(
            {"detail": f"Permission '{action_key}' is disabled for your role or user account."},
            status=status.HTTP_403_FORBIDDEN,
        )
    return ctx, None


def _can_manage_dashboard_team(user, dashboard):
    if _is_admin(user):
        return True, None
    ctx = _resolve_workspace_access(user, dashboard)
    if not ctx["allowed"]:
        return False, ctx["block_reason"]
    if not dashboard.manager_can_manage_roles:
        return False, "Team & role management is locked to system administrators for this dashboard."
    if not ctx["actions"].get("can_manage_team", False):
        return False, "Only the dashboard manager or administrator can manage roles and user permissions."
    return True, None


class ExternalDashboardListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        if _is_admin(user):
            dashboards = ExternalDashboard.objects.select_related("manager").prefetch_related(
                "roles", "members__user", "members__role"
            ).all()
            return Response({
                "dashboards": [_serialize_dashboard(d, include_details=True) for d in dashboards],
                "available_modules": [
                    {"key": k, "label": lbl} for k, lbl in EXTERNAL_DASHBOARD_MODULE_CHOICES
                ],
                "presets": DEFAULT_DASHBOARD_PRESETS,
            })

        # Non-admin managers can inspect the dashboards they manage if ?mine=1
        if request.query_params.get("mine") in ("1", "true"):
            dashboards = ExternalDashboard.objects.select_related("manager").filter(
                members__user=user,
                members__is_manager=True,
                members__work_status="working",
            ).distinct()
            return Response({
                "dashboards": [_serialize_dashboard(d, include_details=False) for d in dashboards],
                "available_modules": [
                    {"key": k, "label": lbl} for k, lbl in EXTERNAL_DASHBOARD_MODULE_CHOICES
                ],
                "presets": DEFAULT_DASHBOARD_PRESETS,
            })

        return Response({"detail": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)

    def post(self, request):
        if not _is_admin(request.user):
            return Response({"detail": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)

        data = request.data
        preset_key = (data.get("preset_key") or "").strip()
        preset = next((p for p in DEFAULT_DASHBOARD_PRESETS if p["key"] == preset_key), None)

        name = (data.get("name") or (preset["name"] if preset else "")).strip()
        if not name:
            return Response({"detail": "Dashboard name is required."}, status=status.HTTP_400_BAD_REQUEST)
        if ExternalDashboard.objects.filter(name__iexact=name).exists():
            return Response(
                {"detail": f"A dashboard named '{name}' already exists."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        raw_slug = (data.get("slug") or "").strip()
        slug = slugify(raw_slug) if raw_slug else ""
        if slug and ExternalDashboard.objects.filter(slug=slug).exists():
            return Response(
                {"detail": f"Dashboard URL slug '{slug}' is already in use."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        description = (data.get("description") if "description" in data else (preset["description"] if preset else "")) or ""
        raw_modules = data.get("modules")
        if raw_modules is None and preset:
            raw_modules = preset["modules"]
        modules = [str(m).strip() for m in (raw_modules or []) if str(m).strip()]

        with transaction.atomic():
            manager_user = None
            new_manager_data = data.get("new_manager")
            if isinstance(new_manager_data, dict) and new_manager_data.get("username"):
                manager_user, err = _create_staff_user(new_manager_data)
                if err:
                    return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)
            elif data.get("manager_id"):
                manager_user = User.objects.filter(pk=data.get("manager_id")).first()
                if not manager_user:
                    return Response({"detail": "Selected manager user was not found."}, status=status.HTTP_404_NOT_FOUND)

            dashboard = ExternalDashboard.objects.create(
                name=name,
                slug=slug,
                description=description.strip(),
                dashboard_type=(data.get("dashboard_type") or preset_key or "custom").strip(),
                modules=modules,
                manager=manager_user,
                is_default_template=bool(data.get("is_default_template", bool(preset))),
                is_active=bool(data.get("is_active", True)),
                manager_can_manage_roles=bool(data.get("manager_can_manage_roles", True)),
                restrict_members_from_main_librarian=bool(
                    data.get("restrict_members_from_main_librarian", True)
                ),
                created_by=request.user,
            )

            if data.get("seed_default_roles", True):
                _seed_default_roles(dashboard, actor=request.user)

            if manager_user:
                _sync_manager_membership(dashboard, manager_user, actor=request.user)

        return Response(_serialize_dashboard(dashboard, include_details=True), status=status.HTTP_201_CREATED)


class ExternalDashboardDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, identifier):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)

        ctx = _resolve_workspace_access(request.user, dashboard)
        if not ctx["allowed"]:
            return Response(
                {
                    "detail": ctx["block_reason"],
                    "access_blocked": True,
                    "block_reason": ctx["block_reason"],
                    "dashboard": {
                        "id": dashboard.id,
                        "name": dashboard.name,
                        "slug": dashboard.slug,
                        "is_active": dashboard.is_active,
                    },
                    "membership": _serialize_member(ctx["member"]) if ctx["member"] else None,
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        include_team = ctx["is_admin"] or ctx["actions"].get("can_manage_team", False)
        payload = _serialize_dashboard(dashboard, include_details=include_team)
        payload["access"] = {
            "is_admin": ctx["is_admin"],
            "is_manager": bool(ctx["member"] and ctx["member"].is_manager),
            "role_name": (
                "System Administrator"
                if ctx["is_admin"]
                else (ctx["member"].role.name if ctx["member"] and ctx["member"].role else "Dashboard Manager")
            ),
            "work_status": "working" if ctx["is_admin"] else ctx["member"].work_status,
            "effective_modules": ctx["modules"],
            "effective_actions": ctx["actions"],
        }
        payload["available_modules"] = [
            {"key": k, "label": lbl} for k, lbl in EXTERNAL_DASHBOARD_MODULE_CHOICES
        ]
        return Response(payload)

    def put(self, request, identifier):
        return self._update(request, identifier)

    def patch(self, request, identifier):
        return self._update(request, identifier)

    def _update(self, request, identifier):
        if not _is_admin(request.user):
            return Response({"detail": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)

        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)

        data = request.data
        with transaction.atomic():
            if "name" in data:
                name = (data.get("name") or "").strip()
                if not name:
                    return Response({"detail": "Dashboard name cannot be empty."}, status=status.HTTP_400_BAD_REQUEST)
                if ExternalDashboard.objects.filter(name__iexact=name).exclude(pk=dashboard.pk).exists():
                    return Response({"detail": f"Dashboard name '{name}' already exists."}, status=status.HTTP_400_BAD_REQUEST)
                dashboard.name = name

            if "slug" in data and data.get("slug"):
                slug = slugify(data.get("slug"))
                if ExternalDashboard.objects.filter(slug=slug).exclude(pk=dashboard.pk).exists():
                    return Response({"detail": f"Slug '{slug}' is already in use."}, status=status.HTTP_400_BAD_REQUEST)
                dashboard.slug = slug

            if "description" in data:
                dashboard.description = (data.get("description") or "").strip()
            if "modules" in data:
                dashboard.modules = [str(m).strip() for m in (data.get("modules") or []) if str(m).strip()]
            if "is_active" in data:
                dashboard.is_active = bool(data.get("is_active"))
            if "is_default_template" in data:
                dashboard.is_default_template = bool(data.get("is_default_template"))
            if "manager_can_manage_roles" in data:
                dashboard.manager_can_manage_roles = bool(data.get("manager_can_manage_roles"))
            if "restrict_members_from_main_librarian" in data:
                dashboard.restrict_members_from_main_librarian = bool(data.get("restrict_members_from_main_librarian"))

            new_manager_data = data.get("new_manager")
            if isinstance(new_manager_data, dict) and new_manager_data.get("username"):
                manager_user, err = _create_staff_user(new_manager_data)
                if err:
                    return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)
                dashboard.manager = manager_user
                dashboard.save()
                _sync_manager_membership(dashboard, manager_user, actor=request.user)
            elif "manager_id" in data:
                if data.get("manager_id"):
                    manager_user = User.objects.filter(pk=data.get("manager_id")).first()
                    if not manager_user:
                        return Response({"detail": "Manager user not found."}, status=status.HTTP_404_NOT_FOUND)
                    dashboard.manager = manager_user
                    dashboard.save()
                    _sync_manager_membership(dashboard, manager_user, actor=request.user)
                else:
                    dashboard.manager = None
                    dashboard.save()
            else:
                dashboard.save()

        return Response(_serialize_dashboard(dashboard, include_details=True))

    def delete(self, request, identifier):
        if not _is_admin(request.user):
            return Response({"detail": "Admin access required."}, status=status.HTTP_403_FORBIDDEN)
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        dashboard.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ExternalDashboardRoleListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, identifier):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        allowed, err_msg = _can_manage_dashboard_team(request.user, dashboard)
        if not allowed:
            return Response({"detail": err_msg}, status=status.HTTP_403_FORBIDDEN)
        return Response({"roles": [_serialize_role(r) for r in dashboard.roles.all()]})

    def post(self, request, identifier):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        allowed, err_msg = _can_manage_dashboard_team(request.user, dashboard)
        if not allowed:
            return Response({"detail": err_msg}, status=status.HTTP_403_FORBIDDEN)

        data = request.data
        name = (data.get("name") or "").strip()
        if not name:
            return Response({"detail": "Role name is required."}, status=status.HTTP_400_BAD_REQUEST)
        if ExternalDashboardRole.objects.filter(dashboard=dashboard, name__iexact=name).exists():
            return Response({"detail": f"Role '{name}' already exists on this dashboard."}, status=status.HTTP_400_BAD_REQUEST)

        modules = [str(m).strip() for m in (data.get("modules") or []) if str(m).strip()]
        role = ExternalDashboardRole.objects.create(
            dashboard=dashboard,
            name=name,
            description=(data.get("description") or "").strip(),
            modules=modules,
            can_view=bool(data.get("can_view", True)),
            can_create=bool(data.get("can_create", True)),
            can_edit=bool(data.get("can_edit", True)),
            can_delete=bool(data.get("can_delete", False)),
            can_manage_team=bool(data.get("can_manage_team", False)) if _is_admin(request.user) or dashboard.manager_can_manage_roles else False,
            is_working=bool(data.get("is_working", True)),
            created_by=request.user,
        )
        return Response(_serialize_role(role), status=status.HTTP_201_CREATED)


class ExternalDashboardRoleDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def put(self, request, identifier, role_id):
        return self._update(request, identifier, role_id)

    def patch(self, request, identifier, role_id):
        return self._update(request, identifier, role_id)

    def _update(self, request, identifier, role_id):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        allowed, err_msg = _can_manage_dashboard_team(request.user, dashboard)
        if not allowed:
            return Response({"detail": err_msg}, status=status.HTTP_403_FORBIDDEN)

        role = ExternalDashboardRole.objects.filter(pk=role_id, dashboard=dashboard).first()
        if not role:
            return Response({"detail": "Dashboard role not found."}, status=status.HTTP_404_NOT_FOUND)

        data = request.data
        if "name" in data:
            name = (data.get("name") or "").strip()
            if not name:
                return Response({"detail": "Role name cannot be empty."}, status=status.HTTP_400_BAD_REQUEST)
            if ExternalDashboardRole.objects.filter(dashboard=dashboard, name__iexact=name).exclude(pk=role.pk).exists():
                return Response({"detail": f"Role '{name}' already exists."}, status=status.HTTP_400_BAD_REQUEST)
            role.name = name
        if "description" in data:
            role.description = (data.get("description") or "").strip()
        if "modules" in data:
            role.modules = [str(m).strip() for m in (data.get("modules") or []) if str(m).strip()]
        for bool_field in ("can_view", "can_create", "can_edit", "can_delete", "can_manage_team", "is_working"):
            if bool_field in data:
                setattr(role, bool_field, bool(data.get(bool_field)))
        role.save()
        return Response(_serialize_role(role))

    def delete(self, request, identifier, role_id):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        allowed, err_msg = _can_manage_dashboard_team(request.user, dashboard)
        if not allowed:
            return Response({"detail": err_msg}, status=status.HTTP_403_FORBIDDEN)

        role = ExternalDashboardRole.objects.filter(pk=role_id, dashboard=dashboard).first()
        if not role:
            return Response({"detail": "Dashboard role not found."}, status=status.HTTP_404_NOT_FOUND)
        role.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ExternalDashboardMemberListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, identifier):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        allowed, err_msg = _can_manage_dashboard_team(request.user, dashboard)
        if not allowed:
            return Response({"detail": err_msg}, status=status.HTTP_403_FORBIDDEN)
        members = dashboard.members.select_related("user", "role", "assigned_by").all()
        return Response({"members": [_serialize_member(m) for m in members]})

    def post(self, request, identifier):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        allowed, err_msg = _can_manage_dashboard_team(request.user, dashboard)
        if not allowed:
            return Response({"detail": err_msg}, status=status.HTTP_403_FORBIDDEN)

        data = request.data
        is_admin = _is_admin(request.user)

        with transaction.atomic():
            target_user = None
            new_user_data = data.get("new_user")
            if isinstance(new_user_data, dict) and new_user_data.get("username"):
                if not is_admin:
                    return Response(
                        {"detail": "Only system administrators can create brand-new user accounts. Select an existing user instead."},
                        status=status.HTTP_403_FORBIDDEN,
                    )
                target_user, err = _create_staff_user(new_user_data)
                if err:
                    return Response({"detail": err}, status=status.HTTP_400_BAD_REQUEST)
            elif data.get("user_id"):
                target_user = User.objects.filter(pk=data.get("user_id")).first()
                if not target_user:
                    return Response({"detail": "Selected user not found."}, status=status.HTTP_404_NOT_FOUND)
            else:
                return Response({"detail": "Select a user or provide new_user details."}, status=status.HTTP_400_BAD_REQUEST)

            if not is_admin and (getattr(target_user, "role", None) == "admin" or target_user.is_superuser):
                return Response(
                    {"detail": "Dashboard managers cannot modify administrator accounts."},
                    status=status.HTTP_403_FORBIDDEN,
                )

            role = None
            if data.get("role_id"):
                role = ExternalDashboardRole.objects.filter(pk=data.get("role_id"), dashboard=dashboard).first()
                if not role:
                    return Response({"detail": "Selected dashboard role does not belong to this dashboard."}, status=status.HTTP_400_BAD_REQUEST)

            is_manager = bool(data.get("is_manager", False)) if is_admin else False
            work_status = (data.get("work_status") or "working").strip().lower()
            if work_status not in ("working", "not_working", "restricted"):
                work_status = "working"

            custom_allowed = [str(m).strip() for m in (data.get("custom_allowed_modules") or []) if str(m).strip()]
            denied_modules = [str(m).strip() for m in (data.get("denied_modules") or []) if str(m).strip()]

            defaults = {
                "role": role,
                "is_manager": is_manager,
                "is_default_dashboard": bool(data.get("is_default_dashboard", True)),
                "work_status": work_status,
                "restriction_reason": (data.get("restriction_reason") or "").strip()[:255],
                "custom_allowed_modules": custom_allowed,
                "denied_modules": denied_modules,
                "can_view": data.get("can_view") if "can_view" in data else None,
                "can_create": data.get("can_create") if "can_create" in data else None,
                "can_edit": data.get("can_edit") if "can_edit" in data else None,
                "can_delete": data.get("can_delete") if "can_delete" in data else None,
                "can_manage_team": data.get("can_manage_team") if (is_admin and "can_manage_team" in data) else None,
                "restrict_main_librarian": bool(
                    data.get("restrict_main_librarian", dashboard.restrict_members_from_main_librarian)
                ),
                "assigned_by": request.user,
            }

            member, _ = ExternalDashboardMember.objects.update_or_create(
                dashboard=dashboard,
                user=target_user,
                defaults=defaults,
            )

            if is_manager and is_admin and not dashboard.manager:
                dashboard.manager = target_user
                dashboard.save(update_fields=["manager", "updated_at"])

        return Response(_serialize_member(member), status=status.HTTP_201_CREATED)


class ExternalDashboardMemberDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def put(self, request, identifier, member_id):
        return self._update(request, identifier, member_id)

    def patch(self, request, identifier, member_id):
        return self._update(request, identifier, member_id)

    def _update(self, request, identifier, member_id):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        allowed, err_msg = _can_manage_dashboard_team(request.user, dashboard)
        if not allowed:
            return Response({"detail": err_msg}, status=status.HTTP_403_FORBIDDEN)

        member = ExternalDashboardMember.objects.select_related("user", "role").filter(
            pk=member_id, dashboard=dashboard
        ).first()
        if not member:
            return Response({"detail": "Dashboard member not found."}, status=status.HTTP_404_NOT_FOUND)

        is_admin = _is_admin(request.user)
        if not is_admin:
            if getattr(member.user, "role", None) == "admin" or member.user.is_superuser:
                return Response({"detail": "Cannot modify administrator accounts."}, status=status.HTTP_403_FORBIDDEN)
            if member.user_id == dashboard.manager_id and member.user_id != request.user.id:
                return Response({"detail": "Only administrators can restrict or edit the primary dashboard manager."}, status=status.HTTP_403_FORBIDDEN)
            if member.user_id == request.user.id and request.data.get("work_status") in ("not_working", "restricted"):
                return Response({"detail": "You cannot restrict your own active manager account."}, status=status.HTTP_400_BAD_REQUEST)

        data = request.data
        if "role_id" in data:
            if data.get("role_id"):
                role = ExternalDashboardRole.objects.filter(pk=data.get("role_id"), dashboard=dashboard).first()
                if not role:
                    return Response({"detail": "Selected role does not belong to this dashboard."}, status=status.HTTP_400_BAD_REQUEST)
                member.role = role
            else:
                member.role = None

        if "work_status" in data:
            ws = str(data.get("work_status") or "").strip().lower()
            if ws not in ("working", "not_working", "restricted"):
                return Response({"detail": "work_status must be 'working', 'not_working', or 'restricted'."}, status=status.HTTP_400_BAD_REQUEST)
            member.work_status = ws

        if "restriction_reason" in data:
            member.restriction_reason = (data.get("restriction_reason") or "").strip()[:255]
        if "custom_allowed_modules" in data:
            member.custom_allowed_modules = [str(m).strip() for m in (data.get("custom_allowed_modules") or []) if str(m).strip()]
        if "denied_modules" in data:
            member.denied_modules = [str(m).strip() for m in (data.get("denied_modules") or []) if str(m).strip()]
        if "is_default_dashboard" in data:
            member.is_default_dashboard = bool(data.get("is_default_dashboard"))
        if "restrict_main_librarian" in data:
            member.restrict_main_librarian = bool(data.get("restrict_main_librarian"))

        for field in ("can_view", "can_create", "can_edit", "can_delete"):
            if field in data:
                val = data.get(field)
                setattr(member, field, None if val is None else bool(val))

        if is_admin:
            if "is_manager" in data:
                member.is_manager = bool(data.get("is_manager"))
            if "can_manage_team" in data:
                val = data.get("can_manage_team")
                member.can_manage_team = None if val is None else bool(val)

        member.assigned_by = request.user
        member.save()
        return Response(_serialize_member(member))

    def delete(self, request, identifier, member_id):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        allowed, err_msg = _can_manage_dashboard_team(request.user, dashboard)
        if not allowed:
            return Response({"detail": err_msg}, status=status.HTTP_403_FORBIDDEN)

        member = ExternalDashboardMember.objects.select_related("user").filter(
            pk=member_id, dashboard=dashboard
        ).first()
        if not member:
            return Response({"detail": "Dashboard member not found."}, status=status.HTTP_404_NOT_FOUND)

        if not _is_admin(request.user) and (member.is_manager or member.user_id == dashboard.manager_id):
            return Response({"detail": "Only administrators can remove a dashboard manager."}, status=status.HTTP_403_FORBIDDEN)

        if dashboard.manager_id == member.user_id:
            dashboard.manager = None
            dashboard.save(update_fields=["manager", "updated_at"])

        member.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MyExternalDashboardsView(APIView):
    """Returns external dashboards assigned to the currently logged-in user."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        is_admin = _is_admin(user)

        if is_admin:
            all_dashboards = ExternalDashboard.objects.select_related("manager").all()
            return Response({
                "is_admin": True,
                "restrict_main_librarian": False,
                "has_external_dashboard": False,
                "default_external_dashboard": None,
                "dashboards": [_serialize_dashboard(d) for d in all_dashboards],
                "memberships": [],
            })

        memberships = list(
            ExternalDashboardMember.objects.select_related("dashboard", "role", "user")
            .filter(user=user)
            .order_by("-is_default_dashboard", "-is_manager", "dashboard__name")
        )

        # Also catch dashboards where user is set as dashboard.manager without an explicit member row
        member_dash_ids = {m.dashboard_id for m in memberships}
        extra_managed = ExternalDashboard.objects.filter(manager=user).exclude(pk__in=member_dash_ids)
        for d in extra_managed:
            memberships.append(_sync_manager_membership(d, user, actor=d.created_by))

        serialized = [_serialize_member(m) for m in memberships]
        working_default = next(
            (s for s in serialized if s["is_default_dashboard"] and s["is_currently_working"]),
            None,
        )
        any_default = working_default or next(
            (s for s in serialized if s["is_default_dashboard"]),
            None,
        ) or (serialized[0] if serialized else None)

        restrict_main = any(m.restrict_main_librarian for m in memberships) or (
            bool(memberships) and not any(m.is_currently_working() for m in memberships)
        )

        return Response({
            "is_admin": False,
            "restrict_main_librarian": restrict_main,
            "has_external_dashboard": len(serialized) > 0,
            "default_external_dashboard": any_default,
            "memberships": serialized,
            "dashboards": [
                {
                    "id": s["dashboard_id"],
                    "name": s["dashboard_name"],
                    "slug": s["dashboard_slug"],
                    "external_url": s["external_url"],
                    "role_name": s["role_name"],
                    "is_manager": s["is_manager"],
                    "work_status": s["work_status"],
                    "is_currently_working": s["is_currently_working"],
                    "block_reason": s["block_reason"],
                }
                for s in serialized
            ],
        })


class AssignableUsersView(APIView):
    """List users available for assignment to external dashboards (Admin or working Dashboard Managers)."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        is_admin = _is_admin(user)
        if not is_admin:
            manages_any = ExternalDashboardMember.objects.filter(
                user=user,
                work_status="working",
                dashboard__is_active=True,
                dashboard__manager_can_manage_roles=True,
            ).filter(is_manager=True).exists() or ExternalDashboardMember.objects.filter(
                user=user,
                work_status="working",
                dashboard__is_active=True,
                dashboard__manager_can_manage_roles=True,
                role__can_manage_team=True,
                role__is_working=True,
            ).exists()
            if not manages_any:
                return Response({"detail": "Manager or admin permission required."}, status=status.HTTP_403_FORBIDDEN)

        qs = User.objects.filter(is_active=True).order_by("username")
        if not is_admin:
            qs = qs.exclude(role="admin").exclude(is_superuser=True)
        return Response({"users": [_user_summary(u) for u in qs]})


class AgendaItemListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, identifier):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        _, err = _check_module_and_action(request.user, dashboard, "agenda_management", "can_view")
        if err:
            return err
        items = dashboard.agenda_items.select_related("assigned_to", "created_by").all()
        return Response({"items": [_serialize_agenda(i) for i in items]})

    def post(self, request, identifier):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        _, err = _check_module_and_action(request.user, dashboard, "agenda_management", "can_create")
        if err:
            return err

        data = request.data
        title = (data.get("title") or "").strip()
        if not title:
            return Response({"detail": "Agenda title is required."}, status=status.HTTP_400_BAD_REQUEST)

        scheduled_date, err_date = _parse_optional_date(data.get("scheduled_date"))
        if err_date:
            return Response({"detail": err_date}, status=status.HTTP_400_BAD_REQUEST)
        start_time, err_start = _parse_optional_time(data.get("start_time"))
        if err_start:
            return Response({"detail": err_start}, status=status.HTTP_400_BAD_REQUEST)
        end_time, err_end = _parse_optional_time(data.get("end_time"))
        if err_end:
            return Response({"detail": err_end}, status=status.HTTP_400_BAD_REQUEST)

        assigned_to = None
        if data.get("assigned_to_id"):
            assigned_to = User.objects.filter(pk=data.get("assigned_to_id")).first()

        item = AgendaItem.objects.create(
            dashboard=dashboard,
            title=title,
            description=(data.get("description") or "").strip(),
            scheduled_date=scheduled_date,
            start_time=start_time,
            end_time=end_time,
            location=(data.get("location") or "").strip(),
            status=data.get("status") or "scheduled",
            priority=data.get("priority") or "medium",
            assigned_to=assigned_to,
            created_by=request.user,
        )
        return Response(_serialize_agenda(item), status=status.HTTP_201_CREATED)


class AgendaItemDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def put(self, request, identifier, item_id):
        return self._update(request, identifier, item_id)

    def patch(self, request, identifier, item_id):
        return self._update(request, identifier, item_id)

    def _update(self, request, identifier, item_id):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        _, err = _check_module_and_action(request.user, dashboard, "agenda_management", "can_edit")
        if err:
            return err
        item = AgendaItem.objects.filter(pk=item_id, dashboard=dashboard).first()
        if not item:
            return Response({"detail": "Agenda item not found."}, status=status.HTTP_404_NOT_FOUND)

        data = request.data
        if "title" in data:
            title = (data.get("title") or "").strip()
            if not title:
                return Response({"detail": "Title cannot be empty."}, status=status.HTTP_400_BAD_REQUEST)
            item.title = title
        if "description" in data:
            item.description = (data.get("description") or "").strip()
        if "scheduled_date" in data:
            parsed_d, err_d = _parse_optional_date(data.get("scheduled_date"))
            if err_d:
                return Response({"detail": err_d}, status=status.HTTP_400_BAD_REQUEST)
            item.scheduled_date = parsed_d
        if "start_time" in data:
            parsed_st, err_st = _parse_optional_time(data.get("start_time"))
            if err_st:
                return Response({"detail": err_st}, status=status.HTTP_400_BAD_REQUEST)
            item.start_time = parsed_st
        if "end_time" in data:
            parsed_et, err_et = _parse_optional_time(data.get("end_time"))
            if err_et:
                return Response({"detail": err_et}, status=status.HTTP_400_BAD_REQUEST)
            item.end_time = parsed_et
        if "location" in data:
            item.location = (data.get("location") or "").strip()
        if "status" in data:
            item.status = data.get("status") or item.status
        if "priority" in data:
            item.priority = data.get("priority") or item.priority
        if "assigned_to_id" in data:
            item.assigned_to = User.objects.filter(pk=data.get("assigned_to_id")).first() if data.get("assigned_to_id") else None
        item.save()
        return Response(_serialize_agenda(item))

    def delete(self, request, identifier, item_id):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        _, err = _check_module_and_action(request.user, dashboard, "agenda_management", "can_delete")
        if err:
            return err
        item = AgendaItem.objects.filter(pk=item_id, dashboard=dashboard).first()
        if not item:
            return Response({"detail": "Agenda item not found."}, status=status.HTTP_404_NOT_FOUND)
        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class SeatAllocationListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, identifier):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        _, err = _check_module_and_action(request.user, dashboard, "seating_management", "can_view")
        if err:
            return err
        seats = dashboard.seats.select_related("occupant_user", "agenda_item", "updated_by").all()
        return Response({"seats": [_serialize_seat(s) for s in seats]})

    def post(self, request, identifier):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        _, err = _check_module_and_action(request.user, dashboard, "seating_management", "can_create")
        if err:
            return err

        data = request.data
        seat_code = (data.get("seat_code") or "").strip()
        if not seat_code:
            return Response({"detail": "Seat code is required."}, status=status.HTTP_400_BAD_REQUEST)
        if SeatAllocation.objects.filter(dashboard=dashboard, seat_code__iexact=seat_code).exists():
            return Response({"detail": f"Seat '{seat_code}' already exists on this dashboard."}, status=status.HTTP_400_BAD_REQUEST)

        occupant_user = None
        if data.get("occupant_user_id"):
            occupant_user = User.objects.filter(pk=data.get("occupant_user_id")).first()

        agenda_item = None
        if data.get("agenda_item_id"):
            agenda_item = AgendaItem.objects.filter(pk=data.get("agenda_item_id"), dashboard=dashboard).first()

        seat = SeatAllocation.objects.create(
            dashboard=dashboard,
            seat_code=seat_code,
            zone=(data.get("zone") or "").strip(),
            capacity=max(1, int(data.get("capacity") or 1)),
            status=data.get("status") or "available",
            occupant_name=(data.get("occupant_name") or "").strip(),
            occupant_user=occupant_user,
            agenda_item=agenda_item,
            notes=(data.get("notes") or "").strip(),
            updated_by=request.user,
        )
        return Response(_serialize_seat(seat), status=status.HTTP_201_CREATED)


class SeatAllocationDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def put(self, request, identifier, seat_id):
        return self._update(request, identifier, seat_id)

    def patch(self, request, identifier, seat_id):
        return self._update(request, identifier, seat_id)

    def _update(self, request, identifier, seat_id):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        _, err = _check_module_and_action(request.user, dashboard, "seating_management", "can_edit")
        if err:
            return err
        seat = SeatAllocation.objects.filter(pk=seat_id, dashboard=dashboard).first()
        if not seat:
            return Response({"detail": "Seat allocation not found."}, status=status.HTTP_404_NOT_FOUND)

        data = request.data
        if "seat_code" in data:
            code = (data.get("seat_code") or "").strip()
            if not code:
                return Response({"detail": "Seat code cannot be empty."}, status=status.HTTP_400_BAD_REQUEST)
            if SeatAllocation.objects.filter(dashboard=dashboard, seat_code__iexact=code).exclude(pk=seat.pk).exists():
                return Response({"detail": f"Seat '{code}' already exists."}, status=status.HTTP_400_BAD_REQUEST)
            seat.seat_code = code
        if "zone" in data:
            seat.zone = (data.get("zone") or "").strip()
        if "capacity" in data:
            seat.capacity = max(1, int(data.get("capacity") or 1))
        if "status" in data:
            seat.status = data.get("status") or seat.status
        if "occupant_name" in data:
            seat.occupant_name = (data.get("occupant_name") or "").strip()
        if "occupant_user_id" in data:
            seat.occupant_user = User.objects.filter(pk=data.get("occupant_user_id")).first() if data.get("occupant_user_id") else None
        if "agenda_item_id" in data:
            seat.agenda_item = AgendaItem.objects.filter(pk=data.get("agenda_item_id"), dashboard=dashboard).first() if data.get("agenda_item_id") else None
        if "notes" in data:
            seat.notes = (data.get("notes") or "").strip()
        seat.updated_by = request.user
        seat.save()
        return Response(_serialize_seat(seat))

    def delete(self, request, identifier, seat_id):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        _, err = _check_module_and_action(request.user, dashboard, "seating_management", "can_delete")
        if err:
            return err
        seat = SeatAllocation.objects.filter(pk=seat_id, dashboard=dashboard).first()
        if not seat:
            return Response({"detail": "Seat allocation not found."}, status=status.HTTP_404_NOT_FOUND)
        seat.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class DashboardTaskListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, identifier):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        _, err = _check_module_and_action(request.user, dashboard, "custom_tasks", "can_view")
        if err:
            return err
        tasks = dashboard.tasks.select_related("assigned_to", "created_by").all()
        return Response({"tasks": [_serialize_task(t) for t in tasks]})

    def post(self, request, identifier):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        _, err = _check_module_and_action(request.user, dashboard, "custom_tasks", "can_create")
        if err:
            return err

        data = request.data
        title = (data.get("title") or "").strip()
        if not title:
            return Response({"detail": "Task title is required."}, status=status.HTTP_400_BAD_REQUEST)

        due_date, err_due = _parse_optional_date(data.get("due_date"))
        if err_due:
            return Response({"detail": err_due}, status=status.HTTP_400_BAD_REQUEST)

        assigned_to = None
        if data.get("assigned_to_id"):
            assigned_to = User.objects.filter(pk=data.get("assigned_to_id")).first()

        task = DashboardTask.objects.create(
            dashboard=dashboard,
            title=title,
            details=(data.get("details") or "").strip(),
            status=data.get("status") or "todo",
            priority=data.get("priority") or "medium",
            assigned_to=assigned_to,
            due_date=due_date,
            created_by=request.user,
        )
        return Response(_serialize_task(task), status=status.HTTP_201_CREATED)


class DashboardTaskDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def put(self, request, identifier, task_id):
        return self._update(request, identifier, task_id)

    def patch(self, request, identifier, task_id):
        return self._update(request, identifier, task_id)

    def _update(self, request, identifier, task_id):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        _, err = _check_module_and_action(request.user, dashboard, "custom_tasks", "can_edit")
        if err:
            return err
        task = DashboardTask.objects.filter(pk=task_id, dashboard=dashboard).first()
        if not task:
            return Response({"detail": "Task not found."}, status=status.HTTP_404_NOT_FOUND)

        data = request.data
        if "title" in data:
            title = (data.get("title") or "").strip()
            if not title:
                return Response({"detail": "Task title cannot be empty."}, status=status.HTTP_400_BAD_REQUEST)
            task.title = title
        if "details" in data:
            task.details = (data.get("details") or "").strip()
        if "status" in data:
            task.status = data.get("status") or task.status
        if "priority" in data:
            task.priority = data.get("priority") or task.priority
        if "due_date" in data:
            due_date, err_due = _parse_optional_date(data.get("due_date"))
            if err_due:
                return Response({"detail": err_due}, status=status.HTTP_400_BAD_REQUEST)
            task.due_date = due_date
        if "assigned_to_id" in data:
            task.assigned_to = User.objects.filter(pk=data.get("assigned_to_id")).first() if data.get("assigned_to_id") else None
        task.save()
        return Response(_serialize_task(task))

    def delete(self, request, identifier, task_id):
        dashboard = _get_dashboard(identifier)
        if not dashboard:
            return Response({"detail": "External dashboard not found."}, status=status.HTTP_404_NOT_FOUND)
        _, err = _check_module_and_action(request.user, dashboard, "custom_tasks", "can_delete")
        if err:
            return err
        task = DashboardTask.objects.filter(pk=task_id, dashboard=dashboard).first()
        if not task:
            return Response({"detail": "Task not found."}, status=status.HTTP_404_NOT_FOUND)
        task.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
