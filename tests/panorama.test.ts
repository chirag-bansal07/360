import test from 'node:test';
import assert from 'node:assert/strict';
import { across, fullPart, sweepFrom, sweepOn, TURN, unwrap, type Sweep } from '../lib/panorama';

const turn = (from: number, to: number, step = 0.03): Sweep => { // the phone gives directions between -180 and 180 degrees
  let s = sweepFrom(Math.atan2(Math.sin(from), Math.cos(from)), 0);
  const n = Math.ceil(Math.abs(to - from) / step);
  for (let i = 1; i <= n; i++) { const a = from + ((to - from) * i) / n; s = sweepOn(s, Math.atan2(Math.sin(a), Math.cos(a)), 0) ?? s; }
  return s;
};
const near = (a: number, b: number, e = 0.03) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test('turning past the back does not start again at zero', () => {
  near(unwrap(3.1, -3.1), TURN - 3.1); near(unwrap(-3.1, 3.1), 3.1 - TURN); near(unwrap(TURN * 2, 0.1), TURN * 2 + 0.1);
  for (const [a, b] of [[0, 2], [2.5, 5], [-3, -5.5], [3, 3 + TURN]]) { const s = turn(a, b); near(s.max - s.min, Math.abs(b - a)); }
});

test('going back does not make the panorama wider, and a still phone adds nothing', () => {
  const s = turn(0, 1); assert.equal(sweepOn(s, s.yaw + 0.01, 0), null); assert.ok(sweepOn(s, s.yaw + 0.01, 0.2), 'tilted: something new is seen');
  const back = sweepOn(s, 0.5, 0)!; near(back.max - back.min, 1);
});

test('a part turn keeps what is seen at both ends, a full turn is one round', () => {
  const p = across(turn(0, 1), 0.3); assert.ok(p.from < 0 && p.from > -0.3 && p.wide > 1.4 && p.wide < 1.6);
  const full = across(turn(0, TURN + 0.05), 0.3); assert.equal(full.wide, TURN); near(full.from + TURN / 2, 0); assert.ok(across(turn(0, TURN - 0.2), 0.3).wide <= TURN);
});

test('the picture has no empty corners, and a crooked end does not cost the top of all of it', () => {
  const first = Array(100).fill(10), last = Array(100).fill(500);
  assert.deepEqual(fullPart(first, last), { from: 0, to: 99, top: 10, low: 500 });
  for (let i = 90; i < 100; i++) first[i] = 260; // the last tenth was seen with the phone tilted down
  assert.deepEqual(fullPart(first, last), { from: 0, to: 89, top: 10, low: 500 });
  first[0] = 700; last[0] = 0; assert.equal(fullPart(first, last)!.from, 1);
  assert.equal(fullPart([5, 5], [0, 0]), null);
});
