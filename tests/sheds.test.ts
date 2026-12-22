import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_MODULES as mods, newBlock, newDesign, DEFAULT_LOSSES } from '../lib/catalog';
import { designTotals, polyCentre } from '../lib/geometry';
import { arrange, copySheds, layoutSheds, matchDirection, moveClash, movePicks, nextName, rectPoints, rectSize, refit, removePicks, resizeRect, rotateShed, shedRotation, shedsOverlap, shedYaw, type Pick } from '../lib/sheds';
import { rayHitsShed, simulate } from '../lib/energy';
import { InputError, LAYOUT } from '../lib/validate';
import type { Design, Shed } from '../lib/types';

let n = 0; const uid = () => `t${++n}`;
const shed = (id: string, x: number, z: number, l = 20, w = 10, deg = 0, more: Partial<Shed> = {}): Shed => ({ id, name: `Shed ${id}`, points: rectPoints(x, z, l, w, deg), height: 6, setback: 0.3, ...more });
const make = (...sheds: Shed[]): Design => ({ ...newDesign('T'), sheds });
const pick = (...ids: string[]): Pick[] => ids.map((id) => ({ kind: 'shed', id }));
const near = (a: number, b: number, e = 0.01) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const box = (d: Design, id: string) => { const p = d.sheds.find((s) => s.id === id)!.points; return { x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), z0: Math.min(...p.map((q) => q[1])), z1: Math.max(...p.map((q) => q[1])) }; };
// a shed with one item of each kind on its roof
const full = (s: Shed, ...others: Shed[]) => {
  const d = make(s, ...others), [x, z] = polyCentre(s.points);
  d.blocks = [{ ...newBlock(d, x, z), id: 'b1', name: `${s.name} · set 1`, shedId: s.id, rows: 2, cols: 3 }];
  d.obstructions = [{ id: 'o1', name: 'Skylight 1', type: 'skylight', x: x + 7, z, w: 1, l: 1, h: 0.05, rotation: 0 }, { id: 'far', name: 'Tank', x: x + 500, z, w: 1, l: 1, h: 1, rotation: 0 }];
  d.walkways = [{ id: 'w1', name: 'Walkway 1', x: x - 7, z, w: 0.3, l: 3, h: 1, rotation: 0 }];
  d.keepouts = [{ id: 'k1', name: 'No-panel area 1', points: rectPoints(x + 5, z + 3, 1, 1, 0) }];
  return refit(d, mods);
};

test('top / middle / bottom / left / centre / right line up with the first shed, which stays', () => {
  const d = make(shed('a', 0, 0), shed('b', 40, 13, 10, 6), shed('c', 80, -9, 12, 14));
  for (const [op, f] of [['top', (b: any) => b.z0], ['bottom', (b: any) => b.z1], ['middle', (b: any) => b.z0 + b.z1]] as const) {
    const r = arrange(d, mods, pick('a', 'b', 'c'), op, 0).design!;
    assert.deepEqual(r.sheds[0], d.sheds[0]);
    for (const id of ['b', 'c']) near(f(box(r, id)), f(box(d, 'a')));
  }
  const v = make(shed('a', 0, 0), shed('b', 13, 40, 10, 6), shed('c', -9, 80, 12, 14));
  for (const [op, f] of [['left', (b: any) => b.x0], ['right', (b: any) => b.x1], ['centre', (b: any) => b.x0 + b.x1]] as const) {
    const r = arrange(v, mods, pick('a', 'b', 'c'), op, 0).design!;
    for (const id of ['b', 'c']) near(f(box(r, id)), f(box(v, 'a')));
  }
});
test('"top" is the north side also for a shed drawn along north-south, in any corner order', () => {
  const a = shed('a', 0, 0, 10, 40), b = shed('b', 30, 8, 10, 20);
  for (let k = 0; k < 4; k++) {
    const turned = { ...a, points: [...a.points.slice(k), ...a.points.slice(0, k)] };
    near(box(arrange(make(turned, b), mods, pick('a', 'b'), 'top', 0).design!, 'b').z0, -20);
    const back = { ...turned, points: [...turned.points].reverse() };
    near(box(arrange(make(back, b), mods, pick('a', 'b'), 'top', 0).design!, 'b').z0, -20);
  }
});
test('side by side: exact gaps on both sides of the first shed, one straight edge', () => {
  const r = arrange(make(shed('a', 0, 0), shed('b', 50, 9), shed('c', -60, -4, 8, 8)), mods, pick('a', 'b', 'c'), 'row', 3).design!;
  near(box(r, 'b').x0 - box(r, 'a').x1, 3); near(box(r, 'a').x0 - box(r, 'c').x1, 3);
  near(box(r, 'b').z0, -5); near(box(r, 'c').z0, -5);
});
test('equal gaps keep the outer sheds and need three', () => {
  const d = make(shed('a', 0, 0), shed('b', 25, 0), shed('c', 100, 0)), r = arrange(d, mods, pick('b', 'a', 'c'), 'evenRow', 0).design!;
  assert.deepEqual(r.sheds[0], d.sheds[0]); assert.deepEqual(r.sheds[2], d.sheds[2]);
  near(box(r, 'b').x0 - box(r, 'a').x1, box(r, 'c').x0 - box(r, 'b').x1);
  assert.ok(arrange(d, mods, pick('a', 'b'), 'evenRow', 0).error);
});
test('a line-up that would put sheds over each other changes nothing', () => {
  const r = arrange(make(shed('a', 0, 0), shed('b', 5, 30)), mods, pick('a', 'b'), 'top', 0);
  assert.equal(r.design, undefined); assert.match(r.error!, /overlap/);
});
test('sheds that share a wall do not overlap; real overlaps are found, also for equal outlines', () => {
  for (const deg of [0, 17.3, 45, 133]) {
    const p = rectPoints(0, 0, 20, 10, deg), c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
    const at = (u: number) => ({ ...shed('b', 0, 0), points: p.map(([x, z]) => [x + u * c, z + u * s] as [number, number]) });
    assert.equal(shedsOverlap({ ...shed('a', 0, 0), points: p }, at(20)), false);
    assert.equal(shedsOverlap({ ...shed('a', 0, 0), points: p }, at(19)), true);
    assert.equal(shedsOverlap({ ...shed('a', 0, 0), points: p }, at(0)), true);
  }
  assert.equal(shedsOverlap(shed('a', 0, 0, 40, 40), shed('b', 0, 0, 4, 4)), true);
  assert.equal(shedsOverlap(shed('a', 0, 0, 40, 4), shed('b', 0, 0, 4, 40)), true);
});
test('a moved shed takes its panels, skylight, walkway and no-panel area; nothing else moves', () => {
  const d = full(shed('a', 0, 0)), r = movePicks(d, pick('a'), [[10, -4]]);
  near(r.blocks[0].x, d.blocks[0].x + 10); near(r.obstructions[0].z, d.obstructions[0].z - 4); near(r.walkways[0].x, d.walkways[0].x + 10);
  near(r.keepouts[0].points[0][0], d.keepouts[0].points[0][0] + 10); assert.deepEqual(r.obstructions[1], d.obstructions[1]);
  assert.equal(designTotals(r, mods).modules, designTotals(d, mods).modules);
});
test('moving onto another shed is refused, moving away from an overlap is not', () => {
  const d = make(shed('a', 0, 0), shed('b', 30, 0));
  assert.match(moveClash(d, movePicks(d, pick('b'), [[-15, 0]]), mods, pick('b'))!, /overlap/);
  const o = make(shed('a', 0, 0), shed('b', 15, 0));
  assert.equal(moveClash(o, movePicks(o, pick('b'), [[2, 0]]), mods, pick('b')), null);
});
test('turning a shed keeps every panel, on flat and sloped roofs, and comes back after a full turn', () => {
  for (const more of [{}, { tilt: 10, slopeAz: 180 }]) {
    const d = full(shed('a', 5, 5, 20, 12, 0, more)), r = refit(rotateShed(d, 'a', 37), mods);
    near(shedRotation(r.sheds[0]), 37, 0.02);
    assert.equal(designTotals(r, mods).modules, designTotals(d, mods).modules);
    near(r.blocks[0].mountHeight, d.blocks[0].mountHeight, 0.03);
    const back = rotateShed(r, 'a', 323);
    near(back.sheds[0].points[0][0], d.sheds[0].points[0][0]); near(back.blocks[0].azimuth % 360, d.blocks[0].azimuth % 360);
  }
});
test('match direction', () => {
  const r = matchDirection(make(shed('a', 0, 0, 20, 10, 12), shed('b', 50, 0, 10, 30, 80)), ['a', 'b']);
  near(shedYaw(r.sheds[1]), shedYaw(r.sheds[0]), 1e-3);
});
test('rectangles: size is read and changed, other shapes are not', () => {
  const s = shed('a', 3, 4, 20, 10, 30);
  assert.deepEqual(rectSize(s), { length: 20, width: 10 });
  const p = resizeRect(s, 8, 25); assert.deepEqual(rectSize({ points: p }), { length: 8, width: 25 });
  near(polyCentre(p)[0], 3); near(shedRotation({ points: p }), 30, 0.05);
  assert.equal(rectSize({ points: [[0, 0], [10, 0], [12, 8], [0, 8]] }), null);
});
test('copies carry everything, stand at the gap, skip taken places and get free names and ids', () => {
  const d = full(shed('1', 0, 0), shed('2', 25, 0)), r = copySheds(d, ['1'], 2, 5, 'right', uid);
  assert.equal(r.ids.length, 2); assert.deepEqual(r.design.sheds.map((s) => s.name), ['Shed 1', 'Shed 2', 'Shed 3', 'Shed 4']);
  assert.equal(designTotals(r.design, mods).modules, 3 * designTotals(d, mods).modules);
  assert.equal(r.design.obstructions.length, 4); assert.equal(r.design.keepouts.length, 3);
  const all = [...r.design.sheds, ...r.design.blocks, ...r.design.obstructions, ...r.design.walkways, ...r.design.keepouts].map((o) => o.id);
  assert.equal(new Set(all).size, all.length);
  for (const a of r.design.sheds) for (const b of r.design.sheds) if (a !== b) assert.equal(shedsOverlap(a, b), false);
  assert.ok(copySheds(d, ['1'], 100, 1, 'right', uid).error);
});
test('deleting a shed removes what stands on it only', () => {
  const r = removePicks(full(shed('a', 0, 0), shed('b', 40, 0)), pick('a'));
  assert.deepEqual([r.sheds.length, r.blocks.length, r.obstructions.length, r.walkways.length, r.keepouts.length], [1, 0, 1, 0, 0]);
});
test('names never repeat after a delete', () => assert.equal(nextName('Shed', [{ name: 'Shed 1' }, { name: 'Shed 3' }]), 'Shed 4'));
test('typed sheds stand in rows without overlap, centred', () => {
  const at = layoutSheds([{ length: 40, width: 20 }, { length: 10, width: 5 }, { length: 30, width: 30 }], 3, 2);
  const s = at.map((p, i) => shed(String(i), p.x, p.z, p.length, p.width));
  assert.equal(s.some((a) => s.some((b) => a !== b && shedsOverlap(a, b))), false);
  near(at[0].z - 10, at[1].z - 2.5); near(at[2].z - 15 - (at[0].z + 10), 3); near(at[0].x - 20, -(at[1].x + 5));
});

test('a taller shed next door shades panels; one that is level, or lower, does not', () => {
  const weather = { source: 't', fetchedAt: '', ghi: Array(12).fill(5), dhi: Array(12).fill(2), temp: Array(12).fill(25) };
  const run = (h: number) => simulate(28, full(shed('a', 0, 0), shed('b', 0, 10.5, 20, 10, 0, { height: h })), mods, weather, DEFAULT_LOSSES);
  const alone = simulate(28, full(shed('a', 0, 0)), mods, weather, DEFAULT_LOSSES);
  near(run(6).annualAc, alone.annualAc, 1e-6); near(run(3).annualAc, alone.annualAc, 1e-6);
  assert.ok(run(14).annualAc < alone.annualAc * 0.97); assert.ok(run(14).shadeFreePct < alone.shadeFreePct);
});
test('ray against a building: over, into, away, sloped', () => {
  const b = shed('b', 0, 20, 20, 10), up = (y: number): number[] => { const l = Math.hypot(1, y); return [0, y / l, 1 / l]; };
  assert.equal(rayHitsShed([0, 1, 0], up(0.1), b, 6), true); assert.equal(rayHitsShed([0, 1, 0], up(0.5), b, 6), false);
  assert.equal(rayHitsShed([0, 1, 0], [0, 0.1, -0.99], b, 6), false); assert.equal(rayHitsShed([0, 7, 0], up(0.01), b, 6), false);
  const high = { ...b, tilt: 45, slopeAz: 0 }; // rises towards the south: 6 m at the near edge, 16 m at the far one
  assert.equal(rayHitsShed([0, 1, 0], up(0.5), high, 16), true);
});

test('a layout is checked before it is stored', () => {
  const d = full(shed('a', 0, 0));
  assert.deepEqual(LAYOUT.sheds(JSON.parse(JSON.stringify(d.sheds))), d.sheds);
  assert.deepEqual(LAYOUT.blocks(JSON.parse(JSON.stringify(d.blocks))), JSON.parse(JSON.stringify(d.blocks)));
  assert.deepEqual(LAYOUT.obstructions(d.obstructions), d.obstructions);
  assert.throws(() => LAYOUT.sheds([{ ...d.sheds[0], height: null }]), InputError);
  assert.throws(() => LAYOUT.sheds([d.sheds[0], d.sheds[0]]), InputError);
  assert.throws(() => LAYOUT.sheds([{ ...d.sheds[0], points: [[0, 0]] }]), InputError);
  assert.throws(() => LAYOUT.blocks('x'), InputError);
});
