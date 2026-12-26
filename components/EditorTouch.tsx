'use client';
import { useEffect, useRef, useState, type PointerEvent as Press, type ReactNode } from 'react';
import Num from './Num';
import { fmt } from '@/lib/client';
import { polyArea } from '@/lib/geometry';
import type { DrawKind } from '@/lib/engine';
import type { Pt } from '@/lib/types';

// The parts of the editor that are only there on phones and touch screens.

export const I = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
export const ICON = {
  back: 'M15 5l-7 7 7 7', undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6', redo: 'M15 7l5 5-5 5M20 12H10a6 6 0 0 0-6 6', more: 'M12 5.5v.01M12 12v.01M12 18.5v.01',
  shed: 'M3 11l9-6 9 6M5 10v9h14v-9M9 19v-5h6v5', panels: 'M3 5h18v14H3zM3 12h18M9 5v14M15 5v14', extras: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  several: 'M4 8V5a1 1 0 0 1 1-1h3M11 4h2M16 4h3a1 1 0 0 1 1 1v3M4 11v2M4 16v3a1 1 0 0 0 1 1h3M11 11l9 4-4 1.5L14.5 20z', summary: 'M5 20V10M12 20V4M19 20v-7',
  rect: 'M4 6h16v12H4z', corners: 'M4 17l3-11 9 2 4 10zM4 17h.01M7 6h.01M16 8h.01M20 18h.01', size: 'M3 8h18v8H3zM7 8v3M11 8v4M15 8v3M19 8v3', none: 'M5 5h14v14H5zM5 5l14 14M19 5L5 19',
  single: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM15 16.5h4M17 14.5v4', skylight: 'M4 6h16v12H4zM8 6v12M16 6v12', fan: 'M12 12a3 3 0 1 0 0-.01M12 9V4M12 20v-5M9 12H4M20 12h-5', box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8', walkway: 'M4 20L9 4M20 20L15 4M12 6v2M12 11v2M12 16v2',
  move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3', copy: 'M8 8h12v12H8zM16 8V4H4v12h4', bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', turn: 'M20 12a8 8 0 1 1-3-6.2M20 3v5h-5',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4', align: 'M4 4v16M8 7h12M8 13h7M8 19h10', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', ar: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M12 7.5l4 2.2v4.6l-4 2.2-4-2.2V9.700zM8 9.7l4 2.300 4-2.300M12 12v4.500', cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5', report: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
};

// ---------- menus ----------
export type MenuItem = { icon: string; label: string; note?: string; onClick: () => void; disabled?: boolean };
function Menu({ items, onClose, className = '' }: { items: MenuItem[]; onClose: () => void; className?: string }) {
  return (
    <>
      <div className="m-veil" onClick={onClose} />
      <div className={`m-menu ${className}`} role="menu">
        {items.map((m) => <button key={m.label} role="menuitem" disabled={m.disabled} onClick={() => { onClose(); m.onClick(); }}><I d={m.icon} /><span><b>{m.label}</b>{m.note && <small>{m.note}</small>}</span></button>)}
      </div>
    </>
  );
}

// ---------- top bar ----------
export function PhoneTop({ title, sub, status, onBack, onUndo, onRedo, view, onView, more }: { title: string; sub: string; status: ReactNode; onBack: () => void; onUndo?: () => void; onRedo?: () => void; view: '2d' | '3d'; onView: (v: '2d' | '3d') => void; more: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="ed-top">
      <button className="m-ico" onClick={onBack} aria-label="Back to the design summary"><I d={ICON.back} /></button>
      <div className="m-title"><b>{title}</b><span>{status || sub}</span></div>
      <button className="m-ico" onClick={onUndo} disabled={!onUndo} aria-label="Undo"><I d={ICON.undo} /></button>
      <button className="m-ico" onClick={onRedo} disabled={!onRedo} aria-label="Redo"><I d={ICON.redo} /></button>
      <div className="eseg"><button className={view === '2d' ? 'on' : ''} onClick={() => onView('2d')}>2D</button><button className={view === '3d' ? 'on' : ''} onClick={() => onView('3d')}>3D</button></div>
      <button className="m-ico" onClick={() => setOpen((v) => !v)} aria-label="More" aria-expanded={open}><I d={ICON.more} /></button>
      {open && <Menu items={more} onClose={() => setOpen(false)} className="top" />}
    </div>
  );
}

// ---------- tools at the bottom ----------
export type DockItem = { key: string; icon: string; label: string; on?: boolean; disabled?: boolean; onClick?: () => void; menu?: MenuItem[] };
export function Dock({ items }: { items: DockItem[] }) {
  const [open, setOpen] = useState('');
  const menu = items.find((i) => i.key === open)?.menu;
  return (
    <div className="m-dock">
      {menu && <Menu items={menu} onClose={() => setOpen('')} />}
      {items.map((i) => (
        <button key={i.key} className={i.on || open === i.key ? 'on' : ''} disabled={i.disabled} aria-expanded={i.menu ? open === i.key : undefined}
          onClick={() => { if (i.menu) setOpen((k) => (k === i.key ? '' : i.key)); else { setOpen(''); i.onClick?.(); } }}><I d={i.icon} />{i.label}</button>
      ))}
    </div>
  );
}

// ---------- what is selected, with the things done to it most ----------
export type PickAction = { icon: string; label: string; onClick: () => void; on?: boolean; main?: boolean; danger?: boolean };
export function PickBar({ title, note, actions, onClear, children }: { title: string; note: string; actions: PickAction[]; onClear: () => void; children?: ReactNode }) {
  return (
    <div className="m-pick">
      <div className="m-pick-head"><b>{title}</b><span>{note}</span><button className="m-ico" onClick={onClear} aria-label="Clear the selection">✕</button></div>
      {children}
      <div className="m-acts">{actions.map((a) => <button key={a.label} className={`${a.main ? 'go' : ''} ${a.on ? 'on' : ''} ${a.danger ? 'danger' : ''}`} onClick={a.onClick}><I d={a.icon} />{a.label}</button>)}</div>
    </div>
  );
}

// Makes sure that a tap on a button counts. Browsers now and then leave out the click when a button is pressed straight after
// the map was swiped, which is just how a roof is drawn. When the finger is lifted on the button it went down on and no click
// follows, the click is made here; one that still comes later is dropped, so it cannot land on whatever stands there by then.
export function useSureTaps() {
  useEffect(() => {
    let pressed: HTMLButtonElement | null = null, wait: ReturnType<typeof setTimeout> | undefined, made = false, own = false;
    const down = (e: PointerEvent) => {
      made = false;
      const b = e.pointerType === 'touch' && e.isPrimary && e.target instanceof Element ? e.target.closest('button') : null;
      pressed = b && b.dataset.hold === undefined ? b : null;
    };
    const cancel = () => { pressed = null; };
    const up = (e: PointerEvent) => {
      const b = pressed; pressed = null;
      if (!b) return;
      const r = b.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return; // slid off: not meant
      clearTimeout(wait);
      wait = setTimeout(() => { if (!b.isConnected || b.disabled) return; made = own = true; b.click(); own = false; }, 100);
    };
    const click = (e: MouseEvent) => {
      if (own) return;
      clearTimeout(wait);
      if (made) { made = false; e.stopPropagation(); e.preventDefault(); }
    };
    const on = [['pointerdown', down], ['pointerup', up], ['pointercancel', cancel], ['click', click]] as [string, EventListener][];
    on.forEach(([t, f]) => document.addEventListener(t, f, true));
    return () => { clearTimeout(wait); on.forEach(([t, f]) => document.removeEventListener(t, f, true)); };
  }, []);
}

// Runs once on a press, then again and again while the finger stays down, until run() says there is nothing more to do.
function useHold(run: () => void | boolean) {
  const latest = useRef(run), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  latest.current = run;
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  const again = () => { if (latest.current() !== false) timer.current = setTimeout(again, 110); };
  return {
    'data-hold': '', // acts on the press itself: useSureTaps leaves it alone
    onPointerDown: (e: Press) => { if (e.button !== 0) return; stop(); latest.current(); timer.current = setTimeout(again, 420); },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop, onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    onClick: (e: { detail: number }) => { if (e.detail === 0) latest.current(); }, // pressed with a keyboard or a screen reader
  };
}

export function Stepper({ label, value, min, max, onCommit }: { label: string; value: number; min: number; max: number; onCommit: (n: number) => void }) {
  const by = (d: number) => { const n = Math.max(min, Math.min(max, value + d)); if (n === value) return false; onCommit(n); return true; };
  const less = useHold(() => by(-1)), more = useHold(() => by(1));
  return (
    <div className="m-step"><span>{label}</span>
      <div><button {...less} disabled={value <= min} aria-label={`Fewer ${label.toLowerCase()}`}>−</button><Num value={value} min={min} max={max} int onCommit={onCommit} /><button {...more} disabled={value >= max} aria-label={`More ${label.toLowerCase()}`}>+</button></div>
    </div>
  );
}

// Moves the selection in small exact steps, for the last few centimetres a finger cannot do.
const STEPS = [0.1, 0.5, 1, 5];
export function MovePad({ onMove, onClose }: { onMove: (dx: number, dz: number) => void; onClose: () => void }) {
  const [step, setStep] = useState(0.1);
  const n = useHold(() => onMove(0, -step)), s = useHold(() => onMove(0, step)), w = useHold(() => onMove(-step, 0)), e = useHold(() => onMove(step, 0));
  return (
    <div className="m-pad" role="group" aria-label="Move in small steps">
      <button {...n} className="n" aria-label="Move north">▲</button><button {...w} className="w" aria-label="Move west">◀</button>
      <button className="c" onClick={() => setStep(STEPS[(STEPS.indexOf(step) + 1) % STEPS.length])} aria-label={`Step ${step} metres. Press to change it.`}>{step} m</button>
      <button {...e} className="e" aria-label="Move east">▶</button><button {...s} className="s" aria-label="Move south">▼</button>
      <button className="x" onClick={onClose} aria-label="Close">✕</button>
    </div>
  );
}

// ---------- one task at a time: the bar that stands in for the tools meanwhile ----------
export function ModeBar({ text, onDone, children }: { text: string; onDone: () => void; children?: ReactNode }) {
  return <div className="m-mode"><p>{text}</p>{children}<button className="ebtn primary" onClick={onDone}>Done</button></div>;
}

export const Crosshair = () => (
  <svg className="aim" viewBox="0 0 72 72" aria-hidden="true">
    <g fill="none" stroke="rgba(0,0,0,.55)" strokeWidth="4.5"><circle cx="36" cy="36" r="15" /><path d="M36 2v22M36 48v22M2 36h22M48 36h22" /></g>
    <g fill="none" stroke="#fff" strokeWidth="2"><circle cx="36" cy="36" r="15" /><path d="M36 2v22M36 48v22M2 36h22M48 36h22" /></g>
    <circle cx="36" cy="36" r="2.75" fill="#ff8a00" stroke="#fff" strokeWidth="1" />
  </svg>
);

export type DrawInfo = { points: Pt[]; cursor: Pt | null; closing?: boolean } | null;
// Drawing with a crosshair: the map is moved under it and the button sets the corner, so no finger covers the roof edge.
export function DrawBar({ kind, rect, info, onAdd, onUndo, onFinish, onCancel }: { kind: DrawKind; rect: boolean; info: DrawInfo; onAdd: () => void; onUndo: () => void; onFinish: () => void; onCancel: () => void }) {
  const pts = info?.points || [], cur = info?.cursor || null, n = pts.length, what = kind === 'shed' ? 'roof' : 'area';
  const span = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  let size = '', text: string, add = 'Add corner';
  if (kind === 'ridge') {
    if (n && cur && span(pts[0], cur) > 0.5) size = `Ridge ${fmt(span(pts[0], cur))} m`;
    text = n ? 'Now move to the opposite side of the roof' : 'Move the map until the crosshair is where the ridge starts on the edge of the roof';
    add = n ? 'Set the end' : 'Set the start';
  } else if (rect) {
    if (!n) { text = `Move the map until the crosshair is on one corner of the ${what}`; add = 'Set first corner'; }
    else if (n === 1) { size = cur ? `${fmt(span(pts[0], cur))} m` : ''; text = 'Move along the edge to the next corner'; add = 'Set second corner'; }
    else {
      const len = span(pts[0], pts[1]) || 1, wide = cur ? Math.abs((cur[0] - pts[0][0]) * -(pts[1][1] - pts[0][1]) + (cur[1] - pts[0][1]) * (pts[1][0] - pts[0][0])) / len : 0;
      size = `${fmt(len)} × ${fmt(wide)} m · ${fmt(len * wide, 0)} m²`; text = `Move across to the far side of the ${what}`; add = kind === 'shed' ? 'Finish shed' : 'Finish area';
    }
  } else if (!n) { text = `Move the map until the crosshair is on a corner of the ${what}`; add = 'Set first corner'; } else {
    const all = cur ? [...pts, cur] : pts;
    size = `${cur ? `Side ${fmt(span(pts[n - 1], cur))} m` : ''}${all.length >= 3 ? ` · ${fmt(polyArea(all), 0)} m²` : ''}`;
    text = info?.closing ? 'Back at the first corner' : n < 3 ? `${n} corner${n > 1 ? 's' : ''} set. Go on to the next one` : `${n} corners set. Go on, or finish`;
    if (info?.closing) add = 'Close the outline';
  }
  return (
    <div className="m-draw">
      <div className="m-draw-info" aria-live="polite">{size && <b>{size}</b>}<span>{text}</span></div>
      <div className="m-draw-btns">
        <button className="ebtn" onClick={onCancel}>Cancel</button>
        <button className="ebtn" onClick={onUndo} disabled={!n}>Undo</button>
        {!rect && kind !== 'ridge' && n >= 3 && !info?.closing && <button className="ebtn" onClick={onFinish}>Finish</button>}
        <button className="ebtn primary" onClick={onAdd}>{add}</button>
      </div>
    </div>
  );
}

// ---------- settings: a panel that is pulled up from the bottom ----------
export type SheetState = 'closed' | 'half' | 'full';
// peek: a closed panel still shows its head at the bottom of the screen
export function Sheet({ className = '', title, note, state, onState, peek, children }: { className?: string; title: string; note?: string; state: SheetState; onState: (s: SheetState) => void; peek?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null), grip = useRef<null | { y: number; h: number; dy: number }>(null);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [title]);
  if (state === 'closed' && !peek) return <div hidden />;
  const down = (e: Press<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    grip.current = { y: e.clientY, h: box.current!.offsetHeight, dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: Press) => {
    const g = grip.current; if (!g) return;
    g.dy = e.clientY - g.y;
    if (Math.abs(g.dy) < 6) return;
    Object.assign(box.current!.style, { height: `${Math.max(56, Math.min(window.innerHeight - 60, g.h - g.dy))}px`, transition: 'none' });
  };
  const up = () => {
    const g = grip.current; if (!g) return;
    grip.current = null;
    Object.assign(box.current!.style, { height: '', transition: '' });
    if (Math.abs(g.dy) < 6) onState(state === 'half' ? 'full' : 'half'); // a tap on the head
    else if (g.dy < -30) onState(state === 'closed' && g.dy > -window.innerHeight * 0.45 ? 'half' : 'full');
    else if (g.dy > 30) onState(state === 'full' && g.dy < window.innerHeight * 0.4 ? 'half' : 'closed');
  };
  return (
    <div ref={box} className={`sheet ${state} ${className}`} role="region" aria-label={title}>
      <div className="sheet-head" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { grip.current = null; Object.assign(box.current!.style, { height: '', transition: '' }); }}>
        <i /><b>{title}</b>{note && <span>{note}</span>}
        <button onClick={() => onState(state === 'closed' ? 'half' : 'closed')}>{state === 'closed' ? 'Details' : peek ? 'Hide' : 'Done'}</button>
      </div>
      <div className="sheet-body" ref={body} hidden={state === 'closed'}>{children}</div>
    </div>
  );
}
