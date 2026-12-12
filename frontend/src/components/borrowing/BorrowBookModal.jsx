import React, { useState, useEffect } from 'react';
import { toast } from 'react-toastify';
import { useAuth } from '../../hooks/useAuth';
import borrowingService from '../../services/borrowingService';
import './BorrowRegistration.css';

const BorrowBookModal = ({ book, onClose, onSuccess }) => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);

  const [form, setForm] = useState({
    full_name: [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.username || '',
    id_number: user?.student_id || '',
    email: user?.email || '',
    phone: user?.phone || '',
  });
  const [selfiePhoto, setSelfiePhoto] = useState(null);
  const [idPhoto, setIdPhoto] = useState(null);
  const [selfiePreview, setSelfiePreview] = useState('');
  const [idPreview, setIdPreview] = useState('');

  useEffect(() => {
    if (!selfiePhoto) {
      setSelfiePreview('');
      return;
    }
    const url = URL.createObjectURL(selfiePhoto);
    setSelfiePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [selfiePhoto]);

  useEffect(() => {
    if (!idPhoto) {
      setIdPreview('');
      return;
    }
    const url = URL.createObjectURL(idPhoto);
    setIdPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [idPhoto]);

  if (!book) return null;

  const availableCopies = Number(book.available_copies ?? book.available_quantity ?? 0);
  const isAvailable = availableCopies > 0;
  const isReady = Boolean(
    form.full_name.trim() &&
      form.id_number.trim() &&
      form.email.trim() &&
      form.phone.trim() &&
      selfiePhoto &&
      idPhoto
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!book?.id) {
      toast.error('Book information is missing.');
      return;
    }
    if (!form.id_number.trim() || !form.email.trim() || !form.phone.trim()) {
      toast.error('ID number, email, and phone number are required.');
      return;
    }
    if (!selfiePhoto || !idPhoto) {
      toast.error('Please upload both your selfie photo and ID photo.');
      return;
    }

    const formData = new FormData();
    formData.append('book_id', String(book.id));
    formData.append('full_name', form.full_name.trim());
    formData.append('id_number', form.id_number.trim());
    formData.append('email', form.email.trim());
    formData.append('phone', form.phone.trim());
    formData.append('selfie_photo', selfiePhoto);
    formData.append('id_photo', idPhoto);

    setLoading(true);
    try {
      const response = await borrowingService.borrowBook(book.id, formData);
      const data = response?.data ?? response;

      if (data?.queued) {
        toast.info(
          data.detail || `Book is currently borrowed. You are #${data.position || 1} in the waitlist.`
        );
      } else {
        toast.success(`"${book.title}" borrowed successfully!`);
      }

      if (onSuccess) {
        onSuccess(data);
      } else if (onClose) {
        onClose();
      }
    } catch (error) {
      const data = error.response?.data;
      const message =
        data?.detail ||
        data?.error ||
        (typeof data === 'string' ? data : 'Failed to borrow book. Please check your details.');
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="borrow-reg-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="borrowBookTitle"
    >
      <div className="borrow-reg-dialog is-compact">
        <form onSubmit={handleSubmit} className="borrow-reg-shell">
          <div className="borrow-reg-header">
            <div className="borrow-reg-header-title">
              <div className="borrow-reg-header-icon">
                <i className="bi bi-book"></i>
              </div>
              <div>
                <h5 className="fw-bold mb-0" id="borrowBookTitle">
                  {isAvailable ? 'Online Book Borrow' : 'Join Waitlist (Auto-Borrow on Return)'}
                </h5>
                <small className="text-white-50">
                  Self-service identity verification • Single active book policy
                </small>
              </div>
            </div>
            <div className="d-flex align-items-center gap-2">
              <span className={`borrow-reg-status-pill ${isReady ? 'ready' : 'pending'}`}>
                <i className={`bi ${isReady ? 'bi-check-circle-fill' : 'bi-camera'}`}></i>
                {isReady ? 'Ready' : 'Verify Identity'}
              </span>
              <button
                type="button"
                className="btn-close btn-close-white ms-1"
                onClick={onClose}
                disabled={loading}
                aria-label="Close"
              />
            </div>
          </div>

          <div className="borrow-reg-body">
            <div className={`alert ${isAvailable ? 'alert-success' : 'alert-warning'} py-2 small mb-3 rounded-3`}>
              {isAvailable ? (
                <>
                  <strong>Available ({availableCopies} copies):</strong> Complete your identity verification below to borrow immediately — no librarian approval needed.
                </>
              ) : (
                <>
                  <strong>Currently Borrowed (0 available):</strong> Submit your details to join the waitlist. As soon as the current borrower returns this book, it will be issued to you automatically.
                </>
              )}
            </div>

            <div className="borrow-reg-card mb-3 d-flex align-items-center gap-3">
              <div className="borrow-reg-tile-icon sky" style={{ width: '46px', height: '46px', fontSize: '1.35rem' }}>
                <i className="bi bi-journal-bookmark-fill"></i>
              </div>
              <div>
                <div className="fw-bold text-dark">{book.title}</div>
                <div className="text-muted small">
                  {book.author || 'Unknown Author'} {book.isbn ? `• Code/ISBN: ${book.isbn}` : ''}
                </div>
              </div>
            </div>

            <div className="borrow-reg-card mb-3">
              <div className="borrow-reg-section-label">
                <span className="borrow-reg-step-num">1</span>
                Personal Identity Details
              </div>
              <div className="row g-3">
                <div className="col-md-6">
                  <label className="form-label fw-semibold small mb-1">Full Name</label>
                  <div className="borrow-reg-input-wrap">
                    <i className="bi bi-person"></i>
                    <input
                      type="text"
                      className="form-control"
                      value={form.full_name}
                      onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))}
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
                      placeholder="Student / Staff ID Number"
                      value={form.id_number}
                      onChange={(e) => setForm((p) => ({ ...p, id_number: e.target.value }))}
                      required
                    />
                  </div>
                </div>

                <div className="col-md-6">
                  <label className="form-label fw-semibold small mb-1">Email *</label>
                  <div className="borrow-reg-input-wrap">
                    <i className="bi bi-envelope"></i>
                    <input
                      type="email"
                      className="form-control"
                      value={form.email}
                      onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                      required
                    />
                  </div>
                </div>

                <div className="col-md-6">
                  <label className="form-label fw-semibold small mb-1">Phone Number *</label>
                  <div className="borrow-reg-input-wrap">
                    <i className="bi bi-telephone"></i>
                    <input
                      type="tel"
                      className="form-control"
                      placeholder="+251..."
                      value={form.phone}
                      onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                      required
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="borrow-reg-card">
              <div className="borrow-reg-section-label">
                <span className="borrow-reg-step-num">2</span>
                Selfie &amp; ID Card Verification Photos
              </div>
              <div className="row g-3">
                <div className="col-md-6">
                  <label className={`borrow-reg-upload-box ${selfiePhoto ? 'has-file' : ''}`}>
                    <input
                      type="file"
                      accept="image/*"
                      capture="user"
                      className="d-none"
                      onChange={(e) => setSelfiePhoto(e.target.files?.[0] || null)}
                    />
                    {selfiePreview ? (
                      <div>
                        <img
                          src={selfiePreview}
                          alt="Selfie preview"
                          className="rounded-circle border shadow-sm mb-2"
                          style={{ height: '84px', width: '84px', objectFit: 'cover' }}
                        />
                        <div className="small fw-semibold text-success">Selfie Uploaded • Click to change</div>
                      </div>
                    ) : (
                      <div>
                        <i className="bi bi-person-bounding-box fs-3 text-primary d-block mb-1"></i>
                        <div className="fw-semibold small text-dark">Upload / Capture Selfie *</div>
                        <div className="text-muted" style={{ fontSize: '0.75rem' }}>PNG or JPG photo</div>
                      </div>
                    )}
                  </label>
                </div>

                <div className="col-md-6">
                  <label className={`borrow-reg-upload-box ${idPhoto ? 'has-file' : ''}`}>
                    <input
                      type="file"
                      accept="image/*"
                      className="d-none"
                      onChange={(e) => setIdPhoto(e.target.files?.[0] || null)}
                    />
                    {idPreview ? (
                      <div>
                        <img
                          src={idPreview}
                          alt="ID preview"
                          className="rounded border shadow-sm mb-2"
                          style={{ height: '84px', width: '136px', objectFit: 'cover' }}
                        />
                        <div className="small fw-semibold text-success">ID Photo Uploaded • Click to change</div>
                      </div>
                    ) : (
                      <div>
                        <i className="bi bi-card-image fs-3 text-primary d-block mb-1"></i>
                        <div className="fw-semibold small text-dark">Upload ID Card Photo *</div>
                        <div className="text-muted" style={{ fontSize: '0.75rem' }}>Clear front photo of ID</div>
                      </div>
                    )}
                  </label>
                </div>
              </div>
            </div>
          </div>

          <div className="borrow-reg-footer">
            <div className="small text-muted">
              <i className="bi bi-shield-check text-success me-1"></i>
              One active borrowed book allowed at a time
            </div>
            <div className="d-flex gap-2">
              <button
                type="button"
                className="btn btn-light border px-3"
                onClick={onClose}
                disabled={loading}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`btn ${isAvailable ? 'btn-primary' : 'btn-warning text-dark'} fw-semibold px-4 shadow-sm`}
                disabled={loading}
              >
                {loading ? 'Submitting...' : isAvailable ? 'Borrow Book Now' : 'Join Waitlist'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default BorrowBookModal;
