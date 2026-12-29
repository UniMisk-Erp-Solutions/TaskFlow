// Sample chats for previewing the Chat page: 13 people, groups and private chats covering the edge cases (unread
// counts past 99, edits, replies to deleted messages, code, long messages, links, emoji, photos, PDFs, files, voice
// notes, system messages, a member who joined late, an empty group, a group where only you are left, a person no
// longer in the workspace, a chat untouched for a year...).
//
// Shown when the URL has ?demo-chat (it then stays on for the browser tab) or when the app runs against the local
// mock API. Nothing is saved: a small in-memory stand-in for the Supabase client answers every call ChatPage makes,
// so sending, editing, deleting, creating groups and so on all work, and are forgotten on reload.

const MOCK_KEY = 'local-demo-key';
const FLAG = 'taskflow-demo-chat';

export function isChatDemo() {
  if (typeof window === 'undefined') return false;
  try {
    if (import.meta.env.VITE_SUPABASE_ANON_KEY === MOCK_KEY) return true;
    if (new URLSearchParams(window.location.search).has('demo-chat')) {
      window.sessionStorage.setItem(FLAG, '1');
      return true;
    }
    return window.sessionStorage.getItem(FLAG) === '1';
  } catch {
    return false;
  }
}

// ── People ───────────────────────────────────────────────────────────────────────────────────────────────────────
const PEOPLE = [
  ['u1', 'Priya Shah', 'admin'],
  ['u2', 'Rahul Mehta', 'manager'],
  ['u3', 'Alexandra Konstantinopoulou-Vanderbilt', 'employee'], // very long name
  ['u4', null, 'employee'], // no name, only an email
  ['u5', 'Karan Patel', 'manager'],
  ['u6', 'Sara Khan', 'employee'],
  ['u7', 'Vikram Iyer', 'employee'],
  ['u8', 'Neha Joshi', 'employee'],
  ['u9', 'Zoë Fernandes 🌸', 'employee'], // accents and emoji
  ['u10', 'Arjun Nair', 'employee'],
  ['u11', 'Meera Pillai', 'employee'],
  ['u12', 'Dev', 'employee'], // single word
  ['u13', 'Tara Singh', 'employee'],
];
const EMAILS = { u4: 'ops.desk@example.test' };
const GONE = 'dc-gone'; // someone who left the company: still in old messages, no longer in the directory

const id = (k) => (k === GONE ? GONE : `dc-${k}`);

// ── Sample files (data: URLs, so they work with no server) ─────────────────────────────────────────────────────────
function svgPhoto(label, a, b) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="640" height="420" fill="url(#g)"/><circle cx="500" cy="110" r="54" fill="#fff" opacity=".55"/><path d="M0 330 L170 200 L300 310 L420 230 L640 360 L640 420 L0 420Z" fill="#111114" opacity=".35"/><text x="32" y="64" font-family="Inter,Arial" font-size="34" font-weight="700" fill="#111114">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
function tallPhoto() {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="1100"><rect width="300" height="1100" fill="#d7cefb"/><text x="24" y="60" font-family="Inter,Arial" font-size="26" font-weight="700" fill="#33238f">Very tall screenshot</text><text x="24" y="1070" font-family="Inter,Arial" font-size="20" fill="#33238f">…bottom of the page</text></svg>';
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
function tinyPdf(title) {
  const text = `BT /F1 24 Tf 72 720 Td (${title}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(body.length); body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = body.length;
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return `data:application/pdf;base64,${btoa(body)}`;
}
function silentWav(seconds = 2) {
  const rate = 8000;
  const n = rate * seconds;
  const buf = new Uint8Array(44 + n);
  const dv = new DataView(buf.buffer);
  const str = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); dv.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, rate, true); dv.setUint32(28, rate, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true);
  str(36, 'data'); dv.setUint32(40, n, true);
  buf.fill(128, 44);
  let bin = '';
  buf.forEach((b) => { bin += String.fromCharCode(b); });
  return `data:audio/wav;base64,${btoa(bin)}`;
}
const csv = (rows) => `data:text/csv;charset=utf-8,${encodeURIComponent(rows)}`;

// Paths starting with "demo/" are answered from here instead of storage.
const files = new Map();
let filesReady = false;
function ensureFiles() {
  if (filesReady) return;
  filesReady = true;
  files.set('demo/launch.svg', svgPhoto('Launch day 🚀', '#e4f56c', '#7fd1ae'));
  files.set('demo/moodboard.svg', svgPhoto('Moodboard v3', '#d7cefb', '#cfe2f3'));
  files.set('demo/offsite.svg', svgPhoto('Team offsite', '#ffd6a5', '#fdffb6'));
  files.set('demo/tall.svg', tallPhoto());
  files.set('demo/invoice.pdf', tinyPdf('Invoice #2026-118'));
  files.set('demo/spec.pdf', tinyPdf('Release 2.4 spec'));
  files.set('demo/report.csv', csv('name,hours\nPriya,38\nRahul,41\n'));
  files.set('demo/voice.wav', silentWav(3));
  files.set('demo/big.zip', csv('pretend this is a big zip'));
}

/** The address of a demo file, or null when the path is not one. */
export function demoChatFileUrl(path) {
  if (!path || !String(path).startsWith('demo/')) return null;
  ensureFiles();
  return files.get(path) || null;
}

// ── Conversations and messages ────────────────────────────────────────────────────────────────────────────────────
// A time `daysAgo` days back at hh:mm (today's times are kept in the past).
function at(daysAgo, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(h, m, 0, 0);
  if (d > new Date()) d.setTime(Date.now() - (60 - m) * 60000 - Math.random() * 60000);
  return d.toISOString();
}

const ATT = {
  launch: { attachment_path: 'demo/launch.svg', attachment_name: 'launch-day.png', attachment_type: 'image/svg+xml', attachment_size: 482113 },
  mood: { attachment_path: 'demo/moodboard.svg', attachment_name: 'moodboard-v3.png', attachment_type: 'image/svg+xml', attachment_size: 1210443 },
  offsite: { attachment_path: 'demo/offsite.svg', attachment_name: 'IMG_20261219_181205.jpg', attachment_type: 'image/svg+xml', attachment_size: 3984588 },
  tall: { attachment_path: 'demo/tall.svg', attachment_name: 'full-page-screenshot.png', attachment_type: 'image/svg+xml', attachment_size: 2211840 },
  invoice: { attachment_path: 'demo/invoice.pdf', attachment_name: 'Invoice #2026-118.pdf', attachment_type: 'application/pdf', attachment_size: 88123 },
  spec: { attachment_path: 'demo/spec.pdf', attachment_name: 'Release 2.4 – product spec (final, really final v7).pdf', attachment_type: 'application/pdf', attachment_size: 5242880 },
  report: { attachment_path: 'demo/report.csv', attachment_name: 'timesheet-december.csv', attachment_type: 'text/csv', attachment_size: 2048 },
  voice: { attachment_path: 'demo/voice.wav', attachment_name: 'voice-message.wav', attachment_type: 'audio/wav', attachment_size: 48044 },
  big: { attachment_path: 'demo/big.zip', attachment_name: 'design-assets-full-export.zip', attachment_type: 'application/zip', attachment_size: 1932735283 },
};

const LONG = `Quick recap of today's planning call, since a few people couldn't join:

1. Release 2.4 moves to Friday. QA found two blockers in the billing flow (proration rounding and the invoice email going out twice). Both have owners and should be fixed by Wednesday.
2. The mobile team needs final copy for the onboarding screens by Tuesday EOD, otherwise we slip the store submission by a week.
3. We agreed to freeze new feature work from Thursday noon. Anything not merged by then goes into 2.5.
4. Customer interviews: we have 6 booked, need 4 more. If you know a customer who'd talk to us for 20 minutes, ping Karan.
5. The office is closed on the 31st. Please log your leave in the Leave portal so the calendar is right.

Open questions: who owns the release notes this time, and do we announce on the blog or only by email? Reply here so it doesn't get lost in DMs. Thanks all!`;

const CODE = 'Found it, the timer query was missing the org filter:\n```sql\nselect task_id, sum(extract(epoch from (ended_at - started_at))) as seconds\nfrom task_timer_sessions\nwhere org_id = $1\n  and started_at >= now() - interval \'7 days\'\ngroup by task_id\norder by seconds desc;\n```\nFixed in the PR, can you review?';

// [conversation, sender, daysAgo, time, body, extra]  sender: 'me' | 'u1'..'u13' | GONE
// extra: { att, reply: label, label, edited, system }
function spec() {
  return {
    general: [
      [GONE, 40, '10:02', 'Hi everyone! Excited to be here 👋', { label: 'g0' }],
      ['u1', 40, '10:05', 'Welcome to the team!'],
      ['u2', 12, '09:00', 'Reminder: all-hands on Friday at 4. Agenda in the doc.'],
      [GONE, 9, '17:30', 'left the group', { system: true }],
      ['u5', 6, '11:20', LONG, { label: 'g-long' }],
      ['u6', 6, '11:24', 'Thanks for writing this up Karan 🙏', { reply: 'g-long' }],
      ['u3', 3, '15:10', 'Here is the link to the design review recording: https://example.test/recordings/design-review-2026-12-21?t=0&quality=1080p&captions=en'],
      ['u9', 2, '09:41', '🎉🎉🎉'],
      ['u7', 1, '18:02', 'Has anyone seen the projector remote? It was in the big meeting room yesterday.'],
      ['me', 1, '18:05', 'Second drawer under the TV 😄'],
      ['u7', 1, '18:06', 'You are a lifesaver'],
      ['u12', 0, '08:55', 'Morning! Coffee machine is fixed ☕', { label: 'g-coffee' }],
      ['u8', 0, '09:03', 'Finally!!', { reply: 'g-coffee' }],
      ['u1', 0, '09:15', 'Photos from yesterday’s launch party', { att: 'launch' }],
      ['u2', 0, '09:16', '', { att: 'offsite' }],
      ['u10', 0, '09:30', 'Supercalifragilisticexpialidocious_but_as_one_very_long_unbroken_token_that_should_wrap_instead_of_stretching_the_bubble_0123456789'],
      ['me', 0, '09:42', 'Great work everyone on the launch, the numbers look really good so far.', { edited: true }],
    ],
    design: [
      ['u8', 5, '14:00', 'Moodboard for the new onboarding 👇', { att: 'mood', label: 'd-mood' }],
      ['me', 5, '14:20', 'Love the palette. Can we try the lime as the main accent?', { reply: 'd-mood' }],
      ['u9', 4, '10:10', 'Tried it, posting variations tomorrow.'],
      ['u6', 0, '10:01', 'Variations are in Figma, page "Onboarding v3".'],
      ['u9', 0, '10:02', 'Also a full-page screenshot for anyone without Figma access', { att: 'tall' }],
      ['u8', 0, '10:05', 'Voting closes at 5pm!'],
    ],
    warroom: [
      ['u2', 2, '08:00', 'This channel is for the 2.4 release only. Please keep it focused.'],
      ['u5', 2, '08:05', 'Spec attached, final version.', { att: 'spec' }],
      ['me', 1, '09:00', 'joined the group', { system: true }],
      ['u7', 1, '09:15', CODE],
      ['u2', 1, '10:00', 'Status?'],
      ['u7', 1, '10:01', 'Tests green, deploying to staging.'],
    ],
    empty: [],
    alone: [
      ['me', 20, '12:00', 'created the group', { system: true }],
      ['u4', 20, '12:01', 'Hello?'],
      ['u4', 18, '09:00', 'left the group', { system: true }],
      ['u11', 18, '09:05', 'left the group', { system: true }],
    ],
    weekend: [
      ['me', 8, '19:00', 'created the group', { system: true }],
      ['me', 8, '19:01', 'renamed the group to "Weekend plans 🏕"', { system: true }],
      ['u13', 8, '19:10', 'Trek on Saturday? Leaving at 6am'],
      ['u12', 8, '19:12', 'In!'],
      ['me', 7, '08:00', 'removed Arjun Nair', { system: true }],
      ['u13', 7, '08:30', 'Bus is booked. 12 seats.'],
    ],
    // Private chats
    dm1: [
      ['u1', 0, '08:40', 'Can you review the Q1 roadmap before lunch?', { label: 'p1' }],
      ['me', 0, '08:45', 'Sure, looking now.', { reply: 'p1' }],
      ['me', 0, '08:46', 'One thing: the analytics item says Q2 in the title but Q1 in the body.', { edited: true }],
      ['u1', 0, '08:50', 'Good catch, fixed 👍'],
      ['me', 0, '08:52', 'Looks good to ship then.'],
    ],
    dm2: [
      ['me', 1, '16:00', 'Did the client approve the mockups?'],
      ['u2', 0, '11:00', 'Yes! Sending you the final one'],
      ['u2', 0, '11:01', '', { att: 'mood' }],
    ],
    dm3: [
      ['u3', 4, '10:00', 'Hi! Here is the doc I mentioned: https://docs.example.test/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit?usp=sharing&resourcekey=0-very-long-key-value'],
    ],
    dm4: [
      ['u4', 2, '07:30', 'Your monthly timesheet is ready for sign-off.', { att: 'report' }],
      ['me', 2, '07:45', 'Signed, thanks.'],
    ],
    dm5: [], // opened, nothing sent yet
    dm6: [
      ['u6', 370, '13:00', 'Happy new year! 🎆'],
      ['me', 370, '13:05', 'Happy new year Sara!'],
    ],
    dm7: [
      ['u7', 3, '11:00', CODE],
      ['me', 3, '11:10', 'Approved ✅'],
    ],
    dm8: [
      ['u8', 1, '12:00', 'Invoice for the stock photos', { att: 'invoice' }],
      ['u8', 1, '12:01', 'And the full asset export (it is big, sorry)', { att: 'big' }],
      ['me', 1, '12:30', '', { att: 'voice' }],
    ],
    dm9: [
      ['u9', 0, '07:00', '😂'],
      ['u9', 0, '07:00', '😂😂'],
      ['me', 0, '07:02', '🙈'],
    ],
    dm10: [
      ['u10', 2, '18:00', LONG],
      ['me', 2, '18:30', 'Thanks, very helpful.'],
    ],
    dm11: [
      ['u11', 3, '09:00', 'This message gets deleted', { label: 'deleted', deleted: true }],
      ['me', 3, '09:05', 'Replying to something that was deleted afterwards', { reply: 'deleted' }],
      ['u11', 3, '09:06', 'Oops, yes, I removed it.'],
    ],
    dm12: [
      ['u12', 0, '10:00', 'hey'],
      ['u12', 0, '10:00', 'are you there'],
      ['u12', 0, '10:00', 'quick question'],
      ['u12', 0, '10:01', 'about the release'],
      ['u12', 0, '10:01', 'never mind'],
      ['u12', 0, '10:01', 'found it'],
      ['u12', 0, '10:02', 'actually no'],
      ['u12', 0, '10:02', 'call me?'],
      ['u12', 0, '10:03', '📞'],
    ],
    dm13: [
      ['u13', 1, '20:00', 'Are we still on for tomorrow?'],
      ['me', 0, '07:30', 'Yes, see you at 10!'],
    ],
  };
}

// type, name, members (besides you), your role, unread, extra
const CONVS = [
  ['general', 'group', 'General', 'all', 'member', 4],
  ['design', 'team', 'Design Crew', ['u6', 'u8', 'u9', 'u13'], 'admin', 3],
  ['warroom', 'team', 'Release 2.4 war room 🚀 — backend, frontend, QA and the client-facing folks', ['u2', 'u5', 'u7', 'u10', 'u12'], 'member', 128, { joinedLate: true }],
  ['empty', 'team', 'Book club 📚', ['u3', 'u11'], 'admin', 0],
  ['alone', 'team', 'Old project (archived)', [], 'admin', 0],
  ['weekend', 'team', 'Weekend plans 🏕', ['u12', 'u13'], 'admin', 0],
  ['dm1', 'direct', null, ['u1'], 'member', 0, { theyRead: true }],
  ['dm2', 'direct', null, ['u2'], 'member', 2],
  ['dm3', 'direct', null, ['u3'], 'member', 1],
  ['dm4', 'direct', null, ['u4'], 'member', 0],
  ['dm5', 'direct', null, ['u5'], 'member', 0],
  ['dm6', 'direct', null, ['u6'], 'member', 0],
  ['dm7', 'direct', null, ['u7'], 'member', 0, { theyRead: true }],
  ['dm8', 'direct', null, ['u8'], 'member', 0],
  ['dm9', 'direct', null, ['u9'], 'member', 0, { theyRead: true }],
  ['dm10', 'direct', null, ['u10'], 'member', 0],
  ['dm11', 'direct', null, ['u11'], 'member', 0],
  ['dm12', 'direct', null, ['u12'], 'member', 9],
  ['dm13', 'direct', null, ['u13'], 'member', 0],
];

// ── The in-memory store ───────────────────────────────────────────────────────────────────────────────────────────
let me = null; // { id, full_name, email, role }
let store = null;
let seq = 0;
const newId = (p) => `${p}-${Date.now().toString(36)}-${(seq += 1)}`;

/** ChatPage and the unread badge tell the demo who is signed in, so "you" appears in the sample chats. */
export function setDemoChatUser(profile) {
  if (!profile?.id || me?.id === profile.id) return;
  me = { id: profile.id, full_name: profile.full_name || 'You', email: profile.email || 'you@example.test', role: profile.role || 'admin' };
  store = null; // reseed for this person
}

function seed() {
  if (store || !me) return store;
  const S = spec();
  const s = { members: [], convs: [], messages: [], unread: {} };
  s.members = [
    { id: me.id, full_name: me.full_name, email: me.email, role: me.role },
    ...PEOPLE.map(([k, name, role]) => ({ id: id(k), full_name: name, email: EMAILS[k] || `${(name || k).split(' ')[0].toLowerCase().replace(/[^a-z]/g, '')}@example.test`, role })),
  ];
  const allIds = PEOPLE.map(([k]) => k);
  CONVS.forEach(([key, type, name, who, myRole, unread, extra = {}]) => {
    const convId = `dc-conv-${key}`;
    const others = who === 'all' ? allIds : who;
    const rows = S[key] || [];
    const labels = {};
    const msgs = rows.map(([sender, d, t, body, x = {}]) => {
      const m = {
        id: newId('dc-msg'), conversation_id: convId, sender_id: sender === 'me' ? me.id : id(sender), body,
        created_at: at(d, t), edited_at: null, kind: x.system ? 'system' : null, reply_to_id: null,
        attachment_path: null, attachment_name: null, attachment_type: null, attachment_size: null,
        ...(x.att ? ATT[x.att] : {}),
      };
      if (x.edited) m.edited_at = new Date(new Date(m.created_at).getTime() + 3 * 60000).toISOString();
      if (x.label) labels[x.label] = m.id;
      if (x.reply) m.reply_to_id = labels[x.reply] || 'dc-missing';
      m.deleted = !!x.deleted;
      return m;
    });
    const kept = msgs.filter((m) => !m.deleted).map(({ deleted, ...m }) => m);
    s.messages.push(...kept);
    const last = kept[kept.length - 1];
    const lastMine = [...kept].reverse().find((m) => m.sender_id === me.id);
    const now = new Date().toISOString();
    const lastRead = (uid) => {
      if (extra.theyRead) return now;
      if (lastMine) return new Date(new Date(lastMine.created_at).getTime() - 60000).toISOString(); // not seen yet
      return last?.created_at || now;
    };
    const firstOf = kept.find((m) => m.kind === 'system' && m.sender_id === me.id && m.body === 'joined the group');
    const participants = [
      { user_id: me.id, role: myRole, history_from: extra.joinedLate && firstOf ? firstOf.created_at : null, last_read_at: now },
      ...others.map((k) => ({ user_id: id(k), role: 'member', history_from: null, last_read_at: lastRead(k) })),
    ];
    // Someone no longer in the directory still shows up in General's history and member list.
    if (key === 'general') participants.push({ user_id: GONE, role: 'member', history_from: null, last_read_at: null });
    s.convs.push({ id: convId, type, name, last_message_at: last?.created_at || at(30, '09:00'), chat_participants: participants });
    if (unread) s.unread[convId] = unread;
  });
  // The war room's 128 unread: pad it with messages so the count is real.
  const war = 'dc-conv-warroom';
  for (let i = 0; i < 122; i += 1) {
    s.messages.push({
      id: newId('dc-msg'), conversation_id: war, sender_id: id(['u2', 'u5', 'u7', 'u10', 'u12'][i % 5]),
      body: `Build #${4100 + i}: ${i % 7 === 0 ? 'failed ❌ (flaky test, retrying)' : 'passed ✅'}`,
      created_at: new Date(Date.now() - (122 - i) * 4 * 60000).toISOString(), edited_at: null, kind: null, reply_to_id: null,
      attachment_path: null, attachment_name: null, attachment_type: null, attachment_size: null,
    });
  }
  s.convs.find((c) => c.id === war).last_message_at = new Date(Date.now() - 4 * 60000).toISOString();
  store = s;
  return store;
}

function memberName(uid) {
  const u = store?.members.find((x) => x.id === uid);
  return u?.full_name || u?.email || 'someone';
}

function systemMessage(convId, body) {
  const m = {
    id: newId('dc-msg'), conversation_id: convId, sender_id: me.id, body, created_at: new Date().toISOString(),
    edited_at: null, kind: 'system', reply_to_id: null, attachment_path: null, attachment_name: null, attachment_type: null, attachment_size: null,
  };
  store.messages.push(m);
  const c = store.convs.find((x) => x.id === convId);
  if (c) c.last_message_at = m.created_at;
}

// ── The Supabase stand-in ─────────────────────────────────────────────────────────────────────────────────────────
const clone = (v) => JSON.parse(JSON.stringify(v));

class Query {
  constructor(table) {
    this.table = table;
    this.op = 'select';
    this.filters = [];
    this.orderBy = null;
    this.max = null;
    this.payload = null;
    this.one = false;
  }

  select() { if (this.op === 'select') this.op = 'select'; return this; }

  insert(row) { this.op = 'insert'; this.payload = row; return this; }

  update(patch) { this.op = 'update'; this.payload = patch; return this; }

  delete() { this.op = 'delete'; return this; }

  eq(col, val) { this.filters.push([col, val]); return this; }

  gte(col, val) { this.tests = [...(this.tests || []), (r) => String(r[col]) >= String(val)]; return this; }

  in(col, vals) { this.tests = [...(this.tests || []), (r) => vals.includes(r[col])]; return this; }

  order(col, opts = {}) { this.orderBy = [col, opts.ascending !== false]; return this; }

  limit(n) { this.max = n; return this; }

  single() { this.one = true; return this; }

  then(resolve, reject) {
    try {
      resolve(this.run());
    } catch (e) {
      if (reject) reject(e); else resolve({ data: null, error: { message: e.message } });
    }
  }

  match(row) { return this.filters.every(([c, v]) => row[c] === v) && (this.tests || []).every((t) => t(row)); }

  run() {
    const s = seed();
    if (!s) return { data: [], error: null };
    if (this.table === 'profiles') return { data: clone(s.members.filter((m) => (this.tests || []).every((t) => t(m)))), error: null };
    if (this.table === 'chat_conversations') {
      const mine = s.convs.filter((c) => c.chat_participants.some((p) => p.user_id === me.id));
      mine.sort((a, b) => (b.last_message_at || '').localeCompare(a.last_message_at || ''));
      return { data: clone(mine), error: null };
    }
    if (this.table !== 'chat_messages') return { data: [], error: null };

    if (this.op === 'insert') {
      const row = {
        id: newId('dc-msg'), created_at: new Date().toISOString(), edited_at: null, kind: null, reply_to_id: null,
        attachment_path: null, attachment_name: null, attachment_type: null, attachment_size: null, ...this.payload,
      };
      delete row.org_id;
      s.messages.push(row);
      const c = s.convs.find((x) => x.id === row.conversation_id);
      if (c) c.last_message_at = row.created_at;
      maybeReply(row);
      return { data: clone(row), error: null };
    }
    if (this.op === 'update') {
      s.messages.forEach((m) => { if (this.match(m)) Object.assign(m, this.payload); });
      return { data: null, error: null };
    }
    if (this.op === 'delete') {
      s.messages = s.messages.filter((m) => !this.match(m));
      return { data: null, error: null };
    }
    let rows = s.messages.filter((m) => this.match(m));
    const convId = this.filters.find(([c]) => c === 'conversation_id')?.[1];
    const mineP = s.convs.find((c) => c.id === convId)?.chat_participants.find((p) => p.user_id === me.id);
    if (mineP?.history_from) rows = rows.filter((m) => m.created_at >= mineP.history_from);
    if (this.orderBy) {
      const [col, asc] = this.orderBy;
      rows = [...rows].sort((a, b) => (asc ? 1 : -1) * String(a[col]).localeCompare(String(b[col])));
    }
    if (this.max) rows = rows.slice(0, this.max);
    return { data: clone(rows), error: null };
  }
}

// A canned answer a few seconds after you message someone privately, so the thread feels alive.
const REPLIES = ['👍', 'Got it, thanks!', 'On it.', 'Sounds good to me.', 'Let me check and get back to you.', 'Haha, true 😄'];
function maybeReply(row) {
  const c = store.convs.find((x) => x.id === row.conversation_id);
  if (!c || c.type !== 'direct' || row.kind === 'system') return;
  const peer = c.chat_participants.find((p) => p.user_id !== me.id);
  if (!peer) return;
  window.setTimeout(() => {
    if (!store) return;
    peer.last_read_at = new Date().toISOString();
    const reply = {
      id: newId('dc-msg'), conversation_id: c.id, sender_id: peer.user_id, body: REPLIES[seq % REPLIES.length],
      created_at: new Date().toISOString(), edited_at: null, kind: null, reply_to_id: null,
      attachment_path: null, attachment_name: null, attachment_type: null, attachment_size: null,
    };
    store.messages.push(reply);
    c.last_message_at = reply.created_at;
  }, 2500);
}

function rpc(name, args = {}) {
  const s = seed();
  if (!s) return { data: null, error: null };
  const conv = (cid) => s.convs.find((c) => c.id === cid);
  switch (name) {
    case 'chat_ensure_general':
      return { data: 'dc-conv-general', error: null };
    case 'chat_unread_counts':
      return { data: Object.entries(s.unread).filter(([, n]) => n > 0).map(([conversation_id, unread]) => ({ conversation_id, unread })), error: null };
    case 'chat_mark_read': {
      s.unread[args.conv] = 0;
      const p = conv(args.conv)?.chat_participants.find((x) => x.user_id === me.id);
      if (p) p.last_read_at = new Date().toISOString();
      return { data: null, error: null };
    }
    case 'chat_get_or_create_dm': {
      const found = s.convs.find((c) => c.type === 'direct' && c.chat_participants.some((p) => p.user_id === args.other));
      if (found) return { data: found.id, error: null };
      const c = {
        id: newId('dc-conv'), type: 'direct', name: null, last_message_at: new Date().toISOString(),
        chat_participants: [{ user_id: me.id, role: 'member', history_from: null, last_read_at: new Date().toISOString() },
          { user_id: args.other, role: 'member', history_from: null, last_read_at: null }],
      };
      s.convs.push(c);
      return { data: c.id, error: null };
    }
    case 'chat_create_group': {
      const nameVal = String(args.p_name || '').trim();
      if (!nameVal) return { data: null, error: { message: 'Give the group a name.' } };
      const c = {
        id: newId('dc-conv'), type: 'team', name: nameVal, last_message_at: new Date().toISOString(),
        chat_participants: [{ user_id: me.id, role: 'admin', history_from: null, last_read_at: new Date().toISOString() },
          ...(args.p_members || []).map((uid) => ({ user_id: uid, role: 'member', history_from: null, last_read_at: null }))],
      };
      s.convs.push(c);
      systemMessage(c.id, 'created the group');
      return { data: c.id, error: null };
    }
    case 'chat_add_members': {
      const c = conv(args.conv);
      if (!c) return { data: null, error: { message: 'Group not found.' } };
      const now = new Date().toISOString();
      (args.p_members || []).forEach((uid) => {
        if (c.chat_participants.some((p) => p.user_id === uid)) return;
        c.chat_participants.push({ user_id: uid, role: 'member', history_from: args.p_show_history ? null : now, last_read_at: null });
        systemMessage(c.id, `added ${memberName(uid)}`);
      });
      return { data: null, error: null };
    }
    case 'chat_remove_member': {
      const c = conv(args.conv);
      if (!c) return { data: null, error: { message: 'Group not found.' } };
      systemMessage(c.id, args.p_user === me.id ? 'left the group' : `removed ${memberName(args.p_user)}`);
      c.chat_participants = c.chat_participants.filter((p) => p.user_id !== args.p_user);
      return { data: null, error: null };
    }
    case 'chat_rename_group': {
      const c = conv(args.conv);
      if (!c) return { data: null, error: { message: 'Group not found.' } };
      c.name = String(args.p_name || '').trim();
      systemMessage(c.id, `renamed the group to "${c.name}"`);
      return { data: null, error: null };
    }
    default:
      return { data: null, error: null };
  }
}

const blobUrls = new Map();

export const demoChatClient = {
  from: (table) => new Query(table),
  rpc: async (name, args) => rpc(name, args),
  storage: {
    from: () => ({
      upload: async (path, file) => {
        blobUrls.set(path, URL.createObjectURL(file));
        return { data: { path }, error: null };
      },
    }),
  },
  channel: () => ({ on() { return this; }, subscribe() { return this; } }),
  removeChannel: () => {},
};

/** Files sent during the demo live as blob: URLs; seeded ones as data: URLs. */
export function demoUploadedFileUrl(path) {
  return blobUrls.get(path) || null;
}
