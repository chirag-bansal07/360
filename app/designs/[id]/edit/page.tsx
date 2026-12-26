'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import SceneView, { SceneHandle } from '@/components/SceneView';
import Num from '@/components/Num';
import Confirm from '@/components/Confirm';
import { LegAsk, legFault, LegFields, legText, useLenUnit, type Legs } from '@/components/Legs';
import { useDesign } from '@/lib/useDesign';
import { api, fmt, fmt0, SHORT_MONTHS, newWindowId } from '@/lib/client';
import { ELIGIBLE_CLEARANCE, findModule, findStructure, LEGS, newBlock, STRUCTURE_BRAND, STRUCTURES, structureOf, uid, usualStructure } from '@/lib/catalog';
import { standHeights } from '@/lib/mount';
import { blockSlots, boxPlan, nearOutline, designTotals, edgeLengths, insidePoint, polyArea, polyCentre, polyPerimeter, backLegFor, clearanceOf, cornerRidge, legPlan, onLegs, partAt, ridgeOf, roofParts, shedAzimuth, southAzimuth, shedTopY, shedUnder } from '@/lib/geometry';
import { footprint, freeSpot, moveError, overlapError, separate, type Foot } from '@/lib/placement';
import { arrange, copySheds, divideSets, freeSide, matchDirection, mirrorSet, RIDGE_TILT, withRidge, type RidgeHow, MAX_SHEDS, moveClash, movePicks, nextName, overlapsOf, rectPoints, rectSize, refit, removePicks, resizeRect, rotateShed, shedClash, shedRotation, shedsOverlap, type ArrangeOp, type CopyDir, type Pick } from '@/lib/sheds';
import { clockToSolar, dayOfYear, sunVector } from '@/lib/sun';
import type { Block, Design, Keepout, ModuleSpec, Obstruction, ObstructionType, Pt, Shed, StructureId, Walkway } from '@/lib/types';
import type { DrawKind, Selection, Tool } from '@/lib/engine';
import { Crosshair, Dock, DrawBar, I, ICON, ModeBar, MovePad, PhoneTop, PickBar, Sheet, Stepper, useSureTaps, type DrawInfo, type PickAction, type SheetState } from '@/components/EditorTouch';
import { PHONE, TOUCH, useMedia } from '@/lib/useMedia';

const clockLabel = (h: number) => { const hh = Math.floor(h), mm = Math.round((h - hh) * 60); return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`; };
const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const MOVABLE = ['block', 'obstruction', 'walkway'];
const NO_PICKS: Pick[] = [];
const same = (a: Pick, b: Pick) => a.kind === b.kind && a.id === b.id;

export default function Editor() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { design, setDesign, project, setProject, settings, mods, error, stale, calculate, calcBusy, calcError } = useDesign(id);
  const scene = useRef<SceneHandle>(null);
  const [sel, setSel] = useState<Selection>(null);
  const [multi, setMulti] = useState<Pick[]>([]); // Ctrl+click selection; used while nothing single is selected
  const [gap, setGap] = useState(0.5);
  const [shedGap, setShedGap] = useState(3);
  const selRef = useRef<Selection>(null), multiRef = useRef<Pick[]>([]);
  selRef.current = sel; multiRef.current = multi;
  const [view, setView] = useState<'2d' | '3d'>('2d');
  const [tool, setTool] = useState<Tool>('select');
  const [draw, setDraw] = useState<DrawKind | null>(null);
  const [drawInfo, setDrawInfo] = useState<DrawInfo>(null);
  const phone = useMedia(PHONE), touch = useMedia(TOUCH); // phone: small screen, its own layout; touch: worked with fingers
  useSureTaps();
  const [sheet, setSheet] = useState<SheetState>('closed'); // phone: the settings panel
  const [pad, setPad] = useState(false); // phone: the arrows that move the selection in small steps
  const [corner, setCorner] = useState<[number, number] | null>(null); // a corner is being dragged: its two sides
  const [notice, setNotice] = useState('');
  const [shedMenu, setShedMenu] = useState(false); // the three ways to add a shed
  const [drawRect, setDrawRect] = useState(false); // the outline being drawn is a three-click rectangle
  const [shedForm, setShedForm] = useState<null | { l: number; w: number; rot: number; h: number }>(null); // a shed typed as dimensions
  const [obMenu, setObMenu] = useState(false); // the three kinds under "Add obstruction" (commercial projects)
  const [sunOn, setSunOn] = useState(false);
  const [month, setMonth] = useState(5);
  const [hour, setHour] = useState(12);
  const [status, setStatus] = useState<'saved' | 'unsaved' | 'saving' | 'error' | 'conflict'>('saved');
  const [saveErr, setSaveErr] = useState('');
  const [legAsk, setLegAsk] = useState(''); // the shed whose new panel set waits for the lengths of its legs
  const [confirmDel, setConfirmDel] = useState(false);
  const [, force] = useState(0);
  const past = useRef<Design[]>([]), future = useRef<Design[]>([]);
  const latest = useRef<Design | null>(null);
  const dirty = useRef(false), timer = useRef<any>(null), saving = useRef<Promise<void> | null>(null);
  const lastTag = useRef({ tag: '', at: 0 }); // the last recorded change, so a run of small ones undoes in one step
  const me = useRef(''); me.current ||= newWindowId();
  const base = useRef(''), force409 = useRef(false), clash = useRef(false); // the saved version this window builds on
  const thumbDue = useRef<boolean | null>(null); // the list picture is out of date (null: not edited yet, due only when there is none)
  latest.current = design;
  if (design && !base.current) base.current = design.updatedAt;

  // ---------- saving ----------
  const save = useCallback(async (withThumb = false) => {
    clearTimeout(timer.current);
    if (clash.current && !force409.current) { setStatus('conflict'); return; } // another window's version is waiting for a choice
    if (saving.current) await saving.current;
    const d = latest.current;
    const picture = withThumb && (thumbDue.current ?? !d?.thumb); // a new picture only when the layout changed
    if (!d || (!dirty.current && !picture)) return;
    dirty.current = false;
    setStatus('saving');
    const body: any = { base: base.current, by: me.current, force: force409.current, name: d.name, sheds: d.sheds, keepouts: d.keepouts, blocks: d.blocks, obstructions: d.obstructions, walkways: d.walkways, inverter: d.inverter, defaultModuleId: d.defaultModuleId, structureName: d.structureName, defaultStructure: d.defaultStructure };
    if (picture) { try { body.thumb = scene.current?.engine()?.snapshot({ size: 480, quality: 0.72 }); } catch { /* picture is optional */ } }
    saving.current = api(`/api/designs/${id}`, 'PUT', body)
      .then((r: any) => { base.current = r.updatedAt; force409.current = false; clash.current = false; if (picture && body.thumb) thumbDue.current = false; if (!dirty.current) setStatus('saved'); })
      .catch((e: any) => {
        dirty.current = true; setSaveErr(e.message);
        if (e.status === 409) { clash.current = true; setStatus('conflict'); return; }
        setStatus('error');
        if (!e.status || e.status >= 500 || e.status === 429) timer.current = setTimeout(() => save(false), 6000); // no connection, or a passing fault: try again by itself
      })
      .finally(() => { saving.current = null; });
    await saving.current;
  }, [id]);

  // tag: changes with the same tag in quick succession (typing a name, holding an arrow key) become one Undo step
  const apply = useCallback((next: Design, record = true, tag = '') => {
    const cur = latest.current;
    if (!cur) return;
    const t = lastTag.current, run = !!tag && t.tag === tag && Date.now() - t.at < 900;
    lastTag.current = { tag: record ? tag : '', at: Date.now() };
    if (record && !run) { past.current.push(cur); if (past.current.length > 80) past.current.shift(); future.current = []; }
    latest.current = next;
    setDesign(next);
    dirty.current = true; thumbDue.current = true; setStatus(clash.current ? 'conflict' : 'unsaved');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save(false), 800);
  }, [save, setDesign]);

  // what was selected stays selected after Undo and Redo, unless it is gone with that step
  const keepSel = (d: Design) => {
    const there = (s: { kind: string; id: string }) => ({ shed: d.sheds, keepout: d.keepouts, block: d.blocks, obstruction: d.obstructions, walkway: d.walkways } as Record<string, { id: string }[]>)[s.kind]?.some((o) => o.id === s.id);
    setSel((s) => (s && there(s) ? s : null)); setMulti((m) => m.filter(there));
  };
  const undo = () => { const p = past.current.pop(); if (!p || !latest.current) return; future.current.push(latest.current); apply({ ...p, results: latest.current.results }, false); keepSel(p); force((n) => n + 1); };
  const redo = () => { const f = future.current.pop(); if (!f || !latest.current) return; past.current.push(latest.current); apply({ ...f, results: latest.current.results }, false); keepSel(f); force((n) => n + 1); };
  const go = async (url: string) => { router.prefetch(url); await save(true); if (dirty.current) return; router.push(url); };

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    // a phone that is locked, or an app that is left, gives no other warning: save at once, and try again when back or online
    const now = () => { if (dirty.current) save(false); };
    document.addEventListener('visibilitychange', now); window.addEventListener('online', now);
    // leaving with the browser's Back button: what is not saved yet is saved on the way out
    return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('visibilitychange', now); window.removeEventListener('online', now); clearTimeout(timer.current); if (dirty.current) save(false); };
  }, [save]);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 6000); return () => clearTimeout(t); }, [notice]);

  // ---------- edits ----------
  const patchBlock = (bid: string, p: Partial<Block>) => {
    const d = latest.current!;
    const next = { ...d, blocks: d.blocks.map((b) => {
      if (b.id !== bid) return b;
      const nb = { ...b, ...p };
      nb.removed = nb.removed.filter((k) => { const [r, c] = k.split('-').map(Number); return r < nb.rows && c < nb.cols; });
      return nb;
    }) };
    const b = next.blocks.find((x) => x.id === bid);
    const fitted = b?.shedId ? refit(next, mods, b.shedId) : next, me = [{ kind: 'block', id: bid }];
    // a move must keep the set on its shed and clear of everything else; a change of size must not start an overlap
    const err = 'x' in p || 'z' in p ? moveError(d, fitted, mods, me) : overlapError(d, mods, me) ? null : overlapError(fitted, mods, me);
    if (err) {
      apply({ ...d }, false); // redraw as it was
      setNotice(`${err} Nothing was changed.`);
      return;
    }
    const was = d.blocks.find((q) => q.id === bid)?.legBack, now = fitted.blocks.find((q) => q.id === bid)?.legBack;
    if (!('legBack' in p) && was && now && now < was - 0.001) setNotice(`The back leg is now ${legText(now, 'ft')} (${legText(now, 'm')}). With ${legText(was, 'ft')} this smaller table would be steeper than 45°.`);
    apply(fitted, true, ['name', 'rows', 'cols'].filter((k) => k in p).map((k) => k + bid).join());
  };
  const patchSheds = (ids: string[], p: Partial<Shed>) => {
    const d = latest.current!;
    let next = refit({ ...d, sheds: d.sheds.map((s) => (ids.includes(s.id) ? { ...s, ...p } : s)) }, mods);
    if ('tilt' in p || 'slopeAz' in p) next = clearRoofs(d, next, ids);
    apply(next, true, 'name' in p ? `name${ids[0]}` : '');
  };
  // roofs that slope another way now: panel sets that would lie over each other go to a clear place
  const clearRoofs = (d: Design, next: Design, ids: string[]): Design => {
    const r = separate(d, next, mods, ids);
    if (r.stuck.length) setNotice(`There is no clear place on the roof for “${r.stuck[0]}”, so it now lies over another item. Move it or make it smaller.`);
    else if (r.moved.length) setNotice(`${r.moved.length === 1 ? `“${r.moved[0]}” was` : `${r.moved.length} panel sets were`} moved to a clear place, because the sets would have overlapped.`);
    return r.moved.length ? refit(r.design, mods) : next;
  };
  // Two slopes: a ridge line with both sides falling away from it. Panels that lay over the whole roof are divided between the sides.
  const setRidge = (ids: string[], how: RidgeHow) => {
    const d = latest.current!, sheds = d.sheds.map((s) => (ids.includes(s.id) ? withRidge(s, how) : s)), one = ids.length === 1 ? sheds.find((s) => s.id === ids[0]) : null;
    if (how !== 'none' && one && !ridgeOf(one)) { setNotice('The ridge has to run from one side of the roof to another, with a part of the roof on both sides of it. Nothing was changed.'); return; }
    let next = refit({ ...d, sheds }, mods);
    for (const id of ids) next = divideSets(d, next, mods, id, uid);
    const was = designTotals(d, mods).modules, now = designTotals(next, mods).modules, flat = d.sheds.some((s) => ids.includes(s.id) && !((s.tilt || 0) > 0));
    if (how !== 'none') setNotice([
      one ? (how === 'auto' && cornerRidge(one.points) ? 'Ridge taken from the corners of your outline.' : how === 'auto' ? 'Ridge set in the middle.' : 'The ridge is set.') : 'Every selected shed has a ridge now.',
      flat ? `Both sides slope ${RIDGE_TILT}° (1 in 10, usual for sheds).` : '',
      was === now ? '' : d.sheds.some((s) => ids.includes(s.id) && !ridgeOf(s)) ? `Panels divided over both sides: ${now}, before ${was}.` : `${now} panels have a place now, before ${was}.`].filter(Boolean).join(' '));
    apply(clearRoofs(d, next, ids));
  };
  const patchShed = (sid: string, p: Partial<Shed>) => patchSheds([sid], p);
  // a new shape for sheds (size, turn): refused when it would put one over another shed
  const reshape = (next: Design, ids: string[], note = '') => {
    const err = shedClash(latest.current!, next, ids);
    if (err) { setNotice(`${err} Nothing was changed.`); return; }
    apply(refit(next, mods));
    if (note) setNotice(note);
  };
  // moves one item or the whole selection; sheds take everything on them along
  const moveAll = (picks: Pick[], dx: number, dz: number, tag = '') => {
    const d = latest.current!, next = movePicks(d, picks, picks.map(() => [dx, dz] as Pt));
    const err = moveClash(d, next, mods, picks);
    if (err) { apply({ ...d }, false); setNotice(`${err} Nothing was moved.`); return; }
    apply(refit(next, mods), true, tag);
  };
  const patchKeepout = (kid: string, p: Partial<Keepout>) => {
    const d = latest.current!;
    apply({ ...d, keepouts: d.keepouts.map((k) => (k.id === kid ? { ...k, ...p } : k)) }, true, 'name' in p ? `name${kid}` : '');
  };
  const patchObj = (kind: 'obstructions' | 'walkways', oid: string, p: any) => {
    const d = latest.current!;
    const next = { ...d, [kind]: (d[kind] as any[]).map((o) => (o.id === oid ? { ...o, ...p } : o)) } as Design;
    const me = [{ kind: kind === 'obstructions' ? 'obstruction' : 'walkway', id: oid }];
    const err = 'x' in p || 'z' in p ? overlapError(next, mods, me) : ['w', 'l', 'rotation'].some((k) => k in p) && !overlapError(d, mods, me) ? overlapError(next, mods, me) : null;
    if (err) { apply({ ...d }, false); setNotice(`${err} Nothing was changed.`); return; }
    apply(next, true, 'name' in p ? `name${oid}` : '');
  };
  // a new item starts at the nearest clear place; when there is none it starts where asked and the user is told
  const settle = (d: Design, p: Pick): { design: Design; crowded: boolean } => {
    const at = freeSpot(d, mods, p);
    if (!at) return { design: d, crowded: true };
    const put = <T extends { id: string }>(l: T[]) => l.map((o) => (o.id === p.id ? { ...o, ...at } : o));
    return { design: p.kind === 'block' ? { ...d, blocks: put(d.blocks) } : p.kind === 'obstruction' ? { ...d, obstructions: put(d.obstructions) } : { ...d, walkways: put(d.walkways) }, crowded: false };
  };
  const CROWDED = 'There is no clear space for it nearby, so it lies over another item. Make it smaller or drag it to a clear place.';
  const centre = () => scene.current?.engine()?.viewCentre() || { x: 0, z: 0 };

  const roomForShed = () => { if ((latest.current?.sheds.length || 0) < MAX_SHEDS) return true; setNotice(`A design can hold at most ${MAX_SHEDS} sheds. Start a second design for the rest.`); return false; };
  const startDraw = (kind: DrawKind, rect = false) => { if (kind === 'shed' && !roomForShed()) return; setTool('select'); if (kind !== 'ridge') setSel(null); setMulti([]); setNotice(''); setShedMenu(false); setShedForm(null); setSheet('closed'); if (touch) setView('2d'); setDrawRect(rect); setDraw(kind); };
  const stopDraw = () => { setDraw(null); setDrawInfo(null); };
  // A shed from typed dimensions: a rectangle at the middle of the view, or beside the other sheds when that place is taken.
  const addShedBySize = () => {
    const d = latest.current!, f = shedForm; if (!f) return;
    if (!roomForShed()) return;
    const c = centre(), shed: Shed = { id: uid(), name: nextName('Shed', d.sheds), points: rectPoints(r2(c.x), r2(c.z), f.l, f.w, f.rot), height: f.h, setback: 0.3 };
    if (d.sheds.some((s) => shedsOverlap(s, shed))) {
      // 3 m east of everything already drawn, level with it
      const all = d.sheds.flatMap((s) => s.points), xs = all.map((q) => q[0]), zs = all.map((q) => q[1]), wide = Math.max(...shed.points.map((q) => q[0])) - Math.min(...shed.points.map((q) => q[0]));
      shed.points = rectPoints(r2(Math.max(...xs) + 3 + wide / 2), r2((Math.min(...zs) + Math.max(...zs)) / 2), f.l, f.w, f.rot);
    }
    apply({ ...d, sheds: [...d.sheds, shed] }); setSel({ kind: 'shed', id: shed.id }); setShedForm(null); setSheet('closed');
    setNotice(`Shed added: ${fmt(f.l)} × ${fmt(f.w)} m. Drag the round orange handle to move it. Then press “${phone ? 'Add panels' : 'Add panel set'}”.`);
    setTimeout(() => scene.current?.engine()?.fit(), 60);
  };

  // the panel set a shed starts with. On a flat home roof it stands on front and back legs of the given lengths.
  const makeSet = (d: Design, shed: Shed, legs?: Legs): Block => {
    const [cx, cz] = insidePoint(shed.points), mod = (b: Block) => findModule(mods, b.moduleId);
    const sloped = (shed.tilt || 0) > 0, usual = d.defaultStructure || usualStructure(project?.type), st = findStructure(usual), home = !sloped && !!st.home;
    const nb = newBlock(d, 0, 0, sloped && st.home ? 'monorail' : usual);
    let b: Block = { ...nb, name: nextName(`${shed.name} · set`, d.blocks.filter((q) => q.shedId === shed.id)), shedId: shed.id,
      azimuth: nb.ownTilt && sloped ? ((shed.slopeAz ?? 180) + 180) % 360 : home ? southAzimuth(shed) : shedAzimuth(shed), // reverse tilt faces away from the roof slope
      x: r2(cx), z: r2(cz), mountHeight: r2(shed.height + clearanceOf(nb)) };
    // a home starts with the usual table of two rows of three, or the largest smaller one that fits on the roof
    const tables = st.legs && st.orientation === 'landscape' ? [[4, 2], [3, 2], [2, 2], [2, 1], [1, 1]] : [[2, 3], [2, 2], [1, 3], [1, 2], [1, 1]];
    if (home) for (const [rows, cols] of tables) {
      b = { ...b, rows, cols, ...(legs && st.legs ? { legFront: legs.front, legBack: legs.back } : {}) };
      if (blockSlots(st.legs ? onLegs(b, mod(b)) : b, mod(b), d).usable === rows * cols) break;
    }
    return b;
  };
  // adds a manual panel set (rows x columns) on a shed; nothing is filled automatically
  const addPanels = (shedId?: string, legs?: Legs) => {
    const d = latest.current!;
    if (!d.sheds.length) { startDraw('shed', touch); setNotice(touch ? 'Draw the shed first: the panels go on its roof.' : 'Draw the shed outline first. Click each corner of the roof on the map.'); return; }
    const selBlock = sel?.kind === 'block' ? d.blocks.find((b) => b.id === sel.id) : null;
    const sid = shedId || (sel?.kind === 'shed' ? sel.id : selBlock?.shedId) || (d.sheds.length === 1 ? d.sheds[0].id : '');
    const shed = d.sheds.find((q) => q.id === sid);
    if (!shed) { setNotice(phone ? 'Tap the shed you want the panels on, then press “Add panels”.' : 'Click the shed you want the panels on, then press “Add panel set”.'); return; }
    const b = makeSet(d, freeSide(d, shed), legs), ridge = !!ridgeOf(shed);
    if (structureOf(b).legs && !legs) { setLegAsk(shed.id); return; } // the lengths of the legs come from the user
    setLegAsk('');
    const placed = settle(refit({ ...d, blocks: [...d.blocks, b] }, mods, shed.id), { kind: 'block', id: b.id });
    apply(refit(placed.design, mods, shed.id));
    setSel({ kind: 'block', id: b.id }); setTool('select'); setSheet('closed');
    setNotice(placed.crowded ? CROWDED : phone ? `Panel set added${ridge ? ' on one side of the ridge' : ''}. Set its rows and columns below, then drag it into place.` : `Panel set added${ridge ? ' on one side of the ridge' : ''} with ${b.rows} row${b.rows > 1 ? 's' : ''} × ${b.cols} column${b.cols > 1 ? 's' : ''}. Set rows, columns and gaps on the right, and drag it into place.`);
  };
  const clearPanels = (shedId: string) => {
    const d = latest.current!;
    apply({ ...d, blocks: d.blocks.filter((b) => b.shedId !== shedId) });
    setSel({ kind: 'shed', id: shedId }); setTool('select');
    setNotice('All panels removed from this shed. The outline is kept.');
  };

  const roofFor = (d: Design, sid?: string) => { const s = d.sheds.find((q) => q.id === sid); return s && freeSide(d, s); }; // on a roof with a ridge: one side of it
  const addObstruction = (type: ObstructionType = 'custom') => {
    setObMenu(false);
    const d = latest.current!; const c = centre();
    // with a shed (or one of its panel sets) selected, the obstruction starts on that roof
    const sid = sel?.kind === 'shed' ? sel.id : sel?.kind === 'block' ? d.blocks.find((b) => b.id === sel.id)?.shedId : d.sheds.length === 1 ? d.sheds[0].id : '';
    const on = roofFor(d, sid) || shedUnder(d, c.x, c.z);
    const at = on ? insidePoint(on.points) : [c.x, c.z];
    const label = type === 'skylight' ? 'Skylight' : type === 'fan' ? 'Exhaust fan' : 'Obstruction';
    // skylight: a clear roof sheet 1 m wide and 3 m long, running down the slope; exhaust fan: 0.6 m across and 0.6 m tall
    const size = type === 'skylight' ? { w: 3, l: 1, h: 0.05 } : type === 'fan' ? { w: 0.6, l: 0.6, h: 0.6 } : { w: 2, l: 2, h: on ? 1 : 2 };
    const o: Obstruction = { id: uid(), name: nextName(label, d.obstructions, 1), type, x: r2(at[0]), z: r2(at[1]), ...size, rotation: on ? (shedAzimuth(on) + 90) % 180 : 0 };
    if (on) setNotice(`${label} placed on the roof of ${on.name}. Drag it into place; it ${type === 'skylight' ? 'lies' : 'stands'} on the roof and follows its tilt.`);
    const placed = settle({ ...d, obstructions: [...d.obstructions, o] }, { kind: 'obstruction', id: o.id });
    if (placed.crowded) setNotice(CROWDED);
    apply(placed.design); setSel({ kind: 'obstruction', id: o.id }); setTool('select');
  };
  const addWalkway = () => {
    const d = latest.current!; const c = centre();
    // with a shed (or one of its panel sets) selected, the walkway starts on that roof, running along its long side
    const sid = sel?.kind === 'shed' ? sel.id : sel?.kind === 'block' ? d.blocks.find((b) => b.id === sel.id)?.shedId : d.sheds.length === 1 ? d.sheds[0].id : '';
    const on = roofFor(d, sid) || shedUnder(d, c.x, c.z);
    const at = on ? insidePoint(on.points) : [c.x, c.z];
    const w: Walkway = { id: uid(), name: nextName('Walkway', d.walkways), x: r2(at[0]), z: r2(at[1]), w: 0.31, l: 3.66, h: 1, rotation: on ? (shedAzimuth(on) + 90) % 180 : 90 };
    if (on) setNotice(`Walkway placed on the roof of ${on.name}. Drag it into place; it follows the roof tilt.`);
    const placed = settle({ ...d, walkways: [...d.walkways, w] }, { kind: 'walkway', id: w.id });
    if (placed.crowded) setNotice(CROWDED);
    apply(placed.design); setSel({ kind: 'walkway', id: w.id }); setTool('select');
  };
  // copies of sheds with everything on them, in a line; the copies end up selected
  const cloneSheds = (ids: string[], copies = 1, dist = shedGap, dir: CopyDir = 'right') => {
    const r = copySheds(latest.current!, ids, copies, dist, dir, uid);
    if (r.error || !r.ids.length) { setNotice(r.error || 'There is no free place for a copy in that direction.'); return; }
    apply(refit(r.design, mods));
    pickMany(r.ids.map((sid) => ({ kind: 'shed', id: sid })));
    setNotice(`${r.ids.length === 1 ? 'One shed' : `${r.ids.length} sheds`} added, with the same panels, obstructions and walkways.`);
    setTimeout(() => scene.current?.engine()?.fit(), 60);
  };
  const pickMany = (l: Pick[]) => { if (l.length >= 2) { setSel(null); setMulti(l); } else { setMulti([]); setSel(l[0] || null); } };
  const canDuplicate = !!sel && sel.kind !== 'keepout';
  const duplicate = () => {
    const d = latest.current!;
    const sheds = sel?.kind === 'shed' ? [sel.id] : !sel && multiRef.current[0]?.kind === 'shed' ? multiRef.current.map((m) => m.id) : [];
    if (sheds.length) { cloneSheds(sheds); return; }
    if (!sel || !canDuplicate) return;
    if (sel.kind === 'block') {
      const b = d.blocks.find((x) => x.id === sel.id); if (!b) return;
      const L = blockSlots(b, findModule(mods, b.moduleId), d).L;
      const sh = b.shedId ? d.sheds.find((q) => q.id === b.shedId) : null;
      const off = sh ? 0 : L.width + 1; // a copy on a shed starts at the nearest clear place on the roof
      const nb = { ...b, id: uid(), name: sh ? nextName(`${sh.name} · set`, d.blocks.filter((q) => q.shedId === sh.id)) : nextName('Block', d.blocks), removed: [...b.removed], x: r2(b.x + off) };
      const placed = settle({ ...d, blocks: [...d.blocks, nb] }, { kind: 'block', id: nb.id });
      if (placed.crowded) setNotice(CROWDED);
      apply(refit(placed.design, mods)); setSel({ kind: 'block', id: nb.id });
    } else {
      const kind = sel.kind === 'obstruction' ? 'obstructions' : 'walkways';
      const o = (d[kind] as any[]).find((x) => x.id === sel.id); if (!o) return;
      // a walkway copy continues the run: end to end with the original, the short (width) edges touching
      const c = boxPlan(d, o), no = sel.kind === 'walkway' ? { ...o, id: uid(), name: nextName('Walkway', d.walkways), x: r3(o.x + c[3][0] - c[0][0]), z: r3(o.z + c[3][1] - c[0][1]) } : { ...o, id: uid(), name: nextName(o.name.replace(/\s*\d+$/, '') || 'Obstruction', d.obstructions, 2), x: r2(o.x + o.w + 1) };
      const placed = settle({ ...d, [kind]: [...(d[kind] as any[]), no] } as Design, { kind: sel.kind, id: no.id });
      if (placed.crowded) setNotice(CROWDED);
      apply(placed.design); setSel({ kind: sel.kind, id: no.id });
    }
  };
  // the same panels on the other side of the ridge
  const mirror = (bid: string) => {
    const d = latest.current!, nb = mirrorSet(d, bid, uid); if (!nb) return;
    const placed = settle(refit({ ...d, blocks: [...d.blocks, nb] }, mods, nb.shedId), { kind: 'block', id: nb.id }), next = refit(placed.design, mods, nb.shedId), n = (q: Design, id: string) => { const b = q.blocks.find((o) => o.id === id)!; return blockSlots(b, findModule(mods, b.moduleId), q).active.length; };
    const a = n(next, bid), b = n(next, nb.id);
    setNotice(placed.crowded ? CROWDED : b < a ? `Copied to the other side of the ridge, with ${b} of the ${a} panels: the rest have no place there.` : 'The same panels now also lie on the other side of the ridge.');
    apply(next); setSel({ kind: 'block', id: nb.id });
  };
  const current = (): Pick[] => (sel ? [sel] : multi);
  const removeSelected = () => {
    const l = current(); if (!l.length) return;
    apply(removePicks(latest.current!, l));
    setSel(null); setMulti([]); setConfirmDel(false); setSheet('closed'); setPad(false);
    if (l.length > 1) setNotice(`${l.length} items removed. Undo brings them back.`);
  };
  const nudge = (dx: number, dz: number) => { const l = current(); if (l.length) moveAll(l, dx, dz, 'nudge' + l.map((p) => p.id).join()); };

  const selectAllSheds = () => { const l = latest.current?.sheds || []; if (l.length) { setTool('select'); pickMany(l.map((q) => ({ kind: 'shed', id: q.id }))); } };
  const areaTool = () => { stopDraw(); setSheet('closed'); setPad(false); setShedMenu(false); setObMenu(false); if (tool === 'area') setTool('select'); else { setView('2d'); setTool('area'); } };

  const events = useMemo(() => ({
    onSelect: (s: Selection, add?: boolean) => {
      if (!add || !s) { setMulti([]); setSel(s); return; }
      const d = latest.current!, base = selRef.current ? [selRef.current] : multiRef.current;
      let one: Pick = s;
      if (base.length && base.every((p) => p.kind === 'shed')) { // choosing sheds: a click on something that stands on a shed means that shed
        if (s.kind !== 'shed') {
          const o = s.kind === 'keepout' ? null : footprint(d, mods, s), on = (s.kind === 'block' && d.blocks.find((b) => b.id === s.id)?.shedId) || (o && shedUnder(d, o.x, o.z)?.id);
          if (!on) return;
          one = { kind: 'shed', id: on };
        }
      } else if (base.some((p) => MOVABLE.includes(p.kind))) { // choosing panel sets and extras
        if (s.kind === 'shed') { setNotice('Sheds are selected apart from the items on them. Press Esc first, then select the sheds.'); return; }
        if (s.kind === 'keepout') return;
      } else { setMulti([]); setSel(s); return; }
      pickMany(base.some((p) => same(p, one)) ? base.filter((p) => !same(p, one)) : [...base, one]);
    },
    // a selection box: the sheds that lie wholly inside it, or when there are none, the panel sets and extras inside it
    onArea: (q: { x0: number; z0: number; x1: number; z1: number }) => {
      const d = latest.current!, inside = (p: Pick) => { const f = footprint(d, mods, p); return !!f && f.corners.every(([x, z]) => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1); };
      const sheds = d.sheds.map((o): Pick => ({ kind: 'shed', id: o.id })).filter(inside);
      const l = sheds.length ? sheds : [...d.blocks.map((o): Pick => ({ kind: 'block', id: o.id })), ...d.obstructions.map((o): Pick => ({ kind: 'obstruction', id: o.id })), ...d.walkways.map((o): Pick => ({ kind: 'walkway', id: o.id }))].filter(inside);
      pickMany(l);
      if (!l.length) setNotice('Nothing lies wholly inside that box. Draw it around the whole shed or panel set.');
    },
    onMoveBy: (l: Pick[], dx: number, dz: number) => moveAll(l, dx, dz),
    // asked while dragging: an item does not follow the pointer off its shed or onto another item
    canMoveBy: (l: Pick[], dx: number, dz: number) => {
      const d = latest.current!, err = moveClash(d, movePicks(d, l, l.map(() => [dx, dz] as Pt)), mods, l, true);
      if (err) setNotice(err);
      return !err;
    },
    onTogglePanel: (bid: string, key: string, action: 'remove' | 'add') => {
      const b = latest.current!.blocks.find((x) => x.id === bid); if (!b) return;
      patchBlock(bid, { removed: action === 'remove' ? [...b.removed, key] : b.removed.filter((k) => k !== key) });
    },
    onVertexMove: (kind: DrawKind, sid: string, index: number, x: number, z: number) => {
      const d = latest.current!;
      const move = (pts: Pt[]) => pts.map((p, i) => (i === index ? ([x, z] as Pt) : p));
      if (kind === 'shed') { const s = d.sheds.find((q) => q.id === sid); if (s) patchShed(sid, { points: move(s.points) }); }
      else { const k = d.keepouts.find((q) => q.id === sid); if (k) patchKeepout(sid, { points: move(k.points) }); }
    },
    onRidgeMove: (sid: string, end: 0 | 1, at: number) => {
      const s = latest.current!.sheds.find((q) => q.id === sid); if (!s?.ridge) return;
      if (at !== s.ridge[end]) setRidge([sid], end ? [s.ridge[0], at] : [at, s.ridge[1]]);
      if (latest.current!.sheds.find((q) => q.id === sid) === s) apply({ ...latest.current! }, false); // refused, or not moved: draw it where it is
    },
    onDraw: (info: DrawInfo) => setDrawInfo(info),
    onCorner: (sides: [number, number] | null) => setCorner(sides),
    onDrawDone: (kind: DrawKind, points: Pt[]) => {
      const d = latest.current!;
      setDraw(null); setDrawInfo(null);
      if (kind === 'ridge') {
        const s = d.sheds.find((q) => q.id === selRef.current?.id);
        if (s) setRidge([s.id], [nearOutline(s.points, points[0][0], points[0][1]), nearOutline(s.points, points[1][0], points[1][1])]);
        return;
      }
      if (polyArea(points) < 1) { setNotice(`That outline is too small. Zoom in and ${touch ? 'set' : 'click'} the corners again.`); return; }
      if (kind === 'shed') {
        const shed: Shed = { id: uid(), name: nextName('Shed', d.sheds), points, height: d.sheds[d.sheds.length - 1]?.height ?? 6, setback: d.sheds[d.sheds.length - 1]?.setback ?? 0.3 };
        const over = d.sheds.find((q) => shedsOverlap(q, shed));
        // the outline only: panels are added from the Panels section
        apply({ ...d, sheds: [...d.sheds, shed] }); setSel({ kind: 'shed', id: shed.id });
        if (touch) setTimeout(() => scene.current?.engine()?.fit(points), 60); // drawn zoomed in, one corner at a time: now show all of it
        setNotice(over ? `This shed lies partly over “${over.name}”. Drag its corner dots, or move it, so that the roofs do not overlap.` : `Shed measured: ${fmt(polyArea(points))} m². ${cornerRidge(points) ? `The outline shows a ridge: for a roof with two slopes press “Two slopes” ${phone ? 'in Settings' : 'on the right'}. ` : ''}No panels yet: press ${phone ? '“Add panels”.' : '“Add panel set” under 2 · Panels and enter rows and columns.'}`);
      } else {
        const k: Keepout = { id: uid(), name: nextName('No-panel area', d.keepouts), points };
        const before = designTotals(d, mods).modules;
        const next = { ...d, keepouts: [...d.keepouts, k] };
        apply(next); setSel({ kind: 'keepout', id: k.id });
        if (touch) setTimeout(() => scene.current?.engine()?.fit(points), 60);
        const gone = before - designTotals(next, mods).modules;
        setNotice(`No-panel area marked: ${fmt(polyArea(points))} m². ${gone ? `${gone} panels removed from it.` : 'Panels will stay out of it.'}`);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [apply, mods, touch, phone]);

  useEffect(() => { if (!sel && multi.length < 2) setPad(false); }, [sel, multi]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (['SELECT', 'TEXTAREA'].includes(t.tagName) || (t.tagName === 'INPUT' && !['checkbox', 'range'].includes((t as HTMLInputElement).type)))) return;
      if (confirmDel) return; // the question on the screen is answered first
      if (draw) {
        if (e.key === 'Enter') { if (!scene.current?.engine()?.finishDraw()) setNotice(draw === 'ridge' ? 'Click where the ridge ends to finish.' : drawRect ? 'Click the far side of the rectangle to finish.' : 'Click at least 3 corners before finishing.'); }
        else if (e.key === 'Escape') stopDraw();
        else if (e.key === 'Backspace') { e.preventDefault(); scene.current?.engine()?.undoDrawPoint(); }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && (sel || multi.length)) { e.preventDefault(); duplicate(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); selectAllSheds(); }
      else if (e.key === 'Delete' && (sel || multi.length)) setConfirmDel(true);
      else if (e.key === 'Escape') { setTool('select'); setSel(null); setMulti([]); }
      else if ((sel || multi.length) && e.key.startsWith('Arrow') && t?.tagName !== 'INPUT') {
        e.preventDefault();
        const s = e.shiftKey ? 1 : 0.1;
        nudge(e.key === 'ArrowLeft' ? -s : e.key === 'ArrowRight' ? s : 0, e.key === 'ArrowUp' ? -s : e.key === 'ArrowDown' ? s : 0);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const sun = useMemo(() => {
    if (!sunOn || !project) return null;
    const n = dayOfYear(month, 21);
    return sunVector(project.lat, n, clockToSolar(hour, n, project.lng, project.utcOffset));
  }, [sunOn, month, hour, project]);

  const totalsNow = useMemo(() => (design ? designTotals(design, mods) : null), [design, mods]);

  if (!design || !project) {
    return <div className="ed" style={{ display: 'grid', placeItems: 'center', gridTemplateColumns: '1fr', gridTemplateRows: '1fr', padding: 16 }}>{error ? <div className="eerr">{error} <Link href="/projects"><u>Back to projects</u></Link></div> : 'Loading design…'}</div>;
  }

  const totals = totalsNow!;
  const block = sel?.kind === 'block' ? design.blocks.find((b) => b.id === sel.id) : null;
  const obst = sel?.kind === 'obstruction' ? design.obstructions.find((o) => o.id === sel.id) : null;
  const walk = sel?.kind === 'walkway' ? design.walkways.find((o) => o.id === sel.id) : null;
  const shed = sel?.kind === 'shed' ? design.sheds.find((s) => s.id === sel.id) : null;
  const keep = sel?.kind === 'keepout' ? design.keepouts.find((k) => k.id === sel.id) : null;
  const picked = block || obst || walk || shed || keep;
  const many = !sel && multi.length >= 2 ? multi.map((p) => footprint(design, mods, p)).filter(Boolean) as Foot<Pick>[] : [];
  const group = many.length >= 2;
  const groupSheds = group && many[0].p.kind === 'shed';
  const doArrange = (op: ArrangeOp) => {
    const dist = groupSheds ? shedGap : gap;
    const r = arrange(latest.current!, mods, many.map((m) => m.p), op, dist);
    if (r.error || !r.design) { setNotice(r.error || 'Nothing to move.'); return; }
    apply(refit(r.design, mods));
    setNotice(op === 'row' || op === 'column' ? `Placed ${op === 'row' ? 'side by side' : 'one behind the other'} with a ${fmt(dist)} m gap.` : op === 'evenRow' || op === 'evenColumn' ? 'Spaced with equal gaps.' : `Lined up with “${many[0].name}”, the first one selected.`);
  };
  const res = design.results;

  let hint: string;
  if (draw) {
    const pts = drawInfo?.points || [], cur = drawInfo?.cursor;
    const what = draw === 'shed' ? 'shed roof' : 'area where panels must not go';
    if (draw === 'ridge') hint = pts.length ? `Click where the ridge ends on the opposite side${cur ? ` · ridge ${fmt(Math.hypot(cur[0] - pts[0][0], cur[1] - pts[0][1]))} m` : ''} · Backspace undoes · Esc cancels` : 'Click where the ridge line starts on the edge of the roof. White dots mark the middle of each side · Esc cancels';
    else if (drawRect) {
      const span = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!pts.length) hint = `Rectangle: click one corner of the ${what}. Scroll to zoom in for accuracy · Esc cancels`;
      else if (pts.length === 1) hint = `Click the next corner along the same edge${cur ? ` · this side ${fmt(span(pts[0], cur))} m` : ''} · Backspace undoes · Esc cancels`;
      else {
        const len = span(pts[0], pts[1]) || 1, wide = cur ? Math.abs((cur[0] - pts[0][0]) * -(pts[1][1] - pts[0][1]) + (cur[1] - pts[0][1]) * (pts[1][0] - pts[0][0])) / len : 0;
        hint = `Move across the roof and click the far side · ${fmt(len)} × ${fmt(wide)} m · area ${fmt(len * wide)} m² · Backspace undoes · Esc cancels`;
      }
    } else if (!pts.length) hint = `Click the first corner of the ${what}. Scroll to zoom in for accuracy · Esc cancels`;
    else {
      const last = pts[pts.length - 1];
      const side = cur ? Math.hypot(cur[0] - last[0], cur[1] - last[1]) : 0;
      const area = pts.length + (cur ? 1 : 0) >= 3 ? polyArea(cur ? [...pts, cur] : pts) : 0;
      hint = `${pts.length} corner${pts.length > 1 ? 's' : ''} · this side ${fmt(side)} m${area ? ` · area ${fmt(area)} m²` : ''} · ${pts.length >= 3 ? 'click the first corner or press Enter to finish' : 'keep clicking corners'} · Backspace undoes · Esc cancels`;
    }
  } else if (tool === 'panels') hint = 'Click a panel to remove it. Click a faded slot to put the panel back. Press Esc when done.';
  else if (shed && ridgeOf(shed)) hint = `Drag the round orange handle to move the shed${shed.ridge!.some((r) => r % 1) ? ', a corner dot to reshape it, or a white dot to move the ridge' : ', or a corner dot to reshape it or move the ridge'}`;
  else if (shed && !design.blocks.some((b) => b.shedId === shed.id)) hint = 'Shed outline ready, no panels on it yet. Press “Add panel set”, then enter rows and columns.';
  else if (tool === 'area') hint = 'Drag a box around the sheds you want · click a shed to add or remove it · Esc when done';
  else if (shed || keep) hint = 'Drag the round orange handle to move it · drag the corner dots to adjust the outline · arrow keys move it 0.1 m (Shift = 1 m)';
  else if (block?.shedId) hint = 'Drag the set to move it on the shed · arrow keys nudge 0.1 m (Shift = 1 m) · set rows, columns and gaps on the right';
  else if (picked) hint = 'Drag to move · arrow keys nudge 0.1 m (Shift = 1 m) · Delete removes';
  else if (design.sheds.length === 0) hint = 'Step 1: press “Draw shed” and choose Rectangle, Corner by corner or By dimensions.';
  else if (group) hint = groupSheds ? `${many.length} sheds selected · drag an orange handle to move them · Ctrl + click adds or removes one · Esc clears` : `${many.length} items selected · Ctrl + click adds or removes one · line them up or set the gap on the right · Esc clears`;
  else hint = view === '2d' ? 'Click a shed or its panels to edit · Ctrl + click, or Shift + drag a box, selects several · drag empty space to pan · scroll to zoom' : 'Drag to rotate · right-drag to pan · scroll to zoom';

  // the same guidance in the words of a touch screen, and short enough for a phone
  if (touch) {
    if (corner) hint = `Sides ${fmt(corner[0])} m and ${fmt(corner[1])} m`;
    else if (draw) hint = '';
    else if (tool === 'panels') hint = phone ? '' : 'Tap a panel to remove it. Tap a faded slot to put the panel back.';
    else if (tool === 'area') hint = phone ? '' : 'Tap sheds or panel sets to pick them, or drag a box around them';
    else if (shed && !design.blocks.some((b) => b.shedId === shed.id)) hint = phone ? 'Press “Add panels” to put panels on this roof' : 'Press “Add panel set”, then enter rows and columns';
    else if (shed && ridgeOf(shed)?.length && shed.ridge!.some((r) => r % 1)) hint = 'Drag the orange handle to move it, or a white dot to move the ridge';
    else if (shed || keep) hint = 'Drag the orange handle to move it, or a corner dot to reshape it';
    else if (picked) hint = `Drag the ${block ? 'set' : walk ? 'walkway' : 'item'} to move it`;
    else if (group) hint = groupSheds ? 'Drag an orange handle to move them together' : 'Drag one of them to move them together';
    else if (!design.sheds.length) hint = phone ? 'Press “Shed” to draw the first roof' : 'Press “Draw shed” to draw the first roof';
    else hint = view === '2d' ? 'Tap a shed or its panels to edit them' : 'One finger turns, two move and zoom';
  } else if (corner) hint = `Sides ${fmt(corner[0])} m and ${fmt(corner[1])} m`;

  const saveState = status === 'conflict' ? 'Not saved: changed in another window' : status === 'saved' ? '✓ Saved' : status === 'saving' ? 'Saving…' : status === 'unsaved' ? 'Unsaved changes…' : <span title={saveErr}>Could not save. <button className="linkish" onClick={() => save(false)}>Retry</button></span>;
  const drawBar = draw && touch ? <DrawBar kind={draw} rect={drawRect} info={drawInfo} onCancel={stopDraw} onUndo={() => scene.current?.engine()?.undoDrawPoint()} onFinish={() => scene.current?.engine()?.finishDraw()}
    onAdd={() => { if (scene.current?.engine()?.addCorner()) navigator.vibrate?.(12); else setNotice(draw === 'ridge' ? 'Move the map to the opposite side of the roof first.' : 'Move the map a little first: this corner is already set.'); }} /> : null;
  const show3d = (v: '2d' | '3d') => { setView(v); if (v === '3d' && tool === 'area') setTool('select'); };
  const typeShed = () => { stopDraw(); setShedMenu(false); setSel(null); setMulti([]); setTool('select'); setShedForm({ l: 40, w: 20, rot: 0, h: 6 }); setSheet('half'); };
  const singles = () => { stopDraw(); setTool('panels'); setSel(null); setMulti([]); setSheet('closed'); };
  const closeSheet = (s: SheetState) => { setSheet(s); if (s === 'closed') setShedForm(null); };

  // phone: the bar above the tools, with what is selected and the things done to it most
  const counted = (ids: string[]) => { const l = design.blocks.filter((b) => ids.includes(b.id)).map((b) => { const m = findModule(mods, b.moduleId), n = blockSlots(b, m, design).active.length; return { n, kw: (n * m.watt) / 1000 }; }); return { n: l.reduce((a, x) => a + x.n, 0), kw: l.reduce((a, x) => a + x.kw, 0) }; };
  const pickBar = () => {
    const more: PickAction = { icon: ICON.settings, label: 'Settings', onClick: () => setSheet('half') };
    const move: PickAction = { icon: ICON.move, label: 'Move', on: pad, onClick: () => setPad((v) => !v) };
    const copy: PickAction = { icon: ICON.copy, label: 'Copy', onClick: duplicate };
    const bin: PickAction = { icon: ICON.bin, label: 'Delete', danger: true, onClick: () => setConfirmDel(true) };
    const clear = () => { setSel(null); setMulti([]); setSheet('closed'); };
    if (group) return <PickBar title={`${many.length} ${groupSheds ? 'sheds' : 'items'} selected`} note={`First: ${many[0].name}`} onClear={clear} actions={[{ icon: ICON.align, label: 'Line up', main: true, onClick: () => setSheet('half') }, move, ...(groupSheds ? [copy] : []), bin]} />;
    if (block) {
      const c = counted([block.id]);
      return (
        <PickBar title={block.name} note={`${c.n} panel${c.n === 1 ? '' : 's'} · ${fmt(c.kw)} kWp`} onClear={clear} actions={[move, copy, bin, more]}>
          <div className="m-steps">
            <Stepper key={`r${block.id}`} label="Rows" value={block.rows} min={1} max={200} onCommit={(v) => patchBlock(block.id, { rows: v })} />
            <Stepper key={`c${block.id}`} label="Columns" value={block.cols} min={1} max={400} onCommit={(v) => patchBlock(block.id, { cols: v })} />
          </div>
        </PickBar>
      );
    }
    if (shed) {
      const c = counted(design.blocks.filter((b) => b.shedId === shed.id).map((b) => b.id));
      return <PickBar title={shed.name} note={`${fmt(polyArea(shed.points), 0)} m² · ${c.n ? `${c.n} panel${c.n === 1 ? '' : 's'}` : 'no panels yet'}`} onClear={clear} actions={[{ icon: ICON.panels, label: 'Add panels', main: true, onClick: () => addPanels(shed.id) }, move, copy, bin, more]} />;
    }
    if (keep) return <PickBar title={keep.name} note={`${fmt(polyArea(keep.points), 0)} m² without panels`} onClear={clear} actions={[move, bin, more]} />;
    const o = (obst || walk)!, list = obst ? 'obstructions' : 'walkways';
    return <PickBar title={o.name} note={`${fmt(o.w)} × ${fmt(o.l)} m`} onClear={clear} actions={[move, { icon: ICON.turn, label: 'Turn 90°', onClick: () => patchObj(list, o.id, { rotation: (o.rotation + 90) % 360 }) }, copy, bin, more]} />;
  };
  const sideTitle = shedForm && !draw ? 'New shed by dimensions' : group ? `${many.length} ${groupSheds ? 'sheds' : 'items'} selected` : shed ? 'Shed settings' : keep ? 'No-panel area' : block ? 'Panel set settings' : walk ? 'Walkway settings' : obst ? 'Obstruction settings' : 'Design summary';

  return (
    <div className={`ed${phone ? ' phone' : ''}${phone && sheet !== 'closed' ? ' open' : ''}`}>
      {phone ? (
        <PhoneTop title={project.name} sub={design.name} status={status === 'saved' ? <>Saved · {design.name}</> : status === 'error' ? 'Not saved' : saveState} onBack={() => go(`/designs/${id}`)}
          onUndo={past.current.length ? undo : undefined} onRedo={future.current.length ? redo : undefined} view={view} onView={show3d}
          more={[
            { icon: ICON.cube, label: '3D view', note: 'Sun, shadows and shading maps', onClick: () => go(`/designs/${id}/view`) },
            ...(project.type === 'residential' && totals.modules ? [{ icon: ICON.ar, label: 'See it on the roof (AR)', note: 'The panels in true size, through the camera', onClick: () => go(`/designs/${id}/ar`) }] : []),
            { icon: ICON.report, label: 'Report (PDF)', onClick: () => go(`/designs/${id}/report`) },
            { icon: ICON.report, label: 'Single line diagram (PDF)', note: 'Strings, inverters, breakers and cables', onClick: () => go(`/designs/${id}/sld`) },
          ]} />
      ) : <div className="ed-top">
        <button className="ebtn" onClick={() => go(`/designs/${id}`)}>← Design summary</button>
        <span className="sep" />
        {settings?.company.logo && <img className="top-logo" src={settings.company.logo} alt={settings.company.name} />}
        <span className="name">{project.name}</span><span style={{ color: 'var(--ed-muted)' }}>/ {design.name}</span>
        <span className="sep" />
        <button className="ebtn" onClick={undo} disabled={!past.current.length} title="Undo (Ctrl+Z)">↶ Undo</button>
        <button className="ebtn" onClick={redo} disabled={!future.current.length} title="Redo (Ctrl+Y)">↷ Redo</button>
        <span className="small" style={{ color: status === 'error' || status === 'conflict' ? '#ff9a9a' : 'var(--ed-muted)' }}>
          {saveState}
        </span>
        <span className="grow" />
        <div className="eseg" style={{ width: 150 }}>
          <button className={view === '2d' ? 'on' : ''} onClick={() => show3d('2d')}>2D plan</button>
          <button className={view === '3d' ? 'on' : ''} onClick={() => show3d('3d')}>3D</button>
        </div>
        <button className="ebtn" onClick={() => go(`/designs/${id}/view`)}>3D view ↗</button>
        <button className="ebtn" title="Single line diagram as a PDF" onClick={() => go(`/designs/${id}/sld`)}>SLD ↗</button>
        <button className="ebtn primary" onClick={() => go(`/designs/${id}/report`)}>Report ↗</button>
      </div>}

      {!phone && <div className="ed-tools">
        <div className="tools-label">1 · Roof</div>
        <button className={`tool ${draw === 'shed' || shedMenu ? 'on' : ''}`} onClick={() => { if (draw === 'shed') stopDraw(); else { setObMenu(false); setShedMenu((v) => !v); } }} title="Add a shed roof: as a rectangle, corner by corner, or from its dimensions"><I d="M3 11l9-6 9 6M5 10v9h14v-9M9 19v-5h6v5" />Draw shed</button>
        {shedMenu && (
          <div className="tool-sub">
            <button onClick={() => startDraw('shed', true)} title="Three clicks: two corners along one edge, then the far side">Rectangle</button>
            <button onClick={() => startDraw('shed')} title="Click every corner of the roof, for any shape">Corner by corner</button>
            <button onClick={typeShed} title="Type the length and width in metres">By dimensions</button>
          </div>
        )}
        <button className={`tool ${draw === 'keepout' ? 'on' : ''}`} onClick={() => (draw === 'keepout' ? stopDraw() : startDraw('keepout'))} title="Mark skylights, vents or any area that must stay free"><I d="M5 5h14v14H5zM5 5l14 14M19 5L5 19" />No-panel area</button>
        <div className="tools-label">2 · Panels</div>
        <button className="tool" onClick={() => { stopDraw(); addPanels(); }} title="Add a set of panels with your own rows and columns"><I d="M3 5h18v14H3zM3 12h18M9 5v14M15 5v14" />Add panel set</button>
        <button className={`tool ${tool === 'panels' && !draw ? 'on' : ''}`} onClick={() => { stopDraw(); setTool('panels'); setSel(null); }} disabled={!design.blocks.length} title="Add or remove single panels by clicking"><I d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM15 16.5h4M17 14.5v4" />Add / remove panels</button>
        <div className="tools-label">3 · Extras</div>
        <button className={`tool ${obMenu ? 'on' : ''}`} onClick={() => { stopDraw(); setShedMenu(false); if (project.type === 'commercial') setObMenu((v) => !v); else addObstruction(); }}><I d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8" />Add obstruction</button>
        {obMenu && (
          <div className="tool-sub">
            <button onClick={() => addObstruction('skylight')} title="A clear roof sheet that lets daylight in. Panels cannot be placed on it.">Skylight</button>
            <button onClick={() => addObstruction('fan')} title="A roof exhaust fan (turbo ventilator). Its shadow is included in the generation.">Exhaust fan</button>
            <button onClick={() => addObstruction('custom')} title="A box with your own width, length and height">Custom</button>
          </div>
        )}
        <button className="tool" onClick={() => { stopDraw(); setObMenu(false); addWalkway(); }}><I d="M4 20L9 4M20 20L15 4M12 6v2M12 11v2M12 16v2" />Add walkway</button>
        <div className="tools-label">View</div>
        <button className={`tool ${tool === 'select' && !draw ? 'on' : ''}`} onClick={() => { stopDraw(); setTool('select'); }}><I d="M5 3l14 7-6 2-2 6z" />Select</button>
        <button className={`tool ${tool === 'area' && !draw ? 'on' : ''}`} onClick={areaTool} disabled={!design.sheds.length && !design.blocks.length} title="Drag a box around sheds or panel sets, or click them one by one. Shift + drag does the same at any time."><I d="M4 8V5a1 1 0 0 1 1-1h3M11 4h2M16 4h3a1 1 0 0 1 1 1v3M4 11v2M4 16v3a1 1 0 0 0 1 1h3M11 11l9 4-4 1.5L14.5 20z" />Select several</button>
        <button className="tool" onClick={() => scene.current?.engine()?.fit()}><I d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />Fit to layout</button>
      </div>}

      <div className="ed-canvas" key="canvas">
        <SceneView ref={scene} lat={project.lat} lng={project.lng} plain={project.noMap} interactive picture={project.imagery}
          onPicture={(c) => { setProject((p) => (p ? { ...p, imagery: c } : p)); api(`/api/projects/${project.id}`, 'PATCH', { imagery: c }).catch(() => {}); }} design={design} mods={mods} results={res}
          view={view} tool={tool} selected={sel} also={group ? multi : NO_PICKS} sun={sun} events={events} draw={draw} drawRect={drawRect} aim={touch} />
        {notice && <div className="hint note-ok" role="status">{notice}</div>}
        {draw && touch && <Crosshair />}
        {phone && <button className="m-float" onClick={() => scene.current?.engine()?.fit()} aria-label="Show the whole layout"><I d={ICON.fit} /></button>}
        {phone && pad && (picked || group) && <MovePad onMove={nudge} onClose={() => setPad(false)} />}
        {draw && touch && !phone && drawBar}
        {phone && status === 'error' && <div className="m-warn" role="alert"><span>Your changes are not saved yet. {saveErr}</span><button className="ebtn" onClick={() => save(false)}>Try again</button></div>}
        {status === 'conflict' && (
          <div className="clash" role="alert">
            <b>This design was changed in another window or by another person.</b>
            <span>Your latest changes here are not saved. Choose which version to keep.</span>
            <div className="row" style={{ gap: 6 }}>
              <button className="ebtn primary" onClick={() => { dirty.current = false; window.location.reload(); }}>Load the other version</button>
              <button className="ebtn" onClick={() => { force409.current = true; save(false); }}>Keep mine and replace it</button>
            </div>
          </div>
        )}
        {hint && <div className="hint">{hint}</div>}
      </div>

      <Side phone={phone} title={sideTitle} state={sheet} onState={closeSheet} key="side">
        {shedForm && !draw && (
          <>
            <h3>New shed by dimensions</h3>
            <div className="ed-sec" style={{ marginBottom: 18 }}><div className="t">Shed size</div>
              <div className="ef"><label>Length</label><Num value={shedForm.l} min={1} max={1000} step={0.5} unit="m" onCommit={(v) => setShedForm((s) => s && { ...s, l: v })} /></div>
              <div className="ef"><label>Width</label><Num value={shedForm.w} min={1} max={1000} step={0.5} unit="m" onCommit={(v) => setShedForm((s) => s && { ...s, w: v })} /></div>
              <div className="ef"><label>Rotation<small>clockwise, 0° = length runs east–west</small></label><Num value={shedForm.rot} min={0} max={359} step={1} unit="°" onCommit={(v) => setShedForm((s) => s && { ...s, rot: v })} /></div>
              <div className="ef"><label>Roof height<small>at the lowest edge</small></label><Num value={shedForm.h} min={0} max={80} step={0.5} unit="m" onCommit={(v) => setShedForm((s) => s && { ...s, h: v })} /></div>
              <button className="ebtn primary block" style={{ marginTop: 8 }} onClick={addShedBySize}>Add this shed</button>
              <button className="ebtn block" style={{ marginTop: 6 }} onClick={() => setShedForm(null)}>Cancel</button>
              <div style={{ color: 'var(--ed-muted)', fontSize: 12, marginTop: 8 }}>The shed is placed in the middle of the view, or beside the other sheds when that place is taken. Tilt and edge margin are set after it is added.</div>
            </div>
          </>
        )}
        {shed && <ShedPanel key={shed.id} s={shed} onSize={(l, w) => reshape({ ...latest.current!, sheds: latest.current!.sheds.map((q) => (q.id === shed.id ? { ...q, points: resizeRect(q, l, w) } : q)) }, [shed.id])} onTurn={(deg) => reshape(rotateShed(latest.current!, shed.id, deg), [shed.id])} onMoveBy={(dx, dz) => moveAll([{ kind: 'shed', id: shed.id }], dx, dz)} onCopy={(n, g, dir) => cloneSheds([shed.id], n, g, dir)} design={design} mods={mods} patch={(p) => patchShed(shed.id, p)} onDelete={() => setConfirmDel(true)}
          onPanels={() => addPanels(shed.id)} onPick={(bid) => setSel({ kind: 'block', id: bid })} onClear={() => clearPanels(shed.id)} onKeepout={() => startDraw('keepout')} onRidge={(how) => setRidge([shed.id], how)} onDrawRidge={() => startDraw('ridge')} />}
        {keep && <KeepoutPanel key={keep.id} k={keep} patch={(p) => patchKeepout(keep.id, p)} onDelete={() => setConfirmDel(true)} />}
        {block && <BlockPanel key={block.id} homes={project.type === 'residential'} b={block} now={() => latest.current?.blocks.find((q) => q.id === block.id) || block} design={design} mods={mods} patch={(p) => patchBlock(block.id, p)} onDuplicate={duplicate} onDelete={() => setConfirmDel(true)}
          onPanelsTool={singles} onMirror={() => mirror(block.id)} onShed={() => block.shedId && setSel({ kind: 'shed', id: block.shedId })} />}
        {(obst || walk) && <BoxPanel key={(obst || walk)!.id} o={(obst || walk)!} walkway={!!walk} roof={shedUnder(design, (obst || walk)!.x, (obst || walk)!.z)?.name || ''} patch={(p) => patchObj(obst ? 'obstructions' : 'walkways', (obst || walk)!.id, p)} onDuplicate={duplicate} onDelete={() => setConfirmDel(true)} />}
        {groupSheds && <ShedsPanel sheds={many.map((m) => design.sheds.find((q) => q.id === m.p.id)!)} design={design} mods={mods} gap={shedGap} onGap={setShedGap} onArrange={doArrange}
          patch={(p) => patchSheds(many.map((m) => m.p.id), p)} onRidge={(how) => setRidge(many.map((m) => m.p.id), how)} onMatch={() => reshape(matchDirection(latest.current!, many.map((m) => m.p.id)), many.map((m) => m.p.id), `Turned to the direction of “${many[0].name}”.`)}
          onFirst={(sid) => setMulti((l) => [...l.filter((p) => p.id === sid), ...l.filter((p) => p.id !== sid)])} onDrop={(sid) => pickMany(multi.filter((p) => p.id !== sid))}
          onCopy={() => cloneSheds(many.map((m) => m.p.id))} onClear={() => setMulti([])} onDelete={() => setConfirmDel(true)} />}
        {group && !groupSheds && (
          <>
            <h3>{many.length} items selected</h3>
            <div className="ed-sec"><div className="t">Selected</div>
              {many.map((m, i) => <div className="kv" key={m.p.kind + m.p.id}><span>{m.name}</span><b style={{ fontWeight: 400 }}>{i === 0 ? 'stays in place' : m.p.kind === 'block' ? 'panel set' : m.p.kind}</b></div>)}
              <div style={{ color: 'var(--ed-muted)', fontSize: 12 }}>{touch ? `Press “${phone ? 'Select' : 'Select several'}” to add or take out items.` : 'Ctrl + click an item on the map to add or remove it.'} Everything lines up with the first one in this list.</div>
            </div>
            <div className="ed-sec"><div className="t">Line up edges</div>
              <div className="eseg" style={{ marginBottom: 7 }}>
                <button onClick={() => doArrange('top')}>Top</button>
                <button onClick={() => doArrange('middle')}>Middle</button>
                <button onClick={() => doArrange('bottom')}>Bottom</button>
              </div>
              <div className="eseg" style={{ marginBottom: 7 }}>
                <button onClick={() => doArrange('left')}>Left</button>
                <button onClick={() => doArrange('centre')}>Centre</button>
                <button onClick={() => doArrange('right')}>Right</button>
              </div>
              <div style={{ color: 'var(--ed-muted)', fontSize: 12 }}>Top is the back (upper) edge of the first item, bottom is its front (lower) edge.</div>
            </div>
            <div className="ed-sec"><div className="t">Keep next to each other</div>
              <div className="ef"><label>Gap between them<small>0 = touching</small></label><Num value={gap} min={0} max={100} step={0.05} unit="m" onCommit={(v) => setGap(v)} /></div>
              <button className="ebtn primary block" onClick={() => doArrange('row')}>Place side by side with this gap</button>
              <button className="ebtn block" style={{ marginTop: 6 }} onClick={() => doArrange('column')}>Place one behind the other with this gap</button>
              {many.length > 2 && <div className="eseg" style={{ marginTop: 6 }}><button onClick={() => doArrange('evenRow')}>Equal gaps across</button><button onClick={() => doArrange('evenColumn')}>Equal gaps down</button></div>}
              <div style={{ color: 'var(--ed-muted)', fontSize: 12, marginTop: 6 }}>The first item selected stays where it is; the others line up on either side of it in their current order. Nothing is moved if an item would leave its shed or land on another item.</div>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button className="ebtn grow" style={{ justifyContent: 'center' }} onClick={() => setMulti([])}>Clear selection</button>
              <button className="ebtn danger grow" style={{ justifyContent: 'center' }} onClick={() => setConfirmDel(true)}>🗑 Delete all</button>
            </div>
          </>
        )}
        {!picked && !group && (
          <>
            <h3>Design summary</h3>
            <div className="kv"><span>Shed area</span><b>{design.sheds.length ? `${fmt(totals.shedArea)} m²` : '-'}</b></div>
            <div className="kv"><span>DC size</span><b>{fmt(totals.kwp)} kWp</b></div>
            <div className="kv"><span>Modules</span><b>{totals.modules}</b></div>
            <div className="kv"><span>AC size</span><b>{fmt(totals.acKw)} kW</b></div>
            <div className="kv"><span>DC:AC ratio</span><b>{totals.acKw ? fmt(totals.ratio) : '-'}</b></div>
            <div className="kv"><span>Walkways</span><b>{fmt(totals.walkwayLength)} m</b></div>
            {design.sheds.length === 0 && <button className="ebtn primary block" style={{ marginTop: 8 }} onClick={() => startDraw('shed', true)}>Draw the shed as a rectangle</button>}
            {design.sheds.length > 0 && (
              <div className="ed-sec"><div className="t">Sheds ({design.sheds.length})</div>
                {design.sheds.length > 1 && <button className="ebtn block" style={{ marginBottom: 8 }} title="Ctrl + A" onClick={selectAllSheds}>Select all sheds</button>}
                {design.sheds.map((s) => {
                  const n = design.blocks.filter((x) => x.shedId === s.id).reduce((t, b) => t + blockSlots(b, findModule(mods, b.moduleId), design).active.length, 0);
                  return <button key={s.id} className="ebtn block" style={{ justifyContent: 'space-between', marginBottom: 6 }} title="Ctrl + click selects several" onClick={(e) => { const p: Pick = { kind: 'shed', id: s.id }; if (e.ctrlKey || e.metaKey || e.shiftKey) events.onSelect(p, true); else setSel(p); }}><span>{s.name}</span><span style={{ color: 'var(--ed-muted)' }}>{fmt(polyArea(s.points), 0)} m² · {n} panels</span></button>;
                })}
              </div>
            )}
            {totals.kwp > 0 && totals.acKw > 0 && (totals.ratio > 1.5 || totals.ratio < 0.9) && <div className="ewarn">DC:AC ratio is {fmt(totals.ratio)}. Most plants sit between 1.0 and 1.4. Check the inverter size or quantity.</div>}

            <div className="ed-sec"><div className="t">Inverter</div>
              <div className="ef wide"><input className="einput" value={design.inverter.name} placeholder="Inverter make / model" onChange={(e) => apply({ ...design, inverter: { ...design.inverter, name: e.target.value } }, true, 'inverter')} onKeyDown={(e) => e.stopPropagation()} /></div>
              <div className="ef"><label>Size of one inverter</label><Num value={design.inverter.kw} min={0.5} max={5000} step={5} unit="kW" onCommit={(v) => apply({ ...design, inverter: { ...design.inverter, kw: v } })} /></div>
              <div className="ef"><label>Quantity</label><Num value={design.inverter.qty} min={0} max={500} int onCommit={(v) => apply({ ...design, inverter: { ...design.inverter, qty: v } })} /></div>
              <button className="ebtn block" disabled={!totals.kwp} onClick={() => apply({ ...design, inverter: { ...design.inverter, qty: Math.max(1, Math.round(totals.kwp / 1.25 / design.inverter.kw)) } })}>Suggest quantity for DC:AC ≈ 1.25</button>
            </div>

            <div className="ed-sec"><div className="t">Defaults for new panels</div>
              <div className="ef wide"><select className="eselect" value={design.defaultModuleId} onChange={(e) => apply({ ...design, defaultModuleId: e.target.value })}>{mods.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.length} × {m.width} m)</option>)}</select></div>
              <div className="ef wide"><label>{STRUCTURE_BRAND} for new panel sets</label><select className="eselect" value={design.defaultStructure || usualStructure(project.type)} onChange={(e) => apply({ ...design, defaultStructure: e.target.value as StructureId })}><StructureOptions homes={project.type === 'residential' || !!findStructure(design.defaultStructure).home} /></select></div>
              <div style={{ color: 'var(--ed-muted)', fontSize: 12 }}>Each panel set can use a different structure. Select a panel set to change it.</div>
            </div>

            <div className="ed-sec"><div className="t">Generation</div>
              {res ? (
                <>
                  <div className="kv"><span>Annual generation</span><b>{fmt(res.annualAc / 1000)} MWh</b></div>
                  <div className="kv"><span>Specific generation</span><b>{fmt0(res.specific)} kWh/kWp/yr</b></div>
                  <div className="kv"><span>Performance ratio</span><b>{fmt(res.pr)} %</b></div>
                  <div className="kv"><span>Shadow-free time</span><b>{fmt(res.shadeFreePct)} %</b></div>
                  {stale && <div className="ewarn">The layout, a module or a loss value changed after this calculation. Calculate again to update.</div>}
                </>
              ) : <div style={{ color: 'var(--ed-muted)', fontSize: 13, marginBottom: 8 }}>Not calculated yet.</div>}
              {calcError && <div className="eerr">{calcError}</div>}
              <button className="ebtn primary block" style={{ marginTop: 10 }} disabled={calcBusy || totals.modules === 0} onClick={() => calculate(() => save(true))}>{calcBusy ? 'Calculating…' : 'Calculate generation'}</button>
            </div>
          </>
        )}

        <div className="ed-sec"><div className="t">Sun &amp; shadows</div>
          <label className="switch">Show shadows<input type="checkbox" checked={sunOn} onChange={(e) => setSunOn(e.target.checked)} /></label>
          {sunOn && (
            <>
              <div className="kv"><span>Date</span><b>21 {SHORT_MONTHS[month]}</b></div>
              <input className="slider" type="range" min={0} max={11} value={month} onChange={(e) => setMonth(+e.target.value)} />
              <div className="kv"><span>Time</span><b>{clockLabel(hour)}</b></div>
              <input className="slider" type="range" min={5} max={19} step={0.25} value={hour} onChange={(e) => setHour(+e.target.value)} />
              {sun && sun[1] <= 0.02 && <div className="ewarn">The sun is below the horizon at this time.</div>}
            </>
          )}
        </div>
      </Side>

      {phone && (
        <div className="m-foot" key="foot">
          {draw ? drawBar
            : tool === 'panels' ? <ModeBar text="Tap a panel to remove it. Tap a faded slot to put it back." onDone={() => setTool('select')} />
            : tool === 'area' ? <ModeBar text={group ? `${many.length} selected. Tap more, or press Done` : picked ? `“${picked.name}” selected. Tap the next one` : 'Tap sheds or panel sets to pick them, or drag a box around them'} onDone={() => setTool('select')} />
            : <>
              {(picked || group) && pickBar()}
              <Dock items={[
                { key: 'shed', icon: ICON.shed, label: 'Shed', menu: [
                  { icon: ICON.rect, label: 'Rectangle', note: 'Two corners along one edge, then the far side', onClick: () => startDraw('shed', true) },
                  { icon: ICON.corners, label: 'Corner by corner', note: 'For a roof of any shape', onClick: () => startDraw('shed') },
                  { icon: ICON.size, label: 'By dimensions', note: 'Type the length and width', onClick: typeShed },
                  { icon: ICON.none, label: 'No-panel area', note: 'Mark a part that must stay free', onClick: () => startDraw('keepout') },
                ] },
                { key: 'panels', icon: ICON.panels, label: 'Panels', menu: [
                  { icon: ICON.panels, label: 'Add panel set', note: 'Rows and columns on a shed', onClick: () => addPanels() },
                  { icon: ICON.single, label: 'Add / remove single panels', note: 'Tap the panels one by one', disabled: !design.blocks.length, onClick: singles },
                ] },
                { key: 'extras', icon: ICON.extras, label: 'Extras', menu: [
                  ...(project.type === 'commercial' ? [
                    { icon: ICON.skylight, label: 'Skylight', note: 'A clear roof sheet', onClick: () => addObstruction('skylight') },
                    { icon: ICON.fan, label: 'Exhaust fan', note: 'A turbo ventilator', onClick: () => addObstruction('fan') },
                  ] : []),
                  { icon: ICON.box, label: 'Obstruction', note: 'A tank, parapet or room of any size', onClick: () => addObstruction('custom') },
                  { icon: ICON.walkway, label: 'Walkway', onClick: addWalkway },
                ] },
                { key: 'several', icon: ICON.several, label: 'Select', disabled: !design.sheds.length && !design.blocks.length, onClick: areaTool },
                { key: 'summary', icon: ICON.summary, label: 'Summary', onClick: () => { setSel(null); setMulti([]); setSheet('half'); } },
              ]} />
            </>}
        </div>
      )}
      {legAsk && design.sheds.some((q) => q.id === legAsk) && (() => {
        const shed = design.sheds.find((q) => q.id === legAsk)!, last = [...design.blocks].reverse().find((q) => q.legFront && q.legBack);
        return <LegAsk start={last ? { front: last.legFront!, back: last.legBack! } : LEGS} onNo={() => setLegAsk('')} onAdd={(l) => addPanels(shed.id, l)}
          plan={(l) => { const b = makeSet(design, shed, l); return { ...legPlan(b, findModule(mods, b.moduleId)), size: `${b.rows * b.cols} panel${b.rows * b.cols > 1 ? 's' : ''} in ${b.rows} row${b.rows > 1 ? 's' : ''}` }; }} />;
      })()}
      {confirmDel && ((sel && picked) || group) && <Confirm title={group ? `Delete ${many.length} ${groupSheds ? 'sheds' : 'items'}?` : 'Delete this item?'}
        text={`${group ? many.slice(0, 6).map((m) => `“${m.name}”`).join(', ') + (many.length > 6 ? ` and ${many.length - 6} more` : '') : `“${picked!.name}”`} will be removed from the design${shed || groupSheds ? ', together with the panels, obstructions and walkways on the roof' : ''}. You can bring ${group ? 'them' : 'it'} back with Undo.`}
        action="Delete" onYes={removeSelected} onNo={() => setConfirmDel(false)} />}
    </div>
  );
}

// The settings: a column at the side, or on a phone a panel that is pulled up from the bottom.
function Side({ phone, title, state, onState, children }: { phone: boolean; title: string; state: SheetState; onState: (s: SheetState) => void; children: ReactNode }) {
  return phone ? <Sheet className="ed-side" title={title} state={state} onState={onState}>{children}</Sheet> : <div className="ed-side">{children}</div>;
}

function Head({ name, onName, onDuplicate, onDelete }: { name: string; onName: (s: string) => void; onDuplicate?: () => void; onDelete: () => void }) {
  return (
    <>
      <div className="ef wide"><input className="einput" style={{ fontWeight: 650, fontSize: 15 }} value={name} onChange={(e) => onName(e.target.value)} onKeyDown={(e) => e.stopPropagation()} /></div>
      <div className="row" style={{ gap: 6 }}>
        {onDuplicate && <button className="ebtn grow" style={{ justifyContent: 'center' }} onClick={onDuplicate} title="Ctrl+D">⧉ Duplicate</button>}
        <button className="ebtn danger grow" style={{ justifyContent: 'center' }} onClick={onDelete}>🗑 Delete</button>
      </div>
    </>
  );
}

const COPY_DIRS: [CopyDir, string][] = [['right', '→ Right'], ['left', '← Left'], ['down', '↓ Below'], ['up', '↑ Above']];

// The side panel while several sheds are selected.
function ShedsPanel({ sheds, design, mods, gap, onGap, onArrange, patch, onRidge, onMatch, onFirst, onDrop, onCopy, onClear, onDelete }: { sheds: Shed[]; design: Design; mods: ModuleSpec[]; gap: number; onGap: (v: number) => void; onArrange: (op: ArrangeOp) => void; patch: (p: Partial<Shed>) => void; onRidge: (how: RidgeHow) => void; onMatch: () => void; onFirst: (id: string) => void; onDrop: (id: string) => void; onCopy: () => void; onClear: () => void; onDelete: () => void }) {
  const ids = new Set(sheds.map((s) => s.id)), t = designTotals({ ...design, blocks: design.blocks.filter((b) => b.shedId && ids.has(b.shedId)) }, mods);
  const alike = (f: (s: Shed) => number) => sheds.every((s) => f(s) === f(sheds[0]));
  const field = (label: string, note: string, f: (s: Shed) => number, max: number, step: number, unit: string, to: (v: number) => Partial<Shed>) => (
    <div className="ef"><label>{label}<small>{alike(f) ? note : 'different now · a new value sets all'}</small></label><Num value={f(sheds[0])} min={0} max={max} step={step} unit={unit} onCommit={(v) => patch(to(v))} /></div>
  );
  const muted = { color: 'var(--ed-muted)', fontSize: 12 };
  return (
    <>
      <h3>{sheds.length} sheds selected</h3>
      <div className="kv"><span>Roof area</span><b>{fmt(sheds.reduce((a, s) => a + polyArea(s.points), 0))} m²</b></div>
      <div className="kv"><span>Panels on them</span><b>{t.modules} · {fmt(t.kwp)} kWp</b></div>
      <div className="ed-sec"><div className="t">Selected</div>
        <div className="picklist">
          {sheds.map((s, i) => (
            <div key={s.id}><span>{s.name}</span>
              {i === 0 ? <em>stays in place</em> : <button onClick={() => onFirst(s.id)} title="Line the others up with this one">Use as reference</button>}
              <button onClick={() => onDrop(s.id)} aria-label={`Take ${s.name} out of the selection`} title="Take out of the selection">✕</button>
            </div>
          ))}
        </div>
        <div style={muted}>Everything lines up with the first shed. Panels, obstructions and walkways move with their shed.</div>
      </div>
      <div className="ed-sec"><div className="t">Line up</div>
        <div className="eseg" style={{ marginBottom: 7 }}>
          <button onClick={() => onArrange('top')}>Top</button><button onClick={() => onArrange('middle')}>Middle</button><button onClick={() => onArrange('bottom')}>Bottom</button>
        </div>
        <div className="eseg" style={{ marginBottom: 7 }}>
          <button onClick={() => onArrange('left')}>Left</button><button onClick={() => onArrange('centre')}>Centre</button><button onClick={() => onArrange('right')}>Right</button>
        </div>
        <button className="ebtn block" onClick={onMatch}>Turn to match the first shed</button>
      </div>
      <div className="ed-sec"><div className="t">Spacing</div>
        <div className="ef"><label>Gap between sheds<small>0 = walls touching</small></label><Num value={gap} min={0} max={500} step={0.5} unit="m" onCommit={onGap} /></div>
        <button className="ebtn primary block" onClick={() => onArrange('row')}>Place side by side</button>
        <button className="ebtn block" style={{ marginTop: 6 }} onClick={() => onArrange('column')}>Place one behind the other</button>
        {sheds.length > 2 && <div className="eseg" style={{ marginTop: 6 }}><button onClick={() => onArrange('evenRow')}>Equal gaps across</button><button onClick={() => onArrange('evenColumn')}>Equal gaps down</button></div>}
        <div style={{ ...muted, marginTop: 6 }}>Side by side also lines up the top edges. Equal gaps keep the two outermost sheds where they are.</div>
      </div>
      <div className="ed-sec"><div className="t">Same for all selected</div>
        {field('Roof height', 'at the lowest edge', (s) => s.height, 80, 0.5, 'm', (v) => ({ height: v }))}
        <RoofShape two={sheds.every((s) => ridgeOf(s)) ? true : sheds.some((s) => ridgeOf(s)) ? null : false} onRidge={onRidge} />
        {field('Roof tilt', '0 = flat roof', (s) => s.tilt || 0, 60, 0.5, '°', (v) => ({ tilt: v }))}
        {sheds.some((s) => (s.tilt || 0) > 0 && !ridgeOf(s)) && field('Slopes down towards', '180° = south', (s) => s.slopeAz ?? 180, 360, 0.5, '°', (v) => ({ slopeAz: v % 360 }))}
        {field('Edge margin', 'kept free along every edge', (s) => s.setback, 10, 0.05, 'm', (v) => ({ setback: v }))}
      </div>
      <button className="ebtn block" onClick={onCopy} title="Ctrl + D">⧉ Duplicate these sheds</button>
      <div className="row" style={{ gap: 6, marginTop: 6 }}>
        <button className="ebtn grow" style={{ justifyContent: 'center' }} onClick={onClear}>Clear selection</button>
        <button className="ebtn danger grow" style={{ justifyContent: 'center' }} onClick={onDelete}>🗑 Delete all</button>
      </div>
    </>
  );
}

// One slope or two. Two slopes: a ridge line, with both sides falling away from it.
function RoofShape({ two, onRidge }: { two: boolean | null; onRidge: (how: RidgeHow) => void }) {
  return (
    <div className="ef wide"><label>Roof shape</label>
      <div className="eseg">
        <button className={two === false ? 'on' : ''} onClick={() => { if (two !== false) onRidge('none'); }}>Flat or one slope</button>
        <button className={two ? 'on' : ''} onClick={() => { if (!two) onRidge('auto'); }} title="A ridge line in the middle; both sides slope down from it">Two slopes</button>
      </div>
    </div>
  );
}
const WAY = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'], wayOf = (az: number) => WAY[Math.round(az / 45) % 8];

function ShedPanel({ s, design, mods, patch, onDelete, onPanels, onPick, onClear, onKeepout, onRidge, onDrawRidge, onSize, onTurn, onMoveBy, onCopy }: { s: Shed; design: Design; mods: ModuleSpec[]; patch: (p: Partial<Shed>) => void; onDelete: () => void; onPanels: () => void; onPick: (id: string) => void; onClear: () => void; onKeepout: () => void; onRidge: (how: RidgeHow) => void; onDrawRidge: () => void; onSize: (l: number, w: number) => void; onTurn: (deg: number) => void; onMoveBy: (dx: number, dz: number) => void; onCopy: (n: number, gap: number, dir: CopyDir) => void }) {
  const [copies, setCopies] = useState(1), [apart, setApart] = useState(3), [dir, setDir] = useState<CopyDir>('right');
  const size = rectSize(s), [px, pz] = polyCentre(s.points), turned = shedRotation(s), over = overlapsOf(design, s.id);
  const sets = design.blocks.filter((x) => x.shedId === s.id).map((b) => { const m = findModule(mods, b.moduleId); return { b, m, n: blockSlots(b, m, design).active.length }; });
  const total = sets.reduce((t, x) => t + x.n, 0);
  const kwp = sets.reduce((t, x) => t + (x.n * x.m.watt) / 1000, 0);
  const cover = sets.reduce((t, x) => t + x.n * x.m.length * x.m.width, 0) * Math.cos(((s.tilt || 0) * Math.PI) / 180); // seen from above, as the roof area is
  const sides = edgeLengths(s.points);
  const tilt = s.tilt || 0, az = s.slopeAz ?? shedAzimuth(s), ridge = ridgeOf(s), parts = roofParts(s), fromCorners = cornerRidge(s.points), muted = { color: 'var(--ed-muted)', fontSize: 12 };
  return (
    <>
      <Head name={s.name} onName={(name) => patch({ name })} onDuplicate={() => onCopy(1, apart, dir)} onDelete={onDelete} />
      {over.length > 0 && <div className="ewarn">This roof lies partly over {over.map((o) => `“${o.name}”`).join(', ')}. Move one of them, or drag the corner dots, so that areas and panels are not counted twice.</div>}
      <div className="ed-sec"><div className="t">Measured from your outline</div>
        <div className="kv"><span>{tilt > 0 ? 'Roof area on plan' : 'Roof area'}</span><b>{fmt(polyArea(s.points))} m²</b></div>
        {tilt > 0 && <div className="kv"><span>Roof sheet area along the slope</span><b>{fmt(polyArea(s.points) / Math.cos((tilt * Math.PI) / 180))} m²</b></div>}
        <div className="kv"><span>Perimeter</span><b>{fmt(polyPerimeter(s.points))} m</b></div>
        <div className="kv"><span>Corners</span><b>{s.points.length}</b></div>
        <div className="kv"><span>Sides</span><b style={{ fontWeight: 400 }}>{sides.map((l) => fmt(l, 1)).join(' · ')} m</b></div>
      </div>
      <div className="ed-sec"><div className="t">Shed</div>
        <div className="ef"><label>Roof height<small>{tilt > 0 ? 'at the lowest edge' : 'above ground'}</small></label><Num value={s.height} min={0} max={80} step={0.5} unit="m" onCommit={(v) => patch({ height: v })} /></div>
        <RoofShape two={!!ridge} onRidge={onRidge} />
        <div className="ef"><label>Roof tilt<small>{ridge ? 'the same on both sides' : '0 = flat roof'}</small></label><Num value={tilt} min={0} max={60} step={0.5} unit="°" onCommit={(v) => patch({ tilt: v, slopeAz: s.slopeAz ?? shedAzimuth(s) })} /></div>
        {ridge && (
          <>
            <div className="ef wide"><label>Ridge line</label><div className="eseg">
              {fromCorners && <button className={s.ridge!.join() === fromCorners.join() ? 'on' : ''} onClick={() => onRidge('auto')} title="Joins the two corners under the ridge">From corners</button>}
              <button className={s.ridge!.join() === withRidge(s, 'middle').ridge?.join() ? 'on' : ''} onClick={() => onRidge('middle')} title="Through the middle, along the long side">Middle</button>
              <button className={s.ridge!.join() === withRidge(s, 'other').ridge?.join() ? 'on' : ''} onClick={() => onRidge('other')} title="Through the middle, the other way">Turn 90°</button>
            </div></div>
            <button className="ebtn block" style={{ marginBottom: 7 }} onClick={onDrawRidge}>✎ Draw the ridge line</button>
            {parts.map((q, i) => <div className="kv" key={q.slopeAz}><span>Side {i + 1}, to the {wayOf(q.slopeAz!)}</span><b>{fmt(q.slopeAz!, 1)}° · {fmt(polyArea(q.points), 0)} m²</b></div>)}
            <div className="kv"><span>Height of the ridge</span><b>{fmt(shedTopY(s))} m</b></div>
            <div style={muted}>Panels lie on the side their set is on and face away from the ridge. The edge margin is kept free along the ridge too. To move the ridge, drag {s.ridge!.some((r) => r % 1) ? 'a white dot on the map' : 'the corner dots at its ends'}, or draw it again.</div>
          </>
        )}
        {tilt > 0 && !ridge && (
          <>
            <div className="ef"><label>Roof slopes down towards<small>180° = south</small></label><Num value={az} min={0} max={360} step={0.5} unit="°" onCommit={(v) => patch({ slopeAz: v % 360 })} /></div>
            <div className="eseg" style={{ marginBottom: 7 }}>
              {[['N', 0], ['E', 90], ['S', 180], ['W', 270]].map(([l, a]) => <button key={l} className={az === a ? 'on' : ''} onClick={() => patch({ slopeAz: a as number })}>{l}</button>)}
            </div>
            <div className="eseg" style={{ marginBottom: 7 }}>
              <button onClick={() => patch({ slopeAz: shedAzimuth(s) })}>Across long side</button>
              <button onClick={() => patch({ slopeAz: (az + 90) % 360 })}>Turn 90°</button>
              <button onClick={() => patch({ slopeAz: (az + 180) % 360 })}>Flip</button>
            </div>
            <div className="kv"><span>Highest edge of the roof</span><b>{fmt(shedTopY(s))} m</b></div>
            <div style={{ color: 'var(--ed-muted)', fontSize: 12 }}>Panels on this shed lie on the roof: they take this tilt and direction. For a roof with a ridge in the middle, press “Two slopes”.</div>
          </>
        )}
        <div className="ef"><label>Edge margin<small>kept free along every edge</small></label><Num value={s.setback} min={0} max={10} step={0.05} unit="m" onCommit={(v) => patch({ setback: v })} /></div>
      </div>
      <div className="ed-sec"><div className="t">Size and position</div>
        {size ? <>
          <div className="ef"><label>Length<small>first side</small></label><Num value={size.length} min={1} max={1000} step={0.5} unit="m" onCommit={(v) => onSize(v, size.width)} /></div>
          <div className="ef"><label>Width</label><Num value={size.width} min={1} max={1000} step={0.5} unit="m" onCommit={(v) => onSize(size.length, v)} /></div>
        </> : <div style={{ color: 'var(--ed-muted)', fontSize: 12, marginBottom: 7 }}>This outline is not a rectangle: drag its corner dots to change the size.</div>}
        <div className="ef"><label>Rotation<small>clockwise, 0° = first side east–west</small></label><Num value={turned} min={0} max={180} step={1} unit="°" onCommit={(v) => onTurn(v - turned)} /></div>
        <div className="ef"><label>Middle, east<small>from the project pin</small></label><Num value={px} min={-10000} max={10000} step={0.5} unit="m" onCommit={(v) => onMoveBy(r3(v - px), 0)} /></div>
        <div className="ef"><label>Middle, north</label><Num value={-pz} min={-10000} max={10000} step={0.5} unit="m" onCommit={(v) => onMoveBy(0, r3(-v - pz))} /></div>
      </div>
      <div className="ed-sec"><div className="t">Make copies</div>
        <div className="ef"><label>Number of copies<small>with everything on the roof</small></label><Num value={copies} min={1} max={MAX_SHEDS - 1} int onCommit={setCopies} /></div>
        <div className="ef"><label>Gap between sheds</label><Num value={apart} min={0} max={500} step={0.5} unit="m" onCommit={setApart} /></div>
        <div className="eseg" style={{ marginBottom: 7 }}>{COPY_DIRS.map(([k, l]) => <button key={k} className={dir === k ? 'on' : ''} onClick={() => setDir(k)}>{l}</button>)}</div>
        <button className="ebtn block" onClick={() => onCopy(copies, apart, dir)}>{copies === 1 ? 'Add one copy' : `Add ${copies} copies`}</button>
      </div>
      <div className="ed-sec"><div className="t">Panel sets on this shed</div>
        {sets.length ? (
          <>
            {sets.map(({ b, n }) => <button key={b.id} className="ebtn block" style={{ justifyContent: 'space-between', marginBottom: 6 }} onClick={() => onPick(b.id)}><span>{b.name}</span><span style={{ color: 'var(--ed-muted)' }}>{b.rows} × {b.cols} · {n} panels</span></button>)}
            <div className="kv"><span>Panels placed</span><b>{total}</b></div>
            <div className="kv"><span>DC size</span><b>{fmt(kwp)} kWp</b></div>
            <div className="kv"><span>Roof covered by panels</span><b>{fmt((cover * 100) / Math.max(polyArea(s.points), 0.01), 0)} %</b></div>
          </>
        ) : <div style={{ color: 'var(--ed-muted)', fontSize: 13, marginBottom: 8 }}>No panels on this shed yet.</div>}
        <button className="ebtn primary block" style={{ marginTop: 8 }} onClick={onPanels}>+ Add panel set (rows × columns)</button>
        {sets.length > 0 && <button className="ebtn danger block" style={{ marginTop: 6 }} onClick={onClear}>Remove all panels from this shed</button>}
        <button className="ebtn block" style={{ marginTop: 6 }} onClick={onKeepout}>Mark an area where panels cannot go</button>
      </div>
      <div className="ewarn">Nothing is filled in automatically. Add as many panel sets as you need and give each its own rows, columns and gaps. Panels that would fall outside this outline are left out.</div>
    </>
  );
}

function KeepoutPanel({ k, patch, onDelete }: { k: Keepout; patch: (p: Partial<Keepout>) => void; onDelete: () => void }) {
  return (
    <>
      <Head name={k.name} onName={(name) => patch({ name })} onDelete={onDelete} />
      <div className="ed-sec"><div className="t">No-panel area</div>
        <div className="kv"><span>Area</span><b>{fmt(polyArea(k.points))} m²</b></div>
        <div className="kv"><span>Corners</span><b>{k.points.length}</b></div>
      </div>
      <div className="ewarn">No panel is placed where it would touch this red area. Use it for skylights, turbo vents, damaged sheets or maintenance paths. Drag the orange corner dots to adjust it.</div>
    </>
  );
}

// The structures to choose from. The stands for flat home roofs come first in a home project and are left out elsewhere.
function StructureOptions({ homes }: { homes: boolean }) {
  const one = (s: (typeof STRUCTURES)[number]) => <option key={s.id} value={s.id}>{s.name} ({s.legs ? `front and back legs, ${s.orientation}` : s.home ? `${s.home.min} to ${s.home.max} m` : s.orientation}{s.tilt ? `, ${s.tilt}° tilt` : ''})</option>;
  const rails = STRUCTURES.filter((s) => !s.home).map(one);
  return homes ? <><optgroup label="Stands for flat home roofs">{STRUCTURES.filter((s) => s.home).map(one)}</optgroup><optgroup label="For sheds and sloped roofs">{rails}</optgroup></> : <>{rails}</>;
}

// Leg lengths of a set on the traditional stand. Tilt and height follow from them.
function LegSettings({ b, m, patch, top, now }: { b: Block; m: ModuleSpec; patch: (p: Partial<Block>) => void; top: number; now: () => Block }) {
  const [unit, setUnit] = useLenUnit(), [fault, setFault] = useState(''), front = b.legFront ?? LEGS.front, back = b.legBack ?? LEGS.back, clear = clearanceOf(b);
  const change = (leg: keyof Legs, length: number) => {
    const q = now(), was = { front: q.legFront ?? LEGS.front, back: q.legBack ?? LEGS.back }; // as it is by now: another box may have been changed a moment ago
    const legFront = leg === 'front' ? length : was.front, legBack = leg === 'front' ? length + was.back - was.front : length; // the back leg goes along with the front one, so the tilt stays
    const p = legPlan({ ...q, legFront, legBack }, m);
    setFault(legFault(p, unit));
    if (!p.error) patch({ legFront, legBack });
  };
  return (
    <>
      <LegFields legs={{ front, back }} onLegs={change} unit={unit} setUnit={setUnit} dark />
      <div style={{ color: 'var(--ed-muted)', fontSize: 12, margin: '-2px 0 8px' }}>A new front leg takes the back leg along, so the tilt stays. A new back leg changes the tilt.</div>
      {fault && <div className="ewarn" role="alert">{fault} Nothing was changed.</div>}
      <div className="kv"><span>Lowest panel edge</span><b>{legText(clear, unit)} above the roof</b></div>
      <div className="kv"><span>Highest panel edge</span><b>{legText(top, unit)} above the roof</b></div>
      <div style={{ color: 'var(--ed-muted)', fontSize: 12, margin: '4px 0 8px' }}>Lengths are measured above the concrete block. {clear >= 1.8 && clear < ELIGIBLE_CLEARANCE - 0.005 && 'As an elevated structure it gets the PM Surya Ghar subsidy only with at least 8 feet (2.44 m) under the lowest panel edge. '}Steel is drawn in the smallest sizes of the government guidelines. A structural engineer must confirm the stand for the roof and the local wind.</div>
    </>
  );
}

function BlockPanel({ homes, b, now, design, mods, patch, onDuplicate, onDelete, onPanelsTool, onMirror, onShed }: { homes: boolean; b: Block; now: () => Block; design: Design; mods: ModuleSpec[]; patch: (p: Partial<Block>) => void; onDuplicate: () => void; onDelete: () => void; onPanelsTool: () => void; onMirror: () => void; onShed: () => void }) {
  const m = findModule(mods, b.moduleId), S = blockSlots(b, m, design), L = S.L, n = S.active.length;
  const whole = b.shedId ? design.sheds.find((s) => s.id === b.shedId) : null, shed = whole && partAt(whole, b.x, b.z), ridge = !!whole && !!ridgeOf(whole); // on a roof with a ridge: the side the set is on
  const removed = S.ghost.length;
  const sloped = !!shed && (shed.tilt || 0) > 0, onRoof = sloped && !b.ownTilt, slopeAz = shed?.slopeAz ?? 180;
  const st = structureOf(b);
  // on a sloped shed, changing the tilt or direction lifts the set off the roof plane onto its own tilt
  const own: Partial<Block> = sloped ? { ownTilt: true, mounting: 'rows' } : {};
  const face = (a: number) => patch({ ...own, azimuth: Math.round((((a % 360) + 360) % 360) * 100) / 100 });
  const turn = (d: number) => face(b.azimuth + d);
  const setStructure = (id: StructureId) => {
    const n = findStructure(id);
    // the row gap follows the structure's own default, unless it was changed by hand
    const gap = n.gapV ?? (st.gapV && b.gapV === st.gapV ? 0.025 : b.gapV);
    const legs: Partial<Block> = n.legs ? { legFront: b.legFront ?? LEGS.front, legBack: b.legBack ?? LEGS.back } : { legFront: undefined, legBack: undefined };
    if (n.home) return patch({ ...legs, structure: id, orientation: n.orientation, mounting: st.home ? b.mounting : 'flush', tilt: st.home ? b.tilt : n.home.tilt, ownTilt: false, clearance: n.home.clear, gapV: st.home ? b.gapV : gap, gapH: Math.max(b.gapH, 0.03),
      azimuth: st.home || !shed ? b.azimuth : southAzimuth(shed) });
    if (n.tilt) patch({ ...legs, clearance: undefined, structure: id, orientation: n.orientation, mounting: 'rows', tilt: n.tilt, gapV: gap, ownTilt: true, azimuth: sloped ? (slopeAz + 180) % 360 : b.azimuth });
    else patch({ ...legs, clearance: undefined, structure: id, orientation: n.orientation, gapV: gap, ownTilt: false, ...((st.tilt || st.home) && !sloped ? { mounting: 'flush' as const, tilt: 0 } : {}) });
  };
  return (
    <>
      <Head name={b.name} onName={(name) => patch({ name })} onDuplicate={onDuplicate} onDelete={onDelete} />
      {shed && <button className="ebtn block" style={{ marginTop: 6 }} onClick={onShed}>← Back to {shed.name} (outline, height, margin)</button>}
      {ridge && <button className="ebtn primary block" style={{ marginTop: 6 }} onClick={onMirror} title="Adds a set with the same rows, columns and gaps, facing the other way">Copy to the other side of the ridge</button>}
      <div className="ed-sec"><div className="t">Summary</div>
        <div className="kv"><span>Modules</span><b>{n}</b></div>
        <div className="kv"><span>DC size</span><b>{fmt((n * m.watt) / 1000)} kWp</b></div>
        <div className="kv"><span>Set size on plan</span><b>{fmt(L.width)} × {fmt(L.depth)} m</b></div>
        {shed && b.rows * b.cols - S.usable > 0 && <div className="ewarn">{b.rows * b.cols - S.usable} of {b.rows * b.cols} places fall outside {ridge ? 'this side of the roof' : 'the shed outline'}, in its edge margin or in a no-panel area, and are left empty. Reduce rows or columns, or drag the set.</div>}
      </div>
      <div className="ed-sec"><div className="t">Panels</div>
        <div className="ef wide"><select className="eselect" value={m.id} onChange={(e) => patch({ moduleId: e.target.value })}>{mods.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.length} × {x.width} m)</option>)}</select></div>
        {<div className="ef"><label>Rows</label><Num value={b.rows} min={1} max={200} int onCommit={(v) => patch({ rows: v })} /></div>}
        {<div className="ef"><label>Columns</label><Num value={b.cols} min={1} max={400} int onCommit={(v) => patch({ cols: v })} /></div>}
      </div>
      <div className="ed-sec"><div className="t">Gaps</div>
        <div className="ef"><label>Gap between columns<small>side by side</small></label><Num value={b.gapH} min={0} max={20} step={0.005} unit="m" onCommit={(v) => patch({ gapH: v })} /></div>
        <div className="ef"><label>Gap between rows<small>{b.mounting === 'flush' ? 'along the roof slope' : 'clear gap on the ground'}</small></label><Num value={b.gapV} min={0} max={30} step={0.005} unit="m" onCommit={(v) => patch({ gapV: v })} /></div>
        <div className="ef"><label>Walkway gap after every<small>rows (0 = none)</small></label><Num value={b.aisleRowsEvery} min={0} max={200} int onCommit={(v) => patch({ aisleRowsEvery: v })} /></div>
        {b.aisleRowsEvery > 0 && <div className="ef"><label>Row walkway gap</label><Num value={b.aisleRowsGap} min={0} max={30} step={0.1} unit="m" onCommit={(v) => patch({ aisleRowsGap: v })} /></div>}
        <div className="ef"><label>Walkway gap after every<small>columns (0 = none)</small></label><Num value={b.aisleColsEvery} min={0} max={400} int onCommit={(v) => patch({ aisleColsEvery: v })} /></div>
        {b.aisleColsEvery > 0 && <div className="ef"><label>Column walkway gap</label><Num value={b.aisleColsGap} min={0} max={30} step={0.1} unit="m" onCommit={(v) => patch({ aisleColsGap: v })} /></div>}
      </div>
      <div className="ed-sec"><div className="t">Structure and tilt</div>
        <div className="ef wide"><label>{STRUCTURE_BRAND}</label><select className="eselect" value={st.id} onChange={(e) => setStructure(e.target.value as StructureId)}>
          <StructureOptions homes={!!st.home || (homes && !sloped)} />
        </select></div>
        {st.legs && <LegSettings key={b.id} b={b} m={m} patch={patch} top={standHeights(b, L)[1]} now={now} />}
        {st.home && !st.legs && <>
          <div className="ef"><label>Clear height under the panels<small>roof to the lowest panel edge</small></label><Num value={clearanceOf(b)} min={st.home.min} max={st.home.max} step={0.05} unit="m" onCommit={(v) => patch({ clearance: v })} /></div>
          <div className="kv"><span>Highest panel edge</span><b>{fmt(standHeights(b, L)[1])} m above the roof</b></div>
          {st.id === 'rcchigh' && clearanceOf(b) < ELIGIBLE_CLEARANCE - 0.001 && <div className="ewarn">The PM Surya Ghar subsidy asks for at least 8 feet ({ELIGIBLE_CLEARANCE} m) under an elevated stand.</div>}
          <div style={{ color: 'var(--ed-muted)', fontSize: 12, margin: '4px 0 8px' }}>Legs and steel are drawn in the smallest sizes of the government guidelines. A structural engineer must confirm the stand for the roof and the local wind.</div>
        </>}
        <div className="kv"><span>Panel orientation</span><b>{b.orientation === 'portrait' ? 'Portrait' : 'Landscape'} (set by the structure)</b></div>
        {!sloped && !st.tilt && <div className="ef wide"><select className="eselect" value={b.mounting} onChange={(e) => patch({ mounting: e.target.value as any })}>
          <option value="flush">One flat plane</option>
          <option value="rows">Every row tilted on its own</option>
        </select></div>}
        <div className="ef"><label>Panel tilt<small>{st.legs ? 'changes the back leg' : onRoof ? 'lying on the shed roof' : '0 = flat'}</small></label><Num value={Math.round(b.tilt * 100) / 100} min={0} max={st.legs ? 45 : 60} step={0.5} unit="°" onCommit={(v) => patch(st.legs ? { legBack: backLegFor(legPlan(now(), m), v) } : { ...own, tilt: v })} /></div>
        <div className="ef"><label>Panels slope down towards<small>180° = south</small></label><Num value={b.azimuth} min={0} max={360} step={0.5} unit="°" onCommit={(v) => face(v)} /></div>
        <div className="eseg" style={{ marginBottom: 7 }}>
          {[['N', 0], ['E', 90], ['S', 180], ['W', 270]].map(([l, a]) => <button key={l} className={b.azimuth === a ? 'on' : ''} onClick={() => face(a as number)}>{l}</button>)}
        </div>
        <div className="eseg" style={{ marginBottom: 7 }}>
          {shed && <button onClick={() => face(shedAzimuth(shed))}>Across long side</button>}
          <button onClick={() => turn(90)}>Turn 90°</button>
          <button onClick={() => turn(180)}>Flip</button>
        </div>
        {sloped && (
          <>
            <div className="eseg" style={{ marginBottom: 7 }}>
              {!st.tilt && <button className={onRoof ? 'on' : ''} onClick={() => patch({ ownTilt: false })}>Lie on the roof</button>}
              <button className={!onRoof && b.azimuth === (slopeAz + 180) % 360 ? 'on' : ''} onClick={() => face(slopeAz + 180)}>Reverse to the roof</button>
            </div>
            <div style={{ color: 'var(--ed-muted)', fontSize: 12 }}>{onRoof
              ? `These panels lie on the roof of ${shed!.name} (${fmt(shed!.tilt || 0, 1)}° towards ${fmt(slopeAz, 1)}°). Change the tilt or direction here to give this set its own.`
              : `This set has its own tilt, measured from level. The roof of ${shed!.name} slopes ${fmt(shed!.tilt || 0, 1)}° towards ${fmt(slopeAz, 1)}°; each panel stands just clear of it.`}</div>
          </>
        )}
        {!shed && <div className="ef"><label>Height above ground<small>lowest panel edge</small></label><Num value={b.mountHeight} min={0} max={80} step={0.1} unit="m" onCommit={(v) => patch({ mountHeight: v })} /></div>}
      </div>
      {(
        <div className="ed-sec"><div className="t">Position from the project pin</div>
          <div className="ef"><label>East</label><Num value={b.x} min={-2000} max={2000} step={0.1} unit="m" onCommit={(v) => patch({ x: v })} /></div>
          <div className="ef"><label>North</label><Num value={-b.z} min={-2000} max={2000} step={0.1} unit="m" onCommit={(v) => patch({ z: -v })} /></div>
        </div>
      )}
      <div className="ed-sec"><div className="t">Single panels</div>
        <div style={{ color: 'var(--ed-muted)', fontSize: 13, marginBottom: 8 }}>{removed > 0 ? `${removed} panel${removed > 1 ? 's' : ''} removed by hand.` : 'No panel has been removed by hand.'}</div>
        <button className="ebtn block" onClick={onPanelsTool}>Add / remove panels by clicking</button>
        {removed > 0 && <button className="ebtn block" style={{ marginTop: 6 }} onClick={() => patch({ removed: [] })}>Put all removed panels back</button>}
      </div>
    </>
  );
}

function BoxPanel({ o, walkway, roof, patch, onDuplicate, onDelete }: { o: Obstruction | Walkway; walkway: boolean; roof: string; patch: (p: any) => void; onDuplicate: () => void; onDelete: () => void }) {
  const kind: ObstructionType | '' = walkway ? '' : (o as Obstruction).type || 'custom';
  return (
    <>
      <Head name={o.name} onName={(name) => patch({ name })} onDuplicate={onDuplicate} onDelete={onDelete} />
      <div className="ed-sec"><div className="t">{walkway ? 'Walkway size' : kind === 'skylight' ? 'Skylight size' : kind === 'fan' ? 'Exhaust fan size' : 'Obstruction size'}</div>
        <div className="ef"><label>Width</label><Num value={o.w} min={0.1} max={500} step={0.01} unit="m" onCommit={(v) => patch({ w: v })} /></div>
        <div className="ef"><label>Length</label><Num value={o.l} min={0.1} max={1000} step={0.01} unit="m" onCommit={(v) => patch({ l: v })} /></div>
        {walkway && roof
          ? <div className="kv"><span>Height</span><b>on the roof of {roof}</b></div>
          : <div className="ef"><label>{walkway ? 'Height above ground' : 'Height'}<small>{walkway ? 'used on open ground' : roof ? `above the roof of ${roof}, follows its tilt` : 'casts a shadow on the panels'}</small></label><Num value={o.h} min={0} max={150} step={0.1} unit="m" onCommit={(v) => patch({ h: v })} /></div>}
        {walkway && roof && <div style={{ color: 'var(--ed-muted)', fontSize: 12 }}>The walkway lies on the roof and follows its tilt. Drag it off the shed to place it on the ground.</div>}
        <div className="ef"><label>Rotation<small>0° = length runs north–south</small></label><Num value={o.rotation} min={0} max={360} step={1} unit="°" onCommit={(v) => patch({ rotation: v % 360 })} /></div>
      </div>
      <div className="ed-sec"><div className="t">Position from the project pin</div>
        <div className="ef"><label>East</label><Num value={o.x} min={-2000} max={2000} step={0.1} unit="m" onCommit={(v) => patch({ x: v })} /></div>
        <div className="ef"><label>North</label><Num value={-o.z} min={-2000} max={2000} step={0.1} unit="m" onCommit={(v) => patch({ z: -v })} /></div>
      </div>
      {kind === 'custom' && <div className="ewarn">Use obstructions for water tanks, parapets, lift rooms or nearby buildings. Their shadows are included in “Calculate generation”.</div>}
      {kind === 'skylight' && <div className="ewarn">A skylight is a clear roof sheet. Panels cannot be placed over it.</div>}
      {kind === 'fan' && <div className="ewarn">A roof exhaust fan. Panels cannot be placed over it and its shadow is included in “Calculate generation”.</div>}
    </>
  );
}
