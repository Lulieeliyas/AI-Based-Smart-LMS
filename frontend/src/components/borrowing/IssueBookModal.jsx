import React, { useState, useEffect, useMemo } from 'react';
import { toast } from 'react-toastify';
import bookService from '../../services/bookService';
import userService from '../../services/userService';
import borrowingService from '../../services/borrowingService';
import './BorrowRegistration.css';

export default function IssueBookModal({ onClose, onSuccess, initialBook = null }) {
  const [books, setBooks] = useState([]);
  const [users, setUsers] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const [borrowerMode, setBorrowerMode] = useState('existing'); // 'existing' | 'walkin'
  const [selectedBookId, setSelectedBookId] = useState(initialBook?.id ? String(initialBook.id) : '');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [dueDays, setDueDays] = useState('14');
  const [customDueDate, setCustomDueDate] = useState('');
  const [searchBook, setSearchBook] = useState('');
  const [searchUser, setSearchUser] = useState('');

  const [regForm, setRegForm] = useState({
    full_name: '',
    id_number: '',
    email: '',
    phone: '',
    book_code: initialBook?.isbn || (initialBook?.id ? `BK-${initialBook.id}` : ''),
  });

  useEffect(() => {
    const fetchData = async () => {
      setLoadingData(true);
      try {
        const [booksRes, usersRes] = await Promise.all([
          bookService.getBooks({ page_size: 1000 }),
          userService.getUsers({ page_size: 1000 }),
        ]);

        const booksData = booksRes.data?.results || booksRes.data || [];
        const usersData = usersRes.data?.results || usersRes.data || [];

        setBooks(Array.isArray(booksData) ? booksData : []);
        setUsers(Array.isArray(usersData) ? usersData : []);
      } catch (err) {
        console.error('Error loading members/books for issue modal:', err);
        toast.error('Failed to load library members or books inventory.');
      } finally {
        setLoadingData(false);
      }
    };

    fetchData();
  }, []);

  const selectedBook = books.find((b) => String(b.id) === String(selectedBookId)) || initialBook;
  const selectedUser = users.find((u) => String(u.id) === String(selectedUserId));

  useEffect(() => {
    if (selectedUser) {
      setDueDays(selectedUser.role === 'academic_staff' ? '30' : '14');
      setRegForm((prev) => ({
        ...prev,
        full_name:
          [selectedUser.first_name, selectedUser.last_name].filter(Boolean).join(' ') ||
          selectedUser.username ||
          '',
        id_number: selectedUser.student_id || '',
        email: selectedUser.email || '',
        phone: selectedUser.phone || '',
      }));
    }
  }, [selectedUser]);

  useEffect(() => {
    if (selectedBook) {
      setRegForm((prev) => ({
        ...prev,
        book_code: selectedBook.isbn || `BK-${selectedBook.id}`,
      }));
    }
  }, [selectedBook]);

  const computedDueDate = useMemo(() => {
    if (customDueDate) return customDueDate;
    const base = issueDate ? new Date(`${issueDate}T00:00:00`) : new Date();
    if (Number.isNaN(base.getTime())) return todayStr;
    base.setDate(base.getDate() + Number(dueDays || 14));
    return base.toISOString().split('T')[0];
  }, [customDueDate, dueDays, issueDate, todayStr]);

  const isIdentityComplete = Boolean(
    regForm.full_name.trim() &&
      regForm.id_number.trim() &&
      regForm.email.trim() &&
      regForm.phone.trim() &&
      regForm.book_code.trim()
  );

  const canSubmit = Boolean(
    !submitting &&
      !loadingData &&
      selectedBookId &&
      issueDate &&
      computedDueDate &&
      (borrowerMode === 'walkin' || selectedUserId) &&
      isIdentityComplete
  );

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!selectedBookId) {
      toast.error('Please select a book to issue.');
      return;
    }

    if (borrowerMode === 'existing' && !selectedUserId) {
      toast.error('Please select a member or switch to Walk-in Registration.');
      return;
    }

    if (!regForm.full_name.trim() || !regForm.id_number.trim() || !regForm.email.trim() || !regForm.phone.trim()) {
      toast.error('Full name, Student/Borrower ID, email, and phone number are required for physical registration.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regForm.email.trim())) {
      toast.error('Please enter a valid email address.');
      return;
    }

    if (!issueDate) {
      toast.error('Please select a borrowing date.');
      return;
    }

    if (computedDueDate < issueDate) {
      toast.error('Expected return date cannot be earlier than the borrowing date.');
      return;
    }

    if (selectedBook?.access_type === 'public') {
      toast.error('Public open access books are for online reading only and cannot be borrowed.');
      return;
    }

    if (selectedBook && Number(selectedBook.available_copies ?? selectedBook.available_quantity ?? 0) <= 0) {
      toast.error('No copies available for this book in inventory.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        book_id: Number(selectedBookId),
        user_id: borrowerMode === 'existing' ? Number(selectedUserId) : undefined,
        issue_date: issueDate,
        due_days: customDueDate ? undefined : Number(dueDays),
        due_date: customDueDate || undefined,
        direct_issue: true,
        full_name: regForm.full_name.trim(),
        id_number: regForm.id_number.trim(),
        email: regForm.email.trim(),
        phone: regForm.phone.trim(),
        book_code: regForm.book_code.trim(),
      };
      const res = await borrowingService.directIssue(payload);
      toast.success(
        `Physical book "${selectedBook?.title || 'Selected Book'}" (ID #${selectedBookId}) registered and issued to ${regForm.full_name.trim()}!`
      );
      if (onSuccess) onSuccess(res.data || res);
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to issue book.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredBooks = books.filter((b) => {
    if (!searchBook) return true;
    const q = searchBook.toLowerCase();
    return (
      b.title?.toLowerCase().includes(q) ||
      b.author?.toLowerCase().includes(q) ||
      b.isbn?.toLowerCase().includes(q)
    );
  });

  const filteredUsers = users.filter((u) => {
    if (!searchUser) return true;
    const q = searchUser.toLowerCase();
    return (
      u.username?.toLowerCase().includes(q) ||
      u.first_name?.toLowerCase().includes(q) ||
      u.last_name?.toLowerCase().includes(q) ||
      u.student_id?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q)
    );
  });

  const getInitials = (name) =>
    (name || 'U')
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('');

  return (
    <div className="borrow-reg-backdrop" role="dialog" aria-modal="true">
      <div className="borrow-reg-dialog">
        <form onSubmit={handleSubmit} className="borrow-reg-shell">
          {/* Header */}
          <div className="borrow-reg-header">
            <div className="borrow-reg-header-title">
              <div className="borrow-reg-header-icon">
                <i className="bi bi-journal-check"></i>
              </div>
              <div>
                <h5 className="fw-bold mb-0">Physical Book Borrow Registration</h5>
                <small className="text-white-50">
                  Register borrower identity, link book code, and activate automatic due alerts
                </small>
              </div>
            </div>
            <div className="d-flex align-items-center gap-2">
              <span className={`borrow-reg-status-pill ${canSubmit ? 'ready' : 'pending'}`}>
                <i className={`bi ${canSubmit ? 'bi-check-circle-fill' : 'bi-clock-history'}`}></i>
                {canSubmit ? 'Ready to Issue' : 'Complete Details'}
              </span>
              <button
                type="button"
                className="btn-close btn-close-white ms-1"
                onClick={onClose}
                disabled={submitting}
              />
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="borrow-reg-body">
            {loadingData ? (
              <div className="text-center py-5">
                <div className="spinner-border text-primary" />
                <p className="mt-2 text-muted mb-0">Loading library members &amp; book inventory...</p>
              </div>
            ) : (
              <>
                {/* Live Summary Tiles */}
                <div className="borrow-reg-summary">
                  <div className="borrow-reg-summary-tile">
                    <div className="borrow-reg-tile-icon indigo">
                      <i className="bi bi-person-badge"></i>
                    </div>
                    <div className="overflow-hidden">
                      <div className="text-uppercase text-muted fw-bold" style={{ fontSize: '0.68rem' }}>
                        Borrower
                      </div>
                      <div className="fw-bold text-dark text-truncate">
                        {regForm.full_name || 'Select or register'}
                      </div>
                      <div className="small text-muted text-truncate">
                        {regForm.id_number || 'ID required'}
                      </div>
                    </div>
                  </div>

                  <div className="borrow-reg-summary-tile">
                    <div className="borrow-reg-tile-icon sky">
                      <i className="bi bi-book"></i>
                    </div>
                    <div className="overflow-hidden">
                      <div className="text-uppercase text-muted fw-bold" style={{ fontSize: '0.68rem' }}>
                        Physical Book
                      </div>
                      <div className="fw-bold text-dark text-truncate">
                        {selectedBook ? selectedBook.title : 'Choose a book'}
                      </div>
                      <div className="small text-primary fw-semibold text-truncate">
                        {selectedBook ? `Book ID #${selectedBook.id} • ${regForm.book_code || 'Code'}` : (regForm.book_code || 'Book ID & code')}
                      </div>
                    </div>
                  </div>

                  <div className="borrow-reg-summary-tile">
                    <div className="borrow-reg-tile-icon emerald">
                      <i className="bi bi-calendar-check"></i>
                    </div>
                    <div>
                      <div className="text-uppercase text-muted fw-bold" style={{ fontSize: '0.68rem' }}>
                        Return Due Date
                      </div>
                      <div className="fw-bold text-success">{computedDueDate}</div>
                      <div className="small text-muted">Email &amp; SMS alerts active</div>
                    </div>
                  </div>
                </div>

                {/* Segmented Mode Switcher */}
                <div className="borrow-reg-segment">
                  <button
                    type="button"
                    className={`borrow-reg-segment-btn ${borrowerMode === 'existing' ? 'active' : ''}`}
                    onClick={() => setBorrowerMode('existing')}
                  >
                    <i className="bi bi-person-check"></i>
                    Existing Library Member
                  </button>
                  <button
                    type="button"
                    className={`borrow-reg-segment-btn ${borrowerMode === 'walkin' ? 'active' : ''}`}
                    onClick={() => {
                      setBorrowerMode('walkin');
                      setSelectedUserId('');
                      setRegForm((p) => ({ ...p, full_name: '', id_number: '', email: '', phone: '' }));
                    }}
                  >
                    <i className="bi bi-person-plus"></i>
                    Physically Borrower Registration
                  </button>
                </div>

                {/* Member & Book Picker Cards */}
                <div className="row g-3 mb-3">
                  {borrowerMode === 'existing' && (
                    <div className="col-md-6">
                      <div className="borrow-reg-card h-100">
                        <div className="borrow-reg-section-label">
                          <span className="borrow-reg-step-num">1</span>
                          Select Member
                        </div>
                        <div className="borrow-reg-input-wrap mb-2">
                          <i className="bi bi-search"></i>
                          <input
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="Filter by name, ID, email..."
                            value={searchUser}
                            onChange={(e) => setSearchUser(e.target.value)}
                          />
                        </div>
                        <div className="borrow-reg-list">
                          {filteredUsers.length === 0 ? (
                            <div className="text-muted small p-3 text-center">No matching members found.</div>
                          ) : (
                            filteredUsers.map((u) => {
                              const active = String(selectedUserId) === String(u.id);
                              const name =
                                u.first_name || u.last_name
                                  ? `${u.first_name} ${u.last_name}`.trim()
                                  : u.username;
                              return (
                                <button
                                  type="button"
                                  key={u.id}
                                  className={`borrow-reg-item ${active ? 'selected' : ''}`}
                                  onClick={() => setSelectedUserId(String(u.id))}
                                >
                                  <div className="d-flex align-items-center gap-2 overflow-hidden">
                                    <div className="borrow-reg-avatar">{getInitials(name)}</div>
                                    <div className="overflow-hidden">
                                      <div className="fw-semibold small text-dark text-truncate">{name}</div>
                                      <div className="small text-muted text-truncate">
                                        {u.email} {u.student_id ? `• ${u.student_id}` : ''}
                                      </div>
                                    </div>
                                  </div>
                                  <span className="badge bg-primary-subtle text-primary">{u.role}</span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className={borrowerMode === 'existing' ? 'col-md-6' : 'col-12'}>
                    <div className="borrow-reg-card h-100">
                      <div className="borrow-reg-section-label">
                        <span className="borrow-reg-step-num">{borrowerMode === 'existing' ? '2' : '1'}</span>
                        Select Physical Book
                      </div>
                      <div className="borrow-reg-input-wrap mb-2">
                        <i className="bi bi-search"></i>
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          placeholder="Search book by title, author, code/ISBN..."
                          value={searchBook}
                          onChange={(e) => setSearchBook(e.target.value)}
                        />
                      </div>
                      <div className="borrow-reg-list">
                        {filteredBooks.length === 0 ? (
                          <div className="text-muted small p-3 text-center">No matching books found.</div>
                        ) : (
                          filteredBooks.map((b) => {
                            const avail = Number(b.available_copies ?? b.available_quantity ?? 0);
                            const isPublic = b.access_type === 'public';
                            const disabled = isPublic || avail <= 0;
                            const active = String(selectedBookId) === String(b.id);
                            return (
                              <button
                                type="button"
                                key={b.id}
                                disabled={disabled}
                                className={`borrow-reg-item ${active ? 'selected' : ''}`}
                                onClick={() => setSelectedBookId(String(b.id))}
                              >
                                <div className="d-flex align-items-center gap-2 overflow-hidden">
                                  <div
                                    className="borrow-reg-tile-icon sky"
                                    style={{ width: '34px', height: '34px' }}
                                  >
                                    <i className="bi bi-book-half"></i>
                                  </div>
                                  <div className="overflow-hidden">
                                    <div className="fw-semibold small text-dark text-truncate">{b.title}</div>
                                    <div className="small text-muted text-truncate">
                                      {b.author || 'Unknown'} • {b.isbn || `BK-${b.id}`}
                                    </div>
                                  </div>
                                </div>
                                <span
                                  className={`badge ${
                                    isPublic
                                      ? 'bg-secondary-subtle text-secondary'
                                      : avail > 0
                                      ? 'bg-success-subtle text-success'
                                      : 'bg-danger-subtle text-danger'
                                  }`}
                                >
                                  {isPublic ? 'PUBLIC' : avail > 0 ? `${avail} avail` : 'OUT'}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Borrower Identity Form */}
                <div className="borrow-reg-card mb-3">
                  <div className="borrow-reg-section-label">
                    <span className="borrow-reg-step-num">{borrowerMode === 'existing' ? '3' : '2'}</span>
                    Borrower Identity &amp; Book Code
                  </div>
                  <div className="row g-3">
                    <div className="col-md-6">
                      <label className="form-label fw-semibold small mb-1">Full Name *</label>
                      <div className="borrow-reg-input-wrap">
                        <i className="bi bi-person"></i>
                        <input
                          type="text"
                          className="form-control"
                          placeholder="e.g. Abebe Kebede"
                          value={regForm.full_name}
                          onChange={(e) => setRegForm((p) => ({ ...p, full_name: e.target.value }))}
                          required
                        />
                      </div>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label fw-semibold small mb-1">ID Number *</label>
                      <div className="borrow-reg-input-wrap">
                        <i className="bi bi-credit-card-2-front"></i>
                        <input
                          type="text"
                          className="form-control"
                          placeholder="Student / Staff / National ID"
                          value={regForm.id_number}
                          onChange={(e) => setRegForm((p) => ({ ...p, id_number: e.target.value }))}
                          required
                        />
                      </div>
                    </div>

                    <div className="col-md-4">
                      <label className="form-label fw-semibold small mb-1">Email (1-Day &amp; Due Alerts) *</label>
                      <div className="borrow-reg-input-wrap">
                        <i className="bi bi-envelope"></i>
                        <input
                          type="email"
                          className="form-control"
                          placeholder="borrower@example.com"
                          value={regForm.email}
                          onChange={(e) => setRegForm((p) => ({ ...p, email: e.target.value }))}
                          required
                        />
                      </div>
                    </div>

                    <div className="col-md-4">
                      <label className="form-label fw-semibold small mb-1">Phone Number (SMS Alerts) *</label>
                      <div className="borrow-reg-input-wrap">
                        <i className="bi bi-telephone"></i>
                        <input
                          type="tel"
                          className="form-control"
                          placeholder="+2519..."
                          value={regForm.phone}
                          onChange={(e) => setRegForm((p) => ({ ...p, phone: e.target.value }))}
                          required
                        />
                      </div>
                    </div>

                    <div className="col-md-4">
                      <label className="form-label fw-semibold small mb-1">Book Code / ISBN *</label>
                      <div className="borrow-reg-input-wrap">
                        <i className="bi bi-upc-scan"></i>
                        <input
                          type="text"
                          className="form-control"
                          value={regForm.book_code}
                          onChange={(e) => setRegForm((p) => ({ ...p, book_code: e.target.value }))}
                          required
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Loan Schedule */}
                <div className="borrow-reg-card">
                  <div className="borrow-reg-section-label">
                    <span className="borrow-reg-step-num">{borrowerMode === 'existing' ? '4' : '3'}</span>
                    Borrowing Date &amp; Expected Return Date
                  </div>
                  <div className="row g-3 align-items-end">
                    <div className="col-md-4">
                      <label className="form-label fw-semibold small mb-1">Borrowing Date *</label>
                      <div className="borrow-reg-input-wrap">
                        <i className="bi bi-calendar-event"></i>
                        <input
                          type="date"
                          className="form-control"
                          value={issueDate}
                          onChange={(e) => setIssueDate(e.target.value)}
                          required
                        />
                      </div>
                    </div>
                    <div className="col-md-4">
                      <label className="form-label fw-semibold small mb-1">Loan Duration</label>
                      <div className="d-flex gap-2 flex-wrap">
                        {['7', '14', '30', '60'].map((days) => (
                          <button
                            type="button"
                            key={days}
                            className={`borrow-reg-duration-pill ${
                              dueDays === days && !customDueDate ? 'active' : ''
                            }`}
                            onClick={() => {
                              setDueDays(days);
                              setCustomDueDate('');
                            }}
                          >
                            {days}d
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="col-md-4">
                      <label className="form-label fw-semibold small mb-1">Expected Return Date *</label>
                      <div className="borrow-reg-input-wrap">
                        <i className="bi bi-calendar3"></i>
                        <input
                          type="date"
                          className="form-control"
                          min={issueDate || todayStr}
                          value={customDueDate || computedDueDate}
                          onChange={(e) => setCustomDueDate(e.target.value)}
                          required
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="borrow-reg-footer">
            <div className="small text-muted d-flex align-items-center gap-2">
              <i className="bi bi-bell-fill text-primary"></i>
              Automatic 1-day-left, due-date &amp; overdue Email/SMS reminders
            </div>
            <div className="d-flex gap-2">
              <button type="button" className="btn btn-light border px-3" onClick={onClose} disabled={submitting}>
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary px-4 fw-semibold shadow-sm"
                disabled={!canSubmit}
              >
                {submitting ? 'Issuing...' : 'Confirm & Issue Physical Book'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
