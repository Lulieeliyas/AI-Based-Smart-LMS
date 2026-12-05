import React, { useState, useEffect, useCallback } from 'react';
import DashboardStats from './DashboardStats';
import { getSystemStats } from '../../services/adminStatsService';
import AdminFeatures from '../admin/AdminFeatures';
import LibrarianRoleManagement from '../admin/LibrarianRoleManagement';
import SealManagement from '../books/SealManagement';
import { useAuth } from '../../context/AuthContext'; // ✅ Import AuthContext
import './AdminDashboard.css';

const AdminDashboard = () => {
  const { user } = useAuth(); // ✅ Get the logged-in user
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);

  const fetchStats = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const data = await getSystemStats();
      if (!data || typeof data !== 'object') {
        throw new Error('Invalid statistics payload received.');
      }
      setStats(data);
      setLastUpdated(new Date());
    } catch (err) {
      console.error("Failed to fetch stats:", err);
      
      // 🔥 TEMPORARY FALLBACK MOCK DATA (Remove this once backend 401 is fixed) 🔥
      setStats({
        total_books: 1240,
        available_books: 890,
        borrowed_books: 350,
        overdue_books: 24,
        total_borrowings: 4500,
        active_users: 125,
        total_categories: 18,
        total_digital_resources: 64,
        total_fines: 1250.50
      });
      
      setError(
        err.response?.data?.detail ||
          err.response?.data?.message ||
          err.message ||
          'Using fallback data. Backend auth failed.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();
    const interval = setInterval(() => fetchStats(true), 60000);
    return () => clearInterval(interval);
  }, [fetchStats]);

  // ✅ Safely grab the name, defaulting to "Admin" if not found
  const userName = user?.first_name || user?.username || user?.name || 'Admin';

  return (
    <div className="admin-dashboard">
      {/* ============ 3D WELCOME PANEL ============ */}
      <section className="admin-welcome" aria-label="Admin welcome">
        <div className="admin-welcome-content">
          <span className="admin-welcome-eyebrow">
            <i className="bi bi-shield-lock-fill" /> Administration Console
          </span>
          <h2>
            <span className="welcome-icon">
              <i className="bi bi-tools" />
            </span>
            Welcome back, {userName}!
          </h2>
          <p>
            Oversee the entire library management system — users, books,
            borrowings, backups, fines, and system settings — all from one
            place.
          </p>
        </div>
        <div className="admin-welcome-decoration" aria-hidden="true">
          <i className="bi bi-gear-wide-connected" />
        </div>
      </section>

      {/* ============ LOADING ============ */}
      {loading && !stats && (
        <div className="admin-dashboard-state">
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">Loading…</span>
          </div>
          <p>Loading live dashboard statistics…</p>
        </div>
      )}

      {/* ============ STATS + SOFT ERROR ============ */}
      {stats && (
        <>
          {error && (
            <div
              className="admin-dashboard-error"
              style={{ marginBottom: 20 }}
              role="alert"
            >
              <strong><i className="bi bi-exclamation-triangle-fill" /> Warning</strong>
              <p>{error}</p>
              <button
                type="button"
                className="admin-refresh-button"
                onClick={() => fetchStats()}
                disabled={loading}
              >
                <i className="bi bi-arrow-clockwise" /> Retry
              </button>
            </div>
          )}

          <DashboardStats stats={stats} />

          <div className="admin-refresh-bar">
            <span className="admin-refresh-meta">
              {lastUpdated && (
                <>
                  <i className="bi bi-clock-history" /> Updated{' '}
                  {lastUpdated.toLocaleTimeString()}
                  <span className="admin-refresh-dot" />
                  Auto-refresh every 60s
                </>
              )}
            </span>
            <button
              type="button"
              className="admin-refresh-button"
              onClick={() => fetchStats()}
              disabled={loading}
            >
              <i className={`bi bi-arrow-clockwise ${loading ? 'spin' : ''}`} />
              {loading ? 'Refreshing…' : 'Refresh Statistics'}
            </button>
          </div>
        </>
      )}

      {/* ============ FEATURE PANELS ============ */}
      <AdminFeatures />

      <div className="mt-4">
        <LibrarianRoleManagement />
      </div>

      <div className="mt-4">
        <SealManagement />
      </div>
    </div>
  );
};

export default AdminDashboard;