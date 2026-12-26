import React, { useEffect, useState } from 'react';
import { CalendarDays, CheckSquare, Columns, Home, List, LogOut, Menu, MessageCircle, Plus, UserRound } from 'lucide-react';
import TaskFlowMark from './TaskFlowMark';
import UserAvatar from './UserAvatar';

// The three views of Tasks. List is the dashboard homepage for employees and managers.
const TASK_VIEWS = [
  { id: 'tasks', label: 'List', hint: 'Your dashboard', icon: List },
  { id: 'kanban', label: 'Board', hint: 'Kanban columns', icon: Columns },
  { id: 'calender', label: 'Calendar', hint: 'Month, week, day', icon: CalendarDays },
];
const TASK_VIEW_IDS = TASK_VIEWS.map((v) => v.id);
const badge = (n) => (n > 99 ? '99+' : String(n));

/** True while the on-screen keyboard is likely open: a text field has focus. */
function useTyping() {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const isText = (el) => el?.isContentEditable || el?.tagName === 'TEXTAREA'
      || (el?.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes(el.type));
    const onFocusIn = (event) => setTyping(isText(event.target));
    const onFocusOut = () => setTyping(false);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);
  return typing;
}

/**
 * Phone app bar, a glass strip at the bottom: Menu · Tasks · Add task (centre) · Chat · AI.
 * Menu and Tasks open glass panels above the bar. The page below is not dimmed or blurred; a tap outside closes them.
 * Shown only on phones (CSS); on wider screens the sidebar does this job.
 */
export default function MobileTabBar({ page, homeId = 'tasks', menuItems = [], profile, onNav, onNewTask, onOpenAI, onSignOut, chatUnread = 0, reviewCount = 0 }) {
  const [open, setOpen] = useState(null); // 'menu' | 'tasks' | null
  const typing = useTyping();

  useEffect(() => { setOpen(null); }, [page]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') setOpen(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const go = (id) => { setOpen(null); onNav(id); };
  const toggle = (name) => setOpen((current) => (current === name ? null : name));
  const onTasks = TASK_VIEW_IDS.includes(page);
  const inMenu = !onTasks && page !== 'chat';
  const menuCount = menuItems.some((m) => m.id === 'reviews') ? reviewCount : 0;
  const currentView = TASK_VIEWS.find((v) => v.id === page);

  return (
    <div className={`tf-tabbar-wrap${typing ? ' is-typing' : ''}`}>
      {open && <button type="button" className="tf-tabbar-catcher" aria-label="Close menu" tabIndex={-1} onClick={() => setOpen(null)} />}

      {open === 'tasks' && (
        <div className="tf-glass tf-tabbar-pop is-tasks" role="menu" aria-label="Task views" id="tf-tabbar-tasks">
          {TASK_VIEWS.map(({ id, label, hint, icon: Icon }) => (
            <button key={id} type="button" role="menuitem" className={`tf-tabbar-view${page === id ? ' is-active' : ''}`} aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}>
              <span className="tf-tabbar-view-icon"><Icon size={18} strokeWidth={2} aria-hidden="true" /></span>
              <span className="tf-tabbar-view-copy"><strong>{label}</strong><small>{hint}</small></span>
            </button>
          ))}
        </div>
      )}

      {open === 'menu' && (
        <div className="tf-glass tf-tabbar-pop is-menu" role="menu" aria-label="All pages" id="tf-tabbar-menu">
          <div className="tf-tabbar-grid">
            <button type="button" role="menuitem" className={`tf-tabbar-tile${page === homeId ? ' is-active' : ''}`} onClick={() => go(homeId)}>
              <span className="tf-tabbar-tile-icon"><Home size={19} strokeWidth={1.9} aria-hidden="true" /></span>
              <span>Home</span>
            </button>
            {menuItems.map(({ id, icon: Icon, label }) => {
              const count = id === 'reviews' ? reviewCount : 0;
              return (
                <button key={id} type="button" role="menuitem" className={`tf-tabbar-tile${page === id ? ' is-active' : ''}`} aria-current={page === id ? 'page' : undefined} aria-label={count ? `${label}, ${count} waiting` : label} onClick={() => go(id)}>
                  <span className="tf-tabbar-tile-icon">
                    <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
                    {count > 0 && <span className="tf-tabbar-badge" aria-hidden="true">{badge(count)}</span>}
                  </span>
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
          <div className="tf-tabbar-foot">
            <button type="button" role="menuitem" className={`tf-tabbar-me${page === 'profile' ? ' is-active' : ''}`} onClick={() => go('profile')}>
              {profile ? <UserAvatar profile={profile} size={30} /> : <UserRound size={18} aria-hidden="true" />}
              <span><strong>{profile?.full_name || 'Your profile'}</strong><small>View profile</small></span>
            </button>
            <button type="button" role="menuitem" className="tf-tabbar-signout" onClick={() => { setOpen(null); onSignOut?.(); }}>
              <LogOut size={16} aria-hidden="true" /> Sign out
            </button>
          </div>
        </div>
      )}

      <nav className="tf-glass tf-tabbar" aria-label="App bar">
        <button type="button" className={`tf-tabbar-btn${inMenu || open === 'menu' ? ' is-active' : ''}`} aria-expanded={open === 'menu'} aria-controls="tf-tabbar-menu" aria-label={menuCount ? `Menu, ${menuCount} waiting` : 'Menu'} onClick={() => toggle('menu')}>
          <span className="tf-tabbar-icon">
            <Menu size={21} strokeWidth={2} aria-hidden="true" />
            {menuCount > 0 && <span className="tf-tabbar-dot" aria-hidden="true" />}
          </span>
          <span className="tf-tabbar-label">Menu</span>
        </button>
        <button type="button" className={`tf-tabbar-btn${onTasks || open === 'tasks' ? ' is-active' : ''}`} aria-expanded={open === 'tasks'} aria-controls="tf-tabbar-tasks" onClick={() => toggle('tasks')}>
          <span className="tf-tabbar-icon"><CheckSquare size={21} strokeWidth={2} aria-hidden="true" /></span>
          <span className="tf-tabbar-label">{onTasks && currentView ? currentView.label : 'Tasks'}</span>
        </button>
        <button type="button" className="tf-tabbar-add" aria-label="Add a task" onClick={() => { setOpen(null); onNewTask?.(); }}>
          <Plus size={26} strokeWidth={2.6} aria-hidden="true" />
        </button>
        <button type="button" className={`tf-tabbar-btn${page === 'chat' ? ' is-active' : ''}`} aria-current={page === 'chat' ? 'page' : undefined} aria-label={chatUnread ? `Chat, ${chatUnread} unread` : 'Chat'} onClick={() => go('chat')}>
          <span className="tf-tabbar-icon">
            <MessageCircle size={21} strokeWidth={2} aria-hidden="true" />
            {chatUnread > 0 && <span className="tf-tabbar-badge" aria-hidden="true">{badge(chatUnread)}</span>}
          </span>
          <span className="tf-tabbar-label">Chat</span>
        </button>
        <button type="button" className="tf-tabbar-btn is-ai" aria-label="Open AI Assistant" onClick={() => { setOpen(null); onOpenAI?.(); }}>
          <span className="tf-tabbar-icon"><TaskFlowMark size={22} /></span>
          <span className="tf-tabbar-label">AI</span>
        </button>
      </nav>
    </div>
  );
}
