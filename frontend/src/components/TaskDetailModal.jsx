import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, Pencil, Plus } from 'lucide-react';
import api from '../api';
import supabase from '../supabaseClient';
import { realtimeOff } from '../realtimeState';
import MultiEmployeeSelect from './MultiEmployeeSelect';
import ProjectSelect from './ProjectSelect';
import StatusBadge, { PriorityBadge } from './StatusBadge';
import HistoryTimeline from './HistoryTimeline';
import AttachmentsSection from './AttachmentsSection';
import TaskGithubSection from './TaskGithubSection';
import { formatDate, formatDateTime } from '../lib/dateFormat';

/** The server's copy of the task, or the one we were opened with when the answer isn't that task (e.g. an empty reply). */
function pickRecord(data, task) {
  return data && !Array.isArray(data) && typeof data === 'object' && data.id === task?.id ? data : task;
}

function assigneeNames(task, profileById) {
  const ids = task.assignee_ids?.length
    ? task.assignee_ids
    : task.assignee_id
      ? [task.assignee_id]
      : [];
  if (!ids.length) return '—';
  return ids.map((id) => profileById[id] || id.slice(0, 8)).join(', ');
}

function fmtDate(d) {
  if (!d) return '';
  const out = formatDate(d);
  return out === '—' ? '' : out;
}

function fmtTime(t) {
  if (!t) return '';
  // t is a HH:MM[:SS] string from Postgres time column
  const m = String(t).match(/^(\d{2}):(\d{2})/);
  if (!m) return String(t);
  const h = Number(m[1]);
  const mins = m[2];
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${mins} ${period}`;
}

function fmtCreatedAt(ts) {
  return formatDateTime(ts);
}

function dueLabel(d, t) {
  const dPart = fmtDate(d);
  const tPart = fmtTime(t);
  if (dPart && tPart) return `${dPart} · ${tPart}`;
  if (dPart) return dPart;
  return '—';
}

/** API may return ISO timestamps; `<input type="date">` requires yyyy-mm-dd. */
function toDateInputValue(v) {
  if (v == null || v === '') return '';
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function toTimeInputValue(v) {
  if (v == null || v === '') return '';
  const s = String(v).trim();
  const m = s.match(/^(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : '';
}

function userIsAssignee(record, profileId) {
  if (!record || !profileId) return false;
  if (record.assignee_id === profileId) return true;
  const ids = record.assignee_ids || [];
  return ids.includes(profileId);
}

export default function TaskDetailModal({
  open,
  task,
  isAdmin = false,
  isManager = false,
  assigneeOptionIds = null, // when set (managers), only these people can be picked as assignees
  initialEdit = false, // open straight in edit mode (the Edit buttons in the lists)
  profile = null,
  projects = [],
  profileById = {},
  onClose,
  updateTask,
  submitTask,
  approveTask,
  requestTaskChanges,
  getTaskHistory,
  onNavigateTask,
  onAddSubtask,
  onTasksChanged,
  refreshSignal,
}) {
  const [record, setRecord] = useState(null);
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [addingSubtask, setAddingSubtask] = useState(false);
  // The parent re-renders constantly (live refresh, timers); keep the latest callbacks in refs so
  // they never retrigger the load effect below (that used to kick people out of edit mode).
  const historyFnRef = useRef(getTaskHistory);
  historyFnRef.current = getTaskHistory;
  const editModeRef = useRef(false);
  const pressedOutside = useRef(false); // a click only closes when it both starts and ends outside the pop-up
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [history, setHistory] = useState([]);
  const [submitNote, setSubmitNote] = useState('');
  const [reviewNote, setReviewNote] = useState('');
  const [actionBusy, setActionBusy] = useState('');
  const [draft, setDraft] = useState({
    title: '',
    description: '',
    priority: 'medium',
    due_date: '',
    due_time: '',
    project_id: '',
    assignee_ids: [],
  });

  const hydrateDraft = useCallback((data) => {
    setDraft({
      title: data.title || '',
      description: data.description ?? '',
      priority: data.priority || 'medium',
      due_date: toDateInputValue(data.due_date),
      due_time: toTimeInputValue(data.due_time),
      project_id: data.project_id || '',
      assignee_ids: data.assignee_ids?.length
        ? [...data.assignee_ids]
        : data.assignee_id
          ? [data.assignee_id]
          : [],
    });
  }, []);

  const loadHistory = useCallback(async (taskId) => {
    const fn = historyFnRef.current;
    if (!fn || !taskId) return;
    try {
      const rows = await fn(taskId);
      setHistory(Array.isArray(rows) ? rows : []);
    } catch {
      setHistory([]);
    }
  }, []);

  useEffect(() => {
    if (!open || !task?.id) {
      setRecord(null);
      setHistory([]);
      setEditMode(false);
      setSubmitNote('');
      setReviewNote('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    setEditMode(false);
    api
      .get(`/tasks/${task.id}`)
      .then(({ data }) => {
        if (cancelled) return;
        const next = pickRecord(data, task);
        setRecord(next);
        hydrateDraft(next);
      })
      .catch(() => {
        if (cancelled) return;
        setRecord(task);
        hydrateDraft(task);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    loadHistory(task.id);
    return () => {
      cancelled = true;
    };
  }, [open, task?.id, hydrateDraft, loadHistory]);

  // Realtime subscription for this task's history entries.
  useEffect(() => {
    if (!open || !task?.id) return undefined;
    if (realtimeOff()) return undefined;
    const channel = supabase
      .channel(`task-history:${task.id}:${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'task_history', filter: `task_id=eq.${task.id}` },
        (payload) => {
          const row = payload?.new;
          if (!row) return;
          setHistory((prev) => {
            if (prev.some((h) => h.id === row.id)) return prev;
            return [...prev, row];
          });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [open, task?.id]);

  useEffect(() => { editModeRef.current = editMode; }, [editMode]);

  // Esc closes the task, like the other dialogs. A menu or picker open inside it handles Esc first (defaultPrevented).
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === 'Escape' && !event.defaultPrevented) onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Quietly refresh the record (e.g. after a subtask was added elsewhere) without touching edit mode.
  useEffect(() => {
    if (!open || !task?.id || refreshSignal === undefined) return undefined;
    let cancelled = false;
    api.get(`/tasks/${task.id}`).then(({ data }) => {
      if (cancelled) return;
      const next = pickRecord(data, task);
      setRecord(next);
      if (!editModeRef.current) hydrateDraft(next);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [open, task?.id, refreshSignal, hydrateDraft]);

  // Opened from an Edit button: go straight to the edit form (runs after the effect above that resets edit mode).
  useEffect(() => {
    if (open && initialEdit && task?.id && (isAdmin || isManager) && updateTask) setEditMode(true);
  }, [open, initialEdit, task?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open || !task?.id) return null;

  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));

  const canEdit = (isAdmin || isManager) && !!updateTask;
  const isMyTask = userIsAssignee(record, profile?.id);
  const status = record?.status || 'pending';
  const canSubmit = !!submitTask && isMyTask
    && (status === 'pending' || status === 'in_progress' || status === 'rejected' || status === 'changes_requested' || status === 'blocked');
  // Two-step review: a manager signs off first (review_stage 'manager'), then the admin gives the final approval.
  const waitingOnManager = status === 'submitted' && record?.review_stage === 'manager';
  const managerReviews = isManager && waitingOnManager && !isMyTask;
  const canReview = (isAdmin || managerReviews) && !!approveTask && !!requestTaskChanges && status === 'submitted';
  const canReopen = isAdmin && !!requestTaskChanges && (status === 'completed' || status === 'changes_requested');
  const canAddSubtask = !!record && (isAdmin || isMyTask);

  async function refetchRecord() {
    try {
      const { data } = await api.get(`/tasks/${task.id}`);
      const next = pickRecord(data, task);
      setRecord(next);
      if (!editModeRef.current) hydrateDraft(next);
    } catch {
      /* keep existing */
    }
  }

  async function handleQuickSubtask(e) {
    e.preventDefault();
    const title = subtaskTitle.trim();
    if (!title || !record) return;
    setAddingSubtask(true);
    setError('');
    try {
      const parentAssignees = record.assignee_ids?.length ? record.assignee_ids : record.assignee_id ? [record.assignee_id] : [];
      // Admins pass the parent's team on; employees add subtasks for themselves.
      const assignees = isAdmin && parentAssignees.length ? parentAssignees : [profile?.id].filter(Boolean);
      await api.post('/tasks', {
        title,
        description: '',
        assignee_ids: assignees,
        priority: record.priority || 'medium',
        project_id: record.project_id || null,
        parent_task_id: record.id,
        due_date: null,
        due_time: null,
      });
      setSubtaskTitle('');
      await refetchRecord();
      onTasksChanged?.();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not add the subtask.');
    } finally {
      setAddingSubtask(false);
    }
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!draft.title.trim()) {
      setError('Title is required');
      return;
    }
    if (!draft.assignee_ids?.length) {
      setError('Select at least one assignee');
      return;
    }
    if (!updateTask) return;
    setSaving(true);
    setError('');
    try {
      const updated = await updateTask(task.id, {
        title: draft.title.trim(),
        description: draft.description,
        priority: draft.priority,
        due_date: draft.due_date || null,
        due_time: draft.due_date ? (draft.due_time || null) : null,
        project_id: draft.project_id || null,
        assignee_ids: draft.assignee_ids,
      });
      if (updated) setRecord((prev) => ({ ...(prev || {}), ...updated }));
      setEditMode(false);
      loadHistory(task.id);
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitWork() {
    if (!submitTask) return;
    setActionBusy('submit');
    setError('');
    try {
      const updated = await submitTask(task.id, submitNote.trim());
      if (updated) setRecord((prev) => ({ ...(prev || {}), ...updated }));
      setSubmitNote('');
      loadHistory(task.id);
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setActionBusy('');
    }
  }

  async function handleApprove() {
    if (!approveTask) return;
    setActionBusy('approve');
    setError('');
    try {
      const updated = await approveTask(task.id, reviewNote.trim());
      if (updated) setRecord((prev) => ({ ...(prev || {}), ...updated }));
      setReviewNote('');
      loadHistory(task.id);
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setActionBusy('');
    }
  }

  async function handleRequestChanges() {
    if (!requestTaskChanges) return;
    const note = reviewNote.trim();
    if (!note) {
      setError('Please describe the changes you want.');
      return;
    }
    setActionBusy('request');
    setError('');
    try {
      const updated = await requestTaskChanges(task.id, note);
      if (updated) setRecord((prev) => ({ ...(prev || {}), ...updated }));
      setReviewNote('');
      loadHistory(task.id);
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setActionBusy('');
    }
  }

  // Admin "Reopen" — routes a completed (or changes_requested) task back to
  // the team. Uses the same request-changes endpoint with the reopen note as
  // the audit-log entry, so the timeline shows exactly why it was reopened.
  async function handleReopen() {
    if (!requestTaskChanges) return;
    const note = reviewNote.trim() || 'Reopened by admin';
    setActionBusy('reopen');
    setError('');
    try {
      const updated = await requestTaskChanges(task.id, note);
      if (updated) setRecord((prev) => ({ ...(prev || {}), ...updated }));
      setReviewNote('');
      loadHistory(task.id);
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setActionBusy('');
    }
  }

  const subtasks = record?.subtasks || [];

  return (
    <div
      className="overlay"
      role="presentation"
      // Clicking outside the task closes it, unless you're in the middle of editing (so unsaved changes aren't lost).
      // Selecting text inside and letting go outside doesn't count as a click outside.
      onMouseDown={(e) => { pressedOutside.current = e.target === e.currentTarget; }}
      onClick={(e) => {
        const outside = pressedOutside.current && e.target === e.currentTarget;
        pressedOutside.current = false;
        if (outside && !editModeRef.current) onClose?.();
      }}
    >
      <div className="modal" style={{ maxWidth: 560, width: '100%', maxHeight: 'calc(90vh / var(--tf-zoom, 1))', overflowY: 'auto' }} role="dialog" aria-modal="true">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>{editMode ? 'Edit task' : 'Task'}</h2>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            {!editMode && canEdit && (
              <button
                type="button"
                onClick={() => { setEditMode(true); setError(''); }}
                title="Edit"
                aria-label="Edit task"
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--tf-muted)', display: 'flex', padding: 6 }}
              >
                <Pencil size={16} />
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--tf-muted)', display: 'flex', padding: 4 }}>
              <X size={16} />
            </button>
          </div>
        </div>

        {loading && (
          <div style={{ padding: 32, display: 'flex', justifyContent: 'center' }}>
            <span className="spinner" />
          </div>
        )}

        {!loading && record && !editMode && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--tf-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 6 }}>Title</div>
              <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--tf-text)', lineHeight: 1.4 }}>{record.title}{record.parent_task_id && <span className="subtask-badge" title="Subtask of another task">Subtask</span>}</div>
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--tf-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 6 }}>Description</div>
              <div style={{ fontSize: 13, color: 'var(--tf-muted)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{record.description || '—'}</div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', borderTop: '1px solid var(--tf-border)', paddingTop: 14 }}>
              <StatusBadge status={record.status} />
              <PriorityBadge priority={record.priority} />
              <span style={{ fontSize: 12, color: 'var(--tf-muted)' }}>Due {dueLabel(record.due_date, record.due_time)}</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--tf-muted)' }}>
              <span>Created · </span>{fmtCreatedAt(record.created_at)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--tf-muted)' }}>
              <span>Project · </span>{record.project_name || '—'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--tf-muted)' }}>
              <span>Assignees · </span>{assigneeNames(record, profileById)}
            </div>

            {record.submission_notes && (
              <div style={{ border: '1px solid var(--tf-border)', borderRadius: 8, padding: 10, background: 'var(--tf-pearl)' }}>
                <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--tf-muted)', textTransform: 'uppercase', marginBottom: 4 }}>Submission notes</div>
                <div style={{ fontSize: 13, color: 'var(--tf-text)', whiteSpace: 'pre-wrap' }}>{record.submission_notes}</div>
              </div>
            )}
            {record.approval_notes && (
              <div style={{ border: '1px solid var(--tf-border)', borderRadius: 8, padding: 10, background: 'var(--tf-pearl)' }}>
                <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--tf-muted)', textTransform: 'uppercase', marginBottom: 4 }}>
                  {record.status === 'changes_requested' ? 'Changes requested' : 'Approval notes'}
                </div>
                <div style={{ fontSize: 13, color: 'var(--tf-text)', whiteSpace: 'pre-wrap' }}>{record.approval_notes}</div>
              </div>
            )}

            {(subtasks.length > 0 || canAddSubtask) && (
              <div style={{ borderTop: '1px solid var(--tf-border)', paddingTop: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--tf-muted)', textTransform: 'uppercase', marginBottom: 8, letterSpacing: '0.4px' }}>
                  Subtasks {subtasks.length > 0 ? `(${subtasks.filter((x) => x.status === 'completed').length}/${subtasks.length} done)` : ''}
                </div>
                {subtasks.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--tf-muted)', marginBottom: 8 }}>No subtasks yet.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                    {subtasks.map((st) => (
                      <button
                        type="button"
                        key={st.id}
                        onClick={() => onNavigateTask && onNavigateTask(st)}
                        disabled={!onNavigateTask}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', width: '100%',
                          padding: '8px 10px', border: '1px solid var(--tf-border)', borderRadius: 8,
                          background: 'var(--tf-pearl)', cursor: onNavigateTask ? 'pointer' : 'default', color: 'var(--tf-text)', fontFamily: 'inherit',
                        }}
                      >
                        <span style={{ flex: 1, fontSize: 13, textDecoration: st.status === 'completed' ? 'line-through' : 'none', opacity: st.status === 'completed' ? 0.7 : 1 }}>{st.title}</span>
                        {st.due_date && <span style={{ fontSize: 11, color: 'var(--tf-muted)' }}>{fmtDate(st.due_date)}</span>}
                        <StatusBadge status={st.status} />
                      </button>
                    ))}
                  </div>
                )}
                {canAddSubtask && (
                  <form onSubmit={handleQuickSubtask} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      className="input tf-subtask-title-input"
                      style={{ flex: 1, minWidth: 160 }}
                      value={subtaskTitle}
                      onChange={(e) => setSubtaskTitle(e.target.value)}
                      placeholder="Add a subtask and press Enter"
                      aria-label="New subtask title"
                      maxLength={200}
                    />
                    <button type="submit" className="btn btn-primary btn-sm" disabled={addingSubtask || !subtaskTitle.trim()}>
                      {addingSubtask ? <span className="spinner" style={{ width: 14, height: 14 }} /> : <><Plus size={14} /> Add</>}
                    </button>
                    {onAddSubtask && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onAddSubtask(record.id, { projectId: record.project_id || '' })}>
                        With details…
                      </button>
                    )}
                  </form>
                )}
              </div>
            )}

            {status === 'submitted' && (
              <div role="status" style={{ borderTop: '1px solid var(--tf-border)', paddingTop: 12, fontSize: 13, color: 'var(--tf-muted)' }}>
                {waitingOnManager ? 'Waiting for manager approval, then admin approval.' : record?.manager_approved_at ? 'Approved by the manager. Waiting for admin approval.' : 'Waiting for admin approval.'}
              </div>
            )}

            {(canSubmit || canReview || canReopen) && (
              <div style={{ borderTop: '1px solid var(--tf-border)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                {canSubmit && (
                  <>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">What did you change / complete? (optional)</label>
                      <textarea
                        className="input tf-work-note-input"
                        rows={3}
                        placeholder="Briefly describe the work done…"
                        value={submitNote}
                        onChange={(e) => setSubmitNote(e.target.value)}
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={handleSubmitWork}
                        disabled={actionBusy === 'submit'}
                      >
                        {actionBusy === 'submit' ? <span className="spinner" style={{ width: 14, height: 14 }} /> : 'Submit for review'}
                      </button>
                    </div>
                  </>
                )}
                {canReview && (
                  <>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">Reviewer note (required to reject)</label>
                      <textarea
                        className="input"
                        rows={3}
                        placeholder="Optional for approve · required when rejecting…"
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={handleRequestChanges}
                        disabled={actionBusy === 'request'}
                      >
                        {actionBusy === 'request' ? <span className="spinner" style={{ width: 14, height: 14 }} /> : 'Reject and return to In Progress'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={handleApprove}
                        disabled={actionBusy === 'approve'}
                      >
                        {actionBusy === 'approve' ? <span className="spinner" style={{ width: 14, height: 14 }} /> : managerReviews ? 'Approve and send to admin' : 'Approve'}
                      </button>
                    </div>
                  </>
                )}
                {!canReview && canReopen && (
                  <>
                    <div className="form-group" style={{ margin: 0 }}>
                      <label className="form-label">
                        Reopen note <span style={{ color: 'var(--tf-muted)', fontWeight: 400 }}>(optional)</span>
                      </label>
                      <textarea
                        className="input"
                        rows={3}
                        placeholder="Why is this being reopened? (recorded in the timeline)"
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={handleReopen}
                        disabled={actionBusy === 'reopen'}
                      >
                        {actionBusy === 'reopen' ? <span className="spinner" style={{ width: 14, height: 14 }} /> : 'Reopen task'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {error && <div className="form-error">{error}</div>}

            <TaskGithubSection
              taskId={record.id}
              canEdit={isAdmin || isMyTask}
              isAdmin={isAdmin}
              refreshKey={`${record.status}:${history.length}`}
            />

            <AttachmentsSection kind="task" itemId={record.id} canEdit={isAdmin || isMyTask} />

            <HistoryTimeline entries={history} profileById={profileById} />
          </div>
        )}

        {!loading && record && editMode && (
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-group">
              <label className="form-label">Title</label>
              <input className="input" value={draft.title} onChange={(e) => set('title', e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Description</label>
              <textarea className="input" rows={4} value={draft.description} onChange={(e) => set('description', e.target.value)} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="form-group">
                <label className="form-label">Priority</label>
                <select className="select" value={draft.priority} onChange={(e) => set('priority', e.target.value)}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div className="form-group tf-date-field">
                <label className="form-label">Due date (optional)</label>
                <input className="input input-date" type="date" value={draft.due_date} onChange={(e) => set('due_date', e.target.value)} />
              </div>
            </div>
            {draft.due_date && (
              <div className="form-group tf-date-field">
                <label className="form-label">Due time (optional)</label>
                <input className="input input-date" type="time" value={draft.due_time} onChange={(e) => set('due_time', e.target.value)} />
              </div>
            )}
            <div className="form-group">
              <label className="form-label">Project</label>
              <ProjectSelect projects={projects} value={draft.project_id} onChange={(v) => set('project_id', v || '')} />
            </div>
            <div className="form-group">
              <label className="form-label">Assignees</label>
              <MultiEmployeeSelect
                value={draft.assignee_ids}
                onChange={(ids) => set('assignee_ids', ids)}
                onlyIds={!assigneeOptionIds ? null : [...new Set([...assigneeOptionIds, ...(record?.assignee_ids || []), ...(draft.assignee_ids || [])])]}
              />
            </div>

            {subtasks.length > 0 && (
              <div style={{ border: '1px solid var(--tf-border)', borderRadius: 11, padding: 12, background: 'var(--tf-pearl)' }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--tf-muted)', textTransform: 'uppercase', marginBottom: 8 }}>Subtasks</div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
                  {subtasks.map((s) => (
                    <li key={s.id} style={{ marginBottom: 6 }}>
                      {onNavigateTask ? (
                        <button type="button" className="btn btn-ghost btn-sm" style={{ padding: 0, height: 'auto', fontSize: 13 }} onClick={() => onNavigateTask(s)}>
                          {s.title}
                        </button>
                      ) : (
                        s.title
                      )}
                      <span style={{ color: 'var(--tf-muted)', marginLeft: 8 }}>{s.status}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {onAddSubtask && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ alignSelf: 'flex-start' }}
                  onClick={() =>
                    onAddSubtask(record.id, {
                      projectId: record.project_id || '',
                    })
                  }
                >
                  + Add subtask
                </button>
              </div>
            )}

            {error && <div className="form-error">{error}</div>}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setEditMode(false); setError(''); if (record) hydrateDraft(record); }}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                {saving ? <span className="spinner" style={{ width: 14, height: 14 }} /> : 'Save'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
