
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import apiClient from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'react-toastify';
import './Login.css';

const getDashboardPathForRole = (role) => {
  switch (String(role || '').toLowerCase().trim()) {
    case 'admin':
    case 'administrator':
      return '/admin/dashboard';

    case 'librarian':
      return '/librarian/dashboard';

    case 'digital_officer':
    case 'digital_library_officer':
      return '/digital-officer/dashboard';

    case 'academic_staff':
      return '/staff/dashboard';

    case 'student':
      return '/student/dashboard';

    default:
      return '/public';
  }
};

const Login = () => {
  const [formData, setFormData] = useState({
    username: '',
    password: ''
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value
    }));

    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (loading) return;

    setLoading(true);
    setError('');

    try {
      const result = await login(
        formData.username.trim(),
        formData.password
      );

      if (result?.success) {
        const user = result.user;

        toast.success(
          `Welcome back, ${user?.first_name || user?.username || 'User'}!`
        );

        let targetPath = getDashboardPathForRole(user?.role);
        if (user?.role !== 'admin') {
          try {
            const extRes = await apiClient.get('/users/my-external-dashboards/');
            if (extRes.data?.has_external_dashboard && extRes.data?.default_external_dashboard?.external_url) {
              targetPath = extRes.data.default_external_dashboard.external_url;
            } else if (user?.role === 'librarian') {
              const permRes = await apiClient.get('/users/my-librarian-permissions/');
              if (permRes.data?.has_assignment) {
                targetPath = '/external-dashboard';
              }
            }
          } catch {
            // fallback to default role dashboard
          }
        }
        navigate(targetPath, {
          replace: true
        });

        return;
      }

      const errorMessage =
        result?.error || 'Invalid username or password.';

      setError(errorMessage);

      if (result?.requiresVerification) {
        toast.info('Please verify your account.');

        navigate('/verify-email', {
          state: { email: result.email },
          replace: true
        });
      }
    } catch (err) {
      console.error('Login error:', err);

      setError(
        'Unable to connect to the server. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mau-login">

      <div className="mau-login-layout">

        {/* =====================================
            LEFT SECTION: UNIVERSITY BRANDING
        ====================================== */}

        <section className="mau-hero">

          {/* Background elements */}
          <div className="mau-campus-image" />
          <div className="mau-hero-overlay" />

          <div className="mau-floating-circle circle-one" />
          <div className="mau-floating-circle circle-two" />

          {/* Brand header */}
          <header className="mau-brand">

            <Link to="/public" className="mau-brand-logo">

              <div className="mau-brand-icon">
                <i className="bi bi-book-half" />
              </div>

              <div className="mau-brand-text">
                <h1>
                  AI Based <span>Smart Library Management System</span>
                </h1>

                <p>AI-POWERED LIBRARY MANAGEMENT</p>
              </div>

            </Link>

            <div className="mau-slogan">
              <span>Read Today...</span>
              <span>Lead Tomorrow!</span>
              <div />
            </div>

          </header>

          {/* Hero content */}
          <div className="mau-hero-content">

            <div className="mau-hero-label">
              <span />
              INTELLIGENT ACADEMIC EXPERIENCE
            </div>

            <h2>
              Discover Knowledge,
              <br />
              Explore the Future
              <br />
              <span>of Learning.</span>
            </h2>

            <p className="mau-hero-description">
              Your gateway to intelligent academic resources,
              personalized recommendations, and limitless learning
              opportunities.
            </p>

            {/* Features */}
            <div className="mau-features">

              <div className="mau-feature">
                <div className="mau-feature-icon">
                  <i className="bi bi-cpu" />
                </div>
                <span>AI-Powered Book Recommendations</span>
              </div>

              <div className="mau-feature">
                <div className="mau-feature-icon">
                  <i className="bi bi-book" />
                </div>
                <span>Extensive Digital & Physical Catalog</span>
              </div>

              <div className="mau-feature">
                <div className="mau-feature-icon">
                  <i className="bi bi-search" />
                </div>
                <span>Intelligent Search & Discovery</span>
              </div>

              <div className="mau-feature">
                <div className="mau-feature-icon">
                  <i className="bi bi-laptop" />
                </div>
                <span>Read Open Access Books Online</span>
              </div>

            </div>

          </div>

          {/* Hero footer */}
          <div className="mau-hero-footer">
            <span>AI BASED SMART LMS</span>
            <span className="mau-footer-line"/>
            <span>SMARTER LEARNING. BETTER FUTURE.</span>
          </div>

        </section>

        {/* =====================================
            RIGHT SECTION: LOGIN FORM
        ====================================== */}

        <section className="mau-form-section">

          <div className="mau-top-decoration" />

          <Link to="/public" className="mau-back-link">
            <i className="bi bi-arrow-left" />
            Back to Library
          </Link>

          <motion.div
            className="mau-login-card"
            initial={{ opacity: 0, y: 25 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >

            {/* User icon */}
            <div className="mau-user-avatar">
              <i className="bi bi-person-fill" />
            </div>

            {/* Heading */}
            <div className="mau-form-heading">
              <h2>Welcome Back!</h2>
              <p>Sign in to continue to your library portal</p>
            </div>

            {/* Error message */}
            <AnimatePresence>
              {error && (
                <motion.div
                  className="mau-error"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  role="alert"
                >
                  <i className="bi bi-exclamation-circle-fill" />
                  <span>{error}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Login form */}
            <form onSubmit={handleSubmit}>

              {/* Username */}
              <div className="mau-input-group">

                <div className="mau-input-icon">
                  <i className="bi bi-person-fill" />
                </div>

                <input
                  type="text"
                  name="username"
                  value={formData.username}
                  onChange={handleChange}
                  placeholder="Username or Email"
                  autoComplete="username"
                  aria-label="Username or Email"
                  required
                  disabled={loading}
                />

              </div>

              {/* Password */}
              <div className="mau-input-group">

                <div className="mau-input-icon">
                  <i className="bi bi-lock-fill" />
                </div>

                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Password"
                  autoComplete="current-password"
                  aria-label="Password"
                  required
                  disabled={loading}
                />

                <button
                  type="button"
                  className="mau-password-toggle"
                  onClick={() => setShowPassword((previous) => !previous)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  <i
                    className={`bi ${
                      showPassword ? 'bi-eye-slash' : 'bi-eye'
                    }`}
                  />
                </button>

              </div>

              {/* Remember me and forgot password */}
              <div className="mau-form-options">

                <label className="mau-remember">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />

                  <span className="mau-checkmark" />

                  Remember Me
                </label>

                <Link to="/forgot-password">
                  Forgot Password?
                </Link>

              </div>

              {/* Sign in */}
              <button
                type="submit"
                className="mau-signin-button"
                disabled={loading}
              >

                {loading ? (
                  <>
                    <span className="mau-spinner" />
                    Signing In...
                  </>
                ) : (
                  <>
                    <i className="bi bi-box-arrow-in-right" />
                    Sign In
                  </>
                )}

              </button>

            </form>

            {/* Divider */}
            <div className="mau-or-divider">
              <span />
              <b>OR</b>
              <span />
            </div>

            {/* Registration */}
            <div className="mau-register-section">

              <h3>New to The Smart Library?</h3>

              <p>Create an account to access library resources.</p>

              <Link to="/register" className="mau-register-button">
                <i className="bi bi-person-plus-fill" />
                Create Your Account
              </Link>

            </div>

            {/* Security */}
            <div className="mau-security">
              <i className="bi bi-shield-lock-fill" />
              <span>Secure & Encrypted Login</span>
            </div>

          </motion.div>

          {/* Footer */}
          <footer className="mau-login-footer">
            <span>
              AI Based Smart Library Management System
            </span>

            
          </footer>

        </section>

      </div>
    </main>
  );
};

export default Login;
