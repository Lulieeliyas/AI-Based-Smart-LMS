import React, { useEffect, useState } from "react";
import api from "../../services/apiClient";

const SealManagement = () => {
  const [activeSeal, setActiveSeal] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [name, setName] = useState("");
  const [shortLabel, setShortLabel] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState(null);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  const loadSealData = async () => {
    setLoading(true);
    try {
      const [activeRes, historyRes] = await Promise.all([
        api.get("/books/seal/active/"),
        api.get("/books/seal/history/"),
      ]);
      setActiveSeal(activeRes.data);
      setHistory(Array.isArray(historyRes.data) ? historyRes.data : []);
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to load university seal data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSealData();
  }, []);

  const handleUpload = async (e) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    if (!file) {
      setError("Please select a seal image file (PNG, JPG, or WEBP).");
      return;
    }

    const formData = new FormData();
    formData.append("image", file);
    formData.append("name", name.trim() || "Mekdela Amba University");
    formData.append("short_label", shortLabel.trim() || "MAU");
    formData.append("notes", notes.trim());

    setUploading(true);
    try {
      await api.post("/books/seal/upload/", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setMessage("University seal updated successfully. All new PDFs and the online viewer will now use this seal.");
      setName("");
      setShortLabel("");
      setNotes("");
      setFile(null);
      await loadSealData();
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to upload university seal.");
    } finally {
      setUploading(false);
    }
  };

  if (loading) {
    return <div className="p-4 text-center text-muted">Loading university seal settings...</div>;
  }

  return (
    <div className="seal-management p-3">
      <div className="row g-4">
        <div className="col-lg-5">
          <div className="card shadow-sm h-100">
            <div className="card-header bg-primary text-white">
              <h5 className="mb-0">Current Active University Seal</h5>
            </div>
            <div className="card-body text-center">
              <img
                src={activeSeal?.image_url || "/images/mau_seal.png"}
                alt={activeSeal?.name || "University Seal"}
                style={{ width: "140px", height: "140px", objectFit: "contain" }}
                className="mb-3 border rounded p-2 bg-light"
              />
              <h6 className="fw-bold mb-1">{activeSeal?.name || "Mekdela Amba University"}</h6>
              <span className="badge bg-info text-dark mb-2">
                Label: {activeSeal?.short_label || "MAU"}
              </span>
              <p className="text-muted small mb-0">
                Updated by: <strong>{activeSeal?.uploaded_by_name || "System Default"}</strong>
              </p>
              {activeSeal?.created_at && (
                <p className="text-muted small">
                  Date: {new Date(activeSeal.created_at).toLocaleString()}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="col-lg-7">
          <div className="card shadow-sm h-100">
            <div className="card-header bg-dark text-white">
              <h5 className="mb-0">Update Official University Seal</h5>
            </div>
            <div className="card-body">
              {message && <div className="alert alert-success py-2">{message}</div>}
              {error && <div className="alert alert-danger py-2">{error}</div>}
              <form onSubmit={handleUpload}>
                <div className="mb-3">
                  <label className="form-label fw-semibold">University / Institution Name</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g., University of Gondar"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="row g-3 mb-3">
                  <div className="col-md-5">
                    <label className="form-label fw-semibold">Short Label (Watermark Text)</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g., UoG or MAU"
                      maxLength={32}
                      value={shortLabel}
                      onChange={(e) => setShortLabel(e.target.value)}
                    />
                  </div>
                  <div className="col-md-7">
                    <label className="form-label fw-semibold">Seal Image File (PNG/JPG)</label>
                    <input
                      type="file"
                      className="form-control"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => setFile(e.target.files?.[0] || null)}
                    />
                  </div>
                </div>
                <div className="mb-3">
                  <label className="form-label fw-semibold">Change Reason / Notes</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Optional note for audit trail"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn-primary" disabled={uploading}>
                  {uploading ? "Uploading Seal..." : "Upload & Activate New Seal"}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>

      <div className="card shadow-sm mt-4">
        <div className="card-header">
          <h6 className="mb-0 fw-bold">Seal Change Audit History</h6>
        </div>
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th>Preview</th>
                <th>Institution</th>
                <th>Label</th>
                <th>Changed By</th>
                <th>Date &amp; Time</th>
                <th>Notes</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center text-muted py-3">
                    No custom seal uploads recorded yet. Using default MAU seal.
                  </td>
                </tr>
              ) : (
                history.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <img
                        src={item.image_url || "/images/mau_seal.png"}
                        alt={item.name}
                        style={{ width: "36px", height: "36px", objectFit: "contain" }}
                      />
                    </td>
                    <td className="fw-semibold">{item.name}</td>
                    <td><span className="badge bg-secondary">{item.short_label}</span></td>
                    <td>{item.uploaded_by_name || item.uploaded_by_username || "—"}</td>
                    <td>{item.created_at ? new Date(item.created_at).toLocaleString() : "—"}</td>
                    <td className="small text-muted">{item.notes || "—"}</td>
                    <td>
                      {item.is_active ? (
                        <span className="badge bg-success">Active</span>
                      ) : (
                        <span className="badge bg-light text-dark border">Archived</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default SealManagement;
