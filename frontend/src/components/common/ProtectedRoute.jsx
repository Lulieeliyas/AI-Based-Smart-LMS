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
  const { hasPermission, roles: rbacRoles, loading: rbacLoading } = useRbac();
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
          setRedirectPath(data.default_external_dashboard?.external_url || '/external-dashboard');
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

  if (loading || moduleChecking || (requiredPermission && rbacLoading)) {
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

  const userRoleSlugs = new Set([
    user.role,
    ...(Array.isArray(rbacRoles) ? rbacRoles.map((r) => r.slug) : []),
  ]);

  const roleMatches =
    !requiredRoles || requiredRoles.some((r) => userRoleSlugs.has(r));
  const permissionMatches = requiredPermission
    ? hasPermission(requiredPermission)
    : false;

  if (requiredRoles && !roleMatches && !permissionMatches) {
    return <Navigate to={getDashboardPathForRole(user.role)} replace />;
  }

  if (requiredPermission && !permissionMatches) {
    return <Navigate to={getDashboardPathForRole(user.role)} replace />;
  }

  if (requiredModule && !moduleAllowed) {
    return <Navigate to={redirectPath || '/external-dashboard'} replace />;
  }

  return children;
};

export default ProtectedRoute;
