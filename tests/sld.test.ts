import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acCable, inverterValues, planStrings, stringsOf, typicalInverter, typicalModule, valuesStamp, type SldInput } from '../lib/sld';
import { drawSld, type SldInfo } from '../lib/sldDraw';
import { fitText, plain, textWidth, wrapText, writePdf } from '../lib/pdfDraw';
import { BUILTIN_MODULES, allModules, newDesign } from '../lib/catalog';
import { sldIn } from '../lib/validate';

const mods = allModules(null), rect = (x: number) => [[x, 0], [x + 60, 0], [x + 60, 40], [x, 40]] as [number, number][];
const shed = (id: string, x = 0) => ({ id, name: `Shed ${id}`, points: rect(x), height: 6, setback: 0.3, tilt: 6, slopeAz: 180 });
const set = (id: string, rows: number, cols: number, o: any = {}) => ({ id, name: id, x: 0, z: 0, azimuth: 180, rows, cols, orientation: 'portrait', mounting: 'flush', moduleId: 'm590', tilt: 6, mountHeight: 6, gapH: 0.02, gapV: 0.02, aisleRowsEvery: 0, aisleRowsGap: 0.6, aisleColsEvery: 0, aisleColsGap: 0.6, removed: [], ...o });
const plant = (blocks: any[], kw: number, qty: number, sheds: any[] = []): any => ({ ...newDesign('D', 'commercial'), blocks, sheds, inverter: { name: 'Inv', kw, qty } });
const info: SldInfo = { company: { name: 'Test' }, project: 'P', client: 'C', place: 'X', design: 'D', inverter: 'Inv', consumer: '', load: '', discom: '', no: 'SLD-0001-1', rev: '0', date: '26 Dec 2026', drawn: '', checked: '', valuesOk: false };
const words = (d: any, inp: SldInput = {}) => drawSld(planStrings(d, mods, inp)!, info).flatMap((s) => s.shapes).flatMap((s) => (s.t === 't' ? [s.v] : []));

test('strings are as few and as equal as can be, and never outside the limits', () => {
  assert.deepEqual(stringsOf(100, 5, 19), [17, 17, 17, 17, 16, 16]); assert.equal(stringsOf(3, 5, 19), null); assert.equal(stringsOf(21, 11, 19), null);
  for (let n = 1; n < 400; n++) { const l = stringsOf(n, 5, 19); if (n < 5) assert.equal(l, null); else { assert.equal(l!.reduce((a, b) => a + b), n); assert.ok(Math.max(...l!) <= 19 && Math.min(...l!) >= 5 && Math.max(...l!) - Math.min(...l!) <= 1); } }
});
test('a typical panel gives its own power', () => {
  for (const m of [...BUILTIN_MODULES, { id: 'x', name: 'x', watt: 545, length: 2.279, width: 1.134 }, { id: 'y', name: 'y', watt: 440, length: 1.762, width: 1.134 }]) { const e = typicalModule(m); assert.ok(Math.abs(e.vmp * e.imp - m.watt) < m.watt * 0.02, m.name); assert.ok(e.voc > e.vmp && e.isc > e.imp); }
});
test('every panel is in one string, and no string is above the voltage of the inverter on a cold morning', () => {
  for (const [r, c, kw, k] of [[12, 54, 100, 3], [10, 41, 50, 4], [2, 5, 5, 1], [3, 4, 5, 1], [40, 60, 125, 9]] as const) {
    const p = planStrings(plant([set('a', r, c)], kw, k), mods)!;
    assert.equal(p.inv.reduce((a, v) => a + v.modules, 0), r * c); assert.equal(p.inv.length, k); assert.ok(p.vocCold <= p.el.vmax, `${p.vocCold}`);
    assert.equal(p.inv.reduce((a, v) => a + v.groups.reduce((q, g) => q + g.each * g.count, 0), 0), r * c);
    const kwp = p.inv.map((v) => v.kwp); assert.ok(Math.max(...kwp) - Math.min(...kwp) < 24, kwp.join()); // at most about two strings apart
    assert.deepEqual(p.warnings, [], p.warnings.join(' | '));
  }
});
test('two roof sides are not mixed in one string; removed panels do not count', () => {
  const p = planStrings(plant([set('n', 5, 20, { azimuth: 0, shedId: 'A', x: 30, z: 20 }), set('s', 5, 20, { shedId: 'A', x: 30, z: 20, removed: ['0-0', '0-1'] })], 50, 2, [shed('A')]), mods)!;
  const by = (w: string) => p.inv.flatMap((v) => v.groups).filter((g) => g.way === w).reduce((a, g) => a + g.each * g.count, 0); assert.equal(by('North'), 100); assert.equal(by('South'), 98);
});
test('a few panels on two roofs that face alike share a string; too few in all give a warning', () => {
  const two = [shed('A'), shed('B', 100)], p = planStrings(plant([set('a', 1, 4, { shedId: 'A', x: 30, z: 20 }), set('b', 1, 4, { shedId: 'B', x: 130, z: 20 })], 5, 1, two), mods, { inv: { ...typicalInverter(5), lo: 200 }, invFor: 5 })!;
  assert.deepEqual(p.inv[0].groups.map((g) => [g.roof, g.each, g.count]), [['Shed A + Shed B', 8, 1]]); assert.deepEqual(p.warnings, []);
  const q = planStrings(plant([set('a', 1, 3)], 5, 1), mods, { inv: { ...typicalInverter(5), lo: 200 }, invFor: 5 })!; assert.equal(q.inv[0].modules, 3); assert.match(q.warnings[0], /cannot make strings/);
});
test('it warns when strings are too long, too many or an inverter is left over', () => {
  const has = (d: any, inp: SldInput, r: RegExp) => { const w = planStrings(d, mods, inp)!.warnings; assert.ok(w.some((x) => r.test(x)), `${r} in ${w.join(' | ')}`); };
  has(plant([set('a', 12, 54)], 100, 4), { perString: 24 }, /too long/); has(plant([set('a', 30, 54)], 50, 2), {}, /string inputs/); has(plant([set('a', 1, 10)], 5, 3), {}, /would get no panels/); has(plant([set('a', 12, 54)], 100, 3), { lens: [400, 20, 50] , dcSize: 4 }, /voltage drop/);
});
test('no panels or no inverter: no diagram', () => { assert.equal(planStrings(plant([], 50, 1), mods), null); assert.equal(planStrings(plant([set('a', 2, 5)], 50, 0), mods), null); assert.equal(planStrings(plant([set('a', 2, 5)], 0, 1), mods), null); });
test('breakers and cables: 100 kW needs 139 A, a 200 A breaker and a cable that carries it', () => {
  const p = planStrings(plant([set('a', 12, 54)], 100, 3), mods)!; assert.equal(Math.round(p.invAmps), 139); assert.equal(p.invBreaker, 200); assert.equal(p.mainBreaker, 630); assert.equal(p.fuse, 25); assert.equal(p.c2.text, '3.5C × 150 mm² Al XLPE armoured');
  assert.ok(p.dc.drop! < 2 && p.c2.drop! + p.c3.drop! <= 2);
  // by hand: 1.732 x 139.1 A x 20 m x 0.206 ohm/km x 1.28 = 1.27 V of 415 V
  assert.ok(Math.abs(p.c2.drop! - 0.306) < 0.002, String(p.c2.drop));
  const far = acCable(1, 230, 21.7, 32, 60, 0.8); assert.equal(far.text, '2C × 35 mm² Cu XLPE armoured'); assert.ok(far.drop! <= 1);
  for (const kw of [3, 5, 10, 25, 50, 100, 250, 1000]) for (const m of [5, 50, 300]) { const a = (kw * 1000) / (Math.sqrt(3) * 415), c = acCable(3, 415, a, a * 1.25, m, 0.8); assert.ok(c.drop !== null && c.drop <= 1, `${kw} ${m}`); }
});
test('the size of the inverter decides its values; a check no longer counts when something changes', () => {
  const d = plant([set('a', 12, 54)], 100, 3), s: SldInput = { inv: { ...typicalInverter(100), mppt: 8 }, invFor: 100 }; assert.equal(inverterValues(d, s).mppt, 8); assert.equal(inverterValues(plant([], 50, 3), s).mppt, 5);
  const ok = valuesStamp(d, mods, s); assert.equal(valuesStamp(d, mods, JSON.parse(JSON.stringify(s))), ok); assert.notEqual(valuesStamp({ ...d, inverter: { ...d.inverter, kw: 110 } }, mods, s), ok);
  assert.notEqual(valuesStamp(d, mods, { ...s, mods: { m590: { ...typicalModule(BUILTIN_MODULES[3]), voc: 53 } } }), ok); assert.notEqual(valuesStamp({ ...d, blocks: [set('a', 12, 54, { moduleId: 'm620' })] }, mods, s), ok);
});
test('the drawing: one row for each of up to four inverters, more are said to be alike', () => {
  const four = words(plant([set('a', 12, 54)], 80, 4)); for (let i = 1; i <= 4; i++) assert.ok(four.includes(`INVERTER ${i}`)); assert.ok(!four.some((v) => /in the same way/.test(v)));
  const nine = words(plant([set('a', 40, 60)], 125, 9)); assert.ok(nine.some((v) => /^Inverters 3 to 8 in the same way, see sheet [23]$/.test(v))); assert.ok(nine.includes('INVERTER 9') && !nine.includes('INVERTER 5'));
  const home = words(plant([set('a', 2, 5)], 5, 1), { la: false, dcdb: false }); assert.ok(home.includes('MAIN BOARD') && !home.includes('DCDB 1') && !home.includes('Lightning arrester')); assert.ok(home.includes('MCB'));
  assert.ok(words(plant([set('a', 12, 54)], 100, 3), { supply: 'ht' }).includes('Transformer of the site'));
  assert.ok(words(plant([set('a', 12, 54)], 100, 3)).includes('Preliminary'));
});
test('nothing is drawn outside the sheet, also with long names', () => {
  const long = 'A very long name of a company or a customer that goes on and on and does not want to end at all, in Village Example, District Example';
  for (const d of [plant([set('a', 2, 5)], 5, 1), plant([set('a', 12, 54)], 100, 3), plant(Array.from({ length: 30 }, (_, i) => set(`a${i}`, 9, 40 + i, { shedId: `s${i}`, x: i * 70 + 30, z: 20 })), 125, 60, Array.from({ length: 30 }, (_, i) => ({ ...shed(`s${i}`, i * 70), name: `${i} ${long}` })))])
    for (const s of drawSld(planStrings(d, mods, { cable2: long })!, { ...info, company: { name: long, address: long, email: long }, project: long, client: long, discom: long, no: long, drawn: long, inverter: long, consumer: long })) for (const q of s.shapes) {
      const [l, r] = q.t === 't' ? (() => { const w = textWidth(q.v, q.s, q.b), a = q.a === 'm' ? q.x - w / 2 : q.a === 'e' ? q.x - w : q.x; return [a, a + w]; })() : q.t === 'l' ? [Math.min(...q.p.filter((_, i) => !(i % 2))), Math.max(...q.p.filter((_, i) => !(i % 2)))] : [q.x, q.x];
      assert.ok(l >= 5.9 && r <= 414.1, JSON.stringify(q)); if (q.t === 't') assert.ok(q.y > 8 && q.y < 290.5, JSON.stringify(q));
    }
});
test('the PDF: right header, addresses of its parts, one page for each sheet', () => {
  const sheets = drawSld(planStrings(plant([set('a', 40, 60)], 125, 9), mods)!, info), raw = Buffer.from(writePdf(sheets, { title: 'Ä हिन्दी' })), t = raw.toString('latin1');
  assert.ok(t.startsWith('%PDF-1.4') && t.trimEnd().endsWith('%%EOF')); assert.equal((t.match(/\/Type \/Page /g) || []).length, sheets.length);
  const x = +/startxref\n(\d+)/.exec(t)![1]; assert.equal(t.slice(x, x + 4), 'xref'); [...t.slice(x).matchAll(/(\d{10}) 00000 n/g)].forEach((m, i) => assert.ok(t.slice(+m[1]).startsWith(`${i + 1} 0 obj`)));
  for (const m of t.matchAll(/\/Length (\d+) >>\nstream\n/g)) assert.equal(t.slice(m.index! + m[0].length + +m[1], m.index! + m[0].length + +m[1] + 10), '\nendstream');
});
test('texts: cut to a width, wrapped, and letters the font does not have are given as a picture', () => {
  assert.ok(textWidth(fitText('x'.repeat(200), 30, 2.5).v, 2.5 * 0.82) <= 30.01); for (const l of wrapText('one two three four five six seven', 12, 2.5)) assert.ok(textWidth(l, 2.5) <= 12.01);
  assert.ok(plain('5 mm² × 3 – °C') && !plain('हिन्दी')); const asked: string[] = []; const pic = { jpeg: new Uint8Array([1, 2, 3]), w: 30, h: 10 };
  const t = Buffer.from(writePdf([{ w: 100, h: 50, shapes: [{ t: 't', x: 5, y: 5, v: 'नमस्ते', s: 3 }, { t: 't', x: 5, y: 9, v: 'नमस्ते', s: 3 }] }], { title: 'x', raster: (v) => { asked.push(v); return pic; } })).toString('latin1'); assert.equal(asked.length, 1); assert.equal((t.match(/\/P0 Do/g) || []).length, 2);
});
test('what is sent is checked before it is stored', () => {
  assert.deepEqual(sldIn({ rev: ' 2 ', no: '', evil: 1, lens: [10, 20, 30], supply: 'x', dcSize: 5 }), { rev: '2', lens: [10, 20, 30], dcSize: 0 });
  assert.throws(() => sldIn(null)); assert.throws(() => sldIn({ inv: { phase: 3 } })); assert.throws(() => sldIn({ mods: { 'a b': {} } })); assert.throws(() => sldIn({ lens: ['1', 2, 3] })); assert.equal(sldIn({ drawn: 'x'.repeat(500) }).drawn!.length, 80);
});
test('letters are large enough for an A4 print, and texts do not lie on each other', () => {
  const roofs = (n: number) => Array.from({ length: n }, (_, i) => set(`a${i}`, 9, 40 + i, { shedId: `s${i}`, x: i * 70 + 30, z: 20 })), sheds = (n: number) => Array.from({ length: n }, (_, i) => shed(`s${i}`, i * 70));
  const cases: [any, SldInput][] = [[plant([set('a', 2, 5)], 5, 1), {}], [plant([set('a', 2, 5)], 5, 1), { la: false, dcdb: false }], [plant([set('a', 6, 36)], 100, 1), { supply: 'ht' }], [plant([set('a', 12, 30)], 100, 2), {}], [plant([set('a', 12, 54)], 100, 3), { supply: 'ht' }], [plant([set('a', 12, 54)], 80, 4), {}],
    [plant([set('n', 5, 20, { azimuth: 0, shedId: 'A', x: 30, z: 20 }), set('s', 5, 20, { shedId: 'A', x: 30, z: 20 })], 100, 1, [shed('A')]), { supply: 'ht' }], [plant(roofs(9), 125, 13, sheds(9)), {}], [plant([set('a', 9, 40), set('b', 9, 40, { moduleId: 'm620' }), set('c', 9, 40, { moduleId: 'm540' })], 100, 6), {}]];
  cases.forEach(([d, inp], n) => drawSld(planStrings(d, mods, inp)!, info).forEach((sh, k) => {
    const t = sh.shapes.filter((q) => q.t === 't' && q.v).map((q: any) => { const w = textWidth(q.v, q.s, q.b), l = q.a === 'm' ? q.x - w / 2 : q.a === 'e' ? q.x - w : q.x; return { v: q.v, s: q.s, l, r: l + w, t: q.y - q.s * 0.72, b: q.y }; });
    for (const q of t) if (q.t > 11 && q.b < 248 && q.l > 11 && q.l < 409) { assert.ok(q.s >= 3, `case ${n}, sheet ${k + 1}: "${q.v}" is ${q.s.toFixed(2)} mm`); assert.ok(q.r <= 404.1 && q.l >= 16.9, `case ${n}: "${q.v}" leaves the sheet`); }
    t.forEach((a, i) => t.slice(i + 1).forEach((b) => assert.ok(a.r <= b.l + 0.1 || b.r <= a.l + 0.1 || a.b <= b.t + 0.1 || b.b <= a.t + 0.1, `case ${n}, sheet ${k + 1}: "${a.v}" lies on "${b.v}"`)));
  }));
});
