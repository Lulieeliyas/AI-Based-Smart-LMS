// frontend/src/components/public/PublicDashboard.jsx
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import publicService from '../../services/publicService';
import BookReaderModal from '../books/BookReaderModal';
import {
  SectionHeader, StatCard, BookCard, BookSkeleton,
  CategoryCard, FeatureCard, AccessNotice, EmptyState,
} from './PublicDashboardParts';
import './PublicDashboard.css';

const PublicDashboard = () => {
  const navigate = useNavigate();

  const [stats, setStats] = useState(null);
  const [recentBooks, setRecentBooks] = useState([]);
  const [popularBooks, setPopularBooks] = useState([]);
  const [documentation, setDocumentation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [readingBook, setReadingBook] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    const fetchAll = async () => {
      setLoading(true);
      setError(null);
      try {
        const [statsRes, recentRes, popularRes, docRes] = await Promise.all([
          publicService.getStats().catch(() => ({ data: null })),
          publicService.getRecentBooks(8).catch(() => ({ data: [] })),
          publicService.getPopularBooks(8).catch(() => ({ data: [] })),
          publicService.getDocumentation().catch(() => ({ data: null })),
        ]);
        if (cancelled) return;
        setStats(statsRes.data);
        setRecentBooks(recentRes.data?.results || recentRes.data || []);
        setPopularBooks(popularRes.data?.results || popularRes.data || []);
        setDocumentation(docRes.data);
      } catch (err) {
        console.error('Error fetching public data:', err);
        if (!cancelled) setError('Unable to load library data. Please try again later.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchAll();
    return () => { cancelled = true; };
  }, []);

  const categories = useMemo(() => stats?.categories || [], [stats]);

  const handleHeroSearch = (e) => {
    e.preventDefault();
    const q = searchQuery.trim();
    navigate(q ? `/public/books?search=${encodeURIComponent(q)}` : '/public/books');
  };

  const handleCategoryClick = (cat) => {
    navigate(`/public/books?category=${encodeURIComponent(cat.name)}`);
  };

  const totalPublicBooks = stats?.total_books ?? recentBooks.length ?? 0;
  const availableBooks = stats?.available_books ?? 0;
  const registeredUsers = stats?.total_verified_users ?? 0;
  const categoryCount = categories.length;
  const publicBookCount = recentBooks.length;

  /* ---------------- HERO ---------------- */
  const HeroSection = (
    <section className="pd-hero">
      <div className="container pd-hero-inner">
        <div className="text-center">
          <motion.span
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="pd-hero-badge mb-4"
          >
            <i className="bi bi-stars" /> AI-Powered · Mekdela Amba University
          </motion.span>

          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.05 }}
            className="pd-hero-title mb-3"
          >
            Discover Knowledge.{' '}
            <span className="pd-accent-gold">Explore the Future of Learning.</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.15 }}
            className="pd-hero-sub mb-4"
          >
            The AI-Based Smart Library Management System of Mekdela Amba University.
            Read open-access digital books instantly, explore curated collections,
            and discover intelligent recommendations — no account required.
          </motion.p>

          <motion.form
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.25 }}
            onSubmit={handleHeroSearch}
            className="pd-hero-search mb-4"
            role="search"
          >
            <input
              type="search"
              placeholder="Search books by title, author, or topic…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search public books"
            />
            <button type="submit" className="pd-search-btn">
              <i className="bi bi-search" /> Search
            </button>
          </motion.form>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.35 }}
            className="d-flex justify-content-center flex-wrap gap-3"
          >
            <Link to="/public/books" className="pd-btn-hero pd-btn-hero--primary">
              <i className="bi bi-collection" /> Explore Books
            </Link>
            <a href="#about" className="pd-btn-hero pd-btn-hero--ghost">
              <i className="bi bi-info-circle" /> Discover More
            </a>
          </motion.div>
        </div>
      </div>
    </section>
  );

  /* ---------------- STATS ---------------- */
  const StatsSection = (
    <section className="pd-section">
      <div className="container">
        <SectionHeader
          eyebrow="Library at a glance"
          title="Library Statistics"
          subtitle="Live numbers from the MAU Smart Library catalog."
        />
        <div className="row g-3">
          {loading ? (
            [...Array(4)].map((_, i) => (
              <div key={i} className="col-6 col-lg-3">
                <div className="pd-skeleton" style={{ height: 110 }} />
              </div>
            ))
          ) : (
            <>
              <div className="col-6 col-lg-3">
                <StatCard icon="bi-journal-bookmark-fill" label="Total Books"
                  value={totalPublicBooks} variant="blue" delay={0} />
              </div>
              <div className="col-6 col-lg-3">
                <StatCard icon="bi-check2-circle" label="Available Now"
                  value={availableBooks} variant="cyan" delay={0.05} />
              </div>
              <div className="col-6 col-lg-3">
                <StatCard icon="bi-people-fill" label="Registered Users"
                  value={registeredUsers} variant="navy" delay={0.1} />
              </div>
              <div className="col-6 col-lg-3">
                <StatCard icon="bi-folder2-open" label="Book Categories"
                  value={categoryCount} variant="gold" delay={0.15} />
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );

  /* ---------------- BOOK GRID HELPER ---------------- */
  const renderBookGrid = (books, onRead) => {
    if (loading) {
      return (
        <div className="row g-3 g-md-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="col-6 col-md-4 col-lg-3">
              <BookSkeleton />
            </div>
          ))}
        </div>
      );
    }
    if (!books || books.length === 0) {
      return (
        <EmptyState
          title="No books yet"
          message="Open-access books will appear here once they are published to the public catalog."
        />
      );
    }
    return (
      <div className="row g-3 g-md-4">
        {books.map((book, i) => (
          <div key={book.id} className="col-6 col-md-4 col-lg-3">
            <BookCard book={book} onRead={onRead} delay={i * 0.04} />
          </div>
        ))}
      </div>
    );
  };

  /* ---------------- RECENT / FEATURED ---------------- */
  const RecentSection = (
    <section className="pd-section pd-section--alt">
      <div className="container">
        <SectionHeader
          eyebrow="Newly added"
          title="Open Access Books"
          subtitle="Fresh titles added to the public open-access shelf."
          action={
            <Link to="/public/books" className="pd-btn pd-btn--ghost">
              View all <i className="bi bi-arrow-right" />
            </Link>
          }
        />
        {renderBookGrid(recentBooks, setReadingBook)}
      </div>
    </section>
  );

  const FeaturedSection = (
    <section className="pd-section">
      <div className="container">
        <SectionHeader
          eyebrow="Curated for you"
          title="Featured Open Access Books"
          subtitle="Popular titles our visitors are reading right now."
          action={
            <Link to="/public/books" className="pd-btn pd-btn--ghost">
              Browse catalog <i className="bi bi-arrow-right" />
            </Link>
          }
        />
        {renderBookGrid(popularBooks, setReadingBook)}
      </div>
    </section>
  );

  /* ---------------- CATEGORIES ---------------- */
  const CategoriesSection = categories.length > 0 && (
    <section className="pd-section pd-section--alt">
      <div className="container">
        <SectionHeader
          eyebrow="Browse by subject"
          title="Book Categories"
          subtitle="Find exactly what you need across our curated subject areas."
        />
        <div className="row g-3">
          {categories.map((cat, i) => (
            <div key={cat.name || i} className="col-6 col-md-4 col-lg-3">
              <CategoryCard category={cat} onClick={handleCategoryClick} delay={i * 0.05} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );

  /* ---------------- AI FEATURES ---------------- */
  const features = [
    {
      icon: 'bi-cpu',
      title: 'AI-Based Book Recommendations',
      description: 'Personalized book suggestions powered by our intelligent recommendation engine.',
    },
    {
      icon: 'bi-search-heart',
      title: 'Intelligent Book Search',
      description: 'Smart search that understands titles, authors, categories and topics.',
    },
    {
      icon: 'bi-person-check',
      title: 'Personalized for Members',
      description: 'Registered members get tailored recommendations based on their reading history.',
    },
    {
      icon: 'bi-tags',
      title: 'Smart Categorization',
      description: 'Books are automatically categorized and organized for effortless discovery.',
    },
    {
      icon: 'bi-book-half',
      title: 'Digital Book Reading',
      description: 'Read open-access titles instantly in the browser with the integrated reader.',
    },
    {
      icon: 'bi-shield-lock',
      title: 'Secure Library Management',
      description: 'Role-based access for admins, librarians, staff and students — fully managed.',
    },
  ];

  const FeaturesSection = (
    <section className="pd-section">
      <div className="container">
        <SectionHeader
          eyebrow="Intelligent library"
          title="AI-Powered Library Features"
          subtitle="Built for modern learners — the smart way to discover and manage knowledge."
        />
        <div className="row g-3">
          {features.map((f, i) => (
            <div key={f.title} className="col-md-6 col-lg-4">
              <FeatureCard {...f} delay={i * 0.05} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );

  /* ---------------- ABOUT ---------------- */
  const AboutSection = (
    <section id="about" className="pd-section pd-section--alt">
      <div className="container">
        <SectionHeader
          eyebrow="About the library"
          title="Mekdela Amba University Smart Library"
          subtitle="A modern digital library experience built for the MAU community."
        />
        <div className="row g-4 align-items-stretch">
          <div className="col-lg-7">
            <div className="pd-about-card h-100">
              <h3 className="fw-bold mb-3" style={{ color: 'var(--mau-text)' }}>
                <i className="bi bi-mortarboard me-2" style={{ color: 'var(--mau-accent)' }} />
                {documentation?.about?.title || 'Mekdela Amba University Library'}
              </h3>
              <p style={{ color: 'var(--mau-text-muted)' }}>
                {documentation?.about?.description ||
                  'The AI-Based Smart Library Management System is a modern digital platform that makes knowledge accessible to everyone. From open-access public reading to physical borrowing for registered members, our system combines the best of traditional and digital library services.'}
              </p>
              <ul className="pd-about-list mt-3">
                <li><i className="bi bi-check-circle-fill" /> Free open-access reading for all visitors.</li>
                <li><i className="bi bi-check-circle-fill" /> Smart AI-powered discovery of books and categories.</li>
                <li><i className="bi bi-check-circle-fill" /> Full online catalog with detailed shelf locations.</li>
                <li><i className="bi bi-check-circle-fill" /> Trusted, secure account management for members.</li>
              </ul>

              <div className="d-flex flex-wrap gap-2 mt-4">
                <Link to="/about" className="pd-btn pd-btn--primary">
                  <i className="bi bi-info-circle" /> Learn More About the System
                </Link>
                <Link to="/about/features" className="pd-btn pd-btn--ghost">
                  <i className="bi bi-cpu" /> Modules & AI
                </Link>
              </div>

              {documentation?.contact && (
                <div className="mt-4 pt-3 border-top">
                  <div className="row g-2 small" style={{ color: 'var(--mau-text-muted)' }}>
                    {documentation.contact.email && (
                      <div className="col-sm-6">
                        <i className="bi bi-envelope me-2" />{documentation.contact.email}
                      </div>
                    )}
                    {documentation.contact.phone && (
                      <div className="col-sm-6">
                        <i className="bi bi-telephone me-2" />{documentation.contact.phone}
                      </div>
                    )}
                    {documentation.contact.address && (
                      <div className="col-12">
                        <i className="bi bi-geo-alt me-2" />{documentation.contact.address}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
          <div className="col-lg-5">
            <div className="pd-about-card h-100 d-flex flex-column justify-content-center text-center"
                 style={{ background: 'linear-gradient(135deg, var(--mau-primary), var(--mau-accent))', color: '#fff', border: 'none' }}>
              <div style={{ fontSize: '3.5rem', lineHeight: 1 }}>📚</div>
              <h4 className="fw-bold mt-3 mb-2">Open Access to Knowledge</h4>
              <p className="mb-3 opacity-75" style={{ fontSize: '0.9rem' }}>
                Every public book in this catalog is free to read online — no login, no registration, no barriers.
              </p>
              <Link to="/public/books" className="pd-btn-hero pd-btn-hero--primary mx-auto" style={{ color: 'var(--mau-primary-dark)' }}>
                <i className="bi bi-collection" /> Browse the Public Catalog
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );

  /* ---------------- CTA ---------------- */
  const CtaSection = (
    <section className="pd-section">
      <div className="container">
        <div className="pd-cta">
          <h2 className="fw-bold mb-3">Ready to borrow books?</h2>
          <p className="mb-4 opacity-90">
            Create a free account to start borrowing physical books, save favorites,
            and get personalized AI-powered recommendations.
          </p>
          <div className="d-flex justify-content-center flex-wrap gap-2">
            <Link to="/register" className="pd-btn-hero pd-btn-hero--primary">
              <i className="bi bi-person-plus" /> Create Free Account
            </Link>
            <Link to="/login" className="pd-btn-hero pd-btn-hero--ghost">
              <i className="bi bi-box-arrow-in-right" /> Member Login
            </Link>
          </div>
        </div>
      </div>
    </section>
  );

  /* ---------------- RENDER ---------------- */
  return (
    <div className="public-dashboard">
      {HeroSection}

      <div className="container pt-3">
        {error && (
          <div className="alert alert-danger d-flex align-items-center rounded-3 shadow-sm mt-3" role="alert">
            <i className="bi bi-exclamation-triangle-fill me-2" />
            <div className="flex-grow-1">{error}</div>
          </div>
        )}
        <div className="mt-3">
          <AccessNotice title="Open Access Collection">
            All books on this public dashboard are freely available for online reading.
            Public books are read-only and cannot be borrowed — physical borrowing is
            available to registered members.
          </AccessNotice>
        </div>
      </div>

      {StatsSection}
      {RecentSection}
      {FeaturedSection}
      {CategoriesSection}
      {FeaturesSection}
      {AboutSection}
      {CtaSection}

      {readingBook && (
        <BookReaderModal
          book={readingBook}
          onClose={() => setReadingBook(null)}
          isLibrarian={false}
        />
      )}
    </div>
  );
};

export default PublicDashboard;