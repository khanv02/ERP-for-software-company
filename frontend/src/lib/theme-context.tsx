'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type Theme = 'classic-light' | 'dark-indigo';

export const THEME_STORAGE_KEY = 'erp-theme';
export const DEFAULT_THEME: Theme = 'classic-light';

function isTheme(value: unknown): value is Theme {
  return value === 'classic-light' || value === 'dark-indigo';
}

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(DEFAULT_THEME);
  const transitionTimerRef = useRef<number | null>(null);

  // Sync with pre-paint dataset/localStorage on mount to avoid SSR hydration mismatch
  useEffect(() => {
    try {
      const domTheme = document.documentElement.dataset.theme;
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      const initial = isTheme(saved)
        ? saved
        : isTheme(domTheme)
          ? domTheme
          : DEFAULT_THEME;
      document.documentElement.dataset.theme = initial;
      setThemeState(initial);
    } catch {
      document.documentElement.dataset.theme = DEFAULT_THEME;
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY && isTheme(e.newValue)) {
        document.documentElement.dataset.theme = e.newValue;
        setThemeState(e.newValue);
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  const applyTheme = useCallback((next: Theme) => {
    const root = document.documentElement;
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
    }

    root.classList.add('theme-transitioning');
    root.dataset.theme = next;
    setThemeState(next);

    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota or private-mode errors
    }

    transitionTimerRef.current = window.setTimeout(() => {
      root.classList.remove('theme-transitioning');
      transitionTimerRef.current = null;
    }, 280);
  }, []);

  const toggleTheme = useCallback(() => {
    applyTheme(theme === 'classic-light' ? 'dark-indigo' : 'classic-light');
  }, [applyTheme, theme]);

  const value = useMemo(
    () => ({ theme, setTheme: applyTheme, toggleTheme }),
    [applyTheme, theme, toggleTheme],
  );

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
