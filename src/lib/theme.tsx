'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth-context';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'medilab.theme';

export function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === 'dark') return 'dark';
  if (pref === 'light') return 'light';
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function applyThemeClass(resolved: ResolvedTheme) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', resolved === 'dark');
  document.documentElement.style.colorScheme = resolved;
}

interface ThemeContextValue {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (pref: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: 'light',
  resolved: 'light',
  setPreference: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>('light');
  const [resolved, setResolved] = useState<ResolvedTheme>('light');
  const prefRef = useRef<ThemePreference>('light');
  const { user, loading } = useAuth();

  const applyPreference = useCallback((next: ThemePreference, persist: boolean) => {
    prefRef.current = next;
    const r = resolveTheme(next);
    applyThemeClass(r);
    setPreferenceState(next);
    setResolved(r);
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // αγνόηση (private mode κ.λπ.)
      }
    }
  }, []);

  // Αρχική φόρτωση από localStorage — προεπιλογή φωτεινό
  useEffect(() => {
    let initial: ThemePreference = 'light';
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'light' || stored === 'dark' || stored === 'system') initial = stored;
    } catch {
      // ignore
    }
    if (initial !== prefRef.current) {
      applyPreference(initial, false);
    } else {
      applyThemeClass(resolveTheme(initial));
    }
  }, [applyPreference]);

  // Η προτίμηση του λογαριασμού υπερισχύει (default 'light' στον backend)
  useEffect(() => {
    if (loading) return;
    if (user) {
      const serverPref: ThemePreference =
        user.theme === 'dark' || user.theme === 'system' ? user.theme : 'light';
      if (serverPref !== prefRef.current) applyPreference(serverPref, true);
    } else if (prefRef.current !== 'light') {
      applyPreference('light', true);
    }
  }, [user, loading, applyPreference]);

  // Ακολούθηση αλλαγών συστήματος όταν η προτίμηση είναι 'system'
  useEffect(() => {
    if (preference !== 'system' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      const r: ResolvedTheme = mq.matches ? 'dark' : 'light';
      applyThemeClass(r);
      setResolved(r);
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [preference]);

  const setPreference = useCallback(
    (next: ThemePreference) => applyPreference(next, true),
    [applyPreference]
  );

  const value = useMemo(
    () => ({ preference, resolved, setPreference }),
    [preference, resolved, setPreference]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
