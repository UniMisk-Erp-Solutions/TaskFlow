import React, { useMemo } from 'react';
import { ArrowUpRight, CheckSquare, Video, FolderKanban } from 'lucide-react';
import { localYmd } from '../lib/localDate';

const CARD_TONES = ['lime', 'lavender', 'yellow', 'mint'];
const PRIORITY_TONE = { high: 'lime', medium: 'lavender', low: 'sky' };
const DONE = new Set(['completed', 'cancelled']);

function dueLabel(ymd, today) {
  if (!ymd) return { text: 'No date', overdue: false };
  if (ymd < today) return { text: 'Overdue', overdue: true };
  const diff = Math.round((new Date(`${ymd}T00:00:00`) - new Date(`${today}T00:00:00`)) / 864e5);
  if (diff === 0) return { text: 'Today', overdue: false };
  if (diff === 1) return { text: 'Tomorrow', overdue: false };
  return { text: new Date(`${ymd}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), overdue: false };
}

function Dots({ done, total }) {
  const filled = total ? Math.round((done / total) * 8) : 0;
  return (
    <span className="tf-ov-dots" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => <span key={i} className={i < filled ? 'is-on' : ''} />)}
    </span>
  );
}

/**
 * Overview "Coming up" list and project cards (the bento row under the stat tiles).
 * Everything is derived from the tasks, meetings and projects the dashboard already loaded.
 */
export default function OverviewHighlights({ tasks = [], meetings = [], projects = [], onOpenTask, onNavigate }) {
  const today = localYmd(new Date());

  const upcoming = useMemo(() => {
    const items = [
      ...tasks.filter((t) => !DONE.has(t.status) && t.due_date).map((t) => ({
        key: `t-${t.id}`, kind: 'task', title: t.title, date: String(t.due_date).slice(0, 10),
        sub: `Task · ${t.priority ? t.priority[0].toUpperCase() + t.priority.slice(1) : 'Medium'}`,
        tone: PRIORITY_TONE[t.priority] || 'lavender', row: t,
      })),
      ...meetings.filter((m) => !DONE.has(m.status) && m.meeting_date).map((m) => ({
        key: `m-${m.id}`, kind: 'meeting', title: m.title, date: String(m.meeting_date).slice(0, 10),
        sub: `Meeting${m.start_time || m.meeting_time ? ` · ${String(m.start_time || m.meeting_time).slice(0, 5)}` : ''}`,
        tone: 'sky', row: m,
      })),
    ];
    return items.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
  }, [tasks, meetings]);

  const projectCards = useMemo(() => projects.slice(0, 4).map((p, i) => {
    const own = tasks.filter((t) => t.project_id === p.id);
    const done = own.filter((t) => t.status === 'completed').length;
    return { id: p.id, name: p.name, description: p.description, total: own.length, done, tone: CARD_TONES[i % CARD_TONES.length] };
  }), [projects, tasks]);

  const priorityCards = useMemo(() => ['high', 'medium', 'low'].map((p) => {
    const own = tasks.filter((t) => (t.priority || 'medium') === p);
    const done = own.filter((t) => t.status === 'completed').length;
    return { id: p, name: `${p[0].toUpperCase()}${p.slice(1)} priority`, total: own.length, done, tone: PRIORITY_TONE[p] };
  }), [tasks]);

  const showProjects = projectCards.length > 0;
  const cards = showProjects ? projectCards : priorityCards;

  return (
    <div className="tf-ov-row">
      <section className="tf-ov-card">
        <header className="tf-ov-head">
          <h2>Coming up</h2>
          <button type="button" className="tf-ov-all" onClick={() => onNavigate?.('calender')}>Calendar <ArrowUpRight size={13} aria-hidden="true" /></button>
        </header>
        {upcoming.length === 0 ? (
          <p className="tf-ov-empty">Nothing due. Enjoy the quiet.</p>
        ) : (
          <ul className="tf-ov-list">
            {upcoming.map((item) => {
              const due = dueLabel(item.date, today);
              return (
                <li key={item.key}>
                  <button type="button" onClick={() => (item.kind === 'task' ? onOpenTask?.(item.row) : onNavigate?.('meetings'))}>
                    <span className={`tf-ov-chip tone-${item.tone}`}>{item.kind === 'task' ? <CheckSquare size={14} aria-hidden="true" /> : <Video size={14} aria-hidden="true" />}</span>
                    <span className="tf-ov-text">
                      <span className="tf-ov-title">{item.title}</span>
                      <span className="tf-ov-sub">{item.sub}</span>
                    </span>
                    <span className={`tf-ov-due${due.overdue ? ' is-overdue' : ''}`}>{due.text}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="tf-ov-card">
        <header className="tf-ov-head">
          <h2>{showProjects ? 'Projects' : 'Workload by priority'}</h2>
          <button type="button" className="tf-ov-all" onClick={() => onNavigate?.(showProjects ? 'projects' : 'tasks')}>All <ArrowUpRight size={13} aria-hidden="true" /></button>
        </header>
        <div className="tf-ov-projects">
          {cards.map((c) => (
            <button key={c.id} type="button" className={`tf-ov-project tone-${c.tone}`} onClick={() => onNavigate?.(showProjects ? 'projects' : 'tasks')}>
              <span className="tf-ov-project-tag">{showProjects ? <><FolderKanban size={12} aria-hidden="true" /> Project</> : 'Tasks'}</span>
              <span className="tf-ov-project-name">{c.name}</span>
              <span className="tf-ov-project-sub">{c.total - c.done} open</span>
              <span className="tf-ov-project-foot">
                <Dots done={c.done} total={c.total} />
                <span>{c.done}/{c.total}</span>
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
