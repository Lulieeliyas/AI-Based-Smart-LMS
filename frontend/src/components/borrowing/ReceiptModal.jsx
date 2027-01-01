import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';

function renderReceiptCanvas(receipt) {
  const width = 760;
  const payments = Array.isArray(receipt.payments) ? receipt.payments : [];
  const height = 620 + (payments.length > 0 ? 50 + payments.length * 26 : 0);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Header banner
  ctx.fillStyle = '#0f2942';
  ctx.fillRect(0, 0, width, 108);

  ctx.fillStyle = '#99f6e4';
  ctx.font = 'bold 13px Inter, Arial, sans-serif';
  ctx.fillText('AI LIBRARY MANAGEMENT SYSTEM • OFFICIAL RECEIPT', 36, 36);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px Inter, Arial, sans-serif';
  ctx.fillText(`Receipt ${receipt.receipt_id || ''}`, 36, 72);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '13px Inter, Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`Generated: ${new Date().toLocaleDateString()}`, width - 36, 72);
  ctx.textAlign = 'left';

  let y = 142;
  const drawSectionTitle = (title) => {
    ctx.fillStyle = '#0f766e';
    ctx.font = 'bold 12px Inter, Arial, sans-serif';
    ctx.fillText(title.toUpperCase(), 36, y);
    y += 10;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(36, y);
    ctx.lineTo(width - 36, y);
    ctx.stroke();
    y += 24;
  };

  const drawRow = (label, value, valueColor = '#0f172a') => {
    ctx.fillStyle = '#64748b';
    ctx.font = '600 14px Inter, Arial, sans-serif';
    ctx.fillText(label, 36, y);
    ctx.fillStyle = valueColor;
    ctx.font = 'bold 14px Inter, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(value ?? '—'), width - 36, y);
    ctx.textAlign = 'left';
    y += 28;
  };

  drawSectionTitle('Borrower Information');
  drawRow('Full Name', receipt.issued_to?.name || receipt.issued_to?.username || '—');
  drawRow('Username', receipt.issued_to?.username || '—');
  drawRow('Student / Borrower ID', receipt.issued_to?.student_id || '—');

  y += 10;
  drawSectionTitle('Book & Borrowing Details');
  drawRow('Book Title', receipt.book?.title || '—');
  drawRow('Author / ISBN', `${receipt.book?.author || '—'} • ${receipt.book?.isbn || `#${receipt.book?.id || ''}`}`);
  drawRow('Borrowing Date', receipt.issue_date || '—');
  drawRow('Expected Return Date', receipt.due_date || '—');
  drawRow('Actual Return Date', receipt.return_date || 'Not yet returned');
  drawRow('Status', String(receipt.status || '—').replaceAll('_', ' ').toUpperCase());

  y += 10;
  drawSectionTitle('Fines & Inspection');
  drawRow('Overdue Fine', `ETB ${Number(receipt.overdue_fine || 0).toFixed(2)}`);
  drawRow('Damage Status', String(receipt.damage_status || 'none').toUpperCase());
  drawRow('Damage Fine', `ETB ${Number(receipt.damage_fine || 0).toFixed(2)}`);
  drawRow('Confirmed By', receipt.confirmed_by || '—');

  if (payments.length > 0) {
    y += 10;
    drawSectionTitle('Payments');
    payments.forEach((p) => {
      drawRow(
        `${p.provider || 'Payment'} (${p.tx_ref || p.id})`,
        `ETB ${Number(p.amount || 0).toFixed(2)} • ${p.status || ''}`,
        '#047857'
      );
    });
  }

  // Footer
  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px Inter, Arial, sans-serif';
  ctx.fillText('Thank you for using the AI Library Management System.', 36, height - 24);

  return canvas;
}

export default function ReceiptModal({ receipt, onClose }) {
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    if (!receipt) return undefined;
    const canvas = renderReceiptCanvas(receipt);
    const dataUrl = canvas.toDataURL('image/png');
    setPreviewUrl(dataUrl);
    return undefined;
  }, [receipt]);

  if (!receipt) return null;

  const receiptId = receipt.receipt_id || 'receipt';

  const handleDownloadImage = (format) => {
    try {
      const canvas = renderReceiptCanvas(receipt);
      const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
      const dataUrl = canvas.toDataURL(mime, 0.95);
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `receipt-${receiptId}.${format}`;
      link.click();
      toast.success(`Receipt downloaded as ${format.toUpperCase()}.`);
    } catch {
      toast.error(`Failed to export receipt as ${format.toUpperCase()}.`);
    }
  };

  const handlePrint = () => {
    if (!previewUrl) return;
    const win = window.open('', '_blank', 'width=820,height=720');
    if (!win) {
      toast.error('Please allow pop-ups to print or save as PDF.');
      return;
    }
    win.document.write(
      `<!doctype html><html><head><title>Receipt ${receiptId}</title></head>` +
        `<body style="margin:0;display:flex;justify-content:center;background:#fff;">` +
        `<img src="${previewUrl}" style="max-width:100%;height:auto;" onload="window.print();" />` +
        `</body></html>`
    );
    win.document.close();
  };

  return (
    <div
      className="brp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="brp-modal-card"
        style={{ maxWidth: 820 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="brp-modal-header">
          <div>
            <h5 className="mb-0 fw-bold">
              <i className="bi bi-receipt me-2" />
              Receipt {receiptId}
            </h5>
            <small className="text-white-50">
              View or download receipt as PNG, JPG, or Print/PDF
            </small>
          </div>
          <button
            type="button"
            className="btn-close btn-close-white"
            onClick={onClose}
            aria-label="Close receipt"
          />
        </div>

        <div className="brp-modal-body text-center bg-light">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={`Receipt ${receiptId}`}
              className="img-fluid rounded border shadow-sm bg-white"
              style={{ maxHeight: '62vh', objectFit: 'contain' }}
            />
          ) : (
            <div className="py-5 text-muted">Generating receipt preview…</div>
          )}
        </div>

        <div className="d-flex flex-wrap justify-content-end gap-2 p-3 border-top bg-white">
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            onClick={onClose}
          >
            Close
          </button>
          <button
            type="button"
            className="btn btn-outline-dark btn-sm"
            onClick={handlePrint}
          >
            <i className="bi bi-printer me-1" /> Print / PDF
          </button>
          <button
            type="button"
            className="btn btn-outline-primary btn-sm"
            onClick={() => handleDownloadImage('jpg')}
          >
            <i className="bi bi-file-earmark-image me-1" /> Download JPG
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => handleDownloadImage('png')}
          >
            <i className="bi bi-download me-1" /> Download PNG
          </button>
        </div>
      </div>
    </div>
  );
}
