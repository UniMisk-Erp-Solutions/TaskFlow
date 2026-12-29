// Whether realtime (websocket) updates are in use. Kept apart from supabaseClient.js so code and tests can ask without
// importing (or mocking) the client. supabaseClient.js marks it unavailable when the server turns out to have no realtime.
let gaveUp = false;

/** True when realtime is switched off (VITE_DISABLE_REALTIME=true) or the server turned out not to offer it. */
export function realtimeOff() {
  return import.meta.env.VITE_DISABLE_REALTIME === 'true' || gaveUp;
}

export function markRealtimeUnavailable() {
  gaveUp = true;
}
