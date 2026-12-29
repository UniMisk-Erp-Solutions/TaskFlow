// Suggested habits for the personal portal's "Add a habit" picker. A new account tracks none of these: the person picks the
// ones they want (by category or by searching) or types their own. Each has a kind: check (done or not), count (an amount
// against a daily goal, e.g. 8 glasses) or mood (a 1–5 scale shown as emoji). `key` is stored with the habit so a suggestion can't be
// added twice; keep keys stable once released.

export const HABIT_CATEGORIES = [
  'Health',
  'Fitness',
  'Mind',
  'Productivity',
  'Learning',
  'Money',
  'Home',
  'Social',
  'Quit',
  'Mood',
];

// Each category has its own colour, so a new tracker comes out as a varied palette.
const CATEGORY_COLORS = {
  Health: 'ocean', Fitness: 'terracotta', Mind: 'sage', Productivity: 'mustard', Learning: 'plum',
  Money: 'teal', Home: 'rose', Social: 'rose', Quit: 'ink', Mood: 'mustard',
};

export const HABIT_CATALOG = [
  // Health
  { key: 'drink-water', name: 'Drink water', kind: 'count', goal: 8, unit: 'glasses', icon: '💧', category: 'Health' },
  { key: 'sleep-8h', name: 'Sleep', kind: 'count', goal: 8, unit: 'hours', icon: '😴', category: 'Health' },
  { key: 'bed-before-11', name: 'In bed before 11 pm', icon: '🛏️', category: 'Health' },
  { key: 'eat-fruit', name: 'Eat fruit', kind: 'count', goal: 2, unit: 'pieces', icon: '🍎', category: 'Health' },
  { key: 'eat-veg', name: 'Eat vegetables', kind: 'count', goal: 5, unit: 'servings', icon: '🥦', category: 'Health' },
  { key: 'vitamins', name: 'Take vitamins', icon: '💊', category: 'Health' },
  { key: 'cook-at-home', name: 'Cook at home', icon: '🍳', category: 'Health' },
  { key: 'floss', name: 'Floss', icon: '🦷', category: 'Health' },
  { key: 'skincare', name: 'Skincare routine', icon: '🧴', category: 'Health' },
  { key: 'no-late-snacks', name: 'No snacks after 9 pm', icon: '🌙', category: 'Health' },
  // Fitness
  { key: 'walk-10k', name: 'Walk', kind: 'count', goal: 10, unit: 'k steps', icon: '🚶', category: 'Fitness' },
  { key: 'workout', name: 'Work out', icon: '🏋️', category: 'Fitness' },
  { key: 'run', name: 'Run', kind: 'count', goal: 5, unit: 'km', icon: '🏃', category: 'Fitness' },
  { key: 'stretch', name: 'Stretch', kind: 'count', goal: 10, unit: 'min', icon: '🤸', category: 'Fitness' },
  { key: 'yoga', name: 'Yoga', kind: 'count', goal: 20, unit: 'min', icon: '🧘', category: 'Fitness' },
  { key: 'cycle', name: 'Cycle', icon: '🚴', category: 'Fitness' },
  { key: 'swim', name: 'Swim', icon: '🏊', category: 'Fitness' },
  { key: 'pushups', name: 'Push-ups', kind: 'count', goal: 50, unit: 'reps', icon: '💪', category: 'Fitness' },
  { key: 'take-stairs', name: 'Take the stairs', icon: '🪜', category: 'Fitness' },
  // Mind
  { key: 'meditate', name: 'Meditate', kind: 'count', goal: 10, unit: 'min', icon: '🧠', category: 'Mind' },
  { key: 'journal', name: 'Write in a journal', icon: '📓', category: 'Mind' },
  { key: 'gratitude', name: 'Write 3 things I’m grateful for', icon: '🙏', category: 'Mind' },
  { key: 'breathing', name: 'Breathing exercise', kind: 'count', goal: 5, unit: 'min', icon: '🌬️', category: 'Mind' },
  { key: 'time-outside', name: 'Time outside', kind: 'count', goal: 30, unit: 'min', icon: '🌳', category: 'Mind' },
  { key: 'digital-sunset', name: 'No screens an hour before bed', icon: '📵', category: 'Mind' },
  { key: 'pray', name: 'Pray', icon: '🕊️', category: 'Mind' },
  // Productivity
  { key: 'plan-day', name: 'Plan tomorrow', icon: '🗓️', category: 'Productivity' },
  { key: 'wake-early', name: 'Wake up before 6:30', icon: '⏰', category: 'Productivity' },
  { key: 'deep-work', name: 'Deep work', kind: 'count', goal: 3, unit: 'hours', icon: '🎯', category: 'Productivity' },
  { key: 'inbox-zero', name: 'Inbox zero', icon: '📥', category: 'Productivity' },
  { key: 'top-3', name: 'Finish my top 3 tasks', icon: '✅', category: 'Productivity' },
  { key: 'make-bed', name: 'Make the bed', icon: '🛌', category: 'Productivity' },
  { key: 'review-week', name: 'Review the week', icon: '🔁', category: 'Productivity' },
  // Learning
  { key: 'read-20', name: 'Read', kind: 'count', goal: 20, unit: 'min', icon: '📚', category: 'Learning' },
  { key: 'language', name: 'Practise a language', kind: 'count', goal: 15, unit: 'min', icon: '🗣️', category: 'Learning' },
  { key: 'practise-instrument', name: 'Practise an instrument', kind: 'count', goal: 20, unit: 'min', icon: '🎸', category: 'Learning' },
  { key: 'code', name: 'Code', kind: 'count', goal: 30, unit: 'min', icon: '💻', category: 'Learning' },
  { key: 'online-course', name: 'Online course lesson', icon: '🎓', category: 'Learning' },
  { key: 'podcast', name: 'Listen to a podcast', icon: '🎧', category: 'Learning' },
  { key: 'write', name: 'Write', kind: 'count', goal: 500, unit: 'words', icon: '✍️', category: 'Learning' },
  { key: 'draw', name: 'Draw or sketch', icon: '🎨', category: 'Learning' },
  // Money
  { key: 'track-spending', name: 'Track spending', icon: '💰', category: 'Money' },
  { key: 'no-spend', name: 'No-spend day', icon: '🚫', category: 'Money' },
  { key: 'save', name: 'Save money', kind: 'count', goal: 10, unit: '%', icon: '🏦', category: 'Money' },
  { key: 'pack-lunch', name: 'Pack lunch', icon: '🥪', category: 'Money' },
  { key: 'check-budget', name: 'Check my budget', icon: '📊', category: 'Money' },
  // Home
  { key: 'tidy-10', name: 'Tidy up', kind: 'count', goal: 10, unit: 'min', icon: '🧹', category: 'Home' },
  { key: 'dishes', name: 'Do the dishes', icon: '🍽️', category: 'Home' },
  { key: 'water-plants', name: 'Water the plants', icon: '🪴', category: 'Home' },
  { key: 'laundry', name: 'Do the laundry', icon: '🧺', category: 'Home' },
  { key: 'walk-dog', name: 'Walk the dog', icon: '🐕', category: 'Home' },
  // Social
  { key: 'call-family', name: 'Call family', icon: '📞', category: 'Social' },
  { key: 'message-friend', name: 'Message a friend', icon: '💬', category: 'Social' },
  { key: 'family-time', name: 'Quality time with family', icon: '👨‍👩‍👧', category: 'Social' },
  { key: 'kind-act', name: 'Do something kind', icon: '💛', category: 'Social' },
  // Quit
  { key: 'no-smoking', name: 'No smoking', icon: '🚭', category: 'Quit' },
  { key: 'no-alcohol', name: 'No alcohol', icon: '🍷', category: 'Quit' },
  { key: 'no-sugar', name: 'No added sugar', icon: '🍬', category: 'Quit' },
  { key: 'no-junk-food', name: 'No junk food', icon: '🍟', category: 'Quit' },
  { key: 'no-social-media', name: 'No social media', icon: '📱', category: 'Quit' },
  { key: 'limit-caffeine', name: 'One coffee at most', icon: '☕', category: 'Quit' },
  // Mood: a 1–5 scale the person fills in with emoji
  { key: 'happiness', name: 'Happiness', icon: '😊', category: 'Mood', kind: 'mood' },
  { key: 'energy', name: 'Energy', icon: '⚡', category: 'Mood', kind: 'mood' },
  { key: 'calm', name: 'Calm', icon: '🌿', category: 'Mood', kind: 'mood' },
  { key: 'sleep-quality', name: 'Sleep quality', icon: '🌙', category: 'Mood', kind: 'mood' },
  { key: 'focus', name: 'Focus', icon: '🎯', category: 'Mood', kind: 'mood' },
].map((h) => ({ kind: 'check', unit: '', color: CATEGORY_COLORS[h.category], ...h, goal: h.kind === 'mood' ? 5 : h.goal || 1 }));

/** Suggestions matching a search and a category ('' = all). Case and accents are ignored; it matches names and categories. */
export function searchCatalog(query = '', category = '') {
  const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const words = fold(query).trim().split(/\s+/).filter(Boolean);
  return HABIT_CATALOG.filter((h) => {
    if (category && h.category !== category) return false;
    const hay = fold(`${h.name} ${h.category}`);
    return words.every((w) => hay.includes(w));
  });
}
