import React from 'react';
import { motion } from 'framer-motion';
import AboutShell from './AboutShell';
import meseretPhoto from '../../assets/team/meseret.jpg';
import eliyasPhoto from '../../assets/team/eliyas.jpg';
import hanaPhoto from '../../assets/team/hana.jpg';

const TECH_STACK = [
  {
    layer: 'Frontend Interface',
    icon: 'bi-window-desktop',
    tone: 'about-icon-cyan',
    desc: 'Responsive single-page application built for fast navigation, rich data tables, and smooth motion.',
    items: ['React 19', 'Vite 8', 'Bootstrap 5', 'Framer Motion', 'Recharts & Chart.js'],
  },
  {
    layer: 'Backend & REST API',
    icon: 'bi-server',
    tone: 'about-icon-blue',
    desc: 'Modular, secure RESTful services powering authentication, circulation, digital assets, and RBAC.',
    items: ['Python 3.12', 'Django', 'Django REST Framework', 'JWT Auth'],
  },
  {
    layer: 'AI & Data Engine',
    icon: 'bi-cpu',
    tone: 'about-icon-purple',
    desc: 'Machine learning recommendation pipeline and relational storage for high-integrity academic records.',
    items: ['Scikit-learn', 'Pandas', 'MySQL', 'Docker Ready'],
  },
];

const TEAM_MEMBERS = [
  {
    name: 'Meseret',
    initials: 'M',
    photo: meseretPhoto,
    role: 'Full-Stack & System Architecture',
    gradient: 'linear-gradient(135deg, #1e3a8a, #0ea5e9)',
    bio: 'Designed core backend workflows, API integration, and seamless user journeys across library modules.',
  },
  {
    name: 'Eliyas',
    initials: 'E',
    photo: eliyasPhoto,
    role: 'Full-Stack, AI / ML & Backend Engineering',
    gradient: 'linear-gradient(135deg, #0f766e, #10b981)',
    bio: 'Engineered the intelligent book recommendation models, RBAC governance, and database architecture.',
  },
  {
    name: 'Hana',
    initials: 'H',
    photo: hanaPhoto,
    role: 'Full-Stack, Frontend UI/UX & Digital Systems',
    gradient: 'linear-gradient(135deg, #6d28d9, #ec4899)',
    bio: 'Crafted responsive interfaces, multi-language accessibility, digital reader experiences, and theming.',
  },
];

const AboutTeamPage = () => {
  return (
    <AboutShell
      badge="MAU Smart Library · Architecture & Team"
      title="Modern Engineering Behind"
      highlight="MAU Smart Library"
      subtitle="Built with a decoupled React + Django REST architecture, MySQL persistence, and Python machine learning—crafted for reliability and maintainability."
    >
      {/* Technology Stack */}
      <section className="mb-5">
        <div className="about-section-head">
          <span className="about-section-eyebrow">Technology Stack</span>
          <h2 className="about-section-title">Decoupled, Scalable Architecture</h2>
          <p className="about-section-desc">
            Every layer is chosen for developer productivity, strong security, and
            responsive performance.
          </p>
        </div>

        <div className="row g-4">
          {TECH_STACK.map((stack, idx) => (
            <div className="col-md-4" key={stack.layer}>
              <motion.div
                className="about-card d-flex flex-column justify-content-between"
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.35, delay: idx * 0.08 }}
              >
                <div>
                  <div className={`about-icon-box ${stack.tone}`}>
                    <i className={`bi ${stack.icon}`} />
                  </div>
                  <h3 className="h5 fw-bold mb-2">{stack.layer}</h3>
                  <p
                    className="small mb-3"
                    style={{ color: 'var(--ab-text-muted)', lineHeight: 1.65 }}
                  >
                    {stack.desc}
                  </p>
                </div>
                <div className="d-flex flex-wrap gap-2">
                  {stack.items.map((item) => (
                    <span key={item} className="about-tech-pill">
                      <i className="bi bi-check2 text-primary" />
                      {item}
                    </span>
                  ))}
                </div>
              </motion.div>
            </div>
          ))}
        </div>
      </section>

      {/* Engineering Team */}
      <section className="mb-5">
        <div className="about-section-head">
          <span className="about-section-eyebrow">Project Creators</span>
          <h2 className="about-section-title">Meet the Development Team</h2>
          <p className="about-section-desc">
            Designed and built for Mekdela Amba University to modernize campus
            library operations and student learning.
          </p>
        </div>

        <div className="row g-4">
          {TEAM_MEMBERS.map((member, idx) => (
            <div className="col-md-4" key={member.name}>
              <motion.div
                className="about-card text-center"
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.35, delay: idx * 0.08 }}
              >
                <div
                  className="about-team-avatar mx-auto"
                  style={{ background: member.gradient }}
                >
                  {member.photo ? (
                    <img
                      src={member.photo}
                      alt={member.name}
                      className="about-team-avatar-img"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  ) : (
                    member.initials
                  )}
                </div>
                <h3 className="h5 fw-bold mb-1">{member.name}</h3>
                <div className="small fw-semibold text-primary mb-3">
                  {member.role}
                </div>
                <p
                  className="small mb-0"
                  style={{ color: 'var(--ab-text-muted)', lineHeight: 1.65 }}
                >
                  {member.bio}
                </p>
              </motion.div>
            </div>
          ))}
        </div>
      </section>

      {/* Institutional Context */}
      <section>
        <div className="about-role-panel">
          <div className="row align-items-center g-4">
            <div className="col-lg-8">
              <span className="about-section-eyebrow">Institutional Impact</span>
              <h3 className="h4 fw-bold mb-2">
                Mekdela Amba University Smart Library Initiative
              </h3>
              <p
                className="mb-0"
                style={{ color: 'var(--ab-text-muted)', lineHeight: 1.7 }}
              >
                By combining physical inventory precision with digital accessibility
                and AI-assisted discovery, the system supports continuous academic
                excellence for students, faculty, and library staff.
              </p>
            </div>
            <div className="col-lg-4 d-flex flex-wrap gap-2 justify-content-lg-end">
              <span className="about-tech-pill">
                <i className="bi bi-translate text-primary" /> EN · አማርኛ · Oromoo
              </span>
              <span className="about-tech-pill">
                <i className="bi bi-moon-stars text-primary" /> Light & Dark Mode
              </span>
              <span className="about-tech-pill">
                <i className="bi bi-phone text-primary" /> Mobile Responsive
              </span>
            </div>
          </div>
        </div>
      </section>
    </AboutShell>
  );
};

export default AboutTeamPage;
