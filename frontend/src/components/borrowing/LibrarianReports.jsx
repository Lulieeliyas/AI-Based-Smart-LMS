import React, { useEffect, useState } from "react";
import api from "../../services/apiClient";

const REPORT_TYPES = [
  { key: "borrowed", label: "Borrowed Books" },
  { key: "returned", label: "Returned Books" },
  { key: "overdue", label: "Overdue Books" },
  { key: "unreturned", label: "Unreturned Books" },
  { key: "borrower_history", label: "Borrower History" },
  { key: "librarian_activity", label: "Librarian Activity" },
  { key: "fines", label: "Fine Report" },
];

const LibrarianReports = () => {
  const [reportType, setReportType] = useState("borrowed");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState("-issue_date");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchReport = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = { type: reportType, sort };
      if (search.trim()) params.search = search.trim();
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      const res = await api.get("/borrowing/reports/", { params });
      setRows(res.data.results || []);
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to load report.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [reportType, sort]);

  const handleExportCsv = async () => {
    try {
      const params = { type: reportType, sort, export: "csv" };
      if (search.trim()) params.search = search.trim();
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      const res = await api.get("/borrowing/reports/", {
        params,
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `${reportType}_report.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      setError("Failed to export CSV report.");
    }
  };

  return (
    <div className="librarian-reports p-3">
      <div className="d-flex flex-wrap gap-2 mb-3">
        {REPORT_TYPES.map((rt) => (
          <button
            key={rt.key}
            type="button"
            className={`btn btn-sm ${
              reportType === rt.key ? "btn-primary" : "btn-outline-secondary"
            }`}
            onClick={() => setReportType(rt.key)}
          >
            {rt.label}
          </button>
        ))}
      </div>

      <div className="card shadow-sm mb-3">
        <div className="card-body py-2">
          <div className="row g-2 align-items-end">
            <div className="col-md-4">
              <label className="form-label small fw-semibold mb-1">Search</label>
              <input
                type="text"
                className="form-control form-control-sm"
                placeholder="Book title, borrower, or librarian..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && fetchReport()}
              />
            </div>
            <div className="col-md-2">
              <label className="form-label small fw-semibold mb-1">From Date</label>
              <input
                type="date"
                className="form-control form-control-sm"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
            </div>
            <div className="col-md-2">
              <label className="form-label small fw-semibold mb-1">To Date</label>
              <input
                type="date"
                className="form-control form-control-sm"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </div>
            <div className="col-md-2">
              <label className="form-label small fw-semibold mb-1">Sort By</label>
              <select
                className="form-select form-select-sm"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="-issue_date">Newest Issue</option>
                <option value="issue_date">Oldest Issue</option>
                <option value="due_date">Due Date (Asc)</option>
                <option value="-due_date">Due Date (Desc)</option>
                <option value="-return_date">Return Date</option>
              </select>
            </div>
            <div className="col-md-2 d-flex gap-1">
              <button type="button" className="btn btn-primary btn-sm flex-grow-1" onClick={fetchReport}>
                Apply
              </button>
              <button type="button" className="btn btn-success btn-sm" onClick={handleExportCsv}>
                CSV
              </button>
            </div>
          </div>
        </div>
      </div>

      {error && <div className="alert alert-danger py-2">{error}</div>}

      <div className="card shadow-sm">
        <div className="card-header d-flex justify-content-between align-items-center">
          <span className="fw-bold">
            {REPORT_TYPES.find((r) => r.key === reportType)?.label} ({rows.length})
          </span>
        </div>
        <div className="table-responsive">
          {loading ? (
            <div className="p-4 text-center text-muted">Loading report...</div>
          ) : reportType === "fines" ? (
            <table className="table table-sm table-hover align-middle mb-0">
              <thead className="table-light">
                <tr>
                  <th>ID</th>
                  <th>Borrower</th>
                  <th>Book</th>
                  <th>Amount</th>
                  <th>Reason</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center text-muted py-3">No fine records found.</td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id}>
                      <td>#{r.id}</td>
                      <td>{r.borrower_name} (@{r.borrower_username})</td>
                      <td>{r.book_title}</td>
                      <td className="fw-semibold">${r.amount}</td>
                      <td className="small">{r.reason}</td>
                      <td>
                        <span className={`badge ${r.status === "Paid" ? "bg-success" : "bg-danger"}`}>
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="table table-sm table-hover align-middle mb-0">
              <thead className="table-light">
                <tr>
                  <th>ID</th>
                  <th>Book Title</th>
                  <th>Borrower</th>
                  <th>Issue Date</th>
                  <th>Due Date</th>
                  <th>Return Date</th>
                  <th>Days Overdue</th>
                  <th>Fine</th>
                  <th>Issued By</th>
                  <th>Confirmed By</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="text-center text-muted py-3">No records found.</td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id}>
                      <td>#{r.id}</td>
                      <td className="fw-semibold">{r.book_title}</td>
                      <td>{r.borrower_name} (@{r.borrower_username})</td>
                      <td>{r.issue_date || "—"}</td>
                      <td>{r.due_date || "—"}</td>
                      <td>{r.return_date || "—"}</td>
                      <td>
                        {r.days_overdue > 0 ? (
                          <span className="badge bg-danger">{r.days_overdue}d</span>
                        ) : (
                          "0"
                        )}
                      </td>
                      <td>${r.fine}</td>
                      <td className="small">{r.issued_by}</td>
                      <td className="small">{r.return_confirmed_by}</td>
                      <td>
                        <span className="badge bg-secondary">{r.status}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

export default LibrarianReports;
