import { describe, it, expect } from 'vitest';
import { bestStreak, completionRate, currentStreak, dayKey, lastDays } from '../habitStats';
import { HABIT_CATALOG, HABIT_CATEGORIES, searchCatalog } from '../habitCatalog';
import { checkinDayError, parseHabitInput, parseHierarchy } from '../../../../supabase/functions/api/habits.ts';

const TODAY = new Date(2026, 11, 24); // 24 Dec 2026, local

describe('habit streaks', () => {
  it('counts consecutive days back from today, or from yesterday if today is not ticked yet', () => {
    expect(currentStreak(['2026-12-22', '2026-12-23', '2026-12-24'], TODAY)).toBe(3);
    expect(currentStreak(['2026-12-22', '2026-12-23'], TODAY)).toBe(2);
    expect(currentStreak(['2026-12-21', '2026-12-24'], TODAY)).toBe(1);
    expect(currentStreak(['2026-12-20'], TODAY)).toBe(0);
    expect(currentStreak([], TODAY)).toBe(0);
  });

  it('follows months and years', () => {
    expect(currentStreak(['2026-12-31', '2027-01-01'], new Date(2027, 0, 1))).toBe(2);
    expect(bestStreak(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-05'])).toBe(3);
  });

  it('gives the share of days done and lists the last days oldest first', () => {
    const week = lastDays(7, TODAY);
    expect(week.map(dayKey)).toEqual(['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
    expect(completionRate(['2026-12-18', '2026-12-24', '2026-01-01'], week)).toBe(29);
    expect(completionRate([], [])).toBe(0);
  });
});

describe('habit suggestions', () => {
  it('have unique keys and known categories', () => {
    const keys = HABIT_CATALOG.map((h) => h.key);
    expect(new Set(keys).size).toBe(keys.length);
    HABIT_CATALOG.forEach((h) => {
      expect(HABIT_CATEGORIES).toContain(h.category);
      expect(parseHabitInput({ ...h, catalog_key: h.key })).toHaveProperty('fields');
    });
  });

  it('search by words in any order, ignoring case, and filter by category', () => {
    expect(searchCatalog('WATER').map((h) => h.key)).toEqual(expect.arrayContaining(['drink-water', 'water-plants']));
    expect(searchCatalog('water', 'Home').map((h) => h.key)).toEqual(['water-plants']);
    expect(searchCatalog('minutes read').map((h) => h.key)).toEqual(['read-20']);
    expect(searchCatalog('', 'Money').every((h) => h.category === 'Money')).toBe(true);
    expect(searchCatalog('zzzz')).toEqual([]);
  });
});

describe('habit API rules', () => {
  it('cleans and checks a new habit', () => {
    expect(parseHabitInput({ name: '  Read   more ' })).toEqual({ fields: { name: 'Read more', icon: '✅', category: 'Custom', catalog_key: null } });
    expect(parseHabitInput({ name: '' })).toEqual({ error: 'Give the habit a name.' });
    expect(parseHabitInput({ name: 'x'.repeat(61) })).toHaveProperty('error');
    expect(parseHabitInput({ name: 'Run', catalog_key: 'Bad Key!' })).toHaveProperty('error');
    expect(parseHabitInput({ name: 'Run', icon: 'not an emoji' })).toHaveProperty('error');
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
