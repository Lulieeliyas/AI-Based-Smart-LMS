import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import borrowingService from '../../services/borrowingService';

const FINE_PER_DAY = 5;

const ReturnBookModal = ({ borrowing, onClose, onSuccess }) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  const bookTitle =
    borrowing.book?.title ||
    borrowing.book_details?.title ||
    'Book';

  const { overdueDays, estimatedFine } = useMemo(() => {
    const existingFine = Number(borrowing.fine_amount ?? borrowing.fine ?? 0);
    if (!borrowing.due_date) {
      return { overdueDays: 0, estimatedFine: existingFine };
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(borrowing.due_date);
    due.setHours(0, 0, 0, 0);
    const diffDays = Math.max(Math.floor((today - due) / (1000 * 60 * 60 * 24)), 0);
    const calculated = diffDays * FINE_PER_DAY;
    return {
      overdueDays: diffDays,
      estimatedFine: Math.max(existingFine, calculated),
    };
  }, [borrowing]);

  const handleConfirmReturn = async () => {
    setLoading(true);
    try {
      const response = await borrowingService.returnBook(borrowing.id);
      const data = response?.data ?? response;

      if (data?.fine_required) {
        const fineAmount = Number(data.fine_amount || estimatedFine).toFixed(2);
        toast.info(
          `Fine of ETB ${fineAmount} calculated. Redirecting to payment & receipt upload...`
        );
        if (onClose) onClose();
        navigate(`/fines?fine_id=${data.fine_id || ''}`);
        return;
      }

      toast.success('Book returned successfully!');
      if (onSuccess) onSuccess();
      if (onClose) onClose();
    } catch (error) {
      toast.error(
        error.response?.data?.detail ||
          error.response?.data?.error ||
          'Failed to process book return.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="modal fade show d-block"
      style={{ backgroundColor: 'rgba(0,0,0,0.55)', zIndex: 1055 }}
    >
      <div className="modal-dialog modal-dialog-centered">
        <div className="modal-content border-0 shadow-lg">
          <div className="modal-header bg-primary text-white">
            <h5 className="modal-title">
              <i className="bi bi-arrow-return-left me-2" />
              Return Book: {bookTitle}
            </h5>
            <button
              type="button"
              className="btn-close btn-close-white"
              onClick={onClose}
              disabled={loading}
            />
          </div>

          <div className="modal-body p-4">
            <div className="card bg-light border-0 mb-3">
              <div className="card-body">
                <div className="d-flex justify-content-between mb-2">
                  <span className="text-muted">Due Date</span>
                  <strong>
                    {borrowing.due_date
                      ? new Date(borrowing.due_date).toLocaleDateString()
                      : 'N/A'}
                  </strong>
                </div>
                <div className="d-flex justify-content-between mb-2">
                  <span className="text-muted">Overdue Days</span>
                  <strong className={overdueDays > 0 ? 'text-danger' : 'text-success'}>
                    {overdueDays > 0 ? `${overdueDays} days` : 'On time (0 days)'}
                  </strong>
                </div>
                <div className="d-flex justify-content-between border-top pt-2 mt-2">
                  <span className="fw-semibold">Calculated Fine</span>
                  <strong className={estimatedFine > 0 ? 'text-danger fs-5' : 'text-success fs-5'}>
                    ETB {estimatedFine.toFixed(2)}
                  </strong>
                </div>
              </div>
            </div>

            {estimatedFine > 0 ? (
              <div className="alert alert-warning mb-0">
                <i className="bi bi-exclamation-triangle-fill me-2" />
                This book has an unpaid fine of <strong>ETB {estimatedFine.toFixed(2)}</strong>.
                Confirming will take you to the <strong>Payment Page</strong> to pay via Chapa or upload your payment receipt.
              </div>
            ) : (
              <div className="alert alert-success mb-0">
                <i className="bi bi-check-circle-fill me-2" />
                No fine applies. Click <strong>Confirm Return</strong> to submit your return.
              </div>
            )}
          </div>

          <div className="modal-footer border-0">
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
              className={`btn ${estimatedFine > 0 ? 'btn-warning' : 'btn-success'}`}
              onClick={handleConfirmReturn}
              disabled={loading}
            >
              {loading
                ? 'Processing...'
                : estimatedFine > 0
                  ? 'Proceed to Payment & Receipt'
                  : 'Confirm Return'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReturnBookModal;
