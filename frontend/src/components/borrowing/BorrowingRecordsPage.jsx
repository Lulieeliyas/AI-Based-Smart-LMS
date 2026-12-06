import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import borrowingService from "../../services/borrowingService";
import { toast } from 'react-toastify';

const unwrap = (r) => r?.data?.results || r?.data || [];

export default function BorrowingRecordsPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  const load = async () => {
    setLoading(true);
    try {
      const res = await borrowingService.getAllBorrowings();
      setRows(unwrap(res));
    } catch {
      toast.error('Failed to load borrowing records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const filtered = filter === 'all'
    ? rows
    : rows.filter(r => r.status === filter);

  const downloadReceipt = async (id) => {
    try {
      const res = await borrowingService.getReceipt(id);
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `receipt-BR-${id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Could not fetch receipt.');
    }
  };

  if (loading) return <div className="text-center p-5">Loading records…</div>;

  return (
    <div className="container py-4">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h2 className="mb-0">Borrowing Records</h2>
        <select
          className="form-select w-auto"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">All</option>
          <option value="issued">Issued</option>
          <option value="overdue">Overdue</option>
          <option value="returned">Returned</option>
          <option value="pending">Pending</option>
          <option value="awaiting_payment">Awaiting Payment</option>
          <option value="ready_to_return">Ready to Return</option>
        </select>
      </div>

      <div className="table-responsive">
      <table className="table table-sm table-striped align-middle">
        <thead>
          <tr>
            <th>#</th><th>Book</th><th>Member</th><th>Issued</th>
            <th>Due</th><th>Returned</th><th>Status</th>
            <th>Fine</th><th>Damage</th><th>Confirmed by</th><th>Receipt</th>
          </tr>
        </thead>
        <tbody>
          {filtered.map(r => (
            <tr key={r.id}>
              <td>{r.id}</td>
              <td>{r.book?.title || r.book_details?.title}</td>
              <td>{r.username || r.user_details?.username}</td>
              <td>{r.issue_date}</td>
              <td>{r.due_date}</td>
              <td>{r.return_date || '—'}</td>
              <td><span className="badge bg-secondary">{r.status}</span></td>
              <td>{r.fine}</td>
              <td>{r.damage_status}</td>
              <td>{r.return_confirmed_by_name || '—'}</td>
              <td>
                <button
                  className="btn btn-sm btn-outline-primary"
                  onClick={() => downloadReceipt(r.id)}
                >
                  Receipt
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}