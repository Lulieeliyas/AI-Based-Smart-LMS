import React, { useEffect, useRef, useState } from 'react';

const DashboardStats = ({ stats }) => {
  if (!stats) return null;

  const statCards = [
    { key: 'total_books', label: 'Total Books', description: 'Total book copies', value: stats.total_books, icon: 'bi-book', color: 'blue' },
    { key: 'available_books', label: 'Available Books', description: 'Currently on shelf', value: stats.available_books, icon: 'bi-book-half', color: 'green' },
    { key: 'borrowed_books', label: 'Borrowed Books', description: 'Currently on loan', value: stats.borrowed_books, icon: 'bi-journal-arrow-up', color: 'teal' },
    { key: 'overdue_books', label: 'Overdue Books', description: 'Past due date', value: stats.overdue_books, icon: 'bi-exclamation-circle', color: 'red' },
    { key: 'total_borrowings', label: 'Total Borrowings', description: 'All time records', value: stats.total_borrowings, icon: 'bi-arrow-left-right', color: 'purple' },
    { key: 'active_users', label: 'Active Users', description: 'Enabled accounts', value: stats.active_users, icon: 'bi-people', color: 'blue' },
    { key: 'total_categories', label: 'Book Categories', description: 'Available categories', value: stats.total_categories, icon: 'bi-grid', color: 'orange' },
    { key: 'total_digital_resources', label: 'Digital Resources', description: 'Digital collection', value: stats.total_digital_resources, icon: 'bi-file-earmark-pdf', color: 'teal' },
  ];

  return (
    <section className="admin-stats-section">
      <div className="admin-section-heading">
        <div>
          <h4>Library Overview</h4>
          <p>Live statistics pulled from your library database</p>
        </div>
        <span className="admin-live-indicator">
          <span /> Live data
        </span>
      </div>

      <div className="admin-stats-grid">
        {statCards.map((stat, i) => (
          <StatCard key={stat.key} stat={stat} index={i} />
        ))}
      </div>

      {Number(stats.total_fines ?? 0) > 0 && (
        <div className="admin-fines-summary">
          <div className="admin-fines-icon">
            <i className="bi bi-cash-coin" />
          </div>
          <div>
            <strong>Outstanding Fines</strong>
            <p>Unpaid and partially paid balances</p>
          </div>
          <strong className="admin-fines-amount">
            ETB {Number(stats.total_fines).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </strong>
        </div>
      )}
    </section>
  );
};

const StatCard = ({ stat, index }) => {
  const target = Number(stat.value ?? 0);
  const [display, setDisplay] = useState(0);
  const rafRef = useRef(null);

  useEffect(() => {
    const start = performance.now();
    const duration = 900;
    const from = 0;
    const to = target;

    const tick = (now) => {
      const p = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3); // ease-out cubic
      setDisplay(Math.round(from + (to - from) * eased));
      if (p < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [target]);

  return (
    <article
      className={`admin-stat-card stat-${stat.color}`}
      style={{ animationDelay: `${index * 0.06}s` }}
    >
      <div className="admin-stat-top">
        <div className="admin-stat-icon">
          <i className={`bi ${stat.icon}`} />
        </div>
        <span className="admin-stat-indicator">
          <i className="bi bi-graph-up-arrow" />
        </span>
      </div>
      <div className="admin-stat-value">{display.toLocaleString()}</div>
      <div className="admin-stat-label">{stat.label}</div>
      <p className="admin-stat-description">{stat.description}</p>
      <span className="admin-stat-shine" aria-hidden="true" />
    </article>
  );
};

export default DashboardStats;