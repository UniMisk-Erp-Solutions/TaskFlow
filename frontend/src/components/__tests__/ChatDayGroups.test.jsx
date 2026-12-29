import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../../supabaseClient', () => ({ default: { storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'x' } }) }) } } }));
vi.mock('../../AuthContext', () => ({ useAuth: () => ({ profile: null }) }));
vi.mock('../../useRealtime', () => ({ useLiveRefresh: () => {} }));

import { dayLabel, listTime, sameRun, MessageRow } from '../ChatPage';

const now = new Date(2026, 11, 24, 15, 0); // Thu 24 Dec 2026, 15:00 local
const at = (y, m, d, h = 10, min = 0) => new Date(y, m, d, h, min).toISOString();

describe('day dividers', () => {
  it('names recent days and dates older ones', () => {
    expect(dayLabel(at(2026, 11, 24, 9), now)).toBe('Today');
    expect(dayLabel(at(2026, 11, 23, 23, 59), now)).toBe('Yesterday');
    expect(dayLabel(at(2026, 11, 21), now)).toBe(new Date(2026, 11, 21).toLocaleDateString([], { weekday: 'long' }));
    expect(dayLabel(at(2026, 10, 2), now)).not.toMatch(/2026/); // same year: no year
    expect(dayLabel(at(2025, 10, 2), now)).toMatch(/2025/);
  });
});

describe('time in the conversation list', () => {
  it('is a clock time today, then Yesterday, a weekday, a date', () => {
    expect(listTime(at(2026, 11, 24, 9, 5), now)).toMatch(/9|09/);
    expect(listTime(at(2026, 11, 23), now)).toBe('Yesterday');
    expect(listTime(at(2026, 11, 20), now)).toBe(new Date(2026, 11, 20).toLocaleDateString([], { weekday: 'short' }));
    expect(listTime(at(2026, 9, 1), now)).toBe(new Date(2026, 9, 1).toLocaleDateString([], { day: 'numeric', month: 'short' }));
    expect(listTime(null, now)).toBe('');
  });
});

describe('message runs', () => {
  const m = (id, sender, minute, kind = 'text') => ({ id, sender_id: sender, kind, created_at: at(2026, 11, 24, 10, minute) });
  it('joins quick messages from one person', () => {
    expect(sameRun(m('a', 'u1', 0), m('b', 'u1', 2))).toBe(true);
  });
  it('splits on another person, a long pause, a system message or a new day', () => {
    expect(sameRun(m('a', 'u1', 0), m('b', 'u2', 1))).toBe(false);
    expect(sameRun(m('a', 'u1', 0), m('b', 'u1', 9))).toBe(false);
    expect(sameRun(m('a', 'u1', 0), m('b', 'u1', 1, 'system'))).toBe(false);
    expect(sameRun({ ...m('a', 'u1', 0), created_at: at(2026, 11, 23, 23, 58) }, { ...m('b', 'u1', 0), created_at: at(2026, 11, 24, 0, 1) })).toBe(false);
    expect(sameRun(undefined, m('b', 'u1', 0))).toBe(false);
  });
});

describe('a message inside a run', () => {
  const msg = { id: 'm1', sender_id: 'me', body: 'second line of thought', created_at: at(2026, 11, 24, 10), kind: 'text' };
  const props = { msg, mine: true, showName: false, senderName: 'Me', quoted: null, quotedName: '', highlighted: false, onReply: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onJumpTo: vi.fn() };

  it('shows its time only at the end of the run', () => {
    const { container, rerender } = render(<MessageRow {...props} runEnd={false} />);
    expect(container.querySelector('time')).toBeNull();
    rerender(<MessageRow {...props} runEnd />);
    expect(container.querySelector('time')).not.toBeNull();
  });

  it('keeps the bubble classes the theme styles', () => {
    const { container } = render(<MessageRow {...props} />);
    expect(container.querySelector('.tf-chat-bubble.is-mine.is-tail')).not.toBeNull();
    expect(screen.getByText('second line of thought')).toBeTruthy();
  });
});
