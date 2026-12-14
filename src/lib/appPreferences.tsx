import React, { createContext, useContext, useEffect, useState } from 'react';

export type AppTheme = 'light' | 'dark';
export type AppLang = 'sw' | 'en';

interface AppPreferencesContextValue {
  theme: AppTheme;
  setTheme: (theme: AppTheme) => void;
  toggleTheme: () => void;
  lang: AppLang;
  setLang: (lang: AppLang) => void;
  toggleLang: () => void;
  tr: (sw: string, en: string) => string;
}

const AppPreferencesContext = createContext<AppPreferencesContextValue | null>(null);

export function AppPreferencesProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>(() => {
    if (typeof window === 'undefined') return 'light';
    return localStorage.getItem('zom_theme') === 'dark' ? 'dark' : 'light';
  });

  const [lang, setLangState] = useState<AppLang>(() => {
    if (typeof window === 'undefined') return 'sw';
    return localStorage.getItem('zom_lang') === 'en' ? 'en' : 'sw';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('zom_theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem('zom_lang', lang);
  }, [lang]);

  const setTheme = (next: AppTheme) => setThemeState(next);
  const toggleTheme = () => setThemeState((t) => (t === 'dark' ? 'light' : 'dark'));
  const setLang = (next: AppLang) => setLangState(next);
  const toggleLang = () => setLangState((l) => (l === 'sw' ? 'en' : 'sw'));
  const tr = (sw: string, en: string) => (lang === 'en' ? en : sw);

  return (
    <AppPreferencesContext.Provider
      value={{ theme, setTheme, toggleTheme, lang, setLang, toggleLang, tr }}
    >
      {children}
    </AppPreferencesContext.Provider>
  );
}

export function useAppPreferences() {
  const ctx = useContext(AppPreferencesContext);
  if (!ctx) {
    return {
      theme: 'light' as AppTheme,
      setTheme: () => {},
      toggleTheme: () => {},
      lang: 'sw' as AppLang,
      setLang: () => {},
      toggleLang: () => {},
      tr: (sw: string) => sw,
    };
  }
  return ctx;
}
