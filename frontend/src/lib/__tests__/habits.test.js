import { describe, it, expect } from 'vitest';
import { averageMood, bestStreak, completionRate, currentStreak, dayKey, isMet, lastDays, monthDays, monthSummary } from '../habitStats';
import { HABIT_CATALOG, HABIT_CATEGORIES, searchCatalog } from '../habitCatalog';
import { cellColor, goalText, levelOf, moodOf, shadesOf, stepOf } from '../habitPalette';
import { checkinDayError, parseCheckinValue, parseHabitInput, parseHierarchy } from '../../../../supabase/functions/api/habits.ts';

const TODAY = new Date(2026, 11, 24); // 24 Dec 2026, local
const logOf = (...days) => Object.fromEntries(days.map((d) => (Array.isArray(d) ? d : [d, 1])));
const check = (...days) => ({ kind: 'check', goal: 1, log: logOf(...days) });
const water = (log) => ({ kind: 'count', goal: 8, unit: 'glasses', color: 'ocean', log });

describe('habit streaks and stats', () => {
  it('counts consecutive days back from today, or from yesterday if today is not done yet', () => {
    expect(currentStreak(check('2026-12-22', '2026-12-23', '2026-12-24'), TODAY)).toBe(3);
    expect(currentStreak(check('2026-12-22', '2026-12-23'), TODAY)).toBe(2);
    expect(currentStreak(check('2026-12-21', '2026-12-24'), TODAY)).toBe(1);
    expect(currentStreak(check('2026-12-20'), TODAY)).toBe(0);
    expect(currentStreak(check(), TODAY)).toBe(0);
  });

  it('only counts an amount habit as done once the goal is reached', () => {
    const h = water({ '2026-12-23': 8, '2026-12-24': 5 });
    expect(isMet(h, 5)).toBe(false);
    expect(isMet(h, 8)).toBe(true);
    expect(currentStreak(h, TODAY)).toBe(1); // yesterday reached 8, today is still at 5
  });

  it('follows months and years', () => {
    expect(currentStreak(check('2026-12-31', '2027-01-01'), new Date(2027, 0, 1))).toBe(2);
    expect(bestStreak(check('2026-11-29', '2026-11-30', '2026-12-01', '2026-12-05'))).toBe(3);
  });

  it('gives the share of days done, the average mood, and the days of the month', () => {
    const week = lastDays(7, TODAY);
    expect(week.map(dayKey)).toEqual(['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
    expect(completionRate(check('2026-12-18', '2026-12-24', '2026-01-01'), week)).toBe(29);
    expect(averageMood({ kind: 'mood', log: { '2026-12-23': 4, '2026-12-24': 5 } }, week)).toBe(4.5);
    expect(averageMood({ kind: 'mood', log: {} }, week)).toBeNull();
    expect(monthDays(TODAY)).toHaveLength(31);
    expect(monthDays(new Date(2027, 1, 3))).toHaveLength(28);
  });

  it('sums up the month: days marked and goals met, counting each habit from the day it was added', () => {
    const habits = [
      { ...check('2026-12-01', '2026-12-24'), created_at: '2026-12-01T09:00:00' },
      { kind: 'mood', goal: 5, log: { '2026-12-10': 3 }, created_at: '2026-12-01T09:00:00' },
      { ...water({ '2026-12-24': 8 }), created_at: '2026-12-23T09:00:00' },
    ];
    // goals: check 24 days (2 met) + water 2 days (1 met) = 3 of 26; the mood counts only towards days marked
    expect(monthSummary(habits, TODAY)).toEqual({ marked: 3, elapsed: 24, rate: 12 });
  });
});

describe('habit colours', () => {
  it('shades an amount by how close it got to the goal', () => {
    const h = water({});
    expect([0, 1, 3, 6, 8, 12].map((v) => levelOf(h, v))).toEqual([0, 1, 2, 3, 4, 4]);
    expect(cellColor(h, 0)).toBeNull();
    expect(cellColor(h, 8)).toBe('rgba(47, 111, 176, 1)');
    expect(cellColor(h, 3)).toBe('rgba(47, 111, 176, 0.48)');
    expect(shadesOf(h)).toHaveLength(4);
  });

  it('gives each mood its own emoji and colour', () => {
    expect(moodOf(5)).toMatchObject({ emoji: '😄', label: 'Great' });
    expect(moodOf(1).emoji).toBe('😢');
    expect(moodOf(9)).toBeNull();
    expect(cellColor({ kind: 'mood' }, 4)).toBe(moodOf(4).color);
  });

  it('steps amounts in sensible jumps and describes the goal', () => {
    expect(stepOf({ goal: 8 })).toBe(1);
    expect(stepOf({ goal: 20 })).toBe(5);
    expect(stepOf({ goal: 500 })).toBe(50);
    expect(goalText({ kind: 'count', goal: 8, unit: 'glasses' })).toBe('8 glasses a day');
    expect(goalText({ kind: 'mood' })).toBe('Mood scale');
  });
});

describe('habit suggestions', () => {
  it('have unique keys, known categories, and pass the API checks', () => {
    const keys = HABIT_CATALOG.map((h) => h.key);
    expect(new Set(keys).size).toBe(keys.length);
    HABIT_CATALOG.forEach((h) => {
      expect(HABIT_CATEGORIES).toContain(h.category);
      const parsed = parseHabitInput({ ...h, catalog_key: h.key });
      expect(parsed).toHaveProperty('fields');
      expect(parsed.fields).toMatchObject({ kind: h.kind, goal: h.goal, color: h.color });
    });
  });

  it('include amounts with goals and mood scales', () => {
    expect(HABIT_CATALOG.find((h) => h.key === 'drink-water')).toMatchObject({ kind: 'count', goal: 8, unit: 'glasses' });
    expect(HABIT_CATALOG.find((h) => h.key === 'happiness')).toMatchObject({ kind: 'mood', goal: 5, category: 'Mood' });
  });

  it('search by words in any order, ignoring case, and filter by category', () => {
    expect(searchCatalog('WATER').map((h) => h.key)).toEqual(expect.arrayContaining(['drink-water', 'water-plants']));
    expect(searchCatalog('water', 'Home').map((h) => h.key)).toEqual(['water-plants']);
    expect(searchCatalog('plants water').map((h) => h.key)).toEqual(['water-plants']);
    expect(searchCatalog('', 'Mood').every((h) => h.kind === 'mood')).toBe(true);
    expect(searchCatalog('zzzz')).toEqual([]);
  });
});

describe('habit API rules', () => {
  it('cleans and checks a new habit', () => {
    expect(parseHabitInput({ name: '  Read   more ' })).toEqual({
      fields: { name: 'Read more', icon: '✅', category: 'Custom', catalog_key: null, kind: 'check', unit: '', goal: 1, color: 'terracotta' },
    });
    expect(parseHabitInput({ name: 'Water', kind: 'count', goal: 8, unit: 'glasses', color: 'ocean' }).fields)
      .toMatchObject({ kind: 'count', goal: 8, unit: 'glasses', color: 'ocean' });
    expect(parseHabitInput({ name: 'Mood', kind: 'mood', goal: 99 }).fields).toMatchObject({ kind: 'mood', goal: 5, unit: '' });
    expect(parseHabitInput({ name: 'Water', kind: 'count', goal: 0 })).toHaveProperty('error');
    expect(parseHabitInput({ name: 'Odd', color: 'neon' }).fields.color).toBe('terracotta');
    expect(parseHabitInput({ name: '' })).toEqual({ error: 'Give the habit a name.' });
    expect(parseHabitInput({ name: 'x'.repeat(61) })).toHaveProperty('error');
    expect(parseHabitInput({ name: 'Run', catalog_key: 'Bad Key!' })).toHaveProperty('error');
    expect(parseHabitInput({ name: 'Run', icon: 'not an emoji' })).toHaveProperty('error');
  });

  it('checks what is logged for a day against the kind of habit', () => {
    expect(parseCheckinValue('check', undefined)).toEqual({ value: 1 });
    expect(parseCheckinValue('check', 2)).toHaveProperty('error');
    expect(parseCheckinValue('count', 6)).toEqual({ value: 6 });
    expect(parseCheckinValue('count', 0)).toEqual({ value: 0 });
    expect(parseCheckinValue('count', 2.5)).toHaveProperty('error');
    expect(parseCheckinValue('mood', 5)).toEqual({ value: 5 });
    expect(parseCheckinValue('mood', 6)).toEqual({ error: 'Pick a mood from 1 to 5.' });
  });

  it('accepts check-ins for real days that are not in the future or too old', () => {
    const now = new Date('2026-12-24T10:00:00Z');
    expect(checkinDayError('2026-12-24', now)).toBeNull();
    expect(checkinDayError('2026-12-25', now)).toBeNull(); // a day ahead: someone east of UTC
    expect(checkinDayError('2026-12-26', now)).toMatch(/future/);
    expect(checkinDayError('2025-01-01', now)).toMatch(/too far/);
    expect(checkinDayError('2026-02-30', now)).toMatch(/real date/);
    expect(checkinDayError('24-12-2026', now)).toMatch(/2026-12-24/);
  });

  it('knows the two hierarchies', () => {
    expect(parseHierarchy('admin_employee')).toBe('admin_employee');
    expect(parseHierarchy('admin_manager_employee')).toBe('admin_manager_employee');
    expect(parseHierarchy('manager')).toBeNull();
  });
});
