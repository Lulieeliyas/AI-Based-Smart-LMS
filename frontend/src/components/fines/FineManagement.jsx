import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useAuth } from '../../hooks/useAuth';
import fineService from '../../services/fineService';
import borrowingService from '../../services/borrowingService';
import userService from '../../services/userService';
import paymentMethodService from '../../services/paymentMethodService';
import './FineManagement.css';

const TABS = ['Fines', 'Fine Reports', 'Extensions', 'Payment History'];
const ADMIN_TABS = [...TABS, 'Payment Methods'];

const getList = (response) => {
  const data = response?.data ?? response;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
};

const formatMoney = (amount) => `ETB ${Number(amount || 0).toFixed(2)}`;
const formatDate = (date) => (date ? new Date(date).toLocaleDateString() : '—');

const getStatusClass = (status) => {
  const value = String(status || '').toLowerCase();
  if (['paid', 'approved', 'verified', 'returned'].includes(value)) return 'success';
  if (['rejected', 'cancelled', 'failed'].includes(value)) return 'danger';
  if (['pending', 'overdue', 'partially_paid'].includes(value)) return 'warning';
  return 'neutral';
};

const Status = ({ value }) => (
  <span className={`fm-status ${getStatusClass(value)}`}>
    {String(value || 'Unknown').replaceAll('_', ' ')}
  </span>
);

const FineManagement = () => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const highlightedFineId = searchParams.get('fine_id') || '';
  const requestedTab = (searchParams.get('tab') || '').toLowerCase();

  const isAdmin = user?.role === 'admin';
  const isLibrarian = user?.role === 'librarian' || isAdmin; 
  const activeTabs = isAdmin ? ADMIN_TABS : TABS;

  const initialTabMap = {
    fines: 'Fines',
    reports: 'Fine Reports',
    extensions: 'Extensions',
    payments: 'Payment History',
    methods: 'Payment Methods',
  };
  const [activeTab, setActiveTab] = useState(
    () => initialTabMap[requestedTab] || 'Fines'
  );
  const [receiptForm, setReceiptForm] = useState({
    fine_id: highlightedFineId,
    amount: '',
    reference: '',
    receipt: null,
    payment_method: '',
  });
  
  const [fines, setFines] = useState([]);
  const [reports, setReports] = useState([]);
  const [extensions, setExtensions] = useState([]);
  const [payments, setPayments] = useState([]);
  const [borrowings, setBorrowings] = useState([]);
  const [users, setUsers] = useState([]);
  const [paymentMethods, setPaymentMethods] = useState([]);

  const [fineQuery, setFineQuery] = useState('');
  const [fineStatusFilter, setFineStatusFilter] = useState('all');
  const [showCreateFine, setShowCreateFine] = useState(false);
  const [createFineForm, setCreateFineForm] = useState({
    user: '', borrow_record: '', reason: 'damaged', amount: '', description: '', payment_due_date: '',
  });
  const [chapaCheckout, setChapaCheckout] = useState(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [viewingReceipt, setViewingReceipt] = useState(null);
  const [receiptFeedback, setReceiptFeedback] = useState(null);
  const receiptFileInputRef = useRef(null);

  const [reportForm, setReportForm] = useState({
    reason: 'damaged', description: '', borrow_record: '', subject_user: '', proposed_amount: '',
  });

  const [extensionForm, setExtensionForm] = useState({
    fine: '', reason: '', requested_until: '',
  });

  const [pmForm, setPmForm] = useState({
    id: null, name: '', code: '', account_number: '', account_holder: '', instructions: '', is_online_gateway: false, is_active: true, display_order: 0
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    const requests = await Promise.allSettled([
      fineService.getFines(),
      fineService.getReports(),
      fineService.getExtensionRequests(),
      fineService.getPaymentHistory(),
      isLibrarian ? borrowingService.getAllBorrowings() : borrowingService.getMyBorrowings(),
      ...(isLibrarian ? [userService.getUsers()] : []),
      isAdmin
        ? paymentMethodService.getAdminPaymentMethods()
        : paymentMethodService.getPaymentMethods(),
    ]);

    const setters = [
      setFines, setReports, setExtensions, setPayments, setBorrowings,
      ...(isLibrarian ? [setUsers] : []),
      setPaymentMethods,
    ];

    requests.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        setters[index](getList(result.value));
      } else {
        if (index < setters.length) setters[index]([]);
        console.error('Fine Management API error:', result.reason);
      }
    });

    setLoading(false);
  }, [isLibrarian, isAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Auto-switch tab and pre-fill forms based on URL
  useEffect(() => {
    if (requestedTab && initialTabMap[requestedTab]) {
      setActiveTab(initialTabMap[requestedTab]);
    }
    if (!highlightedFineId) return;

    // If it's a librarian/admin, check if there is a pending report or receipt
    if (isLibrarian) {
      // Check reports
      const pendingReport = reports.find(r => String(r.generated_fine) === String(highlightedFineId) && r.status === 'pending');
      if (pendingReport) {
        setActiveTab('Fine Reports');
        return;
      }
      
      // Check receipts
      const pendingReceipt = payments.find(p => String(p.fine) === String(highlightedFineId) && p.status === 'pending' && p.provider === 'receipt');
      if (pendingReceipt) {
        setActiveTab('Payment History');
        return;
      }
    }

    // If student, pre-fill the receipt upload form
    if (fines.length > 0) {
      const target = fines.find((f) => String(f.id) === String(highlightedFineId));
      if (target) {
        setActiveTab('Fines');
        setReceiptForm((prev) => ({
          ...prev,
          fine_id: String(target.id),
          amount: prev.amount || String(target.outstanding_balance || ''),
        }));
        // Scroll to form
        setTimeout(() => {
          document.getElementById('upload-receipt-panel')?.scrollIntoView({ behavior: 'smooth' });
        }, 500);
      }
    }
  }, [highlightedFineId, fines, reports, payments, isLibrarian]);

  const availableFines = useMemo(
    () => fines.filter((fine) => Number(fine.outstanding_balance) > 0 && !['paid', 'waived'].includes(String(fine.status).toLowerCase())),
    [fines]
  );

  const totalOutstandingDebt = useMemo(
    () => availableFines.reduce((sum, fine) => sum + Number(fine.outstanding_balance || 0), 0),
    [availableFines]
  );

  const pendingReceiptCount = useMemo(
    () => payments.filter((p) => String(p.status).toLowerCase() === 'pending' && String(p.provider).toLowerCase() === 'receipt').length,
    [payments]
  );

  const rejectedReceipts = useMemo(
    () =>
      payments.filter(
        (p) =>
          String(p.provider).toLowerCase() === 'receipt' &&
          String(p.status).toLowerCase() === 'failed'
      ),
    [payments]
  );

  // Auto-select single unpaid fine in receipt upload form for convenience
  useEffect(() => {
    if (!isLibrarian && availableFines.length === 1 && !receiptForm.fine_id) {
      const onlyFine = availableFines[0];
      setReceiptForm((prev) => ({
        ...prev,
        fine_id: String(onlyFine.id),
        amount: prev.amount || String(onlyFine.outstanding_balance || ''),
      }));
    }
  }, [isLibrarian, availableFines, receiptForm.fine_id]);

  const filteredFines = useMemo(() => {
    const q = fineQuery.trim().toLowerCase();
    return fines.filter((fine) => {
      const matchesStatus = fineStatusFilter === 'all' || String(fine.status).toLowerCase() === fineStatusFilter;
      const matchesQuery = !q || String(fine.user_username || '').toLowerCase().includes(q) || String(fine.reason || '').toLowerCase().includes(q) || String(fine.description || '').toLowerCase().includes(q) || String(fine.id).includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [fines, fineQuery, fineStatusFilter]);

  const createFine = async (event) => {
    event.preventDefault();
    if ((!createFineForm.user && !createFineForm.borrow_record) || !createFineForm.amount || !createFineForm.description.trim()) {
      toast.error('Please fill in member (or borrowing record), amount, and description.'); return;
    }
    setSubmitting(true);
    try {
      const payload = {
        user: createFineForm.user,
        reason: createFineForm.reason,
        amount: createFineForm.amount,
        description: createFineForm.description.trim(),
      };
      if (createFineForm.borrow_record) payload.borrow_record = createFineForm.borrow_record;
      if (createFineForm.payment_due_date) payload.payment_due_date = createFineForm.payment_due_date;
      await fineService.createFine(payload);
      toast.success('Fine issued successfully.');
      setCreateFineForm({ user: '', borrow_record: '', reason: 'damaged', amount: '', description: '', payment_due_date: '' });
      setShowCreateFine(false);
      await loadData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to issue fine.');
    } finally { setSubmitting(false); }
  };

  const waiveFine = async (fine) => {
    const note = window.prompt(`Enter reason for waiving Fine #${fine.id} (${formatMoney(fine.outstanding_balance)}):`, 'Waived by librarian');
    if (note === null) return;
    setSubmitting(true);
    try {
      await fineService.waiveFine(fine.id, { note: note.trim() || 'Waived by librarian' });
      toast.success(`Fine #${fine.id} waived.`);
      await loadData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to waive fine.');
    } finally { setSubmitting(false); }
  };

  const recordCashPayment = async (fine) => {
    const amountInput = window.prompt(`Record in-person payment for Fine #${fine.id} (Outstanding: ${formatMoney(fine.outstanding_balance)}):`, String(fine.outstanding_balance));
    if (amountInput === null) return;
    const reference = window.prompt('Optional receipt / reference number (leave blank to auto-generate):', '') ?? '';
    setSubmitting(true);
    try {
      await fineService.recordManualPayment(fine.id, { amount: amountInput.trim(), reference: reference.trim() });
      toast.success(`Payment recorded for Fine #${fine.id}.`);
      await loadData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to record payment.');
    } finally { setSubmitting(false); }
  };

  const submitReceiptUpload = async (event) => {
    event.preventDefault();
    setReceiptFeedback(null);
    if (!receiptForm.fine_id || !receiptForm.receipt) {
      const msg = 'Select a fine and attach your payment receipt file.';
      setReceiptFeedback({ type: 'error', text: msg });
      toast.error(msg);
      return;
    }
    const formData = new FormData();
    formData.append('fine_id', receiptForm.fine_id);
    if (receiptForm.amount) formData.append('amount', receiptForm.amount);
    if (receiptForm.reference.trim()) formData.append('reference', receiptForm.reference.trim());
    if (receiptForm.payment_method) formData.append('payment_method', receiptForm.payment_method);
    formData.append('receipt', receiptForm.receipt);

    setSubmitting(true);
    try {
      const res = await fineService.uploadReceipt(formData);
      const okMsg = res?.data?.message || 'Payment receipt uploaded! Awaiting librarian verification.';
      setReceiptFeedback({ type: 'success', text: okMsg });
      toast.success(okMsg);
      setReceiptForm({ fine_id: '', amount: '', reference: '', receipt: null, payment_method: '' });
      if (receiptFileInputRef.current) receiptFileInputRef.current.value = '';
      await loadData();
      setActiveTab('Payment History');
    } catch (error) {
      const errData = error.response?.data;
      const errMsg =
        errData?.detail ||
        (errData && typeof errData === 'object'
          ? Object.values(errData).flat().join(' ')
          : null) ||
        'Failed to upload receipt. Please check your file and try again.';
      setReceiptFeedback({ type: 'error', text: errMsg });
      toast.error(errMsg);
    } finally { setSubmitting(false); }
  };

  const reviewUploadedReceipt = async (payment, decision) => {
    const promptLabel =
      decision === 'rejected'
        ? `Enter rejection reason for receipt (${payment.tx_ref}):`
        : `Enter note for approved receipt (${payment.tx_ref}):`;
    const defaultVal =
      decision === 'approved' ? 'Receipt verified' : '';
    const note = window.prompt(promptLabel, defaultVal);
    if (note === null) return;
    if (decision === 'rejected' && !note.trim()) {
      toast.error('Please enter a reason for rejecting this receipt.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fineService.reviewReceipt(payment.id, { decision, note: note.trim() });
      const updated = res?.data?.payment;
      if (decision === 'approved' && updated?.fine_status === 'paid') {
        const msg = `Receipt approved — ${payment.user_username || 'User'} is now debt-free for Fine #${payment.fine}!`;
        setReceiptFeedback({ type: 'success', text: msg });
        toast.success(msg);
      } else if (decision === 'rejected') {
        const msg = `Receipt rejected. Reason sent to user: ${note.trim()}`;
        setReceiptFeedback({ type: 'error', text: msg });
        toast.info(msg);
      } else {
        toast.success(`Receipt ${decision}.`);
      }
      await loadData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to review receipt.');
    } finally { setSubmitting(false); }
  };

  const payFine = async (fine, openDirect = true) => {
    if (openDirect && !window.confirm(`Continue to pay ${formatMoney(fine.outstanding_balance)} via Chapa?`)) return;
    setSubmitting(true);
    try {
      const response = await fineService.initializePayment({ fine_id: fine.id });
      const data = response?.data ?? response;
      const checkoutUrl = data?.checkout_url || data?.payment?.checkout_url;
      const txRef = data?.tx_ref || data?.payment?.tx_ref;
      if (!checkoutUrl) {
        toast.error('No payment checkout URL was returned.'); await loadData(); return;
      }
      if (openDirect) {
        window.location.assign(checkoutUrl);
      } else {
        setChapaCheckout({
          fineId: fine.id,
          user: fine.user_username || fine.user,
          amount: fine.outstanding_balance,
          tx_ref: txRef,
          checkout_url: checkoutUrl,
        });
        toast.success('Chapa checkout link generated.');
        await loadData();
      }
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Could not initialize Chapa payment.');
    } finally { setSubmitting(false); }
  };

  const verifyPayment = async (payment) => {
    if (!payment.tx_ref) {
      toast.error('Transaction reference is missing.'); return;
    }
    setSubmitting(true);
    try {
      await fineService.verifyPayment({ tx_ref: payment.tx_ref });
      toast.success('Payment verification completed.');
      await loadData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Payment verification failed.');
    } finally { setSubmitting(false); }
  };

  const handlePaymentMethodSubmit = async (e) => {
    e.preventDefault();
    const normalizedCode = (pmForm.code || pmForm.name || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    if (!normalizedCode) {
      toast.error('Enter a valid name or code (letters/numbers).');
      return;
    }

    const payload = {
      ...pmForm,
      name: pmForm.name.trim(),
      code: normalizedCode,
      account_number: (pmForm.account_number || '').trim(),
      account_holder: (pmForm.account_holder || '').trim(),
      instructions: (pmForm.instructions || '').trim(),
      display_order: Number(pmForm.display_order || 0),
    };

    setSubmitting(true);
    try {
      if (pmForm.id) {
        await paymentMethodService.updatePaymentMethod(pmForm.id, payload);
        toast.success('Payment method updated.');
      } else {
        await paymentMethodService.createPaymentMethod(payload);
        toast.success('Payment method created. Users can now pay using this account.');
      }
      setPmForm({ id: null, name: '', code: '', account_number: '', account_holder: '', instructions: '', is_online_gateway: false, is_active: true, display_order: 0 });
      await loadData();
    } catch (error) {
      const errData = error.response?.data;
      const msg =
        errData?.detail ||
        (errData && typeof errData === 'object'
          ? Object.entries(errData).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' | ')
          : null) ||
        'Failed to save payment method.';
      toast.error(msg);
    } finally { setSubmitting(false); }
  };

  const editPaymentMethod = (pm) => setPmForm({ ...pm });
  
  const deletePaymentMethod = async (id) => {
    if (!window.confirm('Are you sure you want to delete this payment method?')) return;
    setSubmitting(true);
    try {
      await paymentMethodService.deletePaymentMethod(id);
      toast.success('Payment method deleted.');
      await loadData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to delete payment method.');
    } finally { setSubmitting(false); }
  };

  const handleReportChange = (event) => {
    const { name, value } = event.target;
    setReportForm((previous) => ({ ...previous, [name]: value }));
  };

  const submitReport = async (event) => {
    event.preventDefault();
    if (!reportForm.description.trim()) {
      toast.error('Enter a report description.'); return;
    }
    if (!isLibrarian && !reportForm.borrow_record) {
      toast.error('Select a borrowing record.'); return;
    }
    if (isLibrarian && !reportForm.borrow_record && !reportForm.subject_user.trim()) {
      toast.error('Enter a subject user ID or select a borrowing record.'); return;
    }
    const payload = {
      reason: reportForm.reason,
      description: reportForm.description.trim(),
    };
    if (reportForm.borrow_record) {
      payload.borrow_record = reportForm.borrow_record;
    } else if (isLibrarian) {
      payload.subject_user = reportForm.subject_user.trim();
    }
    if (reportForm.proposed_amount !== '') {
      payload.proposed_amount = reportForm.proposed_amount;
    }
    setSubmitting(true);
    try {
      await fineService.submitReport(payload);
      toast.success('Fine report submitted successfully.');
      setReportForm({ reason: 'damaged', description: '', borrow_record: '', subject_user: '', proposed_amount: '' });
      await loadData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to submit report.');
    } finally { setSubmitting(false); }
  };

  const reviewReport = async (report) => {
    const decision = window.prompt('Enter approved or rejected:', 'approved');
    if (!decision) return;
    const normalized = decision.trim().toLowerCase();
    if (!['approved', 'rejected'].includes(normalized)) {
      toast.error('Enter approved or rejected.'); return;
    }
    const response = window.prompt('Enter your review response:');
    if (!response?.trim()) {
      toast.error('Review response is required.'); return;
    }
    const payload = {
      decision: normalized,
      librarian_response: response.trim(),
    };
    if (normalized === 'approved') {
      const amount = window.prompt('Enter approved fine amount (ETB):', report.proposed_amount || '');
      if (amount === null || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
        toast.error('Enter a valid positive amount.'); return;
      }
      payload.approved_amount = amount;
    }
    setSubmitting(true);
    try {
      await fineService.reviewReport(report.id, payload);
      toast.success('Report reviewed successfully.');
      await loadData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to review report.');
    } finally { setSubmitting(false); }
  };

  const handleExtensionChange = (event) => {
    const { name, value } = event.target;
    setExtensionForm((previous) => ({ ...previous, [name]: value }));
  };

  const submitExtension = async (event) => {
    event.preventDefault();
    if (!extensionForm.fine || !extensionForm.reason.trim() || !extensionForm.requested_until) {
      toast.error('Complete all extension request fields.'); return;
    }
    setSubmitting(true);
    try {
      await fineService.requestExtension({
        fine: extensionForm.fine,
        reason: extensionForm.reason.trim(),
        requested_until: extensionForm.requested_until,
      });
      toast.success('Extension request submitted.');
      setExtensionForm({ fine: '', reason: '', requested_until: '' });
      await loadData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to submit extension request.');
    } finally { setSubmitting(false); }
  };

  const reviewExtension = async (extension) => {
    const decision = window.prompt('Enter approved or rejected:', 'approved');
    if (!decision) return;
    const normalized = decision.trim().toLowerCase();
    if (!['approved', 'rejected'].includes(normalized)) {
      toast.error('Enter approved or rejected.'); return;
    }
    const note = window.prompt('Enter your decision note:');
    if (!note?.trim()) {
      toast.error('Decision note is required.'); return;
    }
    const payload = {
      decision: normalized,
      decision_note: note.trim(),
    };
    if (normalized === 'approved') {
      const approvedUntil = window.prompt('Approved until (YYYY-MM-DD). Leave blank to use the requested date:', extension.requested_until || '');
      if (approvedUntil === null) return;
      if (approvedUntil.trim()) payload.approved_until = approvedUntil.trim();
    }
    setSubmitting(true);
    try {
      await fineService.reviewExtension(extension.id, payload);
      toast.success('Extension request reviewed.');
      await loadData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to review extension.');
    } finally { setSubmitting(false); }
  };


  const renderTable = (headers, rows, emptyMessage, emptyColSpan) => (
    <div className="fm-table-wrapper">
      <table className="fm-table">
        <thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead>
        <tbody>
          {rows.length > 0 ? rows : <tr><td colSpan={emptyColSpan} className="fm-empty">{emptyMessage}</td></tr>}
        </tbody>
      </table>
    </div>
  );

  const renderFines = () => (
    <>
      <div className="fm-panel" style={{ marginBottom: '1rem' }}>
        <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center">
          <div className="d-flex flex-wrap gap-2 flex-grow-1">
            <input type="text" className="form-control" style={{ maxWidth: 280 }} placeholder="Search user, reason, or fine #..." value={fineQuery} onChange={(e) => setFineQuery(e.target.value)} />
            <select className="form-select" style={{ maxWidth: 180 }} value={fineStatusFilter} onChange={(e) => setFineStatusFilter(e.target.value)}>
              <option value="all">All statuses</option><option value="unpaid">Unpaid</option><option value="partially_paid">Partially Paid</option><option value="paid">Paid</option><option value="waived">Waived</option><option value="disputed">Disputed</option>
            </select>
          </div>
          {isLibrarian && (
            <button type="button" className="fm-button" onClick={() => setShowCreateFine((prev) => !prev)}>
              {showCreateFine ? 'Cancel' : '+ Issue Fine'}
            </button>
          )}
        </div>

        {isLibrarian && showCreateFine && (
          <form onSubmit={createFine} className="fm-form mt-3 pt-3 border-top">
            <div className="fm-field">
              <label>Borrowing Record (Optional — links Lost/Damaged book)</label>
              <select
                value={createFineForm.borrow_record}
                onChange={(e) => {
                  const brId = e.target.value;
                  const br = borrowings.find((b) => String(b.id) === brId);
                  setCreateFineForm((p) => ({
                    ...p,
                    borrow_record: brId,
                    user: br ? String(br.user?.id || br.user || p.user) : p.user,
                  }));
                }}
              >
                <option value="">None (standalone fine)</option>
                {borrowings
                  .filter((b) => ['issued', 'overdue', 'return_requested', 'awaiting_payment'].includes(String(b.status).toLowerCase()))
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      #{b.id} — {b.book_title || b.book?.title || 'Book'} ({b.user_username || b.user?.username || 'Member'} — {b.status})
                    </option>
                  ))}
              </select>
            </div>
            <div className="fm-field"><label>Member</label><select value={createFineForm.user} onChange={(e) => setCreateFineForm((p) => ({ ...p, user: e.target.value }))} required={!createFineForm.borrow_record}><option value="">Select member</option>{users.map((u) => <option key={u.id} value={u.id}>{u.username} ({u.role})</option>)}</select></div>
            <div className="fm-field"><label>Reason</label><select value={createFineForm.reason} onChange={(e) => setCreateFineForm((p) => ({ ...p, reason: e.target.value }))}><option value="damaged">Damaged Book</option><option value="lost">Lost Book</option><option value="overdue">Overdue</option><option value="other">Other Penalty</option></select></div>
            <div className="fm-field"><label>Amount (ETB)</label><input type="number" min="0.01" step="0.01" value={createFineForm.amount} onChange={(e) => setCreateFineForm((p) => ({ ...p, amount: e.target.value }))} required /></div>
            <div className="fm-field"><label>Payment Due Date</label><input type="date" value={createFineForm.payment_due_date} onChange={(e) => setCreateFineForm((p) => ({ ...p, payment_due_date: e.target.value }))} /></div>
            <div className="fm-field full-width"><label>Description</label><textarea value={createFineForm.description} onChange={(e) => setCreateFineForm((p) => ({ ...p, description: e.target.value }))} placeholder="Reason and details..." required /></div>
            <div className="fm-field full-width"><button className="fm-button" disabled={submitting}>Create &amp; Notify Member</button></div>
          </form>
        )}

        {chapaCheckout && (
          <div className="alert alert-info mt-3 mb-0 d-flex flex-wrap justify-content-between align-items-center gap-2">
            <div className="small">
              <strong>Chapa Checkout Ready</strong> — Fine #{chapaCheckout.fineId} ({chapaCheckout.user}, {formatMoney(chapaCheckout.amount)}) | Ref: <code>{chapaCheckout.tx_ref}</code>
            </div>
            <div className="d-flex gap-2">
              <a href={chapaCheckout.checkout_url} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-success">Open Chapa Checkout</a>
              <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => { navigator.clipboard?.writeText(chapaCheckout.checkout_url); toast.success('Chapa link copied!'); }}>Copy Link</button>
              <button type="button" className="btn btn-sm btn-link text-muted" onClick={() => setChapaCheckout(null)}>Dismiss</button>
            </div>
          </div>
        )}
      </div>

      {!isLibrarian && (
        availableFines.length > 0 ? (
          <div className="alert alert-warning d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <div>
              <strong>Outstanding Library Debt:</strong> {formatMoney(totalOutstandingDebt)} across {availableFines.length} unpaid fine{availableFines.length > 1 ? 's' : ''}.
              <span className="ms-1 text-muted small">Pay into any account below and upload your receipt for librarian approval.</span>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => document.getElementById('upload-receipt-panel')?.scrollIntoView({ behavior: 'smooth' })}
            >
              Upload Receipt Now
            </button>
          </div>
        ) : (
          <div className="alert alert-success d-flex align-items-center gap-2 mb-3">
            <i className="bi bi-check-circle-fill" />
            <span><strong>Debt Free:</strong> You have no outstanding library fines.</span>
          </div>
        )
      )}

      {renderTable(
        ['User', 'Reason', 'Amount', 'Paid', 'Balance', 'Due Date', 'Status', 'Action'],
        filteredFines.map((fine) => {
          const isOpen = Number(fine.outstanding_balance) > 0 && !['paid', 'waived'].includes(String(fine.status).toLowerCase());
          return (
            <tr key={fine.id} style={{ backgroundColor: String(fine.id) === String(highlightedFineId) ? '#f0f8ff' : 'transparent' }}>
              <td>{fine.user_username || fine.user || '—'}</td>
              <td>{fine.reason}</td>
              <td>{formatMoney(fine.amount)}</td>
              <td>{formatMoney(fine.paid_amount)}</td>
              <td><strong>{formatMoney(fine.outstanding_balance)}</strong></td>
              <td>{formatDate(fine.payment_due_date)}</td>
              <td><Status value={fine.status} /></td>
              <td>
                <div className="d-flex flex-wrap gap-1">
                  {!isLibrarian && isOpen && (
                    <>
                      <button className="fm-action" onClick={() => payFine(fine)} disabled={submitting}>Pay with Chapa</button>
                      <button className="fm-action" style={{ backgroundColor: '#0d9488' }} onClick={() => {
                        setReceiptForm((prev) => ({ ...prev, fine_id: String(fine.id), amount: String(fine.outstanding_balance || '') }));
                        document.getElementById('upload-receipt-panel')?.scrollIntoView({ behavior: 'smooth' });
                      }} disabled={submitting}>Upload Receipt</button>
                    </>
                  )}
                  {isLibrarian && isOpen && (
                    <>
                      <button className="fm-action" style={{ backgroundColor: '#16a34a' }} onClick={() => payFine(fine, false)} disabled={submitting}>Chapa Link</button>
                      <button className="fm-action" onClick={() => recordCashPayment(fine)} disabled={submitting}>Record Cash</button>
                      <button className="fm-action" style={{ backgroundColor: '#6c757d' }} onClick={() => waiveFine(fine)} disabled={submitting}>Waive</button>
                    </>
                  )}
                </div>
              </td>
            </tr>
          );
        }),
        'No fines found.',
        8
      )}

      {!isLibrarian && paymentMethods.filter((pm) => pm.is_active).length > 0 && (
        <section className="fm-panel">
          <h3>Available Payment Methods</h3>
          <p className="text-muted small mb-3">
            Use any of the institutional payment accounts below to pay your fine, then upload your receipt.
          </p>
          <div className="row g-3">
            {paymentMethods
              .filter((pm) => pm.is_active)
              .map((pm) => (
                <div className="col-md-6 col-lg-4" key={pm.id}>
                  <div className="border rounded p-3 h-100 d-flex flex-column justify-content-between">
                    <div>
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <strong>{pm.name}</strong>
                        <span className={`badge ${pm.is_online_gateway ? 'bg-primary' : 'bg-secondary'}`}>
                          {pm.is_online_gateway ? 'Online Gateway' : 'Bank / Wallet'}
                        </span>
                      </div>
                      {pm.account_number && (
                        <div className="small d-flex align-items-center gap-2 flex-wrap">
                          <span><strong>Account:</strong> <code>{pm.account_number}</code></span>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary py-0 px-2"
                            style={{ fontSize: '0.75rem' }}
                            onClick={() => {
                              navigator.clipboard?.writeText(pm.account_number);
                              toast.success(`${pm.name} account number copied!`);
                            }}
                          >
                            Copy
                          </button>
                        </div>
                      )}
                      {pm.account_holder && (
                        <div className="small">
                          <strong>Holder:</strong> {pm.account_holder}
                        </div>
                      )}
                      {pm.instructions && (
                        <p className="text-muted small mt-2 mb-0">{pm.instructions}</p>
                      )}
                    </div>
                    {availableFines.length > 0 && (
                      <button
                        type="button"
                        className="fm-action mt-3 align-self-start"
                        onClick={() => {
                          setReceiptForm((prev) => ({
                            ...prev,
                            payment_method: String(pm.id),
                          }));
                          document.getElementById('upload-receipt-panel')?.scrollIntoView({ behavior: 'smooth' });
                        }}
                      >
                        Use {pm.name}
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </section>
      )}

      {!isLibrarian && availableFines.length > 0 && (
        <form id="upload-receipt-panel" onSubmit={submitReceiptUpload} className="fm-panel">
          <h3>Upload Payment Receipt</h3>
          <p className="text-muted small mb-3">Already paid via Chapa, Telebirr, CBE, or bank transfer? Upload your receipt below for librarian confirmation.</p>
          {!isLibrarian && rejectedReceipts.length > 0 && (
        <div className="alert alert-danger mb-3" role="alert">
          <div className="fw-bold mb-1">
            <i className="bi bi-exclamation-triangle-fill me-2" />
            Payment Receipt Rejected
          </div>
          {rejectedReceipts.slice(0, 3).map((rej) => (
            <div key={rej.id} className="small d-flex flex-wrap justify-content-between align-items-center gap-2 mt-1">
              <span>
                Fine #{rej.fine} (Ref: <code>{rej.tx_ref}</code>) —{' '}
                <strong>Reason:</strong> {rej.review_note || 'Please upload a clearer receipt.'}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-outline-danger py-0 px-2"
                onClick={() => {
                  setActiveTab('Fines');
                  setReceiptForm((prev) => ({
                    ...prev,
                    fine_id: String(rej.fine),
                    amount: String(rej.fine_outstanding_balance || rej.amount || ''),
                  }));
                  setTimeout(() => {
                    document.getElementById('upload-receipt-panel')?.scrollIntoView({ behavior: 'smooth' });
                  }, 150);
                }}
              >
                Re-upload Receipt
              </button>
            </div>
          ))}
        </div>
      )}

      {receiptFeedback && (
            <div className={`alert ${receiptFeedback.type === 'success' ? 'alert-success' : 'alert-danger'} py-2 mb-3`} role="alert">
              {receiptFeedback.text}
            </div>
          )}
          <div className="fm-form">
            <div className="fm-field">
              <label>Select Fine</label>
              <select value={receiptForm.fine_id} onChange={(e) => {
                const selected = availableFines.find((f) => String(f.id) === e.target.value);
                setReceiptForm((prev) => ({ ...prev, fine_id: e.target.value, amount: selected ? String(selected.outstanding_balance) : prev.amount }));
              }} required>
                <option value="">Select a fine</option>
                {availableFines.map((fine) => <option key={fine.id} value={fine.id}>Fine #{fine.id} ({fine.reason}) — {formatMoney(fine.outstanding_balance)}</option>)}
              </select>
            </div>
            
            <div className="fm-field">
              <label>Payment Method Used</label>
              <select value={receiptForm.payment_method} onChange={(e) => setReceiptForm((p) => ({ ...p, payment_method: e.target.value }))}>
                <option value="">Select a method (optional)</option>
                {paymentMethods.filter(pm => pm.is_active).map((pm) => (
                  <option key={pm.id} value={pm.id}>{pm.name} {pm.account_number ? `(${pm.account_number})` : ''}</option>
                ))}
              </select>
              {(() => {
                const selectedPm = paymentMethods.find((pm) => String(pm.id) === String(receiptForm.payment_method));
                if (!selectedPm) return null;
                return (
                  <div className="small text-muted mt-1 p-2 border rounded">
                    {selectedPm.account_holder && <div><strong>Holder:</strong> {selectedPm.account_holder}</div>}
                    {selectedPm.account_number && <div><strong>Account:</strong> <code>{selectedPm.account_number}</code></div>}
                    {selectedPm.instructions && <div>{selectedPm.instructions}</div>}
                  </div>
                );
              })()}
            </div>

            <div className="fm-field"><label>Amount Paid (ETB)</label><input type="number" min="0.01" step="0.01" value={receiptForm.amount} onChange={(e) => setReceiptForm((p) => ({ ...p, amount: e.target.value }))} placeholder="Enter amount" required /></div>
            <div className="fm-field"><label>Transaction / Receipt Reference (Optional)</label><input type="text" value={receiptForm.reference} onChange={(e) => setReceiptForm((p) => ({ ...p, reference: e.target.value }))} placeholder="e.g. FT2611..." /></div>
            <div className="fm-field"><label>Receipt File (Image or PDF)</label><input ref={receiptFileInputRef} type="file" accept="image/*,application/pdf" onChange={(e) => setReceiptForm((p) => ({ ...p, receipt: e.target.files?.[0] || null }))} required /></div>
            <div className="fm-field full-width"><button className="fm-button" disabled={submitting}>{submitting ? 'Uploading...' : 'Submit Payment Receipt'}</button></div>
          </div>
        </form>
      )}

      {!isLibrarian && availableFines.length > 0 && (
        <form onSubmit={submitExtension} className="fm-panel">
          <h3>Request Fine Extension</h3>
          <div className="fm-form">
            <div className="fm-field">
              <label>Select Fine</label>
              <select value={extensionForm.fine} onChange={(event) => setExtensionForm((previous) => ({ ...previous, fine: event.target.value }))} required>
                <option value="">Select a fine</option>
                {availableFines.map((fine) => <option key={fine.id} value={fine.id}>{fine.reason} — {formatMoney(fine.outstanding_balance)}</option>)}
              </select>
            </div>
            <div className="fm-field"><label>Requested New Due Date</label><input type="date" name="requested_until" value={extensionForm.requested_until} onChange={handleExtensionChange} min={new Date().toLocaleDateString('en-CA')} required /></div>
            <div className="fm-field full-width"><label>Reason for Extension</label><textarea name="reason" value={extensionForm.reason} onChange={handleExtensionChange} required /></div>
            <div className="fm-field full-width"><button className="fm-button" disabled={submitting}>Submit Extension Request</button></div>
          </div>
        </form>
      )}
    </>
  );

  const renderReports = () => (
    <>
      <form onSubmit={submitReport} className="fm-panel">
        <h3>Submit Fine Report</h3>
        <div className="fm-form">
          <div className="fm-field">
            <label>Report Reason</label>
            <select name="reason" value={reportForm.reason} onChange={handleReportChange}>
              <option value="damaged">Damaged Book</option>
              <option value="lost">Lost Book</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="fm-field">
            <label>Borrowing Record {isLibrarian ? '(optional)' : ''}</label>
            <select name="borrow_record" value={reportForm.borrow_record} onChange={handleReportChange} required={!isLibrarian}>
              <option value="">Select borrowing record</option>
              {borrowings.map((record) => (
                <option key={record.id} value={record.id}>{record.book?.title || record.book_title || 'Book'} — {record.id}</option>
              ))}
            </select>
          </div>
          {isLibrarian && (
            <div className="fm-field full-width">
              <label>Subject User ID (if no borrowing record)</label>
              <input name="subject_user" value={reportForm.subject_user} onChange={handleReportChange} placeholder="Enter user ID" />
            </div>
          )}
          <div className="fm-field full-width">
            <label>Description</label>
            <textarea name="description" value={reportForm.description} onChange={handleReportChange} placeholder="Describe the damaged or lost book..." required />
          </div>
          <div className="fm-field">
            <label>Proposed Amount (ETB)</label>
            <input type="number" name="proposed_amount" value={reportForm.proposed_amount} onChange={handleReportChange} min="0.01" step="0.01" placeholder="Optional" />
          </div>
          <div className="fm-field full-width">
            <button className="fm-button" disabled={submitting}>Submit Fine Report</button>
          </div>
        </div>
      </form>

      <section className="fm-panel">
        <h3>Fine Reports</h3>
        {renderTable(
          ['Reported By', 'User', 'Reason', 'Description', 'Proposed Amount', 'Status', ...(isLibrarian ? ['Action'] : [])],
          reports.map((report) => (
            <tr key={report.id} style={{ backgroundColor: String(report.generated_fine) === String(highlightedFineId) ? '#f0f8ff' : 'transparent' }}>
              <td>{report.reported_by_username || '—'}</td>
              <td>{report.subject_user_username || '—'}</td>
              <td>{report.reason}</td>
              <td>{report.description}</td>
              <td>{formatMoney(report.proposed_amount)}</td>
              <td><Status value={report.status} /></td>
              {isLibrarian && (
                <td>
                  {String(report.status).toLowerCase() === 'pending' && (
                    <button className="fm-action" onClick={() => reviewReport(report)} disabled={submitting}>Review</button>
                  )}
                </td>
              )}
            </tr>
          )),
          'No fine reports found.',
          isLibrarian ? 7 : 6
        )}
      </section>
    </>
  );

  const renderExtensions = () => (
    <section className="fm-panel">
      <h3>Fine Extension Requests</h3>
      {renderTable(
        ['Fine', 'Requested By', 'Reason', 'Requested Until', 'Status', ...(isLibrarian ? ['Action'] : [])],
        extensions.map((extension) => (
          <tr key={extension.id}>
            <td>{extension.fine_reason || extension.fine}</td>
            <td>{extension.requested_by || '—'}</td>
            <td>{extension.reason}</td>
            <td>{formatDate(extension.requested_until)}</td>
            <td><Status value={extension.status} /></td>
            {isLibrarian && (
              <td>
                {String(extension.status).toLowerCase() === 'pending' && (
                  <button className="fm-action" onClick={() => reviewExtension(extension)} disabled={submitting}>Review</button>
                )}
              </td>
            )}
          </tr>
        )),
        'No extension requests found.',
        isLibrarian ? 6 : 5
      )}
    </section>
  );

  const renderPayments = () => (
    <section className="fm-panel">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <h3 className="mb-0">Payment History &amp; Receipt Verification</h3>
        {isLibrarian && pendingReceiptCount > 0 && (
          <span className="badge bg-warning text-dark">
            {pendingReceiptCount} pending receipt{pendingReceiptCount > 1 ? 's' : ''} awaiting review
          </span>
        )}
      </div>
      {!isLibrarian && rejectedReceipts.length > 0 && (
        <div className="alert alert-danger mb-3" role="alert">
          <div className="fw-bold mb-1">
            <i className="bi bi-exclamation-triangle-fill me-2" />
            Payment Receipt Rejected
          </div>
          {rejectedReceipts.slice(0, 3).map((rej) => (
            <div key={rej.id} className="small d-flex flex-wrap justify-content-between align-items-center gap-2 mt-1">
              <span>
                Fine #{rej.fine} (Ref: <code>{rej.tx_ref}</code>) —{' '}
                <strong>Reason:</strong> {rej.review_note || 'Please upload a clearer receipt.'}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-outline-danger py-0 px-2"
                onClick={() => {
                  setActiveTab('Fines');
                  setReceiptForm((prev) => ({
                    ...prev,
                    fine_id: String(rej.fine),
                    amount: String(rej.fine_outstanding_balance || rej.amount || ''),
                  }));
                  setTimeout(() => {
                    document.getElementById('upload-receipt-panel')?.scrollIntoView({ behavior: 'smooth' });
                  }, 150);
                }}
              >
                Re-upload Receipt
              </button>
            </div>
          ))}
        </div>
      )}

      {receiptFeedback && (
        <div className={`alert ${receiptFeedback.type === 'success' ? 'alert-success' : 'alert-danger'} d-flex justify-content-between align-items-center py-2 mb-3`} role="alert">
          <span>{receiptFeedback.text}</span>
          <button type="button" className="btn-close btn-sm" aria-label="Close" onClick={() => setReceiptFeedback(null)} />
        </div>
      )}
      {renderTable(
        ['User', 'Transaction Ref', 'Fine / Debt Status', 'Paid Amount', 'Account / Provider', 'Receipt', 'Date', 'Payment Status', 'Action'],
        payments.map((payment) => {
          const isPending = String(payment.status).toLowerCase() === 'pending';
          const isReceipt = String(payment.provider).toLowerCase() === 'receipt';
          const isFinePaid = String(payment.fine_status || '').toLowerCase() === 'paid' || Number(payment.fine_outstanding_balance) === 0;
          return (
            <tr key={payment.id} style={{ backgroundColor: String(payment.fine) === String(highlightedFineId) ? '#f0f8ff' : 'transparent' }}>
              <td><strong>{payment.user_username || payment.user || '—'}</strong></td>
              <td><code>{payment.tx_ref || '—'}</code></td>
              <td>
                <div>#{payment.fine} ({payment.fine_reason || '—'})</div>
                <div className="small">
                  {isFinePaid ? (
                    <span className="badge bg-success">Debt Free</span>
                  ) : (
                    <span className="text-danger fw-semibold">
                      Balance: {formatMoney(payment.fine_outstanding_balance)}
                    </span>
                  )}
                </div>
              </td>
              <td>{formatMoney(payment.amount)}</td>
              <td>
                <div>{payment.payment_method_name || payment.provider || 'Chapa'}</div>
                {payment.payment_method_account && (
                  <small className="text-muted"><code>{payment.payment_method_account}</code></small>
                )}
              </td>
              <td>
                {payment.receipt ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-primary py-0 px-2"
                    onClick={() => setViewingReceipt(payment)}
                  >
                    View Receipt
                  </button>
                ) : payment.checkout_url ? (
                  <a
                    href={payment.checkout_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-sm btn-outline-secondary py-0 px-2"
                  >
                    Reference Link
                  </a>
                ) : '—'}
              </td>
              <td>{formatDate(payment.created_at)}</td>
              <td>
                <Status value={payment.status} />
                {payment.review_note && (
                  <div className={`small mt-1 ${String(payment.status).toLowerCase() === 'failed' ? 'text-danger fw-semibold' : 'text-muted'}`}>
                    {String(payment.status).toLowerCase() === 'failed' ? 'Reason: ' : 'Note: '}
                    {payment.review_note}
                  </div>
                )}
              </td>
              <td>
                <div className="d-flex flex-wrap gap-1">
                  {isPending && !isReceipt && <button className="fm-action" onClick={() => verifyPayment(payment)} disabled={submitting}>Verify</button>}
                  {isLibrarian && isPending && isReceipt && (
                    <>
                      <button className="fm-action" onClick={() => reviewUploadedReceipt(payment, 'approved')} disabled={submitting}>Approve</button>
                      <button className="fm-action" style={{ backgroundColor: '#dc2626' }} onClick={() => reviewUploadedReceipt(payment, 'rejected')} disabled={submitting}>Reject</button>
                    </>
                  )}
                </div>
              </td>
            </tr>
          );
        }),
        'No payment history found.',
        9
      )}
    </section>
  );

  const renderPaymentMethods = () => (
    <section className="fm-panel">
      <h3>Manage Payment Methods</h3>
      <p className="text-muted">Create and manage the bank/wallet accounts that users can pay into.</p>
      
      <form onSubmit={handlePaymentMethodSubmit} className="fm-form mb-4 bg-light p-3 rounded border">
        <h5>{pmForm.id ? 'Edit Payment Method' : 'Create New Method'}</h5>
        <div className="row g-3 mt-1">
          <div className="col-md-6"><label>Name (e.g., CBE, Telebirr)</label><input className="form-control" value={pmForm.name} onChange={(e) => setPmForm(p => ({...p, name: e.target.value}))} required /></div>
          <div className="col-md-6"><label>Code (e.g., cbe, telebirr)</label><input className="form-control" value={pmForm.code} onChange={(e) => setPmForm(p => ({...p, code: e.target.value}))} required /></div>
          <div className="col-md-6"><label>Account Number</label><input className="form-control" value={pmForm.account_number} onChange={(e) => setPmForm(p => ({...p, account_number: e.target.value}))} /></div>
          <div className="col-md-6"><label>Account Holder</label><input className="form-control" value={pmForm.account_holder} onChange={(e) => setPmForm(p => ({...p, account_holder: e.target.value}))} /></div>
          <div className="col-12"><label>Instructions</label><textarea className="form-control" value={pmForm.instructions} onChange={(e) => setPmForm(p => ({...p, instructions: e.target.value}))} /></div>
          <div className="col-md-4"><div className="form-check"><input className="form-check-input" type="checkbox" checked={pmForm.is_active} onChange={(e) => setPmForm(p => ({...p, is_active: e.target.checked}))} /><label className="form-check-label">Active</label></div></div>
          <div className="col-md-4"><div className="form-check"><input className="form-check-input" type="checkbox" checked={pmForm.is_online_gateway} onChange={(e) => setPmForm(p => ({...p, is_online_gateway: e.target.checked}))} /><label className="form-check-label">Online Gateway</label></div></div>
          <div className="col-md-4"><label>Display Order</label><input type="number" className="form-control" value={pmForm.display_order} onChange={(e) => setPmForm(p => ({...p, display_order: e.target.value}))} /></div>
        </div>
        <div className="mt-3">
          <button type="submit" className="fm-button" disabled={submitting}>{pmForm.id ? 'Update' : 'Create'}</button>
          {pmForm.id && <button type="button" className="fm-button ms-2 bg-secondary" onClick={() => setPmForm({ id: null, name: '', code: '', account_number: '', account_holder: '', instructions: '', is_online_gateway: false, is_active: true, display_order: 0 })}>Cancel</button>}
        </div>
      </form>

      {renderTable(
        ['Name', 'Code', 'Account No.', 'Status', 'Order', 'Actions'],
        paymentMethods.map((pm) => (
          <tr key={pm.id}>
            <td>{pm.name}</td>
            <td>{pm.code}</td>
            <td>{pm.account_number || '—'}</td>
            <td>{pm.is_active ? <span className="text-success">Active</span> : <span className="text-danger">Inactive</span>}</td>
            <td>{pm.display_order}</td>
            <td>
              <button className="fm-action me-1" onClick={() => editPaymentMethod(pm)}>Edit</button>
              <button className="fm-action bg-danger" onClick={() => deletePaymentMethod(pm.id)}>Delete</button>
            </td>
          </tr>
        )),
        'No payment methods configured.',
        6
      )}
    </section>
  );

  if (loading) return <div className="fine-management"><div className="fm-loading">Loading Fine Management...</div></div>;

  return (
    <div className="fine-management">
      <div className="fine-management-inner">
        <header className="fine-management-header">
          <div>
            <h1>Fine Management</h1>
            <p>Manage library fines, reports, extensions and payments.</p>
          </div>
          <button className="fm-refresh" onClick={loadData} disabled={submitting}>↻ Refresh</button>
        </header>

        <nav className="fm-tabs">
          {activeTabs.map((tab) => (
            <button key={tab} onClick={() => setActiveTab(tab)} className={`fm-tab ${activeTab === tab ? 'active' : ''}`}>
              {tab}
              {tab === 'Payment History' && isLibrarian && pendingReceiptCount > 0 && (
                <span className="badge bg-warning text-dark ms-2">{pendingReceiptCount}</span>
              )}
            </button>
          ))}
        </nav>

        <main className="fm-content">
          {activeTab === 'Fines' && renderFines()}
          {activeTab === 'Fine Reports' && renderReports()}
          {activeTab === 'Extensions' && renderExtensions()}
          {activeTab === 'Payment History' && renderPayments()}
          {activeTab === 'Payment Methods' && renderPaymentMethods()}
        </main>
      </div>

      {/* In-Page Receipt Viewer Modal */}
      {viewingReceipt && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.65)', zIndex: 1060 }}
          onClick={() => setViewingReceipt(null)}
        >
          <div
            className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-content">
              <div className="modal-header">
                <div>
                  <h5 className="modal-title mb-0">
                    Receipt Preview — {viewingReceipt.user_username || 'Member'}
                  </h5>
                  <small className="text-muted">
                    Fine #{viewingReceipt.fine} ({viewingReceipt.fine_reason || '—'}) · Ref:{' '}
                    <code>{viewingReceipt.tx_ref || '—'}</code>
                  </small>
                </div>
                <button
                  type="button"
                  className="btn-close"
                  aria-label="Close"
                  onClick={() => setViewingReceipt(null)}
                />
              </div>

              <div className="modal-body">
                <div className="row g-2 mb-3 small">
                  <div className="col-sm-4">
                    <strong>Paid Amount:</strong> {formatMoney(viewingReceipt.amount)}
                  </div>
                  <div className="col-sm-4">
                    <strong>Account / Method:</strong>{' '}
                    {viewingReceipt.payment_method_name || viewingReceipt.provider || 'Receipt'}
                  </div>
                  <div className="col-sm-4">
                    <strong>Debt Status:</strong>{' '}
                    {String(viewingReceipt.fine_status || '').toLowerCase() === 'paid' ||
                    Number(viewingReceipt.fine_outstanding_balance) === 0 ? (
                      <span className="badge bg-success">Debt Free</span>
                    ) : (
                      <span className="text-danger fw-semibold">
                        Balance: {formatMoney(viewingReceipt.fine_outstanding_balance)}
                      </span>
                    )}
                  </div>
                </div>

                {viewingReceipt.review_note && (
                  <div
                    className={`alert ${
                      String(viewingReceipt.status).toLowerCase() === 'failed'
                        ? 'alert-danger'
                        : 'alert-info'
                    } py-2 mb-3 small`}
                  >
                    <strong>
                      {String(viewingReceipt.status).toLowerCase() === 'failed'
                        ? 'Rejection Reason:'
                        : 'Librarian Note:'}
                    </strong>{' '}
                    {viewingReceipt.review_note}
                  </div>
                )}

                <div className="border rounded bg-light p-2 text-center">
                  {String(viewingReceipt.receipt || '').toLowerCase().split('?')[0].endsWith('.pdf') ? (
                    <iframe
                      src={viewingReceipt.receipt}
                      title={`Receipt ${viewingReceipt.tx_ref || viewingReceipt.id}`}
                      style={{ width: '100%', height: '62vh', border: 'none' }}
                    />
                  ) : (
                    <img
                      src={viewingReceipt.receipt}
                      alt={`Receipt ${viewingReceipt.tx_ref || viewingReceipt.id}`}
                      className="img-fluid rounded"
                      style={{ maxHeight: '62vh', objectFit: 'contain' }}
                    />
                  )}
                </div>
              </div>

              <div className="modal-footer justify-content-between">
                <a
                  href={viewingReceipt.receipt}
                  download
                  className="btn btn-sm btn-outline-secondary"
                >
                  <i className="bi bi-download me-1" /> Download
                </a>
                <div className="d-flex gap-2">
                  {isLibrarian &&
                    String(viewingReceipt.status).toLowerCase() === 'pending' &&
                    String(viewingReceipt.provider).toLowerCase() === 'receipt' && (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm btn-success"
                          disabled={submitting}
                          onClick={async () => {
                            await reviewUploadedReceipt(viewingReceipt, 'approved');
                            setViewingReceipt(null);
                          }}
                        >
                          Approve Receipt
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          disabled={submitting}
                          onClick={async () => {
                            await reviewUploadedReceipt(viewingReceipt, 'rejected');
                            setViewingReceipt(null);
                          }}
                        >
                          Reject Receipt
                        </button>
                      </>
                    )}
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => setViewingReceipt(null)}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FineManagement;