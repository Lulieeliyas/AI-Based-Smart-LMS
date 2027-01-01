import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../../context/AuthContext';
import './AboutPages.css';

const ABOUT_TABS = [
  { to: '/about', label: 'System Overview', icon: 'bi-compass', end: true },
  { to: '/about/features', label: 'Modules & AI', icon: 'bi-cpu', end: false },
  { to: '/about/team', label: 'Architecture & Team', icon: 'bi-people', end: false },
];

const AboutShell = ({
  badge = 'MAU Smart Library · About System',
  title,
  highlight,
  subtitle,
  children,
}) => {
  const { isAuthenticated } = useAuth();

  return (
    <div className="about-page-root">
      <div className="container-xl py-2 py-md-3">
        {/* Hero Header */}
        <motion.section
          className="about-hero"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
        >
          <div className="about-hero-orb" aria-hidden="true" />
          <div className="about-hero-inner">
            <span className="about-badge">
              <i className="bi bi-stars" />
              {badge}
            </span>

            <h1 className="about-hero-title">
              {title}{' '}
              {highlight && (
                <span className="about-gold-gradient">{highlight}</span>
              )}
            </h1>

            {subtitle && <p className="about-hero-subtitle mb-0">{subtitle}</p>}

            {/* Multi-page About Navigation */}
            <nav className="about-subnav" aria-label="About pages navigation">
              {ABOUT_TABS.map((tab) => (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  end={tab.end}
                  className={({ isActive }) =>
                    `about-subnav-link ${isActive ? 'active' : ''}`
                  }
                >
                  <i className={`bi ${tab.icon}`} />
                  <span>{tab.label}</span>
                </NavLink>
              ))}
            </nav>
          </div>
        </motion.section>

        {/* Page Body */}
        {children}

        {/* Shared Bottom CTA Banner */}
        <motion.section
          className="about-cta-banner mt-5"
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.4 }}
        >
          <div className="about-cta-content d-flex flex-column flex-lg-row align-items-lg-center justify-content-between gap-4">
            <div>
              <span className="badge bg-light text-dark rounded-pill px-3 py-2 fw-semibold mb-2">
                <i className="bi bi-book-half me-1 text-primary" />
                Mekdela Amba University
              </span>
              <h2 className="h3 fw-bold text-white mb-2">
                Ready to explore the smart library catalog?
              </h2>
              <p className="text-white-50 mb-0" style={{ maxWidth: '600px' }}>
                Browse physical books, read digital learning resources, and receive
                AI-powered personalized recommendations tailored to your academic journey.
              </p>
            </div>
            <div className="d-flex flex-wrap gap-2 flex-shrink-0">
              <Link
                to="/public/books"
                className="btn btn-light btn-lg rounded-pill px-4 fw-semibold"
              >
                <i className="bi bi-search me-2" />
                Browse Catalog
              </Link>
              {!isAuthenticated ? (
                <Link
                  to="/login"
                  className="btn btn-outline-light btn-lg rounded-pill px-4 fw-semibold"
                >
                  <i className="bi bi-box-arrow-in-right me-2" />
                  Sign In
                </Link>
              ) : (
                <Link
                  to="/dashboard"
                  className="btn btn-outline-light btn-lg rounded-pill px-4 fw-semibold"
                >
                  <i className="bi bi-speedometer2 me-2" />
                  My Dashboard
                </Link>
              )}
            </div>
          </div>
        </motion.section>
      </div>
    </div>
  );
};

export default AboutShell;
