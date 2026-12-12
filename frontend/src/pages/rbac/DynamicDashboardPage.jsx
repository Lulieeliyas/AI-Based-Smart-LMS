import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useRbac } from '../../context/RbacContext';
import rbacService from '../../services/rbacService';
import WidgetRenderer from '../../components/rbac/WidgetRenderer';

const DynamicDashboardPage = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    dashboards,
    default_dashboard,
    pages,
    roles,
    modules,
    hasAnyPermission,
    isAdmin,
    loading: rbacLoading,
  } = useRbac();

  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    const targetSlug = slug || default_dashboard?.slug;

    if (!targetSlug) {
      setDashboard(null);
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    setError('');
    rbacService
      .getRuntimeDashboard(targetSlug)
      .then((res) => {
        if (mounted) setDashboard(res.data);
      })
      .catch((err) => {
        if (mounted) {
          setError(
            err.response?.data?.detail || 'You do not have access to this dashboard.'
          );
          setDashboard(null);
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [slug, default_dashboard?.slug]);

  if (rbacLoading || loading) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-primary" role="status" />
        <p className="mt-2 text-muted">Loading dynamic workspace...</p>
      </div>
    );
  }

  if (error || !dashboard) {
    return (
      <div className="container py-4">
        <div className="alert alert-warning">
          <h5 className="mb-1">No Dynamic Dashboard Assigned</h5>
          <p className="mb-2">
            {error || 'No custom dashboard has been published for your active roles yet.'}
          </p>
          <Link to="/books" className="btn btn-primary btn-sm">
            Browse Library Catalog
          </Link>
        </div>
      </div>
    );
  }

  const widgets = dashboard.widgets || [];
  const relatedPages = pages.filter((p) => p.dashboard === dashboard.id);
  const canManageDashboards =
    isAdmin || hasAnyPermission(['dashboards.manage', 'dashboards.edit', 'admin_panel.manage']);
  const displayName = user?.first_name
    ? `${user.first_name}${user.last_name ? ` ${user.last_name}` : ''}`
    : user?.username || 'User';

  return (
    <div className="container py-3">
      {/* Role Welcome Hero Banner */}
      <div
        className="card border-0 shadow-sm mb-4 text-white overflow-hidden"
        style={{
          background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 55%, #0c4a9e 100%)',
          borderRadius: '16px',
        }}
      >
        <div className="card-body p-3 p-md-4 d-flex flex-wrap justify-content-between align-items-center gap-3">
          <div>
            <div className="d-flex align-items-center gap-2 flex-wrap mb-1">
              <span className="badge bg-warning text-dark">
                <i className="bi bi-stars me-1" />
                {dashboard.role_name || 'Workspace'}
              </span>
              {roles.map((r) => (
                <span key={r.id} className="badge bg-light bg-opacity-25 text-white">
                  {r.name}
                </span>
              ))}
            </div>
            <h2 className="mb-1 text-white">{dashboard.title || dashboard.name}</h2>
            <p className="mb-0 small text-white-50">
              Welcome back, <strong className="text-white">{displayName}</strong>.{' '}
              {dashboard.description || 'Manage your assigned workspace modules, pages, and tasks.'}
            </p>
          </div>

          <div className="d-flex flex-wrap align-items-center gap-2">
            {dashboards.length > 1 && (
              <select
                className="form-select form-select-sm bg-white text-dark border-0"
                style={{ width: 'auto', minWidth: '170px' }}
                value={dashboard.slug}
                onChange={(e) => navigate(`/workspace/${e.target.value}`)}
                aria-label="Switch dashboard"
              >
                {dashboards.map((d) => (
                  <option key={d.id} value={d.slug}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}

            {canManageDashboards && (
              <Link to="/admin/rbac" className="btn btn-warning btn-sm fw-semibold">
                <i className="bi bi-sliders me-1" /> Manage Dashboard
              </Link>
            )}
            <Link to="/books" className="btn btn-outline-light btn-sm">
              <i className="bi bi-book me-1" /> Catalog
            </Link>
            <Link to="/profile" className="btn btn-outline-light btn-sm">
              <i className="bi bi-person-circle me-1" /> Profile
            </Link>
          </div>
        </div>
      </div>

      {/* Authorized Pages & Modules Quick Strip */}
      {(relatedPages.length > 0 || modules.length > 0) && (
        <div className="d-flex flex-wrap align-items-center gap-2 mb-4">
          {relatedPages.map((p) => (
            <Link key={p.id} to={`/p/${p.slug}`} className="btn btn-outline-primary btn-sm">
              <i className="bi bi-file-earmark-text me-1" />
              {p.title}
            </Link>
          ))}
          {modules.slice(0, 6).map((m) => (
            <span key={m.id} className="badge bg-body-secondary text-body border px-2 py-2">
              <i className={`bi ${m.icon || 'bi-grid'} me-1`} />
              {m.name}
            </span>
          ))}
        </div>
      )}

      {widgets.length === 0 ? (
        <div className="alert alert-info">
          This dashboard is published and ready. Add widgets in the Admin Dashboard Builder to populate it.
        </div>
      ) : (
        <div className="row g-3">
          {widgets.map((widget) => {
            const span = Math.max(1, Math.min(12, Number(widget.column_span || 6)));
            return (
              <div key={widget.id} className={`col-12 col-lg-${span}`}>
                <WidgetRenderer widget={widget} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default DynamicDashboardPage;
