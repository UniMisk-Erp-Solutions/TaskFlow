import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { uiZoom } from '../uiZoom';
import { Excalidraw, reconcileElements, CaptureUpdateAction, getCommonBounds } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import { Globe, Plus, X, Menu, ZoomIn, ZoomOut, Lock, RefreshCw, Sparkles, Check, Loader2, AlertTriangle, PenLine, Save } from 'lucide-react';
import supabase from '../supabaseClient';
import { realtimeOff } from '../realtimeState';
import { useAuth } from '../AuthContext';
import { useTheme } from '../ThemeContext';
import { DEMO_PEOPLE, buildDemoScene, buildDemoScreens, demoPointers, isWhiteboardDemo } from './whiteboardDemoData';

const BUCKET = 'whiteboard-files';
const SAVE_DEBOUNCE_MS = 1200;
const BROADCAST_MS = 60;
const POINTER_MS = 50;
const POINTER_TTL_MS = 8000;

const PALETTE = ['#e03131', '#2f9e44', '#1971c2', '#f08c00', '#9c36b5', '#0c8599', '#c2255c', '#5f3dc4'];
function colorFor(id) {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  const c = PALETTE[h % PALETTE.length];
  return { background: c, stroke: c };
}

/* ───────────────────────── Board (canvas) ───────────────────────── */

function sniffImageType(b, fallback) {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57) return 'image/webp';
  if (b[0] === 0x3c) return 'image/svg+xml';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
  return /^image\//.test(fallback || '') ? fallback : 'image/png';
}

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

function Board({ boardId, demo = false, tabs = null, onDemo, onExitDemo }) {
  const { profile } = useAuth();
  const { theme } = useTheme();
  const [board, setBoard] = useState(null);
  const [error, setError] = useState('');
  const [people, setPeople] = useState([]); // who is on this board right now: [{ id, name }]
  const [saveState, setSaveState] = useState(demo ? 'demo' : 'saved');
  const [attempt, setAttempt] = useState(0);

  const apiRef = useRef(null);
  const canvasRef = useRef(null);
  const channelRef = useRef(null);
  const syncedRef = useRef(new Map());     // element id -> last version known to be shared
  const outboxRef = useRef(new Map());     // element id -> element waiting to broadcast
  const outboxTimer = useRef(null);
  const saveTimer = useRef(null);
  const dirtyRef = useRef(false);
  const uploadedRef = useRef(new Set());
  const fetchingRef = useRef(new Set());
  const pointersRef = useRef(new Map());
  const lastPointerSent = useRef(0);
  const readyRef = useRef(false);
  const refreshBarsRef = useRef(() => {});
  const meId = profile?.id;
  const meName = profile?.full_name || profile?.email || 'Someone';

  useEffect(() => {
    if (demo) { setBoard({ id: boardId, name: 'Sample board', visibility: 'public', scene: { elements: buildDemoScene(boardId) } }); return undefined; }
    let alive = true;
    setError('');
    supabase.from('whiteboards').select('id, name, visibility, owner_id, scene').eq('id', boardId).maybeSingle()
      .then(({ data, error: err }) => {
        if (!alive) return;
        if (err || !data) { setError(err?.message || 'Board not found or you do not have access.'); return; }
        setBoard(data);
      });
    return () => { alive = false; };
  }, [boardId, demo, attempt]);

  const initialData = useMemo(() => {
    if (!board) return null;
    const elements = Array.isArray(board.scene?.elements) ? board.scene.elements : [];
    elements.forEach((e) => syncedRef.current.set(e.id, e.version));
    return { elements, scrollToContent: true, appState: { theme } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board?.id]);

  const fetchMissingFiles = useCallback(async (elements, attempt = 0) => {
    const api = apiRef.current;
    if (!api || demo) return;
    const have = api.getFiles();
    const missing = elements.filter((e) => e.type === 'image' && e.fileId && !e.isDeleted
      && !have[e.fileId] && !fetchingRef.current.has(e.fileId));
    if (!missing.length) return;
    const failed = [];
    await Promise.all(missing.map(async (e) => {
      fetchingRef.current.add(e.fileId);
      try {
        const { data, error: err } = await supabase.storage.from(BUCKET).download(`${boardId}/${e.fileId}`);
        if (err || !data) throw err || new Error('missing');
        // Storage may return a generic content-type; Excalidraw only accepts real image types,
        // so detect the type from the file's own bytes.
        const buf = await data.arrayBuffer();
        const mimeType = sniffImageType(new Uint8Array(buf.slice(0, 16)), data.type);
        const dataURL = await blobToDataURL(new Blob([buf], { type: mimeType }));
        api.addFiles([{ id: e.fileId, dataURL, mimeType, created: Date.now() }]);
        uploadedRef.current.add(e.fileId);
      } catch {
        failed.push(e);
      } finally {
        fetchingRef.current.delete(e.fileId);
      }
    }));
    if (failed.length && attempt < 10) {
      window.setTimeout(() => fetchMissingFiles(failed, attempt + 1), 1000 * (attempt + 1));
    }
  }, [boardId, demo]);

  const save = useCallback(async () => {
    const api = apiRef.current;
    if (!api || !dirtyRef.current) return;
    if (demo) { dirtyRef.current = false; setSaveState('demo'); return; }
    dirtyRef.current = false;
    setSaveState('saving');
    const elements = api.getSceneElementsIncludingDeleted().filter((e) => !e.isDeleted);
    const { error: err } = await supabase.from('whiteboards').update({ scene: { elements } }).eq('id', boardId);
    if (err) { dirtyRef.current = true; setSaveState('error'); } else setSaveState(dirtyRef.current ? 'saving' : 'saved');
  }, [boardId, demo]);

  const flushOutbox = useCallback(() => {
    outboxTimer.current = null;
    const channel = channelRef.current;
    if (!channel || !outboxRef.current.size) return;
    const elements = Array.from(outboxRef.current.values());
    outboxRef.current.clear();
    channel.send({ type: 'broadcast', event: 'scene', payload: { from: meId, elements } });
  }, [meId]);

  const uploadNewFiles = useCallback((files) => {
    if (demo) return;
    Object.values(files || {}).forEach(async (f) => {
      if (!f?.id || uploadedRef.current.has(f.id)) return;
      uploadedRef.current.add(f.id);
      try {
        const blob = await (await fetch(f.dataURL)).blob();
        const { error: err } = await supabase.storage.from(BUCKET).upload(`${boardId}/${f.id}`, blob, { contentType: f.mimeType, upsert: false });
        if (err && !/exists|Duplicate/i.test(err.message)) uploadedRef.current.delete(f.id);
      } catch {
        uploadedRef.current.delete(f.id);
      }
    });
  }, [boardId, demo]);

  // Realtime channel: scene diffs, pointers and presence.
  useEffect(() => {
    if (!board || !demo) return undefined;
    // Sample collaborators: their cursors drift a little so the board looks alive.
    setPeople([{ id: meId || 'me', name: meName }, ...DEMO_PEOPLE]);
    let tick = 0;
    const paint = () => {
      const api = apiRef.current;
      if (!api) return;
      const collaborators = new Map();
      demoPointers(tick).forEach((p) => collaborators.set(p.id, { pointer: { x: p.x, y: p.y, tool: 'pointer' }, button: 'up', username: p.name, color: { background: p.color, stroke: p.color }, id: p.id }));
      api.updateScene({ collaborators });
      tick += 1;
    };
    paint();
    const timer = window.setInterval(paint, 1400);
    return () => window.clearInterval(timer);
  }, [board, demo, meId, meName]);

  useEffect(() => {
    if (!board || !meId || demo || realtimeOff()) return undefined;
    const channel = supabase.channel(`whiteboard:${boardId}`, {
      config: { broadcast: { self: false }, presence: { key: meId } },
    });
    channelRef.current = channel;

    channel.on('broadcast', { event: 'scene' }, ({ payload }) => {
      const api = apiRef.current;
      if (!api || !readyRef.current || payload.from === meId) return;
      const remote = payload.elements || [];
      const reconciled = reconcileElements(api.getSceneElementsIncludingDeleted(), remote, api.getAppState());
      remote.forEach((e) => syncedRef.current.set(e.id, e.version));
      api.updateScene({ elements: reconciled, captureUpdate: CaptureUpdateAction.NEVER });
      fetchMissingFiles(remote);
    });

    channel.on('broadcast', { event: 'pointer' }, ({ payload }) => {
      pointersRef.current.set(payload.id, { ...payload, at: Date.now() });
      const api = apiRef.current;
      if (!api) return;
      const collaborators = new Map();
      pointersRef.current.forEach((p, id) => {
        collaborators.set(id, { pointer: { x: p.x, y: p.y, tool: p.tool }, button: p.button, username: p.name, color: colorFor(id), id });
      });
      api.updateScene({ collaborators });
    });

    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      setPeople(Object.entries(state).map(([id, metas]) => ({ id, name: metas?.[0]?.name || 'Someone' })));
    });

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') channel.track({ name: meName });
    });

    const retryFiles = window.setInterval(() => {
      const api = apiRef.current;
      if (api) fetchMissingFiles(api.getSceneElements());
    }, 5000);

    const prune = window.setInterval(() => {
      const now = Date.now();
      let changed = false;
      pointersRef.current.forEach((p, id) => {
        if (now - p.at > POINTER_TTL_MS) { pointersRef.current.delete(id); changed = true; }
      });
      if (changed && apiRef.current) {
        const collaborators = new Map();
        pointersRef.current.forEach((p, id) => {
          collaborators.set(id, { pointer: { x: p.x, y: p.y, tool: p.tool }, button: p.button, username: p.name, color: colorFor(id), id });
        });
        apiRef.current.updateScene({ collaborators });
      }
    }, 2000);

    return () => {
      window.clearInterval(prune);
      window.clearInterval(retryFiles);
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [board, boardId, meId, meName, fetchMissingFiles, demo]);

  // Persist pending edits when leaving.
  useEffect(() => () => {
    window.clearTimeout(saveTimer.current);
    save();
  }, [save]);

  useEffect(() => {
    const onHide = () => { if (dirtyRef.current) save(); };
    window.addEventListener('beforeunload', onHide);
    return () => window.removeEventListener('beforeunload', onHide);
  }, [save]);

  const onChange = useCallback((elements, _appState, files) => {
    if (!readyRef.current) return;
    let changed = false;
    for (const el of elements) {
      if (syncedRef.current.get(el.id) !== el.version) {
        syncedRef.current.set(el.id, el.version);
        outboxRef.current.set(el.id, el);
        changed = true;
      }
    }
    uploadNewFiles(files);
    if (!changed) return;
    refreshBarsRef.current();
    if (!outboxTimer.current) outboxTimer.current = window.setTimeout(flushOutbox, BROADCAST_MS);
    dirtyRef.current = true;
    setSaveState('saving');
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(save, SAVE_DEBOUNCE_MS);
  }, [flushOutbox, save, uploadNewFiles]);

  const onPointerUpdate = useCallback(({ pointer, button }) => {
    const now = Date.now();
    if (now - lastPointerSent.current < POINTER_MS || !channelRef.current) return;
    lastPointerSent.current = now;
    channelRef.current.send({
      type: 'broadcast', event: 'pointer',
      payload: { id: meId, name: meName, x: pointer.x, y: pointer.y, tool: pointer.tool, button },
    });
  }, [meId, meName]);

  const onApi = useCallback((api) => {
    apiRef.current = api;
    if (!api) return;
    readyRef.current = true;
    fetchMissingFiles(api.getSceneElements());
    window.setTimeout(() => refreshBarsRef.current(), 200);
  }, [fetchMissingFiles]);

  const changeZoom = useCallback((step) => {
    const api = apiRef.current;
    if (!api) return;
    const current = api.getAppState().zoom.value;
    api.updateScene({ appState: { zoom: { value: Math.max(0.1, Math.min(3, Math.round((current + step) * 100) / 100)) } } });
  }, []);

  // The board fills the window down to its bottom edge, whatever the header above it measures.
  const stageRef = useRef(null);
  const [stageHeight, setStageHeight] = useState(null);
  useEffect(() => {
    const fit = () => {
      const el = stageRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setStageHeight(Math.max(420, Math.round((window.innerHeight - top) / uiZoom() - 16)));
    };
    fit();
    const late = window.setTimeout(fit, 300); // after fonts and the header settle
    window.addEventListener('resize', fit);
    return () => { window.clearTimeout(late); window.removeEventListener('resize', fit); };
  }, [board]);

  // Scrollbars that appear while the board moves and fade out shortly after (Excalidraw draws none of its own).
  const [bars, setBars] = useState(null);
  const [barsVisible, setBarsVisible] = useState(false);
  const hideTimer = useRef(null);
  const refreshBars = useCallback(() => {
    const api = apiRef.current;
    if (!api) return;
    const st = api.getAppState();
    const z = st.zoom?.value || 1;
    const vw = st.width / z; const vh = st.height / z;
    const vx = -st.scrollX; const vy = -st.scrollY;
    const els = api.getSceneElements();
    const [x1, y1, x2, y2] = els.length ? getCommonBounds(els) : [vx, vy, vx + vw, vy + vh];
    const pad = Math.max(vw, vh) * 0.2;
    const minX = Math.min(x1 - pad, vx); const maxX = Math.max(x2 + pad, vx + vw);
    const minY = Math.min(y1 - pad, vy); const maxY = Math.max(y2 + pad, vy + vh);
    const ew = maxX - minX; const eh = maxY - minY;
    setBars({
      h: vw / ew < 0.995 ? { size: vw / ew, pos: (vx - minX) / ew, extent: ew } : null,
      v: vh / eh < 0.995 ? { size: vh / eh, pos: (vy - minY) / eh, extent: eh } : null,
    });
  }, []);
  refreshBarsRef.current = refreshBars;
  const keepBars = useCallback((hold) => {
    window.clearTimeout(hideTimer.current);
    setBarsVisible(true);
    if (!hold) hideTimer.current = window.setTimeout(() => setBarsVisible(false), 1200);
  }, []);
  const showBars = useCallback(() => { refreshBars(); keepBars(false); }, [refreshBars, keepBars]);
  useEffect(() => () => window.clearTimeout(hideTimer.current), []);
  const dragBar = useCallback((axis, startEvent, trackLength) => {
    const api = apiRef.current;
    const bar = bars?.[axis];
    if (!api || !bar) return;
    const st = api.getAppState();
    const start = axis === 'h' ? startEvent.clientX : startEvent.clientY;
    const startScroll = axis === 'h' ? st.scrollX : st.scrollY;
    const move = (e) => {
      const delta = ((axis === 'h' ? e.clientX : e.clientY) - start) / trackLength * bar.extent;
      api.updateScene({ appState: axis === 'h' ? { scrollX: startScroll - delta } : { scrollY: startScroll - delta } });
      refreshBars();
      keepBars(true);
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); keepBars(false); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }, [bars, refreshBars, keepBars]);

  const clickCanvasControl = (selector) => canvasRef.current?.querySelector(selector)?.click();

  if (error) return <Unavailable message={error} onRetry={() => setAttempt((n) => n + 1)} onDemo={onDemo} tabs={tabs} />;
  if (!board) return <div className="spinner" style={{ width: 22, height: 22 }} />;

  const shownPeople = people.length ? people : [{ id: meId || 'me', name: meName }];
  return (
    <div ref={stageRef} className="tf-wb-stage" style={stageHeight ? { height: stageHeight } : undefined}>
      <div className="tf-wb-bar">
        {tabs}
        <div className="tf-wb-status">
          <button type="button" className="tf-wb-menu" onClick={() => clickCanvasControl('.main-menu-trigger')} aria-label="Open canvas menu" title="Canvas menu: export, find, background"><Menu size={15} /><span>Menu</span></button>
          <span className="tf-wb-divider" aria-hidden="true" />
          <span className="tf-wb-live" title={demo ? 'Sample board, changes are not saved' : 'Everyone in your team sees this board live'}><Globe size={13} /></span>
          <Presence people={shownPeople} />
          <span className="tf-wb-online">{shownPeople.length} online</span>
          <SaveChip state={saveState} />
          {demo && onExitDemo && <button type="button" className="tf-wb-exit" onClick={onExitDemo}>Exit sample</button>}
        </div>
      </div>
      <div ref={canvasRef} className="tf-whiteboard-canvas tf-wb-canvas">
        <div className="tf-wb-unzoom">
        <Excalidraw
          excalidrawAPI={onApi}
          initialData={initialData}
          onChange={onChange}
          onPointerUpdate={demo ? undefined : onPointerUpdate}
          onScrollChange={showBars}
          isCollaborating
          theme={theme === 'dark' ? 'dark' : 'light'}
          name={board.name}
          UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false } }}
        />
        </div>
        <ScrollBars bars={bars} visible={barsVisible} onDrag={dragBar} onHover={keepBars} />
        <div className="tf-whiteboard-zoom-controls" aria-label="Canvas zoom controls">
          <button type="button" onClick={() => changeZoom(-0.1)} aria-label="Zoom out" title="Zoom out"><ZoomOut size={18} /></button>
          <button type="button" onClick={() => changeZoom(0.1)} aria-label="Zoom in" title="Zoom in"><ZoomIn size={18} /></button>
        </div>
      </div>
    </div>
  );
}

/** Thin overlay scrollbars. Only the thumbs take the pointer, so drawing near the edges still works. */
function ScrollBars({ bars, visible, onDrag, onHover }) {
  if (!bars || (!bars.h && !bars.v)) return null;
  const grab = (axis) => (e) => {
    e.preventDefault();
    const track = e.currentTarget.parentElement.getBoundingClientRect();
    onDrag(axis, e, axis === 'h' ? track.width : track.height);
  };
  const thumb = (b, axis) => {
    const size = Math.max(b.size * 100, 6);
    const pos = Math.min(Math.max(b.pos * 100, 0), 100 - size);
    return axis === 'h' ? { left: `${pos}%`, width: `${size}%` } : { top: `${pos}%`, height: `${size}%` };
  };
  return (
    <div className={`tf-wb-scroll${visible ? ' is-visible' : ''}`} aria-hidden="true">
      {bars.h && <div className="tf-wb-scroll-track is-h"><div className="tf-wb-scroll-thumb" style={thumb(bars.h, 'h')} onPointerDown={grab('h')} onPointerEnter={() => onHover(true)} onPointerLeave={() => onHover(false)} /></div>}
      {bars.v && <div className="tf-wb-scroll-track is-v"><div className="tf-wb-scroll-thumb" style={thumb(bars.v, 'v')} onPointerDown={grab('v')} onPointerEnter={() => onHover(true)} onPointerLeave={() => onHover(false)} /></div>}
    </div>
  );
}

const initialsOf = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

/** Overlapping avatar circles for the people on the board (up to four, then "+N"). */
function Presence({ people }) {
  const shown = people.slice(0, 4);
  const extra = people.length - shown.length;
  return (
    <span className="tf-wb-people" title={people.map((p) => p.name).join(', ')}>
      {shown.map((p) => <span key={p.id} className="tf-wb-avatar" style={{ background: (DEMO_PEOPLE.find((d) => d.id === p.id) || {}).color || colorFor(p.id).background }}>{initialsOf(p.name)}</span>)}
      {extra > 0 && <span className="tf-wb-avatar is-more">+{extra}</span>}
    </span>
  );
}

function SaveChip({ state }) {
  const map = {
    saved: [Check, 'All changes saved', ''],
    saving: [Loader2, 'Saving…', 'is-saving'],
    error: [AlertTriangle, 'Save failed, retrying', 'is-error'],
    demo: [Save, 'Sample, not saved', 'is-demo'],
  };
  const [Icon, text, cls] = map[state] || map.saved;
  return <span className={`tf-wb-save ${cls}`} role="status"><Icon size={13} /> {text}</span>;
}

/** Shown when the board can't be read: says what happened and offers a retry or a sample board. */
function Unavailable({ message, onRetry, onDemo, tabs }) {
  return (
    <div className="tf-wb-stage is-empty">
      {tabs && <div className="tf-wb-bar">{tabs}</div>}
      <div className="tf-wb-empty">
        <span className="tf-wb-empty-icon"><Lock size={22} /></span>
        <h3>This whiteboard isn’t available</h3>
        <p>{/not found|access|organization/i.test(message) ? 'We couldn’t open your team’s board. You may not be in an organization yet, or your access was removed.' : message}</p>
        <div className="tf-wb-empty-actions">
          {onRetry && <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}><RefreshCw size={14} /> Try again</button>}
          {onDemo && <button type="button" className="btn btn-primary btn-sm" onClick={onDemo}><Sparkles size={14} /> Open a sample board</button>}
        </div>
      </div>
    </div>
  );
}

export default function WhiteboardPage() {
  const { profile } = useAuth();
  const [demo, setDemo] = useState(() => isWhiteboardDemo());
  const [mainId, setMainId] = useState(null);
  const [screens, setScreens] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const channelRef = useRef(null);

  const loadScreens = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('whiteboards')
      .select('id, name, is_main, owner_id, created_at')
      .eq('visibility', 'public')
      .order('created_at', { ascending: true });
    if (err) { setError(err.message); return; }
    const list = data || [];
    setScreens(list);
    // The screen I was on was deleted by someone else: go back to the first one.
    setActiveId((cur) => (cur && list.some((b) => b.id === cur) ? cur : list[0]?.id || null));
  }, []);

  useEffect(() => {
    setError('');
    if (demo) {
      const list = buildDemoScreens(profile?.id);
      setScreens(list);
      setActiveId(list[0].id);
      return undefined;
    }
    let alive = true;
    setActiveId(null);
    supabase.rpc('wb_ensure_main').then(async ({ data, error: err }) => {
      if (!alive) return;
      if (err) { setError(err.message); return; }
      setMainId(data);
      await loadScreens();
      if (alive) setActiveId((cur) => cur || data);
    });
    return () => { alive = false; };
  }, [loadScreens, demo, attempt, profile?.id]);

  // Everyone's screen list stays in sync (broadcast + slow poll as a safety net).
  useEffect(() => {
    if (!mainId || demo || realtimeOff()) return undefined;
    const channel = supabase.channel(`whiteboard-screens:${mainId}`, { config: { broadcast: { self: false } } });
    channel.on('broadcast', { event: 'changed' }, () => loadScreens());
    channel.subscribe();
    channelRef.current = channel;
    const timer = window.setInterval(loadScreens, 15000);
    return () => {
      window.clearInterval(timer);
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [mainId, loadScreens, demo]);

  const announce = () => channelRef.current?.send({ type: 'broadcast', event: 'changed', payload: {} });

  async function addScreen() {
    if (demo) {
      const id = `wb-demo-new-${Date.now()}`;
      setScreens((list) => [...list, { id, name: `Screen ${list.length + 1}`, is_main: false, owner_id: profile?.id || 'me' }]);
      setActiveId(id);
      return;
    }
    const { data, error: err } = await supabase.rpc('wb_create_screen');
    if (err) { setError(err.message); return; }
    await loadScreens();
    setActiveId(data);
    announce();
  }

  async function removeScreen(screen) {
    if (!window.confirm(`Delete "${screen.name}" for everyone? Its drawing will be lost.`)) return;
    if (demo) {
      const rest = screens.filter((x) => x.id !== screen.id);
      setScreens(rest);
      if (activeId === screen.id) setActiveId(rest[0]?.id || null);
      return;
    }
    const { error: err } = await supabase.from('whiteboards').delete().eq('id', screen.id);
    if (err) { setError(err.message); return; }
    await loadScreens();
    announce();
  }

  const startDemo = () => setDemo(true);
  const exitDemo = () => { setDemo(false); setScreens([]); setMainId(null); };

  const tabs = screens.length > 0 && (
    <div className="tf-wb-tabs" role="tablist" aria-label="Screens">
      {screens.map((sc) => {
        const on = sc.id === activeId;
        const canDelete = !sc.is_main && sc.owner_id === profile?.id;
        return (
          <span key={sc.id} className={`tf-wb-tab${on ? ' is-active' : ''}`}>
            <button type="button" role="tab" aria-selected={on} onClick={() => setActiveId(sc.id)}>
              {sc.is_main ? <><PenLine size={13} /> Main</> : sc.name}
            </button>
            {canDelete && (
              <button type="button" className="tf-wb-tab-x" aria-label={`Delete ${sc.name}`} onClick={() => removeScreen(sc)}>
                <X size={13} />
              </button>
            )}
          </span>
        );
      })}
      <button type="button" className="tf-wb-add tf-whiteboard-new-screen" onClick={addScreen} aria-label="New screen" title="New screen">
        <Plus size={14} /> <span>New screen</span>
      </button>
    </div>
  );

  if (error && !screens.length) return <Unavailable message={error} onRetry={() => setAttempt((n) => n + 1)} onDemo={startDemo} />;
  if (!activeId) return <div className="spinner" style={{ width: 22, height: 22 }} />;

  return (
    <div className="tf-wb">
      {error && <div className="tf-wb-error" role="alert">{error}</div>}
      <Board key={`${demo ? 'demo' : 'live'}-${activeId}`} boardId={activeId} demo={demo} tabs={tabs} onDemo={startDemo} onExitDemo={isWhiteboardDemo() ? null : exitDemo} />
    </div>
  );
}
