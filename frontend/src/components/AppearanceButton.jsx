import React, { useEffect, useRef, useState } from 'react';
import { Check, Moon, Palette, Sun, X } from 'lucide-react';
import { useTheme } from '../ThemeContext';

const OPTIONS = [
  { id: 'dark', label: 'Dark', hint: 'Dark blue, easy on the eyes', Icon: Moon },
  { id: 'light', label: 'Light', hint: 'Bright, with colourful Kanban cards', Icon: Sun },
];

/** A tiny dashboard drawn in the theme's own colours, so the difference is visible before choosing. */
function ThemePreview({ id }) {
  return (
    <div className={`tf-theme-preview is-${id}`} aria-hidden="true">
      <div className="tp-side">
        <span className="tp-logo" />
        <span className="tp-nav is-on" />
        <span className="tp-nav" />
        <span className="tp-nav" />
        <span className="tp-nav" />
      </div>
      <div className="tp-main">
        <div className="tp-head"><span className="tp-title" /><span className="tp-pill" /></div>
        <div className="tp-board">
          <div className="tp-col">
            <span className="tp-card is-high"><i /></span>
            <span className="tp-card is-medium"><i /></span>
          </div>
          <div className="tp-col">
            <span className="tp-card is-low"><i /></span>
            <span className="tp-card is-medium"><i /></span>
          </div>
          <div className="tp-col">
            <span className="tp-card is-high"><i /></span>
            <span className="tp-card is-low"><i /></span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Header button (left of the AI button) that opens a popup to switch between dark and light, with previews. */
export default function AppearanceButton() {
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="tf-appearance" ref={wrapRef}>
      <button
        type="button"
        className={`btn btn-ghost btn-sm tf-appearance-button${open ? ' is-open' : ''}`}
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Appearance"
        title="Appearance"
      >
        <Palette size={18} strokeWidth={2.2} />
        <span className="tf-appearance-label-text">Appearance</span>
      </button>
      {open && (
        <div className="tf-appearance-popup" role="dialog" aria-label="Appearance">
          <div className="tf-appearance-head">
            <div>
              <strong>Appearance</strong>
              <small>Pick how TaskFlow looks for you</small>
            </div>
            <button type="button" className="tf-appearance-close" onClick={() => setOpen(false)} aria-label="Close appearance">
              <X size={16} />
            </button>
          </div>
          <div className="tf-appearance-options" role="radiogroup" aria-label="Theme">
            {OPTIONS.map(({ id, label, hint, Icon }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={theme === id}
                className={`tf-appearance-option${theme === id ? ' is-active' : ''}`}
                onClick={() => setTheme(id)}
              >
                <ThemePreview id={id} />
                <span className="tf-appearance-label">
                  <Icon size={15} />
                  <span>{label}</span>
                  {theme === id && <Check size={15} className="tf-appearance-check" />}
                </span>
                <small>{hint}</small>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
