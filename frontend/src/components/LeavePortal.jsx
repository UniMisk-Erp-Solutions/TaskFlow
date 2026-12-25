import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BarChart3, CalendarDays, CalendarOff, Check, ChevronLeft, ChevronRight, CircleCheck, CircleX, Clock, GraduationCap, Hourglass, List, Pencil, Plane, Plus, RotateCcw, Search, Settings2, Siren, SlidersHorizontal, Sparkles, Thermometer, Timer, Trash2, UserX, X } from 'lucide-react';
import { useAuth } from '../AuthContext';
import api from '../api';
import SelectMenu from './SelectMenu';
import StickFigure from './StickFigure';
import { localYmd } from '../lib/localDate';
import { buildDemoLeaves, isLeaveDemo } from './leaveDemoData';

const TYPE_OPTIONS = [
  { value: 'sick', label: 'Sick' },
  { value: 'exam', label: 'Exam' },
  { value: 'emergency', label: 'Emergency' },
  { value: 'trip', label: 'Trip' },
  { value: 'half day', label: 'Half day' },
  { value: 'late coming', label: 'Late coming' },
  { value: 'custom', label: 'Custom…' },
];

// Half day / late coming are always a single day, and read better without the word "leave" after them.
const SINGLE_DAY_TYPES = ['half day', 'late coming'];

const STATUS = {
  pending: { label: 'Pending', color: 'var(--st-orange)', bg: 'var(--st-orange-bg)' },
  approved: { label: 'Approved', color: 'var(--st-green)', bg: 'var(--st-green-bg)' },
  rejected: { label: 'Rejected', color: 'var(--st-red)', bg: 'var(--st-red-bg)', solid: true }, // solid red, white text
};

// Who approves leave in this organisation. An admin picks one in "Approval settings" on the Leave page.
export const LEAVE_APPROVAL_OPTIONS = [
  { value: 'admin', label: 'Admin only', hint: 'Only an admin approves or rejects leave. Managers can see their team’s requests.' },
  { value: 'manager_then_admin', label: 'Manager reviews, then admin approves', hint: 'The team manager reviews first. Requests they approve go to an admin for the final approval.' },
  { value: 'manager', label: 'Manager approves', hint: 'The team manager approves or rejects on their own. An admin can still change any decision.' },
];

/** Admin-only panel: choose who approves leave. Saves as soon as an option is picked. */
function ApprovalSettings({ value, saving, onChange, onClose }) {
  return (
    <section className="tf-leave-settings" aria-labelledby="leave-approval-title">
      <header>
        <div>
          <h2 id="leave-approval-title">Who approves leave</h2>
          <p>Employees without a team manager, and managers’ own leave, always go to an admin.</p>
        </div>
        <button type="button" className="tf-leave-settings-close" onClick={onClose} aria-label="Close approval settings"><X size={16} /></button>
      </header>
      <div className="tf-leave-settings-options" role="radiogroup" aria-labelledby="leave-approval-title">
        {LEAVE_APPROVAL_OPTIONS.map((o, i) => (
          <label key={o.value} className={`tf-leave-settings-option${value === o.value ? ' is-on' : ''}`}>
            <input type="radio" name="leave-approval" value={o.value} checked={value === o.value} disabled={saving} onChange={() => onChange(o.value)} />
            <span className="tf-leave-settings-step" aria-hidden="true">{i + 1}</span>
            <span className="tf-leave-settings-text">
              <strong>{o.label}</strong>
              <span>{o.hint}</span>
            </span>
            {value === o.value && <Check size={16} className="tf-leave-settings-tick" aria-hidden="true" />}
          </label>
        ))}
      </div>
    </section>
  );
}

const fieldStyle = {
  width: '100%',
  minWidth: 0,
  border: '1px solid var(--tf-border)',
  borderRadius: 10,
  background: 'var(--tf-page)',
  color: 'var(--tf-text)',
  padding: '10px 12px',
  font: 'inherit',
  fontSize: 14,
  outlineColor: 'var(--color-primary)',
};

const labelStyle = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--tf-muted)', minWidth: 0 };

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Dates are plain calendar days (no time zone), so format them from their parts rather than through Date's UTC parsing.
export function formatLeaveDate(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return iso || '';
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function leaveTypeLabel(request) {
  if (request.is_custom) return request.leave_type;
  return request.leave_type.charAt(0).toUpperCase() + request.leave_type.slice(1);
}

function StatusBadge({ status }) {
  const s = STATUS[status] || STATUS.pending;
  return (
    <span className="tf-leave-badge" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600, color: s.solid ? '#ffffff' : s.color, background: s.solid ? s.color : s.bg, whiteSpace: 'nowrap' }}>
      <i aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor' }} />
      {s.label}
    </span>
  );
}

const emptyForm = () => ({ leave_type: 'sick', custom_type: '', duration: 'single', start_date: today(), end_date: today(), reason: '' });

function LeaveForm({ name, initial, onCancel, onSaved, saveOverride }) {
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = { ...form, end_date: form.duration === 'single' ? form.start_date : form.end_date };
      if (saveOverride) saveOverride(payload, initial.id);
      else if (initial.id) await api.patch(`/leaves/${initial.id}`, payload);
      else await api.post('/leaves', payload);
      onSaved();
    } catch (err) {
      setError(err?.response?.data?.error || err?.message || 'Could not save the leave request.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="tf-leave-form" style={{ background: 'var(--tf-panel)', border: '1px solid var(--tf-border)', borderRadius: 14, padding: 16, display: 'grid', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <strong style={{ fontSize: 15, color: 'var(--tf-text)' }}>{initial.id ? 'Edit leave request' : 'New leave request'}</strong>
        <button type="button" onClick={onCancel} aria-label="Close form" style={{ background: 'none', border: 0, color: 'var(--tf-muted)', cursor: 'pointer', display: 'grid', placeItems: 'center', padding: 4 }}><X size={18} /></button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        <label style={labelStyle}>
          Name
          <input value={name} readOnly style={{ ...fieldStyle, opacity: 0.8 }} aria-readonly="true" />
        </label>
        <div style={labelStyle}>
          <span>Leave type</span>
          <SelectMenu
            value={form.leave_type}
            ariaLabel="Leave type"
            options={TYPE_OPTIONS}
            onChange={(value) => setForm((f) => (SINGLE_DAY_TYPES.includes(value) ? { ...f, leave_type: value, duration: 'single', end_date: f.start_date } : { ...f, leave_type: value }))}
          />
        </div>
        {form.leave_type === 'custom' && (
          <label style={labelStyle}>
            Custom type
            <input value={form.custom_type} onChange={(e) => set('custom_type', e.target.value)} maxLength={60} placeholder="e.g. Wedding, Interview" required style={fieldStyle} />
          </label>
        )}
      </div>

      <div style={labelStyle}>
        Duration
        <div role="group" aria-label="Duration" style={{ display: 'inline-flex', border: '1px solid var(--tf-border)', borderRadius: 10, overflow: 'hidden', alignSelf: 'flex-start', maxWidth: '100%' }}>
          {[['single', 'One day'], ['multi', 'Multiple days']].map(([value, text]) => (
            <button
              key={value}
              type="button"
              aria-pressed={form.duration === value}
              disabled={value === 'multi' && SINGLE_DAY_TYPES.includes(form.leave_type)}
              title={value === 'multi' && SINGLE_DAY_TYPES.includes(form.leave_type) ? 'Half day and late coming are for a single day' : undefined}
              onClick={() => set('duration', value)}
              style={{ border: 0, padding: '9px 16px', font: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer', background: form.duration === value ? 'var(--color-action)' : 'var(--tf-page)', color: form.duration === value ? 'var(--color-on-primary)' : 'var(--tf-text)' }}
            >
              {text}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
        <label style={labelStyle}>
          From
          <input type="date" value={form.start_date} required onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value, end_date: f.duration === 'single' || f.end_date < e.target.value ? e.target.value : f.end_date }))} style={fieldStyle} />
        </label>
        <label style={labelStyle}>
          To
          <input type="date" value={form.duration === 'single' ? form.start_date : form.end_date} min={form.start_date} required disabled={form.duration === 'single'} onChange={(e) => set('end_date', e.target.value)} style={{ ...fieldStyle, opacity: form.duration === 'single' ? 0.6 : 1 }} />
        </label>
      </div>

      <label style={labelStyle}>
        Reason (optional)
        <textarea value={form.reason} onChange={(e) => set('reason', e.target.value)} maxLength={1000} rows={3} style={{ ...fieldStyle, resize: 'vertical' }} />
      </label>

      <div style={labelStyle}>
        Status
        <div><StatusBadge status="pending" /> <span style={{ fontWeight: 400, marginLeft: 6 }}>An admin approves or rejects it.</span></div>
      </div>

      {error && <div role="alert" style={{ color: 'var(--status-danger)', fontSize: 13 }}>{error}</div>}

      <div className="tf-leave-form-actions" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-ghost" onClick={onCancel} style={{ padding: '9px 16px', borderRadius: 10, border: '1px solid var(--tf-border)', background: 'transparent', color: 'var(--tf-text)', cursor: 'pointer', font: 'inherit', fontSize: 14 }}>Cancel</button>
        <button type="submit" disabled={saving} style={{ padding: '9px 18px', borderRadius: 10, border: 0, background: 'var(--color-action)', color: 'var(--color-on-primary)', cursor: saving ? 'default' : 'pointer', font: 'inherit', fontSize: 14, fontWeight: 600, opacity: saving ? 0.7 : 1 }}>
          {saving ? 'Saving…' : initial.id ? 'Save changes' : 'Submit request'}
        </button>
      </div>
    </form>
  );
}

function IconAction({ icon: Icon, label, onClick, tone, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      className="tf-leave-action" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 9, border: '1px solid var(--tf-border)', background: 'var(--tf-page)', color: tone || 'var(--tf-text)', cursor: disabled ? 'default' : 'pointer', font: 'inherit', fontSize: 13, fontWeight: 600, opacity: disabled ? 0.6 : 1 }}
    >
      <Icon size={14} /> {label}
    </button>
  );
}

const pad2 = (n) => String(n).padStart(2, '0');
const isoOf = (y, m, d) => `${y}-${pad2(m + 1)}-${pad2(d)}`;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Month grid: every leave request is drawn on each day it covers, coloured by status. Tap a day to see its requests. */
function LeaveCalendar({ rows, selected, onSelect, showNames }) {
  const now = new Date();
  const [cursor, setCursor] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const todayIso = isoOf(now.getFullYear(), now.getMonth(), now.getDate());
  const firstWeekday = new Date(cursor.y, cursor.m, 1).getDay();
  const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstWeekday; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);
  while (cells.length % 7) cells.push(null);

  const shift = (delta) => setCursor((c) => {
    const next = new Date(c.y, c.m + delta, 1);
    return { y: next.getFullYear(), m: next.getMonth() };
  });
  const onDay = (iso) => rows.filter((r) => r.start_date <= iso && iso <= r.end_date);
  const chipLabel = (r) => `${showNames ? `${String(r.employee_name || '').split(' ')[0]} · ` : ''}${leaveTypeLabel(r)}`;

  return (
    <div className="tf-lc">
      <div className="tf-lc-head">
        <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Previous month" onClick={() => shift(-1)}><ChevronLeft size={16} /></button>
        <strong className="tf-lc-title" aria-live="polite">{MONTHS[cursor.m]} {cursor.y}</strong>
        <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Next month" onClick={() => shift(1)}><ChevronRight size={16} /></button>
        <button type="button" className="btn btn-ghost btn-sm tf-lc-today" onClick={() => { setCursor({ y: now.getFullYear(), m: now.getMonth() }); onSelect(todayIso); }}>Today</button>
      </div>
      <div className="tf-lc-grid" role="grid" aria-label={`${MONTHS[cursor.m]} ${cursor.y}`}>
        {WEEKDAYS.map((w) => <div key={w} className="tf-lc-dow" role="columnheader">{w}</div>)}
        {cells.map((d, i) => {
          if (!d) return <div key={`e${i}`} className="tf-lc-cell is-empty" role="gridcell" aria-hidden="true" />;
          const iso = isoOf(cursor.y, cursor.m, d);
          const list = onDay(iso);
          return (
            <button
              key={iso}
              type="button"
              role="gridcell"
              className={`tf-lc-cell${iso === todayIso ? ' is-today' : ''}${iso === selected ? ' is-selected' : ''}`}
              aria-label={`${d} ${MONTHS[cursor.m]}${list.length ? `, ${list.length} leave request${list.length === 1 ? '' : 's'}` : ''}`}
              aria-pressed={iso === selected}
              onClick={() => onSelect(iso === selected ? null : iso)}
            >
              <span className="tf-lc-num">{d}</span>
              <span className="tf-lc-chips">
                {list.slice(0, 2).map((r) => (
                  <span key={r.id} className="tf-lc-chip" style={{ color: STATUS[r.status]?.solid ? '#ffffff' : STATUS[r.status]?.color, background: STATUS[r.status]?.solid ? STATUS[r.status]?.color : STATUS[r.status]?.bg }} title={`${r.employee_name} — ${leaveTypeLabel(r)} (${STATUS[r.status]?.label})`}>{chipLabel(r)}</span>
                ))}
                {list.length > 2 && <span className="tf-lc-more">+{list.length - 2} more</span>}
              </span>
              {list.length > 0 && (
                <span className="tf-lc-dots" aria-hidden="true">
                  {list.slice(0, 3).map((r) => <i key={r.id} style={{ background: STATUS[r.status]?.color }} />)}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="tf-lc-legend">
        {Object.entries(STATUS).map(([key, s]) => <span key={key}><i style={{ background: s.color }} /> {s.label}</span>)}
      </div>
    </div>
  );
}

const dayNumber = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000;
const monthKey = (iso) => iso.slice(0, 7);
const monthLabel = (key) => `${MONTHS[+key.slice(5, 7) - 1]} ${key.slice(0, 4)}`;
const allMonthKeysBetween = (fromKey, toKey) => {
  const out = [];
  let y = +fromKey.slice(0, 4);
  let m = +fromKey.slice(5, 7);
  while (`${y}-${pad2(m)}` <= toKey) {
    out.push(`${y}-${pad2(m)}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
};

/** How many days a request counts for: half day = 0.5, late coming = 0 (it is an occurrence, not a day off). */
function leaveDays(r, from, to) {
  if (r.leave_type === 'half day') return 0.5;
  if (r.leave_type === 'late coming') return 0;
  const start = Math.max(dayNumber(r.start_date), from);
  const end = Math.min(dayNumber(r.end_date), to);
  return Math.max(0, end - start + 1);
}

const fmtDays = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Admin / manager view: how much leave each person has taken, filtered by person, type, month and status. */
function LeaveSummary({ rows }) {
  const [person, setPerson] = useState('all');
  const [type, setType] = useState('all');
  const [month, setMonth] = useState('all');
  const [scope, setScope] = useState('approved'); // approved | all

  const people = useMemo(() => {
    const seen = new Map();
    rows.forEach((r) => { if (!seen.has(r.user_id)) seen.set(r.user_id, r.employee_name || 'Unknown'); });
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows]);

  const typeOptions = useMemo(() => {
    const base = TYPE_OPTIONS.filter((o) => o.value !== 'custom');
    const custom = [...new Set(rows.filter((r) => r.is_custom).map((r) => r.leave_type))].sort();
    return [{ value: 'all', label: 'All types' }, ...base, ...custom.map((c) => ({ value: `custom:${c}`, label: c }))];
  }, [rows]);

  const monthOptions = useMemo(() => {
    const now = new Date();
    const nowKey = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
    const keys = rows.flatMap((r) => [monthKey(r.start_date), monthKey(r.end_date)]).concat(nowKey).sort();
    const list = allMonthKeysBetween(keys[0], keys[keys.length - 1]).reverse();
    return [{ value: 'all', label: 'All time' }, ...list.map((k) => ({ value: k, label: monthLabel(k) }))];
  }, [rows]);

  const { groups, totals } = useMemo(() => {
    const from = month === 'all' ? -Infinity : dayNumber(`${month}-01`);
    const to = month === 'all' ? Infinity : dayNumber(`${month}-${pad2(new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate())}`);
    const byUser = new Map();
    rows.forEach((r) => {
      if (scope === 'approved' && r.status !== 'approved') return;
      if (person !== 'all' && r.user_id !== person) return;
      if (type !== 'all' && (type.startsWith('custom:') ? !(r.is_custom && r.leave_type === type.slice(7)) : (r.is_custom || r.leave_type !== type))) return;
      if (dayNumber(r.end_date) < from || dayNumber(r.start_date) > to) return;
      const entry = byUser.get(r.user_id) || { id: r.user_id, name: r.employee_name || 'Unknown', requests: 0, days: 0, types: new Map() };
      const days = leaveDays(r, from, to);
      entry.requests += 1;
      entry.days += days;
      const label = leaveTypeLabel(r);
      const t = entry.types.get(label) || { count: 0, days: 0 };
      t.count += 1;
      t.days += days;
      entry.types.set(label, t);
      byUser.set(r.user_id, entry);
    });
    const list = [...byUser.values()].sort((a, b) => b.days - a.days || b.requests - a.requests || a.name.localeCompare(b.name));
    return { groups: list, totals: { requests: list.reduce((n, g) => n + g.requests, 0), days: list.reduce((n, g) => n + g.days, 0), people: list.length } };
  }, [rows, person, type, month, scope]);

  const personOptions = [{ value: 'all', label: 'Everyone' }, ...people.map(([id, name]) => ({ value: id, label: name }))];
  const scopeOptions = [{ value: 'approved', label: 'Approved only' }, { value: 'all', label: 'All requests' }];

  return (
    <div className="tf-ls">
      <div className="tf-ls-filters">
        <div className="tf-ls-field"><span>Employee</span><SelectMenu value={person} onChange={setPerson} options={personOptions} ariaLabel="Filter by employee" /></div>
        <div className="tf-ls-field"><span>Leave type</span><SelectMenu value={type} onChange={setType} options={typeOptions} ariaLabel="Filter by leave type" /></div>
        <div className="tf-ls-field"><span>Month</span><SelectMenu value={month} onChange={setMonth} options={monthOptions} ariaLabel="Filter by month" /></div>
        <div className="tf-ls-field"><span>Counting</span><SelectMenu value={scope} onChange={setScope} options={scopeOptions} ariaLabel="Which requests to count" /></div>
      </div>

      <div className="tf-ls-tiles">
        <div><b>{totals.requests}</b><span>Requests</span></div>
        <div><b>{fmtDays(totals.days)}</b><span>Days off</span></div>
        <div><b>{totals.people}</b><span>{totals.people === 1 ? 'Employee' : 'Employees'}</span></div>
      </div>

      {groups.length === 0 ? (
        <div style={{ display: 'grid', placeItems: 'center', gap: 8, padding: '32px 16px', border: '1px dashed var(--tf-border)', borderRadius: 14, color: 'var(--tf-muted)', textAlign: 'center' }}>
          <CalendarOff size={26} />
          <div style={{ fontSize: 14 }}>No leave matches these filters.</div>
        </div>
      ) : (
        <div className="tf-ls-list">
          {groups.map((g) => (
            <article key={g.id} className="tf-ls-card">
              <div className="tf-ls-card-head">
                <strong>{g.name}</strong>
                <span>{g.requests} request{g.requests === 1 ? '' : 's'} · {fmtDays(g.days)} day{g.days === 1 ? '' : 's'}</span>
              </div>
              <div className="tf-ls-types">
                {[...g.types.entries()].sort((a, b) => b[1].count - a[1].count).map(([label, t]) => (
                  <span key={label} className="tf-ls-type" title={`${t.count} request${t.count === 1 ? '' : 's'}, ${fmtDays(t.days)} day${t.days === 1 ? '' : 's'}`}>{label} <b>{t.count}</b></span>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
      <div className="tf-ls-note">Half day counts as 0.5 day. Late coming is counted as a request but adds no days off.</div>
    </div>
  );
}

// "When" filter on the leave list: earlier leave, leave on today, leave still to come.
const WHEN_OPTIONS = [
  { value: 'all', label: 'All dates' },
  { value: 'earlier', label: 'Earlier' },
  { value: 'today', label: 'On today' },
  { value: 'coming', label: 'Coming up' },
];
const matchesWhen = (r, when, today) => {
  if (when === 'earlier') return r.end_date < today;
  if (when === 'today') return r.start_date <= today && today <= r.end_date;
  if (when === 'coming') return r.start_date > today;
  return true;
};

/**
 * One "Filter" button that opens a small panel with both filters: the request status and when the leave happens.
 * The button shows how many filters are active.
 */
function LeaveFilter({ statuses, status, onStatus, when, onWhen }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const active = (status !== 'all' ? 1 : 0) + (when !== 'all' ? 1 : 0);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const chip = (selected) => ({
    padding: '6px 12px', borderRadius: 999, border: '1px solid var(--tf-border)', font: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer',
    background: selected ? 'var(--color-action)' : 'transparent', color: selected ? 'var(--color-on-primary)' : 'var(--tf-text)',
  });
  const heading = { fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--tf-muted)', margin: '0 0 8px' };

  return (
    <div ref={rootRef} style={{ position: 'relative' }}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        className="tf-leave-filter-btn"
        onClick={() => setOpen((o) => !o)}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 16px', borderRadius: 999, border: '1px solid var(--tf-border)', background: 'var(--tf-panel)', color: 'var(--tf-text)', font: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
      >
        <SlidersHorizontal size={15} /> Filter
        {active > 0 && <span style={{ minWidth: 18, height: 18, padding: '0 5px', borderRadius: 9, background: 'var(--color-action)', color: 'var(--color-on-primary)', fontSize: 11, lineHeight: '18px', textAlign: 'center' }}>{active}</span>}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Filter leave requests"
          style={{ position: 'absolute', zIndex: 30, top: 'calc(100% + 8px)', left: 0, width: 'min(320px, calc(calc(100vw / var(--tf-zoom, 1)) - 32px))', padding: 16, borderRadius: 14, border: '1px solid var(--tf-border)', background: 'var(--tf-panel)', boxShadow: '0 24px 60px -20px rgba(0, 0, 0, 0.6)', display: 'grid', gap: 16 }}
        >
          <div>
            <p style={heading}>Status</p>
            <div role="radiogroup" aria-label="Status" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {statuses.map(([value, text, n]) => (
                <button key={value} type="button" role="radio" aria-checked={status === value} onClick={() => onStatus(value)} style={chip(status === value)}>
                  {text} <span style={{ opacity: 0.75 }}>{n}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <p style={heading}>When</p>
            <div role="radiogroup" aria-label="When" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {WHEN_OPTIONS.map((o) => (
                <button key={o.value} type="button" role="radio" aria-checked={when === o.value} onClick={() => onWhen(o.value)} style={chip(when === o.value)}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button type="button" disabled={active === 0} onClick={() => { onStatus('all'); onWhen('all'); }} style={{ border: 0, background: 'none', color: active ? 'var(--color-primary)' : 'var(--tf-muted)', font: 'inherit', fontSize: 13, fontWeight: 600, cursor: active ? 'pointer' : 'default', padding: 0 }}>
              Reset
            </button>
            <button type="button" onClick={() => setOpen(false)} className="btn btn-primary btn-sm">Done</button>
          </div>
        </div>
      )}
    </div>
  );
}

const TYPE_ICON = { sick: Thermometer, exam: GraduationCap, emergency: Siren, trip: Plane, 'half day': Clock, 'late coming': Timer };
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const durationText = (r) => {
  if (r.leave_type === 'half day') return 'Half day';
  if (r.leave_type === 'late coming') return 'Late in';
  // Count the days from the dates when the server did not send them, so the label never reads "undefined days".
  const days = Number.isFinite(Number(r.days)) && r.days !== null && r.days !== undefined ? Number(r.days) : dayNumber(r.end_date || r.start_date) - dayNumber(r.start_date) + 1;
  if (r.duration === 'single' || days === 1) return 'One day';
  return `${days} days`;
};

export default function LeavePortal({ isAdmin = false, canSummary = false }) {
  const showSummary = isAdmin || canSummary;
  const { profile } = useAuth();
  const demo = useMemo(() => isLeaveDemo(), []);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [when, setWhen] = useState('all');
  const [query, setQuery] = useState('');
  const [form, setForm] = useState(null); // null = closed, otherwise the initial form values
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState('');
  const [view, setView] = useState('list'); // list | calendar | summary
  const [selectedDay, setSelectedDay] = useState(null); // ISO date picked on the calendar
  const [approval, setApproval] = useState('admin'); // who approves leave in this organisation
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savingApproval, setSavingApproval] = useState(false);
  const isManager = !isAdmin && profile?.role === 'manager';

  useEffect(() => {
    if (demo) return undefined;
    let live = true;
    api.get('/leaves/settings')
      .then(({ data }) => { if (live && LEAVE_APPROVAL_OPTIONS.some((o) => o.value === data?.leave_approval)) setApproval(data.leave_approval); })
      .catch(() => { /* older server: admin only */ });
    return () => { live = false; };
  }, [demo]);

  const load = useCallback(async () => {
    if (demo) {
      setRows((current) => (current.length ? current : buildDemoLeaves(profileRef.current || {})));
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get('/leaves');
      setRows(Array.isArray(data) ? data : []);
      setError('');
    } catch (err) {
      setError(err?.response?.data?.error || err?.message || 'Could not load leave requests.');
    } finally {
      setLoading(false);
    }
  }, [demo]);

  useEffect(() => { load(); }, [load]);

  const today = localYmd();
  const counts = useMemo(() => rows.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] || 0) + 1 }), {}), [rows]);
  const offToday = useMemo(() => rows.filter((r) => r.status === 'approved' && r.start_date <= today && today <= r.end_date).length, [rows, today]);
  const q = query.trim().toLowerCase();
  const matchesQuery = (r) => !q || [r.employee_name, leaveTypeLabel(r), r.reason].some((v) => String(v || '').toLowerCase().includes(q));
  const visible = rows.filter((r) => (filter === 'all' || r.status === filter) && matchesWhen(r, when, today) && matchesQuery(r));
  const myName = profile?.full_name || profile?.email || '';

  // Newest month first; inside a month, in date order.
  const groups = useMemo(() => {
    const byMonth = new Map();
    [...visible].sort((a, b) => a.start_date.localeCompare(b.start_date)).forEach((r) => {
      const key = monthKey(r.start_date);
      if (!byMonth.has(key)) byMonth.set(key, []);
      byMonth.get(key).push(r);
    });
    return [...byMonth.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [visible]);

  const act = async (id, run, done) => {
    setBusyId(id);
    setNotice('');
    try {
      await run();
      if (done) setNotice(done);
      if (!demo) await load();
    } catch (err) {
      setNotice(err?.response?.data?.error || err?.message || 'That did not work. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const changeApproval = async (mode) => {
    const before = approval;
    setApproval(mode);
    if (demo) return;
    setSavingApproval(true);
    try {
      await api.patch('/leaves/settings', { leave_approval: mode });
      setNotice(`Leave approval set to “${LEAVE_APPROVAL_OPTIONS.find((o) => o.value === mode).label}”.`);
      await load();
    } catch (err) {
      setApproval(before);
      setNotice(err?.response?.data?.error || err?.message || 'Could not save the approval setting.');
    } finally {
      setSavingApproval(false);
    }
  };

  const reviewer = myName || 'Admin';
  // A manager's approval passes the request on to an admin when the setting is "manager reviews, then admin approves".
  const forwards = isManager && approval === 'manager_then_admin';
  const decide = (r, status) => act(
    r.id,
    demo
      ? () => setRows((list) => list.map((x) => {
        if (x.id !== r.id) return x;
        if (forwards && status === 'approved') return { ...x, review_stage: 'admin', manager_reviewed_by_name: reviewer };
        return { ...x, status, review_stage: status === 'pending' ? 'admin' : null, reviewed_by_name: status === 'pending' ? null : reviewer, review_note: status === 'pending' ? null : x.review_note };
      }))
      : () => api.patch(`/leaves/${r.id}`, { status }),
    forwards && status === 'approved'
      ? `You approved ${r.employee_name}'s leave. It's with an admin for the final approval.`
      : `${r.employee_name}'s leave ${status}.`,
  );
  const cancel = (r) => {
    if (!window.confirm(isAdmin && r.status !== 'pending' ? 'Delete this leave record?' : 'Cancel this leave request?')) return;
    act(r.id, demo ? () => setRows((list) => list.filter((x) => x.id !== r.id)) : () => api.delete(`/leaves/${r.id}`), 'Leave request removed.');
  };
  const edit = (r) => setForm({ id: r.id, leave_type: r.is_custom ? 'custom' : r.leave_type, custom_type: r.is_custom ? r.leave_type : '', duration: r.duration, start_date: r.start_date, end_date: r.end_date, reason: r.reason || '' });

  // In demo mode the form writes to the in-memory list instead of the server.
  const demoSave = demo ? (payload, id) => {
    const custom = payload.leave_type === 'custom';
    const days = Math.round(dayNumber(payload.end_date) - dayNumber(payload.start_date)) + 1;
    const fields = { leave_type: custom ? payload.custom_type : payload.leave_type, is_custom: custom, duration: payload.duration, start_date: payload.start_date, end_date: payload.end_date, days, reason: payload.reason || null };
    setRows((list) => (id
      ? list.map((x) => (x.id === id ? { ...x, ...fields } : x))
      : [{ id: `demo-new-${Date.now()}`, user_id: profile?.id || 'd-me', employee_name: myName || 'You', status: 'pending', reviewed_by_name: null, review_note: null, ...fields }, ...list]));
  } : null;

  const filters = [['all', 'All', rows.length], ['pending', 'Pending', counts.pending || 0], ['approved', 'Approved', counts.approved || 0], ['rejected', 'Rejected', counts.rejected || 0]];
  const stats = [
    { key: 'pending', label: isAdmin ? 'Awaiting review' : 'Pending', value: counts.pending || 0, icon: Hourglass, pressed: filter === 'pending', onClick: () => setFilter((f) => (f === 'pending' ? 'all' : 'pending')) },
    { key: 'approved', label: 'Approved', value: counts.approved || 0, icon: CircleCheck, pressed: filter === 'approved', onClick: () => setFilter((f) => (f === 'approved' ? 'all' : 'approved')) },
    { key: 'rejected', label: 'Rejected', value: counts.rejected || 0, icon: CircleX, pressed: filter === 'rejected', onClick: () => setFilter((f) => (f === 'rejected' ? 'all' : 'rejected')) },
    { key: 'today', label: 'On leave today', value: offToday, icon: UserX, pressed: when === 'today' && filter === 'approved', onClick: () => { const on = when === 'today' && filter === 'approved'; setWhen(on ? 'all' : 'today'); setFilter(on ? 'all' : 'approved'); } },
  ];

  const renderCard = (r) => {
    const mine = r.user_id === profile?.id;
    const pending = r.status === 'pending';
    const busy = busyId === r.id;
    const TypeIcon = r.is_custom ? Sparkles : TYPE_ICON[r.leave_type] || CalendarDays;
    const isNow = r.start_date <= today && today <= r.end_date;
    // Where a pending request is waiting, when someone other than an admin reviews leave.
    const managerCanDecide = isManager && !mine && pending && r.review_stage === 'manager' && approval !== 'admin';
    let stageText = '';
    if (pending && r.review_stage === 'manager') stageText = managerCanDecide ? 'Waiting for your review' : mine ? 'Waiting for your manager' : 'Waiting for their manager';
    else if (pending && r.manager_reviewed_by_name) stageText = `Approved by ${r.manager_reviewed_by_name}${r.manager_note ? ` — “${r.manager_note}”` : ''} · waiting for an admin`;
    else if (pending && approval !== 'admin') stageText = 'Waiting for an admin';
    return (
      <article key={r.id} className={`tf-leave-card tf-lr is-${r.status}`}>
        <div className="tf-lr-date" aria-hidden="true">
          <b>{+r.start_date.slice(8, 10)}</b>
          <span>{SHORT_MONTHS[+r.start_date.slice(5, 7) - 1]}</span>
        </div>
        <div className="tf-lr-body">
          <div className="tf-lr-top">
            <span className="tf-lr-avatar" aria-hidden="true"><StickFigure seed={r.user_id || r.employee_name} /></span>
            <div className="tf-lr-who">
              <div className="tf-lr-name">{r.employee_name}</div>
              <div className="tf-lr-type"><TypeIcon size={13} /> {leaveTypeLabel(r)}{SINGLE_DAY_TYPES.includes(r.leave_type) ? '' : ' leave'}</div>
            </div>
            <StatusBadge status={r.status} />
          </div>
          <div className="tf-lr-when">
            <span>{formatLeaveDate(r.start_date)}</span>
            {r.end_date !== r.start_date && (<><ArrowRight size={13} aria-label="to" /><span>{formatLeaveDate(r.end_date)}</span></>)}
            <span className="tf-lr-pill">{durationText(r)}</span>
            {isNow && <span className="tf-lr-pill is-now">Today</span>}
          </div>
          {r.reason && <div className="tf-lr-reason">{r.reason}</div>}
          {pending && stageText && <div className={`tf-lr-stage is-${r.review_stage || 'admin'}`}>{stageText}</div>}
          {!pending && r.reviewed_by_name && (
            <div className="tf-lr-review">
              {STATUS[r.status].label} by {r.reviewed_by_name}{r.review_note ? ` — “${r.review_note}”` : ''}
              {r.manager_reviewed_by_name && r.manager_reviewed_by_name !== r.reviewed_by_name && ` · reviewed first by ${r.manager_reviewed_by_name}`}
            </div>
          )}
          {((isAdmin && pending) || (mine && pending) || isAdmin || managerCanDecide) && (
            <div className="tf-leave-card-actions tf-lr-actions">
              {(isAdmin || managerCanDecide) && pending && <IconAction icon={Check} label={managerCanDecide && forwards ? 'Approve, send to admin' : 'Approve'} tone="var(--st-green)" disabled={busy} onClick={() => decide(r, 'approved')} />}
              {(isAdmin || managerCanDecide) && pending && <IconAction icon={X} label="Reject" tone="var(--st-red)" disabled={busy} onClick={() => decide(r, 'rejected')} />}
              {isAdmin && !pending && <IconAction icon={RotateCcw} label="Back to pending" disabled={busy} onClick={() => decide(r, 'pending')} />}
              {mine && pending && <IconAction icon={Pencil} label="Edit" disabled={busy} onClick={() => edit(r)} />}
              {(mine ? pending : isAdmin) && <IconAction icon={Trash2} label={mine && pending ? 'Cancel request' : 'Delete'} disabled={busy} onClick={() => cancel(r)} />}
            </div>
          )}
        </div>
      </article>
    );
  };

  const clearAll = () => { setFilter('all'); setWhen('all'); setQuery(''); };

  return (
    <div className="tf-leave" style={{ display: 'grid', gap: 16 }}>
      <div className="tf-leave-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <p style={{ margin: 0, color: 'var(--tf-muted)', fontSize: 14, minWidth: 0 }}>
          {isAdmin
            ? 'Review your team’s leave requests, or request leave yourself.'
            : isManager && approval !== 'admin'
              ? (approval === 'manager' ? 'Approve or reject your team’s leave, or request leave yourself.' : 'Review your team’s leave before an admin approves it, or request leave yourself.')
              : 'Request time off and track whether it has been approved.'}
        </p>
        {isAdmin && (
          <button type="button" className="tf-leave-settings-btn" aria-expanded={settingsOpen} onClick={() => setSettingsOpen((o) => !o)}>
            <Settings2 size={15} aria-hidden="true" /> Approval settings
          </button>
        )}
        {!form && (
          <button type="button" className="tf-leave-new" onClick={() => setForm(emptyForm())} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 16px', borderRadius: 10, border: 0, background: 'var(--color-action)', color: 'var(--color-on-primary)', cursor: 'pointer', font: 'inherit', fontSize: 14, fontWeight: 600 }}>
            <Plus size={16} /> Request leave
          </button>
        )}
      </div>

      {isAdmin && settingsOpen && (
        <ApprovalSettings value={approval} saving={savingApproval} onChange={changeApproval} onClose={() => setSettingsOpen(false)} />
      )}

      {demo && (
        <div className="tf-leave-demo" role="note">
          <Sparkles size={15} /> Showing {rows.length} sample leave requests. Changes stay in this tab and are not saved.
        </div>
      )}

      {form && <LeaveForm name={myName} initial={form} saveOverride={demoSave} onCancel={() => setForm(null)} onSaved={() => { setForm(null); setNotice(form.id ? 'Leave request updated.' : 'Leave request submitted — waiting for approval.'); load(); }} />}

      {notice && <div role="status" style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--tf-pearl)', color: 'var(--tf-text)', fontSize: 13 }}>{notice}</div>}

      {!loading && !error && view !== 'summary' && (
        <div className="tf-leave-stats">
          {stats.map(({ key, label, value, icon: Icon, pressed, onClick }) => (
            <button key={key} type="button" className={`tf-leave-stat is-${key}`} aria-pressed={pressed} onClick={onClick}>
              <span className="tf-leave-stat-top">
                <span className="tf-leave-stat-icon"><Icon size={15} /></span>
                <span className="tf-leave-stat-label">{label}</span>
              </span>
              <b className="tf-leave-stat-value">{value}</b>
            </button>
          ))}
        </div>
      )}

      <div className="tf-leave-toolbar">
        {view !== 'summary' ? (
          <div className="tf-leave-tools">
            <label className="tf-leave-search">
              <Search size={15} aria-hidden="true" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, type or reason" aria-label="Search leave requests" />
            </label>
            <LeaveFilter statuses={filters} status={filter} onStatus={setFilter} when={when} onWhen={setWhen} />
          </div>
        ) : <span />}
        <div className="tf-leave-views" role="group" aria-label="View">
          <button type="button" aria-pressed={view === 'list'} className={view === 'list' ? 'is-active' : ''} onClick={() => setView('list')}><List size={14} /> List</button>
          <button type="button" aria-pressed={view === 'calendar'} className={view === 'calendar' ? 'is-active' : ''} onClick={() => setView('calendar')}><CalendarDays size={14} /> Calendar</button>
          {showSummary && <button type="button" aria-pressed={view === 'summary'} className={view === 'summary' ? 'is-active' : ''} onClick={() => setView('summary')}><BarChart3 size={14} /> Summary</button>}
        </div>
      </div>

      {loading ? (
        <div className="spinner" style={{ width: 22, height: 22 }} />
      ) : error ? (
        <div role="alert" style={{ color: 'var(--status-danger)', fontSize: 14 }}>{error}</div>
      ) : view === 'summary' && showSummary ? (
        <LeaveSummary rows={rows} />
      ) : view === 'calendar' ? (
        <div style={{ display: 'grid', gap: 12 }}>
          <LeaveCalendar rows={visible} selected={selectedDay} onSelect={setSelectedDay} showNames={isAdmin} />
          {selectedDay && (
            <div style={{ display: 'grid', gap: 10 }}>
              <div className="tf-leave-group"><span>{formatLeaveDate(selectedDay)}</span></div>
              {visible.filter((r) => r.start_date <= selectedDay && selectedDay <= r.end_date).map((r) => renderCard(r))}
              {!visible.some((r) => r.start_date <= selectedDay && selectedDay <= r.end_date) && (
                <div style={{ fontSize: 13, color: 'var(--tf-muted)' }}>No leave on this day.</div>
              )}
            </div>
          )}
        </div>
      ) : visible.length === 0 ? (
        <div className="tf-leave-empty">
          <CalendarOff size={28} />
          <div style={{ fontSize: 14 }}>{rows.length ? 'No requests match these filters.' : isAdmin ? 'No leave requests yet.' : 'You have not requested any leave yet.'}</div>
          {rows.length > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={clearAll}>Clear search and filters</button>}
        </div>
      ) : (
        <div className="tf-leave-list">
          {groups.map(([key, list]) => (
            <section key={key} className="tf-leave-section" aria-label={monthLabel(key)}>
              <div className="tf-leave-group"><span>{monthLabel(key)}</span><em>{list.length}</em></div>
              <div className="tf-leave-rows">{list.map((r) => renderCard(r))}</div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
