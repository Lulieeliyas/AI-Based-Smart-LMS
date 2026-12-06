import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useRbac } from '../../context/RbacContext';
import externalDashboardService from '../../services/externalDashboardService';
import PublicDashboard from '../public/PublicDashboard';

const RoleDashboard = () => {
  const { user, isAuthenticated, loading } = useAuth();
  const { default_dashboard, loading: rbacLoading } = useRbac();
  const [externalTarget, setExternalTarget] = useState(null);
  const [checkingExternal, setCheckingExternal] = useState(false);

  const role = String(user?.role || '').toLowerCase().trim();

  useEffect(() => {
    if (!isAuthenticated || !user || role === 'admin' || role === 'administrator' || role === 'guest') {
      return;
    }
    let mounted = true;
    setCheckingExternal(true);
    externalDashboardService
      .getMyExternalDashboards()
      .then((res) => {
        if (!mounted) return;
        const data = res.data || {};
        if (data.has_external_dashboard && data.default_external_dashboard?.external_url) {
          setExternalTarget(data.default_external_dashboard.external_url);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setCheckingExternal(false);
      });
    return () => {
      mounted = false;
    };
  }, [isAuthenticated, user, role]);

  if (loading || checkingExternal || rbacLoading) {
    return <p>Loading your dashboard...</p>;
  }

  // 🔓 Guest / not logged in → PUBLIC dashboard
  if (!isAuthenticated || !user) {
    return <PublicDashboard />;
  }

  if (externalTarget) {
    return <Navigate to={externalTarget} replace />;
  }

  if (default_dashboard?.slug) {
    return <Navigate to={`/workspace/${default_dashboard.slug}`} replace />;
  }

  switch (role) {
    case 'admin':
    case 'administrator':
      return <Navigate to="/admin/dashboard" replace />;

    case 'librarian':
      return <Navigate to="/librarian/dashboard" replace />;

    case 'digital_officer':
    case 'digital_library_officer':
      return <Navigate to="/digital-officer/dashboard" replace />;

    case 'student':
      return <Navigate to="/student/dashboard" replace />;

    case 'academic_staff':
      return <Navigate to="/staff/dashboard" replace />;

    case 'guest':
      return <PublicDashboard />;

    default:
      // Unknown role → show public dashboard, never a blank screen
      return <PublicDashboard />;
  }
};

export default RoleDashboard;
