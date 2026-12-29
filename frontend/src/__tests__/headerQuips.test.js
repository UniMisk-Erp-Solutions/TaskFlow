import { describe, expect, it } from 'vitest';
import { homeQuip, partOfDay } from '../headerQuips';

const at = (hour, day = 25) => new Date(2026, 11, day, hour, 0, 0);

describe('home screen line', () => {
  it('splits the day into morning, afternoon, evening and night', () => {
    expect([2, 9, 14, 19, 23].map((h) => partOfDay(at(h)))).toEqual(['night', 'morning', 'afternoon', 'evening', 'night']);
  });

  it('keeps the same home line all day within a part of the day, and changes it the next day', () => {
    expect(homeQuip(at(13))).toBe(homeQuip(at(16)));
    expect(homeQuip(at(13))).not.toBe(homeQuip(at(13, 26)));
  });

  it('asks a morning question in the morning', () => {
    const morning = [1, 2, 3, 4].map((d) => homeQuip(at(9, d)));
    expect(morning.every((line) => typeof line === 'string' && line.length > 0)).toBe(true);
    expect(morning).not.toContain(homeQuip(at(23, 1)));
  });

});
