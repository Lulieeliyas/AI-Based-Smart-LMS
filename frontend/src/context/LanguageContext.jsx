import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toast } from 'react-toastify';

import { useAuth } from './AuthContext';
import apiClient from '../services/apiClient';
import userService from '../services/userService';
import {
  DEFAULT_LANGUAGE,
  SUPPORTED_LANGUAGES,
  UI_TRANSLATIONS,
  interpolate,
  normalizeLanguage,
} from '../i18n/translations';

const STORAGE_KEY = 'app_language';
const LANGUAGE_CHANNEL = 'app_language_sync';

export const LanguageContext = createContext(null);

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};

function getNestedValue(obj, path) {
  return String(path || '')
    .split('.')
    .reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);
}

export const LanguageProvider = ({ children }) => {
  const { user, isAuthenticated } = useAuth();

  const [language, setLanguageState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? normalizeLanguage(saved) : DEFAULT_LANGUAGE;
    } catch {
      return DEFAULT_LANGUAGE;
    }
  });

  const channelRef = useRef(null);
  const lastSyncedUserIdRef = useRef(null);

  const applyLanguageLocally = useCallback((nextLang) => {
    const normalized = normalizeLanguage(nextLang);
    setLanguageState(normalized);
    try {
      localStorage.setItem(STORAGE_KEY, normalized);
      document.documentElement.lang = normalized;
      apiClient.defaults.headers.common['Accept-Language'] = normalized;
    } catch {
      // Ignore storage failures in restricted contexts
    }
    return normalized;
  }, []);

  // Keep DOM and apiClient header aligned on initial mount & language change
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, language);
      document.documentElement.lang = language;
      apiClient.defaults.headers.common['Accept-Language'] = language;
    } catch {
      // Ignore storage errors
    }
  }, [language]);

  // Sync from user profile on login / user switch
  useEffect(() => {
    if (!isAuthenticated || !user) {
      lastSyncedUserIdRef.current = null;
      return;
    }

    const userKey = user.id || user.username;
    if (lastSyncedUserIdRef.current !== userKey) {
      lastSyncedUserIdRef.current = userKey;
      if (user.preferred_language) {
        applyLanguageLocally(user.preferred_language);
      }
    }
  }, [isAuthenticated, user, applyLanguageLocally]);

  // Cross-tab language synchronization
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const channel = new BroadcastChannel(LANGUAGE_CHANNEL);
    channelRef.current = channel;
    channel.onmessage = (event) => {
      const incoming = event?.data?.language;
      if (incoming) {
        applyLanguageLocally(incoming);
      }
    };
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [applyLanguageLocally]);

  const setLanguage = useCallback(
    async (nextLang, options = {}) => {
      const { showToast = true, persist = true } = options;
      const normalized = applyLanguageLocally(nextLang);

      if (channelRef.current) {
        try {
          channelRef.current.postMessage({ language: normalized });
        } catch {
          // Ignore BroadcastChannel errors
        }
      }

      if (showToast) {
        const toastMsg =
          UI_TRANSLATIONS[normalized]?.language?.updatedToast ||
          UI_TRANSLATIONS.en.language.updatedToast;
        toast.info(toastMsg, { toastId: 'app-language-changed' });
      }

      if (persist && isAuthenticated && user) {
        try {
          await userService.partialUpdateProfile({
            preferred_language: normalized,
          });
          try {
            const storedUser = JSON.parse(localStorage.getItem('user_data') || 'null');
            if (storedUser && typeof storedUser === 'object') {
              storedUser.preferred_language = normalized;
              localStorage.setItem('user_data', JSON.stringify(storedUser));
            }
          } catch {
            // Ignore localStorage parse error
          }
        } catch (err) {
          console.warn('Could not sync language preference to backend:', err);
        }
      }

      return normalized;
    },
    [applyLanguageLocally, isAuthenticated, user]
  );

  const t = useCallback(
    (key, params = {}) => {
      const currentDict = UI_TRANSLATIONS[language] || UI_TRANSLATIONS.en;
      let value = getNestedValue(currentDict, key);
      if (value === undefined) {
        value = getNestedValue(UI_TRANSLATIONS.en, key);
      }
      if (typeof value !== 'string') {
        return key;
      }
      return interpolate(value, params);
    },
    [language]
  );

  const value = useMemo(
    () => ({
      language,
      languages: SUPPORTED_LANGUAGES,
      setLanguage,
      t,
    }),
    [language, setLanguage, t]
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
};

export default LanguageProvider;
