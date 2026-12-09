import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/**
 * TaskFlow defaults to its dark blue look. Signed-in users can switch to a light theme from the
 * "Appearance" button in the dashboard header; the choice is remembered in this browser.
 *
 *   • `data-theme="dark" | "light"` on <html>  → dashboards (CSS vars `--tf-*`)
 *   • `class="dark"` on <html> (dark only)     → anything styled with Tailwind's dark variant
 */

const STORAGE_KEY = 'taskflow-theme';
const DEFAULT_THEME = 'dark';

const ThemeContext = createContext({
  theme: DEFAULT_THEME,
  toggle: () => {},
  toggleTheme: () => {},
  setTheme: () => {},
});

function readStoredTheme() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch (_err) {
    // ignore (privacy mode etc.)
  }
  return DEFAULT_THEME;
}

function applyTheme(theme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('light', theme === 'light');
  root.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#ffffff' : '#000000');
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readStoredTheme);

  applyTheme(theme);
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const setTheme = useCallback((next) => {
    const value = next === 'light' ? 'light' : 'dark';
    setThemeState(value);
    try {
      window.localStorage.setItem(STORAGE_KEY, value);
    } catch (_err) {
      // ignore (privacy mode etc.)
    }
  }, []);

  const toggleTheme = useCallback(() => setTheme(theme === 'light' ? 'dark' : 'light'), [theme, setTheme]);

  const value = useMemo(
    () => ({ theme, toggle: toggleTheme, toggleTheme, setTheme }),
    [theme, toggleTheme, setTheme],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
