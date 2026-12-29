import { describe, expect, it, vi } from 'vitest';

// The picker is plain logic; keep the Supabase client (which needs server settings) out of the test.
vi.mock('../../supabaseClient', () => ({ default: {} }));
vi.mock('../../AuthContext', () => ({ useAuth: () => ({}) }));

const { pickChatPeople } = await import('../../useChatPeople');

const me = 'me';
const dm = (id, peer, at) => ({ id, type: 'direct', name: null, last_message_at: at, chat_participants: [{ user_id: me }, { user_id: peer }] });
const group = (id, name, at) => ({ id, type: 'group', name, last_message_at: at, chat_participants: [{ user_id: me }] });
const sent = (convId, n) => Array.from({ length: n }, () => ({ conversation_id: convId }));

describe('pickChatPeople', () => {
  it('shows the two most-messaged people, then the latest chat', () => {
    const conversations = [ // newest first
      group('g1', 'General', '2026-12-24T10:00:00Z'),
      dm('d-priya', 'priya', '2026-12-24T09:00:00Z'),
      dm('d-arjun', 'arjun', '2026-12-23T09:00:00Z'),
      dm('d-meera', 'meera', '2026-12-22T09:00:00Z'),
    ];
    const picks = pickChatPeople({ meId: me, conversations, sent: [...sent('d-meera', 9), ...sent('d-arjun', 5), ...sent('d-priya', 1)] });
    expect(picks.map((p) => p.key)).toEqual(['u:meera', 'u:arjun', 'c:g1']);
    expect(picks[2].kind).toBe('general');
  });

  it('skips the latest chat when that person is already shown, and can pick a group', () => {
    const conversations = [
      dm('d-meera', 'meera', '2026-12-24T11:00:00Z'),
      group('g2', 'Design Crew', '2026-12-24T10:00:00Z'),
      dm('d-arjun', 'arjun', '2026-12-23T09:00:00Z'),
    ];
    const picks = pickChatPeople({ meId: me, conversations, sent: [...sent('d-meera', 4), ...sent('d-arjun', 2)] });
    expect(picks.map((p) => p.key)).toEqual(['u:meera', 'u:arjun', 'c:g2']);
    expect(picks[2]).toMatchObject({ kind: 'group', name: 'Design Crew' });
  });

  it('fills in with recent people when there is little history, and never repeats anyone', () => {
    const conversations = [dm('d-tara', 'tara', '2026-12-24T09:00:00Z'), dm('d-neha', 'neha', '2026-12-23T09:00:00Z')];
    const picks = pickChatPeople({ meId: me, conversations, sent: [] });
    expect(picks.map((p) => p.key)).toEqual(['u:tara', 'u:neha']);
    expect(pickChatPeople({ meId: me, conversations: [], sent: [] })).toEqual([]);
  });
});
