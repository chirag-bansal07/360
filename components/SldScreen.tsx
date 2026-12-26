'use client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import Num from '@/components/Num';
import { useDesign } from '@/lib/useDesign';
import { api, fmt, fmtDate } from '@/lib/client';
import { designTotals } from '@/lib/geometry';
import { defaultLengths, inverterValues, modulesUsed, moduleValues, planStrings, stringText, valuesStamp, type InvElec, type Known, type ModElec, type SldInput } from '@/lib/sld';
import { drawSld } from '@/lib/sldDraw';
import { INK, plain, textWidth, writePdf, type Picture, type Sheet } from '@/lib/pdfDraw';

// ---- pictures for the PDF: the logo, and texts in letters the PDF font does not have (Hindi, for example) ----
function jpegOf(c: HTMLCanvasElement): Picture {
  const data = atob(c.toDataURL('image/jpeg', 0.92).split(',')[1]); return { jpeg: Uint8Array.from(data, (ch) => ch.charCodeAt(0)), w: c.width, h: c.height };
}
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return { c, g }; };
function raster(v: string, bold: boolean, color: string): Picture {
  const size = 48, font = `${bold ? 'bold ' : ''}${size}px Arial, sans-serif`, m = canvas(1, 1); m.g.font = font;
  const { c, g } = canvas(m.g.measureText(v).width + 2, size * 1.5); g.font = font; g.fillStyle = color; g.textBaseline = 'alphabetic'; g.fillText(v, 0, size * 1.5 * 0.72); return jpegOf(c);
}
async function logoOf(src: string): Promise<Picture | null> {
  if (!src) return null;
  const img = new Image(); img.src = src; await img.decode();
  const w = img.naturalWidth || 600, h = img.naturalHeight || 240, k = Math.min(1, 900 / Math.max(w, h)), { c, g } = canvas(w * k, h * k); g.drawImage(img, 0, 0, c.width, c.height); return jpegOf(c);
}

function Drawing({ sheet, logo, name }: { sheet: Sheet; logo: string; name: string }) {
  return (
    <svg className="sld-sheet" viewBox={`0 0 ${sheet.w} ${sheet.h}`} role="img" aria-label={name} fontFamily="Arial, Helvetica, 'Liberation Sans', sans-serif" textRendering="geometricPrecision">
      <rect width={sheet.w} height={sheet.h} fill="#fff" />
      {sheet.shapes.map((s, i) => {
        if (s.t === 't') return <text key={i} x={s.x} y={s.y} fontSize={s.s} fontWeight={s.b ? 700 : 400} fill={s.c || INK} textAnchor={s.a === 'm' ? 'middle' : s.a === 'e' ? 'end' : 'start'} {...(plain(s.v) && s.v ? { textLength: textWidth(s.v, s.s, s.b), lengthAdjust: 'spacingAndGlyphs' } : {})}>{s.v}</text>;
        if (s.t === 'i') return logo ? <image key={i} href={logo} x={s.x} y={s.y} width={s.w} height={s.h} preserveAspectRatio="xMinYMid meet" /> : null;
        const paint = { stroke: s.w === 0 ? 'none' : s.c || INK, strokeWidth: s.w || 0.25, fill: s.fill || 'none' };
        if (s.t === 'c') return <circle key={i} cx={s.x} cy={s.y} r={s.r} {...paint} />;
        const pts = s.p.reduce((a, v, k) => a + (k % 2 ? `,${v} ` : v), ''), o = { ...paint, strokeDasharray: s.dash ? '1.4 1' : undefined, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
        return s.close ? <polygon key={i} points={pts} {...o} /> : <polyline key={i} points={pts} {...o} />;
      })}
    </svg>
  );
}

const Row = ({ label, note, children }: { label: string; note?: string; children: ReactNode }) => <label className="field"><span>{label}{note && <small>{note}</small>}</span>{children}</label>;
function Text({ value, onChange, placeholder }: { value?: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input className="input" value={value || ''} maxLength={80} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}
const Section = ({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) => <details className="card sld-part" open={open}><summary>{title}</summary><div>{children}</div></details>;

// The single line diagram of a design: the drawing as it will be printed, and next to it the values it needs that the layout does not have.
export default function SldScreen({ id }: { id: string }) {
  const { design, project, settings, mods, error } = useDesign(id);
  const [start, setStart] = useState<{ known: Known; no: string } | null>(null);
  const [inp, setInp] = useState<SldInput | null>(null);
  const [status, setStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [fault, setFault] = useState(''), [busy, setBusy] = useState(false), [canShare, setCanShare] = useState(false);
  const [large, setLarge] = useState(false);
  const today = useRef(new Date().toISOString());
  useEffect(() => { api(`/api/designs/${id}/sld`).then(setStart).catch((e) => setFault(e.message)); }, [id]);
  useEffect(() => { if (design && !inp) setInp(design.sld || {}); }, [design, inp]);
  useEffect(() => { try { setCanShare(matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [new File([], 'a.pdf', { type: 'application/pdf' })] })); } catch { /* no sharing here */ } }, []);

  // saved a moment after the last change, and at once when the screen is left
  const wait = useRef<{ timer: any; go: () => void } | null>(null);
  const flush = () => { const w = wait.current; if (!w) return; wait.current = null; clearTimeout(w.timer); w.go(); };
  useEffect(() => { window.addEventListener('pagehide', flush); return () => { window.removeEventListener('pagehide', flush); flush(); }; }, []);
  const save = (next: SldInput) => {
    if (wait.current) clearTimeout(wait.current.timer);
    setStatus('saving');
    const go = () => { api(`/api/designs/${id}/sld`, 'PUT', { sld: next }).then(() => { setFault(''); if (!wait.current) setStatus('saved'); }).catch((e) => { setFault(e.message); setStatus('error'); }); };
    wait.current = { go, timer: setTimeout(flush, 700) };
  };
  const latest = useRef<SldInput>({}); if (inp) latest.current = inp;
  const change = (v: Partial<SldInput>) => { const next = { ...latest.current, ...v }; latest.current = next; setInp(next); save(next); };

  const known = start?.known;
  const plan = useMemo(() => (design && inp && start ? planStrings(design, mods, inp, start.known) : null), [design, mods, inp, start]);
  const okNow = !!design && !!inp && !!start && !!inp.okFor && inp.okFor === valuesStamp(design, mods, inp, start.known);
  const sheets = useMemo(() => (plan && design && project && settings && inp ? drawSld(plan, {
    company: settings.company, project: project.name, client: project.clientName, place: project.displayAddress || project.address, design: design.name, inverter: design.inverter.name,
    consumer: inp.consumer || '', load: inp.load || '', discom: inp.discom || '', no: inp.no || start!.no, rev: inp.rev || '0', date: fmtDate(today.current), drawn: inp.drawn || '', checked: inp.checked || '', valuesOk: okNow,
  }) : null), [plan, design, project, settings, inp, start, okNow]);

  if (!design || !project || !settings || !inp || !start) return <div style={{ padding: 40 }}>{error || fault ? <div className="error">{error || fault} <Link href="/projects"><u>Back to projects</u></Link></div> : 'Preparing the diagram…'}</div>;
  const inv = inverterValues(design, inp, known), used = modulesUsed(design, mods), t = designTotals(design, mods), lens = inp.lens || defaultLengths(t.acKw);
  const setInv = (v: Partial<InvElec>) => change({ inv: { ...inverterValues(design, latest.current, known), ...v }, invFor: design.inverter.kw });
  const setMod = (mid: string, now: ModElec, v: Partial<ModElec>) => change({ mods: { ...latest.current.mods, [mid]: { ...(latest.current.mods?.[mid] || now), ...v } } });
  const setLen = (i: number, v: number) => { const l = [...(latest.current.lens || defaultLengths(t.acKw))] as [number, number, number]; l[i] = v; change({ lens: l }); };
  // the values are stored with the tick, so they stay as they were checked and are offered again in the next design
  const setOk = (on: boolean) => { if (!on) return change({ okFor: undefined }); const all: SldInput = { ...latest.current, mods: { ...latest.current.mods, ...Object.fromEntries(used.map((m) => [m.id, moduleValues(m, latest.current, known)])) }, inv: inverterValues(design, latest.current, known), invFor: design.inverter.kw }; change({ ...all, okFor: valuesStamp(design, mods, all) }); };
  const file = async () => {
    const logo = await logoOf(settings.company.logo).catch(() => null), bytes = writePdf(sheets!, { title: `Single line diagram, ${project.name}, ${design.name}`, logo, raster });
    return new File([bytes as BlobPart], `${`${project.name} ${design.name} SLD`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()}.pdf`, { type: 'application/pdf' });
  };
  const download = async () => {
    setBusy(true); setFault('');
    try { const f = await file(), url = URL.createObjectURL(f), a = document.createElement('a'); a.href = url; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
    catch (e: any) { setFault(`The PDF could not be made: ${e.message}`); } finally { setBusy(false); }
  };
  const share = async () => { try { await navigator.share({ files: [await file()], title: `SLD ${project.name}` }); } catch (e: any) { if (e.name !== 'AbortError') setFault(`Sharing did not work: ${e.message}`); } };

  return (
    <>
      <div className="report-bar">
        <Link className="btn sm" href={`/designs/${id}`} aria-label="Back to the design summary">←<span className="wide-only"> Design summary</span></Link>
        <b>{project.name} · Single line diagram</b>
        <span className="muted small wide-only">{status === 'saving' ? 'Saving…' : status === 'error' ? 'Not saved' : '✓ Saved'}</span>
        <span className="grow" />
        {canShare && <button className="btn" disabled={!sheets} onClick={share}>Share</button>}
        <button className="btn primary" disabled={!sheets || busy} onClick={download}>⬇ <span className="wide-only">Download </span>PDF</button>
      </div>
      <div className="sld">
        <div className="sld-main">
          {fault && <div className="error" role="alert">{fault}</div>}
          {plan?.warnings.length ? <div className="note sld-warn" role="status"><b>Please check</b><ul>{plan.warnings.map((w) => <li key={w}>{w}</li>)}</ul></div> : null}
          {sheets && <div className="sld-size"><span className="muted small">{sheets.length === 1 ? '1 sheet' : `${sheets.length} sheets`}, A3 landscape</span><button className="btn sm" aria-pressed={large} onClick={() => setLarge(!large)}>{large ? 'Fit to screen' : 'Zoom in'}</button></div>}
          {sheets ? sheets.map((s, i) => <div className={`sld-scroll${large ? ' large' : ''}`} key={i}><Drawing sheet={s} logo={settings.company.logo} name={i ? `${i === 1 ? 'Schedules and data' : 'List of strings'}, sheet ${i + 1}` : 'Single line diagram'} /></div>) : (
            <div className="card"><div className="card-body empty">
              <h3>{t.modules === 0 ? 'This design has no panels yet' : 'No inverter is set'}</h3>
              <p>{t.modules === 0 ? 'Add panels in the editor first. The diagram is made from them.' : 'Give the size and quantity of the inverters in the editor, in the summary on the right.'}</p>
              <Link className="btn primary" href={`/designs/${id}/edit`}>Open the editor</Link>
            </div></div>
          )}
        </div>
        {plan && <aside className="sld-side">
          <div className="card sld-part"><div>
            <b>{plan.inv.reduce((a, v) => a + v.strings, 0)} strings on {plan.inv.length} inverter{plan.inv.length === 1 ? '' : 's'}</b>
            <p className="muted small">{stringText(plan.inv.flatMap((v) => v.groups)).slice(0, 4).join(', ')}. {fmt(plan.kwp)} kWp on {fmt(plan.kw)} kW. Panels and inverters come from the design; change them in the <Link href={`/designs/${id}/edit`}><u>editor</u></Link>.</p>
            <label className="sld-ok"><input type="checkbox" checked={okNow} onChange={(e) => setOk(e.target.checked)} /><span><b>The panel and inverter values below match the data sheets</b><small>Until this is ticked, the drawing says “Preliminary”. The values you start with are typical ones.</small></span></label>
          </div></div>
          <Section title="Names on the drawing" open>
            <Row label="DISCOM"><Text value={inp.discom} onChange={(v) => change({ discom: v })} /></Row>
            <Row label="Consumer no."><Text value={inp.consumer} onChange={(v) => change({ consumer: v })} /></Row>
            <Row label="Sanctioned load"><Text value={inp.load} placeholder="e.g. 325 kW" onChange={(v) => change({ load: v })} /></Row>
            <Row label="Drawing no."><Text value={inp.no} placeholder={start.no} onChange={(v) => change({ no: v })} /></Row>
            <Row label="Revision"><Text value={inp.rev} placeholder="0" onChange={(v) => change({ rev: v })} /></Row>
            <Row label="Drawn by"><Text value={inp.drawn} onChange={(v) => change({ drawn: v })} /></Row>
            <Row label="Checked by"><Text value={inp.checked} onChange={(v) => change({ checked: v })} /></Row>
          </Section>
          {used.map((m) => { const e = moduleValues(m, inp, known); return (
            <Section title={`Panel: ${m.name}`} key={m.id} open={used.length === 1}>
              <Row label="Voc" note="open circuit voltage"><Num className="input" value={e.voc} min={1} max={200} unit="V" onCommit={(v) => setMod(m.id, e, { voc: v })} /></Row>
              <Row label="Vmp" note="voltage at full power"><Num className="input" value={e.vmp} min={1} max={200} unit="V" onCommit={(v) => setMod(m.id, e, { vmp: v })} /></Row>
              <Row label="Isc" note="short circuit current"><Num className="input" value={e.isc} min={0.1} max={60} unit="A" onCommit={(v) => setMod(m.id, e, { isc: v })} /></Row>
              <Row label="Imp" note="current at full power"><Num className="input" value={e.imp} min={0.1} max={60} unit="A" onCommit={(v) => setMod(m.id, e, { imp: v })} /></Row>
              <Row label="Voc change per °C" note="a minus value, e.g. -0.25"><Num className="input" value={e.beta} min={-1} max={0} step={0.01} unit="%" onCommit={(v) => setMod(m.id, e, { beta: v })} /></Row>
              {Math.abs(e.vmp * e.imp - m.watt) > m.watt * 0.04 && <p className="sld-hint">Vmp × Imp is {Math.round(e.vmp * e.imp)} W, but this panel has {m.watt} W. Check the two values.</p>}
            </Section>); })}
          <Section title={`Inverter: ${design.inverter.name || 'Inverter'}, ${fmt(design.inverter.kw)} kW`} open>
            <Row label="Connection"><select className="select" value={inv.phase} onChange={(e) => { const phase = +e.target.value === 1 ? 1 : 3; setInv({ phase, vac: phase === 1 ? 230 : 415 }); }}><option value={1}>1 phase</option><option value={3}>3 phase</option></select></Row>
            <Row label="AC voltage"><Num className="input" value={inv.vac} min={100} max={1000} unit="V" onCommit={(v) => setInv({ vac: v })} /></Row>
            <Row label="Highest DC voltage"><Num className="input" value={inv.vmax} min={50} max={2000} unit="V" onCommit={(v) => setInv({ vmax: v })} /></Row>
            <Row label="MPPT range from"><Num className="input" value={inv.lo} min={10} max={2000} unit="V" onCommit={(v) => setInv({ lo: v })} /></Row>
            <Row label="MPPT range to"><Num className="input" value={inv.hi} min={20} max={2000} unit="V" onCommit={(v) => setInv({ hi: v })} /></Row>
            <Row label="Number of MPPTs"><Num className="input" int value={inv.mppt} min={1} max={60} onCommit={(v) => setInv({ mppt: v })} /></Row>
            <Row label="Strings on one MPPT"><Num className="input" int value={inv.per} min={1} max={40} onCommit={(v) => setInv({ per: v })} /></Row>
            <Row label="Highest current" note="of one MPPT"><Num className="input" value={inv.imax} min={1} max={2000} unit="A" onCommit={(v) => setInv({ imax: v })} /></Row>
          </Section>
          <Section title="Site and connection">
            <Row label="Supply of the site"><select className="select" value={plan.supply} onChange={(e) => change({ supply: e.target.value === 'ht' ? 'ht' : 'lt' })}><option value="lt">LT, from the DISCOM</option><option value="ht">HT 11 kV, own transformer</option></select></Row>
            <Row label="Panels to inverter" note="average cable way of a string"><Num className="input" value={lens[0]} min={0} max={5000} unit="m" onCommit={(v) => setLen(0, v)} /></Row>
            <Row label="Inverter to ACDB"><Num className="input" value={lens[1]} min={0} max={5000} unit="m" onCommit={(v) => setLen(1, v)} /></Row>
            <Row label="ACDB to main panel"><Num className="input" value={lens[2]} min={0} max={5000} unit="m" onCommit={(v) => setLen(2, v)} /></Row>
            <Row label="Coldest morning" note="limits the length of a string"><Num className="input" value={plan.tmin} min={-40} max={40} unit="°C" onCommit={(v) => change({ tmin: v })} /></Row>
            <label className="switch">Separate DC box (DCDB)<input type="checkbox" checked={plan.dcdb} onChange={(e) => change({ dcdb: e.target.checked })} /></label>
            <label className="switch">Lightning arrester<input type="checkbox" checked={plan.la} onChange={(e) => change({ la: e.target.checked })} /></label>
          </Section>
          <Section title="Strings and cables">
            <Row label="Most panels in a string" note={`0 = automatic, at most ${plan.limits[1]}`}><Num className="input" int value={inp.perString || 0} min={0} max={60} onCommit={(v) => change({ perString: v })} /></Row>
            <Row label="String cable"><select className="select" value={inp.dcSize || 0} onChange={(e) => change({ dcSize: +e.target.value })}><option value={0}>Automatic</option><option value={4}>4 mm²</option><option value={6}>6 mm²</option><option value={10}>10 mm²</option></select></Row>
            <Row label="AC cable rating factor" note="for heat and cables side by side"><Num className="input" value={plan.factor} min={0.3} max={1.2} step={0.05} onCommit={(v) => change({ factor: v })} /></Row>
            <Row label="Own cable, inverter to ACDB" note="empty = calculated"><Text value={inp.cable2} placeholder={plan.c2.text} onChange={(v) => change({ cable2: v })} /></Row>
            <Row label="Own cable, ACDB to main panel" note="empty = calculated"><Text value={inp.cable3} placeholder={plan.c3.text} onChange={(v) => change({ cable3: v })} /></Row>
          </Section>
          <p className="muted small sld-foot">The strings, breakers and cable sizes are calculated for planning. A licensed electrical engineer has to check and sign the drawing before it is used.</p>
        </aside>}
      </div>
    </>
  );
}
