'use client';
// "See the panels on your roof": the page that opens the phone's camera and shows a home's design on the real roof.
// Android: the live view of lib/arScene.ts. iPhone and iPad: Apple's own AR viewer with a file made from the design.
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointer } from 'react';
import Link from 'next/link';
import { useDesign } from '@/lib/useDesign';
import { api, fmt } from '@/lib/client';
import { arModel, arRoofs, AR_MAX_PANELS, roofCorners, type ArModel, type Corner } from '@/lib/ar';
import { clockToSolar, dayOfYear, sunVector } from '@/lib/sun';
import type { ArInfo, ArScene } from '@/lib/arScene';
import type { Take } from '@/lib/arCapture';
import { I, useSureTaps } from './EditorTouch';

type Way = 'asking' | 'live' | 'apple' | 'none';
// Apple's viewer opens from Safari and from the big browsers on the iPhone, not from windows inside other apps.
function appleViewer(): boolean {
  if (!/iPhone|iPad|iPod/.test(navigator.userAgent) && !(/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return false;
  if ((window as any).webkit?.messageHandlers) return /CriOS\/|EdgiOS\/|FxiOS\/|GSA\/|DuckDuckGo\//.test(navigator.userAgent);
  return !!document.createElement('a').relList?.supports?.('ar');
}
const NO_CAMERA = 'Chrome did not give this page the camera picture. Allow the camera in the site settings and open the camera view again. Or press Hide buttons and use the screen recorder of the phone.';
const ICONS = { video: 'M4 7h11v10H4zM15 11l5-3v8l-5-3', pano: 'M3 6c6 2.5 12 2.5 18 0v12c-6-2.5-12-2.5-18 0z', x: 'M6 6l12 12M18 6L6 18' };
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

export default function ArScreen({ id, share }: { id?: string; share?: string }) {
  const { design, project, settings, mods, error } = useDesign(id, share);
  const [way, setWay] = useState<Way>('asking'), [roofId, setRoofId] = useState('');
  const [live, setLive] = useState(false), [info, setInfo] = useState<ArInfo | null>(null), [said, setSaid] = useState(''), [fault, setFault] = useState('');
  const [bare, setBare] = useState(false), [outline, setOutline] = useState(true), [file, setFile] = useState(''), [link, setLink] = useState('');
  const [takes, setTakes] = useState<Take[]>([]), [fresh, setFresh] = useState(''), [word, setWord] = useState(''); // videos and panoramas of this visit; fresh = the one just made; word = what went wrong with one
  const root = useRef<HTMLDivElement>(null), ar = useRef<ArScene | null>(null), fingers = useRef(new Map<number, { x: number; y: number }>());

  useSureTaps();
  const roofs = useMemo(() => (design ? arRoofs(design, mods) : []), [design, mods]);
  const roof = roofs.find((r) => r.shed.id === roofId) || roofs[0];
  const model = useMemo(() => (design && roof ? arModel(design, mods, roof.shed.id) : null), [design, mods, roof]);
  const corners = useMemo(() => (model ? roofCorners(model.edge) : []), [model]);
  const home = share ? `/view/${share}` : `/designs/${id}`;

  useEffect(() => {
    if (appleViewer()) { setWay('apple'); return; }
    import('@/lib/arScene').then((m) => m.arOnThisPhone()).then((yes) => setWay(yes ? 'live' : 'none'), () => setWay('none'));
  }, []);
  const kept = useRef<Take[]>([]); kept.current = takes;
  useEffect(() => () => { ar.current?.dispose(); ar.current = null; kept.current.forEach((t) => URL.revokeObjectURL(t.url)); }, []);
  // iPhone: the address of the file is fetched before the tap, because the viewer opens only straight from a tap
  const type = project?.type, rid = roof?.shed.id;
  useEffect(() => {
    if (way !== 'apple' || !rid || type !== 'residential') return;
    if (share) { setFile(`/api/share/${share}/ar/roof.usdz?roof=${encodeURIComponent(rid)}`); return; }
    const get = () => { api<{ url: string }>(`/api/designs/${id}/ar`, 'POST', { roof: rid }).then((r) => setFile(r.url), (e) => setFault(e.message)); };
    get(); const t = setInterval(get, 15 * 60000), back = () => { if (document.visibilityState === 'visible') get(); };
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back); };
  }, [way, rid, type, share, id]);

  const openLive = async () => {
    if (!model || !project || !root.current) return;
    setFault(''); setSaid(''); setWord(''); setFresh(''); setBare(false); setOutline(true); setLive(true);
    const now = new Date(), day = dayOfYear(now.getMonth(), now.getDate()), hour = now.getUTCHours() + now.getUTCMinutes() / 60 + project.utcOffset;
    try {
      const { ArScene } = await import('@/lib/arScene');
      ar.current?.dispose();
      const s = ar.current = new ArScene(root.current, model, sunVector(project.lat, day, clockToSolar(hour, day, project.lng, project.utcOffset)), setInfo, () => { setLive(false); fingers.current.clear(); },
        (t) => { if (typeof t === 'string') { setWord(t); return; } setWord(''); setTakes((l) => [t, ...l]); setFresh(t.url); navigator.vibrate?.(30); });
      setInfo(s.info);
      await s.start();
    } catch (e: any) {
      ar.current?.dispose(); ar.current = null; setLive(false);
      setFault(e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'The camera is blocked for this site. Allow it in the browser’s site settings, then press the button again.' : 'The camera view could not start. Close other apps that use the camera and check that Google Play Services for AR is installed, then try again.');
    }
  };
  const openApple = () => {
    if (!file) return;
    const a = document.createElement('a'), img = document.createElement('img');
    img.src = PIXEL; a.appendChild(img); a.rel = 'ar'; a.href = `${file}#allowsContentScaling=0`; a.click();
  };
  const copyLink = async () => {
    try {
      const url = `${location.origin}/view/${share || (await api<{ token: string }>(`/api/designs/${id}/share`, 'POST')).token}/ar`;
      setLink(url); await navigator.clipboard?.writeText(url).catch(() => {});
    } catch (e: any) { setFault(e.message); }
  };

  const mark = async () => { const why = await ar.current?.mark(); setSaid(why && why !== 'ended' ? why : ''); if (why === '') navigator.vibrate?.(30); };
  // from here until the end of the recording the panels cannot be moved
  const record = (kind: 'video' | 'pano') => { fingers.current.clear(); setWord(info?.film ? ar.current?.record(kind) || '' : NO_CAMERA); };
  const forget = (t: Take) => { URL.revokeObjectURL(t.url); setTakes((l) => l.filter((q) => q !== t)); setFresh(''); };
  // placed: one finger moves the design over the roof, two fingers turn it
  const down = (e: RPointer) => { if (info?.take || fresh || (e.target as HTMLElement).closest('button')) return; if (bare) { setBare(false); return; } fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const move = (e: RPointer) => {
    const f = fingers.current, was = f.get(e.pointerId); if (!was || info?.step !== 'placed') return;
    const at = { x: e.clientX, y: e.clientY }, W = window.innerWidth, H = window.innerHeight;
    if (f.size === 1) ar.current?.drag(was.x / W, was.y / H, at.x / W, at.y / H);
    else if (f.size === 2) { const other = [...f].find(([k]) => k !== e.pointerId)![1], a = Math.atan2(was.y - other.y, was.x - other.x), b = Math.atan2(at.y - other.y, at.x - other.x); let d = b - a; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; ar.current?.twist(-d); }
    f.set(e.pointerId, at);
  };
  const up = (e: RPointer) => fingers.current.delete(e.pointerId);

  if (!design || !project) return <div className="arp"><div className="arp-in">{error ? <div className="error">{error}</div> : <p className="muted">Loading…</p>}</div></div>;
  const ok = project.type === 'residential' && !!model && !model.big, just = takes.find((t) => t.url === fresh);
  return (
    <div className="arp">
      <div className="viewer-top"><Link className="btn sm" href={home} aria-label="Back to the design">←<span className="wide-only"> Back</span></Link><b className="arp-name">{project.name}</b></div>
      <div className="arp-in">
        <h1>See the panels on your roof</h1>
        {project.type !== 'residential' ? <p>The camera view is made for home roofs. This project is commercial.</p>
          : !model ? <><p>This design has no panels on a roof yet.</p>{!share && <Link className="btn primary" href={`/designs/${id}/edit`}>Add panels</Link>}</>
          : !ok ? <p>{model.panels > AR_MAX_PANELS ? `The camera view shows up to ${AR_MAX_PANELS} panels. This roof has ${model.panels}.` : 'This layout has too many separate stands for the camera view. Put the panels closer together, in fewer and larger sets.'}</p> : <>
            <p className="arp-lead">{model.panels} panel{model.panels > 1 ? 's' : ''}, {fmt(model.kwp)} kWp, shown in true size{roofs.length > 1 ? ` on ${roof.shed.name}` : ''}.</p>
            {roofs.length > 1 && <div className="seg arp-roofs">{roofs.map((r) => <button key={r.shed.id} className={r === roof ? 'on' : ''} onClick={() => setRoofId(r.shed.id)}>{r.shed.name}</button>)}</div>}
            <Plan model={model} corners={way === 'apple' ? [] : corners} />
            {way === 'asking' && <p className="muted">Checking this phone…</p>}
            {way === 'live' && <>
              <ol className="arp-steps">
                <li>Find the corners on the roof first: {corners.map((c, i) => `${i + 1} ${c.name}`).join(', ')}.</li>
                <li>Open the camera and go to corner 1. Put the ring exactly where the walls meet the floor and mark it. Then do the same at {corners.slice(1, -1).map((_, i) => i + 2).join(', ')} and {corners.length}.</li>
                <li>After the last corner the structure goes up, and then the panels. Walk around and under them.</li>
                <li>Press <b>Video</b> or <b>Panorama</b> to keep what you see, with the panels in it.</li>
              </ol>
              <button className="btn primary arp-go" onClick={openLive}>Open the camera</button>
            </>}
            {way === 'apple' && <>
              <ol className="arp-steps">
                <li>Stand on the roof, open the camera and point it at the floor. Move slowly until the panels appear.</li>
                <li>Drag the model, and turn it with two fingers, until the orange outline lies along the roof edges. The arrow marked N points north.</li>
                <li>Walk around and under the panels.</li>
                <li>For a video, hold the round button of Apple’s camera view. A tap on it takes a photo.</li>
              </ol>
              <button className="btn primary arp-go" onClick={openApple} disabled={!file}>{file || fault ? 'Open the camera' : 'Preparing…'}</button>
            </>}
            {way === 'none' && <>
              <div className="note">{/Android/.test(navigator.userAgent) ? 'This browser cannot show the camera view. Open the page in Chrome, and install “Google Play Services for AR” from the Play Store. Some phones do not support it.' : /iPhone|iPad/.test(navigator.userAgent) ? 'This window cannot open the camera view. Open the page in Safari.' : 'The camera view works on a phone. Open this page on one while you stand on the roof.'}</div>
              <button className="btn primary arp-go" onClick={copyLink}>Copy a link for the phone</button>
              {link && <p className="arp-link">Copied: <span>{link}</span><br />Anyone with this link can see the design in 3D, without signing in.</p>}
            </>}
            {fault && <div className="error" role="alert">{fault}</div>}
            {!live && word && <div className="error" role="alert">{word}</div>}
            {!live && takes.length > 0 && <section className="arp-takes"><h2>Your recordings</h2><p className="muted small">They are only on this phone. Save them before you leave this page.</p>{takes.map((t) => <Shot key={t.url} take={t} name={project.name} onForget={() => forget(t)} />)}</section>}
            <p className="muted small">Use the camera view to show the layout, not to measure. Stay away from the roof edge while you look at the screen.</p>
          </>}
        {settings?.company.name && <p className="muted small">Design by {settings.company.name}</p>}
      </div>
      <div ref={root} className={`arv${live ? ' on' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {live && info?.take && <Recording info={info} ar={ar.current} />}
        {live && !info?.take && just && <div className="arv-shot"><Shot take={just} name={project.name} onForget={() => forget(just)} /><button className="arv-main" onClick={() => setFresh('')}>Back to the camera</button></div>}
        {live && info && model && !bare && !info.take && !just && <>
          <div className="arv-top">
            {info.step === 'placed' ? <div className="arv-chip"><b>{model.panels} panels</b> {fmt(model.kwp)} kWp</div> : <Plan model={model} corners={corners} info={info} />}
            <button className="arv-x" onClick={() => ar.current?.stop()} aria-label="Close the camera view"><I d={ICONS.x} /></button>
          </div>
          <div className="arv-low" role="status">
            {(said || word) && <div className="arv-say">{said || word}</div>}
            {info.step === 'corner' ? <>
              <Guide info={info} corners={corners} />
              <button className="arv-main" onClick={mark} disabled={!info.floor}>Mark corner {info.n + 1}</button>
              <div className="arv-row">
                {info.last >= 0 && <button onClick={() => { ar.current?.back(); setSaid(''); }}>Corner {info.last + 1} again</button>}
                {ar.current?.canSkip() && <button onClick={() => { ar.current?.skip(); setSaid(''); }}>Skip corner {info.n + 1}</button>}
                {info.last < 0 && <button disabled={!info.floor} onClick={() => setSaid(ar.current?.drop() || '')}>Place by hand</button>}
              </div>
            </> : info.step === 'check' ? <>
              <p>{info.off ? `The corners do not fit together. Corner ${info.n + 1} seems to be in the wrong place.`
                : info.level ? `Corner ${info.n + 1} is ${fmt(Math.abs(info.level), 1)} m ${info.level > 0 ? 'higher' : 'lower'} than corner ${info.last + 1}. Aim at the roof floor, not at the top of a wall.`
                : `From corner ${info.last + 1} to corner ${info.n + 1} you marked ${fmt(apart(corners, info) + info.fault, 1)} m. The design has ${fmt(apart(corners, info), 1)} m. Is this the right corner?`}</p>
              <button className="arv-main" onClick={() => ar.current?.back()}>Mark corner {info.n + 1} again</button>
              <div className="arv-row"><button onClick={() => ar.current?.accept()}>Use it anyway</button></div>
            </> : <>
              {info.turned ? <><p>By the compass, the panels face the wrong way here.</p><div className="arv-row"><button className="on" onClick={() => ar.current?.turnRound()}>Turn them round</button><button onClick={() => ar.current?.keepSide()}>It is right</button></div></>
                : <p>{info.off > 0 && `Your corners fit the design to ${fmt(info.off, 2)} m. `}Walk around it. One finger moves the design, two fingers turn it.</p>}
              <div className="arv-row arv-film"><button onClick={() => record('video')}><I d={ICONS.video} />Video</button><button onClick={() => record('pano')}><I d={ICONS.pano} />Panorama</button></div>
              <div className="arv-row"><button onClick={() => { ar.current?.again(); setSaid(''); setWord(''); }}>Mark again</button><button onClick={() => { setOutline(!outline); ar.current?.showOutline(!outline); }}>{outline ? 'Hide outline' : 'Show outline'}</button><button onClick={() => setBare(true)}>Hide buttons</button></div>
            </>}
          </div>
        </>}
        {live && bare && !info?.take && !just && <div className="arv-back">Tap the screen to bring the buttons back</div>}
      </div>
    </div>
  );
}

// While a video or a panorama is made: only what is needed for it. None of this is in the picture.
function Recording({ info, ar }: { info: ArInfo; ar: ArScene | null }) {
  const pano = useCallback((c: HTMLCanvasElement | null) => ar?.showPano(c), [ar]), two = (n: number) => String(n).padStart(2, '0');
  if (info.take === 'video') return <>
    <div className="arv-top"><div className="arv-chip arv-rec" role="timer"><i />{info.hint === 'starting' ? 'Starting…' : `${two(Math.floor(info.count / 60))}:${two(info.count % 60)}`}</div></div>
    <div className="arv-stop"><span className="arv-chip">The panels are fixed. Walk around them.</span><button onClick={() => ar?.finish()} aria-label="Stop the video"><i /></button></div>
  </>;
  return <>
    <div className="arv-top"><div className="arv-chip arv-rec"><i />{info.count}°</div><button className="arv-x" onClick={() => ar?.cancel()} aria-label="Cancel the panorama"><I d={ICONS.x} /></button></div>
    <div className="arv-low" role="status">
      <canvas className="arv-pano" ref={pano} width={640} height={265} />
      {info.hint ? <div className="arv-say">{info.hint === 'slower' ? 'Slower, or the picture gets blurred.' : 'Do not walk. Turn on the spot.'}</div> : <p>Stay where you are and turn slowly to one side. It ends by itself after a full turn.</p>}
      <button className="arv-main" onClick={() => ar?.finish()} disabled={info.count < 25}>Done</button>
    </div>
  </>;
}

// A finished video or panorama, with the ways to keep it.
function Shot({ take, name, onForget }: { take: Take; name: string; onForget: () => void }) {
  const [state, setState] = useState(''), can = useMemo(() => { try { return !!navigator.canShare?.({ files: [take.file] }); } catch { return false; } }, [take]);
  const save = () => { const a = document.createElement('a'); a.href = take.url; a.download = take.file.name; document.body.appendChild(a); a.click(); a.remove(); setState('Saved to the downloads of this phone.'); };
  const share = () => { navigator.share({ files: [take.file], title: name }).then(() => setState(''), (e) => { if (e?.name !== 'AbortError') setState('Sharing did not work here. Save it, and share it from the gallery of the phone.'); }); };
  return <div className="shot">
    {take.kind === 'video' ? <video src={take.url} controls playsInline muted preload="auto" /> : <div className="shot-wide"><img src={take.url} alt="Panorama of the roof with the panels" onLoad={(e) => { const box = e.currentTarget.parentElement!; box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2; }} /></div>}
    <div className="shot-row"><button className="on" onClick={save}>Save</button>{can && <button onClick={share}>Share</button>}<button onClick={onForget}>Delete</button></div>
    <p>{state || `${take.kind === 'video' ? `Video, ${take.secs} s` : 'Panorama. Slide it to see all of it'}, ${fmt(take.file.size / 1e6, 1)} MB`}</p>
  </div>;
}

const apart = (corners: Corner[], { n, last }: ArInfo) => (last < 0 ? 0 : Math.hypot(corners[n].at[0] - corners[last].at[0], corners[n].at[2] - corners[last].at[2])); // metres in the design between this corner and the one before
function Guide({ info, corners }: { info: ArInfo; corners: Corner[] }) {
  if (!info.floor) return <p>Point the camera at the roof floor and move the phone slowly.</p>;
  const far = apart(corners, info), many = info.done & (info.done - 1);
  return <>
    <p>{info.last < 0 ? 'Go to' : 'Walk to'} corner <b>{info.n + 1}</b> ({corners[info.n].name}). Put the ring exactly where the walls meet the floor.{many ? ` The pale ${info.n + 1} shows where the design has it.` : ''}</p>
    <div className="arv-num">{info.last >= 0 && <span>{fmt(info.side, 1)} of {fmt(far, 1)} m from corner {info.last + 1}</span>}{info.far > 4 && <span className="far">Go closer: the ring is {fmt(info.far, 0)} m away</span>}</div>
  </>;
}

// The roof from above with its panels and the numbers of the corners. North is up; in the camera view (info) the top is where the phone looks.
function Plan({ model, corners, info }: { model: ArModel; corners: Corner[]; info?: ArInfo }) {
  const xs = model.edge.map((p) => p[0]), zs = model.edge.map((p) => p[2]), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, h = Math.max(...zs) - z0, u = Math.max(w, h) / 100, pad = 13 * u;
  const small = !!info, turn = info && info.heading >= 0 ? -info.heading : 0, R = model.radius + pad * 1.6, seen = (c: number) => !!info && !!(info.done & (1 << c)), now = (c: number) => !info || info.n === c;
  const pts = (l: number[][]) => l.map(([x, z]) => `${x.toFixed(3)},${z.toFixed(3)}`).join(' '), upright = (x: number, z: number) => `rotate(${-turn} ${x} ${z})`;
  return (
    <svg className={small ? 'arv-plan' : 'arp-plan'} viewBox={small ? `${-R} ${-R} ${2 * R} ${2 * R}` : `${x0 - pad} ${z0 - pad} ${w + 3 * pad} ${h + 2 * pad}`} role="img" aria-label={corners.length ? `Plan of the roof. ${corners.map((c, i) => `Corner ${i + 1} is ${c.name}`).join(', ')}.` : 'Plan of the roof'}>
      <g transform={`rotate(${turn})`}>
        <polygon points={pts(model.edge.map((p) => [p[0], p[2]]))} fill={small ? 'rgba(255,255,255,.18)' : '#eceff2'} stroke={small ? '#fff' : '#8a949e'} strokeWidth={u} />
        {model.boxes.filter((b) => b.kind === 'panel').map((b, i) => <polygon key={i} points={pts([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [b.at[0] + (b.x[0] * i + b.z[0] * j) / 2, b.at[2] + (b.x[2] * i + b.z[2] * j) / 2]))} fill="#1c3f72" stroke="#cfd6dd" strokeWidth={0.4 * u} />)}
        {!small && corners.map((c, i) => { const q = corners[(i + 1) % corners.length], dx = q.at[0] - c.at[0], dz = q.at[2] - c.at[2], l = Math.hypot(dx, dz), x = (c.at[0] + q.at[0]) / 2 + (dz / l) * 6 * u, y = (c.at[2] + q.at[2]) / 2 - (dx / l) * 6 * u, a = Math.atan(dz / (dx || 1e-9)) * 180 / Math.PI; return l > 22 * u && <text key={i} transform={`rotate(${a} ${x} ${y})`} x={x} y={y} fontSize={5.5 * u} fontWeight="600" fill="#5b636b" textAnchor="middle" dominantBaseline="central">{fmt(l, 1)} m</text>; })}
        {corners.map(({ at: [x, , z] }, i) => <g key={i}><circle cx={x} cy={z} r={(small ? (now(i) ? 13 : 9) : 6.5) * u} fill={seen(i) ? '#34a853' : now(i) ? '#f08c00' : '#8e8e93'} /><text transform={upright(x, z)} x={x} y={z} fontSize={(small ? (now(i) ? 17 : 12) : 8.5) * u} fontWeight="700" fill="#fff" textAnchor="middle" dominantBaseline="central">{seen(i) ? '✓' : i + 1}</text></g>)}
        {small && <text transform={upright(0, -R + 6 * u)} x="0" y={-R + 6 * u} fontSize={11 * u} fontWeight="700" fill="#ff8a80" textAnchor="middle" dominantBaseline="central">N</text>}
      </g>
      {!small && <g transform={`translate(${x0 + w + pad * 1.4} ${z0 - pad * 0.1}) scale(${u})`}><path d="M0 -8L4 3L0 0L-4 3Z" fill="#d6363e" /><text y="10" fontSize="7" fontWeight="700" fill="#5b636b" textAnchor="middle">N</text></g>}
    </svg>
  );
}
