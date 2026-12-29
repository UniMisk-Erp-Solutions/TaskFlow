/**
 * Lets other parts of the app (the faces next to "Chat" in the sidebar) open a particular conversation.
 * The request is kept until the chat page takes it, so it works whether or not the chat page is already open.
 */
let pending = null;

export function requestOpenChat(conversationId) {
  if (!conversationId) return;
  pending = conversationId;
  window.dispatchEvent(new CustomEvent('taskflow:open-chat', { detail: { id: conversationId } }));
}

/** The conversation waiting to be opened, if any; taking it clears it. */
export function takeOpenChatRequest() {
  const id = pending;
  pending = null;
  return id;
}
