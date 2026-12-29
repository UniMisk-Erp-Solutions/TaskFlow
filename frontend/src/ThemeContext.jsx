import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

/**
 * TaskFlow has two looks:
 *
 *   • dark  – the dark blue/black look (default, and the only look of the public site and the login page)
 *   • light – pastel lime / lavender / sky on warm white, used inside the dashboards only
 *
 * The person's choice is remembered on this device. It only takes effect while a dashboard is on screen:
 * dashboards call `useAppTheme()`, and everything else (landing pages, login, legal pages) stays dark.
 *
 *   • `data-theme="…"` on <html>  → dashboards (CSS vars `--tf-*`)
 *   • `class="dark"`   on <html>  → anything styled with Tailwind's dark variant
 *   • `data-app`        on <html>  → a dashboard is on screen (the dark dashboard look in theme-dark.css keys off it,
 *                                    so the public site and login keep their own dark look)
 */

const STORAGE_KEY = 'taskflow:theme';
const DEFAULT_PREFERENCE = 'dark';

function readPreference() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'light' ? 'light' : DEFAULT_PREFERENCE;
  } catch (_err) {
    return DEFAULT_PREFERENCE; // storage can be blocked (private mode etc.)
  }
}

function applyTheme(theme, inApp = false) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.toggleAttribute('data-app', Boolean(inApp));
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('light', theme === 'light');
  root.style.colorScheme = theme;
}

const ThemeContext = createContext({
  theme: 'dark',
  preference: DEFAULT_PREFERENCE,
  toggle: () => {},
  toggleTheme: () => {},
  setTheme: () => {},
  registerAppSurface: () => () => {},
});

export function ThemeProvider({ children }) {
  const [preference, setPreference] = useState(readPreference);
  // How many dashboard screens are mounted right now (normally 0 or 1).
  const [appSurfaces, setAppSurfaces] = useState(0);
  const theme = appSurfaces > 0 ? preference : 'dark';

  const inApp = appSurfaces > 0;
  applyTheme(theme, inApp);
  useEffect(() => { applyTheme(theme, inApp); }, [theme, inApp]);

  const setTheme = useCallback((next) => {
    const value = next === 'light' ? 'light' : 'dark';
    setPreference(value);
    try { window.localStorage.setItem(STORAGE_KEY, value); } catch (_err) { /* ignore */ }
  }, []);
  const toggle = useCallback(() => setTheme(preference === 'light' ? 'dark' : 'light'), [preference, setTheme]);
  const registerAppSurface = useCallback(() => {
    setAppSurfaces((n) => n + 1);
    return () => setAppSurfaces((n) => Math.max(0, n - 1));
  }, []);

  const value = useMemo(
    () => ({ theme, preference, toggle, toggleTheme: toggle, setTheme, registerAppSurface }),
    [theme, preference, toggle, setTheme, registerAppSurface],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

/** Call from a dashboard screen: the saved light/dark choice applies while it is mounted. */
export function useAppTheme() {
  const ctx = useContext(ThemeContext);
  const register = useRef(ctx.registerAppSurface);
  register.current = ctx.registerAppSurface;
  useEffect(() => register.current(), []);
  return ctx;
}
