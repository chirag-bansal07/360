// Shading and energy simulation. Pure maths, no network.
// Method: monthly average weather -> typical day per month -> hourly steps.
// Hourly split: Collares-Pereira & Rabl. Tilted plane: isotropic sky (Liu & Jordan).
// Reflection: ASHRAE incidence modifier. Cell temperature: NOCT model.
import type { Design, LossRow, LossSettings, ModuleSpec, MonthRow, Pt, Results, Shed, Weather } from './types';
import { findModule } from './catalog';
import { partAt, roofParts, shedRoofY, shedUnder, shedNormal, shedTopY, pointInPoly, tipToRoof, blockSlots, blockYaw, designSignature, designTotals, rad, PANEL_THICK } from './geometry';
import { MID_DAY, MONTHS, MONTH_DAYS, sunVector, sunsetHourAngle } from './sun';

const HOURS = 16; // solar hours 4.5 .. 19.5
const hourOf = (k: number) => 4.5 + k;

type Box = { c: number[]; u: number[]; v: number[]; n: number[]; hu: number; hv: number; hn: number; r: number; own: number }; // own = the flush set this panel belongs to, or -1
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function sphereMiss(o: number[], s: number[], c: number[], r: number) {
  const dx = c[0] - o[0], dy = c[1] - o[1], dz = c[2] - o[2];
  const t = dx * s[0] + dy * s[1] + dz * s[2];
  if (t < -r) return true;
  return dx * dx + dy * dy + dz * dz - t * t > r * r;
}
function rayHitsBox(o: number[], s: number[], b: Box) {
  const d = [o[0] - b.c[0], o[1] - b.c[1], o[2] - b.c[2]];
  let tmin = 1e-4, tmax = Infinity;
  const axes: [number[], number][] = [[b.u, b.hu], [b.v, b.hv], [b.n, b.hn]];
  for (const [ax, h] of axes) {
    const e = dot(ax, d), f = dot(ax, s);
    if (Math.abs(f) < 1e-9) { if (Math.abs(e) > h) return false; continue; }
    let t1 = (-h - e) / f, t2 = (h - e) / f;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  return true;
}

// Everything that throws a shadow, sorted into a tree of ever smaller spaces. The ray to the sun only looks into the spaces it
// passes through, so a plant of ten thousand panels takes seconds and not minutes.
type Space = { lo: number[]; hi: number[]; boxes?: Box[]; a?: Space; b?: Space };
function spaceOf(boxes: Box[]): Space {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const b of boxes) for (let i = 0; i < 3; i++) {
    const e = Math.abs(b.u[i]) * b.hu + Math.abs(b.v[i]) * b.hv + Math.abs(b.n[i]) * b.hn + 1e-4;
    lo[i] = Math.min(lo[i], b.c[i] - e); hi[i] = Math.max(hi[i], b.c[i] + e);
  }
  if (boxes.length <= 4) return { lo, hi, boxes };
  const ax = hi[0] - lo[0] > hi[2] - lo[2] ? 0 : 2, sorted = [...boxes].sort((p, q) => p.c[ax] - q.c[ax]), half = sorted.length >> 1;
  return { lo, hi, a: spaceOf(sorted.slice(0, half)), b: spaceOf(sorted.slice(half)) };
}
function rayMeets(o: number[], s: number[], lo: number[], hi: number[]) {
  let t0 = 0, t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(s[i]) < 1e-12) { if (o[i] < lo[i] || o[i] > hi[i]) return false; continue; }
    let a = (lo[i] - o[i]) / s[i], b = (hi[i] - o[i]) / s[i];
    if (a > b) { const c = a; a = b; b = c; }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return false;
  }
  return true;
}
// self = the panel the ray starts from; own = its set, when that lies in one plane (it cannot shade itself)
function inShadow(o: number[], s: number[], at: Space, self: Box, own: number): boolean {
  if (!rayMeets(o, s, at.lo, at.hi)) return false;
  if (at.boxes) return at.boxes.some((b) => b !== self && (own < 0 || b.own !== own) && !sphereMiss(o, s, b.c, b.r) && rayHitsBox(o, s, b));
  return inShadow(o, s, at.a!, self, own) || inShadow(o, s, at.b!, self, own);
}

// A neighbouring building as something that throws a shadow: its outline, from the ground up to its roof plane.
// The ray to the sun is followed over the outline; it is blocked where it runs below the roof.
export function rayHitsShed(o: number[], s: number[], shed: Shed, top: number): boolean {
  if (o[1] >= top) return false; // the sun is always above: a ray that starts higher than the roof never meets it
  const p = shed.points, cuts = [0];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b: Pt = p[(i + 1) % p.length], ex = b[0] - a[0], ez = b[1] - a[1], det = s[0] * ez - s[2] * ex;
    if (Math.abs(det) < 1e-12) continue;
    const ax = a[0] - o[0], az = a[1] - o[2], t = (ax * ez - az * ex) / det, u = (ax * s[2] - az * s[0]) / det;
    if (t > 0 && u >= 0 && u <= 1) cuts.push(t);
  }
  cuts.sort((x, y) => x - y);
  cuts.push(cuts[cuts.length - 1] + 1e4); // only matters for a ray that starts inside and never leaves (the sun straight overhead)
  const below = (t: number) => o[1] + s[1] * t < shedRoofY(shed, o[0] + s[0] * t, o[2] + s[2] * t) - 1e-3;
  for (let i = 1; i < cuts.length; i++) {
    const t0 = cuts[i - 1], t1 = cuts[i], m = (t0 + t1) / 2;
    if (t1 - t0 < 1e-9 || !pointInPoly(o[0] + s[0] * m, o[2] + s[2] * m, p)) continue;
    if (below(t0) || below(t1)) return true; // height above the roof changes evenly along the ray: the ends decide
  }
  return false;
}

export function simulate(lat: number, design: Design, mods: ModuleSpec[], weather: Weather, losses: LossSettings): Omit<Results, 'calculatedAt'> {
  const totals = designTotals(design, mods);

  // ---------- geometry ----------
  const things: Box[] = [];
  const blocks = design.blocks.map((b, bi) => {
    const m = findModule(mods, b.moduleId);
    const { L, active } = blockSlots(b, m, design);
    const yaw = blockYaw(b.azimuth), cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(L.tilt), st = Math.sin(L.tilt);
    const u = [cy, 0, -sy], v = [ct * sy, -st, ct * cy], n = [st * sy, ct, st * cy];
    const panels = active.map((s) => {
      const c = [b.x + s.lx * cy + s.lz * sy, s.ly, b.z - s.lx * sy + s.lz * cy];
      const box: Box = { c, u, v, n, hu: L.Lu / 2, hv: L.Lv / 2, hn: PANEL_THICK / 2, r: Math.hypot(L.Lu, L.Lv) / 2 + 0.05, own: b.mounting === 'flush' ? bi : -1 };
      things.push(box);
      return { key: s.key, box };
    });
    return { b, m, n, panels, kwp: (panels.length * m.watt) / 1000, cosTilt: ct };
  });
  for (const o of design.obstructions) {
    const yaw = -rad(o.rotation), cy = Math.cos(yaw), sy = Math.sin(yaw);
    // on a shed the obstruction stands on the roof and leans with it
    const roof = shedUnder(design, o.x, o.z);
    const nn: [number, number, number] = roof ? shedNormal(roof) : [0, 1, 0];
    const base = roof ? shedRoofY(roof, o.x, o.z) : 0;
    const tip = (a: [number, number, number]) => (roof ? tipToRoof(roof, a) : a);
    const box: Box = { c: [o.x + nn[0] * o.h / 2, base + nn[1] * o.h / 2, o.z + nn[2] * o.h / 2], u: tip([cy, 0, -sy]), v: tip([sy, 0, cy]), n: nn, hu: o.w / 2, hv: o.l / 2, hn: o.h / 2, r: Math.hypot(o.w, o.l, o.h) / 2, own: -1 };
    things.push(box);
  }

  const buildings = (design.sheds || []).filter((q) => q.points.length >= 3 && q.height > 0).flatMap(roofParts).map((shed) => {
    const top = shedTopY(shed), xs = shed.points.map((p) => p[0]), zs = shed.points.map((p) => p[1]);
    return { shed, top, lo: [Math.min(...xs) - 1e-4, -1e6, Math.min(...zs) - 1e-4], hi: [Math.max(...xs) + 1e-4, top, Math.max(...zs) + 1e-4] };
  });
  const all = things.length ? spaceOf(things) : null;
  // The buildings that can throw a shadow on a set: the other ones, and on a roof with a ridge its far side, but only for panels with a tilt
  // of their own. Panels that lie on the roof never see the sun over a ridge while the sun is on their face.
  const around = blocks.map(({ b }) => {
    const shed = b.shedId ? design.sheds.find((q) => q.id === b.shedId) : null, far = shed && b.ownTilt && roofParts(shed).length > 1 ? partAt(shed, b.x, b.z).slopeAz : null;
    return buildings.filter((q) => q.shed.id !== b.shedId || (far !== null && q.shed.slopeAz !== far));
  });

  // ---------- shading: which panels are in shadow at each sample hour ----------
  const shadeFrac = blocks.map(() => Array.from({ length: 12 }, () => new Float32Array(HOURS)));
  const access: Results['access'] = {};
  let sunUp = 0, freeSum = 0, panelCount = 0;
  const unshaded = blocks.map((bl) => new Uint16Array(bl.panels.length));
  for (let mth = 0; mth < 12; mth++) {
    for (let k = 0; k < HOURS; k++) {
      const s = sunVector(lat, MID_DAY[mth], hourOf(k));
      if (s[1] < 0.05) continue;
      sunUp++;
      blocks.forEach((bl, bi) => {
        const near = around[bi];
        let shadedCount = 0;
        bl.panels.forEach((p, pi) => {
          const o = [p.box.c[0] + bl.n[0] * 0.05, p.box.c[1] + bl.n[1] * 0.05, p.box.c[2] + bl.n[2] * 0.05];
          const hit = (!!all && inShadow(o, s, all, p.box, p.box.own)) || near.some((q) => rayMeets(o, s, q.lo, q.hi) && rayHitsShed(o, s, q.shed, q.top));
          if (hit) shadedCount++; else unshaded[bi][pi]++;
        });
        if (bl.panels.length) shadeFrac[bi][mth][k] = shadedCount / bl.panels.length;
      });
    }
  }
  blocks.forEach((bl, bi) => {
    access[bl.b.id] = {};
    bl.panels.forEach((p, pi) => {
      const a = sunUp ? unshaded[bi][pi] / sunUp : 1;
      access[bl.b.id][p.key] = Math.round(a * 1000) / 1000;
      freeSum += a; panelCount++;
    });
  });

  // ---------- energy ----------
  const adj = 1 + losses.irradianceAdjust / 100;
  const fSoil = 1 - losses.soiling / 100, fLid = 1 - losses.lid / 100, fMis = 1 - losses.mismatch / 100, fWir = 1 - losses.dcWiring / 100;
  const fInv = losses.inverterEff / 100, fUn = 1 - losses.unavailability / 100, fAcw = 1 - losses.acWiring / 100;
  const gamma = losses.tempCoeff / 100;
  const kwp = totals.kwp, acKw = totals.acKw;
  const dcLimit = acKw > 0 ? acKw / fInv : Infinity;
  const A = { ghi: 0, poa: 0, shade: 0, iam: 0, soil: 0, nom: 0, temp: 0, lid: 0, mis: 0, wir: 0, clip: 0, inv: 0, un: 0, ac: 0 };
  const monthly: MonthRow[] = [];
  const poaByBlock: Record<string, number> = {};
  blocks.forEach((bl) => (poaByBlock[bl.b.id] = 0));

  for (let mth = 0; mth < 12; mth++) {
    const n = MID_DAY[mth], days = MONTH_DAYS[mth];
    const H = weather.ghi[mth] * adj, Hd = Math.min(weather.dhi[mth] * adj, H);
    const ws = sunsetHourAngle(lat, n);
    const a = 0.409 + 0.5016 * Math.sin(ws - Math.PI / 3), bb = 0.6609 - 0.4767 * Math.sin(ws - Math.PI / 3);
    const rt: number[] = [], rd: number[] = [];
    let srt = 0, srd = 0;
    for (let k = 0; k < HOURS; k++) {
      const w = rad((hourOf(k) - 12) * 15);
      const base = Math.abs(w) < ws ? Math.max(0, Math.cos(w) - Math.cos(ws)) : 0;
      rd.push(base); rt.push(base * (a + bb * Math.cos(w)));
      srd += base; srt += base * (a + bb * Math.cos(w));
    }
    const M = { poa: 0, eff: 0, dc: 0, ac: 0 };
    for (let k = 0; k < HOURS; k++) {
      if (!rt[k]) continue;
      const s = sunVector(lat, n, hourOf(k));
      const cosz = Math.max(s[1], 0);
      const I = (H * rt[k]) / srt, Id = Math.min((Hd * rd[k]) / srd, I), Ib = I - Id; // kWh/m2 in this hour
      const Ta = weather.temp[mth] + 4 * Math.cos(((hourOf(k) - 14.5) * Math.PI) / 12);
      let pDc = 0;
      blocks.forEach((bl, bi) => {
        if (!bl.kwp) return;
        const cosi = Math.max(0, dot(bl.n, s));
        const beam = cosz > 0.02 ? Math.min((Ib * cosi) / Math.max(cosz, 0.1), 1.2) : 0;
        const sky = (Id * (1 + bl.cosTilt)) / 2 + (I * 0.2 * (1 - bl.cosTilt)) / 2;
        const beamSh = beam * (1 - shadeFrac[bi][mth][k]);
        const kb = cosi > 0 ? Math.max(0, 1 - 0.05 * (1 / Math.max(cosi, 0.05) - 1)) : 0;
        const gIam = beamSh * kb + sky * 0.96;
        const g = gIam * fSoil;
        const w = kwp ? bl.kwp / kwp : 0;
        A.poa += (beam + sky) * days * w; A.shade += (beamSh + sky) * days * w; A.iam += gIam * days * w; A.soil += g * days * w;
        M.poa += (beam + sky) * days * w; M.eff += g * days * w;
        poaByBlock[bl.b.id] += g * days;
        const noct = bl.b.mounting === 'flush' ? 48 : 45;
        const Tc = Ta + (g / 0.8) * (noct - 20);
        const pNom = bl.kwp * g, pT = pNom * (1 + gamma * (Tc - 25));
        A.nom += pNom * days; A.temp += pT * days;
        pDc += pT;
      });
      A.ghi += I * days;
      const p1 = pDc * fLid, p2 = p1 * fMis, p3 = p2 * fWir, p4 = Math.min(p3, dcLimit), p5 = p4 * fInv, p6 = p5 * fUn, p7 = p6 * fAcw;
      A.lid += p1 * days; A.mis += p2 * days; A.wir += p3 * days; A.clip += p4 * days; A.inv += p5 * days; A.un += p6 * days; A.ac += p7 * days;
      M.dc += p4 * days; M.ac += p7 * days;
    }
    monthly.push({
      month: MONTHS[mth], direct: (H - Hd) * days, diffuse: Hd * days, effective: M.eff, dc: M.dc, ac: M.ac,
      specific: kwp ? M.ac / kwp : 0, pr: kwp && M.poa ? (M.ac / (kwp * M.poa)) * 100 : 0,
    });
  }

  const pct = (now: number, before: number) => (before ? (now / before - 1) * 100 : 0);
  const row = (label: string, value: number, unit: string, p: number | null, stage: LossRow['stage']): LossRow => ({ label, value, unit, pct: p, stage });
  const lossRows: LossRow[] = [
    row('Horizontal global irradiation', A.ghi, 'kWh/m²', null, 'irradiance'),
    row('Global incidence on panel plane', A.poa, 'kWh/m²', pct(A.poa, A.ghi), 'irradiance'),
    row('Near shading', A.shade, 'kWh/m²', pct(A.shade, A.poa), 'irradiance'),
    row('Irradiance after reflection', A.iam, 'kWh/m²', pct(A.iam, A.shade), 'irradiance'),
    row('Soiling', A.soil, 'kWh/m²', pct(A.soil, A.iam), 'irradiance'),
    row('Nominal energy after PV conversion', A.nom, 'kWh', null, 'dc'),
    row('Module temperature loss', A.temp, 'kWh', pct(A.temp, A.nom), 'dc'),
    row('Light induced degradation', A.lid, 'kWh', pct(A.lid, A.temp), 'dc'),
    row('Mismatch, modules and strings', A.mis, 'kWh', pct(A.mis, A.lid), 'dc'),
    row('DC wiring loss', A.wir, 'kWh', pct(A.wir, A.mis), 'dc'),
    row('Inverter clipping', A.clip, 'kWh', pct(A.clip, A.wir), 'ac'),
    row('DC to AC conversion', A.inv, 'kWh', pct(A.inv, A.clip), 'ac'),
    row('System unavailability', A.un, 'kWh', pct(A.un, A.inv), 'ac'),
    row('AC wiring loss', A.ac, 'kWh', pct(A.ac, A.un), 'ac'),
  ];

  return {
    source: weather.source, kwp, acKw, annualAc: A.ac,
    pr: kwp && A.poa ? (A.ac / (kwp * A.poa)) * 100 : 0,
    specific: kwp ? A.ac / kwp : 0,
    shadeFreePct: panelCount ? (freeSum / panelCount) * 100 : 100,
    monthly, losses: lossRows, access, poaByBlock, signature: designSignature(design, mods, losses),
  };
}
