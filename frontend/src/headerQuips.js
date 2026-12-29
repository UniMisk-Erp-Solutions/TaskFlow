/**
 * The short line under the greeting on the phone home screen, in a friendly, slightly playful voice.
 * It fits the time of day, and one line is picked per day, so it stays put while the person moves around the app.
 */
const HOME = {
  morning: [
    "What's first on today's list?",
    'Fresh start. What are we tackling?',
    "Coffee in hand? Let's pick a task.",
    'One small win before lunch?',
  ],
  afternoon: [
    "What's next on your plate?",
    "How's the afternoon treating you?",
    "Halfway there. What's left to tick off?",
    "Got a minute? Let's move one thing forward.",
  ],
  evening: [
    'Wrapping up, or one more push?',
    'What can we close out before tonight?',
    'Anything to park for tomorrow?',
  ],
  night: [
    'Burning the midnight oil?',
    'Late one. Something quick to tick off?',
    "Still here? Let's keep it short.",
  ],
};

export function partOfDay(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return 'night';
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  if (h < 21) return 'evening';
  return 'night';
}

// Day of the year: the same line all day, a different one tomorrow.
const daySeed = (date) => Math.floor((date - new Date(date.getFullYear(), 0, 0)) / 86400000);
const pick = (list, date) => list[daySeed(date) % list.length];

/** The line under the greeting on the home screen. */
export function homeQuip(date = new Date()) {
  return pick(HOME[partOfDay(date)], date);
}

