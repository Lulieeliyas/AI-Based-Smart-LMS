import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import externalDashboardService from "../../services/externalDashboardService";
import DashboardTeamAndRolesPanel from "./DashboardTeamAndRolesPanel";

const EMPTY_DASHBOARD_FORM = {
  id: null,
  slugKey: null,
  name: "",
  slug: "",
  description: "",
  preset_key: "custom",
  modules: ["agenda_management", "seating_management", "custom_tasks", "team_management"],
  manager_mode: "existing",
  manager_id: "",
  new_mgr_username: "",
  new_mgr_password: "",
  new_mgr_email: "",
  new_mgr_first_name: "",
  new_mgr_last_name: "",
  new_mgr_role: "librarian",
  is_default_template: false,
  is_active: true,
  manager_can_manage_roles: true,
  restrict_members_from_main_librarian: true,
};

const LibrarianRoleManagement = () => {
  const [dashboards, setDashboards] = useState([]);
  const [availableModules, setAvailableModules] = useState([]);
  const [presets, setPresets] = useState([]);
  const [assignableUsers, setAssignableUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_DASHBOARD_FORM);
  const [selectedDashboardId, setSelectedDashboardId] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dashRes, usersRes] = await Promise.all([
        externalDashboardService.listDashboards(),
        externalDashboardService.getAssignableUsers(),
      ]);
      const list = dashRes.data?.dashboards || [];
      setDashboards(list);
      setAvailableModules(dashRes.data?.available_modules || []);
      setPresets(dashRes.data?.presets || []);
      setAssignableUsers(usersRes.data?.users || []);

      setSelectedDashboardId((prev) => {
        if (prev && list.some((d) => d.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to load external dashboards.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const toggleModule = (key) => {
    setForm((prev) => ({
      ...prev,
      modules: prev.modules.includes(key)
        ? prev.modules.filter((m) => m !== key)
        : [...prev.modules, key],
    }));
  };

  const applyPresetToForm = (preset) => {
    setForm({
      ...EMPTY_DASHBOARD_FORM,
      name: preset.name,
      description: preset.description,
      preset_key: preset.key,
      modules: preset.modules || [],
      is_default_template: true,
    });
    setShowForm(true);
  };

  const handleSaveDashboard = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error("Dashboard name is required.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        dashboard_type: form.preset_key || "custom",
        modules: form.modules,
        is_default_template: form.is_default_template,
        is_active: form.is_active,
        manager_can_manage_roles: form.manager_can_manage_roles,
        restrict_members_from_main_librarian: form.restrict_members_from_main_librarian,
      };
      if (form.slug.trim()) {
        payload.slug = form.slug.trim();
      }
      if (form.manager_mode === "new" && form.new_mgr_username.trim()) {
        payload.new_manager = {
          username: form.new_mgr_username.trim(),
          password: form.new_mgr_password,
          email: form.new_mgr_email.trim(),
          first_name: form.new_mgr_first_name.trim(),
          last_name: form.new_mgr_last_name.trim(),
          role: form.new_mgr_role,
        };
      } else {
        payload.manager_id = form.manager_id || null;
      }

      let savedRes;
      if (form.id) {
        savedRes = await externalDashboardService.updateDashboard(form.slugKey || form.id, payload);
        toast.success(`External dashboard "${payload.name}" updated.`);
      } else {
        savedRes = await externalDashboardService.createDashboard(payload);
        toast.success(`External dashboard "${payload.name}" created at ${savedRes.data?.external_url}.`);
      }

      setForm(EMPTY_DASHBOARD_FORM);
      setShowForm(false);
      await loadAll();
      if (savedRes?.data?.id) {
        setSelectedDashboardId(savedRes.data.id);
      }
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to save external dashboard.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDashboardActive = async (dash) => {
    try {
      await externalDashboardService.updateDashboard(dash.slug, {
        is_active: !dash.is_active,
      });
      toast.success(
        `Dashboard "${dash.name}" ${!dash.is_active ? "activated" : "paused"}.`
      );
      await loadAll();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to update dashboard status.");
    }
  };

  const handleDeleteDashboard = async (dash) => {
    if (!window.confirm(`Delete external dashboard "${dash.name}" and its roles/assignments?`)) {
      return;
    }
    try {
      await externalDashboardService.deleteDashboard(dash.slug);
      toast.success(`External dashboard "${dash.name}" deleted.`);
      await loadAll();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to delete external dashboard.");
    }
  };

  const selectedDashboard = dashboards.find((d) => d.id === selectedDashboardId) || null;

  if (loading) {
    return (
      <div className="p-4 text-center text-muted">
        Loading external dashboards and role permissions...
      </div>
    );
  }

  return (
    <div className="card shadow-sm border-0 p-3">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h5 className="mb-1 fw-bold">
            External Dashboards, Managers &amp; Role Permissions
          </h5>
          <p className="text-muted small mb-0">
            Create standalone external dashboards (outside the main librarian dashboard), assign managers, add roles, and restrict or pause users.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => {
            setForm(EMPTY_DASHBOARD_FORM);
            setShowForm(!showForm);
          }}
        >
          {showForm ? "Close Dashboard Form" : "+ Create External Dashboard"}
        </button>
      </div>

      {/* Default / Preset Dashboard Templates */}
      {presets.length > 0 && (
        <div className="mb-3 p-2 bg-light rounded border">
          <div className="small fw-semibold text-muted mb-2">
            Quick Default External Dashboard Templates (Click to configure &amp; assign manager):
          </div>
          <div className="d-flex flex-wrap gap-2">
            {presets.map((preset) => (
              <button
                key={preset.key}
                type="button"
                className="btn btn-outline-dark btn-sm"
                onClick={() => applyPresetToForm(preset)}
              >
                <i className="bi bi-layout-wtf me-1" />
                + {preset.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Create / Edit External Dashboard Form */}
      {showForm && (
        <div className="card shadow-sm mb-4 border-primary">
          <div className="card-header bg-primary text-white">
            <h6 className="mb-0">
              {form.id ? `Edit External Dashboard: ${form.name}` : "Create New External Dashboard"}
            </h6>
          </div>
          <div className="card-body">
            <form onSubmit={handleSaveDashboard}>
              <div className="row g-2 mb-3">
                <div className="col-md-4">
                  <label className="form-label small fw-semibold">Dashboard Name *</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="e.g., Agenda Seated Dashboard"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </div>
                <div className="col-md-3">
                  <label className="form-label small fw-semibold">External URL Slug (Optional)</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="auto-generated if empty"
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                  />
                </div>
                <div className="col-md-5">
                  <label className="form-label small fw-semibold">Description / Work Instructions</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="Describe purpose, workflow, and rules..."
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                  />
                </div>
              </div>

              <div className="mb-3">
                <label className="form-label small fw-semibold d-block">
                  Enabled Modules in This External Dashboard
                </label>
                <div className="d-flex flex-wrap gap-2">
                  {availableModules.map((mod) => (
                    <label
                      key={mod.key}
                      className="form-check form-check-inline border rounded px-2 py-1 bg-light small"
                    >
                      <input
                        type="checkbox"
                        className="form-check-input me-1"
                        checked={form.modules.includes(mod.key)}
                        onChange={() => toggleModule(mod.key)}
                      />
                      {mod.label}
                    </label>
                  ))}
                </div>
              </div>

              {/* Assign Manager */}
              <div className="p-3 bg-light rounded border mb-3">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                  <label className="form-label small fw-bold mb-0">
                    Assign Dashboard Manager
                  </label>
                  <div className="btn-group btn-group-sm">
                    <button
                      type="button"
                      className={`btn ${form.manager_mode === "existing" ? "btn-dark" : "btn-outline-dark"}`}
                      onClick={() => setForm({ ...form, manager_mode: "existing" })}
                    >
                      Choose Existing User
                    </button>
                    <button
                      type="button"
                      className={`btn ${form.manager_mode === "new" ? "btn-dark" : "btn-outline-dark"}`}
                      onClick={() => setForm({ ...form, manager_mode: "new" })}
                    >
                      Create New Manager Account
                    </button>
                  </div>
                </div>

                {form.manager_mode === "existing" ? (
                  <select
                    className="form-select form-select-sm"
                    value={form.manager_id}
                    onChange={(e) => setForm({ ...form, manager_id: e.target.value })}
                  >
                    <option value="">-- Optional: Assign Manager Later --</option>
                    {assignableUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name} (@{u.username}) — {u.role}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="row g-2">
                    <div className="col-md-3">
                      <label className="form-label small">Manager Username *</label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        value={form.new_mgr_username}
                        onChange={(e) => setForm({ ...form, new_mgr_username: e.target.value })}
                        required={form.manager_mode === "new"}
                      />
                    </div>
                    <div className="col-md-3">
                      <label className="form-label small">Password *</label>
                      <input
                        type="password"
                        className="form-control form-control-sm"
                        value={form.new_mgr_password}
                        onChange={(e) => setForm({ ...form, new_mgr_password: e.target.value })}
                        required={form.manager_mode === "new"}
                      />
                    </div>
                    <div className="col-md-3">
                      <label className="form-label small">Email</label>
                      <input
                        type="email"
                        className="form-control form-control-sm"
                        value={form.new_mgr_email}
                        onChange={(e) => setForm({ ...form, new_mgr_email: e.target.value })}
                      />
                    </div>
                    <div className="col-md-3">
                      <label className="form-label small">System Role</label>
                      <select
                        className="form-select form-select-sm"
                        value={form.new_mgr_role}
                        onChange={(e) => setForm({ ...form, new_mgr_role: e.target.value })}
                      >
                        <option value="librarian">Librarian Staff</option>
                        <option value="academic_staff">Academic Staff</option>
                        <option value="digital_officer">Digital Officer</option>
                      </select>
                    </div>
                    <div className="col-md-3">
                      <label className="form-label small">First Name</label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        value={form.new_mgr_first_name}
                        onChange={(e) => setForm({ ...form, new_mgr_first_name: e.target.value })}
                      />
                    </div>
                    <div className="col-md-3">
                      <label className="form-label small">Last Name</label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        value={form.new_mgr_last_name}
                        onChange={(e) => setForm({ ...form, new_mgr_last_name: e.target.value })}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="d-flex flex-wrap gap-3 mb-3 small">
                <label className="form-check">
                  <input
                    type="checkbox"
                    className="form-check-input"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  />
                  <span className="form-check-label fw-semibold">Dashboard Active</span>
                </label>
                <label className="form-check">
                  <input
                    type="checkbox"
                    className="form-check-input"
                    checked={form.manager_can_manage_roles}
                    onChange={(e) =>
                      setForm({ ...form, manager_can_manage_roles: e.target.checked })
                    }
                  />
                  <span className="form-check-label">
                    Allow Manager to Add Roles, Assign Users &amp; Set Restrictions
                  </span>
                </label>
                <label className="form-check">
                  <input
                    type="checkbox"
                    className="form-check-input"
                    checked={form.restrict_members_from_main_librarian}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        restrict_members_from_main_librarian: e.target.checked,
                      })
                    }
                  />
                  <span className="form-check-label">
                    Keep Assigned Users External (Restrict Main Librarian Dashboard)
                  </span>
                </label>
              </div>

              <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                {saving
                  ? "Saving..."
                  : form.id
                    ? "Save Dashboard Changes"
                    : "Create External Dashboard"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* External Dashboards Table */}
      <div className="table-responsive border rounded mb-4">
        <table className="table table-sm table-hover align-middle mb-0">
          <thead className="table-light">
            <tr>
              <th>External Dashboard</th>
              <th>Assigned Manager</th>
              <th>Status</th>
              <th>Modules</th>
              <th>Team &amp; Roles</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {dashboards.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center text-muted py-4">
                  No external dashboards created yet. Click "+ Create External Dashboard" or pick a preset above (e.g., Agenda Seated Dashboard).
                </td>
              </tr>
            ) : (
              dashboards.map((dash) => (
                <tr
                  key={dash.id}
                  className={selectedDashboardId === dash.id ? "table-primary" : ""}
                >
                  <td>
                    <div className="fw-bold">{dash.name}</div>
                    <div className="small text-muted">{dash.description || "—"}</div>
                    <code className="small">{dash.external_url}</code>
                  </td>
                  <td>
                    {dash.manager ? (
                      <div>
                        <span className="fw-semibold">{dash.manager.full_name}</span>
                        <div className="small text-muted">@{dash.manager.username}</div>
                      </div>
                    ) : (
                      <span className="badge bg-warning text-dark">Unassigned</span>
                    )}
                  </td>
                  <td>
                    <span className={`badge ${dash.is_active ? "bg-success" : "bg-secondary"}`}>
                      {dash.is_active ? "Active" : "Paused"}
                    </span>
                  </td>
                  <td>
                    {(dash.modules || []).map((k) => (
                      <span key={k} className="badge bg-info text-dark me-1 mb-1">
                        {k}
                      </span>
                    ))}
                  </td>
                  <td className="small">
                    <div>
                      <strong>{dash.working_count}</strong> Working ·{" "}
                      <strong className="text-danger">{dash.restricted_count}</strong> Paused/Restricted
                    </div>
                    <div className="text-muted">{dash.role_count} Roles</div>
                  </td>
                  <td>
                    <div className="d-flex flex-wrap gap-1">
                      <Link
                        to={dash.external_url}
                        className="btn btn-success btn-sm"
                        title="Open this external dashboard in its own workspace"
                      >
                        <i className="bi bi-box-arrow-up-right me-1" />
                        Open External
                      </Link>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setSelectedDashboardId(dash.id)}
                      >
                        Roles &amp; Users
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline-secondary btn-sm"
                        onClick={() => handleToggleDashboardActive(dash)}
                      >
                        {dash.is_active ? "Pause" : "Activate"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm"
                        onClick={() => {
                          setForm({
                            ...EMPTY_DASHBOARD_FORM,
                            id: dash.id,
                            slugKey: dash.slug,
                            name: dash.name,
                            slug: dash.slug,
                            description: dash.description || "",
                            preset_key: dash.dashboard_type || "custom",
                            modules: dash.modules || [],
                            manager_mode: "existing",
                            manager_id: dash.manager_id || "",
                            is_default_template: dash.is_default_template,
                            is_active: dash.is_active,
                            manager_can_manage_roles: dash.manager_can_manage_roles,
                            restrict_members_from_main_librarian:
                              dash.restrict_members_from_main_librarian,
                          });
                          setShowForm(true);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline-danger btn-sm"
                        onClick={() => handleDeleteDashboard(dash)}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Selected Dashboard Roles & User Restrictions Manager */}
      {selectedDashboard && (
        <DashboardTeamAndRolesPanel
          dashboard={selectedDashboard}
          availableModules={availableModules}
          isAdmin={true}
          onUpdated={loadAll}
        />
      )}
    </div>
  );
};

export default LibrarianRoleManagement;
