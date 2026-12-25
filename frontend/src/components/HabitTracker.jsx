import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search, Trash2, X, Flame, Sparkles } from 'lucide-react';
import api from '../api';
import SelectMenu from './SelectMenu';
import { HABIT_CATEGORIES, searchCatalog } from '../lib/habitCatalog';
import { completionRate, currentStreak, dayKey, lastDays } from '../lib/habitStats';

const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const LONG_DATE = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const DAY_LABEL = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'short' });

function errText(err, fallback) {
  return err?.response?.data?.error || err?.message || fallback;
}

/**
 * Personal habit tracker. A new account has no habits: the person adds the ones they want from the suggestions (category
 * drop-down + search) or types their own, then ticks off each day.
 */
export default function HabitTracker() {
  const [habits, setHabits] = useState(null); // null while loading
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [confirmId, setConfirmId] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const { data } = await api.get('/habits', { params: { days: 35 } });
      setHabits(data.habits || []);
    } catch (err) {
      setError(errText(err, 'Could not load your habits.'));
      setHabits((prev) => prev || []);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const today = new Date();
  const todayKey = dayKey(today);
  const week = lastDays(7, today);
  const doneToday = (habits || []).filter((h) => h.checkins.includes(todayKey)).length;
  const total = habits?.length || 0;

  async function toggle(habit, key) {
    const done = habit.checkins.includes(key);
    const flip = (list) => list.map((h) => (h.id !== habit.id ? h : {
      ...h, checkins: done ? h.checkins.filter((d) => d !== key) : [...h.checkins, key].sort(),
    }));
    setHabits(flip);
    try {
      if (done) await api.delete(`/habits/${habit.id}/checkins/${key}`);
      else await api.put(`/habits/${habit.id}/checkins/${key}`);
    } catch (err) {
      setHabits((list) => list.map((h) => (h.id !== habit.id ? h : habit))); // put it back as it was
      setError(errText(err, 'Could not save that.'));
    }
  }

  async function remove(habit) {
    setConfirmId(null);
    const before = habits;
    setHabits((list) => list.filter((h) => h.id !== habit.id));
    try {
      await api.delete(`/habits/${habit.id}`);
    } catch (err) {
      setHabits(before);
      setError(errText(err, 'Could not remove that habit.'));
    }
  }

  function added(habit) {
    setHabits((list) => [...(list || []), habit]);
  }

  return (
    <section className="tf-habits" aria-labelledby="tf-habits-title">
      <header className="tf-habits-head">
        <div>
          <p className="tf-habits-eyebrow">{LONG_DATE.format(today)}</p>
          <h1 id="tf-habits-title" className="tf-habits-title">Habit tracker</h1>
        </div>
        {total > 0 && (
          <div className="tf-habits-today" aria-live="polite">
            <ProgressRing value={total ? doneToday / total : 0} />
            <div>
              <strong>{doneToday} of {total}</strong>
              <span>done today</span>
            </div>
          </div>
        )}
        <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
          <Plus size={16} /> Add habit
        </button>
      </header>

      {error && <div className="form-error" role="alert">{error}</div>}

      {habits === null && (
        <div className="tf-habits-loading"><span className="spinner" /></div>
      )}

      {habits && habits.length === 0 && (
        <div className="tf-habits-empty">
          <div className="tf-habits-empty-mark" aria-hidden="true"><Sparkles size={26} /></div>
          <h2>Nothing tracked yet</h2>
          <p>Pick habits from the suggestions or make up your own. Then tick each one off as you do it, and watch your streaks grow.</p>
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
            <Plus size={16} /> Add your first habit
          </button>
        </div>
      )}

      {habits && habits.length > 0 && (
        <div className="tf-habits-board">
          <div className="tf-habits-row tf-habits-row-head" aria-hidden="true">
            <span />
            <div className="tf-habits-days">
              {week.map((d) => (
                <span key={dayKey(d)} className={dayKey(d) === todayKey ? 'is-today' : ''}>
                  {WEEKDAY.format(d).slice(0, 2)}<small>{d.getDate()}</small>
                </span>
              ))}
            </div>
            <span className="tf-habits-col-streak">Streak</span>
            <span />
          </div>

          <ul className="tf-habits-list">
            {habits.map((h) => {
              const streak = currentStreak(h.checkins, today);
              const rate = completionRate(h.checkins, lastDays(28, today));
              return (
                <li key={h.id} className="tf-habits-row">
                  <div className="tf-habit-name">
                    <span className="tf-habit-icon" aria-hidden="true">{h.icon}</span>
                    <span className="tf-habit-text">
                      <strong>{h.name}</strong>
                      <small>{h.category} · {rate}% in the last 4 weeks</small>
                    </span>
                  </div>
                  <div className="tf-habits-days" role="group" aria-label={`${h.name}, last 7 days`}>
                    {week.map((d) => {
                      const key = dayKey(d);
                      const done = h.checkins.includes(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          className={`tf-habit-day${done ? ' is-done' : ''}${key === todayKey ? ' is-today' : ''}`}
                          aria-pressed={done}
                          aria-label={`${DAY_LABEL.format(d)}: ${done ? 'done' : 'not done'}`}
                          onClick={() => toggle(h, key)}
                        >
                          {done ? '✓' : <span className="tf-habit-day-label" aria-hidden="true">{WEEKDAY.format(d).charAt(0)}</span>}
                        </button>
                      );
                    })}
                  </div>
                  <span className={`tf-habit-streak${streak ? ' is-on' : ''}`} title={`${streak} day${streak === 1 ? '' : 's'} in a row`}>
                    <Flame size={14} aria-hidden="true" /> {streak}
                  </span>
                  <div className="tf-habit-actions">
                    {confirmId === h.id ? (
                      <>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(h)}>Remove</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmId(null)}>Keep</button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={`Remove ${h.name}`} title="Remove habit" onClick={() => setConfirmId(h.id)}>
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {adding && <AddHabitDialog existing={habits || []} onAdded={added} onClose={() => setAdding(false)} />}
    </section>
  );
}

function ProgressRing({ value }) {
  const r = 16;
  const c = 2 * Math.PI * r;
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true" className="tf-habits-ring">
      <circle cx="20" cy="20" r={r} fill="none" strokeWidth="4" className="tf-habits-ring-track" />
      <circle
        cx="20" cy="20" r={r} fill="none" strokeWidth="4" strokeLinecap="round" className="tf-habits-ring-fill"
        strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, Math.max(0, value)))} transform="rotate(-90 20 20)"
      />
    </svg>
  );
}

const CATEGORY_OPTIONS = [{ value: '', label: 'All categories' }, ...HABIT_CATEGORIES.map((c) => ({ value: c, label: c }))];
const CUSTOM_ICONS = ['⭐', '🎯', '💪', '📚', '🧘', '💧', '🌱', '🎵'];

export function AddHabitDialog({ existing, onAdded, onClose }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [customIcon, setCustomIcon] = useState(CUSTOM_ICONS[0]);
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');
  const searchRef = useRef(null);

  useEffect(() => { searchRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const results = useMemo(() => searchCatalog(query, category), [query, category]);
  const takenKeys = useMemo(() => new Set(existing.map((h) => h.catalog_key).filter(Boolean)), [existing]);
  const takenNames = useMemo(() => new Set(existing.map((h) => h.name.trim().toLowerCase())), [existing]);
  const typed = query.trim().replace(/\s+/g, ' ');
  const canCreate = typed.length > 0 && typed.length <= 60 && !takenNames.has(typed.toLowerCase())
    && !results.some((r) => r.name.toLowerCase() === typed.toLowerCase());

  async function add(body, key) {
    setBusyKey(key);
    setError('');
    try {
      const { data } = await api.post('/habits', body);
      onAdded(data);
      if (!body.catalog_key) setQuery('');
    } catch (err) {
      setError(errText(err, 'Could not add that habit.'));
    } finally {
      setBusyKey('');
    }
  }

  return (
    <div className="overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal tf-habit-dialog" role="dialog" aria-modal="true" aria-labelledby="tf-add-habit-title">
        <div className="tf-habit-dialog-head">
          <h2 id="tf-add-habit-title">Add a habit</h2>
          <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Close" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="tf-habit-dialog-filters">
          <label className="tf-habit-search">
            <Search size={15} aria-hidden="true" />
            <input
              ref={searchRef}
              className="input"
              type="search"
              placeholder="Search habits, or type your own"
              aria-label="Search habits"
              value={query}
              maxLength={60}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canCreate && !results.length) {
                  e.preventDefault();
                  add({ name: typed, icon: customIcon, category: 'Custom' }, 'custom');
                }
              }}
            />
          </label>
          <div className="tf-habit-category">
            <SelectMenu value={category} onChange={setCategory} options={CATEGORY_OPTIONS} ariaLabel="Category" />
          </div>
        </div>

        {error && <div className="form-error" role="alert">{error}</div>}

        {canCreate && (
          <div className="tf-habit-custom">
            <div className="tf-habit-custom-icons" role="radiogroup" aria-label="Icon for your habit">
              {CUSTOM_ICONS.map((icon) => (
                <button
                  key={icon} type="button" role="radio" aria-checked={customIcon === icon}
                  className={customIcon === icon ? 'is-on' : ''} onClick={() => setCustomIcon(icon)}
                >
                  {icon}
                </button>
              ))}
            </div>
            <button
              type="button" className="btn btn-primary btn-sm" disabled={!!busyKey}
              onClick={() => add({ name: typed, icon: customIcon, category: 'Custom' }, 'custom')}
            >
              {busyKey === 'custom' ? <span className="spinner" /> : <><Plus size={14} /> Create “{typed}”</>}
            </button>
          </div>
        )}

        <ul className="tf-habit-results" aria-label="Suggested habits">
          {results.map((h) => {
            const taken = takenKeys.has(h.key) || takenNames.has(h.name.toLowerCase());
            return (
              <li key={h.key}>
                <button
                  type="button"
                  className="tf-habit-result"
                  disabled={taken || !!busyKey}
                  onClick={() => add({ name: h.name, icon: h.icon, category: h.category, catalog_key: h.key }, h.key)}
                >
                  <span className="tf-habit-icon" aria-hidden="true">{h.icon}</span>
                  <span className="tf-habit-text">
                    <strong>{h.name}</strong>
                    <small>{h.category}</small>
                  </span>
                  <span className="tf-habit-result-action">
                    {busyKey === h.key ? <span className="spinner" /> : taken ? 'Added' : <Plus size={16} aria-label="Add" />}
                  </span>
                </button>
              </li>
            );
          })}
          {!results.length && !canCreate && (
            <li className="tf-habit-noresults">No suggestions match. {typed ? 'You already track a habit with that name.' : ''}</li>
          )}
          {!results.length && canCreate && (
            <li className="tf-habit-noresults">No suggestions match “{typed}”. Create it as your own habit above.</li>
          )}
        </ul>

        <div className="tf-habit-dialog-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
