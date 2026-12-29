import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Hash, PanelLeftClose, PanelLeftOpen, LayoutDashboard, CheckSquare, LogOut, Users, FolderKanban, Settings, Timer, MessageCircle, FolderOpen, PenLine, Menu, ChevronLeft, CalendarOff, UsersRound, Video, ClipboardCheck, ClipboardList } from 'lucide-react';
import UserAvatar from './UserAvatar';
import MobileTabBar from './MobileTabBar';
import { useAuth } from '../AuthContext';
import { useChatUnread } from '../useChatUnread';
import { useChatPeople } from '../useChatPeople';
import { requestOpenChat } from '../chatOpenRequest';
import { uiZoom } from '../uiZoom';

const ADMIN_NAV = [
  { id: 'overview', icon: LayoutDashboard, label: 'Overview' },
  // Tasks holds the List, Board and Calendar views (TaskViewSwitch).
  { id: 'tasks', icon: CheckSquare, label: 'Tasks' },
  { id: 'meetings', icon: Video, label: 'Meetings' },
  { id: 'timer', icon: Timer, label: 'Timer' },
  { id: 'projects', icon: FolderKanban, label: 'Projects' },
  { id: 'users', icon: Users, label: 'Users' },
  { id: 'chat', icon: MessageCircle, label: 'Chat' },
  { id: 'files', icon: FolderOpen, label: 'Files' },
  { id: 'whiteboard', icon: PenLine, label: 'Whiteboard' },
  { id: 'leave', icon: CalendarOff, label: 'Leave' },
  { id: 'notifications', icon: Settings, label: 'Settings' },
];

const EMPLOYEE_NAV = [
  { id: 'tasks', icon: CheckSquare, label: 'Tasks' },
  { id: 'meetings', icon: Video, label: 'Meetings' },
  { id: 'timer', icon: Timer, label: 'Timer' },
  { id: 'projects', icon: FolderKanban, label: 'Projects' },
  { id: 'chat', icon: MessageCircle, label: 'Chat' },
  { id: 'files', icon: FolderOpen, label: 'Files' },
  { id: 'whiteboard', icon: PenLine, label: 'Whiteboard' },
  { id: 'leave', icon: CalendarOff, label: 'Leave' },
  { id: 'notifications', icon: Settings, label: 'Settings' },
];

const MANAGER_NAV = [
  { id: 'tasks', icon: CheckSquare, label: 'My Tasks' },
  { id: 'reviews', icon: ClipboardCheck, label: 'Approvals', section: 'Team' },
  { id: 'assign', icon: ClipboardList, label: 'Team Tasks' },
  { id: 'team', icon: UsersRound, label: 'Teams' },
  ...EMPLOYEE_NAV.filter((n) => n.id !== 'tasks').map((n, i) => (i === 0 ? { ...n, section: 'Workspace' } : n)),
];

// The menu scrolls on its own, with a thin overlay scrollbar (macOS style) that shows only while scrolling.
// The native scrollbar is hidden in CSS, so the thumb never takes width away from the menu.
function ScrollingNav({ children }) {
  const thumbRef = useRef(null);
  const hideTimer = useRef(null);

  useEffect(() => () => clearTimeout(hideTimer.current), []);

  const showThumb = (event) => {
    const { scrollTop, scrollHeight, clientHeight } = event.currentTarget;
    const thumb = thumbRef.current;
    const range = scrollHeight - clientHeight;
    if (!thumb || range <= 0) return;
    const inset = 4;
    const track = clientHeight - inset * 2;
    const height = Math.max(32, (clientHeight / scrollHeight) * track);
    const progress = Math.min(1, Math.max(0, scrollTop / range));
    thumb.style.height = `${height}px`;
    thumb.style.transform = `translateY(${inset + progress * (track - height)}px)`;
    thumb.classList.add('is-visible');
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => thumb.classList.remove('is-visible'), 900);
  };

  return (
    <div className="taskflow-sidebar-scroll">
      <nav onScroll={showThumb} style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: 2 }}>
        {children}
      </nav>
      <span ref={thumbRef} className="taskflow-sidebar-thumb" aria-hidden="true" />
    </div>
  );
}

/**
 * Up to three small faces beside "Chat": the two people the user messages most, then their latest chat
 * (a person, General or a group). Each tucks slightly under the one on its left, so the first is fully visible.
 * Clicking one opens that chat straight away. They sit next to the Chat button, not inside it.
 */
function ChatFaces({ people, onOpen }) {
  if (!people?.length) return null;
  return (
    <span className="taskflow-chat-faces">
      {people.map((p, i) => {
        const name = p.kind === 'person' ? (p.profile?.full_name || p.profile?.email || 'Teammate') : p.name;
        const open = () => onOpen(p);
        return (
          <span
            key={p.key}
            role="button"
            tabIndex={0}
            className={`taskflow-chat-face is-${p.kind}`}
            style={{ zIndex: people.length - i }}
            title={`Open chat with ${name}`}
            aria-label={`Open chat with ${name}`}
            onClick={open}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }}
          >
            {p.kind === 'person' && <UserAvatar profile={p.profile} size={24} />}
            {p.kind === 'general' && <Hash size={12} strokeWidth={2.4} aria-hidden="true" />}
            {p.kind === 'group' && <UsersRound size={12} strokeWidth={2.2} aria-hidden="true" />}
          </span>
        );
      })}
    </span>
  );
}

/** The Chat row holds its button and, beside it, the faces; every other row is just its button. */
function NavRow({ chat, active, faces, children }) {
  if (!chat) return children;
  return <div className={`taskflow-nav-chat${active ? ' is-active' : ''}`}>{children}{faces}</div>;
}

export default function Sidebar({ active, page, onNav, onNewTask, onOpenAI, role = 'admin', reviewCount = 0 }) {
  const { profile, signOut } = useAuth();
  const chatUnread = useChatUnread(!!profile);
  const chatPeople = useChatPeople(!!profile);
  const isEmployee = role === 'employee' || role === 'manager';
  const navItems = role === 'manager' ? MANAGER_NAV : isEmployee ? EMPLOYEE_NAV : ADMIN_NAV;
  const activeButtonRef = useRef(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    // First visit on a tablet-sized screen (e.g. iPad mini portrait, 761–1100 px): start with the slim icon rail so the
    // page gets the width. Once the user toggles it, their choice is remembered.
    let stored = null;
    try { stored = window.localStorage.getItem('taskflow:sidebar-collapsed'); } catch { /* storage unavailable */ }
    if (stored !== null) return stored === '1';
    return typeof window !== 'undefined' && window.innerWidth > 760 && window.innerWidth <= 1100;
  });
  const toggleCollapsed = useCallback(() => {
    setCollapsed((current) => {
      const next = !current;
      try { window.localStorage.setItem('taskflow:sidebar-collapsed', next ? '1' : '0'); } catch { /* storage unavailable */ }
      return next;
    });
  }, []);

  // Ctrl/Cmd + B toggles the sidebar, unless the user is typing in a field.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'b') return;
      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) return;
      event.preventDefault();
      toggleCollapsed();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleCollapsed]);

  useEffect(() => {
    if (mobileOpen && window.matchMedia('(max-width: 760px)').matches) {
      activeButtonRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      return;
    }
    // Desktop: a long menu (the manager's) scrolls on its own; keep the current page's item in view inside it.
    const button = activeButtonRef.current;
    const nav = button?.closest('nav');
    if (!button || !nav || nav.scrollHeight <= nav.clientHeight) return;
    const navBox = nav.getBoundingClientRect();
    const box = button.getBoundingClientRect();
    if (box.top < navBox.top || box.bottom > navBox.bottom) {
      const z = uiZoom(); // the boxes are in screen pixels, scrollTop in CSS pixels
      nav.scrollTop += (box.top - navBox.top) / z - (nav.clientHeight - box.height / z) / 2;
    }
  }, [active, mobileOpen]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigate = (id) => {
    onNav(id);
    setMobileOpen(false);
  };
  const openChatWith = (p) => {
    requestOpenChat(p.convId);
    navigate('chat');
  };

  // Phone app bar: Tasks and Chat sit on the bar itself, Home is the dashboard; every other page goes in its Menu.
  const homeId = isEmployee ? 'tasks' : 'overview';
  const tabBarMenu = navItems.filter((n) => !['tasks', 'chat', homeId].includes(n.id));

  return (
    <>
    <MobileTabBar
      page={page || active}
      homeId={homeId}
      menuItems={tabBarMenu}
      profile={profile}
      onNav={onNav}
      onNewTask={onNewTask}
      onOpenAI={onOpenAI}
      onSignOut={signOut}
      chatUnread={chatUnread}
      reviewCount={reviewCount}
    />
    <button
      type="button"
      className="taskflow-mobile-menu-trigger"
      onClick={() => setMobileOpen(true)}
      aria-label="Open navigation menu"
      aria-expanded={mobileOpen}
      aria-controls="taskflow-sidebar-navigation"
    >
      <Menu size={20} aria-hidden="true" />
    </button>
    {mobileOpen && <button type="button" className="taskflow-mobile-menu-backdrop" onClick={() => setMobileOpen(false)} aria-label="Close navigation menu" />}
    <aside
      id="taskflow-sidebar-navigation"
      className={`taskflow-sidebar${isEmployee ? ' is-employee' : ''}${role === 'manager' ? ' is-manager' : ''}${collapsed ? ' is-collapsed' : ''}${mobileOpen ? ' is-mobile-open' : ''}`}
      data-collapsed={collapsed}
      style={{
        width: collapsed ? 68 : 220,
        transition: 'width 200ms ease',
        overflow: 'hidden',
        flexShrink: 0,
        background: 'var(--tf-panel)',
        borderRight: '1px solid var(--tf-border)',
        display: 'flex',
        flexDirection: 'column',
        height: 'calc(100vh / var(--tf-zoom, 1))',
        position: 'sticky',
        top: 0,
      }}
    >
      <div
        style={{
          padding: '17px 16px',
          borderBottom: '1px solid var(--tf-border)',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <img className="taskflow-sidebar-logo" src="/logo-mark.png" alt="" width={24} height={24} style={{ width: 24, height: 24, borderRadius: 7, flexShrink: 0 }} />
        <span className="taskflow-sidebar-titles" style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1, lineHeight: 1.15 }}>
          <span className="taskflow-sidebar-brand" style={{ fontFamily: 'var(--font-display)', fontSize: 17, fontWeight: 600, color: 'var(--tf-text)', letterSpacing: '-0.02em' }}>
            TaskFlow
          </span>
          <span className="taskflow-sidebar-role"
            style={{
              fontSize: 10,
              fontWeight: 600,
              color: 'var(--tf-muted)',
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              marginTop: 2,
            }}
          >
            {role === 'manager' ? 'Manager' : isEmployee ? 'Employee' : 'Admin'}
          </span>
        </span>
        <button
          type="button"
          className="taskflow-mobile-menu-close"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          title="Close navigation menu"
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="taskflow-sidebar-toggle"
          onClick={toggleCollapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          title={`${collapsed ? 'Expand' : 'Collapse'} sidebar (Ctrl+B)`}
        >
          {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
      </div>

      <ScrollingNav>
        {navItems.map(({ id, icon: Icon, label, section }) => {
          const isActive = active === id;
          const count = id === 'reviews' ? reviewCount : 0;
          return (
            <React.Fragment key={id}>
            {section && <div className="taskflow-sidebar-section" aria-hidden="true">{section}</div>}
            <NavRow chat={id === 'chat'} active={isActive} faces={<ChatFaces people={chatPeople} onOpen={openChatWith} />}>
            <button
              ref={isActive ? activeButtonRef : undefined}
              type="button"
              onClick={() => navigate(id)}
              aria-current={isActive ? 'page' : undefined}
              title={collapsed ? label : undefined}
              aria-label={count ? `${label}, ${count} waiting` : label}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 12px',
                borderRadius: 11,
                border: 'none',
                cursor: 'pointer',
                width: '100%',
                textAlign: 'left',
                background: isActive ? 'var(--tf-pearl)' : 'transparent',
                color: isActive ? 'var(--color-primary)' : 'var(--tf-muted)',
                fontSize: 15,
                fontWeight: isActive ? 600 : 400,
                fontFamily: 'inherit',
                transition: 'color 120ms ease, background 120ms ease',
                borderLeft: isActive ? '3px solid var(--color-primary)' : '3px solid transparent',
                paddingLeft: isActive ? 9 : 12,
              }}
            >
              <span style={{ position: 'relative', display: 'inline-flex' }}>
                <Icon size={17} strokeWidth={isActive ? 2 : 1.5} />
                {id === 'chat' && chatUnread > 0 && (
                  <span className="taskflow-chat-unread" aria-label={`${chatUnread} unread chat messages`}>
                    {chatUnread > 99 ? '99+' : chatUnread}
                  </span>
                )}
              </span>
              <span className="taskflow-sidebar-label">{label}</span>
              {count > 0 && <span className="taskflow-nav-count" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
            </button>
            </NavRow>
            </React.Fragment>
          );
        })}
      </ScrollingNav>

      <div style={{ padding: '12px', borderTop: '1px solid var(--tf-border)' }}>
        <div className={`taskflow-sidebar-user${active === 'profile' ? ' is-active' : ''}`} style={{ padding: '8px 10px', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 10, borderRadius: 11, background: active === 'profile' ? 'var(--tf-pearl)' : 'transparent' }}>
          <button type="button" onClick={() => navigate('profile')} aria-label="Open your profile" aria-current={active === 'profile' ? 'page' : undefined} title="Your profile" style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, padding: 0, textAlign: 'left', border: 'none', borderRadius: 8, cursor: 'pointer', background: 'transparent' }}>
          <UserAvatar profile={profile} size={36} />
          <div className="taskflow-sidebar-user-copy" style={{ overflow: 'hidden', flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--tf-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {profile?.full_name || 'Admin'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--tf-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {profile?.email}
            </div>
          </div>
          </button>
        </div>
        <button
          type="button"
          onClick={signOut}
          aria-label="Sign out"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '9px 12px',
            width: '100%',
            border: 'none',
            cursor: 'pointer',
            borderRadius: 11,
            background: 'transparent',
            color: 'var(--tf-muted)',
            fontSize: 14,
            fontFamily: 'inherit',
            transition: 'color 120ms ease, background 120ms ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = 'var(--status-danger)';
            e.currentTarget.style.background = 'var(--status-danger-bg)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = 'var(--tf-muted)';
            e.currentTarget.style.background = 'transparent';
          }}
        >
          <LogOut size={14} /> <span className="taskflow-sidebar-label">Sign Out</span>
        </button>
      </div>
    </aside>
    </>
  );
}
