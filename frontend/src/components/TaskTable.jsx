import React, { useState } from 'react';
import { Trash2, ChevronUp, ChevronDown, Check, XCircle, RotateCcw, Pencil } from 'lucide-react';
import StatusBadge, { PriorityBadge } from './StatusBadge';
import { isOverdue } from './OverdueBadge';
import { formatDate as fmt } from '../lib/dateFormat';
import StatusSelect from './StatusSelect';
import Pagination, { usePagination } from './Pagination';

function formatAssignees(task, profileById) {
  if (!profileById) return null;
  const ids = task.assignee_ids?.length
    ? task.assignee_ids
    : task.assignee_id
      ? [task.assignee_id]
      : [];
  if (!ids.length) return '—';
  return ids.map((id) => profileById[id] || id.slice(0, 8)).join(', ');
}

function Th({ label, sortKey, sort, onSort }) {
  const active = sort.key === sortKey;
  return (
    <th style={{ padding: '9px 14px', textAlign: 'left', cursor: sortKey ? 'pointer' : 'default', userSelect: 'none' }}
      onClick={() => sortKey && onSort(sortKey)}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: active ? 'var(--tf-text)' : 'var(--tf-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
        {label}
        {sortKey && (active
          ? (sort.dir === 'asc' ? <ChevronUp size={10} /> : <ChevronDown size={10} />)
          : <ChevronDown size={10} style={{ opacity: 0.3 }} />)}
      </div>
    </th>
  );
}

/**
 * Compact icon button used in row action cells. Defaults to a muted look that
 * fades into the accent color on hover — keeps the row from feeling busy
 * until the admin actually wants to act.
 */
function RowIconBtn({ children, title, accent, accentBg, onClick, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      style={{
        background: 'none',
        border: '1px solid transparent',
        borderRadius: 6,
        cursor: disabled ? 'default' : 'pointer',
        padding: '6px',
        color: 'var(--tf-muted)',
        display: 'flex',
        alignItems: 'center',
        transition: 'all 100ms ease',
      }}
      onMouseEnter={(e) => {
        if (disabled) return;
        e.currentTarget.style.color = accent;
        e.currentTarget.style.borderColor = accent;
        e.currentTarget.style.background = accentBg;
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.color = 'var(--tf-muted)';
        e.currentTarget.style.borderColor = 'transparent';
        e.currentTarget.style.background = 'none';
      }}
    >
      {children}
    </button>
  );
}

const STATUSES = ['pending', 'in_progress', 'submitted', 'completed', 'rejected', 'changes_requested', 'blocked'];

const STATUS_LABELS = {
  pending: 'Pending',
  in_progress: 'In Progress',
  submitted: 'Under review',
  completed: 'Completed',
  rejected: 'Rejected',
  changes_requested: 'Changes requested',
  blocked: 'Blocked',
};

export default function TaskTable({
  tasks,
  onDelete,
  onUpdateStatus,
  profileById,
  onOpenTask,
  onEditTask,
  onApprove,
  onRequestChanges,
  onReopen,
}) {
  const [sort, setSort]         = useState({ key: 'created_at', dir: 'desc' });
  const [deletingId, setDelId]  = useState(null);

  function handleSort(key) {
    setSort((s) => ({ key, dir: s.key === key && s.dir === 'asc' ? 'desc' : 'asc' }));
  }

  const sorted = [...tasks].sort((a, b) => {
    const av = a[sort.key] ?? '', bv = b[sort.key] ?? '';
    if (av < bv) return sort.dir === 'asc' ? -1 : 1;
    if (av > bv) return sort.dir === 'asc' ? 1 : -1;
    return 0;
  });

  const paging = usePagination(sorted, { resetKey: `${sort.key}:${sort.dir}` });

  async function handleDelete(id) {
    if (!window.confirm('Delete this task? This cannot be undone.')) return;
    setDelId(id);
    try { await onDelete(id); } finally { setDelId(null); }
  }

  if (!tasks.length) {
    return (
      <div className="empty">
        <div style={{ fontSize: 15, color: 'var(--tf-subhead)' }}>No tasks found</div>
      </div>
    );
  }

  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="tf-data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead style={{ background: 'var(--tf-pearl)' }}>
          <tr style={{ borderBottom: '1px solid var(--tf-border)' }}>
            <Th label="Title"    sortKey="title"    sort={sort} onSort={handleSort} />
            {profileById && <Th label="Project" sortKey="project_name" sort={sort} onSort={handleSort} />}
            {profileById && <Th label="Assignees" sortKey={null} sort={sort} onSort={handleSort} />}
            <Th label="Priority" sortKey="priority" sort={sort} onSort={handleSort} />
            <Th label="Status"   sortKey="status"   sort={sort} onSort={handleSort} />
            <Th label="Due"      sortKey="due_date" sort={sort} onSort={handleSort} />
            <Th label=""         sortKey={null}     sort={sort} onSort={handleSort} />
          </tr>
        </thead>
        <tbody>
          {paging.pageItems.map((task) => {
            const overdue = isOverdue(task.due_date, task.status);
            return (
              <tr key={task.id}
                style={{ borderBottom: '1px solid var(--color-divider-soft)', transition: 'background 80ms ease' }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'var(--tf-pearl)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'transparent';
                }}>

                <td className="tf-col-title"
                  style={{ padding: '11px 14px', maxWidth: 300, cursor: onOpenTask ? 'pointer' : 'default' }}
                  onClick={() => onOpenTask?.(task)}
                  title={onOpenTask ? 'View details' : undefined}
                >
                  <div style={{ fontWeight: 600, color: 'var(--tf-text)', fontSize: 15, marginBottom: task.description ? 2 : 0 }}>
                    {task.title}{task.parent_task_id && <span className="subtask-badge" title="Subtask of another task">Subtask</span>}
                  </div>
                  {task.description && (
                    <div style={{ fontSize: 13, color: 'var(--tf-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 260 }}>
                      {task.description}
                    </div>
                  )}
                </td>

                {profileById && (
                  <td style={{ padding: '11px 14px', fontSize: 13, color: 'var(--tf-muted)', maxWidth: 120 }}>
                    {task.project_name || '—'}
                  </td>
                )}
                {profileById && (
                  <td style={{ padding: '11px 14px', fontSize: 13, color: 'var(--tf-muted)', maxWidth: 140 }}>
                    {formatAssignees(task, profileById)}
                  </td>
                )}

                <td style={{ padding: '11px 14px' }}>
                  <PriorityBadge priority={task.priority} />
                </td>

                <td style={{ padding: '11px 14px' }}>
                  <StatusSelect
                    kind="task"
                    value={task.status}
                    onChange={(s) => onUpdateStatus(task.id, s)}
                  />
                </td>

                <td style={{ padding: '11px 14px', whiteSpace: 'nowrap' }}>
                  <span className={overdue ? 'tf-overdue-date' : undefined} style={{ fontSize: 14, color: overdue ? 'var(--status-danger)' : 'var(--tf-muted)' }}>
                    {fmt(task.due_date)}
                  </span>
                  {overdue && <div className="tf-overdue-label" style={{ fontSize: 11, color: 'var(--status-danger)', marginTop: 2, fontWeight: 600 }}>Overdue</div>}
                </td>

                <td style={{ padding: '11px 14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'flex-end' }}>
                    {task.status === 'submitted' && onApprove && (
                      <RowIconBtn
                        title="Approve"
                        accent="var(--status-success)"
                        accentBg="var(--status-success-bg)"
                        onClick={(e) => { e.stopPropagation(); onApprove(task); }}
                      >
                        <Check size={14} />
                      </RowIconBtn>
                    )}
                    {task.status === 'submitted' && onRequestChanges && (
                      <RowIconBtn
                        title="Reject and return to In Progress"
                        accent="var(--status-warning)"
                        accentBg="var(--status-warning-bg)"
                        onClick={(e) => { e.stopPropagation(); onRequestChanges(task); }}
                      >
                        <XCircle size={14} />
                      </RowIconBtn>
                    )}
                    {(task.status === 'completed' || task.status === 'changes_requested') && onReopen && (
                      <RowIconBtn
                        title="Reopen"
                        accent="var(--color-primary)"
                        accentBg="var(--status-info-bg)"
                        onClick={(e) => { e.stopPropagation(); onReopen(task); }}
                      >
                        <RotateCcw size={14} />
                      </RowIconBtn>
                    )}
                    {onEditTask && (
                      <RowIconBtn
                        title="Edit task"
                        accent="var(--color-primary)"
                        accentBg="var(--status-info-bg)"
                        onClick={(e) => { e.stopPropagation(); onEditTask(task); }}
                      >
                        <Pencil size={13} />
                      </RowIconBtn>
                    )}
                    <RowIconBtn
                      title="Delete"
                      accent="var(--status-danger)"
                      accentBg="var(--status-danger-bg)"
                      disabled={deletingId === task.id}
                      onClick={(e) => { e.stopPropagation(); handleDelete(task.id); }}
                    >
                      {deletingId === task.id ? <span className="spinner" style={{ width: 12, height: 12 }} /> : <Trash2 size={13} />}
                    </RowIconBtn>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Pagination page={paging.page} pageCount={paging.pageCount} total={paging.total} pageSize={paging.pageSize} onPage={paging.setPage} />
    </div>
  );
}
