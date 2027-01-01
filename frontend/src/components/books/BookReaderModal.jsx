import React, { useState, useEffect, useRef } from 'react';
import bookService from '../../services/bookService';
import api from '../../services/apiClient';
import { toast } from 'react-toastify';
import './BookReaderModal.css';

const DEFAULT_CHAPTERS = [
  {
    title: 'Table of Contents & Introduction',
    content: `Welcome to the Digital Library Reader.

This viewer displays digital editions, courseware materials, and electronic documents from the institutional library repository.

Contents Overview:
• Section 1: Foundational Principles & Core Concepts
• Section 2: Methodologies, Implementations & Practical Case Studies
• Section 3: Advanced Topics, Evaluation & Analysis
• Section 4: Reference Materials, Bibliography & Study Exercises

Use the navigation controls below to flip through chapters, adjust font sizing, switch reading themes, or view attached PDF documents.`,
  },
  {
    title: 'Chapter 1: Core Fundamentals & Framework',
    content: `1.1 Introduction to the Topic

Every discipline builds upon fundamental axioms, systematic methodologies, and rigorous analytical tools. Understanding these core principles allows researchers, practitioners, and students to approach complex subject matters with structured insight.

1.2 Systematic Principles

Effective study requires understanding the relationship between theoretical concepts and practical applications. Key objectives include:
1. Developing structured critical thinking frameworks.
2. Identifying recurring patterns, trade-offs, and systemic solutions.
3. Applying quantitative and qualitative methods to evaluate real-world outcomes.

1.3 Discussion & Study Questions
• How do the primary principles apply to modern industry or academic contexts?
• What trade-offs emerge when balancing theoretical purity against practical constraints?`,
  },
  {
    title: 'Chapter 2: In-Depth Methodologies & Analysis',
    content: `2.1 Detailed Conceptual Walkthrough

In this section, we examine the structural framework and workflow models used across modern professional environments. Rigorous analysis reveals that foundational designs dictate long-term maintenance and adaptability.

2.2 Key Findings and Practical Guidance
• Always maintain modular architectures and clear boundaries between components.
• Verify edge conditions through empirical testing and reproducible procedures.
• Document architectural decisions to facilitate ongoing review and collaborative progress.

2.3 Summary of Best Practices
Regular review and continuous evaluation prevent stagnation and ensure adherence to quality standards.`,
  },
  {
    title: 'Chapter 3: Comprehensive Summary & References',
    content: `3.1 Key Takeaways

Through thorough study of these materials, readers establish a durable baseline of knowledge. Mastery of foundational concepts enables confident exploration of specialized advanced subjects.

3.2 Bibliographic Notes & Further Reading
• Institutional Library Catalog & Academic Reserves
• Curated Peer-Reviewed Research Papers and Digital Publications
• Continuing Education Courseware and Practical Laboratory Modules

Thank you for utilizing the AI-Based Smart Library Management System digital repository.`,
  },
];

// Helper to resolve PDF URL correctly across desktop and mobile devices
function resolvePdfUrl(rawPath) {
  if (!rawPath) return '';
  let str = String(rawPath).trim();

  // Route local backend /media/ and /api/ paths through the same-origin Vite proxy
  // so X-Frame-Options: SAMEORIGIN allows embedding in <object>/<iframe>.
  str = str.replace(/^https?:\/\/(localhost|127\.0\.0\.1):8000(\/(media|api)\/)/i, '$2');

  if (typeof window !== 'undefined') {
    const curHost = window.location.hostname;
    if (curHost && curHost !== 'localhost' && curHost !== '127.0.0.1') {
      str = str.replace('http://localhost:8000', `http://${curHost}:8000`);
      str = str.replace('http://127.0.0.1:8000', `http://${curHost}:8000`);
    }
  }

  if (str.startsWith('http://') || str.startsWith('https://') || str.startsWith('blob:')) {
    return str;
  }

  // Relative path (like /media/books/pdfs/...)
  const clean = str.startsWith('/') ? str : `/${str}`;
  return clean;
}

// Official University Seal Overlay Component
function MauSealWatermark({ seal }) {
  const sealImg = seal?.image_url || "/images/mau_seal.png";
  const sealLabel = seal?.short_label || "MAU";
  const sealName = seal?.name || "Mekdela Amba University";

  return (
    <div className="mau-seal-watermark-overlay" aria-hidden="true">
      {/* 1. Top-left corner: university emblem */}
      <div className="mau-seal-top-left" title={`${sealName} Official Seal`}>
        <img src={sealImg} alt={`${sealLabel} Emblem`} />
      </div>

      {/* 2. Bottom-right corner: seal with university identification */}
      <div className="mau-seal-bottom-right" title={`${sealName} Official Seal`}>
        <img src={sealImg} alt={`${sealLabel} Seal`} />
        <span className="mau-seal-label-mau">{sealLabel}</span>
        <span className="mau-seal-label-sub">{sealName}</span>
      </div>
    </div>
  );
}

export default function BookReaderModal({ book, onClose, isLibrarian = false, onBookUpdated }) {
  const [activeSeal, setActiveSeal] = useState(null);

  useEffect(() => {
    let mounted = true;
    api.get("/books/seal/active/")
      .then((res) => {
        if (mounted && res.data) setActiveSeal(res.data);
      })
      .catch(() => {});
    return () => { mounted = false; };
  }, []);
  const [activeTab, setActiveTab] = useState('reader'); // 'reader' | 'pdf'
  const [currentChapterIndex, setCurrentChapterIndex] = useState(0);
  const [fontSize, setFontSize] = useState(16);
  const [theme, setTheme] = useState('paper'); // 'paper' | 'dark' | 'light'
  const [fontFamily, setFontFamily] = useState('serif'); // 'serif' | 'sans'
  const [showMobileSidebar, setShowMobileSidebar] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [uploadedPdfPath, setUploadedPdfPath] = useState('');
  const [pdfZoom, setPdfZoom] = useState(100);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState('');
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const fileInputRef = useRef(null);
  const containerRef = useRef(null);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const toggleFullscreen = async () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    try {
      if (next && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else if (!next && document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback to CSS 100vw x 100dvh fullscreen (e.g., iOS Safari)
    }
  };

  // Detect raw PDF path from book
  const rawPdf =
    uploadedPdfPath ||
    book?.pdf_url ||
    (book?.pdf_file && typeof book.pdf_file === 'string' ? book.pdf_file : '') ||
    (book?.digital_resources?.[0]?.url || '');

  const pdfUrl = resolvePdfUrl(rawPdf);

  // Parse chapters or fallback to default
  let chapters = DEFAULT_CHAPTERS;
  if (book?.sample_text && book.sample_text.trim()) {
    try {
      const parsed = JSON.parse(book.sample_text);
      if (Array.isArray(parsed) && parsed.length > 0) {
        chapters = parsed;
      }
    } catch {
      chapters = [
        {
          title: 'Full Preview & Text Excerpt',
          content: book.sample_text,
        },
        ...DEFAULT_CHAPTERS.slice(1),
      ];
    }
  }

  // Switch to PDF tab if PDF is present by default
  useEffect(() => {
    if (pdfUrl) {
      setActiveTab('pdf');
    } else {
      setActiveTab('reader');
    }
  }, [pdfUrl]);

  // Fetch PDF through authenticated API endpoint as a Blob URL so private PDFs
  // work inside <object>/<iframe> without losing the Authorization Bearer header.
  useEffect(() => {
    if (activeTab !== 'pdf' || !pdfUrl || !book?.id) return;

    let cancelled = false;
    let objectUrl = '';

    setPdfLoading(true);
    setPdfError('');

    api
      .get(`/books/books/${book.id}/read-pdf/`, { responseType: 'blob' })
      .then((res) => {
        if (cancelled) return;
        const blob = new Blob([res.data], { type: 'application/pdf' });
        objectUrl = URL.createObjectURL(blob);
        setPdfBlobUrl(objectUrl);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to load protected PDF:', err);
        setPdfBlobUrl('');
        setPdfError(
          err.response?.data?.detail ||
            'Unable to load this PDF. Please make sure you are signed in with a registered account.'
        );
      })
      .finally(() => {
        if (!cancelled) setPdfLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [activeTab, pdfUrl, book?.id, uploadedPdfPath]);

  const effectivePdfUrl = pdfBlobUrl || (book?.is_private ? '' : pdfUrl);

  // Handle PDF upload by librarian
  const handleUploadPdf = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      toast.error('Please upload a valid PDF file.');
      return;
    }

    setUploadingPdf(true);
    try {
      const response = await bookService.uploadBookPdf(book.id, file);
      const updated = response?.data ?? response;
      const newPdf = updated?.pdf_url || updated?.pdf_file || '';
      if (newPdf) {
        setUploadedPdfPath(newPdf);
      }
      toast.success('Book PDF attached successfully!');
      if (onBookUpdated) onBookUpdated();
      setActiveTab('pdf');
    } catch (err) {
      console.error('PDF upload failed:', err);
      toast.error(err.response?.data?.detail || 'Failed to upload PDF file.');
    } finally {
      setUploadingPdf(false);
    }
  };

  const currentChapter = chapters[currentChapterIndex] || chapters[0];

  return (
    <div
      className={`book-reader-backdrop ${isFullscreen ? 'is-fullscreen' : ''}`}
      onClick={(e) => e.target === e.currentTarget && !isFullscreen && onClose()}
    >
      <div ref={containerRef} className={`book-reader-container theme-${theme} ${isFullscreen ? 'is-fullscreen' : ''}`}>
        {/* Top Header Bar */}
        <header className="book-reader-header">
          <div className="book-reader-meta">
            <span className="reader-badge">READER</span>
            <div className="reader-titles-wrap">
              <h3 className="reader-book-title">{book?.title || 'Book Reader'}</h3>
              <span className="reader-book-author">{book?.author ? `by ${book.author}` : ''}</span>
            </div>
          </div>

            {/* Action & Reader Controls */}
          <div className="book-reader-controls">
            <span className="badge bg-warning text-dark border d-none d-lg-inline-flex align-items-center me-1">
              <i className="bi bi-award-fill text-primary me-1"></i>
              {activeSeal?.short_label || 'MAU'} Seal Verified
            </span>
            {/* View Mode Toggle (PDF vs Reader) */}
            {pdfUrl && (
              <div className="btn-group btn-group-sm me-1" role="group">
                <button
                  type="button"
                  className={`btn ${activeTab === 'pdf' ? 'btn-primary' : 'btn-outline-light'}`}
                  onClick={() => setActiveTab('pdf')}
                >
                  <i className="bi bi-file-earmark-pdf me-1"></i> PDF
                </button>
                <button
                  type="button"
                  className={`btn ${activeTab === 'reader' ? 'btn-primary' : 'btn-outline-light'}`}
                  onClick={() => setActiveTab('reader')}
                >
                  <i className="bi bi-book me-1"></i> Text
                </button>
              </div>
            )}

            {/* In Reader Mode: Theme and Font controls */}
            {activeTab === 'reader' && (
              <>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-light d-md-none me-1"
                  onClick={() => setShowMobileSidebar(!showMobileSidebar)}
                  title="Toggle Table of Contents"
                >
                  <i className="bi bi-list"></i>
                </button>

                <div className="reader-tool-group d-none d-sm-flex">
                  <button
                    className={`reader-tool-btn ${theme === 'paper' ? 'active' : ''}`}
                    onClick={() => setTheme('paper')}
                    title="Sepia Paper Theme"
                  >
                    📜
                  </button>
                  <button
                    className={`reader-tool-btn ${theme === 'light' ? 'active' : ''}`}
                    onClick={() => setTheme('light')}
                    title="Clean Light Theme"
                  >
                    ☀️
                  </button>
                  <button
                    className={`reader-tool-btn ${theme === 'dark' ? 'active' : ''}`}
                    onClick={() => setTheme('dark')}
                    title="Night Mode"
                  >
                    🌙
                  </button>
                </div>

                <div className="reader-tool-group d-none d-sm-flex">
                  <button
                    className="reader-tool-btn"
                    onClick={() => setFontSize((s) => Math.max(12, s - 2))}
                    title="Decrease font"
                  >
                    A-
                  </button>
                  <button
                    className="reader-tool-btn"
                    onClick={() => setFontSize((s) => Math.min(26, s + 2))}
                    title="Increase font"
                  >
                    A+
                  </button>
                  <button
                    className="reader-tool-btn"
                    onClick={() => setFontFamily((f) => (f === 'serif' ? 'sans' : 'serif'))}
                    title="Toggle Serif / Sans"
                  >
                    {fontFamily === 'serif' ? 'Serif' : 'Sans'}
                  </button>
                </div>
              </>
            )}

            {/* Fullscreen & PDF tools (always stays inside dashboard, never navigates away) */}
            {activeTab === 'pdf' && pdfUrl && (
              <div className="d-flex align-items-center gap-1">
                <div className="reader-tool-group d-none d-md-flex">
                  <button
                    type="button"
                    className="reader-tool-btn"
                    onClick={() => setPdfZoom((z) => Math.max(60, z - 15))}
                    title="Zoom out"
                  >
                    −
                  </button>
                  <span className="reader-tool-btn" style={{ cursor: 'default' }}>{pdfZoom}%</span>
                  <button
                    type="button"
                    className="reader-tool-btn"
                    onClick={() => setPdfZoom((z) => Math.min(200, z + 15))}
                    title="Zoom in"
                  >
                    +
                  </button>
                </div>
                {Boolean(book?.allow_download !== false) && effectivePdfUrl && (
                  <a
                    href={effectivePdfUrl}
                    download={`${(book?.title || 'book').replace(/[^a-z0-9-_]+/gi, '_')}.pdf`}
                    className="btn btn-sm btn-outline-light d-none d-sm-inline-flex"
                    title="Download PDF file"
                  >
                    <i className="bi bi-download"></i>
                  </a>
                )}
              </div>
            )}

            <button
              type="button"
              className={`btn btn-sm ${isFullscreen ? 'btn-info' : 'btn-outline-info'}`}
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit full screen' : 'Expand to full screen'}
            >
              <i className={`bi ${isFullscreen ? 'bi-fullscreen-exit' : 'bi-arrows-fullscreen'} me-1`}></i>
              <span className="d-none d-md-inline">{isFullscreen ? 'Exit Full Screen' : 'Full Screen'}</span>
            </button>

            {/* Librarian PDF Upload */}
            {isLibrarian && (
              <>
                <input
                  type="file"
                  accept="application/pdf"
                  ref={fileInputRef}
                  style={{ display: 'none' }}
                  onChange={handleUploadPdf}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-outline-warning ms-1"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingPdf}
                  title="Upload or replace PDF document"
                >
                  <i className="bi bi-cloud-arrow-up me-1"></i>
                  <span className="d-none d-md-inline">{uploadingPdf ? 'Uploading...' : 'Attach PDF'}</span>
                </button>
              </>
            )}

            {/* Close Button */}
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary btn-reader-close ms-2"
              onClick={onClose}
              aria-label="Close reader"
            >
              ✕
            </button>
          </div>
        </header>

        {/* Content Body */}
        <div className="book-reader-body">
          {activeTab === 'pdf' && pdfUrl ? (
            <div className="pdf-viewer-wrapper">
              <MauSealWatermark seal={activeSeal} />
              {/* Robust PDF embed container */}
              <div className="pdf-frame-container">
                {pdfLoading ? (
                  <div className="d-flex flex-column align-items-center justify-content-center h-100 text-white p-4">
                    <div className="spinner-border text-light mb-3" role="status" />
                    <p className="mb-0">Loading PDF...</p>
                  </div>
                ) : pdfError ? (
                  <div className="d-flex flex-column align-items-center justify-content-center h-100 text-white p-4 text-center">
                    <i className="bi bi-shield-lock fs-1 text-warning mb-2"></i>
                    <p className="mb-0">{pdfError}</p>
                  </div>
                ) : effectivePdfUrl ? (
                  <object
                    key={`${effectivePdfUrl}-${pdfZoom}`}
                    data={`${effectivePdfUrl}#toolbar=1&navpanes=1&zoom=${pdfZoom}`}
                    type="application/pdf"
                    className="pdf-object"
                    title={book?.title || 'Book PDF'}
                  >
                    {/* Fallback iframe */}
                    <iframe
                      src={`${effectivePdfUrl}#toolbar=1&navpanes=1&zoom=${pdfZoom}`}
                      title={book?.title || 'Book PDF'}
                      className="pdf-iframe"
                    >
                      <div className="p-4 text-center text-white">
                        <p>Unable to embed PDF directly in this browser view.</p>
                        <a
                          href={effectivePdfUrl}
                          download={`${(book?.title || 'book').replace(/[^a-z0-9-_]+/gi, '_')}.pdf`}
                          className="btn btn-primary"
                        >
                          <i className="bi bi-download me-2"></i>
                          Download PDF
                        </a>
                      </div>
                    </iframe>
                  </object>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="reader-split-layout">
              {/* Sidebar: Table of Contents */}
              <aside className={`reader-sidebar ${showMobileSidebar ? 'mobile-open' : ''}`}>
                <div className="sidebar-header">
                  <h6>TABLE OF CONTENTS</h6>
                  <button
                    type="button"
                    className="btn-close btn-close-white d-md-none"
                    onClick={() => setShowMobileSidebar(false)}
                    aria-label="Close contents"
                  ></button>
                </div>
                <ul className="chapter-list">
                  {chapters.map((ch, idx) => (
                    <li
                      key={idx}
                      className={`chapter-item ${idx === currentChapterIndex ? 'active' : ''}`}
                      onClick={() => {
                        setCurrentChapterIndex(idx);
                        setShowMobileSidebar(false);
                      }}
                    >
                      <span className="chapter-num">{idx + 1}</span>
                      <span className="chapter-title">{ch.title}</span>
                    </li>
                  ))}
                </ul>

                <div className="reader-book-info-card d-none d-md-block">
                  <h6>Catalog Information</h6>
                  <p><strong>ISBN:</strong> {book?.isbn || 'N/A'}</p>
                  <p><strong>Category:</strong> {book?.category_name || 'General'}</p>
                  <p><strong>Available:</strong> {book?.available_copies ?? book?.available_quantity ?? 1} copies</p>
                  <p><strong>Location:</strong> {book?.location || 'Main Stacks'}</p>
                </div>
              </aside>

              {/* Main Reading Pane */}
              <main
                className={`reader-main-pane font-${fontFamily}`}
                style={{ fontSize: `${fontSize}px` }}
                onClick={() => showMobileSidebar && setShowMobileSidebar(false)}
              >
                <MauSealWatermark seal={activeSeal} />
                <div className="reader-text-container">
                  <header className="chapter-heading">
                    <span className="section-label">Section {currentChapterIndex + 1} of {chapters.length}</span>
                    <h2>{currentChapter.title}</h2>
                    <hr />
                  </header>

                  <div className="chapter-prose">
                    {currentChapter.content.split('\n\n').map((para, i) => (
                      <p key={i}>{para}</p>
                    ))}
                  </div>

                  {/* Reading Pagination Bar */}
                  <footer className="reader-pagination-bar">
                    <button
                      className="btn btn-outline-secondary btn-sm"
                      onClick={() => setCurrentChapterIndex((i) => Math.max(0, i - 1))}
                      disabled={currentChapterIndex === 0}
                    >
                      <i className="bi bi-chevron-left me-1"></i> Prev
                    </button>

                    <span className="reader-progress-indicator">
                      {currentChapterIndex + 1} / {chapters.length}
                    </span>

                    <button
                      className="btn btn-outline-secondary btn-sm"
                      onClick={() => setCurrentChapterIndex((i) => Math.min(chapters.length - 1, i + 1))}
                      disabled={currentChapterIndex === chapters.length - 1}
                    >
                      Next <i className="bi bi-chevron-right ms-1"></i>
                    </button>
                  </footer>
                </div>
              </main>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
