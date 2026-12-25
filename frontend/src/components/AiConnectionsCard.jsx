import React, { useEffect, useState } from 'react';
import { Copy, Check, Sparkles } from 'lucide-react';
import api from '../api';
import IntegrationCard from './IntegrationCard';

// Settings → Integrations: the address to paste into ChatGPT, Claude, Cursor and other MCP apps, plus the apps this person has connected.
// The API is the MCP server (POST {VITE_API_URL}/mcp); connecting goes through the /oauth/consent page.

export const MCP_URL = `${String(import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')}/mcp`;

const countPill = { display: 'inline-flex', alignItems: 'center', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600, background: 'rgba(34,197,94,0.12)', color: 'var(--status-success, #16a34a)' };
const small = { fontSize: 13, color: 'var(--tf-muted)', lineHeight: 1.55 };

function when(iso) {
  if (!iso) return 'never';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function AiConnectionsCard({ collapsible = false }) {
  const [apps, setApps] = useState(null);
  const [copied, setCopied] = useState(false);
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    let live = true;
    api.get('/oauth/connections').then((r) => { if (live) setApps(r.data || []); }).catch(() => { if (live) setApps([]); });
    return () => { live = false; };
  }, []);

  async function copy() {
    try { await navigator.clipboard.writeText(MCP_URL); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* clipboard blocked */ }
  }

  async function disconnect(id) {
    setBusyId(id);
    try {
      await api.delete(`/oauth/connections/${id}`);
      setApps((list) => (list || []).filter((a) => a.id !== id));
    } finally { setBusyId(''); }
  }

  return (
    <IntegrationCard
      collapsible={collapsible}
      icon={<Sparkles size={20} />}
      iconStyle={{ background: '#111114', color: '#e4f56c', border: '1px solid var(--tf-border)' }}
      title="AI apps"
      badge={apps?.length > 0 && <span style={countPill}>{apps.length} connected</span>}
      description="Work on your tasks from ChatGPT, Claude, Cursor or any app that supports MCP."
    >
      <div>
        <p style={{ ...small, margin: 0 }}>
          Add this address as a connector (MCP server) in ChatGPT, Claude, Cursor or any app that supports MCP, then sign in.
          The app can then list, create and update your tasks and meetings, with exactly the access your role has.
        </p>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <code style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '9px 12px', borderRadius: 10, border: '1px solid var(--tf-border)', background: 'var(--tf-page)', color: 'var(--tf-text)', fontSize: 13 }}>
            {MCP_URL}
          </code>
          <button type="button" className="btn btn-ghost btn-sm" onClick={copy} aria-label="Copy the MCP server address">
            {copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
      <div>
        <h4 style={{ margin: '0 0 8px', color: 'var(--tf-text)', fontSize: 14, fontWeight: 600 }}>Connected apps</h4>
        {apps === null ? (
          <p style={small}>Loading…</p>
        ) : apps.length === 0 ? (
          <p style={small}>No AI apps are connected.</p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {apps.map((a) => (
              <li key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', border: '1px solid var(--tf-border)', borderRadius: 12 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: 'var(--tf-text)', fontSize: 14, fontWeight: 500 }}>{a.app}</div>
                  <div style={{ ...small, fontSize: 12 }}>Connected {when(a.connected_at)} · last used {when(a.last_used_at)}</div>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" disabled={busyId === a.id} onClick={() => disconnect(a.id)}>
                  {busyId === a.id ? 'Disconnecting…' : 'Disconnect'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </IntegrationCard>
  );
}
