// Sample teammates for previewing the manager pages with a big team: 50 extra people in a demo team, each with tasks in
// every status. Turned on with ?demo-team in the URL (it then stays on for the tab), or automatically against the local
// mock API. Nothing here is saved.

const FLAG = 'taskflow-demo-team';

export function isManagerDemo() {
  if (typeof window === 'undefined') return false;
  try {
    if (new URLSearchParams(window.location.search).has('demo-team')) window.sessionStorage.setItem(FLAG, '1');
    if (window.sessionStorage.getItem(FLAG) === '1') return true;
  } catch { /* storage blocked: fall through */ }
  return import.meta.env.VITE_SUPABASE_ANON_KEY === 'local-demo-key';
}

const FIRST = ['Aarav', 'Diya', 'Kabir', 'Anika', 'Reyansh', 'Saanvi', 'Vihaan', 'Myra', 'Aditya', 'Kiara', 'Ishaan', 'Avni',
  'Arnav', 'Pari', 'Dhruv', 'Riya', 'Yash', 'Tanvi', 'Laksh', 'Navya', 'Ayaan', 'Sia', 'Rudra', 'Ira', 'Shaurya'];
const LAST = ['Sharma', 'Verma', 'Kapoor', 'Menon', 'Chopra', 'Bhat', 'Kulkarni', 'Desai', 'Agarwal', 'Banerjee', 'Saxena',
  'Trivedi', 'Pandey', 'Ghosh', 'Hegde', 'Mishra', 'Thakur', 'Naidu', 'Chatterjee', 'Sinha'];
// A few names that test the layout: very long, accented, one word, and an email with no name.
const SPECIAL = {
  7: 'Venkatanarasimharajuvaripeta Subramaniam',
  19: 'Zoë Fernández-Ortiz',
  28: 'Prakash',
  41: '',
};

const VERBS = ['Draft', 'Review', 'Update', 'Design', 'Test', 'Fix', 'Plan', 'Write', 'Audit', 'Ship'];
const THINGS = ['invoice export', 'support macros', 'pricing FAQ', 'sales deck', 'API docs', 'release notes', 'tax report',
  'onboarding checklist', 'status page', 'partner contract', 'hiring rubric', 'Q1 roadmap', 'refund flow', 'demo video'];
// [status, weight]: most work is to do or in progress, some waiting for review, a little blocked or sent back.
const STATUSES = [['pending', 5], ['in_progress', 5], ['submitted', 3], ['completed', 4], ['blocked', 1], ['rejected', 1]];

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function weighted(rand) {
  const total = STATUSES.reduce((n, [, w]) => n + w, 0);
  let r = rand() * total;
  for (const [status, w] of STATUSES) { r -= w; if (r < 0) return status; }
  return 'pending';
}

let cache = null;

/** { team, people, tasks } — built once per page load, so ids stay stable while you click around. */
export function buildManagerDemo() {
  if (cache) return cache;
  const rand = rng(50_2026);
  const now = Date.now();
  const day = 86_400_000;
  const iso = (ms) => new Date(ms).toISOString();
  const date = (ms) => iso(ms).slice(0, 10);

  const people = Array.from({ length: 50 }, (_, i) => {
    const name = i in SPECIAL ? SPECIAL[i] : `${FIRST[i % FIRST.length]} ${LAST[(i * 7) % LAST.length]}`;
    const handle = (name || `teammate${i + 1}`).toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.');
    return { id: `dm-${i + 1}`, full_name: name, email: `${handle || `teammate${i + 1}`}@demo.test`, role: 'employee' };
  });

  const tasks = [];
  people.forEach((person, i) => {
    // Everyone gets 0-7 tasks: a couple of people have none, a few are swamped.
    const count = i % 17 === 5 ? 0 : i % 11 === 3 ? 7 : 1 + Math.floor(rand() * 5);
    for (let k = 0; k < count; k += 1) {
      const n = tasks.length + 1;
      const status = weighted(rand);
      const due = Math.round(-6 + rand() * 20);
      const updated = now - rand() * 5 * day;
      const task = {
        id: `dm-task-${n}`,
        title: `${VERBS[n % VERBS.length]} ${THINGS[(n * 5) % THINGS.length]}`,
        description: 'Sample task for previewing a big team. Nothing here is saved.',
        status,
        priority: ['high', 'medium', 'medium', 'low'][Math.floor(rand() * 4)],
        due_date: date(now + due * day),
        kanban_column: status === 'in_progress' || status === 'rejected' ? 'in_progress' : 'todo',
        kanban_order: n,
        assignee_id: person.id,
        assignee_ids: [person.id],
        created_by: person.id,
        created_at: iso(now - (8 + rand() * 30) * day),
        updated_at: iso(updated),
        task_kind: 'individual',
        demo: true,
      };
      if (status === 'submitted') {
        Object.assign(task, { review_stage: rand() < 0.75 ? 'manager' : 'admin', submission_notes: rand() < 0.5 ? 'Ready for a look.' : null });
      }
      if (status === 'rejected') task.approval_notes = 'Please tighten the summary and resubmit.';
      // Now and then a task is shared with a second teammate.
      if (rand() < 0.12) {
        const other = people[(i + 1 + Math.floor(rand() * 49)) % 50];
        task.assignee_ids = [person.id, other.id];
      }
      tasks.push(task);
    }
  });

  const team = { id: 'dm-team', name: 'Operations (sample, 50 people)', members: people };
  cache = { team, people, tasks };
  return cache;
}
