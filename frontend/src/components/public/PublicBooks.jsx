// frontend/src/components/public/PublicBooks.jsx
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import publicService from '../../services/publicService';
import apiClient from '../../services/apiClient';
import BookReaderModal from '../books/BookReaderModal';
import {
  BookCard, BookSkeleton, EmptyState, AccessNotice,
} from './PublicDashboardParts';
import './PublicDashboard.css';

const PublicBooks = () => {
  const [searchParams] = useSearchParams();
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [selectedCategory, setSelectedCategory] = useState(searchParams.get('category') || '');
  const [selectedSection, setSelectedSection] = useState('');
  const [selectedShelf, setSelectedShelf] = useState('');
  const [categories, setCategories] = useState([]);
  const [sections, setSections] = useState([]);
  const [shelves, setShelves] = useState([]);
  const [readingBook, setReadingBook] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => { fetchFilters(); }, []);
  useEffect(() => {
    const urlSearch = searchParams.get('search') || '';
    const urlCat = searchParams.get('category') || '';
    setSearch(urlSearch);
    setSelectedCategory(urlCat);
    fetchBooks({ search: urlSearch, category: urlCat });
  }, [searchParams]);

  const fetchFilters = async () => {
    try {
      const [catRes, secRes, shelfRes] = await Promise.all([
        apiClient.get('/books/categories/'),
        apiClient.get('/books/sections/'),
        apiClient.get('/books/shelves/'),
      ]);
      setCategories(catRes.data?.results || catRes.data || []);
      setSections(secRes.data?.results || secRes.data || []);
      setShelves(shelfRes.data?.results || shelfRes.data || []);
    } catch (err) {
      console.warn('Failed to load filter metadata:', err);
    }
  };

  const filteredShelves = useMemo(() => {
    if (!selectedSection) return shelves;
    return shelves.filter((sh) => String(sh.section) === String(selectedSection));
  }, [shelves, selectedSection]);

  const fetchBooks = async (overrides = {}) => {
    setLoading(true);
    setError(null);
    try {
      const nextSearch = overrides.search !== undefined ? overrides.search : search;
      const nextCategory = overrides.category !== undefined ? overrides.category : selectedCategory;
      const nextSection = overrides.section !== undefined ? overrides.section : selectedSection;
      const nextShelf = overrides.shelf !== undefined ? overrides.shelf : selectedShelf;

      const params = {
        page_size: 100,
        search: nextSearch || undefined,
        category: nextCategory || undefined,
        section: nextSection || undefined,
        shelf: nextShelf || undefined,
      };
      const response = await publicService.getBooks(params);
      const data = response.data?.results || response.data || [];
      setBooks(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error fetching public books:', err);
      setError('We could not load the public catalog. Please try again.');
      setBooks([]);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e) => {
    e.preventDefault();
    fetchBooks({ search });
  };

  return (
    <div className="public-dashboard pb-5">
      <div className="container">
        {/* Header */}
        <div className="d-flex justify-content-between align-items-center mb-4 pt-4 flex-wrap gap-2">
          <div>
            <span className="pd-eyebrow"><i className="bi bi-collection" /> Public Catalog</span>
            <h2 className="pd-section-title mb-1">Open Access Public Library</h2>
            <p className="pd-section-sub mb-0">
              Read digital books online without registration or login.
            </p>
          </div>
          <Link to="/public" className="pd-btn pd-btn--ghost">
            <i className="bi bi-arrow-left" /> Back to Dashboard
          </Link>
        </div>

        <AccessNotice title="Open Access Collection">
          All books in this catalog are freely available for unrestricted online reading.
          Public books are read-only and cannot be borrowed. Official MAU seal is stamped on every page.
        </AccessNotice>

        {error && (
          <div className="alert alert-danger rounded-3 mt-3" role="alert">
            <i className="bi bi-exclamation-triangle-fill me-2" />{error}
          </div>
        )}

        {/* Filters */}
        <form onSubmit={handleSearch} className="card shadow-sm border-0 rounded-4 p-3 my-4 bg-white">
          <div className="row g-2 align-items-center">
            <div className="col-md-4">
              <div className="input-group">
                <span className="input-group-text bg-light border-0"><i className="bi bi-search" /></span>
                <input
                  type="text"
                  className="form-control border-0 bg-light"
                  placeholder="Search by title, author, topic…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search books"
                />
              </div>
            </div>

            <div className="col-md-2 col-sm-4">
              <select
                className="form-select border-0 bg-light"
                value={selectedCategory}
                onChange={(e) => { setSelectedCategory(e.target.value); fetchBooks({ category: e.target.value }); }}
                aria-label="Filter by category"
              >
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>

            <div className="col-md-3 col-sm-4">
              <select
                className="form-select border-0 bg-light"
                value={selectedSection}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedSection(val);
                  setSelectedShelf('');
                  fetchBooks({ section: val, shelf: '' });
                }}
                aria-label="Filter by section"
              >
                <option value="">All Sections</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            <div className="col-md-2 col-sm-4">
              <select
                className="form-select border-0 bg-light"
                value={selectedShelf}
                onChange={(e) => { setSelectedShelf(e.target.value); fetchBooks({ shelf: e.target.value }); }}
                aria-label="Filter by shelf"
              >
                <option value="">All Shelves</option>
                {filteredShelves.map((sh) => (
                  <option key={sh.id} value={sh.id}>
                    {sh.shelf_number} {sh.label ? `(${sh.label})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-md-1">
              <button type="submit" className="btn btn-primary w-100" title="Search">
                <i className="bi bi-search" />
              </button>
            </div>
          </div>
        </form>

        {/* Results */}
        {loading ? (
          <div className="row g-3 g-md-4">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="col-6 col-md-4 col-lg-3"><BookSkeleton /></div>
            ))}
          </div>
        ) : books.length === 0 ? (
          <EmptyState
            title="No public books found"
            message="Try adjusting your keywords or category filter to find more titles."
          />
        ) : (
          <div className="row g-3 g-md-4">
            {books.map((book, i) => (
              <div key={book.id} className="col-6 col-md-4 col-lg-3">
                <BookCard book={book} onRead={setReadingBook} delay={i * 0.04} />
              </div>
            ))}
          </div>
        )}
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

export default PublicBooks;