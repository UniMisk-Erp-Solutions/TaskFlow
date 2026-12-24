import React, { useEffect, useRef, useState } from 'react';
import { Archive, ArchiveRestore, ChevronDown, ChevronRight, FolderKanban, Pencil, Plus } from 'lucide-react';
import OverviewUnified from './OverviewUnified';

// Five tones cycled by position: in a 3-column grid no two neighbouring tiles (side by side or stacked) share a colour.
const PROJECT_TONES = ['lime', 'lavender', 'sky', 'yellow', 'mint'];

function ProgressBar({ pct }) {
  return (
    <div className="tf-project-bar" style={{ height: 6, background: 'var(--color-divider-soft)', borderRadius: 3, overflow: 'hidden', marginTop: 8 }}>
      <div
        className="tf-project-bar-fill"
        style={{
          height: '100%',
          width: `${pct}%`,
          background: 'var(--color-primary)',
          borderRadius: 3,
          transition: 'width 0.3s ease',
        }}
      />
    </div>
  );
}

export default function ProjectsPanel({
  projects,
  loading,
  createProject,
  getProgress,
  onRefresh,
  canCreate = true,
  canManage = false,
  updateProject,
  archiveProject,
  restoreProject,
  archivedProjects = [],
  tasks = [],
  meetings = [],
  profileById = {},
  onAddTaskForProject,
  onAddMeetingForProject,
  onOpenTask,
  onOpenMeeting,
  onUpdateTaskStatus,
  onUpdateMeetingStatus,
  onDeleteTask,
  onDeleteMeeting,
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [progressById, setProgressById] = useState({});
  const [expandedId, setExpandedId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [archiving, setArchiving] = useState(null);
  const [archiveError, setArchiveError] = useState('');
  const [busyArchive, setBusyArchive] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [restoringId, setRestoringId] = useState(null);

  function openEdit(project) {
    setEditing(project);
    setEditName(project.name || '');
    setEditDescription(project.description || '');
    setEditError('');
  }

  async function submitEdit(e) {
    e.preventDefault();
    if (!editName.trim()) { setEditError('Name is required'); return; }
    setSavingEdit(true);
    try {
      await updateProject(editing.id, { name: editName.trim(), description: editDescription.trim() });
      setEditing(null);
      onRefresh?.();
    } catch (er) {
      setEditError(er.response?.data?.error || er.message);
    } finally {
      setSavingEdit(false);
    }
  }

  async function confirmArchive() {
    setBusyArchive(true);
    setArchiveError('');
    try {
      await archiveProject(archiving.id);
      if (expandedId === archiving.id) setExpandedId(null);
      setArchiving(null);
      onRefresh?.();
    } catch (er) {
      setArchiveError(er.response?.data?.error || er.message);
    } finally {
      setBusyArchive(false);
    }
  }

  async function restore(project) {
    setRestoringId(project.id);
    try {
      await restoreProject(project.id);
      onRefresh?.();
    } catch (er) {
      setArchiveError(er.response?.data?.error || er.message);
    } finally {
      setRestoringId(null);
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next = {};
      for (const p of projects) {
        try {
          const pr = await getProgress(p.id);
          if (!cancelled) next[p.id] = pr;
        } catch {
          if (!cancelled) next[p.id] = null;
        }
      }
      if (!cancelled) setProgressById(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [projects, getProgress]);

  async function handleCreate(e) {
    e.preventDefault();
    setErr('');
    if (!name.trim()) {
      setErr('Name is required');
      return;
    }
    setSaving(true);
    try {
      await createProject({ name: name.trim(), description: description.trim() || null });
      setName('');
      setDescription('');
      setShowCreate(false);
      onRefresh?.();
    } catch (er) {
      setErr(er.response?.data?.error || er.message);
    } finally {
      setSaving(false);
    }
  }

  function toggleExpanded(id) {
    setExpandedId((cur) => (cur === id ? null : id));
  }

  // A project opened near the bottom of the screen would unfold out of sight: once it has opened, bring it into view
  // (its top just under the header) unless it already fits on screen.
  const cardRefs = useRef({});
  useEffect(() => {
    if (!expandedId) return undefined;
    const frame = requestAnimationFrame(() => {
      const el = cardRefs.current[expandedId];
      if (!el || typeof el.getBoundingClientRect !== 'function') return;
      const rect = el.getBoundingClientRect();
      const fits = rect.top >= 0 && rect.bottom <= window.innerHeight;
      if (fits) return;
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView?.({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [expandedId]);

  // Close the open project on a click in empty space, or on Esc. Clicks inside the open card, on another project card
  // (it opens that one instead) or inside any pop-up (task details, forms) leave it open.
  useEffect(() => {
    if (!expandedId) return undefined;
    const onPointerDown = (event) => {
      const target = event.target;
      if (!(target instanceof Element) || !target.isConnected) return;
      if (target.closest('.tf-project-card, .overlay, .modal, [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) return;
      setExpandedId(null);
    };
    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('.overlay, [role="dialog"], [role="alertdialog"]')) return; // Esc closes the pop-up first
      setExpandedId(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [expandedId]);

  const hideDelete = !(onDeleteTask || onDeleteMeeting);

  if (loading) {
    return (
      <div style={{ padding: 48, display: 'flex', justifyContent: 'center' }}>
        <span className="spinner" />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }} className="tf-projects-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tf-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Projects
          </div>
          <div style={{ fontSize: 13, color: 'var(--tf-muted)', marginTop: 6, lineHeight: 1.47 }}>
            Open a project — task and meeting lists match the Overview table layout (sort columns, inline status).
          </div>
        </div>
        {canCreate && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowCreate(true)}>
            <Plus size={13} /> New project
          </button>
        )}
      </div>

      {showCreate && (
        <div className="overlay" role="presentation">
          <div className="modal" style={{ maxWidth: 400 }}>
            <h2 style={{ fontSize: 16, marginBottom: 14 }}>Create project</h2>
            <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-group">
                <label className="form-label">Name</label>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Q2 rollout" />
              </div>
              <div className="form-group">
                <label className="form-label">Description (optional)</label>
                <textarea
                  className="input"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short summary…"
                />
              </div>
              {err && <div className="form-error">{err}</div>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowCreate(false)} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                  {saving ? <span className="spinner" /> : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editing && (
        <div className="overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !savingEdit) setEditing(null); }}>
          <div className="modal" style={{ maxWidth: 400 }} role="dialog" aria-modal="true" aria-label="Edit project">
            <h2 style={{ fontSize: 16, marginBottom: 14 }}>Edit project</h2>
            <form onSubmit={submitEdit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-group">
                <label className="form-label">Name</label>
                <input className="input" value={editName} onChange={(e) => setEditName(e.target.value)} autoFocus />
              </div>
              <div className="form-group">
                <label className="form-label">Description (optional)</label>
                <textarea className="input" rows={3} value={editDescription} onChange={(e) => setEditDescription(e.target.value)} />
              </div>
              {editError && <div className="form-error">{editError}</div>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)} disabled={savingEdit}>Cancel</button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={savingEdit}>{savingEdit ? <span className="spinner" /> : 'Save changes'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {archiving && (
        <div className="overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busyArchive) setArchiving(null); }}>
          <div className="modal" style={{ maxWidth: 420 }} role="alertdialog" aria-modal="true" aria-label="Archive project">
            <h2 style={{ fontSize: 16, marginBottom: 10 }}>Archive project?</h2>
            <p style={{ margin: '0 0 16px', color: 'var(--tf-muted)', fontSize: 14, lineHeight: 1.6 }}>
              <strong style={{ color: 'var(--tf-text)' }}>{archiving.name}</strong> will be hidden from the active list. Nothing is deleted: its tasks, meetings and history stay as they are, and you can restore it any time.
            </p>
            {archiveError && <div className="form-error" style={{ marginBottom: 10 }}>{archiveError}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setArchiving(null)} disabled={busyArchive}>Cancel</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={confirmArchive} disabled={busyArchive}>
                {busyArchive ? <span className="spinner" /> : 'Archive project'}
              </button>
            </div>
          </div>
        </div>
      )}

      {!projects.length ? (
        <div className="empty" style={{ padding: 32 }}>
          <FolderKanban size={28} color="var(--tf-muted)" style={{ marginBottom: 8 }} />
          <div style={{ fontSize: 15, color: 'var(--tf-muted)' }}>No projects yet. Create one to organize tasks and meetings.</div>
        </div>
      ) : (
        <div className="tf-project-list" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {projects.map((p, index) => {
            const pr = progressById[p.id];
            const pct = pr?.percent_complete ?? 0;
            const expanded = expandedId === p.id;
            const projTasks = (tasks || [])
              .filter((t) => t.project_id === p.id)
              .map((t) => ({ ...t, project_name: t.project_name || p.name }));
            const projMeetings = (meetings || [])
              .filter((m) => m.project_id === p.id)
              .map((m) => ({ ...m, project_name: m.project_name || p.name }));

            const hasUnifiedRows = projTasks.length + projMeetings.length > 0;

            return (
              <div
                key={p.id}
                ref={(el) => { cardRefs.current[p.id] = el; }}
                className={`tf-project-card tone-${PROJECT_TONES[index % PROJECT_TONES.length]}${expanded ? ' is-open' : ''}`}
                style={{
                  border: '1px solid var(--tf-border)',
                  borderRadius: 18,
                  background: 'var(--tf-panel)',
                  overflow: 'hidden',
                }}
              >
                <div className="tf-project-head" style={{ position: 'relative' }}>
                {canManage && (
                  <div className="project-actions" style={{ position: 'absolute', top: 14, right: 16, display: 'flex', gap: 6, zIndex: 1 }}>
                    <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => openEdit(p)} aria-label={`Edit project ${p.name}`} title="Edit project">
                      <Pencil size={14} />
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => { setArchiving(p); setArchiveError(''); }} aria-label={`Archive project ${p.name}`} title="Archive project">
                      <Archive size={14} />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => toggleExpanded(p.id)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    padding: canManage ? '17px 96px 17px 20px' : '17px 20px',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 12,
                  }}
                >
                  {expanded ? <ChevronDown size={20} color="var(--tf-muted)" style={{ marginTop: 2 }} /> : <ChevronRight size={20} color="var(--tf-muted)" style={{ marginTop: 2 }} />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="tf-project-name" style={{ fontSize: 17, fontWeight: 600, color: 'var(--tf-text)', letterSpacing: '-0.015em' }}>
                      <span className="tf-project-chip" aria-hidden="true"><FolderKanban size={16} /></span>
                      <span>{p.name}</span>
                    </div>
                    {p.description && (
                      <div style={{ fontSize: 14, color: 'var(--tf-muted)', marginTop: 6, lineHeight: 1.47 }}>{p.description}</div>
                    )}
                    <div className="tf-project-meta" style={{ marginTop: 12, fontSize: 13, color: 'var(--tf-muted)' }}>
                      {pr ? (
                        <>
                          <span>
                            {pr.completed}/{pr.total} tasks completed
                          </span>
                          <span style={{ marginLeft: 12 }}>{pct}%</span>
                        </>
                      ) : (
                        <span>Loading progress…</span>
                      )}
                    </div>
                    {pr && <ProgressBar pct={pct} />}
                  </div>
                </button>
                </div>

                {expanded && (
                  <div className="tf-project-body" style={{ padding: '0 14px 16px', borderTop: '1px solid var(--tf-border)', background: 'var(--tf-pearl)' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: '14px 6px 10px' }}>
                      {onAddTaskForProject && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => onAddTaskForProject(p.id)}>
                          <Plus size={13} /> Task for project
                        </button>
                      )}
                      {onAddMeetingForProject && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onAddMeetingForProject(p.id)}>
                          <Plus size={13} /> Meeting for project
                        </button>
                      )}
                    </div>

                    <div
                      style={{
                        borderRadius: 18,
                        overflow: 'hidden',
                        border: '1px solid var(--tf-border)',
                        background: 'var(--tf-panel)',
                      }}
                    >
                      {hasUnifiedRows ? (
                        <OverviewUnified
                          tasks={projTasks}
                          meetings={projMeetings}
                          loading={false}
                          meetingsLoading={false}
                          profileById={profileById}
                          onDeleteTask={hideDelete ? undefined : onDeleteTask}
                          onDeleteMeeting={hideDelete ? undefined : onDeleteMeeting}
                          onUpdateTaskStatus={onUpdateTaskStatus}
                          onUpdateMeetingStatus={onUpdateMeetingStatus}
                          onOpenTaskDetail={onOpenTask}
                          onOpenMeetingDetail={onOpenMeeting}
                          hideDeleteColumn={hideDelete}
                          limit={500}
                        />
                      ) : (
                        <div className="empty" style={{ padding: 28 }}>
                          <div style={{ fontSize: 14, color: 'var(--tf-muted)', lineHeight: 1.5 }}>
                            No tasks or meetings for this project yet. Use the buttons above or assign an existing item to “{p.name}” from details.
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {canManage && archivedProjects.length > 0 && (
        <div style={{ marginTop: 22 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowArchived((v) => !v)}
            aria-expanded={showArchived}
          >
            <Archive size={14} /> Archived projects ({archivedProjects.length})
            {showArchived ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          {archiveError && !archiving && <div className="form-error" style={{ marginTop: 8 }}>{archiveError}</div>}
          {showArchived && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
              {archivedProjects.map((p) => (
                <div
                  key={p.id}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', border: '1px dashed var(--tf-border)', borderRadius: 14, background: 'var(--tf-panel)' }}
                >
                  <Archive size={16} color="var(--tf-muted)" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--tf-text)' }}>{p.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--tf-muted)' }}>
                      Archived {p.archived_at ? new Date(p.archived_at).toLocaleDateString() : ''} · history kept
                    </div>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={restoringId === p.id} onClick={() => restore(p)}>
                    {restoringId === p.id ? <span className="spinner" /> : <><ArchiveRestore size={14} /> Restore</>}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
