import React, { useEffect, useState } from "react";
import api from "../../services/apiClient";
import BookManagement from "../books/BookManagement";
import ShelfManagement from "../books/ShelfManagement";
import BorrowingRecordsPage from "../borrowing/BorrowingRecordsPage";
import LibrarianReports from "../borrowing/LibrarianReports";
import SealManagement from "../books/SealManagement";

const ICON_MAP = {
  book_management: "bi-book",
  shelving: "bi-bookshelf",
  circulation: "bi-arrow-left-right",
  overdue_fines: "bi-exclamation-triangle",
  reports: "bi-bar-chart",
  seal_management: "bi-award",
};

const formatLabel = (key) =>
  String(key || "")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

const AssignedStaffDashboard = () => {
  const [permissions, setPermissions] = useState(null);
  const [activeTab, setActiveTab] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get("/users/my-librarian-permissions/")
      .then((res) => {
        const data = res.data || {};
        setPermissions(data);
        const resps = Array.isArray(data.responsibilities) ? data.responsibilities : [];
        if (resps.length > 0) {
          setActiveTab(resps[0]);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="container py-5 text-center text-muted">
        Loading your assigned dashboard...
      </div>
    );
  }

  const responsibilities = Array.isArray(permissions?.responsibilities)
    ? permissions.responsibilities
    : [];

  const availableMap = new Map(
    (permissions?.available_responsibilities || []).map((item) => [item.key, item.label])
  );

  // Build modules dynamically from backend available_responsibilities + any custom keys
  const visibleModules = responsibilities.map((key) => ({
    key,
    label: availableMap.get(key) || formatLabel(key),
    icon: ICON_MAP[key] || "bi-grid",
  }));

  const renderModuleContent = (key) => {
    if (!key) {
      return (
        <div className="p-4 text-muted">
          No active modules are currently assigned to your role.
        </div>
      );
    }
    switch (key) {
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
      default:
        return (
          <div className="p-4">
            <h5 className="fw-bold mb-2">{availableMap.get(key) || formatLabel(key)}</h5>
            <p className="text-muted mb-0">
              This custom responsibility module ({key}) is assigned to your role:{" "}
              <strong>{permissions?.role_name}</strong>.
            </p>
          </div>
        );
    }
  };

  return (
    <div className="container-fluid py-4 px-4">
      <div className="card shadow-sm border-0 mb-4 bg-primary text-white">
        <div className="card-body d-flex flex-wrap justify-content-between align-items-center gap-3">
          <div>
            <span className="badge bg-light text-primary mb-2">
              Assigned Role Dashboard
            </span>
            <h3 className="mb-1 fw-bold">
              {permissions?.role_name || "Staff Dashboard"}
            </h3>
            <p className="mb-0 opacity-75 small">
              You have access only to the modules assigned to your role.
            </p>
          </div>
          <div className="d-flex flex-wrap gap-2">
            {visibleModules.map((m) => (
              <span key={m.key} className="badge bg-dark bg-opacity-50 px-3 py-2">
                <i className={`bi ${m.icon} me-1`} />
                {m.label}
              </span>
            ))}
          </div>
        </div>
      </div>

      <ul className="nav nav-pills mb-4 gap-2">
        {visibleModules.map((m) => (
          <li className="nav-item" key={m.key}>
            <button
              type="button"
              className={`nav-link ${activeTab === m.key ? "active" : "bg-light text-dark"}`}
              onClick={() => setActiveTab(m.key)}
            >
              <i className={`bi ${m.icon} me-2`} />
              {m.label}
            </button>
          </li>
        ))}
      </ul>

      <div className="card shadow-sm border-0">
        <div className="card-body p-0">{renderModuleContent(activeTab)}</div>
      </div>
    </div>
  );
};

export default AssignedStaffDashboard;
