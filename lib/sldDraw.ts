// The single line diagram as a drawing on A3 sheets. Sheet 1 is the diagram with the cable list, the sheets after it list the strings.
import { fitText, INK, textWidth, wrapText, type Shape, type Sheet } from './pdfDraw';
import { breakerName, stringText, type Cable, type Plan } from './sld';

export type SldInfo = {
  company: { name: string; email?: string; phone?: string; address?: string; logo?: string };
  project: string; client: string; place: string; design: string; inverter: string;
  consumer: string; load: string; discom: string; no: string; rev: string; date: string; drawn: string; checked: string;
  valuesOk: boolean; // the module and inverter values were checked against their data sheets
};
const DC = '#b3261e', AC = '#1d4ed8', PE = '#15803d', GREY = '#5b6573', PALE = '#c3cad3', TINT = '#f2f4f7';
const W = 420, H = 297, M = 8, RX = 318, BY = 226; // frame, start of the right column, start of the lists below
const n1 = (v: number) => v.toLocaleString('en-IN', { maximumFractionDigits: 1 }), n2 = (v: number) => v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function pen() {
  const out: Shape[] = [];
  const line = (p: number[], c = INK, w = 0.35, dash = false) => out.push({ t: 'l', p, c, w, dash });
  const rect = (x: number, y: number, w: number, h: number, o: { c?: string; w?: number; fill?: string; dash?: boolean } = {}) => out.push({ t: 'l', p: [x, y, x + w, y, x + w, y + h, x, y + h], close: true, c: o.c, w: o.w ?? 0.3, fill: o.fill, dash: o.dash });
  const dot = (x: number, y: number, c: string, r = 0.7) => out.push({ t: 'c', x, y, r, c, w: 0, fill: c });
  // max = the text is made smaller or cut to stay inside this width
  const text = (x: number, y: number, v: string, s = 2.2, o: { b?: boolean; a?: 'm' | 'e'; c?: string; max?: number } = {}) => { const t = o.max ? fitText(v, o.max, s, o.b) : { v, s }; out.push({ t: 't', x, y, v: t.v, s: t.s, b: o.b, a: o.a, c: o.c }); };
  const tag = (x: number, y: number, v: string) => { out.push({ t: 'c', x, y, r: 2.7, c: INK, w: 0.25, fill: '#ffffff' }); text(x, y + 0.75, v, 2.2, { a: 'm', b: true }); };
  // switchgear: "v" draws it upright
  const breaker = (x: number, y: number, c: string, v = false, bg = TINT) => {
    if (v) { rect(x - 1.8, y - 4, 3.6, 8, { w: 0, fill: bg }); line([x, y - 5, x, y - 3], c); line([x, y + 5, x, y + 3], c); line([x, y + 3, x - 2.6, y - 2.6], c, 0.5); line([x - 0.9, y - 3.9, x + 0.9, y - 2.1], c); line([x + 0.9, y - 3.9, x - 0.9, y - 2.1], c); }
    else { rect(x - 4, y - 1.8, 8, 3.6, { w: 0, fill: bg }); line([x - 5, y, x - 3, y], c); line([x + 5, y, x + 3, y], c); line([x - 3, y, x + 2.6, y - 2.6], c, 0.5); line([x + 2.1, y - 0.9, x + 3.9, y + 0.9], c); line([x + 2.1, y + 0.9, x + 3.9, y - 0.9], c); }
  };
  const isolator = (x: number, y: number, c: string, bg = TINT) => { rect(x - 3, y - 1.8, 6, 3.6, { w: 0, fill: bg }); line([x - 4, y, x - 2.4, y], c); line([x + 4, y, x + 2.4, y], c); line([x - 2.4, y, x + 2, y - 2.6], c, 0.5); line([x + 2.4, y - 1, x + 2.4, y + 1], c, 0.5); };
  const fuse = (x: number, y: number, c: string) => { rect(x - 3.4, y - 1.2, 6.8, 2.4, { c, fill: '#ffffff' }); line([x - 3.4, y, x + 3.4, y], c); };
  const spd = (x: number, y: number, c: string) => { rect(x - 1.6, y, 3.2, 5.4, { c, fill: '#ffffff' }); line([x, y, x, y + 3.4], c); out.push({ t: 'l', p: [x - 0.9, y + 2.6, x + 0.9, y + 2.6, x, y + 4.2], close: true, c, w: 0, fill: c }); line([x - 1, y + 4.4, x + 1, y + 4.4], c); };
  const earth = (x: number, y: number) => { line([x - 3, y, x + 3, y], PE, 0.5); line([x - 1.9, y + 1.1, x + 1.9, y + 1.1], PE, 0.5); line([x - 0.8, y + 2.2, x + 0.8, y + 2.2], PE, 0.5); };
  const module = (x: number, y: number) => { rect(x, y, 7, 4.4, { c: DC, fill: '#ffffff' }); line([x, y, x + 2.6, y + 2.2, x, y + 4.4], DC, 0.25); };
  const table = (x: number, y: number, title: string, cols: { h: string; w: number; a?: 'e' }[], rows: string[][], rh = 5) => {
    text(x, y + 3.4, title, 2.7, { b: true }); let top = y + 5; const wide = cols.reduce((a, c) => a + c.w, 0);
    rect(x, top, wide, rh, { c: PALE, w: 0, fill: TINT });
    [cols.map((c) => c.h), ...rows].forEach((r, i) => {
      let cx = x; line([x, top, x + wide, top], PALE, 0.2);
      cols.forEach((c, k) => { text(c.a ? cx + c.w - 1.4 : cx + 1.4, top + rh / 2 + 0.8, r[k] ?? '', 2.15, { a: c.a, b: !i || !k, max: c.w - 2.8 }); cx += c.w; }); top += rh;
    });
    line([x, top, x + wide, top], PALE, 0.2); let cx = x; for (const c of [{ w: 0 }, ...cols]) { cx += c.w; line([cx, y + 5, cx, top], PALE, 0.2); }
    return top;
  };
  return { out, line, rect, dot, text, tag, breaker, isolator, fuse, spd, earth, module, table };
}
type Pen = ReturnType<typeof pen>;
const cableText = (c: Cable) => (c.runs > 1 ? `${c.runs} runs of ${c.text}` : c.text);

function frame(p: Pen, plan: Plan, o: SldInfo, title: string, sheet: number, of: number) {
  p.rect(M, M, W - 2 * M, H - 2 * M, { w: 0.6 });
  // title block, bottom right
  const x = RX, y = 208, w = W - M - RX, half = w / 2; p.rect(x, y, w, H - M - y, { w: 0.5, fill: '#ffffff' });
  const cell = (cx: number, cy: number, cw: number, ch: number, k: string, v: string, big = false) => {
    p.rect(cx, cy, cw, ch, { w: 0.25 }); p.text(cx + 1.6, cy + 2.9, k, 1.9, { c: GREY });
    const size = big ? 3.4 : 2.5, rows = ch > 10 ? wrapText(v, cw - 3.2, size, 2) : [v]; rows.forEach((r, i) => p.text(cx + 1.6, cy + 6.6 + i * (size + 0.7), r, size, { b: true, max: cw - 3.2 }));
  };
  if (o.company.logo) p.out.push({ t: 'i', x: x + 2, y: y + 1.8, w: 32, h: 12.4 }); // the logo already carries the name
  const tx = o.company.logo ? x + 37 : x + 2, tw = x + w - tx - 2;
  p.text(tx, y + 5, o.company.name, 3.2, { b: true, max: tw });
  const reach = [o.company.phone, o.company.email].filter(Boolean).join(' · '); if (reach) p.text(tx, y + 8.6, reach, 2, { c: GREY, max: tw });
  if (o.company.address) wrapText(o.company.address, tw, 1.9, 2).forEach((r, i) => p.text(tx, y + (reach ? 11.8 : 8.6) + i * 2.6, r, 1.9, { c: GREY }));
  cell(x, y + 17, w, 8.5, 'Project', o.project); cell(x, y + 25.5, w, 11.5, 'Client and site', [o.client, o.place].filter(Boolean).join(', ') || '-');
  cell(x, y + 37, w, 9, 'Drawing', title, true);
  cell(x, y + 46, half, 8.5, 'Drawing no.', o.no); cell(x + half, y + 46, half / 2, 8.5, 'Revision', o.rev); cell(x + half * 1.5, y + 46, half / 2, 8.5, 'Sheet', `${sheet} of ${of}`);
  cell(x, y + 54.5, half / 2, 9, 'Date', o.date); cell(x + half / 2, y + 54.5, half / 2, 9, 'Scale, paper', 'None, A3'); cell(x + half, y + 54.5, half / 2, 9, 'Drawn by', o.drawn); cell(x + half * 1.5, y + 54.5, half / 2, 9, 'Checked by', o.checked);
  cell(x, y + 63.5, half, H - M - y - 63.5, 'Approved by, signature', ''); cell(x + half, y + 63.5, half, H - M - y - 63.5, 'DISCOM or inspector, signature', '');
}

export function drawSld(plan: Plan, o: SldInfo): Sheet[] {
  const p = pen(), { inv, el } = plan, K = inv.length, kva = `${n1(plan.kw)} kW AC`, ph = el.phase === 1 ? '1 phase' : '3 phase', pole = el.phase === 1 ? '2P' : '4P', ct = plan.mainAmps > 100;
  const rowsPerSheet = 50, list = inv.flatMap((v) => v.groups.map((g, i) => ({ v, g, first: !i }))), short = list.length <= 9, pages = short ? 1 : 1 + Math.ceil(list.length / rowsPerSheet), // a short list of strings stands on sheet 1 
    names = new Map(plan.mods.map((u) => [u.m.id, u])), more = short ? '' : ', see sheet 2';
  frame(p, plan, o, 'Single line diagram', 1, pages);
  p.line([RX, M, RX, 208], INK, 0.5); p.line([M, BY, RX, BY], INK, 0.5);
  p.text(14, 17.5, `${n2(plan.kwp)} kWp DC / ${kva} grid-connected solar plant`, 4.2, { b: true, max: 296 });

  // ---- the diagram: one row for each inverter, up to four; more are said to be alike ----
  const mid = 99, shown: (number | null)[] = K <= 4 ? inv.map((_, i) => i) : [0, 1, null, K - 1], N = shown.length, cy = (i: number) => mid + (i - (N - 1) / 2) * 36, last = cy(N - 1), low = last + 18, bus = 204;
  const single = K === 1, mainX = 226;
  p.rect(180, cy(0) - 15, 46, last - cy(0) + 30, { w: 0.4, fill: TINT }); p.text(203, cy(0) - 10.6, 'ACDB', 2.8, { b: true, a: 'm' });
  shown.forEach((k, i) => {
    const y = cy(i);
    if (k === null) {
      for (const x of [41, 101, 147]) for (const d of [-3, 0, 3]) p.dot(x, y + d, GREY, 0.6);
      const from = 3, to = K - 1; p.text(125, y + 9, (from === to ? 'Inverter 3 in the same way' : `Inverters ${from} to ${to} in the same way`) + more, 2.5, { a: 'm', c: GREY });
      p.line([174, y, 180, y], AC, 0.35, true); return;
    }
    const v = inv[k], dcX = plan.dcdb ? 84 : 134;
    // panels
    p.rect(14, y - 15, 54, 30, { w: 0.4 }); p.text(16.5, y - 10.6, `PV array ${v.n}`, 2.6, { b: true }); p.text(65.5, y - 10.6, `${n2(v.kwp)} kWp`, 2.6, { b: true, a: 'e' });
    p.module(17, y - 8.2); p.line([24, y - 6, 27, y - 6], DC); p.module(27, y - 8.2); p.line([34, y - 6, 36, y - 6], DC); for (const d of [37.5, 39.5, 41.5]) p.dot(d, y - 6, DC, 0.4); p.line([43, y - 6, 45, y - 6], DC); p.module(45, y - 8.2);
    p.line([52, y - 6, 62, y - 6, 62, y, dcX, y], DC, 0.45);
    const st = stringText(v.groups), fit = st.length > 3 ? [...st.slice(0, 2), `and ${st.length - 2} more kinds${more}`] : st;
    fit.forEach((t, q) => p.text(17, y + 0.6 + q * 3.7, t, 2.3, { max: 43 }));
    const kinds = [...new Set(v.groups.map((g) => g.moduleId))].map((id) => names.get(id)!.m); p.text(17, y + 12.4, kinds.length === 1 ? `${v.modules} × ${kinds[0].name}` : `${v.modules} panels of ${kinds.length} types`, 2.2, { c: GREY, max: 48 });
    // DC box
    if (plan.dcdb) {
      p.rect(84, y - 15, 34, 30, { w: 0.4, fill: TINT }); p.text(101, y - 10.6, `DCDB ${v.n}`, 2.6, { b: true, a: 'm' });
      p.line([84, y, 134, y], DC, 0.45); p.fuse(92, y, DC); p.isolator(102, y, DC); p.dot(112, y, DC); p.line([112, y, 112, y + 3], DC); p.spd(112, y + 3, DC); p.line([112, y + 8.4, 112, low - (last - y)], PE);
      p.text(92, y - 6, 'Fuse', 2, { a: 'm' }); p.text(92, y - 3.4, `${plan.fuse} A gPV`, 2, { a: 'm' }); p.text(103, y - 3.8, 'Isolator', 2, { a: 'm' });
      p.text(109.6, y + 5.6, 'SPD type II', 2, { a: 'e' }); p.text(109.6, y + 8.4, `${el.vmax} V DC`, 2, { a: 'e' }); p.text(86, y + 12.4, `${v.strings} string${v.strings === 1 ? '' : 's'} in`, 2, { c: GREY });
    }
    // inverter
    p.rect(134, y - 15, 26, 30, { w: 0.4 }); p.text(147, y - 10.6, `Inverter ${v.n}`, 2.6, { b: true, a: 'm' }); p.rect(140, y - 7, 14, 11, { w: 0.4, fill: '#ffffff' }); p.line([140, y + 4, 154, y - 7]);
    p.line([142, y - 4.6, 146, y - 4.6], DC, 0.45); p.line([142, y - 3.4, 146, y - 3.4], DC, 0.45); p.line([148.2, y + 1.6, 148.9, y + 0.7, 149.6, y + 0.7, 150.3, y + 1.6, 151, y + 2.5, 151.7, y + 2.5, 152.4, y + 1.6], AC, 0.45);
    p.text(147, y + 8.4, `${n1(plan.kw / K)} kW`, 2.6, { b: true, a: 'm' }); p.text(147, y + 12, `${el.vac} V, ${ph}, ${v.mppts} of ${el.mppt} MPPT`, 1.9, { a: 'm', max: 25 });
    // to the ACDB
    p.line([160, y, single ? mainX : bus, y], AC, 0.45); p.breaker(190, y, AC); p.text(190, y - 6.2, breakerName(plan.invBreaker), 2, { a: 'm' }); p.text(190, y - 3.6, `${plan.invBreaker} A ${pole}`, 2, { a: 'm' });
    // earth: panels and DC box to the left line, inverter to the right one
    const g = y + 18; p.line([60, y + 15, 60, g, 78, g], PE, 0.35, true); if (plan.dcdb) p.line([112, g, 78, g], PE, 0.35, true); p.dot(78, g, PE, 0.6);
    p.line([147, y + 15, 147, g, 173, g], PE, 0.35, true); p.dot(173, g, PE, 0.6);
  });
  const tagY = cy(0); p.tag(plan.dcdb ? 73 : 100, tagY, 'C1'); p.tag(166.5, tagY, 'C2');
  p.line([78, cy(0) + 18, 78, 193], PE, 0.45, true); p.line([173, cy(0) + 18, 173, 193], PE, 0.45, true);
  // ACDB: busbar, main breaker, surge protection
  if (!single) { p.line([bus, cy(0) - 6, bus, last + 3], AC, 1); p.line([bus, mid, mainX, mid], AC, 0.6); p.breaker(215, mid, AC); p.text(215, mid - 6.2, breakerName(plan.mainBreaker), 2, { a: 'm' }); p.text(215, mid - 3.6, `${plan.mainBreaker} A ${pole}`, 2, { a: 'm', max: 20 }); for (let i = 0; i < N; i++) if (shown[i] !== null) p.dot(bus, cy(i), AC, 0.9); }
  else p.dot(bus, mid, AC);
  p.line([bus, last, bus, last + 4], AC); p.spd(bus, last + 4, AC); p.line([bus, last + 9.4, bus, low, 173, low], PE, 0.35, true); p.text(bus + 3, last + 6.6, 'SPD type II', 2); p.text(bus + 3, last + 9.4, el.phase === 1 ? '1P + N' : '3P + N', 2);
  // generation meter, main panel, net meter, grid
  p.line([mainX, mid, 236, mid], AC, 0.6); p.rect(236, mid - 5, 14, 10, { w: 0.4, fill: '#ffffff' }); p.text(243, mid + 1, 'kWh', 3, { a: 'm', b: true }); ['Solar generation', 'meter', ...(ct ? ['with CT'] : [])].forEach((t, i) => p.text(243, mid + 9 + i * 2.9, t, 2.1, { a: 'm' }));
  p.line([250, mid, 264, mid], AC, 0.6); p.tag(257, mid, 'C3');
  p.rect(264, mid - 22, 48, 44, { w: 0.4, fill: TINT }); p.text(267, mid - 17, el.phase === 1 ? 'Main board' : 'Main LT panel', 2.8, { b: true }); p.text(267, mid - 13.4, 'of the site (existing)', 2.1, { c: GREY });
  p.line([264, mid, 280, mid], AC, 0.6); p.breaker(272, mid, AC); p.text(272, mid - 6.2, 'Solar feeder', 2, { a: 'm' }); p.text(272, mid - 3.6, `${plan.mainBreaker} A ${pole}`, 2, { a: 'm' }); p.line([280, mid, 309, mid], INK, 1.1);
  for (const x of [288, 300]) { p.line([x, mid, x, mid + 31], INK); p.breaker(x, mid + 11, INK, true); p.dot(x, mid, INK); p.line([x - 1.4, mid + 28.4, x, mid + 31, x + 1.4, mid + 28.4], INK); } p.text(294, mid + 35, 'Loads of the site', 2.4, { a: 'm', b: true });
  p.line([304, mid, 304, 32], INK, 0.6); p.dot(304, mid, INK); p.breaker(304, mid - 11, INK, true);
  const left = (y: number, a: string, ...more: string[]) => { p.text(294, y, a, 2.4, { a: 'e', b: true, max: 66 }); more.filter(Boolean).forEach((t, i) => p.text(294, y + 3.3 * (i + 1), t, 2.1, { a: 'e', c: GREY, max: 66 })); };
  const net = plan.supply === 'ht' ? 47 : 58; p.rect(297, net - 5, 14, 10, { w: 0.4, fill: '#ffffff' }); p.text(304, net - 0.4, 'kWh', 2.7, { a: 'm', b: true }); p.line([300, net + 2.2, 308, net + 2.2], INK, 0.3); p.line([301.2, net + 1.4, 300, net + 2.2, 301.2, net + 3], INK, 0.3); p.line([306.8, net + 1.4, 308, net + 2.2, 306.8, net + 3], INK, 0.3);
  left(net - 0.6, 'Net meter, both directions', plan.supply === 'ht' ? 'with CT and PT, by the DISCOM' : ct ? 'with CT, by the DISCOM' : 'by the DISCOM');
  if (plan.supply === 'ht') { p.out.push({ t: 'c', x: 304, y: 68.6, r: 3.7, c: INK, w: 0.45, fill: '#ffffff' }, { t: 'c', x: 304, y: 63.6, r: 3.7, c: INK, w: 0.45 }); left(65.6, 'Transformer of the site', '11 kV / 433 V (existing)'); }
  p.line([298, 32, 310, 32], INK, 1.1); for (const x of [300, 304, 308]) p.line([x, 32, x - 2, 28.4], INK, 0.4);
  left(30.6, o.discom ? `Grid of ${o.discom}` : 'Grid of the DISCOM', plan.supply === 'ht' ? '11 kV, 3 phase, 50 Hz' : `${el.vac} V, ${ph}, 50 Hz`, [o.consumer && `Consumer no. ${o.consumer}`, o.load && `sanctioned load ${o.load}`].filter(Boolean).join(', '));

  // earth pits and lightning arrester
  const pit = (x: number, name: string, what: string, t: string) => { p.earth(x, 193); p.text(x + 5, 194.2, name, 2.4, { b: true, c: PE }); p.text(x + 5, 197.6, what, 2.1, { max: 60 }); p.tag(x - 6.5, 193.6, t); };
  pit(78, 'Earth pit: DC side', 'panel frames, structure, DC surge protection', 'E1'); pit(173, 'Earth pit: AC side', 'inverters, ACDB, AC surge protection', 'E2');
  if (plan.la) { const y = 182; p.line([22, y + 11, 22, y - 4], PE, 0.45); p.line([22, y - 4, 22, y - 9], INK, 0.7); p.line([20.4, y - 7.4, 22, y - 9.6, 23.6, y - 7.4], INK, 0.4); p.text(26, y - 5, 'Lightning', 2.3, { b: true }); p.text(26, y - 2, 'arrester', 2.3, { b: true }); p.earth(22, 193); p.text(27, 194.2, 'Earth pit: lightning arrester', 2.4, { b: true, c: PE, max: 41 }); p.text(27, 197.6, 'separate from the others', 2.1); p.tag(15.5, 193.6, 'E3'); }
  // legend
  { const y = 213; let x = 14; p.line([14, 206, 312, 206], PALE, 0.2); const item = (w: number, t: string, f: (x: number) => void) => { f(x); p.text(x + w, y + 0.8, t, 2.1); x += w + textWidth(t, 2.1) + 7; };
    item(9, 'DC cable', (q) => p.line([q, y, q + 7, y], DC, 0.45)); item(9, 'AC cable', (q) => p.line([q, y, q + 7, y], AC, 0.45)); item(9, 'Earth wire', (q) => p.line([q, y, q + 7, y], PE, 0.45, true));
    item(9, 'Fuse', (q) => p.fuse(q + 3.5, y, INK)); item(11, 'Isolator', (q) => p.isolator(q + 4.5, y, INK, '#ffffff')); item(12, 'Circuit breaker', (q) => p.breaker(q + 5, y, INK, false, '#ffffff')); item(5, 'Surge protection (SPD)', (q) => p.spd(q + 1.8, y - 2.7, INK)); item(9, 'Earth', (q) => p.earth(q + 3.5, y - 1));
    p.text(14, 221.4, 'DCDB = DC distribution box, ACDB = AC distribution box, MPPT = input of the inverter with its own control, CT and PT = instrument transformers of the meter.', 2, { c: GREY }); }

  // ---- lists ----
  const drop = (c: Cable) => (c.drop === null ? '-' : `${n2(c.drop)} %`), many = K > 1 ? 'each inverter' : 'inverter';
  p.table(12, 229, 'Cables', [{ h: 'No.', w: 9 }, { h: 'From, to', w: 47 }, { h: 'Cable', w: 65 }, { h: 'Length', w: 15, a: 'e' }, { h: 'Current', w: 16, a: 'e' }, { h: 'Voltage drop', w: 20, a: 'e' }], [
    ['C1', plan.dcdb ? 'Every string to DCDB, inverter' : 'Every string to its inverter', `${cableText(plan.dc)}, + and −`.replace('−', '-'), `${n1(plan.dc.length)} m`, `${n1(plan.dc.amps)} A`, drop(plan.dc)],
    ['C2', `${many[0].toUpperCase()}${many.slice(1)} to ACDB`, cableText(plan.c2), `${n1(plan.c2.length)} m`, `${n1(plan.c2.amps)} A`, drop(plan.c2)],
    ['C3', el.phase === 1 ? 'ACDB to main board' : 'ACDB to main LT panel', cableText(plan.c3), `${n1(plan.c3.length)} m`, `${n1(plan.c3.amps)} A`, drop(plan.c3)],
    ['E1', 'Frames, structure, DCDB to pit', '1C × 6 mm² Cu to the frames, GI strip 25 × 3 mm to the pit', 'at site', '', ''],
    ['E2', 'Inverters, ACDB to pit', 'GI strip, size by IS 3043, at least 25 × 3 mm', 'at site', '', ''],
    ...(plan.la ? [['E3', 'Lightning arrester to its pit', 'GI strip 25 × 3 mm or 16 mm² Al, in its own pipe', 'at site', '', '']] : []),
  ]);
  // inverters that are alike share a line
  const alike: { from: number; to: number; key: string; v: (typeof inv)[number] }[] = [];
  for (const v of inv) { const key = `${stringText(v.groups).join(' + ')}|${v.kwp.toFixed(2)}`, z = alike[alike.length - 1]; if (z?.key === key) z.to = v.n; else alike.push({ from: v.n, to: v.n, key, v }); }
  const rows = alike.map((a) => [a.from === a.to ? `${a.from}` : `${a.from} to ${a.to}`, stringText(a.v.groups).map((t) => t.replace(' strings', '').replace(' string', '').replace(/ panels?/, '')).join(' + '), `${a.v.modules}`, n2(a.v.kwp), n2(a.v.kwp / (plan.kw / K))]);
  if (short) p.table(190, 229, 'Strings of the inverters', [{ h: 'Inverter', w: 15 }, { h: 'Roof, facing', w: 45 }, { h: 'Strings × panels', w: 24, a: 'e' }, { h: 'Panels', w: 16, a: 'e' }, { h: 'kWp', w: 22, a: 'e' }], list.map(({ v, g, first }) => [first ? `${v.n}` : '', `${g.roof}, ${g.way.toLowerCase()}`, `${g.count} × ${g.each}`, `${g.count * g.each}`, n2((g.count * g.each * names.get(g.moduleId)!.m.watt) / 1000)]));
  else p.table(190, 229, 'Strings of the inverters', [{ h: 'Inverter', w: 17 }, { h: 'Strings × panels', w: 47 }, { h: 'Panels', w: 16, a: 'e' }, { h: 'kWp', w: 20, a: 'e' }, { h: 'DC to AC', w: 22, a: 'e' }], rows.length > 9 ? [...rows.slice(0, 8), ['...', 'see sheet 2', '', '', '']] : rows);

  // ---- right column ----
  const x = RX + 5, wide = W - M - x - 5; let y = M;
  p.rect(RX, M, W - M - RX, 13, { w: 0.5, fill: o.valuesOk ? '#e8f3ec' : '#fff3dc' }); p.text(x, 13.6, o.valuesOk ? 'For approval' : 'Preliminary', 3.4, { b: true, c: o.valuesOk ? PE : '#7a4200' });
  p.text(x, 17.6, o.valuesOk ? 'Values checked against the data sheets.' : 'Typical values: compare them with the data sheets first.', 2.1, { max: wide }); y = 28;
  const kv = (head: string, items: [string, string][]) => { p.text(x, y, head, 2.7, { b: true }); y += 1.6; for (const [k, v] of items) { p.line([x, y, x + wide, y], PALE, 0.2); p.text(x, y + 3.4, k, 2.15, { c: GREY }); p.text(x + wide, y + 3.4, v, 2.15, { a: 'e', b: true, max: wide - textWidth(k, 2.15) - 3 }); y += 4.7; } y += 4.6; };
  kv('Plant', [['Panels', `${plan.modules.toLocaleString('en-IN')} (${n2(plan.kwp)} kWp)`], ['Inverters', `${K} × ${n1(plan.kw / K)} kW${o.inverter ? `, ${o.inverter}` : ''}`], ['DC to AC ratio', n2(plan.kwp / plan.kw)], ['Longest string', `${plan.longest} panels, at most ${plan.limits[1]}`], [`Its voltage at ${n1(plan.tmin)} °C, no load`, `${Math.round(plan.vocCold)} V (inverter: ${el.vmax} V)`], ['Its working voltage at 25 °C', `${Math.round(plan.vmp)} V (MPPT: ${el.lo} to ${el.hi} V)`], ['AC current of the plant', `${n1(plan.mainAmps)} A at ${el.vac} V`]]);
  for (const u of plan.mods.slice(0, 2)) kv(fitText(`Panel: ${u.m.name}`, wide, 2.7, true).v, [['Open circuit, short circuit', `Voc ${n2(u.e.voc)} V, Isc ${n2(u.e.isc)} A`], ['At full power', `Vmp ${n2(u.e.vmp)} V, Imp ${n2(u.e.imp)} A`], ['Voc change with temperature', `${n2(u.e.beta)} % per °C`]]);
  if (plan.mods.length > 2) { p.text(x, y - 3, `and ${plan.mods.length - 2} more panel types${more}`, 2.1, { c: GREY }); y += 2; }
  p.text(x, y, 'Notes', 2.7, { b: true }); y += 4;
  const notes = ['All work by the CEA safety and grid connection regulations in force, and by the rules of the DISCOM.', `AC cables: XLPE in air with a rating factor of ${n2(plan.factor)}. Voltage drop below 2 % on the DC side and on the AC side. Lengths are estimates: measure them at site.`, `Earth resistance of every pit 5 ohm or less. Separate pits for ${plan.la ? 'DC side, AC side and lightning arrester' : 'DC side and AC side'}.`, 'Breaking capacity of the breakers to suit the fault level at site.', 'The inverters switch off when the grid fails (anti-islanding).'];
  notes.forEach((t, i) => wrapText(t, wide - 5, 2.1).forEach((r, q) => { if (y > 205) return; if (!q) p.text(x, y, `${i + 1}.`, 2.1); p.text(x + 4, y, r, 2.1); y += 3; }));

  const sheets: Sheet[] = [{ w: W, h: H, shapes: p.out }];
  for (let i = 1; i < pages; i++) {
    const q = pen(); frame(q, plan, o, 'List of strings', i + 1, pages);
    const part = list.slice((i - 1) * rowsPerSheet, i * rowsPerSheet), few = part.length <= 26, cols = [{ h: 'Inverter', w: 17 }, { h: 'Roof', w: 57 }, { h: 'Faces', w: 24 }, { h: 'Tilt', w: 14, a: 'e' as const }, { h: 'Panel', w: 66 }, { h: 'Strings', w: 17, a: 'e' as const }, { h: 'In each', w: 17, a: 'e' as const }, { h: 'Panels', w: 18, a: 'e' as const }, { h: 'kWp', w: 22, a: 'e' as const }, { h: 'Voc cold', w: 22, a: 'e' as const }, { h: 'Vmp', w: 20, a: 'e' as const }];
    const end = q.table(14, 13, 'Which panels go to which inverter', cols, part.map(({ v, g, first }, k) => { const u = names.get(g.moduleId)!, n = g.each * g.count; return [first || !k ? `${v.n}` : '', g.roof, g.way, `${n1(g.tilt)}°`, u.m.name, `${g.count}`, `${g.each}`, `${n}`, n2((n * u.m.watt) / 1000), `${Math.round(u.e.voc * (1 + (u.e.beta / 100) * (plan.tmin - 25)) * g.each)} V`, `${Math.round(u.e.vmp * g.each)} V`]; }), few ? 5.4 : 4.9);
    if (i === pages - 1) q.text(14, end + 5, `Total: ${inv.reduce((a, v) => a + v.strings, 0)} strings, ${plan.modules.toLocaleString('en-IN')} panels, ${n2(plan.kwp)} kWp.`, 2.5, { b: true });
    if (i === pages - 1) q.text(14, end + 9, `Voc cold = open circuit voltage of the string at ${n1(plan.tmin)} °C. All panels of one string lie on the same roof side, or on roofs that face the same way.`, 2.2, { c: GREY });
    sheets.push({ w: W, h: H, shapes: q.out });
  }
  return sheets;
}
