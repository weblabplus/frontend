'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { Language, getLanguage, setCurrentLanguage, t, trMap, dateLocale } from '@/lib/i18n-core';

export { t, trMap, dateLocale };
export type { Language };

const STORAGE_KEY = 'medilab.language';

function applyDocumentLanguage(lang: Language) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
  }
}

interface LanguageContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
}

const LanguageContext = createContext<LanguageContextValue>({ lang: 'el', setLang: () => {} });

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => getLanguage());
  const langRef = useRef<Language>(getLanguage());
  const { user, loading } = useAuth();

  const applyLang = useCallback((next: Language, persist: boolean) => {
    setCurrentLanguage(next);
    langRef.current = next;
    applyDocumentLanguage(next);
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // αγνόηση (private mode κ.λπ.)
      }
    }
    setLangState(next);
  }, []);

  // Αρχική φόρτωση από localStorage — προεπιλογή Ελληνικά
  useEffect(() => {
    let initial: Language = 'el';
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'en' || stored === 'el') initial = stored;
    } catch {
      // ignore
    }
    if (initial !== langRef.current) {
      applyLang(initial, false);
    } else {
      applyDocumentLanguage(initial);
    }
  }, [applyLang]);

  // Η προτίμηση του λογαριασμού υπερισχύει (default 'el' στον backend)
  useEffect(() => {
    if (loading) return;
    if (user) {
      const serverLang: Language = user.language === 'en' ? 'en' : 'el';
      if (serverLang !== langRef.current) applyLang(serverLang, true);
    } else if (langRef.current !== 'el') {
      applyLang('el', true);
    }
  }, [user, loading, applyLang]);

  const setLang = useCallback((next: Language) => applyLang(next, true), [applyLang]);

  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);

  return (
    <LanguageContext.Provider value={value}>
      <React.Fragment key={lang}>{children}</React.Fragment>
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
