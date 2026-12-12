import React, { useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import rbacService from '../../../services/rbacService';

const EMPTY_FORM = {
  id: null,
  name: '',
  description: '',
  category: 'custom',
  access_level: 30,
  responsibilities: '',
  is_active: true,
};

const DEFAULT_ROLE_CATEGORIES = [
  { slug: 'system', name: 'System' },
  { slug: 'library', name: 'Library Operations' },
  { slug: 'academic', name: 'Academic & Research' },
  { slug: 'administrative', name: 'Administrative' },
  { slug: 'technical', name: 'Technical & Digital' },
  { slug: 'custom', name: 'Custom' },
];

const RolesTab = ({ roles, categories = [], onRefresh }) => {
  const roleCategories = useMemo(() => {
    const active = categories.filter(
      (c) => c.is_active !== false && (c.scope === 'role' || c.scope === 'both')
    );
    return active.length > 0 ? active : DEFAULT_ROLE_CATEGORIES;
  }, [categories]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [form, setForm] = useState(EMPTY_FORM);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);

  const filteredRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roles.filter((role) => {
      if (categoryFilter !== 'all' && role.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        role.name.toLowerCase().includes(q) ||
        role.slug.toLowerCase().includes(q) ||
        String(role.description || '').toLowerCase().includes(q)
      );
    });
  }, [roles, search, categoryFilter]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (role) => {
    setForm({
      id: role.id,
      name: role.name,
      description: role.description || '',
      category: role.category || 'custom',
      access_level: role.access_level ?? 30,
      responsibilities: Array.isArray(role.responsibilities)
        ? role.responsibilities.join(', ')
        : '',
      is_active: Boolean(role.is_active),
    });
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Role name is required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        category: form.category,
        access_level: Number(form.access_level || 10),
        responsibilities: form.responsibilities
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        is_active: form.is_active,
      };
      if (form.id) {
        await rbacService.updateRole(form.id, payload);
        toast.success(`Role "${payload.name}" updated.`);
      } else {
        await rbacService.createRole(payload);
        toast.success(`Role "${payload.name}" created.`);
        setCategoryFilter('all');
        setSearch('');
      }
      setShowForm(false);
      setForm(EMPTY_FORM);
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to save role.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (role) => {
    try {
      await rbacService.duplicateRole(role.id, `${role.name} Copy`);
      toast.success(`Duplicated "${role.name}".`);
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to duplicate role.');
    }
  };

  const handleToggleActive = async (role) => {
    try {
      await rbacService.updateRole(role.id, { is_active: !role.is_active });
      toast.success(`Role "${role.name}" ${role.is_active ? 'deactivated' : 'activated'}.`);
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.is_active || err.response?.data?.detail || 'Update failed.');
    }
  };

  const handleDelete = async (role) => {
    if (!window.confirm(`Delete custom role "${role.name}"? This cannot be undone.`)) return;
    try {
      await rbacService.deleteRole(role.id);
      toast.success(`Role "${role.name}" deleted.`);
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Cannot delete role.');
    }
  };

  return (
    <div>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div className="d-flex flex-wrap gap-2">
          <input
            type="search"
            className="form-control form-control-sm"
            placeholder="Search roles..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: '100%', maxWidth: 220 }}
          />
          <select
            className="form-select form-select-sm"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            style={{ width: '100%', maxWidth: 180 }}
          >
            <option value="all">All Categories</option>
            {roleCategories.map((c) => (
              <option key={c.slug} value={c.slug}>{c.name}</option>
            ))}
          </select>
        </div>

        <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
          <i className="bi bi-plus-lg me-1" /> Create New Role
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="card shadow-sm mb-4 border-primary">
          <div className="card-header bg-primary text-white d-flex justify-content-between align-items-center">
            <span>{form.id ? 'Edit Role' : 'Create Custom Role'}</span>
            <button
              type="button"
              className="btn-close btn-close-white btn-sm"
              onClick={() => setShowForm(false)}
            />
          </div>
          <div className="card-body">
            <div className="row g-3">
              <div className="col-md-5">
                <label className="form-label small fw-semibold">Role Name *</label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder="e.g., Graphic Designer, Dormitory Reader"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  required
                />
              </div>
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Category</label>
                <select
                  className="form-select form-select-sm"
                  value={form.category}
                  onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                >
                  {roleCategories.map((c) => (
                    <option key={c.slug} value={c.slug}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="col-md-3">
                <label className="form-label small fw-semibold">Access Level</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  className="form-control form-control-sm"
                  value={form.access_level}
                  onChange={(e) => setForm((p) => ({ ...p, access_level: e.target.value }))}
                />
              </div>
              <div className="col-12">
                <label className="form-label small fw-semibold">Description</label>
                <textarea
                  rows={2}
                  className="form-control form-control-sm"
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                />
              </div>
              <div className="col-md-8">
                <label className="form-label small fw-semibold">
                  Responsibilities (comma-separated)
                </label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder="e.g., design_projects, brand_assets"
                  value={form.responsibilities}
                  onChange={(e) => setForm((p) => ({ ...p, responsibilities: e.target.value }))}
                />
              </div>
              <div className="col-md-4 d-flex align-items-end">
                <div className="form-check">
                  <input
                    id="role-active-check"
                    type="checkbox"
                    className="form-check-input"
                    checked={form.is_active}
                    onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
                  />
                  <label htmlFor="role-active-check" className="form-check-label small">
                    Active Role
                  </label>
                </div>
              </div>
            </div>
            <div className="mt-3 d-flex gap-2">
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                {saving ? 'Saving...' : 'Save Role'}
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm"
                onClick={() => setShowForm(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="table-responsive">
        <table className="table table-hover align-middle">
          <thead>
            <tr>
              <th>Role</th>
              <th>Category</th>
              <th>Permissions</th>
              <th>Users</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredRoles.map((role) => (
              <tr key={role.id}>
                <td>
                  <div className="fw-bold">
                    {role.name}{' '}
                    {role.is_system && (
                      <span className="badge bg-dark ms-1">System</span>
                    )}
                  </div>
                  <div className="small text-muted">
                    <code>{role.slug}</code> — {role.description || 'No description'}
                  </div>
                </td>
                <td>
                  <span className="badge bg-light text-dark border">{role.category}</span>
                </td>
                <td>
                  <span className="badge bg-info text-dark">
                    {(role.permission_codes || []).length} permissions
                  </span>
                </td>
                <td>{role.user_count ?? 0}</td>
                <td>
                  <span className={`badge ${role.is_active ? 'bg-success' : 'bg-secondary'}`}>
                    {role.is_active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td>
                  <div className="d-flex flex-wrap gap-1">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-primary"
                      onClick={() => openEdit(role)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary"
                      onClick={() => handleDuplicate(role)}
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-warning"
                      onClick={() => handleToggleActive(role)}
                    >
                      {role.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                    {!role.is_system && (
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger"
                        onClick={() => handleDelete(role)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default RolesTab;
