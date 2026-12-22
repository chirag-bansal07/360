'use client';
import { useEffect, useState } from 'react';
import { forgetAll } from '@/lib/client';

// Accounts are made by the owner of the app, so there is only signing in here.
export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { forgetAll(); }, []); // lists kept from an earlier login are removed

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || 'Something went wrong. Try again.'); setBusy(false); return; }
      window.location.href = '/';
    } catch {
      setError('Cannot reach the server. Check your internet connection.');
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form onSubmit={submit} className="card login-card">
        <div className="card-body">
          <div className="brand"><span className="brand-mark" /><span>SunCraft<small>3D</small></span></div>
          <h1>Sign in</h1>
          <p className="muted lead">Use the login and password you were given for SunCraft3D.</p>
          {error && <div className="error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
          <div style={{ marginBottom: 10 }}><label className="small" htmlFor="li-id">Email or login ID</label><input id="li-id" className="input" required autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></div>
          <div style={{ marginBottom: 10 }}><label className="small" htmlFor="li-pw">Password</label><input id="li-pw" className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></div>
          <button className="btn primary" style={{ width: '100%', justifyContent: 'center', marginTop: 6 }} disabled={busy}>{busy ? 'Please wait…' : 'Sign in'}</button>
        </div>
      </form>
    </div>
  );
}
