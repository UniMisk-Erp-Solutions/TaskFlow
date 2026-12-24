import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronRight, Plus, RefreshCw, Sparkles, ListChecks, Clock, CheckCircle2, AlertTriangle } from 'lucide-react';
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
import AiFab from './components/AiFab';
import TaskCard from './components/TaskCard';
import TaskDetailModal from './components/TaskDetailModal';
import MeetingDetailModal from './components/MeetingDetailModal';
import Sidebar from './components/Sidebar';
import KanbanBoard from './components/KanbanBoard';
import MeetingTable from './components/MeetingTable';
import TimerAnalytics from './components/TimerAnalytics';
import { useTaskTimers } from './useTaskTimers';
import AiChat from './components/AiChat';
import CalenderView from './components/CalenderView';
import NotificationSettings from './components/NotificationSettings';
import ProfilePage from './components/ProfilePage';
import LeavePortal from './components/LeavePortal';
import ChatPage from './components/ChatPage';
import { AddUserPage, ApprovalsPage, AssignTaskPage, TeamsPage, useManagerTeams } from './components/ManagerPanels';
import { lazy, Suspense } from 'react';
const WhiteboardPage = lazy(() => import('./components/WhiteboardPage'));
// The Files page (uploads, previews, ZIP) is large: it loads the first time someone opens Files.
const FileExplorer = lazy(() => import('./components/FileExplorer'));

// `tone` only changes the look in the light theme (pastel tiles, one black tile).
function Stat({ label, value, color, icon: Icon, tone = 'white' }) {
  return (
    <div className={`tf-stat tone-${tone}`} style={{ flex: 1, padding: '17px 18px', borderRight: '1px solid var(--tf-border)', minWidth: 100 }}>
      <div
        style={{
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--tf-muted)',
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          marginBottom: 6,
        }}
      >
        {Icon && <Icon className="tf-stat-icon" size={14} strokeWidth={2.2} aria-hidden="true" />}
        {label}
      </div>
      <div style={{ fontSize: 28, fontWeight: 600, color: color || 'var(--tf-text)', letterSpacing: '-0.02em', fontFamily: 'var(--font-display)' }}>{value}</div>
    </div>
  );
}

// Pages whose header shows the "N overdue" count.
const OVERDUE_PAGES = ['tasks', 'kanban', 'calender'];

function Group({ label, tasks, onUpdateStatus, onSubmitTask, accent, onOpenTaskDetail }) {
  // Closed to begin with: the person opens the group they want to see.
  const [open, setOpen] = useState(false);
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
  const { pathname } = useLocation();
  const selfAssigneePreset = profile?.id ? [profile.id] : [];
  const { tasks: allTasks, loading, refetch, updateStatus, moveTaskBoard, createTask, updateTask, submitTask, approveTask, requestTaskChanges, getTaskHistory } = useTasks();
  const { meetings, refetch: refetchMeetings, createMeeting, updateMeeting, updateStatus: updateMeetingStatus, submitMeeting, approveMeeting, requestMeetingChanges, getMeetingHistory } = useMeetings();
  const { projects, refetch: refetchProjects, createProject, getProgress, loading: projectsLoading } = useProjects();
  // A manager's task list also contains their teams' tasks (for approvals); everything personal shows only their own.
  const tasks = useMemo(
    () => (isManager ? allTasks.filter((t) => t.assignee_id === profile?.id || (t.assignee_ids || []).includes(profile?.id)) : allTasks),
    [allTasks, isManager, profile?.id],
  );
  const taskTimers = useTaskTimers();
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
  const page = routeSegment === 'calendar' ? 'calender' : routeSegment;
  const managerPages = ['reviews', 'assign', 'team', 'people'];
  const isManagerPage = isManager && managerPages.includes(page);
  const validPages = ['tasks', 'meetings', 'kanban', 'timer', 'calender', 'projects', 'chat', 'files', 'whiteboard', 'leave', 'notifications', 'profile', ...(isManager ? managerPages : [])];
  const managerData = useManagerTeams(isManager);
  const [filters, setFilters] = useState({ search: '', type: '', assignee_id: '' });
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
      .then(({ data }) => setAllProfiles(data || []))
      .catch(() => setAllProfiles([]));
  }, [profile?.id]);

  const profileById = useMemo(() => {
    const m = {};
    (allProfiles || []).forEach((p) => {
      m[p.id] = p.full_name || p.email;
    });
    if (profile?.id && !m[profile.id]) m[profile.id] = profile.full_name || profile.email;
    return m;
  }, [allProfiles, profile]);

  useEffect(() => {
    if (!validPages.includes(page)) navigate(`${basePath}/tasks`, { replace: true });
  }, [page, navigate]);

  function navigateToPage(nextPage) {
    const segment = nextPage === 'calender' ? 'calendar' : nextPage;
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

  const groups = useMemo(() => ({
    overdue: tasks.filter((t) => t.due_date && t.due_date < today && t.status !== 'completed'),
    blocked: tasks.filter((t) => t.status === 'blocked'),
    inProgress: tasks.filter((t) => t.status === 'in_progress' || t.status === 'rejected'),
    pending: tasks.filter((t) => t.status === 'pending' && !(t.due_date && t.due_date < today)),
    completed: tasks.filter((t) => t.status === 'completed'),
  }), [tasks, today]);

  const stats = {
    total: tasks.length,
    pending: groups.pending.length,
    completed: groups.completed.length,
    overdue: groups.overdue.length,
  };

  return (
    <div className="tf-app-shell" style={{ minHeight: '100vh', display: 'flex' }}>
      <Sidebar active={page} onNav={navigateToPage} role={role} />
      <main style={{ flex: 1, minWidth: 0 }}>
      <div className="employee-dashboard-content" style={{ width: '100%', minWidth: 0, padding: '24px' }}>
        <div className="employee-page-heading" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 600, color: 'var(--tf-text)', letterSpacing: '-0.02em', fontFamily: 'var(--font-display)' }}>
              {page === 'tasks' ? (
                <span className="employee-greeting-lines">
                  <span>{greeting()},</span>{' '}
                  <span>{profile?.full_name?.split(' ')[0] || 'there'}</span>
                </span>
              ) : page === 'kanban' ? 'Kanban Board' : page === 'timer' ? 'Timer Analytics' : page === 'calender' ? 'Calendar' : page === 'meetings' ? 'Meetings' : page === 'projects' ? 'Projects' : page === 'chat' ? 'Chat' : page === 'files' ? 'Files' : page === 'whiteboard' ? 'Whiteboard' : page === 'leave' ? 'Leave Portal' : page === 'profile' ? 'Profile' : page === 'reviews' ? 'Approvals' : page === 'assign' ? 'Team Tasks' : page === 'team' ? 'Teams' : page === 'people' ? 'Add User' : 'Notifications'}
            </h1>
            <div style={{ fontSize: 15, color: 'var(--tf-muted)', marginTop: 4 }}>
              {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
              {/* The overdue count is only useful where tasks are worked on: Tasks, Kanban Board and Calendar. */}
              {OVERDUE_PAGES.includes(page) && stats.overdue > 0 && <span style={{ color: 'var(--status-danger)', marginLeft: 10 }}>{stats.overdue} overdue</span>}
            </div>
          </div>
          <div className="employee-header-actions">
            <ThemeToggle />
            <button type="button" className="btn btn-ghost btn-sm btn-icon tf-header-ai-button" onClick={() => setShowAI(true)} aria-label="Open AI Assistant" title="AI Assistant">
              <Sparkles size={20} strokeWidth={2.2} />
            </button>
            <button type="button" className={`btn btn-ghost btn-sm btn-icon${refreshing ? ' tf-refresh-spin' : ''}`} onClick={refreshAll} disabled={refreshing} aria-label="Refresh" title="Refresh this page">
              <RefreshCw size={20} strokeWidth={2} />
            </button>
          </div>
        </div>

        {page !== 'profile' && page !== 'chat' && page !== 'files' && page !== 'whiteboard' && page !== 'kanban' && page !== 'leave' && !isManagerPage && <div className="tf-dashboard-actions" style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end' }}>
          <span style={{ display: page === 'notifications' ? 'none' : 'flex', gap: 8 }}>
            {page !== 'meetings' && (
              <button className="btn btn-primary btn-sm" type="button" style={{ fontWeight: 700 }} onClick={() => launchTaskForm()}>
              <Plus size={14} strokeWidth={3} /> Task
            </button>
            )}
            {page !== 'tasks' && (
              <button className="btn btn-primary btn-sm" type="button" style={{ fontWeight: 700 }} onClick={() => launchMeetingForm()}>
              <Plus size={14} strokeWidth={3} /> Meeting
            </button>
            )}
          </span>
        </div>}

        {page === 'team' && <TeamsPage data={managerData} />}
        {page === 'people' && <AddUserPage data={managerData} />}
        {page === 'reviews' && <ApprovalsPage tasks={allTasks} profileById={profileById} onOpen={setDetailTask} onEdit={editTask} currentUserId={profile?.id} />}
        {page === 'assign' && <AssignTaskPage tasks={allTasks} memberIds={managerData.memberIds} profileById={profileById} currentUserId={profile?.id} onOpen={setDetailTask} onEdit={editTask} onNewTask={() => launchTaskForm({ assign: true })} />}
        {page === 'profile' && <ProfilePage key={refreshKey} />}
        {page === 'leave' && <LeavePortal key={refreshKey} canSummary={isManager} />}
        {page === 'chat' && <ChatPage key={refreshKey} />}
        {page === 'files' && <Suspense fallback={<div className="spinner" style={{ width: 22, height: 22 }} />}><FileExplorer key={refreshKey} /></Suspense>}
        {page === 'whiteboard' && <Suspense fallback={<div className="spinner" style={{ width: 22, height: 22 }} />}><WhiteboardPage key={refreshKey} /></Suspense>}

        {page !== 'notifications' && page !== 'timer' && page !== 'profile' && page !== 'chat' && page !== 'files' && page !== 'whiteboard' && page !== 'leave' && !isManagerPage && page !== 'meetings' && (
        <div className="tf-stat-row" style={{ border: '1px solid var(--tf-border)', borderRadius: 18, display: 'flex', background: 'var(--tf-panel)', marginBottom: 28, overflow: 'hidden', boxShadow: 'none' }}>
          <Stat label="Total" value={stats.total} icon={ListChecks} tone="ink" />
          <Stat label="Pending" value={stats.pending} color="var(--status-warning)" icon={Clock} tone="yellow" />
          <Stat label="Completed" value={stats.completed} color="var(--status-success)" icon={CheckCircle2} tone="lime" />
          <Stat label="Overdue" value={stats.overdue} color={stats.overdue > 0 ? 'var(--status-danger)' : 'var(--tf-text)'} icon={AlertTriangle} tone="rose" />
        </div>
        )}

        {page !== 'notifications' && page !== 'timer' && page !== 'profile' && page !== 'chat' && page !== 'files' && page !== 'whiteboard' && page !== 'leave' && !isManagerPage && page !== 'meetings' && stats.overdue > 0 && (
          <div className="employee-overdue-banner" style={{ background: 'rgb(73 40 41 / 29%)', border: '1px solid rgb(185 22 27)', borderRadius: 5, padding: '12px 16px', marginBottom: 22 }}>
            <span style={{ fontSize: 18, fontWeight: 700, color: 'rgb(175 43 48)', lineHeight: 1.5 }}>
              {stats.overdue} task{stats.overdue !== 1 ? 's are' : ' is'} overdue.
            </span>
          </div>
        )}

        {page === 'notifications' && (
          <div
            style={{
              border: '1px solid var(--tf-border)',
              borderRadius: 18,
              background: 'var(--tf-panel)',
              padding: '24px 28px',
              maxWidth: 720,
              margin: '0 auto',
            }}
          >
            <NotificationSettings key={refreshKey} />
          </div>
        )}

        {page === 'kanban' && (
          <KanbanBoard
            actions={<div className="kanban-task-actions">
              <button className="btn btn-primary btn-sm" type="button" style={{ fontWeight: 700 }} onClick={() => launchTaskForm()}><Plus size={14} strokeWidth={3} /> Task</button>
              <button className="btn btn-primary btn-sm" type="button" style={{ fontWeight: 700 }} onClick={() => launchMeetingForm()}><Plus size={14} strokeWidth={3} /> Meeting</button>
            </div>}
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
          <TimerAnalytics tasks={tasks} sessions={taskTimers.sessions} people={taskTimers.people} directoryProfiles={allProfiles} profile={profile} isAdmin={false} loading={taskTimers.loading} error={taskTimers.error} />
        )}

        {page === 'tasks'
          && (loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
              <span className="spinner" style={{ width: 20, height: 20 }} />
            </div>
          ) : tasks.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--tf-muted)' }}>
              <div style={{ fontSize: 15, marginBottom: 8 }}>No tasks assigned to you yet.</div>
              <div style={{ fontSize: 13 }}>Create one with “Task”, or assign yourself plus teammates or admins.</div>
            </div>
          ) : (
            <div>
              <Group label="Overdue" tasks={groups.overdue} onUpdateStatus={updateStatus} onSubmitTask={submitTask} accent="var(--status-danger)" onOpenTaskDetail={setDetailTask} />
              <Group label="Blocked" tasks={groups.blocked} onUpdateStatus={updateStatus} onSubmitTask={submitTask} accent="var(--status-danger)" onOpenTaskDetail={setDetailTask} />
              <Group label="In Progress" tasks={groups.inProgress} onUpdateStatus={updateStatus} onSubmitTask={submitTask} accent="var(--color-primary)" onOpenTaskDetail={setDetailTask} />
              <Group label="Pending" tasks={groups.pending} onUpdateStatus={updateStatus} onSubmitTask={submitTask} accent="var(--status-warning)" onOpenTaskDetail={setDetailTask} />
              <Group label="Completed" tasks={groups.completed} onUpdateStatus={updateStatus} onSubmitTask={submitTask} accent="var(--status-success)" onOpenTaskDetail={setDetailTask} />
            </div>
          ))}

        {page === 'meetings' && (
          <div style={{ border: '1px solid var(--tf-border)', borderRadius: 18, overflow: 'hidden', background: 'var(--tf-panel)' }}>
            <div style={{ padding: '13px 16px', borderBottom: '1px solid var(--tf-border)', fontSize: 12, fontWeight: 600, color: 'var(--tf-muted)', letterSpacing: '0.3px', textTransform: 'uppercase' }}>
              {meetings.length} Meeting{meetings.length !== 1 ? 's' : ''}
            </div>
            <MeetingTable
              meetings={meetings}
              onUpdateStatus={updateMeetingStatus}
              canDelete={false}
              isAdmin={false}
              profileById={profileById}
              onOpenMeeting={setDetailMeeting}
            />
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

      {!showAI && <AiFab onOpen={() => setShowAI(true)} />}

      {showAI && <AiChat onClose={() => setShowAI(false)} />}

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
