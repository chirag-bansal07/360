// The electrical side of a design, for the single line diagram (SLD): which panels form a string, which strings go to which
// inverter, and the fuses, breakers and cables that follow from it. Nothing here changes the layout.
// Rules used: MNRE quality manual for rooftop plants (voltage drop below 2 % on the DC and on the AC side, MCB up to 63 A and MCCB
// above, SPD type II, earth resistance 5 ohm or less, separate earth pits for DC, AC and the lightning arrester).
import type { Design, ModuleSpec } from './types';
import { blockSlots, hashOf } from './geometry';
import { findModule } from './catalog';

export type ModElec = { voc: number; vmp: number; isc: number; imp: number; beta: number }; // beta = change of Voc in % per degree, negative
export type InvElec = { phase: 1 | 3; vac: number; vmax: number; lo: number; hi: number; mppt: number; per: number; imax: number }; // lo and hi = MPPT voltage range, per = strings on one MPPT, imax = A of one MPPT
export type SldInput = {
  mods?: Record<string, ModElec>; inv?: InvElec; invFor?: number; // invFor = the inverter size (kW) these values were given for
  okFor?: string; // the values somebody checked against the data sheets: when a value, module or inverter changes, the check no longer counts
  perString?: number; // most panels in one string, 0 = automatic
  tmin?: number; factor?: number; // coldest morning in deg C; rating factor of the AC cables
  dcSize?: number; lens?: [number, number, number]; // mm2, 0 = automatic; metres of the strings, inverter to ACDB, ACDB to main panel
  cable2?: string; cable3?: string; // own text instead of the calculated cable
  supply?: 'lt' | 'ht'; dcdb?: boolean; la?: boolean;
  consumer?: string; load?: string; discom?: string; no?: string; rev?: string; drawn?: string; checked?: string;
};

// Typical values from data sheets of panels of this size and power.
const TYPICAL: Record<string, ModElec> = {
  m540: { voc: 49.5, vmp: 41.65, isc: 13.85, imp: 12.97, beta: -0.27 },
  m550: { voc: 49.8, vmp: 41.95, isc: 13.98, imp: 13.12, beta: -0.27 },
  m580: { voc: 52.5, vmp: 43.88, isc: 13.95, imp: 13.22, beta: -0.25 },
  m590: { voc: 52.9, vmp: 44.17, isc: 14.07, imp: 13.36, beta: -0.25 },
  m600: { voc: 48, vmp: 40, isc: 15.9, imp: 15, beta: -0.26 },
  m620: { voc: 48.8, vmp: 40.7, isc: 16.1, imp: 15.24, beta: -0.26 },
};
const r2 = (n: number) => Math.round(n * 100) / 100;
// A module of one's own: the voltage goes with its length (number of cells), the current with its power.
export function typicalModule(m: ModuleSpec): ModElec {
  if (TYPICAL[m.id]) return TYPICAL[m.id];
  const byLength: [number, number][] = [[1.13, 21], [1.72, 32.3], [1.76, 30], [1.95, 34], [2.1, 38.5], [2.278, 43.5], [2.384, 40.5], [2.465, 46.5]];
  const vmp = byLength.reduce((a, b) => (Math.abs(b[0] - m.length) < Math.abs(a[0] - m.length) ? b : a))[1], imp = m.watt / vmp;
  return { voc: r2(vmp * 1.2), vmp, isc: r2(imp * 1.06), imp: r2(imp), beta: -0.26 };
}
export function typicalInverter(kw: number): InvElec {
  if (kw <= 5) return { phase: 1, vac: 230, vmax: 600, lo: 80, hi: 550, mppt: kw <= 3.3 ? 1 : 2, per: 1, imax: 16 };
  if (kw <= 12) return { phase: 3, vac: 415, vmax: 1100, lo: 180, hi: 1000, mppt: 2, per: 1, imax: 16 };
  return { phase: 3, vac: 415, vmax: 1100, lo: 180, hi: 1000, mppt: Math.min(12, Math.max(2, Math.round(kw / 10))), per: 2, imax: 32 };
}
export const modulesUsed = (d: Design, mods: ModuleSpec[]) => [...new Map(d.blocks.map((b) => { const m = findModule(mods, b.moduleId); return [m.id, m]; })).values()];
// The values of a design: its own, else those given before in another design (known), else typical ones.
export type Known = { mods: Record<string, ModElec>; invs: Record<string, InvElec> };
export const invKey = (d: Pick<Design, 'inverter'>) => `${(d.inverter.name || '').trim().toLowerCase()}|${d.inverter.kw}`;
export const moduleValues = (m: ModuleSpec, s: SldInput, known?: Known | null): ModElec => s.mods?.[m.id] || known?.mods[m.id] || typicalModule(m);
export const inverterValues = (d: Design, s: SldInput, known?: Known | null): InvElec => (s.inv && s.invFor === d.inverter.kw ? s.inv : known?.invs[invKey(d)] || typicalInverter(d.inverter.kw));
export const valuesStamp = (d: Design, mods: ModuleSpec[], s: SldInput, known?: Known | null): string => hashOf(JSON.stringify([modulesUsed(d, mods).map((m) => { const e = moduleValues(m, s, known); return [m.id, m.watt, e.voc, e.vmp, e.isc, e.imp, e.beta]; }), invKey(d), Object.entries(inverterValues(d, s, known)).sort((a, b) => (a[0] < b[0] ? -1 : 1))]));

// Splits n panels into the fewest strings of lo to hi panels, as equal as can be. null = not possible.
export function stringsOf(n: number, lo: number, hi: number): number[] | null {
  const s = Math.ceil(n / hi); if (n < 1 || hi < 1 || s * lo > n) return null;
  const base = Math.floor(n / s), more = n - base * s;
  return Array.from({ length: s }, (_, i) => (i < more ? base + 1 : base));
}

// ---- cables ----
// Current in air (A) and resistance at 20 deg C (ohm/km) of 1.1 kV XLPE cables as in IS 7098-1, from the Finolex tables.
type Size = { mm: number; amps: number; ohm: number; cu?: boolean };
const cu = (l: number[][]): Size[] => l.map(([mm, amps, ohm]) => ({ mm, amps, ohm, cu: true })), al = (l: number[][]): Size[] => l.map(([mm, amps, ohm]) => ({ mm, amps, ohm }));
const ONE = cu([[4, 48, 4.61], [6, 61, 3.08], [10, 83, 1.83], [16, 108, 1.15], [25, 140, 0.727], [35, 172, 0.524], [50, 208, 0.387], [70, 262, 0.268]]);
const THREE = [...cu([[4, 41, 4.61], [6, 52, 3.08], [10, 70, 1.83]]), ...al([[25, 93, 1.2], [35, 114, 0.868], [50, 138, 0.641], [70, 175, 0.443], [95, 216, 0.32], [120, 249, 0.253], [150, 284, 0.206], [185, 329, 0.164], [240, 392, 0.125], [300, 452, 0.1]])];
const SOLAR: [number, number][] = [[4, 5.09], [6, 3.39], [10, 1.95]]; // solar cable, tinned copper
const HOT = 1.28; // resistance of a conductor at 90 deg C against 20
export type Cable = { text: string; runs: number; amps: number; length: number; drop: number | null };
export function acCable(phase: 1 | 3, vac: number, amps: number, breaker: number, length: number, factor: number): Cable {
  const list = phase === 1 ? ONE : THREE, drop = (s: Size, runs: number) => (((phase === 1 ? 2 : Math.sqrt(3)) * (amps / runs) * length * (s.ohm / 1000) * HOT) / vac) * 100;
  for (let runs = 1; runs <= 40; runs++) {
    const s = list.find((x) => x.amps * factor * runs >= breaker && drop(x, runs) <= 1); // 1 % on each of the two parts keeps the AC side below 2 %
    if (s) return { text: `${phase === 1 ? '2C' : s.cu ? '4C' : '3.5C'} × ${s.mm} mm² ${s.cu ? 'Cu' : 'Al'} XLPE armoured`, runs, amps, length, drop: drop(s, runs) };
  }
  return { text: 'to be calculated', runs: 1, amps, length, drop: null };
}
const next = (list: number[], v: number) => list.find((x) => x >= v - 1e-9) ?? list[list.length - 1];
const BREAKERS = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 320, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6300];
const FUSES = [10, 12, 15, 16, 20, 25, 30, 32, 40];
export const breakerName = (a: number) => (a <= 63 ? 'MCB' : a <= 800 ? 'MCCB' : 'ACB');

// ---- the plan ----
export type StringGroup = { roof: string; way: string; tilt: number; moduleId: string; each: number; count: number };
export type InvPlan = { n: number; groups: StringGroup[]; strings: number; modules: number; kwp: number; mppts: number; parallel: number };
export type Plan = {
  inv: InvPlan[]; kw: number; kwp: number; modules: number; longest: number; limits: [number, number]; vocCold: number; vmp: number;
  phase: 1 | 3; vac: number; el: InvElec; mods: { m: ModuleSpec; e: ModElec }[]; tmin: number; factor: number;
  fuse: number; invAmps: number; invBreaker: number; mainAmps: number; mainBreaker: number;
  dc: Cable; c2: Cable; c3: Cable; supply: 'lt' | 'ht'; dcdb: boolean; la: boolean; warnings: string[];
};
const wayOf = (az: number) => ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west'][Math.round((((az % 360) + 360) % 360) / 45) % 8];
const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const defaultLengths = (kw: number): [number, number, number] => (kw <= 12 ? [20, 5, 20] : [40, 20, 50]);

export function planStrings(d: Design, mods: ModuleSpec[], inp: SldInput = {}, known?: Known | null): Plan | null {
  const K = d.inverter.qty, el = inverterValues(d, inp, known), tmin = inp.tmin ?? 0, warnings: string[] = [];
  // panels that see the sun alike: same roof, same module, same direction and tilt. Only these belong in one string
  type G = { roof: string; way: string; tilt: number; m: ModuleSpec; n: number };
  const at = new Map<string, G>();
  for (const b of d.blocks) {
    const m = findModule(mods, b.moduleId), n = blockSlots(b, m, d).active.length; if (!n) continue;
    const flat = b.tilt < 3, key = [b.shedId || '', m.id, flat ? 'flat' : `${(Math.round(b.azimuth / 10) * 10) % 360}/${Math.round(b.tilt / 2)}`].join('|');
    const g = at.get(key); if (g) g.n += n; else at.set(key, { roof: d.sheds.find((q) => q.id === b.shedId)?.name || 'Ground', way: flat ? 'Flat' : wayOf(b.azimuth), tilt: Math.round(b.tilt * 10) / 10, m, n });
  }
  const groups = [...at.values()], modules = groups.reduce((a, g) => a + g.n, 0), kwp = groups.reduce((a, g) => a + (g.n * g.m.watt) / 1000, 0);
  if (!modules || K < 1 || !(d.inverter.kw > 0)) return null;
  const used = modulesUsed(d, mods).filter((m) => groups.some((g) => g.m.id === m.id)).map((m) => ({ m, e: moduleValues(m, inp, known) }));
  const elec = (m: ModuleSpec) => used.find((u) => u.m.id === m.id)!.e;
  const cold = (e: ModElec) => e.voc * (1 + (e.beta / 100) * (tmin - 25));
  // the longest string stays below the inverter's highest voltage on the coldest morning, the shortest one inside its working range on a hot day (cells at 70 deg C)
  const range = (m: ModuleSpec): [number, number] => { const e = elec(m); return [Math.max(1, Math.ceil(el.lo / (e.vmp * 0.865))), Math.max(1, Math.min(Math.floor(el.vmax / cold(e)), Math.floor(el.hi / e.vmp)))]; };
  type S = { g: G; n: number };
  const all: S[] = [], left: G[] = [];
  const cut = (g: G) => { const [lo, max] = range(g.m); return stringsOf(g.n, lo, inp.perString ? inp.perString : max); };
  for (const g of groups) { const l = cut(g); if (l) all.push(...l.map((n) => ({ g, n }))); else left.push(g); }
  // too few panels for a string of their own: together with others of the same kind and direction on another roof, else as they are, with a warning
  while (left.length) {
    const g = left.shift()!, same = left.filter((o) => o.m.id === g.m.id && o.way === g.way);
    const sum: G = same.length ? { ...g, roof: [g, ...same].map((o) => o.roof).join(' + '), n: g.n + same.reduce((a, o) => a + o.n, 0) } : g, l = cut(sum);
    if (l) { all.push(...l.map((n) => ({ g: sum, n }))); same.forEach((o) => left.splice(left.indexOf(o), 1)); continue; }
    const [lo, max] = range(g.m), hi = inp.perString || max;
    all.push(...(stringsOf(g.n, 1, hi) || []).map((n) => ({ g, n })));
    warnings.push(`${s(g.n, 'panel')} on ${g.roof} (${g.way.toLowerCase()}) cannot make strings of ${lo} to ${hi} panels. Add or take out some panels there.`);
  }
  const wrong = used.find((u) => all.some((x) => x.g.m.id === u.m.id && x.n > range(u.m)[1]));
  if (wrong) { const n = Math.max(...all.filter((x) => x.g.m.id === wrong.m.id).map((x) => x.n)); warnings.push(`Strings of ${n} panels are too long for this inverter: ${Math.round(cold(wrong.e) * n)} V on a cold morning, allowed ${el.vmax} V. At most ${range(wrong.m)[1]} panels.`); }

  // strings in order over the inverters, so that a roof stays together and all inverters get about the same power
  const bins: S[][] = Array.from({ length: K }, () => []), total = all.reduce((a, x) => a + x.n * x.g.m.watt, 0), slots = el.mppt * el.per;
  let sum = 0;
  for (const x of all) { const w = x.n * x.g.m.watt; bins[Math.min(K - 1, Math.floor(((sum + w / 2) / total) * K))].push(x); sum += w; }
  for (const b of bins) while (b.length > slots) { const free = bins.reduce((a, q) => (q.length < a.length ? q : a)); if (free.length >= slots) break; free.push(b.pop()!); }
  let mixed = false, amps = 0;
  const inv = bins.map((b, i): InvPlan => {
    const by = new Map<string, StringGroup>();
    for (const x of b) { const k = `${groups.indexOf(x.g)}|${x.g.roof}|${x.g.way}|${x.n}`, g = by.get(k); if (g) g.count++; else by.set(k, { roof: x.g.roof, way: x.g.way, tilt: x.g.tilt, moduleId: x.g.m.id, each: x.n, count: 1 }); }
    const list = [...by.values()], need = (q: number) => list.reduce((a, g) => a + Math.ceil(g.count / q), 0);
    let q = 1; while (q < el.per && need(q) > el.mppt) q++; // as few strings side by side on one MPPT as its inputs allow
    if (need(q) > el.mppt && b.length <= slots) mixed = true;
    for (const g of list) amps = Math.max(amps, Math.min(q, g.count) * elec(findModule(mods, g.moduleId)).imp);
    return { n: i + 1, groups: list, strings: b.length, modules: b.reduce((a, x) => a + x.n, 0), kwp: b.reduce((a, x) => a + (x.n * x.g.m.watt) / 1000, 0), mppts: Math.min(b.length, el.mppt), parallel: q };
  });
  const over = inv.filter((x) => x.strings > slots), idle = inv.filter((x) => !x.strings);
  if (over.length) warnings.push(`${over.length === 1 ? `Inverter ${over[0].n} gets` : `${over.length} inverters get`} up to ${Math.max(...over.map((x) => x.strings))} strings, but one inverter has ${slots} string inputs. Use a larger inverter or one more.`);
  if (idle.length) warnings.push(`${s(idle.length, 'inverter')} would get no panels: there are only ${s(all.length, 'string')}. Lower the quantity.`);
  if (mixed) warnings.push('In one or more inverters, strings of different length or direction have to share an MPPT. Check the list of strings.');
  if (amps > el.imax + 0.05) warnings.push(`One MPPT gets ${r2(amps)} A, but takes only ${el.imax} A by the values given. Check the inverter's data sheet.`);
  const kw = d.inverter.kw * K, ratio = kwp / kw;
  if (ratio > 1.5) warnings.push(`The panels are ${r2(ratio)} times the inverter power. Most plants stay below 1.4: check the inverter size or quantity.`);
  if (ratio < 0.75) warnings.push(`The inverters are much larger than the panels (DC to AC ${r2(ratio)}). Check the inverter size or quantity.`);

  const lens = inp.lens || defaultLengths(kw), factor = inp.factor ?? 0.8, amp = (p: number) => (p * 1000) / ((el.phase === 1 ? 1 : Math.sqrt(3)) * el.vac);
  const invAmps = amp(d.inverter.kw), mainAmps = invAmps * K, invBreaker = next(BREAKERS, invAmps * 1.25), mainBreaker = K === 1 ? invBreaker : next(BREAKERS, mainAmps * 1.25);
  if (mainAmps * 1.25 > 2500) warnings.push(`All inverters are drawn on one ACDB, which would carry ${Math.round(mainAmps)} A. Plants of this size are usually split over several ACDBs: settle that with your electrical engineer.`);
  if (el.phase === 1 && K > 1) warnings.push('Several single-phase inverters are drawn on one phase. Spread them over the three phases if the site has a three-phase connection.');
  const dcDrop = (ohm: number) => Math.max(...all.map((x) => { const e = elec(x.g.m); return ((2 * lens[0] * e.imp * (ohm / 1000) * HOT) / (e.vmp * x.n)) * 100; }));
  const dcSize = inp.dcSize ? SOLAR.find((x) => x[0] === inp.dcSize) || SOLAR[0] : SOLAR.find((x) => dcDrop(x[1]) <= 2) || SOLAR[SOLAR.length - 1], drop = dcDrop(dcSize[1]);
  if (drop > 2) warnings.push(`The voltage drop in the string cables is ${r2(drop)} %. It should stay below 2 %: use a thicker cable or a shorter way.`);
  const top = all.reduce((a, x) => (cold(elec(x.g.m)) * x.n > cold(elec(a.g.m)) * a.n ? x : a)), isc = Math.max(...used.map((u) => u.e.isc));
  const own = (text: string | undefined, c: Cable): Cable => (text?.trim() ? { ...c, text: text.trim(), runs: 0, drop: null } : c);
  return {
    inv, kw, kwp, modules, longest: top.n, limits: range(top.g.m), vocCold: cold(elec(top.g.m)) * top.n, vmp: elec(top.g.m).vmp * top.n,
    phase: el.phase, vac: el.vac, el, mods: used, tmin, factor, fuse: next(FUSES, isc * 1.5), invAmps, invBreaker, mainAmps, mainBreaker,
    dc: { text: `1C × ${dcSize[0]} mm² Cu solar cable`, runs: 1, amps: Math.max(...used.map((u) => u.e.imp)), length: lens[0], drop },
    c2: own(inp.cable2, acCable(el.phase, el.vac, invAmps, invBreaker, lens[1], factor)), c3: own(inp.cable3, acCable(el.phase, el.vac, mainAmps, mainBreaker, lens[2], factor)),
    supply: inp.supply || (kw > 150 ? 'ht' : 'lt'), dcdb: inp.dcdb !== false, la: inp.la !== false, warnings,
  };
}
// "10 strings of 18 + 2 of 17"
export function stringText(groups: Pick<StringGroup, 'each' | 'count'>[]): string[] {
  const by = new Map<number, number>(); for (const g of groups) by.set(g.each, (by.get(g.each) || 0) + g.count);
  return [...by].sort((a, b) => b[0] - a[0]).map(([each, n]) => `${s(n, 'string')} × ${s(each, 'panel')}`);
}
