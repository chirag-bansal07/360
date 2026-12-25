// The sums behind the panorama of the camera view (lib/arCapture.ts). The picture is a cylinder around the user: across is the
// direction (yaw, 0 = the way the phone looked at the start, clockwise is more), down is the height, in units of the distance.
export const TURN = Math.PI * 2;
export const UP = 1.4, DOWN = 1.2; // the cylinder reaches this far above and below the horizon: 54 degrees up, 50 down

// The same direction as "yaw", counted on from "last", so that a second turn does not start at 0 again.
export const unwrap = (last: number, yaw: number) => last + ((((yaw - last + Math.PI) % TURN) + TURN) % TURN) - Math.PI;

export type Sweep = { start: number; yaw: number; min: number; max: number; pitch: number }; // where the camera looked last, and how far it has turned to both sides
export const sweepFrom = (yaw: number, pitch: number): Sweep => ({ start: yaw, yaw, min: yaw, max: yaw, pitch });
// Takes the next direction of the camera. null = too close to the last one to add anything.
export function sweepOn(s: Sweep, yaw: number, pitch: number): Sweep | null {
  const to = unwrap(s.yaw, yaw);
  if (Math.abs(to - s.yaw) < 0.02 && Math.abs(pitch - s.pitch) < 0.05) return null;
  return { start: s.start, yaw: to, min: Math.min(s.min, to), max: Math.max(s.max, to), pitch };
}

// The part of the cylinder to keep: from which direction and how wide. half = half the width the camera sees.
// After a full turn the start is in the middle of the picture: people start with the panels in view.
export function across(s: Sweep, half: number): { from: number; wide: number } {
  const wide = s.max - s.min;
  return wide >= TURN - 0.01 ? { from: s.start - Math.PI, wide: TURN } : { from: s.min - half * 0.85, wide: Math.min(TURN, wide + half * 1.7) };
}

// The largest rectangle without an empty corner. first and last = the first and last filled row of each column; a column with nothing has last < first.
// Gives the columns from..to and the rows top..low. A phone held crooked for a moment at one end costs a bit of that end, not the top of the whole picture.
export function fullPart(first: number[], last: number[]): { from: number; to: number; top: number; low: number } | null {
  let best = null, most = 0;
  for (let from = 0; from < first.length; from++) {
    let top = 0, low = Infinity;
    for (let to = from; to < first.length; to++) {
      top = Math.max(top, first[to]); low = Math.min(low, last[to]);
      if (low <= top) break;
      const area = (to - from + 1) * (low - top);
      if (area > most) { most = area; best = { from, to, top, low }; }
    }
  }
  return best;
}
