import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import rbacService from '../../services/rbacService';
import WidgetRenderer from '../../components/rbac/WidgetRenderer';

const DynamicCustomPage = () => {
  const { slug } = useParams();
  const [page, setPage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError('');
    rbacService
      .getRuntimePage(slug)
      .then((res) => {
        if (mounted) setPage(res.data);
      })
      .catch((err) => {
        if (mounted) {
          setError(err.response?.data?.detail || 'Page not found or access denied.');
          setPage(null);
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-primary" role="status" />
      </div>
    );
  }

  if (error || !page) {
    return (
      <div className="container py-4">
        <div className="alert alert-danger">
          <h5 className="mb-1">Access Denied or Page Not Found</h5>
          <p className="mb-2">{error}</p>
          <Link to="/workspace" className="btn btn-outline-primary btn-sm">
            Back to Workspace
          </Link>
        </div>
      </div>
    );
  }

  const components = page.components || [];

  return (
    <div className="container py-3">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
        <div>
          <h2 className="mb-0">{page.title}</h2>
          {page.description && (
            <p className="text-muted small mb-0 mt-1">{page.description}</p>
          )}
        </div>
        {page.dashboard_name && (
          <Link to="/workspace" className="btn btn-outline-secondary btn-sm">
            <i className="bi bi-arrow-left me-1" />
            {page.dashboard_name}
          </Link>
        )}
      </div>

      {components.length === 0 ? (
        <div className="alert alert-info">
          No components have been added to this page yet.
        </div>
      ) : (
        <div className="row g-3">
          {components.map((comp) => {
            const span = Math.max(1, Math.min(12, Number(comp.column_span || 12)));
            return (
              <div key={comp.id} className={`col-12 col-lg-${span}`}>
                <WidgetRenderer widget={comp} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default DynamicCustomPage;
