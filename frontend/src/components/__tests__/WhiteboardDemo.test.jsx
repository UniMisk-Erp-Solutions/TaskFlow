import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@excalidraw/excalidraw', () => ({
  Excalidraw: ({ name }) => <div data-testid="canvas">{name}</div>,
  reconcileElements: (a) => a,
  CaptureUpdateAction: { NEVER: 'never' },
  convertToExcalidrawElements: (skeletons) => skeletons.map((s, i) => ({ id: `el-${i}`, version: 1, ...s })),
}));
vi.mock('@excalidraw/excalidraw/index.css', () => ({}));

const query = { select: () => query, eq: () => query, order: () => Promise.resolve({ data: [], error: null }), maybeSingle: () => Promise.resolve({ data: null, error: null }) };
const rpc = vi.fn(() => Promise.resolve({ data: 'main-board', error: null }));
vi.mock('../../supabaseClient', () => ({ default: { rpc: (...a) => rpc(...a), from: () => query, channel: () => ({ on() { return this; }, subscribe() { return this; }, send() {} }), removeChannel: () => {} } }));
vi.mock('../../AuthContext', () => ({ useAuth: () => ({ profile: { id: 'me', full_name: 'Demo Admin' } }) }));
vi.mock('../../ThemeContext', () => ({ useTheme: () => ({ theme: 'light' }) }));

import WhiteboardPage from '../WhiteboardPage';

describe('WhiteboardPage', () => {
  it('explains when the board cannot be opened, and opens a sample board with screens and people', async () => {
    render(<WhiteboardPage />);
    expect(await screen.findByText('This whiteboard isn’t available')).toBeTruthy();
    fireEvent.click(screen.getByText('Open a sample board'));

    expect(await screen.findByRole('tab', { name: /Main/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Feature flow' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Sprint retro' })).toBeTruthy();
    expect(screen.getByText('5 online')).toBeTruthy();
    expect(screen.getByText('Sample, not saved')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'New screen' }));
    expect(screen.getByRole('tab', { name: 'Screen 5' }).getAttribute('aria-selected')).toBe('true');

    fireEvent.click(screen.getByText('Exit sample'));
    expect(await screen.findByText('This whiteboard isn’t available')).toBeTruthy();
  });
});
