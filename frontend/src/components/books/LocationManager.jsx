import React, { useState, useEffect } from 'react';
import { toast } from 'react-toastify';
import apiClient from '../../services/apiClient';

const LocationManager = () => {
  const [sections, setSections] = useState([]);
  const [shelves, setShelves] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newSection, setNewSection] = useState({ name: '', description: '' });
  const [newShelf, setNewShelf] = useState({ section: '', shelf_number: '', label: '' });

  useEffect(() => { fetchData(); }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [secRes, shelfRes] = await Promise.all([
        apiClient.get('/books/sections/'),
        apiClient.get('/books/shelves/'),
      ]);
      setSections(secRes.data.results || secRes.data);
      setShelves(shelfRes.data.results || shelfRes.data);
    } catch (err) {
      toast.error('Failed to load locations.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateSection = async (e) => {
    e.preventDefault();
    if (!newSection.name.trim()) return toast.error('Section name is required');
    try {
      await apiClient.post('/books/sections/', newSection);
      toast.success('Section created successfully!');
      setNewSection({ name: '', description: '' });
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.name?.[0] || 'Failed to create section. Name might be duplicate.');
    }
  };

  const handleCreateShelf = async (e) => {
    e.preventDefault();
    if (!newShelf.section || !newShelf.shelf_number.trim()) {
      return toast.error('Section and Shelf Number are required');
    }
    try {
      await apiClient.post('/books/shelves/', newShelf);
      toast.success('Shelf created successfully!');
      setNewShelf({ section: '', shelf_number: '', label: '' });
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.non_field_errors?.[0] || 'Failed to create shelf. It may already exist.');
    }
  };

  const handleDeleteSection = async (id) => {
    if (!window.confirm('Delete this section and all its shelves?')) return;
    try {
      await apiClient.delete(`/books/sections/${id}/`);
      toast.success('Section deleted');
      fetchData();
    } catch (err) {
      toast.error('Failed to delete. Ensure no books are assigned.');
    }
  };

  const handleDeleteShelf = async (id) => {
    if (!window.confirm('Delete this shelf?')) return;
    try {
      await apiClient.delete(`/books/shelves/${id}/`);
      toast.success('Shelf deleted');
      fetchData();
    } catch (err) {
      toast.error('Failed to delete shelf.');
    }
  };

  if (loading) return <div className="text-center mt-5"><div className="spinner-border" /></div>;

  return (
    <div className="container-fluid mt-4">
      <h2 className="fw-bold mb-4">🏷️ Location & Layout Management</h2>

      <div className="row g-4">
        <div className="col-md-4">
          <div className="card shadow-sm border-0 rounded-4 h-100">
            <div className="card-header bg-white fw-bold py-3">Create New Section</div>
            <div className="card-body">
              <form onSubmit={handleCreateSection}>
                <div className="mb-3">
                  <label className="form-label">Section Name</label>
                  <input
                    type="text"
                    className="form-control"
                    value={newSection.name}
                    onChange={(e) => setNewSection({ ...newSection, name: e.target.value })}
                    placeholder="e.g., Science & Technology"
                    required
                  />
                </div>
                <div className="mb-3">
                  <label className="form-label">Description (Optional)</label>
                  <textarea
                    className="form-control"
                    rows="2"
                    value={newSection.description}
                    onChange={(e) => setNewSection({ ...newSection, description: e.target.value })}
                  />
                </div>
                <button type="submit" className="btn btn-primary w-100">Add Section</button>
              </form>
            </div>
          </div>
        </div>

        <div className="col-md-8">
          <div className="card shadow-sm border-0 rounded-4 h-100">
            <div className="card-header bg-white fw-bold py-3">Create New Shelf</div>
            <div className="card-body">
              <form onSubmit={handleCreateShelf} className="row g-3 align-items-end">
                <div className="col-md-4">
                  <label className="form-label">Select Section</label>
                  <select
                    className="form-select"
                    value={newShelf.section}
                    onChange={(e) => setNewShelf({ ...newShelf, section: e.target.value })}
                    required
                  >
                    <option value="">-- Choose Section --</option>
                    {sections.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div className="col-md-3">
                  <label className="form-label">Shelf Number</label>
                  <input
                    type="text"
                    className="form-control"
                    value={newShelf.shelf_number}
                    onChange={(e) => setNewShelf({ ...newShelf, shelf_number: e.target.value })}
                    placeholder="e.g., Shelf 1"
                    required
                  />
                </div>
                <div className="col-md-3">
                  <label className="form-label">Label (Optional)</label>
                  <input
                    type="text"
                    className="form-control"
                    value={newShelf.label}
                    onChange={(e) => setNewShelf({ ...newShelf, label: e.target.value })}
                    placeholder="e.g., Programming"
                  />
                </div>
                <div className="col-md-2">
                  <button type="submit" className="btn btn-success w-100">Add Shelf</button>
                </div>
              </form>
            </div>
          </div>
        </div>

        <div className="col-12 mt-4">
          <h4 className="mb-3">Current Library Layout</h4>
          {sections.map((section) => {
            const sectionShelves = shelves.filter((s) => s.section === section.id);
            return (
              <div key={section.id} className="card shadow-sm border-0 rounded-4 mb-3">
                <div className="card-header bg-light d-flex justify-content-between align-items-center py-3">
                  <div>
                    <h5 className="mb-0 fw-bold text-primary">{section.name}</h5>
                    <small className="text-muted">{section.description}</small>
                  </div>
                  <button className="btn btn-sm btn-outline-danger" onClick={() => handleDeleteSection(section.id)}>
                    Delete Section
                  </button>
                </div>
                <div className="card-body p-0">
                  {sectionShelves.length > 0 ? (
                    <ul className="list-group list-group-flush">
                      {sectionShelves.map((shelf) => (
                        <li key={shelf.id} className="list-group-item d-flex justify-content-between align-items-center py-3">
                          <div>
                            <strong>{shelf.shelf_number}</strong>
                            {shelf.label && <span className="ms-2 text-muted">({shelf.label})</span>}
                          </div>
                          <div>
                            <span className="badge bg-info me-3">{shelf.book_count} Books</span>
                            <button className="btn btn-sm btn-outline-danger" onClick={() => handleDeleteShelf(shelf.id)}>
                              <i className="bi bi-trash"></i>
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="p-3 text-muted mb-0">No shelves created in this section yet.</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default LocationManager;