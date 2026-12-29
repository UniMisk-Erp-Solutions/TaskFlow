import { createClient } from '@supabase/supabase-js';
import { sessionStorageAdapter } from './rememberMe';
import { markRealtimeUnavailable, realtimeOff } from './realtimeState';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase env vars. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
}

// Keep the session in localStorage and silently renew the short-lived access token with
// the refresh token, so users stay signed in across browser restarts (up to the
// server-side session limit, 7 days).
// Realtime: if the socket has never connected in this page load and keeps failing, the server has no realtime (a local
// mock API, or a proxy that blocks websockets). Stop retrying then, instead of filling the console with failed
// connections every few seconds; pages fall back to their polling refresh. Once it has connected, drops retry as normal.
const GIVE_UP_AFTER = 3; // failed attempts before any successful connection
const NEVER = 2147483647; // the longest delay setTimeout accepts (about 24 days)
let realtimeConnected = false;

const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  realtime: {
    reconnectAfterMs: (tries) => {
      if (!realtimeConnected && tries >= GIVE_UP_AFTER) {
        if (!realtimeOff()) {
          markRealtimeUnavailable();
          console.info('[Realtime] Not available on this server; live updates fall back to periodic refresh.');
          window.setTimeout(() => supabase.removeAllChannels(), 0);
        }
        return NEVER;
      }
      return [1000, 2000, 5000, 10000][tries - 1] || 10000;
    },
  },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    // Every request reads the session under a lock. The default (5 s) steals a lock that is still held after 5 s, which makes the
    // request that held it fail with "AbortError: Lock broken by another request with the steal option" when the server is slow
    // or many requests start at once (a chat full of images). Wait longer instead; only a truly orphaned lock gets stolen.
    lockAcquireTimeout: 30000,
    // localStorage when "Remember me" is on (the default), sessionStorage when it is off. See rememberMe.js.
    storage: typeof window !== 'undefined' ? sessionStorageAdapter : undefined,
  },
});

// Note the first successful connection (the callbacks list is the client's public hook for socket state changes).
try {
  supabase.realtime.stateChangeCallbacks.open.push(['taskflow-connected', () => { realtimeConnected = true; }]);
} catch {
  realtimeConnected = true; // can't tell, so never give up
}

export default supabase;
