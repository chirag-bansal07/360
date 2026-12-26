// The single line diagram as a set of A3 drawings. Sheet 1 is the diagram, sheet 2 has the cables, the strings, the data and the notes, the sheets after it list
// every string of a large plant. A plant with one inverter fits on one sheet. Capital letters are 2.5 mm high or more (size 3.6 below), as usual for A3, so an A4 print can still be read.
import { fitText, INK, textWidth, wrapText, type Shape, type Sheet } from './pdfDraw';
import { breakerName, stringText, type Cable, type Plan } from './sld';

export type SldInfo = {
  company: { name: string; email?: string; phone?: string; address?: string; logo?: string };
  project: string; client: string; place: string; design: string; inverter: string;
  consumer: string; load: string; discom: string; no: string; rev: string; date: string; drawn: string; checked: string;
  valuesOk: boolean; // the module and inverter values were checked against their data sheets
};
const DC = '#b3261e', AC = '#1d4ed8', PE = '#15803d', GREY = '#4b5563', RULE = '#8a94a3', TINT = '#e9edf2', WHITE = '#ffffff';
const W = 420, H = 297, L = 11, R = 409, T = 11, B = 286, TB = 248, X0 = 17, X1 = 404; // paper; frame; top of the title block; left and right edge of the contents
const n1 = (v: number) => v.toLocaleString('en-IN', { maximumFractionDigits: 1 }), n2 = (v: number) => v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Col = { h: string; w: number; a?: 'e' };
function pen() {
  const out: Shape[] = [];
  const line = (p: number[], c = INK, w = 0.4, dash = false) => out.push({ t: 'l', p, c, w, dash });
  const rect = (x: number, y: number, w: number, h: number, o: { c?: string; w?: number; fill?: string; dash?: boolean } = {}) => out.push({ t: 'l', p: [x, y, x + w, y, x + w, y + h, x, y + h], close: true, c: o.c, w: o.w ?? 0.35, fill: o.fill, dash: o.dash });
  const dot = (x: number, y: number, c: string, r = 1) => out.push({ t: 'c', x, y, r, c, w: 0, fill: c });
  // max = the text is made smaller or cut to stay inside this width
  const text = (x: number, y: number, v: string, s = 3.7, o: { b?: boolean; a?: 'm' | 'e'; c?: string; max?: number } = {}) => { const t = o.max ? fitText(v, o.max, s, o.b) : { v, s }; out.push({ t: 't', x, y, v: t.v, s: t.s, b: o.b, a: o.a, c: o.c }); };
  const tag = (x: number, y: number, v: string) => { out.push({ t: 'c', x, y, r: 4.2, c: INK, w: 0.4, fill: WHITE }); text(x, y + 1.35, v, 3.8, { a: 'm', b: true }); };
  // a piece of equipment: a box with its name, and a value on the right, in a band at the top
  const box = (x: number, y: number, w: number, h: number, name: string, value = '') => { rect(x, y, w, h, { w: 0.5, fill: WHITE }); rect(x, y, w, 7.5, { w: 0.5, fill: TINT }); text(x + 2.5, y + 5.3, name, 4.2, { b: true }); if (value) text(x + w - 2.5, y + 5.3, value, 4, { b: true, a: 'e', max: w - 7 - textWidth(name, 4.2, true) }); };
  // switchgear: "v" draws it upright
  const breaker = (x: number, y: number, c: string, v = false) => {
    const q = (a: number, b: number) => (v ? [x + b, y - a] : [x + a, y + b]), z = (...p: number[][]) => p.flatMap(([a, b]) => q(a, b));
    if (v) rect(x - 2, y - 4, 4, 8, { w: 0, fill: WHITE }); else rect(x - 4, y - 2, 8, 4, { w: 0, fill: WHITE });
    line(z([-6.5, 0], [-4, 0]), c, 0.5); line(z([4, 0], [6.5, 0]), c, 0.5); line(z([-4, 0], [3.4, -3.3]), c, 0.65); line(z([2.8, -1.2], [5.2, 1.2]), c, 0.5); line(z([2.8, 1.2], [5.2, -1.2]), c, 0.5);
  };
  const isolator = (x: number, y: number, c: string) => { rect(x - 3.4, y - 2, 6.8, 4, { w: 0, fill: WHITE }); line([x - 5.4, y, x - 3.2, y], c, 0.5); line([x + 5.4, y, x + 3.2, y], c, 0.5); line([x - 3.2, y, x + 2.6, y - 3.3], c, 0.65); line([x + 3.2, y - 1.3, x + 3.2, y + 1.3], c, 0.65); };
  const fuse = (x: number, y: number, c: string) => { rect(x - 4.5, y - 1.6, 9, 3.2, { c, w: 0.45, fill: WHITE }); line([x - 4.5, y, x + 4.5, y], c, 0.45); };
  const spd = (x: number, y: number, c: string) => { rect(x - 2.1, y, 4.2, 7, { c, w: 0.45, fill: WHITE }); line([x, y, x, y + 4.4], c, 0.45); out.push({ t: 'l', p: [x - 1.2, y + 3.3, x + 1.2, y + 3.3, x, y + 5.4], close: true, c, w: 0, fill: c }); line([x - 1.3, y + 5.7, x + 1.3, y + 5.7], c, 0.45); };
  const earth = (x: number, y: number) => { line([x - 4, y, x + 4, y], PE, 0.65); line([x - 2.6, y + 1.5, x + 2.6, y + 1.5], PE, 0.65); line([x - 1.1, y + 3, x + 1.1, y + 3], PE, 0.65); };
  const module = (x: number, y: number) => { rect(x, y, 9, 5.6, { c: DC, w: 0.45, fill: WHITE }); line([x, y, x + 3.3, y + 2.8, x, y + 5.6], DC, 0.35); };
  const meter = (x: number, y: number) => { rect(x - 9, y - 6.5, 18, 13, { w: 0.5, fill: WHITE }); text(x, y + 1.5, 'kWh', 4.4, { a: 'm', b: true }); };
  const head = (x: number, y: number, t: string) => text(x, y + 3.4, t, 4.2, { b: true });
  // a table as wide as asked; gives the end of it
  const table = (x: number, y: number, title: string, wide: number, given: Col[], rows: string[][], rh = 7, s = 3.7) => {
    head(x, y, title); const k = wide / given.reduce((a, c) => a + c.w, 0), cols = given.map((c) => ({ ...c, w: c.w * k })), start = y + 5.4; let top = start;
    rect(x, top, wide, rh, { w: 0, fill: TINT });
    [cols.map((c) => c.h), ...rows].forEach((r, i) => {
      let cx = x; line([x, top, x + wide, top], RULE, 0.25);
      cols.forEach((c, n) => { text(c.a ? cx + c.w - 1.8 : cx + 1.8, top + rh / 2 + s * 0.36, r[n] ?? '', s, { a: c.a, b: !i || !n, max: c.w - 3 }); cx += c.w; }); top += rh;
    });
    let cx = x; for (const c of cols) { line([cx, start, cx, top], RULE, 0.25); cx += c.w; } line([cx, start, cx, top], RULE, 0.25); line([x, top, x + wide, top], RULE, 0.25);
    return top;
  };
  // names with their values
  const values = (x: number, y: number, wide: number, title: string, items: [string, string][], rh = 7, s = 3.7) => {
    head(x, y, title); let top = y + 5.4; for (const [k, v] of items) { line([x, top, x + wide, top], RULE, 0.25); text(x, top + rh / 2 + s * 0.36, k, s, { c: GREY }); text(x + wide, top + rh / 2 + s * 0.36, v, s, { a: 'e', b: true, max: wide - textWidth(k, s) - 3 }); top += rh; }
    line([x, top, x + wide, top], RULE, 0.25); return top;
  };
  // numbered notes; the letters get smaller when they would not end above "end"
  const list = (x: number, y: number, wide: number, title: string, items: string[], size: number, end: number) => {
    let s = size; const high = () => 5.2 + items.reduce((a, t) => a + (wrapText(t, wide - 7, s).length + 0.22) * s * 1.26, 0); while (s > 3 && y + high() > end) s -= 0.05;
    head(x, y, title); let top = y + 5.2 + s; items.forEach((t, i) => { wrapText(t, wide - 7, s).forEach((r, q) => { if (!q) text(x, top, `${i + 1}.`, s); text(x + 7, top, r, s); top += s * 1.26; }); top += s * 0.28; });
  };
  return { out, line, rect, dot, text, tag, box, breaker, isolator, fuse, spd, earth, module, meter, head, table, values, list };
}
type Pen = ReturnType<typeof pen>;
const cableText = (c: Cable) => (c.runs > 1 ? `${c.runs} runs of ${c.text}` : c.text);

// The border with its zones (columns 1 to 8, rows A to F, to say where something is), and the title block along the bottom.
function frame(p: Pen, plan: Plan, o: SldInfo, title: string, sheet: number, of: number) {
  p.rect(6, 6, W - 12, H - 12, { w: 0.25 }); p.rect(L, T, R - L, B - T, { w: 0.8 });
  for (let i = 0; i < 8; i++) { const w = (R - L) / 8, x = L + i * w; for (const y of [6, B]) { if (i) p.line([x, y, x, y + 5], INK, 0.25); p.text(x + w / 2, y + 3.5, `${i + 1}`, 2.8, { a: 'm' }); } }
  for (let i = 0; i < 6; i++) { const h = (B - T) / 6, y = T + i * h; for (const x of [6, R]) { if (i) p.line([x, y, x + 5, y], INK, 0.25); p.text(x + 2.5, y + h / 2 + 1, 'ABCDEF'[i], 2.8, { a: 'm' }); } }
  const cell = (x: number, y: number, w: number, h: number, k: string, v: string, s = 3.8, fill?: string, c?: string) => {
    p.rect(x, y, w, h, { w: 0.35, fill }); p.text(x + 1.8, y + 3.5, k, 2.9, { c: GREY, max: w - 3 });
    const rows = h > 13 ? wrapText(v, w - 3.6, s, 2) : [v]; rows.forEach((r, i) => p.text(x + 1.8, h < 10 ? y + 8.1 : h > 13 ? y + 7.9 + i * (s + 0.7) : y + h - 3.1, r, s, { b: true, c, max: w - 3.6 }));
  };
  // who makes the drawing
  const { name, phone, email, address, logo } = o.company, reach = [phone, email].filter(Boolean).join(' · ');
  if (logo) p.out.push({ t: 'i', x: 14, y: TB + 3, w: 42, h: 17 });
  if (logo) wrapText(name, 56, 4.2, 2).forEach((r, i) => p.text(60, TB + 10 + i * 5.4, r, 4.2, { b: true, max: 56 })); else wrapText(name, 100, 5.4, 2).forEach((r, i) => p.text(14, TB + 10 + i * 6.6, r, 5.4, { b: true, max: 101 }));
  [reach, ...(address ? wrapText(address, 101, 3.5, 2) : [])].filter(Boolean).forEach((r, i) => p.text(14, TB + 25.6 + i * 4.7, r, 3.5, { c: GREY, max: 101 }));
  // what it shows
  cell(118, TB, 108, 12, 'Project', o.project, 4.2); cell(118, TB + 12, 108, 14, 'Client and site', [o.client, o.place].filter(Boolean).join(', ') || '-', 3.6);
  cell(118, TB + 26, 108, 12, 'DISCOM, consumer no., sanctioned load', [o.discom, o.consumer, o.load].filter(Boolean).join(', ') || '-');
  cell(226, TB, 91, 14, 'Drawing', '', 4.6); p.text(227.8, TB + 10, title.toUpperCase(), 5, { b: true, max: 87.4 }); cell(226, TB + 14, 91, 12, 'Plant', `${n2(plan.kwp)} kWp DC, ${n1(plan.kw)} kW AC`, 4.2);
  cell(226, TB + 26, 38, 12, 'Drawing no.', o.no); cell(264, TB + 26, 15, 12, 'Revision', o.rev); cell(279, TB + 26, 18, 12, 'Sheet', `${sheet} of ${of}`); cell(297, TB + 26, 20, 12, 'Scale, size', 'None, A3');
  // who answers for it
  cell(317, TB, 46, 9.5, 'Date', o.date); cell(317, TB + 9.5, 46, 9.5, 'Drawn by', o.drawn); cell(317, TB + 19, 46, 9.5, 'Checked by', o.checked);
  cell(317, TB + 28.5, 46, 9.5, 'Status', o.valuesOk ? 'For approval' : 'Preliminary', 4, o.valuesOk ? '#e3f1e8' : '#ffedcc', o.valuesOk ? '#0f5c2c' : '#7a4200');
  cell(363, TB, 46, 19, 'Approved by, signature', ''); cell(363, TB + 19, 46, 19, 'DISCOM or inspector, signature', '');
  p.line([L, TB, R, TB], INK, 0.8);
}

export function drawSld(plan: Plan, o: SldInfo): Sheet[] {
  const p = pen(), { inv, el } = plan, K = inv.length, ht = plan.supply === 'ht', ph = el.phase === 1 ? '1 phase' : '3 phase', pole = el.phase === 1 ? '2P' : '4P', ct = plan.mainAmps > 100;
  const list = inv.flatMap((v) => v.groups.map((g, i) => ({ v, g, first: !i }))), short = list.length <= 9, names = new Map(plan.mods.map((u) => [u.m.id, u]));
  const one = K === 1 && list.length <= 3 && plan.mods.length === 1, perSheet = 26, pages = one ? 1 : short ? 2 : 2 + Math.ceil(list.length / perSheet), more = one ? '' : `, see sheet ${short ? 2 : 3}`;
  frame(p, plan, o, 'Single line diagram', 1, pages);
  p.text(X0, 20.8, 'SINGLE LINE DIAGRAM', 6.4, { b: true }); p.text(X0, 27.4, `${n2(plan.kwp)} kWp DC / ${n1(plan.kw)} kW AC grid-connected solar plant`, 4.6, { max: 250 });

  // ---- the diagram: one row for each inverter, up to four; more are said to be alike ----
  const shown: (number | null)[] = K <= 4 ? inv.map((_, i) => i) : [0, 1, null, K - 1], N = shown.length, pitch = Math.min(56, 182 / N), mid = !one ? 121 : ht ? 98 : 84;
  const cy = (i: number) => mid + (i - (N - 1) / 2) * pitch, last = cy(N - 1), pits = one ? last + 37 : 223, single = K === 1, up = 20, low = up + 2.8; // up = half the height of a box, low = the earth wire under it
  const dcE = 93, acE = 201.5, bus = 237, endAc = 267; // earth wires of the DC and the AC side, busbar and right side of the ACDB
  const label = (x: number, y: number, ...t: string[]) => t.forEach((v, i) => p.text(x, y - 4.7 - (t.length - 1 - i) * 4, v, 3.7, { a: 'm' })); // above a symbol
  p.box(205, cy(0) - up, endAc - 205, last - cy(0) + 2 * up, 'ACDB', `${el.vac} V`);
  shown.forEach((k, i) => {
    const y = cy(i);
    if (k === null) {
      for (const x of [50, 120, 172]) for (const d of [-4, 0, 4]) p.dot(x, y - 5 + d, GREY, 0.8);
      const from = 3, to = K - 1; p.text(147, y + 8, (from === to ? 'Inverter 3 in the same way' : `Inverters ${from} to ${to} in the same way`) + more, 4.6, { a: 'm', b: true, c: GREY, max: 103 });
      p.line([196, y, bus, y], AC, 0.45, true); return;
    }
    const v = inv[k], line = (q: number[], c: string) => p.line(q, c, 0.6);
    // panels
    p.box(X0, y - up, 66, 2 * up, `PV ARRAY ${v.n}`, `${n2(v.kwp)} kWp`);
    const m = y - 7.2; p.module(20, m - 2.8); line([29, m, 32, m], DC); p.module(32, m - 2.8); line([41, m, 43.5, m], DC); for (const d of [45.5, 48, 50.5]) p.dot(d, m, DC, 0.6); line([52.5, m, 55, m], DC); p.module(55, m - 2.8);
    line([64, m, 76, m, 76, y, plan.dcdb ? 97 : 153, y], DC);
    const st = stringText(v.groups), fit = st.length > 3 ? [...st.slice(0, 2), `and ${st.length - 2} more kinds${more}`] : st;
    fit.forEach((t, q) => p.text(20, y + 2.6 + q * 4.6, t, 3.9, { max: q ? 60 : 53 }));
    const kinds = [...new Set(v.groups.map((g) => g.moduleId))].map((id) => names.get(id)!.m); p.text(20, y + 17.2, kinds.length === 1 ? `${v.modules} × ${kinds[0].name}` : `${v.modules} panels of ${kinds.length} types`, 3.7, { c: GREY, max: 60 });
    // DC box
    if (plan.dcdb) {
      p.box(97, y - up, 46, 2 * up, `DCDB ${v.n}`, `${el.vmax} V`);
      line([97, y, 153, y], DC); p.fuse(107.5, y, DC); p.isolator(123.5, y, DC); p.dot(135.5, y, DC); line([135.5, y, 135.5, y + 3.5], DC); p.spd(135.5, y + 3.5, DC); p.line([135.5, y + 10.5, 135.5, y + low], PE, 0.5, true);
      label(107.5, y + 0.6, 'Fuse', `${plan.fuse} A gPV`); label(123.5, y + 0.2, 'Isolator'); p.text(131.5, y + 8.8, 'SPD type II', 3.7, { a: 'e' }); p.text(100, y + 17.2, `${v.strings} string${v.strings === 1 ? '' : 's'} in`, 3.7, { c: GREY });
    }
    // inverter
    p.box(153, y - up, 38, 2 * up, `INVERTER ${v.n}`); p.rect(162, y - 9.6, 20, 11.6, { w: 0.5, fill: WHITE }); line([153, y, 162, y], DC); line([182, y, 191, y], AC); p.line([162, y + 2, 182, y - 9.6], INK, 0.4);
    line([164, y - 7, 169, y - 7], DC); line([164, y - 5.4, 169, y - 5.4], DC); line([173.8, y - 0.9, 174.7, y - 2.1, 175.6, y - 2.1, 176.5, y - 0.9, 177.4, y + 0.3, 178.3, y + 0.3, 179.2, y - 0.9], AC);
    p.text(172, y + 7.6, `${n1(plan.kw / K)} kW`, 4.6, { b: true, a: 'm' }); p.text(172, y + 12.6, `${el.vac} V, ${ph}`, 3.7, { a: 'm', max: 35 }); p.text(172, y + 17.2, `${v.mppts} of ${el.mppt} MPPT`, 3.7, { a: 'm', max: 35 });
    // to the ACDB
    line([191, y, single ? endAc : bus, y], AC); p.breaker(219, y, AC); label(219, y, breakerName(plan.invBreaker), `${plan.invBreaker} A ${pole}`);
    // earth: panels and DC box to the left wire, inverter to the right one
    const g = y + low; p.line([50, y + up, 50, g, dcE, g], PE, 0.5, true); if (plan.dcdb) p.line([135.5, g, dcE, g], PE, 0.5, true); p.dot(dcE, g, PE, 0.9);
    p.line([172, y + up, 172, g, acE, g], PE, 0.5, true); p.dot(acE, g, PE, 0.9);
  });
  p.line([dcE, cy(0) + low, dcE, pits], PE, 0.5, true); p.line([acE, cy(0) + low, acE, pits], PE, 0.5, true);
  p.tag(plan.dcdb ? 87.3 : 120, cy(0), 'C1'); p.tag(195.5, cy(0), 'C2');
  // ACDB: busbar, main breaker, surge protection
  if (!single) { p.line([bus, cy(0) - 6, bus, last + 4], AC, 1.3); p.line([bus, mid, endAc, mid], AC, 0.9); p.breaker(252.5, mid, AC); label(252.5, mid, breakerName(plan.mainBreaker), `${plan.mainBreaker} A ${pole}`); for (let i = 0; i < N; i++) if (shown[i] !== null) p.dot(bus, cy(i), AC, 1.3); }
  else p.dot(bus, mid, AC);
  p.line([bus, last, bus, last + 5], AC, 0.6); p.spd(bus, last + 5, AC); p.line([bus, last + 12, bus, last + low, acE, last + low], PE, 0.5, true); p.text(bus + 4, last + 9.4, 'SPD type II'); p.text(bus + 4, last + 13.8, el.phase === 1 ? '1P + N' : '3P + N');
  // generation meter, main panel, net meter, grid
  p.line([endAc, mid, 307, mid], AC, 0.9); p.meter(284, mid); ['Solar generation', 'meter', ...(ct ? ['with CT'] : [])].forEach((t, i) => p.text(284, mid + 11.6 + i * 4.4, t, 3.7, { a: 'm' })); p.tag(300, mid, 'C3');
  const g = 389, name = el.phase === 1 ? 'MAIN BOARD' : 'MAIN LT PANEL'; p.box(307, mid - 27, 97, 52, name); p.text(312.5 + textWidth(name, 4.2, true), mid - 21.7, 'existing', 3.7, { c: GREY });
  p.line([307, mid, 332, mid], AC, 0.9); p.breaker(319.5, mid, AC); label(319.5, mid, 'Solar feeder', `${plan.mainBreaker} A ${pole}`); p.line([332, mid, 399, mid], INK, 1.5);
  for (const x of [344, 366]) { p.line([x, mid, x, mid + 34], INK, 0.5); p.breaker(x, mid + 13, INK, true); p.dot(x, mid, INK); p.line([x - 1.8, mid + 30.8, x, mid + 34, x + 1.8, mid + 30.8], INK, 0.5); } p.text(355, mid + 39.5, 'Loads of the site', 4.2, { a: 'm', b: true });
  const net = mid - (ht ? 58.5 : 41), grid = net - 19; p.line([g, mid, g, grid], INK, 0.8); p.dot(g, mid, INK); p.breaker(g, mid - 11.5, INK, true);
  const left = (y: number, a: string, ...rest: string[]) => { p.text(377, y, a, 4.2, { a: 'e', b: true, max: 92 }); rest.filter(Boolean).forEach((t, i) => p.text(377, y + 4.8 * (i + 1), t, 3.7, { a: 'e', c: GREY, max: 92 })); };
  p.rect(g - 9, net - 6.5, 18, 13, { w: 0.5, fill: WHITE }); p.text(g, net - 0.2, 'kWh', 4.2, { a: 'm', b: true }); p.line([g - 5.5, net + 3.2, g + 5.5, net + 3.2], INK, 0.4); for (const s of [-1, 1]) p.line([g + s * 3.9, net + 2.1, g + s * 5.5, net + 3.2, g + s * 3.9, net + 4.3], INK, 0.4);
  left(net - 0.6, 'Net meter, both directions', ht ? 'with CT and PT, by the DISCOM' : ct ? 'with CT, by the DISCOM' : 'by the DISCOM');
  if (ht) { p.out.push({ t: 'c', x: g, y: mid - 35, r: 5, c: INK, w: 0.6, fill: WHITE }, { t: 'c', x: g, y: mid - 42, r: 5, c: INK, w: 0.6 }); left(mid - 39.4, 'Transformer of the site', '11 kV / 433 V, existing'); }
  p.line([g - 8, grid, g + 8, grid], INK, 1.5); for (const x of [g - 5, g, g + 5]) p.line([x, grid, x - 2.6, grid - 4.4], INK, 0.5);
  left(grid - 1.6, o.discom ? `Grid of ${o.discom}` : 'Grid of the DISCOM', ht ? '11 kV, 3 phase, 50 Hz' : `${el.vac} V, ${ph}, 50 Hz`);

  // earth pits and lightning arrester
  const pit = (x: number, name: string, what: string, t: string, max: number) => { p.earth(x, pits); p.tag(x - 9, pits + 1, t); p.text(x + 6, pits + 0.8, name, 4.1, { b: true, c: PE, max }); p.text(x + 6, pits + 5.4, what, 3.6, { max }); };
  pit(dcE, 'Earth pit: DC side', 'panel frames, structure, DC surge protection', 'E1', 86); pit(acE, 'Earth pit: AC side', 'inverters, ACDB, AC surge protection', 'E2', 60);
  if (plan.la) { const x = 30.2; pit(x, 'Earth pit: arrester', 'separate from the others', 'E3', 43); p.line([x, pits, x, pits - 5.4], PE, 0.6); p.line([x, pits - 5.4, x, pits - 9.8], INK, 0.9); p.line([x - 1.9, pits - 7.4, x, pits - 10.2, x + 1.9, pits - 7.4], INK, 0.5); p.text(x + 6, pits - 5, 'Lightning arrester', 4.1, { b: true }); }
  // legend
  { const y = one ? pits + 16.6 : 241.2; let x = X0; p.line([X0, y - 7, X1, y - 7], RULE, 0.25); const item = (w: number, t: string, f: (x: number) => void) => { f(x); p.text(x + w, y + 1.3, t, 3.8); x += w + textWidth(t, 3.8) + 8; };
    p.text(x, y + 1.3, 'LEGEND', 4.2, { b: true }); x += 26; item(12, 'DC cable', (q) => p.line([q, y, q + 9.5, y], DC, 0.6)); item(12, 'AC cable', (q) => p.line([q, y, q + 9.5, y], AC, 0.6)); item(12, 'Earth wire', (q) => p.line([q, y, q + 9.5, y], PE, 0.5, true));
    item(11.5, 'Fuse', (q) => p.fuse(q + 4.5, y, INK)); item(13, 'Isolator', (q) => p.isolator(q + 5.4, y + 0.8, INK)); item(15, 'Circuit breaker', (q) => p.breaker(q + 6.5, y + 0.8, INK)); item(6.5, 'Surge protection (SPD)', (q) => p.spd(q + 2.1, y - 3.5, INK)); item(10, 'Earth', (q) => p.earth(q + 4, y - 1.4)); }

  // ---- lists: on the same sheet for one inverter, on sheet 2 for more ----
  const drop = (c: Cable) => (c.drop === null ? '-' : `${n2(c.drop)} %`), each = K > 1 ? 'Each inverter' : 'Inverter', len = (c: Cable) => `${n1(c.length)} m`, amps = (c: Cable) => `${n1(c.amps)} A`, main = el.phase === 1 ? 'ACDB to main board' : 'ACDB to main LT panel';
  const cables = (q: Pen, x: number, y: number, wide: number, rh: number, s: number) => q.table(x, y, 'CABLE SCHEDULE', wide, [{ h: 'No.', w: 10 }, { h: 'From, to', w: 53 }, { h: 'Cable', w: 78 }, { h: 'Length', w: 17, a: 'e' }, { h: 'Current', w: 19, a: 'e' }, { h: 'Voltage drop', w: 24, a: 'e' }], [
    ['C1', plan.dcdb ? 'Every string to DCDB, inverter' : 'Every string to its inverter', `${cableText(plan.dc)}, + and -`, len(plan.dc), amps(plan.dc), drop(plan.dc)],
    ['C2', `${each} to ACDB`, cableText(plan.c2), len(plan.c2), amps(plan.c2), drop(plan.c2)], ['C3', main, cableText(plan.c3), len(plan.c3), amps(plan.c3), drop(plan.c3)],
    ['E1', 'Frames, structure, DCDB to pit', 'GI strip 25 × 3 mm, frames 1C × 6 mm² Cu', 'at site', '', ''], ['E2', 'Inverters, ACDB to pit', 'GI strip by IS 3043, at least 25 × 3 mm', 'at site', '', ''],
    ...(plan.la ? [['E3', 'Lightning arrester to its pit', 'GI strip 25 × 3 mm or 16 mm² Al, own pipe', 'at site', '', '']] : []),
  ], rh, s);
  // the strings: one line for each kind, or for a large plant one line for all inverters that are alike
  const sc: { cols: Col[]; rows: string[][] } = short
    ? { cols: [{ h: 'Inverter', w: 18 }, { h: 'Roof, facing', w: 65 }, { h: 'Strings × panels', w: 32, a: 'e' }, { h: 'Panels', w: 18, a: 'e' }, { h: 'kWp', w: 22, a: 'e' }], rows: list.map(({ v, g, first }) => [first ? `${v.n}` : '', `${g.roof}, ${g.way.toLowerCase()}`, `${g.count} × ${g.each}`, `${g.count * g.each}`, n2((g.count * g.each * names.get(g.moduleId)!.m.watt) / 1000)]) }
    : { cols: [{ h: 'Inverter', w: 20 }, { h: 'Strings × panels', w: 68 }, { h: 'Panels', w: 18, a: 'e' }, { h: 'kWp', w: 22, a: 'e' }, { h: 'DC to AC', w: 22, a: 'e' }], rows: [] };
  if (!short) {
    const alike: { from: number; to: number; key: string; v: (typeof inv)[number] }[] = [];
    for (const v of inv) { const key = `${stringText(v.groups).join(' + ')}|${v.kwp.toFixed(2)}`, z = alike[alike.length - 1]; if (z?.key === key) z.to = v.n; else alike.push({ from: v.n, to: v.n, key, v }); }
    sc.rows = alike.map((a) => [a.from === a.to ? `${a.from}` : `${a.from} to ${a.to}`, stringText(a.v.groups).map((x) => x.replace(' strings', '').replace(' string', '').replace(/ panels?/, '')).join(' + '), `${a.v.modules}`, n2(a.v.kwp), n2(a.v.kwp / (plan.kw / K))]);
    if (sc.rows.length > 10) sc.rows = [...sc.rows.slice(0, 9), ['...', 'see sheet 3', '', '', '']];
  }
  const strings = (q: Pen, x: number, y: number, wide: number, rh: number, s: number) => q.table(x, y, 'STRING SCHEDULE', wide, sc.cols, sc.rows, rh, s);
  const plant: [string, string][] = [['Panels', `${plan.modules.toLocaleString('en-IN')}, ${n2(plan.kwp)} kWp`], ['Strings', `${inv.reduce((a, v) => a + v.strings, 0)}`], ['Inverters', `${K} × ${n1(plan.kw / K)} kW${o.inverter ? `, ${o.inverter}` : ''}`], ['DC to AC ratio', n2(plan.kwp / plan.kw)], ['Longest string', `${plan.longest} panels, at most ${plan.limits[1]}`],
    [`String Voc at ${n1(plan.tmin)} °C`, `${Math.round(plan.vocCold)} V, limit ${el.vmax} V`], ['String Vmp at 25 °C', `${Math.round(plan.vmp)} V, MPPT ${el.lo} to ${el.hi} V`], ['AC current of the plant', `${n1(plan.mainAmps)} A at ${el.vac} V`]];
  const panel = (u: (typeof plan.mods)[number]): [string, string][] => [['Voc, Isc', `${n2(u.e.voc)} V, ${n2(u.e.isc)} A`], ['Vmp, Imp', `${n2(u.e.vmp)} V, ${n2(u.e.imp)} A`], ['Voc change', `${n2(u.e.beta)} % per °C`]];
  const notes = [...(o.valuesOk ? [] : ['Preliminary: the panel and inverter values are typical ones. Compare them with the data sheets first.']), 'All work by the CEA safety and grid connection regulations in force, and by the rules of the DISCOM.',
    `AC cables: XLPE in air, rating factor ${n2(plan.factor)}. Voltage drop below 2 % on the DC side and on the AC side. Lengths are estimates: measure them at site.`, `Earth resistance of every pit 5 ohm or less. Separate pits for ${plan.la ? 'DC side, AC side and lightning arrester' : 'DC side and AC side'}.`,
    'Breaking capacity of the breakers to suit the fault level at site.', 'The inverters switch off when the grid fails (anti-islanding).'];
  const words = 'DCDB, ACDB = DC and AC distribution box. MPPT = input of the inverter with its own control. CT, PT = instrument transformers of the meter. gPV = fuse for solar strings.';
  const sheets: Sheet[] = [{ w: W, h: H, shapes: p.out }];
  if (one) {
    const y = pits + 24.6, end = TB - 3, a = Math.min(7, (end - y - 15.8) / (list.length + (plan.la ? 8 : 7))), b = Math.min(7, (end - y - 15.8) / 11); // the rows share the height that is left
    let e = cables(p, X0, y, 202, a, Math.min(3.7, a * 0.58)); strings(p, X0, e + 5, 202, a, Math.min(3.7, a * 0.58));
    e = p.values(227, y, 92, 'PLANT', plant, b, Math.min(3.7, b * 0.58)); p.values(227, e + 5, 92, fitText(`PANEL: ${plan.mods[0].m.name}`, 90, 4.2, true).v, panel(plan.mods[0]), b, Math.min(3.7, b * 0.58));
    p.list(327, y, X1 - 327, 'NOTES', notes, 3.7, end);
    return sheets;
  }
  // the cable sizes also stand next to the diagram, where they are looked for
  p.table(277, mid + 49, 'CABLES', 127, [{ h: 'No.', w: 11 }, { h: 'Cable', w: 85 }, { h: 'Length', w: 19, a: 'e' }], [['C1', `${cableText(plan.dc)}, + and -`, len(plan.dc)], ['C2', cableText(plan.c2), len(plan.c2)], ['C3', cableText(plan.c3), len(plan.c3)]], 7, 3.8);
  { const q = pen(), rx = 262, rw = X1 - rx; frame(q, plan, o, 'Schedules and data', 2, pages);
    const a = Math.min(8.6, 137 / ((plan.la ? 8 : 7) + sc.rows.length)), s = Math.min(4.2, a * 0.54); let y = cables(q, X0, 17, 234, a, s); y = strings(q, X0, y + 8, 234, a, s); q.list(X0, y + 8, 234, 'NOTES', [...notes, words], 4.2, TB - 2);
    y = q.values(rx, 17, rw, 'PLANT', plant, 8.4, 4.2); y = q.values(rx, y + 8, rw, `INVERTER: ${n1(plan.kw / K)} kW`, [['AC side', `${el.vac} V, ${ph}, 50 Hz`], ['AC current', `${n1(plan.invAmps)} A`], ['Highest DC voltage', `${el.vmax} V`], ['MPPT range', `${el.lo} to ${el.hi} V`], ['MPPT inputs', `${el.mppt}, ${el.per} string${el.per === 1 ? '' : 's'} each`]], 8.4, 4.2);
    for (const u of plan.mods.slice(0, 2)) y = q.values(rx, y + 8, rw, fitText(`PANEL: ${u.m.name}`, rw, 4.2, true).v, panel(u), 8.4, 4.2);
    if (plan.mods.length > 2) q.text(rx, y + 6, `and ${plan.mods.length - 2} more panel type${plan.mods.length > 3 ? 's' : ''}${more}`, 3.8, { c: GREY });
    sheets.push({ w: W, h: H, shapes: q.out }); }

  for (let i = 0; i < pages - 2; i++) {
    const q = pen(); frame(q, plan, o, 'List of strings', i + 3, pages);
    const part = list.slice(i * perSheet, (i + 1) * perSheet), end = q.table(X0, 16, 'LIST OF STRINGS: which panels go to which inverter', X1 - X0, [{ h: 'Inverter', w: 20 }, { h: 'Roof', w: 78 }, { h: 'Faces', w: 32 }, { h: 'Tilt', w: 17, a: 'e' }, { h: 'Panel', w: 74 }, { h: 'Strings', w: 20, a: 'e' }, { h: 'In each', w: 20, a: 'e' }, { h: 'Panels', w: 21, a: 'e' }, { h: 'kWp', w: 27, a: 'e' }, { h: 'Voc cold', w: 24, a: 'e' }, { h: 'Vmp', w: 22, a: 'e' }],
      part.map(({ v, g, first }, k) => { const u = names.get(g.moduleId)!, n = g.each * g.count; return [first || !k ? `${v.n}` : '', g.roof, g.way, `${n1(g.tilt)}°`, u.m.name, `${g.count}`, `${g.each}`, `${n}`, n2((n * u.m.watt) / 1000), `${Math.round(u.e.voc * (1 + (u.e.beta / 100) * (plan.tmin - 25)) * g.each)} V`, `${Math.round(u.e.vmp * g.each)} V`]; }), 7.6, 4);
    if (i === pages - 3) q.text(X0, end + 6, `Total: ${inv.reduce((a, v) => a + v.strings, 0)} strings, ${plan.modules.toLocaleString('en-IN')} panels, ${n2(plan.kwp)} kWp.`, 4.2, { b: true });
    if (i === pages - 3) q.text(X0, end + 11.4, `Voc cold = open circuit voltage of the string at ${n1(plan.tmin)} °C. All panels of one string lie on the same roof side, or on roofs that face the same way.`, 3.7, { c: GREY });
    sheets.push({ w: W, h: H, shapes: q.out });
  }
  return sheets;
}
