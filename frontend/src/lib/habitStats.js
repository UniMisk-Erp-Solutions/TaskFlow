// Date helpers and streaks for the habit tracker. Days are local calendar days written as YYYY-MM-DD.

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

/** The last `count` days ending today, oldest first. */
export function lastDays(count, today = new Date()) {
  return Array.from({ length: count }, (_, i) => addDays(today, i - (count - 1)));
}

/**
 * Days in a row the habit was done, counting back from today. If today isn't ticked yet the streak still counts from
 * yesterday, so it doesn't look broken first thing in the morning.
 */
export function currentStreak(checkins, today = new Date()) {
  const done = new Set(checkins);
  let cursor = done.has(dayKey(today)) ? today : addDays(today, -1);
  let streak = 0;
  while (done.has(dayKey(cursor))) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/** Longest run of consecutive days among the check-ins. */
export function bestStreak(checkins) {
  const days = [...new Set(checkins)].sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const key of days) {
    const [y, m, d] = key.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    run = prev && dayKey(addDays(prev, 1)) === key ? run + 1 : 1;
    best = Math.max(best, run);
    prev = date;
  }
  return best;
}

/** Share of the given days that were done, 0–100. */
export function completionRate(checkins, days) {
  if (!days.length) return 0;
  const done = new Set(checkins);
  const hits = days.filter((d) => done.has(dayKey(d))).length;
  return Math.round((hits / days.length) * 100);
}
