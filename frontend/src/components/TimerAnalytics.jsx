import React, { useMemo, useState } from 'react';
import { Activity, ChevronDown, Clock3, ListChecks, Search, Users } from 'lucide-react';
import { elapsedSecondsForSession } from '../lib/taskTimer';
import Pagination, { usePagination } from './Pagination';
import { buildTimerDemo, isTimerDemo } from './timerDemoData';

// Whole numbers, biggest units first: "42m", "9h 21m", and from 24 hours on "16d 12h" (a day is 24 h).
// The Days / Hours switch only groups the "Over time" chart; it doesn't change how durations read.
export function formatDuration(seconds) {
  const minutesTotal = Math.floor(Math.max(0, Math.round(seconds || 0)) / 60);
  const days = Math.floor(minutesTotal / 1440);
  const hours = Math.floor((minutesTotal % 1440) / 60);
  const minutes = minutesTotal % 60;
  if (days) return hours ? `${days}d ${hours}h` : `${days}d`;
  if (hours) return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
  return `${minutes}m`;
}

function useDuration() {
  return formatDuration;
}

const PERIODS = [
  { key: 'all', label: 'All time' },
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
];

const CHART_VIEWS = [
  { key: 'project', label: 'By project' },
  { key: 'time', label: 'Over time' },
  { key: 'person', label: 'By person', teamOnly: true },
];

const DAY_MS = 86_400_000;

function startOfDay(ms) {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function periodStart(period, now) {
  if (period === 'week') {
    const day = new Date(startOfDay(now));
    const offset = (day.getDay() + 6) % 7; // Monday first
    day.setDate(day.getDate() - offset);
    return day.getTime();
  }
  if (period === 'month') {
    const day = new Date(startOfDay(now));
    day.setDate(1);
    return day.getTime();
  }
  return null;
}

/** Splits sessions at midnight and sums seconds per bucket start (day or week). */
function timeBuckets(sessions, period, now) {
  const rangeStart = periodStart(period, now);
  const weekly = period === 'all';
  const bucketKey = (ms) => {
    const day = startOfDay(ms);
    if (!weekly) return day;
    const date = new Date(day);
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    return date.getTime();
  };
  const sums = new Map();
  let earliest = now;
  for (const session of sessions) {
    const start = Date.parse(session.started_at);
    const end = session.ended_at ? Date.parse(session.ended_at) : now;
    if (!Number.isFinite(start) || end <= start) continue;
    earliest = Math.min(earliest, start);
    let cursor = start;
    while (cursor < end) {
      const nextMidnight = startOfDay(cursor) + DAY_MS;
      const chunkEnd = Math.min(end, nextMidnight);
      const key = bucketKey(cursor);
      sums.set(key, (sums.get(key) || 0) + (chunkEnd - cursor) / 1000);
      cursor = chunkEnd;
    }
  }
  const first = rangeStart ?? bucketKey(earliest);
  const last = period === 'week' ? first + 6 * DAY_MS : period === 'month'
    ? (() => { const d = new Date(first); d.setMonth(d.getMonth() + 1, 0); return startOfDay(d.getTime()); })()
    : bucketKey(now);
  const step = weekly ? 7 : 1;
  const buckets = [];
  for (let date = new Date(first); date.getTime() <= last; date.setDate(date.getDate() + step)) {
    const key = date.getTime();
    buckets.push({
      id: key,
      seconds: sums.get(key) || 0,
      label: weekly
        ? date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
        : period === 'week' ? date.toLocaleDateString(undefined, { weekday: 'short' }) : String(date.getDate()),
      title: weekly
        ? `Week of ${date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`
        : date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }),
    });
  }
  return weekly ? buckets.slice(-16) : buckets;
}

/** Total seconds worked in each hour of the day (0-23), summed across the sessions. */
function hourBuckets(sessions, now) {
  const sums = new Array(24).fill(0);
  for (const session of sessions) {
    const start = Date.parse(session.started_at);
    const end = session.ended_at ? Date.parse(session.ended_at) : now;
    if (!Number.isFinite(start) || end <= start) continue;
    let cursor = start;
    while (cursor < end) {
      const date = new Date(cursor);
      const nextHour = new Date(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours() + 1).getTime();
      const chunkEnd = Math.min(end, nextHour);
      sums[date.getHours()] += (chunkEnd - cursor) / 1000;
      cursor = chunkEnd;
    }
  }
  return sums.map((seconds, hour) => {
    const suffix = hour < 12 ? 'a' : 'p';
    const label = `${hour % 12 === 0 ? 12 : hour % 12}${suffix}`;
    return { id: hour, seconds, label, title: `${String(hour).padStart(2, '0')}:00 - ${String(hour).padStart(2, '0')}:59` };
  });
}

function HorizontalBars({ rows, limit = 12 }) {
  const fmt = useDuration();
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? rows : rows.slice(0, limit);
  const max = Math.max(1, ...rows.map((row) => row.seconds));
  return (
    <div className="timer-hbars">
      {shown.map((row) => (
        <div className="timer-hbar" key={row.id} title={`${row.label}: ${fmt(row.seconds)}`}>
          <span className="timer-hbar-label">{row.label}</span>
          <span className="timer-hbar-track"><span className="timer-hbar-fill" style={{ width: `${Math.max(2, (row.seconds / max) * 100)}%` }} /></span>
          <span className="timer-hbar-value">{fmt(row.seconds)}</span>
        </div>
      ))}
      {rows.length > limit && (
        <button type="button" className="timer-link-btn" onClick={() => setShowAll((value) => !value)}>
          {showAll ? 'Show top ' + limit : `Show all ${rows.length}`}
        </button>
      )}
    </div>
  );
}

function ColumnChart({ buckets }) {
  const fmt = useDuration();
  const max = Math.max(1, ...buckets.map((bucket) => bucket.seconds));
  const dense = buckets.length > 16;
  return (
    <div className="timer-columns" role="img" aria-label="Tracked time over time">
      <div className="timer-columns-axis" aria-hidden="true">
        <span>{fmt(max)}</span><span>{fmt(max / 2)}</span><span>0</span>
      </div>
      <div className={`timer-columns-plot${dense ? ' is-dense' : ''}`}>
        {buckets.map((bucket, index) => (
          <div className="timer-column" key={bucket.id} title={`${bucket.title}: ${fmt(bucket.seconds)}`}>
            <span className="timer-column-value">{bucket.seconds && !dense ? fmt(bucket.seconds) : ''}</span>
            <span className="timer-column-bar-wrap">
              <span className="timer-column-bar" style={{ height: `${bucket.seconds ? Math.max(3, (bucket.seconds / max) * 100) : 0}%` }} />
            </span>
            <span className="timer-column-label">{dense && index % 2 ? '' : bucket.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Table order: running/in progress first, then to do, then review/rejected, then completed.
function statusGroup(row) {
  const { task } = row;
  if (task.status === 'completed') return { rank: 3, label: 'Completed', tracked: true };
  if (task.status === 'submitted') return { rank: 2, label: 'Under review', tracked: true };
  if (task.status === 'rejected') return { rank: 2, label: 'Rejected', tracked: true };
  const column = task.kanban_column || 'to_do';
  if (row.active || column === 'in_progress' || task.status === 'in_progress') {
    return { rank: 0, label: row.active ? 'Running' : 'In progress', tracked: true };
  }
  // To do / backlog tasks have no timer, so their tracked time stays empty.
  return { rank: 1, label: column === 'backlog' ? 'Backlog' : 'To do', tracked: false };
}

const STATUS_FILTERS = [
  { key: 'in_progress', label: 'In progress', rank: 0 },
  { key: 'to_do', label: 'To do', rank: 1 },
  { key: 'review', label: 'Under review', rank: 2 },
  { key: 'completed', label: 'Completed', rank: 3 },
];

// Stopwatch-style reading, e.g. 0:00, 10:00, 1:05:30.
function clock(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

function formatWhen(value) {
  const ms = Date.parse(value || '');
  if (!Number.isFinite(ms)) return '';
  return new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** One bar row that can open to show more rows under it. */
function useToggleSet() {
  const [set, setSet] = useState(() => new Set());
  const toggle = (key) => setSet((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  return [set, toggle];
}

// How much of "Time by project" shows before expanding: projects, then tasks or people inside one, then the chips under a task.
const PROJECT_LIMIT = 5;
const ITEM_LIMIT = 5;
const CHIP_LIMIT = 3;
// One colour per project, in rank order, from the theme palette (black, lime, then the pastel tints; set in index.css so
// the dark theme can swap them). "No project" and "Other" are always the neutral grey.
const PROJECT_TONES = [0, 1, 2, 3, 4, 5, 6].map((i) => `var(--tp-tone-${i})`);
const NO_PROJECT_TONE = 'var(--tp-tone-none)';
const toneOf = (project, index) => (project.id === 'none' ? NO_PROJECT_TONE : PROJECT_TONES[index % PROJECT_TONES.length]);
const share = (seconds, total) => (total ? Math.round((seconds / total) * 100) : 0);
const shareLabel = (seconds, total) => { const pct = share(seconds, total); return pct < 1 && seconds > 0 ? '<1%' : `${pct}%`; };
const initial = (label) => String(label || '?').trim().charAt(0).toUpperCase() || '?';

/** "Show 3 more tasks" / "Show fewer" under a list that is longer than its limit. */
function MoreToggle({ hidden, open, onToggle, noun }) {
  if (hidden <= 0 && !open) return null;
  return (
    <button type="button" className="tp-more" aria-expanded={open} onClick={onToggle}>
      {open ? 'Show fewer' : `Show ${hidden} more ${noun}`}
      <ChevronDown size={14} aria-hidden="true" style={{ transform: open ? 'rotate(180deg)' : 'none' }} />
    </button>
  );
}

/** Who worked on a task (or which tasks a person worked on), as small chips: the top 3, then "+2". */
function Chips({ items }) {
  const fmt = useDuration();
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, CHIP_LIMIT);
  return (
    <div className="tp-chips">
      {shown.map((item) => (
        <span className="tp-chip" key={item.id}><b>{item.label}</b>{fmt(item.seconds)}</span>
      ))}
      {items.length > CHIP_LIMIT && (
        <button type="button" className="tp-chip is-more" onClick={() => setAll((v) => !v)}>{all ? 'Fewer' : `+${items.length - CHIP_LIMIT}`}</button>
      )}
    </div>
  );
}

/** Up to 3 initials of the people on a task, then "+N". */
function Faces({ people, tone }) {
  if (!people?.length) return null;
  return (
    <span className="tp-faces" aria-hidden="true">
      {people.slice(0, 3).map((p) => <span key={p.id} className="tp-face" style={{ '--tone': tone }}>{initial(p.label)}</span>)}
      {people.length > 3 && <span className="tp-face is-more">+{people.length - 3}</span>}
    </span>
  );
}

/** Inside an open project: its top tasks (or people), each with a bar in the project's colour. */
function ProjectItems({ project, tone, showPeople }) {
  const fmt = useDuration();
  const [mode, setMode] = useState('task');
  const [all, setAll] = useState(false);
  const [openItems, toggleItem] = useToggleSet();
  const byTask = !showPeople || mode === 'task';
  const items = byTask ? project.tasks : project.people;
  const shown = all ? items : items.slice(0, ITEM_LIMIT);
  const max = Math.max(1, ...items.map((x) => x.seconds));
  return (
    <div className="tp-body">
      {showPeople && (
        <div className="timer-segmented tp-mode" role="group" aria-label={`Show ${project.name} by`}>
          {[['task', 'By task'], ['person', 'By person']].map(([key, label]) => (
            <button type="button" key={key} className={mode === key ? 'is-active' : ''} aria-pressed={mode === key} onClick={() => { setMode(key); setAll(false); }}>{label}</button>
          ))}
        </div>
      )}
      <ul className="tp-items">
        {shown.map((item) => {
          const children = byTask ? item.people : item.tasks;
          const canOpen = showPeople && children?.length > 0;
          const open = openItems.has(item.id);
          const inner = (
            <>
              <span className="tp-item-name">
                {canOpen && <ChevronDown size={13} className="tp-chev" aria-hidden="true" />}
                <span>{item.label}</span>
              </span>
              <span className="tp-item-bar"><span style={{ width: `${Math.max(3, (item.seconds / max) * 100)}%`, background: tone }} /></span>
              {byTask && showPeople ? <Faces people={item.people} tone={tone} /> : <span className="tp-item-sub">{children?.length ? `${children.length} task${children.length === 1 ? '' : 's'}` : ''}</span>}
              <span className="tp-item-time">{fmt(item.seconds)}</span>
            </>
          );
          return (
            <li key={item.id} className={`tp-item${open ? ' is-open' : ''}`}>
              {canOpen
                ? <button type="button" className="tp-item-row" aria-expanded={open} onClick={() => toggleItem(item.id)} title={`${item.label}: ${fmt(item.seconds)}`}>{inner}</button>
                : <div className="tp-item-row" title={`${item.label}: ${fmt(item.seconds)}`}>{inner}</div>}
              {open && <Chips items={children} />}
            </li>
          );
        })}
      </ul>
      <MoreToggle hidden={items.length - ITEM_LIMIT} open={all} onToggle={() => setAll((v) => !v)} noun={byTask ? 'tasks' : 'people'} />
    </div>
  );
}

/**
 * Time by project: one bar on top shows each project's share of all tracked time, then the top projects as ranked rows.
 * Opening a project shows its top tasks or people; opening a task shows who worked on it as chips (one level, no deeper).
 */
function ProjectBreakdown({ projects, showPeople }) {
  const fmt = useDuration();
  const [openProjects, toggleProject] = useToggleSet();
  const [all, setAll] = useState(false);
  const total = projects.reduce((sum, p) => sum + p.seconds, 0);
  const max = Math.max(1, ...projects.map((p) => p.seconds));
  const toned = projects.map((project, index) => ({ ...project, tone: toneOf(project, index) }));
  const shown = all ? toned : toned.slice(0, PROJECT_LIMIT);
  // The share bar: the top projects, and everything else as one grey "Other" piece.
  const segments = toned.slice(0, PROJECT_LIMIT);
  const otherSeconds = toned.slice(PROJECT_LIMIT).reduce((sum, p) => sum + p.seconds, 0);
  return (
    <div className="tp">
      <div className="tp-share">
        <div className="tp-share-bar" role="img" aria-label={`Share of ${fmt(total)}: ${segments.map((p) => `${p.name} ${shareLabel(p.seconds, total)}`).join(', ')}${otherSeconds ? `, other ${shareLabel(otherSeconds, total)}` : ''}`}>
          {segments.map((p) => <span key={p.id} style={{ flexGrow: p.seconds, background: p.tone }} title={`${p.name}: ${fmt(p.seconds)} (${shareLabel(p.seconds, total)})`} />)}
          {otherSeconds > 0 && <span style={{ flexGrow: otherSeconds, background: NO_PROJECT_TONE }} title={`Other: ${fmt(otherSeconds)}`} />}
        </div>
        <div className="tp-legend">
          <strong>{fmt(total)} <small>in total</small></strong>
          {segments.map((p) => <span key={p.id}><i style={{ background: p.tone }} />{p.name}<b>{shareLabel(p.seconds, total)}</b></span>)}
          {otherSeconds > 0 && <span><i style={{ background: NO_PROJECT_TONE }} />Other<b>{shareLabel(otherSeconds, total)}</b></span>}
        </div>
      </div>

      <ul className="tp-list">
        {shown.map((project) => {
          const open = openProjects.has(project.id);
          const sub = `${project.tasks.length} task${project.tasks.length === 1 ? '' : 's'}${showPeople ? ` · ${project.people.length} ${project.people.length === 1 ? 'person' : 'people'}` : ''}`;
          return (
            <li key={project.id} className={`tp-row${open ? ' is-open' : ''}${project.tone === PROJECT_TONES[0] ? ' is-tone-0' : ''}`} style={{ '--tone': project.tone }}>
              <button type="button" className="tp-row-head" aria-expanded={open} onClick={() => toggleProject(project.id)}>
                <span className="tp-dot" aria-hidden="true" />
                <span className="tp-name"><strong title={project.name}>{project.name}</strong><small>{sub}</small></span>
                <span className="tp-share-pct">{shareLabel(project.seconds, total)}</span>
                <span className="tp-time">{fmt(project.seconds)}</span>
                <ChevronDown size={16} className="tp-chev" aria-hidden="true" />
                <span className="tp-bar" aria-hidden="true"><span style={{ width: `${Math.max(2, (project.seconds / max) * 100)}%` }} /></span>
              </button>
              {open && <ProjectItems project={project} tone={project.tone} showPeople={showPeople} />}
            </li>
          );
        })}
      </ul>
      <MoreToggle hidden={projects.length - PROJECT_LIMIT} open={all} onToggle={() => setAll((v) => !v)} noun={projects.length - PROJECT_LIMIT === 1 ? 'project' : 'projects'} />
    </div>
  );
}

/** One line per person: how much they tracked, on how many tasks, what is running, and when they last worked. */
// Long people lists show this many before "Show all".
const VISIBLE_LIMIT = 8;
const matches = (text, query) => String(text || '').toLowerCase().includes(query);

/** Search box, filter chips (with counts) and a sort menu above a list of people. */
function ListTools({ label, query, onQuery, placeholder, filters, filter, onFilter, sorts, sort, onSort }) {
  return (
    <div className="timer-list-tools">
      <label className="timer-search">
        <Search size={15} aria-hidden="true" />
        <input type="search" value={query} onChange={(event) => onQuery(event.target.value)} placeholder={placeholder} aria-label={placeholder} />
      </label>
      <div className="timer-filter-bar" role="group" aria-label={`Filter ${label}`}>
        {filters.map((item) => (
          <button type="button" key={item.key} className={`timer-filter-btn${filter === item.key ? ' is-active' : ''}`} aria-pressed={filter === item.key} onClick={() => onFilter(item.key)}>
            {item.label}<span>{item.total}</span>
          </button>
        ))}
      </div>
      <label className="timer-person-select timer-sort">
        <span>Sort</span>
        <select value={sort} onChange={(event) => onSort(event.target.value)}>
          {sorts.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select>
      </label>
    </div>
  );
}

/** "Showing 8 of 21 · Show all 21" under a list that is longer than VISIBLE_LIMIT. */
function ShowMore({ total, expanded, onToggle, noun }) {
  if (total <= VISIBLE_LIMIT) return null;
  return (
    <div className="timer-show-more">
      <span>{expanded ? `All ${total} ${noun}` : `Showing ${VISIBLE_LIMIT} of ${total} ${noun}`}</span>
      <button type="button" className="timer-ghost-btn" aria-expanded={expanded} onClick={onToggle}>
        {expanded ? 'Show fewer' : `Show all ${total}`}
        <ChevronDown size={14} aria-hidden="true" style={{ transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
      </button>
    </div>
  );
}

const GLANCE_FILTERS = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'running', label: 'Running now', test: (row) => row.running > 0 },
  { key: 'tracked', label: 'Tracked time', test: (row) => row.seconds > 0 },
  { key: 'idle', label: 'No time yet', test: (row) => !row.seconds },
];
const GLANCE_SORTS = [
  { key: 'time', label: 'Most time', compare: (a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name) },
  { key: 'recent', label: 'Last worked', compare: (a, b) => String(b.lastWorked || '').localeCompare(String(a.lastWorked || '')) || a.name.localeCompare(b.name) },
  { key: 'name', label: 'Name', compare: (a, b) => a.name.localeCompare(b.name) },
];

/** Everyone / your team at a glance: the summary table with search, filters, sort and the first 8 rows. */
function TeamGlance({ rows, meId }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('time');
  const [expanded, setExpanded] = useState(false);
  const q = query.trim().toLowerCase();
  const searched = rows.filter((row) => !q || matches(row.name, q));
  const filters = GLANCE_FILTERS.map((item) => ({ ...item, total: searched.filter(item.test).length }));
  const test = GLANCE_FILTERS.find((item) => item.key === filter)?.test || (() => true);
  const list = searched.filter(test).sort(GLANCE_SORTS.find((item) => item.key === sort)?.compare);
  const shown = expanded ? list : list.slice(0, VISIBLE_LIMIT);
  return (
    <>
      <ListTools label="people" query={query} onQuery={setQuery} placeholder="Search people" filters={filters} filter={filter} onFilter={setFilter} sorts={GLANCE_SORTS} sort={sort} onSort={setSort} />
      {list.length ? <TeamSummary rows={shown} meId={meId} /> : <div className="timer-empty">No one matches these filters.</div>}
      <ShowMore total={list.length} expanded={expanded} onToggle={() => setExpanded((value) => !value)} noun="people" />
    </>
  );
}

const CARD_FILTERS = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'running', label: 'Running now', test: (card) => card.rows.some((row) => row.active) },
  { key: 'progress', label: 'In progress', test: (card) => card.rows.some((row) => row.group.rank === 0) },
  { key: 'review', label: 'In review', test: (card) => card.rows.some((row) => row.group.rank === 2) },
  { key: 'done', label: 'Completed', test: (card) => card.rows.some((row) => row.group.rank === 3) },
];
const cardName = (card) => String(card.person.full_name || card.person.email || '');
const cardSeconds = (card) => card.rows.reduce((sum, row) => sum + row.seconds, 0);
const CARD_SORTS = [
  { key: 'name', label: 'Name', compare: (a, b) => cardName(a).localeCompare(cardName(b)) },
  { key: 'time', label: 'Most time', compare: (a, b) => cardSeconds(b) - cardSeconds(a) || cardName(a).localeCompare(cardName(b)) },
  { key: 'tasks', label: 'Most tasks', compare: (a, b) => b.rows.length - a.rows.length || cardName(a).localeCompare(cardName(b)) },
];

/** Team task time: one card per person, with search (people and task titles), filters, sort and the first 8 cards. */
function TeamTaskCards({ cards, renderCard }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('name');
  const [expanded, setExpanded] = useState(false);
  const q = query.trim().toLowerCase();
  const searched = cards.filter((card) => !q || matches(cardName(card), q) || card.rows.some((row) => matches(row.task?.title, q)));
  const filters = CARD_FILTERS.map((item) => ({ ...item, total: searched.filter(item.test).length }));
  const test = CARD_FILTERS.find((item) => item.key === filter)?.test || (() => true);
  const list = searched.filter(test).sort(CARD_SORTS.find((item) => item.key === sort)?.compare);
  const shown = expanded ? list : list.slice(0, VISIBLE_LIMIT);
  return (
    <>
      <ListTools label="people and tasks" query={query} onQuery={setQuery} placeholder="Search people or tasks" filters={filters} filter={filter} onFilter={setFilter} sorts={CARD_SORTS} sort={sort} onSort={setSort} />
      {list.length ? <div className="timer-person-grid">{shown.map(renderCard)}</div> : <div className="timer-empty">No one matches these filters.</div>}
      <ShowMore total={list.length} expanded={expanded} onToggle={() => setExpanded((value) => !value)} noun="people" />
    </>
  );
}

function TeamSummary({ rows, meId }) {
  const fmt = useDuration();
  return (
    <div className="timer-team-table-wrap">
      <table className="timer-team-table">
        <thead>
          <tr>
            <th scope="col">Person</th>
            <th scope="col" className="is-num">Time tracked</th>
            <th scope="col" className="is-num">Tasks worked on</th>
            <th scope="col" className="is-num">Sessions</th>
            <th scope="col" className="is-num">Avg / completed task</th>
            <th scope="col">Now</th>
            <th scope="col">Last worked</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <th scope="row">
                <span className="timer-person-avatar is-small" aria-hidden="true">{row.name.trim().charAt(0).toUpperCase() || '?'}</span>
                <span>{row.name}{row.id === meId && <small> (you)</small>}</span>
              </th>
              <td className="is-num"><strong>{fmt(row.seconds)}</strong></td>
              <td className="is-num">{row.tasks}</td>
              <td className="is-num">{row.sessions}</td>
              <td className="is-num">{row.average ? fmt(row.average) : '—'}</td>
              <td>{row.running ? <span className="timer-chip is-running">Running · {row.running}</span> : <span className="timer-muted">—</span>}</td>
              <td>{row.lastWorked ? formatWhen(row.lastWorked) : <span className="timer-muted">—</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PersonCard({ person, rows, averageSeconds, defaultOpen, showPerson, expandCommand }) {
  const fmt = useDuration();
  const [open, setOpen] = useState(defaultOpen);
  React.useEffect(() => {
    if (expandCommand.version) setOpen(expandCommand.open);
  }, [expandCommand]);
  const [filter, setFilter] = useState('all');
  const [openRows, setOpenRows] = useState(() => new Set());
  const toggleRow = (id) => setOpenRows((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const name = person.full_name || person.email || 'Team member';
  const count = (rank) => rows.filter((row) => row.group.rank === rank).length;
  const totalSeconds = rows.reduce((sum, row) => sum + row.seconds, 0);
  const running = rows.some((row) => row.active);
  const panelId = `timer-person-${person.id}`;
  const active = STATUS_FILTERS.find((item) => item.key === filter);
  const visibleRows = active ? rows.filter((row) => row.group.rank === active.rank) : rows;
  const paging = usePagination(visibleRows, { resetKey: filter });
  return (
    <article className={`timer-person-card${open ? ' is-open' : ''}`}>
      <button type="button" className="timer-person-head" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((value) => !value)}>
        <span className="timer-person-avatar" aria-hidden="true">{name.trim().charAt(0).toUpperCase() || '?'}</span>
        <span className="timer-person-title">
          <strong>{showPerson ? name : 'My tasks'}</strong>
          <span className="timer-person-chips">
            <span className="timer-chip">{rows.length} task{rows.length === 1 ? '' : 's'}</span>
            {count(0) > 0 && <span className="timer-chip is-progress">{count(0)} in progress</span>}
            {count(1) > 0 && <span className="timer-chip">{count(1)} to do</span>}
            {count(2) > 0 && <span className="timer-chip is-review">{count(2)} review</span>}
            {count(3) > 0 && <span className="timer-chip is-done">{count(3)} completed</span>}
            {running && <span className="timer-chip is-running">Running</span>}
          </span>
        </span>
        <span className="timer-person-stat"><small>Total tracked</small><strong>{fmt(totalSeconds)}</strong></span>
        <span className="timer-person-stat"><small>Avg / completed</small><strong>{averageSeconds ? fmt(averageSeconds) : '—'}</strong></span>
        <ChevronDown size={18} className="timer-person-chevron" aria-hidden="true" />
      </button>
      {open && (
        <div className="timer-task-panel" id={panelId}>
          <div className="timer-filter-bar" role="group" aria-label={`Filter ${name}'s tasks by status`}>
            {[{ key: 'all', label: 'All', total: rows.length }, ...STATUS_FILTERS.map((item) => ({ ...item, total: count(item.rank) }))]
              .filter((item) => item.key === 'all' || item.total > 0)
              .map((item) => (
                <button type="button" key={item.key} className={`timer-filter-btn${filter === item.key ? ' is-active' : ''}`}
                  aria-pressed={filter === item.key} onClick={() => setFilter(item.key)}>
                  {item.label}<span>{item.total}</span>
                </button>
              ))}
          </div>
          {visibleRows.length ? (
            <ul className="timer-task-list">
              <li className="timer-task-row timer-task-head" aria-hidden="true">
                <span>Task</span><span>Status</span><span>Started</span><span>Ended</span><span className="timer-task-time">Time worked</span>
              </li>
              {paging.pageItems.map((row) => {
                const hasSegments = row.segments.length > 0;
                const expanded = openRows.has(row.id);
                const endTimer = row.segments.length ? row.segments[row.segments.length - 1].toSec : 0;
                return (
                  <li key={row.id} className="timer-task-item">
                    <div className="timer-task-row">
                      <span className="timer-task-title">
                        {hasSegments ? (
                          <button type="button" className="timer-session-toggle" aria-expanded={expanded} onClick={() => toggleRow(row.id)} title="Show start / pause history">
                            <ChevronDown size={14} className={expanded ? 'is-open' : ''} aria-hidden="true" />
                            <span>{row.task.title}</span>
                            <small>{row.segments.length} session{row.segments.length === 1 ? '' : 's'}</small>
                          </button>
                        ) : row.task.title}
                      </span>
                      <span className={`timer-status is-rank-${row.group.rank}`}>{row.group.label}</span>
                      <span className="timer-task-when" data-label="Started">
                        {row.startedAt ? <>{formatWhen(row.startedAt)}<em>timer {clock(0)}</em></> : '—'}
                      </span>
                      <span className="timer-task-when" data-label="Ended">
                        {row.active ? 'Running'
                          : row.endedAt ? <>{formatWhen(row.endedAt)}<em>timer {clock(endTimer)}</em></>
                            : (row.group.tracked && row.group.rank === 0 ? 'Ongoing' : '—')}
                      </span>
                      <span className="timer-task-time">
                        {row.group.tracked ? <><strong>{clock(row.seconds)}</strong><small>{fmt(row.seconds)}</small></> : ''}
                      </span>
                    </div>
                    {hasSegments && expanded && (
                      <ol className="timer-segments">
                        {row.segments.map((segment, index) => (
                          <li key={segment.id}>
                            <span className="timer-segment-index">{index + 1}</span>
                            <span><b>Started</b> {formatWhen(segment.start)} <em>timer {clock(segment.fromSec)}</em></span>
                            <span><b>{segment.end ? (index === row.segments.length - 1 && row.endedAt ? 'Ended' : 'Paused') : 'Running'}</b> {segment.end ? formatWhen(segment.end) : 'now'} <em>timer {clock(segment.toSec)}</em></span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : <div className="timer-empty">No tasks with this status.</div>}
          <Pagination page={paging.page} pageCount={paging.pageCount} total={paging.total} pageSize={paging.pageSize} onPage={paging.setPage} />
        </div>
      )}
    </article>
  );
}

/** With ?demo-timer in the URL the page shows 100 sample tasks and their sessions instead of the real ones. */
export default function TimerAnalytics(props) {
  const demo = useMemo(() => (isTimerDemo() ? buildTimerDemo(props.profile || {}) : null), [props.profile]);
  if (!demo) return <TimerAnalyticsView {...props} />;
  // In the demo a manager's team is everyone in the sample.
  const teamIds = props.isManager ? demo.people.map((p) => p.id).filter((id) => id !== props.profile?.id && id !== 'tm-me') : props.teamIds;
  return <TimerAnalyticsView {...props} teamIds={teamIds} tasks={demo.tasks} sessions={demo.sessions} people={demo.people} directoryProfiles={demo.people} loading={false} error="" demo />;
}

function TimerAnalyticsView({ tasks = [], sessions: allSessions = [], people = [], directoryProfiles = [], profile, isAdmin, teamIds = [], loading, error, demo = false }) {
  const [now, setNow] = useState(Date.now());
  const [period, setPeriod] = useState('all');
  const [personFilter, setPersonFilter] = useState('all');
  const [chartView, setChartView] = useState('project');
  // Admins see everyone; a manager sees themselves and the people in their teams; an employee sees only themselves.
  const seesTeam = isAdmin || teamIds.length > 0;
  const allowedIds = useMemo(() => (isAdmin ? null : new Set([profile?.id, ...teamIds].filter(Boolean))), [isAdmin, profile?.id, teamIds]);
  const [granularity, setGranularity] = useState('hour');
  const fmt = useDuration();
  const [expandCommand, setExpandCommand] = useState({ version: 0, open: false });
  React.useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  const personOptions = useMemo(() => {
    const byId = new Map(directoryProfiles.map((person) => [person.id, person]));
    people.forEach((person) => byId.set(person.id, { ...byId.get(person.id), ...person }));
    const ids = new Set([
      ...tasks.flatMap((task) => task.assignee_ids?.length ? task.assignee_ids : task.assignee_id ? [task.assignee_id] : []),
      ...allSessions.map((session) => session.user_id),
    ]);
    return [...ids].filter((id) => !allowedIds || allowedIds.has(id))
      .map((id) => ({ id, name: byId.get(id)?.full_name || byId.get(id)?.email || `Unlinked member · ${String(id).slice(0, 8)}` }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [tasks, allSessions, people, directoryProfiles, allowedIds]);

  // Sessions limited to the chosen person and clipped to the chosen period, so every
  // number below (cards, chart, per-person table) stays consistent with the filters.
  const sessions = useMemo(() => {
    const rangeStart = periodStart(period, now);
    return allSessions.flatMap((session) => {
      if (allowedIds && !allowedIds.has(session.user_id)) return [];
      if (seesTeam && personFilter !== 'all' && session.user_id !== personFilter) return [];
      if (rangeStart === null) return [session];
      const start = Date.parse(session.started_at || '');
      const end = session.ended_at ? Date.parse(session.ended_at) : now;
      if (!Number.isFinite(start) || end <= rangeStart) return [];
      return [{ ...session, started_at: new Date(Math.max(start, rangeStart)).toISOString() }];
    });
  }, [allSessions, period, personFilter, seesTeam, allowedIds, now]);

  const analytics = useMemo(() => {
    const personById = new Map(directoryProfiles.map((person) => [person.id, person]));
    people.forEach((person) => personById.set(person.id, { ...personById.get(person.id), ...person }));
    const totals = new Map();
    const totalByPersonTask = new Map();
    const totalByPerson = new Map();
    const activePersonTaskKeys = new Set();
    let totalSeconds = 0;
    let activeCount = 0;
    for (const session of sessions) {
      const seconds = elapsedSecondsForSession(session, now);
      totalSeconds += seconds;
      if (!session.ended_at) activeCount += 1;
      totals.set(session.task_id, (totals.get(session.task_id) || 0) + seconds);
      const key = `${session.task_id}:${session.user_id}`;
      totalByPersonTask.set(key, (totalByPersonTask.get(key) || 0) + seconds);
      totalByPerson.set(session.user_id, (totalByPerson.get(session.user_id) || 0) + seconds);
      if (!session.ended_at) activePersonTaskKeys.add(key);
    }
    const taskRows = tasks.map((task) => ({ ...task, seconds: totals.get(task.id) || 0 }))
      .sort((a, b) => b.seconds - a.seconds || String(a.title).localeCompare(String(b.title)));
    const personTaskRows = [];
    let personIds = seesTeam ? personOptions.map((option) => option.id) : profile?.id ? [profile.id] : [];
    if (seesTeam && personFilter !== 'all') personIds = personIds.filter((id) => id === personFilter);
    for (const personId of personIds) {
      const assigned = tasks.filter((task) =>
        (task.assignee_ids?.length ? task.assignee_ids : task.assignee_id ? [task.assignee_id] : []).includes(personId)
        || totalByPersonTask.has(`${task.id}:${personId}`),
      );
      const completed = assigned.filter((task) =>
        task.status === 'completed' && (totalByPersonTask.get(`${task.id}:${personId}`) || 0) > 0,
      );
      const completedSeconds = completed.reduce((sum, task) => sum + (totalByPersonTask.get(`${task.id}:${personId}`) || 0), 0);
      for (const task of assigned) {
        const seconds = totalByPersonTask.get(`${task.id}:${personId}`) || 0;
        const active = activePersonTaskKeys.has(`${task.id}:${personId}`);
        // Inside a week/month view only list work that actually happened in it.
        if (period !== 'all' && !seconds && !active) continue;
        personTaskRows.push({
          id: `${personId}:${task.id}`,
          task,
          person: personById.get(personId) || (personId === profile?.id ? profile : { id: personId, full_name: `Unlinked member · ${String(personId).slice(0, 8)}` }),
          seconds,
          active,
        });
      }
      personById.set(personId, {
        ...(personById.get(personId) || {}), id: personId,
        averageSeconds: completed.length ? Math.floor(completedSeconds / completed.length) : null,
      });
    }
    personTaskRows.forEach((row) => { row.group = statusGroup(row); });
    personTaskRows.sort((a, b) => a.group.rank - b.group.rank
      || String(a.person.full_name || a.person.email || '').localeCompare(String(b.person.full_name || b.person.email || ''))
      || String(a.task.title).localeCompare(String(b.task.title)));
    const firstStart = new Map();
    const lastEnd = new Map();
    for (const session of allSessions) {
      const key = `${session.task_id}:${session.user_id}`;
      const start = Date.parse(session.started_at || '');
      if (Number.isFinite(start) && (!firstStart.has(key) || start < firstStart.get(key))) firstStart.set(key, start);
      const end = session.ended_at ? Date.parse(session.ended_at) : NaN;
      if (Number.isFinite(end) && (!lastEnd.has(key) || end > lastEnd.get(key))) lastEnd.set(key, end);
    }
    const segmentsByKey = new Map();
    [...allSessions].sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at)).forEach((session) => {
      const key = `${session.task_id}:${session.user_id}`;
      const list = segmentsByKey.get(key) || [];
      const fromSec = list.length ? list[list.length - 1].toSec : 0;
      list.push({
        id: session.id,
        start: session.started_at,
        end: session.ended_at,
        fromSec,
        toSec: fromSec + elapsedSecondsForSession(session, now),
      });
      segmentsByKey.set(key, list);
    });
    personTaskRows.forEach((row) => {
      const key = `${row.task.id}:${row.person.id}`;
      row.segments = segmentsByKey.get(key) || [];
      row.startedAt = firstStart.has(key) ? new Date(firstStart.get(key)).toISOString() : null;
      const finished = row.task.status === 'completed' || row.task.status === 'submitted';
      row.endedAt = finished
        ? (row.task.work_ended_at || (lastEnd.has(key) ? new Date(lastEnd.get(key)).toISOString() : null))
        : null;
    });
    const byPerson = new Map();
    personTaskRows.forEach((row) => {
      if (!byPerson.has(row.person.id)) byPerson.set(row.person.id, []);
      byPerson.get(row.person.id).push(row);
    });
    const peopleCards = [...byPerson.entries()].map(([id, rows]) => ({
      person: rows[0].person, rows, averageSeconds: personById.get(id)?.averageSeconds ?? null,
    })).sort((a, b) => String(a.person.full_name || a.person.email || '').localeCompare(String(b.person.full_name || b.person.email || '')));
    const personBars = personOptions
      .map((option) => ({ id: option.id, label: option.name, seconds: totalByPerson.get(option.id) || 0 }))
      .filter((row) => row.seconds > 0)
      .sort((a, b) => b.seconds - a.seconds);
    // Time by project, with each project's split by task and by person (and each task by person, each person by task).
    const nameOf = (id) => personById.get(id)?.full_name || personById.get(id)?.email || (id === profile?.id ? 'You' : `Unlinked member · ${String(id).slice(0, 8)}`);
    const taskById = new Map(tasks.map((task) => [task.id, task]));
    const projectMap = new Map();
    totalByPersonTask.forEach((seconds, key) => {
      if (!seconds) return;
      const [taskId, personId] = key.split(':');
      const task = taskById.get(taskId);
      if (!task) return;
      const pid = task.project_id || 'none';
      if (!projectMap.has(pid)) projectMap.set(pid, { id: pid, name: task.project_name || (task.project_id ? 'Unnamed project' : 'No project'), seconds: 0, tasks: new Map(), people: new Map() });
      const project = projectMap.get(pid);
      project.seconds += seconds;
      if (!project.tasks.has(taskId)) project.tasks.set(taskId, { id: taskId, label: task.title, seconds: 0, people: [] });
      const t = project.tasks.get(taskId);
      t.seconds += seconds;
      t.people.push({ id: personId, label: nameOf(personId), seconds });
      if (!project.people.has(personId)) project.people.set(personId, { id: personId, label: nameOf(personId), seconds: 0, tasks: [] });
      const p = project.people.get(personId);
      p.seconds += seconds;
      p.tasks.push({ id: taskId, label: task.title, seconds });
    });
    const bySeconds = (a, b) => b.seconds - a.seconds || String(a.label || a.name).localeCompare(String(b.label || b.name));
    const projectRows = [...projectMap.values()].map((project) => ({
      ...project,
      tasks: [...project.tasks.values()].map((t) => ({ ...t, people: t.people.sort(bySeconds) })).sort(bySeconds),
      people: [...project.people.values()].map((p) => ({ ...p, tasks: p.tasks.sort(bySeconds) })).sort(bySeconds),
    })).sort((a, b) => (a.id === 'none') - (b.id === 'none') || bySeconds(a, b)); // "No project" last

    // The team table: one row per person in view.
    const lastWorked = new Map();
    const sessionCount = new Map();
    const runningCount = new Map();
    const tasksWorked = new Map();
    for (const session of sessions) {
      const uid = session.user_id;
      sessionCount.set(uid, (sessionCount.get(uid) || 0) + 1);
      if (!session.ended_at) runningCount.set(uid, (runningCount.get(uid) || 0) + 1);
      const at = session.ended_at ? Date.parse(session.ended_at) : now;
      if (Number.isFinite(at) && at > (lastWorked.get(uid) || 0)) lastWorked.set(uid, at);
      if (!tasksWorked.has(uid)) tasksWorked.set(uid, new Set());
      tasksWorked.get(uid).add(session.task_id);
    }
    const teamRows = personIds.map((id) => ({
      id,
      name: nameOf(id),
      seconds: totalByPerson.get(id) || 0,
      tasks: tasksWorked.get(id)?.size || 0,
      sessions: sessionCount.get(id) || 0,
      running: runningCount.get(id) || 0,
      average: personById.get(id)?.averageSeconds ?? null,
      lastWorked: lastWorked.has(id) ? new Date(Math.min(lastWorked.get(id), now)).toISOString() : null,
    })).sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
    return { totalSeconds, activeCount, taskRows, peopleCards, personBars, projectRows, teamRows };
  }, [tasks, sessions, allSessions, people, directoryProfiles, profile, seesTeam, now, period, personFilter, personOptions]);

  const topTaskRows = analytics.taskRows.filter((task) => task.seconds > 0);
  const buckets = useMemo(
    () => (granularity === 'hour' ? hourBuckets(sessions, now) : timeBuckets(sessions, period, now)),
    [sessions, period, now, granularity],
  );
  const views = CHART_VIEWS.filter((view) => !view.teamOnly || (seesTeam && personFilter === 'all'));
  const activeView = views.some((view) => view.key === chartView) ? chartView : 'project';
  const periodLabel = PERIODS.find((item) => item.key === period)?.label || '';
  const selectedPerson = personFilter !== 'all' ? personOptions.find((option) => option.id === personFilter) : null;
  const chartTitle = activeView === 'project' ? 'Time by project' : activeView === 'time' ? (granularity === 'hour' ? 'Time by hour of day' : period === 'all' ? 'Time per week' : 'Time per day') : 'Time by person';
  const renderPersonCard = (card) => (
    <PersonCard key={card.person.id} person={card.person} rows={card.rows} averageSeconds={card.averageSeconds} showPerson={seesTeam} defaultOpen={!seesTeam || personFilter !== 'all'} expandCommand={expandCommand} />
  );
  const chartHasData = activeView === 'project' ? analytics.projectRows.length > 0 : activeView === 'person' ? analytics.personBars.length > 0 : buckets.some((bucket) => bucket.seconds > 0);

  return (
    <section className="timer-analytics" aria-label="Task timer analytics">
      {error && <div className="timer-error" role="alert">{error}</div>}
      {demo && <div className="timer-demo" role="note">Showing {tasks.length} sample tasks and {allSessions.length} timer sessions. Nothing here is saved.</div>}

      <div className="timer-toolbar">
        <div className="timer-segmented" role="group" aria-label="Time period">
          {PERIODS.map((item) => (
            <button type="button" key={item.key} className={period === item.key ? 'is-active' : ''} aria-pressed={period === item.key} onClick={() => setPeriod(item.key)}>{item.label}</button>
          ))}
        </div>
        <div className="timer-toolbar-group">
        <div className="timer-segmented" role="group" aria-label="Group time data by">
          <button type="button" className={granularity === 'day' ? 'is-active' : ''} aria-pressed={granularity === 'day'} onClick={() => setGranularity('day')}>Days</button>
          <button type="button" className={granularity === 'hour' ? 'is-active' : ''} aria-pressed={granularity === 'hour'} onClick={() => setGranularity('hour')}>Hours</button>
        </div>
        {seesTeam && (
          <label className="timer-person-select">
            <span>Person</span>
            <select value={personFilter} onChange={(event) => setPersonFilter(event.target.value)}>
              <option value="all">{isAdmin ? 'Everyone' : 'My team'}</option>
              {personOptions.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select>
          </label>
        )}
        </div>
      </div>

      <div className="timer-summary-grid">
        <div className="timer-summary-card"><Clock3 size={18} /><span>Total tracked</span><strong>{fmt(analytics.totalSeconds)}</strong></div>
        <div className="timer-summary-card"><Activity size={18} /><span>Running now</span><strong>{analytics.activeCount}</strong></div>
        <div className="timer-summary-card"><ListChecks size={18} /><span>Tasks tracked</span><strong>{topTaskRows.length}</strong></div>
        {seesTeam && <div className="timer-summary-card"><Users size={18} /><span>People tracked</span><strong>{new Set(sessions.map((session) => session.user_id)).size}</strong></div>}
      </div>

      <section className="timer-panel">
        <div className="timer-panel-heading">
          <div>
            <h2>{chartTitle}</h2>
            <p>{periodLabel}{selectedPerson ? ` · ${selectedPerson.name}` : isAdmin ? ' · everyone' : seesTeam ? ' · you and your team' : ''}{activeView === 'project' ? ' · open a project to see it by task or by person' : ''}</p>
          </div>
          <div className="timer-segmented" role="group" aria-label="Chart view">
            {views.map((view) => (
              <button type="button" key={view.key} className={activeView === view.key ? 'is-active' : ''} aria-pressed={activeView === view.key} onClick={() => setChartView(view.key)}>{view.label}</button>
            ))}
          </div>
        </div>
        {!chartHasData ? <div className="timer-empty">No tracked time for these filters.</div>
          : activeView === 'project' ? <ProjectBreakdown key={`pr-${period}-${personFilter}`} projects={analytics.projectRows} showPeople={seesTeam} />
          : activeView === 'person' ? <HorizontalBars key={`p-${period}`} rows={analytics.personBars} />
          : <ColumnChart buckets={buckets} />}
      </section>

      {seesTeam && analytics.teamRows.length > 0 && (
        <section className="timer-panel">
          <div className="timer-panel-heading"><div><h2>{isAdmin ? 'Everyone at a glance' : 'Your team at a glance'}</h2><p>Time each person tracked, on how many tasks and sessions, and when they last worked. Filtered to: {periodLabel.toLowerCase()}.</p></div></div>
          <TeamGlance rows={analytics.teamRows} meId={profile?.id} />
        </section>
      )}

      <section className="timer-panel">
        <div className="timer-panel-heading"><div><h2>{isAdmin ? 'People and task time' : seesTeam ? 'Team task time' : 'My task time'}</h2><p>{seesTeam ? 'Each person and task has its own timer total; open a person for every task, with start, pause and end times. Average completion uses approved tasks.' : 'Your recorded time is listed separately for each assigned task.'} Filtered to: {periodLabel.toLowerCase()}.</p></div>
          <div className="timer-panel-actions">
            <button type="button" className="timer-ghost-btn" onClick={() => setExpandCommand((c) => ({ version: c.version + 1, open: true }))}>Expand all</button>
            <button type="button" className="timer-ghost-btn" onClick={() => setExpandCommand((c) => ({ version: c.version + 1, open: false }))}>Collapse all</button>
          </div>
        </div>
        {loading ? <div className="timer-empty">Loading timer data…</div> : !analytics.peopleCards.length ? <div className="timer-empty">No assigned tasks to show.</div>
          : seesTeam && analytics.peopleCards.length > 1 ? (
            <TeamTaskCards key={`cards-${period}-${personFilter}`} cards={analytics.peopleCards} renderCard={renderPersonCard} />
          ) : <div className="timer-person-grid">{analytics.peopleCards.map(renderPersonCard)}</div>}
      </section>
    </section>
  );
}
