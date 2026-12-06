import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import rbacService from '../../../services/rbacService';

const UserRolesTab = ({ roles }) => {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [editingUser, setEditingUser] = useState(null);
  const [selectedRoleIds, setSelectedRoleIds] = useState([]);
  const [primaryRoleId, setPrimaryRoleId] = useState('');
  const [effectivePreview, setEffectivePreview] = useState(null);
  const [saving, setSaving] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await rbacService.listUserRoleAssignments({
        search,
        role: roleFilter,
      });
      setUsers(res.data?.users || []);
    } catch {
      toast.error('Failed to load user role assignments.');
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter]);

  useEffect(() => {
    const timer = setTimeout(loadUsers, 250);
    return () => clearTimeout(timer);
  }, [loadUsers]);

  const openAssign = async (u) => {
    setEditingUser(u);
    const ids = (u.roles || []).map((r) => r.id);
    setSelectedRoleIds(ids);
    const primary = (u.roles || []).find((r) => r.is_primary) || u.roles?.[0];
    setPrimaryRoleId(primary?.id || '');
    try {
      const res = await rbacService.getUserEffectiveWorkspace(u.id);
      setEffectivePreview(res.data);
    } catch {
      setEffectivePreview(null);
    }
  };

  const toggleRole = (roleId) => {
    setSelectedRoleIds((prev) => {
      const exists = prev.includes(roleId);
      const next = exists ? prev.filter((id) => id !== roleId) : [...prev, roleId];
      if (!next.includes(Number(primaryRoleId))) {
        setPrimaryRoleId(next[0] || '');
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (!editingUser) return;
    if (selectedRoleIds.length === 0) {
      toast.error('Select at least one role.');
      return;
    }
    setSaving(true);
    try {
      const res = await rbacService.assignUserRoles({
        user_id: editingUser.id,
        role_ids: selectedRoleIds,
        primary_role_id: Number(primaryRoleId || selectedRoleIds[0]),
      });
      setEffectivePreview(res.data?.workspace || null);
      toast.success(`Roles updated for "${editingUser.username}".`);
      await loadUsers();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to assign roles.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleUserActive = async (u) => {
    try {
      await rbacService.assignUserRoles({
        user_id: u.id,
        is_active: !u.is_active,
      });
      toast.success(`User "${u.username}" ${u.is_active ? 'deactivated' : 'activated'}.`);
      await loadUsers();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to toggle user status.');
    }
  };

  return (
    <div>
      <div className="d-flex flex-wrap gap-2 mb-3">
        <input
          type="search"
          className="form-control form-control-sm"
          placeholder="Search users by name or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ width: '100%', maxWidth: 260 }}
        />
        <select
          className="form-select form-select-sm"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          style={{ width: '100%', maxWidth: 200 }}
        >
          <option value="all">All Roles</option>
          {roles.map((r) => (
            <option key={r.id} value={r.slug}>{r.name}</option>
          ))}
        </select>
      </div>

      {editingUser && (
        <div className="card shadow-sm mb-4 border-primary">
          <div className="card-header bg-primary text-white d-flex justify-content-between align-items-center">
            <span>Assign Roles to {editingUser.username}</span>
            <button
              type="button"
              className="btn-close btn-close-white btn-sm"
              onClick={() => setEditingUser(null)}
            />
          </div>
          <div className="card-body">
            <div className="row g-3">
              <div className="col-md-7">
                <label className="form-label small fw-semibold">Assigned Roles (Multi-Role)</label>
                <div className="row g-2">
                  {roles.filter((r) => r.is_active).map((role) => {
                    const checked = selectedRoleIds.includes(role.id);
                    return (
                      <div key={role.id} className="col-sm-6">
                        <div className={`border rounded p-2 ${checked ? 'border-primary bg-light' : ''}`}>
                          <div className="form-check">
                            <input
                              id={`ur-${role.id}`}
                              type="checkbox"
                              className="form-check-input"
                              checked={checked}
                              onChange={() => toggleRole(role.id)}
                            />
                            <label htmlFor={`ur-${role.id}`} className="form-check-label small fw-semibold">
                              {role.name}
                            </label>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {selectedRoleIds.length > 0 && (
                  <div className="mt-3">
                    <label className="form-label small fw-semibold">Primary Role (Default Dashboard)</label>
                    <select
                      className="form-select form-select-sm"
                      value={primaryRoleId}
                      onChange={(e) => setPrimaryRoleId(e.target.value)}
                    >
                      {roles
                        .filter((r) => selectedRoleIds.includes(r.id))
                        .map((r) => (
                          <option key={r.id} value={r.id}>{r.name}</option>
                        ))}
                    </select>
                  </div>
                )}

                <div className="mt-3 d-flex gap-2">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={saving}
                    onClick={handleSave}
                  >
                    {saving ? 'Assigning...' : 'Save Role Assignment'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm"
                    onClick={() => setEditingUser(null)}
                  >
                    Close
                  </button>
                </div>
              </div>

              <div className="col-md-5">
                <div className="border rounded p-3 bg-light h-100">
                  <h6 className="fw-bold mb-2">Effective Access Preview</h6>
                  {effectivePreview ? (
                    <>
                      <div className="small mb-2">
                        <strong>Default Dashboard:</strong>{' '}
                        {effectivePreview.default_dashboard?.name || 'Standard Role Dashboard'}
                      </div>
                      <div className="small mb-2">
                        <strong>Custom Pages:</strong> {(effectivePreview.pages || []).length}
                      </div>
                      <div className="small fw-semibold mb-1">
                        Inherited Permissions ({(effectivePreview.permissions || []).length})
                      </div>
                      <div className="d-flex flex-wrap gap-1" style={{ maxHeight: 160, overflowY: 'auto' }}>
                        {(effectivePreview.permissions || []).map((code) => (
                          <span key={code} className="badge bg-secondary">
                            {code}
                          </span>
                        ))}
                      </div>
                    </>
                  ) : (
                    <span className="text-muted small">Loading preview...</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-muted small">Loading users...</p>
      ) : (
        <div className="table-responsive">
          <table className="table table-hover align-middle">
            <thead>
              <tr>
                <th>User</th>
                <th>Assigned Roles</th>
                <th>Permissions</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="fw-bold">{u.full_name || u.username}</div>
                    <div className="small text-muted">
                      @{u.username} · {u.email}
                    </div>
                  </td>
                  <td>
                    <div className="d-flex flex-wrap gap-1">
                      {(u.roles || []).map((r) => (
                        <span
                          key={r.id}
                          className={`badge ${r.is_primary ? 'bg-primary' : 'bg-secondary'}`}
                        >
                          {r.name}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <span className="badge bg-info text-dark">{u.permission_count} perms</span>
                  </td>
                  <td>
                    <span className={`badge ${u.is_active ? 'bg-success' : 'bg-danger'}`}>
                      {u.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    <div className="d-flex gap-1">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary"
                        onClick={() => openAssign(u)}
                      >
                        Assign Roles
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-warning"
                        onClick={() => handleToggleUserActive(u)}
                      >
                        {u.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default UserRolesTab;
