'use client';
import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import LocationPicker from './LocationPicker';
import { api } from '@/lib/client';
import { parseLatLng } from '@/lib/maplink';
import { layoutSheds } from '@/lib/sheds';
import { locate, nearText, type Fix } from '@/lib/locate';
import { TOUCH, useMedia } from '@/lib/useMedia';

export default function CreateProject({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [mode, setMode] = useState<'map' | 'shed'>('map'); // shed = no map: the project starts from typed shed dimensions
  // the sheds of a no-map project stand in rows from west to east, "gap" metres apart
  const [sheds, setSheds] = useState([{ length: '40', width: '20', height: '6', tilt: '0', slopeAz: 180, setback: '0.3' }]);
  const [at, setAt] = useState(0); // the shed being edited
  const [gap, setGap] = useState('3');
  const [perRow, setPerRow] = useState(''); // empty = all in one row
  const inRow = Math.max(1, Math.min(20, Math.round(Number(perRow)) || sheds.length));
  const shed = sheds[Math.min(at, sheds.length - 1)];
  const sh = (k: string, v: string | number) => setSheds((l) => l.map((x, i) => (i === at ? { ...x, [k]: v } : x)));
  const addShed = () => { if (sheds.length >= 20) return; setSheds((l) => [...l, { ...l[l.length - 1] }]); setAt(sheds.length); };
  const dropShed = () => { setSheds((l) => l.filter((_, i) => i !== at)); setAt((i) => Math.max(0, Math.min(i, sheds.length - 2))); };
  const [loc, setLoc] = useState('');
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [within, setWithin] = useState(0); // how far the place found reaches around the pin, in metres (0 = an exact spot)
  const [matches, setMatches] = useState<{ label: string; lat: number; lng: number; within?: number }[]>([]);
  const [f, setF] = useState({ name: '', clientName: '', phone: '', email: '', address: '', displayAddress: '', type: 'commercial' });
  const [matchNote, setMatchNote] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const errBox = useRef<HTMLDivElement>(null);
  useEffect(() => { if (err) errBox.current?.scrollIntoView({ block: 'center' }); }, [err]); // the button may be far below the message
  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  // answers already received in this window: pressing Find again on the same text asks the server nothing
  const seen = useRef(new Map<string, any>());
  const once = async (key: string, ask: () => Promise<any>) => {
    if (!seen.current.has(key)) seen.current.set(key, await ask());
    return seen.current.get(key);
  };

  // the place where this phone or computer is now
  const touch = useMedia(TOUCH);
  const seeking = useRef<AbortController | null>(null);
  const [live, setLive] = useState<{ busy: boolean; accuracy: number | null } | null>(null);
  useEffect(() => () => seeking.current?.abort(), []);
  async function useLive() {
    if (seeking.current) { seeking.current.abort(); return; } // pressed again: the position found so far will do
    const mine = new AbortController();
    seeking.current = mine;
    setErr(''); setMatches([]); setMatchNote(''); setLive({ busy: true, accuracy: null });
    try {
      const fix: Fix | null = await locate((q) => { if (seeking.current === mine) { setPos({ lat: q.lat, lng: q.lng }); setLive({ busy: true, accuracy: q.accuracy }); } }, mine.signal);
      if (seeking.current !== mine) return; // another place was chosen meanwhile
      seeking.current = null;
      if (!fix) { setLive(null); return; }
      await place(fix.lat, fix.lng, undefined, fix.accuracy);
    } catch (e: any) {
      if (seeking.current !== mine) return;
      seeking.current = null; setLive(null); setErr(e.message);
    }
  }

  // accuracy: only for the live location; it is dropped as soon as the pin is put anywhere else
  async function place(lat: number, lng: number, label?: string, accuracy?: number, reach = 0) {
    const running = seeking.current; seeking.current = null; running?.abort();
    setLive(accuracy === undefined ? null : { busy: false, accuracy });
    setPos({ lat, lng }); setWithin(reach); setMatches([]); setMatchNote(''); setErr('');
    let address = label || '';
    if (!address) {
      try { address = (await once(`at:${lat.toFixed(5)},${lng.toFixed(5)}`, () => api(`/api/geocode?lat=${lat}&lng=${lng}`))).address || ''; } catch { /* address stays as typed */ }
    }
    if (address) setF((s) => ({ ...s, address, displayAddress: !s.displayAddress || s.displayAddress === s.address ? address : s.displayAddress })); // it follows the place until the user types their own
  }

  async function find() {
    if (busy) return; // a search is already running
    const t = loc.trim();
    if (!t) { setErr(mode === 'shed' ? 'Type the nearest town or city, or leave it empty.' : 'Paste a Google Maps link, coordinates, or type a place name.'); return; }
    setErr(''); setMatches([]); setMatchNote('');
    const direct = parseLatLng(t);
    setBusy('find');
    if (direct && !direct.approx) { await place(direct.lat, direct.lng); setBusy(''); return; }
    try {
      if (/^https?:\/\//i.test(t)) {
        const r = await once(`link:${t}`, () => api('/api/maplink', 'POST', { text: t }));
        if (r.results) { // the link names a place but has no position: offer the map matches, never guess
          setMatches(r.results);
          setMatchNote(`This link has no exact position in it, only the name “${r.name}”. ${r.match === 'exact' ? 'These are the map matches for that name' : r.match === 'near' ? 'The exact place is not on the map; these are the nearest areas found' : 'Nothing in India has this name; these matches are in other countries'}: pick one, then drag the pin onto the roof. For an exact pin, copy the coordinates from Google Maps instead.`);
        } else {
          await place(r.lat, r.lng, undefined, undefined, r.approx ? 500 : 0);
          if (r.approx) setMatchNote('This link gives the centre of the map view, not an exact pin. Check the pin and drag it onto the roof.');
        }
      } else {
        const r = await once(`q:${t.toLowerCase()}`, () => api(`/api/geocode?q=${encodeURIComponent(t)}`));
        if (!r.results.length) setErr('No place found with that name. Try a nearby town, or paste a Google Maps link.');
        // only an exact match inside India is placed straight away; anything less sure is offered as a choice
        else if (r.results.length === 1 && r.match === 'exact') await place(r.results[0].lat, r.results[0].lng, r.results[0].label, undefined, r.results[0].within);
        else { setMatches(r.results); setMatchNote(r.match === 'near' ? 'The exact place is not on the map. These are the nearest areas found: pick one, then drag the pin onto the roof.' : r.match === 'abroad' ? 'Nothing in India has this name. These matches are in other countries: pick one only if that is really the site, or paste a Google Maps link instead.' : ''); }
      }
    } catch (e: any) { setErr(e.message); }
    setBusy('');
  }

  async function create() {
    const bad = sheds.findIndex((s) => !(Number(s.length) >= 1 && Number(s.length) <= 1000) || !(Number(s.width) >= 1 && Number(s.width) <= 1000));
    if (mode === 'map' && !pos) { setErr('Set the project location first: use your live location, or paste a Google Maps link or type a place and press Find.'); return; }
    if (mode === 'shed' && bad >= 0) { setAt(bad); setErr(`Enter the length and width of shed ${bad + 1} in metres.`); return; }
    if (mode === 'shed') {
      const off = sheds.findIndex((s) => [[s.height, 80], [s.tilt, 60], [s.setback, 10]].some(([v, max]) => String(v).trim() === '' || !(Number(v) >= 0 && Number(v) <= Number(max))));
      if (off >= 0) { setAt(off); setErr(`Check shed ${off + 1}: roof height 0 to 80 m, roof tilt 0 to 60 degrees, edge margin 0 to 10 m.`); return; }
      if (sheds.length > 1 && !(gap.trim() !== '' && Number(gap) >= 0 && Number(gap) <= 200)) { setErr('Enter a gap between the sheds from 0 to 200 m.'); return; }
    }
    if (!f.name.trim()) { setErr('Enter a project name.'); return; }
    if (!f.clientName.trim()) { setErr('Enter the client name.'); return; }
    if (f.email && !/^\S+@\S+\.\S+$/.test(f.email)) { setErr('The email address does not look right.'); return; }
    setBusy('create'); setErr('');
    try {
      if (mode === 'shed') {
        const r = await api('/api/projects', 'POST', { ...f, ...(pos || {}), noMap: true, gap: Number(gap), perRow: inRow, sheds: sheds.map((s) => ({ length: Number(s.length), width: Number(s.width), height: Number(s.height), tilt: Number(s.tilt), slopeAz: s.slopeAz, setback: Number(s.setback) })) });
        router.push(`/designs/${r.project.designs[0].id}/edit`); // straight to the editor: the shed is already there
        return;
      }
      const r = await api('/api/projects', 'POST', { ...f, ...pos });
      router.push(`/projects/${r.project.id}`);
    } catch (e: any) { setErr(e.message); setBusy(''); }
  }

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-head">Create a new project<button className="icon-btn" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="modal-body">
          <div className="seg" style={{ marginBottom: 14 }}>
            <button className={mode === 'map' ? 'on' : ''} onClick={() => { setMode('map'); setErr(''); }}>Find on the map</button>
            <button className={mode === 'shed' ? 'on' : ''} onClick={() => { setMode('shed'); setErr(''); }}>Shed dimensions (no map)</button>
          </div>
          {err && <div className="error" role="alert" ref={errBox}>{err}</div>}
          <div className="create-grid">
            <div className="cg-loc">
              <div className="field">
                <label>{mode === 'shed' ? 'Nearest town' : <>Location <span className="req">*</span></>}</label>
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <input className="input" autoFocus={!touch} enterKeyHint="search" placeholder={mode === 'shed' ? 'Optional: town or city, for sun and weather' : 'Paste Google Maps link, coordinates, or type a place'} value={loc}
                    onChange={(e) => setLoc(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && find()} />
                  <button className="btn dark" onClick={find} disabled={busy === 'find'}>{busy === 'find' ? 'Finding…' : 'Find'}</button>
                </div>
              </div>
              <div className="live-row">
                <button type="button" className={`btn live${live?.busy ? ' busy' : ''}`} onClick={useLive} disabled={busy === 'find'}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="2" fill="currentColor" /><path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" /></svg>
                  {live?.busy ? (live.accuracy ? 'Use this position now' : 'Finding your location…') : 'Use my live location'}
                </button>
                {live?.accuracy != null && (
                  <p className="muted small" role="status">{live.busy ? `Within about ${nearText(live.accuracy)}, getting more exact…`
                    : mode === 'shed' ? 'Sun and weather will be for the place you are at now.'
                    : live.accuracy > 100 ? `Only right to about ${nearText(live.accuracy)}. Drag the pin onto the roof, or try again with GPS on.`
                    : `The pin is where you are, right to about ${nearText(live.accuracy)}. Drag it to the middle of the roof if needed.`}</p>
                )}
              </div>
              {matchNote && <p className="muted small" style={{ margin: '0 0 6px' }}>{matchNote}</p>}
              {matches.length > 0 && (
                <div className="results-list">{matches.map((m, i) => <button key={i} onClick={() => place(m.lat, m.lng, m.label, undefined, m.within)}>{m.label}</button>)}</div>
              )}
            </div>
            <div className="cg-form">
              <div className="field"><label>Project name <span className="req">*</span></label><input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} /></div>
              <div className="field"><label>Client name <span className="req">*</span></label><input className="input" value={f.clientName} onChange={(e) => set('clientName', e.target.value)} /></div>
              <div className="field"><label>Client number</label><input className="input" type="tel" autoComplete="off" placeholder="+91" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></div>
              <div className="field"><label>Email</label><input className="input" type="email" autoCapitalize="none" autoComplete="off" value={f.email} onChange={(e) => set('email', e.target.value)} /></div>
              <div className="field"><label>Display address</label><input className="input" placeholder="Address to show in the report" value={f.displayAddress} onChange={(e) => set('displayAddress', e.target.value)} /></div>
              <div className="field">
                <label>Project type</label>
                <div className="seg">
                  <button className={f.type === 'residential' ? 'on' : ''} onClick={() => set('type', 'residential')}>Residential</button>
                  <button className={f.type === 'commercial' ? 'on' : ''} onClick={() => set('type', 'commercial')}>Commercial</button>
                </div>
              </div>
            </div>
            <div className="cg-map">
              {mode === 'map' ? (<>
              {/* The map is made of paid tiles: it opens only when a place is known, and for the live location once that has settled. */}
              {pos && !live?.busy ? (<>
              <LocationPicker lat={pos.lat} lng={pos.lng} address={f.address} accuracy={live?.accuracy} within={within} onChange={(a, b) => place(a, b)} />
              <p className="muted small" style={{ marginTop: 8 }}>
                Pin at <b>{pos.lat.toFixed(6)}, {pos.lng.toFixed(6)}</b>. Drag the pin or {touch ? 'tap' : 'click'} the map to put it exactly on the roof.
              </p>
              </>) : <div className="pick-map none"><p className="muted">{live?.busy ? 'The map opens when your location is found.' : 'The map opens here when you press Find or use your live location.'}</p></div>}
              </>) : (
                <div>
                  <div className="shed-tabs">
                    {sheds.map((_, i) => <button key={i} className={i === at ? 'on' : ''} onClick={() => setAt(i)}>Shed {i + 1}</button>)}
                    {sheds.length < 20 && <button className="add" onClick={addShed} title="Add another shed with the same size, then change it">+ Add shed</button>}
                  </div>
                  <div className="shed-form">
                  <svg className="shed-plan" viewBox="0 0 200 110" role="img" aria-label="Shed outline">
                    {(() => {
                      const dims = sheds.map((s) => ({ L: Math.max(Number(s.length) || 1, 1), W: Math.max(Number(s.width) || 1, 1) }));
                      const spots = layoutSheds(dims.map((d) => ({ length: d.L, width: d.W })), Math.max(Number(gap) || 0, 0), inRow), one = dims.length === 1; // the same places the server gives them
                      const total = 2 * Math.max(...spots.map((q) => Math.max(q.x + q.length / 2, q.length / 2 - q.x))), deep = 2 * Math.max(...spots.map((q) => Math.max(q.z + q.width / 2, q.width / 2 - q.z)));
                      const k = Math.min(150 / total, 74 / deep), rows = Math.ceil(dims.length / inRow);
                      return <>
                        {spots.map((q, i) => {
                          const w = q.length * k, h = q.width * k, x0 = 100 + q.x * k - w / 2, y = 52 + q.z * k - h / 2;
                          return <g key={i} onClick={() => setAt(i)} style={{ cursor: 'pointer' }}>
                            <rect x={x0} y={y} width={w} height={h} rx="2" fill={i === at ? 'rgba(240,140,0,.22)' : 'rgba(240,140,0,.08)'} stroke="var(--sun-d)" strokeWidth={i === at ? 1.8 : 1} />
                            {!one && <text x={x0 + w / 2} y={y + h / 2 + 3} textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--ink2)">{i + 1}</text>}
                            {one && <text x={x0 - 5} y="54" textAnchor="end" fontSize="9" fill="var(--ink2)">{shed.width || 0} m</text>}
                          </g>;
                        })}
                        <text x="100" y={52 + (deep * k) / 2 + 12} textAnchor="middle" fontSize="9" fill="var(--ink2)">{one ? `${shed.length || 0} m (east–west)` : `${dims.length} sheds in ${rows === 1 ? 'one row' : `${rows} rows`} · ${Math.round(total * 10) / 10} × ${Math.round(deep * 10) / 10} m in all`}</text>
                        <text x="192" y="12" textAnchor="end" fontSize="9" fontWeight="700" fill="var(--ink2)">N ↑</text>
                      </>;
                    })()}
                  </svg>
                  <div className="field"><label>Length<br /><span className="muted small">east to west, m</span></label><input className="input" type="number" min={0} step={0.5} value={shed.length} onChange={(e) => sh('length', e.target.value)} /></div>
                  <div className="field"><label>Width<br /><span className="muted small">north to south, m</span></label><input className="input" type="number" min={0} step={0.5} value={shed.width} onChange={(e) => sh('width', e.target.value)} /></div>
                  <div className="field"><label>Roof height<br /><span className="muted small">at the lowest edge, m</span></label><input className="input" type="number" min={0} step={0.5} value={shed.height} onChange={(e) => sh('height', e.target.value)} /></div>
                  <div className="field"><label>Roof tilt<br /><span className="muted small">0 = flat roof, degrees</span></label><input className="input" type="number" min={0} step={0.5} value={shed.tilt} onChange={(e) => sh('tilt', e.target.value)} /></div>
                  {Number(shed.tilt) > 0 && (
                    <div className="field"><label>Slopes down to</label>
                      <div className="seg">{[['N', 0], ['E', 90], ['S', 180], ['W', 270]].map(([l, az]) => <button key={l} className={shed.slopeAz === az ? 'on' : ''} onClick={() => sh('slopeAz', az as number)}>{l}</button>)}</div>
                    </div>
                  )}
                  <div className="field"><label>Edge margin<br /><span className="muted small">kept free of panels, m</span></label><input className="input" type="number" min={0} step={0.05} value={shed.setback} onChange={(e) => sh('setback', e.target.value)} /></div>
                  {sheds.length > 1 && <>
                    <div className="field"><label>Gap between sheds<br /><span className="muted small">same for all, m</span></label><input className="input" type="number" min={0} step={0.5} value={gap} onChange={(e) => setGap(e.target.value)} /></div>
                    <div className="field"><label>Sheds in each row<br /><span className="muted small">empty = all in one row</span></label><input className="input" type="number" min={1} max={20} step={1} placeholder={String(sheds.length)} value={perRow} onChange={(e) => setPerRow(e.target.value)} /></div>
                    <div className="field"><label>Shed {at + 1}</label><button className="btn" onClick={dropShed}>Remove this shed</button></div>
                  </>}
                  </div>
                  <p className="muted small" style={{ marginTop: 8 }}>
                    The project opens in the editor with {sheds.length > 1 ? `these ${sheds.length} sheds` : 'this shed'} on plain ground, ready for panels. Everything can be changed there, and more sheds can be added.{' '}
                    {pos ? <>Sun and weather data: <b>{f.address || `${pos.lat.toFixed(3)}, ${pos.lng.toFixed(3)}`}</b>.</> : <>No town set: generation figures will use central India and are only approximate. Add the nearest town for accurate figures.</>}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={create} disabled={busy === 'create'}>{busy === 'create' ? 'Creating…' : 'Create project'}</button>
        </div>
      </div>
    </div>
  );
}
