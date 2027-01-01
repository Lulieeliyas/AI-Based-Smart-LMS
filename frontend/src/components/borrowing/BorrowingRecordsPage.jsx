import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import borrowingService from '../../services/borrowingService';
import IssueBookModal from './IssueBookModal';
import ReceiptModal from './ReceiptModal';
import './BorrowingRecordsPage.css';

const unwrap = (r) => r?.data?.results || r?.data || [];

const formatDate = (val) => (val ? new Date(val).toLocaleDateString() : '—');
const formatMoney = (val) => `ETB ${Number(val || 0).toFixed(2)}`;

const getBorrowerName = (r) =>
  r.borrower_full_name ||
  r.borrower_display_name ||
  r.student_name ||
  r.username ||
  r.user_details?.username ||
  'Member';

const getBorrowerId = (r) =>
  r.borrower_id_number ||
  r.student_id ||
  r.user_details?.student_id ||
  (r.user ? `USR-${r.user}` : '—');

const getBorrowerEmail = (r) =>
  r.borrower_email || r.user_details?.email || '—';

const getBorrowerPhone = (r) =>
  r.borrower_phone || r.user_details?.phone || '—';

const getBookId = (r) => r.book?.id || r.book_details?.id || r.book_id || '—';

const getBookTitle = (r) =>
  r.book_title || r.book?.title || r.book_details?.title || 'Untitled Book';

const getBorrowType = (r) =>
  (r.borrow_mode || 'online').toLowerCase() === 'physical' ? 'physical' : 'online';

const getEffectiveStatus = (r) => {
  if (r.status === 'issued' && r.is_overdue) return 'overdue';
  return r.status || 'issued';
};

const getStatusLabel = (status) => {
  switch (status) {
    case 'issued':
      return 'Borrowed';
    case 'overdue':
      return 'Overdue';
    case 'returned':
      return 'Returned';
    case 'pending':
      return 'Pending';
    case 'return_requested':
      return 'Return Requested';
    case 'awaiting_payment':
      return 'Awaiting Payment';
    case 'ready_to_return':
      return 'Ready to Finalize';
    case 'rejected':
      return 'Rejected';
    default:
      return status;
  }
};

const getFineAmount = (r) => {
  const outstanding = Number(r.outstanding_fine ?? 0);
  if (outstanding > 0) return outstanding;
  return Number(r.fine || 0) + Number(r.damage_fine || 0);
};

export default function BorrowingRecordsPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters, search, sort, pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('issue_date');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [historyModal, setHistoryModal] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [receiptData, setReceiptData] = useState(null);

  const load = useCallback(async (quiet = false) => {
    if (quiet) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await borrowingService.getAllBorrowings();
      const data = unwrap(res);
      setRows(Array.isArray(data) ? data : []);
    } catch {
      toast.error('Failed to load borrowing records.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, typeFilter, pageSize]);

  const summary = useMemo(() => {
    let physical = 0;
    let online = 0;
    let active = 0;
    let overdue = 0;
    let totalFines = 0;

    rows.forEach((r) => {
      if (getBorrowType(r) === 'physical') physical += 1;
      else online += 1;

      const st = getEffectiveStatus(r);
      if (st === 'issued' || st === 'overdue') active += 1;
      if (st === 'overdue') overdue += 1;
      totalFines += getFineAmount(r);
    });

    return {
      total: rows.length,
      physical,
      online,
      active,
      overdue,
      totalFines,
    };
  }, [rows]);

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();

    const filtered = rows.filter((r) => {
      const effStatus = getEffectiveStatus(r);
      if (statusFilter === 'active' && effStatus !== 'issued' && effStatus !== 'overdue') {
        return false;
      }
      if (statusFilter !== 'all' && statusFilter !== 'active' && effStatus !== statusFilter) {
        return false;
      }

      const bType = getBorrowType(r);
      if (typeFilter !== 'all' && bType !== typeFilter) {
        return false;
      }

      if (!q) return true;

      const haystack = [
        getBorrowerName(r),
        getBorrowerId(r),
        getBorrowerEmail(r),
        getBorrowerPhone(r),
        String(getBookId(r)),
        getBookTitle(r),
        r.book_code || '',
        r.book?.isbn || '',
        String(r.id),
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });

    const sorted = [...filtered].sort((a, b) => {
      let valA;
      let valB;

      switch (sortBy) {
        case 'borrower':
          valA = getBorrowerName(a).toLowerCase();
          valB = getBorrowerName(b).toLowerCase();
          break;
        case 'book':
          valA = getBookTitle(a).toLowerCase();
          valB = getBookTitle(b).toLowerCase();
          break;
        case 'due_date':
          valA = a.due_date || '';
          valB = b.due_date || '';
          break;
        case 'status':
          valA = getEffectiveStatus(a);
          valB = getEffectiveStatus(b);
          break;
        case 'fine':
          valA = getFineAmount(a);
          valB = getFineAmount(b);
          break;
        case 'issue_date':
        default:
          valA = `${a.issue_date || ''}-${String(a.id).padStart(8, '0')}`;
          valB = `${b.issue_date || ''}-${String(b.id).padStart(8, '0')}`;
          break;
      }

      if (valA < valB) return sortDir === 'asc' ? -1 : 1;
      if (valA > valB) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });

    return sorted;
  }, [rows, search, statusFilter, typeFilter, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAndSorted.slice(start, start + pageSize);
  }, [filteredAndSorted, safePage, pageSize]);

  const toggleSort = (col) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'issue_date' || col === 'fine' ? 'desc' : 'asc');
    }
  };

  const renderSortIcon = (col) => {
    if (sortBy !== col) return <i className="bi bi-arrow-down-up ms-1 opacity-50" />;
    return sortDir === 'asc' ? (
      <i className="bi bi-sort-up ms-1 text-success" />
    ) : (
      <i className="bi bi-sort-down ms-1 text-success" />
    );
  };

  const openBorrowerHistory = async (record) => {
    const fallbackRecords = rows.filter((r) =>
      record.user
        ? r.user === record.user
        : getBorrowerId(r).toLowerCase() === getBorrowerId(record).toLowerCase()
    );

    setHistoryModal({
      borrower: {
        full_name: getBorrowerName(record),
        id_number: getBorrowerId(record),
        email: getBorrowerEmail(record),
        phone: getBorrowerPhone(record),
        role: record.borrower_role || record.user_details?.role || 'member',
        total_borrows: fallbackRecords.length,
        active_borrows: fallbackRecords.filter((r) => ['issued', 'overdue'].includes(getEffectiveStatus(r))).length,
        returned_borrows: fallbackRecords.filter((r) => r.status === 'returned').length,
        overdue_borrows: fallbackRecords.filter((r) => getEffectiveStatus(r) === 'overdue').length,
      },
      records: fallbackRecords,
    });

    setHistoryLoading(true);
    try {
      const params = record.user
        ? { user_id: record.user }
        : { id_number: getBorrowerId(record) };
      const res = await borrowingService.getBorrowerHistory(params);
      if (res?.data?.borrower) {
        setHistoryModal(res.data);
      }
    } catch {
      // Fallback already populated cleanly from loaded records
    } finally {
      setHistoryLoading(false);
    }
  };

  const viewReceipt = async (id) => {
    try {
      const res = await borrowingService.getReceipt(id);
      setReceiptData(res.data);
    } catch {
      toast.error('Could not fetch receipt.');
    }
  };

  if (loading) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-primary" />
        <p className="mt-2 text-muted">Loading borrowing records…</p>
      </div>
    );
  }

  return (
    <div className="container-fluid brp-page">
      {/* Header */}
      <div className="brp-header">
        <div>
          <span className="brp-eyebrow">CIRCULATION &amp; BORROWER REGISTRY</span>
          <h1>Borrowing Records &amp; Borrowers</h1>
          <p>
            Manage physical &amp; online book borrowings, borrower contacts, due dates, and fines.
          </p>
        </div>

        <div className="brp-header-actions">
          <button
            type="button"
            className="brp-btn-ghost"
            onClick={() => load(true)}
            disabled={refreshing}
          >
            <i className={`bi bi-arrow-clockwise ${refreshing ? 'lib-spin' : ''}`} />
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
          <button
            type="button"
            className="brp-btn-primary"
            onClick={() => setShowIssueModal(true)}
          >
            <i className="bi bi-journal-plus" />
            Register Physical Borrow
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="brp-stats-grid">
        <div className="brp-stat-card">
          <div className="brp-stat-label">Total Records</div>
          <div className="brp-stat-value">{summary.total}</div>
          <div className="brp-stat-sub">All registered transactions</div>
        </div>
        <div className="brp-stat-card">
          <div className="brp-stat-label">Physical Borrows</div>
          <div className="brp-stat-value text-success">{summary.physical}</div>
          <div className="brp-stat-sub">Desk checkouts</div>
        </div>
        <div className="brp-stat-card">
          <div className="brp-stat-label">Online Borrows</div>
          <div className="brp-stat-value text-primary">{summary.online}</div>
          <div className="brp-stat-sub">Portal requests</div>
        </div>
        <div className="brp-stat-card">
          <div className="brp-stat-label">Active / Overdue</div>
          <div className="brp-stat-value">
            {summary.active}{' '}
            {summary.overdue > 0 && (
              <span className="fs-6 text-danger fw-bold">({summary.overdue} overdue)</span>
            )}
          </div>
          <div className="brp-stat-sub">Currently checked out</div>
        </div>
        <div className="brp-stat-card">
          <div className="brp-stat-label">Outstanding Fines</div>
          <div className="brp-stat-value text-danger">{formatMoney(summary.totalFines)}</div>
          <div className="brp-stat-sub">Across displayed records</div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="brp-toolbar">
        <div className="brp-search-box">
          <i className="bi bi-search" />
          <input
            type="text"
            placeholder="Search by Borrower ID, Name, Email, Phone, Book ID, Title, or Code…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          className="brp-select"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          aria-label="Filter by borrowing type"
        >
          <option value="all">All Types</option>
          <option value="physical">Physical</option>
          <option value="online">Online</option>
        </select>

        <select
          className="brp-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active (Borrowed + Overdue)</option>
          <option value="issued">Borrowed</option>
          <option value="overdue">Overdue</option>
          <option value="returned">Returned</option>
          <option value="pending">Pending Approval</option>
          <option value="return_requested">Return Requested</option>
          <option value="awaiting_payment">Awaiting Payment</option>
          <option value="ready_to_return">Ready to Finalize</option>
          <option value="rejected">Rejected</option>
        </select>

        <select
          className="brp-select"
          value={pageSize}
          onChange={(e) => setPageSize(Number(e.target.value))}
          aria-label="Rows per page"
        >
          <option value={10}>10 / page</option>
          <option value={25}>25 / page</option>
          <option value={50}>50 / page</option>
        </select>
      </div>

      {/* Table */}
      <div className="brp-table-card">
        <div className="brp-table-wrap">
          <table className="brp-table">
            <thead>
              <tr>
                <th className="sortable" onClick={() => toggleSort('borrower')}>
                  Borrower {renderSortIcon('borrower')}
                </th>
                <th>Contact (Email &amp; Phone)</th>
                <th className="sortable" onClick={() => toggleSort('book')}>
                  Book {renderSortIcon('book')}
                </th>
                <th>Type</th>
                <th className="sortable" onClick={() => toggleSort('issue_date')}>
                  Borrow Date {renderSortIcon('issue_date')}
                </th>
                <th className="sortable" onClick={() => toggleSort('due_date')}>
                  Expected Return {renderSortIcon('due_date')}
                </th>
                <th>Actual Return</th>
                <th className="sortable" onClick={() => toggleSort('status')}>
                  Status {renderSortIcon('status')}
                </th>
                <th className="sortable" onClick={() => toggleSort('fine')}>
                  Fine / Due {renderSortIcon('fine')}
                </th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="text-center py-5 text-muted">
                    <i className="bi bi-inbox fs-2 d-block mb-2 opacity-50" />
                    No borrowing records match your current search or filters.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((r) => {
                  const bType = getBorrowType(r);
                  const effStatus = getEffectiveStatus(r);
                  const fineVal = getFineAmount(r);
                  return (
                    <tr key={r.id}>
                      <td>
                        <button
                          type="button"
                          className="brp-borrower-btn"
                          onClick={() => openBorrowerHistory(r)}
                          title="View borrower details & complete borrowing history"
                        >
                          <span className="brp-borrower-name">{getBorrowerName(r)}</span>
                          <span className="brp-subtext">ID: {getBorrowerId(r)}</span>
                        </button>
                      </td>
                      <td>
                        <span className="d-block text-dark">{getBorrowerEmail(r)}</span>
                        <span className="brp-subtext">{getBorrowerPhone(r)}</span>
                      </td>
                      <td>
                        <span className="fw-semibold text-dark d-block">{getBookTitle(r)}</span>
                        <span className="brp-subtext">
                          Book #{getBookId(r)}
                          {r.book_code ? ` • ${r.book_code}` : ''}
                        </span>
                      </td>
                      <td>
                        <span className={`brp-type-badge ${bType}`}>
                          <i className={`bi ${bType === 'physical' ? 'bi-shop' : 'bi-globe'}`} />
                          {bType === 'physical' ? 'Physical' : 'Online'}
                        </span>
                      </td>
                      <td>{formatDate(r.issue_date)}</td>
                      <td>{formatDate(r.due_date)}</td>
                      <td>{formatDate(r.return_date)}</td>
                      <td>
                        <span className={`brp-status-badge ${effStatus}`}>
                          {getStatusLabel(effStatus)}
                        </span>
                      </td>
                      <td>
                        <span className={fineVal > 0 ? 'fw-bold text-danger' : 'text-muted'}>
                          {fineVal > 0 ? formatMoney(fineVal) : 'ETB 0.00'}
                        </span>
                      </td>
                      <td>
                        <div className="d-flex gap-1">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() => openBorrowerHistory(r)}
                            title="Borrower history"
                          >
                            <i className="bi bi-clock-history" />
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-primary"
                            onClick={() => viewReceipt(r.id)}
                            title="View & download receipt (PNG / JPG / Print)"
                          >
                            <i className="bi bi-receipt" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="brp-pagination">
          <span>
            Showing{' '}
            <strong>
              {filteredAndSorted.length === 0 ? 0 : (safePage - 1) * pageSize + 1}
            </strong>{' '}
            to{' '}
            <strong>
              {Math.min(safePage * pageSize, filteredAndSorted.length)}
            </strong>{' '}
            of <strong>{filteredAndSorted.length}</strong> records
          </span>

          <div className="brp-page-btns">
            <button
              type="button"
              className="brp-page-btn"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <span className="px-2 fw-semibold">
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              className="brp-page-btn"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Physical Book Borrowing Registration Modal */}
      {showIssueModal && (
        <IssueBookModal
          onClose={() => setShowIssueModal(false)}
          onSuccess={() => {
            setShowIssueModal(false);
            load(true);
          }}
        />
      )}

      {/* Receipt Preview & Download Modal (PNG / JPG / Print) */}
      {receiptData && (
        <ReceiptModal
          receipt={receiptData}
          onClose={() => setReceiptData(null)}
        />
      )}

      {/* Borrower Details & Complete History Modal */}
      {historyModal && (
        <div
          className="brp-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setHistoryModal(null)}
        >
          <div className="brp-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="brp-modal-header">
              <div>
                <h5 className="mb-0 fw-bold">
                  <i className="bi bi-person-lines-fill me-2" />
                  {historyModal.borrower?.full_name || 'Borrower Details'}
                </h5>
                <small className="text-white-50">
                  Complete borrower profile &amp; borrowing history
                </small>
              </div>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => setHistoryModal(null)}
              />
            </div>

            <div className="brp-modal-body">
              <div className="brp-profile-grid">
                <div className="brp-profile-item">
                  <label>Borrower / Student ID</label>
                  <span>{historyModal.borrower?.id_number || '—'}</span>
                </div>
                <div className="brp-profile-item">
                  <label>Email</label>
                  <span>{historyModal.borrower?.email || '—'}</span>
                </div>
                <div className="brp-profile-item">
                  <label>Phone Number</label>
                  <span>{historyModal.borrower?.phone || '—'}</span>
                </div>
                <div className="brp-profile-item">
                  <label>Summary</label>
                  <span>
                    {historyModal.borrower?.total_borrows ?? 0} total •{' '}
                    {historyModal.borrower?.active_borrows ?? 0} active •{' '}
                    {historyModal.borrower?.overdue_borrows ?? 0} overdue
                  </span>
                </div>
              </div>

              {historyLoading ? (
                <div className="text-center py-4">
                  <div className="spinner-border spinner-border-sm text-primary" />
                  <span className="ms-2 text-muted small">Loading full history…</span>
                </div>
              ) : (
                <div className="brp-table-wrap border rounded-3">
                  <table className="brp-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Book</th>
                        <th>Type</th>
                        <th>Borrow Date</th>
                        <th>Expected Return</th>
                        <th>Actual Return</th>
                        <th>Status</th>
                        <th>Fine</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(historyModal.records || []).map((rec) => {
                        const bType = getBorrowType(rec);
                        const eff = getEffectiveStatus(rec);
                        const fineVal = getFineAmount(rec);
                        return (
                          <tr key={rec.id}>
                            <td>#{rec.id}</td>
                            <td>
                              <span className="fw-semibold">{getBookTitle(rec)}</span>
                              <span className="brp-subtext">Book #{getBookId(rec)}</span>
                            </td>
                            <td>
                              <span className={`brp-type-badge ${bType}`}>
                                {bType === 'physical' ? 'Physical' : 'Online'}
                              </span>
                            </td>
                            <td>{formatDate(rec.issue_date)}</td>
                            <td>{formatDate(rec.due_date)}</td>
                            <td>{formatDate(rec.return_date)}</td>
                            <td>
                              <span className={`brp-status-badge ${eff}`}>
                                {getStatusLabel(eff)}
                              </span>
                            </td>
                            <td className={fineVal > 0 ? 'fw-bold text-danger' : 'text-muted'}>
                              {formatMoney(fineVal)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
