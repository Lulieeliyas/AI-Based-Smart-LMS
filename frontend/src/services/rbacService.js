import apiClient from './apiClient';

const rbacService = {
  // Runtime workspace
  getMyWorkspace: () => apiClient.get('/rbac/me/workspace/'),
  getRuntimeDashboard: (slug, preview = false) =>
    apiClient.get(`/rbac/runtime/dashboards/${slug}/${preview ? '?preview=1' : ''}`),
  getRuntimePage: (slug, preview = false) =>
    apiClient.get(`/rbac/runtime/pages/${slug}/${preview ? '?preview=1' : ''}`),

  // Categories
  listCategories: (params = {}) => apiClient.get('/rbac/categories/', { params }),
  createCategory: (data) => apiClient.post('/rbac/categories/', data),
  updateCategory: (id, data) => apiClient.patch(`/rbac/categories/${id}/`, data),
  deleteCategory: (id) => apiClient.delete(`/rbac/categories/${id}/`),

  // Registry
  getRegistry: () => apiClient.get('/rbac/modules/registry/'),
  listModules: () => apiClient.get('/rbac/modules/'),
  updateModule: (id, data) => apiClient.patch(`/rbac/modules/${id}/`, data),
  toggleModule: (id, isActive) =>
    apiClient.patch(`/rbac/modules/${id}/`, { is_active: isActive }),
  toggleModuleFeature: (moduleId, featureId) =>
    apiClient.post(`/rbac/modules/${moduleId}/toggle_feature/`, { feature_id: featureId }),

  // Roles
  listRoles: (params = {}) => apiClient.get('/rbac/roles/', { params }),
  createRole: (data) => apiClient.post('/rbac/roles/', data),
  updateRole: (id, data) => apiClient.patch(`/rbac/roles/${id}/`, data),
  deleteRole: (id) => apiClient.delete(`/rbac/roles/${id}/`),
  duplicateRole: (id, name) => apiClient.post(`/rbac/roles/${id}/duplicate/`, { name }),
  setRolePermissions: (id, permissions) =>
    apiClient.post(`/rbac/roles/${id}/set_permissions/`, { permissions }),

  // Permissions & Groups
  listPermissions: (params = {}) => apiClient.get('/rbac/permissions/', { params }),
  createPermission: (data) => apiClient.post('/rbac/permissions/', data),
  listPermissionGroups: () => apiClient.get('/rbac/permission-groups/'),
  createPermissionGroup: (data) => apiClient.post('/rbac/permission-groups/', data),
  updatePermissionGroup: (id, data) => apiClient.patch(`/rbac/permission-groups/${id}/`, data),
  deletePermissionGroup: (id) => apiClient.delete(`/rbac/permission-groups/${id}/`),
  applyGroupToRole: (groupId, roleId, scope = 'all') =>
    apiClient.post(`/rbac/permission-groups/${groupId}/apply_to_role/`, {
      role_id: roleId,
      scope,
    }),

  // Dashboard Builder
  listDashboards: () => apiClient.get('/rbac/dashboards/'),
  createDashboard: (data) => apiClient.post('/rbac/dashboards/', data),
  updateDashboard: (id, data) => apiClient.patch(`/rbac/dashboards/${id}/`, data),
  deleteDashboard: (id) => apiClient.delete(`/rbac/dashboards/${id}/`),
  saveDashboardLayout: (id, payload) =>
    apiClient.post(`/rbac/dashboards/${id}/save_layout/`, payload),
  duplicateDashboard: (id, name, role) =>
    apiClient.post(`/rbac/dashboards/${id}/duplicate/`, { name, role }),
  publishDashboard: (id) => apiClient.post(`/rbac/dashboards/${id}/publish/`),
  unpublishDashboard: (id) => apiClient.post(`/rbac/dashboards/${id}/unpublish/`),
  getDashboardVersions: (id) => apiClient.get(`/rbac/dashboards/${id}/versions/`),
  restoreDashboardVersion: (id, versionId) =>
    apiClient.post(`/rbac/dashboards/${id}/restore_version/`, { version_id: versionId }),

  // Page Builder
  listPages: () => apiClient.get('/rbac/pages/'),
  createPage: (data) => apiClient.post('/rbac/pages/', data),
  updatePage: (id, data) => apiClient.patch(`/rbac/pages/${id}/`, data),
  deletePage: (id) => apiClient.delete(`/rbac/pages/${id}/`),
  savePageComponents: (id, payload) =>
    apiClient.post(`/rbac/pages/${id}/save_components/`, payload),
  publishPage: (id) => apiClient.post(`/rbac/pages/${id}/publish/`),
  unpublishPage: (id) => apiClient.post(`/rbac/pages/${id}/unpublish/`),
  getPageVersions: (id) => apiClient.get(`/rbac/pages/${id}/versions/`),
  restorePageVersion: (id, versionId) =>
    apiClient.post(`/rbac/pages/${id}/restore_version/`, { version_id: versionId }),

  // Navigation
  listNavigation: () => apiClient.get('/rbac/navigation/'),
  createNavigationItem: (data) => apiClient.post('/rbac/navigation/', data),
  updateNavigationItem: (id, data) => apiClient.patch(`/rbac/navigation/${id}/`, data),
  deleteNavigationItem: (id) => apiClient.delete(`/rbac/navigation/${id}/`),
  reorderNavigation: (orderedIds) =>
    apiClient.post('/rbac/navigation/reorder/', { ordered_ids: orderedIds }),

  // User-Role Assignment
  listUserRoleAssignments: (params = {}) => apiClient.get('/rbac/user-roles/', { params }),
  assignUserRoles: (payload) => apiClient.post('/rbac/user-roles/assign/', payload),
  getUserEffectiveWorkspace: (userId) =>
    apiClient.get(`/rbac/user-roles/${userId}/effective/`),

  // Dynamic Workspace Records
  listWorkspaceRecords: (params = {}) =>
    apiClient.get('/rbac/workspace-records/', { params }),
  createWorkspaceRecord: (data) => {
    if (data instanceof FormData) {
      return apiClient.post('/rbac/workspace-records/', data, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    }
    return apiClient.post('/rbac/workspace-records/', data);
  },
  updateWorkspaceRecord: (id, data) => {
    if (data instanceof FormData) {
      return apiClient.patch(`/rbac/workspace-records/${id}/`, data, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    }
    return apiClient.patch(`/rbac/workspace-records/${id}/`, data);
  },
  deleteWorkspaceRecord: (id) => apiClient.delete(`/rbac/workspace-records/${id}/`),
  transitionWorkspaceRecord: (id, targetStatus) =>
    apiClient.post(`/rbac/workspace-records/${id}/transition/`, { status: targetStatus }),
};

export default rbacService;
