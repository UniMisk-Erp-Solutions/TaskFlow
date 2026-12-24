import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Check } from 'lucide-react';
import { useAuth } from '../AuthContext';
import api from '../api';
import { useBilling } from '../BillingContext';
import { planSummary, usePlanWithFallback } from '../useWorkspacePlan';
import { PLAN_DETAILS } from '../lib/planDetails';
import AiConnectionsCard from './AiConnectionsCard';
import UserAvatar from './UserAvatar';
import AvatarCropper from './AvatarCropper';

const fieldStyle = {
  width: '100%',
  border: '1px solid var(--tf-border)',
  borderRadius: 11,
  background: 'var(--tf-page)',
  color: 'var(--tf-text)',
  padding: '11px 13px',
  font: 'inherit',
  outlineColor: 'var(--color-primary)',
};

/** The workspace's plan with its price and what it includes. Uses the server's billing status; if that is not available yet it reads the plan itself. */
function PlanCard({ billing, orgId }) {
  const key = usePlanWithFallback(billing, orgId);
  const info = key ? PLAN_DETAILS[key] : null;
  if (!info) return null;
  const status = billing ? planSummary(billing) : info.name;
  const warn = billing?.status === 'expired';
  return (
    <div style={{ border: '1px solid var(--tf-border)', borderRadius: 18, background: 'var(--tf-panel)', padding: 24, marginTop: 18 }} aria-labelledby="profile-plan-heading">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingBottom: 17, borderBottom: '1px solid var(--tf-border)', marginBottom: 20 }}>
        <h3 id="profile-plan-heading" style={{ margin: 0, color: 'var(--tf-text)', fontSize: 16, fontWeight: 600 }}>Your plan</h3>
        <Link to="/pricing" className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }}>View all plans</Link>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 28, alignItems: 'flex-start' }}>
        <div style={{ minWidth: 200 }}>
          <div style={{ color: 'var(--tf-text)', fontSize: 22, fontWeight: 650 }}>{info.name}</div>
          <div style={{ color: warn ? 'var(--status-danger)' : 'var(--tf-muted)', fontSize: 13, marginTop: 4 }}>{status}</div>
          <div style={{ marginTop: 14, color: 'var(--tf-text)', fontSize: 30, fontWeight: 650, letterSpacing: '-0.02em' }}>{info.price}</div>
          <div style={{ color: 'var(--tf-muted)', fontSize: 12 }}>{info.priceNote}</div>
          <div style={{ color: 'var(--tf-muted)', fontSize: 13, marginTop: 12, maxWidth: 260, lineHeight: 1.5 }}>{info.pitch}</div>
        </div>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10, flex: '1 1 260px' }}>
          {info.features.map((feature) => (
            <li key={feature} style={{ display: 'flex', alignItems: 'flex-start', gap: 9, color: 'var(--tf-text)', fontSize: 14 }}>
              <Check size={16} color="var(--status-success)" style={{ marginTop: 2, flexShrink: 0 }} /> {feature}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Detail({ label, value }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, padding: '12px 0', borderBottom: '1px solid var(--tf-border)' }}>
      <span style={{ color: 'var(--tf-muted)', fontSize: 13 }}>{label}</span>
      <span style={{ color: 'var(--tf-text)', fontSize: 14, fontWeight: 500, textAlign: 'right', overflowWrap: 'anywhere' }}>{value || 'Not provided'}</span>
    </div>
  );
}

/** The photo at the top of the profile card, with buttons to change or remove it. */
function AvatarEditor({ profile, onChanged }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [file, setFile] = useState(null); // picked, waiting for the crop

  function pick(event) {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    if (!chosen) return;
    if (!chosen.type.startsWith('image/')) { setError('Choose an image file.'); return; }
    setError('');
    setFile(chosen);
  }

  async function upload(image) {
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/auth/me/avatar', { image });
      // A server without the photo route can still answer "OK"; only a returned address means the photo was saved.
      if (!data?.avatar_url) throw new Error('The server did not save the photo. It may not have the latest update yet.');
      await onChanged();
      setFile(null);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Could not upload the photo.');
      setFile(null);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await api.delete('/auth/me/avatar');
      await onChanged();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not remove the photo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginBottom: 14 }}>
      <button type="button" className="tf-profile-photo" onClick={() => input.current?.click()} disabled={busy} aria-label={profile?.avatar_url ? 'Change photo' : 'Add a photo'} title={profile?.avatar_url ? 'Change photo' : 'Add a photo'}>
        <UserAvatar profile={profile} size={88} className="tf-profile-avatar" style={{ fontSize: 32, color: 'var(--color-primary)' }} />
        <span className="tf-profile-photo-badge" aria-hidden="true">{busy ? <span className="spinner" style={{ width: 12, height: 12 }} /> : <Camera size={14} />}</span>
      </button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} hidden />
      <AvatarCropper file={file} busy={busy} onCancel={() => setFile(null)} onDone={upload} />
      <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 10 }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => input.current?.click()} disabled={busy}>
          {profile?.avatar_url ? 'Change photo' : 'Add photo'}
        </button>
        {profile?.avatar_url && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={remove} disabled={busy}>Remove</button>
        )}
      </div>
      {error && <div role="alert" style={{ marginTop: 8, fontSize: 12, color: 'var(--status-danger)' }}>{error}</div>}
    </div>
  );
}

export default function ProfilePage() {
  const { profile, refreshProfile } = useAuth();
  const { billing } = useBilling();
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    setFullName(profile?.full_name || '');
    setPhone(profile?.phone || '');
  }, [profile?.full_name, profile?.phone]);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await api.patch('/auth/me', { fullName: fullName.trim(), phone: phone.trim() });
      await refreshProfile();
      setMessage({ type: 'success', text: 'Your profile was updated.' });
    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.error || 'Could not update your profile. Please try again.' });
    } finally {
      setSaving(false);
    }
  }

  const role = profile?.role === 'admin' ? 'Administrator' : profile?.role === 'manager' ? 'Manager' : 'Employee';
  const joined = profile?.created_at ? new Date(profile.created_at).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '—';

  return (
    <section style={{ maxWidth: 980, margin: '0 auto' }}>
      <div style={{ marginBottom: 22 }}>
        <h2 style={{ color: 'var(--tf-text)', font: '600 25px var(--font-display)', margin: 0, letterSpacing: '-0.025em' }}>Your profile</h2>
        <p style={{ color: 'var(--tf-muted)', fontSize: 14, margin: '7px 0 0' }}>Manage your account details and view your workspace access.</p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(230px, .8fr) minmax(320px, 1.4fr)', gap: 18, alignItems: 'start' }} className="tf-profile-grid">
        <div style={{ border: '1px solid var(--tf-border)', borderRadius: 18, background: 'var(--tf-panel)', padding: 24, textAlign: 'center' }}>
          <AvatarEditor profile={profile} onChanged={refreshProfile} />
          <div style={{ color: 'var(--tf-text)', fontSize: 19, fontWeight: 600 }}>{profile?.full_name || 'Your name'}</div>
          <div style={{ color: 'var(--tf-muted)', fontSize: 13, marginTop: 5, overflowWrap: 'anywhere' }}>{profile?.email}</div>
          <span className="tf-profile-role" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 15, padding: '6px 11px', border: '1px solid var(--tf-border)', borderRadius: 999, color: 'var(--color-primary)', background: 'var(--tf-page)', fontSize: 12, fontWeight: 600 }}>
            {role}
          </span>
          <div style={{ textAlign: 'left', marginTop: 18 }}>
            <Detail label="Workspace" value={profile?.organization_name || profile?.org?.name || (profile?.org_id ? 'Workspace member' : 'No workspace')} />
            <Detail label="Member since" value={joined} />
            <Detail label="Account status" value={profile?.status === 'active' || !profile?.status ? 'Active' : profile.status.replaceAll('_', ' ')} />
          </div>
        </div>

        <form onSubmit={save} style={{ border: '1px solid var(--tf-border)', borderRadius: 18, background: 'var(--tf-panel)', padding: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingBottom: 17, borderBottom: '1px solid var(--tf-border)', marginBottom: 20 }}>
            <h3 style={{ margin: 0, color: 'var(--tf-text)', fontSize: 16, fontWeight: 600 }}>Personal information</h3>
          </div>
          <label style={{ display: 'block', color: 'var(--tf-muted)', fontSize: 13, marginBottom: 15 }}>
            Full name
            <input required maxLength={100} autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} style={{ ...fieldStyle, display: 'block', marginTop: 7 }} />
          </label>
          <label style={{ display: 'block', color: 'var(--tf-muted)', fontSize: 13, marginBottom: 15 }}>
            Email address
            <div style={{ ...fieldStyle, marginTop: 7, opacity: .75 }}>{profile?.email || '—'}</div>
            <span style={{ display: 'block', fontSize: 11, marginTop: 5 }}>Contact your workspace administrator to change your sign-in email.</span>
          </label>
          <label style={{ display: 'block', color: 'var(--tf-muted)', fontSize: 13, marginBottom: 20 }}>
            Phone number
            <input type="tel" maxLength={30} autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Add a phone number" style={{ ...fieldStyle, display: 'block', marginTop: 7 }} />
          </label>
          {message && <div role="status" style={{ marginBottom: 14, fontSize: 13, color: message.type === 'success' ? 'var(--status-success)' : 'var(--status-danger)' }}>{message.text}</div>}
          <button type="submit" className="btn btn-primary tf-profile-save" disabled={saving || !fullName.trim()}>{saving ? 'Saving…' : 'Save changes'}</button>
        </form>
      </div>
      <PlanCard billing={billing} orgId={profile?.org_id} />
      <AiConnectionsCard />
      <style>{'@media (max-width: 760px) { .tf-profile-grid { grid-template-columns: 1fr !important; } }'}</style>
    </section>
  );
}
