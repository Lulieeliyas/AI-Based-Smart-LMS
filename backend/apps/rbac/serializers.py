from django.contrib.auth import get_user_model
from rest_framework import serializers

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

User = get_user_model()


class RbacCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = RbacCategory
        fields = [
            'id', 'name', 'slug', 'scope', 'description',
            'color', 'is_system', 'is_active', 'created_at', 'updated_at',
        ]
        read_only_fields = ['is_system', 'created_at', 'updated_at']


class ModuleFeatureSerializer(serializers.ModelSerializer):
    class Meta:
        model = ModuleFeature
        fields = ['id', 'module', 'key', 'name', 'description', 'is_active']


class ModuleSerializer(serializers.ModelSerializer):
    features = ModuleFeatureSerializer(many=True, read_only=True)

    class Meta:
        model = Module
        fields = [
            'id', 'key', 'name', 'description', 'category',
            'icon', 'route_prefix', 'is_active', 'display_order',
            'features', 'created_at', 'updated_at',
        ]


class PermissionSerializer(serializers.ModelSerializer):
    module_key = serializers.CharField(source='module.key', read_only=True)
    module_name = serializers.CharField(source='module.name', read_only=True)
    feature_key = serializers.CharField(source='feature.key', read_only=True, default=None)

    class Meta:
        model = Permission
        fields = [
            'id', 'code', 'name', 'description', 'module',
            'module_key', 'module_name', 'feature', 'feature_key',
            'action', 'is_system', 'created_at',
        ]


class PermissionGroupSerializer(serializers.ModelSerializer):
    permission_details = PermissionSerializer(source='permissions', many=True, read_only=True)

    class Meta:
        model = PermissionGroup
        fields = [
            'id', 'name', 'description', 'permissions',
            'permission_details', 'created_by', 'created_at', 'updated_at',
        ]
        read_only_fields = ['created_by', 'created_at', 'updated_at']


class RolePermissionSerializer(serializers.ModelSerializer):
    permission_code = serializers.CharField(source='permission.code', read_only=True)
    permission_name = serializers.CharField(source='permission.name', read_only=True)
    module_key = serializers.CharField(source='permission.module.key', read_only=True)
    action = serializers.CharField(source='permission.action', read_only=True)

    class Meta:
        model = RolePermission
        fields = [
            'id', 'role', 'permission', 'permission_code',
            'permission_name', 'module_key', 'action', 'scope', 'created_at',
        ]


class RoleSerializer(serializers.ModelSerializer):
    permissions = RolePermissionSerializer(source='role_permissions', many=True, read_only=True)
    permission_codes = serializers.SerializerMethodField()
    user_count = serializers.SerializerMethodField()

    class Meta:
        model = Role
        fields = [
            'id', 'name', 'slug', 'description', 'category',
            'responsibilities', 'access_level', 'is_system', 'is_active',
            'default_route', 'permissions', 'permission_codes',
            'user_count', 'created_at', 'updated_at',
        ]
        read_only_fields = ['is_system', 'created_at', 'updated_at']

    def get_permission_codes(self, obj):
        return list(obj.role_permissions.values_list('permission__code', flat=True))

    def get_user_count(self, obj):
        explicit = obj.user_assignments.filter(is_active=True).values_list('user_id', flat=True)
        legacy = User.objects.filter(role=obj.slug, is_active=True).values_list('id', flat=True)
        return len(set(list(explicit) + list(legacy)))


class DashboardWidgetSerializer(serializers.ModelSerializer):
    required_permission_code = serializers.CharField(
        source='required_permission.code',
        read_only=True,
        default=None,
    )

    class Meta:
        model = DashboardWidget
        fields = [
            'id', 'dashboard', 'widget_type', 'title', 'section',
            'column_span', 'row_span', 'order', 'config',
            'required_permission', 'required_permission_code', 'is_visible',
        ]


class DashboardConfigSerializer(serializers.ModelSerializer):
    widgets = DashboardWidgetSerializer(many=True, read_only=True)
    role_name = serializers.CharField(source='role.name', read_only=True, default=None)
    role_slug = serializers.CharField(source='role.slug', read_only=True, default=None)

    class Meta:
        model = DashboardConfig
        fields = [
            'id', 'name', 'slug', 'title', 'description',
            'role', 'role_name', 'role_slug', 'layout_type',
            'columns', 'theme', 'is_default', 'is_published',
            'is_active', 'version', 'widgets', 'created_at', 'updated_at',
        ]
        read_only_fields = ['version', 'created_at', 'updated_at']


class PageComponentSerializer(serializers.ModelSerializer):
    required_permission_code = serializers.CharField(
        source='required_permission.code',
        read_only=True,
        default=None,
    )

    class Meta:
        model = PageComponent
        fields = [
            'id', 'page', 'component_type', 'title', 'section',
            'column_span', 'order', 'config',
            'required_permission', 'required_permission_code', 'is_visible',
        ]


class DashboardPageSerializer(serializers.ModelSerializer):
    components = PageComponentSerializer(many=True, read_only=True)
    required_permission_codes = serializers.SerializerMethodField()
    dashboard_name = serializers.CharField(source='dashboard.name', read_only=True, default=None)

    class Meta:
        model = DashboardPage
        fields = [
            'id', 'dashboard', 'dashboard_name', 'title', 'slug',
            'description', 'template', 'layout_config',
            'is_landing_page', 'is_published', 'is_visible', 'is_active',
            'required_permissions', 'required_permission_codes',
            'components', 'created_at', 'updated_at',
        ]
        read_only_fields = ['created_at', 'updated_at']

    def get_required_permission_codes(self, obj):
        return list(obj.required_permissions.values_list('code', flat=True))


class NavigationItemSerializer(serializers.ModelSerializer):
    role_slug = serializers.CharField(source='role.slug', read_only=True, default=None)
    role_name = serializers.CharField(source='role.name', read_only=True, default=None)
    required_permission_code = serializers.CharField(
        source='required_permission.code',
        read_only=True,
        default=None,
    )
    children = serializers.SerializerMethodField()

    class Meta:
        model = NavigationItem
        fields = [
            'id', 'label', 'icon', 'path', 'parent', 'role', 'role_slug',
            'role_name', 'dashboard', 'page', 'required_permission',
            'required_permission_code', 'order', 'is_visible', 'is_active',
            'children',
        ]

    def get_children(self, obj):
        children = obj.children.filter(is_active=True).order_by('order', 'id')
        return NavigationItemSerializer(children, many=True).data


class ConfigurationVersionSerializer(serializers.ModelSerializer):
    created_by_username = serializers.CharField(
        source='created_by.username',
        read_only=True,
        default='system',
    )

    class Meta:
        model = ConfigurationVersion
        fields = [
            'id', 'entity_type', 'entity_id', 'version_number',
            'snapshot', 'note', 'created_by', 'created_by_username', 'created_at',
        ]


class UserRoleSerializer(serializers.ModelSerializer):
    role_name = serializers.CharField(source='role.name', read_only=True)
    role_slug = serializers.CharField(source='role.slug', read_only=True)

    class Meta:
        model = UserRole
        fields = [
            'id', 'user', 'role', 'role_name', 'role_slug',
            'is_primary', 'is_active', 'assigned_by', 'assigned_at', 'expires_at',
        ]
        read_only_fields = ['assigned_by', 'assigned_at']


class WorkspaceRecordSerializer(serializers.ModelSerializer):
    created_by_username = serializers.CharField(source='created_by.username', read_only=True)
    assigned_to_username = serializers.CharField(
        source='assigned_to.username',
        read_only=True,
        default=None,
    )
    file_url = serializers.SerializerMethodField()

    class Meta:
        model = WorkspaceRecord
        fields = [
            'id', 'module_key', 'record_type', 'title', 'description',
            'category', 'status', 'file', 'file_url', 'metadata',
            'created_by', 'created_by_username', 'assigned_to',
            'assigned_to_username', 'role_context', 'created_at', 'updated_at',
        ]
        read_only_fields = ['created_by', 'created_at', 'updated_at']

    def get_file_url(self, obj):
        if not obj.file:
            return None
        request = self.context.get('request')
        if request:
            return request.build_absolute_uri(obj.file.url)
        return obj.file.url
