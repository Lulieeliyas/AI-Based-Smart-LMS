// src/components/reports/Reports.jsx
import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import borrowingService from '../../services/borrowingService';
import bookService from '../../services/bookService';
import userService from '../../services/userService';
import reportService from '../../services/reportService';
import { useAuth } from '../../context/AuthContext';

const SUBMITTER_ROLES = ['student', 'academic_staff', 'digital_officer'];

const STATUS_LABELS = {
  submitted: 'Submitted',
  under_review: 'Under Review',
  reviewed: 'Reviewed',
  forwarded: 'Forwarded to Admin',
  received: 'Received by Admin',
};

const CATEGORY_LABELS = {
  general: 'General Report',
  borrowing: 'Borrowing Issue',
  book: 'Book or Inventory Issue',
  digital_resource: 'Digital Resource Issue',
  technical: 'Technical Issue',
  other: 'Other',
};

const COLORS = ['#3975c6', '#26966a', '#d6535d', '#c98532', '#8064bd'];

const getList = (response) => {
  const data = response?.data;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
};

const getErrorMessage = (error) =>
  error?.response?.data?.detail ||
  Object.values(error?.response?.data || {}).flat().join(' ') ||
  'Something went wrong. Please try again.';

const Reports = () => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const highlightedSubmissionId = searchParams.get('submission_id') || '';
  const role = user?.role;

  const isSubmitter = SUBMITTER_ROLES.includes(role);
  const isLibrarian = role === 'librarian';
  const isAdmin = role === 'admin';
  const isStaff = isLibrarian || isAdmin;

  const [submissions, setSubmissions] = useState([]);
  const [workflowLoading, setWorkflowLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    title: '',
    category: 'general',
    description: '',
    attachment: null,
  });

  const [reviewNotes, setReviewNotes] = useState({});
  const [adminNotes, setAdminNotes] = useState({});
  const [exportFormats, setExportFormats] = useState({});

  const [loading, setLoading] = useState(true);
  const [borrowStats, setBorrowStats] = useState(null);
  const [userStats, setUserStats] = useState(null);
  const [topBooks, setTopBooks] = useState([]);
  const [overdueList, setOverdueList] = useState([]);
  const [activeBorrowings, setActiveBorrowings] = useState([]);
  const [usersList, setUsersList] = useState([]);

  const fetchSubmissions = useCallback(async () => {
    setWorkflowLoading(true);
    try {
      const response = await reportService.listSubmissions();
      setSubmissions(getList(response));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setWorkflowLoading(false);
    }
  }, []);

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    const [bs, us, books, overdue, active, users] = await Promise.allSettled([
      borrowingService.getBorrowingStatistics(),
      userService.getUserStatistics(),
      bookService.getBooks({ ordering: '-borrow_count', page: 1 }),
      borrowingService.getOverdueBorrowings(),
      borrowingService.getActiveBorrowings(),
      userService.getUsers(),
    ]);

    if (bs.status === 'fulfilled') setBorrowStats(bs.value.data);
    if (us.status === 'fulfilled') setUserStats(us.value.data);
    if (books.status === 'fulfilled') {
      setTopBooks(getList(books.value).slice(0, 10));
    }
    if (overdue.status === 'fulfilled') {
      setOverdueList(getList(overdue.value));
    }
    if (active.status === 'fulfilled') {
      setActiveBorrowings(getList(active.value).slice(0, 10));
    }
    if (users.status === 'fulfilled') {
      setUsersList(getList(users.value));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (user) {
      fetchSubmissions();
      if (isStaff) {
        fetchAnalytics();
      } else {
        setLoading(false);
      }
    }
  }, [user, isStaff, fetchSubmissions, fetchAnalytics]);

  const handleFormChange = (event) => {
    const { name, value, files } = event.target;
    setForm((previous) => ({
      ...previous,
      [name]: name === 'attachment' ? files?.[0] || null : value,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!form.title.trim() || !form.description.trim()) {
      toast.error('Please provide a report title and description.');
      return;
    }

    setSaving(true);
    try {
      const payload = new FormData();
      payload.append('title', form.title.trim());
      payload.append('category', form.category);
      payload.append('description', form.description.trim());
      if (form.attachment) {
        payload.append('attachment', form.attachment);
      }

      await reportService.createSubmission(payload);
      toast.success('Your report was submitted to the librarian.');

      setForm({
        title: '',
        category: 'general',
        description: '',
        attachment: null,
      });
      event.target.reset();
      await fetchSubmissions();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleReview = async (submission) => {
    setSaving(true);
    try {
      await reportService.reviewSubmission(submission.id, {
        status: 'reviewed',
        librarian_notes: reviewNotes[submission.id] ?? submission.librarian_notes ?? '',
      });
      toast.success('Report reviewed successfully.');
      await fetchSubmissions();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async (submission) => {
    setSaving(true);
    try {
      const format = exportFormats[submission.id] || 'pdf';
      await reportService.exportSubmission(submission.id, format);
      toast.success(`Report exported as ${format.toUpperCase()}.`);
      await fetchSubmissions();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleForward = async (submission) => {
    if (!window.confirm(`Forward "${submission.title}" to the administrator?`)) {
      return;
    }

    setSaving(true);
    try {
      await reportService.forwardSubmission(submission.id);
      toast.success('Report forwarded to the administrator.');
      await fetchSubmissions();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleReceive = async (submission) => {
    setSaving(true);
    try {
      await reportService.receiveSubmission(submission.id, {
        admin_notes: adminNotes[submission.id] ?? submission.admin_notes ?? '',
      });
      toast.success('Report marked as received.');
      await fetchSubmissions();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = async (submission, fileType) => {
    try {
      const response = await reportService.downloadSubmissionFile(
        submission.id,
        fileType
      );

      const blob = new Blob([response.data], {
        type: response.headers?.['content-type'] || 'application/octet-stream',
      });

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const extension =
        fileType === 'attachment'
          ? submission.attachment_url?.split('.').pop()?.split('?')[0]
          : submission.export_format || 'pdf';

      anchor.href = url;
      anchor.download = `${submission.title || 'report'}.${extension || 'pdf'}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const handleExportCSV = () => {
    if (!overdueList.length) {
      toast.info('No overdue data to export.');
      return;
    }

    const headers = [
      'Book',
      'Borrower',
      'Student/Staff ID',
      'Borrowed Date',
      'Due Date',
      'Days Overdue',
      'Fine',
    ];

    const rows = overdueList.map((item) => {
      const dueDate = new Date(item.due_date);
      const daysOverdue = Math.max(
        0,
        Math.floor((new Date() - dueDate) / (1000 * 60 * 60 * 24))
      );

      return [
        item.book_details?.title || item.book?.title || 'N/A',
        item.student_name || item.staff_name || item.user?.username || 'N/A',
        item.student_id || item.staff_id || '—',
        item.issue_date || item.borrow_date
          ? new Date(item.issue_date || item.borrow_date).toLocaleDateString()
          : '',
        dueDate.toLocaleDateString(),
        daysOverdue,
        item.fine_amount ?? item.fine ?? 0,
      ];
    });

    const csv = [headers, ...rows]
      .map((row) =>
        row
          .map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');

    anchor.href = url;
    anchor.download = `overdue-report-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();

    URL.revokeObjectURL(url);
    toast.success('Overdue report downloaded.');
  };

  const renderStatus = (status) => (
    <span
      className={`badge ${
        status === 'received'
          ? 'bg-success'
          : status === 'forwarded'
            ? 'bg-primary'
            : status === 'reviewed'
              ? 'bg-info text-dark'
              : status === 'under_review'
                ? 'bg-warning text-dark'
                : 'bg-secondary'
      }`}
    >
      {STATUS_LABELS[status] || status}
    </span>
  );

  const renderSubmissionDetails = (submission) => (
    <>
      <div className="mb-2">
        <strong>Category:</strong>{' '}
        {CATEGORY_LABELS[submission.category] || submission.category}
      </div>

      <div className="mb-2">
        <strong>Description:</strong>
        <p className="mb-1 text-break">{submission.description}</p>
      </div>

      <div className="small text-muted mb-2">
        Submitted by {submission.submitted_by_name || 'User'}
        {submission.submitted_by_role
          ? ` (${submission.submitted_by_role.replace('_', ' ')})`
          : ''}
        {' · '}
        {submission.submitted_at
          ? new Date(submission.submitted_at).toLocaleString()
          : ''}
      </div>

      {submission.attachment_url && (
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary mb-2"
          onClick={() => handleDownload(submission, 'attachment')}
        >
          <i className="bi bi-paperclip me-1" />
          Download Attachment
        </button>
      )}
    </>
  );

  const renderSubmitterSection = () => (
    <>
      <div className="card shadow-sm mb-4">
        <div className="card-header bg-primary text-white">
          <h5 className="mb-0">
            <i className="bi bi-send me-2" />
            Submit a Report to the Librarian
          </h5>
        </div>

        <div className="card-body">
          <form onSubmit={handleSubmit}>
            <div className="mb-3">
              <label className="form-label">Report Title</label>
              <input
                type="text"
                name="title"
                className="form-control"
                maxLength={200}
                value={form.title}
                onChange={handleFormChange}
                placeholder="Enter report title"
                required
              />
            </div>

            <div className="mb-3">
              <label className="form-label">Report Category</label>
              <select
                name="category"
                className="form-select"
                value={form.category}
                onChange={handleFormChange}
              >
                {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="mb-3">
              <label className="form-label">Description</label>
              <textarea
                name="description"
                className="form-control"
                rows="5"
                value={form.description}
                onChange={handleFormChange}
                placeholder="Explain your report or issue in detail..."
                required
              />
            </div>

            <div className="mb-3">
              <label className="form-label">
                Attachment <span className="text-muted">(Optional, max 10 MB)</span>
              </label>
              <input
                type="file"
                name="attachment"
                className="form-control"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.jpg,.jpeg,.png"
                onChange={handleFormChange}
              />
            </div>

            <button className="btn btn-primary" type="submit" disabled={saving}>
              {saving ? 'Submitting...' : 'Submit Report'}
            </button>
          </form>
        </div>
      </div>

      <h5 className="mb-3">My Submitted Reports</h5>

      {workflowLoading ? (
        <div className="text-center py-4">
          <div className="spinner-border text-primary" />
        </div>
      ) : submissions.length === 0 ? (
        <div className="alert alert-info">You have not submitted any reports yet.</div>
      ) : (
        <div className="row g-3">
          {submissions.map((submission) => (
            <div className="col-12" key={submission.id}>
              <div
                className={`card shadow-sm ${
                  highlightedSubmissionId && String(submission.id) === String(highlightedSubmissionId)
                    ? 'border-primary border-2'
                    : ''
                }`}
              >
                <div className="card-body">
                  <div className="d-flex justify-content-between align-items-start flex-wrap gap-2">
                    <h5>{submission.title}</h5>
                    {renderStatus(submission.status)}
                  </div>

                  {renderSubmissionDetails(submission)}

                  {submission.librarian_notes && (
                    <div className="alert alert-light border mb-0">
                      <strong>Librarian Feedback</strong>
                      <p className="mb-0">{submission.librarian_notes}</p>
                    </div>
                  )}

                  {submission.admin_notes && (
                    <div className="alert alert-info mt-2 mb-0">
                      <strong>Administrator Notes</strong>
                      <p className="mb-0">{submission.admin_notes}</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );

  const renderLibrarianSection = () => {
    const incoming = submissions.filter(
      (item) => ['submitted', 'under_review', 'reviewed'].includes(item.status)
    );

    const forwarded = submissions.filter(
      (item) => ['forwarded', 'received'].includes(item.status)
    );

    return (
      <>
        <div className="card shadow-sm mb-4">
          <div className="card-header bg-primary text-white">
            <h5 className="mb-0">Incoming Reports</h5>
          </div>

          <div className="card-body">
            {workflowLoading ? (
              <div className="text-center py-4">
                <div className="spinner-border text-primary" />
              </div>
            ) : incoming.length === 0 ? (
              <div className="alert alert-info mb-0">No incoming reports.</div>
            ) : (
              <div className="row g-3">
                {incoming.map((submission) => (
                  <div className="col-12" key={submission.id}>
                    <div className="card border">
                      <div className="card-body">
                        <div className="d-flex justify-content-between flex-wrap gap-2">
                          <h5>{submission.title}</h5>
                          {renderStatus(submission.status)}
                        </div>

                        {renderSubmissionDetails(submission)}

                        <div className="mb-3">
                          <label className="form-label">Librarian Review Notes</label>
                          <textarea
                            className="form-control"
                            rows="3"
                            value={
                              reviewNotes[submission.id] ??
                              submission.librarian_notes ??
                              ''
                            }
                            onChange={(event) =>
                              setReviewNotes((previous) => ({
                                ...previous,
                                [submission.id]: event.target.value,
                              }))
                            }
                            placeholder="Write your review or feedback..."
                          />
                        </div>

                        <div className="d-flex flex-wrap gap-2 align-items-center">
                          <button
                            type="button"
                            className="btn btn-success"
                            disabled={saving || submission.status === 'reviewed'}
                            onClick={() => handleReview(submission)}
                          >
                            <i className="bi bi-check-circle me-1" />
                            Mark Reviewed
                          </button>

                          <select
                            className="form-select"
                            style={{ width: 'auto' }}
                            value={exportFormats[submission.id] || 'pdf'}
                            onChange={(event) =>
                              setExportFormats((previous) => ({
                                ...previous,
                                [submission.id]: event.target.value,
                              }))
                            }
                          >
                            <option value="pdf">PDF</option>
                            <option value="csv">CSV</option>
                          </select>

                          <button
                            type="button"
                            className="btn btn-outline-primary"
                            disabled={saving || submission.status !== 'reviewed'}
                            onClick={() => handleExport(submission)}
                          >
                            <i className="bi bi-download me-1" />
                            Export
                          </button>

                          {submission.exported_file_url && (
                            <button
                              type="button"
                              className="btn btn-outline-secondary"
                              onClick={() => handleDownload(submission, 'export')}
                            >
                              Download Export
                            </button>
                          )}

                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={
                              saving ||
                              submission.status !== 'reviewed' ||
                              !submission.exported_file_url
                            }
                            onClick={() => handleForward(submission)}
                          >
                            <i className="bi bi-send me-1" />
                            Forward to Admin
                          </button>
                        </div>

                        {submission.status !== 'reviewed' && (
                          <small className="text-muted d-block mt-2">
                            Review this report before exporting and forwarding it.
                          </small>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="card shadow-sm mb-4">
          <div className="card-header">
            <h5 className="mb-0">Reports Forwarded to Admin</h5>
          </div>
          <div className="card-body">
            {forwarded.length === 0 ? (
              <p className="text-muted mb-0">No forwarded reports yet.</p>
            ) : (
              forwarded.map((submission) => (
                <div key={submission.id} className="border-bottom py-3">
                  <div className="d-flex justify-content-between flex-wrap gap-2">
                    <strong>{submission.title}</strong>
                    {renderStatus(submission.status)}
                  </div>
                  <small className="text-muted">
                    Forwarded: {submission.forwarded_at
                      ? new Date(submission.forwarded_at).toLocaleString()
                      : '—'}
                  </small>
                </div>
              ))
            )}
          </div>
        </div>
      </>
    );
  };

  const renderAdminSection = () => (
    <div className="card shadow-sm mb-4">
      <div className="card-header bg-dark text-white">
        <h5 className="mb-0">Reports Received from Librarians</h5>
      </div>

      <div className="card-body">
        {workflowLoading ? (
          <div className="text-center py-4">
            <div className="spinner-border text-primary" />
          </div>
        ) : submissions.length === 0 ? (
          <div className="alert alert-info mb-0">
            No reports have been forwarded to you.
          </div>
        ) : (
          <div className="row g-3">
            {submissions.map((submission) => (
              <div className="col-12" key={submission.id}>
                <div
                  className={`card border ${
                    highlightedSubmissionId && String(submission.id) === String(highlightedSubmissionId)
                      ? 'border-primary border-2'
                      : ''
                  }`}
                >
                  <div className="card-body">
                    <div className="d-flex justify-content-between flex-wrap gap-2">
                      <h5>{submission.title}</h5>
                      {renderStatus(submission.status)}
                    </div>

                    {renderSubmissionDetails(submission)}

                    <p className="small text-muted">
                      Forwarded by: {submission.forwarded_by_name || 'Librarian'}
                      {' · '}
                      {submission.forwarded_at
                        ? new Date(submission.forwarded_at).toLocaleString()
                        : ''}
                    </p>

                    {submission.exported_file_url && (
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm me-2"
                        onClick={() => handleDownload(submission, 'export')}
                      >
                        <i className="bi bi-download me-1" />
                        Download Exported Report
                      </button>
                    )}

                    <div className="mt-3">
                      <label className="form-label">Administrator Notes</label>
                      <textarea
                        className="form-control mb-2"
                        rows="2"
                        value={
                          adminNotes[submission.id] ??
                          submission.admin_notes ??
                          ''
                        }
                        onChange={(event) =>
                          setAdminNotes((previous) => ({
                            ...previous,
                            [submission.id]: event.target.value,
                          }))
                        }
                        placeholder="Optional administrator notes..."
                      />

                      <button
                        type="button"
                        className="btn btn-success"
                        disabled={saving || submission.status === 'received'}
                        onClick={() => handleReceive(submission)}
                      >
                        <i className="bi bi-check-circle me-1" />
                        Mark as Received
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const renderAnalytics = () => {
    if (loading) {
      return (
        <div className="text-center mt-5 py-5">
          <div className="spinner-border text-primary" style={{ width: '3rem', height: '3rem' }} role="status" />
          <p className="mt-3 text-muted fw-bold">Generating Analytics...</p>
        </div>
      );
    }

    const pieData = borrowStats ? [
      { name: 'Active', value: borrowStats.active_borrowings || 0 },
      { name: 'Returned', value: borrowStats.returned_borrowings || 0 },
      { name: 'Overdue', value: borrowStats.overdue_borrowings || 0 },
    ] : [];

    const barData = topBooks.map((b) => ({
      name: (b.title || '').length > 15 ? `${b.title.substring(0, 15)}...` : (b.title || 'Book'),
      borrows: b.borrow_count || 0,
    }));

    const userRoleData = userStats?.roles_distribution
      ? Object.keys(userStats.roles_distribution).map((userRole) => ({
          name: userRole.replace('_', ' ').toUpperCase(),
          users: userStats.roles_distribution[userRole],
        }))
      : [];

    return (
      <>
        <div className="d-flex justify-content-between align-items-center mb-4 flex-wrap gap-3 bg-white p-4 shadow-sm rounded-4">
          <div>
            <h2 className="mb-1 fw-bold text-dark">
              <i className="bi bi-graph-up-arrow me-2 text-primary" />
              Reports & Analytics
            </h2>
            <p className="text-muted mb-0">
              Comprehensive overview of library usage, users, and inventory.
            </p>
          </div>
          <button className="btn btn-primary px-4 py-2 rounded-3 shadow-sm" onClick={handleExportCSV}>
            <i className="bi bi-download me-2" /> Export Overdue CSV
          </button>
        </div>

        {/* TOP SUMMARY CARDS */}
        <div className="row g-4 mb-4">
          <div className="col-md-3 col-sm-6">
            <div className="card border-0 shadow-sm rounded-4 h-100 bg-primary text-white p-3 position-relative overflow-hidden">
              <i className="bi bi-book position-absolute" style={{ right: '-10px', bottom: '-20px', fontSize: '6rem', opacity: 0.1 }} />
              <small className="text-white-50 fw-bold text-uppercase">Active Borrowings</small>
              <h1 className="fw-bold mb-0 mt-2">{borrowStats?.active_borrowings ?? 0}</h1>
              <small className="mt-2"><i className="bi bi-arrow-up-right me-1" />Currently Issued</small>
            </div>
          </div>
          <div className="col-md-3 col-sm-6">
            <div className="card border-0 shadow-sm rounded-4 h-100 bg-success text-white p-3 position-relative overflow-hidden">
              <i className="bi bi-people position-absolute" style={{ right: '-10px', bottom: '-20px', fontSize: '6rem', opacity: 0.1 }} />
              <small className="text-white-50 fw-bold text-uppercase">Registered Users</small>
              <h1 className="fw-bold mb-0 mt-2">{userStats?.total_users ?? 0}</h1>
              <small className="mt-2"><i className="bi bi-person-check me-1" />Active Accounts</small>
            </div>
          </div>
          <div className="col-md-3 col-sm-6">
            <div className="card border-0 shadow-sm rounded-4 h-100 bg-warning text-dark p-3 position-relative overflow-hidden">
              <i className="bi bi-arrow-left-right position-absolute" style={{ right: '-10px', bottom: '-20px', fontSize: '6rem', opacity: 0.1 }} />
              <small className="text-dark-50 fw-bold text-uppercase">Total Borrowings</small>
              <h1 className="fw-bold mb-0 mt-2">{borrowStats?.total_borrowings ?? 0}</h1>
              <small className="mt-2"><i className="bi bi-journal-check me-1" />All Time</small>
            </div>
          </div>
          <div className="col-md-3 col-sm-6">
            <div className="card border-0 shadow-sm rounded-4 h-100 bg-danger text-white p-3 position-relative overflow-hidden">
              <i className="bi bi-exclamation-triangle position-absolute" style={{ right: '-10px', bottom: '-20px', fontSize: '6rem', opacity: 0.1 }} />
              <small className="text-white-50 fw-bold text-uppercase">Overdue Books</small>
              <h1 className="fw-bold mb-0 mt-2">{borrowStats?.overdue_borrowings ?? 0}</h1>
              <small className="mt-2"><i className="bi bi-clock-history me-1" />Requires Attention</small>
            </div>
          </div>
        </div>

        {/* VISUAL CHARTS ROW 1 */}
        <div className="row g-4 mb-4">
          <div className="col-lg-6">
            <div className="card shadow-sm border-0 rounded-4 h-100">
              <div className="card-header bg-white border-0 pt-4 pb-0">
                <h5 className="fw-bold mb-0">Borrowing Status Distribution</h5>
              </div>
              <div className="card-body" style={{ height: 320 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={60} outerRadius={100} paddingAngle={5} label>
                      {pieData.map((entry, index) => (
                        <Cell key={`cell-${entry.name}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: '10px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }} />
                    <Legend verticalAlign="bottom" height={36} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="col-lg-6">
            <div className="card shadow-sm border-0 rounded-4 h-100">
              <div className="card-header bg-white border-0 pt-4 pb-0">
                <h5 className="fw-bold mb-0">Top 10 Most Borrowed Books</h5>
              </div>
              <div className="card-body" style={{ height: 320 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barData} layout="vertical" margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                    <XAxis type="number" />
                    <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 12 }} />
                    <Tooltip cursor={{ fill: 'rgba(0,0,0,0.05)' }} contentStyle={{ borderRadius: '10px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }} />
                    <Bar dataKey="borrows" fill="#3975c6" radius={[0, 4, 4, 0]} barSize={20} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>

        {/* VISUAL CHARTS ROW 2 */}
        <div className="row g-4 mb-4">
          <div className="col-lg-12">
            <div className="card shadow-sm border-0 rounded-4">
              <div className="card-header bg-white border-0 pt-4 pb-0">
                <h5 className="fw-bold mb-0">User Distribution by Role</h5>
              </div>
              <div className="card-body" style={{ height: 300 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={userRoleData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorUsers" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#26966a" stopOpacity={0.8} />
                        <stop offset="95%" stopColor="#26966a" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="name" />
                    <YAxis />
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <Tooltip contentStyle={{ borderRadius: '10px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }} />
                    <Area type="monotone" dataKey="users" stroke="#26966a" fillOpacity={1} fill="url(#colorUsers)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>

        {/* DATA TABLES */}
        <div className="row g-4">
          <div className="col-lg-12 mb-4">
            <div className="card shadow-sm border-0 rounded-4 h-100">
              <div className="card-header bg-white border-0 pt-4 pb-2 d-flex justify-content-between align-items-center">
                <h5 className="fw-bold mb-0">
                  <i className="bi bi-people me-2 text-success" />
                  Registered Users Activity
                </h5>
                <span className="badge bg-success rounded-pill">{usersList.length} Users</span>
              </div>
              <div className="table-responsive">
                <table className="table table-hover mb-0 align-middle">
                  <thead className="table-light">
                    <tr>
                      <th>User</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Department</th>
                      <th className="text-center">Total Borrowings</th>
                      <th className="text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usersList.length === 0 ? (
                      <tr><td colSpan="6" className="text-center text-muted py-4">No users found</td></tr>
                    ) : (
                      usersList.map((u) => (
                        <tr key={u.id}>
                          <td>
                            <div className="d-flex align-items-center gap-2">
                              <div className="bg-primary text-white rounded-circle d-flex align-items-center justify-content-center fw-bold" style={{ width: 35, height: 35 }}>
                                {(u.first_name?.[0] || u.username?.[0] || 'U').toUpperCase()}
                              </div>
                              <div>
                                <div className="fw-bold">{u.first_name} {u.last_name}</div>
                                <small className="text-muted">@{u.username}</small>
                              </div>
                            </div>
                          </td>
                          <td>{u.email}</td>
                          <td>
                            <span className="badge bg-secondary text-capitalize">
                              {u.role?.replace('_', ' ')}
                            </span>
                          </td>
                          <td>{u.department || 'N/A'}</td>
                          <td className="text-center fw-bold text-primary">{u.borrowings_count ?? 0}</td>
                          <td className="text-center">
                            {u.is_active ? (
                              <span className="badge bg-success-subtle text-success border border-success">Active</span>
                            ) : (
                              <span className="badge bg-danger-subtle text-danger border border-danger">Inactive</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="col-lg-6">
            <div className="card shadow-sm border-0 rounded-4 h-100">
              <div className="card-header bg-white border-0 pt-4 pb-2 d-flex justify-content-between align-items-center">
                <h5 className="fw-bold mb-0">Recent Active Borrowings</h5>
                <span className="badge bg-primary rounded-pill">{activeBorrowings.length}</span>
              </div>
              <div className="table-responsive">
                <table className="table table-hover mb-0">
                  <thead className="table-light">
                    <tr>
                      <th>Book</th>
                      <th>Borrower</th>
                      <th>Due Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeBorrowings.length === 0 ? (
                      <tr><td colSpan="3" className="text-center text-muted py-4">No active borrowings</td></tr>
                    ) : (
                      activeBorrowings.map((b) => (
                        <tr key={b.id}>
                          <td className="fw-medium">{b.book_details?.title || b.book?.title}</td>
                          <td>{b.student_name || b.staff_name || b.user?.username}</td>
                          <td><span className="badge bg-light text-dark border">{new Date(b.due_date).toLocaleDateString()}</span></td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="col-lg-6">
            <div className="card shadow-sm border-0 rounded-4 h-100">
              <div className="card-header bg-white border-0 pt-4 pb-2 d-flex justify-content-between align-items-center">
                <h5 className="fw-bold mb-0 text-danger">Overdue Books List</h5>
                <span className="badge bg-danger rounded-pill">{overdueList.length}</span>
              </div>
              <div className="table-responsive">
                <table className="table table-hover mb-0">
                  <thead className="table-light">
                    <tr>
                      <th>Book</th>
                      <th>Borrower</th>
                      <th>Fine</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overdueList.length === 0 ? (
                      <tr><td colSpan="3" className="text-center text-muted py-4">No overdue books</td></tr>
                    ) : (
                      overdueList.map((item) => (
                        <tr key={item.id}>
                          <td className="fw-medium">{item.book_details?.title || item.book?.title}</td>
                          <td>{item.student_name || item.staff_name || item.user?.username}</td>
                          <td className="text-danger fw-bold">ETB {item.fine_amount ?? item.fine ?? 0}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </>
    );
  };

  if (!user) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-primary" />
      </div>
    );
  }

  return (
    <div className="container-fluid py-3">
      {isSubmitter && (
        <>
          <div className="mb-4">
            <h2>Reports</h2>
            <p className="text-muted">
              Submit a report to the librarian and follow its progress.
            </p>
          </div>
          {renderSubmitterSection()}
        </>
      )}

      {isLibrarian && (
        <>
          <div className="mb-4">
            <h2>Reports</h2>
            <p className="text-muted">
              Review incoming reports, export them and forward them to the administrator.
            </p>
          </div>
          {renderLibrarianSection()}
          <hr className="my-4" />
          {renderAnalytics()}
        </>
      )}

      {isAdmin && (
        <>
          <div className="mb-4">
            <h2>Reports</h2>
            <p className="text-muted">
              Review reports forwarded by librarians and record receipt.
            </p>
          </div>
          {renderAdminSection()}
          <hr className="my-4" />
          {renderAnalytics()}
        </>
      )}
    </div>
  );
};

export default Reports;
