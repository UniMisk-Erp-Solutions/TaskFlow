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

const habit = (over = {}) => ({ id: '11111111-1111-1111-1111-111111111111', name: 'Meditate', icon: '🧠', category: 'Mind', catalog_key: 'meditate', position: 0, checkins: [], ...over });

beforeEach(() => { get.mockReset(); post.mockReset(); put.mockReset(); del.mockReset(); });

describe('HabitTracker', () => {
  it('starts empty, then adds a suggested habit found by search and category', async () => {
    get.mockResolvedValue({ data: { habits: [] } });
    post.mockImplementation((_url, body) => Promise.resolve({ data: { ...habit(), ...body, id: '22222222-2222-2222-2222-222222222222', checkins: [] } }));
    render(<HabitTracker />);

    expect(await screen.findByText('Nothing tracked yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Add your first habit/ }));

    const dialog = screen.getByRole('dialog', { name: 'Add a habit' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Category' }));
    fireEvent.click(within(dialog).getByRole('option', { name: 'Home' }));
    fireEvent.change(within(dialog).getByLabelText('Search habits'), { target: { value: 'water' } });
    expect(within(dialog).queryByText('Drink 8 glasses of water')).toBeNull(); // Health, filtered out
    fireEvent.click(within(dialog).getByText('Water the plants'));

    await waitFor(() => expect(post).toHaveBeenCalledWith('/habits', { name: 'Water the plants', icon: '🪴', category: 'Home', catalog_key: 'water-plants' }));
    expect(await within(dialog).findByText('Added')).toBeTruthy();
    fireEvent.click(within(dialog).getByText('Done'));
    expect(screen.getByText('Water the plants')).toBeTruthy();
    expect(screen.getByText('0 of 1')).toBeTruthy();
  });

  it('creates a habit the person types in when nothing matches', async () => {
    get.mockResolvedValue({ data: { habits: [] } });
    post.mockImplementation((_url, body) => Promise.resolve({ data: { ...habit(), ...body, catalog_key: null, checkins: [] } }));
    render(<HabitTracker />);
    fireEvent.click(await screen.findByRole('button', { name: /Add your first habit/ }));
    fireEvent.change(screen.getByLabelText('Search habits'), { target: { value: 'Feed the cat' } });
    fireEvent.click(screen.getByRole('radio', { name: '🌱' }));
    fireEvent.click(screen.getByRole('button', { name: /Create “Feed the cat”/ }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/habits', { name: 'Feed the cat', icon: '🌱', category: 'Custom' }));
  });

  it('ticks today, shows the streak, and undoes the tick if saving fails', async () => {
    const today = dayKey(new Date());
    const yesterday = dayKey(new Date(Date.now() - 86_400_000));
    get.mockResolvedValue({ data: { habits: [habit({ checkins: [yesterday] })] } });
    put.mockResolvedValueOnce({ data: { ok: true } }).mockRejectedValueOnce({ response: { data: { error: 'Network down' } } });
    del.mockResolvedValue({ data: { ok: true } });
    render(<HabitTracker />);

    const days = await screen.findByRole('group', { name: 'Meditate, last 7 days' });
    const buttons = within(days).getAllByRole('button');
    const todayBtn = buttons[buttons.length - 1];
    expect(todayBtn.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(todayBtn);
    expect(todayBtn.getAttribute('aria-pressed')).toBe('true');
    expect(put).toHaveBeenCalledWith(`/habits/${habit().id}/checkins/${today}`);
    expect(screen.getByTitle('2 days in a row')).toBeTruthy();
    expect(screen.getByText('1 of 1')).toBeTruthy();

    fireEvent.click(todayBtn); // untick
    expect(del).toHaveBeenCalledWith(`/habits/${habit().id}/checkins/${today}`);
    await waitFor(() => expect(todayBtn.getAttribute('aria-pressed')).toBe('false'));

    fireEvent.click(todayBtn); // this save fails
    expect(await screen.findByText('Network down')).toBeTruthy();
    expect(todayBtn.getAttribute('aria-pressed')).toBe('false');
  });

  it('removes a habit after confirming', async () => {
    get.mockResolvedValue({ data: { habits: [habit()] } });
    del.mockResolvedValue({ data: { ok: true } });
    render(<HabitTracker />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Meditate' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(del).toHaveBeenCalledWith(`/habits/${habit().id}`));
    expect(await screen.findByText('Nothing tracked yet')).toBeTruthy();
  });
});
