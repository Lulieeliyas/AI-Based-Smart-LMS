// src/components/books/BookManagement.jsx
import React, { useState, useEffect, useMemo } from 'react';
import { toast } from 'react-toastify';
import bookService from '../../services/bookService';
import apiClient from '../../services/apiClient';
import BookReaderModal from './BookReaderModal';
import IssueBookModal from '../borrowing/IssueBookModal';

const EMPTY_FORM = {
  title: '',
  author: '',
  isbn: '',
  category: '',
  publisher: '',
  published_year: '',
  edition: '',
  pages: '',
  description: '',
  status: 'available',
  quantity: 1,
  available_quantity: 1,
  access_type: 'public', // 'public' | 'private'
  allow_download: true,
  section: '',
  shelf: '',
  location: '',
  cover_image: null,
  pdf_file: null,
  sample_text: '',
};

const BookManagement = () => {
  // ===== Books state =====
  const [books, setBooks] = useState([]);
  const [activeSealLabel, setActiveSealLabel] = useState('MAU');

  useEffect(() => {
    apiClient.get('/books/seal/active/').then((res) => {
      if (res.data?.short_label) setActiveSealLabel(res.data.short_label);
    }).catch(() => {});
  }, []);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingBook, setEditingBook] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [watermarkingId, setWatermarkingId] = useState(null);

  // ===== Filter states =====
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterAccess, setFilterAccess] = useState('all');
  const [filterSection, setFilterSection] = useState('all');
  const [filterShelf, setFilterShelf] = useState('all');

  // ===== Location state =====
  const [sections, setSections] = useState([]);
  const [shelves, setShelves] = useState([]);
  const [autoShelfNote, setAutoShelfNote] = useState('');

  // ===== Modal states =====
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [newCategory, setNewCategory] = useState({ name: '', description: '', shelf: '' });
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [readingBook, setReadingBook] = useState(null);
  const [issueBookTarget, setIssueBookTarget] = useState(null);

  // ===== Initial load =====
  useEffect(() => {
    fetchBooks();
    fetchCategories();
    fetchLocations();
  }, []);

  // ===== Fetch books =====
  const fetchBooks = async () => {
    setLoading(true);
    try {
      const response = await bookService.getBooks({ page_size: 1000 });
      const data = response.data?.results || response.data || [];
      setBooks(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error fetching books:', err);
      setError('Failed to load books');
    } finally {
      setLoading(false);
    }
  };

  // ===== Fetch categories =====
  const fetchCategories = async () => {
    try {
      const response = await bookService.getCategories();
      let list = [];
      if (Array.isArray(response.data)) {
        list = response.data;
      } else if (response.data?.results) {
        list = response.data.results;
      }
      setCategories(list);
    } catch (err) {
      console.warn('Categories unavailable:', err);
      setCategories([]);
    }
  };

  // ===== Fetch Sections and Shelves =====
  const fetchLocations = async () => {
    try {
      const [secRes, shelfRes] = await Promise.all([
        apiClient.get('/books/sections/'),
        apiClient.get('/books/shelves/'),
      ]);
      setSections(secRes.data.results || secRes.data || []);
      setShelves(shelfRes.data.results || shelfRes.data || []);
    } catch (err) {
      console.warn('Failed to load locations', err);
    }
  };

  // ===== Inline category creation =====
  const handleCreateCategory = async (e) => {
    e.preventDefault();
    if (!newCategory.name.trim()) {
      toast.error('Category name is required');
      return;
    }
    setCreatingCategory(true);
    try {
      const payload = {
        name: newCategory.name.trim(),
        description: newCategory.description.trim(),
      };
      if (newCategory.shelf) {
        payload.shelf = newCategory.shelf;
      }
      const response = await bookService.createCategory(payload);
      const created = response.data;
      toast.success(`Category "${created.name}" created`);
      await fetchCategories();
      setFormData((prev) => ({
        ...prev,
        category: created.id,
        shelf: created.shelf || prev.shelf,
        section: created.section_id || prev.section,
      }));
      setShowCategoryModal(false);
      setNewCategory({ name: '', description: '', shelf: '' });
    } catch (err) {
      let msg = 'Failed to create category';
      const data = err.response?.data;
      if (data) {
        if (typeof data === 'string') msg = data;
        else if (data.name) msg = `Name: ${data.name.join(', ')}`;
        else if (data.detail) msg = data.detail;
        else if (data.error) msg = data.error;
      }
      toast.error(msg);
    } finally {
      setCreatingCategory(false);
    }
  };

  // ===== Auto-suggest shelf when category is picked =====
  const handleCategorySelect = async (catId) => {
    setAutoShelfNote('');
    if (!catId) {
      setFormData((prev) => ({ ...prev, category: '' }));
      return;
    }

    const selectedCat = categories.find((c) => String(c.id) === String(catId));
    let suggestedShelfId = selectedCat?.shelf || '';
    let suggestedSecId = selectedCat?.section_id || '';

    // If local category doesn't have shelf, consult backend shelving suggestion API
    if (!suggestedShelfId) {
      try {
        const res = await apiClient.get(`/books/shelves/suggest/?category_id=${catId}`);
        if (res.data?.suggested_shelf) {
          suggestedShelfId = res.data.suggested_shelf.id;
          suggestedSecId = res.data.section?.id || '';
        }
      } catch (err) {
        console.warn('Shelf suggestion request failed:', err);
      }
    }

    if (suggestedShelfId) {
      const shelfObj = shelves.find((s) => String(s.id) === String(suggestedShelfId));
      const secId = suggestedSecId || (shelfObj ? shelfObj.section : '');
      const shelfLabel = shelfObj?.label || (shelfObj ? `Shelf ${shelfObj.shelf_number}` : '');
      const secName = shelfObj?.section_name || 'Section';

      setFormData((prev) => ({
        ...prev,
        category: catId,
        section: secId,
        shelf: suggestedShelfId,
      }));
      setAutoShelfNote(`Auto-assigned to ${secName} → ${shelfLabel} based on category`);
    } else {
      setFormData((prev) => ({ ...prev, category: catId }));
    }
  };

  // ===== Form handlers =====
  const handleChange = (e) => {
    const { name, value, type, files, checked } = e.target;

    if (name === 'category') {
      handleCategorySelect(value);
      return;
    }

    if (name === 'section') {
      setFormData((prev) => ({
        ...prev,
        section: value,
        shelf: '',
      }));
      setAutoShelfNote('');
      return;
    }

    if (type === 'checkbox') {
      setFormData((prev) => ({
        ...prev,
        [name]: checked,
      }));
      return;
    }

    setFormData((prev) => ({
      ...prev,
      [name]: type === 'file' ? files[0] : value,
    }));
  };

  const resetForm = () => {
    setFormData(EMPTY_FORM);
    setEditingBook(null);
    setError('');
    setSuccess('');
    setAutoShelfNote('');
  };

  // ===== Submit (add or edit) =====
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSaving(true);

    try {
      const payload = new FormData();

      Object.entries(formData).forEach(([key, value]) => {
        if (value === null || value === undefined || value === '') return;

        if (key === 'cover_image') {
          if (value instanceof File) payload.append('cover', value);
          return;
        }
        if (key === 'pdf_file') {
          if (value instanceof File) payload.append('pdf_file', value);
          return;
        }
        if (key === 'quantity' || key === 'available_quantity' || key === 'total_copies' || key === 'available_copies') {
          payload.append(key, String(Number(value) || 0));
          return;
        }
        if (key === 'allow_download') {
          payload.append('allow_download', value ? 'true' : 'false');
          return;
        }

        // Only append shelf if set
        if (key === 'shelf' && !value) return;

        // Backend infers section from shelf
        if (key === 'section') return;

        payload.append(key, value);
      });

      if (!payload.has('total_copies') && !payload.has('quantity')) {
        payload.append('total_copies', '1');
      }
      if (!payload.has('available_copies') && !payload.has('available_quantity')) {
        payload.append('available_copies', '1');
      }
      if (!payload.has('access_type')) {
        payload.append('access_type', formData.access_type || 'public');
      }

      let hadPdf = formData.pdf_file instanceof File;
      if (editingBook) {
        await bookService.patchBook(editingBook.id, payload);
        setSuccess(
          hadPdf
            ? `Book updated successfully! Official ${activeSealLabel} seal applied to all pages.`
            : 'Book updated successfully!'
        );
        toast.success('Book updated successfully');
      } else {
        await bookService.createBook(payload);
        setSuccess(
          hadPdf
            ? `Book added successfully! Official ${activeSealLabel} seal applied to all pages.`
            : 'Book added successfully!'
        );
        toast.success('Book created successfully');
      }

      setShowForm(false);
      resetForm();
      fetchBooks();
    } catch (err) {
      let msg = 'Operation failed';
      const data = err.response?.data;
      if (data) {
        if (typeof data === 'string') msg = data;
        else if (data.detail) msg = data.detail;
        else if (data.error) msg = data.error;
        else {
          msg = Object.entries(data)
            .map(([field, errors]) => {
              const t = Array.isArray(errors) ? errors.join(', ') : errors;
              return `${field}: ${t}`;
            })
            .join(' | ');
        }
      }
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (book) => {
    setEditingBook(book);
    const sectionId = book.shelf_details?.section || '';

    setFormData({
      title: book.title || '',
      author: book.author || '',
      isbn: book.isbn || '',
      category: book.category || '',
      publisher: book.publisher || '',
      published_year: book.published_year || '',
      edition: book.edition || '',
      pages: book.pages || '',
      description: book.description || '',
      status: book.status || 'available',
      quantity: book.total_copies ?? book.quantity ?? 1,
      available_quantity: book.available_copies ?? book.available_quantity ?? 1,
      access_type: book.access_type || 'public',
      allow_download: book.allow_download !== false,
      section: sectionId,
      shelf: book.shelf || '',
      location: book.location || '',
      cover_image: null,
      pdf_file: null,
      sample_text: book.sample_text || '',
    });
    setAutoShelfNote('');
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id, title) => {
    if (!window.confirm(`Delete "${title}" permanently?`)) return;
    try {
      await bookService.deleteBook(id);
      toast.success('Book deleted');
      fetchBooks();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to delete book');
    }
  };

  // ===== Trigger manual PDF watermark =====
  const handleTriggerWatermark = async (book) => {
    setWatermarkingId(book.id);
    try {
      const res = await apiClient.post(`/books/books/${book.id}/watermark/`);
      toast.success(`${activeSealLabel} seal applied to all ${res.data?.pdf_page_count || ''} pages successfully!`);
      fetchBooks();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to watermark PDF.');
    } finally {
      setWatermarkingId(null);
    }
  };

  // Shelves available for the selected section
  const availableShelves = useMemo(() => {
    if (!formData.section) return shelves;
    return shelves.filter((s) => String(s.section) === String(formData.section));
  }, [shelves, formData.section]);

  // Filter shelves for search dropdown
  const filterShelvesList = useMemo(() => {
    if (filterSection === 'all') return shelves;
    return shelves.filter((s) => String(s.section) === String(filterSection));
  }, [shelves, filterSection]);

  // ===== Filtered books =====
  const filteredBooks = useMemo(() => {
    return books.filter((b) => {
      if (filterStatus !== 'all' && b.status !== filterStatus) return false;
      if (filterAccess !== 'all' && b.access_type !== filterAccess) return false;
      if (filterSection !== 'all') {
        const secId = b.shelf_details?.section || '';
        if (String(secId) !== String(filterSection)) return false;
      }
      if (filterShelf !== 'all' && String(b.shelf) !== String(filterShelf)) return false;

      if (!search) return true;
      const q = search.toLowerCase();
      return (
        b.title?.toLowerCase().includes(q) ||
        b.author?.toLowerCase().includes(q) ||
        b.isbn?.toLowerCase().includes(q) ||
        b.category_name?.toLowerCase().includes(q) ||
        b.section_name?.toLowerCase().includes(q)
      );
    });
  }, [books, filterStatus, filterAccess, filterSection, filterShelf, search]);

  const publicCount = useMemo(() => books.filter((b) => b.access_type === 'public').length, [books]);
  const privateCount = useMemo(() => books.filter((b) => b.access_type === 'private').length, [books]);

  if (loading) {
    return (
      <div className="text-center mt-5 py-5">
        <div className="spinner-border text-primary" role="status"></div>
        <p className="mt-2 text-muted">Loading books and library layout...</p>
      </div>
    );
  }

  return (
    <div className="book-management-wrapper pb-5">
      {/* HEADER */}
      <div className="d-flex justify-content-between align-items-center mb-4 flex-wrap gap-2">
        <div>
          <h2 className="mb-1 fw-bold text-dark">📚 Book Management & Shelving</h2>
          <p className="text-muted mb-0">
            {books.length} total books • <span className="text-success fw-semibold">{publicCount} Public</span> • <span className="text-primary fw-semibold">{privateCount} Private</span> • {categories.length} categories • {sections.length} sections
          </p>
        </div>
        <div className="d-flex gap-2">
          <button
            className="btn btn-primary"
            onClick={() => {
              if (showForm) {
                resetForm();
                setShowForm(false);
              } else {
                resetForm();
                setShowForm(true);
              }
            }}
          >
            {showForm ? (
              <><i className="bi bi-x-circle me-1"></i> Cancel</>
            ) : (
              <><i className="bi bi-plus-circle me-1"></i> Add New Book</>
            )}
          </button>
        </div>
      </div>

      {/* ALERTS */}
      {error && (
        <div className="alert alert-danger alert-dismissible fade show shadow-sm">
          <strong>Error:</strong> {error}
          <button type="button" className="btn-close" onClick={() => setError('')}></button>
        </div>
      )}
      {success && (
        <div className="alert alert-success alert-dismissible fade show shadow-sm">
          <i className="bi bi-check-circle me-2"></i>{success}
          <button type="button" className="btn-close" onClick={() => setSuccess('')}></button>
        </div>
      )}

      {/* BOOK FORM */}
      {showForm && (
        <div className="card mb-4 shadow border-primary rounded-4 overflow-hidden">
          <div className="card-header bg-primary text-white py-3 d-flex justify-content-between align-items-center">
            <h5 className="mb-0 fw-bold">
              {editingBook ? '✏️ Edit Book & Classification' : '➕ Add New Book with Structured Shelving'}
            </h5>
            <span className="badge bg-light text-primary">
              MAU Seal Auto-Applied to Every Page
            </span>
          </div>
          <div className="card-body p-4">
            <form onSubmit={handleSubmit}>
              {/* ==================================================== */}
              {/* 1. BOOK ACCESS TYPE: PUBLIC vs PRIVATE */}
              {/* ==================================================== */}
              <div className="p-3 mb-4 rounded-3 border" style={{ background: '#f8fafd' }}>
                <h6 className="fw-bold text-primary mb-3">
                  <i className="bi bi-shield-check me-2"></i>1. Book Access Control
                </h6>
                <div className="row g-3">
                  <div className="col-md-6">
                    <div
                      className={`card h-100 p-3 border-2 cursor-pointer transition-all ${
                        formData.access_type === 'public'
                          ? 'border-success bg-success bg-opacity-10 shadow-sm'
                          : 'border-light-subtle'
                      }`}
                      onClick={() => setFormData((prev) => ({ ...prev, access_type: 'public' }))}
                      style={{ cursor: 'pointer' }}
                    >
                      <div className="d-flex align-items-center mb-2">
                        <input
                          type="radio"
                          name="access_type"
                          value="public"
                          checked={formData.access_type === 'public'}
                          onChange={handleChange}
                          className="form-check-input me-2 mt-0 fs-5"
                          id="access_public"
                        />
                        <label htmlFor="access_public" className="fw-bold mb-0 text-success fs-6 cursor-pointer">
                          🌐 Public Access (Open Access)
                        </label>
                      </div>
                      <p className="small text-muted mb-0 ps-4">
                        Visible on the <strong>Public Library Dashboard</strong> to all visitors. Anyone can open, read, and view without logging in or registering. <em>(Borrowing is strictly disabled)</em>.
                      </p>
                    </div>
                  </div>

                  <div className="col-md-6">
                    <div
                      className={`card h-100 p-3 border-2 cursor-pointer transition-all ${
                        formData.access_type === 'private'
                          ? 'border-primary bg-primary bg-opacity-10 shadow-sm'
                          : 'border-light-subtle'
                      }`}
                      onClick={() => setFormData((prev) => ({ ...prev, access_type: 'private' }))}
                      style={{ cursor: 'pointer' }}
                    >
                      <div className="d-flex align-items-center mb-2">
                        <input
                          type="radio"
                          name="access_type"
                          value="private"
                          checked={formData.access_type === 'private'}
                          onChange={handleChange}
                          className="form-check-input me-2 mt-0 fs-5"
                          id="access_private"
                        />
                        <label htmlFor="access_private" className="fw-bold mb-0 text-primary fs-6 cursor-pointer">
                          🔒 Private Access (Registered Users Only)
                        </label>
                      </div>
                      <p className="small text-muted mb-0 ps-4">
                        Only authenticated university students, staff, and registered members can view, read, and borrow. Unauthenticated visitors are blocked by backend authentication.
                      </p>
                    </div>
                  </div>
                </div>

                {formData.access_type === 'public' && (
                  <div className="form-check form-switch mt-3 ps-5">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      role="switch"
                      id="allowDownloadSwitch"
                      name="allow_download"
                      checked={formData.allow_download}
                      onChange={handleChange}
                    />
                    <label className="form-check-label small" htmlFor="allowDownloadSwitch">
                      <strong>Allow PDF File Download:</strong> When enabled, visitors can download the offline sealed PDF. Uncheck to restrict visitors to in-browser viewing only.
                    </label>
                  </div>
                )}
              </div>

              {/* ==================================================== */}
              {/* 2. BASIC METADATA */}
              {/* ==================================================== */}
              <h6 className="fw-bold text-dark mb-3">
                <i className="bi bi-info-circle me-2 text-primary"></i>2. Book Details
              </h6>
              <div className="row">
                <div className="col-md-6 mb-3">
                  <label className="form-label fw-semibold">Title <span className="text-danger">*</span></label>
                  <input
                    type="text"
                    className="form-control"
                    name="title"
                    value={formData.title}
                    onChange={handleChange}
                    required
                    placeholder="e.g., Python Programming: A Comprehensive Guide"
                  />
                </div>
                <div className="col-md-6 mb-3">
                  <label className="form-label fw-semibold">Author <span className="text-danger">*</span></label>
                  <input
                    type="text"
                    className="form-control"
                    name="author"
                    value={formData.author}
                    onChange={handleChange}
                    required
                    placeholder="e.g., John Doe"
                  />
                </div>
              </div>

              <div className="row">
                <div className="col-md-4 mb-3">
                  <label className="form-label fw-semibold">ISBN <span className="text-danger">*</span></label>
                  <input
                    type="text"
                    className="form-control"
                    name="isbn"
                    value={formData.isbn}
                    onChange={handleChange}
                    required
                    placeholder="e.g., 978-0134685991"
                  />
                  <small className="text-muted">Unique catalog identifier</small>
                </div>

                <div className="col-md-4 mb-3">
                  <label className="form-label fw-semibold">Category <span className="text-danger">*</span></label>
                  <div className="input-group">
                    <select
                      className="form-select"
                      name="category"
                      value={formData.category}
                      onChange={handleChange}
                      required
                    >
                      <option value="">-- Select Category --</option>
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name} {cat.shelf_number ? `(Shelf: ${cat.shelf_number})` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-outline-success"
                      onClick={() => setShowCategoryModal(true)}
                      title="Add new category"
                    >
                      <i className="bi bi-plus-lg"></i>
                    </button>
                  </div>
                  <small className="text-muted">Selecting category auto-suggests section & shelf</small>
                </div>

                <div className="col-md-4 mb-3">
                  <label className="form-label fw-semibold">Physical Copy Status</label>
                  <select className="form-select" name="status" value={formData.status} onChange={handleChange}>
                    <option value="available">Available in Stacks</option>
                    <option value="borrowed">Currently Borrowed</option>
                    <option value="reserved">Reserved</option>
                    <option value="unavailable">Unavailable</option>
                    <option value="damaged">Damaged</option>
                    <option value="lost">Lost</option>
                  </select>
                </div>
              </div>

              {/* Publisher + Year + Edition + Pages + Quantity */}
              <div className="row">
                <div className="col-md-4 mb-3">
                  <label className="form-label">Publisher</label>
                  <input
                    type="text"
                    className="form-control"
                    name="publisher"
                    value={formData.publisher}
                    onChange={handleChange}
                    placeholder="e.g., O'Reilly, Pearson"
                  />
                </div>
                <div className="col-md-2 mb-3">
                  <label className="form-label">Published Year</label>
                  <input
                    type="number"
                    className="form-control"
                    name="published_year"
                    value={formData.published_year}
                    onChange={handleChange}
                    placeholder="2024"
                  />
                </div>
                <div className="col-md-2 mb-3">
                  <label className="form-label">Edition</label>
                  <input
                    type="text"
                    className="form-control"
                    name="edition"
                    value={formData.edition}
                    onChange={handleChange}
                    placeholder="2nd"
                  />
                </div>
                <div className="col-md-2 mb-3">
                  <label className="form-label">Total Copies <span className="text-danger">*</span></label>
                  <input
                    type="number"
                    className="form-control"
                    name="quantity"
                    value={formData.quantity}
                    onChange={handleChange}
                    min="1"
                    required
                  />
                </div>
                <div className="col-md-2 mb-3">
                  <label className="form-label">Available Copies <span className="text-danger">*</span></label>
                  <input
                    type="number"
                    className="form-control"
                    name="available_quantity"
                    value={formData.available_quantity}
                    onChange={handleChange}
                    min="0"
                    max={formData.quantity}
                    required
                  />
                </div>
              </div>

              {/* ==================================================== */}
              {/* 3. STRUCTURED SHELVING & PHYSICAL CLASSIFICATION */}
              {/* ==================================================== */}
              <div className="p-3 mb-4 rounded-3 border bg-light">
                <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                  <h6 className="fw-bold text-primary mb-0">
                    <i className="bi bi-bookshelf me-2"></i>3. Structured Library Shelving & Location
                  </h6>
                  {autoShelfNote && (
                    <span className="badge bg-success bg-opacity-75 text-white">
                      <i className="bi bi-magic me-1"></i>{autoShelfNote}
                    </span>
                  )}
                </div>
                <p className="small text-muted mb-3">
                  Books are categorized into defined library sections and shelves to avoid random shelving. You may adjust the section and shelf manually below.
                </p>

                <div className="row">
                  <div className="col-md-4 mb-3">
                    <label className="form-label fw-semibold">Library Section</label>
                    <select
                      className="form-select"
                      name="section"
                      value={formData.section}
                      onChange={handleChange}
                    >
                      <option value="">-- Select Section --</option>
                      {sections.map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          {sec.name} {sec.code ? `(${sec.code})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-4 mb-3">
                    <label className="form-label fw-semibold">Shelf Number & Label</label>
                    <select
                      className="form-select"
                      name="shelf"
                      value={formData.shelf}
                      onChange={handleChange}
                    >
                      <option value="">-- Select Shelf --</option>
                      {availableShelves.map((sh) => (
                        <option key={sh.id} value={sh.id}>
                          {sh.section_name} → {sh.shelf_number} {sh.label ? `(${sh.label})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-4 mb-3">
                    <label className="form-label">Specific Bay / Location Note</label>
                    <input
                      type="text"
                      className="form-control"
                      name="location"
                      value={formData.location}
                      onChange={handleChange}
                      placeholder="e.g., Row 4, Aisle B"
                    />
                  </div>
                </div>
              </div>

              {/* ==================================================== */}
              {/* 4. DIGITAL COPY & AUTOMATIC WATERMARKING */}
              {/* ==================================================== */}
              <div className="p-3 mb-4 rounded-3 border" style={{ background: '#fdfbf7' }}>
                <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                  <h6 className="fw-bold text-dark mb-0">
                    <i className="bi bi-file-earmark-pdf-fill text-danger me-2"></i>4. Digital PDF Copy & University Seal
                  </h6>
                  <span className="badge bg-warning text-dark border">
                    <i className="bi bi-award-fill me-1 text-primary"></i>Official MAU Seal Watermark
                  </span>
                </div>
                <p className="small text-muted mb-3">
                  When you attach a digital PDF book, the system automatically imprints the official <strong>Mekdela Amba University (MAU) seal</strong> onto <strong>every single page</strong> (top-left emblem and bottom-right seal with MAU identification).
                </p>

                <div className="row">
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-semibold">Cover Image <small className="text-muted">(JPG/PNG)</small></label>
                    <input
                      type="file"
                      className="form-control"
                      name="cover_image"
                      accept="image/*"
                      onChange={handleChange}
                    />
                  </div>

                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-semibold text-danger">
                      <i className="bi bi-cloud-arrow-up-fill me-1"></i> Attach Book PDF Document (.pdf)
                    </label>
                    <input
                      type="file"
                      className="form-control"
                      name="pdf_file"
                      accept="application/pdf"
                      onChange={handleChange}
                    />
                    <small className="text-muted">
                      Full-text book PDF. Automatically processed with the MAU seal on every page.
                    </small>
                  </div>
                </div>

                <div className="row">
                  <div className="col-md-6 mb-3">
                    <label className="form-label">Preview Text / Excerpt</label>
                    <textarea
                      className="form-control"
                      name="sample_text"
                      value={formData.sample_text}
                      onChange={handleChange}
                      rows="2"
                      placeholder="Custom preview text excerpt..."
                    />
                  </div>
                  <div className="col-md-6 mb-3">
                    <label className="form-label">Book Description & Summary</label>
                    <textarea
                      className="form-control"
                      name="description"
                      value={formData.description}
                      onChange={handleChange}
                      rows="2"
                      placeholder="Comprehensive overview of book topics..."
                    />
                  </div>
                </div>
              </div>

              {/* FORM BUTTONS */}
              <div className="d-flex gap-2">
                <button type="submit" className="btn btn-primary px-4 py-2" disabled={saving}>
                  {saving ? (
                    <><span className="spinner-border spinner-border-sm me-2"></span>Processing & Applying Seal...</>
                  ) : editingBook ? (
                    <><i className="bi bi-check-circle me-1"></i> Update Book</>
                  ) : (
                    <><i className="bi bi-plus-circle me-1"></i> Add Book & Seal PDF</>
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary px-3 py-2"
                  onClick={() => {
                    resetForm();
                    setShowForm(false);
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD CATEGORY MODAL */}
      {showCategoryModal && (
        <div
          className="modal show d-block"
          style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowCategoryModal(false); }}
        >
          <div className="modal-dialog">
            <div className="modal-content rounded-4 shadow">
              <div className="modal-header bg-success text-white">
                <h5 className="modal-title">➕ Add New Category & Shelf Assignment</h5>
                <button type="button" className="btn-close btn-close-white" onClick={() => setShowCategoryModal(false)}></button>
              </div>
              <form onSubmit={handleCreateCategory}>
                <div className="modal-body">
                  <div className="mb-3">
                    <label className="form-label fw-semibold">Category Name <span className="text-danger">*</span></label>
                    <input
                      type="text"
                      className="form-control"
                      value={newCategory.name}
                      onChange={(e) => setNewCategory({ ...newCategory, name: e.target.value })}
                      placeholder="e.g., Python Programming"
                      autoFocus
                      required
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label fw-semibold">Assign to Library Shelf (Optional)</label>
                    <select
                      className="form-select"
                      value={newCategory.shelf}
                      onChange={(e) => setNewCategory({ ...newCategory, shelf: e.target.value })}
                    >
                      <option value="">-- Select Shelf --</option>
                      {shelves.map((sh) => (
                        <option key={sh.id} value={sh.id}>
                          {sh.section_name} → {sh.shelf_number} {sh.label ? `(${sh.label})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="mb-3">
                    <label className="form-label">Description (Optional)</label>
                    <textarea
                      className="form-control"
                      value={newCategory.description}
                      onChange={(e) => setNewCategory({ ...newCategory, description: e.target.value })}
                      rows="2"
                      placeholder="Short description"
                    />
                  </div>
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-secondary" onClick={() => setShowCategoryModal(false)} disabled={creatingCategory}>Cancel</button>
                  <button type="submit" className="btn btn-success" disabled={creatingCategory || !newCategory.name.trim()}>
                    {creatingCategory ? <><span className="spinner-border spinner-border-sm me-2"></span>Saving...</> : 'Create Category'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* SEARCH + FILTERS */}
      <div className="card shadow-sm border-0 rounded-4 mb-4 p-3 bg-white">
        <div className="row g-2 align-items-center">
          <div className="col-lg-4 col-md-6">
            <div className="input-group">
              <span className="input-group-text bg-light border-0"><i className="bi bi-search"></i></span>
              <input
                type="text"
                className="form-control border-0 bg-light"
                placeholder="Search title, author, ISBN..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="col-lg-2 col-md-3 col-sm-6">
            <select
              className="form-select bg-light border-0"
              value={filterAccess}
              onChange={(e) => setFilterAccess(e.target.value)}
            >
              <option value="all">All Access Types</option>
              <option value="public">🌐 Public (Open Access)</option>
              <option value="private">🔒 Private (Members Only)</option>
            </select>
          </div>

          <div className="col-lg-2 col-md-3 col-sm-6">
            <select
              className="form-select bg-light border-0"
              value={filterSection}
              onChange={(e) => {
                setFilterSection(e.target.value);
                setFilterShelf('all');
              }}
            >
              <option value="all">All Sections</option>
              {sections.map((sec) => (
                <option key={sec.id} value={sec.id}>
                  {sec.code ? `${sec.code}: ` : ''}{sec.name}
                </option>
              ))}
            </select>
          </div>

          <div className="col-lg-2 col-md-3 col-sm-6">
            <select
              className="form-select bg-light border-0"
              value={filterShelf}
              onChange={(e) => setFilterShelf(e.target.value)}
            >
              <option value="all">All Shelves</option>
              {filterShelvesList.map((sh) => (
                <option key={sh.id} value={sh.id}>
                  {sh.shelf_number} {sh.label ? `(${sh.label})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="col-lg-2 col-md-3 col-sm-6">
            <select
              className="form-select bg-light border-0"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="all">All Status</option>
              <option value="available">Available</option>
              <option value="borrowed">Borrowed</option>
              <option value="reserved">Reserved</option>
            </select>
          </div>
        </div>
      </div>

      {/* BOOKS TABLE */}
      <div className="card shadow-sm border-0 rounded-4 overflow-hidden bg-white">
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th style={{ width: '60px' }}>Cover</th>
                <th>Title & ISBN</th>
                <th>Access Option</th>
                <th>Category</th>
                <th>Section & Shelf</th>
                <th>MAU Seal / Digital</th>
                <th>Available</th>
                <th style={{ minWidth: '220px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredBooks.map((book) => {
                const isPublic = book.access_type === 'public';
                const hasPdf = Boolean(book.pdf_url || book.pdf_file || book.has_digital_copy);
                const isSealed = Boolean(book.is_watermarked || book.watermarked_pdf);

                return (
                  <tr key={book.id}>
                    <td>
                      {book.cover_image ? (
                        <img
                          src={book.cover_image}
                          alt={book.title}
                          style={{ width: '42px', height: '58px', objectFit: 'cover' }}
                          className="rounded shadow-sm"
                        />
                      ) : (
                        <span style={{ fontSize: '1.8rem' }}>📖</span>
                      )}
                    </td>

                    <td>
                      <div className="fw-bold text-dark">{book.title}</div>
                      <small className="text-muted">by {book.author}</small>
                      {book.isbn && (
                        <div>
                          <small className="text-muted font-monospace">ISBN: {book.isbn}</small>
                        </div>
                      )}
                    </td>

                    {/* Access Option Badge */}
                    <td>
                      {isPublic ? (
                        <span className="badge bg-success bg-opacity-10 text-success border border-success-subtle px-2 py-1">
                          <i className="bi bi-globe me-1"></i>Public (Open)
                        </span>
                      ) : (
                        <span className="badge bg-primary bg-opacity-10 text-primary border border-primary-subtle px-2 py-1">
                          <i className="bi bi-lock-fill me-1"></i>Private (Members)
                        </span>
                      )}
                    </td>

                    <td>
                      <span className="badge bg-secondary px-2 py-1">
                        {book.category_name || 'Uncategorized'}
                      </span>
                    </td>

                    {/* Section & Shelf */}
                    <td>
                      {book.shelf_details ? (
                        <div>
                          <div className="fw-semibold text-dark small">
                            {book.shelf_details.section_name}
                          </div>
                          <span className="badge bg-info bg-opacity-10 text-dark border border-info-subtle">
                            {book.shelf_details.shelf_number}
                            {book.shelf_details.label ? ` • ${book.shelf_details.label}` : ''}
                          </span>
                        </div>
                      ) : (
                        <span className="text-muted small fst-italic">Unassigned</span>
                      )}
                    </td>

                    {/* MAU Seal & Digital Status */}
                    <td>
                      {isSealed ? (
                        <span className="badge bg-primary text-white" title="Official MAU Seal stamped on every page">
                          <i className="bi bi-award-fill me-1"></i>{activeSealLabel} Sealed
                          {book.pdf_page_count ? ` (${book.pdf_page_count} p)` : ''}
                        </span>
                      ) : hasPdf ? (
                        <span className="badge bg-warning text-dark" title="PDF uploaded, seal pending">
                          <i className="bi bi-file-earmark-pdf me-1"></i>PDF Ready
                        </span>
                      ) : (
                        <span className="badge bg-light text-muted border">No PDF</span>
                      )}
                    </td>

                    <td>
                      <span className={`fw-bold ${Number(book.available_copies ?? book.available_quantity ?? 0) > 0 ? 'text-success' : 'text-danger'}`}>
                        {book.available_copies ?? book.available_quantity ?? 0}
                      </span>
                      <span className="text-muted">/{book.total_copies ?? book.quantity ?? 1}</span>
                    </td>

                    <td>
                      <div className="btn-group btn-group-sm" role="group">
                        <button
                          className="btn btn-outline-info"
                          onClick={() => setReadingBook(book)}
                          title="Open in Viewer with MAU Seal"
                        >
                          <i className="bi bi-eye"></i> Read
                        </button>

                        <button
                          className="btn btn-outline-success"
                          onClick={() => setIssueBookTarget(book)}
                          title={isPublic ? 'Public books are for online reading and cannot be borrowed' : 'Issue Book to Member'}
                          disabled={isPublic || Number(book.available_copies ?? book.available_quantity ?? 0) <= 0}
                        >
                          <i className="bi bi-journal-arrow-up"></i>
                        </button>

                        {hasPdf && (
                          <button
                            className="btn btn-outline-warning"
                            onClick={() => handleTriggerWatermark(book)}
                            disabled={watermarkingId === book.id}
                            title="Re-apply official MAU Seal watermark"
                          >
                            {watermarkingId === book.id ? (
                              <span className="spinner-border spinner-border-sm"></span>
                            ) : (
                              <i className="bi bi-award"></i>
                            )}
                          </button>
                        )}

                        <button
                          className="btn btn-outline-primary"
                          onClick={() => handleEdit(book)}
                          title="Edit"
                        >
                          <i className="bi bi-pencil"></i>
                        </button>

                        <button
                          className="btn btn-outline-danger"
                          onClick={() => handleDelete(book.id, book.title)}
                          title="Delete"
                        >
                          <i className="bi bi-trash"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filteredBooks.length === 0 && (
          <div className="text-center py-5 bg-light">
            <div style={{ fontSize: '3.5rem' }}>📚</div>
            <h5>No books match your criteria</h5>
            <p className="text-muted">
              {search || filterStatus !== 'all' || filterAccess !== 'all' || filterSection !== 'all' || filterShelf !== 'all'
                ? 'Try resetting the filters'
                : 'Click "Add New Book" to populate the catalog'}
            </p>
          </div>
        )}
      </div>

      {/* Real Book Reader Modal */}
      {readingBook && (
        <BookReaderModal
          book={readingBook}
          onClose={() => setReadingBook(null)}
          isLibrarian={true}
          onBookUpdated={fetchBooks}
        />
      )}

      {/* Direct Issue Modal */}
      {issueBookTarget && (
        <IssueBookModal
          initialBook={issueBookTarget}
          onClose={() => setIssueBookTarget(null)}
          onSuccess={fetchBooks}
        />
      )}
    </div>
  );
};

export default BookManagement;
