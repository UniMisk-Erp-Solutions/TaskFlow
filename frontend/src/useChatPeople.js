import { useCallback, useEffect, useState } from 'react';
import supabase from './supabaseClient';
import { useAuth } from './AuthContext';
import { demoChatClient, isChatDemo, setDemoChatUser } from './components/chatDemoData';
import { realtimeOff } from './realtimeState';

const db = () => (isChatDemo() ? demoChatClient : supabase);

/** How far back "most contacted" looks. */
const WINDOW_DAYS = 30;

/**
 * Picks the faces shown next to "Chat" in the sidebar, from the messages the user can already read:
 * the two people they message most often (direct chats, last 30 days), then the chat they used most recently,
 * which may also be General or a group. Nobody appears twice.
 *
 * `conversations` are rows with `{ id, type, name, last_message_at, chat_participants: [{ user_id }] }`, newest first;
 * `sent` are the user's own messages `{ conversation_id }`. Returns up to three
 * `{ key, kind: 'person' | 'general' | 'group', convId, userId?, name? }`.
 */
export function pickChatPeople({ meId, conversations = [], sent = [] }) {
  const peerOf = (c) => (c?.type === 'direct' ? c.chat_participants?.find((p) => p.user_id !== meId)?.user_id : null);
  const byId = new Map(conversations.map((c) => [c.id, c]));

  // How many messages the user sent to each person.
  const counts = new Map();
  sent.forEach((m) => {
    const peer = peerOf(byId.get(m.conversation_id));
    if (peer) counts.set(peer, (counts.get(peer) || 0) + 1);
  });
  // Most messages first; a tie goes to the person they talked to more recently.
  const recency = new Map();
  const convOf = new Map(); // each person's direct chat
  conversations.forEach((c, i) => { const p = peerOf(c); if (p && !recency.has(p)) { recency.set(p, i); convOf.set(p, c.id); } });
  const frequent = [...counts.keys()].sort((a, b) => (counts.get(b) - counts.get(a)) || (recency.get(a) - recency.get(b)));
  // Not enough history yet: fill with the people they chatted with most recently.
  [...recency.keys()].forEach((p) => { if (!frequent.includes(p)) frequent.push(p); });

  const picks = frequent.slice(0, 2).map((userId) => ({ key: `u:${userId}`, kind: 'person', userId, convId: convOf.get(userId) }));
  const taken = new Set(picks.map((p) => p.key));

  // The latest chat, of any kind, that is not already shown.
  for (const c of conversations) {
    const peer = peerOf(c);
    let pick = null;
    if (peer) pick = { key: `u:${peer}`, kind: 'person', userId: peer, convId: c.id };
    else if (c.type === 'group') pick = { key: `c:${c.id}`, kind: c.name === 'General' ? 'general' : 'group', name: c.name || 'Group', convId: c.id };
    if (pick && !taken.has(pick.key)) { picks.push(pick); break; }
  }
  return picks;
}

/** The sidebar's chat faces, kept fresh like the unread badge (new message, chat read, every minute). */
export function useChatPeople(enabled = true) {
  const { profile } = useAuth() || {};
  const meId = profile?.id;
  const [people, setPeople] = useState([]);
  if (isChatDemo()) setDemoChatUser(profile);

  const refresh = useCallback(async () => {
    if (!meId) return;
    try {
      const since = new Date(Date.now() - WINDOW_DAYS * 86400000).toISOString();
      const [{ data: convs }, { data: sent }] = await Promise.all([
        db().from('chat_conversations').select('id, type, name, last_message_at, chat_participants(user_id)').order('last_message_at', { ascending: false }),
        db().from('chat_messages').select('conversation_id').eq('sender_id', meId).gte('created_at', since).order('created_at', { ascending: false }).limit(2000),
      ]);
      const picks = pickChatPeople({ meId, conversations: Array.isArray(convs) ? convs : [], sent: Array.isArray(sent) ? sent : [] });
      const ids = picks.filter((p) => p.userId).map((p) => p.userId);
      let profiles = [];
      if (ids.length) {
        // '*' so the stored stick figure and photo come along when those columns exist.
        const { data } = await db().from('profiles').select('*').in('id', ids);
        profiles = Array.isArray(data) ? data : [];
      }
      const byId = new Map(profiles.map((p) => [p.id, p]));
      setPeople(picks.map((p) => (p.userId ? { ...p, profile: byId.get(p.userId) || { id: p.userId } } : p)));
    } catch {
      /* keep the last faces */
    }
  }, [meId]);

  useEffect(() => {
    if (!enabled || !meId) return undefined;
    refresh();
    // A busy chat can send many messages a second: look again once things settle, not on every one.
    let wait = 0;
    const soon = () => { window.clearTimeout(wait); wait = window.setTimeout(refresh, 1500); };
    const timer = window.setInterval(() => { if (!document.hidden) refresh(); }, 60000);
    window.addEventListener('taskflow:chat-read', refresh);
    let channel = null;
    if (!realtimeOff()) {
      channel = db()
        .channel(`taskflow:chat-people:${Math.random().toString(36).slice(2)}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, soon)
        .subscribe();
    }
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(wait);
      window.removeEventListener('taskflow:chat-read', refresh);
      if (channel) db().removeChannel(channel);
    };
  }, [enabled, meId, refresh]);

  return people;
}
