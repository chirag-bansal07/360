// Faults found in the audit of December 2026. Each test fails on the code from before the audit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_MODULES as mods, DEFAULT_LOSSES as losses, newBlock, newDesign } from '../lib/catalog';
import { blockSlots, designTotals, distToEdges, insidePoint, isStale, pointInPoly } from '../lib/geometry';
import { simulate } from '../lib/energy';
import { overlapError, separate } from '../lib/placement';
import { rectPoints, refit } from '../lib/sheds';
import { InputError, LAYOUT, MAX_PANELS } from '../lib/validate';
import { isGoogleMapsHost } from '../lib/maplink';
import type { Block, Design, Pt, Shed } from '../lib/types';

const weather = { source: 't', fetchedAt: '', ghi: [3.6, 4.6, 5.8, 6.7, 7, 6.3, 5.2, 4.9, 5.2, 4.9, 4, 3.4], dhi: [1.3, 1.6, 2, 2.4, 2.8, 3.1, 2.9, 2.6, 2.1, 1.7, 1.4, 1.2], temp: Array(12).fill(28) };
const roof = (points: Pt[], more: Partial<Shed> = {}): Shed => ({ id: 's1', name: 'Shed 1', points, height: 6, setback: 0.3, ...more });
const plant = (more: Partial<Block> = {}, sheds: Shed[] = [roof(rectPoints(0, 0, 40, 20, 0))]): Design => {
  const d: Design = { ...newDesign('T'), sheds };
  d.blocks = [{ ...newBlock(d), id: 'b1', name: 'Set 1', shedId: 's1', rows: 3, cols: 8, ...more }];
  return refit(d, mods);
};
const done = (d: Design): Design => ({ ...d, results: { ...simulate(28.4, d, mods, weather, losses), calculatedAt: 'now' } });
const shuffled = (v: any): any => (Array.isArray(v) ? v.map(shuffled) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).reverse().map((k) => [k, shuffled(v[k])])) : v);

test('figures count as out of date only when something they depend on changed', () => {
  const d = done(plant());
  assert.equal(isStale(d, mods, losses), false);
  assert.equal(isStale(shuffled(d), mods, losses), false, 'the database stores the keys in another order');
  assert.equal(isStale({ ...d, sheds: d.sheds.map((s) => ({ ...s, name: 'Unit 2' })) }, mods, losses), false, 'a name is not part of the calculation');
  assert.equal(isStale({ ...d, blocks: d.blocks.map((b) => ({ ...b, cols: 9 })) }, mods, losses), true);
  assert.equal(isStale({ ...d, sheds: d.sheds.map((s) => ({ ...s, height: 9 })) }, mods, losses), true);
  assert.equal(isStale(d, mods.map((m) => ({ ...m, watt: m.watt + 50 })), losses), true, 'the module got another watt');
  assert.equal(isStale(d, mods, { ...losses, soiling: 5 }), true, 'a loss value changed');
  assert.equal(isStale(d, mods, { ...losses, degradation: 0.5 }), false, 'ageing does not change the first year');
  assert.equal(isStale(plant(), mods, losses), false, 'nothing calculated yet');
});
test('figures from before the audit are still recognised', () => {
  const d = done(plant()), old = (q: Design) => ({ ...q, results: { ...q.results!, signature: JSON.stringify([d.blocks, d.obstructions, d.inverter, d.sheds, d.keepouts]) } });
  assert.equal(isStale(old(d), mods, losses), false);
  assert.equal(isStale(old(shuffled(d)), mods, losses), false);
  assert.equal(isStale(old({ ...d, blocks: d.blocks.map((b) => ({ ...b, x: b.x + 1 })) }), mods, losses), true);
});
test('what the server stores gives the same check as what the screen holds', () => {
  const d = plant({ ownTilt: true, structure: 'reverse', mounting: 'rows', tilt: 12, orientation: 'landscape' }, [roof(rectPoints(0, 0, 40, 20, 0), { tilt: 8, slopeAz: 180 })]);
  d.obstructions = [{ id: 'o1', name: 'Tank ', type: 'custom', x: 12, z: 3, w: 2, l: 2, h: 2, rotation: 0 }];
  const kept = done({ ...d, blocks: LAYOUT.blocks(d.blocks), sheds: LAYOUT.sheds(d.sheds), obstructions: LAYOUT.obstructions(d.obstructions) });
  assert.equal(isStale({ ...d, results: kept.results }, mods, losses), false);
  assert.deepEqual(LAYOUT.blocks(d.blocks)[0].roofRise, d.blocks[0].roofRise);
});

test('a large plant is calculated in seconds', () => {
  const d = plant({ shedId: undefined, rows: 80, cols: 120, mounting: 'rows', ownTilt: true, tilt: 12, gapV: 0.6 }, []);
  const t = Date.now(); const r = simulate(28.4, d, mods, weather, losses);
  assert.ok(r.annualAc > 0); assert.ok(Date.now() - t < 15000, `${Date.now() - t} ms`); // it took more than a minute
});

test('a new item on an L-shaped roof starts on the roof', () => {
  for (const p of [[[0, 0], [30, 0], [30, 6], [6, 6], [6, 30], [0, 30]], [[0, 0], [30, 0], [30, 30], [24, 30], [24, 6], [6, 6], [6, 30], [0, 30]]] as Pt[][]) {
    const [x, z] = insidePoint(p);
    assert.ok(pointInPoly(x, z, p)); assert.ok(distToEdges(x, z, p) > 2.5);
  }
  assert.deepEqual(insidePoint(rectPoints(5, 7, 20, 10, 0)), [5, 7]);
});
test('the edge margin is kept at a narrow notch', () => {
  const notched: Pt[] = [[-10, -5], [-0.5, -5], [-0.5, 0], [0.5, 0], [0.5, -5], [10, -5], [10, 8], [-10, 8]]; // 1 m wide, its corners point at the middle of a panel
  const at = (z: number) => blockSlots({ ...plant({ rows: 1, cols: 1, orientation: 'landscape', x: 0, z }, [roof(notched, { setback: 0.5 })]).blocks[0] }, mods[3], { sheds: [roof(notched, { setback: 0.5 })] }).active.length;
  assert.equal(at(0.6), 0); // the panel starts 0.03 m below the notch
  assert.equal(at(1.1), 1); // 0.53 m
});
test('turning the roof slope does not lay panel sets over each other', () => {
  const d = plant({}, [roof(rectPoints(0, 0, 60, 60, 0), { tilt: 10, slopeAz: 180 })]);
  d.blocks = [-2.6, 2.6].map((z, i) => ({ ...d.blocks[0], id: `b${i}`, name: `Set ${i + 1}`, rows: 2, cols: 15, x: 0, z }));
  const a = refit(d, mods), turned = refit({ ...a, sheds: a.sheds.map((s) => ({ ...s, slopeAz: 270 })) }, mods), me = a.blocks.map((b) => ({ kind: 'block', id: b.id }));
  assert.equal(overlapError(a, mods, me), null); assert.ok(overlapError(turned, mods, me));
  const r = separate(a, turned, mods, ['s1']), after = refit(r.design, mods);
  assert.equal(r.moved.length, 1); assert.equal(r.stuck.length, 0);
  assert.equal(overlapError(after, mods, me), null); assert.equal(designTotals(after, mods).modules, 60);
});

test('only known fields and sensible amounts are stored', () => {
  const b = plant().blocks[0];
  assert.equal('junk' in LAYOUT.blocks([{ ...b, junk: 'x'.repeat(1e6) }])[0], false);
  assert.equal('junk' in LAYOUT.sheds([{ ...roof(rectPoints(0, 0, 9, 9, 0)), junk: 1 }])[0], false);
  assert.equal('roofRise' in LAYOUT.blocks([{ ...b, roofRise: 5 }])[0], false);
  assert.throws(() => LAYOUT.blocks([{ ...b, roofRise: ['a', 1] }]), InputError);
  assert.throws(() => LAYOUT.blocks([{ ...b, id: 'x', rows: 200, cols: 400 }, { ...b, id: 'y', rows: 200, cols: 400 }]), InputError);
  assert.ok(200 * 400 < MAX_PANELS);
});
test('only Google Maps addresses count as map links', () => {
  for (const h of ['maps.app.goo.gl/x', 'www.google.com/maps', 'google.co.in/maps', 'maps.google.com/x', 'www.google.de/maps', 'google.com.au/maps']) assert.ok(isGoogleMapsHost(`https://${h}`), h);
  for (const h of ['google.xyz.in', 'google.ab.co', 'google.x.com', 'google.com.evil.in', 'notgoogle.com', 'maps.google.com.evil.in']) assert.equal(isGoogleMapsHost(`https://${h}`), false, h);
});
