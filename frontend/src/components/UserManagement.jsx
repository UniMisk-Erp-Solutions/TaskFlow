import React, { useEffect, useState } from 'react';
import { Trash2, KeyRound, Pencil, ChevronDown } from 'lucide-react';
import api from '../api';
import { useAuth } from '../AuthContext';
import SelectMenu from './SelectMenu';

const ROLE_OPTIONS = [
  { value: 'employee', label: 'Employee' },
  { value: 'manager', label: 'Manager' },
  { value: 'admin', label: 'Admin' },
];

/** Workspaces set up as Admin → Employee have no managers, so the role isn't offered (unless someone already has it). */
export function isFlatHierarchy(profile) {
  return profile?.org?.hierarchy === 'admin_employee';
}
function roleOptionsFor(profile, currentRole) {
  if (!isFlatHierarchy(profile) || currentRole === 'manager') return ROLE_OPTIONS;
  return ROLE_OPTIONS.filter((o) => o.value !== 'manager');
}
import { formatDate } from '../lib/dateFormat';
import JoinRequests from './JoinRequests';
import OrgRings from './OrgRings';
import Pagination, { usePagination } from './Pagination';

// Country dial codes for the mobile-number picker (India first / default).
const COUNTRY_CODES = [
  { c: '91', n: 'India' }, { c: '1', n: 'USA / Canada' }, { c: '44', n: 'United Kingdom' },
  { c: '971', n: 'UAE' }, { c: '966', n: 'Saudi Arabia' }, { c: '974', n: 'Qatar' },
  { c: '965', n: 'Kuwait' }, { c: '968', n: 'Oman' }, { c: '973', n: 'Bahrain' },
  { c: '61', n: 'Australia' }, { c: '64', n: 'New Zealand' }, { c: '65', n: 'Singapore' },
  { c: '60', n: 'Malaysia' }, { c: '62', n: 'Indonesia' }, { c: '63', n: 'Philippines' },
  { c: '66', n: 'Thailand' }, { c: '92', n: 'Pakistan' }, { c: '880', n: 'Bangladesh' },
  { c: '94', n: 'Sri Lanka' }, { c: '977', n: 'Nepal' }, { c: '49', n: 'Germany' },
  { c: '33', n: 'France' }, { c: '39', n: 'Italy' }, { c: '34', n: 'Spain' },
  { c: '31', n: 'Netherlands' }, { c: '41', n: 'Switzerland' }, { c: '46', n: 'Sweden' },
  { c: '353', n: 'Ireland' }, { c: '351', n: 'Portugal' }, { c: '7', n: 'Russia' },
  { c: '90', n: 'Turkey' }, { c: '27', n: 'South Africa' }, { c: '234', n: 'Nigeria' },
  { c: '254', n: 'Kenya' }, { c: '20', n: 'Egypt' }, { c: '55', n: 'Brazil' },
  { c: '52', n: 'Mexico' }, { c: '86', n: 'China' }, { c: '81', n: 'Japan' },
  { c: '82', n: 'South Korea' }, { c: '84', n: 'Vietnam' },
];

// Combine picker + digits into a stored E.164 number, e.g. ('91','9876543210') -> '+919876543210'.
function combinePhone(code, number) {
  const n = String(number || '').replace(/\D+/g, '');
  if (!n) return '';
  return '+' + String(code).replace(/\D+/g, '') + n;
}

// Split a stored number back into { code, number } for the Edit form (longest dial-code prefix wins).
function splitPhone(stored) {
  const d = String(stored || '').replace(/\D+/g, '');
  if (!d) return { code: '91', number: '' };
  const codes = COUNTRY_CODES.map((x) => x.c).sort((a, b) => b.length - a.length);
  for (const c of codes) {
    if (d.startsWith(c) && d.length - c.length >= 6) return { code: c, number: d.slice(c.length) };
  }
  if (d.length > 10) return { code: d.slice(0, d.length - 10), number: d.slice(-10) };
  return { code: '91', number: d };
}

function PhoneInput({ code, setCode, number, setNumber }) {
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <select
        className="input select"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        style={{ flex: '0 0 auto', maxWidth: 160 }}
      >
        {COUNTRY_CODES.map((x) => (
          <option key={x.c} value={x.c}>{x.n} +{x.c}</option>
        ))}
      </select>
      <input
        className="input"
        type="tel"
        inputMode="numeric"
        placeholder="10-digit number"
        value={number}
        onChange={(e) => setNumber(e.target.value.replace(/\D+/g, '').slice(0, 15))}
        style={{ flex: 1, minWidth: 0 }}
      />
    </div>
  );
}

function UsersTable({ users, onEdit, onDelete, onChangePassword, busyId }) {
  const paging = usePagination(users);
  const [openId, setOpenId] = useState(null); // phone view: which user's details are expanded
  if (!users.length) {
    return (
      <div className="empty">
        <div style={{ fontSize: 13, color: 'var(--tf-muted)' }}>No users yet. Use “Add user” above to invite your first employee.</div>
      </div>
    );
  }

  return (
    <div style={{ overflowX: 'auto' }}>
      <div className="tf-users-cards">
        {paging.pageItems.map((u) => {
          const open = openId === u.id;
          return (
            <div key={u.id} className="tf-user-card">
              <button type="button" className="tf-user-card-head" aria-expanded={open} onClick={() => setOpenId(open ? null : u.id)}>
                <span className="tf-user-card-name">{u.full_name || '—'}</span>
                <span className="tf-user-card-role">{u.role}</span>
                <ChevronDown size={16} style={{ flexShrink: 0, transition: 'transform 150ms', transform: open ? 'rotate(180deg)' : 'none', color: 'var(--tf-muted)' }} />
              </button>
              {open && (
                <div className="tf-user-card-body">
                  <div className="tf-user-card-row"><span>Email</span><span>{u.email}</span></div>
                  <div className="tf-user-card-row"><span>Phone</span><span>{u.phone || '—'}</span></div>
                  <div className="tf-user-card-row"><span>Created</span><span>{formatDate(u.created_at)}</span></div>
                  <div className="tf-user-card-actions">
                    <button type="button" className="btn btn-ghost btn-sm btn-icon" title="Edit user" aria-label="Edit user" disabled={busyId === u.id} onClick={() => onEdit(u)}><Pencil size={14} /></button>
                    <button type="button" className="btn btn-ghost btn-sm btn-icon" title="Change password" aria-label="Change password" disabled={busyId === u.id} onClick={() => onChangePassword(u)}><KeyRound size={14} /></button>
                    <button type="button" className="btn btn-ghost btn-sm btn-icon" title="Delete user" aria-label="Delete user" disabled={busyId === u.id} onClick={() => onDelete(u)} style={{ color: 'var(--status-danger)' }}>{busyId === u.id ? <span className="spinner" /> : <Trash2 size={14} />}</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <table className="tf-users-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead style={{ background: 'var(--tf-panel)' }}>
          <tr style={{ borderBottom: '1px solid var(--tf-border)' }}>
            <th style={{ padding: '9px 14px', textAlign: 'left', fontSize: 11, color: 'var(--tf-muted)', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Name</th>
            <th style={{ padding: '9px 14px', textAlign: 'left', fontSize: 11, color: 'var(--tf-muted)', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Email</th>
            <th style={{ padding: '9px 14px', textAlign: 'left', fontSize: 11, color: 'var(--tf-muted)', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Phone</th>
            <th style={{ padding: '9px 14px', textAlign: 'left', fontSize: 11, color: 'var(--tf-muted)', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Role</th>
            <th style={{ padding: '9px 14px', textAlign: 'left', fontSize: 11, color: 'var(--tf-muted)', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Created</th>
            <th style={{ padding: '9px 14px', textAlign: 'right', fontSize: 11, color: 'var(--tf-muted)', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {paging.pageItems.map((u) => (
            <tr key={u.id} style={{ borderBottom: '1px solid var(--tf-border)' }}>
              <td style={{ padding: '9px 14px', fontSize: 13, color: 'var(--tf-text)' }}>
                {u.full_name || '—'}
              </td>
              <td style={{ padding: '9px 14px', fontSize: 12, color: 'var(--tf-muted)' }}>
                {u.email}
              </td>
              <td style={{ padding: '9px 14px', fontSize: 12, color: 'var(--tf-muted)' }}>
                {u.phone || '—'}
              </td>
              <td style={{ padding: '9px 14px', fontSize: 12, color: 'var(--tf-muted)', textTransform: 'capitalize' }}>
                {u.role}
              </td>
              <td style={{ padding: '9px 14px', fontSize: 12, color: 'var(--tf-muted)' }}>
                {formatDate(u.created_at)}
              </td>
              <td style={{ padding: '9px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm btn-icon"
                  title="Edit name / mobile number"
                  disabled={busyId === u.id}
                  onClick={() => onEdit(u)}
                  style={{ marginRight: 6 }}
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm btn-icon"
                  title="Change password"
                  disabled={busyId === u.id}
                  onClick={() => onChangePassword(u)}
                  style={{ marginRight: 6 }}
                >
                  <KeyRound size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm btn-icon"
                  title="Delete user"
                  disabled={busyId === u.id}
                  onClick={() => onDelete(u)}
                  style={{ color: 'var(--status-danger)' }}
                >
                  {busyId === u.id ? <span className="spinner" /> : <Trash2 size={13} />}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Pagination page={paging.page} pageCount={paging.pageCount} total={paging.total} pageSize={paging.pageSize} onPage={paging.setPage} />
    </div>
  );
}

function AddUserModal({ open, onClose, onCreated }) {
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phoneCode, setPhoneCode] = useState('91');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [inviteRole, setInviteRole] = useState('employee');
  const { profile: me } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setEmail('');
      setFullName('');
      setPhoneCode('91');
      setPhoneNumber('');
      setPassword('');
      setInviteRole('employee');
      setError('');
    }
  }, [open]);

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!email || !fullName || !password) {
      setError('Full name, email and password are required');
      return;
    }

    setLoading(true);
    try {
      await api.post('/admin/users', {
        email,
        password,
        fullName,
        role: inviteRole,
        phone: combinePhone(phoneCode, phoneNumber),
      });
      await new Promise((r) => setTimeout(r, 120));
      if (onCreated) await onCreated();
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to create user');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="overlay" role="presentation">
      <div className="modal">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <h2 style={{ fontSize: 16 }}>Add User</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--color-ink-muted-48)',
              fontSize: 20,
              lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-group">
            <label className="form-label">Full Name</label>
            <input
              className="input"
              type="text"
              placeholder="Jane Doe"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Email</label>
            <input
              className="input"
              type="email"
              placeholder="employee@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">
              Mobile Number{' '}
              <span style={{ color: 'var(--tf-muted)', fontWeight: 400 }}>(optional)</span>
            </label>
            <PhoneInput code={phoneCode} setCode={setPhoneCode} number={phoneNumber} setNumber={setPhoneNumber} />
            <div style={{ fontSize: 11, color: 'var(--tf-muted)', marginTop: 6 }}>
              For WhatsApp/SMS notifications. Optional — works for both employees and admins.
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Password</label>
            <input
              className="input"
              type="password"
              placeholder="Temporary password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Role</label>
            <SelectMenu value={inviteRole} onChange={setInviteRole} options={roleOptionsFor(me)} ariaLabel="Role" />
            <div style={{ fontSize: 11, color: 'var(--tf-muted)', marginTop: 6 }}>
              Admins you add can sign in at the same login URL and open the admin dashboard.
            </div>
          </div>

          {error && <div className="form-error">{error}</div>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={loading}>
              {loading ? <span className="spinner" /> : 'Create User'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EditUserModal({ user, onClose, onDone }) {
  const [fullName, setFullName] = useState('');
  const [phoneCode, setPhoneCode] = useState('91');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [role, setRole] = useState('employee');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { profile: me } = useAuth();
  const isSelf = !!user && me?.id === user.id;

  useEffect(() => {
    if (user) {
      setFullName(user.full_name || '');
      setRole(user.role === 'admin' || user.role === 'manager' ? user.role : 'employee');
      const sp = splitPhone(user.phone);
      setPhoneCode(sp.code);
      setPhoneNumber(sp.number);
      setError('');
    }
  }, [user]);

  if (!user) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!fullName.trim()) {
      setError('Full name is required.');
      return;
    }
    setLoading(true);
    try {
      await api.patch(`/admin/users/${user.id}`, { fullName: fullName.trim(), phone: combinePhone(phoneCode, phoneNumber), role });
      if (onDone) await onDone();
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to update user');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="overlay" role="presentation">
      <div className="modal">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ fontSize: 16 }}>Edit User</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-ink-muted-48)', fontSize: 20, lineHeight: 1 }}
          >
            ×
          </button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--tf-muted)', marginBottom: 12 }}>
          {user.email} · <span style={{ textTransform: 'capitalize' }}>{user.role}</span>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-group">
            <label className="form-label">Full Name</label>
            <input
              className="input"
              type="text"
              placeholder="Jane Doe"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="edit-user-role">Role</label>
            <SelectMenu id="edit-user-role" value={role} onChange={setRole} options={roleOptionsFor(me, user?.role)} disabled={isSelf} ariaLabel="Role" />
            {isSelf && <div style={{ fontSize: 11, color: 'var(--tf-muted)', marginTop: 6 }}>You can’t change your own role.</div>}
          </div>
          <div className="form-group">
            <label className="form-label">
              Mobile Number{' '}
              <span style={{ color: 'var(--tf-muted)', fontWeight: 400 }}>(optional)</span>
            </label>
            <PhoneInput code={phoneCode} setCode={setPhoneCode} number={phoneNumber} setNumber={setPhoneNumber} />
            <div style={{ fontSize: 11, color: 'var(--tf-muted)', marginTop: 6 }}>
              Leave blank to remove the number. Works for both employees and admins.
            </div>
          </div>
          {error && <div className="form-error">{error}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={loading}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={loading}>
              {loading ? <span className="spinner" /> : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ChangePasswordModal({ user, onClose, onDone }) {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) { setPassword(''); setError(''); }
  }, [user]);

  if (!user) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!password || password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setLoading(true);
    try {
      await api.post(`/admin/users/${user.id}/password`, { password });
      if (onDone) await onDone();
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to change password');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="overlay" role="presentation">
      <div className="modal">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ fontSize: 16 }}>Change Password</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-ink-muted-48)', fontSize: 20, lineHeight: 1 }}
          >
            ×
          </button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--tf-muted)', marginBottom: 12 }}>
          Set a new password for <strong>{user.full_name || user.email}</strong>. Share it with them securely.
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-group">
            <label className="form-label">New Password</label>
            <input
              className="input"
              type="text"
              placeholder="At least 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
            />
          </div>
          {error && <div className="form-error">{error}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={loading}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={loading}>
              {loading ? <span className="spinner" /> : 'Update Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const ROLE_NAMES = { admin: 'Admin', manager: 'Manager', employee: 'Employee' };

/** Asks before a drag on the org rings changes someone's role. */
function ConfirmRoleModal({ move, onCancel, onDone }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setError(''); setLoading(false); }, [move]);
  if (!move) return null;
  const { user, role } = move;
  const name = user.full_name || user.email;
  const from = user.role === 'admin' || user.role === 'manager' ? user.role : 'employee';

  async function confirm() {
    setLoading(true);
    setError('');
    try {
      await api.patch(`/admin/users/${user.id}`, { role });
      if (onDone) await onDone();
      onCancel();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to change role');
      setLoading(false);
    }
  }

  return (
    <div className="overlay" role="presentation">
      <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-role-title">
        <h2 id="confirm-role-title" style={{ fontSize: 16, marginBottom: 10 }}>Change role?</h2>
        <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--tf-muted)', margin: '0 0 8px' }}>
          Are you sure you want to make <strong style={{ color: 'var(--tf-text)' }}>{name}</strong> {role === 'admin' ? 'an' : 'a'}{' '}
          <strong style={{ color: 'var(--tf-text)' }}>{ROLE_NAMES[role]}</strong> instead of {from === 'admin' ? 'an' : 'a'} {ROLE_NAMES[from]}?
        </p>
        {role === 'admin' && (
          <p style={{ fontSize: 12, color: 'var(--tf-muted)', margin: '0 0 8px' }}>Admins get full access to the workspace, including users and settings.</p>
        )}
        {from === 'manager' && (
          <p style={{ fontSize: 12, color: 'var(--tf-muted)', margin: '0 0 8px' }}>Their teams will be removed, and those members will report straight to the admin.</p>
        )}
        {error && <div className="form-error" style={{ marginTop: 8 }}>{error}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} disabled={loading}>Cancel</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={confirm} disabled={loading} autoFocus>
            {loading ? <span className="spinner" /> : `Yes, make ${ROLE_NAMES[role].toLowerCase()}`}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function UserManagement() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [pwUser, setPwUser] = useState(null);
  const [editUser, setEditUser] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [roleMove, setRoleMove] = useState(null); // { user, role } waiting for confirmation
  const { profile } = useAuth();
  const orgName = profile?.organization_name || profile?.org?.name || '';

  async function loadWithRetry(attempts = 6) {
    setLoading(true);
    setError('');
    for (let i = 0; i < attempts; i++) {
      try {
        const { data } = await api.get('/admin/users');
        setUsers(data);
        setError('');
        setLoading(false);
        return;
      } catch (err) {
        if (i === attempts - 1) {
          setError(err.response?.data?.error || err.message || 'Failed to load users');
          setLoading(false);
          return;
        }
        await new Promise((r) => setTimeout(r, 160 * (i + 1)));
      }
    }
    setLoading(false);
  }

  useEffect(() => {
    loadWithRetry();
  }, []);

  async function handleDelete(u) {
    const label = u.full_name || u.email;
    if (!window.confirm(`Delete "${label}"?\n\nThis removes their login and unassigns them from any tasks/meetings. This cannot be undone.`)) {
      return;
    }
    setBusyId(u.id);
    setError('');
    try {
      await api.delete(`/admin/users/${u.id}`);
      await loadWithRetry();
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to delete user');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
    {(!loading || users.length > 0) && !error && (
      <OrgRings users={users} orgName={orgName} flat={isFlatHierarchy(profile)} onSelect={setEditUser} onAdd={() => setShowAdd(true)} onMove={(user, role) => setRoleMove({ user, role })} lockedId={profile?.id} />
    )}
    <JoinRequests />
    <div style={{ border: '1px solid var(--tf-border)', borderRadius: 6, overflow: 'hidden', background: 'var(--tf-panel)' }}>
      <div
        style={{
          padding: '13px 16px',
          borderBottom: '1px solid var(--tf-border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <span
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--tf-muted)',
              letterSpacing: '0.3px',
              textTransform: 'uppercase',
            }}
          >
            Users
          </span>
          <div style={{ fontSize: 11, color: 'var(--tf-muted)', marginTop: 2 }}>
            Manage employees in your workspace
          </div>
        </div>
      </div>

      {error && (
        <div style={{ padding: '10px 16px', fontSize: 12, color: 'var(--status-danger)', borderBottom: '1px solid var(--tf-border)' }}>
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ padding: 40, display: 'flex', justifyContent: 'center' }}>
          <span className="spinner" />
        </div>
      ) : (
        <div style={{ padding: '10px 16px 16px' }}>
          <UsersTable
            users={users}
            onEdit={setEditUser}
            onDelete={handleDelete}
            onChangePassword={setPwUser}
            busyId={busyId}
          />
        </div>
      )}

      <AddUserModal open={showAdd} onClose={() => setShowAdd(false)} onCreated={loadWithRetry} />
      <EditUserModal user={editUser} onClose={() => setEditUser(null)} onDone={loadWithRetry} />
      <ChangePasswordModal user={pwUser} onClose={() => setPwUser(null)} onDone={loadWithRetry} />
      <ConfirmRoleModal move={roleMove} onCancel={() => setRoleMove(null)} onDone={loadWithRetry} />
    </div>
    </>
  );
}

