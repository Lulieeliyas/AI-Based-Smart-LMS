import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useRbac } from '../../../context/RbacContext';
import rbacService from '../../../services/rbacService';
import RolesTab from './RolesTab';
import CategoriesTab from './CategoriesTab';
import PermissionsTab from './PermissionsTab';
import ModulesTab from './ModulesTab';
import DashboardBuilderTab from './DashboardBuilderTab';
import PageBuilderTab from './PageBuilderTab';
import NavigationBuilderTab from './NavigationBuilderTab';
import UserRolesTab from './UserRolesTab';

const TABS = [
  { key: 'roles', label: 'Role Management', icon: 'bi-person-badge' },
  { key: 'categories', label: 'Categories', icon: 'bi-tags' },
  { key: 'permissions', label: 'Permission Management', icon: 'bi-key' },
  { key: 'modules', label: 'Module & Feature Management', icon: 'bi-grid-3x3-gap' },
  { key: 'dashboards', label: 'Dashboard Builder', icon: 'bi-layout-wtf' },
  { key: 'pages', label: 'Page Builder', icon: 'bi-file-earmark-plus' },
  { key: 'navigation', label: 'Navigation Management', icon: 'bi-list-nested' },
  { key: 'users', label: 'User & Role Assignment', icon: 'bi-people' },
];

const unwrap = (res) => {
  const data = res?.data ?? res;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
};

const RbacStudioPage = () => {
  const { refreshWorkspace } = useRbac();
  const [activeTab, setActiveTab] = useState('roles');
  const [loading, setLoading] = useState(true);

  const [roles, setRoles] = useState([]);
  const [categories, setCategories] = useState([]);
  const [modules, setModules] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [permissionGroups, setPermissionGroups] = useState([]);
  const [dashboards, setDashboards] = useState([]);
  const [pages, setPages] = useState([]);
  const [navigationItems, setNavigationItems] = useState([]);
  const [widgetLibrary, setWidgetLibrary] = useState([]);
  const [pageTemplates, setPageTemplates] = useState([]);

  const loadAll = useCallback(async (syncWorkspace = false) => {
    setLoading(true);
    try {
      const results = await Promise.allSettled([
        rbacService.listRoles(),
        rbacService.listCategories(),
        rbacService.getRegistry(),
        rbacService.listPermissions(),
        rbacService.listPermissionGroups(),
        rbacService.listDashboards(),
        rbacService.listPages(),
        rbacService.listNavigation(),
      ]);

      const [
        rolesRes,
        catsRes,
        regRes,
        permsRes,
        groupsRes,
        dashRes,
        pagesRes,
        navRes,
      ] = results;

      if (rolesRes.status === 'fulfilled') setRoles(unwrap(rolesRes.value));
      if (catsRes.status === 'fulfilled') setCategories(unwrap(catsRes.value));
      if (regRes.status === 'fulfilled') {
        setModules(regRes.value.data?.modules || []);
        setWidgetLibrary(regRes.value.data?.widgets || []);
        setPageTemplates(regRes.value.data?.page_templates || []);
      }
      if (permsRes.status === 'fulfilled') setPermissions(unwrap(permsRes.value));
      if (groupsRes.status === 'fulfilled') setPermissionGroups(unwrap(groupsRes.value));
      if (dashRes.status === 'fulfilled') setDashboards(unwrap(dashRes.value));
      if (pagesRes.status === 'fulfilled') setPages(unwrap(pagesRes.value));
      if (navRes.status === 'fulfilled') setNavigationItems(unwrap(navRes.value));

      const failed = results.filter((r) => r.status === 'rejected');
      if (failed.length > 0) {
        const firstErr = failed[0].reason;
        toast.error(
          firstErr?.response?.data?.detail ||
            'Some RBAC Studio sections failed to load. Please retry.',
          { toastId: 'rbac-studio-load-error' }
        );
      }

      if (syncWorkspace) {
        await refreshWorkspace();
      }
    } finally {
      setLoading(false);
    }
  }, [refreshWorkspace]);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const handleRefresh = useCallback(() => loadAll(true), [loadAll]);

  return (
    <div className="container py-3">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h2 className="mb-1">
            <i className="bi bi-shield-lock me-2" />
            Dynamic RBAC &amp; No-Code Studio
          </h2>
          <p className="text-muted small mb-0">
            Create custom roles, configure granular permissions, design dashboards &amp; pages, and manage navigation without code changes.
          </p>
        </div>

        <div className="d-flex gap-2">
          <Link to="/admin/audit" className="btn btn-outline-dark btn-sm">
            <i className="bi bi-journal-text me-1" /> Audit Logs
          </Link>
          <button type="button" className="btn btn-outline-primary btn-sm" onClick={handleRefresh}>
            <i className="bi bi-arrow-clockwise me-1" /> Refresh
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <ul className="nav nav-tabs nav-tabs-responsive mb-4">
        {TABS.map((tab) => (
          <li key={tab.key} className="nav-item">
            <button
              type="button"
              className={`nav-link ${activeTab === tab.key ? 'active fw-bold' : ''}`}
              onClick={() => setActiveTab(tab.key)}
            >
              <i className={`bi ${tab.icon} me-1`} />
              {tab.label}
            </button>
          </li>
        ))}
      </ul>

      {loading && roles.length === 0 ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status" />
          <p className="mt-2 text-muted">Loading RBAC &amp; Builder Studio...</p>
        </div>
      ) : (
        <>
          {activeTab === 'roles' && (
            <RolesTab roles={roles} categories={categories} onRefresh={handleRefresh} />
          )}
          {activeTab === 'categories' && (
            <CategoriesTab categories={categories} onRefresh={handleRefresh} />
          )}
          {activeTab === 'permissions' && (
            <PermissionsTab
              roles={roles}
              permissions={permissions}
              permissionGroups={permissionGroups}
              modules={modules}
              onRefresh={handleRefresh}
            />
          )}
          {activeTab === 'modules' && (
            <ModulesTab modules={modules} categories={categories} onRefresh={handleRefresh} />
          )}
          {activeTab === 'dashboards' && (
            <DashboardBuilderTab
              dashboards={dashboards}
              roles={roles}
              modules={modules}
              permissions={permissions}
              widgetLibrary={widgetLibrary}
              onRefresh={handleRefresh}
            />
          )}
          {activeTab === 'pages' && (
            <PageBuilderTab
              pages={pages}
              dashboards={dashboards}
              permissions={permissions}
              widgetLibrary={widgetLibrary}
              pageTemplates={pageTemplates}
              modules={modules}
              onRefresh={handleRefresh}
            />
          )}
          {activeTab === 'navigation' && (
            <NavigationBuilderTab
              navigationItems={navigationItems}
              roles={roles}
              dashboards={dashboards}
              pages={pages}
              permissions={permissions}
              onRefresh={handleRefresh}
            />
          )}
          {activeTab === 'users' && <UserRolesTab roles={roles} />}
        </>
      )}
    </div>
  );
};

export default RbacStudioPage;
