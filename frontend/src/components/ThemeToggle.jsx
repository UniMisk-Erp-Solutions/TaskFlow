import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../ThemeContext';

/** Round header button that switches the dashboards between the dark and the light look. */
export default function ThemeToggle() {
  const { preference, toggle } = useTheme();
  const isLight = preference === 'light';
  const label = isLight ? 'Switch to dark theme' : 'Switch to light theme';
  return (
    <button type="button" className="btn btn-ghost btn-sm btn-icon tf-theme-toggle" onClick={toggle} aria-label={label} title={label}>
      {isLight ? <Moon size={19} strokeWidth={2} /> : <Sun size={19} strokeWidth={2} />}
    </button>
  );
}
