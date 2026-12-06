import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useNotifications } from '../../context/NotificationContext';
import RecentActivities from './RecentActivities';
import borrowingService from '../../services/borrowingService';
import recommendationService from '../../services/recommendationService';
import {
  formatRelativeTime,
  translateNotification,
} from '../../utils/notificationUtils';
import './StudentDashboard.css';

// Reusable 3D Tilt Component
const TiltCard = ({ children, className = '' }) => {
  const cardRef = useRef(null);
  const [style, setStyle] = useState({});

  const handleMouseMove = (e) => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    // Calculate rotation (max 10 degrees)
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const rotateX = ((y - centerY) / centerY) * -10;
    const rotateY = ((x - centerX) / centerX) * 10;

    setStyle({
      transform: `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale3d(1.02, 1.02, 1.02)`,
      transition: 'transform 0.1s ease-out',
      zIndex: 10,
    });
  };

  const handleMouseLeave = () => {
    setStyle({
      transform: 'perspective(1000px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)',
      transition: 'transform 0.4s ease-out',
      zIndex: 1,
    });
  };

  return (
    <div
      ref={cardRef}
      className={`tilt-card ${className}`}
      style={style}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {children}
    </div>
  );
};

const StudentDashboard = () => {
    const { user } = useAuth();
    const { language, t } = useLanguage();
    const {
      notifications: liveNotifications,
      openNotification,
    } = useNotifications();

    const [stats, setStats] = useState(null);
    const [activities, setActivities] = useState([]);
    const [recommendations, setRecommendations] = useState([]);
    const [recentBorrowings, setRecentBorrowings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    setLoading(true);
    setError('');

    try {
      const [
        statsRes,
        activitiesRes,
        recommendationsRes,
        borrowingsRes
      ] = await Promise.allSettled([
        borrowingService.getMyBorrowingStatistics(),
        recommendationService.getUserActivities(),
        recommendationService.getRecommendations(),
        borrowingService.getMyBorrowings()
      ]);

      if (statsRes.status === 'fulfilled') {
        setStats(statsRes.value.data);
      } else {
        const borrowings = borrowingsRes.status === 'fulfilled'
          ? (borrowingsRes.value.data?.results || borrowingsRes.value.data || [])
          : [];

        setStats({
          total_borrowings: borrowings.length,
          active_borrowings: borrowings.filter(b =>
            ['borrowed', 'renewed', 'overdue'].includes(b.status)
          ).length,
          overdue_borrowings: borrowings.filter(b =>
            b.is_overdue || b.status === 'overdue'
          ).length,
          returned_borrowings: borrowings.filter(b =>
            b.status === 'returned'
          ).length,
          total_fines: borrowings.reduce((sum, b) =>
            sum + (parseFloat(b.fine_amount) || 0), 0
          ),
        });
      }

      if (activitiesRes.status === 'fulfilled') {
        const activitiesData = activitiesRes.value.data;
        setActivities(Array.isArray(activitiesData) ? activitiesData.slice(0, 5) : []);
      }

      if (recommendationsRes.status === 'fulfilled') {
        const recData = recommendationsRes.value.data;
        let recs = recData?.results || recData || [];
        if (!Array.isArray(recs)) recs = [];
        setRecommendations(recs.slice(0, 4));
      }

      if (borrowingsRes.status === 'fulfilled') {
        const borrowData = borrowingsRes.value.data;
        let borrowings = borrowData?.results || borrowData || [];
        if (!Array.isArray(borrowings)) borrowings = [];
        setRecentBorrowings(borrowings.slice(0, 3));
      }

    } catch (err) {
      console.error('Error fetching dashboard data:', err);
      setError('Some data could not be loaded. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const getStatusStyle = (status) => {
    const styles = {
      returned: { background: 'rgba(16, 185, 129, 0.12)', color: '#059669' },
      overdue: { background: 'rgba(239, 68, 68, 0.12)', color: '#dc2626' },
      borrowed: { background: 'rgba(59, 130, 246, 0.12)', color: '#2563eb' },
      renewed: { background: 'rgba(139, 92, 246, 0.12)', color: '#7c3aed' },
    };
    return styles[status] || { background: 'rgba(107, 114, 128, 0.12)', color: '#4b5563' };
  };

  if (loading) {
    return (
      <div className="sd-loading">
        <div className="sd-spinner"></div>
        <p>Loading your dashboard...</p>
      </div>
    );
  }

  const firstName = user?.first_name || user?.username || 'Student';

  const studentStats = [
    {
      label: 'Total Borrowed',
      value: stats?.total_borrowings || 0,
      icon: 'bi-journal-bookmark',
      color: 'blue',
      desc: 'All-time books borrowed'
    },
    {
      label: 'Active Loans',
      value: stats?.active_borrowings || 0,
      icon: 'bi-book',
      color: 'teal',
      desc: 'Currently reading'
    },
    {
      label: 'Overdue',
      value: stats?.overdue_borrowings || 0,
      icon: 'bi-exclamation-triangle',
      color: 'red',
      desc: 'Needs immediate return'
    },
    {
      label: 'Total Fines',
      value: `$${Number(stats?.total_fines ?? 0).toFixed(2)}`,
      icon: 'bi-cash-coin',
      color: 'amber',
      desc: 'Outstanding balance'
    }
  ];

  return (
    <div className="sd-container">
      {/* Welcome Hero */}
      <section className="sd-hero">
        <div className="sd-hero-content">
          <span className="sd-hero-eyebrow">Student Dashboard</span>
          <h1 className="sd-hero-title">
            Welcome back, <span className="sd-gradient-text">{firstName}</span> 👋
          </h1>
          <p className="sd-hero-subtitle">
            Discover new books, track your borrowings, and explore personalized picks curated just for you.
          </p>
          <div className="sd-hero-actions">
            <Link to="/books" className="sd-btn sd-btn-primary">
              <i className="bi bi-search"></i> Browse Library
            </Link>
            <Link to="/borrowings" className="sd-btn sd-btn-ghost">
              <i className="bi bi-journal-bookmark"></i> My Borrowings
            </Link>
          </div>
        </div>
        <div className="sd-hero-visual">
          <div className="sd-hero-orb sd-orb-1"></div>
          <div className="sd-hero-orb sd-orb-2"></div>
          <div className="sd-hero-emoji">📚</div>
        </div>
      </section>

      {error && (
        <div className="sd-alert" role="alert">
          <i className="bi bi-exclamation-triangle-fill"></i>
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss">
            <i className="bi bi-x-lg"></i>
          </button>
        </div>
      )}

      {/* 3D Stats Grid */}
      <section className="sd-section sd-stats-grid">
        {studentStats.map((stat, idx) => (
          <TiltCard key={idx} className="sd-stat-card">
            <div className={`sd-stat-icon sd-stat-${stat.color}`}>
              <i className={`bi ${stat.icon}`}></i>
            </div>
            <div className="sd-stat-content">
              <h3 className="sd-stat-value">{stat.value}</h3>
              <p className="sd-stat-label">{stat.label}</p>
              <p className="sd-stat-desc">{stat.desc}</p>
            </div>
          </TiltCard>
        ))}
      </section>

      {/* Quick Actions */}
      <section className="sd-section">
        <div className="sd-card">
          <div className="sd-card-header">
            <h2 className="sd-card-title">
              <span className="sd-icon-chip">⚡</span> Quick Actions
            </h2>
          </div>
          <div className="sd-actions-grid">
            <Link to="/books" className="sd-action sd-action-blue">
              <div className="sd-action-icon"><i className="bi bi-search"></i></div>
              <div>
                <div className="sd-action-title">Search Books</div>
                <div className="sd-action-desc">Find your next read</div>
              </div>
            </Link>
            <Link to="/borrowings" className="sd-action sd-action-teal">
              <div className="sd-action-icon"><i className="bi bi-journal-bookmark"></i></div>
              <div>
                <div className="sd-action-title">My Borrowings</div>
                <div className="sd-action-desc">Track loans & dues</div>
              </div>
            </Link>
            <Link to="/digital" className="sd-action sd-action-amber">
              <div className="sd-action-icon"><i className="bi bi-laptop"></i></div>
              <div>
                <div className="sd-action-title">Digital Resources</div>
                <div className="sd-action-desc">E-books & journals</div>
              </div>
            </Link>
            <Link to="/notifications" className="sd-action sd-action-purple">
              <div className="sd-action-icon"><i className="bi bi-bell"></i></div>
              <div>
                <div className="sd-action-title">Notifications</div>
                <div className="sd-action-desc">Stay updated</div>
              </div>
            </Link>
          </div>
        </div>
      </section>

      {/* Recent Borrowings & Notifications */}
      <section className="sd-section sd-two-col">
        {/* Recent Borrowings */}
        <div className="sd-card">
          <div className="sd-card-header">
            <h2 className="sd-card-title">
              <span className="sd-icon-chip">📖</span> Recent Borrowings
            </h2>
            <Link to="/borrowings" className="sd-link">View all →</Link>
          </div>

          {recentBorrowings.length > 0 ? (
            <ul className="sd-borrow-list">
              {recentBorrowings.map((borrowing) => (
                <li key={borrowing.id} className="sd-borrow-item">
                  <div className="sd-borrow-cover">📕</div>
                  <div className="sd-borrow-info">
                    <div className="sd-borrow-title">
                      {borrowing.book_details?.title || borrowing.book?.title || 'Unknown Book'}
                    </div>
                    <div className="sd-borrow-meta">
                      <i className="bi bi-calendar3"></i>
                      Due {new Date(borrowing.due_date).toLocaleDateString(undefined, {
                        month: 'short', day: 'numeric', year: 'numeric'
                      })}
                    </div>
                  </div>
                  <span
                    className="sd-badge"
                    style={getStatusStyle(borrowing.status)}
                  >
                    {borrowing.status}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="sd-empty">
              <div className="sd-empty-icon">📭</div>
              <p>No recent borrowings</p>
              <Link to="/books" className="sd-btn sd-btn-primary sd-btn-sm">
                Browse Books
              </Link>
            </div>
          )}
        </div>

        {/* Notifications */}
        <div className="sd-card">
          <div className="sd-card-header">
            <h2 className="sd-card-title">
              <span className="sd-icon-chip">🔔</span> {t('notifications.title')}
            </h2>
            <Link to="/notifications" className="sd-link">{t('notifications.viewAll')} →</Link>
          </div>

          {liveNotifications.length > 0 ? (
            <ul className="sd-notif-list">
              {liveNotifications.slice(0, 5).map((notif) => {
                const { title, message } = translateNotification(notif, language);
                return (
                  <li
                    key={notif.id}
                    className="sd-notif-item"
                    style={{ cursor: 'pointer', opacity: notif.is_read ? 0.75 : 1 }}
                    onClick={() => openNotification(notif)}
                  >
                    <div
                      className="sd-notif-dot"
                      style={{
                        backgroundColor: notif.is_read ? '#94a3b8' : undefined,
                      }}
                    ></div>
                    <div className="sd-notif-body">
                      <div className="fw-semibold small">{title}</div>
                      <p className="sd-notif-message">{message}</p>
                      <span className="sd-notif-time">
                        {formatRelativeTime(notif.created_at, language)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="sd-empty">
              <div className="sd-empty-icon">🔕</div>
              <p>{t('notifications.emptyTitle')}</p>
            </div>
          )}
        </div>
      </section>

      {/* Recommendations */}
      <section className="sd-section">
        <div className="sd-card">
          <div className="sd-card-header">
            <h2 className="sd-card-title">
              <span className="sd-icon-chip">✨</span> Recommended for You
            </h2>
            <Link to="/recommendations" className="sd-link">View all →</Link>
          </div>

          {recommendations.length > 0 ? (
            <div className="sd-rec-grid">
              {recommendations.map((rec) => {
                const bookId = rec.book?.id || rec.id;
                const title = rec.book?.title || rec.title || 'Unknown Book';
                const author = rec.book?.author || rec.author || 'Unknown Author';

                return (
                  <div key={bookId} className="sd-rec-card">
                    <div className="sd-rec-cover">
                      <span>📘</span>
                      {rec.score && (
                        <span className="sd-rec-score">
                          {(rec.score * 100).toFixed(0)}% match
                        </span>
                      )}
                    </div>
                    <div className="sd-rec-body">
                      <h3 className="sd-rec-title" title={title}>{title}</h3>
                      <p className="sd-rec-author">{author}</p>
                      {rec.reason && (
                        <p className="sd-rec-reason" title={rec.reason}>
                          💡 {rec.reason}
                        </p>
                      )}
                      <Link to={`/books/${bookId}`} className="sd-btn sd-btn-outline sd-btn-sm sd-mt-auto">
                        View Book
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="sd-empty">
              <div className="sd-empty-icon">🌟</div>
              <p>No recommendations yet. Start borrowing books!</p>
              <Link to="/books" className="sd-btn sd-btn-primary sd-btn-sm">
                Browse Books
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* Recent Activities */}
      {activities.length > 0 && (
        <section className="sd-section">
          <div className="sd-card">
            <div className="sd-card-header">
              <h2 className="sd-card-title">
                <span className="sd-icon-chip">📋</span> Recent Activities
              </h2>
            </div>
            <RecentActivities activities={activities} />
          </div>
        </section>
      )}
    </div>
  );
};

export default StudentDashboard;
