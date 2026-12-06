import React, { useEffect, useState } from "react";
import api from "../../services/apiClient";
import { useLanguage } from "../../context/LanguageContext";

const MyProfilePanel = () => {
  const { language, languages, setLanguage, t } = useLanguage();
  const [profile, setProfile] = useState({
    username: "",
    email: "",
    first_name: "",
    last_name: "",
    phone: "",
  });
  const [passwords, setPasswords] = useState({
    old_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [changingPwd, setChangingPwd] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api
      .get("/users/profile/")
      .then((res) => {
        const d = res.data || {};
        setProfile({
          username: d.username || "",
          email: d.email || "",
          first_name: d.first_name || "",
          last_name: d.last_name || "",
          phone: d.phone || d.phone_number || "",
        });
      })
      .catch(() => setError("Failed to load profile."))
      .finally(() => setLoading(false));
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setSaving(true);
    try {
      await api.patch("/users/profile/", profile);
      setMessage("Profile updated successfully.");
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to update profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    if (passwords.new_password !== passwords.confirm_password) {
      setError("New passwords do not match.");
      return;
    }
    setChangingPwd(true);
    try {
      await api.post("/users/change-password/", {
        old_password: passwords.old_password,
        new_password: passwords.new_password,
      });
      setMessage("Password changed successfully.");
      setPasswords({ old_password: "", new_password: "", confirm_password: "" });
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to change password.");
    } finally {
      setChangingPwd(false);
    }
  };

  if (loading) {
    return <div className="p-3 text-muted">Loading profile...</div>;
  }

  return (
    <div className="p-3">
      {message && <div className="alert alert-success py-2">{message}</div>}
      {error && <div className="alert alert-danger py-2">{error}</div>}
      <div className="row g-4">
        <div className="col-lg-7">
          <div className="card shadow-sm h-100">
            <div className="card-header bg-primary text-white">
              <h6 className="mb-0">My Profile Details</h6>
            </div>
            <div className="card-body">
              <form onSubmit={handleSaveProfile}>
                <div className="row g-2 mb-2">
                  <div className="col-md-6">
                    <label className="form-label small fw-semibold">Username</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={profile.username}
                      onChange={(e) => setProfile({ ...profile, username: e.target.value })}
                      required
                    />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label small fw-semibold">Email</label>
                    <input
                      type="email"
                      className="form-control form-control-sm"
                      value={profile.email}
                      onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                    />
                  </div>
                </div>
                <div className="row g-2 mb-2">
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">First Name</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={profile.first_name}
                      onChange={(e) => setProfile({ ...profile, first_name: e.target.value })}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">Last Name</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={profile.last_name}
                      onChange={(e) => setProfile({ ...profile, last_name: e.target.value })}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">Phone</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={profile.phone}
                      onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                    />
                  </div>
                </div>
                <div className="mb-2">
                  <label className="form-label small fw-semibold">
                    {t("language.preferenceTitle")}
                  </label>
                  <select
                    className="form-select form-select-sm"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                  >
                    {languages.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.nativeLabel} ({lang.label})
                      </option>
                    ))}
                  </select>
                </div>
                <button type="submit" className="btn btn-primary btn-sm mt-2" disabled={saving}>
                  {saving ? "Saving..." : "Save Profile Changes"}
                </button>
              </form>
            </div>
          </div>
        </div>

        <div className="col-lg-5">
          <div className="card shadow-sm h-100">
            <div className="card-header bg-dark text-white">
              <h6 className="mb-0">Change Password</h6>
            </div>
            <div className="card-body">
              <form onSubmit={handleChangePassword}>
                <div className="mb-2">
                  <label className="form-label small fw-semibold">Current Password</label>
                  <input
                    type="password"
                    className="form-control form-control-sm"
                    value={passwords.old_password}
                    onChange={(e) => setPasswords({ ...passwords, old_password: e.target.value })}
                    required
                  />
                </div>
                <div className="mb-2">
                  <label className="form-label small fw-semibold">New Password</label>
                  <input
                    type="password"
                    className="form-control form-control-sm"
                    value={passwords.new_password}
                    onChange={(e) => setPasswords({ ...passwords, new_password: e.target.value })}
                    required
                  />
                </div>
                <div className="mb-3">
                  <label className="form-label small fw-semibold">Confirm New Password</label>
                  <input
                    type="password"
                    className="form-control form-control-sm"
                    value={passwords.confirm_password}
                    onChange={(e) => setPasswords({ ...passwords, confirm_password: e.target.value })}
                    required
                  />
                </div>
                <button type="submit" className="btn btn-dark btn-sm" disabled={changingPwd}>
                  {changingPwd ? "Updating..." : "Update Password"}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MyProfilePanel;
