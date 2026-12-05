// frontend/src/components/public/PublicDashboardParts.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';

/* ---------- Section Header ---------- */
export const SectionHeader = ({ eyebrow, title, subtitle, action }) => (
  <div className="d-flex justify-content-between align-items-end flex-wrap gap-2 mb-4">
    <div>
      {eyebrow && <span className="pd-eyebrow">{eyebrow}</span>}
      <h2 className="pd-section-title mb-0">{title}</h2>
      {subtitle && <p className="pd-section-sub mb-0 mt-1">{subtitle}</p>}
    </div>
    {action}
  </div>
);

/* ---------- Stat Card ---------- */
export const StatCard = ({ icon, value, label, variant = 'blue', delay = 0 }) => (
  <motion.div
    initial={{ opacity: 0, y: 20 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, amount: 0.4 }}
    transition={{ delay, duration: 0.4 }}
    className="pd-stat-card"
  >
    <div className={`pd-stat-icon pd-stat-icon--${variant}`}>
      <i className={`bi ${icon}`} />
    </div>
    <div>
      <p className="pd-stat-value">{value ?? '—'}</p>
      <span className="pd-stat-label">{label}</span>
    </div>
  </motion.div>
);

/* ---------- Book Card ---------- */
export const BookCard = ({ book, onRead, delay = 0, showDescription = false }) => (
  <motion.div
    initial={{ opacity: 0, y: 24 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, amount: 0.2 }}
    transition={{ delay, duration: 0.4 }}
    className="pd-book-card"
  >
    <div className="pd-book-cover">
      {book.cover_image ? (
        <img src={book.cover_image} alt={book.title} loading="lazy" />
      ) : (
        <div className="pd-book-cover-placeholder">📖</div>
      )}
      <span className="pd-access-badge">
        <i className="bi bi-globe" /> Open Access
      </span>
    </div>
    <div className="pd-book-body">
      <h3 className="pd-book-title" title={book.title}>{book.title}</h3>
      <p className="pd-book-author">by {book.author || 'Unknown Author'}</p>
      <div className="pd-book-meta">
        <span className="pd-chip">
          <i className="bi bi-tag" /> {book.category_name || 'General'}
        </span>
        {(book.shelf_details?.shelf_number || book.shelf_number) && (
          <span className="pd-chip pd-chip--shelf" title={book.shelf_details?.section_name || book.section_name || ''}>
            <i className="bi bi-bookshelf" />{' '}
            {book.shelf_details?.section_name || book.section_name
              ? `${book.shelf_details?.section_name || book.section_name} • `
              : ''}
            {book.shelf_details?.shelf_number || book.shelf_number}
          </span>
        )}
      </div>
      {showDescription && book.description && (
        <p className="pd-book-author mb-2" style={{
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
          overflow: 'hidden'
        }}>{book.description}</p>
      )}
      <div className="pd-book-actions">
        <button type="button" className="pd-btn pd-btn--primary" onClick={() => onRead?.(book)}>
          <i className="bi bi-book-half" /> Read Now
        </button>
        <Link to={`/public/books/${book.id}`} className="pd-btn pd-btn--ghost">
          Details
        </Link>
      </div>
    </div>
  </motion.div>
);

/* ---------- Book Card Skeleton ---------- */
export const BookSkeleton = () => (
  <div className="pd-book-card">
    <div className="pd-skeleton" style={{ height: 210 }} />
    <div className="pd-book-body">
      <div className="pd-skeleton mb-2" style={{ height: 16, width: '85%' }} />
      <div className="pd-skeleton mb-3" style={{ height: 12, width: '55%' }} />
      <div className="pd-skeleton mb-3" style={{ height: 22, width: '40%' }} />
      <div className="pd-skeleton" style={{ height: 34 }} />
    </div>
  </div>
);

/* ---------- Category Card ---------- */
const CATEGORY_ICONS = {
  programming: 'bi-code-slash',
  'artificial intelligence': 'bi-cpu',
  'computer science': 'bi-pc-display',
  database: 'bi-database',
  networking: 'bi-diagram-3',
  software: 'bi-braces',
  mathematics: 'bi-calculator',
  'information technology': 'bi-router',
  general: 'bi-journal-bookmark',
};

const iconForCategory = (name = '') => {
  const key = name.toLowerCase();
  const match = Object.keys(CATEGORY_ICONS).find((k) => key.includes(k));
  return CATEGORY_ICONS[match] || 'bi-book';
};

export const CategoryCard = ({ category, onClick, delay = 0 }) => (
  <motion.button
    type="button"
    initial={{ opacity: 0, y: 18 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, amount: 0.3 }}
    transition={{ delay, duration: 0.35 }}
    className="pd-cat-card border-0"
    onClick={() => onClick?.(category)}
    aria-label={`Explore ${category.name}`}
  >
    <span className="pd-cat-icon"><i className={`bi ${iconForCategory(category.name)}`} /></span>
    <span className="pd-cat-name">{category.name}</span>
    <span className="pd-cat-count">{category.count ?? 0} public books</span>
  </motion.button>
);

/* ---------- Feature Card ---------- */
export const FeatureCard = ({ icon, title, description, delay = 0 }) => (
  <motion.div
    initial={{ opacity: 0, y: 20 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, amount: 0.3 }}
    transition={{ delay, duration: 0.4 }}
    className="pd-feature-card"
  >
    <div className="pd-feature-icon"><i className={`bi ${icon}`} /></div>
    <h3 className="pd-feature-title">{title}</h3>
    <p className="pd-feature-desc">{description}</p>
  </motion.div>
);

/* ---------- Access Notice ---------- */
export const AccessNotice = ({ title, children }) => (
  <div className="pd-notice">
    <i className="bi bi-shield-check" />
    <div>
      <strong>{title}</strong>
      <div className="pd-notice-sub">{children}</div>
    </div>
  </div>
);

/* ---------- Empty State ---------- */
export const EmptyState = ({ icon = '📚', title, message }) => (
  <div className="pd-empty">
    <div className="pd-empty-icon">{icon}</div>
    <h4 className="fw-bold" style={{ color: 'var(--mau-text)' }}>{title}</h4>
    <p className="mb-0">{message}</p>
  </div>
);