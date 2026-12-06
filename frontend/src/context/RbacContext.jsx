import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import rbacService from '../services/rbacService';

export const RbacContext = createContext(null);

export const useRbac = () => {
  const ctx = useContext(RbacContext);
  if (!ctx) {
    throw new Error('useRbac must be used within an RbacProvider');
  }
  return ctx;
};

export const RbacProvider = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const [workspace, setWorkspace] = useState({
    roles: [],
    permissions: [],
    permission_scopes: {},
    modules: [],
    dashboards: [],
    default_dashboard: null,
    pages: [],
    navigation: [],
  });
  const [loading, setLoading] = useState(false);

  const userId = user?.id;

  const refreshWorkspace = useCallback(async () => {
    if (!isAuthenticated || !userId) {
      setWorkspace({
        roles: [],
        permissions: [],
        permission_scopes: {},
        modules: [],
        dashboards: [],
        default_dashboard: null,
        pages: [],
        navigation: [],
      });
      return null;
    }

    setLoading(true);
    try {
      const res = await rbacService.getMyWorkspace();
      const data = res?.data || {};
      const next = {
        roles: Array.isArray(data.roles) ? data.roles : [],
        permissions: Array.isArray(data.permissions) ? data.permissions : [],
        permission_scopes: data.permission_scopes || {},
        modules: Array.isArray(data.modules) ? data.modules : [],
        dashboards: Array.isArray(data.dashboards) ? data.dashboards : [],
        default_dashboard: data.default_dashboard || null,
        pages: Array.isArray(data.pages) ? data.pages : [],
        navigation: Array.isArray(data.navigation) ? data.navigation : [],
      };
      setWorkspace(next);
      return next;
    } catch (err) {
      console.warn('Could not load RBAC workspace:', err);
      return null;
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, userId]);

  useEffect(() => {
    refreshWorkspace();
  }, [refreshWorkspace]);

  const permissionSet = useMemo(
    () => new Set(workspace.permissions),
    [workspace.permissions]
  );

  const isAdmin = useMemo(
    () =>
      Boolean(
        user?.is_superuser ||
          user?.role === 'admin' ||
          workspace.roles.some((r) => r.slug === 'admin')
      ),
    [user, workspace.roles]
  );

  const hasPermission = useCallback(
    (code) => {
      if (!code) return true;
      if (isAdmin) return true;
      return permissionSet.has(code);
    },
    [isAdmin, permissionSet]
  );

  const hasAnyPermission = useCallback(
    (codes = []) => {
      if (!codes || codes.length === 0) return true;
      if (isAdmin) return true;
      return codes.some((c) => permissionSet.has(c));
    },
    [isAdmin, permissionSet]
  );

  const hasModule = useCallback(
    (moduleKey) => {
      if (!moduleKey) return true;
      if (isAdmin) return true;
      return workspace.modules.some((m) => m.key === moduleKey && m.is_active);
    },
    [isAdmin, workspace.modules]
  );

  const value = useMemo(
    () => ({
      ...workspace,
      loading,
      isAdmin,
      hasPermission,
      hasAnyPermission,
      hasModule,
      refreshWorkspace,
    }),
    [
      workspace,
      loading,
      isAdmin,
      hasPermission,
      hasAnyPermission,
      hasModule,
      refreshWorkspace,
    ]
  );

  return <RbacContext.Provider value={value}>{children}</RbacContext.Provider>;
};

export default RbacProvider;
