import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import externalDashboardService from "../../services/externalDashboardService";

const SEAT_CARD_CLASS = {
  available: "border-success bg-success bg-opacity-10",
  occupied: "border-primary bg-primary bg-opacity-10",
  reserved: "border-warning bg-warning bg-opacity-10",
  maintenance: "border-danger bg-danger bg-opacity-10",
};

const SEAT_BADGE = {
  available: "bg-success",
  occupied: "bg-primary",
  reserved: "bg-warning text-dark",
  maintenance: "bg-danger",
};

const EMPTY_SEAT_FORM = {
  id: null,
  seat_code: "",
  zone: "",
  capacity: 1,
  status: "available",
  occupant_name: "",
  agenda_item_id: "",
  notes: "",
};

const SeatingManagementPanel = ({ slug, actions, hasAgendaModule }) => {
  const [seats, setSeats] = useState([]);
  const [agendaItems, setAgendaItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_SEAT_FORM);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const promises = [externalDashboardService.listSeats(slug)];
      if (hasAgendaModule) {
        promises.push(externalDashboardService.listAgenda(slug));
      }
      const results = await Promise.all(promises);
      setSeats(results[0].data?.seats || []);
      if (results[1]) {
        setAgendaItems(results[1].data?.items || []);
      }
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to load seating allocations.");
    } finally {
      setLoading(false);
    }
  }, [slug, hasAgendaModule]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.seat_code.trim()) {
      toast.error("Seat code is required.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        seat_code: form.seat_code.trim(),
        zone: form.zone.trim(),
        capacity: Number(form.capacity) || 1,
        status: form.status,
        occupant_name: form.occupant_name.trim(),
        agenda_item_id: form.agenda_item_id ? Number(form.agenda_item_id) : null,
        notes: form.notes.trim(),
      };
      if (form.id) {
        await externalDashboardService.updateSeat(slug, form.id, payload);
        toast.success(`Seat "${payload.seat_code}" updated.`);
      } else {
        await externalDashboardService.createSeat(slug, payload);
        toast.success(`Seat "${payload.seat_code}" added.`);
      }
      setForm(EMPTY_SEAT_FORM);
      setShowForm(false);
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to save seat.");
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (seat, newStatus) => {
    try {
      const payload = { status: newStatus };
      if (newStatus === "available") {
        payload.occupant_name = "";
      }
      await externalDashboardService.updateSeat(slug, seat.id, payload);
      toast.success(`Seat ${seat.seat_code} set to ${newStatus}.`);
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to update seat.");
    }
  };

  const handleDelete = async (seat) => {
    try {
      await externalDashboardService.deleteSeat(slug, seat.id);
      toast.success(`Seat ${seat.seat_code} deleted.`);
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to delete seat.");
    }
  };

  const filtered = seats.filter((s) => {
    const matchesStatus = statusFilter === "all" || s.status === statusFilter;
    const text = `${s.seat_code} ${s.zone} ${s.occupant_name} ${s.agenda_item_title || ""}`.toLowerCase();
    return matchesStatus && text.includes(search.trim().toLowerCase());
  });

  return (
    <div className="p-3">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h5 className="mb-0 fw-bold">Seated / Reading Room &amp; Seat Management</h5>
          <small className="text-muted">
            Manage seat zones, availability, occupant assignments, and agenda links.
          </small>
        </div>
        {actions?.can_create && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setForm(EMPTY_SEAT_FORM);
              setShowForm(!showForm);
            }}
          >
            {showForm ? "Close Seat Form" : "+ Add Seat / Table"}
          </button>
        )}
      </div>

      <div className="row g-2 mb-3">
        {[
          ["Total Seats", seats.length, "text-dark"],
          ["Available", seats.filter((s) => s.status === "available").length, "text-success"],
          ["Occupied", seats.filter((s) => s.status === "occupied").length, "text-primary"],
          ["Reserved", seats.filter((s) => s.status === "reserved").length, "text-warning"],
        ].map(([label, val, cls]) => (
          <div className="col-6 col-md-3" key={label}>
            <div className="p-2 rounded border bg-light text-center">
              <div className={`fw-bold fs-5 ${cls}`}>{val}</div>
              <small className="text-muted">{label}</small>
            </div>
          </div>
        ))}
      </div>

      {showForm && (
        <div className="card shadow-sm mb-3 border-primary">
          <div className="card-header bg-primary text-white py-2">
            <strong className="small">{form.id ? `Edit Seat ${form.seat_code}` : "Add New Seat"}</strong>
          </div>
          <div className="card-body">
            <form onSubmit={handleSave}>
              <div className="row g-2 mb-2">
                <div className="col-md-3">
                  <label className="form-label small fw-semibold">Seat Code *</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="e.g., A-01"
                    value={form.seat_code}
                    onChange={(e) => setForm({ ...form, seat_code: e.target.value })}
                    required
                  />
                </div>
                <div className="col-md-3">
                  <label className="form-label small fw-semibold">Zone / Hall</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="e.g., Main Hall Row 1"
                    value={form.zone}
                    onChange={(e) => setForm({ ...form, zone: e.target.value })}
                  />
                </div>
                <div className="col-md-2">
                  <label className="form-label small fw-semibold">Capacity</label>
                  <input
                    type="number"
                    min={1}
                    className="form-control form-control-sm"
                    value={form.capacity}
                    onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                  />
                </div>
                <div className="col-md-4">
                  <label className="form-label small fw-semibold">Status</label>
                  <select
                    className="form-select form-select-sm"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                  >
                    <option value="available">Available</option>
                    <option value="occupied">Occupied</option>
                    <option value="reserved">Reserved</option>
                    <option value="maintenance">Maintenance</option>
                  </select>
                </div>
              </div>
              <div className="row g-2 mb-2">
                <div className="col-md-4">
                  <label className="form-label small fw-semibold">Occupant / Attendee Name</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="Student or attendee name"
                    value={form.occupant_name}
                    onChange={(e) => setForm({ ...form, occupant_name: e.target.value })}
                  />
                </div>
                {hasAgendaModule && (
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">Linked Agenda Session</label>
                    <select
                      className="form-select form-select-sm"
                      value={form.agenda_item_id}
                      onChange={(e) => setForm({ ...form, agenda_item_id: e.target.value })}
                    >
                      <option value="">-- None --</option>
                      {agendaItems.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className={hasAgendaModule ? "col-md-4" : "col-md-8"}>
                  <label className="form-label small fw-semibold">Notes</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                {saving ? "Saving..." : form.id ? "Update Seat" : "Create Seat"}
              </button>
            </form>
          </div>
        </div>
      )}

      <div className="d-flex flex-wrap gap-2 mb-3">
        <input
          type="text"
          className="form-control form-control-sm w-auto flex-grow-1"
          placeholder="Search seat code, zone, occupant, or agenda..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="form-select form-select-sm w-auto"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All Seat Statuses</option>
          <option value="available">Available</option>
          <option value="occupied">Occupied</option>
          <option value="reserved">Reserved</option>
          <option value="maintenance">Maintenance</option>
        </select>
      </div>

      {loading ? (
        <div className="text-center text-muted py-4">Loading seats...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center text-muted py-4 border rounded bg-light">
          No seats configured yet.
        </div>
      ) : (
        <div className="row g-3">
          {filtered.map((seat) => (
            <div className="col-md-6 col-lg-4" key={seat.id}>
              <div className={`card h-100 border-2 ${SEAT_CARD_CLASS[seat.status] || ""}`}>
                <div className="card-body d-flex flex-column justify-content-between">
                  <div>
                    <div className="d-flex justify-content-between align-items-start mb-2">
                      <div>
                        <h6 className="fw-bold mb-0">{seat.seat_code}</h6>
                        <small className="text-muted">
                          {seat.zone || "General Zone"} · Cap: {seat.capacity}
                        </small>
                      </div>
                      <span className={`badge ${SEAT_BADGE[seat.status] || "bg-secondary"}`}>
                        {seat.status}
                      </span>
                    </div>
                    {seat.occupant_name && (
                      <div className="small mb-1">
                        <strong>Occupant:</strong> {seat.occupant_name}
                      </div>
                    )}
                    {seat.agenda_item_title && (
                      <div className="small mb-1">
                        <strong>Agenda:</strong> {seat.agenda_item_title}
                      </div>
                    )}
                    {seat.notes && <div className="small text-muted">{seat.notes}</div>}
                  </div>

                  <div className="d-flex flex-wrap gap-1 mt-3 pt-2 border-top">
                    {actions?.can_edit && (
                      <>
                        {seat.status !== "available" && (
                          <button
                            type="button"
                            className="btn btn-outline-success btn-sm"
                            onClick={() => handleQuickStatus(seat, "available")}
                          >
                            Release
                          </button>
                        )}
                        {seat.status !== "occupied" && (
                          <button
                            type="button"
                            className="btn btn-outline-primary btn-sm"
                            onClick={() => handleQuickStatus(seat, "occupied")}
                          >
                            Occupy
                          </button>
                        )}
                        {seat.status !== "reserved" && (
                          <button
                            type="button"
                            className="btn btn-outline-warning btn-sm"
                            onClick={() => handleQuickStatus(seat, "reserved")}
                          >
                            Reserve
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-outline-dark btn-sm"
                          onClick={() => {
                            setForm({
                              id: seat.id,
                              seat_code: seat.seat_code,
                              zone: seat.zone || "",
                              capacity: seat.capacity || 1,
                              status: seat.status,
                              occupant_name: seat.occupant_name || "",
                              agenda_item_id: seat.agenda_item_id ? String(seat.agenda_item_id) : "",
                              notes: seat.notes || "",
                            });
                            setShowForm(true);
                          }}
                        >
                          Edit
                        </button>
                      </>
                    )}
                    {actions?.can_delete && (
                      <button
                        type="button"
                        className="btn btn-outline-danger btn-sm ms-auto"
                        onClick={() => handleDelete(seat)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default SeatingManagementPanel;
