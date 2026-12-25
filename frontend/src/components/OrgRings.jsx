import React, { useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';

// The organisation as concentric circles: admins on the inner ring, managers in the middle, employees outside.
// Positions are percentages of a square stage, so the picture scales with its container.
const RINGS = [
  { role: 'admin', label: 'Admins', note: 'Full access to the workspace', radius: 21, tone: 'lime' },
  { role: 'manager', label: 'Managers', note: 'Run their teams’ work', radius: 33, tone: 'lavender' },
  { role: 'employee', label: 'Employees', note: 'Work on assigned tasks', radius: 45, tone: 'sky' },
];
// Admin → Employee workspaces have no managers: two circles, spaced out to fill the picture.
const FLAT_RINGS = [
  { ...RINGS[0], radius: 24 },
  { ...RINGS[2], radius: 43 },
];
const AVATAR_PCT = 9.5; // avatar diameter as a share of the stage width
const GAP_PCT = 1.6;

function initials(user) {
  const name = (user.full_name || user.email || '?').trim();
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function roleOf(user, flat = false) {
  if (user.role === 'admin') return 'admin';
  return user.role === 'manager' && !flat ? 'manager' : 'employee';
}

/** How many avatars fit around a ring of this radius without overlapping. */
function capacity(radius) {
  return Math.max(1, Math.floor((2 * Math.PI * radius) / (AVATAR_PCT + GAP_PCT)));
}

/** Which ring a point (in stage percent, measured from the centre) falls into. Outside the picture: none. */
function ringAt(dist, rings = RINGS) {
  if (dist > 52) return null;
  for (let i = 0; i < rings.length - 1; i += 1) {
    if (dist < (rings[i].radius + rings[i + 1].radius) / 2) return rings[i];
  }
  return rings[rings.length - 1];
}

const DRAG_THRESHOLD = 5; // px of movement before a press becomes a drag rather than a click

export default function OrgRings({ users = [], orgName = '', flat = false, onSelect, onAdd, onMove, lockedId }) {
  const rings = flat ? FLAT_RINGS : RINGS;
  const stageRef = useRef(null);
  const pressRef = useRef(null); // { user, x, y, dragging }
  const [drag, setDrag] = useState(null); // { id, left, top, target }

  function stagePoint(e) {
    const r = stageRef.current.getBoundingClientRect();
    const left = ((e.clientX - r.left) / r.width) * 100;
    const top = ((e.clientY - r.top) / r.height) * 100;
    return { left, top, dist: Math.hypot(left - 50, top - 50) };
  }

  function onPointerDown(e, user) {
    if (e.button !== 0) return;
    pressRef.current = { user, x: e.clientX, y: e.clientY, dragging: false };
    if (onMove && user.id !== lockedId) e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e) {
    const press = pressRef.current;
    if (!press || !onMove || press.user.id === lockedId) return;
    if (!press.dragging && Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_THRESHOLD) return;
    press.dragging = true;
    const pt = stagePoint(e);
    setDrag({ id: press.user.id, left: pt.left, top: pt.top, target: ringAt(pt.dist, rings)?.role || null });
  }

  function onPointerUp(e) {
    const press = pressRef.current;
    pressRef.current = null;
    if (!press) return;
    if (!press.dragging) {
      onSelect?.(press.user);
      return;
    }
    const target = ringAt(stagePoint(e).dist, rings);
    setDrag(null);
    if (target && target.role !== roleOf(press.user, flat)) onMove(press.user, target.role);
  }

  function onPointerCancel() {
    pressRef.current = null;
    setDrag(null);
  }

  const groups = useMemo(() => {
    const byRole = { admin: [], manager: [], employee: [] };
    users.forEach((u) => byRole[roleOf(u, flat)].push(u));
    Object.values(byRole).forEach((list) => list.sort((a, b) => (a.full_name || a.email || '').localeCompare(b.full_name || b.email || '')));
    return byRole;
  }, [users, flat]);

  const total = users.length;
  const centerLabel = (orgName || 'Your team').trim();

  return (
    <section className="tf-org" aria-label="People in your organisation">
      <div ref={stageRef} className={`tf-org-stage${drag ? ' is-dragging' : ''}`} role="img" aria-label={`${total} people: ${rings.map((r) => `${groups[r.role].length} ${r.label.toLowerCase()}`).join(', ')}`}>
        {[...rings].reverse().map((ring) => (
          <span
            key={ring.role}
            className={`tf-org-disc tone-${ring.tone}${groups[ring.role].length ? '' : ' is-empty'}${drag?.target === ring.role ? ' is-target' : ''}`}
            style={{ width: `${ring.radius * 2 + 9}%`, height: `${ring.radius * 2 + 9}%` }}
            aria-hidden="true"
          />
        ))}
        {rings.map((ring) => (
          <span key={`line-${ring.role}`} className="tf-org-ring" style={{ width: `${ring.radius * 2}%`, height: `${ring.radius * 2}%` }} aria-hidden="true" />
        ))}

        <div className="tf-org-center">
          <span className="tf-org-center-mark">{centerLabel.charAt(0).toUpperCase()}</span>
          <span className="tf-org-center-count">{total}</span>
          <span className="tf-org-center-label">{total === 1 ? 'person' : 'people'}</span>
        </div>

        {rings.map((ring, ringIndex) => {
          const people = groups[ring.role];
          const fit = capacity(ring.radius);
          const overflow = people.length > fit ? people.length - (fit - 1) : 0;
          const shown = overflow ? people.slice(0, fit - 1) : people;
          const slots = shown.length + (overflow ? 1 : 0);
          // Each ring starts at a different angle so the avatars don't line up into spokes.
          const start = -90 + ringIndex * 17;
          const place = (i) => {
            const angle = ((start + (360 / Math.max(slots, 1)) * i) * Math.PI) / 180;
            return { left: `${50 + ring.radius * Math.cos(angle)}%`, top: `${50 + ring.radius * Math.sin(angle)}%` };
          };
          return (
            <React.Fragment key={`people-${ring.role}`}>
              {shown.map((u, i) => (
                <button
                  key={u.id}
                  type="button"
                  className={`tf-org-person tone-${ring.tone}${drag?.id === u.id ? ' is-dragging' : ''}${onMove && u.id !== lockedId ? ' is-draggable' : ''}`}
                  style={{ ...(drag?.id === u.id ? { left: `${drag.left}%`, top: `${drag.top}%` } : place(i)), width: `${AVATAR_PCT}%` }}
                  onPointerDown={(e) => onPointerDown(e, u)}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerCancel}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect?.(u); } }}
                  aria-label={`${u.full_name || u.email}, ${ring.label.slice(0, -1).toLowerCase()}. Edit`}
                >
                  <span className="tf-org-person-initials">{initials(u)}</span>
                  <span className="tf-org-person-name" role="tooltip">{u.full_name || u.email}</span>
                </button>
              ))}
              {overflow > 0 && (
                <span className={`tf-org-person is-more tone-${ring.tone}`} style={{ ...place(shown.length), width: `${AVATAR_PCT}%` }} title={`${overflow} more ${ring.label.toLowerCase()} in the list below`}>
                  <span className="tf-org-person-initials">+{overflow}</span>
                </span>
              )}
            </React.Fragment>
          );
        })}
      </div>

      <div className="tf-org-side">
        <div className="tf-org-eyebrow">Your organisation</div>
        <h2 className="tf-org-title">{centerLabel}</h2>
        <p className="tf-org-sub">Everyone in the workspace, by role. Click a person to edit them{onMove ? ', or drag them to another circle to change their role' : ''}.</p>
        <ul className="tf-org-legend">
          {rings.map((ring) => (
            <li key={ring.role} className={`tone-${ring.tone}`}>
              <span className="tf-org-legend-dot" aria-hidden="true" />
              <span className="tf-org-legend-text">
                <strong>{ring.label}</strong>
                <small>{ring.note}</small>
              </span>
              <span className="tf-org-legend-count">{groups[ring.role].length}</span>
            </li>
          ))}
        </ul>
        {onAdd && (
          <button type="button" className="btn btn-primary btn-sm tf-org-add" onClick={onAdd}>
            <Plus size={13} /> Add user
          </button>
        )}
      </div>
    </section>
  );
}
