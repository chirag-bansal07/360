'use client';
import { useState } from 'react';
import { api } from '@/lib/client';

// Choosing a new password. "first": the user still has the password they were given, so it is not asked for again.
export default function PasswordForm({ first, login, onDone }: { first?: boolean; login?: string; onDone: () => void }) {
  const [v, setV] = useState({ current: '', password: '', again: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (k: 'current' | 'password' | 'again', label: string, auto: string, note = '') => (
    <div className="field"><label htmlFor={'pw-' + k}>{label}</label><div><input id={'pw-' + k} className="input" type="password" required autoComplete={auto} autoFocus={!!first && k === 'password'} maxLength={200} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />{note && <small className="muted">{note}</small>}</div></div>
  );
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (v.password !== v.again) { setErr('The two new passwords are not the same.'); return; }
    setBusy(true); setErr('');
    try { await api('/api/auth/password', 'POST', { current: v.current, password: v.password }); setV({ current: '', password: '', again: '' }); setBusy(false); onDone(); }
    catch (x: any) { setErr(x.message); setBusy(false); }
  }
  const body = <>
    {err && <div className="error" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
    <input type="text" name="username" autoComplete="username" value={login || ''} readOnly hidden />
    {!first && field('current', 'Current password', 'current-password')}
    {field('password', 'New password', 'new-password', 'At least 10 characters, with letters and numbers.')}
    {field('again', 'New password again', 'new-password')}
  </>;
  if (!first) return <form onSubmit={save}>{body}<button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button></form>;
  return (
    <div className="modal-back">
      <form className="modal" role="dialog" aria-modal="true" aria-label="Choose your password" style={{ width: 'min(600px,100%)' }} onSubmit={save}>
        <div className="modal-head">Welcome. Choose your own password</div>
        <div className="modal-body">
          <p className="muted" style={{ margin: '0 0 14px' }}>Step 1 of 2. The password you were given works only until you choose your own. Next you enter your company details and logo.</p>
          {body}
        </div>
        <div className="modal-foot"><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save and continue'}</button></div>
      </form>
    </div>
  );
}
