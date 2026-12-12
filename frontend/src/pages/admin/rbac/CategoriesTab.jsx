import React, { useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import rbacService from '../../../services/rbacService';

const EMPTY_FORM = {
  id: null,
  name: '',
  scope: 'both',
  color: 'primary',
  description: '',
  is_active: true,
};

const COLORS = [
  'primary',
  'secondary',
  'success',
  'info',
  'warning',
  'danger',
  'dark',
];

const CategoriesTab = ({ categories, onRefresh }) => {
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState('all');
  const [form, setForm] = useState(EMPTY_FORM);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (categories || []).filter((cat) => {
      if (scopeFilter !== 'all' && cat.scope !== scopeFilter) return false;
      if (!q) return true;
      return (
        cat.name.toLowerCase().includes(q) ||
        cat.slug.toLowerCase().includes(q) ||
        String(cat.description || '').toLowerCase().includes(q)
      );
    });
  }, [categories, search, scopeFilter]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (cat) => {
    setForm({
      id: cat.id,
      name: cat.name,
      scope: cat.scope || 'both',
      color: cat.color || 'secondary',
      description: cat.description || '',
      is_active: Boolean(cat.is_active),
    });
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Category name is required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        scope: form.scope,
        color: form.color,
        description: form.description.trim(),
        is_active: form.is_active,
      };
      if (form.id) {
        await rbacService.updateCategory(form.id, payload);
        toast.success(`Category "${payload.name}" updated.`);
      } else {
        await rbacService.createCategory(payload);
        toast.success(`Category "${payload.name}" created.`);
      }
      setShowForm(false);
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to save category.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (cat) => {
    try {
      await rbacService.updateCategory(cat.id, { is_active: !cat.is_active });
      toast.success(`Category "${cat.name}" ${cat.is_active ? 'deactivated' : 'activated'}.`);
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to update category.');
    }
  };

  const handleDelete = async (cat) => {
    if (cat.is_system) {
      toast.warning('Built-in system categories cannot be deleted.');
      return;
    }
    if (!window.confirm(`Delete category "${cat.name}"?`)) return;
    try {
      await rbacService.deleteCategory(cat.id);
      toast.success(`Category "${cat.name}" deleted.`);
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to delete category.');
    }
  };

  return (
    <div>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div className="d-flex flex-wrap gap-2">
          <input
            type="search"
            className="form-control form-control-sm"
            placeholder="Search categories..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: '100%', maxWidth: 220 }}
          />
          <select
            className="form-select form-select-sm"
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value)}
            style={{ width: '100%', maxWidth: 180 }}
          >
            <option value="all">All Scopes</option>
            <option value="role">Role Categories</option>
            <option value="module">Module Categories</option>
            <option value="both">Both</option>
          </select>
        </div>

        <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
          <i className="bi bi-plus-lg me-1" /> Create Category
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="card shadow-sm mb-4 border-primary">
          <div className="card-header d-flex justify-content-between align-items-center">
            <strong>{form.id ? 'Edit Category' : 'Create Custom Category'}</strong>
            <button
              type="button"
              className="btn-close"
              onClick={() => setShowForm(false)}
              aria-label="Close"
            />
          </div>
          <div className="card-body row g-3">
            <div className="col-md-4">
              <label className="form-label form-label-sm">Category Name *</label>
              <input
                type="text"
                className="form-control form-control-sm"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Creative & Design"
                required
              />
            </div>

            <div className="col-md-4">
              <label className="form-label form-label-sm">Scope</label>
              <select
                className="form-select form-select-sm"
                value={form.scope}
                onChange={(e) => setForm({ ...form, scope: e.target.value })}
              >
                <option value="both">Both Roles &amp; Modules</option>
                <option value="role">Roles Only</option>
                <option value="module">Modules Only</option>
              </select>
            </div>

            <div className="col-md-4">
              <label className="form-label form-label-sm">Badge Color</label>
              <select
                className="form-select form-select-sm"
                value={form.color}
                onChange={(e) => setForm({ ...form, color: e.target.value })}
              >
                {COLORS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-12">
              <label className="form-label form-label-sm">Description</label>
              <textarea
                rows={2}
                className="form-control form-control-sm"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Describe what roles or modules belong in this category..."
              />
            </div>

            <div className="col-12">
              <div className="form-check">
                <input
                  id="cat-active-check"
                  type="checkbox"
                  className="form-check-input"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                />
                <label className="form-check-label small" htmlFor="cat-active-check">
                  Active
                </label>
              </div>
            </div>
          </div>

          <div className="card-footer d-flex justify-content-end gap-2">
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              onClick={() => setShowForm(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              {saving ? 'Saving...' : form.id ? 'Update Category' : 'Create Category'}
            </button>
          </div>
        </form>
      )}

      <div className="table-responsive">
        <table className="table table-hover align-middle">
          <thead className="table-light">
            <tr>
              <th>Category</th>
              <th>Scope</th>
              <th>Description</th>
              <th>Status</th>
              <th className="text-end">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredCategories.map((cat) => (
              <tr key={cat.id}>
                <td>
                  <span className={`badge bg-${cat.color || 'secondary'} me-2`}>{cat.name}</span>
                  {cat.is_system && (
                    <span className="badge bg-dark-subtle text-dark border">System</span>
                  )}
                  <div className="text-muted small">
                    <code>{cat.slug}</code>
                  </div>
                </td>
                <td className="small text-capitalize">{cat.scope}</td>
                <td className="small text-muted">{cat.description || '—'}</td>
                <td>
                  <span className={`badge ${cat.is_active ? 'bg-success' : 'bg-secondary'}`}>
                    {cat.is_active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="text-end">
                  <div className="btn-group btn-group-sm">
                    <button
                      type="button"
                      className="btn btn-outline-primary"
                      onClick={() => openEdit(cat)}
                      title="Edit"
                    >
                      <i className="bi bi-pencil" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline-warning"
                      onClick={() => handleToggleActive(cat)}
                      title={cat.is_active ? 'Deactivate' : 'Activate'}
                    >
                      <i className={`bi ${cat.is_active ? 'bi-pause-circle' : 'bi-play-circle'}`} />
                    </button>
                    {!cat.is_system && (
                      <button
                        type="button"
                        className="btn btn-outline-danger"
                        onClick={() => handleDelete(cat)}
                        title="Delete"
                      >
                        <i className="bi bi-trash" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {filteredCategories.length === 0 && (
              <tr>
                <td colSpan={5} className="text-center text-muted py-4">
                  No categories match your filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default CategoriesTab;
