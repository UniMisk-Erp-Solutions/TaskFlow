import React, { useMemo, useState } from 'react';
import { ArrowLeft, Check, Copy, Eye, EyeOff, Shuffle, UserPlus, UsersRound, X } from 'lucide-react';

/* Manager "Add User" page.
   Teams that share nobody are separate bubbles with their members inside; a bubble grows when you point at it (or tap it).
   Only teams that really share people are drawn overlapping, Venn-style, with the shared people in the overlap. */

const TONES = ['lime', 'lavender', 'sky', 'yellow', 'mint']; // never red or pink
const W = 160; // overlap-cluster units: the cluster box is 16:10, so x runs 0–160 and y 0–100
const H = 100;
const FACE = 9; // avatar diameter inside a cluster, in cluster units
const MAX_CLUSTER = 6;

const nameOf = (p) => p.full_name || p.email || 'Someone';
export const initialsOf = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
const byName = (a, b) => nameOf(a).localeCompare(nameOf(b));
const pctX = (x) => `${(x / W) * 100}%`;
const pctY = (y) => `${(y / H) * 100}%`;

/** Groups of teams joined by shared members (union–find). Each group keeps the teams' original order. */
function teamGroups(teams) {
  const parent = teams.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const firstTeam = new Map();
  teams.forEach((t, i) => t.members.forEach((m) => {
    if (firstTeam.has(m.id)) parent[find(i)] = find(firstTeam.get(m.id));
    else firstTeam.set(m.id, i);
  }));
  const groups = new Map();
  teams.forEach((_, i) => {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(i);
  });
  return [...groups.values()];
}

const shares = (a, b) => { const ids = new Set(a.members.map((m) => m.id)); return b.members.some((m) => ids.has(m.id)); };

/** Concentric rings around a point: one face in the middle, then rings that hold as many faces as fit. */
function ringSlots(count, maxRadius, step, face) {
  const slots = [{ x: 0, y: 0, ring: 0 }];
  for (let k = 1; slots.length < count; k += 1) {
    const radius = k * step;
    if (radius > maxRadius + 0.01) break;
    const fit = Math.max(1, Math.floor((2 * Math.PI * radius) / (face * 1.08)));
    const offset = k % 2 ? 0 : Math.PI / fit;
    for (let i = 0; i < fit; i += 1) {
      const a = -Math.PI / 2 + offset + (2 * Math.PI * i) / fit;
      slots.push({ x: radius * Math.cos(a), y: radius * Math.sin(a), ring: k });
    }
  }
  return slots;
}

/** Circles for teams that share people: overlapping only where they really share (a line when 3 teams form a chain). */
function clusterCircles(teams) {
  const n = teams.length;
  const R = [0, 40, 34, 30, 27, 24, 22][Math.min(n, MAX_CLUSTER)];
  let raw;
  if (n === 2) raw = [{ x: -R * 0.62, y: 0 }, { x: R * 0.62, y: 0 }];
  else if (n === 3 && !(shares(teams[0], teams[1]) && shares(teams[1], teams[2]) && shares(teams[0], teams[2]))) {
    // A chain: put the team that links the other two in the middle, so the ends don't touch.
    const mid = [0, 1, 2].find((i) => [0, 1, 2].filter((j) => j !== i).every((j) => shares(teams[i], teams[j])));
    const order = [[0, 1, 2].find((i) => i !== mid), mid, [0, 1, 2].reverse().find((i) => i !== mid)];
    raw = [];
    order.forEach((ti, pos) => { raw[ti] = { x: (pos - 1) * R * 1.24, y: 0 }; });
  } else {
    const d = (1.3 * R) / (2 * Math.sin(Math.PI / n));
    raw = teams.map((_, i) => {
      const a = (-90 + (360 / n) * i) * (Math.PI / 180);
      return { x: d * Math.cos(a) * 1.25, y: d * Math.sin(a) };
    });
  }
  const minX = Math.min(...raw.map((c) => c.x)) - R; const maxX = Math.max(...raw.map((c) => c.x)) + R;
  const minY = Math.min(...raw.map((c) => c.y)) - R; const maxY = Math.max(...raw.map((c) => c.y)) + R;
  const s = Math.min((W - 6) / (maxX - minX), (H - 6) / (maxY - minY));
  const ox = W / 2 - ((minX + maxX) / 2) * s; const oy = H / 2 - ((minY + maxY) / 2) * s;
  const cx = raw.reduce((t, c) => t + c.x, 0) / n; const cy = raw.reduce((t, c) => t + c.y, 0) / n;
  return raw.map((c) => {
    const ux = c.x - cx; const uy = c.y - cy; const len = Math.hypot(ux, uy) || 1;
    return { x: ox + c.x * s, y: oy + c.y * s, r: R * s, ux: ux / len, uy: uy / len };
  });
}

function layoutCluster(teams) {
  const circles = clusterCircles(teams);
  const membership = new Map();
  teams.forEach((t, i) => t.members.forEach((m) => {
    const e = membership.get(m.id) || { person: m, teams: [] };
    e.teams.push(i);
    membership.set(m.id, e);
  }));
  const groups = new Map();
  membership.forEach((e) => { const k = e.teams.join(','); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e.person); });
  const faces = []; const more = [];
  groups.forEach((people, key) => {
    const idx = key.split(',').map(Number);
    people.sort(byName);
    let ax; let ay; let maxR; let step;
    if (idx.length === 1) {
      const c = circles[idx[0]];
      ax = c.x + c.ux * c.r * 0.4; ay = c.y + c.uy * c.r * 0.4;
      maxR = c.r * 0.42; step = FACE * 1.12;
    } else {
      ax = idx.reduce((t, i) => t + circles[i].x, 0) / idx.length;
      ay = idx.reduce((t, i) => t + circles[i].y, 0) / idx.length;
      maxR = FACE; step = FACE;
    }
    const slots = ringSlots(people.length, maxR, step, FACE);
    const overflow = people.length > slots.length ? people.length - slots.length + 1 : 0;
    const placed = overflow ? people.slice(0, slots.length - 1) : people;
    placed.forEach((p, i) => faces.push({ person: p, x: ax + slots[i].x, y: ay + slots[i].y, teams: idx }));
    if (overflow) { const s = slots[slots.length - 1]; more.push({ key, n: overflow, x: ax + s.x, y: ay + s.y }); }
  });
  const labels = circles.map((c, i) => {
    const lx = c.ux; const ly = c.uy - 1.4; const len = Math.hypot(lx, ly) || 1;
    return { x: c.x + (lx / len) * c.r * 0.82, y: Math.max(5, c.y + (ly / len) * c.r * 0.82), i };
  });
  const sharedPeople = [...membership.values()].filter((e) => e.teams.length > 1).map((e) => e.person);
  return { circles, faces, more, labels, sharedPeople };
}

function Face({ person, tone, shared }) {
  return (
    <span className={`tf-venn-face tone-${tone}${shared ? ' is-shared' : ''}`} tabIndex={0} aria-label={nameOf(person)}>
      {initialsOf(nameOf(person))}
      <span className="tf-venn-tip" role="tooltip">{nameOf(person)}{shared ? ' · in more than one team' : ''}</span>
    </span>
  );
}

/** One team on its own: a circle with its members on concentric rings. Grows on hover, focus or tap. */
function TeamBubble({ team, tone, open, onOpen }) {
  const members = [...team.members].sort(byName);
  const n = members.length;
  const face = n <= 1 ? 40 : n <= 7 ? 28 : n <= 19 ? 18 : 13; // % of the bubble
  const slots = n ? ringSlots(n, 50 - face / 2 - 3, face * 1.06, face) : [];
  const overflow = n > slots.length ? n - slots.length + 1 : 0;
  const shown = overflow ? members.slice(0, slots.length - 1) : members;
  const rings = Math.max(0, ...slots.slice(0, n).map((s) => s.ring));
  const size = Math.round(Math.min(220, Math.max(128, 104 + 18 * Math.sqrt(n))));
  return (
    <div
      className={`tf-bub tone-${tone}${open ? ' is-open' : ''}${n ? '' : ' is-empty'}`}
      style={{ '--d': `${size}px` }}
      tabIndex={0}
      role="group"
      aria-label={`${team.name}, ${n} member${n === 1 ? '' : 's'}`}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
    >
      <div className="tf-bub-circle">
        {Array.from({ length: rings }, (_, k) => <span key={k} className="tf-bub-ring" style={{ width: `${(k + 1) * face * 1.06 * 2}%`, height: `${(k + 1) * face * 1.06 * 2}%` }} aria-hidden="true" />)}
        {shown.map((p, i) => (
          <span key={p.id} className="tf-bub-slot" style={{ left: `${50 + slots[i].x}%`, top: `${50 + slots[i].y}%`, width: `${face}%` }}>
            <Face person={p} tone={tone} />
          </span>
        ))}
        {overflow > 0 && (
          <span className="tf-bub-slot" style={{ left: `${50 + slots[slots.length - 1].x}%`, top: `${50 + slots[slots.length - 1].y}%`, width: `${face}%` }}>
            <span className="tf-venn-face is-more">+{overflow}</span>
          </span>
        )}
        {!n && <span className="tf-bub-none">No one yet</span>}
      </div>
      <div className="tf-bub-label"><strong>{team.name}</strong><b>{n}</b></div>
    </div>
  );
}

/** Teams that share people, drawn overlapping. The whole group grows on hover, focus or tap. */
function TeamCluster({ teams, tones, open, onOpen, focusTeam }) {
  const v = useMemo(() => layoutCluster(teams), [teams]);
  const width = teams.length === 2 ? 380 : 460;
  return (
    <div
      className={`tf-bub-cluster${open ? ' is-open' : ''}`}
      style={{ '--w': `${width}px` }}
      tabIndex={0}
      role="group"
      aria-label={`${teams.map((t) => t.name).join(' and ')}, sharing ${v.sharedPeople.length} ${v.sharedPeople.length === 1 ? 'person' : 'people'}`}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}
    >
      <div className="tf-bub-cluster-stage">
        {v.circles.map((c, i) => (
          <span key={teams[i].id} className={`tf-venn-circle tone-${tones[i]}${focusTeam === teams[i].id ? ' is-focus' : ''}`} style={{ left: pctX(c.x), top: pctY(c.y), width: pctX(c.r * 2), height: pctY(c.r * 2) }} aria-hidden="true" />
        ))}
        {v.faces.map((f) => (
          <span key={f.person.id} className="tf-venn-slot" style={{ left: pctX(f.x), top: pctY(f.y), width: pctX(FACE) }}>
            <Face person={f.person} tone={tones[f.teams[0]]} shared={f.teams.length > 1} />
          </span>
        ))}
        {v.more.map((m) => (
          <span key={`more-${m.key}`} className="tf-venn-slot" style={{ left: pctX(m.x), top: pctY(m.y), width: pctX(FACE) }}>
            <span className="tf-venn-face is-more">+{m.n}</span>
          </span>
        ))}
        {v.labels.map((l) => (
          <span key={`label-${teams[l.i].id}`} className={`tf-venn-label tone-${tones[l.i]}`} style={{ left: pctX(l.x), top: pctY(l.y) }}>
            {teams[l.i].name} <b>{teams[l.i].members.length}</b>
          </span>
        ))}
      </div>
      <div className="tf-bub-label is-cluster">
        <strong>{v.sharedPeople.length} shared</strong>
        <span>{v.sharedPeople.map(nameOf).slice(0, 3).join(', ')}{v.sharedPeople.length > 3 ? ` +${v.sharedPeople.length - 3}` : ''}</span>
      </div>
    </div>
  );
}

export function TeamVenn({ teams, people = [] }) {
  const [openKey, setOpenKey] = useState(null); // tapped bubble / cluster (touch screens have no hover)
  const [focusTeam, setFocusTeam] = useState(null); // team under the pointer in the side list
  const groups = useMemo(() => teamGroups(teams), [teams]);
  const inTeam = new Set(teams.flatMap((t) => t.members.map((m) => m.id)));
  const loose = people.filter((p) => !inTeam.has(p.id));
  const total = new Set([...inTeam, ...people.map((p) => p.id)]).size;
  const sharedCount = useMemo(() => {
    const seen = new Map();
    teams.forEach((t) => t.members.forEach((m) => seen.set(m.id, (seen.get(m.id) || 0) + 1)));
    return [...seen.values()].filter((n) => n > 1).length;
  }, [teams]);

  if (!teams.length) {
    return (
      <div className="tf-venn-empty">
        <span className="tf-venn-empty-rings" aria-hidden="true"><i /><i /><i /></span>
        <strong>No teams yet</strong>
        <span>Make a team under “Teams”, then add people with the Add user button above. Each team shows up here as a circle.</span>
      </div>
    );
  }

  const keyOf = (idx) => idx.map((i) => teams[i].id).join('+');
  const openFor = (idx) => (focusTeam ? idx.some((i) => teams[i].id === focusTeam) : openKey === keyOf(idx));
  const toggle = (idx) => setOpenKey((k) => (k === keyOf(idx) ? null : keyOf(idx)));

  return (
    <div className="tf-venn-wrap">
      <section className="tf-venn-card" aria-label="Your teams">
        <div className="tf-venn-head">
          <div>
            <strong>Your teams</strong>
            <span>{total} {total === 1 ? 'person' : 'people'} · {teams.length} {teams.length === 1 ? 'team' : 'teams'} · {sharedCount ? `${sharedCount} in more than one team` : 'no one is in two teams'}</span>
          </div>
          <span className="tf-venn-hint">Point at a team to see who’s in it</span>
        </div>
        <div className={`tf-bubs${openKey || focusTeam ? ' has-open' : ''}`}>
          {groups.map((idx) => (idx.length === 1 ? (
            <TeamBubble key={keyOf(idx)} team={teams[idx[0]]} tone={TONES[idx[0] % TONES.length]} open={openFor(idx)} onOpen={() => toggle(idx)} />
          ) : (
            <TeamCluster key={keyOf(idx)} teams={idx.slice(0, MAX_CLUSTER).map((i) => teams[i])} tones={idx.slice(0, MAX_CLUSTER).map((i) => TONES[i % TONES.length])} open={openFor(idx)} onOpen={() => toggle(idx)} focusTeam={focusTeam} />
          )))}
        </div>
      </section>

      <aside className="tf-venn-side">
        <ul className="tf-venn-legend">
          {teams.map((t, i) => (
            <li key={t.id} className={`tone-${TONES[i % TONES.length]}${focusTeam === t.id ? ' is-focus' : ''}`} onPointerEnter={() => setFocusTeam(t.id)} onPointerLeave={() => setFocusTeam(null)}>
              <span className="tf-venn-dot" aria-hidden="true"><UsersRound size={14} /></span>
              <span className="tf-venn-legend-text"><strong>{t.name}</strong><small>{t.members.length} member{t.members.length === 1 ? '' : 's'}</small></span>
              <span className="tf-venn-stack">
                {t.members.slice(0, 3).map((m) => <span key={m.id} className={`tf-venn-mini tone-${TONES[i % TONES.length]}`} title={nameOf(m)}>{initialsOf(nameOf(m))}</span>)}
                {t.members.length > 3 && <span className="tf-venn-mini is-more">+{t.members.length - 3}</span>}
              </span>
            </li>
          ))}
        </ul>
        <div className="tf-venn-key">
          <span><i className="tf-venn-face is-shared is-key" aria-hidden="true" /> In more than one team: circles overlap</span>
          <span><i className="tf-venn-ring-key" aria-hidden="true" /> Separate circles share no one</span>
        </div>
        {loose.length > 0 && (
          <div className="tf-venn-loose">
            <strong>Not in a team yet <b>{loose.length}</b></strong>
            <div>{loose.slice(0, 12).map((p) => <span key={p.id} className="tf-venn-mini" title={nameOf(p)}>{initialsOf(nameOf(p))}</span>)}{loose.length > 12 && <span className="tf-venn-mini is-more">+{loose.length - 12}</span>}</div>
          </div>
        )}
      </aside>
    </div>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function makePassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = new Uint32Array(12);
  (window.crypto || {}).getRandomValues?.(bytes);
  return Array.from(bytes, (b, i) => chars[(b || Math.floor(Math.random() * 1e6) + i) % chars.length]).join('');
}
function strength(pw) {
  if (!pw) return { score: 0, text: '' };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 1;
  return { score, text: pw.length < 6 ? 'Too short' : ['Weak', 'Weak', 'Okay', 'Good', 'Strong'][score] };
}

/** The new-employee form with a live preview of the person and the team they'll join. */
export function NewUserForm({ teams, onBack, onCreate, id, backLabel }) {
  const blank = { fullName: '', email: '', password: '', phone: '', team_id: '' };
  const [form, setForm] = useState(blank);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState({});
  const [done, setDone] = useState(null); // { name, email, password, team }
  const [copied, setCopied] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const team = teams.find((t) => t.id === form.team_id);
  const teamIndex = teams.findIndex((t) => t.id === form.team_id);
  const pw = strength(form.password);
  const emailBad = touched.email && form.email && !EMAIL_RE.test(form.email.trim());

  async function submit(e) {
    e.preventDefault();
    setError('');
    setTouched({ fullName: true, email: true, password: true });
    if (!form.fullName.trim() || !EMAIL_RE.test(form.email.trim()) || form.password.length < 6) {
      setError('Enter a name, a valid email and a password of at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      const res = await onCreate({ ...form, fullName: form.fullName.trim(), email: form.email.trim(), team_id: form.team_id || undefined });
      setDone({ name: res?.full_name || form.fullName.trim(), email: form.email.trim(), password: form.password, team: team?.name || '' });
    } catch (err) {
      setError(err?.response?.data?.error || err?.message || 'Could not add the user.');
    } finally {
      setBusy(false);
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Email: ${done.email}\nPassword: ${done.password}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch { /* clipboard blocked: the details stay on screen */ }
  };

  if (done) {
    return (
      <div className="tf-nu" id={id}>
        <section className="tf-nu-card tf-nu-done" role="status">
          <span className="tf-nu-done-mark"><Check size={26} /></span>
          <h2>{done.name} is ready to sign in</h2>
          <p>{done.team ? `Added to ${done.team}. ` : ''}Share these sign-in details with them. They can change the password later.</p>
          <div className="tf-nu-creds">
            <div><span>Email</span><b>{done.email}</b></div>
            <div><span>Password</span><b>{done.password}</b></div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>{copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy details</>}</button>
          </div>
          <div className="tf-nu-done-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setDone(null); setForm({ ...blank, team_id: form.team_id }); setTouched({}); }}><UserPlus size={14} /> Add another</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => { setDone(null); setForm({ ...blank, team_id: form.team_id }); setTouched({}); onBack?.(); }}>See your teams</button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="tf-nu" id={id}>
      <div className="tf-nu-head">
        <span className="tf-nu-head-mark" aria-hidden="true"><UserPlus size={18} /></span>
        <div><h2>Add a new user</h2><p>They sign in with the email and password you set here, and show up in your teams below.</p></div>
        {onBack && <button type="button" className={`tf-nu-back${backLabel ? ' is-close' : ''}`} onClick={onBack}>{backLabel ? <><X size={15} /> {backLabel}</> : <><ArrowLeft size={15} style={{ transform: 'rotate(90deg)' }} /> Back to teams</>}</button>}
      </div>
      <div className="tf-nu-grid">
        <form className="tf-nu-card" onSubmit={submit} noValidate>
          <div className="tf-nu-section">
            <span className="tf-nu-step">1</span>
            <div>
              <strong>Who are they?</strong>
              <div className="tf-nu-fields">
                <label className="tf-nu-field">
                  <span>Full name</span>
                  <input id={id ? `${id}-name` : undefined} className="input" value={form.fullName} onChange={(e) => set('fullName', e.target.value)} onBlur={() => setTouched((t) => ({ ...t, fullName: true }))} placeholder="Jane Doe" autoComplete="off" aria-invalid={touched.fullName && !form.fullName.trim()} />
                </label>
                <label className="tf-nu-field">
                  <span>Work email</span>
                  <input className="input" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} onBlur={() => setTouched((t) => ({ ...t, email: true }))} placeholder="jane@company.com" autoComplete="off" aria-invalid={!!emailBad} />
                  {emailBad && <small className="is-bad">That email doesn’t look right.</small>}
                </label>
                <label className="tf-nu-field">
                  <span>Mobile number <em>optional</em></span>
                  <input className="input" value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+91 98765 43210" inputMode="tel" />
                </label>
              </div>
            </div>
          </div>

          <div className="tf-nu-section">
            <span className="tf-nu-step">2</span>
            <div>
              <strong>How will they sign in?</strong>
              <div className="tf-nu-field">
                <span>Password</span>
                <div className="tf-nu-pass">
                  <input className="input" type={show ? 'text' : 'password'} value={form.password} onChange={(e) => set('password', e.target.value)} placeholder="At least 6 characters" autoComplete="new-password" aria-label="Password" />
                  <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide' : 'Show'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                  <button type="button" onClick={() => { set('password', makePassword()); setShow(true); }} title="Make a strong password"><Shuffle size={15} /> <span>Generate</span></button>
                </div>
                {form.password && (
                  <span className={`tf-nu-meter is-${pw.score}`}><i /><i /><i /><i /> <small>{pw.text}</small></span>
                )}
              </div>
            </div>
          </div>

          <div className="tf-nu-section">
            <span className="tf-nu-step">3</span>
            <div>
              <strong>Which team? <em>optional</em></strong>
              <div className="tf-nu-teams" role="radiogroup" aria-label="Add to team">
                <button type="button" role="radio" aria-checked={!form.team_id} className={`tf-nu-team${!form.team_id ? ' is-on' : ''}`} onClick={() => set('team_id', '')}>
                  <span className="tf-nu-team-dot is-none" aria-hidden="true" /> No team yet
                </button>
                {teams.map((t, i) => (
                  <button key={t.id} type="button" role="radio" aria-checked={form.team_id === t.id} className={`tf-nu-team tone-${TONES[i % TONES.length]}${form.team_id === t.id ? ' is-on' : ''}`} onClick={() => set('team_id', t.id)}>
                    <span className="tf-nu-team-dot" aria-hidden="true" /> {t.name} <small>{t.members.length}</small>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {error && <div role="alert" className="form-error">{error}</div>}
          <div className="tf-nu-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setForm(blank); setTouched({}); setError(''); }}>Clear</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? <span className="spinner" /> : <><UserPlus size={14} /> Add user</>}</button>
          </div>
        </form>

        <aside className="tf-nu-card tf-nu-preview" aria-label="Preview">
          <span className="tf-nu-eyebrow">Preview</span>
          <div className={`tf-nu-orbit${team ? ` tone-${TONES[teamIndex % TONES.length]}` : ''}`} aria-hidden="true">
            <i /><i />
            <span className="tf-nu-avatar">{form.fullName.trim() ? initialsOf(form.fullName) : <UserPlus size={26} />}</span>
          </div>
          <strong className="tf-nu-name">{form.fullName.trim() || 'New teammate'}</strong>
          <span className="tf-nu-mail">{form.email.trim() || 'their@email.com'}</span>
          <span className={`tf-nu-joins${team ? ` tone-${TONES[teamIndex % TONES.length]}` : ''}`}>
            {team ? <>Joins <b>{team.name}</b> · {team.members.length + 1} people</> : 'Not in a team yet'}
          </span>
          <p>They’ll sign in with this email and password. You can add them to more teams later with “Edit team”.</p>
        </aside>
      </div>
    </div>
  );
}
