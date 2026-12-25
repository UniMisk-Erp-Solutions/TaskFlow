import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import TimerAnalytics from '../TimerAnalytics';

// 7 projects. "Big" has 8 tasks; its first task was worked on by 5 people.
const people = Array.from({ length: 6 }, (_, i) => ({ id: `u${i}`, full_name: `Person ${i}` }));
const tasks = [
  ...Array.from({ length: 8 }, (_, i) => ({ id: `big${i}`, title: `Big task ${i}`, status: 'in_progress', project_id: 'big', project_name: 'Big', assignee_ids: ['u0'] })),
  ...['P1', 'P2', 'P3', 'P4', 'P5', 'P6'].map((name, i) => ({ id: `t${i}`, title: `${name} task`, status: 'pending', project_id: name, project_name: name, assignee_ids: ['u1'] })),
];
const at = (h) => new Date(Date.now() - h * 3600_000).toISOString();
let n = 0;
const session = (task_id, user_id, hours) => ({ id: `s${n++}`, task_id, user_id, started_at: at(hours + 1), ended_at: at(1) });
const sessions = [
  ...[0, 1, 2, 3, 4].map((u) => session('big0', `u${u}`, 10)),
  ...Array.from({ length: 7 }, (_, i) => session(`big${i + 1}`, 'u0', 8 - i)),
  ...[0, 1, 2, 3, 4, 5].map((i) => session(`t${i}`, 'u1', 6 - i)),
];

describe('Time by project', () => {
  it('shows 5 projects, 5 tasks in an open project and 3 people chips under a task', () => {
    render(<TimerAnalytics isAdmin profile={{ id: 'admin' }} tasks={tasks} sessions={sessions} people={[]} directoryProfiles={people} />);
    const panel = within(screen.getByRole('heading', { name: 'Time by project' }).closest('section'));
    const projectRows = () => panel.getAllByRole('button', { expanded: false }).filter((b) => b.className === 'tp-row-head');
    expect(projectRows()).toHaveLength(5);
    fireEvent.click(panel.getByRole('button', { name: /Show 2 more projects/ }));
    expect(panel.getAllByRole('button').filter((b) => b.className === 'tp-row-head')).toHaveLength(7);

    fireEvent.click(panel.getByRole('button', { name: /^Big/ }));
    expect(panel.getAllByText(/^Big task/)).toHaveLength(5);
    fireEvent.click(panel.getByRole('button', { name: /Show 3 more tasks/ }));
    expect(panel.getAllByText(/^Big task/)).toHaveLength(8);

    fireEvent.click(panel.getByRole('button', { name: /^Big task 0/ }));
    expect(panel.getAllByText(/^Person [0-4]$/)).toHaveLength(3);
    fireEvent.click(panel.getByRole('button', { name: '+2' }));
    expect(panel.getAllByText(/^Person [0-4]$/)).toHaveLength(5);
  });
});
