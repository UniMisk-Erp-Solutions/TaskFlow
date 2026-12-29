import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TeamVenn, NewUserForm } from '../TeamVenn';

const p = (id, full_name) => ({ id, full_name, email: `${id}@x.test` });
const teams = [
  { id: 't1', name: 'Design', members: [p('a', 'Sara Khan'), p('b', 'Vikram Iyer'), p('s', 'Neha Joshi')] },
  { id: 't2', name: 'Growth', members: [p('c', 'Mira Patel'), p('s', 'Neha Joshi')] },
];

describe('TeamVenn', () => {
  it('draws one circle per team, puts shared people in the overlap once, and lists people without a team', () => {
    const { container } = render(<TeamVenn teams={teams} people={[p('z', 'Zed Lone')]} />);
    expect(container.querySelectorAll('.tf-venn-circle')).toHaveLength(2);
    expect(container.querySelectorAll('.tf-venn-face.is-shared:not(.is-key)')).toHaveLength(1);
    expect(screen.getByLabelText('Neha Joshi').className).toContain('is-shared');
    expect(container.querySelectorAll('.tf-venn-slot')).toHaveLength(4); // 4 different people
    expect(screen.getByText(/5 people · 2 teams · 1 in more than one team/)).toBeTruthy();
    expect(container.querySelectorAll('.tf-bub')).toHaveLength(0); // shared teams are one overlapping group
    expect(screen.getByText('Not in a team yet')).toBeTruthy();
  });

  it('draws separate bubbles, with no overlap, when no one is in two teams', () => {
    const apart = [
      { id: 't1', name: 'Design', members: [p('a', 'Sara Khan'), p('b', 'Vikram Iyer')] },
      { id: 't2', name: 'Growth', members: [p('c', 'Mira Patel')] },
    ];
    const { container } = render(<TeamVenn teams={apart} />);
    expect(container.querySelectorAll('.tf-venn-circle')).toHaveLength(0);
    expect(container.querySelectorAll('.tf-bub')).toHaveLength(2);
    expect(screen.getByText(/no one is in two teams/)).toBeTruthy();
    const design = screen.getByRole('group', { name: 'Design, 2 members' });
    fireEvent.click(design); // tap to grow on touch screens
    expect(design.className).toContain('is-open');
  });

  it('shows a friendly empty state without teams', () => {
    render(<TeamVenn teams={[]} />);
    expect(screen.getByText('No teams yet')).toBeTruthy();
  });
});

describe('NewUserForm', () => {
  it('checks the fields, sends the chosen team and shows the sign-in details afterwards', async () => {
    const onCreate = vi.fn().mockResolvedValue({ full_name: 'Jane Doe' });
    render(<NewUserForm teams={teams} onBack={() => {}} onCreate={onCreate} />);
    fireEvent.click(screen.getByText('Add user'));
    expect(screen.getByRole('alert').textContent).toMatch(/valid email/);
    expect(onCreate).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText('Jane Doe'), { target: { value: 'Jane Doe' } });
    fireEvent.change(screen.getByPlaceholderText('jane@company.com'), { target: { value: 'jane@company.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret12' } });
    fireEvent.click(screen.getByRole('radio', { name: /Growth/ }));
    expect(screen.getByText(/Joins/).textContent).toMatch(/Growth · 3 people/);
    fireEvent.click(screen.getByText('Add user'));

    await waitFor(() => expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ fullName: 'Jane Doe', email: 'jane@company.com', password: 'secret12', team_id: 't2' })));
    expect(await screen.findByText('Jane Doe is ready to sign in')).toBeTruthy();
    expect(screen.getByText('secret12')).toBeTruthy();
  });
});
