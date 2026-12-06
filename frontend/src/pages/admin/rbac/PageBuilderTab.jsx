import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import rbacService from '../../../services/rbacService';
import WidgetRenderer from '../../../components/rbac/WidgetRenderer';

const PageBuilderTab = ({
  pages,
  dashboards,
  permissions,
  widgetLibrary,
  pageTemplates,
  modules,
  onRefresh,
}) => {
  const [selectedPageId, setSelectedPageId] = useState(() => pages[0]?.id || '');
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    title: '',
    description: '',
    dashboard: '',
    template: 'standard',
    is_landing_page: false,
    is_published: true,
    is_visible: true,
  });

  const [components, setComponents] = useState([]);
  const [reqPermIds, setReqPermIds] = useState([]);
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);

  const selectedPage = pages.find((p) => String(p.id) === String(selectedPageId)) || null;

  useEffect(() => {
    if (!selectedPageId && pages.length > 0) {
      setSelectedPageId(pages[0].id);
    }
  }, [pages, selectedPageId]);

  useEffect(() => {
    if (!selectedPage) {
      setComponents([]);
      setReqPermIds([]);
      return;
    }
    setComponents(
      (selectedPage.components || []).map((c, idx) => ({
        ...c,
        order: idx,
        config: c.config || {},
      }))
    );
    setReqPermIds(selectedPage.required_permissions || []);
  }, [selectedPage]);

  const handleCreatePage = async (e) => {
    e.preventDefault();
    if (!createForm.title.trim()) return;
    try {
      const res = await rbacService.createPage({
        ...createForm,
        title: createForm.title.trim(),
        dashboard: createForm.dashboard ? Number(createForm.dashboard) : null,
      });
      toast.success(`Page "${res.data.title}" created.`);
      setShowCreate(false);
      setCreateForm({
        title: '',
        description: '',
        dashboard: '',
        template: 'standard',
        is_landing_page: false,
        is_published: true,
        is_visible: true,
      });
      await onRefresh();
      setSelectedPageId(res.data.id);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to create page.');
    }
  };

  const addComponent = (libItem) => {
    setComponents((prev) => [
      ...prev,
      {
        id: `temp-${Date.now()}-${Math.random()}`,
        component_type: libItem.widget_type,
        title: libItem.name,
        section: 'main',
        column_span: libItem.default_column_span || 12,
        order: prev.length,
        config: { ...(libItem.default_config || {}) },
        required_permission: null,
        is_visible: true,
      },
    ]);
  };

  const handleSaveComponents = async () => {
    if (!selectedPage) return;
    setSaving(true);
    try {
      await rbacService.savePageComponents(selectedPage.id, {
        required_permissions: reqPermIds,
        components: components.map((c, idx) => ({
          component_type: c.component_type,
          title: c.title,
          section: c.section || 'main',
          column_span: Number(c.column_span || 12),
          order: idx,
          config: c.config || {},
          required_permission: c.required_permission || null,
          is_visible: c.is_visible !== false,
        })),
      });
      toast.success('Page components saved.');
      await onRefresh();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to save page components.');
    } finally {
      setSaving(false);
    }
  };

  const handlePublishToggle = async () => {
    if (!selectedPage) return;
    try {
      if (selectedPage.is_published) {
        await rbacService.unpublishPage(selectedPage.id);
        toast.info('Page unpublished.');
      } else {
        await rbacService.publishPage(selectedPage.id);
        toast.success('Page published.');
      }
      await onRefresh();
    } catch {
      toast.error('Failed to update page publish status.');
    }
  };

  const handleDeletePage = async () => {
    if (!selectedPage) return;
    if (!window.confirm(`Delete page "${selectedPage.title}"?`)) return;
    try {
      await rbacService.deletePage(selectedPage.id);
      toast.success('Page deleted.');
      setSelectedPageId('');
      await onRefresh();
    } catch {
      toast.error('Failed to delete page.');
    }
  };

  return (
    <div>
      <div className="card shadow-sm mb-3">
        <div className="card-body d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div className="d-flex flex-wrap align-items-center gap-2">
            <select
              className="form-select form-select-sm"
              style={{ width: '100%', maxWidth: 260 }}
              value={selectedPageId}
              onChange={(e) => setSelectedPageId(e.target.value)}
            >
              <option value="">Select page...</option>
              {pages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} (/p/{p.slug})
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setShowCreate((v) => !v)}
            >
              <i className="bi bi-plus-lg me-1" /> New Page
            </button>
          </div>

          {selectedPage && (
            <div className="d-flex flex-wrap gap-2">
              <button
                type="button"
                className={`btn btn-sm ${previewMode ? 'btn-info' : 'btn-outline-info'}`}
                onClick={() => setPreviewMode((v) => !v)}
              >
                {previewMode ? 'Exit Preview' : 'Preview'}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${
                  selectedPage.is_published ? 'btn-outline-warning' : 'btn-outline-success'
                }`}
                onClick={handlePublishToggle}
              >
                {selectedPage.is_published ? 'Unpublish' : 'Publish'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-danger"
                onClick={handleDeletePage}
              >
                Delete Page
              </button>
              <button
                type="button"
                className="btn btn-sm btn-success"
                disabled={saving}
                onClick={handleSaveComponents}
              >
                {saving ? 'Saving...' : 'Save Page'}
              </button>
            </div>
          )}
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreatePage} className="card shadow-sm mb-3 border-primary">
          <div className="card-header bg-primary text-white">Create Dynamic Page</div>
          <div className="card-body">
            <div className="row g-2">
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Page Title *</label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder="e.g., Brand Guidelines"
                  value={createForm.title}
                  onChange={(e) => setCreateForm((p) => ({ ...p, title: e.target.value }))}
                  required
                />
              </div>
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Parent Dashboard</label>
                <select
                  className="form-select form-select-sm"
                  value={createForm.dashboard}
                  onChange={(e) => setCreateForm((p) => ({ ...p, dashboard: e.target.value }))}
                >
                  <option value="">Standalone</option>
                  {dashboards.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div className="col-md-4">
                <label className="form-label small fw-semibold">Template</label>
                <select
                  className="form-select form-select-sm"
                  value={createForm.template}
                  onChange={(e) => setCreateForm((p) => ({ ...p, template: e.target.value }))}
                >
                  {pageTemplates.map((tpl) => (
                    <option key={tpl.key} value={tpl.key}>{tpl.name}</option>
                  ))}
                </select>
              </div>
              <div className="col-md-9">
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder="Page description"
                  value={createForm.description}
                  onChange={(e) => setCreateForm((p) => ({ ...p, description: e.target.value }))}
                />
              </div>
              <div className="col-md-3 text-end">
                <button type="submit" className="btn btn-primary btn-sm w-100">
                  Create Page
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {!selectedPage ? (
        <div className="alert alert-info">
          Create a page above or select an existing page to configure its components and permissions.
        </div>
      ) : previewMode ? (
        <div className="border rounded p-3 bg-light">
          <h4>{selectedPage.title}</h4>
          <p className="text-muted small">{selectedPage.description}</p>
          <div className="row g-3">
            {components.map((c, idx) => (
              <div key={c.id || idx} className={`col-12 col-lg-${c.column_span || 12}`}>
                <WidgetRenderer widget={c} preview />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="row g-3">
          <div className="col-lg-4">
            <div className="card shadow-sm mb-3">
              <div className="card-header fw-bold">Page Access Permissions</div>
              <div className="card-body" style={{ maxHeight: 220, overflowY: 'auto' }}>
                {permissions.map((p) => {
                  const checked = reqPermIds.includes(p.id);
                  return (
                    <div key={p.id} className="form-check">
                      <input
                        id={`page-perm-${p.id}`}
                        type="checkbox"
                        className="form-check-input"
                        checked={checked}
                        onChange={() =>
                          setReqPermIds((prev) =>
                            checked ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                          )
                        }
                      />
                      <label htmlFor={`page-perm-${p.id}`} className="form-check-label small">
                        <code>{p.code}</code>
                      </label>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="card shadow-sm">
              <div className="card-header fw-bold">Add Page Component</div>
              <div className="card-body" style={{ maxHeight: 340, overflowY: 'auto' }}>
                <div className="d-grid gap-2">
                  {widgetLibrary.map((item) => (
                    <button
                      key={item.widget_type}
                      type="button"
                      className="btn btn-sm btn-outline-primary text-start"
                      onClick={() => addComponent(item)}
                    >
                      + {item.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="col-lg-8">
            <div className="card shadow-sm">
              <div className="card-header">
                <strong>
                  Page Canvas: {selectedPage.title} <code>/p/{selectedPage.slug}</code>
                </strong>
              </div>
              <div className="card-body">
                {components.length === 0 ? (
                  <p className="text-muted small mb-0">
                    Click components on the left to add them to this page.
                  </p>
                ) : (
                  <div className="row g-3">
                    {components.map((comp, idx) => (
                      <div key={comp.id || idx} className={`col-12 col-md-${comp.column_span || 12}`}>
                        <div className="card border-primary">
                          <div className="card-header py-1 px-2 d-flex justify-content-between align-items-center bg-light">
                            <span className="small fw-bold">{comp.component_type}</span>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-danger py-0 px-1"
                              onClick={() =>
                                setComponents((prev) => prev.filter((_, i) => i !== idx))
                              }
                            >
                              ×
                            </button>
                          </div>
                          <div className="card-body p-2">
                            <div className="row g-2">
                              <div className="col-md-5">
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  value={comp.title}
                                  onChange={(e) =>
                                    setComponents((prev) =>
                                      prev.map((c, i) =>
                                        i === idx ? { ...c, title: e.target.value } : c
                                      )
                                    )
                                  }
                                />
                              </div>
                              <div className="col-md-3">
                                <select
                                  className="form-select form-select-sm"
                                  value={comp.column_span || 12}
                                  onChange={(e) =>
                                    setComponents((prev) =>
                                      prev.map((c, i) =>
                                        i === idx
                                          ? { ...c, column_span: Number(e.target.value) }
                                          : c
                                      )
                                    )
                                  }
                                >
                                  <option value={4}>4 Cols</option>
                                  <option value={6}>6 Cols</option>
                                  <option value={12}>12 Cols</option>
                                </select>
                              </div>
                              <div className="col-md-4">
                                <select
                                  className="form-select form-select-sm"
                                  value={comp.config?.module_key || 'workspace'}
                                  onChange={(e) =>
                                    setComponents((prev) =>
                                      prev.map((c, i) =>
                                        i === idx
                                          ? {
                                              ...c,
                                              config: {
                                                ...(c.config || {}),
                                                module_key: e.target.value,
                                              },
                                            }
                                          : c
                                      )
                                    )
                                  }
                                >
                                  {modules.map((m) => (
                                    <option key={m.key} value={m.key}>{m.name}</option>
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

export default PageBuilderTab;
