import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ClipboardCheck, Video } from 'lucide-react';
import MobileTabBar from '../MobileTabBar';

vi.mock('../UserAvatar', () => ({ default: () => <span data-testid="avatar" /> }));

const MENU = [
  { id: 'reviews', icon: ClipboardCheck, label: 'Approvals' },
  { id: 'meetings', icon: Video, label: 'Meetings' },
];

function setup(props = {}) {
  const handlers = { onNav: vi.fn(), onNewTask: vi.fn(), onOpenAI: vi.fn(), onSignOut: vi.fn() };
  render(<MobileTabBar page="tasks" menuItems={MENU} profile={{ full_name: 'Kavya Rao' }} chatUnread={3} reviewCount={4} {...handlers} {...props} />);
  return { bar: within(screen.getByRole('navigation', { name: 'App bar' })), ...handlers };
}

describe('MobileTabBar', () => {
  it('has Menu, Tasks, Add, Chat and AI in that order', () => {
    const { bar } = setup();
    expect(bar.getAllByRole('button').map((b) => b.getAttribute('aria-label') || b.textContent)).toEqual(['Menu, 4 waiting', 'List', 'Add a task', 'Chat, 3 unread', 'Open AI Assistant']);
  });

  it('Tasks opens List, Board and Calendar; picking one navigates', () => {
    const { bar, onNav } = setup({ page: 'kanban' });
    fireEvent.click(bar.getByRole('button', { name: 'Board' }));
    const views = within(screen.getByRole('menu', { name: 'Task views' }));
    expect(views.getAllByRole('menuitem').map((b) => b.querySelector('strong').textContent)).toEqual(['List', 'Board', 'Calendar']);
    expect(views.getByRole('menuitem', { name: /Board/ }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(views.getByRole('menuitem', { name: /Calendar/ }));
    expect(onNav).toHaveBeenCalledWith('calender');
  });

  it('Menu lists Home, the other pages with counts, profile and sign out', () => {
    const { bar, onNav, onSignOut } = setup({ page: 'meetings' });
    fireEvent.click(bar.getByRole('button', { name: /^Menu/ }));
    const menu = within(screen.getByRole('menu', { name: 'All pages' }));
    expect(menu.getByRole('menuitem', { name: 'Approvals, 4 waiting' })).toBeTruthy();
    fireEvent.click(menu.getByRole('menuitem', { name: 'Home' }));
    expect(onNav).toHaveBeenCalledWith('tasks');
    fireEvent.click(bar.getByRole('button', { name: /^Menu/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Sign out/ }));
    expect(onSignOut).toHaveBeenCalled();
  });

  it('a tap outside or Escape closes a panel', () => {
    const { bar } = setup();
    fireEvent.click(bar.getByRole('button', { name: /^Menu/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Close menu' }));
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(bar.getByRole('button', { name: 'List' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('the centre button adds a task, AI opens the assistant, Chat goes to chat', () => {
    const { bar, onNewTask, onOpenAI, onNav } = setup();
    fireEvent.click(bar.getByRole('button', { name: 'Add a task' }));
    fireEvent.click(bar.getByRole('button', { name: 'Open AI Assistant' }));
    fireEvent.click(bar.getByRole('button', { name: /^Chat/ }));
    expect(onNewTask).toHaveBeenCalled();
    expect(onOpenAI).toHaveBeenCalled();
    expect(onNav).toHaveBeenCalledWith('chat');
  });
});
