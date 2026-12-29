import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle, CalendarCheck, CalendarClock, CheckCircle2, ClipboardCheck, Clock, ListChecks, Users, Video,
} from 'lucide-react';
import api from './api';
import { useAuth } from './AuthContext';

// The "at a glance" boxes at the top of each portal's dashboard, in their default order. Everyone can hide the ones
// they don't care about in Settings, and can choose different boxes for phone and desktop.
export const DASHBOARD_TILES = {
  admin: [
    { id: 'pending-approval', label: 'Pending approval', icon: ClipboardCheck, tone: 'ink' },
    { id: 'pending-tasks', label: 'Pending tasks', icon: Clock, tone: 'lavender' },
    { id: 'pending-meetings', label: 'Pending meetings', icon: Video, tone: 'sky' },
    { id: 'completed-tasks', label: 'Completed tasks', icon: CheckCircle2, tone: 'lime' },
    { id: 'completed-meetings', label: 'Completed meetings', icon: CalendarCheck, tone: 'mint' },
    { id: 'overdue-tasks', label: 'Overdue tasks', icon: AlertTriangle, tone: 'rose' },
    { id: 'overdue-meetings', label: 'Overdue meetings', icon: CalendarClock, tone: 'yellow' },
    { id: 'team-members', label: 'Team members', icon: Users, tone: 'white' },
  ],
  manager: [
    { id: 'needs-approval', label: 'Needs your approval', icon: ClipboardCheck, tone: 'ink' },
    { id: 'my-tasks', label: 'My tasks', icon: ListChecks, tone: 'white' },
    { id: 'pending', label: 'Pending', icon: Clock, tone: 'lavender' },
    { id: 'completed', label: 'Completed', icon: CheckCircle2, tone: 'lime' },
    { id: 'overdue', label: 'Overdue', icon: AlertTriangle, tone: 'rose' },
  ],
  employee: [
    { id: 'my-tasks', label: 'My tasks', icon: ListChecks, tone: 'ink' },
    { id: 'pending', label: 'Pending', icon: Clock, tone: 'lavender' },
    { id: 'completed', label: 'Completed', icon: CheckCircle2, tone: 'lime' },
    { id: 'overdue', label: 'Overdue', icon: AlertTriangle, tone: 'rose' },
  ],
};

export const PHONE_QUERY = '(max-width: 760px)';

// A layout stores what is HIDDEN, so a box added later shows up for everyone by default.
//   split: false -> `desktop` is used on every screen; true -> phones use `phone` instead.
const EMPTY_LAYOUT = Object.freeze({ split: false, desktop: Object.freeze([]), phone: Object.freeze([]) });
const ID_RE = /^[a-z0-9-]{1,40}$/;
const cleanIds = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && ID_RE.test(x)))].slice(0, 30) : []);

export function cleanLayouts(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const board of Object.keys(DASHBOARD_TILES)) {
    const v = raw[board];
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[board] = { split: v.split === true, desktop: cleanIds(v.desktop), phone: cleanIds(v.phone) };
    }
  }
  return out;
}

// ── One store for the whole app, so a change in Settings shows on the dashboard straight away. It is kept in
// localStorage (instant on the next visit) and on the server (so the phone layout set on a laptop reaches the phone).
const storageKey = (userId) => `tf-dashboard-tiles:${userId || 'anon'}`;
let currentUser;
let layouts = {};
let editedSinceLoad = false;
let pushTimer = null;
const listeners = new Set();

function emit() {
  listeners.forEach((fn) => fn());
}

function readLocal(userId) {
  try {
    return cleanLayouts(JSON.parse(window.localStorage.getItem(storageKey(userId)) || '{}'));
  } catch {
    return {};
  }
}

function writeLocal() {
  try {
    window.localStorage.setItem(storageKey(currentUser), JSON.stringify(layouts));
  } catch {
    /* private mode or full storage: the server copy still has it */
  }
}

async function loadFromServer(userId) {
  try {
    const { data } = await api.get('/notifications/preferences');
    if (currentUser !== userId || editedSinceLoad) return; // signed out meanwhile, or the person already changed something
    if (data && data.dashboard_tiles && typeof data.dashboard_tiles === 'object') {
      layouts = cleanLayouts(data.dashboard_tiles);
      writeLocal();
      emit();
    }
  } catch {
    /* offline or not signed in: keep the local copy */
  }
}

function syncUser(userId) {
  if (currentUser !== userId) {
    currentUser = userId;
    layouts = typeof window === 'undefined' ? {} : readLocal(userId);
    editedSinceLoad = false;
    if (userId) loadFromServer(userId);
  }
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const getSnapshot = () => layouts;

export function setLayout(board, next) {
  layouts = { ...layouts, [board]: cleanLayouts({ [board]: next })[board] || EMPTY_LAYOUT };
  editedSinceLoad = true;
  writeLocal();
  emit();
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    api.patch('/notifications/preferences', { dashboard_tiles: layouts }).catch(() => {});
  }, 500);
}

const phoneQuery = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(PHONE_QUERY) : null);

function useIsPhone() {
  const [isPhone, setIsPhone] = useState(() => !!phoneQuery()?.matches);
  useEffect(() => {
    const query = phoneQuery();
    if (!query) return undefined;
    const onChange = () => setIsPhone(query.matches);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);
  return isPhone;
}

/** The saved layout for a board plus a setter; used by Settings. */
export function useDashboardLayout(board) {
  const auth = useAuth();
  syncUser(auth?.user?.id || auth?.profile?.id);
  const all = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const isPhone = useIsPhone();
  return { layout: all[board] || EMPTY_LAYOUT, setLayout: (next) => setLayout(board, next), isPhone };
}

/** The boxes to show right now on this screen, in order. */
export function useGlanceTiles(board) {
  const { layout, isPhone } = useDashboardLayout(board);
  const hidden = layout.split && isPhone ? layout.phone : layout.desktop;
  return (DASHBOARD_TILES[board] || []).filter((tile) => !hidden.includes(tile.id));
}
