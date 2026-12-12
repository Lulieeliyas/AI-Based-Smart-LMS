from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import (
    ConfigurationVersion,
    DashboardConfig,
    DashboardPage,
    DashboardWidget,
    Module,
    ModuleFeature,
    NavigationItem,
    PageComponent,
    Permission,
    PermissionGroup,
    RbacCategory,
    Role,
    RolePermission,
    UserRole,
    WorkspaceRecord,
)
from .permissions import IsRbacAdmin
from .serializers import (
    ConfigurationVersionSerializer,
    DashboardConfigSerializer,
    DashboardPageSerializer,
    ModuleSerializer,
    NavigationItemSerializer,
    PermissionGroupSerializer,
    PermissionSerializer,
    RbacCategorySerializer,
    RoleSerializer,
    WorkspaceRecordSerializer,
)
from .services import (
    ALL_ACTIONS,
    PAGE_TEMPLATES,
    WIDGET_LIBRARY,
    create_configuration_version,
    ensure_rbac_seeded,
    get_permission_scope,
    get_user_active_roles,
    get_user_permission_map,
    get_user_workspace_payload,
    log_rbac_audit,
    restore_configuration_version,
    user_has_permission,
)

User = get_user_model()


class RbacCategoryViewSet(viewsets.ModelViewSet):
    serializer_class = RbacCategorySerializer
    permission_classes = [IsAuthenticated, IsRbacAdmin]
    pagination_class = None

    def get_queryset(self):
        ensure_rbac_seeded()
        qs = RbacCategory.objects.all()
        scope = self.request.query_params.get('scope')
        if scope in ('role', 'module'):
            qs = qs.filter(Q(scope=scope) | Q(scope='both'))
        return qs

    def perform_create(self, serializer):
        category = serializer.save()
        log_rbac_audit(
            self.request.user,
            'RBAC_CATEGORY_CREATED',
            f'Category:{category.slug}',
            {'name': category.name, 'scope': category.scope},
            request=self.request,
        )

    def perform_update(self, serializer):
        category = serializer.save()
        log_rbac_audit(
            self.request.user,
            'RBAC_CATEGORY_UPDATED',
            f'Category:{category.slug}',
            {'name': category.name, 'scope': category.scope, 'is_active': category.is_active},
            request=self.request,
        )

    def destroy(self, request, *args, **kwargs):
        category = self.get_object()
        if category.is_system:
            return Response(
                {'detail': 'Built-in system categories cannot be deleted. You can deactivate them instead.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        log_rbac_audit(
            request.user,
            'RBAC_CATEGORY_DELETED',
            f'Category:{category.slug}',
            {'name': category.name},
            request=request,
        )
        return super().destroy(request, *args, **kwargs)


class RoleViewSet(viewsets.ModelViewSet):
    serializer_class = RoleSerializer
    permission_classes = [IsAuthenticated, IsRbacAdmin]
    pagination_class = None

    def get_queryset(self):
        ensure_rbac_seeded()
        qs = Role.objects.prefetch_related('role_permissions__permission')
        search = (self.request.query_params.get('search') or '').strip()
        category = (self.request.query_params.get('category') or '').strip()
        is_active = self.request.query_params.get('is_active')

        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(slug__icontains=search)
                | Q(description__icontains=search)
            )
        if category and category != 'all':
            qs = qs.filter(category=category)
        if is_active in ('true', 'false'):
            qs = qs.filter(is_active=(is_active == 'true'))
        return qs

    def perform_create(self, serializer):
        role = serializer.save(created_by=self.request.user)
        if not role.default_route:
            role.default_route = f'/workspace'
            role.save(update_fields=['default_route'])
        create_configuration_version('role', role, user=self.request.user, note='Initial role creation')
        log_rbac_audit(
            self.request.user,
            'RBAC_ROLE_CREATED',
            role.name,
            {'role_id': role.id, 'slug': role.slug},
            request=self.request,
        )

    def perform_update(self, serializer):
        instance = self.get_object()
        if instance.slug == 'admin' and serializer.validated_data.get('is_active') is False:
            raise ValidationError({'is_active': 'The built-in System Administrator role cannot be deactivated.'})
        role = serializer.save()
        create_configuration_version('role', role, user=self.request.user, note='Role updated')
        log_rbac_audit(
            self.request.user,
            'RBAC_ROLE_UPDATED',
            role.name,
            {'role_id': role.id, 'slug': role.slug},
            request=self.request,
        )

    def destroy(self, request, *args, **kwargs):
        role = self.get_object()
        if role.is_system:
            return Response(
                {'detail': 'Essential built-in system roles cannot be deleted.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        role_name = role.name
        role_id = role.id
        role.delete()
        log_rbac_audit(
            request.user,
            'RBAC_ROLE_DELETED',
            role_name,
            {'role_id': role_id},
            request=request,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['post'])
    @transaction.atomic
    def duplicate(self, request, pk=None):
        source = self.get_object()
        base_name = (request.data.get('name') or f'{source.name} Copy').strip()
        candidate = base_name
        idx = 1
        while Role.objects.filter(name=candidate).exists():
            idx += 1
            candidate = f'{base_name} ({idx})'

        new_role = Role.objects.create(
            name=candidate,
            description=source.description,
            category='custom' if source.is_system else source.category,
            responsibilities=list(source.responsibilities or []),
            access_level=source.access_level,
            is_system=False,
            is_active=True,
            default_route='/workspace',
            created_by=request.user,
        )
        for rp in source.role_permissions.all():
            RolePermission.objects.create(
                role=new_role,
                permission=rp.permission,
                scope=rp.scope,
                granted_by=request.user,
            )
        create_configuration_version('role', new_role, user=request.user, note=f'Duplicated from {source.slug}')
        log_rbac_audit(
            request.user,
            'RBAC_ROLE_DUPLICATED',
            new_role.name,
            {'source_role_id': source.id, 'new_role_id': new_role.id},
            request=request,
        )
        return Response(RoleSerializer(new_role).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    @transaction.atomic
    def set_permissions(self, request, pk=None):
        role = self.get_object()
        items = request.data.get('permissions')
        if not isinstance(items, list):
            return Response(
                {'detail': 'permissions must be a list of permission IDs, codes, or {permission, scope} objects.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        resolved = []
        for entry in items:
            scope = 'all'
            if isinstance(entry, dict):
                perm_ref = entry.get('permission') or entry.get('id') or entry.get('code')
                scope = entry.get('scope', 'all')
            else:
                perm_ref = entry

            if scope not in ('all', 'own', 'assigned', 'department'):
                scope = 'all'

            perm = None
            if isinstance(perm_ref, int) or (isinstance(perm_ref, str) and perm_ref.isdigit()):
                perm = Permission.objects.filter(id=int(perm_ref)).first()
            elif isinstance(perm_ref, str):
                perm = Permission.objects.filter(code=perm_ref).first()
            if perm:
                resolved.append((perm, scope))

        # Protect admin role from losing system-critical admin_panel.manage
        if role.slug == 'admin':
            admin_manage = Permission.objects.filter(code='admin_panel.manage').first()
            if admin_manage and all(p.id != admin_manage.id for p, _ in resolved):
                resolved.append((admin_manage, 'all'))

        role.role_permissions.all().delete()
        seen = set()
        for perm, scope in resolved:
            if perm.id in seen:
                continue
            seen.add(perm.id)
            RolePermission.objects.create(
                role=role,
                permission=perm,
                scope=scope,
                granted_by=request.user,
            )

        create_configuration_version('role', role, user=request.user, note='Permissions updated')
        log_rbac_audit(
            request.user,
            'RBAC_ROLE_PERMISSIONS_UPDATED',
            role.name,
            {'role_id': role.id, 'permission_count': len(seen)},
            request=request,
        )
        return Response(RoleSerializer(role).data, status=status.HTTP_200_OK)


class ModuleViewSet(viewsets.ModelViewSet):
    serializer_class = ModuleSerializer
    permission_classes = [IsAuthenticated, IsRbacAdmin]
    pagination_class = None

    def get_queryset(self):
        ensure_rbac_seeded()
        return Module.objects.prefetch_related('features').all()

    @action(detail=False, methods=['get'])
    def registry(self, request):
        ensure_rbac_seeded()
        return Response({
            'modules': ModuleSerializer(self.get_queryset(), many=True).data,
            'widgets': WIDGET_LIBRARY,
            'page_templates': PAGE_TEMPLATES,
            'actions': ALL_ACTIONS,
        })

    @action(detail=True, methods=['post'])
    def toggle_feature(self, request, pk=None):
        module = self.get_object()
        feature_id = request.data.get('feature_id')
        feature = get_object_or_404(ModuleFeature, pk=feature_id, module=module)
        feature.is_active = not feature.is_active
        feature.save(update_fields=['is_active'])
        log_rbac_audit(
            request.user,
            'RBAC_MODULE_FEATURE_TOGGLED',
            f'{module.key}.{feature.key}',
            {'is_active': feature.is_active},
            request=request,
        )
        return Response(ModuleSerializer(module).data)


class PermissionViewSet(viewsets.ModelViewSet):
    serializer_class = PermissionSerializer
    permission_classes = [IsAuthenticated, IsRbacAdmin]
    pagination_class = None

    def get_queryset(self):
        ensure_rbac_seeded()
        qs = Permission.objects.select_related('module', 'feature').all()
        module_key = (self.request.query_params.get('module') or '').strip()
        action_name = (self.request.query_params.get('action') or '').strip()
        if module_key and module_key != 'all':
            qs = qs.filter(module__key=module_key)
        if action_name and action_name != 'all':
            qs = qs.filter(action=action_name)
        return qs

    def perform_create(self, serializer):
        perm = serializer.save(is_system=False)
        log_rbac_audit(
            self.request.user,
            'RBAC_PERMISSION_CREATED',
            perm.code,
            {'permission_id': perm.id},
            request=self.request,
        )


class PermissionGroupViewSet(viewsets.ModelViewSet):
    serializer_class = PermissionGroupSerializer
    permission_classes = [IsAuthenticated, IsRbacAdmin]
    pagination_class = None

    def get_queryset(self):
        ensure_rbac_seeded()
        return PermissionGroup.objects.prefetch_related('permissions').all()

    def perform_create(self, serializer):
        group = serializer.save(created_by=self.request.user)
        log_rbac_audit(
            self.request.user,
            'RBAC_PERMISSION_GROUP_CREATED',
            group.name,
            {'group_id': group.id},
            request=self.request,
        )

    @action(detail=True, methods=['post'])
    @transaction.atomic
    def apply_to_role(self, request, pk=None):
        group = self.get_object()
        role_id = request.data.get('role_id')
        scope = request.data.get('scope', 'all')
        role = get_object_or_404(Role, pk=role_id)

        added = 0
        for perm in group.permissions.all():
            _, created = RolePermission.objects.get_or_create(
                role=role,
                permission=perm,
                defaults={'scope': scope, 'granted_by': request.user},
            )
            if created:
                added += 1

        create_configuration_version('role', role, user=request.user, note=f'Applied group {group.name}')
        log_rbac_audit(
            request.user,
            'RBAC_GROUP_APPLIED_TO_ROLE',
            f'{group.name} -> {role.name}',
            {'added': added},
            request=request,
        )
        return Response({'role': RoleSerializer(role).data, 'added': added})


class DashboardConfigViewSet(viewsets.ModelViewSet):
    serializer_class = DashboardConfigSerializer
    permission_classes = [IsAuthenticated, IsRbacAdmin]
    pagination_class = None

    def get_queryset(self):
        ensure_rbac_seeded()
        return DashboardConfig.objects.select_related('role').prefetch_related(
            'widgets', 'widgets__required_permission'
        ).all()

    def perform_create(self, serializer):
        dashboard = serializer.save(created_by=self.request.user)
        if dashboard.is_default and dashboard.role_id:
            DashboardConfig.objects.filter(role_id=dashboard.role_id).exclude(pk=dashboard.pk).update(is_default=False)
        create_configuration_version('dashboard', dashboard, user=self.request.user, note='Dashboard created')
        log_rbac_audit(
            self.request.user,
            'RBAC_DASHBOARD_CREATED',
            dashboard.name,
            {'dashboard_id': dashboard.id, 'slug': dashboard.slug},
            request=self.request,
        )

    def perform_update(self, serializer):
        dashboard = serializer.save()
        if dashboard.is_default and dashboard.role_id:
            DashboardConfig.objects.filter(role_id=dashboard.role_id).exclude(pk=dashboard.pk).update(is_default=False)
        create_configuration_version('dashboard', dashboard, user=self.request.user, note='Dashboard updated')
        log_rbac_audit(
            self.request.user,
            'RBAC_DASHBOARD_UPDATED',
            dashboard.name,
            {'dashboard_id': dashboard.id},
            request=self.request,
        )

    @action(detail=True, methods=['post'])
    @transaction.atomic
    def save_layout(self, request, pk=None):
        dashboard = self.get_object()
        widgets_data = request.data.get('widgets')
        if not isinstance(widgets_data, list):
            return Response({'detail': 'widgets list is required.'}, status=status.HTTP_400_BAD_REQUEST)

        if 'layout_type' in request.data:
            dashboard.layout_type = request.data['layout_type']
        if 'columns' in request.data:
            dashboard.columns = int(request.data['columns'])
        if 'title' in request.data:
            dashboard.title = request.data['title']
        if 'description' in request.data:
            dashboard.description = request.data['description']
        dashboard.save()

        dashboard.widgets.all().delete()
        for idx, w in enumerate(widgets_data):
            perm_id = w.get('required_permission')
            perm_code = w.get('required_permission_code')
            if not perm_id and perm_code:
                perm_obj = Permission.objects.filter(code=perm_code).first()
                perm_id = perm_obj.id if perm_obj else None

            DashboardWidget.objects.create(
                dashboard=dashboard,
                widget_type=w.get('widget_type', 'custom_banner'),
                title=w.get('title', 'Widget'),
                section=w.get('section', 'main'),
                column_span=max(1, min(12, int(w.get('column_span', 6)))),
                row_span=max(1, int(w.get('row_span', 1))),
                order=int(w.get('order', idx)),
                config=w.get('config') or {},
                required_permission_id=perm_id,
                is_visible=bool(w.get('is_visible', True)),
            )

        note = request.data.get('note') or 'Layout updated via Dashboard Builder'
        create_configuration_version('dashboard', dashboard, user=request.user, note=note)
        log_rbac_audit(
            request.user,
            'RBAC_DASHBOARD_LAYOUT_SAVED',
            dashboard.name,
            {'dashboard_id': dashboard.id, 'widget_count': len(widgets_data)},
            request=request,
        )
        return Response(DashboardConfigSerializer(dashboard).data)

    @action(detail=True, methods=['post'])
    @transaction.atomic
    def duplicate(self, request, pk=None):
        source = self.get_object()
        new_name = (request.data.get('name') or f'{source.name} Copy').strip()
        copy = DashboardConfig.objects.create(
            name=new_name,
            title=source.title,
            description=source.description,
            role_id=request.data.get('role') or source.role_id,
            layout_type=source.layout_type,
            columns=source.columns,
            theme=dict(source.theme or {}),
            is_default=False,
            is_published=False,
            is_active=True,
            created_by=request.user,
        )
        for w in source.widgets.order_by('order', 'id'):
            DashboardWidget.objects.create(
                dashboard=copy,
                widget_type=w.widget_type,
                title=w.title,
                section=w.section,
                column_span=w.column_span,
                row_span=w.row_span,
                order=w.order,
                config=dict(w.config or {}),
                required_permission=w.required_permission,
                is_visible=w.is_visible,
            )
        create_configuration_version('dashboard', copy, user=request.user, note=f'Duplicated from {source.slug}')
        return Response(DashboardConfigSerializer(copy).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def publish(self, request, pk=None):
        dashboard = self.get_object()
        dashboard.is_published = True
        dashboard.is_active = True
        dashboard.save(update_fields=['is_published', 'is_active', 'updated_at'])
        create_configuration_version('dashboard', dashboard, user=request.user, note='Published')
        log_rbac_audit(
            request.user,
            'RBAC_DASHBOARD_PUBLISHED',
            dashboard.name,
            {'dashboard_id': dashboard.id},
            request=request,
        )
        return Response(DashboardConfigSerializer(dashboard).data)

    @action(detail=True, methods=['post'])
    def unpublish(self, request, pk=None):
        dashboard = self.get_object()
        dashboard.is_published = False
        dashboard.save(update_fields=['is_published', 'updated_at'])
        log_rbac_audit(
            request.user,
            'RBAC_DASHBOARD_UNPUBLISHED',
            dashboard.name,
            {'dashboard_id': dashboard.id},
            request=request,
        )
        return Response(DashboardConfigSerializer(dashboard).data)

    @action(detail=True, methods=['get'])
    def versions(self, request, pk=None):
        dashboard = self.get_object()
        qs = ConfigurationVersion.objects.filter(entity_type='dashboard', entity_id=dashboard.id)
        return Response(ConfigurationVersionSerializer(qs, many=True).data)

    @action(detail=True, methods=['post'])
    def restore_version(self, request, pk=None):
        dashboard = self.get_object()
        version_id = request.data.get('version_id')
        version_obj = get_object_or_404(
            ConfigurationVersion,
            pk=version_id,
            entity_type='dashboard',
            entity_id=dashboard.id,
        )
        restored = restore_configuration_version(version_obj, user=request.user)
        log_rbac_audit(
            request.user,
            'RBAC_DASHBOARD_VERSION_RESTORED',
            dashboard.name,
            {'dashboard_id': dashboard.id, 'version_number': version_obj.version_number},
            request=request,
        )
        return Response(DashboardConfigSerializer(restored).data)


class DashboardPageViewSet(viewsets.ModelViewSet):
    serializer_class = DashboardPageSerializer
    permission_classes = [IsAuthenticated, IsRbacAdmin]
    pagination_class = None

    def get_queryset(self):
        ensure_rbac_seeded()
        return DashboardPage.objects.select_related('dashboard').prefetch_related(
            'required_permissions', 'components', 'components__required_permission'
        ).all()

    def perform_create(self, serializer):
        page = serializer.save(created_by=self.request.user)
        create_configuration_version('page', page, user=self.request.user, note='Page created')
        log_rbac_audit(
            self.request.user,
            'RBAC_PAGE_CREATED',
            page.title,
            {'page_id': page.id, 'slug': page.slug},
            request=self.request,
        )

    def perform_update(self, serializer):
        page = serializer.save()
        create_configuration_version('page', page, user=self.request.user, note='Page updated')
        log_rbac_audit(
            self.request.user,
            'RBAC_PAGE_UPDATED',
            page.title,
            {'page_id': page.id},
            request=self.request,
        )

    @action(detail=True, methods=['post'])
    @transaction.atomic
    def save_components(self, request, pk=None):
        page = self.get_object()
        components_data = request.data.get('components')
        if not isinstance(components_data, list):
            return Response({'detail': 'components list is required.'}, status=status.HTTP_400_BAD_REQUEST)

        if 'template' in request.data:
            page.template = request.data['template']
        if 'title' in request.data:
            page.title = request.data['title']
        if 'description' in request.data:
            page.description = request.data['description']
        if 'is_landing_page' in request.data:
            page.is_landing_page = bool(request.data['is_landing_page'])
        if 'is_visible' in request.data:
            page.is_visible = bool(request.data['is_visible'])
        page.save()

        if 'required_permissions' in request.data and isinstance(request.data['required_permissions'], list):
            page.required_permissions.set(request.data['required_permissions'])

        page.components.all().delete()
        for idx, c in enumerate(components_data):
            perm_id = c.get('required_permission')
            perm_code = c.get('required_permission_code')
            if not perm_id and perm_code:
                perm_obj = Permission.objects.filter(code=perm_code).first()
                perm_id = perm_obj.id if perm_obj else None

            PageComponent.objects.create(
                page=page,
                component_type=c.get('component_type', 'custom_banner'),
                title=c.get('title', 'Component'),
                section=c.get('section', 'main'),
                column_span=max(1, min(12, int(c.get('column_span', 12)))),
                order=int(c.get('order', idx)),
                config=c.get('config') or {},
                required_permission_id=perm_id,
                is_visible=bool(c.get('is_visible', True)),
            )

        create_configuration_version('page', page, user=request.user, note='Page components updated')
        log_rbac_audit(
            request.user,
            'RBAC_PAGE_COMPONENTS_SAVED',
            page.title,
            {'page_id': page.id, 'component_count': len(components_data)},
            request=request,
        )
        return Response(DashboardPageSerializer(page).data)

    @action(detail=True, methods=['post'])
    def publish(self, request, pk=None):
        page = self.get_object()
        page.is_published = True
        page.is_active = True
        page.save(update_fields=['is_published', 'is_active', 'updated_at'])
        create_configuration_version('page', page, user=request.user, note='Published')
        log_rbac_audit(
            request.user,
            'RBAC_PAGE_PUBLISHED',
            page.title,
            {'page_id': page.id},
            request=request,
        )
        return Response(DashboardPageSerializer(page).data)

    @action(detail=True, methods=['post'])
    def unpublish(self, request, pk=None):
        page = self.get_object()
        page.is_published = False
        page.save(update_fields=['is_published', 'updated_at'])
        return Response(DashboardPageSerializer(page).data)

    @action(detail=True, methods=['get'])
    def versions(self, request, pk=None):
        page = self.get_object()
        qs = ConfigurationVersion.objects.filter(entity_type='page', entity_id=page.id)
        return Response(ConfigurationVersionSerializer(qs, many=True).data)

    @action(detail=True, methods=['post'])
    def restore_version(self, request, pk=None):
        page = self.get_object()
        version_id = request.data.get('version_id')
        version_obj = get_object_or_404(
            ConfigurationVersion,
            pk=version_id,
            entity_type='page',
            entity_id=page.id,
        )
        restored = restore_configuration_version(version_obj, user=request.user)
        return Response(DashboardPageSerializer(restored).data)


class NavigationItemViewSet(viewsets.ModelViewSet):
    serializer_class = NavigationItemSerializer
    permission_classes = [IsAuthenticated, IsRbacAdmin]
    pagination_class = None

    def get_queryset(self):
        ensure_rbac_seeded()
        return NavigationItem.objects.select_related('role', 'required_permission', 'dashboard', 'page').all()

    def perform_create(self, serializer):
        item = serializer.save()
        log_rbac_audit(
            self.request.user,
            'RBAC_NAVIGATION_CREATED',
            item.label,
            {'nav_id': item.id, 'path': item.path},
            request=self.request,
        )

    def perform_update(self, serializer):
        item = serializer.save()
        log_rbac_audit(
            self.request.user,
            'RBAC_NAVIGATION_UPDATED',
            item.label,
            {'nav_id': item.id, 'path': item.path},
            request=self.request,
        )

    @action(detail=False, methods=['post'])
    @transaction.atomic
    def reorder(self, request):
        ordered_ids = request.data.get('ordered_ids') or []
        for idx, item_id in enumerate(ordered_ids):
            NavigationItem.objects.filter(pk=item_id).update(order=idx)
        return Response({'updated': len(ordered_ids)})


class UserRoleAssignmentView(APIView):
    permission_classes = [IsAuthenticated, IsRbacAdmin]

    def get(self, request):
        ensure_rbac_seeded()
        search = (request.query_params.get('search') or '').strip()
        role_slug = (request.query_params.get('role') or '').strip()

        users = User.objects.all().order_by('username')
        if search:
            users = users.filter(
                Q(username__icontains=search)
                | Q(email__icontains=search)
                | Q(first_name__icontains=search)
                | Q(last_name__icontains=search)
            )
        if role_slug and role_slug != 'all':
            users = users.filter(
                Q(role=role_slug)
                | Q(rbac_user_roles__role__slug=role_slug, rbac_user_roles__is_active=True)
            ).distinct()

        rows = []
        for u in users[:200]:
            active_roles = get_user_active_roles(u)
            assignments = UserRole.objects.filter(user=u, is_active=True).select_related('role')
            rows.append({
                'id': str(u.id),
                'username': u.username,
                'email': u.email,
                'full_name': u.get_full_name(),
                'legacy_role': u.role,
                'is_active': u.is_active,
                'roles': [
                    {
                        'id': r.id,
                        'name': r.name,
                        'slug': r.slug,
                        'is_primary': any(a.role_id == r.id and a.is_primary for a in assignments),
                    }
                    for r in active_roles
                ],
                'permission_count': len(get_user_permission_map(u)),
            })
        return Response({'users': rows})

    @transaction.atomic
    def post(self, request):
        ensure_rbac_seeded()
        user_id = request.data.get('user_id')
        role_ids = request.data.get('role_ids')
        primary_role_id = request.data.get('primary_role_id')
        is_active = request.data.get('is_active')

        target_user = get_object_or_404(User, pk=user_id)

        if is_active is not None:
            if target_user == request.user and not bool(is_active):
                return Response(
                    {'detail': 'You cannot deactivate your own account.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            target_user.is_active = bool(is_active)
            target_user.save(update_fields=['is_active'])

        if isinstance(role_ids, list):
            roles = list(Role.objects.filter(id__in=role_ids, is_active=True))
            if not roles:
                return Response(
                    {'detail': 'At least one active role must be selected.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Prevent removing admin from self
            if target_user == request.user and getattr(target_user, 'role', '') == 'admin':
                if not any(r.slug == 'admin' for r in roles):
                    return Response(
                        {'detail': 'You cannot remove your own Administrator role.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

            UserRole.objects.filter(user=target_user).delete()
            resolved_primary = None
            if primary_role_id and any(r.id == int(primary_role_id) for r in roles):
                resolved_primary = int(primary_role_id)
            else:
                resolved_primary = roles[0].id

            for role in roles:
                UserRole.objects.create(
                    user=target_user,
                    role=role,
                    is_primary=(role.id == resolved_primary),
                    is_active=True,
                    assigned_by=request.user,
                )

            primary_obj = next((r for r in roles if r.id == resolved_primary), roles[0])
            legacy_choices = {choice[0] for choice in User.ROLE_CHOICES}
            if primary_obj.slug in legacy_choices:
                target_user.role = primary_obj.slug
                target_user.save(update_fields=['role'])

            log_rbac_audit(
                request.user,
                'RBAC_USER_ROLES_ASSIGNED',
                target_user.username,
                {
                    'target_user_id': str(target_user.id),
                    'role_ids': [r.id for r in roles],
                    'primary_role_id': resolved_primary,
                },
                request=request,
            )

        workspace = get_user_workspace_payload(target_user)
        return Response({
            'user_id': str(target_user.id),
            'username': target_user.username,
            'is_active': target_user.is_active,
            'workspace': workspace,
        })


class UserEffectiveWorkspaceView(APIView):
    permission_classes = [IsAuthenticated, IsRbacAdmin]

    def get(self, request, user_id):
        target_user = get_object_or_404(User, pk=user_id)
        return Response(get_user_workspace_payload(target_user))


class MyWorkspaceView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(get_user_workspace_payload(request.user))


class RuntimeDashboardDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, slug):
        ensure_rbac_seeded()
        dashboard = get_object_or_404(
            DashboardConfig.objects.select_related('role').prefetch_related(
                'widgets', 'widgets__required_permission'
            ),
            slug=slug,
            is_active=True,
        )
        roles = get_user_active_roles(request.user)
        role_ids = {r.id for r in roles}
        is_admin = any(r.slug == 'admin' for r in roles) or getattr(request.user, 'is_superuser', False)
        is_preview = str(request.query_params.get('preview', '')).lower() in ('1', 'true')

        if not is_admin:
            if not dashboard.is_published:
                raise PermissionDenied('This dashboard is not published.')
            if dashboard.role_id and dashboard.role_id not in role_ids:
                raise PermissionDenied('You do not have access to this dashboard.')
        elif not dashboard.is_published and not is_preview:
            raise PermissionDenied('This dashboard is currently unpublished.')

        perm_map = get_user_permission_map(request.user)
        data = DashboardConfigSerializer(dashboard).data
        data['widgets'] = [
            w for w in data.get('widgets', [])
            if w.get('is_visible', True)
            and (
                is_admin
                or not w.get('required_permission_code')
                or w['required_permission_code'] in perm_map
            )
        ]
        return Response(data)


class RuntimePageDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, slug):
        ensure_rbac_seeded()
        page = get_object_or_404(
            DashboardPage.objects.select_related('dashboard').prefetch_related(
                'required_permissions', 'components', 'components__required_permission'
            ),
            slug=slug,
            is_active=True,
        )
        roles = get_user_active_roles(request.user)
        role_ids = {r.id for r in roles}
        is_admin = any(r.slug == 'admin' for r in roles) or getattr(request.user, 'is_superuser', False)
        perm_map = get_user_permission_map(request.user)
        is_preview = str(request.query_params.get('preview', '')).lower() in ('1', 'true')

        if not is_admin:
            if not page.is_published:
                raise PermissionDenied('This page is not published.')
            if page.dashboard_id and page.dashboard.role_id and page.dashboard.role_id not in role_ids:
                raise PermissionDenied('You do not have access to this page.')
            req_codes = [p.code for p in page.required_permissions.all()]
            if req_codes and not any(c in perm_map for c in req_codes):
                raise PermissionDenied('You do not have permission to view this page.')
        elif not page.is_published and not is_preview:
            raise PermissionDenied('This page is currently unpublished.')

        data = DashboardPageSerializer(page).data
        data['components'] = [
            c for c in data.get('components', [])
            if c.get('is_visible', True)
            and (
                is_admin
                or not c.get('required_permission_code')
                or c['required_permission_code'] in perm_map
            )
        ]
        return Response(data)


class WorkspaceRecordViewSet(viewsets.ModelViewSet):
    """
    Dynamic record CRUD + upload + approve + publish + archive endpoint
    enforcing granular module permissions (<module_key>.<action>).
    """

    serializer_class = WorkspaceRecordSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def _module_key(self, obj=None):
        if obj is not None:
            return obj.module_key
        return (
            self.request.data.get('module_key')
            or self.request.query_params.get('module_key')
            or 'workspace'
        )

    def _require_module_action(self, module_key, action_name):
        code = f'{module_key}.{action_name}'
        if not user_has_permission(self.request.user, code):
            raise PermissionDenied(f"Missing required permission: '{code}'.")

    def get_queryset(self):
        ensure_rbac_seeded()
        user = self.request.user
        module_key = (self.request.query_params.get('module_key') or '').strip()
        status_param = (self.request.query_params.get('status') or '').strip()

        qs = WorkspaceRecord.objects.select_related('created_by', 'assigned_to', 'role_context')

        if module_key:
            self._require_module_action(module_key, 'view')
            qs = qs.filter(module_key=module_key)
            scope = get_permission_scope(user, f'{module_key}.view')
            if scope == 'own':
                qs = qs.filter(created_by=user)
            elif scope == 'assigned':
                qs = qs.filter(Q(created_by=user) | Q(assigned_to=user))
        else:
            # Filter to only modules the user can view
            perm_map = get_user_permission_map(user)
            allowed_modules = [
                code.split('.')[0]
                for code in perm_map
                if code.endswith('.view')
            ]
            qs = qs.filter(module_key__in=allowed_modules)

        if status_param and status_param != 'all':
            qs = qs.filter(status=status_param)
        return qs

    def perform_create(self, serializer):
        module_key = self._module_key()
        self._require_module_action(module_key, 'create')
        if self.request.FILES.get('file'):
            self._require_module_action(module_key, 'upload')
        record = serializer.save(created_by=self.request.user)
        log_rbac_audit(
            self.request.user,
            'WORKSPACE_RECORD_CREATED',
            record.title,
            {'module_key': record.module_key, 'record_id': record.id},
            request=self.request,
        )

    def perform_update(self, serializer):
        instance = self.get_object()
        module_key = instance.module_key
        self._require_module_action(module_key, 'edit')
        if self.request.FILES.get('file'):
            self._require_module_action(module_key, 'upload')
        record = serializer.save()
        log_rbac_audit(
            self.request.user,
            'WORKSPACE_RECORD_UPDATED',
            record.title,
            {'module_key': record.module_key, 'record_id': record.id},
            request=self.request,
        )

    def perform_destroy(self, instance):
        self._require_module_action(instance.module_key, 'delete')
        record_id = instance.id
        title = instance.title
        module_key = instance.module_key
        instance.delete()
        log_rbac_audit(
            self.request.user,
            'WORKSPACE_RECORD_DELETED',
            title,
            {'module_key': module_key, 'record_id': record_id},
            request=self.request,
        )

    @action(detail=True, methods=['post'])
    def transition(self, request, pk=None):
        record = self.get_object()
        target_status = (request.data.get('status') or '').strip().lower()
        action_map = {
            'approved': 'approve',
            'rejected': 'approve',
            'published': 'publish',
            'draft': 'publish',
            'archived': 'archive',
        }
        required_action = action_map.get(target_status)
        if not required_action:
            return Response(
                {'detail': 'Unsupported target status.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        self._require_module_action(record.module_key, required_action)
        record.status = target_status
        record.save(update_fields=['status', 'updated_at'])
        log_rbac_audit(
            request.user,
            f'WORKSPACE_RECORD_{target_status.upper()}',
            record.title,
            {'module_key': record.module_key, 'record_id': record.id},
            request=request,
        )
        return Response(WorkspaceRecordSerializer(record, context={'request': request}).data)
