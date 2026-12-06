import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { useLanguage } from '../../context/LanguageContext';
import { useNotifications } from '../../context/NotificationContext';
import { useRbac } from '../../context/RbacContext';
import bookService from '../../services/bookService';
import digitalService from '../../services/digitalService';
import rbacService from '../../services/rbacService';
import reportService from '../../services/reportService';
import userService from '../../services/userService';
import {
  formatRelativeTime,
  translateNotification,
} from '../../utils/notificationUtils';

const CHART_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];

const unwrap = (res) => {
  const data = res?.data ?? res;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
};

const WidgetRenderer = ({ widget, preview = false, onRecordChanged }) => {
  const navigate = useNavigate();
  const { hasPermission, navigation, pages } = useRbac();
  const { notifications, openNotification } = useNotifications();
  const { language, t } = useLanguage();

  const type = widget.widget_type || widget.component_type || 'custom_banner';
  const cfg = widget.config || {};
  const moduleKey = cfg.module_key || 'workspace';

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [formState, setFormState] = useState({
    title: '',
    description: '',
    category: '',
    file: null,
  });
  const [submitting, setSubmitting] = useState(false);

  const loadWidgetData = useCallback(async () => {
    if (preview) return;

    if (
      ['stats_card', 'chart', 'data_table', 'approvals_widget', 'tasks_widget'].includes(type) &&
      (cfg.source === 'workspace' || !cfg.source)
    ) {
      if (!hasPermission(`${moduleKey}.view`)) return;
      setLoading(true);
      try {
        const res = await rbacService.listWorkspaceRecords({ module_key: moduleKey });
        setRecords(unwrap(res));
      } catch {
        setRecords([]);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (type === 'books_widget') {
      setLoading(true);
      try {
        const res = await bookService.getBooks({ page_size: cfg.limit || 6 });
        setRecords(unwrap(res));
      } catch {
        setRecords([]);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (type === 'digital_resources_widget') {
      setLoading(true);
      try {
        const res = await digitalService.getResources({ page_size: cfg.limit || 6 });
        setRecords(unwrap(res));
      } catch {
        setRecords([]);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (type === 'users_widget' && hasPermission('users.view')) {
      setLoading(true);
      try {
        const res = await userService.getUsers();
        setRecords(unwrap(res).slice(0, cfg.limit || 6));
      } catch {
        setRecords([]);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (type === 'reports_summary' && hasPermission('reports.view')) {
      setLoading(true);
      try {
        const res = await reportService.listSubmissions();
        setRecords(unwrap(res).slice(0, cfg.limit || 6));
      } catch {
        setRecords([]);
      } finally {
        setLoading(false);
      }
    }
  }, [preview, type, cfg.source, cfg.limit, moduleKey, hasPermission]);

  useEffect(() => {
    loadWidgetData();
  }, [loadWidgetData]);

  const handleSubmitForm = async (e) => {
    e.preventDefault();
    if (preview) {
      toast.info('Preview mode: form submission disabled.');
      return;
    }
    if (!formState.title.trim()) {
      toast.error('Title is required.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = new FormData();
      payload.append('module_key', moduleKey);
      payload.append('record_type', cfg.record_type || 'item');
      payload.append('title', formState.title.trim());
      payload.append('description', formState.description.trim());
      payload.append('category', formState.category.trim());
      if (formState.file) {
        payload.append('file', formState.file);
      }

      if (editingId) {
        await rbacService.updateWorkspaceRecord(editingId, payload);
        toast.success('Record updated.');
        setEditingId(null);
      } else {
        await rbacService.createWorkspaceRecord(payload);
        toast.success('Record created.');
      }
      setFormState({ title: '', description: '', category: '', file: null });
      await loadWidgetData();
      if (onRecordChanged) onRecordChanged();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Operation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransition = async (id, targetStatus) => {
    if (preview) return;
    try {
      await rbacService.transitionWorkspaceRecord(id, targetStatus);
      toast.success(`Record marked as ${targetStatus}.`);
      await loadWidgetData();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Permission denied or transition failed.');
    }
  };

  const handleDelete = async (id) => {
    if (preview) return;
    if (!window.confirm('Delete this record?')) return;
    try {
      await rbacService.deleteWorkspaceRecord(id);
      toast.success('Record deleted.');
      await loadWidgetData();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Delete failed.');
    }
  };

  const startEdit = (item) => {
    setEditingId(item.id);
    setFormState({
      title: item.title || '',
      description: item.description || '',
      category: item.category || '',
      file: null,
    });
  };

  // 1. Custom Banner
  if (type === 'custom_banner') {
    return (
      <div className="card shadow-sm border-0 bg-primary text-white h-100">
        <div className="card-body d-flex flex-wrap justify-content-between align-items-center gap-3 p-4">
          <div>
            <span className="badge bg-light text-primary mb-2">
              {cfg.badge || 'Dynamic Workspace'}
            </span>
            <h4 className="mb-1 text-white">{widget.title}</h4>
            <p className="mb-0 opacity-75">
              {cfg.subtitle || 'Configured dynamically via the No-Code Dashboard Builder.'}
            </p>
          </div>
          {cfg.action_path && (
            <Link to={cfg.action_path} className="btn btn-light fw-semibold">
              {cfg.action_label || 'Open'} <i className="bi bi-arrow-right ms-1" />
            </Link>
          )}
        </div>
      </div>
    );
  }

  // 2. Statistics Cards
  if (type === 'stats_card') {
    const total = records.length;
    const published = records.filter((r) => r.status === 'published').length;
    const pending = records.filter((r) => r.status === 'pending' || r.status === 'draft').length;
    const approved = records.filter((r) => r.status === 'approved').length;

    const kpis = [
      { label: 'Total Records', value: total, tone: 'primary', icon: 'bi-collection' },
      { label: 'Published', value: published, tone: 'success', icon: 'bi-check-circle' },
      { label: 'Pending / Draft', value: pending, tone: 'warning', icon: 'bi-hourglass-split' },
      { label: 'Approved', value: approved, tone: 'info', icon: 'bi-shield-check' },
    ];

    return (
      <div className="card shadow-sm h-100">
        <div className="card-body">
          <h6 className="card-title fw-bold mb-3">{widget.title}</h6>
          <div className="row g-3">
            {kpis.map((kpi) => (
              <div key={kpi.label} className="col-6 col-md-3">
                <div className={`p-3 rounded border bg-light border-${kpi.tone}`}>
                  <div className="d-flex justify-content-between align-items-center">
                    <small className="text-muted fw-semibold">{kpi.label}</small>
                    <i className={`bi ${kpi.icon} text-${kpi.tone}`} />
                  </div>
                  <div className="fs-4 fw-bold mt-1">{loading ? '…' : kpi.value}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 3. Chart / Graph
  if (type === 'chart') {
    const counts = records.reduce((acc, item) => {
      const key = item.status || 'draft';
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
    const chartData = Object.entries(counts).map(([name, value]) => ({ name, value }));
    if (chartData.length === 0) {
      chartData.push({ name: 'No Data', value: 0 });
    }

    return (
      <div className="card shadow-sm h-100">
        <div className="card-body">
          <h6 className="card-title fw-bold mb-3">{widget.title}</h6>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              {cfg.chart_type === 'pie' ? (
                <PieChart>
                  <Pie data={chartData} dataKey="value" nameKey="name" outerRadius={80} label>
                    {chartData.map((entry, idx) => (
                      <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              ) : (
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="value" fill="#2563eb" radius={[6, 6, 0, 0]} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    );
  }

  // 4. Submission / Upload Form
  if (type === 'submission_form') {
    const canCreate = hasPermission(`${moduleKey}.create`);
    const canEdit = hasPermission(`${moduleKey}.edit`);
    const canUpload = hasPermission(`${moduleKey}.upload`);

    if (!canCreate && !editingId) {
      return (
        <div className="card shadow-sm h-100">
          <div className="card-body">
            <h6 className="fw-bold">{widget.title}</h6>
            <p className="text-muted small mb-0">
              You do not have create permission for <code>{moduleKey}</code>.
            </p>
          </div>
        </div>
      );
    }

    return (
      <div className="card shadow-sm h-100">
        <div className="card-body">
          <h6 className="card-title fw-bold mb-3">
            {editingId ? `Edit Item #${editingId}` : widget.title}
          </h6>
          <form onSubmit={handleSubmitForm}>
            <div className="mb-2">
              <label className="form-label small fw-semibold">Title *</label>
              <input
                type="text"
                className="form-control form-control-sm"
                value={formState.title}
                onChange={(e) => setFormState((p) => ({ ...p, title: e.target.value }))}
                required
              />
            </div>
            <div className="mb-2">
              <label className="form-label small fw-semibold">Category</label>
              <input
                type="text"
                className="form-control form-control-sm"
                value={formState.category}
                onChange={(e) => setFormState((p) => ({ ...p, category: e.target.value }))}
              />
            </div>
            <div className="mb-2">
              <label className="form-label small fw-semibold">Description</label>
              <textarea
                rows={2}
                className="form-control form-control-sm"
                value={formState.description}
                onChange={(e) => setFormState((p) => ({ ...p, description: e.target.value }))}
              />
            </div>
            {(cfg.allow_file_upload !== false && canUpload) && (
              <div className="mb-3">
                <label className="form-label small fw-semibold">Attachment / File</label>
                <input
                  type="file"
                  className="form-control form-control-sm"
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, file: e.target.files?.[0] || null }))
                  }
                />
              </div>
            )}
            <div className="d-flex gap-2">
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={submitting || (editingId && !canEdit)}
              >
                {submitting ? 'Saving...' : editingId ? 'Save Changes' : 'Submit'}
              </button>
              {editingId && (
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm"
                  onClick={() => {
                    setEditingId(null);
                    setFormState({ title: '', description: '', category: '', file: null });
                  }}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    );
  }

  // 5. Data Table / Tasks / Approvals
  if (['data_table', 'tasks_widget', 'approvals_widget'].includes(type)) {
    const canEdit = hasPermission(`${moduleKey}.edit`);
    const canDelete = hasPermission(`${moduleKey}.delete`);
    const canPublish = hasPermission(`${moduleKey}.publish`);
    const canApprove = hasPermission(`${moduleKey}.approve`);

    const filtered = records.filter((item) => {
      if (type === 'approvals_widget' && !['pending', 'draft'].includes(item.status)) {
        return false;
      }
      if (!searchTerm.trim()) return true;
      const q = searchTerm.toLowerCase();
      return (
        String(item.title || '').toLowerCase().includes(q) ||
        String(item.category || '').toLowerCase().includes(q) ||
        String(item.status || '').toLowerCase().includes(q)
      );
    });

    return (
      <div className="card shadow-sm h-100">
        <div className="card-body">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <h6 className="card-title fw-bold mb-0">{widget.title}</h6>
            <div className="d-flex gap-2">
              <input
                type="search"
                className="form-control form-control-sm"
                placeholder="Filter..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ width: '100%', maxWidth: 200 }}
              />
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={loadWidgetData}
              >
                <i className="bi bi-arrow-clockwise" />
              </button>
            </div>
          </div>

          {editingId && (
            <form onSubmit={handleSubmitForm} className="border rounded p-3 mb-3 bg-light">
              <div className="row g-2 align-items-end">
                <div className="col-md-4">
                  <label className="form-label small fw-semibold">Title</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    value={formState.title}
                    onChange={(e) => setFormState((p) => ({ ...p, title: e.target.value }))}
                    required
                  />
                </div>
                <div className="col-md-4">
                  <label className="form-label small fw-semibold">Description</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    value={formState.description}
                    onChange={(e) => setFormState((p) => ({ ...p, description: e.target.value }))}
                  />
                </div>
                <div className="col-md-4 d-flex gap-2">
                  <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
                    Save
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm"
                    onClick={() => setEditingId(null)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </form>
          )}

          {loading ? (
            <p className="text-muted small">Loading...</p>
          ) : filtered.length === 0 ? (
            <p className="text-muted small mb-0">No records found.</p>
          ) : (
            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th>File</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(0, cfg.limit || 10).map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="fw-semibold small">{item.title}</div>
                        {item.description && (
                          <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                            {item.description}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className="badge bg-light text-dark border">
                          {item.category || item.record_type || 'General'}
                        </span>
                      </td>
                      <td>
                        <span className="badge bg-secondary">{item.status}</span>
                      </td>
                      <td>
                        {item.file_url ? (
                          <a
                            href={item.file_url}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-sm btn-outline-info py-0"
                          >
                            File
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <div className="d-flex flex-wrap gap-1">
                          {canEdit && (
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-primary py-0"
                              onClick={() => startEdit(item)}
                            >
                              Edit
                            </button>
                          )}
                          {canApprove && item.status !== 'approved' && (
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-success py-0"
                              onClick={() => handleTransition(item.id, 'approved')}
                            >
                              Approve
                            </button>
                          )}
                          {canPublish && item.status !== 'published' && (
                            <button
                              type="button"
                              className="btn btn-sm btn-success py-0"
                              onClick={() => handleTransition(item.id, 'published')}
                            >
                              Publish
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-danger py-0"
                              onClick={() => handleDelete(item.id)}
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
          )}
        </div>
      </div>
    );
  }

  // 6. Books / Digital / Users / Reports Widgets
  if (type === 'books_widget') {
    return (
      <div className="card shadow-sm h-100">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <h6 className="fw-bold mb-0">{widget.title}</h6>
            <Link to="/books" className="small text-decoration-none">View all</Link>
          </div>
          <div className="list-group list-group-flush">
            {records.map((book) => (
              <Link
                key={book.id}
                to={`/books/${book.id}`}
                className="list-group-item list-group-item-action px-0 d-flex justify-content-between"
              >
                <span className="small fw-semibold">{book.title}</span>
                <span className="badge bg-light text-dark border">
                  {book.available_copies ?? book.available_quantity ?? 0} avail
                </span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (type === 'digital_resources_widget') {
    return (
      <div className="card shadow-sm h-100">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <h6 className="fw-bold mb-0">{widget.title}</h6>
            <Link to="/digital" className="small text-decoration-none">View all</Link>
          </div>
          <div className="list-group list-group-flush">
            {records.map((res) => (
              <Link
                key={res.id}
                to={`/digital?resource_id=${res.id}`}
                className="list-group-item list-group-item-action px-0 d-flex justify-content-between"
              >
                <span className="small fw-semibold">{res.title}</span>
                <span className="badge bg-info text-dark">{res.resource_type}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (type === 'users_widget') {
    return (
      <div className="card shadow-sm h-100">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <h6 className="fw-bold mb-0">{widget.title}</h6>
            <Link to="/users" className="small text-decoration-none">Manage</Link>
          </div>
          {!hasPermission('users.view') ? (
            <p className="text-muted small mb-0">Requires users.view permission.</p>
          ) : (
            <div className="list-group list-group-flush">
              {records.map((u) => (
                <div key={u.id} className="list-group-item px-0 d-flex justify-content-between">
                  <span className="small fw-semibold">{u.username}</span>
                  <span className="badge bg-secondary">{u.role}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (type === 'reports_summary') {
    return (
      <div className="card shadow-sm h-100">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <h6 className="fw-bold mb-0">{widget.title}</h6>
            <Link to="/reports" className="small text-decoration-none">Open Reports</Link>
          </div>
          <div className="list-group list-group-flush">
            {records.length === 0 ? (
              <p className="text-muted small mb-0">No reports available.</p>
            ) : (
              records.map((rep) => (
                <Link
                  key={rep.id}
                  to={`/reports?submission_id=${rep.id}`}
                  className="list-group-item list-group-item-action px-0 d-flex justify-content-between"
                >
                  <span className="small fw-semibold">{rep.title}</span>
                  <span className="badge bg-secondary">{rep.status}</span>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  // 7. Real-Time Notifications Widget
  if (type === 'notifications') {
    return (
      <div className="card shadow-sm h-100">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <h6 className="fw-bold mb-0">🔔 {widget.title || t('notifications.title')}</h6>
            <Link to="/notifications" className="small text-decoration-none">
              {t('notifications.viewAll')}
            </Link>
          </div>
          {notifications.length === 0 ? (
            <p className="text-muted small mb-0">{t('notifications.emptyTitle')}</p>
          ) : (
            <div className="list-group list-group-flush">
              {notifications.slice(0, cfg.limit || 5).map((notif) => {
                const localized = translateNotification(notif, language);
                return (
                  <button
                    key={notif.id}
                    type="button"
                    className="list-group-item list-group-item-action px-0 text-start"
                    onClick={() => openNotification(notif)}
                  >
                    <div className="d-flex justify-content-between">
                      <strong className="small">{localized.title}</strong>
                      <small className="text-muted">
                        {formatRelativeTime(notif.created_at, language)}
                      </small>
                    </div>
                    <div className="small text-muted">{localized.message}</div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 8. Search Bar
  if (type === 'search_bar') {
    return (
      <div className="card shadow-sm">
        <div className="card-body">
          <form
            className="input-group"
            onSubmit={(e) => {
              e.preventDefault();
              const target = cfg.target || '/books';
              navigate(`${target}?search=${encodeURIComponent(searchTerm)}`);
            }}
          >
            <span className="input-group-text">
              <i className="bi bi-search" />
            </span>
            <input
              type="search"
              className="form-control"
              placeholder={cfg.placeholder || 'Search library catalog...'}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            <button type="submit" className="btn btn-primary">
              Search
            </button>
          </form>
        </div>
      </div>
    );
  }

  // 9. Navigation Widget
  if (type === 'navigation_widget') {
    const items = [
      ...navigation.map((n) => ({ label: n.label, path: n.path, icon: n.icon })),
      ...pages.map((p) => ({ label: p.title, path: `/p/${p.slug}`, icon: 'bi-file-earmark-text' })),
    ];
    return (
      <div className="card shadow-sm h-100">
        <div className="card-body">
          <h6 className="fw-bold mb-3">{widget.title}</h6>
          <div className="d-flex flex-wrap gap-2">
            {items.length === 0 ? (
              <span className="text-muted small">No custom navigation links configured.</span>
            ) : (
              items.map((item) => (
                <Link key={`${item.path}-${item.label}`} to={item.path} className="btn btn-outline-primary btn-sm">
                  <i className={`bi ${item.icon || 'bi-link-45deg'} me-1`} />
                  {item.label}
                </Link>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  // 10. Recent Activities / Default fallback
  return (
    <div className="card shadow-sm h-100">
      <div className="card-body">
        <h6 className="fw-bold mb-2">{widget.title}</h6>
        <p className="text-muted small mb-0">
          {cfg.description || 'Live dynamic component ready.'}
        </p>
      </div>
    </div>
  );
};

export default WidgetRenderer;
