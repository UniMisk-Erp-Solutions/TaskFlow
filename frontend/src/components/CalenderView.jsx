import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';
import GoogleConnectCard from './GoogleConnectCard';
import StatusBadge, { PriorityBadge } from './StatusBadge';
import { localYmd } from '../lib/localDate';

// Local-time day key (a UTC key would shift every date by one day in time zones ahead of UTC).
const ymd = localYmd;
const VIEWS = [
  { id: 'month', label: 'Month' },
  { id: 'week', label: 'Week' },
  { id: 'day', label: 'Day' },
];
const HOUR_HEIGHT = 56; // px per hour in the week time grid
const DAY_HOUR_HEIGHT = 80; // taller hours in the day view, room for a meeting's notes
const MEETING_TONES = ['lavender', 'sky', 'mint'];

function monthGrid(baseDate) {
  const year = baseDate.getFullYear();
  const month = baseDate.getMonth();

  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);

  const start = new Date(first);
  start.setDate(first.getDate() - first.getDay());

  const end = new Date(last);
  end.setDate(last.getDate() + (6 - last.getDay()));

  const days = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    days.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

function weekDays(baseDate) {
  const start = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() - baseDate.getDay());
  return Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

function addDays(date, n) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

function prettyMonth(date) {
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function eventDate(item) {
  return item.meeting_date || item.due_date || null;
}

function formatMeetingTime(timeValue) {
  if (!timeValue) return '';
  const [h, m] = timeValue.split(':');
  const date = new Date();
  date.setHours(Number(h || 0), Number(m || 0), 0, 0);
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function hourLabel(hour) {
  const d = new Date();
  d.setHours(hour, 0, 0, 0);
  return d.toLocaleTimeString('en-US', { hour: 'numeric' }).toLowerCase();
}

/** Minutes after midnight for a "HH:MM" value, or null. */
function minutesOf(timeValue) {
  if (!timeValue) return null;
  const [h, m] = String(timeValue).split(':').map(Number);
  if (!Number.isFinite(h)) return null;
  return h * 60 + (Number.isFinite(m) ? m : 0);
}

function toneFor(id) {
  let hash = 0;
  for (const ch of String(id)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return MEETING_TONES[hash % MEETING_TONES.length];
}

function timezoneLabel() {
  const offset = -new Date().getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const h = Math.floor(Math.abs(offset) / 60);
  const m = Math.abs(offset) % 60;
  return `GMT${sign}${h}${m ? `:${String(m).padStart(2, '0')}` : ''}`;
}

/**
 * Side-by-side lanes for meetings (each shown as one hour) whose blocks overlap:
 * returns { [id]: { lane, lanes } }, where lanes is the width share of its overlap cluster.
 */
function layoutOverlaps(items) {
  const result = {};
  let cluster = [];
  let laneEnds = [];
  let clusterEnd = -1;
  const flush = () => {
    for (const id of cluster) result[id].lanes = laneEnds.length;
    cluster = [];
    laneEnds = [];
  };
  for (const e of items) {
    const start = minutesOf(e.meeting_time);
    const end = start + 60;
    if (start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start);
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(end); } else laneEnds[lane] = end;
    result[e.id] = { lane, lanes: 1 };
    cluster.push(e.id);
    clusterEnd = Math.max(clusterEnd, end);
  }
  flush();
  return result;
}

/** Week or day view: day pills, an all-day row (tasks, untimed meetings) and an hourly grid of meetings. */
function TimeGridView({ days, byDay, today, onSelectEvent, onOpenDay, detailed = false }) {
  const timed = (date) => (byDay[date] || []).filter((e) => e.type === 'meeting' && minutesOf(e.meeting_time) !== null);
  const untimed = (date) => (byDay[date] || []).filter((e) => !(e.type === 'meeting' && minutesOf(e.meeting_time) !== null));

  // Show 8 am – 6 pm, widened to fit any meeting in range.
  let startHour = 8;
  let endHour = 18;
  for (const day of days) {
    for (const e of timed(ymd(day))) {
      const mins = minutesOf(e.meeting_time);
      startHour = Math.min(startHour, Math.floor(mins / 60));
      endHour = Math.max(endHour, Math.min(24, Math.ceil(mins / 60) + 1));
    }
  }
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const columns = `56px repeat(${days.length}, minmax(0, 1fr))`;
  const hourHeight = detailed ? DAY_HOUR_HEIGHT : HOUR_HEIGHT;

  return (
    <div className={`tf-tg${detailed ? ' is-day' : ''}`}>
      <div className="tf-tg-days" style={{ gridTemplateColumns: columns }}>
        <div className="tf-tg-tz"><span>{timezoneLabel()}</span></div>
        {days.map((day) => {
          const date = ymd(day);
          return (
            <button
              key={date}
              type="button"
              className={`tf-tg-daypill${date === today ? ' is-today' : ''}`}
              onClick={() => onOpenDay(day)}
              title={detailed ? undefined : 'Open this day'}
              disabled={detailed}
            >
              <span className="tf-tg-dow">{day.toLocaleDateString('en-US', { weekday: detailed ? 'long' : 'short' }).toLowerCase()}</span>
              <span className="tf-tg-num">{day.getDate()}</span>
            </button>
          );
        })}
      </div>

      <div className="calendar-grid-scroll tf-tg-body">
        {/* Tasks have a date but no time: a row of note cards above the hours. */}
        <div className="tf-tg-allday" style={{ gridTemplateColumns: columns }}>
            <div className="tf-tg-label">Tasks</div>
            {days.map((day) => {
              const date = ymd(day);
              return (
                <div key={date} className="tf-tg-allday-cell">
                  {detailed && untimed(date).length === 0 && <div className="tf-tg-empty">No tasks due this day.</div>}
                  {untimed(date).map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      className={`tf-tg-task ${e.type === 'task' ? `is-task priority-${e.priority || 'medium'}` : 'is-meeting'}`}
                      disabled={!onSelectEvent}
                      onClick={() => onSelectEvent?.(e.payload)}
                      title={e.name}
                    >
                      <span className="tf-tg-task-name">{e.name}</span>
                      {e.description && <span className="tf-tg-task-notes">{e.description}</span>}
                      <span className="tf-tg-task-foot">
                        {e.type === 'task' ? <PriorityBadge priority={e.priority || 'medium'} /> : <span className="tf-tg-task-kind">Meeting</span>}
                        {detailed && e.type === 'task' && e.status && <StatusBadge status={e.status} />}
                      </span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>

        <div className="tf-tg-grid" style={{ gridTemplateColumns: columns }}>
          <div className="tf-tg-hours">
            {hours.map((h) => (
              <div key={h} className="tf-tg-hour" style={{ height: hourHeight }}>{hourLabel(h)}</div>
            ))}
          </div>
          {days.map((day) => {
            const date = ymd(day);
            const items = timed(date).sort((a, b) => minutesOf(a.meeting_time) - minutesOf(b.meeting_time));
            const layout = layoutOverlaps(items);
            return (
              <div key={date} className={`tf-tg-col${date === today ? ' is-today' : ''}`} style={{ height: hours.length * hourHeight }}>
                {hours.map((h) => <div key={h} className="tf-tg-slot" style={{ height: hourHeight }} />)}
                {items.map((e) => {
                  const mins = minutesOf(e.meeting_time);
                  const { lane, lanes } = layout[e.id];
                  const end = mins + 60;
                  const endLabel = `${String(Math.floor(end / 60) % 24).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
                  return (
                    <button
                      key={e.id}
                      type="button"
                      className={`tf-tg-event tone-${toneFor(e.id)}`}
                      disabled={!onSelectEvent}
                      onClick={() => onSelectEvent?.(e.payload)}
                      style={{
                        top: ((mins - startHour * 60) / 60) * hourHeight + 2,
                        height: hourHeight - 4,
                        left: `calc(${(100 / lanes) * lane}% + 3px)`,
                        width: `calc(${100 / lanes}% - 6px)`,
                      }}
                      title={`${formatMeetingTime(e.meeting_time)} • ${e.name}`}
                    >
                      <span className="tf-tg-event-name">{e.name}</span>
                      <span className="tf-tg-event-time">{formatMeetingTime(e.meeting_time)} – {formatMeetingTime(endLabel)}</span>
                      {detailed && e.description && <span className="tf-tg-event-notes">{e.description}</span>}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function CalenderView({
  tasks = [],
  meetings = [],
  filters,
  onFiltersChange,
  assignees = [],
  includeEmployeeFilter = false,
  onSelectEvent = undefined,
}) {
  const [view, setView] = useState('month');
  const [cursor, setCursor] = useState(() => new Date());
  const today = ymd(new Date());

  const taskEvents = tasks.map((t) => ({
    id: `task-${t.id}`,
    name: t.title,
    date: eventDate(t),
    type: 'task',
    priority: t.priority,
    status: t.status,
    description: t.description || '',
    assignee_id: (t.assignee_ids && t.assignee_ids[0]) || t.assignee_id || '',
    payload: { kind: 'task', row: t },
  }));

  const meetingEvents = meetings.map((m) => ({
    id: `meeting-${m.id}`,
    name: m.title,
    date: eventDate(m),
    type: 'meeting',
    assignee_id: (m.assignee_ids && m.assignee_ids[0]) || m.assignee_id || '',
    meeting_time: m.meeting_time || '',
    description: m.description || '',
    payload: { kind: 'meeting', row: m },
  }));

  const searched = useMemo(() => {
    return [...taskEvents, ...meetingEvents]
      .filter((e) => !!e.date)
      .map((e) => ({ ...e, date: String(e.date).slice(0, 10) }))
      .filter((e) => {
        const q = (filters.search || '').toLowerCase();
        if (q && !e.name.toLowerCase().includes(q)) return false;
        if (filters.assignee_id && e.assignee_id !== filters.assignee_id) return false;
        return true;
      });
  }, [tasks, meetings, filters.search, filters.assignee_id]);
  const events = useMemo(() => (filters.type ? searched.filter((e) => e.type === filters.type) : searched), [searched, filters.type]);

  const byDay = useMemo(() => {
    const map = {};
    for (const e of events) {
      if (!map[e.date]) map[e.date] = [];
      map[e.date].push(e);
    }
    return map;
  }, [events]);

  const days = monthGrid(cursor);

  const taskCount = searched.filter((e) => e.type === 'task').length;
  const meetingCount = searched.filter((e) => e.type === 'meeting').length;
  // Clicking Tasks or Meetings shows only that kind; clicking it again shows both.
  const toggleType = (type) => onFiltersChange({ ...filters, type: filters.type === type ? '' : type });

  const step = (dir) => {
    if (view === 'month') setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1));
    else setCursor(addDays(cursor, view === 'week' ? 7 * dir : dir));
  };
  const openDay = (day) => { setCursor(day); setView('day'); };

  return (
    <div className="calendar-view" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="calendar-month" style={{ border: '1px solid var(--tf-border)', borderRadius: 18, background: 'var(--tf-panel)', overflow: 'hidden' }}>
        <div className="calendar-month-toolbar" style={{ padding: '12px 16px', borderBottom: '1px solid var(--tf-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div className="tf-cal-nav" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Previous" onClick={() => step(-1)}>
              <ChevronLeft size={14} />
            </button>
            <div className="tf-cal-title" style={{ fontSize: 14, fontWeight: 600, color: 'var(--tf-text)' }}>{prettyMonth(cursor)}</div>
            <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Next" onClick={() => step(1)}>
              <ChevronRight size={14} />
            </button>
          </div>

          <div className="tf-cal-views" role="tablist" aria-label="Calendar view">
            {VIEWS.map((v) => (
              <button key={v.id} type="button" role="tab" aria-selected={view === v.id} className={view === v.id ? 'is-active' : ''} onClick={() => setView(v.id)}>
                {v.label}
              </button>
            ))}
          </div>

          <div className="tf-cal-filters">
            <input
              className="input"
              placeholder="Search tasks and meetings"
              value={filters.search}
              onChange={(e) => onFiltersChange({ ...filters, search: e.target.value })}
            />
            {includeEmployeeFilter && (
              <select className="select" value={filters.assignee_id || ''} onChange={(e) => onFiltersChange({ ...filters, assignee_id: e.target.value })}>
                <option value="">All team members</option>
                {assignees.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.full_name || a.email}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="tf-cal-legend" style={{ padding: '10px 16px', borderBottom: '1px solid var(--tf-border)', display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className={`tf-cal-type${filters.type === 'task' ? ' is-active' : ''}`} aria-pressed={filters.type === 'task'} onClick={() => toggleType('task')} title={filters.type === 'task' ? 'Show tasks and meetings' : 'Show only tasks'}>
            <span className="tf-cal-type-dot is-task" />
            Tasks ({taskCount})
          </button>
          <button type="button" className={`tf-cal-type${filters.type === 'meeting' ? ' is-active' : ''}`} aria-pressed={filters.type === 'meeting'} onClick={() => toggleType('meeting')} title={filters.type === 'meeting' ? 'Show tasks and meetings' : 'Show only meetings'}>
            <span className="tf-cal-type-dot is-meeting" />
            Meetings ({meetingCount})
          </button>
          {view === 'month' && <span className="tf-cal-hint">Click a date to see the whole day.</span>}
        </div>

        {view === 'week' && <TimeGridView days={weekDays(cursor)} byDay={byDay} today={today} onSelectEvent={onSelectEvent} onOpenDay={openDay} />}
        {view === 'day' && <TimeGridView days={[cursor]} byDay={byDay} today={today} onSelectEvent={onSelectEvent} onOpenDay={openDay} detailed />}

        {view === 'month' && (
        <div className="calendar-grid-scroll">
        <div className="calendar-weekdays" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', borderBottom: '1px solid var(--tf-border)' }}>
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <div key={d} style={{ padding: '8px 10px', fontSize: 11, color: 'var(--tf-muted)', textTransform: 'uppercase', letterSpacing: '0.3px', textAlign: 'center' }}>
              {d}
            </div>
          ))}
        </div>

        <div className="calendar-days" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
          {days.map((day) => {
            const date = ymd(day);
            const dayEvents = byDay[date] || [];
            const inMonth = day.getMonth() === cursor.getMonth();
            const isToday = date === today;

            return (
              <div key={date} className={`tf-cal-day${isToday ? ' is-today' : ''}${inMonth ? '' : ' is-out'}`} style={{ minHeight: 110, borderRight: '1px solid var(--color-divider-soft)', borderBottom: '1px solid var(--color-divider-soft)', padding: 8, background: inMonth ? 'var(--tf-panel)' : 'var(--tf-pearl)' }}>
                <div className="tf-cal-daytop">
                  <button
                    type="button"
                    className="tf-cal-daynum"
                    onClick={() => openDay(day)}
                    aria-label={`Open ${day.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}`}
                    style={{ fontSize: 12, color: isToday ? 'var(--tf-text)' : 'var(--tf-muted)', fontWeight: isToday ? 600 : 400 }}
                  >
                    {day.getDate()}
                  </button>
                  <button type="button" className="tf-cal-expand" onClick={() => openDay(day)} aria-label="Open this day" title="Open this day">
                    <Maximize2 size={12} aria-hidden="true" />
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {dayEvents.slice(0, 3).map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      title={e.type === 'meeting' && e.meeting_time ? `${formatMeetingTime(e.meeting_time)} • ${e.name}` : e.name}
                      disabled={!onSelectEvent}
                      onClick={() => onSelectEvent?.(e.payload)}
                      className={`tf-cal-chip ${e.type === 'task' ? 'is-task' : 'is-meeting'}`}
                      style={{
                        fontFamily: 'inherit',
                        border: 'none',
                        cursor: onSelectEvent ? 'pointer' : 'default',
                        textAlign: 'left',
                        width: '100%',
                        fontSize: 11,
                        borderRadius: 5,
                        padding: '3px 6px',
                        background: e.type === 'task' ? 'rgba(59,130,246,0.2)' : 'rgba(34,197,94,0.2)',
                        color: e.type === 'task' ? 'var(--color-primary-on-dark)' : 'var(--status-success)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        opacity: onSelectEvent ? 1 : 0.92,
                      }}
                    >
                      {e.type === 'meeting' && e.meeting_time ? `${formatMeetingTime(e.meeting_time)} ${e.name}` : e.name}
                    </button>
                  ))}
                  {dayEvents.length > 3 && (
                    <button type="button" className="tf-cal-more" onClick={() => openDay(day)}>+{dayEvents.length - 3} more</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        </div>
        )}
      </div>
      <div
        className="calendar-google-sync"
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          gap: 12, flexWrap: 'wrap',
          padding: '10px 14px',
          border: '1px solid var(--tf-border)',
          borderRadius: 14,
          background: 'var(--tf-panel)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--tf-text)', letterSpacing: '-0.005em' }}>
            Sync with Google Calendar
          </span>
          <span style={{ fontSize: 12, color: 'var(--tf-muted)' }}>
            Connect your Gmail to auto-push new meetings to your Google calendar.
          </span>
        </div>
        <GoogleConnectCard variant="inline" />
      </div>
    </div>
  );
}
