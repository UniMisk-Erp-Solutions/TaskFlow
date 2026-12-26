// Colours for the habit tracker. Each habit has one hue; how much was done that day decides the shade, so a month of
// logging turns into a palette of tints. Mood habits use their own five-step scale, shown as emoji.

export const HABIT_COLORS = {
  terracotta: '#c4532d',
  ocean: '#2f6fb0',
  sage: '#5e8c5a',
  mustard: '#cf961c',
  plum: '#8a4f9e',
  rose: '#cf5a78',
  teal: '#23827e',
  ink: '#4a5060',
};
export const COLOR_NAMES = Object.keys(HABIT_COLORS);

export const MOOD_SCALE = [
  { value: 1, emoji: '😢', label: 'Awful', color: '#5b6c8f' },
  { value: 2, emoji: '😕', label: 'Low', color: '#93a1bf' },
  { value: 3, emoji: '😐', label: 'Okay', color: '#d8c48c' },
  { value: 4, emoji: '🙂', label: 'Good', color: '#eea24e' },
  { value: 5, emoji: '😄', label: 'Great', color: '#df6436' },
];

export function moodOf(value) {
  return MOOD_SCALE.find((m) => m.value === value) || null;
}

export function hueOf(habit) {
  return HABIT_COLORS[habit?.color] || HABIT_COLORS.terracotta;
}

function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Shade step for a day: 0 = nothing logged, 1–4 = a quarter, half, three quarters, goal reached (or beyond). */
export function levelOf(habit, value) {
  if (!value) return 0;
  if (habit.kind === 'check') return 4;
  if (habit.kind === 'mood') return Math.min(4, Math.max(1, value - 1));
  const share = value / Math.max(1, habit.goal || 1);
  if (share >= 1) return 4;
  if (share >= 0.66) return 3;
  if (share >= 0.33) return 2;
  return 1;
}

const ALPHAS = [0, 0.26, 0.48, 0.72, 1];

/** Fill colour for a day cell, or null when nothing was logged (the cell then shows the empty paper colour). */
export function cellColor(habit, value) {
  if (!value) return null;
  if (habit.kind === 'mood') return moodOf(value)?.color || null;
  return rgba(hueOf(habit), ALPHAS[levelOf(habit, value)]);
}

/** The four shades of a habit, lightest first, for legends. */
export function shadesOf(habit) {
  if (habit.kind === 'mood') return MOOD_SCALE.map((m) => m.color);
  return ALPHAS.slice(1).map((a) => rgba(hueOf(habit), a));
}

/** + and − step for an amount habit: small goals go one at a time, bigger ones in round steps. */
export function stepOf(habit) {
  const goal = habit.goal || 1;
  if (goal <= 12) return 1;
  if (goal <= 30) return 5;
  if (goal <= 120) return 10;
  if (goal <= 1000) return 50;
  return Math.round(goal / 10);
}

/** "8 glasses a day", "Mood scale", "Daily". */
export function goalText(habit) {
  if (habit.kind === 'count') return `${habit.goal.toLocaleString()} ${habit.unit} a day`;
  if (habit.kind === 'mood') return 'Mood scale';
  return 'Daily';
}
