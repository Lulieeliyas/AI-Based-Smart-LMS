import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import externalDashboardService from "../../services/externalDashboardService";

const formatModuleLabel = (key, availableModules = []) => {
  const found = availableModules.find((m) => m.key === key);
  if (found) return found.label;
  return String(key || "")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

const EMPTY_ROLE_FORM = {
  id: null,
  name: "",
  description: "",
  modules: [],
  can_view: true,
  can_create: true,
  can_edit: true,
  can_delete: false,
  can_manage_team: false,
  is_working: true,
};

const EMPTY_MEMBER_FORM = {
  id: null,
  mode: "existing",
  user_id: "",
  role_id: "",
  is_manager: false,
  is_default_dashboard: true,
  work_status: "working",
  restriction_reason: "",
  denied_modules: [],
  restrict_main_librarian: true,
  new_username: "",
  new_password: "",
  new_email: "",
  new_first_name: "",
  new_last_name: "",
  new_role: "librarian",
};

const WORK_STATUS_BADGE = {
  working: "bg-success",
  not_working: "bg-warning text-dark",
  restricted: "bg-danger",
};

const DashboardTeamAndRolesPanel = ({
  dashboard,
  availableModules = [],
  isAdmin = false,
  onUpdated,
}) => {
  const [roles, setRoles] = useState(dashboard?.roles || []);
  const [members, setMembers] = useState(dashboard?.members || []);
  const [assignableUsers, setAssignableUsers] = useState([]);
  const [subTab, setSubTab] = useState("members");
  const [showRoleForm, setShowRoleForm] = useState(false);
  const [roleForm, setRoleForm] = useState(EMPTY_ROLE_FORM);
  const [showMemberForm, setShowMemberForm] = useState(false);
  const [memberForm, setMemberForm] = useState(EMPTY_MEMBER_FORM);
  const [saving, setSaving] = useState(false);

  const dashboardModules = (dashboard?.modules || []).filter((m) => m !== "team_management");
  const selectableModules = Array.from(
    new Set([...dashboardModules, ...availableModules.map((m) => m.key)])
  );

  const refreshTeamData = useCallback(async () => {
    if (!dashboard?.slug) return;
    try {
      const [rolesRes, membersRes, usersRes] = await Promise.all([
        externalDashboardService.listRoles(dashboard.slug),
        externalDashboardService.listMembers(dashboard.slug),
        externalDashboardService.getAssignableUsers(),
      ]);
      setRoles(rolesRes.data?.roles || []);
      setMembers(membersRes.data?.members || []);
      setAssignableUsers(usersRes.data?.users || []);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to load team and role data.");
    }
  }, [dashboard?.slug]);

  useEffect(() => {
    setRoles(dashboard?.roles || []);
    setMembers(dashboard?.members || []);
    refreshTeamData();
  }, [dashboard?.id, dashboard?.roles, dashboard?.members, refreshTeamData]);

  const toggleModuleInList = (list, setUpdater, key) => {
    const next = list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
    setUpdater(next);
  };

  const handleSaveRole = async (e) => {
    e.preventDefault();
    if (!roleForm.name.trim()) {
      toast.error("Role name is required.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: roleForm.name.trim(),
        description: roleForm.description.trim(),
        modules: roleForm.modules,
        can_view: roleForm.can_view,
        can_create: roleForm.can_create,
        can_edit: roleForm.can_edit,
        can_delete: roleForm.can_delete,
        can_manage_team: roleForm.can_manage_team,
        is_working: roleForm.is_working,
      };
      if (roleForm.id) {
        await externalDashboardService.updateRole(dashboard.slug, roleForm.id, payload);
        toast.success(`Role "${payload.name}" updated.`);
      } else {
        await externalDashboardService.createRole(dashboard.slug, payload);
        toast.success(`Role "${payload.name}" created.`);
      }
      setRoleForm(EMPTY_ROLE_FORM);
      setShowRoleForm(false);
      await refreshTeamData();
      if (onUpdated) onUpdated();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to save role.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRoleWorking = async (role) => {
    try {
      await externalDashboardService.updateRole(dashboard.slug, role.id, {
        is_working: !role.is_working,
      });
      toast.success(
        `Role "${role.name}" marked as ${!role.is_working ? "Working" : "Not Working"}.`
      );
      await refreshTeamData();
      if (onUpdated) onUpdated();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to update role status.");
    }
  };

  const handleDeleteRole = async (role) => {
    try {
      await externalDashboardService.deleteRole(dashboard.slug, role.id);
      toast.success(`Role "${role.name}" deleted.`);
      await refreshTeamData();
      if (onUpdated) onUpdated();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to delete role.");
    }
  };

  const handleSaveMember = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const basePayload = {
        role_id: memberForm.role_id ? Number(memberForm.role_id) : null,
        work_status: memberForm.work_status,
        restriction_reason: memberForm.restriction_reason.trim(),
        denied_modules: memberForm.denied_modules,
        is_default_dashboard: memberForm.is_default_dashboard,
        restrict_main_librarian: memberForm.restrict_main_librarian,
      };
      if (isAdmin) {
        basePayload.is_manager = memberForm.is_manager;
      }

      if (memberForm.id) {
        await externalDashboardService.updateMember(dashboard.slug, memberForm.id, basePayload);
        toast.success("Member permissions and status updated.");
      } else {
        if (memberForm.mode === "new" && isAdmin) {
          basePayload.new_user = {
            username: memberForm.new_username.trim(),
            password: memberForm.new_password,
            email: memberForm.new_email.trim(),
            first_name: memberForm.new_first_name.trim(),
            last_name: memberForm.new_last_name.trim(),
            role: memberForm.new_role,
          };
        } else {
          if (!memberForm.user_id) {
            toast.error("Please select a user to assign.");
            setSaving(false);
            return;
          }
          basePayload.user_id = memberForm.user_id;
        }
        await externalDashboardService.assignMember(dashboard.slug, basePayload);
        toast.success("User assigned to external dashboard.");
      }
      setMemberForm(EMPTY_MEMBER_FORM);
      setShowMemberForm(false);
      await refreshTeamData();
      if (onUpdated) onUpdated();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to save member assignment.");
    } finally {
      setSaving(false);
    }
  };

  const handleQuickMemberStatus = async (member, workStatus) => {
    let reason = member.restriction_reason || "";
    if (workStatus === "restricted" && !reason) {
      reason = "Restricted by dashboard manager/administrator.";
    } else if (workStatus === "working") {
      reason = "";
    }
    try {
      await externalDashboardService.updateMember(dashboard.slug, member.id, {
        work_status: workStatus,
        restriction_reason: reason,
      });
      toast.success(`@${member.username} status set to ${workStatus.replace("_", " ")}.`);
      await refreshTeamData();
      if (onUpdated) onUpdated();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to update user work status.");
    }
  };

  const handleRemoveMember = async (member) => {
    try {
      await externalDashboardService.removeMember(dashboard.slug, member.id);
      toast.success(`@${member.username} removed from ${dashboard.name}.`);
      await refreshTeamData();
      if (onUpdated) onUpdated();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to remove user.");
    }
  };

  return (
    <div className="p-3 bg-light rounded border">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h6 className="mb-0 fw-bold">
            Team, Roles &amp; User Restrictions — {dashboard.name}
          </h6>
          <small className="text-muted">
            Add roles, assign users, set module permissions, and control who works or is restricted.
          </small>
        </div>
        <div className="btn-group btn-group-sm">
          <button
            type="button"
            className={`btn ${subTab === "members" ? "btn-primary" : "btn-outline-primary"}`}
            onClick={() => setSubTab("members")}
          >
            Assigned Users &amp; Restrictions ({members.length})
          </button>
          <button
            type="button"
            className={`btn ${subTab === "roles" ? "btn-primary" : "btn-outline-primary"}`}
            onClick={() => setSubTab("roles")}
          >
            Dashboard Roles &amp; Permissions ({roles.length})
          </button>
        </div>
      </div>

      {subTab === "members" && (
        <div>
          <div className="d-flex justify-content-end mb-2">
            <button
              type="button"
              className="btn btn-success btn-sm"
              onClick={() => {
                setMemberForm({
                  ...EMPTY_MEMBER_FORM,
                  role_id: roles[0]?.id ? String(roles[0].id) : "",
                  restrict_main_librarian: dashboard.restrict_members_from_main_librarian ?? true,
                });
                setShowMemberForm(!showMemberForm);
              }}
            >
              {showMemberForm ? "Close User Form" : "+ Assign / Restrict User"}
            </button>
          </div>

          {showMemberForm && (
            <div className="card shadow-sm mb-3 border-success">
              <div className="card-header bg-success text-white py-2">
                <strong className="small">
                  {memberForm.id ? "Edit Assigned User & Restrictions" : "Assign User to External Dashboard"}
                </strong>
              </div>
              <div className="card-body">
                <form onSubmit={handleSaveMember}>
                  {!memberForm.id && (
                    <div className="mb-3">
                      {isAdmin && (
                        <div className="btn-group btn-group-sm mb-2">
                          <button
                            type="button"
                            className={`btn ${memberForm.mode === "existing" ? "btn-dark" : "btn-outline-dark"}`}
                            onClick={() => setMemberForm({ ...memberForm, mode: "existing" })}
                          >
                            Select Existing User
                          </button>
                          <button
                            type="button"
                            className={`btn ${memberForm.mode === "new" ? "btn-dark" : "btn-outline-dark"}`}
                            onClick={() => setMemberForm({ ...memberForm, mode: "new" })}
                          >
                            Create New User Account
                          </button>
                        </div>
                      )}

                      {memberForm.mode === "existing" || !isAdmin ? (
                        <div>
                          <label className="form-label small fw-semibold">User *</label>
                          <select
                            className="form-select form-select-sm"
                            value={memberForm.user_id}
                            onChange={(e) => setMemberForm({ ...memberForm, user_id: e.target.value })}
                            required
                          >
                            <option value="">-- Choose User --</option>
                            {assignableUsers.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.full_name} (@{u.username}) — {u.role}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div className="row g-2">
                          <div className="col-md-3">
                            <label className="form-label small fw-semibold">Username *</label>
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              value={memberForm.new_username}
                              onChange={(e) => setMemberForm({ ...memberForm, new_username: e.target.value })}
                              required
                            />
                          </div>
                          <div className="col-md-3">
                            <label className="form-label small fw-semibold">Password *</label>
                            <input
                              type="password"
                              className="form-control form-control-sm"
                              value={memberForm.new_password}
                              onChange={(e) => setMemberForm({ ...memberForm, new_password: e.target.value })}
                              required
                            />
                          </div>
                          <div className="col-md-3">
                            <label className="form-label small fw-semibold">Email</label>
                            <input
                              type="email"
                              className="form-control form-control-sm"
                              value={memberForm.new_email}
                              onChange={(e) => setMemberForm({ ...memberForm, new_email: e.target.value })}
                            />
                          </div>
                          <div className="col-md-3">
                            <label className="form-label small fw-semibold">System Role</label>
                            <select
                              className="form-select form-select-sm"
                              value={memberForm.new_role}
                              onChange={(e) => setMemberForm({ ...memberForm, new_role: e.target.value })}
                            >
                              <option value="librarian">Librarian Staff</option>
                              <option value="academic_staff">Academic Staff</option>
                              <option value="digital_officer">Digital Officer</option>
                            </select>
                          </div>
                          <div className="col-md-3">
                            <label className="form-label small fw-semibold">First Name</label>
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              value={memberForm.new_first_name}
                              onChange={(e) => setMemberForm({ ...memberForm, new_first_name: e.target.value })}
                            />
                          </div>
                          <div className="col-md-3">
                            <label className="form-label small fw-semibold">Last Name</label>
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              value={memberForm.new_last_name}
                              onChange={(e) => setMemberForm({ ...memberForm, new_last_name: e.target.value })}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="row g-2 mb-2">
                    <div className="col-md-4">
                      <label className="form-label small fw-semibold">Dashboard Role</label>
                      <select
                        className="form-select form-select-sm"
                        value={memberForm.role_id}
                        onChange={(e) => setMemberForm({ ...memberForm, role_id: e.target.value })}
                      >
                        <option value="">-- Inherit Dashboard Modules --</option>
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} {r.is_working ? "" : "(Paused)"}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-md-3">
                      <label className="form-label small fw-semibold">Work Status</label>
                      <select
                        className="form-select form-select-sm"
                        value={memberForm.work_status}
                        onChange={(e) => setMemberForm({ ...memberForm, work_status: e.target.value })}
                      >
                        <option value="working">Working (Active)</option>
                        <option value="not_working">Not Working (Paused)</option>
                        <option value="restricted">Restricted (Blocked)</option>
                      </select>
                    </div>
                    <div className="col-md-5">
                      <label className="form-label small fw-semibold">Restriction / Status Note</label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="Optional reason shown if restricted or not working..."
                        value={memberForm.restriction_reason}
                        onChange={(e) => setMemberForm({ ...memberForm, restriction_reason: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="mb-2">
                    <label className="form-label small fw-semibold d-block">
                      Restrict Specific Modules for This User (Denied Modules)
                    </label>
                    <div className="d-flex flex-wrap gap-2">
                      {selectableModules.map((key) => (
                        <label
                          key={key}
                          className="form-check form-check-inline border rounded px-2 py-1 bg-white small"
                        >
                          <input
                            type="checkbox"
                            className="form-check-input me-1"
                            checked={memberForm.denied_modules.includes(key)}
                            onChange={() =>
                              toggleModuleInList(
                                memberForm.denied_modules,
                                (next) => setMemberForm({ ...memberForm, denied_modules: next }),
                                key
                              )
                            }
                          />
                          Restrict: {formatModuleLabel(key, availableModules)}
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="d-flex flex-wrap gap-3 mb-3 small">
                    {isAdmin && (
                      <label className="form-check">
                        <input
                          type="checkbox"
                          className="form-check-input"
                          checked={memberForm.is_manager}
                          onChange={(e) => setMemberForm({ ...memberForm, is_manager: e.target.checked })}
                        />
                        <span className="form-check-label fw-semibold">Dashboard Manager</span>
                      </label>
                    )}
                    <label className="form-check">
                      <input
                        type="checkbox"
                        className="form-check-input"
                        checked={memberForm.is_default_dashboard}
                        onChange={(e) =>
                          setMemberForm({ ...memberForm, is_default_dashboard: e.target.checked })
                        }
                      />
                      <span className="form-check-label">Default Dashboard on Login</span>
                    </label>
                    <label className="form-check">
                      <input
                        type="checkbox"
                        className="form-check-input"
                        checked={memberForm.restrict_main_librarian}
                        onChange={(e) =>
                          setMemberForm({ ...memberForm, restrict_main_librarian: e.target.checked })
                        }
                      />
                      <span className="form-check-label">Restrict from Main Librarian Dashboard</span>
                    </label>
                  </div>

                  <button type="submit" className="btn btn-success btn-sm" disabled={saving}>
                    {saving ? "Saving..." : memberForm.id ? "Update Member" : "Assign User"}
                  </button>
                </form>
              </div>
            </div>
          )}

          <div className="table-responsive bg-white rounded border">
            <table className="table table-sm table-hover align-middle mb-0">
              <thead className="table-light">
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Allowed Modules</th>
                  <th>Restrictions</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center text-muted py-3">
                      No users assigned yet. Assign a manager or staff member above.
                    </td>
                  </tr>
                ) : (
                  members.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <div className="fw-semibold">
                          {m.full_name}{" "}
                          {m.is_manager && <span className="badge bg-primary ms-1">Manager</span>}
                        </div>
                        <div className="small text-muted">
                          @{m.username} · {m.user_role}
                        </div>
                      </td>
                      <td>
                        <span className="badge bg-info text-dark">{m.role_name}</span>
                        {!m.role_is_working && (
                          <div className="small text-danger">Role paused</div>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${WORK_STATUS_BADGE[m.work_status] || "bg-secondary"}`}>
                          {m.work_status.replace("_", " ")}
                        </span>
                        {m.restriction_reason && (
                          <div className="small text-muted">{m.restriction_reason}</div>
                        )}
                      </td>
                      <td>
                        {(m.effective_modules || []).length === 0 ? (
                          <span className="text-muted small">None active</span>
                        ) : (
                          m.effective_modules.map((k) => (
                            <span key={k} className="badge bg-secondary me-1 mb-1">
                              {formatModuleLabel(k, availableModules)}
                            </span>
                          ))
                        )}
                      </td>
                      <td className="small">
                        {m.restrict_main_librarian ? (
                          <span className="badge bg-dark me-1">External Only</span>
                        ) : (
                          <span className="badge bg-light text-dark border me-1">Main Allowed</span>
                        )}
                        {(m.denied_modules || []).length > 0 && (
                          <div className="text-danger mt-1">
                            Denied: {m.denied_modules.join(", ")}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="d-flex flex-wrap gap-1">
                          {m.work_status !== "working" && (
                            <button
                              type="button"
                              className="btn btn-outline-success btn-sm"
                              onClick={() => handleQuickMemberStatus(m, "working")}
                            >
                              Set Working
                            </button>
                          )}
                          {m.work_status !== "not_working" && (
                            <button
                              type="button"
                              className="btn btn-outline-warning btn-sm"
                              onClick={() => handleQuickMemberStatus(m, "not_working")}
                            >
                              Not Working
                            </button>
                          )}
                          {m.work_status !== "restricted" && (
                            <button
                              type="button"
                              className="btn btn-outline-danger btn-sm"
                              onClick={() => handleQuickMemberStatus(m, "restricted")}
                            >
                              Restrict
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-outline-primary btn-sm"
                            onClick={() => {
                              setMemberForm({
                                ...EMPTY_MEMBER_FORM,
                                id: m.id,
                                user_id: m.user_id,
                                role_id: m.role_id ? String(m.role_id) : "",
                                is_manager: m.is_manager,
                                is_default_dashboard: m.is_default_dashboard,
                                work_status: m.work_status,
                                restriction_reason: m.restriction_reason || "",
                                denied_modules: m.denied_modules || [],
                                restrict_main_librarian: m.restrict_main_librarian,
                              });
                              setShowMemberForm(true);
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-secondary btn-sm"
                            onClick={() => handleRemoveMember(m)}
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "roles" && (
        <div>
          <div className="d-flex justify-content-end mb-2">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setRoleForm({
                  ...EMPTY_ROLE_FORM,
                  modules: dashboardModules,
                });
                setShowRoleForm(!showRoleForm);
              }}
            >
              {showRoleForm ? "Close Role Form" : "+ Add Dashboard Role"}
            </button>
          </div>

          {showRoleForm && (
            <div className="card shadow-sm mb-3 border-primary">
              <div className="card-header bg-primary text-white py-2">
                <strong className="small">
                  {roleForm.id ? "Edit Dashboard Role" : "Create Role for This Dashboard"}
                </strong>
              </div>
              <div className="card-body">
                <form onSubmit={handleSaveRole}>
                  <div className="row g-2 mb-2">
                    <div className="col-md-4">
                      <label className="form-label small fw-semibold">Role Name *</label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="e.g., Seat Supervisor"
                        value={roleForm.name}
                        onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                        required
                      />
                    </div>
                    <div className="col-md-8">
                      <label className="form-label small fw-semibold">Role Duties / Notes</label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="What this role works on..."
                        value={roleForm.description}
                        onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="mb-2">
                    <label className="form-label small fw-semibold d-block">
                      Modules Allowed for This Role
                    </label>
                    <div className="d-flex flex-wrap gap-2">
                      {selectableModules.map((key) => (
                        <label
                          key={key}
                          className="form-check form-check-inline border rounded px-2 py-1 bg-white small"
                        >
                          <input
                            type="checkbox"
                            className="form-check-input me-1"
                            checked={roleForm.modules.includes(key)}
                            onChange={() =>
                              toggleModuleInList(
                                roleForm.modules,
                                (next) => setRoleForm({ ...roleForm, modules: next }),
                                key
                              )
                            }
                          />
                          {formatModuleLabel(key, availableModules)}
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="d-flex flex-wrap gap-3 mb-3 small">
                    <label className="form-check">
                      <input
                        type="checkbox"
                        className="form-check-input"
                        checked={roleForm.is_working}
                        onChange={(e) => setRoleForm({ ...roleForm, is_working: e.target.checked })}
                      />
                      <span className="form-check-label fw-semibold">Role Works (Active)</span>
                    </label>
                    <label className="form-check">
                      <input
                        type="checkbox"
                        className="form-check-input"
                        checked={roleForm.can_view}
                        onChange={(e) => setRoleForm({ ...roleForm, can_view: e.target.checked })}
                      />
                      <span className="form-check-label">Can View</span>
                    </label>
                    <label className="form-check">
                      <input
                        type="checkbox"
                        className="form-check-input"
                        checked={roleForm.can_create}
                        onChange={(e) => setRoleForm({ ...roleForm, can_create: e.target.checked })}
                      />
                      <span className="form-check-label">Can Create</span>
                    </label>
                    <label className="form-check">
                      <input
                        type="checkbox"
                        className="form-check-input"
                        checked={roleForm.can_edit}
                        onChange={(e) => setRoleForm({ ...roleForm, can_edit: e.target.checked })}
                      />
                      <span className="form-check-label">Can Edit</span>
                    </label>
                    <label className="form-check">
                      <input
                        type="checkbox"
                        className="form-check-input"
                        checked={roleForm.can_delete}
                        onChange={(e) => setRoleForm({ ...roleForm, can_delete: e.target.checked })}
                      />
                      <span className="form-check-label">Can Delete</span>
                    </label>
                    <label className="form-check">
                      <input
                        type="checkbox"
                        className="form-check-input"
                        checked={roleForm.can_manage_team}
                        onChange={(e) => setRoleForm({ ...roleForm, can_manage_team: e.target.checked })}
                      />
                      <span className="form-check-label">Can Manage Roles &amp; Users</span>
                    </label>
                  </div>

                  <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                    {saving ? "Saving..." : roleForm.id ? "Update Role" : "Create Role"}
                  </button>
                </form>
              </div>
            </div>
          )}

          <div className="table-responsive bg-white rounded border">
            <table className="table table-sm table-hover align-middle mb-0">
              <thead className="table-light">
                <tr>
                  <th>Role</th>
                  <th>Working Status</th>
                  <th>Modules</th>
                  <th>Permissions</th>
                  <th>Members</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {roles.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center text-muted py-3">
                      No roles defined yet. Click "+ Add Dashboard Role" to create one.
                    </td>
                  </tr>
                ) : (
                  roles.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <div className="fw-semibold">{r.name}</div>
                        <div className="small text-muted">{r.description || "—"}</div>
                      </td>
                      <td>
                        <span className={`badge ${r.is_working ? "bg-success" : "bg-warning text-dark"}`}>
                          {r.is_working ? "Works (Active)" : "Not Working (Paused)"}
                        </span>
                      </td>
                      <td>
                        {(r.modules || []).map((k) => (
                          <span key={k} className="badge bg-info text-dark me-1 mb-1">
                            {formatModuleLabel(k, availableModules)}
                          </span>
                        ))}
                      </td>
                      <td className="small">
                        {[
                          r.can_view && "View",
                          r.can_create && "Create",
                          r.can_edit && "Edit",
                          r.can_delete && "Delete",
                          r.can_manage_team && "Manage Team",
                        ]
                          .filter(Boolean)
                          .join(", ") || "None"}
                      </td>
                      <td>{r.member_count}</td>
                      <td>
                        <div className="d-flex flex-wrap gap-1">
                          <button
                            type="button"
                            className={`btn btn-sm ${r.is_working ? "btn-outline-warning" : "btn-outline-success"}`}
                            onClick={() => handleToggleRoleWorking(r)}
                          >
                            {r.is_working ? "Pause Role" : "Activate Role"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-primary btn-sm"
                            onClick={() => {
                              setRoleForm({
                                id: r.id,
                                name: r.name,
                                description: r.description || "",
                                modules: r.modules || [],
                                can_view: r.can_view,
                                can_create: r.can_create,
                                can_edit: r.can_edit,
                                can_delete: r.can_delete,
                                can_manage_team: r.can_manage_team,
                                is_working: r.is_working,
                              });
                              setShowRoleForm(true);
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm"
                            onClick={() => handleDeleteRole(r)}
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
        </div>
      )}
    </div>
  );
};

export default DashboardTeamAndRolesPanel;
