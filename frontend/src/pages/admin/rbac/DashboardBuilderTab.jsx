import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import rbacService from '../../../services/rbacService';
import WidgetRenderer from '../../../components/rbac/WidgetRenderer';

const STARTER_TEMPLATES = {
  graphic_design: {
    label: 'Graphic Design Studio (Drawing, Uploads, Platforms, Team Chat)',
    widgets: (title) => [
      {
        widget_type: 'custom_banner',
        title: `${title || 'Graphic Design'} Studio`,
        column_span: 12,
        config: {
          subtitle: 'Create artwork with the interactive drawing canvas, upload designs, connect external platforms, and chat with your team.',
        },
      },
      {
        widget_type: 'drawing_canvas',
        title: 'Interactive Drawing & Design Studio',
        column_span: 12,
        config: { module_key: 'workspace', record_type: 'design' },
      },
      {
        widget_type: 'platform_links',
        title: 'Connected Design Platforms & Tools',
        column_span: 6,
        config: {
          platforms: [
            { name: 'Canva', url: 'https://www.canva.com', icon: 'bi-palette' },
            { name: 'Figma', url: 'https://www.figma.com', icon: 'bi-vector-pen' },
            { name: 'Adobe Express', url: 'https://express.adobe.com', icon: 'bi-brush' },
            { name: 'Google Drive', url: 'https://drive.google.com', icon: 'bi-cloud' },
            { name: 'Digital Library', url: '/digital', icon: 'bi-file-earmark-pdf' },
            { name: 'Book Catalog', url: '/books', icon: 'bi-book' },
          ],
        },
      },
      {
        widget_type: 'team_chat',
        title: 'Design Team Chat & Feedback',
        column_span: 6,
        config: { module_key: 'workspace', record_type: 'chat_message' },
      },
      {
        widget_type: 'submission_form',
        title: 'Upload Design Files & Assets',
        column_span: 6,
        config: { module_key: 'workspace', record_type: 'design', allow_file_upload: true },
      },
      {
        widget_type: 'data_table',
        title: 'Design Projects & Saved Sketches',
        column_span: 6,
        config: { source: 'workspace', module_key: 'workspace', limit: 10 },
      },
    ],
  },
  finance: {
    label: 'Finance & Payments (Fines, Receipts, Approvals, Reports)',
    widgets: (title) => [
      {
        widget_type: 'custom_banner',
        title: `${title || 'Finance & Payments'} Workspace`,
        column_span: 12,
        config: { subtitle: 'Manage fine records, verify payment receipts, review approvals, and generate financial reports.' },
      },
      {
        widget_type: 'platform_links',
        title: 'Finance & Payment Tools',
        column_span: 6,
        config: {
          platforms: [
            { name: 'Fines & Payments', url: '/fines', icon: 'bi-cash-coin' },
            { name: 'Reports & Analytics', url: '/reports', icon: 'bi-bar-chart' },
            { name: 'Notifications', url: '/notifications', icon: 'bi-bell' },
          ],
        },
      },
      {
        widget_type: 'team_chat',
        title: 'Finance Team Chat',
        column_span: 6,
        config: { module_key: 'workspace', record_type: 'chat_message' },
      },
      {
        widget_type: 'stats_card',
        title: 'Finance Workspace Summary',
        column_span: 6,
        config: { source: 'workspace', module_key: 'workspace' },
      },
      {
        widget_type: 'approvals_widget',
        title: 'Pending Financial Approvals',
        column_span: 6,
        config: { source: 'workspace', module_key: 'workspace' },
      },
    ],
  },
  operations: {
    label: 'Operations & Tasks (KPIs, Tasks, Forms, Chat)',
    widgets: (title) => [
      {
        widget_type: 'custom_banner',
        title: `${title || 'Operations'} Workspace`,
        column_span: 12,
        config: { subtitle: 'Track assigned tasks, submit deliverables, and collaborate with your team.' },
      },
      {
        widget_type: 'stats_card',
        title: 'Overview Metrics',
        column_span: 6,
        config: { source: 'workspace', module_key: 'workspace' },
      },
      {
        widget_type: 'tasks_widget',
        title: 'Tasks & Assignments',
        column_span: 6,
        config: { module_key: 'workspace', record_type: 'task' },
      },
      {
        widget_type: 'team_chat',
        title: 'Team Chat',
        column_span: 6,
        config: { module_key: 'workspace', record_type: 'chat_message' },
      },
      {
        widget_type: 'notifications',
        title: 'Recent Notifications',
        column_span: 6,
        config: { limit: 5 },
      },
    ],
  },
  standard: {
    label: 'Standard Role Workspace (Overview, Tasks, Forms, Chat)',
    widgets: (title) => [
      {
        widget_type: 'custom_banner',
        title: `${title || 'Role'} Workspace`,
        column_span: 12,
        config: { subtitle: 'Your role-specific workspace with live tools, tasks, team chat, and quick links.' },
      },
      {
        widget_type: 'stats_card',
        title: 'Workspace Overview',
        column_span: 6,
        config: { source: 'workspace', module_key: 'workspace' },
      },
      {
        widget_type: 'notifications',
        title: 'Notifications',
        column_span: 6,
        config: { limit: 5 },
      },
      {
        widget_type: 'submission_form',
        title: 'Submit Work / Upload File',
        column_span: 6,
        config: { module_key: 'workspace', record_type: 'item', allow_file_upload: true },
      },
      {
        widget_type: 'team_chat',
        title: 'Team Chat & Collaboration',
        column_span: 6,
        config: { module_key: 'workspace', record_type: 'chat_message' },
      },
    ],
  },
  blank: {
    label: 'Blank Canvas (Add widgets manually)',
    widgets: () => [],
  },
};

const DashboardBuilderTab = ({
  dashboards,
  roles,
  modules,
  permissions,
  widgetLibrary,
  onRefresh,
}) => {
  const [selectedDashId, setSelectedDashId] = useState(() => dashboards[0]?.id || '');
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    title: '',
    description: '',
    role: '',
    layout_type: 'grid',
    preset: 'standard',
    is_default: true,
    is_published: true,
  });

  const [widgets, setWidgets] = useState([]);
  const [previewMode, setPreviewMode] = useState(false);
  const [versions, setVersions] = useState([]);
  const [showVersions, setShowVersions] = useState(false);
  const [dragIndex, setDragIndex] = useState(null);
  const [saving, setSaving] = useState(false);

  const selectedDash =
    dashboards.find((d) => String(d.id) === String(selectedDashId)) || null;

  useEffect(() => {
    if (!selectedDashId && dashboards.length > 0) {
      setSelectedDashId(dashboards[0].id);
    }
  }, [dashboards, selectedDashId]);

  useEffect(() => {
    if (!selectedDash) {
      setWidgets([]);
      return;
    }
    setWidgets(
      (selectedDash.widgets || []).map((w, idx) => ({
        ...w,
        order: idx,
        config: w.config || {},
      }))
    );
  }, [selectedDash]);

  const handleCreateDashboard = async (e) => {
    e.preventDefault();
    if (!createForm.name.trim()) return;
    try {
      const { preset, ...payload } = createForm;
      const res = await rbacService.createDashboard({
        ...payload,
        name: createForm.name.trim(),
        title: createForm.title.trim() || createForm.name.trim(),
        role: createForm.role ? Number(createForm.role) : null,
      });

      const template = STARTER_TEMPLATES[preset];
      const starterWidgets = template ? template.widgets(res.data.title || res.data.name) : [];
      if (starterWidgets.length > 0) {
        await rbacService.saveDashboardLayout(res.data.id, {
          layout_type: res.data.layout_type,
          is_default: res.data.is_default,
          widgets: starterWidgets.map((w, idx) => ({
            ...w,
            section: 'main',
            row_span: 1,
            order: idx,
            is_visible: true,
          })),
        });
      }

      toast.success(`Dashboard "${res.data.name}" created with ${starterWidgets.length} widgets.`);
      setShowCreate(false);
      setCreateForm({
        name: '',
        title: '',
        description: '',
        role: '',
        layout_type: 'grid',
        preset: 'standard',
        is_default: true,
        is_published: true,
      });
      await onRefresh();
      setSelectedDashId(res.data.id);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to create dashboard.');
    }
  };

  const applyStarterTemplate = (presetKey) => {
    const tpl = STARTER_TEMPLATES[presetKey];
    if (!tpl || !selectedDash) return;
    const starter = tpl.widgets(selectedDash.title || selectedDash.name).map((w, idx) => ({
      id: `temp-${Date.now()}-${idx}-${Math.random()}`,
      widget_type: w.widget_type,
      title: w.title,
      section: 'main',
      column_span: w.column_span || 6,
      row_span: 1,
      order: idx,
      config: { ...(w.config || {}) },
      required_permission: '',
      is_visible: true,
    }));
    setWidgets(starter);
    toast.info(`Loaded "${presetKey.replace('_', ' ')}" starter widgets. Click "Save Layout" to apply!`);
  };

  const addWidget = (libItem) => {
    setWidgets((prev) => [
      ...prev,
      {
        id: `temp-${Date.now()}-${Math.random()}`,
        widget_type: libItem.widget_type,
        title: libItem.name,
        section: 'main',
        column_span: libItem.default_column_span || 6,
        row_span: 1,
        order: prev.length,
        config: { ...(libItem.default_config || {}) },
        required_permission: '',
        is_visible: true,
      },
    ]);
  };

  const updateWidget = (index, patch) => {
    setWidgets((prev) =>
      prev.map((w, idx) => (idx === index ? { ...w, ...patch } : w))
    );
  };

  const removeWidget = (index) => {
    setWidgets((prev) => prev.filter((_, idx) => idx !== index));
  };

  const moveWidget = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= widgets.length || fromIdx === toIdx) return;
    setWidgets((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next.map((w, idx) => ({ ...w, order: idx }));
    });
  };

  const handleDropOnCanvas = (e, targetIdx = null) => {
    e.preventDefault();
    const paletteType = e.dataTransfer.getData('widget_type');
    if (paletteType) {
      const libItem = widgetLibrary.find((item) => item.widget_type === paletteType);
      if (libItem) addWidget(libItem);
      return;
    }
    if (dragIndex !== null && targetIdx !== null) {
      moveWidget(dragIndex, targetIdx);
      setDragIndex(null);
    }
  };

  const handleSaveLayout = async () => {
    if (!selectedDash) return;
    setSaving(true);
    try {
      await rbacService.saveDashboardLayout(selectedDash.id, {
        widgets: widgets.map((w, idx) => ({
          widget_type: w.widget_type,
          title: w.title,
          section: w.section || 'main',
          column_span: Number(w.column_span || 6),
          row_span: Number(w.row_span || 1),
          order: idx,
          config: w.config || {},
          required_permission: w.required_permission || null,
          is_visible: w.is_visible !== false,
        })),
      });
      toast.success('Dashboard layout saved and versioned.');
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to save layout.');
    } finally {
      setSaving(false);
    }
  };

  const handlePublishToggle = async () => {
    if (!selectedDash) return;
    try {
      if (selectedDash.is_published) {
        await rbacService.unpublishDashboard(selectedDash.id);
        toast.info('Dashboard unpublished.');
      } else {
        await rbacService.publishDashboard(selectedDash.id);
        toast.success('Dashboard published.');
      }
      await onRefresh();
    } catch {
      toast.error('Failed to change publish status.');
    }
  };

  const handleDuplicate = async () => {
    if (!selectedDash) return;
    try {
      const res = await rbacService.duplicateDashboard(
        selectedDash.id,
        `${selectedDash.name} Copy`,
        selectedDash.role
      );
      toast.success('Dashboard duplicated.');
      await onRefresh();
      setSelectedDashId(res.data.id);
    } catch {
      toast.error('Failed to duplicate dashboard.');
    }
  };

  const loadVersions = async () => {
    if (!selectedDash) return;
    try {
      const res = await rbacService.getDashboardVersions(selectedDash.id);
      setVersions(res.data || []);
      setShowVersions((v) => !v);
    } catch {
      toast.error('Failed to load version history.');
    }
  };

  const handleRestoreVersion = async (versionId) => {
    if (!selectedDash) return;
    if (!window.confirm('Restore this dashboard version?')) return;
    try {
      await rbacService.restoreDashboardVersion(selectedDash.id, versionId);
      toast.success('Dashboard version restored.');
      setShowVersions(false);
      await onRefresh();
    } catch {
      toast.error('Failed to restore version.');
    }
  };

  return (
    <div>
      {/* Top Toolbar */}
      <div className="card shadow-sm mb-3">
        <div className="card-body d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div className="d-flex flex-wrap align-items-center gap-2">
            <select
              className="form-select form-select-sm"
              style={{ width: '100%', maxWidth: 260 }}
              value={selectedDashId}
              onChange={(e) => setSelectedDashId(e.target.value)}
            >
              <option value="">Select dashboard...</option>
              {dashboards.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} {d.role_name ? `(${d.role_name})` : ''}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setShowCreate((v) => !v)}
            >
              <i className="bi bi-plus-lg me-1" /> New Dashboard
            </button>
          </div>

          {selectedDash && (
            <div className="d-flex flex-wrap gap-2">
              <button
                type="button"
                className={`btn btn-sm ${previewMode ? 'btn-info' : 'btn-outline-info'}`}
                onClick={() => setPreviewMode((v) => !v)}
              >
                <i className="bi bi-eye me-1" />
                {previewMode ? 'Exit Preview' : 'Preview'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={handleDuplicate}
              >
                Duplicate
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-dark"
                onClick={loadVersions}
              >
                Versions (v{selectedDash.version})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${
                  selectedDash.is_published ? 'btn-outline-warning' : 'btn-outline-success'
                }`}
                onClick={handlePublishToggle}
              >
                {selectedDash.is_published ? 'Unpublish' : 'Publish'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-success"
                disabled={saving}
                onClick={handleSaveLayout}
              >
                <i className="bi bi-save me-1" />
                {saving ? 'Saving...' : 'Save Layout'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Create Dashboard Form */}
      {showCreate && (
        <form onSubmit={handleCreateDashboard} className="card shadow-sm mb-3 border-primary">
          <div className="card-header bg-primary text-white">Create New Role Dashboard</div>
          <div className="card-body">
            <div className="row g-2">
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Dashboard Name *</label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder="e.g., Graphic Designer Studio"
                  value={createForm.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    const lower = val.toLowerCase();
                    let nextPreset = createForm.preset;
                    if (lower.includes('design') || lower.includes('graphic')) {
                      nextPreset = 'graphic_design';
                    } else if (lower.includes('finance') || lower.includes('payment')) {
                      nextPreset = 'finance';
                    }
                    setCreateForm((p) => ({ ...p, name: val, preset: nextPreset }));
                  }}
                  required
                />
              </div>
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Assign to Role</label>
                <select
                  className="form-select form-select-sm"
                  value={createForm.role}
                  onChange={(e) => setCreateForm((p) => ({ ...p, role: e.target.value }))}
                >
                  <option value="">Any / Unassigned</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </div>
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Starter Template</label>
                <select
                  className="form-select form-select-sm"
                  value={createForm.preset}
                  onChange={(e) => setCreateForm((p) => ({ ...p, preset: e.target.value }))}
                >
                  {Object.entries(STARTER_TEMPLATES).map(([key, tpl]) => (
                    <option key={key} value={key}>{tpl.label}</option>
                  ))}
                </select>
              </div>
              <div className="col-md-8">
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder="Description"
                  value={createForm.description}
                  onChange={(e) => setCreateForm((p) => ({ ...p, description: e.target.value }))}
                />
              </div>
              <div className="col-md-4 d-flex align-items-center gap-3">
                <div className="form-check mb-0">
                  <input
                    id="dash-default"
                    type="checkbox"
                    className="form-check-input"
                    checked={createForm.is_default}
                    onChange={(e) => setCreateForm((p) => ({ ...p, is_default: e.target.checked }))}
                  />
                  <label htmlFor="dash-default" className="form-check-label small">
                    Default for Role
                  </label>
                </div>
                <button type="submit" className="btn btn-primary btn-sm ms-auto">
                  Create
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Version History Drawer */}
      {showVersions && (
        <div className="card shadow-sm mb-3">
          <div className="card-header d-flex justify-content-between">
            <strong>Published Configuration Versions</strong>
            <button
              type="button"
              className="btn-close btn-sm"
              onClick={() => setShowVersions(false)}
            />
          </div>
          <div className="card-body">
            {versions.length === 0 ? (
              <span className="text-muted small">No saved versions yet.</span>
            ) : (
              <div className="list-group list-group-flush">
                {versions.map((v) => (
                  <div
                    key={v.id}
                    className="list-group-item px-0 d-flex justify-content-between align-items-center"
                  >
                    <div>
                      <strong>v{v.version_number}</strong> — {v.note || 'Snapshot'}{' '}
                      <small className="text-muted">
                        by {v.created_by_username} ({new Date(v.created_at).toLocaleString()})
                      </small>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-primary"
                      onClick={() => handleRestoreVersion(v.id)}
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {!selectedDash ? (
        <div className="alert alert-info">
          Create a dashboard above or select an existing dashboard to open the visual builder.
        </div>
      ) : previewMode ? (
        <div className="border rounded p-3 bg-light">
          <div className="mb-3">
            <h4>{selectedDash.title || selectedDash.name}</h4>
            <p className="text-muted small mb-0">{selectedDash.description}</p>
          </div>
          <div className="row g-3">
            {widgets.map((w, idx) => (
              <div key={w.id || idx} className={`col-12 col-lg-${w.column_span || 6}`}>
                <WidgetRenderer widget={w} preview />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="row g-3">
          {/* Palette */}
          <div className="col-lg-4">
            <div className="card shadow-sm">
              <div className="card-header fw-bold">
                <i className="bi bi-puzzle me-2" />
                Widget Library (Drag or Click)
              </div>
              <div className="card-body" style={{ maxHeight: 580, overflowY: 'auto' }}>
                <div className="d-grid gap-2">
                  {widgetLibrary.map((item) => (
                    <div
                      key={item.widget_type}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('widget_type', item.widget_type);
                        setDragIndex(null);
                      }}
                      className="border rounded p-2 d-flex justify-content-between align-items-center bg-light"
                      style={{ cursor: 'grab' }}
                    >
                      <div>
                        <div className="fw-semibold small">{item.name}</div>
                        <div className="text-muted" style={{ fontSize: '0.73rem' }}>
                          {item.description}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary flex-shrink-0 ms-2"
                        onClick={() => addWidget(item)}
                      >
                        + Add
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Canvas */}
          <div className="col-lg-8">
            <div
              className="card shadow-sm h-100"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => handleDropOnCanvas(e, null)}
            >
              <div className="card-header d-flex justify-content-between align-items-center">
                <strong>
                  Canvas: {selectedDash.name} <code>/workspace/{selectedDash.slug}</code>
                </strong>
                <span className="badge bg-secondary">{widgets.length} widgets</span>
              </div>
              <div className="card-body">
                {widgets.length === 0 ? (
                  <div className="text-center py-5 border border-dashed rounded text-muted">
                    <p className="mb-3">
                      Drag widgets here, click &quot;+ Add&quot; from the Widget Library, or load a ready-made starter template:
                    </p>
                    <div className="d-flex flex-wrap justify-content-center gap-2">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary"
                        onClick={() => applyStarterTemplate('graphic_design')}
                      >
                        <i className="bi bi-palette me-1" /> Graphic Design Studio
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-success"
                        onClick={() => applyStarterTemplate('finance')}
                      >
                        <i className="bi bi-cash-coin me-1" /> Finance &amp; Payments
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-info"
                        onClick={() => applyStarterTemplate('operations')}
                      >
                        <i className="bi bi-list-task me-1" /> Operations &amp; Tasks
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary"
                        onClick={() => applyStarterTemplate('standard')}
                      >
                        <i className="bi bi-grid me-1" /> Standard Workspace
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="row g-3">
                    {widgets.map((widget, idx) => (
                      <div
                        key={widget.id || idx}
                        className={`col-12 col-md-${widget.column_span || 6}`}
                        draggable
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.stopPropagation();
                          handleDropOnCanvas(e, idx);
                        }}
                      >
                        <div className="card border-primary h-100">
                          <div className="card-header py-1 px-2 d-flex justify-content-between align-items-center bg-light">
                            <span className="small fw-bold">
                              <i className="bi bi-grip-vertical me-1" />
                              {widget.widget_type}
                            </span>
                            <div className="d-flex gap-1">
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary py-0 px-1"
                                onClick={() => moveWidget(idx, idx - 1)}
                                disabled={idx === 0}
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary py-0 px-1"
                                onClick={() => moveWidget(idx, idx + 1)}
                                disabled={idx === widgets.length - 1}
                              >
                                ↓
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-danger py-0 px-1"
                                onClick={() => removeWidget(idx)}
                              >
                                ×
                              </button>
                            </div>
                          </div>
                          <div className="card-body p-2">
                            <div className="mb-2">
                              <label className="form-label mb-0" style={{ fontSize: '0.72rem' }}>
                                Widget Title
                              </label>
                              <input
                                type="text"
                                className="form-control form-control-sm"
                                value={widget.title}
                                onChange={(e) => updateWidget(idx, { title: e.target.value })}
                              />
                            </div>
                            <div className="row g-2">
                              <div className="col-6">
                                <label className="form-label mb-0" style={{ fontSize: '0.72rem' }}>
                                  Width (Cols)
                                </label>
                                <select
                                  className="form-select form-select-sm"
                                  value={widget.column_span || 6}
                                  onChange={(e) =>
                                    updateWidget(idx, { column_span: Number(e.target.value) })
                                  }
                                >
                                  <option value={3}>3 / 12 (25%)</option>
                                  <option value={4}>4 / 12 (33%)</option>
                                  <option value={6}>6 / 12 (50%)</option>
                                  <option value={8}>8 / 12 (67%)</option>
                                  <option value={12}>12 / 12 (Full)</option>
                                </select>
                              </div>
                              <div className="col-6">
                                <label className="form-label mb-0" style={{ fontSize: '0.72rem' }}>
                                  Module Data Source
                                </label>
                                <select
                                  className="form-select form-select-sm"
                                  value={widget.config?.module_key || 'workspace'}
                                  onChange={(e) =>
                                    updateWidget(idx, {
                                      config: { ...(widget.config || {}), module_key: e.target.value },
                                    })
                                  }
                                >
                                  {modules.map((m) => (
                                    <option key={m.key} value={m.key}>{m.name}</option>
                                  ))}
                                </select>
                              </div>
                              <div className="col-12">
                                <label className="form-label mb-0" style={{ fontSize: '0.72rem' }}>
                                  Required Permission (Optional)
                                </label>
                                <select
                                  className="form-select form-select-sm"
                                  value={widget.required_permission || ''}
                                  onChange={(e) =>
                                    updateWidget(idx, {
                                      required_permission: e.target.value ? Number(e.target.value) : null,
                                    })
                                  }
                                >
                                  <option value="">Visible to all dashboard users</option>
                                  {permissions.map((p) => (
                                    <option key={p.id} value={p.id}>{p.code}</option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DashboardBuilderTab;
