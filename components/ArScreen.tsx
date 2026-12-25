'use client';
// "See the panels on your roof": the page that opens the phone's camera and shows a home's design on the real roof.
// Android: the live view of lib/arScene.ts. iPhone and iPad: Apple's own AR viewer with a file made from the design.
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointer } from 'react';
import Link from 'next/link';
import { useDesign } from '@/lib/useDesign';
import { api, fmt } from '@/lib/client';
import { arModel, arRoofs, AR_MAX_PANELS, cornerPairs, type ArModel, type CornerPair } from '@/lib/ar';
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
  const [way, setWay] = useState<Way>('asking'), [roofId, setRoofId] = useState(''), [side, setSide] = useState(0);
  const [live, setLive] = useState(false), [info, setInfo] = useState<ArInfo | null>(null), [said, setSaid] = useState(''), [fault, setFault] = useState('');
  const [bare, setBare] = useState(false), [outline, setOutline] = useState(true), [file, setFile] = useState(''), [link, setLink] = useState('');
  const [takes, setTakes] = useState<Take[]>([]), [fresh, setFresh] = useState(''), [word, setWord] = useState(''); // videos and panoramas of this visit; fresh = the one just made; word = what went wrong with one
  const root = useRef<HTMLDivElement>(null), ar = useRef<ArScene | null>(null), fingers = useRef(new Map<number, { x: number; y: number }>());

  useSureTaps();
  const roofs = useMemo(() => (design ? arRoofs(design, mods) : []), [design, mods]);
  const roof = roofs.find((r) => r.shed.id === roofId) || roofs[0];
  const model = useMemo(() => (design && roof ? arModel(design, mods, roof.shed.id) : null), [design, mods, roof]);
  const pairs = useMemo(() => (model ? cornerPairs(model.edge) : []), [model]), pair = pairs[side % Math.max(pairs.length, 1)];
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
    if (!model || !pair || !project || !root.current) return;
    setFault(''); setSaid(''); setWord(''); setFresh(''); setBare(false); setOutline(true); setLive(true);
    const now = new Date(), day = dayOfYear(now.getMonth(), now.getDate()), hour = now.getUTCHours() + now.getUTCMinutes() / 60 + project.utcOffset;
    try {
      const { ArScene } = await import('@/lib/arScene');
      ar.current?.dispose();
      const s = ar.current = new ArScene(root.current, model, pair, sunVector(project.lat, day, clockToSolar(hour, day, project.lng, project.utcOffset)), setInfo, () => { setLive(false); fingers.current.clear(); },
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
  const nextSide = useCallback(() => { const n = (side + 1) % pairs.length; setSide(n); ar.current?.again(pairs[n]); setSaid(''); }, [side, pairs]);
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
            {roofs.length > 1 && <div className="seg arp-roofs">{roofs.map((r) => <button key={r.shed.id} className={r === roof ? 'on' : ''} onClick={() => { setRoofId(r.shed.id); setSide(0); }}>{r.shed.name}</button>)}</div>}
            <Plan model={model} pair={way === 'apple' ? null : pair} />
            {way === 'asking' && <p className="muted">Checking this phone…</p>}
            {way === 'live' && <>
              <ol className="arp-steps">
                <li>Stand on the roof and open the camera. Move the phone slowly until it finds the floor.</li>
                <li>Mark corner 1 ({pair.from}), where the walls meet the floor. Walk {fmt(pair.length, 1)} m to corner 2 ({pair.to}) and mark it.</li>
                <li>The panels appear in their place. Walk around and under them.</li>
                <li>Press <b>Video</b> or <b>Panorama</b> to keep what you see, with the panels in it.</li>
              </ol>
              <button className="btn primary arp-go" onClick={openLive}>Open the camera</button>
              {pairs.length > 1 && <button className="btn arp-go" onClick={nextSide}>Use two other corners</button>}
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
        {live && info && model && pair && !bare && !info.take && !just && <>
          <div className="arv-top">
            {info.step === 'placed' ? <div className="arv-chip"><b>{model.panels} panels</b> {fmt(model.kwp)} kWp</div> : <Plan model={model} pair={pair} at={info.step === 'corner1' ? 1 : 2} small />}
            <button className="arv-x" onClick={() => ar.current?.stop()} aria-label="Close the camera view"><I d={ICONS.x} /></button>
          </div>
          <div className="arv-low" role="status">
            {(said || word) && <div className="arv-say">{said || word}</div>}
            {info.step === 'corner1' || info.step === 'corner2' ? <>
              <Guide info={info} pair={pair} />
              <button className="arv-main" onClick={mark} disabled={!info.floor}>Mark corner {info.step === 'corner1' ? 1 : 2}</button>
              <div className="arv-row">{info.step === 'corner2' ? <button onClick={() => { ar.current?.back(); setSaid(''); }}>Corner 1 again</button> : <>{pairs.length > 1 && <button onClick={nextSide}>Other corners</button>}<button disabled={!info.floor} onClick={() => setSaid(ar.current?.drop() || '')}>Place by hand</button></>}</div>
            </> : info.step === 'check' ? <>
              <p>{info.level ? `Corner 2 is ${fmt(Math.abs(info.level), 1)} m ${info.level > 0 ? 'higher' : 'lower'} than corner 1. Aim at the roof floor, not at the top of a wall.` : `You marked ${fmt(pair.length + info.fault, 1)} m, but this side is ${fmt(pair.length, 1)} m in the design.`}</p>
              <button className="arv-main" onClick={() => ar.current?.again()}>Mark again</button>
              <div className="arv-row"><button onClick={() => ar.current?.accept()}>Use it anyway</button></div>
            </> : <>
              {info.turned ? <><p>By the compass, the panels face the wrong way here.</p><div className="arv-row"><button className="on" onClick={() => ar.current?.turnRound()}>Turn them round</button><button onClick={() => ar.current?.keepSide()}>It is right</button></div></>
                : <p>Walk around it. One finger moves the design, two fingers turn it.</p>}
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
    {take.kind === 'video' ? <video src={take.url} controls playsInline muted preload="auto" /> : <div className="shot-wide"><img src={take.url} alt="Panorama of the roof with the panels" /></div>}
    <div className="shot-row"><button className="on" onClick={save}>Save</button>{can && <button onClick={share}>Share</button>}<button onClick={onForget}>Delete</button></div>
    <p>{state || `${take.kind === 'video' ? `Video, ${take.secs} s` : 'Panorama. Slide it to see all of it'}, ${fmt(take.file.size / 1e6, 1)} MB`}</p>
  </div>;
}

function Guide({ info, pair }: { info: ArInfo; pair: CornerPair }) {
  if (!info.floor) return <p>Point the camera at the roof floor and move the phone slowly.</p>;
  return <>
    <p>{info.step === 'corner1' ? <>Go to the <b>{pair.from}</b> corner. Put the ring where the walls meet the floor.</> : <>Walk to the <b>{pair.to}</b> corner. Put the ring where the walls meet the floor.</>}</p>
    <div className="arv-num">{info.step === 'corner2' && <span>{fmt(info.side, 1)} of {fmt(pair.length, 1)} m</span>}{info.far > 4 && <span className="far">Go closer: the corner is {fmt(info.far, 0)} m away</span>}</div>
  </>;
}

// The roof from above with its panels, north up, and the two corners to mark.
function Plan({ model, pair, at, small }: { model: ArModel; pair: CornerPair | null; at?: 1 | 2; small?: boolean }) {
  const xs = model.edge.map((p) => p[0]), zs = model.edge.map((p) => p[2]), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, h = Math.max(...zs) - z0, u = Math.max(w, h) / 100, pad = 13 * u;
  const pts = (l: number[][]) => l.map(([x, z]) => `${x.toFixed(3)},${z.toFixed(3)}`).join(' ');
  const dot = (p: [number, number, number], n: 1 | 2) => <g key={n} opacity={at && at !== n ? 0.55 : 1}><circle cx={p[0]} cy={p[2]} r={(small ? 9 : 6.5) * u} fill={at && at !== n ? '#8e8e93' : '#f08c00'} /><text x={p[0]} y={p[2]} fontSize={(small ? 12 : 8.5) * u} fontWeight="700" fill="#fff" textAnchor="middle" dominantBaseline="central">{n}</text></g>;
  return (
    <svg className={small ? 'arv-plan' : 'arp-plan'} viewBox={`${x0 - pad} ${z0 - pad} ${w + (small ? 2 : 3) * pad} ${h + 2 * pad}`} role="img" aria-label={pair ? `Plan of the roof. Corner 1 is ${pair.from}, corner 2 is ${pair.to}.` : 'Plan of the roof'}>
      <polygon points={pts(model.edge.map((p) => [p[0], p[2]]))} fill={small ? 'rgba(255,255,255,.18)' : '#eceff2'} stroke={small ? '#fff' : '#8a949e'} strokeWidth={u} />
      {model.boxes.filter((b) => b.kind === 'panel').map((b, i) => <polygon key={i} points={pts([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [b.at[0] + (b.x[0] * i + b.z[0] * j) / 2, b.at[2] + (b.x[2] * i + b.z[2] * j) / 2]))} fill="#1c3f72" stroke="#cfd6dd" strokeWidth={0.4 * u} />)}
      {pair && <line x1={pair.a[0]} y1={pair.a[2]} x2={pair.b[0]} y2={pair.b[2]} stroke="#f08c00" strokeWidth={2 * u} />}
      {pair && dot(pair.a, 1)}{pair && dot(pair.b, 2)}
      {!small && <g transform={`translate(${x0 + w + pad * 1.4} ${z0 - pad * 0.1}) scale(${u})`}><path d="M0 -8L4 3L0 0L-4 3Z" fill="#d6363e" /><text y="10" fontSize="7" fontWeight="700" fill="#5b636b" textAnchor="middle">N</text></g>}
    </svg>
  );
}
