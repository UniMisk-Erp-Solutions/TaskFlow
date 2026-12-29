import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search, Trash2, X, Flame, Minus, Check } from 'lucide-react';
import api from '../api';
import SelectMenu from './SelectMenu';
import { HABIT_CATEGORIES, searchCatalog } from '../lib/habitCatalog';
import {
  addDays, averageMood, completionRate, currentStreak, dayKey, fromKey, isMet, lastDays, monthDays, monthSummary, valueOn,
} from '../lib/habitStats';
import { cellColor, COLOR_NAMES, goalText, HABIT_COLORS, hueOf, levelOf, moodOf, MOOD_SCALE, shadesOf, stepOf } from '../lib/habitPalette';

const fmt = (opts) => new Intl.DateTimeFormat(undefined, opts);
const WEEKDAY = fmt({ weekday: 'short' });
const MONTH = fmt({ month: 'long' });
const MONTH_YEAR = fmt({ month: 'long', year: 'numeric' });
const LONG_DATE = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const DAY_LABEL = fmt({ weekday: 'long', day: 'numeric', month: 'short' });
const SHORT_DAY = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const HEATMAP_WEEKS = 18;

function errText(err, fallback) {
  return err?.response?.data?.error || err?.message || fallback;
}

function tint(habit, alpha) {
  const n = parseInt(hueOf(habit).slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** What a logged day says in words: "6 of 8 glasses", "Done", "🙂 Good". */
function valueText(habit, value) {
  if (!value) return 'Nothing logged';
  if (habit.kind === 'count') return `${value.toLocaleString()} of ${habit.goal.toLocaleString()} ${habit.unit}`;
  if (habit.kind === 'mood') { const m = moodOf(value); return m ? `${m.emoji} ${m.label}` : String(value); }
  return 'Done';
}

/**
 * Personal habit tracker, laid out like a magazine page. A new account has no habits: the person adds the ones they want
 * (suggestions by category and search, or their own). Yes/no habits get ticked, amounts are logged against a daily goal
 * (the closer to the goal, the deeper the shade) and moods are filled in with emoji.
 */
export default function HabitTracker() {
  const [habits, setHabits] = useState(null); // null while loading
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const today = new Date();
  const todayKey = dayKey(today);
  const [selectedKey, setSelectedKey] = useState(todayKey);

  const load = useCallback(async () => {
    setError('');
    try {
      const { data } = await api.get('/habits', { params: { days: 190 } });
      setHabits(data.habits || []);
    } catch (err) {
      setError(errText(err, 'Could not load your habits.'));
      setHabits((prev) => prev || []);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function setValue(habit, key, value) {
    const before = habit.log || {};
    const next = { ...before };
    if (value > 0) next[key] = value; else delete next[key];
    setHabits((list) => list.map((h) => (h.id === habit.id ? { ...h, log: next } : h)));
    try {
      if (value > 0) await api.put(`/habits/${habit.id}/checkins/${key}`, { value });
      else await api.delete(`/habits/${habit.id}/checkins/${key}`);
    } catch (err) {
      setHabits((list) => list.map((h) => (h.id === habit.id ? { ...h, log: before } : h))); // put it back
      setError(errText(err, 'Could not save that.'));
    }
  }

  async function remove(habit) {
    const before = habits;
    setHabits((list) => list.filter((h) => h.id !== habit.id));
    try {
      await api.delete(`/habits/${habit.id}`);
    } catch (err) {
      setHabits(before);
      setError(errText(err, 'Could not remove that habit.'));
    }
  }

  const list = habits || [];
  const summary = useMemo(() => monthSummary(list, fromKey(todayKey)), [list, todayKey]);
  const metToday = list.filter((h) => isMet(h, valueOn(h, todayKey))).length;
  const best = list.reduce((m, h) => Math.max(m, currentStreak(h, today)), 0);
  const deck = !list.length
    ? 'A blank page, waiting for its first habit.'
    : metToday === list.length ? 'Every habit done today. Not a single empty square.' : 'The goal: not a single empty day.';

  return (
    <section className="hp" aria-labelledby="hp-title">
      <header className="hp-mast">
        <p className="hp-eyebrow"><span>The personal edition</span><span aria-hidden="true">·</span><span>{LONG_DATE.format(today)}</span></p>
        <div className="hp-mast-row">
          <div>
            <h1 id="hp-title" className="hp-title">{MONTH.format(today)}</h1>
            <p className="hp-deck">{deck}</p>
          </div>
          <button type="button" className="hp-btn hp-btn-ink" onClick={() => setAdding(true)}>
            <Plus size={16} /> Add habit
          </button>
        </div>
      </header>

      {error && <div className="form-error" role="alert">{error}</div>}

      {habits === null && <div className="hp-loading"><span className="spinner" /></div>}

      {habits && list.length === 0 && (
        <div className="hp-empty">
          <p className="hp-empty-kicker">Issue no. 1</p>
          <h2>Start with one small thing.</h2>
          <p>Drink water, read a little, or note how you feel. Pick from the suggestions or write your own, then come back each day to colour in a square.</p>
          <div className="hp-empty-swatches" aria-hidden="true">
            {COLOR_NAMES.map((c) => <span key={c} style={{ background: HABIT_COLORS[c] }} />)}
          </div>
          <button type="button" className="hp-btn hp-btn-ink" onClick={() => setAdding(true)}>
            <Plus size={16} /> Add your first habit
          </button>
        </div>
      )}

      {list.length > 0 && (
        <>
          <dl className="hp-stats">
            <div><dt>Days marked</dt><dd><strong>{summary.marked}</strong><span>/ {summary.elapsed}</span></dd></div>
            <div><dt>Goals met this month</dt><dd><strong>{summary.rate}%</strong></dd></div>
            <div><dt>Best streak going</dt><dd><strong>{best}</strong><span>{best === 1 ? 'day' : 'days'}</span></dd></div>
            <div><dt>Done today</dt><dd><strong>{metToday}</strong><span>/ {list.length}</span></dd></div>
          </dl>

          <DayPicker habits={list} today={today} selectedKey={selectedKey} onSelect={setSelectedKey} />

          <div className="hp-grid">
            {list.map((h) => (
              <HabitCard key={h.id} habit={h} today={today} selectedKey={selectedKey} onSelectDay={setSelectedKey}
                onSet={(v) => setValue(h, selectedKey, v)} onRemove={() => remove(h)} />
            ))}
          </div>

          <FullPicture habits={list} today={today} selectedKey={selectedKey} onSelectDay={setSelectedKey} />
        </>
      )}

      {adding && <AddHabitDialog existing={list} onAdded={(h) => setHabits((l) => [...(l || []), h])} onClose={() => setAdding(false)} />}
    </section>
  );
}

function DayPicker({ habits, today, selectedKey, onSelect }) {
  const days = lastDays(14, today);
  const todayKey = dayKey(today);
  const selected = fromKey(selectedKey);
  return (
    <div className="hp-days">
      <p className="hp-days-label">
        Logging for <em>{selectedKey === todayKey ? 'today' : DAY_LABEL.format(selected)}</em>
        {selectedKey !== todayKey && <button type="button" className="hp-link" onClick={() => onSelect(todayKey)}>Back to today</button>}
      </p>
      <div className="hp-days-row" role="group" aria-label="Choose a day to log">
        {days.map((d) => {
          const key = dayKey(d);
          const share = habits.length ? habits.filter((h) => isMet(h, valueOn(h, key))).length / habits.length : 0;
          return (
            <button key={key} type="button" className={`hp-day${key === selectedKey ? ' is-on' : ''}${key === todayKey ? ' is-today' : ''}`}
              aria-pressed={key === selectedKey} aria-label={`${DAY_LABEL.format(d)}, ${Math.round(share * 100)}% done`} onClick={() => onSelect(key)}>
              <span className="hp-day-w">{WEEKDAY.format(d).slice(0, 2)}</span>
              <span className="hp-day-n">{d.getDate()}</span>
              <span className="hp-day-bar" aria-hidden="true"><span style={{ width: `${share * 100}%` }} /></span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function HabitCard({ habit, today, selectedKey, onSelectDay, onSet, onRemove }) {
  const [confirming, setConfirming] = useState(false);
  const streak = currentStreak(habit, today);
  const value = valueOn(habit, selectedKey);
  const rate = habit.kind === 'mood' ? null : completionRate(habit, lastDays(28, today));
  return (
    <article className={`hp-card kind-${habit.kind}`} style={{ '--hue': hueOf(habit), '--hue-soft': tint(habit, 0.14) }}>
      <header className="hp-card-head">
        <span className="hp-card-icon" aria-hidden="true">{habit.icon}</span>
        <div className="hp-card-title">
          <h3>{habit.name}</h3>
          <p>{goalText(habit)}{rate !== null ? ` · ${rate}% of the last 4 weeks` : ''}</p>
        </div>
        <span className={`hp-streak${streak ? ' is-on' : ''}`} title={`${streak} day${streak === 1 ? '' : 's'} in a row`}>
          <Flame size={14} aria-hidden="true" /> {streak}
        </span>
        {confirming ? (
          <span className="hp-confirm">
            <button type="button" className="hp-btn hp-btn-danger hp-btn-sm" onClick={onRemove}>Remove</button>
            <button type="button" className="hp-btn hp-btn-sm" onClick={() => setConfirming(false)}>Keep</button>
          </span>
        ) : (
          <button type="button" className="hp-icon-btn" aria-label={`Remove ${habit.name}`} title="Remove habit" onClick={() => setConfirming(true)}>
            <Trash2 size={15} />
          </button>
        )}
      </header>

      {habit.kind === 'mood'
        ? <MoodMonth habit={habit} today={today} selectedKey={selectedKey} onSelectDay={onSelectDay} />
        : <DotGrid habit={habit} today={today} selectedKey={selectedKey} onSelectDay={onSelectDay} />}

      <footer className="hp-card-foot">
        <span className="hp-foot-day">{selectedKey === dayKey(today) ? 'Today' : SHORT_DAY.format(fromKey(selectedKey))}</span>
        {habit.kind === 'check' && <CheckControl habit={habit} value={value} onSet={onSet} />}
        {habit.kind === 'count' && <CountControl habit={habit} value={value} onSet={onSet} />}
        {habit.kind === 'mood' && <MoodControl habit={habit} value={value} onSet={onSet} />}
      </footer>
    </article>
  );
}

/** HabitKit-style grid: a column per week (Monday on top), the last 18 weeks, each day shaded by how much was done. */
function DotGrid({ habit, today, selectedKey, onSelectDay }) {
  const todayKey = dayKey(today);
  const mondayOffset = (today.getDay() + 6) % 7;
  const start = addDays(today, -mondayOffset - (HEATMAP_WEEKS - 1) * 7);
  const cells = Array.from({ length: HEATMAP_WEEKS * 7 }, (_, i) => addDays(start, i));
  return (
    <div className="hp-dots-wrap">
      <div className="hp-dots" role="img" aria-label={`${habit.name}, last ${HEATMAP_WEEKS} weeks`}>
        {cells.map((d) => {
          const key = dayKey(d);
          if (key > todayKey) return <span key={key} className="hp-dot is-future" />;
          const v = valueOn(habit, key);
          const color = cellColor(habit, v);
          return (
            <span key={key} className={`hp-dot${key === selectedKey ? ' is-selected' : ''}`} style={color ? { background: color } : undefined}
              title={`${SHORT_DAY.format(d)} · ${valueText(habit, v)}`} onClick={() => onSelectDay(key)} />
          );
        })}
      </div>
      <div className="hp-legend" aria-hidden="true">
        <span>Less</span><i className="hp-dot" />
        {shadesOf(habit).map((c) => <i key={c} className="hp-dot" style={{ background: c }} />)}
        <span>{habit.kind === 'count' ? 'Goal' : 'Done'}</span>
      </div>
    </div>
  );
}

/** A month calendar filled in with the day's emoji. */
function MoodMonth({ habit, today, selectedKey, onSelectDay }) {
  const todayKey = dayKey(today);
  const days = monthDays(fromKey(selectedKey));
  const lead = (days[0].getDay() + 6) % 7;
  const avg = averageMood(habit, days.filter((d) => dayKey(d) <= todayKey));
  const avgMood = avg ? moodOf(Math.round(avg)) : null;
  return (
    <div className="hp-mood">
      <div className="hp-mood-cal" role="grid" aria-label={`${habit.name}, ${MONTH_YEAR.format(days[0])}`}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((w, i) => <span key={`w${i}`} className="hp-mood-w" aria-hidden="true">{w}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
        {days.map((d) => {
          const key = dayKey(d);
          const mood = moodOf(valueOn(habit, key));
          const future = key > todayKey;
          return (
            <button key={key} type="button" disabled={future} onClick={() => onSelectDay(key)}
              className={`hp-mood-day${mood ? ' is-filled' : ''}${key === selectedKey ? ' is-selected' : ''}${future ? ' is-future' : ''}`}
              style={mood ? { background: `${mood.color}33` } : undefined}
              aria-label={`${SHORT_DAY.format(d)}: ${mood ? mood.label : 'nothing logged'}`}>
              {mood ? mood.emoji : <small>{d.getDate()}</small>}
            </button>
          );
        })}
      </div>
      <p className="hp-mood-avg">
        {avgMood ? <>On average this month: <strong>{avgMood.emoji} {avgMood.label}</strong> <span>({avg})</span></> : 'Fill in a face each day to see your month.'}
      </p>
    </div>
  );
}

function CheckControl({ habit, value, onSet }) {
  const done = value > 0;
  return (
    <button type="button" className={`hp-check${done ? ' is-done' : ''}`} aria-pressed={done} aria-label={`${habit.name}: ${done ? 'done' : 'not done'}`}
      onClick={() => onSet(done ? 0 : 1)}>
      <Check size={16} aria-hidden="true" /> {done ? 'Done' : 'Mark as done'}
    </button>
  );
}

/** − amount +, with the goal drawn as segments (one per glass for small goals) that fill in the habit's shades. */
function CountControl({ habit, value, onSet }) {
  const step = stepOf(habit);
  const segments = habit.goal <= 12 ? habit.goal : 10;
  const per = habit.goal / segments;
  return (
    <div className="hp-count">
      <div className="hp-count-segs" role="group" aria-label={`${habit.name}: tap to set the amount`}>
        {Array.from({ length: segments }, (_, i) => {
          const upTo = Math.round(per * (i + 1));
          const filled = value >= upTo;
          return (
            <button key={i} type="button" className={`hp-seg${filled ? ' is-on' : ''}`}
              style={filled ? { background: cellColor(habit, upTo) } : undefined}
              aria-label={`Set to ${upTo} ${habit.unit}`} onClick={() => onSet(value === upTo ? Math.max(0, upTo - step) : upTo)} />
          );
        })}
      </div>
      <div className="hp-stepper">
        <button type="button" className="hp-icon-btn" aria-label={`Less ${habit.unit}`} disabled={!value} onClick={() => onSet(Math.max(0, value - step))}><Minus size={15} /></button>
        <span className={`hp-amount level-${levelOf(habit, value)}`} aria-live="polite">
          <strong>{value.toLocaleString()}</strong> / {habit.goal.toLocaleString()} <small>{habit.unit}</small>
        </span>
        <button type="button" className="hp-icon-btn" aria-label={`More ${habit.unit}`} onClick={() => onSet(value + step)}><Plus size={15} /></button>
      </div>
    </div>
  );
}

function MoodControl({ habit, value, onSet }) {
  return (
    <div className="hp-moods" role="radiogroup" aria-label={`How was your ${habit.name.toLowerCase()}?`}>
      {MOOD_SCALE.map((m) => (
        <button key={m.value} type="button" role="radio" aria-checked={value === m.value} aria-label={m.label} title={m.label}
          className={`hp-mood-pick${value === m.value ? ' is-on' : ''}`} style={value === m.value ? { background: `${m.color}40`, borderColor: m.color } : undefined}
          onClick={() => onSet(value === m.value ? 0 : m.value)}>
          {m.emoji}
        </button>
      ))}
    </div>
  );
}

/** The whole month on one page: a row per habit, a square per day, shaded or filled with emoji. */
function FullPicture({ habits, today, selectedKey, onSelectDay }) {
  const days = monthDays(fromKey(selectedKey));
  const todayKey = dayKey(today);
  const filled = habits.reduce((n, h) => n + days.filter((d) => valueOn(h, dayKey(d)) > 0).length, 0);
  const possible = habits.length * days.filter((d) => dayKey(d) <= todayKey).length;
  return (
    <section className="hp-picture" aria-labelledby="hp-picture-title">
      <div className="hp-picture-head">
        <div>
          <p className="hp-eyebrow"><span>Month results</span></p>
          <h2 id="hp-picture-title">The full picture</h2>
        </div>
        <p className="hp-picture-note"><strong>{filled}</strong> of {possible} squares coloured in {MONTH_YEAR.format(days[0])}. Deeper shades mean closer to the goal.</p>
      </div>
      <div className="hp-mosaic-scroll">
        <div className="hp-mosaic" style={{ gridTemplateColumns: `minmax(140px, 180px) repeat(${days.length}, minmax(18px, 1fr))` }}>
          <span />
          {days.map((d) => (
            <span key={dayKey(d)} className={`hp-mosaic-n${dayKey(d) === todayKey ? ' is-today' : ''}`}>{d.getDate()}</span>
          ))}
          {habits.map((h) => (
            <React.Fragment key={h.id}>
              <span className="hp-mosaic-name"><span aria-hidden="true">{h.icon}</span>{h.name}</span>
              {days.map((d) => {
                const key = dayKey(d);
                const v = valueOn(h, key);
                const future = key > todayKey;
                const mood = h.kind === 'mood' ? moodOf(v) : null;
                const color = cellColor(h, v);
                return (
                  <span key={key} onClick={future ? undefined : () => onSelectDay(key)}
                    className={`hp-tile${future ? ' is-future' : ''}${key === selectedKey ? ' is-selected' : ''}${mood ? ' is-mood' : ''}`}
                    style={color ? { background: mood ? `${color}40` : color } : undefined}
                    title={`${h.name} · ${SHORT_DAY.format(d)} · ${valueText(h, v)}`}>
                    {mood ? mood.emoji : null}
                  </span>
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
    </section>
  );
}

const CATEGORY_OPTIONS = [{ value: '', label: 'All categories' }, ...HABIT_CATEGORIES.map((c) => ({ value: c, label: c }))];
const CUSTOM_ICONS = ['⭐', '🎯', '💪', '📚', '🧘', '💧', '🌱', '🎵', '😊', '☕'];
const KIND_OPTIONS = [
  { value: 'check', label: 'Yes / no', hint: 'Tick it off' },
  { value: 'count', label: 'Amount', hint: 'e.g. 8 glasses' },
  { value: 'mood', label: 'Mood scale', hint: '😢 to 😄' },
];

function kindText(h) {
  if (h.kind === 'count') return `${h.goal} ${h.unit} a day`;
  if (h.kind === 'mood') return '😢 – 😄 mood scale';
  return 'Yes or no';
}

export function AddHabitDialog({ existing, onAdded, onClose }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [custom, setCustom] = useState({ icon: CUSTOM_ICONS[0], kind: 'check', goal: '8', unit: 'times', color: 'terracotta' });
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
  const set = (patch) => setCustom((c) => ({ ...c, ...patch }));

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

  function addCustom() {
    const body = { name: typed, icon: custom.icon, category: custom.kind === 'mood' ? 'Mood' : 'Custom', kind: custom.kind, color: custom.color };
    if (custom.kind === 'count') {
      const goal = Number(custom.goal);
      if (!Number.isInteger(goal) || goal < 1) { setError('Set a daily goal of at least 1.'); return; }
      Object.assign(body, { goal, unit: custom.unit.trim() || 'times' });
    }
    add(body, 'custom');
  }

  return (
    <div className="overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal hp-dialog" role="dialog" aria-modal="true" aria-labelledby="hp-add-title">
        <div className="hp-dialog-head">
          <div>
            <p className="hp-eyebrow"><span>New habit</span></p>
            <h2 id="hp-add-title">Add a habit</h2>
          </div>
          <button type="button" className="hp-icon-btn" aria-label="Close" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="hp-dialog-filters">
          <label className="hp-search">
            <Search size={15} aria-hidden="true" />
            <input ref={searchRef} className="input" type="search" placeholder="Search habits, or type your own" aria-label="Search habits"
              value={query} maxLength={60} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className="hp-category">
            <SelectMenu value={category} onChange={setCategory} options={CATEGORY_OPTIONS} ariaLabel="Category" />
          </div>
        </div>

        {error && <div className="form-error" role="alert">{error}</div>}

        {canCreate && (
          <div className="hp-custom" aria-label="Create your own habit">
            <p className="hp-custom-title">Make “{typed}” your own</p>
            <div className="hp-kinds" role="radiogroup" aria-label="Type of habit">
              {KIND_OPTIONS.map((k) => (
                <button key={k.value} type="button" role="radio" aria-checked={custom.kind === k.value}
                  className={custom.kind === k.value ? 'is-on' : ''} onClick={() => set({ kind: k.value })}>
                  <strong>{k.label}</strong><small>{k.hint}</small>
                </button>
              ))}
            </div>
            {custom.kind === 'count' && (
              <div className="hp-goal">
                <label>Daily goal
                  <input className="input" inputMode="numeric" aria-label="Daily goal" value={custom.goal}
                    onChange={(e) => set({ goal: e.target.value.replace(/\D/g, '').slice(0, 5) })} />
                </label>
                <label>Unit
                  <input className="input" aria-label="Unit" value={custom.unit} maxLength={16} placeholder="glasses, min, pages…"
                    onChange={(e) => set({ unit: e.target.value })} />
                </label>
              </div>
            )}
            <div className="hp-custom-row">
              <div className="hp-icons" role="radiogroup" aria-label="Icon for your habit">
                {CUSTOM_ICONS.map((icon) => (
                  <button key={icon} type="button" role="radio" aria-checked={custom.icon === icon} className={custom.icon === icon ? 'is-on' : ''}
                    onClick={() => set({ icon })}>{icon}</button>
                ))}
              </div>
              {custom.kind !== 'mood' && (
                <div className="hp-colors" role="radiogroup" aria-label="Colour">
                  {COLOR_NAMES.map((c) => (
                    <button key={c} type="button" role="radio" aria-checked={custom.color === c} aria-label={c} className={custom.color === c ? 'is-on' : ''}
                      style={{ background: HABIT_COLORS[c] }} onClick={() => set({ color: c })} />
                  ))}
                </div>
              )}
            </div>
            <button type="button" className="hp-btn hp-btn-ink" disabled={!!busyKey} onClick={addCustom}>
              {busyKey === 'custom' ? <span className="spinner" /> : <><Plus size={14} /> Create “{typed}”</>}
            </button>
          </div>
        )}

        <ul className="hp-results" aria-label="Suggested habits">
          {results.map((h) => {
            const taken = takenKeys.has(h.key) || takenNames.has(h.name.toLowerCase());
            return (
              <li key={h.key}>
                <button type="button" className="hp-result" disabled={taken || !!busyKey} style={{ '--hue': HABIT_COLORS[h.color] }}
                  onClick={() => add({ name: h.name, icon: h.icon, category: h.category, catalog_key: h.key, kind: h.kind, goal: h.goal, unit: h.unit, color: h.color }, h.key)}>
                  <span className="hp-result-icon" aria-hidden="true">{h.icon}</span>
                  <span className="hp-result-text">
                    <strong>{h.name}</strong>
                    <small>{h.category} · {kindText(h)}</small>
                  </span>
                  <span className="hp-result-action">
                    {busyKey === h.key ? <span className="spinner" /> : taken ? 'Added' : <Plus size={16} aria-label="Add" />}
                  </span>
                </button>
              </li>
            );
          })}
          {!results.length && (
            <li className="hp-noresults">{canCreate ? `No suggestions match “${typed}”. Make it your own above.` : 'You already track a habit with that name.'}</li>
          )}
        </ul>

        <div className="hp-dialog-foot">
          <button type="button" className="hp-btn" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
