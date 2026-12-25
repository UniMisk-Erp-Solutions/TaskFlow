import { describe, it, expect } from 'vitest';
import { formatDuration } from '../TimerAnalytics';

describe('formatDuration', () => {
  it('reads minutes and hours under a day', () => {
    expect(formatDuration(0)).toBe('0m');
    expect(formatDuration(42 * 60)).toBe('42m');
    expect(formatDuration(9 * 3600 + 21 * 60)).toBe('9h 21m');
    expect(formatDuration(23 * 3600 + 59 * 60)).toBe('23h 59m');
  });

  it('switches to days and hours from 24 hours on', () => {
    expect(formatDuration(24 * 3600)).toBe('1d');
    expect(formatDuration(24 * 3600 + 30 * 60)).toBe('1d');
    expect(formatDuration(396 * 3600 + 13 * 60)).toBe('16d 12h');
    expect(formatDuration(143 * 3600 + 21 * 60)).toBe('5d 23h');
  });
});
