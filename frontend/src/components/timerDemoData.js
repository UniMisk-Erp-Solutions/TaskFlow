// Sample data for previewing Timer Analytics: 100 tasks, 8 people and their timer sessions over the last 60 days.
// Shown only when the URL has ?demo-timer. Nothing is saved or sent anywhere.

// On with ?demo-timer (then it stays on for the browser tab) or whenever the app runs against the local mock API.
export function isTimerDemo() {
  if (typeof window === 'undefined') return false;
  try {
    if (import.meta.env.VITE_SUPABASE_ANON_KEY === 'local-demo-key') return true;
    if (new URLSearchParams(window.location.search).has('demo-timer')) {
      window.sessionStorage.setItem('taskflow-demo-timer', '1');
      return true;
    }
    return window.sessionStorage.getItem('taskflow-demo-timer') === '1';
  } catch {
    return false;
  }
}

const PEOPLE = [
  ['tm-1', 'Meera Joshi'], ['tm-2', 'Kabir Singh'], ['tm-3', 'Ananya Rao'], ['tm-4', 'Rohan Desai'],
  ['tm-5', 'Isha Kapoor'], ['tm-6', 'Vikram Nair'], ['tm-7', 'Sara Thomas'],
];

const VERBS = ['Design', 'Build', 'Review', 'Fix', 'Write', 'Plan', 'Test', 'Update', 'Refactor', 'Research'];
const THINGS = [
  'onboarding flow', 'billing page', 'pricing copy', 'login screen', 'dashboard charts', 'email templates', 'search filters',
  'mobile navigation', 'invoice export', 'team settings', 'API rate limits', 'release notes', 'customer interviews',
  'help centre articles', 'notification rules', 'file uploads', 'calendar sync', 'kanban drag and drop', 'chat threads', 'leave approvals',
];

// Projects the sample tasks belong to; about one task in ten has none.
const PROJECTS = [
  ['tm-p1', 'Website relaunch'], ['tm-p2', 'Billing v2'], ['tm-p3', 'Mobile app'], ['tm-p4', 'Help centre'],
  ['tm-p5', 'Onboarding revamp'], ['tm-p6', 'Data export'], ['tm-p7', 'Partner portal with a very long project name for testing'],
];

// [status, kanban column, how many] — 100 in all
const MIX = [
  ['completed', 'done', 34], ['in_progress', 'in_progress', 24], ['submitted', 'review', 12],
  ['rejected', 'in_progress', 5], ['todo', 'to_do', 16], ['todo', 'backlog', 9],
];

/** Small seeded random generator, so the sample looks the same on every visit. */
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function buildTimerDemo(me = {}) {
  const rand = rng(20261224);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const meId = me.id || 'tm-me';
  const people = [{ id: meId, full_name: me.full_name || me.email || 'You', email: me.email || '' }, ...PEOPLE.map(([id, full_name]) => ({ id, full_name, email: `${full_name.split(' ')[0].toLowerCase()}@demo.test` }))];
  const now = Date.now();
  const day = 86_400_000;

  const tasks = [];
  const sessions = [];
  let sid = 0;
  let running = 0;
  MIX.forEach(([status, column, count]) => {
    for (let i = 0; i < count; i += 1) {
      const n = tasks.length;
      // About a third of the tasks are the signed-in user's, so "My task time" has plenty in it.
      const owner = n % 3 === 0 ? people[0] : pick(people.slice(1));
      const helper = rand() < 0.18 ? pick(people.filter((p) => p.id !== owner.id)) : null;
      const assignees = helper ? [owner.id, helper.id] : [owner.id];
      const task = {
        id: `tm-task-${n + 1}`,
        title: `${VERBS[n % VERBS.length]} ${THINGS[(n * 7) % THINGS.length]}${n >= 60 ? ` (part ${Math.floor(n / 20)})` : ''}`,
        status,
        kanban_column: column,
        assignee_id: owner.id,
        assignee_ids: assignees,
        priority: pick(['high', 'medium', 'medium', 'low']),
        ...(() => {
          if (rand() < 0.1) return { project_id: null, project_name: null };
          const [project_id, project_name] = PROJECTS[Math.floor(rand() * rand() * PROJECTS.length)]; // a few big projects, a long tail
          return { project_id, project_name };
        })(),
        created_at: new Date(now - (20 + rand() * 50) * day).toISOString(),
      };
      tasks.push(task);
      if (status === 'todo') continue; // no timer on work that hasn't started

      // Sessions: finished work has more of them and ends further back.
      const finished = status === 'completed' || status === 'submitted';
      const endBack = finished ? 1 + rand() * 50 : rand() * 6; // days ago the last session ended
      let cursor = now - endBack * day;
      let lastEnd = 0;
      assignees.forEach((uid, who) => {
        const count = who === 0 ? 1 + Math.floor(rand() * (finished ? 7 : 4)) : 1 + Math.floor(rand() * 2);
        for (let k = 0; k < count; k += 1) {
          const minutes = 15 + Math.floor(rand() * rand() * 220); // mostly short, a few long stretches
          const start = new Date(cursor - minutes * 60_000);
          start.setHours(9 + Math.floor(rand() * 8), Math.floor(rand() * 60), 0, 0);
          const end = new Date(start.getTime() + minutes * 60_000);
          if (end.getTime() > now) continue;
          sessions.push({ id: `tm-s-${(sid += 1)}`, task_id: task.id, user_id: uid, started_at: start.toISOString(), ended_at: end.toISOString() });
          lastEnd = Math.max(lastEnd, end.getTime());
          cursor = start.getTime() - (0.3 + rand() * 2.5) * day;
        }
      });
      if (finished && lastEnd) task.work_ended_at = new Date(lastEnd).toISOString();
      // A few timers are running right now.
      if (status === 'in_progress' && running < 4 && (running === 0 || rand() < 0.3)) {
        running += 1;
        sessions.push({ id: `tm-s-${(sid += 1)}`, task_id: task.id, user_id: owner.id, started_at: new Date(now - (8 + rand() * 70) * 60_000).toISOString(), ended_at: null });
      }
    }
  });
  return { tasks, sessions, people };
}
