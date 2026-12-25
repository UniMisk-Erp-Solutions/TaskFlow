import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import TimerAnalytics from '../TimerAnalytics';
import { buildTimerDemo } from '../timerDemoData';

describe('Timer Analytics sample data', () => {
  it('builds 100 tasks with sessions for the signed-in user and a few running timers', () => {
    const { tasks, sessions, people } = buildTimerDemo({ id: 'me', full_name: 'Rahul Mehta' });
    expect(tasks).toHaveLength(100);
    expect(people).toHaveLength(8);
    expect(tasks.filter((t) => t.assignee_ids.includes('me')).length).toBeGreaterThan(30);
    expect(sessions.some((s) => s.user_id === 'me')).toBe(true);
    expect(sessions.filter((s) => !s.ended_at).length).toBeGreaterThan(0);
    expect(sessions.every((s) => !s.ended_at || Date.parse(s.ended_at) > Date.parse(s.started_at))).toBe(true);
    expect(sessions.filter((s) => tasks.find((t) => t.id === s.task_id).status === 'todo')).toHaveLength(0);
  });

  it('shows the sample instead of real data with ?demo-timer', () => {
    window.history.replaceState(null, '', '/?demo-timer');
    try {
      render(<TimerAnalytics tasks={[]} sessions={[]} profile={{ id: 'me', full_name: 'Rahul Mehta' }} isAdmin={false} />);
      expect(screen.getByText(/Showing 100 sample tasks/)).toBeTruthy();
      expect(screen.queryByText('No tracked time for these filters.')).toBeNull();
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });
});
