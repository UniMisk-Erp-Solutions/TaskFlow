import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';

const get = vi.fn();
const patch = vi.fn();
vi.mock('../api', () => ({ default: { get: (...a) => get(...a), patch: (...a) => patch(...a), post: vi.fn(), delete: vi.fn() } }));
const auth = vi.hoisted(() => ({ n: 0 }));
vi.mock('../AuthContext', () => ({ useAuth: () => ({ user: { id: `u${auth.n}` } }) }));

let phone = false;
function setPhone(value) {
  phone = value;
  window.matchMedia = (q) => ({ media: q, matches: phone, addEventListener: () => {}, removeEventListener: () => {} });
}

import DashboardTilesSettings from '../components/DashboardTilesSettings';
import { useGlanceTiles, cleanLayouts } from '../dashboardTiles';

function Glance({ board }) {
  return <ul aria-label="glance">{useGlanceTiles(board).map((t) => <li key={t.id}>{t.label}</li>)}</ul>;
}
const glanceLabels = () => within(screen.getByRole('list', { name: 'glance' })).queryAllByRole('listitem').map((li) => li.textContent);
const pick = (name) => screen.getByRole('switch', { name });

beforeEach(() => {
  auth.n += 1; // a fresh signed-in user per test, so the shared store starts empty
  window.localStorage.clear();
  get.mockReset().mockResolvedValue({ data: {} });
  patch.mockReset().mockResolvedValue({ data: {} });
  setPhone(false);
});

describe('dashboard at a glance', () => {
  it('hides a box everywhere when phone and desktop share one set', () => {
    render(<><DashboardTilesSettings board="admin" /><Glance board="admin" /></>);
    expect(glanceLabels()).toHaveLength(8);
    fireEvent.click(pick('Team members'));
    expect(pick('Team members')).toHaveAttribute('aria-checked', 'false');
    expect(glanceLabels()).not.toContain('Team members');
    expect(screen.getByText('Showing 7 of 8 on every screen.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Show all everywhere/ }));
    expect(glanceLabels()).toHaveLength(8);
  });

  it('keeps a separate phone set when the switch is on', () => {
    setPhone(true);
    render(<><DashboardTilesSettings board="employee" /><Glance board="employee" /></>);
    fireEvent.click(screen.getByRole('switch', { name: 'Different boxes on phone' }));
    // On a phone it starts on the Phone tab; hiding here leaves desktop alone.
    expect(screen.getByRole('button', { name: /Phone/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(pick('Completed'));
    expect(glanceLabels()).toEqual(['My tasks', 'Pending', 'Overdue']);
    fireEvent.click(screen.getByRole('button', { name: /Desktop/ }));
    expect(pick('Completed')).toHaveAttribute('aria-checked', 'true');
    // Turning the switch off goes back to one set: everything shows again on the phone.
    fireEvent.click(screen.getByRole('switch', { name: 'Different boxes on phone' }));
    expect(glanceLabels()).toEqual(['My tasks', 'Pending', 'Completed', 'Overdue']);
  });

  it('saves to this browser and to the server', async () => {
    vi.useFakeTimers();
    try {
      render(<DashboardTilesSettings board="manager" />);
      fireEvent.click(pick('My tasks'));
      const key = Object.keys(window.localStorage).find((k) => k.startsWith('tf-dashboard-tiles:'));
      expect(JSON.parse(window.localStorage.getItem(key)).manager.desktop).toEqual(['my-tasks']);
      await act(async () => { vi.advanceTimersByTime(600); });
      expect(patch).toHaveBeenCalledWith('/notifications/preferences', { dashboard_tiles: { manager: { split: false, desktop: ['my-tasks'], phone: [] } } });
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops anything that is not a known board or a tile id', () => {
    expect(cleanLayouts({ admin: { split: 'yes', desktop: ['team-members', 'BAD ID', 4, 'team-members'] }, hacker: {} }))
      .toEqual({ admin: { split: false, desktop: ['team-members'], phone: [] } });
    expect(cleanLayouts([])).toEqual({});
  });
});
