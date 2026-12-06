import React from 'react';
import { toast } from 'react-toastify';
import rbacService from '../../../services/rbacService';

const ModulesTab = ({ modules, onRefresh }) => {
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
            <div className="card-header d-flex justify-content-between align-items-center">
              <div>
                <i className={`bi ${mod.icon || 'bi-grid'} me-2`} />
                <strong>{mod.name}</strong>
                <span className="badge bg-light text-dark border ms-2">{mod.category}</span>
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
