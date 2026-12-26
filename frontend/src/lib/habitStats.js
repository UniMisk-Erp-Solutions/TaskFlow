// Date helpers and statistics for the habit tracker. Days are local calendar days written as YYYY-MM-DD; a habit's
// `log` maps a day to what was logged (1 for yes/no, the amount for counts, 1–5 for moods).

export function dayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(date, n) {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + n);
  return next;
}

export function fromKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** The last `count` days ending today, oldest first. */
export function lastDays(count, today = new Date()) {
  return Array.from({ length: count }, (_, i) => addDays(today, i - (count - 1)));
}

/** Every day of the month `date` is in, from the 1st. */
export function monthDays(date = new Date()) {
  const total = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return Array.from({ length: total }, (_, i) => new Date(date.getFullYear(), date.getMonth(), i + 1));
}

/** Whether a day counts as done: ticked, the goal reached, or (for moods) anything logged. */
export function isMet(habit, value) {
  if (!value) return false;
  if (habit.kind === 'count') return value >= (habit.goal || 1);
  return true;
}

export function valueOn(habit, key) {
  return habit.log?.[key] || 0;
}

/**
 * Days in a row the habit was done, counting back from today. If today isn't done yet the streak still counts from
 * yesterday, so it doesn't look broken first thing in the morning.
 */
export function currentStreak(habit, today = new Date()) {
  let cursor = isMet(habit, valueOn(habit, dayKey(today))) ? today : addDays(today, -1);
  let streak = 0;
  while (isMet(habit, valueOn(habit, dayKey(cursor)))) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/** Longest run of consecutive done days in what was loaded. */
export function bestStreak(habit) {
  const days = Object.keys(habit.log || {}).filter((k) => isMet(habit, habit.log[k])).sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const key of days) {
    run = prev && dayKey(addDays(fromKey(prev), 1)) === key ? run + 1 : 1;
    best = Math.max(best, run);
    prev = key;
  }
  return best;
}

/** Share of the given days that were done, 0–100. */
export function completionRate(habit, days) {
  if (!days.length) return 0;
  const hits = days.filter((d) => isMet(habit, valueOn(habit, dayKey(d)))).length;
  return Math.round((hits / days.length) * 100);
}

/** Average mood (1–5, one decimal) over the given days, or null if none were logged. */
export function averageMood(habit, days) {
  const values = days.map((d) => valueOn(habit, dayKey(d))).filter(Boolean);
  if (!values.length) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
}

/**
 * The month so far, for the headline numbers: how many days had anything logged, and what share of the goals were met
 * (moods don't have a goal, so they count only towards days marked). A habit counts from the day it was added.
 */
export function monthSummary(habits, today = new Date()) {
  const days = monthDays(today).filter((d) => d <= today);
  const marked = days.filter((d) => habits.some((h) => valueOn(h, dayKey(d)) > 0)).length;
  let goals = 0;
  let met = 0;
  for (const h of habits) {
    if (h.kind === 'mood') continue;
    const since = h.created_at ? dayKey(new Date(h.created_at)) : '';
    for (const d of days) {
      const key = dayKey(d);
      if (key < since) continue;
      goals += 1;
      if (isMet(h, valueOn(h, key))) met += 1;
    }
  }
  return { marked, elapsed: days.length, rate: goals ? Math.round((met / goals) * 100) : 0 };
}
