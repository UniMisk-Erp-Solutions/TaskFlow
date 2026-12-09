import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import GoogleConnectCard from './GoogleConnectCard';
import { localYmd } from '../lib/localDate';

// Local-time day key (a UTC key would shift every date by one day in time zones ahead of UTC).
const ymd = localYmd;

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

export default function CalenderView({
  tasks = [],
  meetings = [],
  filters,
  onFiltersChange,
  assignees = [],
  includeEmployeeFilter = false,
  onSelectEvent = undefined,
}) {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const today = ymd(new Date());

  const taskEvents = tasks.map((t) => ({
    id: `task-${t.id}`,
    name: t.title,
    date: eventDate(t),
    type: 'task',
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
    payload: { kind: 'meeting', row: m },
  }));

  const events = useMemo(() => {
    return [...taskEvents, ...meetingEvents]
      .filter((e) => !!e.date)
      .filter((e) => {
        const q = (filters.search || '').toLowerCase();
        if (q && !e.name.toLowerCase().includes(q)) return false;
        if (filters.type && e.type !== filters.type) return false;
        if (filters.assignee_id && e.assignee_id !== filters.assignee_id) return false;
        return true;
      });
  }, [tasks, meetings, filters.search, filters.type, filters.assignee_id]);

  const byDay = useMemo(() => {
    const map = {};
    for (const e of events) {
      if (!map[e.date]) map[e.date] = [];
      map[e.date].push(e);
    }
    return map;
  }, [events]);

  const days = monthGrid(currentMonth);

  const monthTaskCount = events.filter((e) => e.type === 'task').length;
  const monthMeetingCount = events.filter((e) => e.type === 'meeting').length;

  return (
    <div className="calendar-view" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="calendar-month cal-card">
        <div className="calendar-month-toolbar cal-toolbar">
          <div className="cal-nav">
            <button className="btn btn-ghost btn-sm btn-icon cal-nav-btn" aria-label="Previous month" onClick={() => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1))}>
              <ChevronLeft size={14} />
            </button>
            <div className="cal-month-title">{prettyMonth(currentMonth)}</div>
            <button className="btn btn-ghost btn-sm btn-icon cal-nav-btn" aria-label="Next month" onClick={() => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1))}>
              <ChevronRight size={14} />
            </button>
          </div>

          <div className="tf-cal-filters">
            <input
              className="input"
              placeholder="Search tasks and meetings"
              value={filters.search}
              onChange={(e) => onFiltersChange({ ...filters, search: e.target.value })}
            />
            <select className="select" value={filters.type || ''} onChange={(e) => onFiltersChange({ ...filters, type: e.target.value })}>
              <option value="">All Types</option>
              <option value="task">Tasks</option>
              <option value="meeting">Meetings</option>
            </select>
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

        <div className="cal-legend">
          <span className="cal-legend-item">
            <span className="cal-dot is-task" />
            Tasks ({monthTaskCount})
          </span>
          <span className="cal-legend-item">
            <span className="cal-dot is-meeting" />
            Meetings ({monthMeetingCount})
          </span>
        </div>

        <div className="calendar-grid-scroll">
        <div className="calendar-weekdays cal-weekdays">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <div key={d} className="cal-weekday">
              {d}
            </div>
          ))}
        </div>

        <div className="calendar-days cal-days">
          {days.map((day) => {
            const date = ymd(day);
            const dayEvents = byDay[date] || [];
            const inMonth = day.getMonth() === currentMonth.getMonth();
            const isToday = date === today;

            return (
              <div key={date} className={`cal-day${inMonth ? '' : ' is-outside'}${isToday ? ' is-today' : ''}`}>
                <div className="cal-day-number"><span>{day.getDate()}</span></div>
                <div className="cal-events">
                  {dayEvents.slice(0, 3).map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      title={e.type === 'meeting' && e.meeting_time ? `${formatMeetingTime(e.meeting_time)} • ${e.name}` : e.name}
                      disabled={!onSelectEvent}
                      onClick={() => onSelectEvent?.(e.payload)}
                      className={`cal-event ${e.type === 'task' ? 'is-task' : 'is-meeting'}`}
                    >
                      <span className="cal-event-dot" />
                      <span className="cal-event-text">
                        <span className="cal-event-name">{e.name}</span>
                        {e.type === 'meeting' && e.meeting_time && <span className="cal-event-time">{formatMeetingTime(e.meeting_time)}</span>}
                      </span>
                    </button>
                  ))}
                  {dayEvents.length > 3 && (
                    <span className="cal-more">+{dayEvents.length - 3} more</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        </div>
      </div>
      <div
        className="calendar-google-sync"
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          gap: 12, flexWrap: 'wrap',
          padding: '14px 18px',
          border: '1px solid var(--tf-border)',
          borderRadius: 18,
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
