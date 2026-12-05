import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import externalDashboardService from "../../services/externalDashboardService";

const STATUS_BADGES = {
  scheduled: "bg-info text-dark",
  in_progress: "bg-primary",
  completed: "bg-success",
  cancelled: "bg-secondary",
};

const PRIORITY_BADGES = {
  low: "bg-light text-dark border",
  medium: "bg-warning text-dark",
  high: "bg-danger",
};

const EMPTY_FORM = {
  id: null,
  title: "",
  description: "",
  scheduled_date: "",
  start_time: "",
  end_time: "",
  location: "",
  status: "scheduled",
  priority: "medium",
};

const AgendaManagementPanel = ({ slug, actions }) => {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await externalDashboardService.listAgenda(slug);
      setItems(res.data?.items || []);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to load agenda items.");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error("Agenda title is required.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        scheduled_date: form.scheduled_date || null,
        start_time: form.start_time || null,
        end_time: form.end_time || null,
        location: form.location.trim(),
        status: form.status,
        priority: form.priority,
      };
      if (form.id) {
        await externalDashboardService.updateAgenda(slug, form.id, payload);
        toast.success("Agenda item updated.");
      } else {
        await externalDashboardService.createAgenda(slug, payload);
        toast.success("Agenda item scheduled.");
      }
      setForm(EMPTY_FORM);
      setShowForm(false);
      await loadItems();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to save agenda item.");
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (item, newStatus) => {
    try {
      await externalDashboardService.updateAgenda(slug, item.id, { status: newStatus });
      toast.success(`Agenda "${item.title}" marked as ${newStatus.replace("_", " ")}.`);
      await loadItems();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to update agenda status.");
    }
  };

  const handleDelete = async (item) => {
    try {
      await externalDashboardService.deleteAgenda(slug, item.id);
      toast.success("Agenda item removed.");
      await loadItems();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to delete agenda item.");
    }
  };

  const filtered = items.filter((item) => {
    const matchesStatus = statusFilter === "all" || item.status === statusFilter;
    const text = `${item.title} ${item.location} ${item.description}`.toLowerCase();
    return matchesStatus && text.includes(search.trim().toLowerCase());
  });

  return (
    <div className="p-3">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h5 className="mb-0 fw-bold">Agenda &amp; Schedule Management</h5>
          <small className="text-muted">Plan sessions, schedules, locations, and status updates.</small>
        </div>
        {actions?.can_create && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setForm(EMPTY_FORM);
              setShowForm(!showForm);
            }}
          >
            {showForm ? "Close Agenda Form" : "+ Add Agenda Item"}
          </button>
        )}
      </div>

      <div className="row g-2 mb-3">
        <div className="col-6 col-md-3">
          <div className="p-2 rounded border bg-light text-center">
            <div className="fw-bold fs-5">{items.length}</div>
            <small className="text-muted">Total Agendas</small>
          </div>
        </div>
        <div className="col-6 col-md-3">
          <div className="p-2 rounded border bg-light text-center">
            <div className="fw-bold fs-5 text-info">
              {items.filter((i) => i.status === "scheduled").length}
            </div>
            <small className="text-muted">Scheduled</small>
          </div>
        </div>
        <div className="col-6 col-md-3">
          <div className="p-2 rounded border bg-light text-center">
            <div className="fw-bold fs-5 text-primary">
              {items.filter((i) => i.status === "in_progress").length}
            </div>
            <small className="text-muted">In Progress</small>
          </div>
        </div>
        <div className="col-6 col-md-3">
          <div className="p-2 rounded border bg-light text-center">
            <div className="fw-bold fs-5 text-success">
              {items.filter((i) => i.status === "completed").length}
            </div>
            <small className="text-muted">Completed</small>
          </div>
        </div>
      </div>

      {showForm && (
        <div className="card shadow-sm mb-3 border-primary">
          <div className="card-header bg-primary text-white py-2">
            <strong className="small">{form.id ? "Edit Agenda Item" : "New Agenda Item"}</strong>
          </div>
          <div className="card-body">
            <form onSubmit={handleSave}>
              <div className="row g-2 mb-2">
                <div className="col-md-5">
                  <label className="form-label small fw-semibold">Agenda Title *</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="e.g., Morning Reading Hall Session"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    required
                  />
                </div>
                <div className="col-md-3">
                  <label className="form-label small fw-semibold">Location / Hall</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="e.g., Hall A / Room 204"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                  />
                </div>
                <div className="col-md-2">
                  <label className="form-label small fw-semibold">Priority</label>
                  <select
                    className="form-select form-select-sm"
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value })}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
                <div className="col-md-2">
                  <label className="form-label small fw-semibold">Status</label>
                  <select
                    className="form-select form-select-sm"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                  >
                    <option value="scheduled">Scheduled</option>
                    <option value="in_progress">In Progress</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>
              <div className="row g-2 mb-2">
                <div className="col-md-3">
                  <label className="form-label small fw-semibold">Date</label>
                  <input
                    type="date"
                    className="form-control form-control-sm"
                    value={form.scheduled_date}
                    onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })}
                  />
                </div>
                <div className="col-md-2">
                  <label className="form-label small fw-semibold">Start Time</label>
                  <input
                    type="time"
                    className="form-control form-control-sm"
                    value={form.start_time}
                    onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                  />
                </div>
                <div className="col-md-2">
                  <label className="form-label small fw-semibold">End Time</label>
                  <input
                    type="time"
                    className="form-control form-control-sm"
                    value={form.end_time}
                    onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                  />
                </div>
                <div className="col-md-5">
                  <label className="form-label small fw-semibold">Description / Notes</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                {saving ? "Saving..." : form.id ? "Update Agenda" : "Create Agenda"}
              </button>
            </form>
          </div>
        </div>
      )}

      <div className="d-flex flex-wrap gap-2 mb-3">
        <input
          type="text"
          className="form-control form-control-sm w-auto flex-grow-1"
          placeholder="Search agenda items or locations..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="form-select form-select-sm w-auto"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All Statuses</option>
          <option value="scheduled">Scheduled</option>
          <option value="in_progress">In Progress</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {loading ? (
        <div className="text-center text-muted py-4">Loading agenda items...</div>
      ) : (
        <div className="table-responsive border rounded">
          <table className="table table-sm table-hover align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th>Agenda</th>
                <th>Schedule</th>
                <th>Location</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Linked Seats</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center text-muted py-4">
                    No agenda items found.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="fw-semibold">{item.title}</div>
                      <div className="small text-muted">{item.description || "—"}</div>
                    </td>
                    <td className="small">
                      <div>{item.scheduled_date || "Flexible"}</div>
                      {(item.start_time || item.end_time) && (
                        <div className="text-muted">
                          {item.start_time || "?"} – {item.end_time || "?"}
                        </div>
                      )}
                    </td>
                    <td className="small">{item.location || "—"}</td>
                    <td>
                      <span className={`badge ${PRIORITY_BADGES[item.priority] || "bg-secondary"}`}>
                        {item.priority}
                      </span>
                    </td>
                    <td>
                      {actions?.can_edit ? (
                        <select
                          className="form-select form-select-sm"
                          value={item.status}
                          onChange={(e) => handleStatusChange(item, e.target.value)}
                        >
                          <option value="scheduled">Scheduled</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      ) : (
                        <span className={`badge ${STATUS_BADGES[item.status] || "bg-secondary"}`}>
                          {item.status.replace("_", " ")}
                        </span>
                      )}
                    </td>
                    <td className="small">{item.seat_count}</td>
                    <td>
                      <div className="d-flex gap-1">
                        {actions?.can_edit && (
                          <button
                            type="button"
                            className="btn btn-outline-primary btn-sm"
                            onClick={() => {
                              setForm({
                                id: item.id,
                                title: item.title,
                                description: item.description || "",
                                scheduled_date: item.scheduled_date || "",
                                start_time: item.start_time || "",
                                end_time: item.end_time || "",
                                location: item.location || "",
                                status: item.status,
                                priority: item.priority,
                              });
                              setShowForm(true);
                            }}
                          >
                            Edit
                          </button>
                        )}
                        {actions?.can_delete && (
                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm"
                            onClick={() => handleDelete(item)}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default AgendaManagementPanel;
