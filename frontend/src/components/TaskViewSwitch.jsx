import React from 'react';
import { CalendarDays, Columns, List } from 'lucide-react';

// Tasks is one page with three views. Each view keeps its own address (/tasks, /kanban, /calendar), so old links still work.
const VIEWS = [
  { id: 'tasks', label: 'List', icon: List },
  { id: 'kanban', label: 'Board', icon: Columns },
  { id: 'calender', label: 'Calendar', icon: CalendarDays },
];

export const TASK_VIEW_PAGES = VIEWS.map((v) => v.id);

/** The sidebar item to light up for a page: every task view belongs to "Tasks". */
export function navItemFor(page) {
  return TASK_VIEW_PAGES.includes(page) ? 'tasks' : page;
}

export default function TaskViewSwitch({ page, onChange }) {
  return (
    <nav className="tf-view-switch" aria-label="Task views">
      {VIEWS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          className={`tf-view-switch-btn${page === id ? ' is-active' : ''}`}
          aria-current={page === id ? 'page' : undefined}
          onClick={() => { if (page !== id) onChange(id); }}
        >
          <Icon size={14} strokeWidth={2.2} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
