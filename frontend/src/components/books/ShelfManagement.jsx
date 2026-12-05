import React, { useState, useEffect } from 'react';
import { toast } from 'react-toastify';
import { useSearchParams } from 'react-router-dom';
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import apiClient from '../../services/apiClient';
import BookReaderModal from './BookReaderModal';
import './ShelfManagement.css';

const BOOKS_PER_PAGE = 24;

const ShelfManagement = () => {
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  
  // Data State
  const [shelves, setShelves] = useState([]);
  const [stats, setStats] = useState(null);
  
  // Navigation State
  const [selectedSection, setSelectedSection] = useState(null);
  const [selectedShelf, setSelectedShelf] = useState(null);
  
  // Shelf Books State
  const [shelfBooks, setShelfBooks] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalBooks, setTotalBooks] = useState(0);
  
  // 👇 SEARCH STATES 👇
  const [globalSearch, setGlobalSearch] = useState(''); // Searches Shelves/Sections
  const [bookSearch, setBookSearch] = useState('');     // Searches Books inside a shelf
  
  const [readingBook, setReadingBook] = useState(null);
  const COLORS = ['#3975c6', '#26966a', '#c98532', '#8064bd', '#d6535d', '#168c88'];

  useEffect(() => {
    fetchLayout();
  }, []);

  const fetchLayout = async () => {
    setLoading(true);
    try {
      const [shelvesRes, statsRes] = await Promise.all([
        apiClient.get('/books/shelves/'),
        apiClient.get('/books/shelves/layout_stats/'),
      ]);
      const shelvesData = shelvesRes.data.results || shelvesRes.data || [];
      setShelves(shelvesData);
      setStats(statsRes.data);

      // Auto-open shelf if coming from BookList "Find on Shelf" button
      const shelfIdFromUrl = searchParams.get('shelf');
      if (shelfIdFromUrl) {
        const targetShelf = shelvesData.find(s => String(s.id) === String(shelfIdFromUrl));
        if (targetShelf) {
          setSelectedSection(targetShelf.section_name);
          loadShelfBooks(targetShelf);
        }
      }
    } catch (err) {
      toast.error('Failed to load library layout.');
    } finally {
      setLoading(false);
    }
  };

  const loadShelfBooks = async (shelf, page = 1) => {
    if (shelf) setSelectedShelf(shelf);
    setCurrentPage(page);
    setBookSearch(''); // Clear book search when switching shelves
    
    try {
      const res = await apiClient.get(`/books/books/?shelf=${shelf.id}&page=${page}&page_size=${BOOKS_PER_PAGE}`);
      const data = res.data;
      
      setShelfBooks(data.results || data || []);
      setTotalBooks(data.count || (data.results ? data.results.length : 0));
      setTotalPages(Math.ceil((data.count || 0) / BOOKS_PER_PAGE));
    } catch (err) {
      toast.error('Failed to load books for this shelf.');
    }
  };

  if (loading) {
    return (
      <div className="text-center mt-5 py-5">
        <div className="spinner-border text-primary" style={{ width: '3rem', height: '3rem' }} />
        <p className="mt-3 text-muted">Loading Library Layout...</p>
      </div>
    );
  }

  const pieData = stats?.sections.map((s) => ({
    name: s.name.toUpperCase(),
    value: s.book_count,
  })) || [];

  const barData = stats?.sections.map((s) => ({
    name: s.name.toUpperCase(),
    Shelves: s.shelf_count,
    Books: s.book_count,
  })) || [];

  // 👇 FILTERING LOGIC 👇
  
  // Filter sections based on global search
  const filteredSections = stats?.sections.filter(s => 
    s.name.toLowerCase().includes(globalSearch.toLowerCase())
  ) || [];

  // Filter shelves based on selected section AND global search
  const filteredShelves = (selectedSection
    ? shelves.filter((s) => s.section_name === selectedSection)
    : shelves
  ).filter(shelf => 
    (shelf.label && shelf.label.toLowerCase().includes(globalSearch.toLowerCase())) ||
    shelf.shelf_number.toLowerCase().includes(globalSearch.toLowerCase())
  );

  // Filter books based on book search
  const filteredBooks = shelfBooks.filter(book => 
    book.title.toLowerCase().includes(bookSearch.toLowerCase()) || 
    book.author.toLowerCase().includes(bookSearch.toLowerCase())
  );

  const handleSyncBlueprint = async () => {
    try {
      const res = await apiClient.post('/books/shelves/seed_defaults/');
      toast.success(res.data?.message || 'Standard shelving blueprint synchronized!');
      fetchLayout();
    } catch (err) {
      toast.error('Failed to sync shelving blueprint.');
    }
  };

  return (
    <div className="shelf-dashboard">
      {/* Header */}
      <div className="d-flex justify-content-between align-items-center mb-4 flex-wrap gap-3">
        <div>
          <h2 className="fw-bold text-dark mb-0">📚 Library Structured Shelving & Layout</h2>
          <p className="text-muted mb-0 small">Section A (Programming) • Section B (Computer Science) • Multi-Shelf Categorization</p>
        </div>
        <div className="d-flex gap-2">
          <button className="btn btn-outline-primary bg-white shadow-sm" onClick={handleSyncBlueprint} title="Ensure standard Section A and Section B categories are mapped to shelves">
            <i className="bi bi-diagram-3 me-2"></i>Sync Standard Blueprint
          </button>
          <button className="btn btn-outline-secondary bg-white shadow-sm" onClick={fetchLayout}>
            <i className="bi bi-arrow-clockwise me-2"></i>Refresh Data
          </button>
        </div>
      </div>

      {/* 3D STATS */}
      <div className="row g-4 mb-5">
        <div className="col-md-4">
          <div className="stat-card-3d bg-primary">
            <h5 className="text-white-50">Total Sections</h5>
            <h1 className="display-5 fw-bold mb-0">{stats?.total_sections || 0}</h1>
            <i className="bi bi-layers"></i>
          </div>
        </div>
        <div className="col-md-4">
          <div className="stat-card-3d bg-success">
            <h5 className="text-white-50">Total Shelves</h5>
            <h1 className="display-5 fw-bold mb-0">{stats?.total_shelves || 0}</h1>
            <i className="bi bi-grid-3x3-gap"></i>
          </div>
        </div>
        <div className="col-md-4">
          <div className="stat-card-3d bg-warning text-dark">
            <h5 className="text-dark-50">Books Placed</h5>
            <h1 className="display-5 fw-bold mb-0">{stats?.total_books_placed || 0}</h1>
            <i className="bi bi-book"></i>
          </div>
        </div>
      </div>

      {/* CHARTS */}
      <div className="row g-4 mb-5">
        <div className="col-lg-6">
          <div className="card shadow-sm border-0 rounded-4 h-100">
            <div className="card-header bg-white fw-bold py-3 text-primary">
              <i className="bi bi-pie-chart me-2"></i>Books per Section
            </div>
            <div className="card-body" style={{ height: 300 }}>
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={60} outerRadius={90} label>
                    {pieData.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
        <div className="col-lg-6">
          <div className="card shadow-sm border-0 rounded-4 h-100">
            <div className="card-header bg-white fw-bold py-3 text-success">
              <i className="bi bi-bar-chart me-2"></i>Shelves vs Books
            </div>
            <div className="card-body" style={{ height: 300 }}>
              <ResponsiveContainer>
                <BarChart data={barData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="Shelves" fill="#3975c6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Books" fill="#26966a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* INTERACTIVE DRILL-DOWN */}
      <div className="row g-4">
        {/* Sidebar */}
        <div className="col-lg-3">
          <div className="card shadow-sm border-0 rounded-4 h-100">
            
            {/* Sidebar Header & Search */}
            <div className="card-header bg-white py-3">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <span className="fw-bold">{selectedSection ? 'Select Shelf' : 'Select Section'}</span>
                {selectedSection && (
                  <button
                    className="btn btn-sm btn-outline-secondary"
                    onClick={() => {
                      setSelectedSection(null);
                      setSelectedShelf(null);
                      setShelfBooks([]);
                      setGlobalSearch('');
                    }}
                  >
                    <i className="bi bi-arrow-left"></i> Back
                  </button>
                )}
              </div>
              {/* Global Search Input */}
              <div className="input-group input-group-sm">
                <span className="input-group-text bg-light border-0"><i className="bi bi-search"></i></span>
                <input 
                  type="text" 
                  className="form-control border-0 bg-light" 
                  placeholder={selectedSection ? "Search shelves..." : "Search sections..."}
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="card-body p-3">
              {!selectedSection ? (
                filteredSections.length > 0 ? (
                  filteredSections.map((s) => (
                    <div
                      key={s.id}
                      className="section-list-item d-flex justify-content-between align-items-center"
                      onClick={() => setSelectedSection(s.name)}
                    >
                      <div>
                        <h6 className="mb-0 fw-bold">{s.name}</h6>
                        <small className="text-muted">{s.shelf_count} Shelves</small>
                      </div>
                      <i className="bi bi-chevron-right text-muted"></i>
                    </div>
                  ))
                ) : (
                  <div className="text-center text-muted py-3">No sections found</div>
                )
              ) : (
                filteredShelves.length > 0 ? (
                  filteredShelves.map((shelf) => (
                    <div
                      key={shelf.id}
                      className={`section-list-item d-flex justify-content-between align-items-center ${selectedShelf?.id === shelf.id ? 'active' : ''}`}
                      onClick={() => loadShelfBooks(shelf)}
                    >
                      <div>
                        <h6 className="mb-0 fw-bold">{shelf.label || `Shelf ${shelf.shelf_number}`}</h6>
                        <small className={selectedShelf?.id === shelf.id ? 'text-white-50' : 'text-muted'}>
                          {shelf.section_name} - No. {shelf.shelf_number}
                        </small>
                      </div>
                      <span className={`badge ${selectedShelf?.id === shelf.id ? 'bg-white text-primary' : 'bg-primary'} rounded-pill`}>
                        {shelf.book_count}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="text-center text-muted py-3">No shelves found</div>
                )
              )}
            </div>
          </div>
        </div>

        {/* The Physical Rack Container */}
        <div className="col-lg-9">
          <div className="card shadow-sm border-0 rounded-4 h-100">
            
            {/* Rack Header & Book Search */}
            <div className="card-header bg-white fw-bold py-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
              {selectedShelf ? (
                <>
                  <span>
                    <i className="bi bi-bookshelf me-2 text-warning"></i>
                    {selectedShelf.label || `Shelf ${selectedShelf.shelf_number}`} 
                    <span className="text-muted ms-2 fs-6">
                      (Showing {filteredBooks.length} of {totalBooks} books)
                    </span>
                  </span>
                  
                  {/* Shelf Book Search Input */}
                  <div className="input-group input-group-sm" style={{ maxWidth: '300px' }}>
                    <span className="input-group-text bg-light border-0"><i className="bi bi-search"></i></span>
                    <input 
                      type="text" 
                      className="form-control border-0 bg-light" 
                      placeholder="Search by book title or author..." 
                      value={bookSearch}
                      onChange={(e) => setBookSearch(e.target.value)}
                    />
                  </div>
                </>
              ) : (
                'Select a shelf to view the physical rack'
              )}
            </div>
            
            <div className="card-body p-4" style={{ background: '#e9ecef' }}>
              {selectedShelf ? (
                filteredBooks.length > 0 ? (
                  <>
                    {/* THE 3D WOODEN RACK */}
                    <div className="library-rack-container">
                      <div className="shelf-row">
                        {filteredBooks.map((book, index) => (
                          <div 
                            key={book.id} 
                            className="book-item" 
                            onClick={() => setReadingBook(book)}
                            title={book.title}
                          >
                            {book.cover_image ? (
                              <img src={book.cover_image} alt={book.title} className="book-cover-img" />
                            ) : (
                              <div 
                                className="book-spine" 
                                style={{ backgroundColor: COLORS[index % COLORS.length] }}
                              >
                                <span className="book-spine-text">
                                  {book.title} - {book.author}
                                </span>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* PAGINATION (Hide if searching to avoid confusion) */}
                    {!bookSearch && totalPages > 1 && (
                      <div className="shelf-pagination">
                        <button 
                          className="btn btn-light btn-sm shadow-sm text-dark fw-bold" 
                          disabled={currentPage === 1}
                          onClick={() => loadShelfBooks(selectedShelf, currentPage - 1)}
                        >
                          <i className="bi bi-chevron-left"></i> Previous
                        </button>
                        <span className="text-dark fw-bold">
                          Page {currentPage} of {totalPages}
                        </span>
                        <button 
                          className="btn btn-light btn-sm shadow-sm text-dark fw-bold" 
                          disabled={currentPage === totalPages}
                          onClick={() => loadShelfBooks(selectedShelf, currentPage + 1)}
                        >
                          Next <i className="bi bi-chevron-right"></i>
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-center py-5 text-muted">
                    <i className="bi bi-search display-1 mb-3 text-secondary"></i>
                    <h4>No books match your search</h4>
                    <p>Try searching for a different title or author.</p>
                  </div>
                )
              ) : (
                <div className="text-center py-5 text-muted">
                  <i className="bi bi-hand-index-thumb display-1 mb-3 text-secondary"></i>
                  <h4>Click a shelf to view its books</h4>
                  <p>The books will appear here exactly as they look in the physical library.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {readingBook && (
        <BookReaderModal
          book={readingBook}
          onClose={() => setReadingBook(null)}
          isLibrarian={true}
          onBookUpdated={fetchLayout}
        />
      )}
    </div>
  );
};

export default ShelfManagement;