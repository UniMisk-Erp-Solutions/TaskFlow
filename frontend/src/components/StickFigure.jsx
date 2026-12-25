import React from 'react';

/* Stick-figure avatars: a library of 100 head-and-shoulders designs (10 hairstyles × 10 faces), drawn in currentColor
   on a 32×32 grid. Every account is given one design when it is created (profiles.stick_figure, chosen by the
   database; see supabase/migrations/20261224150000_profile_stick_figures.sql). Where only an id is known, the design
   comes from a hash of the id, the same rule the database starts from, so it nearly always matches.
   By default only the upper body shows, cropped to fill a round avatar; variant="full" adds the legs. */

export const STICK_FIGURE_COUNT = 100;

const VIEW = { bust: { box: '7 2.4 18 18', stroke: 1.3 }, full: { box: '3 2.2 26 26', stroke: 1.6 } };

/** FNV-1a over the seed, kept to 32 bits. Must stay identical to public.stick_figure_hash() in the database. */
function hash(seed) {
  let h = 2166136261;
  for (const ch of String(seed || '')) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const dot = (cx, cy, r = 0.6) => <circle key={`d${cx}`} cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />;
const EYES = [dot(14.4, 9.7), dot(17.6, 9.7)];
const SMILE = <path key="m" d="M14.5 11.7q1.5 1.2 3 0" strokeWidth=".95" />;

// Ten hairstyles (index 0 is none).
const HAIR = [
  null,
  <path key="h" d="M13.6 6.6 13 4.6M16 5.5V3.4M18.4 6.6 19 4.6" />, // spiky
  <path key="h" d="M11.7 8.4c1-2.8 3.4-3.6 5.6-3 1.6.4 2.6 1.4 3 2.8M13.6 6.1c.6 1.2 1.6 1.8 3 1.9" />, // swept fringe
  <circle key="h" cx="16" cy="4.3" r="1.7" />, // bun
  <path key="h" d="M11.6 9.2a4.6 4.6 0 0 1 8.8 0M12 8.6q-.8 4 .3 6M20 8.6q.8 4-.3 6" />, // long
  <path key="h" d="M11.6 8.8a4.5 4.5 0 0 1 8.8 0ZM20.2 8.8H23" fill="currentColor" />, // cap
  <path key="h" d="M12 7.9a1.2 1.2 0 0 1 1.9-1.5 1.3 1.3 0 0 1 2.1-.9 1.3 1.3 0 0 1 2.1.9 1.2 1.2 0 0 1 1.9 1.5" />, // curly
  <path key="h" d="M11.5 9.4a4.6 4.6 0 0 1 9 0M14.4 5.9 13.5 8.9" />, // side part
  <path key="h" d="M15.1 5.6 15.5 2.9h1l.4 2.7Z" fill="currentColor" />, // mohawk
  <g key="h"><circle cx="10.7" cy="9.2" r="1.3" /><circle cx="21.3" cy="9.2" r="1.3" /><path d="M11.9 8.7a4.3 4.3 0 0 1 8.2 0" /></g>, // pigtails
];

// Ten faces: eyes, mouth and one detail each.
const FACES = [
  [...EYES, SMILE], // plain smile
  [<g key="g" strokeWidth=".9"><circle cx="14.3" cy="9.8" r="1.35" /><circle cx="17.7" cy="9.8" r="1.35" /><path d="M15.65 9.8h.7" /></g>, dot(14.3, 9.8, 0.45), dot(17.7, 9.8, 0.45), SMILE], // round glasses
  [<g key="g" strokeWidth=".9"><rect x="12.9" y="8.7" width="2.7" height="2.1" rx=".4" /><rect x="16.4" y="8.7" width="2.7" height="2.1" rx=".4" /><path d="M15.6 9.6h.8" /></g>, <path key="m" d="M14.9 12.1h2.2" strokeWidth=".95" />], // square glasses, straight face
  [<g key="g"><path d="M12.7 9h2.9v1.1q-.2 1.2-1.45 1.2T12.7 10.1ZM16.4 9h2.9v1.1q-.2 1.2-1.45 1.2T16.4 10.1Z" fill="currentColor" stroke="none" /><path d="M15.6 9.3h.8" strokeWidth=".8" /></g>, SMILE], // sunglasses
  [<path key="e" d="M13.6 10q.8-.9 1.6 0M16.8 10q.8-.9 1.6 0" strokeWidth=".9" />, <path key="m" d="M14.4 11.5h3.2q-.2 1.7-1.6 1.7t-1.6-1.7Z" fill="currentColor" strokeWidth=".6" />], // laughing
  [dot(14.4, 9.7), <path key="w" d="M16.9 9.8h1.4" strokeWidth=".9" />, SMILE], // wink
  [...EYES, <path key="m" d="M14.1 12.1q.95-.95 1.9-.1.95-.85 1.9.1" strokeWidth="1" />], // moustache
  [...EYES, <path key="m" d="M15 11.9q1 .6 2 0" strokeWidth=".9" />, <path key="b" d="M11.9 11.2q.5 3.5 4.1 3.8 3.6-.3 4.1-3.8" />], // beard
  [...EYES, SMILE, <path key="t" d="M16 15l-.9 1.4.9 2.8.9-2.8Z" fill="currentColor" />], // tie
  [...EYES, SMILE, <path key="t" d="M14.4 15.1v1.9l1.6-.95Zm3.2 0v1.9l-1.6-.95Z" fill="currentColor" strokeWidth=".6" />], // bow tie
];

const ARMS = [
  'M16 16.5 12.2 20.6M16 16.5l3.8 4.1', // relaxed
  'M16 16.5 12.2 20.6M16 16.5l4-2.3 1.2-3.4', // waving
  'M16 16.5l-3.4 2.1 2 2.4M16 16.5l3.4 2.1-2 2.4', // hands on hips
  'M16 16.5 12 12.6M16 16.5l4-3.9', // cheering
];

const LEGS = ['M16 21.5 12.8 27.5M16 21.5l3.2 6', 'M16 21.5 13 27.5M16 21.5l2.2 3.1.4 3.2'];

const validDesign = (n) => Number.isInteger(n) && n >= 0 && n < STICK_FIGURE_COUNT;

/** The design number for a seed (a user id), 0–99. */
export function stickFigureDesign(seed) {
  return hash(seed) % STICK_FIGURE_COUNT;
}

/** A profile's design: the one it was given when the account was made, or (until then) the one from its id. */
export function designFor(profile) {
  if (validDesign(profile?.stick_figure)) return profile.stick_figure;
  return stickFigureDesign(profile?.id || profile?.email || profile?.full_name);
}

/** The parts of a design: hair and face pick the look (10 × 10 = 100), arms and legs follow from them. */
export function stickFigureParts(seedOrDesign) {
  const design = typeof seedOrDesign === 'number' && validDesign(seedOrDesign) ? seedOrDesign : stickFigureDesign(seedOrDesign);
  return { design, hair: Math.floor(design / 10), face: design % 10, arms: (design * 7) % ARMS.length, legs: design % LEGS.length };
}

export default function StickFigure({ seed, design, className, title, variant = 'bust' }) {
  const p = stickFigureParts(validDesign(design) ? design : seed);
  const view = VIEW[variant] || VIEW.bust;
  return (
    <svg
      className={className}
      viewBox={view.box}
      fill="none"
      stroke="currentColor"
      strokeWidth={view.stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? 'img' : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
      data-design={p.design}
    >
      <circle cx="16" cy="10" r="4.5" />
      {HAIR[p.hair]}
      {FACES[p.face]}
      <path d="M16 14.5v7" />
      <path d={ARMS[p.arms]} />
      {variant === 'full' && <path d={LEGS[p.legs]} />}
    </svg>
  );
}
