from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    DashboardConfigViewSet,
    DashboardPageViewSet,
    ModuleViewSet,
    MyWorkspaceView,
    NavigationItemViewSet,
    PermissionGroupViewSet,
    PermissionViewSet,
    RbacCategoryViewSet,
    RoleViewSet,
    RuntimeDashboardDetailView,
    RuntimePageDetailView,
    UserEffectiveWorkspaceView,
    UserRoleAssignmentView,
    WorkspaceRecordViewSet,
)

router = DefaultRouter()
router.register(r'categories', RbacCategoryViewSet, basename='rbac-categories')
router.register(r'roles', RoleViewSet, basename='rbac-roles')
router.register(r'modules', ModuleViewSet, basename='rbac-modules')
router.register(r'permissions', PermissionViewSet, basename='rbac-permissions')
router.register(r'permission-groups', PermissionGroupViewSet, basename='rbac-permission-groups')
router.register(r'dashboards', DashboardConfigViewSet, basename='rbac-dashboards')
router.register(r'pages', DashboardPageViewSet, basename='rbac-pages')
router.register(r'navigation', NavigationItemViewSet, basename='rbac-navigation')
router.register(r'workspace-records', WorkspaceRecordViewSet, basename='rbac-workspace-records')

urlpatterns = [
    path('me/workspace/', MyWorkspaceView.as_view(), name='rbac-my-workspace'),
    path('runtime/dashboards/<slug:slug>/', RuntimeDashboardDetailView.as_view(), name='rbac-runtime-dashboard'),
    path('runtime/pages/<slug:slug>/', RuntimePageDetailView.as_view(), name='rbac-runtime-page'),
    path('user-roles/', UserRoleAssignmentView.as_view(), name='rbac-user-roles'),
    path('user-roles/assign/', UserRoleAssignmentView.as_view(), name='rbac-user-roles-assign'),
    path('user-roles/<uuid:user_id>/effective/', UserEffectiveWorkspaceView.as_view(), name='rbac-user-effective'),
    path('', include(router.urls)),
]
