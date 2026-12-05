import React, { useState, useEffect } from 'react';
import { toast } from 'react-toastify';
import bookService from '../../services/bookService';
import userService from '../../services/userService';
import borrowingService from '../../services/borrowingService';

export default function IssueBookModal({ onClose, onSuccess, initialBook = null }) {
  const [books, setBooks] = useState([]);
  const [users, setUsers] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [selectedBookId, setSelectedBookId] = useState(initialBook?.id ? String(initialBook.id) : '');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [dueDays, setDueDays] = useState('14');
  const [customDueDate, setCustomDueDate] = useState('');
  const [searchBook, setSearchBook] = useState('');
  const [searchUser, setSearchUser] = useState('');

  useEffect(() => {
    const fetchData = async () => {
      setLoadingData(true);
      try {
        const [booksRes, usersRes] = await Promise.all([
          bookService.getBooks({ page_size: 1000 }),
          userService.getUsers(),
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

  // Compute default due date
  useEffect(() => {
    if (selectedUser?.role === 'academic_staff') {
      setDueDays('30');
    } else {
      setDueDays('14');
    }
  }, [selectedUser]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!selectedBookId) {
      toast.error('Please select a book to issue.');
      return;
    }

    if (!selectedUserId) {
      toast.error('Please select a student or member to issue to.');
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
        book_id: selectedBookId,
        user_id: selectedUserId,
        due_days: customDueDate ? undefined : Number(dueDays),
        due_date: customDueDate || undefined,
        direct_issue: true,
      };

      await borrowingService.directIssue(payload);
      toast.success(`Book "${selectedBook?.title || 'Selected Book'}" successfully issued to ${selectedUser?.username || 'member'}!`);
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      console.error('Direct issue failed:', err);
      toast.error(err.response?.data?.detail || 'Failed to issue book.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredBooks = books.filter((b) => {
    if (!searchBook) return true;
    const q = searchBook.toLowerCase();
    return b.title?.toLowerCase().includes(q) || b.author?.toLowerCase().includes(q) || b.isbn?.includes(q);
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

  return (
    <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 1050 }}>
      <div className="modal-dialog modal-lg modal-dialog-centered">
        <div className="modal-content shadow-lg border-0">
          <div className="modal-header bg-primary text-white">
            <h5 className="modal-title">
              <i className="bi bi-journal-arrow-up me-2"></i> Issue Book to Member (Physical Desk)
            </h5>
            <button type="button" className="btn-close btn-close-white" onClick={onClose} disabled={submitting}></button>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="modal-body p-4">
              {loadingData ? (
                <div className="text-center py-4">
                  <div className="spinner-border text-primary" role="status"></div>
                  <p className="mt-2 text-muted">Loading inventory and members list...</p>
                </div>
              ) : (
                <>
                  <div className="row g-3">
                    {/* Select Member */}
                    <div className="col-md-6">
                      <label className="form-label fw-bold">
                        1. Select Library Member <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control form-control-sm mb-2"
                        placeholder="Filter member by name, username or ID..."
                        value={searchUser}
                        onChange={(e) => setSearchUser(e.target.value)}
                      />
                      <select
                        className="form-select"
                        size={6}
                        value={selectedUserId}
                        onChange={(e) => setSelectedUserId(e.target.value)}
                        required
                      >
                        <option value="" disabled>-- Select borrower --</option>
                        {filteredUsers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.first_name || u.last_name ? `${u.first_name} ${u.last_name} (${u.username})` : u.username} — [{u.role.toUpperCase()}] {u.student_id ? `ID: ${u.student_id}` : ''}
                          </option>
                        ))}
                      </select>
                      {selectedUser && (
                        <div className="mt-2 p-2 bg-light rounded small">
                          <strong>Borrower:</strong> {selectedUser.first_name} {selectedUser.last_name} ({selectedUser.username})<br />
                          <strong>Role:</strong> <span className="badge bg-info text-dark">{selectedUser.role}</span> | <strong>Email:</strong> {selectedUser.email || 'N/A'}
                        </div>
                      )}
                    </div>

                    {/* Select Book */}
                    <div className="col-md-6">
                      <label className="form-label fw-bold">
                        2. Select Book <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control form-control-sm mb-2"
                        placeholder="Filter book by title, author, ISBN..."
                        value={searchBook}
                        onChange={(e) => setSearchBook(e.target.value)}
                      />
                      <select
                        className="form-select"
                        size={6}
                        value={selectedBookId}
                        onChange={(e) => setSelectedBookId(e.target.value)}
                        required
                      >
                        <option value="" disabled>-- Select book --</option>
                        {filteredBooks.map((b) => {
                          const avail = Number(b.available_copies ?? b.available_quantity ?? 0);
                          const isPublic = b.access_type === 'public';
                          return (
                            <option key={b.id} value={b.id} disabled={isPublic || avail <= 0}>
                              {b.title} — {b.author} ({isPublic ? 'PUBLIC - READ ONLY' : (avail > 0 ? `${avail} avail` : 'OUT OF STOCK')})
                            </option>
                          );
                        })}
                      </select>
                      {selectedBook && (
                        <div className="mt-2 p-2 bg-light rounded small">
                          <strong>Selected:</strong> {selectedBook.title} by {selectedBook.author}<br />
                          <strong>Stock:</strong> {selectedBook.available_copies ?? selectedBook.available_quantity} available of {selectedBook.total_copies ?? selectedBook.quantity} total
                        </div>
                      )}
                    </div>
                  </div>

                  <hr className="my-3" />

                  {/* Loan Duration / Due Date */}
                  <div className="row g-3">
                    <div className="col-md-6">
                      <label className="form-label fw-bold">Loan Duration</label>
                      <div className="d-flex gap-2">
                        {['7', '14', '30', '60'].map((days) => (
                          <button
                            type="button"
                            key={days}
                            className={`btn btn-sm ${dueDays === days && !customDueDate ? 'btn-primary' : 'btn-outline-secondary'}`}
                            onClick={() => {
                              setDueDays(days);
                              setCustomDueDate('');
                            }}
                          >
                            {days} Days
                          </button>
                        ))}
                      </div>
                      <small className="text-muted d-block mt-1">
                        Default: 14 days for students, 30 days for academic staff.
                      </small>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label fw-bold">Or Set Specific Due Date</label>
                      <input
                        type="date"
                        className="form-control"
                        min={new Date().toISOString().split('T')[0]}
                        value={customDueDate}
                        onChange={(e) => setCustomDueDate(e.target.value)}
                      />
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="modal-footer bg-light">
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting || loadingData || !selectedBookId || !selectedUserId}
              >
                {submitting ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-2"></span>
                    Issuing...
                  </>
                ) : (
                  <>
                    <i className="bi bi-check2-circle me-1"></i> Confirm & Issue Book
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
