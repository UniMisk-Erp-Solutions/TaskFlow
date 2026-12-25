import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Hash, Lock, Search, Send, Trash2, ArrowLeft, ArrowDown, MessageSquarePlus, Paperclip, Mic, Square, Pencil, X,
  FileText, Download, Reply, MoreVertical, Copy, Users, Plus, Check, LogOut, Crown, UserPlus, Info, PanelLeftClose, PanelLeftOpen,
  Play, Pause,
} from 'lucide-react';
import supabase from '../supabaseClient';
import { demoChatClient, isChatDemo, setDemoChatUser } from './chatDemoData';

// Sample chats replace the real ones in demo mode (?demo-chat or the local mock API); see chatDemoData.js.
const db = () => (isChatDemo() ? demoChatClient : supabase);
import { realtimeOff } from '../realtimeState';
import api from '../api';
import { chatFileUrl, downloadChatFile } from '../chatFiles';
import { useAuth } from '../AuthContext';
import { useLiveRefresh } from '../useRealtime';
import { takeOpenChatRequest } from '../chatOpenRequest';
import { personTone } from '../personColor';
import { uiZoom } from '../uiZoom';

const MESSAGE_LIMIT = 300;
// Last-seen messages per conversation, kept for the session so reopening a chat paints instantly (and is then refreshed).
const messageCache = new Map();
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const SWIPE_TRIGGER = 56;
const MSG_COLS = 'id, conversation_id, sender_id, body, created_at, edited_at, kind, reply_to_id, attachment_path, attachment_name, attachment_type, attachment_size';

const GENERIC_NAMES = /^(image|blob|untitled|unnamed)(\.\w+)?$/i;

/** Files in a paste event (screenshots, copied images, copied files). Plain text wins when present. */
function filesFromPaste(clipboardData) {
  if (!clipboardData) return [];
  if ((clipboardData.getData('text/plain') || '').trim()) return [];
  const out = [];
  for (const item of Array.from(clipboardData.items || [])) {
    if (item.kind !== 'file') continue;
    const f = item.getAsFile();
    if (!f) continue;
    if (!f.name || GENERIC_NAMES.test(f.name)) {
      const ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace(/\+.*/, '');
      const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
      out.push(new File([f], `${f.type.startsWith('image/') ? 'Screenshot' : 'File'} ${stamp}.${ext}`, { type: f.type }));
    } else {
      out.push(f);
    }
  }
  return out;
}

function initials(name) {
  return (name || '?').trim()[0]?.toUpperCase() || '?';
}

function formatSize(n) {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function timeLabel(iso) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === new Date().toDateString()) return time;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

const clockTime = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysAgo = (iso, now) => Math.round((startOfDay(now) - startOfDay(new Date(iso))) / 86400000);

/** Divider between days in a conversation: Today, Yesterday, Monday, or a date. */
export function dayLabel(iso, now = new Date()) {
  const d = new Date(iso);
  const ago = daysAgo(iso, now);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  if (ago > 1 && ago < 7) return d.toLocaleDateString([], { weekday: 'long' });
  const opts = { weekday: 'short', day: 'numeric', month: 'short' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString([], opts);
}

/** When a conversation last had a message, short enough for the list: 10:24, Yesterday, Mon, 21 Dec. */
export function listTime(iso, now = new Date()) {
  if (!iso) return '';
  const ago = daysAgo(iso, now);
  if (ago <= 0) return clockTime(iso);
  if (ago === 1) return 'Yesterday';
  if (ago < 7) return new Date(iso).toLocaleDateString([], { weekday: 'short' });
  return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });
}

/** Two messages in a row from the same person a few minutes apart read as one block: one time, tighter spacing. */
export function sameRun(a, b) {
  if (!a || !b || a.kind === 'system' || b.kind === 'system' || a.sender_id !== b.sender_id) return false;
  const gap = Math.abs(new Date(b.created_at) - new Date(a.created_at));
  return gap < 5 * 60000 && new Date(a.created_at).toDateString() === new Date(b.created_at).toDateString();
}

// Each person has their own colour from sign-up (personColor.js): their face in the list and their name in group chats.

const membersLabel = (n) => `${n} ${n === 1 ? 'member' : 'members'}`;

function attachmentLabel(m) {
  const t = m.attachment_type || '';
  if (t.startsWith('image/')) return '📷 Photo';
  if (t.startsWith('audio/')) return '🎤 Voice message';
  if (t.startsWith('video/')) return '🎞 Video';
  return `📄 ${m.attachment_name || 'File'}`;
}

/** The list with the message's conversation moved to the top; null when that conversation is not in the list yet. */
function withBumpedConversation(list, msg) {
  if (!list.some((c) => c.id === msg.conversation_id)) return null;
  return list
    .map((c) => (c.id === msg.conversation_id ? { ...c, last_message_at: msg.created_at } : c))
    .sort((x, y) => new Date(y.last_message_at) - new Date(x.last_message_at));
}

function Avatar({ name, person, size = 34, group = false, team = false }) {
  const kind = group ? ' is-group' : team ? ' is-team' : ` tone-${personTone(person)}`;
  return (
    <span
      aria-hidden="true"
      className={`tf-chat-avatar${kind}`}
      style={{
        width: size, height: size, borderRadius: '50%', flexShrink: 0,
        display: 'grid', placeItems: 'center', fontSize: size * 0.4, fontWeight: 600,
      }}
    >
      {group ? <Hash size={size * 0.5} /> : team ? <Users size={size * 0.5} /> : initials(name)}
    </span>
  );
}

/** Full-screen viewer for an image or a PDF: opens in the same tab and closes with the X, Esc, or a click outside it. */
function ImageLightbox({ url, name, path, onClose, pdf = false }) {
  const closeRef = useRef(null);
  const [pdfUrl, setPdfUrl] = useState('');
  const [pdfFailed, setPdfFailed] = useState(false);
  useEffect(() => {
    if (!pdf) return undefined;
    let alive = true;
    let made = '';
    fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error('load failed')))).then((blob) => {
      if (!alive) return;
      made = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      setPdfUrl(made);
    }).catch(() => { if (alive) setPdfFailed(true); });
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [pdf, url]);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', onKey, true);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey, true); document.body.style.overflow = previousOverflow; };
  }, [onClose]);

  const round = { position: 'absolute', top: 'calc(12px + env(safe-area-inset-top, 0px))', width: 40, height: 40, borderRadius: '50%', border: '1px solid rgba(255,255,255,0.25)', background: 'rgba(30,30,30,0.7)', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer', textDecoration: 'none' };
  // Events inside a portal still bubble to the message underneath (double-click = reply, swipe = reply): stop them here.
  const stop = (e) => e.stopPropagation();
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={name || 'Image'}
      onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}
      onPointerDown={stop}
      onPointerMove={stop}
      onPointerUp={stop}
      onPointerCancel={stop}
      onDoubleClick={stop}
      style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(0,0,0,0.9)', display: 'grid', placeItems: 'center', padding: '64px 16px 16px' }}
    >
      <button ref={closeRef} type="button" aria-label={pdf ? 'Close preview' : 'Close image'} title="Close (Esc)" onClick={onClose} style={{ ...round, right: 12 }}><X size={20} /></button>
      <button type="button" aria-label={pdf ? 'Download file' : 'Download image'} title="Download" onClick={() => downloadChatFile(url, name, path)} style={{ ...round, right: 60 }}><Download size={18} /></button>
      {/* Sized from the screen (not from the box around it, which has no fixed height): never bigger than ~90% of the width or
          ~75% of the height, never stretched beyond its real size. */}
      {pdf ? (
        pdfUrl
          ? <iframe title={name} src={pdfUrl} style={{ width: 'min(calc(94vw / var(--tf-zoom, 1)), 1000px)', height: '100%', border: 0, borderRadius: 10, background: '#fff' }} />
          : <span style={{ color: '#fff', fontSize: 14 }}>{pdfFailed ? 'Could not load the preview. Use the download button.' : 'Loading…'}</span>
      ) : (
        <img src={url} alt={name} style={{ width: 'auto', height: 'auto', maxWidth: 'min(calc(90vw / var(--tf-zoom, 1)), 900px)', maxHeight: 'min(calc(75vh / var(--tf-zoom, 1)), 700px)', objectFit: 'contain', borderRadius: 10, boxShadow: '0 12px 40px rgba(0,0,0,0.5)' }} />
      )}
    </div>,
    document.body,
  );
}

const mmss = (sec) => {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** A voice message drawn in the bubble's own colours (white on your dark bubbles), instead of the browser's grey player. */
function VoiceNote({ url }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  function toggle() {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) a.play().catch(() => {}); else a.pause();
  }
  function seek(e) {
    const a = audioRef.current;
    if (!a || !duration) return;
    a.currentTime = Number(e.target.value);
    setTime(a.currentTime);
  }
  const progress = duration ? Math.min(100, (time / duration) * 100) : 0;

  return (
    <div className="tf-voice">
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setTime(0); }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onDurationChange={(e) => setDuration(e.currentTarget.duration)}
      />
      <button type="button" className="tf-voice-play" onClick={toggle} aria-label={playing ? 'Pause voice message' : 'Play voice message'}>
        {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" style={{ marginLeft: 2 }} />}
      </button>
      <input
        type="range"
        className="tf-voice-bar"
        min={0}
        max={duration || 0}
        step={0.01}
        value={Math.min(time, duration || 0)}
        onChange={seek}
        aria-label="Position in voice message"
        style={{ '--tf-voice-progress': `${progress}%` }}
      />
      <span className="tf-voice-time">{mmss(playing || time ? time : duration)}</span>
    </div>
  );
}

function Attachment({ msg }) {
  const [url, setUrl] = useState(null);
  const [viewing, setViewing] = useState(false); // image opened full screen
  useEffect(() => {
    let alive = true;
    chatFileUrl(msg.attachment_path).then((signed) => { if (alive) setUrl(signed); });
    return () => { alive = false; };
  }, [msg.attachment_path]);
  const type = msg.attachment_type || '';
  if (!url) return <div style={{ fontSize: 12, opacity: 0.7 }}>Loading attachment…</div>;
  if (type.startsWith('image/')) {
    return (
      <>
        <a
          className="tf-chat-attach"
          href={url}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey) return; // Ctrl/Cmd-click still opens a new tab
            e.preventDefault();
            setViewing(true);
          }}
        >
          <img draggable={false} src={url} alt={msg.attachment_name} style={{ maxWidth: 260, maxHeight: 260, borderRadius: 10, display: 'block' }} />
        </a>
        {viewing && <ImageLightbox url={url} name={msg.attachment_name} path={msg.attachment_path} onClose={() => setViewing(false)} />}
      </>
    );
  }
  if (type.startsWith('audio/')) return <VoiceNote url={url} />;
  if (type.startsWith('video/')) return <video src={url} controls preload="metadata" style={{ maxWidth: 280, borderRadius: 10 }} />;
  const isPdf = type === 'application/pdf' || /.pdf$/i.test(msg.attachment_name || '');
  const name = msg.attachment_name;
  return (
    <>
    <div className="tf-chat-attach" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      {/* The file itself: a PDF opens the preview, any other file downloads. */}
      <a href={url} target="_blank" rel="noreferrer" download={name}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey) return; // Ctrl/Cmd-click still opens a new tab
          e.preventDefault();
          if (isPdf) setViewing(true); else downloadChatFile(url, name, msg.attachment_path);
        }}
        style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'inherit', textDecoration: 'none', minWidth: 0 }}>
        <FileText size={20} />
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 13, fontWeight: 600, overflowWrap: 'anywhere' }}>{name}</span>
          <span style={{ fontSize: 11, opacity: 0.75 }}>{formatSize(msg.attachment_size)}</span>
        </span>
      </a>
      {/* The arrow always downloads, for every file type. */}
      <button type="button" aria-label={`Download ${name}`} title="Download" onClick={(e) => { e.stopPropagation(); downloadChatFile(url, name, msg.attachment_path); }}
        style={{ background: 'none', border: 0, padding: 4, color: 'inherit', cursor: 'pointer', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
        <Download size={15} />
      </button>
    </div>
    {viewing && <ImageLightbox pdf url={url} name={msg.attachment_name} path={msg.attachment_path} onClose={() => setViewing(false)} />}
    </>
  );
}

// Turn web addresses in a message into real links (http(s)://… and www.…). Everything else stays plain text, and React
// escapes it, so message text can never inject markup. Trailing punctuation ("see https://x.com.") is not part of the link.
const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"'`]+/gi;
function splitUrl(candidate) {
  let url = candidate;
  let tail = '';
  for (;;) {
    const last = url[url.length - 1];
    const unbalanced = last === ')' && (url.match(/\(/g) || []).length < (url.match(/\)/g) || []).length;
    if (/[.,;:!?'"\]}>]/.test(last) || unbalanced) { tail = last + tail; url = url.slice(0, -1); } else break;
  }
  return [url, tail];
}
export function Linkified({ text, linkColor, mine }) {
  const value = String(text ?? '');
  const parts = [];
  let last = 0;
  let key = 0;
  for (const match of value.matchAll(URL_PATTERN)) {
    const [url, tail] = splitUrl(match[0]);
    const href = /^www\./i.test(url) ? `https://${url}` : url;
    if (url.length < 5 || !/^https?:\/\/[^/]+\./i.test(href)) continue;
    if (match.index > last) parts.push(value.slice(last, match.index));
    parts.push(
      <a
        key={key++}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        style={{ color: linkColor || (mine ? '#fff' : 'var(--color-primary)'), textDecoration: 'underline', textUnderlineOffset: 2, overflowWrap: 'anywhere', wordBreak: 'break-word' }}
      >
        {url}
      </a>,
    );
    if (tail) parts.push(tail);
    last = match.index + match[0].length;
  }
  if (last < value.length) parts.push(value.slice(last));
  return <>{parts.length ? parts : value}</>;
}

// ── Formatting: ```code blocks``` and `inline code` keep their spacing in a monospace font; everything else keeps its line breaks. ──
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';

/** Splits a message into plain-text parts and fenced code blocks. An unclosed fence runs to the end of the message. */
export function splitCodeBlocks(text) {
  const value = String(text ?? '');
  const parts = [];
  const fence = /```([\w+#.-]*)[ \t]*\n?([\s\S]*?)(?:```|$)/g;
  let last = 0;
  for (const m of value.matchAll(fence)) {
    if (m.index > last) parts.push({ type: 'text', text: value.slice(last, m.index) });
    parts.push({ type: 'code', lang: m[1] || '', code: m[2].replace(/\n$/, '') });
    last = m.index + m[0].length;
  }
  if (last < value.length) parts.push({ type: 'text', text: value.slice(last) });
  return parts;
}

/** Pasted code without a fence: several lines that look like source code are wrapped in one so the indentation survives. */
export function autoFenceCode(body) {
  const text = String(body ?? '');
  if (text.includes('```')) return text;
  const lines = text.split('\n').filter((l) => l.trim());
  if (lines.length < 3) return text;
  const codeLike = /^(\s{2,}|\t)|[{};]\s*$|^\s*(const|let|var|function|import|export|def|class|return|if|else|for|while|public|private|static|#include|<\/?[a-z][\w-]*)\b/i;
  const hits = lines.filter((l) => codeLike.test(l)).length;
  return hits / lines.length >= 0.6 ? `\`\`\`\n${text}\n\`\`\`` : text;
}

function CodeBlock({ code, lang, mine }) {
  const [copied, setCopied] = useState(false);
  async function copy(e) {
    e.stopPropagation();
    try { await navigator.clipboard.writeText(code); setCopied(true); window.setTimeout(() => setCopied(false), 1400); } catch { /* clipboard blocked: nothing to do */ }
  }
  return (
    <div className={`tf-chat-code${mine ? ' is-mine' : ''}`} style={{ margin: '4px 0', borderRadius: 8, overflow: 'hidden', textAlign: 'left' }}>
      <div className="tf-chat-code-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '3px 8px', fontSize: 11, opacity: 0.85 }}>
        <span>{lang || 'code'}</span>
        <button type="button" onClick={copy} style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', font: 'inherit', padding: 0 }}>{copied ? 'Copied' : 'Copy'}</button>
      </div>
      <pre style={{ margin: 0, padding: '8px 10px', overflowX: 'auto', whiteSpace: 'pre', overflowWrap: 'normal', wordBreak: 'normal', tabSize: 2, fontFamily: MONO, fontSize: 12.5, lineHeight: 1.5, color: 'inherit' }}>
        <code>{code}</code>
      </pre>
    </div>
  );
}

/** A message body: code blocks, `inline code` and clickable links, with line breaks kept. */
export function MessageText({ text, mine }) {
  const parts = splitCodeBlocks(text);
  return (
    <>
      {parts.map((part, i) => {
        if (part.type === 'code') return <CodeBlock key={i} code={part.code} lang={part.lang} mine={mine} />;
        // The line break right next to a code block is part of the block, not an empty line.
        let t = part.text;
        if (i > 0) t = t.replace(/^\n/, '');
        if (i < parts.length - 1) t = t.replace(/\n$/, '');
        if (!t) return null;
        return t.split(/(`[^`\n]+`)/g).map((seg, j) => (
          /^`[^`\n]+`$/.test(seg)
            ? <code key={`${i}-${j}`} className="tf-chat-inline-code" style={{ fontFamily: MONO, fontSize: '0.92em', padding: '1px 5px', borderRadius: 5 }}>{seg.slice(1, -1)}</code>
            : <Linkified key={`${i}-${j}`} text={seg} mine={mine} />
        ));
      })}
    </>
  );
}

/** One chat bubble with swipe-right / double-click to reply and hover actions. */
/** True on devices where touch is the main way of pointing (phones, tablets) and inside the installed app. */
export function swipeReplyAvailable() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  const installedApp = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const touchFirst = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  return installedApp || touchFirst;
}

// Long messages fold like in WhatsApp: the first part with "Show more", and "Show less" once opened.
const FOLD_CHARS = 600;
const FOLD_LINES = 12;
export function foldMessage(body) {
  const text = String(body ?? '');
  const lines = text.split('\n');
  if (text.length <= FOLD_CHARS && lines.length <= FOLD_LINES) return { long: false, preview: text };
  let preview = lines.slice(0, FOLD_LINES).join('\n');
  if (preview.length > FOLD_CHARS) {
    preview = preview.slice(0, FOLD_CHARS);
    const cut = preview.search(/\s\S*$/); // end on a whole word
    if (cut > FOLD_CHARS * 0.6) preview = preview.slice(0, cut);
  }
  preview = preview.trimEnd();
  // Cutting inside a code block must not leave it open, or the rest of the bubble would render as code.
  if ((preview.match(/```/g) || []).length % 2 === 1) preview += '\n```';
  return { long: true, preview: `${preview}${preview.endsWith('```') ? '' : '…'}` };
}

export function MessageRow({ msg, mine, showName, senderName, senderTone = 'lavender', quoted, quotedName, highlighted, onReply, onEdit, onDelete, onJumpTo, seenBy = null, direct = false, runStart = true, runEnd = true }) {
  const bubbleRef = useRef(null);
  const drag = useRef(null);
  const swallowClick = useRef(false); // a swipe that began on an image/file must not also open it
  const [seenOpen, setSeenOpen] = useState(false); // "Seen by" list expanded to show everyone
  const [expanded, setExpanded] = useState(false); // long message opened with "Show more"
  const fold = useMemo(() => foldMessage(msg.body), [msg.body]);

  function onPointerDown(e) {
    // Swipe-to-reply is for phones and the installed app only. On a desktop (mouse, pen, a touchscreen laptop, a window
    // dragged narrow) dragging sideways means "select this text", so people reply from the three-dot menu or by double-clicking.
    if (e.pointerType !== 'touch' || !swipeReplyAvailable()) return;
    // Controls keep their own gestures; attachments (images, files) are fine to swipe from.
    if (e.target.closest('audio, video, input, .tf-chat-actions, a:not(.tf-chat-attach), button:not(.tf-chat-attach)')) return;
    drag.current = { x: e.clientX, y: e.clientY, active: false, pointerId: e.pointerId };
  }
  function onPointerMove(e) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.active) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { drag.current = null; return; }
      if (dx > 8 && Math.abs(dx) > Math.abs(dy)) {
        d.active = true;
        try { e.currentTarget.setPointerCapture(d.pointerId); } catch { /* ignore */ }
      } else return;
    }
    const shift = Math.max(0, Math.min(dx / uiZoom(), 90));
    if (bubbleRef.current) bubbleRef.current.style.transform = `translateX(${shift}px)`;
    d.shift = shift;
  }
  function endDrag() {
    const d = drag.current;
    drag.current = null;
    if (bubbleRef.current) {
      bubbleRef.current.style.transition = 'transform 160ms ease';
      bubbleRef.current.style.transform = 'translateX(0)';
      window.setTimeout(() => { if (bubbleRef.current) bubbleRef.current.style.transition = ''; }, 180);
    }
    if (d?.active) { swallowClick.current = true; window.setTimeout(() => { swallowClick.current = false; }, 400); }
    if (d?.active && d.shift >= SWIPE_TRIGGER) onReply(msg);
  }

  const iconBtn = { border: 'none', background: 'transparent', color: 'var(--tf-muted)', cursor: 'pointer', padding: 3 };

  return (
    <div
      id={`chatmsg-${msg.id}`}
      className={`tf-chat-msg${runStart ? '' : ' is-cont'}`}
      style={{
        alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: 'var(--tf-chat-bubble-max, 78%)', minWidth: 0, display: 'flex', flexDirection: 'column',
        alignItems: mine ? 'flex-end' : 'flex-start', touchAction: 'pan-y',
        borderRadius: 12, transition: 'background 300ms ease',
        background: highlighted ? 'rgba(86, 69, 212,0.18)' : 'transparent',
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onClickCapture={(e) => { if (swallowClick.current) { e.preventDefault(); e.stopPropagation(); } }}
      onDoubleClick={(e) => { if (!e.target.closest('button, a, audio, video')) onReply(msg); }}
    >
      <div ref={bubbleRef} style={{ display: 'flex', alignItems: 'flex-end', gap: 4, maxWidth: '100%', minWidth: 0, flexDirection: mine ? 'row-reverse' : 'row' }}>
        <div
          className={`tf-chat-bubble ${mine ? 'is-mine' : 'is-theirs'}${runEnd ? ' is-tail' : ''}`}
          style={{
            padding: '8px 12px', fontSize: 14, lineHeight: 1.45,
            whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', userSelect: 'text', minWidth: 0, maxWidth: '100%',
          }}
        >
          {showName && <span className={`tf-chat-sender tone-${senderTone}`}>{senderName}</span>}
          {msg.reply_to_id && (
            <button
              type="button"
              onClick={() => quoted && onJumpTo(quoted.id)}
              style={{
                display: 'block', width: '100%', textAlign: 'left', marginBottom: 6, padding: '5px 8px',
                borderRadius: 8, border: 'none', borderLeft: '3px solid', cursor: quoted ? 'pointer' : 'default',
                borderLeftColor: mine ? 'rgba(255,255,255,0.8)' : 'var(--color-primary)',
                background: mine ? 'rgba(255,255,255,0.18)' : 'rgba(86, 69, 212,0.08)',
                color: 'inherit', font: 'inherit', fontSize: 12.5,
              }}
            >
              <span style={{ display: 'block', fontWeight: 600, marginBottom: 1 }}>{quoted ? quotedName : 'Original message'}</span>
              <span style={{ display: 'block', opacity: 0.85, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {quoted ? (quoted.body || attachmentLabel(quoted)) : 'Not available'}
              </span>
            </button>
          )}
          {msg.attachment_path && <div style={{ marginBottom: msg.body ? 6 : 0 }}><Attachment msg={msg} /></div>}
          <MessageText text={fold.long && !expanded ? fold.preview : msg.body} mine={mine} />
          {fold.long && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v); }}
              aria-expanded={expanded}
              style={{ display: 'block', marginTop: 4, padding: 0, border: 'none', background: 'transparent', cursor: 'pointer', font: 'inherit', fontSize: 13, fontWeight: 600, color: mine ? '#fff' : 'var(--color-primary)', textDecoration: 'underline', textUnderlineOffset: 2 }}
            >
              {expanded ? 'Show less' : 'Show more'}
            </button>
          )}
          {msg.edited_at && <span style={{ fontSize: 10, opacity: 0.7, marginLeft: 6 }}>(edited)</span>}
        </div>
        <MessageMenu msg={msg} mine={mine} onReply={onReply} onEdit={onEdit} onDelete={onDelete} iconBtn={iconBtn} />
      </div>
      {runEnd && <time className="tf-chat-time" dateTime={msg.created_at} title={new Date(msg.created_at).toLocaleString()} style={{ fontSize: 11, margin: '3px 6px 0' }}>{clockTime(msg.created_at)}</time>}
      {mine && seenBy && seenBy.length > 0 && (
        <span data-testid="seen-by" style={{ fontSize: 11, color: 'var(--color-primary)', margin: '0 4px', maxWidth: 260, textAlign: 'right', overflowWrap: 'anywhere' }}>
          {direct ? 'Seen' : (() => {
            const extra = seenBy.length > 4 ? seenBy.length - 3 : 0;
            const shown = extra && !seenOpen ? seenBy.slice(0, 3) : seenBy;
            const link = { background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' };
            return (
              <>
                Seen by {shown.join(', ')}
                {extra > 0 && (
                  <>
                    {' '}
                    <button type="button" style={link} aria-expanded={seenOpen} onClick={() => setSeenOpen((o) => !o)}>
                      {seenOpen ? 'Show less' : `+${extra} more`}
                    </button>
                  </>
                )}
              </>
            );
          })()}
        </span>
      )}
    </div>
  );
}

/** Three-dot menu on a message: Reply, Copy, and (for your own messages) Edit and Delete. Drawn in a portal so the chat list never clips it. */
export function MessageMenu({ msg, mine, onReply, onEdit, onDelete, iconBtn }) {
  const [pos, setPos] = useState(null); // { top, left } while open
  const [copied, setCopied] = useState(false);
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  const canCopy = !!msg.body;
  const canEdit = mine && !msg.attachment_path;

  const close = useCallback(() => { setPos(null); setCopied(false); }, []);

  function toggle() {
    if (pos) { close(); return; }
    // Screen measurements in CSS pixels (the site is zoomed; see uiZoom.js).
    const z = uiZoom();
    const b = btnRef.current.getBoundingClientRect();
    const r = { left: b.left / z, right: b.right / z, top: b.top / z, bottom: b.bottom / z };
    const vw = window.innerWidth / z;
    const vh = window.innerHeight / z;
    const width = 176;
    const height = 44 * (1 + (canCopy ? 1 : 0) + (canEdit ? 1 : 0) + (mine ? 1 : 0)) + 8;
    const left = Math.max(8, Math.min(vw - width - 8, mine ? r.right - width : r.left));
    const below = r.bottom + 6;
    const top = below + height > vh - 8 ? Math.max(8, r.top - height - 6) : below;
    setPos({ top, left });
  }

  useEffect(() => {
    if (!pos) return undefined;
    const onDown = (e) => { if (!menuRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) close(); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); btnRef.current?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [pos, close]);

  async function copy() {
    const text = msg.body || '';
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea'); // older browsers / insecure origins
      area.value = text; area.style.position = 'fixed'; area.style.opacity = '0';
      document.body.appendChild(area); area.select();
      try { document.execCommand('copy'); } catch { /* nothing more we can do */ }
      area.remove();
    }
    setCopied(true);
    window.setTimeout(close, 700);
  }

  const item = { display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 44, padding: '0 12px', border: 'none', borderRadius: 9, background: 'transparent', color: 'var(--tf-text)', font: 'inherit', fontSize: 14, textAlign: 'left', cursor: 'pointer' };
  const run = (fn) => () => { close(); fn(); };

  return (
    <span className="tf-chat-actions" style={{ display: 'flex', flexShrink: 0 }}>
      <button ref={btnRef} type="button" aria-label="Message options" title="More" aria-haspopup="menu" aria-expanded={!!pos} onClick={toggle} style={{ ...iconBtn, padding: 5, borderRadius: '50%' }}>
        <MoreVertical size={16} />
      </button>
      {pos && createPortal(
        <div ref={menuRef} role="menu" style={{ position: 'fixed', top: pos.top, left: pos.left, width: 176, zIndex: 80, padding: 4, background: 'var(--tf-panel)', border: '1px solid var(--tf-border)', borderRadius: 12, boxShadow: '0 12px 32px rgba(0,0,0,0.35)' }}>
          <button type="button" role="menuitem" style={item} onClick={run(() => onReply(msg))}><Reply size={16} /> Reply</button>
          {canCopy && <button type="button" role="menuitem" style={item} onClick={copy}>{copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copied' : 'Copy'}</button>}
          {canEdit && <button type="button" role="menuitem" style={item} onClick={run(() => onEdit(msg))}><Pencil size={16} /> Edit</button>}
          {mine && <button type="button" role="menuitem" style={{ ...item, color: 'var(--status-danger)' }} onClick={run(() => onDelete(msg.id))}><Trash2 size={16} /> Delete</button>}
        </div>,
        document.body,
      )}
    </span>
  );
}

function Modal({ title, onClose, children, width = 440 }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(10,21,48,0.45)', display: 'grid', placeItems: 'center', padding: 16 }}
    >
      <div style={{ width: '100%', maxWidth: width, maxHeight: 'calc(86vh / var(--tf-zoom, 1))', display: 'flex', flexDirection: 'column', background: 'var(--tf-panel)', border: '1px solid var(--tf-border)', borderRadius: 18, overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', padding: '14px 16px', borderBottom: '1px solid var(--tf-border)' }}>
          <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--tf-text)' }}>{title}</span>
          <button type="button" onClick={onClose} aria-label="Close" style={{ marginLeft: 'auto', border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--tf-muted)' }}><X size={18} /></button>
        </div>
        <div style={{ padding: 16, overflowY: 'auto' }}>{children}</div>
      </div>
    </div>
  );
}

function MemberPicker({ people, selected, onToggle }) {
  const [q, setQ] = useState('');
  const shown = people.filter((u) => (u.full_name || u.email || '').toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search people…"
        aria-label="Search people"
        style={{ width: '100%', padding: '8px 12px', marginBottom: 8, border: '1px solid var(--tf-border)', borderRadius: 10, background: 'var(--tf-page)', color: 'var(--tf-text)', font: 'inherit', fontSize: 14 }}
      />
      <div style={{ maxHeight: 240, overflowY: 'auto', border: '1px solid var(--tf-border)', borderRadius: 12 }}>
        {shown.length === 0 && <div style={{ padding: 12, fontSize: 13, color: 'var(--tf-muted)' }}>No one to show.</div>}
        {shown.map((u) => {
          const on = selected.includes(u.id);
          return (
            <button
              key={u.id}
              type="button"
              onClick={() => onToggle(u.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '8px 12px', border: 'none', borderBottom: '1px solid var(--tf-border)', background: on ? 'var(--tf-pearl)' : 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', color: 'var(--tf-text)' }}
            >
              <Avatar name={u.full_name || u.email} person={u} size={30} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 500 }}>{u.full_name || u.email}</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--tf-muted)' }}>{u.role}</span>
              </span>
              <span style={{ width: 20, height: 20, borderRadius: 6, border: '1.5px solid var(--tf-border)', display: 'grid', placeItems: 'center', background: on ? 'var(--color-primary)' : 'transparent', color: '#fff', borderColor: on ? 'var(--color-primary)' : undefined }}>
                {on && <Check size={13} />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// On phones, size the chat to the space that is actually left on screen (below the page header, above the bottom
// edge / home indicator) instead of subtracting a fixed header height, which left a blank band under the composer.
function useFitChatToViewport(el) {
  useEffect(() => {
    if (!el || typeof window === 'undefined') return undefined;
    const mq = window.matchMedia('(max-width: 1100px)'); // phones and tablets: fit the chat to the space left on screen
    const originalHeight = el.style.height; // React's own inline height, restored on wide screens
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none';
    document.body.appendChild(probe);
    let timer = 0;
    const fit = () => {
      timer = 0;
      if (!mq.matches) { if (originalHeight) el.style.setProperty('height', originalHeight); else el.style.removeProperty('height'); return; }
      const vv = window.visualViewport;
      const viewportHeight = vv ? vv.height : window.innerHeight;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const safeBottom = probe.getBoundingClientRect().height || 0;
      const height = Math.max(220, Math.round((viewportHeight - top - safeBottom) / uiZoom() - 18));
      el.style.setProperty('height', height + 'px', 'important');
    };
    const schedule = () => { window.clearTimeout(timer); timer = window.setTimeout(fit, 40); };
    fit();
    schedule(); // once more after the first paint, when the header above has settled
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    observer?.observe(document.body);
    return () => {
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
      observer?.disconnect();
      window.clearTimeout(timer);
      probe.remove();
    };
  }, [el]);
}

// Conversation-list sizing on tablets and larger (>= 600 px, which includes iPad mini portrait): drag the divider to resize, drag it far left (or use the
// button) to close the list, and reopen it from the thread header. The choice is remembered per browser.
const LIST_MIN = 200;
const LIST_MAX = 480;
const LIST_DEFAULT = 290;
const LIST_SNAP_CLOSE = 150; // dragging narrower than this closes the list
function readStored(key, fallback) {
  try { const v = window.localStorage.getItem(key); return v === null ? fallback : v; } catch { return fallback; }
}
function writeStored(key, value) {
  try { window.localStorage.setItem(key, String(value)); } catch { /* storage unavailable */ }
}
function useMedia(query) {
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, [query]);
  return matches;
}
const useIsWide = () => useMedia('(min-width: 600px)');

export default function ChatPage() {
  // The chat box only exists once the conversation list has loaded, so track the element itself (not a ref object).
  const [chatRoot, setChatRoot] = useState(null);
  useFitChatToViewport(chatRoot);
  const isWide = useIsWide();
  const roomyComposer = useMedia('(min-width: 1000px)'); // room for the /name hint in the placeholder
  const [listOpen, setListOpen] = useState(() => readStored('taskflow:chat-list-open', '1') !== '0');
  const [listWidth, setListWidth] = useState(() => {
    const n = Number(readStored('taskflow:chat-list-width', LIST_DEFAULT));
    return Number.isFinite(n) ? Math.min(LIST_MAX, Math.max(LIST_MIN, n)) : LIST_DEFAULT;
  });
  const [resizing, setResizing] = useState(false);
  const setOpen = useCallback((open) => { setListOpen(open); writeStored('taskflow:chat-list-open', open ? '1' : '0'); }, []);
  const commitWidth = useCallback((w) => { setListWidth(w); writeStored('taskflow:chat-list-width', w); }, []);
  const startResize = useCallback((e) => {
    if (!chatRoot || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    const handle = e.currentTarget;
    const left = chatRoot.getBoundingClientRect().left;
    let latest = null;
    let close = false;
    try { handle.setPointerCapture(e.pointerId); } catch { /* pointer already released */ }
    setResizing(true);
    const move = (ev) => {
      const rawWidth = (ev.clientX - left) / uiZoom();
      close = rawWidth < LIST_SNAP_CLOSE;
      latest = Math.min(LIST_MAX, Math.max(LIST_MIN, rawWidth));
      setListWidth(latest);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      setResizing(false);
      if (close) { setOpen(false); return; }
      if (latest !== null) writeStored('taskflow:chat-list-width', latest);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }, [chatRoot, setOpen]);
  const onResizeKey = useCallback((e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); commitWidth(Math.max(LIST_MIN, listWidth - 16)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); commitWidth(Math.min(LIST_MAX, listWidth + 16)); }
    else if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); setOpen(false); }
  }, [listWidth, commitWidth, setOpen]);
  const { profile } = useAuth();
  if (isChatDemo()) setDemoChatUser(profile);
  const meId = profile?.id;
  const orgId = profile?.org_id;

  const [members, setMembers] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [unread, setUnread] = useState({});
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadedId, setLoadedId] = useState(null); // conversation whose messages have been fetched (or restored from cache)
  const [sending, setSending] = useState(false);
  const [mobileThread, setMobileThread] = useState(false);
  // On phones an open conversation gets its own history entry, so the system back button / gesture goes back to the
  // list. The entry keeps the router's own state (same URL), so the router sees no navigation.
  useEffect(() => {
    if (!mobileThread || isWide || typeof window === 'undefined') return undefined;
    window.history.pushState({ ...(window.history.state || {}), tfChatThread: true }, '');
    const onPop = () => setMobileThread(false);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (window.history.state?.tfChatThread) window.history.back(); // closed some other way: drop our entry
    };
  }, [mobileThread, isWide]);
  const closeMobileThread = useCallback(() => setMobileThread(false), []);
  const [editingId, setEditingId] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [pending, setPending] = useState([]);
  const [highlightId, setHighlightId] = useState(null);
  const [dropActive, setDropActive] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupSel, setGroupSel] = useState([]);
  const [addSel, setAddSel] = useState([]);
  const [addHistory, setAddHistory] = useState(true);
  const [renameVal, setRenameVal] = useState('');
  const [busy, setBusy] = useState(false);

  const bottomRef = useRef(null);
  const listRef = useRef(null);
  const stickRef = useRef(true); // true while the reader is at (or near) the bottom of the message list
  const [showJump, setShowJump] = useState(false);
  const [listFilter, setListFilter] = useState('all'); // conversation list: all | unread | groups // "jump to latest" button, shown once the reader has scrolled well up
  const inputRef = useRef(null);
  // The message box grows with what is typed (up to about 8 lines) and shrinks back after sending.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    if (!el.scrollHeight) return; // hidden (the phone list is showing): measure again once the thread opens
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text, mobileThread, activeId]);
  const activeRef = useRef(null);
  const pendingRef = useRef([]);
  const recorderRef = useRef(null);
  const recChunksRef = useRef([]);
  const recCancelRef = useRef(false);
  const fileRef = useRef(null);
  activeRef.current = activeId;
  pendingRef.current = pending;

  const memberById = useMemo(() => {
    const m = {};
    members.forEach((u) => { m[u.id] = u; });
    return m;
  }, [members]);

  const nameOf = useCallback((id) => {
    const u = memberById[id];
    return u?.full_name || u?.email || 'Unknown user';
  }, [memberById]);

  const loadMembers = useCallback(async () => {
    if (!orgId) return;
    const { data } = await db()
      .from('profiles')
      .select('*')
      .eq('org_id', orgId)
      .order('full_name', { ascending: true });
    setMembers(data || []);
  }, [orgId]);

  const loadConversations = useCallback(async ({ ensure = false } = {}) => {
    let generalId = null;
    if (ensure) {
      const { data, error: genErr } = await db().rpc('chat_ensure_general');
      if (genErr) throw genErr;
      generalId = data;
    }
    const [{ data: convs, error: convErr }, { data: counts }] = await Promise.all([
      db()
        .from('chat_conversations')
        .select('id, type, name, last_message_at, chat_participants(user_id, role, history_from, last_read_at)')
        .order('last_message_at', { ascending: false }),
      db().rpc('chat_unread_counts'),
    ]);
    if (convErr) throw convErr;
    const list = Array.isArray(convs) ? convs : [];
    setConversations(list);
    const map = {};
    // An unexpected reply (not a list) must not surface as a code error in the chat; treat it as no unread messages.
    (Array.isArray(counts) ? counts : []).forEach((c) => { map[c.conversation_id] = Number(c.unread); });
    setUnread(map);
    // Opened from a face next to "Chat" in the sidebar before this page was showing.
    const wanted = takeOpenChatRequest();
    if (wanted && list.some((c) => c.id === wanted)) { setActiveId(wanted); setMobileThread(true); return; }
    const general = generalId || list.find((c) => c.type === 'group')?.id;
    setActiveId((cur) => {
      if (!cur) return general || null;
      // Dropped out of a group (removed / left): fall back to General.
      return list.some((c) => c.id === cur) ? cur : (general || null);
    });
  }, []);

  const loadMessages = useCallback(async (id) => {
    if (!id) return;
    const { data, error: msgErr } = await db()
      .from('chat_messages')
      .select(MSG_COLS)
      .eq('conversation_id', id)
      .order('created_at', { ascending: false })
      .limit(MESSAGE_LIMIT);
    if (msgErr) { setError(msgErr.message); if (activeRef.current === id) setLoadedId(id); return; }
    const list = (data || []).reverse();
    messageCache.set(id, list);
    if (activeRef.current === id) { setMessages(list); setLoadedId(id); }
  }, []);

  const markRead = useCallback(async (id) => {
    if (!id) return;
    setUnread((u) => (u[id] ? { ...u, [id]: 0 } : u));
    await db().rpc('chat_mark_read', { conv: id });
    window.dispatchEvent(new Event('taskflow:chat-read'));
  }, []);

  const clearPending = useCallback(() => {
    pendingRef.current.forEach((p) => p.url && URL.revokeObjectURL(p.url));
    setPending([]);
  }, []);

  useEffect(() => {
    if (!meId) return undefined;
    let cancelled = false;
    (async () => {
      try {
        await Promise.all([loadMembers(), loadConversations({ ensure: true })]);
      } catch (e) {
        if (!cancelled) setError(e.message || 'Could not load chat.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [meId, loadMembers, loadConversations]);

  // A face next to "Chat" in the sidebar was clicked while this page is open: go straight to that chat.
  useEffect(() => {
    const open = (e) => {
      const id = e.detail?.id;
      if (!id) return;
      takeOpenChatRequest();
      setActiveId(id);
      setMobileThread(true);
      setSearch('');
      setText('');
    };
    window.addEventListener('taskflow:open-chat', open);
    return () => window.removeEventListener('taskflow:open-chat', open);
  }, []);

  // Switching conversation.
  useEffect(() => {
    if (!activeId) return;
    const cached = messageCache.get(activeId);
    setMessages(cached || []);
    setLoadedId(cached ? activeId : null); // no cache yet: show a spinner (not "No messages") until the first fetch lands
    setEditingId(null);
    setReplyTo(null);
    setShowInfo(false);
    clearPending();
    loadMessages(activeId);
    markRead(activeId);
  }, [activeId, loadMessages, markRead, clearPending]);

  const bumpConversation = useCallback((msg) => {
    setConversations((list) => {
      const next = withBumpedConversation(list, msg);
      if (!next) loadConversations().catch(() => {});
      return next || list;
    });
  }, [loadConversations]);

  const onMessageInserted = useCallback((msg) => {
    const own = msg.sender_id === meId;
    if (msg.conversation_id === activeRef.current) {
      setMessages((list) => (list.some((m) => m.id === msg.id) ? list : [...list, msg]));
      if (!own) markRead(msg.conversation_id);
    } else if (!own && msg.kind !== 'system') {
      setUnread((u) => ({ ...u, [msg.conversation_id]: (u[msg.conversation_id] || 0) + 1 }));
    }
    if (msg.kind === 'system') loadConversations().catch(() => {});
    bumpConversation(msg);
  }, [meId, markRead, loadConversations, bumpConversation]);

  // Realtime (RLS limits events to what the user may see).
  useEffect(() => {
    if (!meId || realtimeOff()) return undefined;
    const channel = db()
      .channel(`taskflow:chat:${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, ({ new: msg }) => onMessageInserted(msg))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'chat_messages' }, ({ new: msg }) => {
        setMessages((list) => list.map((m) => (m.id === msg.id ? { ...m, ...msg } : m)));
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'chat_messages' }, ({ old }) => {
        setMessages((list) => list.filter((m) => m.id !== old.id));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_participants' }, () => {
        loadConversations().catch(() => {});
      })
      .subscribe();
    return () => { db().removeChannel(channel); };
  }, [meId, onMessageInserted, loadConversations]);

  useLiveRefresh(useCallback(() => {
    loadMessages(activeRef.current);
    loadConversations().catch(() => {});
  }, [loadMessages, loadConversations]), 6000);

  // Keep the newest message in view like any chat app: opening a conversation jumps to the bottom, and new messages /
  // late-loading images / a taller composer keep it pinned there unless the reader has scrolled up on purpose.
  // Scrolls only the message list (never the page), so the composer stays on screen.
  const scrollToBottom = useCallback(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => { stickRef.current = true; setShowJump(false); }, [activeId]);

  useLayoutEffect(() => {
    if (stickRef.current) scrollToBottom();
  }, [messages.length, activeId, loading, scrollToBottom]);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return undefined;
    const pin = () => { if (stickRef.current) scrollToBottom(); };
    el.addEventListener('load', pin, true); // images/videos finishing after the list was already scrolled
    // The list's own box never changes when content grows, so watch every message row (their height changes as
    // images, previews and fonts settle) and pin again a few times right after a conversation opens.
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(pin) : null;
    observer?.observe(el);
    Array.from(el.children).forEach((child) => observer?.observe(child));
    const timers = [60, 200, 500, 1200].map((ms) => window.setTimeout(pin, ms));
    return () => { el.removeEventListener('load', pin, true); observer?.disconnect(); timers.forEach(window.clearTimeout); };
  }, [activeId, messages.length, scrollToBottom]);

  useEffect(() => () => {
    pendingRef.current.forEach((p) => p.url && URL.revokeObjectURL(p.url));
  }, []);

  const active = conversations.find((c) => c.id === activeId);

  // Read receipts: names of the people who have opened the conversation since your latest message, shown under it.
  const seenByMessage = useMemo(() => {
    if (!active || !meId) return {};
    const lastMine = [...messages].reverse().find((m) => m.sender_id === meId && m.kind !== 'system');
    if (!lastMine) return {};
    const readers = (active.chat_participants || [])
      .filter((p) => p.user_id !== meId && p.last_read_at && new Date(p.last_read_at) >= new Date(lastMine.created_at))
      .map((p) => nameOf(p.user_id));
    return readers.length ? { [lastMine.id]: readers } : {};
  }, [active, messages, meId, nameOf]);
  const peerIdOf = useCallback((conv) => conv?.chat_participants?.find((p) => p.user_id !== meId)?.user_id, [meId]);
  const titleOf = useCallback((conv) => {
    if (!conv) return '';
    if (conv.type === 'group' || conv.type === 'team') return conv.name || 'Group';
    return nameOf(peerIdOf(conv));
  }, [nameOf, peerIdOf]);

  const general = conversations.find((c) => c.type === 'group');
  const teams = conversations.filter((c) => c.type === 'team');
  const directs = conversations.filter((c) => c.type === 'direct');
  // The filter row above the list: Unread keeps only chats with something new, Groups hides private chats.
  const isUnreadConv = (c) => (unread[c.id] || 0) > 0;
  const unreadConvCount = conversations.filter(isUnreadConv).length;
  const shownGeneral = general && (listFilter !== 'unread' || isUnreadConv(general)) ? general : null;
  // Groups and private chats share one list, newest activity first (like any messaging app).
  const byLatest = (a, b) => String(b.last_message_at || '').localeCompare(String(a.last_message_at || ''));
  const shownChats = [...teams, ...(listFilter === 'groups' ? [] : directs)]
    .filter((c) => listFilter !== 'unread' || isUnreadConv(c))
    .sort(byLatest);
  const myRole = active?.chat_participants?.find((p) => p.user_id === meId)?.role;
  const isTeamAdmin = active?.type === 'team' && myRole === 'admin';
  const messageById = useMemo(() => {
    const m = {};
    messages.forEach((x) => { m[x.id] = x; });
    return m;
  }, [messages]);

  function selectConversation(id) {
    setActiveId(id);
    setMobileThread(true);
    setSearch('');
    setText('');
  }

  async function openDm(userId) {
    setError('');
    setSearch('');
    setText('');
    setMobileThread(true);
    const existing = directs.find((c) => peerIdOf(c) === userId);
    if (existing) { setActiveId(existing.id); return; }
    const { data, error: dmErr } = await db().rpc('chat_get_or_create_dm', { other: userId });
    if (dmErr) { setError(dmErr.message); return; }
    setConversations((list) => (list.some((c) => c.id === data) ? list : [
      { id: data, type: 'direct', name: null, last_message_at: new Date().toISOString(),
        chat_participants: [{ user_id: meId }, { user_id: userId }] }, ...list]));
    setActiveId(data);
    loadConversations().catch(() => {});
  }

  async function insertMessage(fields) {
    const { data, error: sendErr } = await db()
      .from('chat_messages')
      .insert({ conversation_id: activeId, org_id: orgId, sender_id: meId, ...fields })
      .select(MSG_COLS)
      .single();
    if (sendErr) { setError(sendErr.message); return null; }
    api.post('/notifications/chat-message', { message_id: data.id }).catch(() => {}); // push to the other people in this chat
    setMessages((list) => (list.some((m) => m.id === data.id) ? list : [...list, data]));
    return data;
  }

  async function uploadAndSend(item, caption, replyId) {
    const { file, name } = item;
    const safe = (name || file.name || 'file').replace(/[^\w.\-]+/g, '_').slice(-80);
    const path = `${activeId}/${crypto.randomUUID()}-${safe}`;
    const { error: upErr } = await db().storage.from('chat-files').upload(path, file, { contentType: file.type || undefined });
    if (upErr) { setError(upErr.message); return false; }
    const sent = await insertMessage({
      body: caption || '', reply_to_id: replyId || null, attachment_path: path,
      attachment_name: name || file.name || safe,
      attachment_type: file.type || 'application/octet-stream', attachment_size: file.size,
    });
    return !!sent;
  }

  async function send(event) {
    event?.preventDefault();
    if (sending || !activeId) return;
    // Keep the first line's indentation (code), drop only blank lines and spaces around the message.
    const body = autoFenceCode(text.replace(/^(\s*\n)+/, '').trimEnd());
    stickRef.current = true; // sending always brings you to the newest message
    setError('');

    if (editingId) {
      if (!body) return;
      setSending(true);
      const edited_at = new Date().toISOString();
      const { error: updErr } = await db().from('chat_messages').update({ body, edited_at }).eq('id', editingId);
      setSending(false);
      if (updErr) { setError(updErr.message); return; }
      setMessages((list) => list.map((m) => (m.id === editingId ? { ...m, body, edited_at } : m)));
      setEditingId(null);
      setText('');
      return;
    }

    if (pending.length) {
      setSending(true);
      const queue = [...pending];
      let first = true;
      for (const item of queue) {
        const ok = await uploadAndSend(item, first ? body : '', first ? replyTo?.id : null);
        if (!ok) { setSending(false); return; }
        first = false;
        if (item.url) URL.revokeObjectURL(item.url);
        setPending((list) => list.filter((p) => p.id !== item.id));
      }
      setSending(false);
      setText('');
      setReplyTo(null);
      return;
    }

    if (!body || /^\/\S*$/.test(body)) return;
    setSending(true);
    const sent = await insertMessage({ body, reply_to_id: replyTo?.id || null });
    setSending(false);
    if (sent) { setText(''); setReplyTo(null); }
  }

  function stageFiles(files) {
    const staged = [];
    for (const file of files) {
      if (file.size > MAX_FILE_BYTES) { setError(`"${file.name}" is larger than 50 MB.`); continue; }
      staged.push({
        id: crypto.randomUUID(), file, name: file.name,
        url: /^(image|audio|video)\//.test(file.type) ? URL.createObjectURL(file) : null,
      });
    }
    if (staged.length) { setEditingId(null); setPending((list) => [...list, ...staged]); }
    inputRef.current?.focus();
  }

  // Paste (Ctrl/Cmd+V) screenshots, copied images and files anywhere in the chat -> preview tray.
  const pasteRef = useRef(null);
  pasteRef.current = (event) => {
    if (!activeId || recording || showCreate || showInfo) return;
    const t = event.target;
    const isField = t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (isField && t !== inputRef.current) return;
    const files = filesFromPaste(event.clipboardData);
    if (!files.length) return;
    event.preventDefault();
    stageFiles(files);
  };
  useEffect(() => {
    const onPaste = (e) => pasteRef.current?.(e);
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  function removePending(id) {
    setPending((list) => {
      const hit = list.find((p) => p.id === id);
      if (hit?.url) URL.revokeObjectURL(hit.url);
      return list.filter((p) => p.id !== id);
    });
  }

  async function startRecording() {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Recording is not supported in this browser (it needs HTTPS or localhost).');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      recChunksRef.current = [];
      recCancelRef.current = false;
      rec.ondataavailable = (e) => { if (e.data.size) recChunksRef.current.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        if (recCancelRef.current || !recChunksRef.current.length) return;
        const type = rec.mimeType || 'audio/webm';
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(recChunksRef.current, { type });
        stageFiles([new File([blob], `Voice message.${ext}`, { type })]);
      };
      recorderRef.current = rec;
      rec.start();
      setRecSeconds(0);
      setRecording(true);
    } catch {
      setError('Microphone access was denied.');
    }
  }

  function stopRecording(cancel = false) {
    recCancelRef.current = cancel;
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  }

  useEffect(() => {
    if (!recording) return undefined;
    const t = window.setInterval(() => setRecSeconds((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [recording]);

  useEffect(() => () => stopRecording(true), []); // eslint-disable-line react-hooks/exhaustive-deps

  function startReply(m) {
    if (m.kind === 'system') return;
    setEditingId(null);
    setReplyTo(m);
    inputRef.current?.focus();
  }

  function startEdit(m) {
    clearPending();
    setReplyTo(null);
    setEditingId(m.id);
    setText(m.body);
    inputRef.current?.focus();
  }

  function cancelEdit() {
    setEditingId(null);
    setText('');
  }

  async function removeMessage(id) {
    setMessages((list) => list.filter((m) => m.id !== id));
    const { error: delErr } = await db().from('chat_messages').delete().eq('id', id);
    if (delErr) { setError(delErr.message); loadMessages(activeId); }
  }

  function jumpTo(id) {
    const el = document.getElementById(`chatmsg-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setHighlightId(id);
    window.setTimeout(() => setHighlightId(null), 1300);
  }

  async function createGroup() {
    if (busy) return;
    setBusy(true);
    setError('');
    const { data, error: gErr } = await db().rpc('chat_create_group', { p_name: groupName, p_members: groupSel });
    setBusy(false);
    if (gErr) { setError(gErr.message); return; }
    setShowCreate(false);
    setGroupName('');
    setGroupSel([]);
    await loadConversations();
    selectConversation(data);
  }

  async function addMembers() {
    if (busy || !addSel.length) return;
    setBusy(true);
    const { error: aErr } = await db().rpc('chat_add_members', { conv: activeId, p_members: addSel, p_show_history: addHistory });
    setBusy(false);
    if (aErr) { setError(aErr.message); return; }
    setAddSel([]);
    await loadConversations();
    loadMessages(activeId);
  }

  async function removeMember(userId) {
    setBusy(true);
    const { error: rErr } = await db().rpc('chat_remove_member', { conv: activeId, p_user: userId });
    setBusy(false);
    if (rErr) { setError(rErr.message); return; }
    if (userId === meId) {
      setShowInfo(false);
      setMobileThread(false);
    }
    await loadConversations();
    loadMessages(activeId);
  }

  async function renameGroup() {
    const val = renameVal.trim();
    if (!val || val === active?.name) return;
    setBusy(true);
    const { error: rnErr } = await db().rpc('chat_rename_group', { conv: activeId, p_name: val });
    setBusy(false);
    if (rnErr) { setError(rnErr.message); return; }
    await loadConversations();
    loadMessages(activeId);
  }

  const slashQuery = !pending.length && !editingId ? /^\/(\S*)$/.exec(text)?.[1] : undefined;
  const slashMatches = slashQuery === undefined
    ? []
    : members.filter((u) => u.id !== meId && (u.full_name || u.email || '').toLowerCase().includes(slashQuery.toLowerCase())).slice(0, 6);

  const people = members.filter((u) => u.id !== meId
    && (u.full_name || u.email || '').toLowerCase().includes(search.trim().toLowerCase()));
  const others = members.filter((u) => u.id !== meId);
  const activeMemberIds = new Set((active?.chat_participants || []).map((p) => p.user_id));
  const addable = members.filter((u) => !activeMemberIds.has(u.id));

  const rowClass = (isActive, isUnread = false) => `tf-chat-row${isActive ? ' is-active' : ''}${isUnread ? ' is-unread' : ''}`;
  const sectionLabel = { fontSize: 11, fontWeight: 600, color: 'var(--tf-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' };
  // One conversation in the list: avatar, name and a short line about it, then when it was last active and unread count.
  const convRow = (c, { title, sub, avatar }) => {
    const n = unread[c.id] || 0;
    return (
      <button key={c.id} type="button" className={rowClass(activeId === c.id, n > 0)} aria-current={activeId === c.id ? 'true' : undefined} onClick={() => selectConversation(c.id)}>
        {avatar}
        <span className="tf-chat-row-text">
          <span className="tf-chat-row-name">{title}</span>
          <span className="tf-chat-row-sub">{sub}</span>
        </span>
        <span className="tf-chat-row-meta">
          <span className="tf-chat-row-time">{listTime(c.last_message_at)}</span>
          {n > 0 && <span className="tf-chat-badge" aria-label={`${n} unread`}>{n > 99 ? '99+' : n}</span>}
        </span>
      </button>
    );
  };
  const fieldStyle = { width: '100%', padding: '9px 12px', border: '1px solid var(--tf-border)', borderRadius: 10, background: 'var(--tf-page)', color: 'var(--tf-text)', font: 'inherit', fontSize: 14 };

  const showList = !mobileThread;
  const composerDisabled = !active;

  return (
    <div ref={setChatRoot} className="tf-chat" style={{ display: 'flex', height: 'calc(calc(100vh / var(--tf-zoom, 1)) - 150px)', minHeight: 220, overflow: 'hidden' }}>
      <style>{`
        .tf-chat-actions { opacity: 0; transition: opacity 120ms ease; }
        .tf-chat-msg:hover .tf-chat-actions, .tf-chat-msg:focus-within .tf-chat-actions { opacity: 1; }
        @media (hover: none) { .tf-chat-actions { opacity: 0.7; } }
        @media (max-width: 599px) {
          .tf-chat-list { width: 100% !important; display: ${showList ? 'flex' : 'none'} !important; }
          .tf-chat-thread { display: ${showList ? 'none' : 'flex'} !important; }
        }
      `}</style>

      {/* Conversation list */}
      <div
        className="tf-chat-list"
        aria-hidden={isWide && !listOpen ? true : undefined}
        style={{
          width: isWide ? (listOpen ? listWidth : 0) : 290,
          flexShrink: 0,
          borderRight: isWide && !listOpen ? 'none' : '1px solid var(--tf-border)',
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          overflow: isWide && !listOpen ? 'hidden' : undefined,
          transition: resizing ? 'none' : 'width 160ms ease',
        }}
      >
        <div className="tf-chat-list-head">
          <div className="tf-chat-list-bar">
          <div className="tf-chat-search">
            <Search size={15} aria-hidden="true" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') setSearch(''); }}
              placeholder="Search people"
              aria-label="Find a person"
            />
            {search && (
              <button type="button" aria-label="Clear search" onClick={() => setSearch('')}><X size={14} /></button>
            )}
          </div>
            <button type="button" className="tf-chat-new" title="New group" aria-label="Create group" onClick={() => setShowCreate(true)}>
              <Plus size={15} /> <span>New group</span>
            </button>
            {isWide && (
              <button type="button" className="tf-chat-tool" title="Hide conversation list" aria-label="Hide conversation list" onClick={() => setOpen(false)}>
                <PanelLeftClose size={16} />
              </button>
            )}
          </div>
        </div>

        {!search.trim() && (
          <div className="tf-chat-filters" role="tablist" aria-label="Show conversations">
            {[
              ['all', 'All', 0],
              ['unread', 'Unread', unreadConvCount],
              ['groups', 'Groups', 0],
            ].map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={listFilter === key}
                className={`tf-chat-filter${listFilter === key ? ' is-active' : ''}`}
                onClick={() => setListFilter(key)}
              >
                {label}
                {count > 0 && <span>{count > 99 ? '99+' : count}</span>}
              </button>
            ))}
          </div>
        )}
        <div className="tf-chat-list-body" style={{ flex: 1, overflowY: 'auto' }}>
          {search.trim() ? (
            <>
              <div className="tf-chat-section">People</div>
              {people.length === 0 && <div className="tf-chat-hint">No one matches “{search.trim()}”.</div>}
              {people.map((u) => (
                <button key={u.id} type="button" className={rowClass(false)} onClick={() => openDm(u.id)}>
                  <Avatar name={u.full_name || u.email} person={u} />
                  <span className="tf-chat-row-text">
                    <span className="tf-chat-row-name">{u.full_name || u.email}</span>
                    <span className="tf-chat-row-sub">Start a private chat</span>
                  </span>
                  <MessageSquarePlus size={15} className="tf-chat-row-icon" />
                </button>
              ))}
            </>
          ) : (
            <>
              {listFilter === 'unread' && !shownGeneral && shownChats.length === 0 && (
                <div className="tf-chat-hint">You’re all caught up. No unread messages.</div>
              )}
              {shownGeneral && (
                <>
                  <div className="tf-chat-section">Everyone</div>
                  {convRow(shownGeneral, { title: shownGeneral.name || 'General', sub: 'The whole workspace', avatar: <Avatar group /> })}
                </>
              )}
              {(listFilter !== 'unread' || shownChats.length > 0) && (
                <div className="tf-chat-section">{listFilter === 'groups' ? 'Groups' : 'Chats'}{shownChats.length > 0 && <span>{shownChats.length}</span>}</div>
              )}
              {listFilter === 'all' && shownChats.length === 0 && (
                <div className="tf-chat-hint">
                  Search for someone above, type <b>/name</b> in any chat, or use <b>New group</b>, to start a conversation.
                </div>
              )}
              {listFilter === 'groups' && shownChats.length === 0 && (
                <div className="tf-chat-hint">Use <b>New group</b> to chat with a few chosen people.</div>
              )}
              {shownChats.map((c) => (c.type === 'team'
                ? convRow(c, { title: c.name, sub: membersLabel(c.chat_participants?.length || 0), avatar: <Avatar team /> })
                : convRow(c, { title: titleOf(c), sub: 'Private', avatar: <Avatar name={titleOf(c)} person={memberById[peerIdOf(c)] || peerIdOf(c)} /> })))}
            </>
          )}
        </div>
      </div>

      {isWide && listOpen && (
        <div
          className="tf-chat-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize conversation list (drag, or use the arrow keys; Escape closes it)"
          aria-valuemin={LIST_MIN}
          aria-valuemax={LIST_MAX}
          aria-valuenow={listWidth}
          tabIndex={0}
          title="Drag to resize · drag left to close · double-click to reset"
          onPointerDown={startResize}
          onDoubleClick={() => commitWidth(LIST_DEFAULT)}
          onKeyDown={onResizeKey}
          style={{ flex: '0 0 12px', margin: '0 -6px', zIndex: 5, cursor: 'col-resize', touchAction: 'none', position: 'relative' }}
        >
          <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: 5, width: 2, borderRadius: 2, background: resizing ? 'var(--color-primary)' : 'transparent', transition: 'background 120ms' }} />
        </div>
      )}

      {/* Thread */}
      <div
        className="tf-chat-thread"
        style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}
        onDragOver={(e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); setDropActive(true); } }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setDropActive(false); }}
        onDrop={(e) => {
          if (!e.dataTransfer?.files?.length) return;
          e.preventDefault();
          setDropActive(false);
          if (active && !recording) stageFiles(Array.from(e.dataTransfer.files));
        }}
      >
        {dropActive && (
          <div style={{ position: 'absolute', inset: 0, zIndex: 20, display: 'grid', placeItems: 'center', background: 'rgba(86, 69, 212,0.12)', border: '2px dashed var(--color-primary)', borderRadius: 14, color: 'var(--color-primary)', fontWeight: 600, pointerEvents: 'none' }}>
            Drop files to preview &amp; send
          </div>
        )}

        {(active || (isWide && !listOpen) || (!showList && !isWide)) && (
        <div className="tf-chat-head">
          {isWide && !listOpen && (
            <button type="button" className="tf-chat-tool" aria-label="Show conversation list" title="Show conversation list" onClick={() => setOpen(true)}>
              <PanelLeftOpen size={16} />
            </button>
          )}
          <button type="button" className="tf-chat-tool" aria-label="Back to chats" onClick={closeMobileThread} style={{ display: showList || isWide ? 'none' : undefined }}>
            <ArrowLeft size={18} />
          </button>
          {active && <Avatar name={titleOf(active)} person={memberById[peerIdOf(active)] || peerIdOf(active)} size={38} group={active.type === 'group'} team={active.type === 'team'} />}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="tf-chat-head-title">{active ? titleOf(active) : ''}</div>
            <div className="tf-chat-head-sub">
              {active?.type === 'direct' && <><Lock size={11} aria-hidden="true" /> Private · only you two can see this</>}
              {active?.type === 'group' && 'Everyone in your workspace'}
              {active?.type === 'team' && membersLabel(active.chat_participants?.length || 0)}
            </div>
          </div>
          {active?.type === 'team' && (
            <button type="button" className="tf-chat-tool" aria-label="Group info" title="Group info" onClick={() => { setRenameVal(active.name || ''); setShowInfo(true); }}>
              <Info size={17} />
            </button>
          )}
        </div>
        )}

        <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <div
          ref={listRef}
          className="tf-chat-messages"
          role="log"
          aria-label={active ? `Messages in ${titleOf(active)}` : 'Messages'}
          onScroll={(e) => {
            const t = e.currentTarget;
            const fromBottom = t.scrollHeight - t.scrollTop - t.clientHeight;
            stickRef.current = fromBottom < 120;
            const far = fromBottom > 400;
            if (far !== showJump) setShowJump(far);
          }}
          style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', padding: '16px', display: 'flex', flexDirection: 'column', gap: 6 }}
        >
          {(loading || loadedId !== activeId) && messages.length === 0 && <div className="spinner" style={{ width: 20, height: 20, margin: 'auto' }} />}
          {!active && !loading && (
            <div className="tf-chat-empty">
              <span className="tf-chat-empty-icon"><MessageSquarePlus size={22} /></span>
              <strong>Pick a conversation</strong>
              <span>Choose a chat on the left, or search for someone to message.</span>
            </div>
          )}
          {active && !loading && loadedId === activeId && messages.length === 0 && (
            <div className="tf-chat-empty">
              <span className="tf-chat-empty-icon"><Send size={20} /></span>
              <strong>No messages yet</strong>
              <span>{active.type === 'direct' ? `Say hello to ${titleOf(active)} 👋` : 'Start the conversation 👋'}</span>
            </div>
          )}
          {messages.reduce((days, m, i) => {
            const prev = messages[i - 1];
            const next = messages[i + 1];
            const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
            // Each day is its own group, so only that day's divider sticks while you scroll through it.
            if (newDay) days.push({ key: m.id, label: dayLabel(m.created_at), items: [] });
            const items = days[days.length - 1].items;
            if (m.kind === 'system') {
              items.push(
                <div key={m.id} className="tf-chat-system">
                  <b>{m.sender_id === meId ? 'You' : nameOf(m.sender_id)}</b> {m.body}
                </div>,
              );
              return days;
            }
            const mine = m.sender_id === meId;
            const runStart = newDay || !sameRun(prev, m);
            const runEnd = !sameRun(m, next) || (next && new Date(next.created_at).toDateString() !== new Date(m.created_at).toDateString());
            const quoted = m.reply_to_id ? messageById[m.reply_to_id] : null;
            items.push(
              <React.Fragment key={m.id}>
                <MessageRow
                  msg={m}
                  mine={mine}
                  showName={!mine && active?.type !== 'direct' && runStart}
                  senderName={nameOf(m.sender_id)}
                  senderTone={personTone(memberById[m.sender_id] || m.sender_id)}
                  quoted={quoted}
                  quotedName={quoted ? (quoted.sender_id === meId ? 'You' : nameOf(quoted.sender_id)) : ''}
                  highlighted={highlightId === m.id}
                  onReply={startReply}
                  onEdit={startEdit}
                  onDelete={removeMessage}
                  onJumpTo={jumpTo}
                  seenBy={seenByMessage[m.id] || null}
                  direct={active?.type === 'direct'}
                  runStart={runStart}
                  runEnd={runEnd || !!seenByMessage[m.id]}
                />
              </React.Fragment>,
            );
            return days;
          }, []).map((d) => (
            <section key={`day-${d.key}`} className="tf-chat-daygroup" aria-label={d.label}>
              <div className="tf-chat-day" role="separator"><span>{d.label}</span></div>
              {d.items}
            </section>
          ))}
          <div ref={bottomRef} />
        </div>
        {showJump && (
          <button
            type="button"
            className="tf-chat-jump"
            aria-label="Jump to the latest message"
            title="Jump to the latest message"
            onClick={() => {
              const el = listRef.current;
              stickRef.current = true;
              setShowJump(false);
              if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
            }}
          >
            <ArrowDown size={18} />
          </button>
        )}
        </div>

        {error && <div style={{ padding: '6px 16px', fontSize: 13, color: 'var(--status-danger)' }}>{error}</div>}

        {/* Reply / edit banner */}
        {(replyTo || editingId) && (
          <div style={{ padding: '8px 14px', borderTop: '1px solid var(--tf-border)', background: 'var(--tf-pearl)', display: 'flex', alignItems: 'center', gap: 10 }}>
            {editingId ? <Pencil size={15} color="var(--color-primary)" /> : <Reply size={15} color="var(--color-primary)" />}
            <div style={{ minWidth: 0, flex: 1, borderLeft: '3px solid var(--color-primary)', paddingLeft: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-primary)' }}>
                {editingId ? 'Editing message' : `Replying to ${replyTo.sender_id === meId ? 'yourself' : nameOf(replyTo.sender_id)}`}
              </div>
              {replyTo && (
                <div style={{ fontSize: 13, color: 'var(--tf-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {replyTo.body || attachmentLabel(replyTo)}
                </div>
              )}
            </div>
            <button type="button" aria-label="Cancel" onClick={() => (editingId ? cancelEdit() : setReplyTo(null))} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--tf-muted)' }}><X size={16} /></button>
          </div>
        )}

        {/* Attachment preview — nothing is sent until the user confirms. */}
        {pending.length > 0 && (
          <div style={{ padding: 12, borderTop: '1px solid var(--tf-border)', background: 'var(--tf-pearl)' }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tf-muted)', marginBottom: 8 }}>
              Ready to send {pending.length} {pending.length === 1 ? 'attachment' : 'attachments'} — add a caption below, then press Send (tip: you can also paste with Ctrl+V)
            </div>
            <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4 }}>
              {pending.map((p) => {
                const type = p.file.type || '';
                return (
                  <div key={p.id} style={{ position: 'relative', flexShrink: 0, minWidth: 120, maxWidth: 240, padding: 8, borderRadius: 12, border: '1px solid var(--tf-border)', background: 'var(--tf-panel)' }}>
                    <button type="button" aria-label={`Remove ${p.name}`} onClick={() => removePending(p.id)} style={{ position: 'absolute', top: 4, right: 4, zIndex: 2, width: 22, height: 22, borderRadius: '50%', border: 'none', cursor: 'pointer', background: 'rgba(10,21,48,0.65)', color: '#fff', display: 'grid', placeItems: 'center' }}>
                      <X size={13} />
                    </button>
                    {type.startsWith('image/') && <img src={p.url} alt={p.name} style={{ display: 'block', maxHeight: 150, maxWidth: 224, borderRadius: 8 }} />}
                    {type.startsWith('video/') && <video src={p.url} controls style={{ display: 'block', maxHeight: 150, maxWidth: 224, borderRadius: 8 }} />}
                    {type.startsWith('audio/') && (
                      <div style={{ paddingTop: 14 }}>
                        <audio src={p.url} controls style={{ maxWidth: 220 }} />
                      </div>
                    )}
                    {!/^(image|video|audio)\//.test(type) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingRight: 18 }}>
                        <FileText size={28} color="var(--color-primary)" />
                      </div>
                    )}
                    <div style={{ marginTop: 6, fontSize: 12, color: 'var(--tf-text)', overflowWrap: 'anywhere' }}>{p.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--tf-muted)' }}>{formatSize(p.file.size)}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <form onSubmit={send} className="tf-chat-composer" style={{ position: 'relative' }}>
          {slashMatches.length > 0 && (
            <div className="tf-chat-popover" style={{ position: 'absolute', left: 12, right: 12, bottom: '100%', padding: 6, zIndex: 5 }}>
              <div style={{ fontSize: 11, color: 'var(--tf-muted)', padding: '4px 8px' }}>Start a private chat with…</div>
              {slashMatches.map((u) => (
                <button key={u.id} type="button" className={rowClass(false)} onClick={() => openDm(u.id)}>
                  <Avatar name={u.full_name || u.email} person={u} size={28} />
                  <span className="tf-chat-row-name">{u.full_name || u.email}</span>
                </button>
              ))}
            </div>
          )}
          <input ref={fileRef} type="file" multiple onChange={(e) => { stageFiles(Array.from(e.target.files || [])); e.target.value = ''; }} style={{ display: 'none' }} />
          {recording ? (
            <div className="tf-chat-composer-box is-recording" role="status">
              <span className="tf-chat-rec-dot" aria-hidden="true" />
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>Recording… {Math.floor(recSeconds / 60)}:{String(recSeconds % 60).padStart(2, '0')}</span>
              <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={() => stopRecording(true)}>Cancel</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => stopRecording(false)}><Square size={13} /> Done</button>
            </div>
          ) : (
            <div className="tf-chat-composer-box">
              <button type="button" className="tf-chat-tool" aria-label="Attach file" title="Attach a file (or paste / drop one)" disabled={composerDisabled || sending || !!editingId} onClick={() => fileRef.current?.click()}>
                <Paperclip size={17} />
              </button>
              <button type="button" className="tf-chat-tool" aria-label="Record voice message" title="Record a voice message" disabled={composerDisabled || sending || !!editingId} onClick={startRecording}>
                <Mic size={17} />
              </button>
              <textarea
                ref={inputRef}
                rows={1}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    if (editingId) cancelEdit();
                    else if (replyTo) setReplyTo(null);
                    return;
                  }
                  // Enter sends and Shift+Enter starts a new line, like WhatsApp Web. On a phone Enter is a new line (the Send button sends).
                  const touchKeyboard = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(hover: none) and (pointer: coarse)').matches;
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !touchKeyboard) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder={!active ? 'Pick a conversation to start' : pending.length ? 'Add a caption…' : active.type === 'direct' ? `Message ${titleOf(active)}` : roomyComposer ? `Message ${titleOf(active)} · /name for a private chat` : `Message ${titleOf(active)}`}
                aria-label="Message"
                disabled={composerDisabled}
                className="tf-chat-input"
                style={{ flex: 1, width: 'auto', minWidth: 0, resize: 'none', lineHeight: 1.4, maxHeight: 160, overflowY: 'auto', tabSize: 2 }}
              />
              <button
                type="submit"
                className="tf-chat-send"
                disabled={(!text.trim() && !pending.length) || sending || composerDisabled}
                aria-label={editingId ? 'Save edit' : 'Send message'}
                title={editingId ? 'Save (Enter)' : 'Send (Enter)'}
              >
                {sending ? <span className="spinner" style={{ width: 14, height: 14 }} /> : editingId ? <Check size={17} /> : <Send size={16} />}
              </button>
            </div>
          )}
          {!recording && text.length > 0 && (
            <div className="tf-chat-keys" aria-hidden="true"><kbd>Enter</kbd> to send · <kbd>Shift</kbd> + <kbd>Enter</kbd> for a new line</div>
          )}
        </form>
      </div>

      {/* Create group */}
      {showCreate && (
        <Modal title="Create group" onClose={() => setShowCreate(false)}>
          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--tf-muted)', marginBottom: 6 }}>Group name</label>
          <input value={groupName} onChange={(e) => setGroupName(e.target.value)} maxLength={80} placeholder="e.g. Design team" aria-label="Group name" style={{ ...fieldStyle, marginBottom: 14 }} autoFocus />
          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--tf-muted)', marginBottom: 6 }}>
            Members ({groupSel.length} selected) — you are added automatically as admin
          </label>
          <MemberPicker people={others} selected={groupSel} onToggle={(id) => setGroupSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowCreate(false)}>Cancel</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={!groupName.trim() || busy} onClick={createGroup}>
              {busy ? <span className="spinner" style={{ width: 14, height: 14 }} /> : 'Create group'}
            </button>
          </div>
        </Modal>
      )}

      {/* Group info */}
      {showInfo && active?.type === 'team' && (
        <Modal title="Group info" onClose={() => setShowInfo(false)} width={480}>
          {isTeamAdmin ? (
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <input value={renameVal} onChange={(e) => setRenameVal(e.target.value)} maxLength={80} aria-label="Group name" style={fieldStyle} />
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy || !renameVal.trim() || renameVal.trim() === active.name} onClick={renameGroup}>Rename</button>
            </div>
          ) : (
            <div style={{ fontSize: 18, fontWeight: 600, color: 'var(--tf-text)', marginBottom: 16 }}>{active.name}</div>
          )}

          <div style={{ ...sectionLabel, marginBottom: 6 }}>{active.chat_participants.length} members</div>
          <div style={{ border: '1px solid var(--tf-border)', borderRadius: 12, marginBottom: 16 }}>
            {active.chat_participants.map((p) => (
              <div key={p.user_id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderBottom: '1px solid var(--tf-border)' }}>
                <Avatar name={nameOf(p.user_id)} person={memberById[p.user_id] || p.user_id} size={30} />
                <span style={{ flex: 1, minWidth: 0, fontSize: 14, color: 'var(--tf-text)' }}>
                  {nameOf(p.user_id)}{p.user_id === meId && ' (you)'}
                  {p.history_from && <span style={{ display: 'block', fontSize: 11, color: 'var(--tf-muted)' }}>Joined {timeLabel(p.history_from)} · earlier history hidden</span>}
                </span>
                {p.role === 'admin' && <span style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 11, color: 'var(--color-primary)', fontWeight: 600 }}><Crown size={12} /> Admin</span>}
                {isTeamAdmin && p.user_id !== meId && (
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => removeMember(p.user_id)}>Remove</button>
                )}
              </div>
            ))}
          </div>

          {isTeamAdmin && (
            <>
              <div style={{ ...sectionLabel, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}><UserPlus size={13} /> Add members</div>
              {addable.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--tf-muted)', marginBottom: 16 }}>Everyone in your organization is already in this group.</div>
              ) : (
                <>
                  <MemberPicker people={addable} selected={addSel} onToggle={(id) => setAddSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))} />
                  <div style={{ margin: '12px 0', display: 'grid', gap: 8 }}>
                    {[
                      { v: true, t: 'Show previous chat history', d: 'New members can read everything sent before they joined.' },
                      { v: false, t: 'Hide previous chat history', d: 'New members only see messages sent after they join.' },
                    ].map((o) => (
                      <label key={String(o.v)} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 10px', borderRadius: 10, border: `1px solid ${addHistory === o.v ? 'var(--color-primary)' : 'var(--tf-border)'}`, cursor: 'pointer' }}>
                        <input type="radio" name="chat-add-history" checked={addHistory === o.v} onChange={() => setAddHistory(o.v)} style={{ marginTop: 3 }} />
                        <span>
                          <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: 'var(--tf-text)' }}>{o.t}</span>
                          <span style={{ display: 'block', fontSize: 12, color: 'var(--tf-muted)' }}>{o.d}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <button type="button" className="btn btn-primary btn-sm" disabled={!addSel.length || busy} onClick={addMembers}>
                    {busy ? <span className="spinner" style={{ width: 14, height: 14 }} /> : `Add ${addSel.length || ''} ${addSel.length === 1 ? 'member' : 'members'}`}
                  </button>
                </>
              )}
            </>
          )}

          <div style={{ marginTop: 20, borderTop: '1px solid var(--tf-border)', paddingTop: 14 }}>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => removeMember(meId)} style={{ color: 'var(--status-danger)' }}>
              <LogOut size={14} /> Leave group
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
