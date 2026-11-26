import React, { useState, useEffect, useCallback } from 'react';
import { toast } from 'react-toastify';
import borrowingService from '../../services/borrowingService';
import { useAuth } from '../../context/AuthContext';
import IssueBookModal from './IssueBookModal';
import InspectReturnModal from './InspectReturnModal';
import BookReaderModal from '../books/BookReaderModal';

export default function AllBorrowings() {
  const { user } = useAuth();
  const [borrowings, setBorrowings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [stats, setStats] = useState(null);
  const [busyId, setBusyId] = useState(null);

  // Modals state
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [inspectingRecord, setInspectingRecord] = useState(null);
  const [readingBook, setReadingBook] = useState(null);
  const [paymentRefPrompt, setPaymentRefPrompt] = useState(null); // recordId awaiting payment

  const fetchBorrowings = useCallback(async () => {
    setLoading(true);
    try {
      const response = await borrowingService.getAllBorrowings();
      const data = response.data?.results || response.data || [];
      setBorrowings(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error fetching borrowings:', error);
      toast.error('Failed to load borrowings');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchStatistics = useCallback(async () => {
    try {
      const response = await borrowingService.getBorrowingStatistics();
      setStats(response.data);
    } catch (error) {
      console.warn('Error fetching statistics:', error);
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin' || user?.role === 'librarian' || user?.role === 'digital_officer') {
      fetchBorrowings();
      fetchStatistics();
    }
  }, [user, fetchBorrowings, fetchStatistics]);

  const runAction = async (id, actionFn, successMsg) => {
    setBusyId(id);
    try {
      await actionFn();
      toast.success(successMsg);
      await Promise.all([fetchBorrowings(), fetchStatistics()]);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Operation failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApprove = (recordId) => {
    runAction(recordId, () => borrowingService.approveBorrowing(recordId), 'Borrow request approved and book issued.');
  };

  const handleReject = (recordId) => {
    if (!window.confirm('Reject this borrowing request?')) return;
    runAction(recordId, () => borrowingService.rejectBorrowing(recordId), 'Borrow request rejected.');
  };

  const handleRenew = (recordId) => {
    runAction(recordId, () => borrowingService.renewBorrowing(recordId, 14), 'Loan extended by 14 days.');
  };

  const handleFinalize = (recordId) => {
    runAction(recordId, () => borrowingService.finalizeReturn(recordId), 'Return finalized and book returned to inventory.');
  };

  const handleVerifyPayment = (recordId) => {
    const ref = window.prompt('Enter transaction reference or receipt # for payment verification:');
    if (ref === null) return;
    runAction(
      recordId,
      () => borrowingService.verifyFinePayment(recordId, ref || 'VERIFIED-MANUAL'),
      'Payment verified. Ready to finalize return.'
    );
  };

  // Status mapping and badge helper
  const getStatusBadge = (status) => {
    switch (status) {
      case 'issued':
        return <span className="badge bg-primary">Issued</span>;
      case 'overdue':
        return <span className="badge bg-danger">Overdue</span>;
      case 'pending':
        return <span className="badge bg-warning text-dark">Pending Approval</span>;
      case 'return_requested':
        return <span className="badge bg-info text-dark">Return Requested</span>;
      case 'awaiting_payment':
        return <span className="badge bg-danger">Awaiting Payment</span>;
      case 'ready_to_return':
        return <span className="badge bg-success">Ready to Finalize</span>;
      case 'returned':
        return <span className="badge bg-secondary">Returned</span>;
      case 'rejected':
        return <span className="badge bg-dark">Rejected</span>;
      default:
        return <span className="badge bg-secondary">{status}</span>;
    }
  };

  const filteredBorrowings = borrowings.filter((b) => {
    if (filter === 'active' && !(b.status === 'issued' || b.status === 'overdue')) return false;
    if (filter !== 'all' && filter !== 'active' && b.status !== filter) return false;

    if (!search) return true;
    const q = search.toLowerCase();
    const title = (b.book?.title || b.book_details?.title || '').toLowerCase();
    const author = (b.book?.author || b.book_details?.author || '').toLowerCase();
    const borrower = (b.username || b.student_name || b.user_details?.username || '').toLowerCase();
    const studentId = (b.student_id || b.user_details?.student_id || '').toLowerCase();

    return title.includes(q) || author.includes(q) || borrower.includes(q) || studentId.includes(q);
  });

  if (!user || !['admin', 'librarian', 'digital_officer'].includes(user.role)) {
    return (
      <div className="text-center py-5">
        <div style={{ fontSize: '4rem' }}>🔒</div>
        <h3>Access Denied</h3>
        <p className="text-muted">You need Librarian or Admin permissions to view this page.</p>
      </div>
    );
  }

  return (
    <div className="container-fluid py-2">
      {/* Top Header */}
      <div className="d-flex justify-content-between align-items-center mb-4 flex-wrap gap-2">
        <div>
          <h2 className="mb-1">📖 Library Borrowing Management</h2>
          <p className="text-muted mb-0">Track active loans, pending approvals, physical inspections, and fine records</p>
        </div>

        <div className="d-flex gap-2">
          <button className="btn btn-primary" onClick={() => setShowIssueModal(true)}>
            <i className="bi bi-journal-arrow-up me-1"></i> Issue Book (Physical Desk)
          </button>
          <button className="btn btn-outline-secondary" onClick={fetchBorrowings} disabled={loading}>
            <i className={`bi bi-arrow-clockwise me-1 ${loading ? 'lib-spin' : ''}`}></i> Refresh
          </button>
        </div>
      </div>

      {/* Statistics Cards */}
      {stats && (
        <div className="row g-3 mb-4">
          <div className="col-md-2 col-sm-4">
            <div className="card shadow-sm border-0 bg-primary text-white text-center py-3">
              <h4 className="mb-0">{stats.total_borrowings || borrowings.length}</h4>
              <small>Total Records</small>
            </div>
          </div>
          <div className="col-md-2 col-sm-4">
            <div className="card shadow-sm border-0 bg-warning text-dark text-center py-3">
              <h4 className="mb-0">{borrowings.filter((b) => b.status === 'pending').length}</h4>
              <small>Pending Requests</small>
            </div>
          </div>
          <div className="col-md-2 col-sm-4">
            <div className="card shadow-sm border-0 bg-success text-white text-center py-3">
              <h4 className="mb-0">{stats.active_borrowings || borrowings.filter((b) => b.status === 'issued').length}</h4>
              <small>Active Loans</small>
            </div>
          </div>
          <div className="col-md-2 col-sm-4">
            <div className="card shadow-sm border-0 bg-danger text-white text-center py-3">
              <h4 className="mb-0">{stats.overdue_borrowings || borrowings.filter((b) => b.status === 'overdue').length}</h4>
              <small>Overdue Books</small>
            </div>
          </div>
          <div className="col-md-2 col-sm-4">
            <div className="card shadow-sm border-0 bg-info text-dark text-center py-3">
              <h4 className="mb-0">{borrowings.filter((b) => b.status === 'return_requested').length}</h4>
              <small>Return Requests</small>
            </div>
          </div>
          <div className="col-md-2 col-sm-4">
            <div className="card shadow-sm border-0 bg-secondary text-white text-center py-3">
              <h4 className="mb-0">{stats.returned_borrowings || borrowings.filter((b) => b.status === 'returned').length}</h4>
              <small>Completed Returns</small>
            </div>
          </div>
        </div>
      )}

      {/* Filters & Search */}
      <div className="card shadow-sm border-0 mb-4">
        <div className="card-body">
          <div className="row g-2 align-items-center">
            <div className="col-lg-8">
              <div className="btn-group flex-wrap" role="group">
                <button
                  className={`btn btn-sm ${filter === 'all' ? 'btn-primary' : 'btn-outline-secondary'}`}
                  onClick={() => setFilter('all')}
                >
                  All ({borrowings.length})
                </button>
                <button
                  className={`btn btn-sm ${filter === 'pending' ? 'btn-warning text-dark' : 'btn-outline-secondary'}`}
                  onClick={() => setFilter('pending')}
                >
                  Pending Requests ({borrowings.filter((b) => b.status === 'pending').length})
                </button>
                <button
                  className={`btn btn-sm ${filter === 'active' ? 'btn-primary' : 'btn-outline-secondary'}`}
                  onClick={() => setFilter('active')}
                >
                  Active Loans ({borrowings.filter((b) => b.status === 'issued' || b.status === 'overdue').length})
                </button>
                <button
                  className={`btn btn-sm ${filter === 'overdue' ? 'btn-danger' : 'btn-outline-secondary'}`}
                  onClick={() => setFilter('overdue')}
                >
                  Overdue ({borrowings.filter((b) => b.status === 'overdue').length})
                </button>
                <button
                  className={`btn btn-sm ${filter === 'return_requested' ? 'btn-info text-dark' : 'btn-outline-secondary'}`}
                  onClick={() => setFilter('return_requested')}
                >
                  Return Inspection ({borrowings.filter((b) => b.status === 'return_requested').length})
                </button>
                <button
                  className={`btn btn-sm ${filter === 'awaiting_payment' ? 'btn-danger' : 'btn-outline-secondary'}`}
                  onClick={() => setFilter('awaiting_payment')}
                >
                  Awaiting Payment ({borrowings.filter((b) => b.status === 'awaiting_payment').length})
                </button>
                <button
                  className={`btn btn-sm ${filter === 'ready_to_return' ? 'btn-success' : 'btn-outline-secondary'}`}
                  onClick={() => setFilter('ready_to_return')}
                >
                  Ready to Finalize ({borrowings.filter((b) => b.status === 'ready_to_return').length})
                </button>
                <button
                  className={`btn btn-sm ${filter === 'returned' ? 'btn-secondary' : 'btn-outline-secondary'}`}
                  onClick={() => setFilter('returned')}
                >
                  Returned ({borrowings.filter((b) => b.status === 'returned').length})
                </button>
              </div>
            </div>

            <div className="col-lg-4">
              <div className="input-group input-group-sm">
                <span className="input-group-text"><i className="bi bi-search"></i></span>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Search book, borrower or ID..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Borrowings Table */}
      {loading ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status"></div>
          <p className="mt-2 text-muted">Loading borrowing records...</p>
        </div>
      ) : filteredBorrowings.length === 0 ? (
        <div className="text-center py-5 bg-light rounded">
          <div style={{ fontSize: '3rem' }}>📖</div>
          <h5>No borrowing records found</h5>
          <p className="text-muted">No records match the current filter criteria.</p>
        </div>
      ) : (
        <div className="table-responsive bg-white rounded shadow-sm">
          <table className="table table-hover align-middle mb-0">
            <thead className="table-dark">
              <tr>
                <th>#ID</th>
                <th>Book Title & Author</th>
                <th>Borrower</th>
                <th>Issue Date</th>
                <th>Due Date</th>
                <th>Status</th>
                <th>Fine</th>
                <th style={{ minWidth: '220px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredBorrowings.map((b) => {
                const book = b.book || b.book_details || {};
                const borrowerName = b.student_name || b.username || b.user_details?.username || 'Member';
                const fineVal = Number(b.fine ?? b.fine_amount ?? 0);

                return (
                  <tr key={b.id}>
                    <td><strong>#{b.id}</strong></td>
                    <td>
                      <div className="d-flex align-items-center gap-2">
                        {book.cover || book.cover_image ? (
                          <img
                            src={book.cover || book.cover_image}
                            alt=""
                            style={{ width: '32px', height: '42px', objectFit: 'cover' }}
                            className="rounded"
                          />
                        ) : (
                          <span style={{ fontSize: '1.4rem' }}>📘</span>
                        )}
                        <div>
                          <strong>{book.title || 'N/A'}</strong>
                          <br />
                          <small className="text-muted">by {book.author || 'Unknown'}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <strong>{borrowerName}</strong>
                      <br />
                      <small className="text-muted">
                        Role: {b.borrower_role || b.user_details?.role || 'user'} {b.student_id ? `| ID: ${b.student_id}` : ''}
                      </small>
                    </td>
                    <td>{b.issue_date ? new Date(b.issue_date).toLocaleDateString() : '—'}</td>
                    <td>
                      {b.due_date ? new Date(b.due_date).toLocaleDateString() : '—'}
                      {b.is_overdue && <span className="badge bg-danger ms-1">OVERDUE</span>}
                    </td>
                    <td>{getStatusBadge(b.status)}</td>
                    <td>
                      {fineVal > 0 ? (
                        <span className="text-danger fw-bold">ETB {fineVal.toFixed(2)}</span>
                      ) : (
                        <span className="text-muted">ETB 0.00</span>
                      )}
                    </td>
                    <td>
                      <div className="d-flex gap-1 flex-wrap">
                        {/* Open Real Book Button */}
                        <button
                          className="btn btn-sm btn-outline-info"
                          onClick={() => setReadingBook(book)}
                          title="Open & Read Book Content"
                        >
                          <i className="bi bi-book-half"></i> Read
                        </button>

                        {/* Pending Actions */}
                        {b.status === 'pending' && (
                          <>
                            <button
                              className="btn btn-sm btn-success"
                              onClick={() => handleApprove(b.id)}
                              disabled={busyId === b.id}
                              title="Approve request and issue book"
                            >
                              Approve
                            </button>
                            <button
                              className="btn btn-sm btn-outline-danger"
                              onClick={() => handleReject(b.id)}
                              disabled={busyId === b.id}
                              title="Reject request"
                            >
                              Reject
                            </button>
                          </>
                        )}

                        {/* Active / Overdue Actions */}
                        {(b.status === 'issued' || b.status === 'overdue') && (
                          <>
                            <button
                              className="btn btn-sm btn-outline-success"
                              onClick={() => setInspectingRecord(b)}
                              title="Physical Inspection & Return"
                            >
                              Inspect & Return
                            </button>
                            <button
                              className="btn btn-sm btn-outline-secondary"
                              onClick={() => handleRenew(b.id)}
                              disabled={busyId === b.id}
                              title="Extend due date by 14 days"
                            >
                              +14d
                            </button>
                          </>
                        )}

                        {/* Return Requested Action */}
                        {b.status === 'return_requested' && (
                          <button
                            className="btn btn-sm btn-primary"
                            onClick={() => setInspectingRecord(b)}
                            title="Inspect physical condition"
                          >
                            Inspect Return
                          </button>
                        )}

                        {/* Awaiting Payment Action */}
                        {b.status === 'awaiting_payment' && (
                          <button
                            className="btn btn-sm btn-warning text-dark"
                            onClick={() => handleVerifyPayment(b.id)}
                            disabled={busyId === b.id}
                            title="Record fine payment"
                          >
                            Verify Pay
                          </button>
                        )}

                        {/* Ready to Finalize Action */}
                        {b.status === 'ready_to_return' && (
                          <button
                            className="btn btn-sm btn-success"
                            onClick={() => handleFinalize(b.id)}
                            disabled={busyId === b.id}
                            title="Finalize return & restore stock"
                          >
                            Finalize
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Direct Issue Modal */}
      {showIssueModal && (
        <IssueBookModal
          onClose={() => setShowIssueModal(false)}
          onSuccess={() => {
            fetchBorrowings();
            fetchStatistics();
          }}
        />
      )}

      {/* Inspect Return Modal */}
      {inspectingRecord && (
        <InspectReturnModal
          record={inspectingRecord}
          onClose={() => setInspectingRecord(null)}
          onSuccess={() => {
            fetchBorrowings();
            fetchStatistics();
          }}
        />
      )}

      {/* Real Book Reader Modal */}
      {readingBook && (
        <BookReaderModal
          book={readingBook}
          onClose={() => setReadingBook(null)}
          isLibrarian={true}
          onBookUpdated={() => {
            fetchBorrowings();
          }}
        />
      )}
    </div>
  );
}
