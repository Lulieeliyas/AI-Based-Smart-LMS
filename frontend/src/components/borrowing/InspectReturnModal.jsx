import React, { useState } from 'react';
import { toast } from 'react-toastify';
import borrowingService from '../../services/borrowingService';

export default function InspectReturnModal({ record, onClose, onSuccess }) {
  const [damageStatus, setDamageStatus] = useState(record.damage_status || 'none');
  const [damageNotes, setDamageNotes] = useState(record.damage_notes || '');
  const [damageFine, setDamageFine] = useState(record.damage_fine ? String(record.damage_fine) : '0');
  const [paymentReference, setPaymentReference] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const bookTitle = record.book?.title || record.book_details?.title || 'Book';
  const memberName = record.username || record.user_details?.username || record.student_name || 'Member';
  const isAlreadyReturned = record.status === 'returned';

  // Calculate overdue days
  const today = new Date();
  const dueDate = record.due_date ? new Date(record.due_date) : null;
  const overdueDays = !isAlreadyReturned && dueDate && today > dueDate ? Math.ceil((today - dueDate) / (1000 * 60 * 60 * 24)) : 0;
  const overdueFineEst = overdueDays * 5; // ETB 5 / day default

  const totalCalculatedFine = Number(overdueFineEst) + Number(damageFine || 0);

  const handleInspect = async (andFinalize = false) => {
    if (isAlreadyReturned) {
      toast.info('This record has already been returned.');
      onClose();
      return;
    }

    setSubmitting(true);
    try {
      // 1. Save inspection
      await borrowingService.inspectReturn(record.id, {
        damage_status: damageStatus,
        damage_notes: damageNotes,
        damage_fine: damageFine,
      });

      // 2. If fine is 0 and andFinalize is true, complete immediately
      if (andFinalize && totalCalculatedFine === 0) {
        await borrowingService.finalizeReturn(record.id);
        toast.success(`Book "${bookTitle}" return finalized and inventory updated!`);
      } else if (andFinalize && totalCalculatedFine > 0 && paymentReference) {
        // Record payment & finalize
        await borrowingService.verifyFinePayment(record.id, paymentReference);
        await borrowingService.finalizeReturn(record.id);
        toast.success(`Payment verified and book "${bookTitle}" return finalized!`);
      } else {
        toast.success('Inspection recorded successfully.');
      }

      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      console.error('Inspection failed:', err);
      const detail = err.response?.data?.detail || err.response?.data?.message || err.response?.data?.error || err.message;
      toast.error(detail || 'Failed to complete inspection.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 1050 }}>
      <div className="modal-dialog modal-dialog-centered">
        <div className="modal-content shadow-lg border-0">
          <div className="modal-header bg-success text-white">
            <h5 className="modal-title">
              <i className="bi bi-clipboard-check me-2"></i> Inspect Physical Return
            </h5>
            <button type="button" className="btn-close btn-close-white" onClick={onClose} disabled={submitting}></button>
          </div>

          <div className="modal-body p-4">
            {isAlreadyReturned && (
              <div className="alert alert-info">
                <i className="bi bi-check-circle-fill me-2"></i>
                This book return has already been completed and inventory was restored.
              </div>
            )}

            <div className="card bg-light border-0 mb-3 p-3">
              <div className="d-flex justify-content-between align-items-start">
                <div>
                  <h6 className="mb-1 text-primary fw-bold">{bookTitle}</h6>
                  <small className="text-muted">Borrower: {memberName} | Record #{record.id}</small>
                </div>
                {isAlreadyReturned ? (
                  <span className="badge bg-secondary">Already Returned</span>
                ) : overdueDays > 0 ? (
                  <span className="badge bg-danger">{overdueDays} Days Overdue</span>
                ) : (
                  <span className="badge bg-success">On Schedule</span>
                )}
              </div>
              <div className="mt-2 small">
                <strong>Due Date:</strong> {dueDate ? dueDate.toLocaleDateString() : 'N/A'}<br />
                {overdueDays > 0 && <span><strong>Overdue Fine:</strong> ETB {overdueFineEst.toFixed(2)}<br /></span>}
              </div>
            </div>

            <div className="mb-3">
              <label className="form-label fw-bold">1. Physical Book Condition</label>
              <select
                className="form-select"
                value={damageStatus}
                onChange={(e) => setDamageStatus(e.target.value)}
              >
                <option value="none">✓ Good Condition (No Damage)</option>
                <option value="minor">Minor Damage (scuffed cover, folded corner)</option>
                <option value="moderate">Moderate Damage (torn page, writing/stain)</option>
                <option value="severe">Severe Damage (broken binding, water damage)</option>
                <option value="lost">Lost Book (Unreturned)</option>
              </select>
            </div>

            <div className="mb-3">
              <label className="form-label fw-bold">2. Inspection Notes</label>
              <textarea
                className="form-control"
                rows="2"
                placeholder="Details of physical inspection (e.g. spine intact, barcode checked)..."
                value={damageNotes}
                onChange={(e) => setDamageNotes(e.target.value)}
              />
            </div>

            <div className="mb-3">
              <label className="form-label fw-bold">3. Damage Fine (ETB)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                className="form-control"
                value={damageFine}
                onChange={(e) => setDamageFine(e.target.value)}
              />
            </div>

            <div className="p-3 bg-light rounded d-flex justify-content-between align-items-center mb-3">
              <span>Total Assessed Fine:</span>
              <strong className={`fs-5 ${totalCalculatedFine > 0 ? 'text-danger' : 'text-success'}`}>
                ETB {totalCalculatedFine.toFixed(2)}
              </strong>
            </div>

            {totalCalculatedFine > 0 && (
              <div className="mb-3">
                <label className="form-label fw-bold">
                  Payment Reference <small className="text-muted">(Optional - if paid at counter)</small>
                </label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Receipt # or bank transfer reference..."
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                />
                <small className="text-muted">Enter reference to verify payment and finalize in one step.</small>
              </div>
            )}
          </div>

          <div className="modal-footer bg-light">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-outline-primary"
              onClick={() => handleInspect(false)}
              disabled={submitting || isAlreadyReturned}
            >
              Save Inspection Only
            </button>
            <button
              type="button"
              className="btn btn-success"
              onClick={() => handleInspect(true)}
              disabled={submitting || isAlreadyReturned}
            >
              {submitting ? (
                <>
                  <span className="spinner-border spinner-border-sm me-2"></span>
                  Processing...
                </>
              ) : totalCalculatedFine === 0 || paymentReference ? (
                <>
                  <i className="bi bi-check-all me-1"></i> Finalize Return Now
                </>
              ) : (
                <>
                  <i className="bi bi-arrow-right-circle me-1"></i> Save & Await Payment
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
