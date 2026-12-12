from django.contrib import admin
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


@admin.register(Role)
class RoleAdmin(admin.ModelAdmin):
    list_display = ('name', 'slug', 'category', 'is_system', 'is_active', 'access_level')
    list_filter = ('category', 'is_system', 'is_active')
    search_fields = ('name', 'slug', 'description')


@admin.register(Module)
class ModuleAdmin(admin.ModelAdmin):
    list_display = ('key', 'name', 'category', 'is_active', 'display_order')
    list_filter = ('category', 'is_active')


@admin.register(Permission)
class PermissionAdmin(admin.ModelAdmin):
    list_display = ('code', 'name', 'module', 'action', 'is_system')
    list_filter = ('module', 'action', 'is_system')
    search_fields = ('code', 'name')


admin.site.register(ModuleFeature)
admin.site.register(RbacCategory)
admin.site.register(PermissionGroup)
admin.site.register(RolePermission)
admin.site.register(UserRole)
admin.site.register(DashboardConfig)
admin.site.register(DashboardWidget)
admin.site.register(DashboardPage)
admin.site.register(PageComponent)
admin.site.register(NavigationItem)
admin.site.register(ConfigurationVersion)
admin.site.register(WorkspaceRecord)
