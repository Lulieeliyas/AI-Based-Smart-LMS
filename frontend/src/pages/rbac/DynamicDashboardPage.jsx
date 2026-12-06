import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useRbac } from '../../context/RbacContext';
import rbacService from '../../services/rbacService';
import WidgetRenderer from '../../components/rbac/WidgetRenderer';

const DynamicDashboardPage = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { dashboards, default_dashboard, pages, roles, loading: rbacLoading } = useRbac();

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

  return (
    <div className="container py-3">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <h2 className="mb-0">{dashboard.title || dashboard.name}</h2>
            {dashboard.role_name && (
              <span className="badge bg-primary">{dashboard.role_name}</span>
            )}
          </div>
          {dashboard.description && (
            <p className="text-muted small mb-0 mt-1">{dashboard.description}</p>
          )}
        </div>

        <div className="d-flex flex-wrap align-items-center gap-2">
          {roles.length > 0 && (
            <div className="d-flex flex-wrap gap-1">
              {roles.map((r) => (
                <span key={r.id} className="badge bg-light text-dark border">
                  {r.name}
                </span>
              ))}
            </div>
          )}

          {dashboards.length > 1 && (
            <select
              className="form-select form-select-sm"
              style={{ width: 'auto' }}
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
        </div>
      </div>

      {relatedPages.length > 0 && (
        <div className="d-flex flex-wrap gap-2 mb-4">
          {relatedPages.map((p) => (
            <Link key={p.id} to={`/p/${p.slug}`} className="btn btn-outline-primary btn-sm">
              <i className="bi bi-file-earmark-text me-1" />
              {p.title}
            </Link>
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
