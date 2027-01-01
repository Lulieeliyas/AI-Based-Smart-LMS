import React, { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useRbac } from '../../context/RbacContext';
import apiClient from '../../services/apiClient';

const getDashboardPathForRole = (role) => {
  switch (role) {
    case 'admin':
      return '/admin/dashboard';
    case 'librarian':
      return '/librarian/dashboard';
    case 'digital_officer':
      return '/digital-officer/dashboard';
    case 'academic_staff':
      return '/staff/dashboard';
    case 'student':
    case 'guest':
    default:
      return '/student/dashboard';
  }
};

const ProtectedRoute = ({
  children,
  allowedRoles,
  adminOnly = false,
  librarianOnly = false,
  requiredModule = null,
  requiredPermission = null,
}) => {
  const { user, loading } = useAuth();
  const {
    hasPermission,
    roles: rbacRoles,
    default_dashboard: defaultDashboard,
    loading: rbacLoading,
  } = useRbac();
  const location = useLocation();
  const [moduleChecking, setModuleChecking] = useState(
    Boolean(requiredModule && user && user.role === 'librarian')
  );
  const [moduleAllowed, setModuleAllowed] = useState(true);
  const [redirectPath, setRedirectPath] = useState(null);

  useEffect(() => {
    if (!requiredModule || !user || user.role !== 'librarian') {
      setModuleChecking(false);
      setModuleAllowed(true);
      return;
    }
    let mounted = true;
    setModuleChecking(true);
    apiClient
      .get('/users/my-librarian-permissions/')
      .then((res) => {
        if (!mounted) return;
        const data = res.data || {};
        const resps = Array.isArray(data.responsibilities) ? data.responsibilities : [];
        if (data.has_assignment && !resps.includes(requiredModule)) {
          setModuleAllowed(false);
          setRedirectPath('/assigned-staff/dashboard');
        } else {
          setModuleAllowed(true);
        }
      })
      .catch(() => {
        if (mounted) setModuleAllowed(true);
      })
      .finally(() => {
        if (mounted) setModuleChecking(false);
      });
    return () => {
      mounted = false;
    };
  }, [requiredModule, user]);

  if (loading || moduleChecking || rbacLoading) {
    return (
      <div className="text-center mt-5">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Legacy prop support: adminOnly / librarianOnly
  let requiredRoles = allowedRoles;
  if (!requiredRoles && adminOnly) requiredRoles = ['admin'];
  if (!requiredRoles && librarianOnly) requiredRoles = ['admin', 'librarian'];

  const userRoleSlugs = new Set(
    [
      user.role,
      ...(Array.isArray(rbacRoles) ? rbacRoles.map((r) => r.slug) : []),
    ].filter(Boolean)
  );

  const fallbackTarget = defaultDashboard?.slug
    ? `/workspace/${defaultDashboard.slug}`
    : getDashboardPathForRole(user.role);

  const roleMatches =
    !requiredRoles || requiredRoles.some((r) => userRoleSlugs.has(r));
  const permissionMatches = requiredPermission
    ? hasPermission(requiredPermission)
    : false;

  if (requiredRoles && !roleMatches && !permissionMatches) {
    if (fallbackTarget !== location.pathname) {
      return <Navigate to={fallbackTarget} replace />;
    }
    return (
      <div className="container py-5">
        <div className="alert alert-warning">
          You do not have permission to view this page.
        </div>
      </div>
    );
  }

  if (requiredPermission && !permissionMatches) {
    if (fallbackTarget !== location.pathname) {
      return <Navigate to={fallbackTarget} replace />;
    }
    return (
      <div className="container py-5">
        <div className="alert alert-warning">
          You do not have permission to view this page.
        </div>
      </div>
    );
  }

  if (requiredModule && !moduleAllowed) {
    return <Navigate to={redirectPath || fallbackTarget} replace />;
  }

  return children;
};

export default ProtectedRoute;
