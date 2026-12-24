'use client';
// Front and back legs of the traditional home stand: the two lengths, a side view drawn to scale, and the question asked for a new panel set.
import { useEffect, useState } from 'react';
import Num from './Num';
import type { LegPlan } from '@/lib/geometry';

export type Legs = { front: number; back: number }; // metres, from the top of the concrete block up to the steel it carries
export type LenUnit = 'ft' | 'm';
const FT = 0.3048, KEY = 'suncraft-leg-unit';
const num = (v: number) => String(Math.round(v * 100) / 100);
export const legText = (v: number, u: LenUnit) => (u === 'ft' ? `${num(v / FT)} ft` : `${num(v)} m`);

// Feet to start with, as stands are ordered in India; the choice is kept on this device.
export function useLenUnit(): [LenUnit, (u: LenUnit) => void] {
  const [u, set] = useState<LenUnit>('ft');
  useEffect(() => { try { if (localStorage.getItem(KEY) === 'm') set('m'); } catch {} }, []);
  return [u, (v) => { set(v); try { localStorage.setItem(KEY, v); } catch {} }];
}

export function LegFields({ legs, onLegs, unit, setUnit, dark }: { legs: Legs; onLegs: (leg: keyof Legs, length: number) => void; unit: LenUnit; setUnit: (u: LenUnit) => void; dark?: boolean }) {
  const k = unit === 'ft' ? FT : 1, other = unit === 'ft' ? 'm' : 'ft';
  const one = (key: keyof Legs, label: string, note: string) => (
    <div className={dark ? 'ef' : 'leg-f'}>
      <label>{label}<small>{note} · {legText(legs[key], other)}</small></label>
      <Num className={dark ? undefined : 'input'} value={Math.round((legs[key] / k) * 100) / 100} min={unit === 'ft' ? 0.5 : 0.15} max={unit === 'ft' ? 40 : 12} step={unit === 'ft' ? 0.5 : 0.1} unit={unit}
        onCommit={(v) => onLegs(key, Math.round(v * k * 1e4) / 1e4)} />
    </div>
  );
  return (
    <>
      <div className={dark ? 'eseg leg-unit' : 'seg leg-unit'} role="group" aria-label="Unit of the leg lengths">
        {(['ft', 'm'] as const).map((u) => <button type="button" key={u} className={u === unit ? 'on' : ''} aria-pressed={u === unit} onClick={() => setUnit(u)}>{u === 'ft' ? 'Feet' : 'Metres'}</button>)}
      </div>
      {one('front', 'Front leg', 'the low side')}
      {one('back', 'Back leg', 'the high side')}
    </>
  );
}

// The stand from the side, to scale. The front, where the panels are lowest, is on the right.
export function LegSketch({ plan, legs, unit }: { plan: LegPlan; legs: Legs; unit: LenUnit }) {
  const t = (plan.tilt * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), T = plan.table;
  const at = (along: number, below: number): [number, number] => [-along * c - below * s, plan.clearance + along * s - below * c];
  const head = [at(plan.edge, plan.drop), at(plan.edge + plan.run, plan.drop)], hi = at(T, 0), lo = at(0, 0), w = -hi[0], top = Math.max(hi[1], 1);
  const size = Math.max(w, top * 1.5, 2.4), pad = size * 0.2, u = size / 100, y = (v: number) => -v, line = (a: [number, number], b: [number, number]) => ({ x1: a[0], y1: y(a[1]), x2: b[0], y2: y(b[1]) });
  return (
    <svg className="leg-sketch" viewBox={`${hi[0] - pad} ${-top - 9 * u} ${w + 2 * pad} ${top + 19 * u}`} role="img" aria-label={`Side view: front leg ${legText(legs.front, unit)}, back leg ${legText(legs.back, unit)}, tilt ${num(plan.tilt)} degrees`}>
      <line x1={hi[0] - pad} x2={lo[0] + pad} y1={0} y2={0} stroke="#8e8e93" strokeWidth={u * 0.8} />
      <g stroke="#7b8794" strokeWidth={u * 1.7} strokeLinecap="round">
        {head.map((h, i) => <line key={i} {...line([h[0], plan.foot], h)} />)}
        <line {...line([head[1][0], plan.foot + 0.1], [head[0][0], Math.max(head[0][1] - 0.1, plan.foot)])} strokeWidth={u * 0.8} />
        <line {...line(at(plan.edge * 0.4, plan.drop * 0.7), at(T - plan.edge * 0.4, plan.drop * 0.7))} />
      </g>
      {head.map((h, i) => <rect key={i} x={h[0] - 0.2} y={-plan.foot} width={0.4} height={plan.foot} fill="#b9b2a4" />)}
      <line {...line(lo, hi)} stroke="#1b3a6b" strokeWidth={u * 2.6} />
      <g fontSize={u * 5.2} fontWeight={600} fill="#1c1c1e">
        <text x={head[1][0] - u * 3} y={-(plan.foot + head[1][1]) / 2} textAnchor="end">{legText(legs.back, unit)}</text>
        <text x={head[0][0] + u * 3} y={-(plan.foot + head[0][1]) / 2}>{legText(legs.front, unit)}</text>
        <text x={(lo[0] + hi[0]) / 2} y={y((lo[1] + hi[1]) / 2) - u * 5} textAnchor="middle" fill="#b45f00">{num(plan.tilt)}°</text>
        <text x={head[1][0]} y={u * 7.5} textAnchor="middle" fill="#6e6e73" fontWeight={500}>Back</text><text x={head[0][0]} y={u * 7.5} textAnchor="middle" fill="#6e6e73" fontWeight={500}>Front</text>
      </g>
    </svg>
  );
}

export function LegAsk({ start, plan, onAdd, onNo }: { start: Legs; plan: (l: Legs) => LegPlan & { size: string }; onAdd: (l: Legs) => void; onNo: () => void }) {
  const [legs, setLegs] = useState(start), [unit, setUnit] = useLenUnit(), p = plan(legs);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onNo(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onNo()}>
      <form className="modal narrow leg-ask" noValidate role="dialog" aria-modal="true" aria-label="Length of the legs" onSubmit={(e) => { e.preventDefault(); if (!p.error) onAdd(legs); }}
        onKeyDownCapture={(e) => { const f = e.currentTarget; if (e.key === 'Enter' && e.target instanceof HTMLInputElement) setTimeout(() => f.querySelector<HTMLButtonElement>('.primary')?.focus()); }}>
        <div className="modal-head">How long are the legs?</div>
        <div className="modal-body">
          <LegSketch plan={p} legs={legs} unit={unit} />
          <LegFields legs={legs} onLegs={(leg, length) => setLegs((l) => ({ ...l, [leg]: length }))} unit={unit} setUnit={setUnit} />
          {p.error ? <div className="error" role="alert">{legFault(p, unit)}</div>
            : <p className="leg-sum">{p.size}. Tilt <b>{num(p.tilt)}°</b>, lowest panel edge <b>{legText(p.clearance, unit)}</b> above the roof. Lengths are measured above the concrete block.</p>}
        </div>
        <div className="modal-foot"><button type="button" className="btn" onClick={onNo}>Cancel</button><button className="btn primary" disabled={!!p.error}>Add panels</button></div>
      </form>
    </div>
  );
}

export const legFault = (p: LegPlan, unit: LenUnit) => p.error === 'order' ? 'The back leg must be at least as long as the front leg.'
  : p.error === 'steep' ? `That is too steep for this table of panels. The back leg can be at most ${legText(Math.floor(p.maxBack * 100) / 100, unit)}.`
  : p.error === 'low' ? 'The lower edge of the panels would touch the roof. Make the front leg longer, or the back leg shorter.' : '';
