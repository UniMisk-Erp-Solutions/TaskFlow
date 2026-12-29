import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronRight, Plus, RefreshCw, UsersRound } from 'lucide-react';
import TaskFlowMark from './components/TaskFlowMark';
import { useGlanceTiles } from './dashboardTiles';
import OverviewHighlights from './components/OverviewHighlights';
import MiniStat from './components/MiniStat';
import TaskViewSwitch, { TASK_VIEW_PAGES, navItemFor } from './components/TaskViewSwitch';
import FilterBar from './components/FilterBar';
import api from './api';
import { preloadGoogleScript } from './lib/googleCalendar';
import { localYmd } from './lib/localDate';
import { useProjects } from './useProjects';
import ProjectsPanel from './components/ProjectsPanel';
import TaskForm from './components/TaskForm';
import MeetingForm from './components/MeetingForm';
import { useAuth } from './AuthContext';
import { useAppTheme } from './ThemeContext';
import ThemeToggle from './components/ThemeToggle';
import { useTasks } from './useTasks';
import { useMeetings } from './useMeetings';
import { useRealtime, useLiveRefresh } from './useRealtime';
import TaskCard from './components/TaskCard';
import TaskDetailModal from './components/TaskDetailModal';
import MeetingDetailModal from './components/MeetingDetailModal';
import Sidebar from './components/Sidebar';
import KanbanBoard from './components/KanbanBoard';
import MeetingTable from './components/MeetingTable';
import TimerAnalytics from './components/TimerAnalytics';
import { useTaskTimers } from './useTaskTimers';
import { useStickyHeader } from './useStickyHeader';
import { homeQuip } from './headerQuips';
import CalenderView from './components/CalenderView';
import NotificationSettings from './components/NotificationSettings';
import { ApprovalsPage, AssignTaskPage, TeamsPage, useManagerTeams } from './components/ManagerPanels';
import { buildManagerDemo, isManagerDemo } from './components/managerDemoData';
import { lazy, Suspense } from 'react';
const ProfilePage = lazy(() => import('./components/ProfilePage'));
const LeavePortal = lazy(() => import('./components/LeavePortal'));
const ChatPage = lazy(() => import('./components/ChatPage'));
const FileExplorer = lazy(() => import('./components/FileExplorer'));
const AiChat = lazy(() => import('./components/AiChat'));
const WhiteboardPage = lazy(() => import('./components/WhiteboardPage'));

// Header titles use the sidebar's words. The task views (List, Board, Calendar) share the greeting title of Tasks.
const PAGE_TITLES = {
  timer: 'Timer', meetings: 'Meetings', projects: 'Projects', chat: 'Chat', files: 'Files', whiteboard: 'Whiteboard', leave: 'Leave',
  profile: 'Profile', reviews: 'Approvals', assign: 'Team Tasks', team: 'Teams', notifications: 'Settings',
};

// Pages whose header shows the "N overdue" count.
const OVERDUE_PAGES = ['tasks', 'kanban', 'calender'];

function Group({ label, tasks, onUpdateStatus, onSubmitTask, accent, onOpenTaskDetail, defaultOpen = false }) {
  // Closed to begin with (the person opens the group they want to see), except a group that needs their action.
  const [open, setOpen] = useState(defaultOpen);
  if (!tasks.length) return null;
  const sectionKey = label.toLowerCase().replace(/\s+/g, '-');
  return (
    <div className={`employee-task-group employee-task-group-${sectionKey}`} style={{ borderBottom: '1px solid var(--tf-border)' }}>
      <button
        type="button"
        className="employee-task-group-toggle"
        onClick={() => setOpen((o) => !o)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          width: '100%',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: '14px 0',
        }}
      >
        <span style={{ display: 'block', width: 3, height: 14, background: accent, borderRadius: 2, flexShrink: 0 }} />
        <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--tf-muted)' }}>{label}</span>
        <span
          style={{
            fontSize: 13,
            color: 'var(--tf-subhead)',
            background: 'var(--tf-pearl)',
            border: '1px solid var(--tf-border)',
            padding: '2px 9px',
            borderRadius: 999,
          }}
        >
          {tasks.length}
        </span>
        <span style={{ marginLeft: 'auto', display: 'inline-flex', color: 'var(--tf-muted)' }} aria-hidden="true">{open ? <ChevronDown size={22} /> : <ChevronRight size={22} />}</span>
      </button>
      {open && (
        <div className="employee-task-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10, paddingBottom: 18 }}>
          {tasks.map((t) => (
            <TaskCard
              key={t.id}
              task={t}
              onUpdateStatus={onUpdateStatus}
              onSubmit={onSubmitTask}
              onOpenDetail={onOpenTaskDetail ? () => onOpenTaskDetail(t) : undefined}
              showOverdueLabel={label !== 'Overdue'}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function EmployeeDashboard({ role = 'employee' }) {
  useEffect(() => { preloadGoogleScript(); }, []);
  const isManager = role === 'manager';
  const basePath = isManager ? '/manager' : '/dashboard';
  const { profile } = useAuth();
  useAppTheme();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const addingUser = new URLSearchParams(search).has('new');
  const selfAssigneePreset = profile?.id ? [profile.id] : [];
  const { tasks: loadedTasks, loading, refetch, updateStatus, moveTaskBoard, createTask, updateTask, submitTask, approveTask, requestTaskChanges, getTaskHistory } = useTasks();
  const { meetings, refetch: refetchMeetings, createMeeting, updateMeeting, updateStatus: updateMeetingStatus, submitMeeting, approveMeeting, requestMeetingChanges, getMeetingHistory } = useMeetings();
  const { projects, refetch: refetchProjects, createProject, getProgress, loading: projectsLoading } = useProjects();
  // Demo: a manager also gets a 50-person sample team with its tasks (see managerDemoData.js).
  const managerDemo = useMemo(() => (isManager && isManagerDemo() ? buildManagerDemo() : null), [isManager]);
  const allTasks = useMemo(() => (managerDemo ? [...loadedTasks, ...managerDemo.tasks] : loadedTasks), [loadedTasks, managerDemo]);
  // A manager's task list also contains their teams' tasks (for approvals); everything personal shows only their own.
  const tasks = useMemo(
    () => (isManager ? allTasks.filter((t) => t.assignee_id === profile?.id || (t.assignee_ids || []).includes(profile?.id)) : allTasks),
    [allTasks, isManager, profile?.id],
  );
  const taskTimers = useTaskTimers();
  const subnavClass = useStickyHeader(); // the top bar stays pinned on wider screens; on phones it scrolls away with the page
  const glanceTiles = useGlanceTiles(isManager ? 'manager' : 'employee'); // the boxes chosen in Settings, for this screen size
  const refreshTimers = taskTimers.refetch;
  const [refreshKey, setRefreshKey] = useState(0); // bumping it remounts the open tab so every tab reloads its own data
  const [refreshing, setRefreshing] = useState(false);
  async function refreshAll() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.allSettled([refetch({ silent: true }), refetchMeetings(), refetchProjects({ silent: true }), refreshTimers?.(), managerData.refetch?.()]);
    } finally {
      setRefreshKey((k) => k + 1);
      setRefreshing(false);
    }
  }
  const [showAI, setShowAI] = useState(false);
  const routeSegment = pathname.split('/').filter(Boolean).at(-1);
  const page = routeSegment === 'calendar' ? 'calender' : routeSegment === 'settings' ? 'notifications' : routeSegment;
  const managerPages = ['reviews', 'assign', 'team'];
  const isManagerPage = isManager && managerPages.includes(page);
  const validPages = ['tasks', 'meetings', 'kanban', 'timer', 'calender', 'projects', 'chat', 'files', 'whiteboard', 'leave', 'notifications', 'profile', ...(isManager ? managerPages : [])];
  const managerData = useManagerTeams(isManager);
  const [filters, setFilters] = useState({ search: '', type: '', assignee_id: '' });
  // Meetings list filters (same bar as the admin's Meetings page).
  const MEETING_FILTERS = { search: '', status: '', priority: '', type: '', assignee_id: '' };
  const [meetingFilters, setMeetingFilters] = useState(MEETING_FILTERS);
  const [detailTask, setDetailTask] = useState(null);
  const [detailEdit, setDetailEdit] = useState(false); // managers: open the task window straight in edit mode
  const editTask = (t) => { setDetailEdit(true); setDetailTask(t); };
  const [detailMeeting, setDetailMeeting] = useState(null);
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [showMeetingForm, setShowMeetingForm] = useState(false);
  const [taskFormKey, setTaskFormKey] = useState(0);
  const [meetingFormKey, setMeetingFormKey] = useState(0);
  const [taskFormCtx, setTaskFormCtx] = useState({ projectId: '', parentTaskId: '' });
  const [meetingFormCtx, setMeetingFormCtx] = useState({ projectId: '', parentMeetingId: '' });
  const [allProfiles, setAllProfiles] = useState([]);

  useEffect(() => {
    if (!profile?.id) return;
    api
      .get('/auth/profiles')
      .then(({ data }) => setAllProfiles([...(data || []), ...(isManager && isManagerDemo() ? buildManagerDemo().people : [])]))
      .catch(() => setAllProfiles([]));
  }, [profile?.id, isManager]);

  // Each person's stick-figure avatar design, as stored on their profile.
  const designById = useMemo(() => Object.fromEntries((allProfiles || []).map((p) => [p.id, p.stick_figure])), [allProfiles]);

  const profileById = useMemo(() => {
    const m = {};
    (allProfiles || []).forEach((p) => {
      m[p.id] = p.full_name || p.email;
    });
    if (profile?.id && !m[profile.id]) m[profile.id] = profile.full_name || profile.email;
    return m;
  }, [allProfiles, profile]);

  useEffect(() => {
    // Add User was folded into Teams: old links open Teams with the new-user form.
    if (isManager && page === 'people') navigate(`${basePath}/team?new`, { replace: true });
    else if (!validPages.includes(page)) navigate(`${basePath}/tasks`, { replace: true });
  }, [page, navigate]);

  function navigateToPage(nextPage) {
    const segment = nextPage === 'calender' ? 'calendar' : nextPage === 'notifications' ? 'settings' : nextPage;
    navigate(`${basePath}/${segment}`);
  }

  function launchTaskForm(ctx = {}) {
    setTaskFormCtx({ projectId: ctx.projectId || '', parentTaskId: ctx.parentTaskId || '', assign: !!ctx.assign });
    setTaskFormKey((k) => k + 1);
    setShowTaskForm(true);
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

  const today = localYmd();

  // Every task sits in exactly one group. Work handed in for review is not "overdue": the next move is the reviewer's.
  const groups = useMemo(() => {
    const late = (t) => !!t.due_date && t.due_date < today;
    const sentBack = (t) => t.status === 'rejected' || t.status === 'changes_requested';
    return {
      overdue: tasks.filter((t) => late(t) && t.status !== 'completed' && t.status !== 'submitted'),
      sentBack: tasks.filter((t) => sentBack(t) && !late(t)),
      blocked: tasks.filter((t) => t.status === 'blocked' && !late(t)),
      inProgress: tasks.filter((t) => t.status === 'in_progress' && !late(t)),
      pending: tasks.filter((t) => t.status === 'pending' && !late(t)),
      review: tasks.filter((t) => t.status === 'submitted'),
      completed: tasks.filter((t) => t.status === 'completed'),
    };
  }, [tasks, today]);

  const shownMeetings = useMemo(() => {
    const q = meetingFilters.search.trim().toLowerCase();
    return meetings.filter((m) => {
      if (q && !`${m.title || ''} ${m.description || ''} ${m.project_name || ''}`.toLowerCase().includes(q)) return false;
      if (meetingFilters.status && m.status !== meetingFilters.status) return false;
      if (meetingFilters.priority && m.priority !== meetingFilters.priority) return false;
      if (meetingFilters.assignee_id && !(m.assignee_ids || []).includes(meetingFilters.assignee_id) && m.assignee_id !== meetingFilters.assignee_id) return false;
      return true;
    });
  }, [meetings, meetingFilters]);

  // Submissions from this manager's teams that wait on them (the same rule as the Approvals page).
  const waitingForMe = isManager ? allTasks.filter((t) => t.status === 'submitted' && t.review_stage === 'manager').length : 0;

  const stats = {
    total: tasks.length,
    pending: groups.pending.length,
    completed: groups.completed.length,
    overdue: groups.overdue.length,
  };

  const isTaskView = TASK_VIEW_PAGES.includes(page);
  const firstName = profile?.full_name?.split(' ')[0] || 'there';
  const pageTitle = PAGE_TITLES[page] || 'Notifications';
  // Home is the List view. On phones only Home gets the glow, the big greeting and a friendly line (headerQuips.js);
  // Board and Calendar show their own name there instead of the greeting.
  const isHome = page === 'tasks';
  const quip = isHome ? homeQuip() : '';
  const showActionRow = !['profile', 'chat', 'files', 'whiteboard', 'leave', 'notifications'].includes(page) && !isManagerPage;

  return (
    <div className={`tf-app-shell${isHome ? ' is-home' : ''}`} style={{ minHeight: 'calc(100vh / var(--tf-zoom, 1))', display: 'flex' }}>
      <Sidebar active={navItemFor(page)} page={page} onNav={navigateToPage} onNewTask={() => launchTaskForm()} onOpenAI={() => setShowAI(true)} role={role} reviewCount={waitingForMe} />
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* The same top bar as the admin dashboard: title (with the date on My Tasks) on the left, round actions on the right. */}
        <div className={`${subnavClass}${isHome ? ' is-home' : ''}`}>
          <div>
            <h1 className="tf-subnav-title">
              {isTaskView ? (
                <>
                  <span className="tf-title-greeting">{greeting()}, <span className="tf-subnav-name">{firstName}</span></span>
                  {!isHome && <span className="tf-title-phone">{page === 'kanban' ? 'Board' : 'Calendar'}</span>}
                </>
              ) : pageTitle}
            </h1>
            {isTaskView && (
              <span className="tf-subnav-date">{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</span>
            )}
            {/* The overdue count is only useful where tasks are worked on: the List, Board and Calendar views of Tasks. */}
            {OVERDUE_PAGES.includes(page) && stats.overdue > 0 && !(page === 'tasks' && glanceTiles.some((t) => t.id === 'overdue')) && <span className="tf-head-overdue">{stats.overdue} overdue</span>}
            {quip && <p className="tf-subnav-quip">{quip}</p>}
          </div>
          <div className="tf-subnav-actions" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {/* Hidden where the same count already shows: Approvals itself, and the Needs your approval tile on the task list. */}
            {isManager && waitingForMe > 0 && page !== 'reviews' && page !== 'tasks' && (
              <button
                type="button"
                className="tf-review-pill"
                onClick={() => navigateToPage('reviews')}
                title={`${waitingForMe} submission${waitingForMe === 1 ? '' : 's'} waiting for your approval`}
              >
                <span aria-hidden="true" />
                Review · {waitingForMe}
              </button>
            )}
            <ThemeToggle />
            <button type="button" className="btn btn-ghost btn-sm btn-icon tf-header-ai-button" onClick={() => setShowAI(true)} aria-label="Open AI Assistant" title="AI Assistant">
              <TaskFlowMark size={18} />
            </button>
            <button type="button" className={`btn btn-ghost btn-sm btn-icon${refreshing ? ' tf-refresh-spin' : ''}`} onClick={refreshAll} disabled={refreshing} aria-label="Refresh" title="Refresh this page">
              <RefreshCw size={18} strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* Action buttons in their own row below the bar, as on the admin dashboard. */}
        {showActionRow && (
          // On the phone home every button here is in the app bar instead, so the row is hidden there (is-phone-hidden).
          <div className={`tf-dashboard-actions tf-admin-actions${isHome ? ' is-phone-hidden' : ''}`}>
            {isTaskView && <TaskViewSwitch page={page} onChange={navigateToPage} />}
            {isManager && page !== 'meetings' ? (
              <button className="btn btn-ghost btn-sm tf-assign-team-btn" type="button" onClick={() => launchTaskForm({ assign: true })} disabled={!managerData.memberIds.length} title="Give a task to someone in your teams">
                <UsersRound size={13} /> <span className="tf-btn-label">Assign to team</span>
              </button>
            ) : !isTaskView && <span className="tf-actions-spacer" aria-hidden="true" />}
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

      <div className="employee-dashboard-content" style={{ width: '100%', minWidth: 0, padding: '24px' }}>

        {page === 'team' && <TeamsPage key={addingUser ? 'adding' : 'teams'} data={managerData} tasks={allTasks} startAdding={addingUser} />}
        {page === 'reviews' && <ApprovalsPage tasks={allTasks} profileById={profileById} onOpen={setDetailTask} onEdit={editTask} currentUserId={profile?.id} memberIds={managerData.memberIds} approveTask={approveTask} requestTaskChanges={requestTaskChanges} />}
        {page === 'assign' && <AssignTaskPage tasks={allTasks} memberIds={managerData.memberIds} profileById={profileById} designById={designById} currentUserId={profile?.id} onOpen={setDetailTask} onEdit={editTask} onNewTask={() => launchTaskForm({ assign: true })} />}
        {page === 'profile' && <Suspense fallback={<div className="spinner" style={{ width: 22, height: 22 }} />}><ProfilePage key={refreshKey} /></Suspense>}
        {page === 'leave' && <Suspense fallback={<div className="spinner" style={{ width: 22, height: 22 }} />}><LeavePortal key={refreshKey} canSummary={isManager} /></Suspense>}
        {page === 'chat' && <Suspense fallback={<div className="spinner" style={{ width: 22, height: 22 }} />}><ChatPage key={refreshKey} /></Suspense>}
        {page === 'files' && <Suspense fallback={<div className="spinner" style={{ width: 22, height: 22 }} />}><FileExplorer key={refreshKey} /></Suspense>}
        {page === 'whiteboard' && <Suspense fallback={<div className="spinner" style={{ width: 22, height: 22 }} />}><WhiteboardPage key={refreshKey} /></Suspense>}

        {page === 'tasks' && glanceTiles.length > 0 && (
        <div className="tf-stat-grid employee-stat-grid">
          {glanceTiles.map((tile) => {
            const data = {
              'needs-approval': { value: waitingForMe, onClick: () => navigateToPage('reviews') },
              'my-tasks': { value: stats.total },
              pending: { value: stats.pending },
              completed: { value: stats.completed },
              overdue: { value: stats.overdue },
            }[tile.id];
            return <MiniStat key={tile.id} label={tile.label} icon={tile.icon} tone={tile.tone} {...data} />;
          })}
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
            <NotificationSettings key={refreshKey} board={isManager ? 'manager' : 'employee'} />
          </div>
        )}

        {page === 'kanban' && (
          <KanbanBoard
            tasks={tasks}
            projects={projects}
            assignees={allProfiles}
            profileById={profileById}
            isAdmin={false}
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
          <TimerAnalytics tasks={tasks} sessions={taskTimers.sessions} people={taskTimers.people} directoryProfiles={allProfiles} profile={profile} isAdmin={false} isManager={isManager} teamIds={isManager ? managerData.memberIds : undefined} loading={taskTimers.loading} error={taskTimers.error} />
        )}

        {page === 'tasks'
          && (loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
              <span className="spinner" style={{ width: 20, height: 20 }} />
            </div>
          ) : tasks.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--tf-muted)' }}>
              <div style={{ fontSize: 15, marginBottom: 8 }}>No tasks assigned to you yet.</div>
              <div style={{ fontSize: 13 }}>Tap “New Task” to add one.</div>
            </div>
          ) : (
            <div>
              <OverviewHighlights tasks={tasks} meetings={meetings} projects={projects} onOpenTask={setDetailTask} onNavigate={navigateToPage} />
              <h2 className="employee-groups-title">Your tasks</h2>
              <Group label="Overdue" tasks={groups.overdue} onUpdateStatus={updateStatus} onSubmitTask={submitTask} accent="var(--status-danger)" onOpenTaskDetail={setDetailTask} />
              <Group label="Sent back" defaultOpen tasks={groups.sentBack} onUpdateStatus={updateStatus} onSubmitTask={submitTask} accent="var(--status-danger)" onOpenTaskDetail={setDetailTask} />
              <Group label="Blocked" tasks={groups.blocked} onUpdateStatus={updateStatus} onSubmitTask={submitTask} accent="var(--status-danger)" onOpenTaskDetail={setDetailTask} />
              <Group label="In Progress" tasks={groups.inProgress} onUpdateStatus={updateStatus} onSubmitTask={submitTask} accent="var(--color-primary)" onOpenTaskDetail={setDetailTask} />
              <Group label="Pending" tasks={groups.pending} onUpdateStatus={updateStatus} onSubmitTask={submitTask} accent="var(--status-warning)" onOpenTaskDetail={setDetailTask} />
              <Group label="Waiting for review" tasks={groups.review} onUpdateStatus={updateStatus} onSubmitTask={submitTask} accent="var(--status-warning)" onOpenTaskDetail={setDetailTask} />
              <Group label="Completed" tasks={groups.completed} onUpdateStatus={updateStatus} onSubmitTask={submitTask} accent="var(--status-success)" onOpenTaskDetail={setDetailTask} />
            </div>
          ))}

        {page === 'meetings' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ border: '1px solid var(--tf-border)', borderRadius: 18, overflow: 'hidden', background: 'var(--tf-panel)' }}>
            <div style={{ padding: '12px 16px' }}>
              <FilterBar
                filters={meetingFilters}
                onChange={setMeetingFilters}
                onClear={() => setMeetingFilters(MEETING_FILTERS)}
                includeAssignee={allProfiles.length > 1}
                assignees={allProfiles}
                kind="meeting"
                searchPlaceholder="Search meetings"
              />
            </div>
          </div>
          <div style={{ border: '1px solid var(--tf-border)', borderRadius: 18, overflow: 'hidden', background: 'var(--tf-panel)' }}>
            <div style={{ padding: '13px 16px', borderBottom: '1px solid var(--tf-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--tf-muted)', letterSpacing: '0.3px', textTransform: 'uppercase' }}>
                {shownMeetings.length} Meeting{shownMeetings.length !== 1 ? 's' : ''}
              </span>
            </div>
            <MeetingTable
              meetings={shownMeetings}
              onUpdateStatus={updateMeetingStatus}
              canDelete={false}
              isAdmin={false}
              profileById={profileById}
              onOpenMeeting={setDetailMeeting}
            />
          </div>
          </div>
        )}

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

        {page === 'projects' && (
          <ProjectsPanel
            projects={projects}
            loading={projectsLoading}
            createProject={createProject}
            getProgress={getProgress}
            onRefresh={refetchProjects}
            canCreate={false}
            tasks={tasks}
            meetings={meetings}
            profileById={profileById}
            onAddTaskForProject={(projectId) => launchTaskForm({ projectId })}
            onAddMeetingForProject={(projectId) => launchMeetingForm({ projectId })}
            onOpenTask={(t) => setDetailTask(t)}
            onOpenMeeting={(m) => setDetailMeeting(m)}
            onUpdateTaskStatus={updateStatus}
            onUpdateMeetingStatus={updateMeetingStatus}
          />
        )}
      </div>
      </main>


      {showAI && <Suspense fallback={null}><AiChat onClose={() => setShowAI(false)} /></Suspense>}

      <TaskDetailModal
        open={!!detailTask}
        task={detailTask}
        isAdmin={false}
        isManager={isManager}
        assigneeOptionIds={isManager ? [profile?.id, ...managerData.memberIds].filter(Boolean) : null}
        initialEdit={detailEdit}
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
        onClose={() => { setDetailTask(null); setDetailEdit(false); }}
        onNavigateTask={(t) => setDetailTask(t)}
        onAddSubtask={(parentId, ctx = {}) =>
          launchTaskForm({ parentTaskId: parentId, projectId: ctx.projectId || '' })
        }
      />
      <MeetingDetailModal
        open={!!detailMeeting}
        meeting={detailMeeting}
        isAdmin={false}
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

      {/* Render create forms after detail modals so stacked overlays receive clicks (same z-index). */}
      {showTaskForm && (
        <TaskForm
          key={taskFormKey}
          projects={projects}
          defaultProjectId={taskFormCtx.projectId}
          parentTaskId={taskFormCtx.parentTaskId}
          parentOptions={tasks}
          initialAssigneeIds={taskFormCtx.assign ? [] : selfAssigneePreset}
          allowedAssigneeIds={isManager ? [profile?.id, ...managerData.memberIds].filter(Boolean) : null}
          onSubmit={createTask}
          onClose={() => {
            setShowTaskForm(false);
            setTaskFormCtx({ projectId: '', parentTaskId: '' });
          }}
        />
      )}
      {showMeetingForm && (
        <MeetingForm
          key={meetingFormKey}
          projects={projects}
          defaultProjectId={meetingFormCtx.projectId}
          parentMeetingId={meetingFormCtx.parentMeetingId}
          initialAssigneeIds={selfAssigneePreset}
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

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
