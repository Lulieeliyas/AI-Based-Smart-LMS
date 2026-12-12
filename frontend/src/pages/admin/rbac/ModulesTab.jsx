import React, { useMemo } from 'react';
import { toast } from 'react-toastify';
import rbacService from '../../../services/rbacService';

const ModulesTab = ({ modules, categories = [], onRefresh }) => {
  const moduleCategories = useMemo(
    () =>
      categories.filter(
        (c) => c.is_active !== false && (c.scope === 'module' || c.scope === 'both')
      ),
    [categories]
  );

  const handleCategoryChange = async (mod, nextCategory) => {
    try {
      await rbacService.updateModule(mod.id, { category: nextCategory });
      toast.success(`Module "${mod.name}" moved to category "${nextCategory}".`);
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to update module category.');
    }
  };
  const handleToggleModule = async (mod) => {
    try {
      await rbacService.toggleModule(mod.id, !mod.is_active);
      toast.success(`Module "${mod.name}" ${mod.is_active ? 'disabled' : 'enabled'}.`);
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to update module.');
    }
  };

  const handleToggleFeature = async (mod, feat) => {
    try {
      await rbacService.toggleModuleFeature(mod.id, feat.id);
      toast.success(`Feature "${feat.name}" toggled.`);
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to toggle feature.');
    }
  };

  return (
    <div className="row g-3">
      {modules.map((mod) => (
        <div key={mod.id} className="col-md-6">
          <div className="card shadow-sm h-100">
            <div className="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
              <div className="d-flex flex-wrap align-items-center gap-2">
                <i className={`bi ${mod.icon || 'bi-grid'}`} />
                <strong>{mod.name}</strong>
                {moduleCategories.length > 0 ? (
                  <select
                    className="form-select form-select-sm"
                    style={{ width: 'auto' }}
                    value={mod.category}
                    onChange={(e) => handleCategoryChange(mod, e.target.value)}
                    aria-label={`Category for ${mod.name}`}
                  >
                    {moduleCategories.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="badge bg-light text-dark border">{mod.category}</span>
                )}
              </div>
              <button
                type="button"
                className={`btn btn-sm ${mod.is_active ? 'btn-success' : 'btn-outline-secondary'}`}
                onClick={() => handleToggleModule(mod)}
              >
                {mod.is_active ? 'Enabled' : 'Disabled'}
              </button>
            </div>
            <div className="card-body">
              <p className="small text-muted mb-2">
                Key: <code>{mod.key}</code> · Route: <code>{mod.route_prefix || '/'}</code>
              </p>
              <p className="small mb-3">{mod.description}</p>

              <div className="small fw-semibold mb-2">Registered Features</div>
              {(mod.features || []).length === 0 ? (
                <span className="text-muted small">No sub-features registered.</span>
              ) : (
                <div className="list-group list-group-flush">
                  {mod.features.map((feat) => (
                    <div
                      key={feat.id}
                      className="list-group-item px-0 d-flex justify-content-between align-items-center"
                    >
                      <div>
                        <div className="small fw-semibold">{feat.name}</div>
                        <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                          <code>{feat.key}</code> — {feat.description}
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`btn btn-sm ${
                          feat.is_active ? 'btn-outline-success' : 'btn-outline-secondary'
                        }`}
                        onClick={() => handleToggleFeature(mod, feat)}
                      >
                        {feat.is_active ? 'Active' : 'Paused'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

export default ModulesTab;
