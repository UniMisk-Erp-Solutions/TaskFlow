import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const post = vi.fn();
vi.mock('../api', () => ({ default: { get: vi.fn(), post: (...a) => post(...a) } }));
const refreshProfile = vi.fn();
vi.mock('../AuthContext', () => ({ useAuth: () => ({ profile: { full_name: 'Asha Rao' }, refreshProfile, signOut: vi.fn() }) }));

import Onboarding from '../Onboarding';

beforeEach(() => {
  post.mockReset();
  refreshProfile.mockReset();
  post.mockImplementation((url) => Promise.resolve({ data: url === '/auth/onboarding' ? { status: 'active' } : { ok: true } }));
});

function verifyPhone() {
  fireEvent.change(screen.getByPlaceholderText('Mobile number'), { target: { value: '9876543210' } });
  fireEvent.click(screen.getByText('Send code on WhatsApp'));
}

describe('Onboarding', () => {
  it('asks what TaskFlow is for first, with a short explanation of each choice', () => {
    render(<MemoryRouter><Onboarding /></MemoryRouter>);
    expect(screen.getByText('What will you use TaskFlow for?')).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Personal/ }).textContent).toMatch(/habits/);
    expect(screen.getByRole('radio', { name: /Organisation/ }).textContent).toMatch(/team/);
    expect(screen.getByRole('button', { name: 'Continue' }).disabled).toBe(true);
  });

  it('personal: after the phone is verified it sets up a personal space straight away', async () => {
    render(<MemoryRouter><Onboarding /></MemoryRouter>);
    fireEvent.click(screen.getByRole('radio', { name: /Personal/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    verifyPhone();
    fireEvent.change(await screen.findByPlaceholderText('• • • •'), { target: { value: '1234' } });
    fireEvent.click(screen.getByText('Verify and open my space'));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/auth/onboarding', { phone: '919876543210', mode: 'personal' }));
    expect(refreshProfile).toHaveBeenCalled();
    expect(screen.queryByText('How is your team organised?')).toBeNull();
  });

  it('organisation: creating one asks for the hierarchy and sends it', async () => {
    render(<MemoryRouter><Onboarding /></MemoryRouter>);
    fireEvent.click(screen.getByRole('radio', { name: /Organisation/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    verifyPhone();
    fireEvent.change(await screen.findByPlaceholderText('• • • •'), { target: { value: '1234' } });
    fireEvent.click(screen.getByText('Verify'));
    fireEvent.click(await screen.findByText('Create organization'));
    fireEvent.change(screen.getByPlaceholderText('Organization name'), { target: { value: 'Acme' } });

    expect(screen.getByRole('radio', { name: 'Admin → Manager → Employee' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Admin → Employee' }));
    fireEvent.click(screen.getByText('Create workspace'));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/auth/onboarding', { phone: '919876543210', mode: 'create', orgName: 'Acme', hierarchy: 'admin_employee' }));
  });
});
