import React, { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';

const LanguageSwitcher = ({ variant = 'navbar' }) => {
  const { language, languages, setLanguage, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const currentLang =
    languages.find((item) => item.code === language) || languages[0];

  if (variant === 'select') {
    return (
      <div className="d-flex align-items-center gap-2">
        <i className="bi bi-translate" />
        <select
          className="form-select form-select-sm"
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          aria-label={t('language.label')}
        >
          {languages.map((item) => (
            <option key={item.code} value={item.code}>
              {item.nativeLabel} ({item.label})
            </option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className="lang-switcher-wrapper">
      <button
        type="button"
        className="lang-switcher-btn"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t('language.label')}
        aria-expanded={open}
        title={t('language.label')}
      >
        <i className="bi bi-translate" />
        <span className="lang-switcher-code">{currentLang.shortLabel}</span>
      </button>

      {open && (
        <ul className="profile-dropdown lang-switcher-menu" role="menu">
          {languages.map((item) => {
            const active = item.code === language;
            return (
              <li key={item.code}>
                <button
                  type="button"
                  role="menuitem"
                  className={`dropdown-item d-flex justify-content-between align-items-center ${
                    active ? 'active fw-bold' : ''
                  }`}
                  onClick={() => {
                    setOpen(false);
                    if (!active) {
                      setLanguage(item.code);
                    }
                  }}
                >
                  <span>{item.nativeLabel}</span>
                  <small className="text-muted ms-2">{item.shortLabel}</small>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default LanguageSwitcher;
