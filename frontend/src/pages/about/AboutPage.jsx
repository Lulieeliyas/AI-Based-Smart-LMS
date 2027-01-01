import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import publicService from '../../services/publicService';
import AboutShell from './AboutShell';

const ROLE_PROFILES = [
  {
    key: 'student',
    label: 'Students',
    icon: 'bi-mortarboard',
    title: 'Personalized Discovery & Effortless Borrowing',
    summary:
      'Students get instant access to physical and digital collections, AI-driven book suggestions matched to their coursework, and transparent due-date tracking.',
    capabilities: [
      'Smart AI book recommendations based on reading history',
      'Live shelf & physical location lookup before visiting',
      'Online borrowing requests, renewals & fine tracking',
      'Built-in PDF & digital resource reader',
    ],
  },
  {
    key: 'academic_staff',
    label: 'Academic Staff',
    icon: 'bi-journal-bookmark',
    title: 'Research Support & Curriculum Resources',
    summary:
      'Faculty and researchers can discover specialized reference materials, access academic digital archives, and track department-relevant titles.',
    capabilities: [
      'Priority access to academic reference collections',
      'Topic-focused AI discovery for research & teaching',
      'Digital journal & document streaming',
      'Multi-language interface (English, አማርኛ, Afaan Oromoo)',
    ],
  },
  {
    key: 'librarian',
    label: 'Librarians',
    icon: 'bi-building-check',
    title: 'End-to-End Circulation & Inventory Control',
    summary:
      'Librarians streamline daily operations with fast book issuing, return inspection workflows, automated overdue alerts, and physical shelf mapping.',
    capabilities: [
      'Quick issue, return inspection & receipt generation',
      'Shelf, rack & location hierarchy management',
      'Overdue monitoring & automated fine calculation',
      'Comprehensive circulation & inventory reports',
    ],
  },
  {
    key: 'digital_officer',
    label: 'Digital Officers',
    icon: 'bi-cloud-arrow-up',
    title: 'Curating the Digital Knowledge Repository',
    summary:
      'Digital library officers manage electronic books, research papers, metadata quality, and access controls for digital learning materials.',
    capabilities: [
      'Upload & categorize PDFs and digital learning assets',
      'Manage visibility, public access & metadata tags',
      'Monitor digital resource engagement & analytics',
      'Ensure seamless in-browser document viewing',
    ],
  },
  {
    key: 'admin',
    label: 'Administrators',
    icon: 'bi-shield-lock',
    title: 'Dynamic RBAC, Security & System Governance',
    summary:
      'System administrators oversee user lifecycles, fine-grained permissions, no-code custom workspaces, audit trails, and automated backups.',
    capabilities: [
      'RBAC Studio for custom roles, pages & dashboards',
      'Complete audit logs & user activity monitoring',
      'Database backup creation & restore management',
      'System-wide configuration & health analytics',
    ],
  },
];

const CORE_PILLARS = [
  {
    icon: 'bi-robot',
    tone: 'about-icon-cyan',
    title: 'AI Recommendation Engine',
    desc: 'Machine learning models built with Scikit-learn and Pandas analyze borrowing patterns and book metadata to surface relevant titles.',
  },
  {
    icon: 'bi-layers',
    tone: 'about-icon-blue',
    title: 'Unified Physical + Digital',
    desc: 'Manage physical shelves, barcoded/sealed copies, and online PDF resources within a single cohesive catalog.',
  },
  {
    icon: 'bi-shield-check',
    tone: 'about-icon-emerald',
    title: 'Enterprise RBAC Security',
    desc: 'JWT authentication, email verification, OTP recovery, and dynamic Role-Based Access Control protect every endpoint.',
  },
  {
    icon: 'bi-translate',
    tone: 'about-icon-gold',
    title: 'Accessible & Multilingual',
    desc: 'Responsive across mobile and desktop with Light/Dark themes and support for English, Amharic, and Afaan Oromoo.',
  },
];

const AboutPage = () => {
  const [stats, setStats] = useState(null);
  const [activeRole, setActiveRole] = useState('student');

  useEffect(() => {
    let cancelled = false;
    publicService
      .getStats()
      .then((res) => {
        if (!cancelled) setStats(res.data);
      })
      .catch(() => {
        // Fallback to graceful static labels if API is offline
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const currentRole =
    ROLE_PROFILES.find((r) => r.key === activeRole) || ROLE_PROFILES[0];

  const statItems = [
    {
      icon: 'bi-book',
      tone: 'about-icon-blue',
      value: stats?.total_books != null ? stats.total_books.toLocaleString() : '1,000+',
      label: 'Cataloged Books',
    },
    {
      icon: 'bi-check2-circle',
      tone: 'about-icon-emerald',
      value:
        stats?.available_books != null
          ? stats.available_books.toLocaleString()
          : '24/7',
      label: stats?.available_books != null ? 'Available Copies' : 'Digital Availability',
    },
    {
      icon: 'bi-people',
      tone: 'about-icon-cyan',
      value:
        stats?.total_verified_users != null
          ? stats.total_verified_users.toLocaleString()
          : '5 Roles',
      label:
        stats?.total_verified_users != null
          ? 'Verified Members'
          : 'Dedicated Dashboards',
    },
    {
      icon: 'bi-grid-3x3-gap',
      tone: 'about-icon-gold',
      value:
        stats?.categories?.length != null
          ? stats.categories.length.toLocaleString()
          : 'Multi-Dept',
      label: stats?.categories?.length != null ? 'Subject Categories' : 'Academic Coverage',
    },
  ];

  return (
    <AboutShell
      badge="MAU Smart Library · System Overview"
      title="Intelligent Library Management for"
      highlight="Modern Universities"
      subtitle="The AI-Based Smart Library Management & Recommendation System unifies physical book circulation, digital learning repositories, and machine-learning book discovery into one fast, responsive platform for Mekdela Amba University."
    >
      {/* Live Stats Strip */}
      <section className="mb-5">
        <div className="row g-3">
          {statItems.map((item, idx) => (
            <div className="col-6 col-lg-3" key={item.label}>
              <motion.div
                className="about-stat-card"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: idx * 0.05 }}
              >
                <div className={`about-icon-box mb-0 ${item.tone}`}>
                  <i className={`bi ${item.icon}`} />
                </div>
                <div>
                  <div className="about-stat-value">{item.value}</div>
                  <div className="about-stat-label">{item.label}</div>
                </div>
              </motion.div>
            </div>
          ))}
        </div>
      </section>

      {/* Mission & Vision */}
      <section className="mb-5">
        <div className="row g-4">
          <div className="col-md-6">
            <motion.div
              className="about-card"
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.4 }}
            >
              <div className="about-icon-box about-icon-blue">
                <i className="bi bi-bullseye" />
              </div>
              <h2 className="h4 fw-bold mb-2">Our Mission</h2>
              <p className="mb-0" style={{ color: 'var(--ab-text-muted)', lineHeight: 1.7 }}>
                To empower students, academic staff, and librarians at Mekdela Amba
                University with an intuitive, AI-assisted platform that eliminates
                manual friction in cataloging, borrowing, and discovering academic
                knowledge—both on campus and online.
              </p>
            </motion.div>
          </div>
          <div className="col-md-6">
            <motion.div
              className="about-card"
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.4, delay: 0.08 }}
            >
              <div className="about-icon-box about-icon-gold">
                <i className="bi bi-lightbulb" />
              </div>
              <h2 className="h4 fw-bold mb-2">Our Vision</h2>
              <p className="mb-0" style={{ color: 'var(--ab-text-muted)', lineHeight: 1.7 }}>
                To transform the traditional university library into an intelligent,
                data-driven knowledge hub where every learner receives tailored
                reading recommendations, seamless digital access, and real-time
                support across every device.
              </p>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Core Pillars */}
      <section className="mb-5">
        <div className="about-section-head">
          <span className="about-section-eyebrow">Why MAU Smart Library</span>
          <h2 className="about-section-title">Designed for Speed, Clarity & Scale</h2>
          <p className="about-section-desc">
            Every workflow is built to reduce wait times at the circulation desk while
            giving learners smart, self-service discovery tools.
          </p>
        </div>

        <div className="row g-4">
          {CORE_PILLARS.map((pillar, idx) => (
            <div className="col-sm-6 col-lg-3" key={pillar.title}>
              <motion.div
                className="about-card"
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.35, delay: idx * 0.06 }}
              >
                <div className={`about-icon-box ${pillar.tone}`}>
                  <i className={`bi ${pillar.icon}`} />
                </div>
                <h3 className="h5 fw-bold mb-2">{pillar.title}</h3>
                <p
                  className="mb-0 small"
                  style={{ color: 'var(--ab-text-muted)', lineHeight: 1.65 }}
                >
                  {pillar.desc}
                </p>
              </motion.div>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Role Ecosystem */}
      <section className="mb-5">
        <div className="about-section-head">
          <span className="about-section-eyebrow">Role-Based Experience</span>
          <h2 className="about-section-title">Tailored Workspaces for Every User</h2>
          <p className="about-section-desc">
            Select a role below to see how the platform adapts its tools and
            dashboards to different members of the university community.
          </p>
        </div>

        <div className="about-role-tabs" role="tablist" aria-label="System roles">
          {ROLE_PROFILES.map((role) => (
            <button
              key={role.key}
              type="button"
              role="tab"
              aria-selected={activeRole === role.key}
              className={`about-role-tab ${activeRole === role.key ? 'active' : ''}`}
              onClick={() => setActiveRole(role.key)}
            >
              <i className={`bi ${role.icon}`} />
              <span>{role.label}</span>
            </button>
          ))}
        </div>

        <motion.div
          key={currentRole.key}
          className="about-role-panel"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
        >
          <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 mb-3">
            <div>
              <span className="about-section-eyebrow mb-1">{currentRole.label}</span>
              <h3 className="h4 fw-bold mb-1">{currentRole.title}</h3>
              <p className="mb-0" style={{ color: 'var(--ab-text-muted)' }}>
                {currentRole.summary}
              </p>
            </div>
          </div>

          <ul className="about-check-list mt-3">
            {currentRole.capabilities.map((cap) => (
              <li key={cap}>
                <i className="bi bi-check-circle-fill" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </motion.div>
      </section>

      {/* Explore Deeper Links */}
      <section>
        <div className="row g-4">
          <div className="col-md-6">
            <div className="about-card d-flex flex-column justify-content-between">
              <div>
                <div className="about-icon-box about-icon-purple">
                  <i className="bi bi-cpu" />
                </div>
                <h3 className="h5 fw-bold mb-2">Explore System Modules & AI</h3>
                <p className="small mb-3" style={{ color: 'var(--ab-text-muted)', lineHeight: 1.65 }}>
                  See how our recommendation pipeline, circulation engine, shelf
                  mapping, and RBAC Studio work together.
                </p>
              </div>
              <Link
                to="/about/features"
                className="btn btn-outline-primary rounded-pill align-self-start px-4 fw-semibold"
              >
                View Modules & AI <i className="bi bi-arrow-right ms-1" />
              </Link>
            </div>
          </div>

          <div className="col-md-6">
            <div className="about-card d-flex flex-column justify-content-between">
              <div>
                <div className="about-icon-box about-icon-cyan">
                  <i className="bi bi-diagram-3" />
                </div>
                <h3 className="h5 fw-bold mb-2">Architecture, Tech Stack & Team</h3>
                <p className="small mb-3" style={{ color: 'var(--ab-text-muted)', lineHeight: 1.65 }}>
                  Discover the technologies powering MAU Smart Library and meet the
                  engineering team behind the platform.
                </p>
              </div>
              <Link
                to="/about/team"
                className="btn btn-outline-primary rounded-pill align-self-start px-4 fw-semibold"
              >
                View Architecture & Team <i className="bi bi-arrow-right ms-1" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </AboutShell>
  );
};

export default AboutPage;
