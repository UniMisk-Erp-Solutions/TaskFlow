import React from 'react';
import { Search, X } from 'lucide-react';

// Only the statuses that kind of item can actually have, so no option filters the list down to nothing.
const STATUS_OPTIONS = {
  task: [['pending', 'Pending'], ['in_progress', 'In Progress'], ['submitted', 'Under review'], ['completed', 'Completed'], ['rejected', 'Rejected'], ['changes_requested', 'Changes Requested'], ['blocked', 'Blocked']],
  meeting: [['scheduled', 'Scheduled'], ['submitted', 'Submitted'], ['completed', 'Completed'], ['changes_requested', 'Changes Requested'], ['cancelled', 'Cancelled']],
};

export default function FilterBar({
  filters,
  onChange,
  onClear,
  assignees = [],
  includeAssignee = false,
  kind = 'task',
  searchPlaceholder = 'Search tasks',
}) {
  const statuses = STATUS_OPTIONS[kind] || STATUS_OPTIONS.task;
  const hasFilter = filters.search || filters.status || filters.priority || filters.assignee_id;

  return (
    <div className="tf-filter-bar" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
        <Search size={17} strokeWidth={2} style={{ position: 'absolute', left: 18, top: '50%', transform: 'translateY(-50%)', color: 'var(--tf-muted)', pointerEvents: 'none' }} />
        <input
          className="input"
          style={{ paddingLeft: 48 }}
          placeholder={searchPlaceholder}
          value={filters.search}
          onChange={(e) => onChange({ ...filters, search: e.target.value })}
        />
      </div>
      <select className="select" style={{ width: 160 }} value={filters.status} onChange={(e) => onChange({ ...filters, status: e.target.value })}>
        <option value="">All Statuses</option>
        {statuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <select className="select" style={{ width: 132 }} value={filters.priority} onChange={(e) => onChange({ ...filters, priority: e.target.value })}>
        <option value="">All Priorities</option>
        <option value="high">High</option>
        <option value="medium">Medium</option>
        <option value="low">Low</option>
      </select>
      {includeAssignee && (
        <select className="select" style={{ width: 180 }} value={filters.assignee_id || ''} onChange={(e) => onChange({ ...filters, assignee_id: e.target.value })}>
          <option value="">All Employees</option>
          {assignees.map((a) => (
            <option key={a.id} value={a.id}>
              {a.full_name || a.email}
            </option>
          ))}
        </select>
      )}
      {hasFilter && (
        <button className="btn btn-ghost btn-sm" onClick={onClear}>
          <X size={12} /> Clear
        </button>
      )}
    </div>
  );
}
