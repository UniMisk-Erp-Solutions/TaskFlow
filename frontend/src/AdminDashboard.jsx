import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus, Send, RefreshCw, Upload } from 'lucide-react';
import TaskFlowMark from './components/TaskFlowMark';
import { useGlanceTiles } from './dashboardTiles';
import CsvImportModal from './components/CsvImportModal';
import { useAuth } from './AuthContext';
import { useAppTheme } from './ThemeContext';
import ThemeToggle from './components/ThemeToggle';
import OverviewHighlights from './components/OverviewHighlights';
import MiniStat from './components/MiniStat';
import TaskViewSwitch, { TASK_VIEW_PAGES, navItemFor } from './components/TaskViewSwitch';
import { useTasks } from './useTasks';
import { useMeetings } from './useMeetings';
import { useRealtime, useLiveRefresh } from './useRealtime';
import Sidebar from './components/Sidebar';
import TaskTable from './components/TaskTable';
import TaskForm from './components/TaskForm';
import UserManagement from './components/UserManagement';
import MeetingForm from './components/MeetingForm';
import MeetingTable from './components/MeetingTable';
import CalenderView from './components/CalenderView';
import FilterBar from './components/FilterBar';
import TaskDetailModal from './components/TaskDetailModal';
import MeetingDetailModal from './components/MeetingDetailModal';
import ProjectsPanel from './components/ProjectsPanel';
import NotificationSettings from './components/NotificationSettings';
import KanbanBoard from './components/KanbanBoard';
import TimerAnalytics from './components/TimerAnalytics';
import { useProjects } from './useProjects';
import { useTaskTimers } from './useTaskTimers';
import { useStickyHeader } from './useStickyHeader';
import { homeQuip } from './headerQuips';
import api from './api';
import { preloadGoogleScript } from './lib/googleCalendar';
import { localYmd } from './lib/localDate';
import { lazy, Suspense } from 'react';
const ProfilePage = lazy(() => import('./components/ProfilePage'));
const LeavePortal = lazy(() => import('./components/LeavePortal'));
const ChatPage = lazy(() => import('./components/ChatPage'));
const FileExplorer = lazy(() => import('./components/FileExplorer'));
const AiChat = lazy(() => import('./components/AiChat'));
const WhiteboardPage = lazy(() => import('./components/WhiteboardPage'));

const FILTERS_DEFAULT = { search: '', status: '', priority: '', type: '', assignee_id: '' };

// Header titles use the sidebar's words; the three task views are one page, "Tasks".
const PAGE_TITLES = {
  tasks: 'Tasks', kanban: 'Tasks', calender: 'Tasks', meetings: 'Meetings', timer: 'Timer', projects: 'Projects', users: 'Users',
  chat: 'Chat', files: 'Files', whiteboard: 'Whiteboard', leave: 'Leave', notifications: 'Settings', profile: 'Profile',
};

function matchesAssigneeFilter(item, assigneeFilter) {
  if (!assigneeFilter) return true;
  const ids = item.assignee_ids?.length
    ? item.assignee_ids
    : item.assignee_id
      ? [item.assignee_id]
      : [];
  return ids.includes(assigneeFilter);
}

export default function AdminDashboard() {
  useEffect(() => { preloadGoogleScript(); }, []);
  const { profile } = useAuth();
  useAppTheme();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { tasks, loading, refetch, createTask, updateStatus, moveTaskBoard, deleteTask, updateTask, submitTask, approveTask, requestTaskChanges, getTaskHistory } = useTasks();
  const {
    meetings,
    loading: meetingsLoading,
    refetch: refetchMeetings,
    createMeeting,
    updateStatus: updateMeetingStatus,
    deleteMeeting,
    updateMeeting,
    submitMeeting,
    approveMeeting,
    requestMeetingChanges,
    getMeetingHistory,
  } = useMeetings();

  const { projects, archivedProjects, refetch: refetchProjects, createProject, updateProject, archiveProject, restoreProject, getProgress, loading: projectsLoading } = useProjects();
  const taskTimers = useTaskTimers();
  const subnavClass = useStickyHeader(); // the top bar stays pinned on wider screens; on phones it scrolls away with the page
  const glanceTiles = useGlanceTiles('admin'); // the boxes this person chose in Settings, for this screen size
  const refreshTimers = taskTimers.refetch;
  const [refreshKey, setRefreshKey] = useState(0); // bumping it remounts the open tab so every tab reloads its own data
  const [refreshing, setRefreshing] = useState(false);
  async function refreshAll() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.allSettled([refetch({ silent: true }), refetchMeetings(), refetchProjects({ silent: true }), refreshTimers?.()]);
    } finally {
      setRefreshKey((k) => k + 1);
      setRefreshing(false);
    }
  }

  const routeSegment = pathname.split('/').filter(Boolean).at(-1);
  const page = routeSegment === 'calendar' ? 'calender' : routeSegment === 'settings' ? 'notifications' : routeSegment;
  // Overview is the home screen: on phones only it gets the glow, the big greeting and a friendly line (headerQuips.js).
  const quip = page === 'overview' ? homeQuip() : '';
  const validPages = ['overview', 'tasks', 'meetings', 'kanban', 'timer', 'calender', 'projects', 'users', 'chat', 'files', 'whiteboard', 'leave', 'notifications', 'profile'];
  const [showForm, setShowForm] = useState(false);
  const [showMeetingForm, setShowMeetingForm] = useState(false);
  const [taskFormKey, setTaskFormKey] = useState(0);
  const [meetingFormKey, setMeetingFormKey] = useState(0);
  const [taskFormCtx, setTaskFormCtx] = useState({ projectId: '', parentTaskId: '' });
  const [meetingFormCtx, setMeetingFormCtx] = useState({ projectId: '', parentMeetingId: '' });
  const [showAI,   setShowAI]   = useState(false);
  const [importKind, setImportKind] = useState(null); // 'task' | 'meeting' | null
  const [filters,  setFilters]  = useState(FILTERS_DEFAULT);
  const [allProfiles, setAllProfiles] = useState([]);
  const [overviewStats, setOverviewStats] = useState(null);
  const [sending,  setSending]  = useState(false);
  const [sendMsg,  setSendMsg]  = useState('');
  const [detailTask, setDetailTask] = useState(null);
  const [detailEdit, setDetailEdit] = useState(false); // open the task window straight in edit mode
  const [detailMeeting, setDetailMeeting] = useState(null);

  const profileById = useMemo(() => {
    const m = {};
    if (profile?.id) m[profile.id] = profile.full_name || profile.email;
    (allProfiles || []).forEach((p) => {
      m[p.id] = p.full_name || p.email;
    });
    return m;
  }, [profile, allProfiles]);

  useEffect(() => {
    if (!validPages.includes(page)) navigate('/admin/overview', { replace: true });
  }, [page, navigate]);

  function navigateToPage(nextPage) {
    const segment = nextPage === 'calender' ? 'calendar' : nextPage === 'notifications' ? 'settings' : nextPage;
    navigate(`/admin/${segment}`);
  }

  function launchTaskForm(ctx = {}) {
    setTaskFormCtx({ projectId: ctx.projectId || '', parentTaskId: ctx.parentTaskId || '' });
    setTaskFormKey((k) => k + 1);
    setShowForm(true);
  }

  function launchMeetingForm(ctx = {}) {
    setMeetingFormCtx({ projectId: ctx.projectId || '', parentMeetingId: ctx.parentMeetingId || '' });
    setMeetingFormKey((k) => k + 1);
    setShowMeetingForm(true);
  }

  useRealtime('tasks', useCallback(() => refetch({ silent: true }), [refetch]));
  useRealtime('meetings', useCallback(() => refetchMeetings(), [refetchMeetings]));
  useRealtime('task_assignees', useCallback(() => refetch({ silent: true }), [refetch]));
  useLiveRefresh(useCallback(() => { void refetch({ silent: true }); void refetchProjects({ silent: true }); void refreshTimers?.(); }, [refetch, refetchProjects, refreshTimers]));
  useRealtime('meeting_assignees', useCallback(() => refetchMeetings(), [refetchMeetings]));

  useEffect(() => {
    if (!profile?.id) return;
    api
      .get('/auth/profiles')
      .then(({ data }) => {
        const list = data || [];
        setAllProfiles(list);
      })
      .catch(() => {
        setAllProfiles([]);
      });
  }, [profile?.id]);

  useEffect(() => {
    if (page !== 'overview' || !profile?.id) return;
    api
      .get('/admin/overview-stats')
      .then(({ data }) => setOverviewStats(data))
      .catch(() => setOverviewStats(null));
  }, [page, profile?.id, tasks, meetings]);

  async function handleSendReminders() {
    setSending(true); setSendMsg('');
    try {
      const { data } = await api.post('/admin/send-reminders');
      setSendMsg(`${data.sent} reminder${data.sent !== 1 ? 's' : ''} sent`);
    } catch (err) {
      setSendMsg(`Failed: ${err.response?.data?.error || err.message}`);
    } finally {
      setSending(false);
      setTimeout(() => setSendMsg(''), 6000);
    }
  }

  // Search matches across title, description, AND project name so admins can
  // pull up everything tied to a project without having to know exact titles.
  function matchesQuery(row, q) {
    if (!q) return true;
    const hay = `${row.title || ''} ${row.description || ''} ${row.project_name || ''}`.toLowerCase();
    return hay.includes(q);
  }

  const filtered = tasks.filter((t) => {
    const q = filters.search.toLowerCase();
    if (!matchesQuery(t, q)) return false;
    if (filters.status   && t.status   !== filters.status)   return false;
    if (filters.priority && t.priority !== filters.priority) return false;
    if (filters.assignee_id && !matchesAssigneeFilter(t, filters.assignee_id)) return false;
    return true;
  });
  const filteredMeetings = meetings.filter((m) => {
    const q = filters.search.toLowerCase();
    if (!matchesQuery(m, q)) return false;
    if (filters.status && m.status !== filters.status) return false;
    if (filters.priority && m.priority !== filters.priority) return false;
    if (filters.assignee_id && !matchesAssigneeFilter(m, filters.assignee_id)) return false;
    return true;
  });

  // Tasks and Meetings are separate tabs now, so each shows only its own list.
  const showTaskLists = page !== 'meetings';
  const showMeetingLists = page === 'meetings';

  // Review queue — anything an admin must act on.
  const submittedTasks = tasks.filter((t) => t.status === 'submitted');
  const submittedMeetings = meetings.filter((m) => m.status === 'submitted');
  const pendingApprovalCount = submittedTasks.length + submittedMeetings.length;

  // Inline review handlers — passed to TaskTable / MeetingTable / OverviewUnified so
  // an admin can approve / request changes / reopen without opening the detail modal.
  async function handleApproveTaskInline(t) {
    try { await approveTask(t.id, ''); }
    catch (err) { window.alert(err.response?.data?.error || err.message); }
  }
  async function handleRequestChangesTaskInline(t) {
    const note = window.prompt(`Reject "${t.title}" and return it to In Progress. What needs to change?`, '');
    if (note === null) return;
    if (!note.trim()) { window.alert('A rejection note is required.'); return; }
    try { await requestTaskChanges(t.id, note.trim()); }
    catch (err) { window.alert(err.response?.data?.error || err.message); }
  }
  async function handleReopenTaskInline(t) {
    const note = window.prompt(`Reopen "${t.title}". Reason (optional):`, '');
    if (note === null) return;
    try { await requestTaskChanges(t.id, note.trim() || 'Reopened by admin'); }
    catch (err) { window.alert(err.response?.data?.error || err.message); }
  }
  async function handleApproveMeetingInline(m) {
    try { await approveMeeting(m.id, ''); }
    catch (err) { window.alert(err.response?.data?.error || err.message); }
  }
  async function handleRequestChangesMeetingInline(m) {
    const note = window.prompt(`Request changes on "${m.title}". What needs to change?`, '');
    if (note === null) return;
    if (!note.trim()) { window.alert('A note is required when requesting changes.'); return; }
    try { await requestMeetingChanges(m.id, note.trim()); }
    catch (err) { window.alert(err.response?.data?.error || err.message); }
  }
  async function handleReopenMeetingInline(m) {
    const note = window.prompt(`Reopen "${m.title}". Reason (optional):`, '');
    if (note === null) return;
    try { await requestMeetingChanges(m.id, note.trim() || 'Reopened by admin'); }
    catch (err) { window.alert(err.response?.data?.error || err.message); }
  }

  function openReviewQueue() {
    setFilters({ ...FILTERS_DEFAULT, status: 'submitted' });
    navigateToPage('tasks');
  }

  // Overview tiles open the matching list, filtered to what the tile counts.
  function openList(target, status = '') {
    setFilters({ ...FILTERS_DEFAULT, status });
    navigateToPage(target);
  }

  return (
    <div className={`tf-app-shell${page === 'overview' ? ' is-home' : ''}`} style={{ display: 'flex', minHeight: 'calc(100vh / var(--tf-zoom, 1))' }}>
      <Sidebar active={navItemFor(page)} page={page} onNav={navigateToPage} onNewTask={() => launchTaskForm()} onOpenAI={() => setShowAI(true)} />

      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <div className={`${subnavClass}${page === 'overview' ? ' is-home' : ''}`}>
          <div>
            <span
              className="tf-subnav-title"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 21,
                fontWeight: 600,
                letterSpacing: '-0.015em',
                color: 'var(--tf-text)',
              }}
            >
              {page === 'overview' ? <>Good {hour()}, <span className="tf-subnav-name">{profile?.full_name?.split(' ')[0] || 'Admin'}</span></> : PAGE_TITLES[page]}
            </span>
            {page === 'overview' && (
              <span className="tf-subnav-date" style={{ fontSize: 15, color: 'var(--tf-muted)', marginLeft: 12, fontWeight: 400 }}>
                {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
              </span>
            )}
            {quip && <p className="tf-subnav-quip">{quip}</p>}
          </div>

          <div className="tf-subnav-actions" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {/* On Overview the Pending approval tile does this job. */}
            {pendingApprovalCount > 0 && page !== 'overview' && (
              <button
                type="button"
                onClick={openReviewQueue}
                className="tf-review-pill"
                title={`${pendingApprovalCount} item${pendingApprovalCount !== 1 ? 's' : ''} pending approval`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'var(--status-warning-bg)',
                  border: '1px solid rgba(221,91,0,0.30)',
                  color: 'var(--status-warning)',
                  padding: '5px 10px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  letterSpacing: '0.02em',
                }}
              >
                <span
                  style={{
                    display: 'inline-block',
                    width: 6,
                    height: 6,
                    borderRadius: 999,
                    background: 'var(--status-warning)',
                    boxShadow: '0 0 0 3px rgba(221,91,0,0.18)',
                  }}
                />
                Review · {pendingApprovalCount}
              </button>
            )}
            {sendMsg && (
              <span style={{ fontSize: 14, color: sendMsg.startsWith('Failed') ? 'var(--status-danger)' : 'var(--status-success)' }}>{sendMsg}</span>
            )}
            <ThemeToggle />
            <button className="btn btn-ghost btn-sm btn-icon tf-header-ai-button" type="button" onClick={() => setShowAI(true)} aria-label="Open AI Assistant" title="AI Assistant">
              <TaskFlowMark size={18} />
            </button>
            <button type="button" className={`btn btn-ghost btn-sm btn-icon${refreshing ? ' tf-refresh-spin' : ''}`} onClick={refreshAll} disabled={refreshing} aria-label="Refresh" title="Refresh this page">
              <RefreshCw size={18} strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* Same layout as the employee panel: icons beside the title, action buttons in their own row below. */}
        {page !== 'notifications' && page !== 'users' && page !== 'profile' && page !== 'leave' && page !== 'chat' && page !== 'files' && page !== 'whiteboard' && (
          <div className="tf-dashboard-actions tf-admin-actions">
            {TASK_VIEW_PAGES.includes(page) && <TaskViewSwitch page={page} onChange={navigateToPage} />}
            {/* Reminders are about tasks due soon, so the button lives on Overview and the Tasks views only. */}
            {(page === 'overview' || TASK_VIEW_PAGES.includes(page)) && (
              <button className="btn btn-ghost btn-sm" onClick={handleSendReminders} disabled={sending} title="Email everyone who has a task due in the next 24 hours" aria-label="Send reminders">
                {sending ? <span className="spinner" /> : <Send size={13} />}
                <span className="tf-btn-label">Send Reminders</span>
              </button>
            )}
            {page !== 'meetings' && (
              <button
              className="btn btn-ghost btn-sm"
              type="button"
              title="Bulk import tasks from a CSV"
              onClick={() => setImportKind('task')}
            >
              <Upload size={13} /> <span className="tf-btn-label">Import tasks</span>
            </button>
            )}
            {page !== 'tasks' && page !== 'kanban' && (
              <button
              className="btn btn-ghost btn-sm"
              type="button"
              title="Bulk import meetings from a CSV"
              onClick={() => setImportKind('meeting')}
            >
              <Upload size={13} /> <span className="tf-btn-label">Import meetings</span>
            </button>
            )}
            {page !== 'meetings' && (
              <button className="btn btn-primary btn-sm tf-new-task-btn" type="button" style={{ fontWeight: 700 }} onClick={() => launchTaskForm()}>
              <Plus size={13} strokeWidth={3} /> New Task
            </button>
            )}
            {page !== 'tasks' && page !== 'kanban' && (
              <button className="btn btn-primary btn-sm" type="button" style={{ fontWeight: 700 }} onClick={() => launchMeetingForm()}>
              <Plus size={13} strokeWidth={3} /> New Meeting
            </button>
            )}
          </div>
        )}

        <div className="admin-dashboard-content" style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: '24px' }}>

          {/* ── OVERVIEW ── */}
          {page === 'overview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {glanceTiles.length > 0 && (
              <div
                className="tf-stat-grid"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))',
                  gap: 10,
                }}
              >
                {glanceTiles.map((tile) => {
                  const data = {
                    'pending-approval': { value: pendingApprovalCount, onClick: openReviewQueue },
                    'pending-tasks': { value: overviewStats?.pending_tasks, onClick: () => openList('tasks', 'pending') },
                    'pending-meetings': { value: overviewStats?.pending_meetings, onClick: () => openList('meetings', 'scheduled') },
                    'completed-tasks': { value: overviewStats?.completed_tasks, onClick: () => openList('tasks', 'completed') },
                    'completed-meetings': { value: overviewStats?.completed_meetings, onClick: () => openList('meetings', 'completed') },
                    // No list can be filtered to "overdue" yet, so these two are plain numbers rather than links to everything.
                    'overdue-tasks': { value: overviewStats?.overdue_tasks },
                    'overdue-meetings': { value: overviewStats?.overdue_meetings },
                    'team-members': { value: overviewStats?.total_users, onClick: () => navigateToPage('users') },
                  }[tile.id];
                  return <MiniStat key={tile.id} label={tile.label} icon={tile.icon} tone={tile.tone} {...data} />;
                })}
              </div>
              )}

              <OverviewHighlights tasks={tasks} meetings={meetings} projects={projects} onOpenTask={(t) => setDetailTask(t)} onNavigate={navigateToPage} />
            </div>
          )}

          {/* ── TASKS + MEETINGS ── */}
          {(page === 'tasks' || page === 'meetings') && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ border: '1px solid var(--tf-border)', borderRadius: 18, overflow: 'hidden', background: 'var(--tf-panel)' }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--tf-border)' }}>
                  <FilterBar
                    filters={filters}
                    onChange={setFilters}
                    onClear={() => setFilters(FILTERS_DEFAULT)}
                    includeAssignee
                    assignees={allProfiles}
                    kind={page === 'meetings' ? 'meeting' : 'task'}
                    searchPlaceholder={page === 'meetings' ? 'Search meetings' : 'Search tasks'}
                  />
                </div>
              </div>

              {showTaskLists && <div style={{ border: '1px solid var(--tf-border)', borderRadius: 18, overflow: 'hidden', background: 'var(--tf-panel)' }}>
                <div style={{ padding: '13px 16px', borderBottom: '1px solid var(--tf-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--tf-muted)', letterSpacing: '0.3px', textTransform: 'uppercase' }}>
                    {filtered.length} Task{filtered.length !== 1 ? 's' : ''}
                  </span>
                </div>
                {loading
                  ? <div style={{ padding: 40, display: 'flex', justifyContent: 'center' }}><span className="spinner" /></div>
                  : <TaskTable
                      tasks={filtered}
                      onDelete={deleteTask}
                      onUpdateStatus={updateStatus}
                      profileById={profileById}
                      onOpenTask={setDetailTask}
                      onEditTask={(t) => { setDetailEdit(true); setDetailTask(t); }}
                      onApprove={handleApproveTaskInline}
                      onRequestChanges={handleRequestChangesTaskInline}
                      onReopen={handleReopenTaskInline}
                    />
                }
              </div>}

              {showMeetingLists && <div style={{ border: '1px solid var(--tf-border)', borderRadius: 18, overflow: 'hidden', background: 'var(--tf-panel)' }}>
                <div style={{ padding: '13px 16px', borderBottom: '1px solid var(--tf-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--tf-muted)', letterSpacing: '0.3px', textTransform: 'uppercase' }}>
                    {filteredMeetings.length} Meeting{filteredMeetings.length !== 1 ? 's' : ''}
                  </span>
                </div>
                {meetingsLoading
                  ? <div style={{ padding: 40, display: 'flex', justifyContent: 'center' }}><span className="spinner" /></div>
                  : <MeetingTable
                      meetings={filteredMeetings}
                      onDelete={deleteMeeting}
                      onUpdateStatus={updateMeetingStatus}
                      isAdmin
                      profileById={profileById}
                      onOpenMeeting={setDetailMeeting}
                      onApprove={handleApproveMeetingInline}
                      onRequestChanges={handleRequestChangesMeetingInline}
                      onReopen={handleReopenMeetingInline}
                    />
                }
              </div>}
            </div>
          )}

          {page === 'kanban' && (
            <KanbanBoard
              tasks={tasks}
              projects={projects}
              assignees={allProfiles}
              profileById={profileById}
              isAdmin
              loading={loading}
              onMoveTask={moveTaskBoard}
              onOpenTask={setDetailTask}
              timerSessions={taskTimers.sessions}
              currentUserId={profile?.id}
              onStartTimer={taskTimers.start}
              onPauseTimer={taskTimers.pause}
              timerError={taskTimers.error}
            />
          )}

          {page === 'timer' && (
            <TimerAnalytics tasks={tasks} sessions={taskTimers.sessions} people={taskTimers.people} directoryProfiles={allProfiles} profile={profile} isAdmin loading={taskTimers.loading} error={taskTimers.error} />
          )}

          {/* ── CALENDER ── */}
          {page === 'calender' && (
            <CalenderView
              tasks={tasks}
              meetings={meetings}
              filters={filters}
              onFiltersChange={setFilters}
              assignees={allProfiles}
              includeEmployeeFilter
              onSelectEvent={(payload) => {
                if (payload?.kind === 'task') setDetailTask(payload.row);
                if (payload?.kind === 'meeting') setDetailMeeting(payload.row);
              }}
            />
          )}

          {/* ── PROJECTS ── */}
          {page === 'projects' && (
            <ProjectsPanel
              projects={projects}
              loading={projectsLoading}
              createProject={createProject}
              canManage
              updateProject={updateProject}
              archiveProject={archiveProject}
              restoreProject={restoreProject}
              archivedProjects={archivedProjects}
              getProgress={getProgress}
              onRefresh={() => { void refetchProjects({ silent: true }); void refetch({ silent: true }); }}
              canCreate
              tasks={tasks}
              meetings={meetings}
              profileById={profileById}
              onAddTaskForProject={(projectId) => launchTaskForm({ projectId })}
              onAddMeetingForProject={(projectId) => launchMeetingForm({ projectId })}
              onOpenTask={(t) => setDetailTask(t)}
              onOpenMeeting={(m) => setDetailMeeting(m)}
              onUpdateTaskStatus={updateStatus}
              onUpdateMeetingStatus={updateMeetingStatus}
              onDeleteTask={deleteTask}
              onDeleteMeeting={deleteMeeting}
            />
          )}

          {/* ── USER MANAGEMENT ── */}
          {page === 'users' && (
            <div style={{ maxWidth: 900, margin: '0 auto' }}>
              <UserManagement key={refreshKey} />
            </div>
          )}

          {page === 'notifications' && (
            <div
              style={{
                border: '1px solid var(--tf-border)',
                borderRadius: 18,
                background: 'var(--tf-panel)',
                padding: '24px 28px',
              }}
            >
              <NotificationSettings key={refreshKey} board="admin" />
            </div>
          )}

          {page === 'profile' && <Suspense fallback={<div className="spinner" style={{ width: 22, height: 22 }} />}><ProfilePage key={refreshKey} /></Suspense>}
          {page === 'leave' && <Suspense fallback={<div className="spinner" style={{ width: 22, height: 22 }} />}><LeavePortal isAdmin key={refreshKey} /></Suspense>}
          {page === 'chat' && <Suspense fallback={<div className="spinner" style={{ width: 22, height: 22 }} />}><ChatPage key={refreshKey} /></Suspense>}
          {page === 'files' && <Suspense fallback={<div className="spinner" style={{ width: 22, height: 22 }} />}><FileExplorer key={refreshKey} /></Suspense>}
          {page === 'whiteboard' && <Suspense fallback={<div className="spinner" style={{ width: 22, height: 22 }} />}><WhiteboardPage key={refreshKey} /></Suspense>}

        </div>
      </main>

      {/* Floating AI button */}

      {showAI   && <Suspense fallback={null}><AiChat  onClose={() => setShowAI(false)} /></Suspense>}

      <TaskDetailModal
        open={!!detailTask}
        task={detailTask}
        isAdmin
        profile={profile}
        projects={projects}
        profileById={profileById}
        updateTask={updateTask}
        submitTask={submitTask}
        approveTask={approveTask}
        requestTaskChanges={requestTaskChanges}
        getTaskHistory={getTaskHistory}
        onTasksChanged={() => refetch({ silent: true })}
        refreshSignal={tasks.length}
        initialEdit={detailEdit}
        onClose={() => { setDetailTask(null); setDetailEdit(false); }}
        onNavigateTask={(t) => setDetailTask(t)}
        onAddSubtask={(parentId, ctx = {}) =>
          launchTaskForm({ parentTaskId: parentId, projectId: ctx.projectId || '' })
        }
      />
      <MeetingDetailModal
        open={!!detailMeeting}
        meeting={detailMeeting}
        isAdmin
        profile={profile}
        projects={projects}
        profileById={profileById}
        updateMeeting={updateMeeting}
        submitMeeting={submitMeeting}
        approveMeeting={approveMeeting}
        requestMeetingChanges={requestMeetingChanges}
        getMeetingHistory={getMeetingHistory}
        onClose={() => setDetailMeeting(null)}
        onNavigateMeeting={(m) => setDetailMeeting(m)}
        onAddSubmeeting={(parentId, ctx = {}) =>
          launchMeetingForm({ parentMeetingId: parentId, projectId: ctx.projectId || '' })
        }
      />

      {/* Create forms after detail modals so nested dialogs stay clickable (same z-index). */}
      {showForm && (
        <TaskForm
          key={taskFormKey}
          projects={projects}
          defaultProjectId={taskFormCtx.projectId}
          parentTaskId={taskFormCtx.parentTaskId}
          parentOptions={tasks}
          initialAssigneeIds={[]}
          onSubmit={createTask}
          onClose={() => {
            setShowForm(false);
            setTaskFormCtx({ projectId: '', parentTaskId: '' });
          }}
        />
      )}
      <CsvImportModal
        kind={importKind || 'task'}
        open={!!importKind}
        onClose={() => setImportKind(null)}
        onImported={() => { refetch(); refetchMeetings(); }}
      />

      {showMeetingForm && (
        <MeetingForm
          key={meetingFormKey}
          projects={projects}
          defaultProjectId={meetingFormCtx.projectId}
          parentMeetingId={meetingFormCtx.parentMeetingId}
          initialAssigneeIds={[]}
          existingMeetings={meetings}
          onSubmit={createMeeting}
          onClose={() => {
            setShowMeetingForm(false);
            setMeetingFormCtx({ projectId: '', parentMeetingId: '' });
          }}
        />
      )}
    </div>
  );
}

function hour() {
  const h = new Date().getHours();
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}
