import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildManagerDemo, isManagerDemo } from './managerDemoData';
import {
  Pencil, Plus, Trash2, UserPlus, CheckCircle2, ClipboardCheck, Send, UsersRound, Clock, ArrowUpRight, Check, Users, UserRound,
  Undo2, Search, X, Info, UserMinus,
} from 'lucide-react';
import api from '../api';
import SelectMenu from './SelectMenu';
import { localYmd } from '../lib/localDate';
import { NewUserForm } from './TeamVenn';
import StickFigure from './StickFigure';
import { personTone } from '../personColor';

const TONES = ['lime', 'lavender', 'sky', 'yellow', 'mint'];

function errText(err, fallback) {
  return err?.response?.data?.error || err?.message || fallback;
}

/** Teams this manager runs, plus the employees they can pick from. */
export function useManagerTeams(enabled = true) {
  const [teams, setTeams] = useState([]);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState('');

  const refetch = useCallback(async () => {
    if (!enabled) return;
    try {
      const [t, p] = await Promise.all([api.get('/manager/teams'), api.get('/manager/people')]);
      let nextTeams = Array.isArray(t.data) ? t.data : [];
      let nextPeople = Array.isArray(p.data) ? p.data : [];
      if (isManagerDemo()) { // a 50-person sample team, to preview a big team
        const demo = buildManagerDemo();
        nextTeams = [...nextTeams.filter((x) => x.id !== demo.team.id), demo.team];
        nextPeople = [...nextPeople, ...demo.people.filter((d) => !nextPeople.some((x) => x.id === d.id))];
      }
      setTeams(nextTeams);
      setPeople(nextPeople);
      setError('');
    } catch (err) {
      setError(errText(err, 'Could not load your teams.'));
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => { refetch(); }, [refetch]);

  const memberIds = useMemo(() => [...new Set(teams.flatMap((t) => t.members.map((m) => m.id)))], [teams]);
  return { teams, people, memberIds, loading, error, refetch };
}

/* ── Small shared pieces ─────────────────────────────────────────────────────────────────────────────────────── */

const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
// The same person always gets the same pastel, so a face is easy to find again across pages.
// People's faces only use the theme palette: lime, lavender and sky (no green, pink or yellow).
const FACE_TONES = ['lime', 'lavender', 'sky'];
// The person's own colour from sign-up (personColor.js), so they look the same here as in chat. Names fall back to a hash.
const toneFor = (key = '', design) => (design != null || /^[0-9a-f-]{20,}$/i.test(String(key))
  ? personTone({ id: String(key), stick_figure: design })
  : FACE_TONES[[...String(key)].reduce((n, ch) => n + ch.charCodeAt(0), 0) % FACE_TONES.length]);

function Avatar({ name, id, size = 'md' }) {
  return <span className={`tf-mgr-avatar is-${size} tone-${toneFor(id || name)}`} title={name} aria-hidden="true">{initials(name)}</span>;
}

function Tile({ label, value, icon: Icon, tone = 'white', onClick, active }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} className={`tf-mgr-tile tone-${tone}${active ? ' is-active' : ''}`} onClick={onClick} aria-pressed={onClick ? !!active : undefined}>
      <span className="tf-mgr-tile-top">
        <span className="tf-mgr-chip">{Icon && <Icon size={16} aria-hidden="true" />}</span>
        <span className="tf-mgr-tile-label">{label}</span>
        {onClick && <ArrowUpRight size={15} className="tf-mgr-tile-arrow" aria-hidden="true" />}
      </span>
      <span className="tf-mgr-tile-value">{value}</span>
    </Tag>
  );
}

function Intro({ children, action }) {
  return (
    <div className="tf-mgr-intro">
      <p>{children}</p>
      {action}
    </div>
  );
}

function Empty({ icon: Icon = CheckCircle2, title, children }) {
  return (
    <div className="tf-mgr-empty">
      <span className="tf-mgr-chip tone-lime"><Icon size={18} aria-hidden="true" /></span>
      <strong>{title}</strong>
      {children && <span>{children}</span>}
    </div>
  );
}

function dueText(ymd, status) {
  if (status === 'completed') return { text: 'Done', late: false };
  if (!ymd) return { text: 'No due date', late: false };
  const today = localYmd();
  const d = String(ymd).slice(0, 10);
  if (d < today) return { text: 'Overdue', late: true };
  const diff = Math.round((new Date(`${d}T00:00:00`) - new Date(`${today}T00:00:00`)) / 864e5);
  if (diff === 0) return { text: 'Due today', late: false };
  if (diff === 1) return { text: 'Due tomorrow', late: false };
  return { text: `Due ${new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`, late: false };
}

const assigneeIdsOf = (t) => (t.assignee_ids?.length ? t.assignee_ids : [t.assignee_id]).filter(Boolean);

const STATUS_TEXT = {
  pending: 'To do', in_progress: 'In progress', submitted: 'Waiting for review', completed: 'Completed',
  blocked: 'Blocked', rejected: 'Sent back', changes_requested: 'Changes asked for',
};
const PRIORITY_TEXT = { high: 'High priority', medium: 'Medium priority', low: 'Low priority' };

/** One teammate's task as a calm card: who and where it stands, the task, any note, and Edit / Open along the bottom. */
function TaskCard({ task, profileById, onOpen, onEdit }) {
  const ids = assigneeIdsOf(task);
  const names = ids.map((id) => profileById[id] || 'Unknown');
  const due = dueText(task.due_date, task.status);
  const priority = String(task.priority || '').toLowerCase();
  const status = String(task.status || 'pending');
  const sentBack = status === 'rejected' || status === 'changes_requested';
  const note = status === 'submitted' ? task.submission_notes : sentBack ? task.approval_notes : '';
  return (
    <article className="tf-apv-card">
      <header className="tf-apv-card-head">
        {ids.length ? <Avatar id={ids[0]} name={names[0]} /> : <span className="tf-mgr-avatar is-md is-more"><UserRound size={14} /></span>}
        <span className="tf-apv-who">
          <strong>{names.join(', ') || 'Unassigned'}</strong>
          <span className={`tf-apv-status is-${status}`}>{STATUS_TEXT[status] || status.replace(/_/g, ' ')}</span>
        </span>
      </header>
      <button type="button" className="tf-apv-card-title" onClick={() => onOpen(task)}>{task.title}</button>
      {note && (
        <div className="tf-apv-card-note">
          <span>{sentBack ? 'Changes asked for' : 'Their note'}</span>
          <p>{note}</p>
        </div>
      )}
      <div className="tf-apv-card-facts">
        {PRIORITY_TEXT[priority] && <span className={`tf-apv-prio is-${priority}`}>{PRIORITY_TEXT[priority]}</span>}
        <span className={`tf-apv-due${due.late ? ' is-late' : ''}`}><Clock size={12} aria-hidden="true" /> {due.text}</span>
      </div>
      <div className="tf-apv-card-actions">
        {onEdit
          ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(task)}><Pencil size={14} aria-hidden="true" /> Edit</button>
          : <span />}
        <button type="button" className={`btn btn-sm tf-apv-approve tone-${toneFor(ids[0] || names[0])}`} onClick={() => onOpen(task)}>
          <ArrowUpRight size={14} aria-hidden="true" /> Open
        </button>
      </div>
    </article>
  );
}

/* ── Teams ───────────────────────────────────────────────────────────────────────────────────────────────────── */

function MemberPicker({ people, value, onChange }) {
  if (!people.length) return <div className="tf-mgr-muted">There are no employees in this workspace yet. Add one with “Add user” at the top of this page.</div>;
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="tf-mgr-picker">
      {people.map((p) => {
        const on = value.includes(p.id);
        return (
          <label key={p.id} className={`tf-mgr-pick${on ? ' is-on' : ''}`} title={p.email}>
            <input type="checkbox" checked={on} onChange={() => toggle(p.id)} />
            <Avatar id={p.id} name={p.full_name || p.email} size="sm" />
            <span>{p.full_name || p.email}</span>
            {on && <Check size={13} className="tf-mgr-pick-check" aria-hidden="true" />}
          </label>
        );
      })}
    </div>
  );
}

function TeamEditor({ team, people, onCancel, onSaved }) {
  const [name, setName] = useState(team?.name || '');
  const [members, setMembers] = useState(team ? team.members.map((m) => m.id) : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(e) {
    e.preventDefault();
    if (!name.trim()) { setError('Enter a team name.'); return; }
    setBusy(true);
    setError('');
    try {
      if (team) await api.patch(`/manager/teams/${team.id}`, { name: name.trim(), member_ids: members });
      else await api.post('/manager/teams', { name: name.trim(), member_ids: members });
      await onSaved();
    } catch (err) {
      setError(errText(err, 'Could not save the team.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="tf-mgr-panel tf-mgr-editor">
      <strong className="tf-mgr-panel-title">{team ? 'Edit team' : 'New team'}</strong>
      <div className="form-group">
        <label className="form-label" htmlFor="team-name">Team name</label>
        <input id="team-name" className="input" value={name} maxLength={80} placeholder="e.g. Design, Sales" onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="form-group">
        <label className="form-label">Members <span className="tf-mgr-muted">({members.length} selected)</span></label>
        <MemberPicker people={people} value={members} onChange={setMembers} />
      </div>
      {error && <div className="form-error">{error}</div>}
      <div className="tf-mgr-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? <span className="spinner" /> : team ? 'Save team' : 'Create team'}</button>
      </div>
    </form>
  );
}

const OPEN_STATUSES = ['pending', 'in_progress', 'blocked', 'rejected', 'changes_requested'];

const TEAM_CARD_MEMBERS = 5; // a card lists the first five; "View all" opens everyone in a pop-up

/** A team's numbers: open tasks, tasks waiting for the manager, and each member's open work. */
function teamWork(team, tasks) {
  const ids = team.members.map((m) => m.id);
  const theirs = tasks.filter((t) => assigneeIdsOf(t).some((id) => ids.includes(id)));
  return {
    open: theirs.filter((t) => OPEN_STATUSES.includes(t.status)).length,
    waiting: theirs.filter((t) => t.status === 'submitted' && t.review_stage === 'manager').length,
    openFor: (id) => theirs.filter((t) => assigneeIdsOf(t).includes(id) && OPEN_STATUSES.includes(t.status)).length,
  };
}

function MemberRow({ member, openCount, action = null }) {
  const name = member.full_name || member.email;
  return (
    <li>
      <Avatar id={member.id} name={name} size="sm" />
      <span className="tf-team-member-name" title={name}>{name}</span>
      {openCount !== undefined && <span className="tf-team-member-load">{openCount ? `${openCount} open` : 'Free'}</span>}
      {action}
    </li>
  );
}

/** Closes on Escape and returns focus to where it was when the pop-up closes. */
function useDialog(open, onClose) {
  useEffect(() => {
    if (!open) return undefined;
    const before = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); before?.focus?.(); };
  }, [open, onClose]);
}

/**
 * Everyone in a team, with a search box, in a pop-up. Members can be removed here, and "Add people" lists everyone
 * else in the workspace to add. Each change saves straight away; a removal can be undone from the note it leaves.
 */
function TeamMembersModal({ team, people = [], tasks, onClose, onChanged }) {
  const [query, setQuery] = useState('');
  const [members, setMembers] = useState(team?.members || []);
  const [adding, setAdding] = useState(false); // showing people to add instead of the members
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [undo, setUndo] = useState(null); // the person just removed, for "Undo"
  useEffect(() => { setMembers(team?.members || []); setAdding(false); setQuery(''); setError(''); setUndo(null); }, [team]);
  useDialog(Boolean(team), onClose);
  if (!team) return null;
  const sample = String(team.id).startsWith('dm-'); // the demo team: changes stay on this screen

  async function save(next, personId) {
    setBusyId(personId);
    setError('');
    const before = members;
    setMembers(next);
    try {
      if (!sample) await api.patch(`/manager/teams/${team.id}`, { member_ids: next.map((m) => m.id) });
      onChanged?.();
      return true;
    } catch (err) {
      setMembers(before);
      setError(errText(err, 'Could not save the team. Try again.'));
      return false;
    } finally {
      setBusyId(null);
    }
  }
  const remove = async (m) => { if (await save(members.filter((x) => x.id !== m.id), m.id)) setUndo(m); };
  const add = async (m) => { if (await save([...members, m], m.id)) setUndo(null); };

  const { openFor } = teamWork({ ...team, members }, tasks);
  const q = query.trim().toLowerCase();
  const matches = (m) => !q || `${m.full_name || ''} ${m.email || ''}`.toLowerCase().includes(q);
  const inTeam = new Set(members.map((m) => m.id));
  const list = adding ? people.filter((p) => !inTeam.has(p.id) && matches(p)) : members.filter(matches);
  const nameOf = (m) => m.full_name || m.email;
  return (
    <div className="overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal tf-team-modal" role="dialog" aria-modal="true" aria-labelledby="team-members-title">
        <header className="tf-team-modal-head">
          <div>
            <h2 id="team-members-title">{adding ? `Add people to ${team.name}` : team.name}</h2>
            <p>{members.length} member{members.length === 1 ? '' : 's'}</p>
          </div>
          <div className="tf-team-modal-tools">
            {adding
              ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setAdding(false); setQuery(''); }}>Done</button>
              : <button type="button" className="btn btn-primary btn-sm" onClick={() => { setAdding(true); setQuery(''); setUndo(null); }}><UserPlus size={14} aria-hidden="true" /> Add people</button>}
            <button type="button" className="tf-team-modal-close" onClick={onClose} aria-label="Close"><X size={18} aria-hidden="true" /></button>
          </div>
        </header>
        <label className="tf-apv-search tf-team-modal-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={adding ? 'Search people to add' : 'Search members'}
            aria-label={adding ? 'Search people to add' : 'Search members'}
            autoFocus
          />
        </label>
        {error && <div role="alert" className="form-error">{error}</div>}
        {undo && !adding && (
          <div role="status" className="tf-team-modal-note">
            Removed {nameOf(undo)} from the team.
            <button type="button" onClick={() => add(undo)} disabled={busyId === undo.id}><Undo2 size={13} aria-hidden="true" /> Undo</button>
          </div>
        )}
        {list.length ? (
          <ul className="tf-team-members tf-team-modal-list">
            {list.map((m) => (
              <MemberRow
                key={m.id}
                member={m}
                openCount={adding ? undefined : openFor(m.id)}
                action={adding ? (
                  <button type="button" className="tf-team-row-btn is-add" onClick={() => add(m)} disabled={busyId !== null} aria-label={`Add ${nameOf(m)} to the team`}>
                    <Plus size={14} aria-hidden="true" /> {busyId === m.id ? 'Adding…' : 'Add'}
                  </button>
                ) : (
                  <button type="button" className="tf-team-row-btn is-remove" onClick={() => remove(m)} disabled={busyId !== null} aria-label={`Remove ${nameOf(m)} from the team`} title="Remove from team">
                    <UserMinus size={14} aria-hidden="true" /> {busyId === m.id ? 'Removing…' : 'Remove'}
                  </button>
                )}
              />
            ))}
          </ul>
        ) : (
          <p className="tf-team-empty">
            {q ? `No one matches “${query}”.` : adding ? 'Everyone in your workspace is already in this team.' : 'No members yet. Use “Add people”.'}
          </p>
        )}
      </div>
    </div>
  );
}

/** "Are you sure?" before a team is deleted. */
function ConfirmDeleteTeam({ team, onCancel, onConfirm }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setBusy(false); setError(''); }, [team]);
  useDialog(Boolean(team) && !busy, onCancel);
  if (!team) return null;
  const n = team.members.length;
  async function go() {
    setBusy(true);
    setError('');
    try {
      await onConfirm(team);
    } catch (err) {
      setError(errText(err, 'Could not delete the team.'));
      setBusy(false);
    }
  }
  return (
    <div className="overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onCancel(); }}>
      <div className="modal tf-team-confirm" role="alertdialog" aria-modal="true" aria-labelledby="team-delete-title" aria-describedby="team-delete-text">
        <span className="tf-team-confirm-icon" aria-hidden="true"><Trash2 size={20} /></span>
        <h2 id="team-delete-title">Delete “{team.name}”?</h2>
        <p id="team-delete-text">
          Are you sure? The team will be removed. Its {n} member{n === 1 ? '' : 's'} stay in the workspace, but their work will
          no longer come to you for approval. This can’t be undone.
        </p>
        {error && <div role="alert" className="form-error">{error}</div>}
        <div className="tf-team-confirm-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} disabled={busy} autoFocus>Cancel</button>
          <button type="button" className="btn btn-sm tf-team-confirm-delete" onClick={go} disabled={busy}>
            <Trash2 size={14} aria-hidden="true" /> {busy ? 'Deleting…' : 'Yes, delete team'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** A team as a calm card: name and size, its first five members with their open work, and Delete / Edit team along the bottom. */
function TeamCard({ team, tone, tasks, onEdit, onDelete, onViewAll }) {
  const { open, waiting, openFor } = teamWork(team, tasks);
  const shown = team.members.slice(0, TEAM_CARD_MEMBERS);
  const more = team.members.length - shown.length;
  return (
    <article className={`tf-apv-card tf-team-card tone-${tone}`}>
      <header className="tf-apv-card-head">
        <span className={`tf-mgr-chip tone-${tone} tf-team-chip`}><UsersRound size={18} aria-hidden="true" /></span>
        <span className="tf-apv-who">
          <strong className="tf-team-name" title={team.name}>{team.name}</strong>
          <span>{team.members.length} member{team.members.length === 1 ? '' : 's'}</span>
        </span>
      </header>
      <div className="tf-team-stats">
        <span><b>{open}</b> open task{open === 1 ? '' : 's'}</span>
        <span className={waiting ? 'is-waiting' : ''}><b>{waiting}</b> waiting for you</span>
      </div>
      {team.members.length ? (
        <>
          <ul className="tf-team-members">
            {shown.map((m) => <MemberRow key={m.id} member={m} openCount={openFor(m.id)} />)}
          </ul>
          {more > 0 && (
            <button type="button" className="tf-team-viewall" onClick={onViewAll}>
              View all {team.members.length} members <span aria-hidden="true">→</span>
            </button>
          )}
        </>
      ) : <p className="tf-team-empty">No members yet. Use Edit team to add people.</p>}
      <div className="tf-apv-card-actions">
        <button type="button" className="btn btn-ghost btn-sm tf-team-delete" onClick={onDelete}><Trash2 size={14} aria-hidden="true" /> Delete</button>
        <button type="button" className={`btn btn-sm tf-apv-approve tone-${tone}`} onClick={onEdit}><Pencil size={14} aria-hidden="true" /> Edit team</button>
      </div>
    </article>
  );
}

const NEW_USER_ANCHOR = 'tf-new-user';

/** Teams and the people in them, on one page: make and edit teams, and add new employees (optionally straight into a team). */
export function TeamsPage({ data, tasks = [], startAdding = false }) {
  const { teams, people = [], loading, error, refetch } = data;
  const [editing, setEditing] = useState(null); // null | 'new' | team
  const [adding, setAdding] = useState(startAdding); // the new-user form is open
  const [notice, setNotice] = useState('');
  const [viewing, setViewing] = useState(null); // team whose members are open in the pop-up
  const [deleting, setDeleting] = useState(null); // team waiting for "are you sure?"
  const closeViewing = useCallback(() => setViewing(null), []);
  const closeDeleting = useCallback(() => setDeleting(null), []);
  const inTeams = useMemo(() => new Set(teams.flatMap((t) => t.members.map((m) => m.id))), [teams]);
  const loose = people.filter((p) => !inTeams.has(p.id));

  // Opening the form brings it into view and puts the cursor in its first field.
  useEffect(() => {
    if (!adding || loading) return undefined;
    const t = window.setTimeout(() => {
      document.getElementById(NEW_USER_ANCHOR)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      document.getElementById(`${NEW_USER_ANCHOR}-name`)?.focus({ preventScroll: true });
    }, 120);
    return () => window.clearTimeout(t);
  }, [adding, loading]);

  const startTeam = () => { setNotice(''); setAdding(false); setEditing('new'); };
  const startUser = () => { setNotice(''); setEditing(null); setAdding(true); };
  const createUser = async (payload) => {
    const { data: res } = await api.post('/manager/users', payload);
    await refetch();
    return res;
  };

  // Runs after "Yes, delete team" in the pop-up; an error is shown inside the pop-up.
  async function remove(team) {
    if (String(team.id).startsWith('dm-')) throw new Error('This is the sample team from demo mode, so it can’t be deleted.');
    await api.delete(`/manager/teams/${team.id}`);
    setDeleting(null);
    setNotice(`Team “${team.name}” deleted.`);
    await refetch();
  }

  if (loading) return <div className="spinner" style={{ width: 22, height: 22 }} />;
  return (
    <div className="tf-mgr-page">
      <Intro
        action={(
          <div className="tf-mgr-intro-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={startTeam} disabled={editing === 'new'}><Plus size={14} /> New team</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={startUser} disabled={adding}><UserPlus size={14} /> Add user</button>
          </div>
        )}
      >
        Your teams and the people in them. Work they submit comes to you for approval before it reaches an admin.
      </Intro>
      <div className="tf-mgr-tiles">
        <Tile label="Teams" value={teams.length} icon={UsersRound} tone="ink" />
        <Tile label="People in your teams" value={inTeams.size} icon={Users} tone="lavender" />
        <Tile label="Not in a team yet" value={loose.length} icon={UserRound} tone="sky" />
      </div>
      {error && <div role="alert" className="form-error">{error}</div>}
      {notice && <div role="status" className="tf-mgr-notice">{notice}</div>}
      {adding && (
        <NewUserForm
          id={NEW_USER_ANCHOR}
          teams={teams}
          onBack={() => setAdding(false)}
          backLabel="Close"
          onCreate={createUser}
        />
      )}
      {editing && (
        <TeamEditor
          key={editing === 'new' ? 'new' : editing.id}
          team={editing === 'new' ? null : editing}
          people={people}
          onCancel={() => setEditing(null)}
          onSaved={async () => { setEditing(null); setNotice('Team saved.'); await refetch(); }}
        />
      )}
      {!teams.length && !editing && !error && (
        <Empty icon={UsersRound} title="You haven’t made a team yet.">Create one with “New team”, or add a person first with “Add user”.</Empty>
      )}
      <div className="tf-apv-grid tf-team-grid">
        {teams.map((t, i) => (
          <TeamCard
            key={t.id}
            team={t}
            tone={TONES[i % TONES.length]}
            tasks={tasks}
            onEdit={() => { setNotice(''); setAdding(false); setEditing(t); }}
            onDelete={() => { setNotice(''); setDeleting(t); }}
            onViewAll={() => setViewing(t)}
          />
        ))}
      </div>
      {loose.length > 0 && (
        <section className="tf-mgr-panel tf-team-loose" aria-labelledby="team-loose-title">
          <strong id="team-loose-title" className="tf-mgr-panel-title">Not in a team yet <span className="tf-mgr-count">{loose.length}</span></strong>
          <p className="tf-mgr-muted">Use “Edit team” on a team to add them, so their work comes to you for approval.</p>
          <ul>
            {loose.map((p) => (
              <li key={p.id}><Avatar id={p.id} name={p.full_name || p.email} size="sm" /> <span>{p.full_name || p.email}</span></li>
            ))}
          </ul>
        </section>
      )}
      <TeamMembersModal team={viewing} people={people} tasks={tasks} onClose={closeViewing} onChanged={refetch} />
      <ConfirmDeleteTeam team={deleting} onCancel={closeDeleting} onConfirm={remove} />
    </div>
  );
}

/* ── Approvals ───────────────────────────────────────────────────────────────────────────────────────────────── */


/** Submitted work waiting on this manager, then what they've already passed to the admin. */
/** "50 min ago", "3 h ago", "2 days ago" for a timestamp, measured against `now`. */
function ago(iso, now) {
  if (!iso) return '';
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

/** A clock that ticks once a minute, so "waiting 3 h" stays true while the page is open. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);
  return now;
}

const waitText = (mins) => {
  if (mins < 60) return `${Math.max(1, mins)} min`;
  if (mins < 1440) return `${Math.round(mins / 60)} h`;
  const days = Math.round(mins / 1440);
  return `${days} day${days === 1 ? '' : 's'}`;
};

/** One submission as a calm card: who and when, the task, their note, and the two review buttons along the bottom. */
function ReviewCard({ task, profileById, now, mode, onOpen, onApprove, onSendBack }) {
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const ids = assigneeIdsOf(task);
  const names = ids.map((id) => profileById[id] || 'Unknown');
  const due = dueText(task.due_date, task.status);
  const priority = String(task.priority || '').toLowerCase();

  const run = async (kind, fn) => {
    setBusy(kind);
    setError('');
    try { await fn(); } catch (err) { setError(errText(err, 'That did not work. Try again.')); setBusy(''); }
  };
  const cancel = () => { setSending(false); setNote(''); };

  let when = `Submitted ${ago(task.updated_at || task.created_at, now)}`;
  if (mode === 'admin') when = `You approved ${ago(task.manager_approved_at || task.updated_at, now)}`;
  if (mode === 'back') when = `Sent back ${ago(task.updated_at, now)}`;
  const noteText = mode === 'waiting' ? task.submission_notes : task.approval_notes;
  const noteLabel = { waiting: 'Their note', admin: 'Your note', back: 'Changes asked for' }[mode];

  return (
    <article className={`tf-apv-card${sending ? ' is-sending' : ''}`}>
      <header className="tf-apv-card-head">
        {ids.length ? <Avatar id={ids[0]} name={names[0]} /> : <span className="tf-mgr-avatar is-md is-more"><UserRound size={14} /></span>}
        <span className="tf-apv-who">
          <strong>{names.join(', ') || 'Unassigned'}</strong>
          <span>{when}</span>
        </span>
        <button type="button" className="tf-mgr-icon" aria-label={`Open ${task.title}`} title="Open task" onClick={() => onOpen(task)}>
          <ArrowUpRight size={15} />
        </button>
      </header>

      <button type="button" className="tf-apv-card-title" onClick={() => onOpen(task)}>{task.title}</button>

      {noteText && (
        <div className="tf-apv-card-note">
          <span>{noteLabel}</span>
          <p>{noteText}</p>
        </div>
      )}

      <div className="tf-apv-card-facts">
        {PRIORITY_TEXT[priority] && <span className={`tf-apv-prio is-${priority}`}>{PRIORITY_TEXT[priority]}</span>}
        <span className={`tf-apv-due${due.late ? ' is-late' : ''}`}><Clock size={12} aria-hidden="true" /> {due.text}</span>
      </div>

      {mode === 'waiting' && !sending && (
        <div className="tf-apv-card-actions">
          <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => setSending(true)}>
            <Undo2 size={14} aria-hidden="true" /> Send back
          </button>
          <button type="button" className={`btn btn-sm tf-apv-approve tone-${toneFor(ids[0] || names[0])}`} disabled={!!busy} onClick={() => run('approve', () => onApprove(task))}>
            <Check size={14} aria-hidden="true" /> {busy === 'approve' ? 'Approving…' : 'Approve'}
          </button>
        </div>
      )}

      {sending && (
        <form className="tf-apv-sendback" onSubmit={(e) => { e.preventDefault(); if (note.trim()) run('send', () => onSendBack(task, note.trim())); }}>
          <label htmlFor={`sb-${task.id}`}>What needs to change?</label>
          <textarea
            id={`sb-${task.id}`}
            rows={3}
            autoFocus
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') cancel(); }}
            placeholder={`${names[0] ? names[0].split(' ')[0] : 'They'} will see this note.`}
          />
          <div className="tf-apv-card-actions">
            <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} onClick={cancel}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={!note.trim() || !!busy}>
              <Undo2 size={14} aria-hidden="true" /> {busy === 'send' ? 'Sending…' : 'Send back'}
            </button>
          </div>
        </form>
      )}
      {error && <p className="tf-apv-error" role="alert">{error}</p>}
    </article>
  );
}

const APPROVAL_SORTS = [
  { value: 'oldest', label: 'Waiting longest' },
  { value: 'due', label: 'Due soonest' },
];

/** Work your teams have submitted: approve it on to an admin, or send it back with a note, without opening each task. */
export function ApprovalsPage({ tasks: givenTasks, profileById, onOpen, currentUserId, memberIds = [], approveTask, requestTaskChanges }) {
  const now = useNow();
  // Sample tasks (demo: true, see managerDemoData.js) are not on the server, so decisions on them are kept here only.
  const [demoChanges, setDemoChanges] = useState({});
  const tasks = useMemo(
    () => givenTasks.map((t) => (demoChanges[t.id] ? { ...t, ...demoChanges[t.id] } : t)),
    [givenTasks, demoChanges],
  );
  const changeDemo = (id, patch) => setDemoChanges((prev) => ({ ...prev, [id]: { ...patch, updated_at: new Date().toISOString() } }));
  const [view, setView] = useState('waiting');
  const [query, setQuery] = useState('');
  const [person, setPerson] = useState('all');
  const [sort, setSort] = useState('oldest');
  const [done, setDone] = useState('');

  const inTeam = useCallback((t) => {
    const ids = assigneeIdsOf(t);
    return memberIds.length ? ids.some((id) => memberIds.includes(id) && id !== currentUserId) : !ids.includes(currentUserId);
  }, [memberIds, currentUserId]);

  // inTeam: a manager never reviews their own submission (the server sends those straight to an admin).
  const waiting = tasks.filter((t) => t.status === 'submitted' && t.review_stage === 'manager' && inTeam(t));
  const withAdmin = tasks.filter((t) => t.status === 'submitted' && t.review_stage === 'admin' && t.manager_approved_by === currentUserId);
  const sentBack = tasks.filter((t) => ['rejected', 'changes_requested'].includes(t.status) && t.approval_notes && inTeam(t));
  const oldest = waiting.reduce((min, t) => Math.min(min, new Date(t.updated_at || t.created_at || now).getTime()), now);
  const longest = waiting.length ? waitText(Math.round((now - oldest) / 60000)) : '—';

  const lists = { waiting, admin: withAdmin, back: sentBack };
  const source = lists[view];
  const people = [...new Set(source.flatMap(assigneeIdsOf))]
    .map((id) => ({ value: id, label: profileById[id] || 'Unknown' }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const q = query.trim().toLowerCase();
  const shown = source
    .filter((t) => person === 'all' || assigneeIdsOf(t).includes(person))
    .filter((t) => !q || [t.title, t.submission_notes, t.approval_notes, ...assigneeIdsOf(t).map((id) => profileById[id])]
      .some((v) => String(v || '').toLowerCase().includes(q)))
    .sort((a, b) => {
      if (view === 'waiting' && sort === 'due') return String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'));
      const at = new Date(a.updated_at || a.created_at || 0).getTime();
      const bt = new Date(b.updated_at || b.created_at || 0).getTime();
      return view === 'waiting' ? at - bt : bt - at;
    });

  const switchView = (next) => { setView(next); setPerson('all'); setDone(''); };
  const approve = async (t) => {
    if (t.demo) changeDemo(t.id, { review_stage: 'admin', manager_approved_by: currentUserId, manager_approved_at: new Date().toISOString() });
    else await approveTask(t.id, '');
    setDone(`Approved “${t.title}”. It is with an admin now.`);
  };
  const sendBack = async (t, note) => {
    if (t.demo) changeDemo(t.id, { status: 'rejected', review_stage: null, approval_notes: note });
    else await requestTaskChanges(t.id, note);
    setDone(`Sent “${t.title}” back with your note.`);
  };

  const titles = { waiting: 'Waiting for your approval', admin: 'Approved by you, with an admin', back: 'Sent back for changes' };
  const empties = {
    waiting: ['You are all caught up.', 'New submissions from your teams show up here.'],
    admin: ['Nothing is with an admin.', 'Work you approve waits here for the final approval.'],
    back: ['Nothing has been sent back.', 'Tasks returned for changes show up here until they are submitted again.'],
  };

  return (
    <div className="tf-mgr-page tf-apv">
      <Intro>Your team submits work to you first. Approve it and it goes to an admin for the final approval, or send it back with a note.</Intro>
      <div className="tf-mgr-tiles tf-apv-tiles">
        <Tile label="Waiting for you" value={waiting.length} icon={ClipboardCheck} tone={view === 'waiting' ? 'ink' : 'lime'} onClick={() => switchView('waiting')} active={view === 'waiting'} />
        <Tile label="With an admin" value={withAdmin.length} icon={Send} tone={view === 'admin' ? 'ink' : 'lavender'} onClick={() => switchView('admin')} active={view === 'admin'} />
        <Tile label="Sent back" value={sentBack.length} icon={Undo2} tone={view === 'back' ? 'ink' : 'yellow'} onClick={() => switchView('back')} active={view === 'back'} />
        <Tile label="Longest wait" value={longest} icon={Clock} tone="sky" />
      </div>

      <section className="tf-apv-section" aria-labelledby="apv-title">
        <header className="tf-apv-head">
          <h2 id="apv-title" className="tf-mgr-h2">{titles[view]} <span className="tf-mgr-count">{source.length}</span></h2>
          <div className="tf-apv-tools">
            <label className="tf-apv-search">
              <Search size={15} aria-hidden="true" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tasks, notes or people" aria-label="Search approvals" />
            </label>
            {people.length > 1 && (
              <div className="tf-apv-select">
                <SelectMenu id="apv-person" value={person} onChange={setPerson} options={[{ value: 'all', label: 'Everyone' }, ...people]} ariaLabel="Filter by teammate" />
              </div>
            )}
            {view === 'waiting' && waiting.length > 1 && (
              <div className="tf-apv-sort" role="group" aria-label="Sort">
                {APPROVAL_SORTS.map((o) => (
                  <button key={o.value} type="button" className={sort === o.value ? 'is-active' : ''} aria-pressed={sort === o.value} onClick={() => setSort(o.value)}>{o.label}</button>
                ))}
              </div>
            )}
          </div>
        </header>

        <p className="tf-apv-done" role="status" aria-live="polite">{done && <><CheckCircle2 size={15} aria-hidden="true" /> {done}</>}</p>

        {shown.length ? (
          <div className="tf-apv-grid">
            {shown.map((t) => (
              <ReviewCard key={t.id} task={t} mode={view} now={now} profileById={profileById} onOpen={onOpen} onApprove={approve} onSendBack={sendBack} />
            ))}
          </div>
        ) : source.length ? (
          <Empty icon={Search} title="Nothing matches.">Try another name or clear the search.</Empty>
        ) : (
          <Empty title={empties[view][0]}>{empties[view][1]}</Empty>
        )}
      </section>
    </div>
  );
}

/* ── Team tasks ──────────────────────────────────────────────────────────────────────────────────────────────── */

const STATUS_FILTERS = [
  { value: 'all', label: 'All', tone: 'ink' },
  { value: 'pending', label: 'To do', tone: 'sky' },
  { value: 'in_progress', label: 'In progress', tone: 'lavender' },
  { value: 'submitted', label: 'Waiting for review', tone: 'yellow' },
  { value: 'completed', label: 'Completed', tone: 'mint' },
  { value: 'blocked', label: 'Blocked', tone: 'rose' },
];

// The team as an orbit: "All teammates" in the middle, each teammate a face on the ring around it.
// Positions are percentages of a square stage, so the picture scales with its container (like the Users page).
const ORBIT_FACE = 12.5; // face diameter as a share of the stage width
const ORBIT_LABELS_UP_TO = 12; // first names under the faces while they fit; bigger teams get them on hover

const ORBIT_SHOWN = 15; // how many teammates the circle shows by default: the ones with the most tasks
const ORBIT_CHOICES = [5, 10, 15, 20, 30]; // what the "Faces in circle" picker offers
const ORBIT_ALL_UP_TO = 40; // "All" is offered while everyone still fits on the ring
const ORBIT_COUNT_KEY = 'taskflow-orbit-faces';

/** The manager's chosen number of faces, remembered in this browser. */
function useOrbitCount() {
  const [count, setCount] = useState(() => {
    try {
      const saved = window.localStorage.getItem(ORBIT_COUNT_KEY);
      if (saved === 'all') return 'all';
      const n = Number(saved);
      return ORBIT_CHOICES.includes(n) ? n : ORBIT_SHOWN;
    } catch { return ORBIT_SHOWN; }
  });
  const choose = (value) => {
    setCount(value);
    try { window.localStorage.setItem(ORBIT_COUNT_KEY, String(value)); } catch { /* storage blocked: keep it for this visit */ }
  };
  return [count, choose];
}

/** With a status picked, the people with the most tasks in it come first; otherwise the people with the most tasks. */
function byMostTasks(focus) {
  return (a, b) => (focus ? (b.byStatus?.[focus] || 0) - (a.byStatus?.[focus] || 0) : 0)
    || b.count - a.count
    || (b.count - b.done) - (a.count - a.done)
    || a.name.localeCompare(b.name);
}

/** Face size that lets `n` faces share the ring without touching (big faces for up to 15, smaller after that). */
const orbitFaceSize = (n) => Math.min(ORBIT_FACE, ((2 * Math.PI * 37) / Math.max(1, n)) * 0.82);

/** Ring sizes (radius, % of the stage) for 1, 2 and 3 rings. The inner one stays clear of the status donut. */
const ORBIT_RINGS = { 1: [37], 2: [39, 27], 3: [41, 32.5, 24] };

/** How many rings `n` faces get: one ring up to 15, two up to 24, three after that. */
const ringCountFor = (n) => (n <= 15 ? 1 : n <= 24 ? 2 : 3);

/**
 * Spreads `ranked` (busiest first) over concentric rings: as the circle shows more people, new rings form. The busiest
 * sit on the inner ring, closest to the middle; each ring gets a share of faces in step with its length, so the
 * spacing looks even. Faces share one size, small enough to fit both around each ring and between the rings.
 */
function ringsFor(ranked) {
  const n = ranked.length;
  const k = ringCountFor(n);
  if (k === 1) return { rings: [{ radius: ORBIT_RINGS[1][0], people: [...ranked].sort((x, y) => x.name.localeCompare(y.name)) }], size: orbitFaceSize(n) };
  const radii = ORBIT_RINGS[k];
  const sum = radii.reduce((a, r) => a + r, 0);
  const counts = radii.map((r) => Math.floor((n * r) / sum));
  for (let left = n - counts.reduce((a, c) => a + c, 0), j = 0; left > 0; left -= 1, j = (j + 1) % k) counts[j] += 1; // outer rings take the remainder
  const inner = [...radii].map((r, j) => ({ r, j })).sort((a, b) => a.r - b.r); // fill from the middle out
  let at = 0;
  const rings = [];
  inner.forEach(({ r, j }) => {
    const people = ranked.slice(at, at + counts[j]).sort((x, y) => x.name.localeCompare(y.name));
    at += counts[j];
    rings.push({ radius: r, people });
  });
  rings.sort((a, b) => b.radius - a.radius);
  const gap = radii[0] - radii[1];
  const size = Math.min(ORBIT_FACE, gap * 0.82, ...rings.map((g) => ((2 * Math.PI * g.radius) / Math.max(1, g.people.length)) * 0.82));
  return { rings, size };
}

/**
 * Everyone, or the `limit` people with the most tasks (the person you picked always stays in), on as many rings as
 * they need. The rest are listed beside it.
 */
function orbitLayout(people, focus, selectedId, limit) {
  const max = limit === 'all' ? people.length : limit;
  const ranked = [...people].sort(byMostTasks(focus));
  if (people.length <= max) return { ...ringsFor(ranked), rest: [], big: false };
  let shown = ranked.slice(0, max);
  const chosen = selectedId && ranked.find((p) => p.id === selectedId);
  if (chosen && !shown.includes(chosen)) shown = [...shown.slice(0, max - 1), chosen];
  const rest = ranked.filter((p) => !shown.includes(p));
  return { ...ringsFor(shown), rest, big: true };
}

/** The status mix as a conic gradient, with a hairline gap between segments. With `focus`, the other statuses fade. */
function statusDonut(parts, focus) {
  const total = parts.reduce((n, p) => n + p.count, 0);
  if (!total) return 'var(--tt-track)';
  const gap = parts.filter((p) => p.count).length > 1 ? 1.4 : 0;
  let at = 0;
  const stops = [];
  parts.forEach((p) => {
    if (!p.count) return;
    const end = at + (p.count / total) * 360;
    const color = focus && p.value !== focus ? `color-mix(in srgb, var(--tt-${p.tone}) 22%, transparent)` : `var(--tt-${p.tone})`;
    stops.push(`${color} ${at.toFixed(2)}deg ${Math.max(at, end - gap).toFixed(2)}deg`, `transparent ${Math.max(at, end - gap).toFixed(2)}deg ${end.toFixed(2)}deg`);
    at = end;
  });
  return `conic-gradient(from -90deg, ${stops.join(', ')})`;
}

/** A small "i" button that shows help text on hover, focus or tap, and closes on Escape or a click elsewhere. */
function InfoTip({ label = 'How this works', children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <span ref={ref} className={`tf-info${open ? ' is-open' : ''}`}>
      <button type="button" className="tf-info-btn" aria-label={label} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Info size={14} strokeWidth={2.2} aria-hidden="true" />
      </button>
      <span className="tf-info-pop" role="tooltip">{children}</span>
    </span>
  );
}

function TeamOrbit({ teammates, total, member, onMember, status, onStatus, onClearStatus = onStatus, statusCount, done }) {
  const focusValue = status !== 'all' ? status : null;
  const [faceCount, setFaceCount] = useOrbitCount();
  const { rings, size, rest, big } = useMemo(() => orbitLayout(teammates, focusValue, member, faceCount), [teammates, focusValue, member, faceCount]);
  const shownCount = rings.reduce((n, r) => n + r.people.length, 0);
  // Picker choices: the sizes smaller than the team, plus "All" while everyone fits on the ring.
  const countChoices = [
    ...ORBIT_CHOICES.filter((n) => n < teammates.length).map((n) => ({ value: n, label: String(n) })),
    ...(teammates.length <= ORBIT_ALL_UP_TO ? [{ value: 'all', label: `All ${teammates.length}` }] : []),
  ];
  const activeCount = faceCount === 'all' || faceCount >= teammates.length ? (teammates.length <= ORBIT_ALL_UP_TO ? 'all' : faceCount) : faceCount;
  const haloWidth = rings[0].radius * 2 + size + 6; // percent of the stage
  const teamLabel = teammates.length === 1 ? '1 teammate' : `All ${teammates.length} teammates`;
  const selected = teammates.find((p) => p.id === member);
  const shownTotal = statusCount('all');
  const pct = shownTotal ? Math.round((done / shownTotal) * 100) : 0;
  const parts = STATUS_FILTERS.filter((s) => s.value !== 'all').map((s) => ({ value: s.value, tone: s.tone, count: statusCount(s.value) }));
  // A picked status shows in the middle of the circle (its count and name) and stays bright in the ring.
  const focus = status !== 'all' ? STATUS_FILTERS.find((s) => s.value === status) : null;
  const centerCount = focus ? statusCount(focus.value) : shownTotal;
  const labels = rings.length === 1 && teammates.length <= ORBIT_LABELS_UP_TO;
  // With a status picked, the people who have tasks in it light up and everyone else fades.
  const matches = (p) => !focus || (p.byStatus?.[focus.value] || 0) > 0;
  const matchCount = focus ? teammates.filter(matches).length : 0;
  return (
    <section className="tf-org tf-team" aria-label="Team tasks by teammate">
      <div className="tf-team-left">
      <div className={`tf-org-stage tf-team-stage${selected ? ' has-selection' : ''}${focus ? ` has-focus tone-${focus.tone}` : ''}`}>
        <span className="tf-team-halo" style={{ width: `${haloWidth}%` }} aria-hidden="true" />
        {rings.length === 1 && <span className="tf-team-orbit is-faint" style={{ width: '56%' }} aria-hidden="true" />}
        {rings.map((ring) => (
          <span key={`line-${ring.radius}`} className="tf-team-orbit" style={{ width: `${ring.radius * 2}%` }} aria-hidden="true" />
        ))}
        <span className="tf-team-donut" style={{ background: statusDonut(parts, focus?.value) }} aria-hidden="true" />

        <button
          type="button"
          className={`tf-team-center${member === 'all' && !focus ? ' is-active' : ''}${focus ? ` is-focus tone-${focus.tone}` : ''}`}
          aria-pressed={member === 'all' && !focus}
          aria-label={selected || focus ? `Show all teammates and statuses (${total} tasks)` : `${teamLabel}, ${total} tasks`}
          onClick={() => { onMember('all'); onClearStatus('all'); }}
        >
          <span className="tf-team-center-count">{centerCount}</span>
          <span className="tf-team-center-label">{focus ? focus.label : selected ? 'Show all' : shownTotal === 1 ? 'task' : 'tasks'}</span>
        </button>

        {rings.map((ring, ringIndex) => {
          const start = -90 + ringIndex * 17; // stagger the rings so faces don't line up into spokes
          return ring.people.map((p, i) => {
            const angle = ((start + (360 / ring.people.length) * i) * Math.PI) / 180;
            const x = 50 + ring.radius * Math.cos(angle);
            const y = 50 + ring.radius * Math.sin(angle);
            const share = p.count ? Math.round((p.done / p.count) * 100) : 0;
            const active = member === p.id;
            const hit = matches(p);
            const inFocus = focus ? p.byStatus?.[focus.value] || 0 : 0;
            const badge = focus ? inFocus : p.count;
            return (
              <button
                key={p.id}
                type="button"
                className={`tf-team-person tone-${toneFor(p.id || p.name, p.design)}${active ? ' is-active' : ''}${p.count ? '' : ' is-idle'}${focus ? (hit ? ' is-match' : ' is-dim') : ''}`}
                style={{ left: `${x}%`, top: `${y}%`, width: `${size}%`, '--done': `${share}%` }}
                aria-pressed={active}
                aria-label={`${p.name}: ${p.count} ${p.count === 1 ? 'task' : 'tasks'}, ${p.done} completed${focus ? `, ${inFocus} ${focus.label.toLowerCase()}` : ''}`}
                onClick={() => onMember(active ? 'all' : p.id)}
              >
                <span className="tf-team-face"><StickFigure seed={p.id || p.name} design={p.design} /></span>
                {badge > 0 && <span className="tf-team-badge" style={size < ORBIT_FACE ? { transform: `scale(${Math.max(0.55, size / ORBIT_FACE).toFixed(3)})`, transformOrigin: '100% 0' } : undefined}>{badge}</span>}
                {labels
                  ? <span className="tf-team-label" aria-hidden="true">{p.name.split(/\s+/)[0]}</span>
                  : <span className="tf-org-person-name" aria-hidden="true">{p.name}</span>}
              </button>
            );
          });
        })}
      </div>
        {rest.length > 0 && (
          <details className="tf-team-more">
          <summary>{rest.length} more {rest.length === 1 ? 'teammate' : 'teammates'}</summary>
          <div className="tf-mgr-people tf-team-rest" role="group" aria-label="More teammates">
            {rest.map((p) => (
              <button type="button" key={p.id} className={`tf-mgr-person${member === p.id ? ' is-active' : ''}`} aria-pressed={member === p.id} onClick={() => onMember(member === p.id ? 'all' : p.id)}>
                <Avatar id={p.id} name={p.name} size="sm" />
                <span>{p.name}</span><b>{p.count}</b>
              </button>
            ))}
          </div>
          </details>
        )}
      </div>

      <div className="tf-org-side tf-team-side">
        <div className="tf-org-eyebrow">Team tasks</div>
        <h2 className="tf-org-title">{selected ? selected.name : teamLabel}</h2>
        <div className="tf-team-progress" role="img" aria-label={`${pct}% of these tasks are completed`}>
          <span style={{ width: `${pct}%` }} />
        </div>
        <p className="tf-team-meta">
          <b>{shownTotal}</b> {shownTotal === 1 ? 'task' : 'tasks'} <span aria-hidden="true">·</span> <b>{done}</b> completed <span aria-hidden="true">·</span> {pct}% done
        </p>
        <ul className="tf-team-statuses" aria-label="Filter by status">
          {STATUS_FILTERS.map((s) => {
            const n = statusCount(s.value);
            return (
              <li key={s.value} className={`tone-${s.tone}`}>
                <button type="button" className={status === s.value ? 'is-active' : ''} aria-pressed={status === s.value} onClick={() => onStatus(s.value)}>
                  <span className="tf-team-dot" aria-hidden="true" />
                  <span className="tf-team-status-label">{s.label}</span>
                  {s.value !== 'all' && <span className="tf-team-share" aria-hidden="true"><i style={{ width: `${shownTotal ? (n / shownTotal) * 100 : 0}%` }} /></span>}
                  <span className="tf-team-status-count">{n}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {focus && (
          <p className="tf-team-match" role="status">
            <b>{matchCount}</b> of {teammates.length} {teammates.length === 1 ? 'teammate has' : 'teammates have'} tasks {focus.value === 'submitted' ? 'waiting for review' : focus.label.toLowerCase()}. They’re highlighted in the circle.
          </p>
        )}
        {teammates.length > ORBIT_CHOICES[0] && countChoices.length > 1 && (
          <div className="tf-team-count">
            <span className="tf-team-count-head">
              <span id="team-count-label" className="tf-team-count-label">Faces in circle</span>
              <InfoTip label="How the circle works">
                          {selected || focus ? 'Tap the middle of the circle to see everyone again.' : 'Tap a face to see one person’s work. Its black ring fills as they finish tasks.'}
                          {rings.length > 1 && ' The busiest sit on the inner ring, closest to the middle.'}
                          {big && ` The circle shows the ${shownCount} ${focus ? `with the most tasks ${focus.value === 'submitted' ? 'waiting for review' : focus.label.toLowerCase()}` : 'with the most tasks'}; the other ${rest.length} are below.`}
              </InfoTip>
            </span>
            <div className="tf-team-count-options" role="radiogroup" aria-labelledby="team-count-label">
              {countChoices.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={activeCount === c.value}
                  className={activeCount === c.value ? 'is-active' : ''}
                  onClick={() => setFaceCount(c.value)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {!(teammates.length > ORBIT_CHOICES[0] && countChoices.length > 1) && (
          <div className="tf-team-count is-help">
            <span className="tf-team-count-head">
              <span className="tf-team-count-label">How it works</span>
              <InfoTip label="How the circle works">
                          {selected || focus ? 'Tap the middle of the circle to see everyone again.' : 'Tap a face to see one person’s work. Its black ring fills as they finish tasks.'}
                          {rings.length > 1 && ' The busiest sit on the inner ring, closest to the middle.'}
                          {big && ` The circle shows the ${shownCount} ${focus ? `with the most tasks ${focus.value === 'submitted' ? 'waiting for review' : focus.label.toLowerCase()}` : 'with the most tasks'}; the other ${rest.length} are below.`}
              </InfoTip>
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

/** Everything assigned to your teammates, filtered by person and status so a big team isn't one long list. */
export function AssignTaskPage({ tasks, memberIds, profileById, designById = {}, onNewTask, onOpen, onEdit, currentUserId }) {
  const [member, setMember] = useState('all');
  const [status, setStatus] = useState('all');
  const teamTasks = useMemo(
    () => tasks.filter((t) => assigneeIdsOf(t).some((id) => memberIds.includes(id) && id !== currentUserId)),
    [tasks, memberIds, currentUserId],
  );
  const teammates = useMemo(() => memberIds
    .filter((id) => id !== currentUserId)
    .map((id) => {
      const mine = teamTasks.filter((t) => assigneeIdsOf(t).includes(id));
      const byStatus = {};
      mine.forEach((t) => { byStatus[t.status] = (byStatus[t.status] || 0) + 1; });
      return { id, name: profileById[id] || 'Unknown', design: designById[id], count: mine.length, done: byStatus.completed || 0, byStatus };
    })
    .sort((a, b) => a.name.localeCompare(b.name)), [memberIds, teamTasks, profileById, designById, currentUserId]);
  const [query, setQuery] = useState('');
  const forMember = teamTasks.filter((t) => member === 'all' || assigneeIdsOf(t).includes(member));
  const q = query.trim().toLowerCase();
  const shown = forMember
    .filter((t) => status === 'all' || t.status === status)
    .filter((t) => !q || [t.title, t.description, ...assigneeIdsOf(t).map((id) => profileById[id])].some((v) => String(v || '').toLowerCase().includes(q)));
  const listTitle = `${member === 'all' ? (teammates.length === 1 ? '1 teammate' : `All ${teammates.length} teammates`) : (profileById[member] || 'Teammate').split(' ')[0] + '’s tasks'}${status === 'all' ? '' : ` · ${STATUS_TEXT[status] || status}`}`;
  const statusCount = (value) => (value === 'all' ? forMember.length : forMember.filter((t) => t.status === value).length);

  return (
    <div className="tf-mgr-page">
      <Intro action={<button type="button" className="btn btn-primary btn-sm" onClick={onNewTask} disabled={!memberIds.length}><Plus size={14} /> Assign task</button>}>
        {memberIds.length ? 'See what your teammates are working on, and give a task to anyone in your teams.' : 'Make a team first, then you can assign tasks to its members.'}
      </Intro>
      {teamTasks.length > 0 && (
        <TeamOrbit
          teammates={teammates}
          total={teamTasks.length}
          member={member}
          onMember={setMember}
          status={status}
          onStatus={setStatus}
          statusCount={statusCount}
          done={statusCount('completed')}
        />
      )}
      {teamTasks.length > 0 && (
        <header className="tf-apv-head">
          <h2 className="tf-mgr-h2">{listTitle} <span className="tf-mgr-count">{shown.length}</span></h2>
          <div className="tf-apv-tools">
            <label className="tf-apv-search">
              <Search size={15} aria-hidden="true" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tasks or people" aria-label="Search team tasks" />
            </label>
          </div>
        </header>
      )}
      {shown.length ? (
        <div className="tf-apv-grid">
          {shown.map((t) => <TaskCard key={t.id} task={t} profileById={profileById} onOpen={onOpen} onEdit={onEdit} />)}
        </div>
      ) : memberIds.length > 0 && (
        <Empty icon={q ? Search : ClipboardCheck} title={teamTasks.length ? 'No tasks match these filters.' : 'No tasks have been assigned to your teams yet.'}>
          {!teamTasks.length && 'Use “Assign task” to give someone their first one.'}
        </Empty>
      )}
      {!memberIds.length && <Empty icon={UsersRound} title="No teams yet.">Create a team under “Teams”, then assign work here.</Empty>}
    </div>
  );
}
