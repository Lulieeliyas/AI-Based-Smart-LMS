import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Recommendations from '../recommendations/Recommendations';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import bookService from '../../services/bookService';
import apiClient from '../../services/apiClient';
import recommendationService from '../../services/recommendationService';
import BookReaderModal from './BookReaderModal';
import './BookList.css';

const BookList = () => {
  const [searchParams] = useSearchParams();
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [category, setCategory] = useState(() => searchParams.get('category') || '');
  const [section, setSection] = useState(() => searchParams.get('section') || '');
  const [shelf, setShelf] = useState(() => searchParams.get('shelf') || '');
  const [accessType, setAccessType] = useState('');
  const [categories, setCategories] = useState([]);
  const [sections, setSections] = useState([]);
  const [shelves, setShelves] = useState([]);
  const [pagination, setPagination] = useState({});
  const [currentPage, setCurrentPage] = useState(1);
  const [availabilityFilter, setAvailabilityFilter] = useState('all');
  const [readingBook, setReadingBook] = useState(null);
  const [viewMode, setViewMode] = useState(() =>
    searchParams.get('shelf') || searchParams.get('search') || searchParams.get('category') || searchParams.get('section')
      ? 'books'
      : 'shelves'
  );

  // ✅ Fetch the LIST of books (NOT details)
  const fetchBooks = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        page: currentPage,
        ...(search && { search }),
        ...(category && { category }),
        ...(section && { section }),
        ...(shelf && { shelf }),
        ...(accessType && { access_type: accessType }),
      };

      const response = await bookService.getBooks(params);
      const data = response.data;

      let list = [];
      let pag = {};

      if (data && data.results) {
        list = data.results;
        pag = {
          count: data.count || 0,
          next: data.next,
          previous: data.previous,
        };
      } else if (Array.isArray(data)) {
        list = data;
        pag = { count: data.length };
      }

      // Normalize each book
      const normalized = list.map((book) => ({
        ...book,
        category_name:
          book.category_name || book.category?.name || 'Uncategorized',
        is_available: (book.available_quantity || 0) > 0,
      }));

      setBooks(normalized);
      setPagination(pag);
    } catch (error) {
      console.error('Error fetching books:', error);
      toast.error('Failed to load books');
      setBooks([]);
    } finally {
      setLoading(false);
    }
  }, [currentPage, search, category, section, shelf, accessType]);

  const fetchCategories = async () => {
    try {
      const [catRes, secRes, shelfRes] = await Promise.all([
        bookService.getCategories(),
        apiClient.get('/books/sections/'),
        apiClient.get('/books/shelves/'),
      ]);
      const data = catRes.data?.results || catRes.data || [];
      setCategories(Array.isArray(data) ? data : []);
      setSections(secRes.data?.results || secRes.data || []);
      setShelves(shelfRes.data?.results || shelfRes.data || []);
    } catch (error) {
      console.warn('Categories/locations unavailable:', error);
      setCategories([]);
    }
  };

  const filteredShelves = useMemo(() => {
    if (!section) return shelves;
    return shelves.filter((s) => String(s.section) === String(section));
  }, [shelves, section]);

  useEffect(() => {
    fetchBooks();
  }, [fetchBooks]);

  useEffect(() => {
    fetchCategories();
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    setCurrentPage(1);
    fetchBooks();
  };

  const clearFilters = () => {
    setSearch('');
    setCategory('');
    setSection('');
    setShelf('');
    setAccessType('');
    setAvailabilityFilter('all');
    setCurrentPage(1);
    setViewMode('shelves');
  };

  const selectedShelfObj = useMemo(
    () => shelves.find((s) => String(s.id) === String(shelf)) || null,
    [shelves, shelf]
  );

  const hasActiveFilter = Boolean(
    search ||
      category ||
      section ||
      shelf ||
      accessType ||
      availabilityFilter !== 'all'
  );
  const showShelvesOverview =
    viewMode === 'shelves' && !hasActiveFilter && shelves.length > 0;

  // ✅ Just record click — do NOT fetch details here
  const handleBookClick = (bookId) => {
    if (!bookId) return;
    try {
      recommendationService.recordActivity(bookId, 'click');
    } catch (error) {
      console.warn('Activity recording not available:', error);
    }
  };

  if (loading && books.length === 0) {
    return (
      <div className="text-center mt-5">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
        <p className="mt-2">Loading books...</p>
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="d-flex justify-content-between align-items-center mb-4 flex-wrap gap-2">
        <div>
          <h2>📚 Browse Books</h2>
          <p className="text-muted mb-0">
            {selectedShelfObj
              ? `Shelf ${selectedShelfObj.shelf_number}${selectedShelfObj.label ? ` (${selectedShelfObj.label})` : ''} · ${selectedShelfObj.section_name || 'Library Section'}`
              : 'Browse books organized by library shelf and location'}
          </p>
        </div>
        <div className="d-flex align-items-center gap-2">
          <div className="btn-group btn-group-sm" role="group" aria-label="Book view mode">
            <button
              type="button"
              className={`btn ${showShelvesOverview ? 'btn-primary' : 'btn-outline-primary'}`}
              onClick={() => {
                clearFilters();
                setViewMode('shelves');
              }}
            >
              <i className="bi bi-bookshelf me-1"></i> Shelves ({shelves.length})
            </button>
            <button
              type="button"
              className={`btn ${!showShelvesOverview ? 'btn-primary' : 'btn-outline-primary'}`}
              onClick={() => setViewMode('books')}
            >
              <i className="bi bi-grid me-1"></i> All Books ({pagination.count || books.length})
            </button>
          </div>
        </div>
      </div>

      {/* Search + Filters */}
      <div className="card shadow-sm mb-4">
        <div className="card-body">
          <form onSubmit={handleSearch}>
            <div className="row g-2">
              <div className="col-md-3">
                <div className="input-group">
                  <span className="input-group-text">
                    <i className="bi bi-search"></i>
                  </span>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Title, author, ISBN..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>

              <div className="col-md-2">
                <select
                  className="form-select"
                  value={category}
                  onChange={(e) => { setCategory(e.target.value); setCurrentPage(1); }}
                >
                  <option value="">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-md-2">
                <select
                  className="form-select"
                  value={section}
                  onChange={(e) => {
                    setSection(e.target.value);
                    setShelf('');
                    setCurrentPage(1);
                  }}
                >
                  <option value="">All Sections</option>
                  {sections.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-md-2">
                <select
                  className="form-select"
                  value={shelf}
                  onChange={(e) => { setShelf(e.target.value); setCurrentPage(1); }}
                >
                  <option value="">All Shelves</option>
                  {filteredShelves.map((sh) => (
                    <option key={sh.id} value={sh.id}>
                      {sh.shelf_number} {sh.label ? `(${sh.label})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-md-2">
                <select
                  className="form-select"
                  value={accessType}
                  onChange={(e) => { setAccessType(e.target.value); setCurrentPage(1); }}
                >
                  <option value="">All Access</option>
                  <option value="public">Public (Open)</option>
                  <option value="private">Private (Members)</option>
                </select>
              </div>

              <div className="col-md-1">
                <button type="submit" className="btn btn-primary w-100" title="Search">
                  <i className="bi bi-search"></i>
                </button>
              </div>
            </div>
            <div className="d-flex align-items-center justify-content-between mt-2 flex-wrap gap-2">
              <div className="d-flex align-items-center gap-2">
                <select
                  className="form-select form-select-sm"
                  style={{ width: 'auto' }}
                  value={availabilityFilter}
                  onChange={(e) => setAvailabilityFilter(e.target.value)}
                >
                  <option value="all">All Availability</option>
                  <option value="available">Available Only</option>
                </select>
              </div>
              {(search || category || section || shelf || accessType || availabilityFilter !== 'all') && (
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={clearFilters}
                >
                  <i className="bi bi-x-circle me-1"></i>
                  Clear Filters
                </button>
              )}
            </div>
          </form>
        </div>
      </div>

      {/* Selected Shelf Banner */}
      {selectedShelfObj && (
        <div className="selected-shelf-banner d-flex justify-content-between align-items-center mb-4 flex-wrap gap-2">
          <div className="d-flex align-items-center gap-2">
            <span className="shelf-card-icon">
              <i className="bi bi-bookshelf"></i>
            </span>
            <div>
              <div className="fw-bold">
                {selectedShelfObj.section_name || 'Section'} · Shelf {selectedShelfObj.shelf_number}
              </div>
              {selectedShelfObj.label && (
                <small className="text-muted">{selectedShelfObj.label}</small>
              )}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => {
              setShelf('');
              setCurrentPage(1);
              setViewMode('shelves');
            }}
          >
            <i className="bi bi-arrow-left me-1"></i> Back to All Shelves
          </button>
        </div>
      )}

      {/* Shelves Overview or Books Grid */}
      {showShelvesOverview ? (
        <div className="row">
          {filteredShelves.map((sh) => (
            <div key={sh.id} className="col-lg-3 col-md-4 col-sm-6 mb-4">
              <button
                type="button"
                className="shelf-card h-100 w-100 text-start d-flex flex-column p-0"
                onClick={() => {
                  setShelf(String(sh.id));
                  setCurrentPage(1);
                  setViewMode('books');
                }}
              >
                <div className="shelf-card-banner w-100">
                  <span className="shelf-location-pill">
                    <i className="bi bi-geo-alt-fill"></i>
                    {sh.section_name || 'General'}
                  </span>
                  <span className="shelf-count-pill">
                    {sh.book_count ?? 0} {sh.book_count === 1 ? 'book' : 'books'}
                  </span>
                </div>
                <div className="shelf-card-body w-100">
                  <div className="shelf-card-number">
                    <span className="shelf-card-icon">
                      <i className="bi bi-bookshelf"></i>
                    </span>
                    <span>Shelf {sh.shelf_number}</span>
                  </div>
                  <div className="shelf-card-label">
                    {sh.label || 'Library Shelf'}
                  </div>
                  {Array.isArray(sh.categories) && sh.categories.length > 0 && (
                    <div className="d-flex flex-wrap gap-1 mb-3">
                      {sh.categories.map((cat) => (
                        <span key={cat.id} className="badge bg-light text-dark border">
                          {cat.name}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="shelf-card-footer">
                    <span>Open Shelf</span>
                    <i className="bi bi-arrow-right"></i>
                  </div>
                </div>
              </button>
            </div>
          ))}
        </div>
      ) : books.length === 0 ? (
        <div className="text-center py-5 bg-light rounded">
          <div style={{ fontSize: '4rem' }}>📚</div>
          <h4>No books found</h4>
          <p className="text-muted">Try adjusting your search criteria</p>
          <button className="btn btn-primary" onClick={clearFilters}>
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="row">
          {books
            .filter((b) =>
              availabilityFilter === 'available' ? b.is_available : true
            )
            .map((book) => (
              <div
                key={book.id}
                className="col-lg-3 col-md-4 col-sm-6 mb-4"
              >
                <div className="card h-100 shadow-sm card-hover">
                  <div
                    className="text-center pt-3"
                    style={{ fontSize: '3rem' }}
                  >
                    {book.cover_image ? (
                      <img
                        src={book.cover_image}
                        alt={book.title}
                        style={{
                          width: '100px',
                          height: '140px',
                          objectFit: 'cover',
                        }}
                        className="rounded"
                      />
                    ) : (
                      '📖'
                    )}
                  </div>

                  <div className="card-body">
                    <h6
                      className="card-title text-truncate"
                      title={book.title}
                    >
                      {book.title}
                    </h6>
                    <p className="card-text text-muted small mb-2">
                      by {book.author}
                    </p>

                    <div className="mb-2">
                      <span className="badge bg-secondary me-1">
                        {book.category_name}
                      </span>
                      {book.access_type === 'public' ? (
                        <span className="badge bg-success bg-opacity-10 text-success border border-success-subtle me-1">
                          🌐 Public
                        </span>
                      ) : (
                        <span className="badge bg-primary bg-opacity-10 text-primary border border-primary-subtle me-1">
                          🔒 Private
                        </span>
                      )}
                      <span
                        className={`badge bg-${
                          book.is_available ? 'success' : 'danger'
                        }`}
                      >
                        {book.is_available ? 'Available' : 'Unavailable'}
                      </span>
                    </div>

                    {book.shelf_details && (
                      <div className="mb-2">
                        <small className="badge bg-info bg-opacity-10 text-dark border border-info-subtle">
                          <i className="bi bi-bookshelf me-1"></i>
                          {book.shelf_details.section_name} • {book.shelf_details.shelf_number}
                        </small>
                      </div>
                    )}

                    {book.average_rating && (
                      <div className="mb-2">
                        <span className="text-warning">⭐</span>
                        <span className="ms-1">
                          {book.average_rating.toFixed(1)}
                        </span>
                        <small className="text-muted">
                          ({book.reviews_count || 0})
                        </small>
                      </div>
                    )}

                    <small className="text-muted d-block">
                      {book.available_quantity} of {book.quantity} copies
                    </small>
                  </div>

                  <div className="card-footer bg-transparent d-flex gap-2">
                    <Link
                      to={`/books/${book.id}`}
                      className="btn btn-outline-primary btn-sm flex-grow-1"
                      onClick={() => handleBookClick(book.id)}
                    >
                      Details
                    </Link>
                    <button
                      type="button"
                      className="btn btn-info text-white btn-sm flex-grow-1"
                      onClick={() => setReadingBook(book)}
                      title="Open and read book"
                    >
                      <i className="bi bi-book-half me-1"></i> Read
                    </button>
                  </div>
                </div>
              </div>
            ))}
        </div>
      )}

      {/* Pagination */}
      {!showShelvesOverview && pagination.count > 0 && (
        <nav className="mt-4">
          <ul className="pagination justify-content-center">
            <li
              className={`page-item ${
                !pagination.previous ? 'disabled' : ''
              }`}
            >
              <button
                className="page-link"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={!pagination.previous}
              >
                <i className="bi bi-chevron-left"></i> Previous
              </button>
            </li>
            <li className="page-item disabled">
              <span className="page-link">Page {currentPage}</span>
            </li>
            <li
              className={`page-item ${!pagination.next ? 'disabled' : ''}`}
            >
              <button
                className="page-link"
                onClick={() => setCurrentPage((p) => p + 1)}
                disabled={!pagination.next}
              >
                Next <i className="bi bi-chevron-right"></i>
              </button>
            </li>
          </ul>
        </nav>
      )}
      {/* AI Recommendations available to all users */}
      <Recommendations embedded />

      {/* Real Book Reader Modal */}
      {readingBook && (
        <BookReaderModal
          book={readingBook}
          onClose={() => setReadingBook(null)}
          onBookUpdated={fetchBooks}
        />
      )}
    </div>
  );
};

export default BookList;