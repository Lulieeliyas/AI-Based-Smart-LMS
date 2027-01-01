import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import './Footer.css';

const Footer = ({ showSidebar = false, sidebarExpanded = false }) => {
  const currentYear = new Date().getFullYear();
  const { isAuthenticated, user } = useAuth();
  const loggedIn = Boolean(isAuthenticated && user);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const footerClasses = [
    'app-footer',
    'mt-4',
    'py-3',
    showSidebar ? 'has-sidebar' : '',
    showSidebar && sidebarExpanded ? 'sidebar-expanded' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <footer className={footerClasses}>
      <div className="container footer-inner">
        <div className="d-flex flex-column flex-lg-row align-items-center justify-content-between gap-2">
          {/* Compact Brand */}
          <Link to="/" className="footer-brand">
            <span>
              <span className="d-block footer-brand-title">AI Based Smart LMS</span>
              <span className="d-block footer-brand-sub">AI Library System</span>
            </span>
          </Link>

          {/* Compact Inline Navigation */}
          <nav className="footer-nav" aria-label="Footer navigation">
            <Link to="/" className="footer-link">Home</Link>
            <Link to="/public/books" className="footer-link">Catalog</Link>
            <Link to="/about" className="footer-link">About</Link>
            <Link to="/about/features" className="footer-link">Modules &amp; AI</Link>
            <Link to="/about/team" className="footer-link">Team</Link>
            <Link to={loggedIn ? '/dashboard' : '/login'} className="footer-link">
              {loggedIn ? 'Dashboard' : 'Sign In'}
            </Link>
          </nav>

          {/* Compact Back to Top */}
          <button
            type="button"
            className="footer-top-btn"
            onClick={scrollToTop}
            aria-label="Back to top"
            title="Back to top"
          >
            <i className="bi bi-arrow-up-short" />
          </button>
        </div>

        {/* Slim Bottom Bar */}
        <div className="footer-bottom d-flex flex-column flex-sm-row align-items-center justify-content-between gap-1 text-center text-sm-start">
          <p className="mb-0">
            © {currentYear} AI-Based Smart Library Management System
          </p>
          <p className="mb-0">
            Built with <span className="footer-heart" aria-label="love">❤️</span> by{' '}
            <Link to="/about/team" className="text-decoration-none text-info fw-semibold">
              Meseret, Eliyas &amp; Hana
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
