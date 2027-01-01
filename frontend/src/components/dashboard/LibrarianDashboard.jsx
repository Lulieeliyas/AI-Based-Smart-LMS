import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { toast } from 'react-toastify';
import bookService from '../../services/bookService';
import borrowingService from '../../services/borrowingService';
import userService from '../../services/userService';
import fineService from '../../services/fineService';
import recommendationService from '../../services/recommendationService';
import IssueBookModal from '../borrowing/IssueBookModal';
import InspectReturnModal from '../borrowing/InspectReturnModal';
import BookReaderModal from '../books/BookReaderModal';
import LibrarianReports from '../borrowing/LibrarianReports';
import SealManagement from '../books/SealManagement';
import api from '../../services/apiClient';
import './LibrarianDashboard.css';

const unwrap = (response) => {
  const data = response?.data ?? response;

  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.data)) return data.data;

  return [];
};

const getPayload = (response) => response?.data ?? response ?? {};

const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString() : '—';

const formatMoney = (value) =>
  `ETB ${Number(value || 0).toFixed(2)}`;

const getBookTitle = (record) =>
  record.book?.title ||
  record.book_details?.title ||
  'Book record';

const getMemberName = (record) =>
  record.borrower_full_name ||
  record.borrower_display_name ||
  record.student_name ||
  record.username ||
  record.user_details?.username ||
  'Member';

const getMemberId = (record) =>
  record.borrower_id_number ||
  record.student_id ||
  record.user_details?.student_id ||
  '';

const initialInspection = {
  damage_status: 'none',
  damage_notes: '',
  damage_fine: '0',
};

export default function LibrarianDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const highlightedBorrowId = searchParams.get('borrow_id') || '';

  const [permissions, setPermissions] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  const [books, setBooks] = useState([]);
  const [bookCount, setBookCount] = useState(0);
  const [users, setUsers] = useState([]);
  const [borrowings, setBorrowings] = useState([]);
  const [overdue, setOverdue] = useState([]);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [returnRequests, setReturnRequests] = useState([]);
  const [borrowStats, setBorrowStats] = useState({});

  const [query, setQuery] = useState('');
  const [inspectionForms, setInspectionForms] = useState({});
  const [paymentReferences, setPaymentReferences] = useState({});
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [readingBook, setReadingBook] = useState(null);
  const [inspectingRecord, setInspectingRecord] = useState(null);
  const [fines, setFines] = useState([]);
  const [finePayments, setFinePayments] = useState([]);
  const [chapaCheckoutInfo, setChapaCheckoutInfo] = useState(null);
  const [aiQuery, setAiQuery] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResponse, setAiResponse] = useState(null);

  useEffect(() => {
    let mounted = true;
    api.get('/users/my-librarian-permissions/')
      .then((res) => {
        if (!mounted) return;
        const data = res.data || {};
        setPermissions(data);
        if (!data.is_admin && data.has_assignment) {
          navigate('/assigned-staff/dashboard', { replace: true });
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [navigate]);

  const hasResp = (key) => {
    if (!permissions || !permissions.has_assignment) return true;
    return Array.isArray(permissions.responsibilities) && permissions.responsibilities.includes(key);
  };

  const loadDashboard = useCallback(async (quiet = false) => {
    if (quiet) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError('');

    const results = await Promise.allSettled([
      bookService.getBooks({ page_size: 1000 }),
      userService.getUsers(),
      borrowingService.getBorrowingStatistics(),
      borrowingService.getAllBorrowings(),
      borrowingService.getOverdueBorrowings(),
      borrowingService.getPendingRequests(),
      borrowingService.getReturnRequests(),
      fineService.getFines(),
      fineService.getPaymentHistory(),
    ]);

    const failures = [];

    if (results[0].status === 'fulfilled') {
      const payload = getPayload(results[0].value);
      setBooks(unwrap(results[0].value));
      setBookCount(Number(payload.count ?? unwrap(results[0].value).length));
    } else failures.push('books');

    if (results[1].status === 'fulfilled') {
      setUsers(unwrap(results[1].value));
    } else failures.push('members');

    if (results[2].status === 'fulfilled') {
      setBorrowStats(getPayload(results[2].value));
    } else failures.push('statistics');

    if (results[3].status === 'fulfilled') {
      setBorrowings(unwrap(results[3].value));
    } else failures.push('borrowing records');

    if (results[4].status === 'fulfilled') {
      setOverdue(unwrap(results[4].value));
    } else failures.push('overdue records');

    if (results[5].status === 'fulfilled') {
      setPendingRequests(unwrap(results[5].value));
    } else failures.push('pending requests');

    if (results[6].status === 'fulfilled') {
      setReturnRequests(unwrap(results[6].value));
    } else failures.push('return requests');

    if (results[7]?.status === 'fulfilled') {
      setFines(unwrap(results[7].value));
    }

    if (results[8]?.status === 'fulfilled') {
      setFinePayments(unwrap(results[8].value));
    }

    if (failures.length) {
      const message = `Some dashboard data could not be loaded: ${failures.join(', ')}.`;
      setError(message);

      if (quiet) toast.warning(message);
    }

    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const inventory = useMemo(
    () =>
      books.reduce(
        (acc, book) => ({
          copies: acc.copies + Number(book.total_copies || 0),
          available: acc.available + Number(book.available_copies || 0),
        }),
        { copies: 0, available: 0 }
      ),
    [books]
  );

  const recent = useMemo(
    () =>
      [...borrowings]
        .sort(
          (a, b) =>
            new Date(b.issue_date || 0) -
            new Date(a.issue_date || 0)
        )
        .slice(0, 6),
    [borrowings]
  );

  const filteredOverdue = useMemo(
    () =>
      overdue
        .filter((item) =>
          `${getBookTitle(item)} ${getMemberName(item)}`
            .toLowerCase()
            .includes(query.toLowerCase())
        )
        .slice(0, 6),
    [overdue, query]
  );

  const awaitingPayment = borrowings.filter(
    (item) => item.status === 'awaiting_payment'
  );

  const readyToReturn = borrowings.filter(
    (item) => item.status === 'ready_to_return'
  );

  const publicBookCount = useMemo(() => books.filter((b) => b.access_type === 'public').length, [books]);
  const privateBookCount = useMemo(() => books.filter((b) => b.access_type === 'private').length, [books]);
  const shelvedBookCount = useMemo(() => books.filter((b) => Boolean(b.shelf)).length, [books]);

  const stats = [
    {
      label: 'Book titles',
      value: bookCount,
      icon: 'bi-book',
      tone: 'blue',
      detail: `${publicBookCount} Public • ${privateBookCount} Private (${inventory.copies} copies)`,
    },
    {
      label: 'Shelved & Organized',
      value: shelvedBookCount,
      icon: 'bi-bookshelf',
      tone: 'teal',
      detail: 'Assigned to Section/Shelf',
    },
    {
      label: 'Available copies',
      value: inventory.available,
      icon: 'bi-bookmark-check',
      tone: 'green',
      detail: 'Ready to borrow',
    },
    {
      label: 'Library members',
      value: users.length,
      icon: 'bi-people',
      tone: 'violet',
      detail: 'Registered accounts',
    },
    {
      label: 'Active borrowings',
      value: borrowStats.active_borrowings ?? 0,
      icon: 'bi-journal-arrow-up',
      tone: 'amber',
      detail: 'Currently issued',
    },
    {
      label: 'Overdue books',
      value: borrowStats.overdue_borrowings ?? overdue.length,
      icon: 'bi-clock-history',
      tone: 'red',
      detail: 'Need follow-up',
    },
    {
      label: 'Books returned',
      value: borrowStats.returned_borrowings ?? 0,
      icon: 'bi-check2-circle',
      tone: 'teal',
      detail: 'Completed returns',
    },
  ];

  const runAction = async (id, action, successMessage) => {
    setBusyId(id);

    try {
      await action();
      toast.success(successMessage);
      await loadDashboard(true);
    } catch (err) {
      toast.error(
        err.response?.data?.detail ||
        err.response?.data?.message ||
        'The operation could not be completed.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const updateInspection = (id, field, value) => {
    setInspectionForms((previous) => ({
      ...previous,
      [id]: {
        ...initialInspection,
        ...previous[id],
        [field]: value,
      },
    }));
  };

  const inspectBook = (record) => {
    const form = {
      ...initialInspection,
      ...inspectionForms[record.id],
    };

    runAction(
      record.id,
      () => borrowingService.inspectReturn(record.id, form),
      'Book inspection saved successfully.'
    );
  };

  const verifyPayment = (record) => {
    const reference = paymentReferences[record.id] || '';

    runAction(
      record.id,
      () => borrowingService.verifyFinePayment(record.id, reference),
      'Payment verified successfully.'
    );
  };

  const handleMarkLost = (record) => {
    const amountInput = window.prompt(
      `Mark "${getBookTitle(record)}" as LOST for ${getMemberName(record)}.\nEnter replacement fine amount (ETB):`,
      '500'
    );
    if (amountInput === null) return;
    const numeric = Number(amountInput);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      toast.error('Please enter a valid positive replacement fine amount.');
      return;
    }
    runAction(
      `lost-${record.id}`,
      () =>
        borrowingService.inspectReturn(record.id, {
          damage_status: 'lost',
          damage_fine: String(numeric),
          damage_notes: 'Marked lost by librarian from dashboard.',
        }),
      'Book marked as lost and replacement fine issued.'
    );
  };

  const handleInitChapa = async (fine) => {
    setBusyId(`chapa-${fine.id}`);
    try {
      const res = await fineService.initializePayment({ fine_id: fine.id });
      const data = res?.data ?? res;
      const checkoutUrl = data?.checkout_url || data?.payment?.checkout_url;
      const txRef = data?.tx_ref || data?.payment?.tx_ref;
      if (!checkoutUrl) {
        toast.error('Chapa did not return a checkout URL.');
        return;
      }
      setChapaCheckoutInfo({
        fineId: fine.id,
        user: fine.user_username || `User #${fine.user}`,
        amount: fine.outstanding_balance,
        tx_ref: txRef,
        checkout_url: checkoutUrl,
      });
      toast.success('Chapa checkout link ready.');
      await loadDashboard(true);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to initialize Chapa payment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyChapaPayment = (payment) => {
    runAction(
      `verify-chapa-${payment.id}`,
      () => fineService.verifyPayment({ tx_ref: payment.tx_ref }),
      'Chapa payment verified successfully.'
    );
  };

  const handleRecordCashFine = (fine) => {
    const amountInput = window.prompt(
      `Record cash payment for Fine #${fine.id} (Outstanding: ${formatMoney(fine.outstanding_balance)}):`,
      String(fine.outstanding_balance)
    );
    if (amountInput === null) return;
    runAction(
      `cash-${fine.id}`,
      () => fineService.recordManualPayment(fine.id, { amount: amountInput.trim() }),
      `Payment recorded for Fine #${fine.id}.`
    );
  };

  const handleWaiveFine = (fine) => {
    const note = window.prompt(
      `Reason for waiving Fine #${fine.id} (${formatMoney(fine.outstanding_balance)}):`,
      'Waived by librarian'
    );
    if (note === null) return;
    runAction(
      `waive-${fine.id}`,
      () => fineService.waiveFine(fine.id, { note: note.trim() || 'Waived by librarian' }),
      `Fine #${fine.id} waived.`
    );
  };

  if (loading) {
    return (
      <div className="lib-loading">
        <div className="spinner-border text-primary" />
        <p>Preparing your library dashboard...</p>
      </div>
    );
  }

  return (
    <main className="librarian-dashboard">
      <section className="lib-welcome">
        <div>
          <span className="lib-eyebrow">LIBRARY MANAGEMENT</span>
          <h1>
            Good day, {user?.first_name || user?.username || 'Librarian'} 📚
          </h1>
          <p>Manage borrowing, returns, inspections and library inventory.</p>
        </div>

        <button
          className="lib-refresh"
          onClick={() => loadDashboard(true)}
          disabled={refreshing}
        >
          <i
            className={`bi bi-arrow-clockwise ${refreshing ? 'lib-spin' : ''}`}
          />
          {refreshing ? 'Refreshing...' : 'Refresh data'}
        </button>
      </section>

      {error && (
        <div className="alert alert-warning" role="alert">
          {error} Check that the backend is running and your account has
          librarian permissions.
        </div>
      )}

      <section className="lib-stat-grid" aria-label="Library statistics">
        {stats.map((stat) => (
          <article className="lib-stat-card" key={stat.label}>
            <div className={`lib-stat-icon ${stat.tone}`}>
              <i className={`bi ${stat.icon}`} />
            </div>
            <div className="lib-stat-value">
              {Number(stat.value || 0).toLocaleString()}
            </div>
            <div className="lib-stat-label">{stat.label}</div>
            <div className="lib-stat-detail">{stat.detail}</div>
          </article>
        ))}
      </section>

      <section className="lib-section-heading">
        <div>
          <span className="lib-eyebrow">WORKSPACE</span>
          <h2>Quick actions</h2>
        </div>
      </section>

      <section className="lib-action-grid">
        <button
          type="button"
          onClick={() => setShowIssueModal(true)}
          className="lib-action text-start"
        >
          <span className="lib-action-icon is-indigo">
            <i className="bi bi-journal-arrow-up" />
          </span>
          <span>
            <b>Issue book (Desk)</b>
            <small>Direct physical checkout</small>
          </span>
          <i className="bi bi-plus-circle" />
        </button>

        <Link to="/books/manage" className="lib-action">
          <span className="lib-action-icon">
            <i className="bi bi-journal-plus" />
          </span>
          <span>
            <b>Manage books</b>
            <small>Add, update and organize titles</small>
          </span>
          <i className="bi bi-arrow-up-right" />
        </Link>

        {/* 👇 NEW: Sections & Shelves Setup 👇 */}
        <Link to="/locations" className="lib-action">
          <span className="lib-action-icon">
            <i className="bi bi-geo-alt" />
          </span>
          <span>
            <b>Sections & Shelves</b>
            <small>Create sections, shelves and locations</small>
          </span>
          <i className="bi bi-arrow-up-right" />
        </Link>

        {/* 👇 NEW: Layout Analytics & Charts 👇 */}
        <Link to="/shelves" className="lib-action">
          <span className="lib-action-icon">
            <i className="bi bi-bar-chart-steps" />
          </span>
          <span>
            <b>Layout Analytics</b>
            <small>View shelves charts and book distribution</small>
          </span>
          <i className="bi bi-arrow-up-right" />
        </Link>
        {/* 👆 END OF NEW CARDS 👆 */}

        <Link to="/borrowings/all" className="lib-action">
          <span className="lib-action-icon">
            <i className="bi bi-arrow-left-right" />
          </span>
          <span>
            <b>Borrowing records</b>
            <small>Review issues and returns</small>
          </span>
          <i className="bi bi-arrow-up-right" />
        </Link>

        <Link to="/fines" className="lib-action">
          <span className="lib-action-icon">
            <i className="bi bi-receipt" />
          </span>
          <span>
            <b>Fine management</b>
            <small>Review fines and payments</small>
          </span>
          <i className="bi bi-arrow-up-right" />
        </Link>

        <Link to="/users" className="lib-action">
          <span className="lib-action-icon">
            <i className="bi bi-person-gear" />
          </span>
          <span>
            <b>Manage members</b>
            <small>View students and staff</small>
          </span>
          <i className="bi bi-arrow-up-right" />
        </Link>

        <Link to="/reports" className="lib-action">
          <span className="lib-action-icon">
            <i className="bi bi-bar-chart-line" />
          </span>
          <span>
            <b>Reports & analytics</b>
            <small>Explore library performance</small>
          </span>
          <i className="bi bi-arrow-up-right" />
        </Link>

        <Link to="/notifications" className="lib-action">
          <span className="lib-action-icon">
            <i className="bi bi-bell" />
          </span>
          <span>
            <b>Notifications</b>
            <small>Review library updates</small>
          </span>
          <i className="bi bi-arrow-up-right" />
        </Link>

        <Link to="/digital" className="lib-action">
          <span className="lib-action-icon">
            <i className="bi bi-file-earmark-pdf" />
          </span>
          <span>
            <b>Digital resources</b>
            <small>Manage online materials</small>
          </span>
          <i className="bi bi-arrow-up-right" />
        </Link>
      </section>

      {/* Pending borrowing requests */}
      <section className="lib-workflow-section">
        <div className="lib-section-heading">
          <div>
            <span className="lib-eyebrow">STUDENT REQUESTS</span>
            <h2>Pending borrowing requests ({pendingRequests.length})</h2>
          </div>
        </div>

        {pendingRequests.length ? (
          <div className="lib-workflow-grid">
            {pendingRequests.map((record) => (
              <article
                className={`lib-workflow-card ${
                  highlightedBorrowId && String(record.id) === String(highlightedBorrowId)
                    ? 'border border-primary border-2'
                    : ''
                }`}
                key={record.id}
              >
                <h3>{getBookTitle(record)}</h3>
                <p>Student: {getMemberName(record)}</p>
                <p>Request ID: #{record.id}</p>

                <div className="lib-workflow-actions">
                  <button
                    className="btn btn-success btn-sm"
                    disabled={busyId === record.id}
                    onClick={() =>
                      runAction(
                        record.id,
                        () => borrowingService.approveBorrowing(record.id),
                        'Borrowing request approved and book issued.'
                      )
                    }
                  >
                    Approve & issue
                  </button>

                  <button
                    className="btn btn-outline-danger btn-sm"
                    disabled={busyId === record.id}
                    onClick={() =>
                      runAction(
                        record.id,
                        () => borrowingService.rejectBorrowing(record.id),
                        'Borrowing request rejected.'
                      )
                    }
                  >
                    Reject
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="lib-empty">No pending borrowing requests.</p>
        )}
      </section>

      {/* Return requests and inspection */}
      <section className="lib-workflow-section">
        <div className="lib-section-heading">
          <div>
            <span className="lib-eyebrow">PHYSICAL BOOK INSPECTION</span>
            <h2>Return requests ({returnRequests.length})</h2>
          </div>
        </div>

        {returnRequests.length ? (
          <div className="lib-workflow-grid">
            {returnRequests.map((record) => {
              const form = {
                ...initialInspection,
                ...inspectionForms[record.id],
              };

              return (
                <article className="lib-workflow-card" key={record.id}>
                  <h3>{getBookTitle(record)}</h3>
                  <p>Student: {getMemberName(record)}</p>
                  <p>Due date: {formatDate(record.due_date)}</p>
                  <p>Return requested: {formatDate(record.return_requested_at)}</p>

                  <label className="lib-field-label">
                    Book condition
                    <select
                      className="form-select"
                      value={form.damage_status}
                      onChange={(e) =>
                        updateInspection(
                          record.id,
                          'damage_status',
                          e.target.value
                        )
                      }
                    >
                      <option value="none">No damage</option>
                      <option value="minor">Minor damage</option>
                      <option value="moderate">Moderate damage</option>
                      <option value="severe">Severe damage</option>
                      <option value="lost">Lost book</option>
                    </select>
                  </label>

                  <label className="lib-field-label">
                    Inspection notes
                    <textarea
                      className="form-control"
                      rows="2"
                      value={form.damage_notes}
                      onChange={(e) =>
                        updateInspection(
                          record.id,
                          'damage_notes',
                          e.target.value
                        )
                      }
                      placeholder="Describe the book condition..."
                    />
                  </label>

                  <label className="lib-field-label">
                    Damage fine (ETB)
                    <input
                      className="form-control"
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.damage_fine}
                      onChange={(e) =>
                        updateInspection(
                          record.id,
                          'damage_fine',
                          e.target.value
                        )
                      }
                    />
                  </label>

                  <button
                    className="btn btn-primary btn-sm"
                    disabled={busyId === record.id}
                    onClick={() => inspectBook(record)}
                  >
                    Save inspection
                  </button>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="lib-empty">No books waiting for inspection.</p>
        )}
      </section>

      {/* Fine payment verification */}
      <section className="lib-workflow-section">
        <div className="lib-section-heading">
          <div>
            <span className="lib-eyebrow">FINE COLLECTION</span>
            <h2>Awaiting payment ({awaitingPayment.length})</h2>
          </div>
        </div>

        {awaitingPayment.length ? (
          <div className="lib-workflow-grid">
            {awaitingPayment.map((record) => (
              <article className="lib-workflow-card" key={record.id}>
                <h3>{getBookTitle(record)}</h3>
                <p>Student: {getMemberName(record)}</p>
                <p>
                  Total fine: <strong>{formatMoney(record.fine)}</strong>
                </p>

                <label className="lib-field-label">
                  Payment transaction reference
                  <input
                    className="form-control"
                    value={paymentReferences[record.id] || ''}
                    onChange={(e) =>
                      setPaymentReferences((previous) => ({
                        ...previous,
                        [record.id]: e.target.value,
                      }))
                    }
                    placeholder="Enter verified transaction reference"
                  />
                </label>

                <button
                  className="btn btn-success btn-sm"
                  disabled={busyId === record.id}
                  onClick={() => verifyPayment(record)}
                >
                  Verify payment
                </button>

                <small className="lib-warning-text">
                  Verify the actual payment before confirming it here.
                </small>
              </article>
            ))}
          </div>
        ) : (
          <p className="lib-empty">No payments waiting for verification.</p>
        )}
      </section>

      {/* Final return confirmation */}
      <section className="lib-workflow-section">
        <div className="lib-section-heading">
          <div>
            <span className="lib-eyebrow">FINAL CONFIRMATION</span>
            <h2>Ready to finalize returns ({readyToReturn.length})</h2>
          </div>
        </div>

        {readyToReturn.length ? (
          <div className="lib-workflow-grid">
            {readyToReturn.map((record) => (
              <article className="lib-workflow-card" key={record.id}>
                <h3>{getBookTitle(record)}</h3>
                <p>Student: {getMemberName(record)}</p>
                <p>Condition: {record.damage_status || 'none'}</p>
                <p>Fine: {formatMoney(record.fine)}</p>

                <button
                  className="btn btn-success btn-sm"
                  disabled={busyId === record.id}
                  onClick={() =>
                    runAction(
                      record.id,
                      () => borrowingService.finalizeReturn(record.id),
                      'Return finalized and inventory updated.'
                    )
                  }
                >
                  Confirm final return
                </button>
              </article>
            ))}
          </div>
        ) : (
          <p className="lib-empty">No returns waiting for final confirmation.</p>
        )}
      </section>

      {/* Recent borrowing activity */}
      <section className="lib-content-grid">
        <article className="lib-panel">
          <div className="lib-panel-head">
            <div>
              <span className="lib-eyebrow">LATEST ACTIVITY</span>
              <h2>Recent borrowings</h2>
            </div>
            <Link to="/borrowings/all">View all</Link>
          </div>

          {recent.length ? (
            <div className="lib-table-wrap">
              <table className="lib-table">
                <thead>
                  <tr>
                    <th>Book</th>
                    <th>Borrower</th>
                    <th>Type</th>
                    <th>Borrow Date</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((item) => {
                    const memberId = getMemberId(item);
                    const isPhysical = (item.borrow_mode || 'online').toLowerCase() === 'physical';
                    return (
                    <tr key={item.id}>
                      <td>
                        <b>{getBookTitle(item)}</b>
                        <small>Book #{item.book?.id || item.book_details?.id || item.book_id}</small>
                      </td>
                      <td>
                        <span>{getMemberName(item)}</span>
                        {memberId && <small>{memberId}</small>}
                      </td>
                      <td>
                        <span className={`lib-type-pill ${isPhysical ? 'physical' : 'online'}`}>
                          {isPhysical ? 'Physical' : 'Online'}
                        </span>
                      </td>
                      <td>{formatDate(item.issue_date)}</td>
                      <td>
                        <span className={`lib-status ${item.status}`}>
                          {item.status?.replaceAll('_', ' ')}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary py-1 px-2"
                          onClick={() => setReadingBook(item.book || item.book_details || { id: item.book_id, title: getBookTitle(item) })}
                          title="Open and read real book content"
                        >
                          <i className="bi bi-book-half me-1"></i> Read
                        </button>
                      </td>
                    </tr>
                  );})}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="lib-empty">
              <p>No borrowing activity to display yet.</p>
            </div>
          )}
        </article>

        <article className="lib-panel">
          <div className="lib-panel-head">
            <div>
              <span className="lib-eyebrow">ACTION REQUIRED</span>
              <h2>Overdue books</h2>
            </div>
            <span className="lib-overdue-count">{overdue.length}</span>
          </div>

          <input
            className="lib-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search book or member..."
            aria-label="Search overdue books"
          />

          {filteredOverdue.length ? (
            <div className="lib-overdue-list">
              {filteredOverdue.map((item) => (
                <div className="lib-overdue-item d-flex justify-content-between align-items-center" key={item.id}>
                  <div className="lib-overdue-book">
                    <b>{getBookTitle(item)}</b>
                    <small>{getMemberName(item)}</small>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <div className="lib-overdue-date text-end">
                      <small>Due {formatDate(item.due_date)}</small>
                      <b className="text-danger">
                        {Number(item.fine) > 0 ? formatMoney(item.fine) : 'Overdue'}
                      </b>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-info py-0 px-2"
                      onClick={() => setReadingBook(item.book || item.book_details || { id: item.book_id, title: getBookTitle(item) })}
                      title="Read book"
                    >
                      <i className="bi bi-book-half"></i>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-warning py-0 px-2"
                      onClick={() => handleMarkLost(item)}
                      disabled={busyId === `lost-${item.id}`}
                      title="Mark book lost and issue replacement fine"
                    >
                      Lost
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-danger py-0 px-2"
                      onClick={() => setInspectingRecord(item)}
                      title="Physical inspection and return"
                    >
                      Inspect
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="lib-empty compact">
              <p>
                {overdue.length
                  ? 'No matching overdue records.'
                  : 'No overdue books.'}
              </p>
            </div>
          )}

          <Link className="lib-panel-footer" to="/borrowings/all">
            Open borrowing management
          </Link>
        </article>
      </section>

      {/* Inventory snapshot */}
      <section className="lib-inventory-strip">
        <div>
          <span className="lib-eyebrow">COLLECTION SNAPSHOT</span>
          <h2>Library inventory</h2>
        </div>

        <div className="lib-inventory-metric">
          <b>{inventory.copies.toLocaleString()}</b>
          <small>Total copies</small>
        </div>

        <div className="lib-inventory-metric">
          <b>
            {Math.max(
              inventory.copies - inventory.available,
              0
            ).toLocaleString()}
          </b>
          <small>Currently out</small>
        </div>

        <Link to="/books/manage" className="btn btn-outline-primary">
          View inventory
        </Link>
      </section>

      {/* Fines & Chapa + AI Librarian Quick Panels */}
      <section className="row g-3 mt-3">
        <div className="col-lg-6">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body d-flex flex-column justify-content-between">
              <div>
                <div className="d-flex justify-content-between align-items-start">
                  <div>
                    <span className="lib-eyebrow">FINES &amp; CHAPA PAYMENTS</span>
                    <h5 className="mt-1 mb-2">Fine &amp; Chapa Settlement</h5>
                  </div>
                  <Link to="/fines" className="btn btn-sm btn-primary">
                    <i className="bi bi-cash-coin me-1" /> Full Fines Page
                  </Link>
                </div>

                <div className="d-flex gap-4 mb-3">
                  <div>
                    <div className="fs-4 fw-bold text-danger">
                      {fines.filter((f) => !['paid', 'waived'].includes(String(f.status).toLowerCase())).length}
                    </div>
                    <small className="text-muted">Open Fines</small>
                  </div>
                  <div>
                    <div className="fs-4 fw-bold text-primary">
                      {formatMoney(
                        fines
                          .filter((f) => !['paid', 'waived'].includes(String(f.status).toLowerCase()))
                          .reduce((sum, f) => sum + Number(f.outstanding_balance || 0), 0)
                      )}
                    </div>
                    <small className="text-muted">Outstanding</small>
                  </div>
                  <div>
                    <div className="fs-4 fw-bold text-warning">
                      {finePayments.filter((p) => String(p.status).toLowerCase() === 'pending').length}
                    </div>
                    <small className="text-muted">Pending Chapa/Receipts</small>
                  </div>
                </div>

                {chapaCheckoutInfo && (
                  <div className="alert alert-info py-2 px-3 small mb-3">
                    <div className="fw-semibold">
                      Chapa Checkout Ready — Fine #{chapaCheckoutInfo.fineId} ({chapaCheckoutInfo.user}, {formatMoney(chapaCheckoutInfo.amount)})
                    </div>
                    <div className="text-truncate mb-1">
                      Ref: <code>{chapaCheckoutInfo.tx_ref}</code>
                    </div>
                    <div className="d-flex flex-wrap gap-2">
                      <a
                        href={chapaCheckoutInfo.checkout_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-sm btn-success"
                      >
                        Open Chapa Checkout
                      </a>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary"
                        onClick={() => {
                          navigator.clipboard?.writeText(chapaCheckoutInfo.checkout_url);
                          toast.success('Chapa link copied!');
                        }}
                      >
                        Copy Link
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-link text-muted p-0 ms-auto"
                        onClick={() => setChapaCheckoutInfo(null)}
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}

                {fines
                  .filter((f) => !['paid', 'waived'].includes(String(f.status).toLowerCase()))
                  .slice(0, 4)
                  .map((fine) => (
                    <div
                      key={fine.id}
                      className="d-flex flex-wrap justify-content-between align-items-center border-top py-2 gap-2"
                    >
                      <div className="small">
                        <strong>{fine.user_username || `User #${fine.user}`}</strong>{' '}
                        <span className="badge bg-light text-dark text-uppercase">{fine.reason}</span>
                        <div className="text-muted">
                          Balance: <strong>{formatMoney(fine.outstanding_balance)}</strong>
                        </div>
                      </div>
                      <div className="d-flex flex-wrap gap-1">
                        <button
                          type="button"
                          className="btn btn-sm btn-success py-0 px-2"
                          onClick={() => handleInitChapa(fine)}
                          disabled={busyId === `chapa-${fine.id}`}
                        >
                          Chapa
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary py-0 px-2"
                          onClick={() => handleRecordCashFine(fine)}
                          disabled={busyId === `cash-${fine.id}`}
                        >
                          Cash
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary py-0 px-2"
                          onClick={() => handleWaiveFine(fine)}
                          disabled={busyId === `waive-${fine.id}`}
                        >
                          Waive
                        </button>
                      </div>
                    </div>
                  ))}

                {finePayments
                  .filter((p) => String(p.status).toLowerCase() === 'pending' && String(p.provider).toLowerCase() === 'chapa')
                  .slice(0, 3)
                  .map((payment) => (
                    <div
                      key={payment.id}
                      className="d-flex justify-content-between align-items-center border-top py-2 gap-2 small bg-light px-2 rounded mt-1"
                    >
                      <div>
                        <span className="badge bg-warning text-dark me-1">Pending Chapa</span>
                        <code>{payment.tx_ref}</code> — {formatMoney(payment.amount)}
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary py-0 px-2"
                        onClick={() => handleVerifyChapaPayment(payment)}
                        disabled={busyId === `verify-chapa-${payment.id}`}
                      >
                        Verify Chapa
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>

        <div className="col-lg-6">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <div>
                  <span className="lib-eyebrow">AI LIBRARIAN ASSISTANT</span>
                  <h5 className="mt-1 mb-0">Smart Catalog Recommendation</h5>
                </div>
                <Link to="/recommendations" className="btn btn-sm btn-outline-primary">
                  Full AI Hub
                </Link>
              </div>
              <form
                className="d-flex gap-2 mt-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!aiQuery.trim()) return;
                  setAiLoading(true);
                  try {
                    const res = await recommendationService.askAiLibrarian(aiQuery.trim(), 3);
                    setAiResponse(res.data);
                  } catch {
                    toast.error('AI Librarian query failed.');
                  } finally {
                    setAiLoading(false);
                  }
                }}
              >
                <input
                  type="text"
                  className="form-control"
                  placeholder="Ask AI Librarian for patron book suggestions (e.g., machine learning, Ethiopian history)..."
                  value={aiQuery}
                  onChange={(e) => setAiQuery(e.target.value)}
                />
                <button type="submit" className="btn btn-dark" disabled={aiLoading}>
                  {aiLoading ? 'Thinking...' : 'Ask AI'}
                </button>
              </form>
              {aiResponse && (
                <div className="mt-3 p-3 bg-light rounded small">
                  <div className="fw-semibold mb-1">
                    AI Suggestion <span className="badge bg-secondary ms-1">{aiResponse.powered_by}</span>
                  </div>
                  <p className="mb-2">{aiResponse.answer}</p>
                  {Array.isArray(aiResponse.results) && aiResponse.results.length > 0 && (
                    <div className="d-flex flex-wrap gap-2">
                      {aiResponse.results.map((item) => {
                        const b = item.book || item;
                        return (
                          <Link key={b.id} to={`/books/${b.id}`} className="badge bg-white text-dark border text-decoration-none p-2">
                            {b.title} ({b.available_copies} avail)
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Direct Issue Modal */}
      {showIssueModal && (
        <IssueBookModal
          onClose={() => setShowIssueModal(false)}
          onSuccess={() => loadDashboard(true)}
        />
      )}

      {/* Inspect Return Modal */}
      {inspectingRecord && (
        <InspectReturnModal
          record={inspectingRecord}
          onClose={() => setInspectingRecord(null)}
          onSuccess={() => loadDashboard(true)}
        />
      )}

      {/* Real Book Reader Modal */}
      {readingBook && (
        <BookReaderModal
          book={readingBook}
          onClose={() => setReadingBook(null)}
          isLibrarian={true}
          onBookUpdated={() => loadDashboard(true)}
        />
      )}

      {/* Librarian Reports & Monitoring */}
      {hasResp('reports') && (
        <section className="mt-4">
          <div className="card shadow-sm">
            <div className="card-header bg-light d-flex justify-content-between align-items-center">
              <h5 className="mb-0 fw-bold">Circulation Reports &amp; Monitoring</h5>
              {permissions?.role_name && (
                <span className="badge bg-primary">{permissions.role_name}</span>
              )}
            </div>
            <LibrarianReports />
          </div>
        </section>
      )}

      {/* University Seal Management */}
      {hasResp('seal_management') && (
        <section className="mt-4">
          <div className="card shadow-sm">
            <div className="card-header bg-light">
              <h5 className="mb-0 fw-bold">University Seal Management</h5>
            </div>
            <SealManagement />
          </div>
        </section>
      )}
    </main>
  );
}