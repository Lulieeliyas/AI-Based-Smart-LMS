import React, { useState } from 'react';
import borrowingService from '../../services/borrowingService';

const ReturnBookModal = ({ borrowing, onClose, onSuccess }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const bookTitle =
    borrowing?.book?.title ||
    borrowing?.book_details?.title ||
    'this book';

  const submitReturnRequest = async () => {
    setLoading(true);
    setError('');

    try {
      await borrowingService.returnBook(borrowing.id);
      onSuccess();
    } catch (err) {
      console.error('Return request failed:', err);
      setError(
        err.response?.data?.detail ||
        err.response?.data?.error ||
        'Unable to submit your return request. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="modal show d-block"
      tabIndex="-1"
      role="dialog"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
    >
      <div className="modal-dialog modal-dialog-centered">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">Request Book Return</h5>
            <button
              type="button"
              className="btn-close"
              onClick={onClose}
              disabled={loading}
              aria-label="Close"
            />
          </div>

          <div className="modal-body">
            <p>
              You are submitting a return request for:
            </p>

            <p className="fw-semibold">{bookTitle}</p>

            <div className="alert alert-info">
              After submitting this request, a librarian will inspect the
              book and confirm its condition. If a fine is required, it will
              appear in your Fine Management page for payment.
            </div>

            {error && (
              <div className="alert alert-danger" role="alert">
                {error}
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-outline-secondary"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>

            <button
              type="button"
              className="btn btn-primary"
              onClick={submitReturnRequest}
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className="spinner-border spinner-border-sm me-2" />
                  Submitting...
                </>
              ) : (
                'Submit Return Request'
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReturnBookModal;
