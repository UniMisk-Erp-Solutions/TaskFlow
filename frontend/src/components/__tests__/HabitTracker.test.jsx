import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

const get = vi.fn();
const post = vi.fn();
const put = vi.fn();
const del = vi.fn();
vi.mock('../../api', () => ({ default: { get: (...a) => get(...a), post: (...a) => post(...a), put: (...a) => put(...a), delete: (...a) => del(...a) } }));

import HabitTracker from '../HabitTracker';
import { dayKey } from '../../lib/habitStats';

const ID = '11111111-1111-1111-1111-111111111111';
const habit = (over = {}) => ({
  id: ID, name: 'Meditate', icon: '🧠', category: 'Mind', catalog_key: 'meditate', kind: 'check', goal: 1, unit: '', color: 'sage',
  position: 0, created_at: '2026-01-01T00:00:00Z', log: {}, ...over,
});
const today = () => dayKey(new Date());
const yesterday = () => dayKey(new Date(Date.now() - 86_400_000));
const serve = (habits) => get.mockResolvedValue({ data: { habits } });

beforeEach(() => {
  get.mockReset(); post.mockReset(); put.mockReset(); del.mockReset();
  put.mockResolvedValue({ data: { ok: true } });
  del.mockResolvedValue({ data: { ok: true } });
});

describe('HabitTracker', () => {
  it('starts on a blank page, then adds a suggested habit found by search and category', async () => {
    serve([]);
    post.mockImplementation((_url, body) => Promise.resolve({ data: { ...habit(), ...body, id: '22222222-2222-2222-2222-222222222222', log: {} } }));
    render(<HabitTracker />);

    expect(await screen.findByText('Start with one small thing.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Add your first habit/ }));

    const dialog = screen.getByRole('dialog', { name: 'Add a habit' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Category' }));
    fireEvent.click(within(dialog).getByRole('option', { name: 'Health' }));
    fireEvent.change(within(dialog).getByLabelText('Search habits'), { target: { value: 'water' } });
    expect(within(dialog).queryByText('Water the plants')).toBeNull(); // Home, filtered out
    expect(within(dialog).getByText('Health · 8 glasses a day')).toBeTruthy();
    fireEvent.click(within(dialog).getByText('Drink water'));

    await waitFor(() => expect(post).toHaveBeenCalledWith('/habits', {
      name: 'Drink water', icon: '💧', category: 'Health', catalog_key: 'drink-water', kind: 'count', goal: 8, unit: 'glasses', color: 'ocean',
    }));
    expect(await within(dialog).findByText('Added')).toBeTruthy();
    fireEvent.click(within(dialog).getByText('Done'));
    expect(screen.getByRole('heading', { name: 'Drink water' })).toBeTruthy();
  });

  it('makes your own amount habit with a goal, unit and colour', async () => {
    serve([]);
    post.mockImplementation((_url, body) => Promise.resolve({ data: { ...habit(), ...body, catalog_key: null, log: {} } }));
    render(<HabitTracker />);
    fireEvent.click(await screen.findByRole('button', { name: /Add your first habit/ }));
    fireEvent.change(screen.getByLabelText('Search habits'), { target: { value: 'Feed the cat' } });
    fireEvent.click(screen.getByRole('radio', { name: /Amount/ }));
    fireEvent.change(screen.getByLabelText('Daily goal'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'meals' } });
    fireEvent.click(screen.getByRole('radio', { name: '🌱' }));
    fireEvent.click(screen.getByRole('radio', { name: 'plum' }));
    fireEvent.click(screen.getByRole('button', { name: /Create “Feed the cat”/ }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/habits', {
      name: 'Feed the cat', icon: '🌱', category: 'Custom', kind: 'count', color: 'plum', goal: 3, unit: 'meals',
    }));
  });

  it('logs an amount: + and − change it, a segment jumps straight to it, and the shade follows', async () => {
    serve([habit({ name: 'Drink water', icon: '💧', kind: 'count', goal: 8, unit: 'glasses', color: 'ocean', log: { [today()]: 3 } })]);
    render(<HabitTracker />);

    expect(await screen.findByText('3', { selector: '.hp-amount strong' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'More glasses' }));
    expect(put).toHaveBeenLastCalledWith(`/habits/${ID}/checkins/${today()}`, { value: 4 });
    fireEvent.click(screen.getByRole('button', { name: 'Set to 8 glasses' }));
    expect(put).toHaveBeenLastCalledWith(`/habits/${ID}/checkins/${today()}`, { value: 8 });
    expect(screen.getByText('Done today').nextElementSibling.querySelector('strong').textContent).toBe('1'); // goal reached
    expect(screen.getByRole('button', { name: 'Set to 8 glasses' }).style.background).toBe('rgb(47, 111, 176)');
  });

  it('fills a mood with an emoji, and clears it with a second tap', async () => {
    serve([habit({ name: 'Happiness', icon: '😊', category: 'Mood', kind: 'mood', goal: 5, color: 'mustard' })]);
    render(<HabitTracker />);
    const scale = await screen.findByRole('radiogroup', { name: 'How was your happiness?' });
    fireEvent.click(within(scale).getByRole('radio', { name: 'Great' }));
    expect(put).toHaveBeenLastCalledWith(`/habits/${ID}/checkins/${today()}`, { value: 5 });
    expect(within(scale).getByRole('radio', { name: 'Great' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getAllByText('😄').length).toBeGreaterThan(1); // the month calendar and the full picture show it too
    fireEvent.click(within(scale).getByRole('radio', { name: 'Great' }));
    expect(del).toHaveBeenCalledWith(`/habits/${ID}/checkins/${today()}`);
  });

  it('logs a past day picked from the day strip, and puts things back if saving fails', async () => {
    serve([habit({ log: { [yesterday()]: 1 } })]);
    put.mockRejectedValueOnce({ response: { data: { error: 'Network down' } } });
    render(<HabitTracker />);

    const done = await screen.findByRole('button', { name: 'Meditate: not done' });
    expect(screen.getByTitle('1 day in a row')).toBeTruthy();
    fireEvent.click(done); // this save fails
    expect(await screen.findByText('Network down')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Meditate: not done' })).toBeTruthy();

    const strip = screen.getByRole('group', { name: 'Choose a day to log' });
    const days = within(strip).getAllByRole('button');
    fireEvent.click(days[days.length - 2]); // yesterday
    expect(screen.getByText(/Logging for/).querySelector('em').textContent).not.toBe('today');
    expect(screen.getByRole('button', { name: 'Back to today' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Meditate: done' }));
    expect(del).toHaveBeenCalledWith(`/habits/${ID}/checkins/${yesterday()}`);
  });

  it('removes a habit after confirming', async () => {
    serve([habit()]);
    render(<HabitTracker />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Meditate' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(del).toHaveBeenCalledWith(`/habits/${ID}`));
    expect(await screen.findByText('Start with one small thing.')).toBeTruthy();
  });
});
