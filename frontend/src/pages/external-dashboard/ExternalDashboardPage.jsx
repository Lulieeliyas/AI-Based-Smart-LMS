import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import externalDashboardService from "../../services/externalDashboardService";
import AgendaManagementPanel from "./AgendaManagementPanel";
import SeatingManagementPanel from "./SeatingManagementPanel";
import DashboardTasksPanel from "./DashboardTasksPanel";
import DashboardTeamAndRolesPanel from "../../components/admin/DashboardTeamAndRolesPanel";
import BookManagement from "../../components/books/BookManagement";
import ShelfManagement from "../../components/books/ShelfManagement";
import BorrowingRecordsPage from "../../components/borrowing/BorrowingRecordsPage";
import LibrarianReports from "../../components/borrowing/LibrarianReports";
import SealManagement from "../../components/books/SealManagement";

const ICON_MAP = {
  agenda_management: "bi-calendar-event",
  seating_management: "bi-grid-3x3-gap",
  custom_tasks: "bi-check2-square",
  book_management: "bi-book",
  shelving: "bi-bookshelf",
  circulation: "bi-arrow-left-right",
  overdue_fines: "bi-exclamation-triangle",
  reports: "bi-bar-chart",
  seal_management: "bi-award",
  team_management: "bi-people-fill",
};

const formatLabel = (key) =>
  String(key || "")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

const ExternalDashboardPage = () => {
  const { slug } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState(null);
  const [myDashboards, setMyDashboards] = useState([]);
  const [blockedInfo, setBlockedInfo] = useState(null);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setBlockedInfo(null);
    setError("");
    try {
      const myRes = await externalDashboardService.getMyExternalDashboards();
      const myData = myRes.data || {};
      const list = myData.dashboards || [];
      setMyDashboards(list);

      if (!slug) {
        const targetSlug = myData.default_external_dashboard?.dashboard_slug || list[0]?.slug;
        if (targetSlug) {
          navigate(`/external-dashboard/${targetSlug}`, { replace: true });
          return;
        }
        setDashboard(null);
        setLoading(false);
        return;
      }

      const dashRes = await externalDashboardService.getDashboard(slug);
      const dash = dashRes.data;
      setDashboard(dash);

      const mods = dash?.access?.effective_modules || [];
      setActiveTab((prev) => (prev && mods.includes(prev) ? prev : mods[0] || ""));
    } catch (err) {
      if (err.response?.status === 403) {
        setBlockedInfo({
          reason: err.response?.data?.block_reason || err.response?.data?.detail || "Access restricted.",
          dashboardName: err.response?.data?.dashboard?.name || slug,
          membership: err.response?.data?.membership || null,
        });
      } else {
        setError(err.response?.data?.detail || "Unable to load external dashboard.");
      }
    } finally {
      setLoading(false);
    }
  }, [slug, navigate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const availableMap = useMemo(() => {
    const map = new Map();
    (dashboard?.available_modules || []).forEach((item) => map.set(item.key, item.label));
    return map;
  }, [dashboard?.available_modules]);

  if (loading) {
    return (
      <div className="container py-5 text-center text-muted">
        <div className="spinner-border text-primary mb-2" />
        <div>Loading external dashboard workspace...</div>
      </div>
    );
  }

  if (blockedInfo) {
    return (
      <div className="container py-5">
        <div className="card border-danger shadow-sm mx-auto" style={{ maxWidth: 640 }}>
          <div className="card-header bg-danger text-white">
            <h5 className="mb-0">
              <i className="bi bi-shield-lock-fill me-2" />
              External Dashboard Access Restricted
            </h5>
          </div>
          <div className="card-body">
            <h5 className="fw-bold mb-2">{blockedInfo.dashboardName}</h5>
            <p className="alert alert-warning mb-3">{blockedInfo.reason}</p>
            {blockedInfo.membership && (
              <div className="small text-muted mb-3">
                Role: <strong>{blockedInfo.membership.role_name}</strong> · Status:{" "}
                <strong className="text-uppercase">{blockedInfo.membership.work_status.replace("_", " ")}</strong>
              </div>
            )}
            {myDashboards.length > 1 && (
              <div className="d-flex flex-wrap gap-2 mt-3">
                {myDashboards
                  .filter((d) => d.slug !== slug && d.is_currently_working)
                  .map((d) => (
                    <Link
                      key={d.id}
                      to={d.external_url}
                      className="btn btn-outline-primary btn-sm"
                    >
                      Switch to {d.name}
                    </Link>
                  ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="container py-5">
        <div className="alert alert-danger">{error}</div>
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="container py-5">
        <div className="card shadow-sm border-0 p-4 text-center">
          <h4 className="fw-bold mb-2">No External Dashboard Assigned</h4>
          <p className="text-muted mb-3">
            You are not currently assigned to an external dashboard. Ask your administrator to create an external dashboard and assign you as its manager or member.
          </p>
          <div>
            <Link to="/admin/dashboard" className="btn btn-outline-primary btn-sm">
              Go to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const access = dashboard.access || {};
  const effectiveModules = access.effective_modules || [];
  const actions = access.effective_actions || {};

  const renderModule = (key) => {
    switch (key) {
      case "agenda_management":
        return <AgendaManagementPanel slug={dashboard.slug} actions={actions} />;
      case "seating_management":
        return (
          <SeatingManagementPanel
            slug={dashboard.slug}
            actions={actions}
            hasAgendaModule={effectiveModules.includes("agenda_management")}
          />
        );
      case "custom_tasks":
        return <DashboardTasksPanel slug={dashboard.slug} actions={actions} />;
      case "book_management":
        return <BookManagement />;
      case "shelving":
        return <ShelfManagement />;
      case "circulation":
      case "overdue_fines":
        return <BorrowingRecordsPage />;
      case "reports":
        return <LibrarianReports />;
      case "seal_management":
        return <SealManagement />;
      case "team_management":
        return (
          <DashboardTeamAndRolesPanel
            dashboard={dashboard}
            availableModules={dashboard.available_modules || []}
            isAdmin={Boolean(access.is_admin)}
            onUpdated={loadData}
          />
        );
      default:
        return (
          <div className="p-4">
            <h5 className="fw-bold mb-2">{availableMap.get(key) || formatLabel(key)}</h5>
            <p className="text-muted mb-0">
              Custom module <code>{key}</code> is active for your role ({access.role_name}).
            </p>
          </div>
        );
    }
  };

  return (
    <div className="container-fluid py-4 px-3 px-md-4">
      {/* External Dashboard Banner */}
      <div
        className="card shadow-sm border-0 mb-4 text-white"
        style={{
          background: "linear-gradient(120deg, #172b4d 0%, #214a7a 60%, #168c88 100%)",
        }}
      >
        <div className="card-body d-flex flex-wrap justify-content-between align-items-center gap-3 p-4">
          <div>
            <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
              <span className="badge bg-light text-dark">EXTERNAL DASHBOARD</span>
              <span className="badge bg-info text-dark">
                {access.is_manager ? "Dashboard Manager" : access.role_name}
              </span>
              <span className="badge bg-success">
                <i className="bi bi-check-circle me-1" />
                Working
              </span>
            </div>
            <h2 className="fw-bold mb-1">{dashboard.name}</h2>
            <p className="mb-0 opacity-75">
              {dashboard.description || "Standalone external dashboard workspace managed independently."}
            </p>
          </div>

          <div className="d-flex flex-wrap align-items-center gap-2">
            {access.is_admin && (
              <Link to="/admin/dashboard" className="btn btn-light btn-sm fw-semibold">
                <i className="bi bi-arrow-left me-1" /> Admin Console
              </Link>
            )}
            {myDashboards.length > 1 && (
              <div className="dropdown">
                <select
                  className="form-select form-select-sm bg-dark text-white border-light"
                  value={dashboard.slug}
                  onChange={(e) => navigate(`/external-dashboard/${e.target.value}`)}
                  aria-label="Switch external dashboard"
                >
                  {myDashboards.map((d) => (
                    <option key={d.id} value={d.slug}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Module Navigation Pills */}
      {effectiveModules.length === 0 ? (
        <div className="alert alert-warning">
          No active modules are currently assigned to your role on this external dashboard.
        </div>
      ) : (
        <>
          <ul className="nav nav-pills mb-3 gap-2">
            {effectiveModules.map((key) => (
              <li className="nav-item" key={key}>
                <button
                  type="button"
                  className={`nav-link ${activeTab === key ? "active" : "bg-light text-dark border"}`}
                  onClick={() => setActiveTab(key)}
                >
                  <i className={`bi ${ICON_MAP[key] || "bi-grid"} me-2`} />
                  {availableMap.get(key) || formatLabel(key)}
                </button>
              </li>
            ))}
          </ul>

          <div className="card shadow-sm border-0">
            <div className="card-body p-0">
              {activeTab ? renderModule(activeTab) : null}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default ExternalDashboardPage;
