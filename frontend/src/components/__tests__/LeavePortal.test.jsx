import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const get = vi.fn();
const post = vi.fn();
const patch = vi.fn();
vi.mock('../../api', () => ({ default: { get: (...a) => get(...a), post: (...a) => post(...a), patch: (...a) => patch(...a), delete: vi.fn() } }));
const auth = vi.hoisted(() => ({ profile: { id: 'u1', full_name: 'Preet Mehta' } }));
vi.mock('../../AuthContext', () => ({ useAuth: () => ({ profile: auth.profile }) }));

import LeavePortal, { formatLeaveDate, leaveTypeLabel } from '../LeavePortal';

const row = (over = {}) => ({ id: 'r1', user_id: 'u1', employee_name: 'Preet Mehta', leave_type: 'sick', is_custom: false, duration: 'single', start_date: '2026-11-10', end_date: '2026-11-10', days: 1, reason: null, status: 'pending', reviewed_by_name: null, review_note: null, ...over });

beforeEach(() => { get.mockReset(); post.mockReset(); patch.mockReset(); auth.profile = { id: 'u1', full_name: 'Preet Mehta' }; });

// GET /leaves returns the rows, GET /leaves/settings returns who approves leave.
const serve = (rows, leave_approval = 'admin') => get.mockImplementation((url) => Promise.resolve({ data: url === '/leaves/settings' ? { leave_approval } : rows }));

describe('LeavePortal', () => {
  it('formats plain dates without a time-zone shift and labels custom types as typed', () => {
    expect(formatLeaveDate('2026-11-10')).toContain('10');
    expect(leaveTypeLabel(row())).toBe('Sick');
    expect(leaveTypeLabel(row({ leave_type: 'Wedding', is_custom: true }))).toBe('Wedding');
  });

  it('lists requests with their status, and lets an employee file a custom multi-day request', async () => {
    get.mockResolvedValue({ data: [row({ status: 'approved', reviewed_by_name: 'Naveena Shah' })] });
    post.mockResolvedValue({ data: row() });
    render(<LeavePortal />);
    expect(await screen.findByText('Approved by Naveena Shah')).toBeTruthy();

    fireEvent.click(screen.getByText('Request leave'));
    expect(screen.queryByDisplayValue('Preet Mehta')).toBeNull(); // no read-only copy of your own name in the form
    fireEvent.click(screen.getByRole('button', { name: 'Leave type' }));
    fireEvent.click(screen.getByRole('option', { name: /Custom/ }));
    fireEvent.change(screen.getByLabelText('Custom type'), { target: { value: 'Wedding' } });
    fireEvent.click(screen.getByText('Multiple days'));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-03' } });
    fireEvent.click(screen.getByText('Submit request'));

    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post.mock.calls[0][0]).toBe('/leaves');
    expect(post.mock.calls[0][1]).toMatchObject({ leave_type: 'custom', custom_type: 'Wedding', duration: 'multi', start_date: '2026-12-01', end_date: '2026-12-03' });
  });

  it('shows approve/reject only to admins', async () => {
    get.mockResolvedValue({ data: [row({ user_id: 'u2', employee_name: 'Meera Joshi' })] });
    const { unmount } = render(<LeavePortal isAdmin />);
    expect(await screen.findByText('Approve')).toBeTruthy();
    fireEvent.click(screen.getByText('Approve'));
    await waitFor(() => expect(patch).toHaveBeenCalledWith('/leaves/r1', { status: 'approved' }));
    unmount();

    get.mockResolvedValue({ data: [row()] });
    render(<LeavePortal />);
    await screen.findByText('Cancel request');
    expect(screen.queryByText('Approve')).toBeNull();
  });

  it('summarises leave per employee for admins and filters by month, type and person', async () => {
    get.mockResolvedValue({ data: [
      row({ id: 'a', user_id: 'u1', employee_name: 'Preet Mehta', leave_type: 'sick', duration: 'multi', start_date: '2026-10-05', end_date: '2026-10-06', days: 2, status: 'approved' }),
      row({ id: 'b', user_id: 'u1', employee_name: 'Preet Mehta', leave_type: 'half day', start_date: '2026-10-10', end_date: '2026-10-10', status: 'approved' }),
      row({ id: 'c', user_id: 'u2', employee_name: 'Meera Joshi', leave_type: 'exam', start_date: '2026-11-02', end_date: '2026-11-02', status: 'approved' }),
      row({ id: 'd', user_id: 'u2', employee_name: 'Meera Joshi', leave_type: 'trip', start_date: '2026-11-20', end_date: '2026-11-20', status: 'pending' }),
    ] });
    const { container } = render(<LeavePortal isAdmin />);
    await screen.findByText('Approve'); // list loaded
    fireEvent.click(screen.getByRole('button', { name: /Summary/ }));

    const tiles = () => [...container.querySelectorAll('.tf-ls-tiles b')].map((b) => b.textContent);
    expect(tiles()).toEqual(['3', '3.5', '2']); // approved only: 3 requests, 2 + 0.5 + 1 days, 2 people
    expect(screen.getByText('Preet Mehta').closest('article').textContent).toMatch(/2 requests · 2\.5 days/);

    fireEvent.click(screen.getByRole('button', { name: 'Filter by month' }));
    fireEvent.click(screen.getByRole('option', { name: 'October 2026' }));
    expect(tiles()).toEqual(['2', '2.5', '1']);

    fireEvent.click(screen.getByRole('button', { name: 'Filter by leave type' }));
    fireEvent.click(screen.getByRole('option', { name: 'Half day' }));
    expect(tiles()).toEqual(['1', '0.5', '1']);

    fireEvent.click(screen.getByRole('button', { name: 'Which requests to count' }));
    fireEvent.click(screen.getByRole('option', { name: 'All requests' }));
    fireEvent.click(screen.getByRole('button', { name: 'Filter by month' }));
    fireEvent.click(screen.getByRole('option', { name: 'All time' }));
    fireEvent.click(screen.getByRole('button', { name: 'Filter by leave type' }));
    fireEvent.click(screen.getByRole('option', { name: 'Trip' }));
    expect(tiles()).toEqual(['1', '1', '1']); // the pending trip now counts
  });

  it('only offers the summary to admins and managers', async () => {
    get.mockResolvedValue({ data: [row()] });
    const { unmount } = render(<LeavePortal />);
    await screen.findByText('Cancel request');
    expect(screen.queryByRole('button', { name: /Summary/ })).toBeNull();
    unmount();
    render(<LeavePortal canSummary />);
    await screen.findByText('Cancel request');
    expect(screen.getByRole('button', { name: /Summary/ })).toBeTruthy();
  });

  it('shows leave on the calendar and lists a day\'s requests when it is tapped', async () => {
    const d = new Date();
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    get.mockResolvedValue({ data: [row({ leave_type: 'late coming', start_date: iso, end_date: iso, reason: 'Traffic' })] });
    render(<LeavePortal />);
    await screen.findByText('Cancel request'); // list view first
    fireEvent.click(screen.getByRole('button', { name: /Calendar/ }));

    expect(screen.queryByText('Cancel request')).toBeNull(); // cards only appear once a day is picked
    expect(screen.getByTitle(/Late coming \(Pending\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('gridcell', { name: new RegExp(`^${d.getDate()} .*1 leave request`) }));
    expect(await screen.findByText('Traffic')).toBeTruthy();
    expect(screen.getByText('Cancel request')).toBeTruthy();
  });

  it('filters the list by when the leave happens: earlier, today or coming up', async () => {
    const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
    get.mockResolvedValue({ data: [
      row({ id: 'a', employee_name: 'Past Person', start_date: day(-5), end_date: day(-5) }),
      row({ id: 'b', employee_name: 'Today Person', start_date: day(0), end_date: day(0) }),
      row({ id: 'c', employee_name: 'Future Person', start_date: day(6), end_date: day(6) }),
    ] });
    render(<LeavePortal isAdmin />);
    expect(await screen.findByText('Past Person')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Coming up' }));
    expect(screen.queryByText('Past Person')).toBeNull();
    expect(screen.queryByText('Today Person')).toBeNull();
    expect(screen.getByText('Future Person')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'On today' }));
    expect(screen.getByText('Today Person')).toBeTruthy();
    expect(screen.queryByText('Future Person')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Earlier' }));
    expect(screen.getByText('Past Person')).toBeTruthy();
    expect(screen.queryByText('Today Person')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Rejected/ })); // status is picked with the stat tiles
    expect(screen.queryByText('Past Person')).toBeNull();
  });

  it('shows 30 sample requests with ?demo-leaves, without calling the server, and approves them locally', async () => {
    window.history.replaceState(null, '', '/?demo-leaves');
    try {
      const { container } = render(<LeavePortal isAdmin />);
      expect(await screen.findByText(/Showing 30 sample leave requests/)).toBeTruthy();
      expect(get).not.toHaveBeenCalled();
      expect(container.querySelectorAll('.tf-lr')).toHaveLength(30);
      const pendingBefore = container.querySelectorAll('.tf-lr.is-pending').length;
      expect(pendingBefore).toBeGreaterThan(0);
      fireEvent.click(screen.getAllByText('Approve')[0]);
      await waitFor(() => expect(container.querySelectorAll('.tf-lr.is-pending')).toHaveLength(pendingBefore - 1));
      expect(patch).not.toHaveBeenCalled();
      fireEvent.change(screen.getByLabelText('Search leave requests'), { target: { value: 'Kabir' } });
      expect([...container.querySelectorAll('.tf-lr-name')].every((n) => n.textContent === 'Kabir Singh')).toBe(true);
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('lets a manager review their team’s leave and pass it on to an admin when the setting asks for it', async () => {
    auth.profile = { id: 'm1', full_name: 'Rahul Mehta', role: 'manager' };
    serve([
      row({ id: 'r1', user_id: 'u2', employee_name: 'Arjun Nair', review_stage: 'manager' }),
      row({ id: 'r2', user_id: 'u3', employee_name: 'Isha Gupta', start_date: '2026-11-12', end_date: '2026-11-12', review_stage: 'admin', manager_reviewed_by_name: 'Rahul Mehta' }),
    ], 'manager_then_admin');
    patch.mockResolvedValue({ data: {} });
    render(<LeavePortal canSummary />);
    expect(await screen.findByText('Waiting for your review')).toBeTruthy();
    expect(screen.getByText('Approved by Rahul Mehta · waiting for an admin')).toBeTruthy();
    // Only the request still at the manager step can be decided here.
    expect(screen.getAllByText('Approve, send to admin')).toHaveLength(1);
    expect(screen.getAllByText('Reject')).toHaveLength(1);
    fireEvent.click(screen.getByText('Approve, send to admin'));
    await waitFor(() => expect(patch).toHaveBeenCalledWith('/leaves/r1', { status: 'approved' }));
    expect(await screen.findByText(/with an admin for the final approval/)).toBeTruthy();
  });

  it('keeps managers read-only while leave is admin-only', async () => {
    auth.profile = { id: 'm1', full_name: 'Rahul Mehta', role: 'manager' };
    serve([row({ user_id: 'u2', employee_name: 'Arjun Nair', review_stage: 'admin' })], 'admin');
    render(<LeavePortal canSummary />);
    await screen.findByText('Arjun Nair');
    expect(screen.queryByText('Approve')).toBeNull();
    expect(screen.queryByText('Approve, send to admin')).toBeNull();
    expect(screen.queryByText('Approval settings')).toBeNull();
  });

  it('lets an admin choose who approves leave', async () => {
    auth.profile = { id: 'a1', full_name: 'Demo Admin', role: 'admin' };
    serve([], 'admin');
    patch.mockResolvedValue({ data: { leave_approval: 'manager' } });
    render(<LeavePortal isAdmin />);
    fireEvent.click(await screen.findByText('Approval settings'));
    expect(screen.getByRole('radio', { name: /Admin only/ }).checked).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: /Manager approves/ }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith('/leaves/settings', { leave_approval: 'manager' }));
    expect(await screen.findByText('Leave approval set to “Manager approves”.')).toBeTruthy();
  });
});
