import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import fineService from '../../services/fineService';
import './FineManagement.css';

export default function PaymentResult() {
  const [searchParams] = useSearchParams();
  const txRef = searchParams.get('tx_ref') || searchParams.get('trx_ref') || '';

  const [status, setStatus] = useState(txRef ? 'verifying' : 'missing');
  const [payment, setPayment] = useState(null);
  const [message, setMessage] = useState('');

  const verify = async () => {
    if (!txRef) {
      setStatus('missing');
      setMessage('No transaction reference was provided in the callback URL.');
      return;
    }

    setStatus('verifying');
    setMessage('');
    try {
      const response = await fineService.verifyPayment({ tx_ref: txRef });
      const data = response?.data ?? response;
      setPayment(data?.payment || null);
      setMessage(data?.message || 'Your Chapa payment has been verified.');
      setStatus('success');
    } catch (error) {
      setMessage(
        error.response?.data?.detail ||
          error.response?.data?.message ||
          'We could not verify this payment yet. If Chapa debited your account, please retry verification.'
      );
      setStatus('error');
    }
  };

  useEffect(() => {
    verify();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txRef]);

  return (
    <div className="fine-management">
      <div className="fine-management-inner" style={{ maxWidth: 640, margin: '2rem auto' }}>
        <section className="fm-panel" style={{ textAlign: 'center', padding: '2rem' }}>
          {status === 'verifying' && (
            <>
              <div className="spinner-border text-primary mb-3" role="status" />
              <h2>Verifying Chapa Payment...</h2>
              <p className="text-muted">Transaction Reference: <code>{txRef}</code></p>
            </>
          )}

          {status === 'success' && (
            <>
              <i className="bi bi-check-circle-fill text-success" style={{ fontSize: '3rem' }} />
              <h2 className="mt-3">Payment Verified</h2>
              <p className="text-muted">{message}</p>
              {payment && (
                <div className="text-start bg-light p-3 rounded mb-4">
                  <div><strong>Reference:</strong> {payment.tx_ref}</div>
                  <div><strong>Amount:</strong> ETB {Number(payment.amount || 0).toFixed(2)}</div>
                  <div><strong>Provider:</strong> {payment.provider || 'Chapa'}</div>
                  <div><strong>Status:</strong> {payment.status}</div>
                </div>
              )}
              <div className="d-flex gap-2 justify-content-center">
                <Link to="/fines" className="btn btn-primary">
                  View Fine Management
                </Link>
                <Link to="/borrowings" className="btn btn-outline-secondary">
                  My Borrowings
                </Link>
              </div>
            </>
          )}

          {(status === 'error' || status === 'missing') && (
            <>
              <i className="bi bi-exclamation-triangle-fill text-warning" style={{ fontSize: '3rem' }} />
              <h2 className="mt-3">
                {status === 'missing' ? 'Missing Transaction Reference' : 'Verification Incomplete'}
              </h2>
              <p className="text-muted">{message}</p>
              <div className="d-flex gap-2 justify-content-center mt-3">
                {txRef && (
                  <button type="button" className="btn btn-primary" onClick={verify}>
                    Retry Verification
                  </button>
                )}
                <Link to="/fines" className="btn btn-outline-secondary">
                  Back to Fine Management
                </Link>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
