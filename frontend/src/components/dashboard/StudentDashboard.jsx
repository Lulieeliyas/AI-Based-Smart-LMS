import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import DashboardStats from './DashboardStats';
import { toast } from 'react-toastify';
import RecentActivities from './RecentActivities';
import borrowingService from '../../services/borrowingService';
import recommendationService from '../../services/recommendationService';
import notificationService from '../../services/notificationService';
import './StudentDashboard.css';

// Reusable 3D Tilt Component
const TiltCard = ({ children, className = '' }) => {
  const cardRef = useRef(null);
  const [style, setStyle] = useState({});
  const [isHovered, setIsHovered] = useState(false);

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
    setIsHovered(false);
    setStyle({
      transform: 'perspective(1000px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)',
      transition: 'transform 0.4s ease-out',
      zIndex: 1,
    });
  };

  const handleMouseEnter = () => {
    setIsHovered(true);
  };

  return (
    <div
      ref={cardRef}
      className={`tilt-card ${className}`}
      style={style}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onMouseEnter={handleMouseEnter}
    >
      {children}
    </div>
  );
};

const StudentDashboard = () => {
    const { user } = useAuth();
const navigate = useNavigate();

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
        notificationsRes,
        borrowingsRes
      ] = await Promise.allSettled([
        borrowingService.getMyBorrowingStatistics(),
        recommendationService.getUserActivities(),
        recommendationService.getRecommendations(),
        notificationService.getNotifications(),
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

      if (notificationsRes.status === 'fulfilled') {
        const notifData = notificationsRes.value.data;
        let notifs = notifData?.results || notifData || [];
        if (!Array.isArray(notifs)) notifs = [];
        setNotifications(notifs.slice(0, 5));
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
      value: `$${stats?.total_fines?.toFixed(2) || '0.00'}`,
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
              <span className="sd-icon-chip">🔔</span> Notifications
            </h2>
            <Link to="/notifications" className="sd-link">View all →</Link>
          </div>

          {notifications.length > 0 ? (
            <ul className="sd-notif-list">
              {notifications.map((notif) => (
                <li key={notif.id} className="sd-notif-item">
                  <div className="sd-notif-dot"></div>
                  <div className="sd-notif-body">
                    <p className="sd-notif-message">{notif.message}</p>
                    <span className="sd-notif-time">
                      {notif.time_ago || new Date(notif.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="sd-empty">
              <div className="sd-empty-icon">🔕</div>
              <p>No new notifications</p>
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

    const [stats, setStats] = useState(null);
    const [activities, setActivities] = useState([]);
    const [recommendations, setRecommendations] = useState([]);
    const [notifications, setNotifications] = useState([]);
    const [recentBorrowings, setRecentBorrowings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState('');

    const fetchDashboardData = useCallback(async () => {
        setRefreshing(true);
        setError('');

        try {
            const [
                statsRes,
                activitiesRes,
                recommendationsRes,
                notificationsRes,
                borrowingsRes
            ] = await Promise.allSettled([
                borrowingService.getMyBorrowingStatistics(),
                recommendationService.getUserActivities(),
                recommendationService.getRecommendations(),
                notificationService.getNotifications(),
                borrowingService.getMyBorrowings()
            ]);

            // Process statistics
            let borrowings = [];

            if (borrowingsRes.status === 'fulfilled') {
                const borrowData = borrowingsRes.value.data;
                borrowings = borrowData?.results || borrowData || [];

                if (!Array.isArray(borrowings)) {
                    borrowings = [];
                }
            }

            if (statsRes.status === 'fulfilled') {
                setStats(statsRes.value.data);
            } else {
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
                    total_fines: borrowings.reduce(
                        (sum, b) => sum + (parseFloat(b.fine_amount) || 0),
                        0
                    )
                });
            }

            // Process activities
            if (activitiesRes.status === 'fulfilled') {
                const activitiesData = activitiesRes.value.data;

                setActivities(
                    Array.isArray(activitiesData)
                        ? activitiesData.slice(0, 5)
                        : []
                );
            }

            // Process recommendations
            if (recommendationsRes.status === 'fulfilled') {
                const recData = recommendationsRes.value.data;
                let recs = recData?.results || recData || [];

                if (!Array.isArray(recs)) recs = [];

                setRecommendations(recs.slice(0, 4));
            }

            // Process notifications
            if (notificationsRes.status === 'fulfilled') {
                const notifData = notificationsRes.value.data;
                let notifs = notifData?.results || notifData || [];

                if (!Array.isArray(notifs)) notifs = [];

                setNotifications(notifs.slice(0, 5));
            }

            // Process recent borrowings
            if (borrowingsRes.status === 'fulfilled') {
                setRecentBorrowings(borrowings.slice(0, 3));
            }

            const failedRequests = [
                statsRes,
                activitiesRes,
                recommendationsRes,
                notificationsRes,
                borrowingsRes
            ].filter(result => result.status === 'rejected');

            if (failedRequests.length > 0) {
                setError('Some dashboard data could not be loaded. Please try again.');
            }

        } catch (err) {
            console.error('Error fetching dashboard data:', err);
            setError('Some data could not be loaded. Please try again.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        fetchDashboardData();
    }, [fetchDashboardData]);

    const welcomeName =
        user?.first_name ||
        user?.username ||
        'Student';

    if (loading) {
        return (
            <div className="text-center mt-5">
                <div className="spinner-border text-primary" role="status">
                    <span className="visually-hidden">Loading...</span>
                </div>
                <p className="mt-2">Loading your dashboard...</p>
            </div>
        );
    }

    {/* Back Button */}
<div className="student-dashboard-back">
    <button
        type="button"
        className="student-back-button"
        onClick={handleGoBack}
    >
        <i className="bi bi-arrow-left"></i>
        Back
    </button>
</div>

    return (

      
        <div className="student-dashboard">

            {/* Green Welcome Panel */}
            <section className="admin-welcome student-welcome">
                <div className="admin-welcome-content">
                    <span className="admin-welcome-eyebrow">
                      STUDENT PORTAL
                      </span>

                    <h2>
                        Good day, {welcomeName}{' '}
                        <i
                            className="bi bi-mortarboard-fill admin-welcome-inline-icon"
                            aria-hidden="true"
                        />
                    </h2>

                    <p>
                        Explore library resources, discover books,
                        and manage your learning journey.
                    </p>
                </div>

                <button
                    type="button"
                    className="admin-welcome-refresh"
                    onClick={fetchDashboardData}
                    disabled={refreshing}
                >
                    <i
                        className={`bi ${
                            refreshing
                                ? 'bi-arrow-repeat'
                                : 'bi-arrow-clockwise'
                        }`}
                    />
                    {refreshing ? 'Refreshing...' : 'Refresh data'}
                </button>
            </section>

            {error && (
                <div className="alert alert-warning alert-dismissible fade show">
                    <i className="bi bi-exclamation-triangle me-2"></i>
                    {error}

                    <button
                        type="button"
                        className="btn-close"
                        onClick={() => setError('')}
                    ></button>
                </div>
            )}

            {/* Stats Cards */}
            <DashboardStats stats={stats} />

            {/* Quick Actions */}
            <div className="row mt-4">
                <div className="col-12">
                    <div className="card shadow-sm">
                        <div className="card-header bg-white">
                            <h5 className="mb-0">⚡ Quick Actions</h5>
                        </div>

                        <div className="card-body">
                            <div className="row g-3">
                                <div className="col-md-3 col-6">
                                    <Link
                                        to="/books"
                                        className="btn btn-primary w-100 py-3"
                                    >
                                        <i className="bi bi-search me-2"></i>
                                        Search Books
                                    </Link>
                                </div>

                                <div className="col-md-3 col-6">
                                    <Link
                                        to="/borrowings"
                                        className="btn btn-info w-100 py-3 text-white"
                                    >
                                        <i className="bi bi-journal-bookmark me-2"></i>
                                        My Borrowings
                                    </Link>
                                </div>

                                <div className="col-md-3 col-6">
                                    {/* Recommendations action remains unchanged */}
                                </div>

                                <div className="col-md-3 col-6">
                                    <Link
                                        to="/digital"
                                        className="btn btn-warning w-100 py-3"
                                    >
                                        <i className="bi bi-laptop me-2"></i>
                                        Digital Resources
                                    </Link>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Recent Borrowings & Notifications */}
            <div className="row mt-4">

                {/* Recent Borrowings */}
                <div className="col-md-7">
                    <div className="card shadow-sm h-100">
                        <div className="card-header bg-white d-flex justify-content-between align-items-center">
                            <h5 className="mb-0">📖 Recent Borrowings</h5>

                            <Link
                                to="/borrowings"
                                className="btn btn-sm btn-outline-primary"
                            >
                                View All
                            </Link>
                        </div>

                        <div className="card-body">
                            {recentBorrowings.length > 0 ? (
                                <div className="list-group list-group-flush">
                                    {recentBorrowings.map(borrowing => (
                                        <div
                                            key={borrowing.id}
                                            className="list-group-item px-0"
                                        >
                                            <div className="d-flex justify-content-between align-items-center">
                                                <div>
                                                    <h6 className="mb-1">
                                                        {borrowing.book_details?.title ||
                                                            borrowing.book?.title ||
                                                            'Unknown Book'}
                                                    </h6>

                                                    <small className="text-muted">
                                                        Due: {new Date(
                                                            borrowing.due_date
                                                        ).toLocaleDateString()}
                                                    </small>
                                                </div>

                                                <span
                                                    className={`badge bg-${
                                                        borrowing.status === 'returned'
                                                            ? 'success'
                                                            : borrowing.status === 'overdue'
                                                                ? 'danger'
                                                                : borrowing.status === 'borrowed'
                                                                    ? 'primary'
                                                                    : 'secondary'
                                                    }`}
                                                >
                                                    {borrowing.status}
                                                </span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-center py-4">
                                    <i className="bi bi-journal-x display-4 text-muted"></i>
                                    <p className="text-muted mt-2 mb-0">
                                        No recent borrowings
                                    </p>

                                    <Link
                                        to="/books"
                                        className="btn btn-sm btn-primary mt-2"
                                    >
                                        Browse Books
                                    </Link>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Notifications */}
                <div className="col-md-5">
                    <div className="card shadow-sm h-100">
                        <div className="card-header bg-white d-flex justify-content-between align-items-center">
                            <h5 className="mb-0">🔔 Notifications</h5>

                            <Link
                                to="/notifications"
                                className="btn btn-sm btn-link"
                            >
                                View All
                            </Link>
                        </div>

                        <div
                            className="card-body"
                            style={{
                                maxHeight: '300px',
                                overflowY: 'auto'
                            }}
                        >
                            {notifications.length > 0 ? (
                                notifications.map(notif => (
                                    <div
                                        key={notif.id}
                                        className="border-bottom py-2"
                                    >
                                        <small className="text-muted">
                                            {notif.time_ago ||
                                                new Date(
                                                    notif.created_at
                                                ).toLocaleDateString()}
                                        </small>

                                        <p className="mb-0 small">
                                            {notif.message}
                                        </p>
                                    </div>
                                ))
                            ) : (
                                <div className="text-center py-4">
                                    <i className="bi bi-bell-slash display-4 text-muted"></i>
                                    <p className="text-muted mt-2 mb-0">
                                        No new notifications
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Recommended Books */}
            <div className="row mt-4">
                <div className="col-12">
                    <div className="card shadow-sm">
                        <div className="card-header bg-white d-flex justify-content-between align-items-center">
                            <h5 className="mb-0">📚 Recommended for You</h5>

                            <Link
                                to="/recommendations"
                                className="btn btn-sm btn-outline-primary"
                            >
                                View All
                            </Link>
                        </div>

                        <div className="card-body">
                            {recommendations.length > 0 ? (
                                <div className="row">
                                    {recommendations.map(rec => (
                                        <div
                                            key={rec.id || rec.book?.id}
                                            className="col-md-3 col-sm-6 mb-3"
                                        >
                                            <div className="card h-100 shadow-sm card-hover">
                                                <div className="card-body d-flex flex-column">
                                                    <div
                                                        className="text-center mb-2"
                                                        style={{ fontSize: '2.5rem' }}
                                                    >
                                                        📖
                                                    </div>

                                                    <h6
                                                        className="card-title text-truncate fw-bold"
                                                        title={rec.book?.title || rec.title}
                                                    >
                                                        {rec.book?.title ||
                                                            rec.title ||
                                                            'Unknown Book'}
                                                    </h6>

                                                    <p className="card-text text-muted small mb-1 text-truncate">
                                                        {rec.book?.author ||
                                                            rec.author ||
                                                            'Unknown Author'}
                                                    </p>

                                                    {rec.reason && (
                                                        <p
                                                            className="card-text small text-secondary fst-italic mb-2 text-truncate"
                                                            title={rec.reason}
                                                            style={{ fontSize: '0.75rem' }}
                                                        >
                                                            💡 {rec.reason}
                                                        </p>
                                                    )}

                                                    <div className="mt-auto">
                                                        {rec.score && (
                                                            <span className="badge bg-info mb-2">
                                                                Match: {(rec.score * 100).toFixed(0)}%
                                                            </span>
                                                        )}

                                                        <Link
                                                            to={`/books/${rec.book?.id || rec.id}`}
                                                            className="btn btn-sm btn-outline-primary w-100"
                                                        >
                                                            View Book
                                                        </Link>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-center py-4">
                                    <i className="bi bi-stars display-4 text-muted"></i>
                                    <p className="text-muted mt-2">
                                        No recommendations yet. Start borrowing books!
                                    </p>

                                    <Link
                                        to="/books"
                                        className="btn btn-primary"
                                    >
                                        Browse Books
                                    </Link>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Recent Activities */}
            {activities.length > 0 && (
                <div className="row mt-4">
                    <div className="col-12">
                        <div className="card shadow-sm">
                            <div className="card-header bg-white">
                                <h5 className="mb-0">📋 Recent Activities</h5>
                            </div>

                            <div className="card-body">
                                <RecentActivities activities={activities} />
                            </div>
                        </div>
                    </div>
                </div>
            )}

        </div>
    );
};

export default StudentDashboard;
