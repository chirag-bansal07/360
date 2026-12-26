import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_MODULES as mods, DEFAULT_LOSSES, newBlock, newDesign } from '../lib/catalog';
import { blockSlots, cornerRidge, designTotals, middleRidge, nearOutline, outlineAt, partAt, polyArea, ridgeOf, roofParts, shedRoofY, shedTopY, shedUnder } from '../lib/geometry';
import { copySheds, divideSets, freeSide, mirrorSet, movePicks, rectPoints, refit, resizeRect, RIDGE_TILT, rotateShed, withRidge } from '../lib/sheds';
import { overlapError } from '../lib/placement';
import { simulate } from '../lib/energy';
import { arModel, roofCorners } from '../lib/ar';
import { LAYOUT } from '../lib/validate';
import type { Block, Design, Pt, Shed, Weather } from '../lib/types';

let n = 0; const uid = () => `u${++n}`;
const near = (a: number, b: number, e = 0.01) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const tan = (d: number) => Math.tan((d * Math.PI) / 180);
const roof = (points: Pt[], more: Partial<Shed> = {}): Shed => ({ id: 's', name: 'Shed 1', points, height: 6, setback: 0.3, ...more });
const six: Pt[] = [[0, 0], [64, 0], [64.2, 18.3], [64, 36], [0, 36], [-0.2, 17.8]]; // a gable roof clicked at its six points, not quite straight
const set = (d: Design, more: Partial<Block>): Block => ({ ...newBlock(d, 0, 0), id: uid(), shedId: 's', name: 'Shed 1 · set 1', ...more });
const design = (s: Shed, ...more: Partial<Block>[]): Design => { const d = { ...newDesign('T'), sheds: [s] }; d.blocks = more.map((m) => set(d, m)); return refit(d, mods); };
const count = (d: Design) => designTotals(d, mods).modules;

test('six corners: the ridge is taken from the two corners under it, from any starting corner and in both directions', () => {
  for (let k = 0; k < 6; k++) for (const p of [six, [...six].reverse()]) {
    const q = [...p.slice(k), ...p.slice(0, k)], r = cornerRidge(q)!;
    assert.deepEqual(r.map((i) => q[i][0]).sort((a, b) => a - b), [-0.2, 64.2]);
  }
  assert.equal(cornerRidge(rectPoints(0, 0, 40, 20, 0)), null);
  assert.equal(cornerRidge([[0, 0], [30, 0], [30, 10], [12, 10], [12, 25], [0, 25]]), null); // an L has six corners too, but no ridge
});
test('five corners, only one gable marked: the ridge runs from it straight across', () => {
  const p: Pt[] = [[0, 0], [40, 0], [40, 9], [40, 18], [0, 18]], [a, b] = cornerRidge(p)!.map((i) => outlineAt(p, i)).sort((q, r) => q[0] - r[0]);
  near(a[0], 0); near(a[1], 9); near(b[0], 40); near(b[1], 9);
});
test('four corners: the ridge starts in the middle, along the long side, and can be turned', () => {
  const s = withRidge(roof(rectPoints(0, 0, 40, 20, 0)), 'auto'), [a, b] = ridgeOf(s)!;
  assert.equal(s.tilt, RIDGE_TILT); near(a[1], 0); near(b[1], 0); near(Math.abs(a[0] - b[0]), 40);
  const [c, e] = ridgeOf(withRidge(s, 'other'))!; near(c[0], 0); near(e[0], 0); near(Math.abs(c[1] - e[1]), 20);
  const up = ridgeOf(withRidge(roof(rectPoints(0, 0, 20, 40, 0)), 'auto'))!; near(up[0][0], 0); near(up[1][0], 0);
  assert.ok(middleRidge([[0, 0], [30, 0], [30, 10], [12, 10], [12, 25], [0, 25]]));
});
test('both sides fall away from the ridge: heights, directions and areas', () => {
  const s = withRidge(roof(rectPoints(0, 0, 40, 20, 0), { tilt: 10 }), 'auto'), parts = roofParts(s);
  near(shedRoofY(s, 0, 0), 6 + 10 * tan(10)); near(shedRoofY(s, 5, -10), 6); near(shedRoofY(s, -20, 10), 6); near(shedRoofY(s, 0, 5), 6 + 5 * tan(10)); near(shedTopY(s), 6 + 10 * tan(10));
  assert.deepEqual(parts.map((p) => p.slopeAz).sort(), [0, 180]); assert.equal(partAt(s, 0, 5).slopeAz, 180); assert.equal(partAt(s, 0, -5).slopeAz, 0);
  near(parts.reduce((t, p) => t + polyArea(p.points), 0), 800);
  assert.equal(shedUnder({ sheds: [s] }, 3, -4)!.slopeAz, 0); assert.equal(shedUnder({ sheds: [s] }, 3, 4)!.slopeAz, 180);
  assert.equal(roofParts({ ...s, tilt: 0 }).length, 1); near(shedRoofY({ ...s, tilt: 0 }, 0, 0), 6);
});
test('a ridge away from the middle: one height along the ridge, the wide side reaches lower', () => {
  const p = rectPoints(0, 0, 40, 20, 0), s = withRidge(roof(p, { tilt: 10 }), [nearOutline(p, -20, -4), nearOutline(p, 20, -4)]), top = 6 + 14 * tan(10);
  for (const x of [-19, 0, 19]) near(shedRoofY(s, x, -4), top);
  near(shedRoofY(s, 0, 10), 6); near(shedRoofY(s, 0, -10), top - 6 * tan(10));
});
test('a ridge along one edge, or between places on one side, is refused', () => {
  const s = roof(rectPoints(0, 0, 40, 20, 0));
  assert.equal(withRidge(s, [0, 1]), s); assert.equal(withRidge(s, [0.2, 0.7]), s); assert.equal(ridgeOf({ ...s, tilt: 5, ridge: [0.2, 0.7] }), null);
});
test('the ridge goes along when the shed is moved, turned, resized and copied', () => {
  const d = design(withRidge(roof(rectPoints(5, 5, 40, 20, 0), { tilt: 8 }), 'auto')), w = (q: Design, i = 0) => roofParts(q.sheds[i]).map((p) => p.slopeAz!).sort((a, b) => a - b);
  assert.deepEqual(w(movePicks(d, [{ kind: 'shed', id: 's' }], [[7, 3]])), [0, 180]);
  const t = w(rotateShed(d, 's', 37)); near(t[0], 37, 0.02); near(t[1], 217, 0.02);
  const r = { ...d.sheds[0], points: resizeRect(d.sheds[0], 60, 30) }; near(shedTopY(r), 6 + 15 * tan(8));
  assert.deepEqual(w(copySheds(d, ['s'], 1, 3, 'right', uid).design, 1), [0, 180]);
});
test('panels lie on the side their set is on, face away from the ridge and keep off it', () => {
  const s = withRidge(roof(rectPoints(0, 0, 40, 20, 0), { tilt: 10 }), 'auto'), d = design(s, { x: 0, z: 5, rows: 3, cols: 10 }, { x: 0, z: -5, rows: 3, cols: 10 }, { x: 0, z: 2, rows: 3, cols: 10 });
  const [a, b, c] = d.blocks; assert.equal(a.azimuth, 180); assert.equal(b.azimuth, 0); near(a.tilt, 10); near(b.tilt, 10); near(a.mountHeight, b.mountHeight);
  assert.equal(blockSlots(a, mods.find((m) => m.id === a.moduleId)!, d).active.length, 30); assert.equal(blockSlots(b, mods.find((m) => m.id === b.moduleId)!, d).active.length, 30);
  assert.ok(blockSlots(c, mods.find((m) => m.id === c.moduleId)!, d).active.length < 30); // reaches over the ridge: those places stay empty
  for (const q of [a, b]) for (const p of blockSlots(q, mods.find((m) => m.id === q.moduleId)!, d).active) { // every panel lies just clear of the roof under it
    const t = ((q.azimuth - 180) * Math.PI) / 180, z = q.z + p.lz * Math.cos(t), x = q.x + p.lx * Math.cos(t); near(p.ly - shedRoofY(s, x, z), 0.1, 0.03);
  }
});
test('panels over the whole roof are divided; no overlap, empty places stay empty', () => {
  const s = roof(rectPoints(0, 0, 40, 20, 0)), before = design(s, { x: 0, z: 0, rows: 8, cols: 30, removed: ['0-0', '0-1'] }), all = count(before); assert.equal(all, 238);
  const with2 = refit({ ...before, sheds: [withRidge(s, 'auto')] }, mods), after = divideSets(before, with2, mods, 's', uid);
  assert.equal(after.blocks.length, 2); assert.equal(new Set(after.blocks.map((b) => b.id)).size, 2); assert.notEqual(after.blocks[0].name, after.blocks[1].name);
  assert.equal(count(after), 238); assert.equal(overlapError(after, mods, after.blocks.map((b) => ({ kind: 'block', id: b.id }))), null);
  assert.deepEqual(after.blocks.map((b) => b.azimuth).sort(), [0, 180]);
  const gone = after.blocks.find((b) => b.removed.length)!; assert.equal(gone.azimuth, 0); assert.equal(gone.removed.length, 2); // the back row was the northern one
});
test('dividing also works on a turned shed, off the middle, and leaves sets on one side alone', () => {
  const p = rectPoints(30, -12, 44, 26, 31), s = roof(p, { tilt: 6, slopeAz: 211 }), before = design(s, { x: 30, z: -12, rows: 9, cols: 34 }), r: [number, number] = [1.4, 3.6];
  const after = divideSets(before, refit({ ...before, sheds: [withRidge(s, r)] }, mods), mods, 's', uid);
  assert.equal(after.blocks.length, 2); assert.ok(count(after) > count(before) * 0.85, `${count(after)} of ${count(before)}`);
  assert.equal(overlapError(after, mods, after.blocks.map((b) => ({ kind: 'block', id: b.id }))), null);
  const small = design(roof(rectPoints(0, 0, 40, 20, 0)), { x: 0, z: 6, rows: 2, cols: 5 }), kept = divideSets(small, refit({ ...small, sheds: [withRidge(small.sheds[0], 'auto')] }, mods), mods, 's', uid);
  assert.equal(kept.blocks.length, 1); assert.equal(kept.blocks[0].id, small.blocks[0].id);
});
test('a ridge that is turned divides the sets again; one that is moved a little does not', () => {
  const s = withRidge(roof(rectPoints(0, 0, 40, 20, 0), { tilt: 10 }), 'auto'), d = design(s, { x: 0, z: 5, rows: 3, cols: 30 }, { x: 0, z: -5, rows: 3, cols: 30 });
  const to = (r: any) => { const next = refit({ ...d, sheds: [withRidge(s, r)] }, mods); return divideSets(d, next, mods, 's', uid); };
  const t = to('other'); assert.equal(t.blocks.length, 4); assert.deepEqual(t.blocks.map((b) => b.azimuth).sort(), [270, 270, 90, 90]); assert.equal(count(t), 140); // four sets of 7 x 5: a sixth column would not fit in the place the old set had
  assert.equal(overlapError(t, mods, t.blocks.map((b) => ({ kind: 'block', id: b.id }))), null);
  assert.deepEqual(to([1.55, 3.45]).blocks.map((b) => b.azimuth), [180, 0]);
});
test('copy to the other side: the mirror image, removed panels too; a new set goes to the emptier side', () => {
  const s = withRidge(roof(rectPoints(0, 0, 40, 20, 0), { tilt: 10 }), 'auto'), d = design(s, { x: -6, z: 5, rows: 3, cols: 10, removed: ['0-0', '2-4'] });
  assert.equal(freeSide(design(s), s).slopeAz, 180); assert.equal(freeSide(d, s).slopeAz, 0);
  const m = mirrorSet(d, d.blocks[0].id, uid)!, e = refit({ ...d, blocks: [...d.blocks, m] }, mods), b = e.blocks[1];
  near(b.x, -6); near(b.z, -5); assert.equal(b.azimuth, 0); assert.equal(count(e), 56);
  const places = (q: Block) => { const t = q.azimuth ? 1 : -1; return blockSlots(q, mods.find((x) => x.id === q.moduleId)!, e).active.map((p) => `${(q.x + p.lx * t).toFixed(2)} ${Math.abs(q.z + p.lz * t).toFixed(2)}`).sort(); };
  assert.deepEqual(places(b), places(e.blocks[0]));
});
test('generation: a north and south side equal two sheds drawn apart; a raised set sees the ridge', () => {
  const w: Weather = { source: 't', fetchedAt: '', ghi: Array(12).fill(5), dhi: Array(12).fill(2), temp: Array(12).fill(28) };
  const s = withRidge(roof(rectPoints(0, 0, 40, 20, 0), { tilt: 10 }), 'auto'), one = design(s, { x: 0, z: 5, rows: 3, cols: 20 }, { x: 0, z: -5, rows: 3, cols: 20 });
  const two: Design = { ...one, sheds: roofParts(s).map((p, i) => ({ ...p, id: `p${i}` })) }; two.blocks = one.blocks.map((b) => ({ ...b, shedId: two.sheds.find((q) => q.slopeAz === b.azimuth)!.id }));
  const a = simulate(20, one, mods, w, DEFAULT_LOSSES), b = simulate(20, two, mods, w, DEFAULT_LOSSES); near(a.annualAc, b.annualAc, 0.001); near(a.shadeFreePct, 100, 0.6);
  assert.ok(a.poaByBlock[one.blocks[0].id] > a.poaByBlock[one.blocks[1].id]); // the south side gets more sun
  const steep = withRidge(roof(rectPoints(0, 0, 40, 20, 0), { tilt: 25 }), 'auto'), rev = design(steep, { x: 0, z: -5, rows: 3, cols: 20, ownTilt: true, structure: 'reverse', orientation: 'landscape', mounting: 'rows', tilt: 12, azimuth: 180 });
  assert.ok(simulate(28, rev, mods, w, DEFAULT_LOSSES).shadeFreePct < 97);
});
test('camera view: the ridge is on the roof edge but no corner to mark; saving keeps a ridge and drops nonsense', () => {
  const s = withRidge(roof(rectPoints(0, 0, 12, 8, 0), { tilt: 10 }), 'auto'), d = design(s, { x: 0, z: 2, rows: 1, cols: 3 }), m = arModel(d, mods, 's')!;
  assert.equal(m.edge.length, 6); near(Math.max(...m.edge.map((p) => p[1])), 4 * tan(10)); assert.equal(roofCorners(m.edge).length, 4);
  assert.deepEqual(LAYOUT.sheds([s])[0].ridge, s.ridge); assert.equal('ridge' in LAYOUT.sheds([roof(rectPoints(0, 0, 9, 9, 0))])[0], false);
  assert.throws(() => LAYOUT.sheds([{ ...s, ridge: ['a', 1] }])); assert.equal(LAYOUT.sheds([{ ...s, ridge: [1, 99] }])[0].ridge![1], 0);
});
