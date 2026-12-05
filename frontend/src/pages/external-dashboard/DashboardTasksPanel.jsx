import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import externalDashboardService from "../../services/externalDashboardService";

const EMPTY_TASK = {
  id: null,
  title: "",
  details: "",
  status: "todo",
  priority: "medium",
  due_date: "",
};

const DashboardTasksPanel = ({ slug, actions }) => {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_TASK);
  const [saving, setSaving] = useState(false);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await externalDashboardService.listTasks(slug);
      setTasks(res.data?.tasks || []);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to load dashboard tasks.");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error("Task title is required.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        details: form.details.trim(),
        status: form.status,
        priority: form.priority,
        due_date: form.due_date || null,
      };
      if (form.id) {
        await externalDashboardService.updateTask(slug, form.id, payload);
        toast.success("Task updated.");
      } else {
        await externalDashboardService.createTask(slug, payload);
        toast.success("Task created.");
      }
      setForm(EMPTY_TASK);
      setShowForm(false);
      await loadTasks();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to save task.");
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (task, status) => {
    try {
      await externalDashboardService.updateTask(slug, task.id, { status });
      await loadTasks();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to update task.");
    }
  };

  const handleDelete = async (task) => {
    try {
      await externalDashboardService.deleteTask(slug, task.id);
      toast.success("Task deleted.");
      await loadTasks();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to delete task.");
    }
  };

  return (
    <div className="p-3">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <div>
          <h5 className="mb-0 fw-bold">Dashboard Tasks &amp; Operations</h5>
          <small className="text-muted">Track operational items assigned within this dashboard.</small>
        </div>
        {actions?.can_create && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setForm(EMPTY_TASK);
              setShowForm(!showForm);
            }}
          >
            {showForm ? "Close Task Form" : "+ Add Task"}
          </button>
        )}
      </div>

      {showForm && (
        <div className="card shadow-sm mb-3 border-primary">
          <div className="card-body">
            <form onSubmit={handleSave}>
              <div className="row g-2 mb-2">
                <div className="col-md-5">
                  <label className="form-label small fw-semibold">Title *</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    required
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
                    <option value="todo">To Do</option>
                    <option value="in_progress">In Progress</option>
                    <option value="done">Done</option>
                  </select>
                </div>
                <div className="col-md-3">
                  <label className="form-label small fw-semibold">Due Date</label>
                  <input
                    type="date"
                    className="form-control form-control-sm"
                    value={form.due_date}
                    onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                  />
                </div>
              </div>
              <div className="mb-2">
                <label className="form-label small fw-semibold">Details</label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  value={form.details}
                  onChange={(e) => setForm({ ...form, details: e.target.value })}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                {saving ? "Saving..." : form.id ? "Update Task" : "Save Task"}
              </button>
            </form>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-center text-muted py-4">Loading tasks...</div>
      ) : (
        <div className="table-responsive border rounded">
          <table className="table table-sm table-hover align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th>Task</th>
                <th>Priority</th>
                <th>Due Date</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {tasks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center text-muted py-4">
                    No tasks added yet.
                  </td>
                </tr>
              ) : (
                tasks.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div className="fw-semibold">{t.title}</div>
                      <div className="small text-muted">{t.details || "—"}</div>
                    </td>
                    <td>
                      <span className="badge bg-light text-dark border">{t.priority}</span>
                    </td>
                    <td className="small">{t.due_date || "—"}</td>
                    <td>
                      {actions?.can_edit ? (
                        <select
                          className="form-select form-select-sm w-auto"
                          value={t.status}
                          onChange={(e) => handleStatusChange(t, e.target.value)}
                        >
                          <option value="todo">To Do</option>
                          <option value="in_progress">In Progress</option>
                          <option value="done">Done</option>
                        </select>
                      ) : (
                        <span className="badge bg-secondary">{t.status}</span>
                      )}
                    </td>
                    <td>
                      <div className="d-flex gap-1">
                        {actions?.can_edit && (
                          <button
                            type="button"
                            className="btn btn-outline-primary btn-sm"
                            onClick={() => {
                              setForm({
                                id: t.id,
                                title: t.title,
                                details: t.details || "",
                                status: t.status,
                                priority: t.priority,
                                due_date: t.due_date || "",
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
                            onClick={() => handleDelete(t)}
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

export default DashboardTasksPanel;
