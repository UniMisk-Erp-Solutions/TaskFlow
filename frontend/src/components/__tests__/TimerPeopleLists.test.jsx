import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import TimerAnalytics from '../TimerAnalytics';

// 12 people, each with one task and one finished timer session; person 0 has a timer running.
const NAMES = ['Ananya Rao', 'Sara Thomas', 'Meera Joshi', 'Isha Kapoor', 'Rohan Desai', 'Vikram Nair', 'Kabir Singh', 'Riya Shah', 'Dev Malhotra', 'Neha Iyer', 'Arjun Nair', 'Tara Bose'];
const people = NAMES.map((full_name, i) => ({ id: `u${i}`, full_name, email: `u${i}@demo.test` }));
const tasks = people.map((p, i) => ({ id: `t${i}`, title: `Task for ${p.full_name}`, status: i % 3 === 0 ? 'submitted' : 'in_progress', assignee_id: p.id, assignee_ids: [p.id] }));
const hourAgo = (h) => new Date(Date.now() - h * 3600_000).toISOString();
const sessions = people.map((p, i) => ({
  id: `s${i}`, task_id: `t${i}`, user_id: p.id, started_at: hourAgo(i + 2), ended_at: i === 0 ? null : hourAgo(1),
}));

function renderPage() {
  render(<TimerAnalytics isAdmin profile={{ id: 'admin' }} tasks={tasks} sessions={sessions} people={[]} directoryProfiles={people} />);
  const glance = screen.getByRole('heading', { name: 'Everyone at a glance' }).closest('section');
  const cards = screen.getByRole('heading', { name: 'People and task time' }).closest('section');
  return { glance: within(glance), cards: within(cards) };
}

describe('Timer people lists', () => {
  it('shows 8 people in the glance table until "Show all"', () => {
    const { glance } = renderPage();
    expect(glance.getAllByRole('row')).toHaveLength(1 + 8); // header + 8
    expect(glance.getByRole('button', { name: /Show all 12/ })).toBeTruthy();
    fireEvent.click(glance.getByRole('button', { name: /Show all 12/ }));
    expect(glance.getAllByRole('row')).toHaveLength(1 + 12);
    fireEvent.click(glance.getByRole('button', { name: /Show fewer/ }));
    expect(glance.getAllByRole('row')).toHaveLength(1 + 8);
  });

  it('searches and filters the glance table', () => {
    const { glance } = renderPage();
    fireEvent.change(glance.getByRole('searchbox', { name: 'Search people' }), { target: { value: 'nair' } });
    expect(glance.getAllByRole('row')).toHaveLength(1 + 2);
    expect(glance.queryByText(/Showing/)).toBeNull();
    fireEvent.change(glance.getByRole('searchbox', { name: 'Search people' }), { target: { value: '' } });
    fireEvent.click(glance.getByRole('button', { name: /^Running now/ }));
    expect(glance.getAllByRole('row')).toHaveLength(1 + 1);
    expect(glance.getByText('Ananya Rao')).toBeTruthy();
  });

  it('shows 8 person cards, searches task titles and filters by status', () => {
    const { cards } = renderPage();
    const count = () => cards.getAllByRole('button', { expanded: false }).filter((b) => b.className.includes('timer-person-head')).length;
    expect(count()).toBe(8);
    fireEvent.click(cards.getByRole('button', { name: /Show all 12/ }));
    expect(count()).toBe(12);
    fireEvent.change(cards.getByRole('searchbox', { name: 'Search people or tasks' }), { target: { value: 'task for tara' } });
    expect(count()).toBe(1);
    fireEvent.change(cards.getByRole('searchbox', { name: 'Search people or tasks' }), { target: { value: '' } });
    fireEvent.click(cards.getByRole('button', { name: /^In review/ }));
    expect(count()).toBe(4); // people 0, 3, 6, 9 have a task under review
  });
});
