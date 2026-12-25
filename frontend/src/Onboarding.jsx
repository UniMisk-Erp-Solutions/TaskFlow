import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Building2, Users, ArrowLeft, User, Briefcase } from 'lucide-react';
import api from './api';
import { useAuth } from './AuthContext';

/**
 * Post-signup wizard (email/password AND Google users land here on first sign-in):
 *   1. what TaskFlow is for: personal use, or an organisation
 *   2. mobile number  ->  4-digit OTP sent to WhatsApp
 *   3. verify the code (personal accounts are done here and open the personal portal)
 *   4. organisations: create one (and pick its hierarchy)  OR  join one with its 6-digit code (needs admin approval)
 *
 * Login never runs this — only accounts without an organization reach it.
 */

export const USE_OPTIONS = [
  {
    key: 'personal', icon: User, title: 'Personal',
    text: 'Just for you. Track your daily habits and build streaks.',
  },
  {
    key: 'organization', icon: Briefcase, title: 'Organisation',
    text: 'For a company or team. Assign tasks, chat, share files and approve leave.',
  },
];

export const HIERARCHY_OPTIONS = [
  {
    key: 'admin_manager_employee', levels: ['Admin', 'Manager', 'Employee'],
    text: 'Managers run their own teams and approve their work before it reaches you.',
  },
  {
    key: 'admin_employee', levels: ['Admin', 'Employee'],
    text: 'A flat team. Admins assign and approve everything directly.',
  },
];

const COUNTRY_CODES = [
  { code: '91', label: 'India (+91)' },
  { code: '1', label: 'USA / Canada (+1)' },
  { code: '44', label: 'UK (+44)' },
  { code: '61', label: 'Australia (+61)' },
  { code: '971', label: 'UAE (+971)' },
  { code: '65', label: 'Singapore (+65)' },
  { code: '49', label: 'Germany (+49)' },
  { code: '33', label: 'France (+33)' },
  { code: '81', label: 'Japan (+81)' },
  { code: '86', label: 'China (+86)' },
];

function errText(err, fallback) {
  return err?.response?.data?.error || err?.message || fallback;
}

const card = {
  width: '100%', maxWidth: 460, background: 'var(--tf-panel)',
  border: '1px solid var(--tf-border)', borderRadius: 16, padding: 28,
};
const stepDot = (active, done) => ({
  width: 26, height: 26, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
  fontSize: 12, fontWeight: 600,
  background: done ? 'var(--color-primary)' : active ? 'var(--tf-pearl)' : 'transparent',
  color: done ? '#fff' : active ? 'var(--tf-text)' : 'var(--tf-muted)',
  border: `1px solid ${done || active ? 'transparent' : 'var(--tf-border)'}`,
});

const choiceCard = (on) => ({
  display: 'flex', alignItems: 'flex-start', gap: 12, width: '100%', textAlign: 'left', padding: 14, borderRadius: 12,
  cursor: 'pointer', background: on ? 'var(--tf-pearl)' : 'transparent',
  border: `1px solid ${on ? 'var(--color-primary)' : 'var(--tf-border)'}`,
  boxShadow: on ? '0 0 0 3px var(--tf-focus-ring)' : 'none',
});
const choiceIcon = {
  flex: '0 0 auto', width: 34, height: 34, borderRadius: 10, display: 'grid', placeItems: 'center',
  color: 'var(--color-primary)', background: 'var(--tf-focus-ring)',
};
const levelChip = (on) => ({
  fontSize: 12, fontWeight: 600, padding: '3px 9px', borderRadius: 999,
  color: on ? 'var(--color-primary)' : 'var(--tf-text)', border: `1px solid ${on ? 'var(--color-primary)' : 'var(--tf-border)'}`,
});

export default function Onboarding() {
  const navigate = useNavigate();
  const { profile, refreshProfile, signOut } = useAuth();

  const [step, setStep] = useState(1);           // 1 use · 2 phone · 3 otp · 4 org
  const [use, setUse] = useState('');             // 'personal' | 'organization'
  const [hierarchy, setHierarchy] = useState('admin_manager_employee');
  const [cc, setCc] = useState('91');
  const [local, setLocal] = useState('');
  const [code, setCode] = useState('');
  const [mode, setMode] = useState('');           // 'create' | 'join'
  const [orgName, setOrgName] = useState('');
  const [orgCode, setOrgCode] = useState('');
  const [orgPreview, setOrgPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const phone = `${cc}${local.replace(/\D/g, '')}`;
  const totalSteps = use === 'personal' ? 3 : 4;

  function chooseUse() {
    if (!use) { setError('Choose how you will use TaskFlow.'); return; }
    setError('');
    setStep(2);
  }

  async function sendOtp() {
    setError(''); setNotice('');
    const digits = local.replace(/\D/g, '');
    if (digits.length < 6) { setError('Enter your mobile number.'); return; }
    setBusy(true);
    try {
      await api.post('/auth/otp/send', { phone });
      setNotice(`We sent a 4-digit code to your WhatsApp on +${phone}.`);
      setStep(3);
    } catch (err) { setError(errText(err, 'Could not send the code.')); }
    finally { setBusy(false); }
  }

  async function verifyOtp() {
    setError(''); setNotice('');
    if (!/^\d{4}$/.test(code)) { setError('Enter the 4-digit code.'); return; }
    setBusy(true);
    try {
      await api.post('/auth/otp/verify', { phone, code });
      if (use === 'personal') {
        await completeSetup({ phone, mode: 'personal' });
        return;
      }
      setStep(4);
    } catch (err) { setError(errText(err, 'Could not verify the code.')); }
    finally { setBusy(false); }
  }

  async function completeSetup(body) {
    const { data } = await api.post('/auth/onboarding', body);
    await refreshProfile();               // the gate in App.jsx re-routes from here
    if (data.status === 'active') navigate('/app', { replace: true });
  }

  async function lookupOrg(value) {
    setOrgPreview(null);
    const c = value.replace(/\D/g, '');
    if (c.length !== 6) return;
    try {
      const { data } = await api.get(`/auth/org/lookup?code=${c}`);
      setOrgPreview(data);
      setError('');
    } catch (err) { setError(errText(err, 'No organization found with that code.')); }
  }

  async function finish() {
    setError('');
    if (mode === 'create' && !orgName.trim()) { setError('Enter a name for your organization.'); return; }
    if (mode === 'join' && orgCode.replace(/\D/g, '').length !== 6) { setError('Enter the 6-digit organization code.'); return; }
    setBusy(true);
    try {
      const body = mode === 'create'
        ? { phone, mode: 'create', orgName: orgName.trim(), hierarchy }
        : { phone, mode: 'join', orgCode: orgCode.replace(/\D/g, '') };
      await completeSetup(body);
    } catch (err) { setError(errText(err, 'Could not complete setup.')); }
    finally { setBusy(false); }
  }

  return (
    <div style={{ minHeight: 'calc(100vh / var(--tf-zoom, 1))', background: 'var(--tf-page)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <img src="/logo-mark.png" alt="" width={30} height={30} style={{ width: 30, height: 30, borderRadius: 8 }} />
        <span style={{ fontSize: 19, fontWeight: 600, color: 'var(--tf-text)' }}>TaskFlow</span>
      </div>

      <div className="onboarding-card" style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
          {Array.from({ length: totalSteps }, (_, i) => i + 1).map((n) => (
            <React.Fragment key={n}>
              <div style={stepDot(step === n, step > n)}>{step > n ? '✓' : n}</div>
              {n < totalSteps && <div style={{ flex: 1, height: 1, background: 'var(--tf-border)' }} />}
            </React.Fragment>
          ))}
        </div>

        <h1 style={{ fontSize: 21, fontWeight: 600, color: 'var(--tf-text)', margin: 0 }}>
          {step === 1 && 'What will you use TaskFlow for?'}
          {step === 2 && 'Verify your mobile number'}
          {step === 3 && 'Enter the code'}
          {step === 4 && 'Set up your workspace'}
        </h1>
        <p style={{ fontSize: 14, color: 'var(--tf-muted)', marginTop: 6, marginBottom: 20, lineHeight: 1.5 }}>
          {step === 1 && `Hi ${profile?.full_name || 'there'}! Pick one. It decides what your TaskFlow looks like.`}
          {step === 2 && "We'll send a 4-digit code to your WhatsApp."}
          {step === 3 && notice}
          {step === 4 && 'Create a new organization, or join one you were given a code for.'}
        </p>

        {step === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div role="radiogroup" aria-label="What you will use TaskFlow for" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {USE_OPTIONS.map((o) => {
                const Icon = o.icon;
                const on = use === o.key;
                return (
                  <button
                    key={o.key} type="button" role="radio" aria-checked={on}
                    onClick={() => { setUse(o.key); setError(''); }}
                    style={choiceCard(on)}
                  >
                    <span style={choiceIcon}><Icon size={18} /></span>
                    <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--tf-text)' }}>{o.title}</span>
                      <span style={{ fontSize: 13, color: 'var(--tf-muted)', lineHeight: 1.45 }}>{o.text}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            {error && <div className="form-error">{error}</div>}
            <button type="button" className="btn btn-primary btn-lg" disabled={!use} onClick={chooseUse} style={{ justifyContent: 'center' }}>
              Continue
            </button>
          </div>
        )}

        {step === 2 && (
          <form onSubmit={(e) => { e.preventDefault(); sendOtp(); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <select className="input" value={cc} onChange={(e) => setCc(e.target.value)} style={{ flex: '0 0 150px' }}>
                {COUNTRY_CODES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
              </select>
              <input
                className="input" type="tel" name="phone" autoComplete="tel-national" inputMode="numeric"
                placeholder="Mobile number" value={local} maxLength={12} autoFocus
                onChange={(e) => setLocal(e.target.value.replace(/\D/g, ''))} style={{ flex: 1 }}
              />
            </div>
            {error && <div className="form-error">{error}</div>}
            <button type="submit" className="btn btn-primary btn-lg" disabled={busy} style={{ justifyContent: 'center' }}>
              {busy ? <span className="spinner" /> : 'Send code on WhatsApp'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setStep(1); setError(''); }} style={{ alignSelf: 'flex-start' }}>
              <ArrowLeft size={14} /> Back
            </button>
          </form>
        )}

        {step === 3 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input
              className="input" inputMode="numeric" placeholder="• • • •" value={code} maxLength={4}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              style={{ textAlign: 'center', fontSize: 24, letterSpacing: 10, fontWeight: 600 }}
            />
            {error && <div className="form-error">{error}</div>}
            <button className="btn btn-primary btn-lg" disabled={busy} onClick={verifyOtp} style={{ justifyContent: 'center' }}>
              {busy ? <span className="spinner" /> : use === 'personal' ? 'Verify and open my space' : 'Verify'}
            </button>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setStep(2); setCode(''); setError(''); }}>
                <ArrowLeft size={14} /> Change number
              </button>
              <button className="btn btn-ghost btn-sm" disabled={busy} onClick={sendOtp}>Resend code</button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 10 }}>
              {[
                { key: 'create', icon: <Building2 size={18} />, title: 'Create organization', sub: "You'll be the admin" },
                { key: 'join', icon: <Users size={18} />, title: 'Join organization', sub: 'Needs a 6-digit code' },
              ].map((o) => (
                <button
                  key={o.key} type="button" onClick={() => { setMode(o.key); setError(''); }}
                  style={{
                    flex: 1, textAlign: 'left', padding: 14, borderRadius: 12, cursor: 'pointer',
                    background: mode === o.key ? 'var(--tf-pearl)' : 'transparent',
                    border: `1px solid ${mode === o.key ? 'var(--color-primary)' : 'var(--tf-border)'}`,
                  }}
                >
                  <div style={{ color: 'var(--color-primary)', marginBottom: 6 }}>{o.icon}</div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--tf-text)' }}>{o.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--tf-muted)', marginTop: 2 }}>{o.sub}</div>
                </button>
              ))}
            </div>

            {mode === 'create' && (
              <>
                <input className="input" placeholder="Organization name" value={orgName} onChange={(e) => setOrgName(e.target.value)} />
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--tf-text)', marginTop: 4 }}>How is your team organised?</div>
                <div role="radiogroup" aria-label="Team hierarchy" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {HIERARCHY_OPTIONS.map((o) => {
                    const on = hierarchy === o.key;
                    return (
                      <button
                        key={o.key} type="button" role="radio" aria-checked={on} aria-label={o.levels.join(' → ')}
                        onClick={() => setHierarchy(o.key)}
                        style={{ ...choiceCard(on), flexDirection: 'column', gap: 6 }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }} aria-hidden="true">
                          {o.levels.map((level, i) => (
                            <React.Fragment key={level}>
                              {i > 0 && <span style={{ color: 'var(--tf-muted)', fontSize: 13 }}>→</span>}
                              <span style={levelChip(on)}>{level}</span>
                            </React.Fragment>
                          ))}
                        </span>
                        <span style={{ fontSize: 13, color: 'var(--tf-muted)', lineHeight: 1.45 }}>{o.text}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {mode === 'join' && (
              <>
                <input
                  className="input" inputMode="numeric" placeholder="6-digit organization code" value={orgCode} maxLength={6}
                  onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setOrgCode(v); lookupOrg(v); }}
                  style={{ letterSpacing: 6, fontWeight: 600 }}
                />
                {orgPreview && (
                  <div style={{ fontSize: 13, color: 'var(--tf-text)', background: 'var(--tf-pearl)', padding: '10px 12px', borderRadius: 10 }}>
                    ✓ Joining <strong>{orgPreview.name}</strong> — an admin will review your request.
                  </div>
                )}
              </>
            )}

            {error && <div className="form-error">{error}</div>}
            <button className="btn btn-primary btn-lg" disabled={busy || !mode} onClick={finish} style={{ justifyContent: 'center' }}>
              {busy ? <span className="spinner" /> : mode === 'join' ? 'Request to join' : 'Create workspace'}
            </button>          </div>
        )}

        <div style={{ marginTop: 18, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 12, color: 'var(--tf-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <ShieldCheck size={13} /> Verified once, at signup only
          </span>
          <button className="btn btn-ghost btn-sm" onClick={() => signOut()}>Sign out</button>
        </div>
      </div>
    </div>
  );
}
