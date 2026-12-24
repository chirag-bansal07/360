'use client';
import { useEffect, useState } from 'react';
import Shell, { setCompany, useLogin } from '@/components/Shell';
import PasswordForm from '@/components/PasswordForm';
import Num from '@/components/Num';
import { readLogo } from '@/components/CompanySetup';
import { api } from '@/lib/client';
import { BUILTIN_MODULES, DEFAULT_LOSSES, uid } from '@/lib/catalog';
import type { Settings } from '@/lib/types';

const LOSS_FIELDS: [keyof typeof DEFAULT_LOSSES, string, string, number, number, number][] = [
  ['irradianceAdjust', 'Irradiance adjustment', 'Raise or lower the weather data, e.g. -10 to match a more conservative dataset', -40, 40, 1],
  ['soiling', 'Soiling (dust)', '%', 0, 30, 0.5],
  ['lid', 'Light induced degradation', '%', 0, 10, 0.1],
  ['mismatch', 'Mismatch, modules and strings', '%', 0, 10, 0.1],
  ['dcWiring', 'DC wiring', '%', 0, 10, 0.1],
  ['inverterEff', 'Inverter efficiency', '% (not a loss: 96 means 4 % lost)', 50, 100, 0.1],
  ['acWiring', 'AC wiring', '%', 0, 10, 0.1],
  ['unavailability', 'System unavailability', '%', 0, 20, 0.1],
  ['tempCoeff', 'Module temperature coefficient', '% per °C, negative', -1, 0, 0.01],
  ['degradation', 'Yearly degradation', '% per year, shown in the report', 0, 5, 0.1],
];

export default function SettingsPage() {
  const [s, setS] = useState<Settings | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dropKey, setDropKey] = useState(false);
  const user = useLogin();
  useEffect(() => { api('/api/settings').then((r) => setS(r.settings)).catch((e) => setMsg({ ok: false, text: e.message })); }, []);
  if (!s) return <Shell>{msg ? <div className="error">{msg.text}</div> : <p className="muted">Loading…</p>}</Shell>;

  const hasKey = !!(s as any).hasGoogleKey && !dropKey;
  const co = (k: string, v: string) => setS((q) => q && { ...q, company: { ...q.company, [k]: v } });
  const logo = (file?: File) => {
    if (!file) return;
    readLogo(file).then((v) => { co('logo', v); setMsg(null); }).catch((e) => setMsg({ ok: false, text: e.message }));
  };
  const mod = (i: number, k: string, v: any) => setS((q) => q && { ...q, customModules: q.customModules.map((m, j) => (j === i ? { ...m, [k]: v } : m)) });
  async function save() {
    setBusy(true); setMsg(null);
    try { const r = await api('/api/settings', 'PUT', { ...s, removeGoogleKey: dropKey }); setS(r.settings); setCompany(r.settings.company); setDropKey(false); setMsg({ ok: true, text: 'Settings saved. A design whose module or loss values changed asks you to press Recalculate.' }); }
    catch (e: any) { setMsg({ ok: false, text: e.message }); }
    setBusy(false);
  }

  return (
    <Shell>
      <div className="page-head"><h1>Settings</h1><button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></div>
      {msg && <div className={msg.ok ? 'okmsg' : 'error'} style={{ marginBottom: 14 }}>{msg.text}</div>}

      <div className="card"><div className="card-head">Your company (shown on reports)</div><div className="card-body" style={{ maxWidth: 620 }}>
        <div className="field"><label>Company name</label><input className="input" value={s.company.name} onChange={(e) => co('name', e.target.value)} /></div>
        <div className="field"><label>Email</label><input className="input" value={s.company.email} onChange={(e) => co('email', e.target.value)} /></div>
        <div className="field"><label>Phone</label><input className="input" value={s.company.phone} onChange={(e) => co('phone', e.target.value)} /></div>
        <div className="field"><label>Address</label><input className="input" value={s.company.address || ''} onChange={(e) => co('address', e.target.value)} /></div>
        <div className="field"><label>Logo</label>
          <div className="row">
            {s.company.logo && <img src={s.company.logo} alt="Logo" style={{ height: 40, maxWidth: 140, objectFit: 'contain', border: '1px solid var(--line)', borderRadius: 6, padding: 3 }} />}
            <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => logo(e.target.files?.[0])} />
            {s.company.logo && <button className="btn sm" onClick={() => co('logo', '')}>Remove</button>}
          </div>
        </div>
      </div></div>

      {(s as any).canSetKey && <div className="card"><div className="card-head">Sharper satellite imagery (optional) <span className="badge">admin only</span></div><div className="card-body" style={{ maxWidth: 760 }}>
        <div className="field" style={{ gridTemplateColumns: '160px 1fr' }}><label>Google Maps API key</label>
          <input className="input" type="text" name="maps-api-key" autoComplete="off" spellCheck={false} data-lpignore="true" data-1p-ignore style={{ WebkitTextSecurity: 'disc' } as any} placeholder={hasKey ? 'A key is saved. Paste a new one to replace it' : 'Paste your own key here'} value={s.googleMapsKey || ''} onChange={(e) => { setDropKey(false); setS({ ...s, googleMapsKey: e.target.value }); }} />
        </div>
        <p className="muted small">Without a key the app uses free Esri imagery, which is soft in many Indian towns (about 0.3 to 0.5 m per pixel). With your own Google key the editor loads Google satellite imagery at zoom 20, which shows shed edges, skylights and turbo vents clearly.</p>
        <p className="muted small">To get a key: open Google Cloud Console, create a project, turn on billing, enable <b>Map Tiles API</b>, then create an API key under Credentials and restrict it to that API (no website restriction: the key is used from the server). About 120 tiles are loaded each time a design is opened; Google gives a monthly free allowance. The Google Solar API aerial picture is switched on per login and is off by default. The key is saved on the server, is used for every company login, and is never shown again after saving. Company logins do not see this card.</p>
        {hasKey && <p className="muted small">A key is saved.</p>}
        {dropKey && <p className="muted small">The saved key will be removed when you press Save settings.</p>}
        {hasKey && <button className="btn sm" onClick={() => { setDropKey(true); setS({ ...s, googleMapsKey: '' }); }}>Remove key</button>}
      </div></div>}

      <div className="card"><div className="card-head">Solar modules<button className="btn sm" onClick={() => setS({ ...s, customModules: [...s.customModules, { id: 'c' + uid(), name: 'My module', watt: 590, length: 2.278, width: 1.134 }] })}>+ Add your own module</button></div>
        <table className="table mods">
          <thead><tr><th>Name</th><th>Power (W)</th><th>Length (m)</th><th>Width (m)</th><th /></tr></thead>
          <tbody>
            {s.customModules.map((m, i) => (
              <tr key={m.id}>
                <td><input className="input" value={m.name} onChange={(e) => mod(i, 'name', e.target.value)} /></td>
                <td data-l="Power, W" style={{ width: 130 }}><Num className="input" value={m.watt} min={50} max={1000} step={5} onCommit={(v) => mod(i, 'watt', v)} /></td>
                <td data-l="Length, m" style={{ width: 130 }}><Num className="input" value={m.length} min={0.5} max={3} step={0.001} onCommit={(v) => mod(i, 'length', v)} /></td>
                <td data-l="Width, m" style={{ width: 130 }}><Num className="input" value={m.width} min={0.5} max={3} step={0.001} onCommit={(v) => mod(i, 'width', v)} /></td>
                <td style={{ width: 60 }}><button className="icon-btn danger" title="Remove" onClick={() => setS({ ...s, customModules: s.customModules.filter((_, j) => j !== i) })}>🗑</button></td>
              </tr>
            ))}
            {BUILTIN_MODULES.map((m) => <tr key={m.id}><td className="muted">{m.name} <span className="badge">built in</span></td><td className="muted" data-l="Power, W">{m.watt}</td><td className="muted" data-l="Length, m">{m.length}</td><td className="muted" data-l="Width, m">{m.width}</td><td className="wide-only" /></tr>)}
          </tbody>
        </table>
        <div className="card-body muted small">Add the exact make and model you quote (name, watt and datasheet size) so the report shows it. A module that a design still uses cannot be removed.</div>
      </div>

      {user && <div className="card"><div className="card-head">Password</div><div className="card-body" style={{ maxWidth: 620 }}>
        <p className="muted small" style={{ marginTop: 0 }}>You sign in as <b>{user.email}</b>. Changing the password signs out every other device.</p>
        <PasswordForm login={user.email} onDone={() => { setMsg({ ok: true, text: 'Your password is changed.' }); window.scrollTo(0, 0); }} />
      </div></div>}

      <div className="card"><div className="card-head">Generation calculation<button className="btn sm" onClick={() => setS({ ...s, losses: DEFAULT_LOSSES })}>Reset to defaults</button></div><div className="card-body" style={{ maxWidth: 720 }}>
        {LOSS_FIELDS.map(([k, label, help, min, max, step]) => (
          <div className="field" key={k} style={{ gridTemplateColumns: '240px 130px 1fr' }}>
            <label>{label}</label>
            <Num className="input" value={s.losses[k]} min={min} max={max} step={step} onCommit={(v) => setS((q) => q && { ...q, losses: { ...q.losses, [k]: v } })} />
            <span className="muted small">{help}</span>
          </div>
        ))}
        <p className="muted small">Weather data comes from NASA POWER (free, long-term monthly averages). It usually reads a little higher than paid datasets such as Meteonorm in North India; use “Irradiance adjustment” if you want more conservative numbers.</p>
      </div></div>
    </Shell>
  );
}
