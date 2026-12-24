import type { ModuleSpec, Settings, Block, Design, LossSettings, StructureId } from './types';

// Generic module sizes. Add your own exact models in Settings.
export const BUILTIN_MODULES: ModuleSpec[] = [
  { id: 'm540', name: 'Mono PERC 540 W', watt: 540, length: 2.278, width: 1.134 },
  { id: 'm550', name: 'Mono PERC 550 W', watt: 550, length: 2.278, width: 1.134 },
  { id: 'm580', name: 'TOPCon 580 W', watt: 580, length: 2.278, width: 1.134 },
  { id: 'm590', name: 'TOPCon 590 W', watt: 590, length: 2.278, width: 1.134 },
  { id: 'm600', name: 'TOPCon 600 W', watt: 600, length: 2.382, width: 1.134 },
  { id: 'm620', name: 'TOPCon 620 W', watt: 620, length: 2.382, width: 1.134 },
];

export const DEFAULT_LOSSES: LossSettings = {
  irradianceAdjust: 0, soiling: 2, lid: 1.5, mismatch: 1.5, dcWiring: 1,
  inverterEff: 96, acWiring: 1, unavailability: 0, tempCoeff: -0.32, degradation: 1.5,
};

export const DEFAULT_SETTINGS: Settings = {
  company: { name: 'SunCraft3D', email: '', phone: '', address: '', logo: '' },
  customModules: [],
  losses: DEFAULT_LOSSES,
  googleMapsKey: '',
};

export function allModules(settings?: Settings | null): ModuleSpec[] {
  return [...BUILTIN_MODULES, ...((settings?.customModules || []).map((m) => ({ ...m, custom: true })))];
}
export function findModule(mods: ModuleSpec[], id: string): ModuleSpec {
  return mods.find((m) => m.id === id) || mods[0];
}

export const STRUCTURE_BRAND = 'Sunmount mounting structure';
// tilt is set only for the structure that tilts the panels by itself
// gapV = the clear gap between rows a new set of this structure starts with
// A stand for a flat home roof. The kinds, their clearances and the smallest steel sizes are those of the PM Surya Ghar guidelines
// (Annexure 3, clause 3.12). Sizes in metres, sections as [web, flange]; plate = thickness of the base plate.
// min and max limit the clearance: from the roof up to the lowest panel edge.
export type HomeStand = { clear: number; min: number; max: number; tilt: number; leg: [number, number]; rafter: [number, number]; purlin: [number, number]; plate: number; cross?: boolean };
type Structure = { id: StructureId; name: string; orientation: Block['orientation']; tilt?: number; gapV?: number; home?: HomeStand; legs?: boolean }; // legs = the user gives the length of the front and back legs
export const STRUCTURES: Structure[] = [
  { id: 'longrail', name: 'Long rail', orientation: 'landscape' },
  { id: 'monorail', name: 'Mono rail', orientation: 'portrait' },
  { id: 'minirail', name: 'Mini rail', orientation: 'landscape' },
  { id: 'seam', name: 'Standing seam', orientation: 'landscape' },
  { id: 'reverse', name: 'Reverse tilt', orientation: 'landscape', tilt: 12, gapV: 0.6 },
  { id: 'reversep', name: 'Reverse tilt', orientation: 'portrait', tilt: 12, gapV: 1 },
  // the usual stand of a home: short legs in front, long ones behind. Upright panels lie on purlins over sloping rafters; panels on their long side lie on sloping rails over two level beams
  { id: 'legs', name: 'Traditional stand', orientation: 'portrait', gapV: 0.03, legs: true, home: { clear: 2.1, min: 0.05, max: 8, tilt: 10, leg: [0.06, 0.06], rafter: [0.08, 0.05], purlin: [0.08, 0.05], plate: 0.008 } },
  { id: 'legsl', name: 'Traditional stand', orientation: 'landscape', gapV: 0.03, legs: true, home: { clear: 2.1, min: 0.05, max: 8, tilt: 10, leg: [0.06, 0.06], rafter: [0.08, 0.05], purlin: [0.08, 0.05], plate: 0.008 } },
  { id: 'rcclow', name: 'Low stand', orientation: 'portrait', gapV: 0.03, home: { clear: 0.6, min: 0.3, max: 1, tilt: 10, leg: [0.07, 0.04], rafter: [0.07, 0.04], purlin: [0.06, 0.04], plate: 0.005 } },
  { id: 'rccmid', name: 'Medium stand', orientation: 'portrait', gapV: 0.03, home: { clear: 1.5, min: 1, max: 2, tilt: 10, leg: [0.08, 0.05], rafter: [0.07, 0.04], purlin: [0.07, 0.04], plate: 0.006 } },
  { id: 'rcchigh', name: 'Elevated stand', orientation: 'portrait', gapV: 0.03, home: { clear: 2.44, min: 2, max: 3, tilt: 10, leg: [0.06, 0.06], rafter: [0.08, 0.05], purlin: [0.08, 0.05], plate: 0.008, cross: true } },
  { id: 'rccsuper', name: 'High elevated stand', orientation: 'portrait', gapV: 0.03, home: { clear: 3.2, min: 3, max: 6, tilt: 10, leg: [0.08, 0.08], rafter: [0.08, 0.04], purlin: [0.06, 0.04], plate: 0.01, cross: true } },
  { id: 'ballast', name: 'Ballast, no drilling', orientation: 'portrait', gapV: 0.03, home: { clear: 0.15, min: 0.07, max: 0.15, tilt: 10, leg: [0.04, 0.04], rafter: [0.04, 0.04], purlin: [0.04, 0.04], plate: 0.005 } },
];
export const ELIGIBLE_CLEARANCE = 2.44; // an elevated stand gets the PM Surya Ghar subsidy only from 8 feet up
// The structure a new panel set gets when none was chosen for the design.
export const usualStructure = (type?: string): StructureId => (type === 'residential' ? 'legs' : 'monorail');
export const LEGS = { front: 1.8288, back: 2.286 }; // 6 and 7½ feet: with two rows of panels a tilt of 10°, as the usual kits have it
export const BLOCK_H = 0.3; // height of the smallest concrete block of the guidelines
export const findStructure = (id?: StructureId) => STRUCTURES.find((s) => s.id === id) || STRUCTURES[0];
// Panel sets saved before structures existed are matched by their orientation. Mono rail and mini rail once had their
// orientations the other way round: a set saved then keeps its panels as drawn and takes the name that fits them.
export const structureOf = (b: Block) => {
  const st = findStructure(b.structure || (b.orientation === 'portrait' ? 'monorail' : 'longrail'));
  if ((st.id === 'monorail' || st.id === 'minirail') && st.orientation !== b.orientation) return findStructure(b.orientation === 'portrait' ? 'monorail' : 'minirail');
  return st;
};
// The steel of the stand under a set. The traditional stand takes the sizes of the height class its front legs reach.
export const steelOf = (b: Block): HomeStand | undefined => {
  const st = structureOf(b), h = (b.legFront ?? LEGS.front) + BLOCK_H;
  return st.legs ? findStructure(h <= 1 ? 'rcclow' : h <= 2 ? 'rccmid' : h <= 3 ? 'rcchigh' : 'rccsuper').home : st.home;
};

// Which picture a project uses. A project that already had sheds or panels before aerial pictures existed was drawn
// on the satellite tiles, and the two pictures can sit a few metres apart, so it stays on the tiles until switched by hand.
export const pictureFor = (p: { imagery?: 'auto' | 'solar' | 'tiles'; designs: Design[] }): 'auto' | 'solar' | 'tiles' =>
  p.imagery || (p.designs.some((d) => d.sheds.length || d.blocks.length) ? 'tiles' : 'auto');

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

// roof = the structure for this roof, when it is not the design's usual one
export function newBlock(design: Design, x = 0, z = 0, roof?: StructureId): Block {
  const n = design.blocks.length + 1, st = findStructure(roof || design.defaultStructure || 'monorail'), h = st.home;
  return {
    id: uid(), name: `Block ${n}`, x, z, azimuth: 180, rows: 1, cols: 1, orientation: st.orientation, structure: st.id,
    moduleId: design.defaultModuleId, mounting: st.tilt ? 'rows' : 'flush', tilt: st.tilt ?? h?.tilt ?? 5, ownTilt: !!st.tilt, mountHeight: 1, ...(h ? { clearance: h.clear } : {}), ...(st.legs ? { legFront: LEGS.front, legBack: LEGS.back } : {}),
    gapH: h ? 0.03 : 0.025, gapV: st.gapV ?? 0.025, aisleRowsEvery: 0, aisleRowsGap: 0.6, aisleColsEvery: 0, aisleColsGap: 0.6, removed: [],
  };
}

export function newDesign(name: string, type?: string): Design {
  const now = new Date().toISOString();
  return {
    id: uid(), name, createdAt: now, updatedAt: now, defaultModuleId: 'm590',
    inverter: { name: 'String inverter', kw: type === 'residential' ? 5 : 100, qty: 1 }, structureName: 'Standard mounting structure',
    sheds: [], keepouts: [], blocks: [], obstructions: [], walkways: [], results: null,
  };
}
