// Sample whiteboard screens and collaborators, for previewing the Whiteboard page design.
// Shown with ?demo-whiteboard in the URL, or from "Open a sample board" when the real board can't load.
// Nothing is saved: drawings, new screens and deletes stay in the open tab.
import { convertToExcalidrawElements } from '@excalidraw/excalidraw';

export const DEMO_PEOPLE = [
  { id: 'wb-demo-1', name: 'Meera Joshi', color: '#5b45d6' },
  { id: 'wb-demo-2', name: 'Kabir Singh', color: '#1c7a45' },
  { id: 'wb-demo-3', name: 'Ananya Rao', color: '#c2255c' },
  { id: 'wb-demo-4', name: 'Rohan Desai', color: '#f08c00' },
];

export function isWhiteboardDemo() {
  if (typeof window === 'undefined') return false;
  try { return new URLSearchParams(window.location.search).has('demo-whiteboard'); } catch { return false; }
}

const INK = '#1e1e1e';
const NOTE = { lime: '#e4f56c', lavender: '#d7cefb', sky: '#cfe2f3', mint: '#d5eee1', yellow: '#f6eba0', rose: '#f9dbe4' };

const title = (x, y, text, fontSize = 32) => ({ type: 'text', x, y, text, fontSize, strokeColor: INK });
const note = (id, x, y, text, color, w = 200, h = 110) => ({
  type: 'rectangle', id, x, y, width: w, height: h, backgroundColor: color, fillStyle: 'solid', strokeColor: 'transparent',
  roundness: { type: 3 }, label: { text, fontSize: 18, strokeColor: INK },
});
const box = (id, x, y, text, color, w = 180, h = 80, type = 'rectangle') => ({
  type, id, x, y, width: w, height: h, backgroundColor: color, fillStyle: 'solid', strokeColor: INK, strokeWidth: 2,
  roundness: type === 'rectangle' ? { type: 3 } : null, label: { text, fontSize: 18, strokeColor: INK },
});
const link = (from, to, x, y, w, h = 0) => ({ type: 'arrow', x, y, width: w, height: h, strokeColor: INK, strokeWidth: 2, start: { id: from }, end: { id: to } });

function launchPlan() {
  const cols = [['To do', NOTE.yellow, ['Pricing page copy', 'Onboarding emails', 'Press kit']], ['In progress', NOTE.lavender, ['Landing page build', 'Billing QA']], ['Done', NOTE.mint, ['Beta feedback', 'Brand refresh', 'Demo video']]];
  const out = [title(0, -110, 'Q1 launch plan'), { type: 'text', x: 0, y: -66, text: 'Drag a note to move it between columns', fontSize: 16, strokeColor: '#74747d' }];
  cols.forEach(([name, color, items], c) => {
    const x = c * 260;
    out.push({ type: 'text', x, y: 0, text: name, fontSize: 22, strokeColor: INK });
    items.forEach((t, i) => out.push(note(`lp-${c}-${i}`, x, 44 + i * 130, t, color, 220, 110)));
  });
  return out;
}

function sprintFlow() {
  return [
    title(0, -100, 'Feature flow'),
    box('sf-idea', 0, 0, 'Idea', NOTE.lime),
    box('sf-design', 260, 0, 'Design', NOTE.lavender),
    box('sf-build', 520, 0, 'Build', NOTE.sky),
    box('sf-review', 780, -20, 'Review?', NOTE.yellow, 160, 120, 'diamond'),
    box('sf-ship', 1020, 0, 'Ship 🚀', NOTE.mint),
    box('sf-fix', 770, 200, 'Fix issues', NOTE.rose),
    link('sf-idea', 'sf-design', 180, 40, 80),
    link('sf-design', 'sf-build', 440, 40, 80),
    link('sf-build', 'sf-review', 700, 40, 80),
    link('sf-review', 'sf-ship', 940, 40, 80),
    link('sf-review', 'sf-fix', 860, 100, 0, 100),
    { type: 'text', x: 950, y: 10, text: 'yes', fontSize: 14, strokeColor: '#74747d' },
    { type: 'text', x: 870, y: 140, text: 'no', fontSize: 14, strokeColor: '#74747d' },
  ];
}

function wireframe() {
  const px = 0; const py = 0;
  return [
    title(px, py - 90, 'Mobile home — wireframe'),
    { type: 'rectangle', x: px, y: py, width: 300, height: 560, strokeColor: INK, strokeWidth: 2, backgroundColor: '#ffffff', fillStyle: 'solid', roundness: { type: 3 } },
    { type: 'rectangle', x: px + 20, y: py + 24, width: 260, height: 44, backgroundColor: '#f1f1ed', fillStyle: 'solid', strokeColor: 'transparent', roundness: { type: 3 }, label: { text: 'Search', fontSize: 16, strokeColor: '#74747d' } },
    { type: 'rectangle', x: px + 20, y: py + 88, width: 260, height: 140, backgroundColor: NOTE.lime, fillStyle: 'solid', strokeColor: 'transparent', roundness: { type: 3 }, label: { text: 'Today’s tasks: 4', fontSize: 20, strokeColor: INK } },
    { type: 'rectangle', x: px + 20, y: py + 248, width: 122, height: 110, backgroundColor: NOTE.lavender, fillStyle: 'solid', strokeColor: 'transparent', roundness: { type: 3 }, label: { text: 'Meetings', fontSize: 16, strokeColor: INK } },
    { type: 'rectangle', x: px + 158, y: py + 248, width: 122, height: 110, backgroundColor: NOTE.sky, fillStyle: 'solid', strokeColor: 'transparent', roundness: { type: 3 }, label: { text: 'Projects', fontSize: 16, strokeColor: INK } },
    { type: 'rectangle', x: px + 20, y: py + 378, width: 260, height: 90, backgroundColor: '#f6f6f3', fillStyle: 'solid', strokeColor: 'transparent', roundness: { type: 3 }, label: { text: 'Recent activity', fontSize: 16, strokeColor: INK } },
    { type: 'rectangle', x: px + 20, y: py + 492, width: 260, height: 44, backgroundColor: '#111114', fillStyle: 'solid', strokeColor: 'transparent', roundness: { type: 3 }, label: { text: '+ New task', fontSize: 16, strokeColor: '#ffffff' } },
    note('wf-n1', px + 360, py + 90, 'Make this card tappable → opens the task list', NOTE.yellow, 230, 120),
    { type: 'arrow', x: px + 360, y: py + 150, width: -70, height: 0, strokeColor: '#74747d', strokeWidth: 2, strokeStyle: 'dashed' },
    note('wf-n2', px + 360, py + 470, 'Primary action always visible at the bottom', NOTE.rose, 230, 110),
    { type: 'arrow', x: px + 360, y: py + 515, width: -70, height: 0, strokeColor: '#74747d', strokeWidth: 2, strokeStyle: 'dashed' },
  ];
}

function retro() {
  const cols = [['Went well 🎉', NOTE.mint, ['Shipped the light theme on time', 'Great pairing on billing', 'Fewer bugs reported']], ['To improve', NOTE.rose, ['Standups run long', 'Reviews wait 2+ days']], ['Actions', NOTE.sky, ['15-min timebox for standup', 'Review rota on Mondays']]];
  const out = [title(0, -100, 'Sprint 24 retro')];
  cols.forEach(([name, color, items], c) => {
    const x = c * 280;
    out.push({ type: 'text', x, y: 0, text: name, fontSize: 22, strokeColor: INK });
    items.forEach((t, i) => out.push(note(`rt-${c}-${i}`, x + (i % 2) * 8, 44 + i * 125, t, color, 240, 105)));
  });
  return out;
}

const SCREENS = [
  { id: 'wb-demo-main', name: 'Whiteboard', is_main: true, build: launchPlan },
  { id: 'wb-demo-flow', name: 'Feature flow', build: sprintFlow },
  { id: 'wb-demo-wire', name: 'Wireframes', build: wireframe },
  { id: 'wb-demo-retro', name: 'Sprint retro', build: retro },
];

/** The demo screen list. The signed-in user owns the extra screens, so the delete (×) control shows up. */
export function buildDemoScreens(meId) {
  return SCREENS.map(({ build, ...s }, i) => ({ ...s, owner_id: s.is_main ? 'wb-demo-1' : meId || 'me', created_at: new Date(2026, 11, 1 + i).toISOString() }));
}

/** Excalidraw elements for a demo screen (an empty board for screens added in demo mode). */
export function buildDemoScene(screenId) {
  const s = SCREENS.find((x) => x.id === screenId);
  if (!s) return [];
  try { return convertToExcalidrawElements(s.build()); } catch { return []; }
}

/** Where each demo collaborator's cursor sits, drifting a little on every tick so the board feels live. */
export function demoPointers(tick) {
  const base = [[120, 180], [560, 120], [300, 420], [760, 300]];
  return DEMO_PEOPLE.map((p, i) => {
    const [x, y] = base[i];
    return { ...p, x: x + Math.round(Math.sin((tick + i * 2) / 2) * 40), y: y + Math.round(Math.cos((tick + i) / 3) * 30) };
  });
}
