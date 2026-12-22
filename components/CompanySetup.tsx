'use client';
import { useState } from 'react';
import { api } from '@/lib/client';
import type { Settings } from '@/lib/types';

const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
// Reads a chosen logo file. Gives the picture as a data address, or says why it cannot be used.
export function readLogo(file: File): Promise<string> {
  return new Promise((ok, no) => {
    if (!TYPES.includes(file.type)) return no(new Error('Choose a PNG, JPG, WebP or SVG picture.'));
    if (file.size > 500000) return no(new Error('The logo file is too large. Use a picture under 500 KB.'));
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result));
    fr.onerror = () => no(new Error('The file could not be read.'));
    fr.readAsDataURL(file);
  });
}

// Asked once, at the first sign-in of a new login: the name, contact details and logo shown on the dashboard and on every report.
export default function CompanySetup({ suggested, onDone }: { suggested: { name: string; email: string }; onDone: (s: Settings | null) => void }) {
  const [c, setC] = useState({ name: suggested.name, email: suggested.email, phone: '', address: '', logo: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setC((s) => ({ ...s, [k]: v }));
  const pick = (f?: File) => { if (f) readLogo(f).then((v) => { set('logo', v); setErr(''); }).catch((e) => setErr(e.message)); };
  async function send(body: any) {
    setBusy(true); setErr('');
    try { onDone((await api('/api/settings', 'PUT', { ...body, setupDone: true })).settings); } catch (e: any) { setErr(e.message); setBusy(false); }
  }
  const save = () => {
    if (!c.name.trim()) { setErr('Enter your company name.'); return; }
    if (c.email && !/^\S+@\S+\.\S+$/.test(c.email)) { setErr('The email address does not look right.'); return; }
    send({ company: c });
  };
  return (
    <div className="modal-back">
      <form className="modal" role="dialog" aria-modal="true" aria-label="Set up your company" style={{ width: 'min(600px,100%)' }} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="modal-head">Welcome. Set up your company</div>
        <div className="modal-body">
          <p className="muted" style={{ margin: '0 0 14px' }}>Your logo and these details appear on your dashboard and on every report (PDF) you make. You can change them at any time in Settings.</p>
          {err && <div className="error" role="alert">{err}</div>}
          <div className="field"><label htmlFor="cs-name">Company name <span className="req">*</span></label><input id="cs-name" className="input" autoFocus maxLength={120} value={c.name} onChange={(e) => set('name', e.target.value)} /></div>
          <div className="field"><label htmlFor="cs-logo">Company logo</label>
            <label className="logo-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}>
              {c.logo ? <img src={c.logo} alt="Your logo" /> : <span><b>Choose a picture</b> or drop it here<br /><small className="muted">PNG, JPG, WebP or SVG, under 500 KB. A wide logo on a white or clear background looks best.</small></span>}
              <input id="cs-logo" type="file" accept={TYPES.join(',')} onChange={(e) => pick(e.target.files?.[0])} />
            </label>
          </div>
          <div className="field"><label htmlFor="cs-phone">Phone</label><input id="cs-phone" className="input" placeholder="+91" maxLength={60} value={c.phone} onChange={(e) => set('phone', e.target.value)} /></div>
          <div className="field"><label htmlFor="cs-email">Email</label><input id="cs-email" className="input" maxLength={200} value={c.email} onChange={(e) => set('email', e.target.value)} /></div>
          <div className="field"><label htmlFor="cs-addr">Address</label><input id="cs-addr" className="input" maxLength={300} value={c.address} onChange={(e) => set('address', e.target.value)} /></div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" disabled={busy} onClick={() => send({})}>Do this later</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save and continue'}</button>
        </div>
      </form>
    </div>
  );
}
