import React, { useState } from 'react';
import { toast } from 'react-toastify';
import rbacService from '../../../services/rbacService';

const NavigationBuilderTab = ({
  navigationItems,
  roles,
  dashboards,
  pages,
  permissions,
  onRefresh,
}) => {
  const [form, setForm] = useState({
    label: '',
    icon: 'bi-grid',
    path: '',
    role: '',
    dashboard: '',
    page: '',
    required_permission: '',
    parent: '',
    is_visible: true,
  });
  const [saving, setSaving] = useState(false);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.label.trim() || !form.path.trim()) {
      toast.error('Label and path are required.');
      return;
    }
    setSaving(true);
    try {
      await rbacService.createNavigationItem({
        label: form.label.trim(),
        icon: form.icon.trim() || 'bi-grid',
        path: form.path.trim(),
        role: form.role ? Number(form.role) : null,
        dashboard: form.dashboard ? Number(form.dashboard) : null,
        page: form.page ? Number(form.page) : null,
        required_permission: form.required_permission
          ? Number(form.required_permission)
          : null,
        parent: form.parent ? Number(form.parent) : null,
        order: navigationItems.length,
        is_visible: form.is_visible,
        is_active: true,
      });
      toast.success('Navigation item added.');
      setForm({
        label: '',
        icon: 'bi-grid',
        path: '',
        role: '',
        dashboard: '',
        page: '',
        required_permission: '',
        parent: '',
        is_visible: true,
      });
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to add navigation item.');
    } finally {
      setSaving(false);
    }
  };

  const handleMove = async (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= navigationItems.length) return;
    const ordered = [...navigationItems];
    const [item] = ordered.splice(index, 1);
    ordered.splice(target, 0, item);
    try {
      await rbacService.reorderNavigation(ordered.map((i) => i.id));
      await onRefresh();
    } catch {
      toast.error('Failed to reorder navigation.');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this navigation item?')) return;
    try {
      await rbacService.deleteNavigationItem(id);
      toast.success('Navigation item removed.');
      await onRefresh();
    } catch {
      toast.error('Failed to delete navigation item.');
    }
  };

  return (
    <div>
      <form onSubmit={handleCreate} className="card shadow-sm mb-4">
        <div className="card-header fw-bold">Add Navigation Menu Item</div>
        <div className="card-body">
          <div className="row g-2">
            <div className="col-md-3">
              <label className="form-label small fw-semibold">Label *</label>
              <input
                type="text"
                className="form-control form-control-sm"
                placeholder="e.g., Brand Assets"
                value={form.label}
                onChange={(e) => setForm((p) => ({ ...p, label: e.target.value }))}
                required
              />
            </div>
            <div className="col-md-3">
              <label className="form-label small fw-semibold">Link to Page (Optional)</label>
              <select
                className="form-select form-select-sm"
                value={form.page}
                onChange={(e) => {
                  const pId = e.target.value;
                  const pageObj = pages.find((x) => String(x.id) === String(pId));
                  setForm((p) => ({
                    ...p,
                    page: pId,
                    path: pageObj ? `/p/${pageObj.slug}` : p.path,
                  }));
                }}
              >
                <option value="">Custom path...</option>
                {pages.map((p) => (
                  <option key={p.id} value={p.id}>{p.title} (/p/{p.slug})</option>
                ))}
              </select>
            </div>
            <div className="col-md-3">
              <label className="form-label small fw-semibold">Route Path *</label>
              <input
                type="text"
                className="form-control form-control-sm"
                placeholder="/p/my-page or /workspace"
                value={form.path}
                onChange={(e) => setForm((p) => ({ ...p, path: e.target.value }))}
                required
              />
            </div>
            <div className="col-md-3">
              <label className="form-label small fw-semibold">Icon (Bootstrap)</label>
              <input
                type="text"
                className="form-control form-control-sm"
                value={form.icon}
                onChange={(e) => setForm((p) => ({ ...p, icon: e.target.value }))}
              />
            </div>
            <div className="col-md-3">
              <label className="form-label small fw-semibold">Role Visibility</label>
              <select
                className="form-select form-select-sm"
                value={form.role}
                onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
              >
                <option value="">All Roles (by permission)</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            </div>
            <div className="col-md-3">
              <label className="form-label small fw-semibold">Required Permission</label>
              <select
                className="form-select form-select-sm"
                value={form.required_permission}
                onChange={(e) =>
                  setForm((p) => ({ ...p, required_permission: e.target.value }))
                }
              >
                <option value="">None</option>
                {permissions.map((p) => (
                  <option key={p.id} value={p.id}>{p.code}</option>
                ))}
              </select>
            </div>
            <div className="col-md-3">
              <label className="form-label small fw-semibold">Parent Menu (Submenu)</label>
              <select
                className="form-select form-select-sm"
                value={form.parent}
                onChange={(e) => setForm((p) => ({ ...p, parent: e.target.value }))}
              >
                <option value="">Top-level Menu</option>
                {navigationItems
                  .filter((n) => !n.parent)
                  .map((n) => (
                    <option key={n.id} value={n.id}>{n.label}</option>
                  ))}
              </select>
            </div>
            <div className="col-md-3 d-flex align-items-end">
              <button type="submit" className="btn btn-primary btn-sm w-100" disabled={saving}>
                {saving ? 'Adding...' : 'Add Menu Item'}
              </button>
            </div>
          </div>
        </div>
      </form>

      <div className="table-responsive">
        <table className="table table-hover align-middle">
          <thead>
            <tr>
              <th>Order</th>
              <th>Label</th>
              <th>Path</th>
              <th>Role</th>
              <th>Permission</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {navigationItems.map((item, idx) => (
              <tr key={item.id}>
                <td>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary py-0 px-1 me-1"
                    disabled={idx === 0}
                    onClick={() => handleMove(idx, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary py-0 px-1"
                    disabled={idx === navigationItems.length - 1}
                    onClick={() => handleMove(idx, 1)}
                  >
                    ↓
                  </button>
                </td>
                <td>
                  <i className={`bi ${item.icon || 'bi-grid'} me-2`} />
                  <strong>{item.label}</strong>
                </td>
                <td><code>{item.path}</code></td>
                <td>{item.role_name || 'All'}</td>
                <td>
                  {item.required_permission_code ? (
                    <code>{item.required_permission_code}</code>
                  ) : (
                    '—'
                  )}
                </td>
                <td>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-danger"
                    onClick={() => handleDelete(item.id)}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default NavigationBuilderTab;
