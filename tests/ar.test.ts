import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_MODULES as mods, newBlock, newDesign } from '../lib/catalog';
import { angleGap, arModel, arRoofs, AR_MAX_BOXES, cameraHeading, cornerPairs, marksSwapped, place, sideFault, solvePose, turnTo } from '../lib/ar';
import { readArTicket, signArTicket } from '../lib/session';
import { rectPoints, refit } from '../lib/sheds';
import { usdz } from '../lib/usdz';
import type { V3 } from '../lib/mount';

const house = () => {
  const d = newDesign('T', 'residential');
  d.sheds = [{ id: 'r', name: 'Roof', points: rectPoints(40, -15, 12, 9, 0), height: 7, setback: 0.3 }, { id: 'e', name: 'Empty', points: rectPoints(80, 0, 5, 5, 0), height: 3, setback: 0.3 }];
  d.blocks = [{ ...newBlock(d, 40, -15, 'rcchigh'), id: 'b', shedId: 'r', rows: 2, cols: 3 }];
  return refit(d, mods);
};
const near = (a: number[], b: number[], e = 1e-6) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < e, `${a} is not ${b}`));

test('the model stands on the roof surface, in the middle, with the panels facing south', () => {
  const d = house(), m = arModel(d, mods, 'r')!;
  assert.deepEqual(arRoofs(d, mods).map((r) => [r.shed.id, r.panels]), [['r', 6]]);
  assert.equal(m.panels, 6); near([m.kwp], [3.54]);
  near(m.edge[0], [-6, 0, -4.5]);
  assert.ok(m.boxes.every((b) => b.at[1] > 0 && Math.abs(b.at[0]) < 6 && Math.abs(b.at[2]) < 4.5));
  const p = m.boxes.filter((b) => b.kind === 'panel'), low = p.reduce((a, b) => (a.at[1] < b.at[1] ? a : b));
  assert.ok(low.at[2] > 0, 'the low side is the south side');
  for (const b of p) assert.ok(b.y[1] > 0.03 && b.y[2] > 0, 'the glass looks up and to the south');
});

test('corner 1 is on the left when looking out over the side', () => {
  const edge: V3[] = [[-6, 0, -4.5], [6, 0, -4.5], [6, 0, 4.5], [-6, 0, 4.5]];
  for (const pts of [edge, [...edge].reverse()]) {
    const pairs = cornerPairs(pts);
    assert.equal(pairs[0].length, 12); assert.equal(pairs[3].length, 9);
    const north = pairs.find((p) => p.a[2] < 0 && p.b[2] < 0)!;
    near(north.a, [-6, 0, -4.5]); assert.equal(north.from, 'north-west'); assert.equal(north.to, 'north-east');
  }
});

test('two marked corners bring the whole design to its place', () => {
  const edge = arModel(house(), mods, 'r')!.edge;
  for (const yaw of [0, 0.7, -2.4, 3.1]) {
    const real = { yaw, x: 3, y: -1.4, z: -8 }, [pair] = cornerPairs(edge), got = solvePose([pair.a, pair.b], [place(real, pair.a), place(real, pair.b)]);
    for (const p of edge) near(place(got, p), place(real, p));
    // the drawing 40 cm too long: the error is shared by both ends, and the direction stays right
    const w = [place(real, pair.a), place(real, pair.b)], u = [0, 1, 2].map((k) => (w[1][k] - w[0][k]) / pair.length), off = solvePose([pair.a, pair.b], [w[0].map((v, k) => v + u[k] * 0.2) as V3, w[1].map((v, k) => v - u[k] * 0.2) as V3]);
    near([angleGap(off.yaw, yaw)], [0], 1e-6); near(place(off, [0, 0, 0]), place(real, [0, 0, 0]));
  }
  assert.equal(sideFault(12, 12.4), 0); assert.ok(sideFault(12, 9) < 0); assert.ok(angleGap(0.1, 0.1 + Math.PI) > 179);
});

test('corners marked the wrong way round are noticed from where the person stands', () => {
  const [pair] = cornerPairs(arModel(house(), mods, 'r')!.edge);
  for (const yaw of [0, 1.2, -2.8]) {
    const real = { yaw, x: 1, y: 0, z: 2 }, a = place(real, pair.a), b = place(real, pair.b), me = place(real, [1, 1.5, 0]);
    assert.equal(marksSwapped(a, b, me), false); assert.equal(marksSwapped(b, a, me), true);
  }
});

test('the compass gives the direction of the camera and of the design', () => {
  assert.equal(cameraHeading(0, 90, 0), 0); near([cameraHeading(270, 90, 0)!], [90]); near([cameraHeading(90, 60, 0)!], [270]);
  assert.equal(cameraHeading(0, 0, 0), null); // lying on a table: the camera looks down
  // looking east (model x) while the room's axes say "forward" (-z): east must land on forward
  const yaw = turnTo([1, 0], [0, -1]), [x, , z] = place({ yaw, x: 0, y: 0, z: 0 }, [1, 0, 0]);
  near([x, z], [0, -1]);
});

test('the iPhone file is a plain zip whose parts start at multiples of 64', () => {
  const z = usdz(arModel(house(), mods, 'r')!);
  let at = 0; const names: string[] = [];
  while (z.readUInt32LE(at) === 0x04034b50) {
    const n = z.readUInt16LE(at + 26), e = z.readUInt16LE(at + 28), size = z.readUInt32LE(at + 18), data = at + 30 + n + e;
    assert.equal(z.readUInt16LE(at + 8), 0, 'not compressed'); assert.equal(data % 64, 0);
    names.push(z.subarray(at + 30, at + 30 + n).toString()); at = data + size;
  }
  assert.deepEqual(names, ['roof.usda', 'textures/panel.png']);
  assert.ok(z.length < 1e6);
});

test('an AR ticket opens one design and cannot be changed', () => {
  const t = signArTicket('u1', 'd1', 'r');
  assert.deepEqual(readArTicket(t), { userId: 'u1', designId: 'd1', roof: 'r' });
  const [body, sig] = t.split('.'), other = Buffer.from(JSON.stringify({ u: 'u2', d: 'd1', r: 'r', e: 9e9 })).toString('base64url');
  assert.equal(readArTicket(`${other}.${sig}`), null); assert.equal(readArTicket(body), null); assert.equal(readArTicket(''), null);
});

// one big flat roof with the given sets on it
const field = (size: number, sets: object[]) => {
  const d = newDesign('T', 'residential');
  d.sheds = [{ id: 'r', name: 'Roof', points: rectPoints(0, 0, size, size, 0), height: 5, setback: 0 }];
  d.blocks = sets.map((s, i) => ({ ...newBlock(d, 0, 0, 'rcchigh'), id: `b${i}`, shedId: 'r', ...s }));
  return d;
};
test('panels far apart cannot make an endless AR file: the steel counts as well', () => {
  for (const [size, set] of [[1200, { rows: 20, cols: 20, gapH: 20, gapV: 20 }], [3000, { rows: 20, cols: 20, gapH: 50, gapV: 50 }], [30000, { rows: 1, cols: 400, gapH: 50 }]] as const) {
    const t = Date.now(), m = arModel(field(size, [set]), mods, 'r')!;
    assert.equal(m.big, true); assert.equal(m.boxes.length, 0);
    assert.ok(Date.now() - t < 1500, `took ${Date.now() - t} ms`);
  }
  assert.equal(arModel(field(200, [{ rows: 5, cols: 100 }]), mods, 'r')!.big, true, 'more than 400 panels');
});
test('every AR file that is made fits in one answer of the host (4.5 MB)', () => {
  const small = (n: number) => Array.from({ length: n }, (_, i) => ({ rows: 1, cols: 1, x: (i % 20) * 6.123 - 60, z: Math.floor(i / 20) * 6.123 - 60, azimuth: 173.7 }));
  let n = 400; while (arModel(field(300, small(n)), mods, 'r')!.big) n -= 1;
  const m = arModel(field(300, small(n)), mods, 'r')!, size = usdz(m).length;
  assert.ok(n > 100 && m.boxes.length > AR_MAX_BOXES * 0.95, `${n} sets, ${m.boxes.length} boxes`);
  assert.ok(size < 4.4e6, `${size} bytes`);
  const whole = arModel(field(260, [{ rows: 2, cols: 200 }]), mods, 'r')!;
  assert.equal(whole.big, false); assert.equal(whole.panels, 400);
});
