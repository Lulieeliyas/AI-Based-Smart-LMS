// frontend/src/components/public/PublicBookDetail.jsx
import React, { useEffect, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import publicService from '../../services/publicService';
import BookReaderModal from '../books/BookReaderModal';
import { AccessNotice } from './PublicDashboardParts';
import './PublicDashboard.css';

const PublicBookDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [book, setBook] = useState(null);
  const [loading, setLoading] = useState(true);
  const [readingBook, setReadingBook] = useState(null);

  useEffect(() => { fetchBook(); }, [id]);

  const fetchBook = async () => {
    setLoading(true);
    try {
      const response = await publicService.getBookDetail(id);
      setBook(response.data);
    } catch (err) {
      console.error('Error fetching public book:', err);
      setBook(null);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="public-dashboard d-flex align-items-center justify-content-center" style={{ minHeight: '60vh' }}>
        <div className="spinner-border" style={{ color: 'var(--mau-primary)' }} role="status" />
      </div>
    );
  }

  if (!book) {
    return (
      <div className="public-dashboard text-center py-5 container">
        <div style={{ fontSize: '4rem' }}>📕</div>
        <h3 className="fw-bold mt-2" style={{ color: 'var(--mau-text)' }}>
          Book not found or restricted
        </h3>
        <p style={{ color: 'var(--mau-text-muted)' }}>
          This book might be private (members-only) or may not exist in the public catalog.
        </p>
        <Link to="/public/books" className="pd-btn-hero pd-btn-hero--primary mt-2"
              style={{ background: 'var(--mau-primary)', color: '#fff' }}>
          Back to Public Catalog
        </Link>
      </div>
    );
  }

  return (
    <div className="public-dashboard pb-5">
      <div className="container pt-4">
        {/* Back / Badge */}
        <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
          <button className="pd-btn pd-btn--ghost" onClick={() => navigate(-1)}>
            <i className="bi bi-arrow-left" /> Back
          </button>
          <span className="badge px-3 py-2 fs-6"
                style={{ background: 'var(--mau-accent)', color: '#fff' }}>
            <i className="bi bi-globe me-1" /> Open Access Public Book
          </span>
        </div>

        <AccessNotice title="Open Access: Free to Read Online">
          Anyone can open, view, and read this book without registration or login.
          Physical borrowing is reserved for registered library members.
        </AccessNotice>

        <div className="row g-4 mt-1">
          {/* Cover & Read */}
          <div className="col-lg-4">
            <motion.div
              initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
              className="pd-book-card p-3 text-center"
            >
              {book.cover_image ? (
                <img src={book.cover_image} alt={book.title}
                     className="img-fluid rounded-3 shadow-sm mx-auto"
                     style={{ maxHeight: 380, objectFit: 'cover' }} />
              ) : (
                <div className="d-flex align-items-center justify-content-center rounded-3"
                     style={{ height: 320, background: 'var(--mau-surface-2)', fontSize: '5rem' }}>
                  📖
                </div>
              )}
              <button
                type="button"
                className="pd-btn pd-btn--primary w-100 mt-3"
                style={{ padding: '0.75rem', fontSize: '0.95rem' }}
                onClick={() => setReadingBook(book)}
              >
                <i className="bi bi-book-half" /> Read Full Book Online
              </button>
              <div className="pd-chip pd-chip--shelf w-100 justify-content-center mt-2"
                   style={{ padding: '0.5rem' }}>
                <i className="bi bi-award-fill" /> Official MAU University Seal
              </div>
            </motion.div>
          </div>

          {/* Details */}
          <div className="col-lg-8">
            <motion.div
              initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.05 }}
              className="pd-book-card p-4 h-100"
            >
              <h2 className="fw-bold mb-1" style={{ color: 'var(--mau-text)' }}>{book.title}</h2>
              <h5 style={{ color: 'var(--mau-text-muted)' }} className="mb-3">by {book.author}</h5>

              <div className="d-flex flex-wrap gap-2 mb-4">
                <span className="pd-chip"><i className="bi bi-tag" /> {book.category_name || 'General'}</span>
                {book.shelf_details && (
                  <span className="pd-chip pd-chip--shelf">
                    <i className="bi bi-bookshelf" /> {book.shelf_details.section_name} → {book.shelf_details.shelf_number}
                    {book.shelf_details.label ? ` (${book.shelf_details.label})` : ''}
                  </span>
                )}
                <span className="pd-chip" style={{ background: 'rgba(16,185,129,0.12)', color: '#047857', borderColor: 'rgba(16,185,129,0.3)' }}>
                  <i className="bi bi-eye" /> Open to All Visitors
                </span>
              </div>

              <div className="p-3 rounded-3 mb-4" style={{ background: 'var(--mau-surface-2)' }}>
                <h6 className="fw-bold mb-3" style={{ color: 'var(--mau-primary)' }}>
                  <i className="bi bi-geo-alt-fill me-1" /> Library Shelving & Catalog Details
                </h6>
                <div className="row g-2 small" style={{ color: 'var(--mau-text-muted)' }}>
                  <div className="col-sm-6">
                    <p className="mb-1"><strong>ISBN:</strong> {book.isbn || 'N/A'}</p>
                    <p className="mb-1"><strong>Publisher:</strong> {book.publisher || 'N/A'}</p>
                    <p className="mb-1"><strong>Year:</strong> {book.published_year || book.publication_year || 'N/A'}</p>
                  </div>
                  <div className="col-sm-6">
                    <p className="mb-1"><strong>Section:</strong> {book.shelf_details?.section_name || book.section_name || 'General'}</p>
                    <p className="mb-1"><strong>Shelf:</strong> {book.shelf_details?.shelf_number || book.shelf_number || 'Unassigned'}</p>
                    <p className="mb-1"><strong>Location:</strong> {book.location || 'Main Reading Room'}</p>
                  </div>
                </div>
              </div>

              <h6 className="fw-bold" style={{ color: 'var(--mau-text)' }}>Book Description</h6>
              <div className="p-3 rounded-3 mb-4" style={{ background: 'var(--mau-surface-2)' }}>
                <p className="mb-0" style={{ color: 'var(--mau-text-muted)', whiteSpace: 'pre-line' }}>
                  {book.description || 'No detailed description provided for this public title.'}
                </p>
              </div>

              <div className="d-flex gap-2 flex-wrap mt-auto pt-2">
                <button
                  type="button"
                  className="pd-btn pd-btn--primary"
                  style={{ padding: '0.6rem 1.2rem' }}
                  onClick={() => setReadingBook(book)}
                >
                  <i className="bi bi-book-half" /> Open Reader
                </button>
                <div className="ms-auto d-flex gap-2">
                  <Link to="/login" className="pd-btn pd-btn--ghost">
                    <i className="bi bi-box-arrow-in-right" /> Member Login
                  </Link>
                  <Link to="/register" className="pd-btn pd-btn--ghost">
                    <i className="bi bi-person-plus" /> Register
                  </Link>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </div>

      {readingBook && (
        <BookReaderModal
          book={readingBook}
          onClose={() => setReadingBook(null)}
          isLibrarian={false}
        />
      )}
    </div>
  );
};

export default PublicBookDetail;