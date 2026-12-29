import React, { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldCheck, AlertCircle } from 'lucide-react';
import { useAuth } from './AuthContext';
import api from './api';

// "Allow ChatGPT / Claude / … to use your TaskFlow?" — the page an AI app sends people to when they connect TaskFlow's MCP server.
// The API's /oauth/authorize creates the request and sends the browser here with ?request=<id>; Allow or Deny goes back to
// the API, which answers with the address to return to (the AI app, with a one-time code or an error).

const card = { width: '100%', maxWidth: 460, background: 'var(--tf-panel)', border: '1px solid var(--tf-border)', borderRadius: 16, padding: 28 };
const muted = { fontSize: 14, color: 'var(--tf-muted)', lineHeight: 1.55 };

const ABILITIES = [
  'See the tasks, meetings, projects and people you can see',
  'Create and update tasks and meetings, and move tasks through review',
  'Only what your role allows: it acts as you, never as anyone else',
];

export default function OAuthConsent() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const requestId = new URLSearchParams(location.search).get('request') || '';
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    if (!user || !requestId) return;
    let live = true;
    api.get(`/oauth/request/${encodeURIComponent(requestId)}`)
      .then((r) => { if (live) setInfo(r.data); })
      .catch((e) => { if (live) setError(e?.response?.data?.error || 'This connection request could not be loaded.'); });
    return () => { live = false; };
  }, [user, requestId]);

  if (loading) return null;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;

  async function decide(decision) {
    setBusy(decision);
    setError('');
    try {
      const r = await api.post('/oauth/approve', { request_id: requestId, decision });
      window.location.assign(r.data.redirect_to);
    } catch (e) {
      setError(e?.response?.data?.error || 'Something went wrong. Please try again.');
      setBusy('');
    }
  }

  const app = info?.client_name || 'This app';
  return (
    <div style={{ minHeight: 'calc(100vh / var(--tf-zoom, 1))', background: 'var(--tf-page)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <img src="/logo-mark.png" alt="" width={30} height={30} style={{ width: 30, height: 30, borderRadius: 8 }} />
        <span style={{ fontSize: 19, fontWeight: 600, color: 'var(--tf-text)' }}>TaskFlow</span>
      </div>

      <div style={card}>
        {!requestId || (error && !info) ? (
          <div style={{ textAlign: 'center' }}>
            <AlertCircle size={36} strokeWidth={1.6} style={{ color: '#ef4444', marginBottom: 12 }} />
            <h1 style={{ fontSize: 20, fontWeight: 600, color: 'var(--tf-text)', margin: 0 }}>Connection link expired</h1>
            <p style={{ ...muted, marginTop: 8 }}>{error || 'This link is missing its request.'} Go back to the app you were connecting and try again.</p>
          </div>
        ) : !info ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 24 }}><span className="spinner" style={{ width: 22, height: 22 }} /></div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14, color: 'var(--color-primary)' }}>
              <ShieldCheck size={40} strokeWidth={1.6} />
            </div>
            <h1 style={{ fontSize: 20, fontWeight: 600, color: 'var(--tf-text)', margin: 0, textAlign: 'center' }}>
              Allow {app} to use your TaskFlow?
            </h1>
            <p style={{ ...muted, marginTop: 8, textAlign: 'center' }}>
              Signed in as <strong style={{ color: 'var(--tf-text)' }}>{info.user?.email || info.user?.name}</strong>
              {info.user?.role ? ` (${info.user.role})` : ''}. It will return to <strong style={{ color: 'var(--tf-text)' }}>{info.redirect_host}</strong>.
            </p>
            <ul style={{ ...muted, margin: '18px 0 0', paddingLeft: 20, display: 'grid', gap: 6 }}>
              {ABILITIES.map((a) => <li key={a}>{a}</li>)}
            </ul>
            <p style={{ ...muted, fontSize: 13, marginTop: 14 }}>
              Only allow apps you trust. You can disconnect it at any time from your Profile page.
            </p>
            {error && <p role="alert" style={{ fontSize: 13, color: '#ef4444', marginTop: 10 }}>{error}</p>}
            <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
              <button className="btn btn-ghost" style={{ flex: 1, justifyContent: 'center' }} disabled={!!busy} onClick={() => decide('deny')}>
                {busy === 'deny' ? <span className="spinner" style={{ width: 15, height: 15 }} /> : 'Deny'}
              </button>
              <button className="btn btn-primary" style={{ flex: 1, justifyContent: 'center' }} disabled={!!busy} onClick={() => decide('allow')}>
                {busy === 'allow' ? <span className="spinner" style={{ width: 15, height: 15 }} /> : 'Allow'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
