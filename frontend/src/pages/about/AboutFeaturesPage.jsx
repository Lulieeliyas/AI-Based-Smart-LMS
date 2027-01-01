import React, { useState } from 'react';
import { motion } from 'framer-motion';
import AboutShell from './AboutShell';

const MODULES = [
  {
    id: 'ai-rec',
    category: 'ai',
    icon: 'bi-stars',
    tone: 'about-icon-purple',
    title: 'AI Book Recommendation Engine',
    desc: 'Uses Scikit-learn and Pandas similarity modeling to recommend relevant books based on user borrowing history, category preferences, and catalog metadata.',
    tags: ['Scikit-learn', 'Personalized', 'Top Picks'],
  },
  {
    id: 'catalog',
    category: 'operations',
    icon: 'bi-journal-richtext',
    tone: 'about-icon-blue',
    title: 'Catalog, Shelf & Location Tracking',
    desc: 'Organize books by department, category, shelf, and physical location with seal/copy tracking so students and staff find items in seconds.',
    tags: ['Shelf Mapping', 'Inventory', 'Live Search'],
  },
  {
    id: 'circulation',
    category: 'operations',
    icon: 'bi-arrow-left-right',
    tone: 'about-icon-emerald',
    title: 'Circulation, Borrowing & Fines',
    desc: 'Streamlined issue, return inspection, receipt generation, overdue monitoring, and transparent fine payment workflows.',
    tags: ['Issue & Return', 'Receipts', 'Fine Control'],
  },
  {
    id: 'digital',
    category: 'digital',
    icon: 'bi-file-earmark-pdf',
    tone: 'about-icon-cyan',
    title: 'Digital Library & In-App Reader',
    desc: 'Upload, categorize, and stream digital learning resources directly in the browser with an integrated PDF/resource viewer.',
    tags: ['PDF Reader', '24/7 Access', 'Digital Assets'],
  },
  {
    id: 'rbac',
    category: 'digital',
    icon: 'bi-sliders2',
    tone: 'about-icon-gold',
    title: 'RBAC Studio & Dynamic Workspaces',
    desc: 'Administrators can configure granular permissions, custom navigation, and no-code dynamic dashboards without code deployments.',
    tags: ['Granular Permissions', 'No-Code Pages', 'Audit Logs'],
  },
  {
    id: 'notifications',
    category: 'ai',
    icon: 'bi-bell',
    tone: 'about-icon-blue',
    title: 'Real-Time Notifications & Analytics',
    desc: 'Instant alerts for due dates, borrowing approvals, and new arrivals, paired with visual charts for library decision-making.',
    tags: ['Live Alerts', 'Reports', 'Recharts'],
  },
];

const FILTER_TABS = [
  { key: 'all', label: 'All Modules' },
  { key: 'ai', label: 'AI & Analytics' },
  { key: 'operations', label: 'Library Operations' },
  { key: 'digital', label: 'Digital & Security' },
];

const AI_PIPELINE = [
  {
    step: '01',
    title: 'Collect Library Signals',
    desc: 'The system aggregates anonymized borrowing history, book categories, authors, and reading interactions across the catalog.',
  },
  {
    step: '02',
    title: 'Compute Similarity & Relevance',
    desc: 'Python ML pipelines built with Pandas and Scikit-learn score candidate books using content similarity and collaborative patterns.',
  },
  {
    step: '03',
    title: 'Deliver Ranked Suggestions',
    desc: 'Each learner sees personalized recommendations on their dashboard and catalog views, updated dynamically as they read more.',
  },
];

const FAQS = [
  {
    q: 'Can guests browse books without creating an account?',
    a: 'Yes! The Public Dashboard and Public Catalog allow visitors to search books, explore categories, and view availability before signing in.',
  },
  {
    q: 'How do students borrow physical books?',
    a: 'Verified students can locate an available book, submit a borrowing request or visit the circulation desk, and track due dates and receipts in My Borrowings.',
  },
  {
    q: 'What languages and themes are supported?',
    a: 'The interface supports English, Amharic (አማርኛ), and Afaan Oromoo, along with both Light and Dark themes accessible from the top navigation bar.',
  },
  {
    q: 'How is system data backed up and audited?',
    a: 'Administrators have dedicated Backup Management, Restore Logs, and Audit Log panels to safeguard library records and monitor critical actions.',
  },
];

const AboutFeaturesPage = () => {
  const [filter, setFilter] = useState('all');
  const [openFaq, setOpenFaq] = useState(0);

  const visibleModules =
    filter === 'all' ? MODULES : MODULES.filter((m) => m.category === filter);

  return (
    <AboutShell
      badge="MAU Smart Library · Modules & AI"
      title="Powerful Modules Built for"
      highlight="Smart Discovery"
      subtitle="Explore the integrated subsystems that power physical circulation, digital reading, AI recommendations, and role-based governance."
    >
      {/* Modules Grid + Filter */}
      <section className="mb-5">
        <div className="d-flex flex-column flex-md-row align-items-md-end justify-content-between gap-3 mb-4">
          <div className="about-section-head mb-0">
            <span className="about-section-eyebrow">Core Capabilities</span>
            <h2 className="about-section-title mb-0">System Modules</h2>
          </div>

          <div className="about-role-tabs mb-0">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`about-role-tab ${filter === tab.key ? 'active' : ''}`}
                onClick={() => setFilter(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="row g-4">
          {visibleModules.map((mod, idx) => (
            <div className="col-md-6 col-lg-4" key={mod.id}>
              <motion.div
                className="about-card d-flex flex-column justify-content-between"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: idx * 0.04 }}
              >
                <div>
                  <div className={`about-icon-box ${mod.tone}`}>
                    <i className={`bi ${mod.icon}`} />
                  </div>
                  <h3 className="h5 fw-bold mb-2">{mod.title}</h3>
                  <p
                    className="small mb-3"
                    style={{ color: 'var(--ab-text-muted)', lineHeight: 1.65 }}
                  >
                    {mod.desc}
                  </p>
                </div>
                <div className="d-flex flex-wrap gap-2">
                  {mod.tags.map((tag) => (
                    <span key={tag} className="about-tech-pill">
                      {tag}
                    </span>
                  ))}
                </div>
              </motion.div>
            </div>
          ))}
        </div>
      </section>

      {/* AI Recommendation Pipeline */}
      <section className="mb-5">
        <div className="about-section-head">
          <span className="about-section-eyebrow">Machine Learning Pipeline</span>
          <h2 className="about-section-title">How AI Recommendations Work</h2>
          <p className="about-section-desc">
            A transparent three-stage pipeline turns raw catalog and borrowing data
            into helpful, relevant reading suggestions.
          </p>
        </div>

        <div className="row g-4">
          {AI_PIPELINE.map((item, idx) => (
            <div className="col-md-4" key={item.step}>
              <motion.div
                className="about-step-card"
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.35, delay: idx * 0.08 }}
              >
                <span className="about-step-num">{item.step}</span>
                <h3 className="h5 fw-bold mb-2">{item.title}</h3>
                <p
                  className="small mb-0"
                  style={{ color: 'var(--ab-text-muted)', lineHeight: 1.65 }}
                >
                  {item.desc}
                </p>
              </motion.div>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ Accordion */}
      <section>
        <div className="about-section-head">
          <span className="about-section-eyebrow">Common Questions</span>
          <h2 className="about-section-title">Frequently Asked Questions</h2>
        </div>

        <div>
          {FAQS.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={faq.q}
                className={`about-faq-item ${isOpen ? 'open' : ''}`}
              >
                <button
                  type="button"
                  className="about-faq-trigger"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                >
                  <span>{faq.q}</span>
                  <i
                    className={`bi ${isOpen ? 'bi-chevron-up' : 'bi-chevron-down'}`}
                  />
                </button>
                {isOpen && <div className="about-faq-body">{faq.a}</div>}
              </div>
            );
          })}
        </div>
      </section>
    </AboutShell>
  );
};

export default AboutFeaturesPage;
