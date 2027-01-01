import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import LanguageSwitcher from './LanguageSwitcher';
import NotificationBell from './NotificationBell';
import './Navbar.css';

const Navbar = ({ showSidebar = false, sidebarExpanded = false, onToggleSidebar }) => {
  const { user, logout, isAuthenticated } = useAuth();
  const { t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const dropdownRef = useRef(null);

  const loggedIn = Boolean(isAuthenticated && user);
  const isStaff =
    user?.role === 'digital_officer' ||
    user?.role === 'admin' ||
    user?.role === 'librarian';

  const handleLogout = () => {
    setDropdownOpen(false);
    setMobileOpen(false);
    logout();
    navigate('/login');
  };

  useEffect(() => {
    setDropdownOpen(false);
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handler = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // lock body scroll while mobile menu open
  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [mobileOpen]);

  const ThemeToggle = () => (
    <button
      type="button"
      className="theme-toggle-btn"
      onClick={toggleTheme}
      aria-label="Toggle theme"
      title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
    >
      <i className={`bi ${theme === 'light' ? 'bi-moon-stars-fill' : 'bi-sun-fill'}`} />
    </button>
  );

  const Brand = (
    <Link className="navbar-brand" to="/">
      <span className="navbar-logo">📚</span>
      <span className="brand-text">
        <strong>Smart LMS</strong>
        <small>AI Based Library</small>
      </span>
    </Link>
  );

  /* ================= LOGGED OUT ================= */
  if (!loggedIn) {
    return (
      <nav className="app-navbar">
        <div className="navbar-inner container">
          {Brand}

          <div className="navbar-mobile-actions">
            <LanguageSwitcher />
            <ThemeToggle />
            <button
              className="mobile-toggle"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle menu"
              aria-expanded={mobileOpen}
            >
              <i className={`bi ${mobileOpen ? 'bi-x-lg' : 'bi-list'}`} />
            </button>
          </div>

          <div className={`navbar-menu ${mobileOpen ? 'open' : ''}`}>
            {/* Desktop-only controls */}
            <div className="navbar-actions d-none d-lg-flex align-items-center gap-2 ms-auto">
              <Link to="/" className="nav-btn nav-btn--ghost">{t('nav.home')}</Link>
              <Link to="/about" className="nav-btn nav-btn--ghost">{t('nav.about')}</Link>
              <LanguageSwitcher />
              <ThemeToggle />
              <Link to="/login" className="nav-btn nav-btn--ghost">{t('nav.login')}</Link>
              <Link to="/register" className="nav-btn nav-btn--solid">{t('nav.register')}</Link>
            </div>

            {/* Mobile-only links */}
            <div className="navbar-mobile-user d-lg-none">
              <Link to="/" className="nav-mobile-link">
                <i className="bi bi-house-door me-2" /> {t('nav.home')}
              </Link>
              <Link to="/about" className="nav-mobile-link">
                <i className="bi bi-info-circle me-2" /> {t('nav.about')}
              </Link>
              <Link to="/login" className="nav-mobile-link">
                <i className="bi bi-box-arrow-in-right me-2" /> {t('nav.login')}
              </Link>
              <Link to="/register" className="nav-mobile-link">
                <i className="bi bi-person-plus me-2" /> {t('nav.register')}
              </Link>
            </div>
          </div>
        </div>
      </nav>
    );
  }

  /* ================= LOGGED IN ================= */
  return (
    <nav className="app-navbar">
      <div className="navbar-inner container-fluid px-3 px-lg-4">
        <div className="d-flex align-items-center gap-2">
          {showSidebar && (
            <button
              type="button"
              className="sidebar-navbar-toggle"
              onClick={onToggleSidebar}
              aria-label={sidebarExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
              aria-expanded={sidebarExpanded}
              title={sidebarExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
            >
              <i className={`bi ${sidebarExpanded ? 'bi-layout-sidebar-inset' : 'bi-list'}`} />
            </button>
          )}
          {Brand}
        </div>

        <div className="navbar-mobile-actions">
          <LanguageSwitcher />
          <NotificationBell />
          <ThemeToggle />
          <button
            className="mobile-toggle"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Account menu"
            aria-expanded={mobileOpen}
          >
            <i className={`bi ${mobileOpen ? 'bi-x-lg' : 'bi-person-circle'}`} />
          </button>
        </div>

        <div className={`navbar-menu justify-content-lg-end ${mobileOpen ? 'open' : ''}`}>
          {/* Mobile-only account block */}
          <div className="navbar-mobile-user">
            <div className="mobile-user-header">
              <i className="bi bi-person-circle me-2" />
              <span>{user?.first_name || user?.username}</span>
            </div>
            <Link to="/profile"><i className="bi bi-person me-2" /> {t('nav.profile')}</Link>
            <Link to="/about"><i className="bi bi-info-circle me-2" /> {t('nav.about')}</Link>
            <Link to="/change-password"><i className="bi bi-key me-2" /> {t('nav.changePassword')}</Link>
            <button className="logout-btn" onClick={handleLogout}>
              <i className="bi bi-box-arrow-right me-2" /> {t('nav.logout')}
            </button>
          </div>

          {/* Desktop right cluster */}
          <ul className="navbar-right ms-auto">
            <li><LanguageSwitcher /></li>
            <li><NotificationBell /></li>
            <li><ThemeToggle /></li>
            <li className="profile-wrapper" ref={dropdownRef}>
              <button
                className="profile-button"
                onClick={() => setDropdownOpen((v) => !v)}
                aria-expanded={dropdownOpen}
              >
                <span className="profile-avatar">
                  {(user?.first_name || user?.username || '?').charAt(0)}
                </span>
                <span className="profile-name d-none d-md-inline">
                  {user?.first_name || user?.username}
                </span>
                <i className={`bi bi-chevron-down profile-chevron ${dropdownOpen ? 'up' : ''}`} />
              </button>

              {dropdownOpen && (
                <ul className="profile-dropdown">
                  <li>
                    <Link className="dropdown-item" to="/profile">
                      <i className="bi bi-person me-2" /> {t('nav.profile')}
                    </Link>
                  </li>
                  {isStaff && (
                    <li>
                      <Link className="dropdown-item" to="/digital-officer/dashboard">
                        <i className="bi bi-cpu me-2" /> {t('nav.digitalManagement')}
                      </Link>
                    </li>
                  )}
                  <li>
                    <Link className="dropdown-item" to="/notifications">
                      <i className="bi bi-bell me-2" /> {t('nav.notifications')}
                    </Link>
                  </li>
                  <li>
                    <Link className="dropdown-item" to="/about">
                      <i className="bi bi-info-circle me-2" /> {t('nav.about')}
                    </Link>
                  </li>
                  <li>
                    <Link className="dropdown-item" to="/change-password">
                      <i className="bi bi-key me-2" /> {t('nav.changePassword')}
                    </Link>
                  </li>
                  <li><hr className="dropdown-divider" /></li>
                  <li>
                    <button className="dropdown-item text-danger" onClick={handleLogout}>
                      <i className="bi bi-box-arrow-right me-2" /> {t('nav.logout')}
                    </button>
                  </li>
                </ul>
              )}
            </li>
          </ul>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;