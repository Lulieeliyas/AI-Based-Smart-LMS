import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import rbacService from '../../../services/rbacService';

const SCOPES = [
  { value: 'all', label: 'All Records' },
  { value: 'department', label: 'Department' },
  { value: 'assigned', label: 'Assigned' },
  { value: 'own', label: 'Own Only' },
];

const PermissionsTab = ({ roles, permissions, permissionGroups, modules, onRefresh }) => {
  const [selectedRoleId, setSelectedRoleId] = useState(() => roles[0]?.id || '');
  const [moduleFilter, setModuleFilter] = useState('all');
  const [selectedPerms, setSelectedPerms] = useState({});
  const [saving, setSaving] = useState(false);

  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState('');

  const selectedRole = useMemo(
    () => roles.find((r) => String(r.id) === String(selectedRoleId)) || null,
    [roles, selectedRoleId]
  );

  useEffect(() => {
    if (!selectedRoleId && roles.length > 0) {
      setSelectedRoleId(roles[0].id);
    }
  }, [roles, selectedRoleId]);

  useEffect(() => {
    if (!selectedRole) {
      setSelectedPerms({});
      return;
    }
    const next = {};
    (selectedRole.permissions || []).forEach((rp) => {
      next[rp.permission] = rp.scope || 'all';
    });
    setSelectedPerms(next);
  }, [selectedRole]);

  const groupedByModule = useMemo(() => {
    const map = {};
    permissions.forEach((p) => {
      if (moduleFilter !== 'all' && p.module_key !== moduleFilter) return;
      if (!map[p.module_key]) {
        map[p.module_key] = {
          moduleKey: p.module_key,
          moduleName: p.module_name,
          items: [],
        };
      }
      map[p.module_key].items.push(p);
    });
    return Object.values(map);
  }, [permissions, moduleFilter]);

  const togglePermission = (permId) => {
    setSelectedPerms((prev) => {
      const next = { ...prev };
      if (next[permId]) {
        delete next[permId];
      } else {
        next[permId] = 'all';
      }
      return next;
    });
  };

  const setScope = (permId, scope) => {
    setSelectedPerms((prev) => ({ ...prev, [permId]: scope }));
  };

  const selectAllForModule = (items, selectAll) => {
    setSelectedPerms((prev) => {
      const next = { ...prev };
      items.forEach((p) => {
        if (selectAll) {
          next[p.id] = next[p.id] || 'all';
        } else {
          delete next[p.id];
        }
      });
      return next;
    });
  };

  const handleSavePermissions = async () => {
    if (!selectedRole) return;
    setSaving(true);
    try {
      const payload = Object.entries(selectedPerms).map(([permId, scope]) => ({
        permission: Number(permId),
        scope,
      }));
      await rbacService.setRolePermissions(selectedRole.id, payload);
      toast.success(`Permissions updated for "${selectedRole.name}".`);
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to update permissions.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    const permIds = Object.keys(selectedPerms).map(Number);
    try {
      await rbacService.createPermissionGroup({
        name: groupName.trim(),
        description: groupDesc.trim(),
        permissions: permIds,
      });
      toast.success(`Permission group "${groupName}" created.`);
      setGroupName('');
      setGroupDesc('');
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to create permission group.');
    }
  };

  const handleApplyGroup = async () => {
    if (!selectedGroupId || !selectedRole) return;
    try {
      await rbacService.applyGroupToRole(selectedGroupId, selectedRole.id, 'all');
      toast.success('Permission group applied to role.');
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to apply group.');
    }
  };

  return (
    <div>
      <div className="card shadow-sm mb-3">
        <div className="card-body">
          <div className="row g-3 align-items-end">
            <div className="col-md-4">
              <label className="form-label small fw-semibold">Configure Role</label>
              <select
                className="form-select form-select-sm"
                value={selectedRoleId}
                onChange={(e) => setSelectedRoleId(e.target.value)}
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.slug})
                  </option>
                ))}
              </select>
            </div>

            <div className="col-md-4">
              <label className="form-label small fw-semibold">Filter by Module</label>
              <select
                className="form-select form-select-sm"
                value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value)}
              >
                <option value="all">All Modules</option>
                {modules.map((m) => (
                  <option key={m.key} value={m.key}>{m.name}</option>
                ))}
              </select>
            </div>

            <div className="col-md-4 text-md-end">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={saving || !selectedRole}
                onClick={handleSavePermissions}
              >
                <i className="bi bi-check2-circle me-1" />
                {saving ? 'Saving...' : 'Save Role Permissions'}
              </button>
            </div>
          </div>

          <div className="row g-2 align-items-end mt-3 pt-3 border-top">
            <div className="col-md-4">
              <label className="form-label small fw-semibold">Apply Permission Group</label>
              <div className="input-group input-group-sm">
                <select
                  className="form-select"
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                >
                  <option value="">Select a group...</option>
                  {permissionGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({(g.permissions || []).length} perms)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-outline-primary"
                  disabled={!selectedGroupId || !selectedRole}
                  onClick={handleApplyGroup}
                >
                  Apply
                </button>
              </div>
            </div>

            <div className="col-md-8">
              <form onSubmit={handleCreateGroup} className="row g-2 align-items-end">
                <div className="col-sm-5">
                  <label className="form-label small fw-semibold">
                    Save Selected as New Group
                  </label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="Group name (e.g. Design Editors)"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                  />
                </div>
                <div className="col-sm-4">
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="Description"
                    value={groupDesc}
                    onChange={(e) => setGroupDesc(e.target.value)}
                  />
                </div>
                <div className="col-sm-3">
                  <button type="submit" className="btn btn-outline-secondary btn-sm w-100">
                    Save Group
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>

      {groupedByModule.map((group) => {
        const allChecked = group.items.every((p) => Boolean(selectedPerms[p.id]));
        return (
          <div key={group.moduleKey} className="card shadow-sm mb-3">
            <div className="card-header d-flex justify-content-between align-items-center">
              <strong>
                {group.moduleName} <code>({group.moduleKey})</code>
              </strong>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => selectAllForModule(group.items, !allChecked)}
              >
                {allChecked ? 'Clear Module' : 'Select All'}
              </button>
            </div>
            <div className="card-body">
              <div className="row g-2">
                {group.items.map((perm) => {
                  const checked = Boolean(selectedPerms[perm.id]);
                  return (
                    <div key={perm.id} className="col-md-6 col-lg-4">
                      <div
                        className={`border rounded p-2 h-100 ${
                          checked ? 'border-primary bg-light' : ''
                        }`}
                      >
                        <div className="d-flex justify-content-between align-items-start gap-2">
                          <div className="form-check">
                            <input
                              id={`perm-${perm.id}`}
                              type="checkbox"
                              className="form-check-input"
                              checked={checked}
                              onChange={() => togglePermission(perm.id)}
                            />
                            <label
                              htmlFor={`perm-${perm.id}`}
                              className="form-check-label small fw-semibold"
                            >
                              {perm.action.toUpperCase()} — <code>{perm.code}</code>
                            </label>
                          </div>
                        </div>
                        {checked && (
                          <div className="mt-2">
                            <select
                              className="form-select form-select-sm"
                              value={selectedPerms[perm.id]}
                              onChange={(e) => setScope(perm.id, e.target.value)}
                            >
                              {SCOPES.map((s) => (
                                <option key={s.value} value={s.value}>
                                  Scope: {s.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default PermissionsTab;
