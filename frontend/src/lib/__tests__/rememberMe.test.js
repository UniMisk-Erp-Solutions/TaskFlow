import { describe, it, expect, beforeEach } from 'vitest';
import { getRememberMe, setRememberMe, getRememberedEmail, rememberEmail, sessionStorageAdapter } from '../../rememberMe';

beforeEach(() => { window.localStorage.clear(); window.sessionStorage.clear(); });

describe('remember me', () => {
  it('is on by default and keeps the session in localStorage', () => {
    expect(getRememberMe()).toBe(true);
    sessionStorageAdapter.setItem('sb-session', 'abc');
    expect(window.localStorage.getItem('sb-session')).toBe('abc');
    expect(window.sessionStorage.getItem('sb-session')).toBeNull();
  });

  it('keeps the session in localStorage even if an old "don\'t remember" choice is stored', () => {
    setRememberMe(false);
    sessionStorageAdapter.setItem('sb-session', 'abc');
    expect(window.localStorage.getItem('sb-session')).toBe('abc');
    expect(window.sessionStorage.getItem('sb-session')).toBeNull();
  });

  it('moves a session an older version left in sessionStorage into localStorage', () => {
    window.sessionStorage.setItem('sb-session', 'old');
    expect(sessionStorageAdapter.getItem('sb-session')).toBe('old');
    expect(window.localStorage.getItem('sb-session')).toBe('old');
    expect(window.sessionStorage.getItem('sb-session')).toBeNull();
    sessionStorageAdapter.removeItem('sb-session');
    expect(sessionStorageAdapter.getItem('sb-session')).toBeNull();
  });

  it('remembers the email only while it is ticked', () => {
    rememberEmail('me@work.com', true);
    expect(getRememberedEmail()).toBe('me@work.com');
    setRememberMe(false);
    expect(getRememberedEmail()).toBe('');
    setRememberMe(true);
    rememberEmail('me@work.com', false);
    expect(getRememberedEmail()).toBe('');
  });
});
