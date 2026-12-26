// 3D scene used by the editor, the 3D view and the report images. Browser only.
// Axes: x = east, y = up, z = south. One unit = one metre.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Design, ModuleSpec, Pt, Results, Shed } from './types';
import { findModule, structureOf } from './catalog';
import { mountParts, partMatrix, type Part } from './mount';
import { bendAt, cutAt, nearOutline, outlineAt, ridgeOf, roofParts, shedRoofY, shedUnder, shedNormal, shedTopY, blockSlots, blockYaw, designBounds, polyCentre, pointInPoly, rad, PANEL_THICK } from './geometry';
import { tileXY, metresPerPixel } from './mercator';
import { imageryInfo, forgetImagery } from './imageryInfo';
import { ridersOf } from './sheds';

export type Selection = { kind: 'block' | 'obstruction' | 'walkway' | 'shed' | 'keepout'; id: string } | null;
export type DrawKind = 'shed' | 'keepout' | 'ridge'; // ridge: two places on the outline of the selected shed
export type ColorMode = 'normal' | 'access' | 'irradiance';
export type Tool = 'select' | 'panels' | 'area'; // area: drag a box to select several items, a click adds or removes one
type Item = NonNullable<Selection>;
const sameItem = (a: Item, b: Item) => a.kind === b.kind && a.id === b.id;
export type EngineEvents = {
  onSelect?: (s: Selection, add?: boolean) => void; // add = Ctrl / Cmd / Shift was held
  onMoveBy?: (items: NonNullable<Selection>[], dx: number, dz: number) => void; // one item or the whole selection was dragged this far
  canMoveBy?: (items: NonNullable<Selection>[], dx: number, dz: number) => boolean; // asked during a drag: false = they may not stand there
  onArea?: (box: { x0: number; z0: number; x1: number; z1: number }) => void; // a selection box was drawn, in metres
  onTogglePanel?: (blockId: string, key: string, action: 'remove' | 'add') => void;
  onHover?: (h: { action: 'remove' | 'add'; x: number; y: number } | null) => void;
  onAzimuth?: (deg: number) => void;
  onVertexMove?: (kind: DrawKind, id: string, index: number, x: number, z: number) => void;
  // closing: the next corner would land on the first one and finish the outline
  onDraw?: (info: { kind: DrawKind; points: Pt[]; cursor: Pt | null; closing?: boolean } | null) => void;
  onRidgeMove?: (id: string, end: 0 | 1, at: number) => void; // one end of the ridge was dragged to this place on the outline
  onCorner?: (sides: [number, number] | null) => void; // a corner is being dragged: the lengths of its two sides now
  onDrawDone?: (kind: DrawKind, points: Pt[]) => void;
  // solar: set when a Google Solar API picture exists for the site; shown = it is the picture in use
  onImagery?: (info: { credit: string; warning: string; provider: string; zoom: number; solar?: { shown: boolean } }) => void;
};

function panelTexture(cellsX: number, cellsY: number, blue: boolean) {
  const c = document.createElement('canvas');
  c.width = cellsX * 32; c.height = cellsY * 32;
  const g = c.getContext('2d')!;
  if (blue) {
    const grad = g.createLinearGradient(0, 0, c.width, c.height);
    grad.addColorStop(0, '#1b5fb4'); grad.addColorStop(1, '#0d3f86');
    g.fillStyle = grad;
  } else g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = blue ? 'rgba(150,195,245,0.75)' : 'rgba(60,70,80,0.35)';
  g.lineWidth = 1.5;
  for (let i = 1; i < cellsX; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, c.height); g.stroke(); }
  for (let j = 1; j < cellsY; j++) { g.beginPath(); g.moveTo(0, j * 32); g.lineTo(c.width, j * 32); g.stroke(); }
  g.strokeStyle = blue ? '#e9eff6' : '#4a5560';
  g.lineWidth = 7;
  g.strokeRect(0, 0, c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// One mesh of a yellow walkway grating: yellow bars around a see-through square hole. The hole keeps the yellow
// colour (only its alpha is 0), so the grating stays yellow when seen from far away.
function gratingTexture() {
  const n = 32, bar = 6, data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const solid = i < bar || i >= n - bar || j < bar || j >= n - bar, k = (j * n + i) * 4;
    data[k] = 245; data[k + 1] = 184; data[k + 2] = 18; data[k + 3] = solid ? 255 : 0;
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// The vanes of an exhaust fan: light and dark metal strips going round it.
function vaneTexture() {
  const c = document.createElement('canvas'); c.width = 32; c.height = 8;
  const g = c.getContext('2d')!;
  g.fillStyle = '#dfe4e8'; g.fillRect(0, 0, 32, 8);
  g.fillStyle = '#7d8790'; g.fillRect(20, 0, 12, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.repeat.set(16, 1);
  t.anisotropy = 8;
  return t;
}

// A roof exhaust fan (turbo ventilator) one metre across and one metre tall, centred: a round neck with a ribbed dome on it.
function fanGeometry() {
  const neck = new THREE.CylinderGeometry(0.3, 0.34, 0.36, 20); neck.translate(0, -0.32, 0);
  const dome = new THREE.SphereGeometry(0.5, 16, 7); dome.scale(1, 0.66, 1); dome.translate(0, 0.17, 0);
  const g = mergeGeometries([neck, dome])!;
  neck.dispose(); dome.dispose();
  return g;
}

// The round handle in the middle of a selected shed: four arrows on an orange disc.
function moveTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ff8a00'; g.strokeStyle = '#ffffff'; g.lineWidth = 7; g.lineCap = g.lineJoin = 'round';
  g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill(); g.stroke();
  for (let i = 0; i < 4; i++) {
    g.save(); g.translate(64, 64); g.rotate((i * Math.PI) / 2);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -38); g.moveTo(-11, -27); g.lineTo(0, -38); g.lineTo(11, -27); g.stroke();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// A shed's name on a dark plate, shown beside the shed while editing.
function labelTexture(text: string) {
  const c = document.createElement('canvas'), font = '600 40px system-ui, "Segoe UI", sans-serif';
  let g = c.getContext('2d')!; g.font = font;
  const t = text.length > 28 ? `${text.slice(0, 27)}…` : text;
  c.width = Math.ceil(g.measureText(t).width) + 44; c.height = 64;
  g = c.getContext('2d')!; g.font = font; g.textBaseline = 'middle'; g.textAlign = 'center';
  g.fillStyle = 'rgba(20,22,26,0.78)'; g.beginPath(); g.roundRect(0, 0, c.width, 64, 20); g.fill();
  g.fillStyle = '#ffffff'; g.fillText(t, c.width / 2, 34);
  const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace;
  return x;
}

const shape = (pts: Pt[]) => new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
// An outline of the plan as a thin surface facing up, y = its height at each place.
function flatShape(pts: Pt[], y: (x: number, z: number) => number) {
  const geo = new THREE.ShapeGeometry(shape(pts)).rotateX(-Math.PI / 2), pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, y(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  return geo;
}

function ramp(stops: [number, number, number, number][], v: number, out: THREE.Color) {
  v = Math.max(0, Math.min(1, v));
  for (let i = 1; i < stops.length; i++) {
    if (v <= stops[i][0]) {
      const a = stops[i - 1], b = stops[i], f = (v - a[0]) / (b[0] - a[0] || 1);
      return out.setRGB((a[1] + (b[1] - a[1]) * f) / 255, (a[2] + (b[2] - a[2]) * f) / 255, (a[3] + (b[3] - a[3]) * f) / 255, THREE.SRGBColorSpace);
    }
  }
  const l = stops[stops.length - 1];
  return out.setRGB(l[1] / 255, l[2] / 255, l[3] / 255, THREE.SRGBColorSpace);
}
const ACCESS_RAMP: [number, number, number, number][] = [[0, 214, 54, 62], [0.5, 240, 200, 60], [1, 132, 204, 70]];
const IRR_RAMP: [number, number, number, number][] = [[0, 150, 40, 120], [0.5, 240, 110, 40], [1, 246, 238, 40]];

// Unsharp mask with a small contrast lift. Makes roof edges, skylights and sheet lines easier to see in soft imagery.
function sharpen(g: CanvasRenderingContext2D, w: number, h: number, amount: number) {
  const im = g.getImageData(0, 0, w, h), a = im.data, o = new Uint8ClampedArray(a);
  const row = w * 4, k = 1 + 4 * amount;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const i = p + c;
        const v = o[i] * k - amount * (o[i - 4] + o[i + 4] + o[i - row] + o[i + row]);
        a[i] = (v - 128) * 1.04 + 128;
      }
    }
  }
  g.putImageData(im, 0, 0);
}

export class Engine {
  readonly ready: Promise<void>;
  credit = 'Imagery © Esri, Maxar, Earthstar Geographics';
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private persp = new THREE.PerspectiveCamera(45, 1, 0.5, 5000);
  private ortho = new THREE.OrthographicCamera(-50, 50, 50, -50, 1, 3000);
  private camera: THREE.Camera;
  private controls!: OrbitControls;
  private ambient = new THREE.AmbientLight(0xffffff, Math.PI);
  private sunLight = new THREE.DirectionalLight(0xffffff, 0);
  private content = new THREE.Group();
  private ground: THREE.Mesh;
  private pickables: THREE.Object3D[] = [];
  private outlines: { line: THREE.Line; kind: string; id: string }[] = [];
  private ghosts: THREE.InstancedMesh[] = [];
  private textures: Record<string, THREE.Texture> = {};
  private view: '2d' | '3d' = '2d';
  private tool: Tool = 'select';
  private selected: Selection = null;
  private also: NonNullable<Selection>[] = []; // further items highlighted in a multi-selection
  private colorMode: ColorMode = 'normal';
  private sunDir: [number, number, number] | null = null;
  private design: Design | null = null;
  private mods: ModuleSpec[] = [];
  private results: Results | null = null;
  private orthoSize = 80;
  private lastH = 0; // height of the canvas the plan was last sized for
  private dirty = true;
  private shadowDirty = true;
  private roofShade: { mat: THREE.ShadowMaterial; up: [number, number, number] }[] = []; // the layer on every roof that shows the shadows falling on it; up = at right angles to that roof
  private raf = 0;
  private moveRaf = 0;
  private pendingMove: PointerEvent | null = null;
  private ro: ResizeObserver;
  private disposed = false;
  private pic: THREE.Group | null = null; // Google Solar API picture of the site
  private picInfo: { dark: boolean; credit: string; tilesCredit: string; warning: string; provider: string; zoom: number } | null = null;
  private picChoice: 'auto' | 'solar' | 'tiles' | undefined;
  // items = what is dragged; objs = everything drawn that goes with it, with the place each had at the start; bx, bz = the
  // place of the item under the pointer, so it lands on whole centimetres; dx, dz = how far it has come
  private drag: null | { items: Item[]; objs: { o: THREE.Object3D; x: number; z: number }[]; bx: number; bz: number; gx: number; gz: number; gy: number; dx: number; dz: number; moved: boolean } = null;
  private collapse: Item | null = null; // an item of a multi-selection was pressed: a plain click (no drag) selects it alone
  private movers: THREE.Mesh[] = [];
  private labels: THREE.Object3D[] = [];
  private area: null | { x: number; y: number; el: HTMLDivElement } = null;
  private down: { x: number; y: number; slop: number } | null = null; // slop = how far it may move and still count as a click or tap
  private readonly coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches; // phone or tablet: bigger handles, lighter graphics
  private fingers = new Map<number, { x: number; y: number }>(); // fingers on the screen now
  private replay = false; // a press is being handed over to the camera controls
  private aimDue = false; // the crosshair is over another place than the drawing knows
  private glide: null | { x: number; z: number; from: number; done: number } = null; // the map is sliding this far
  private loupe: HTMLCanvasElement | null = null; // enlarged view beside the finger while a corner is dragged
  private handles: THREE.Mesh[] = [];
  private vdrag: null | { mesh: THREE.Mesh; y: number; ox: number; oz: number; touch: boolean } = null; // ox, oz = from the finger to the corner
  private draw: null | { kind: DrawKind; pts: Pt[]; cursor: Pt | null; rect: boolean; aim: boolean; on?: Pt[]; y: number } = null; // on = the outline both ends of a ridge lie on, y = the height the pointer is followed at
  private drawGroup = new THREE.Group();

  constructor(private el: HTMLElement, private opts: { lat: number; lng: number; interactive: boolean; plain?: boolean; share?: string; picture?: 'auto' | 'solar' | 'tiles'; ground?: { span: number; x: number; z: number } }, private events: EngineEvents = {}) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true, powerPreference: 'high-performance' }); // stencil: see layGround()
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.coarse ? 2 : 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false; // shadows are redrawn only when the layout or the sun changes, not on every camera move
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color('#dfe5ea');
    el.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';

    const base = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshBasicMaterial({ color: '#cfd6dc' }));
    base.rotation.x = -Math.PI / 2; base.position.y = -0.2;
    this.scene.add(base);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ color: '#b9c2c9' }));
    this.ground.rotation.x = -Math.PI / 2;
    this.scene.add(this.ground, this.ambient, this.sunLight, this.sunLight.target, this.content, this.drawGroup);
    this.sunLight.shadow.mapSize.setScalar(this.coarse ? 2048 : 4096);
    this.sunLight.shadow.bias = -0.00001; // 2 cm; the rest is set in applySun()

    this.ortho.up.set(0, 0, -1);
    this.camera = this.ortho;
    this.makeControls();
    this.fit();

    const dom = this.renderer.domElement;
    // capture phase: runs before the camera controls, so dragging a block does not also pan the map
    dom.addEventListener('pointerdown', this.onDown, true);
    dom.addEventListener('pointermove', this.onMove);
    dom.addEventListener('pointerup', this.onUp);
    dom.addEventListener('pointercancel', this.onCancel);
    dom.addEventListener('pointerleave', () => this.events.onHover?.(null));
    // phones take the graphics memory away from an app in the background; what was drawn is gone when they give it back
    dom.addEventListener('webglcontextrestored', () => { this.shadowDirty = true; this.dirty = true; });
    dom.addEventListener('dblclick', () => { if (this.draw && !this.draw.aim) this.finishDraw(); });
    // a new size empties the canvas: it is drawn again at once, so opening a panel does not make the map blink
    this.ro = new ResizeObserver(() => { this.resize(); this.aimDue = true; this.sizeMarks(); this.renderer.render(this.scene, this.camera); });
    this.ro.observe(el);
    this.resize();
    const loop = () => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      if (this.glide) this.slide();
      if (this.aimDue) { this.aimDue = false; this.aimMoved(); }
      if (this.dirty) {
        this.dirty = false;
        if (this.shadowDirty) { this.shadowDirty = false; this.renderer.shadowMap.needsUpdate = true; }
        this.sizeMarks();
        this.renderer.render(this.scene, this.camera);
        if (this.vdrag?.touch) this.drawLoupe();
      }
    };
    loop();
    this.ready = this.loadImagery();
  }

  // Names, move handles and corner dots keep their size on the screen at every zoom. px = wanted height or radius in
  // pixels, most = the largest it may get in metres (so a handle never hides a small shed).
  private sizeMarks() {
    const h = Math.max(this.el.clientHeight, 1), at = new THREE.Vector3();
    for (const o of [...this.labels, ...this.movers, ...this.handles]) {
      const { px, most = Infinity, wide = 1 } = o.userData;
      const metres = this.view === '2d' ? this.orthoSize / Math.max(this.ortho.zoom, 0.01) / h
        : (2 * Math.tan(THREE.MathUtils.degToRad(this.persp.fov / 2)) * this.persp.position.distanceTo(o.getWorldPosition(at))) / h;
      const k = Math.min(px * metres, most);
      o.scale.set(k * wide, k, k);
      o.updateMatrixWorld();
    }
  }

  // ---------- roofs and shadows ----------
  // A roof is drawn see-through, so that the map below can be read, but to the sun it is solid: what stands on it throws
  // its shadow on the roof, and through the roof no other shadow is seen. So the ground picture is drawn in two parts,
  // with shadows where it is seen directly and without them where it is seen through a roof. The roofs are marked
  // beforehand in the stencil buffer: 1 = a roof covers this pixel. See "sheds" in rebuild().
  private layGround(mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>) {
    const open = mesh.material, covered = open.clone(); // shares the picture
    open.stencilWrite = covered.stencilWrite = true; open.stencilRef = covered.stencilRef = 1;
    open.stencilFunc = THREE.NotEqualStencilFunc; covered.stencilFunc = THREE.EqualStencilFunc;
    mesh.receiveShadow = true;
    mesh.add(new THREE.Mesh(mesh.geometry, covered));
  }

  // ---------- imagery ----------
  private async loadImagery() {
    const { lat, lng } = this.opts;
    if (this.opts.plain) { // project made from shed dimensions: plain ground with a 5 m grid, no satellite picture
      this.credit = '';
      this.ground.geometry.dispose();
      this.ground.geometry = new THREE.PlaneGeometry(1200, 1200);
      (this.ground.material as THREE.MeshLambertMaterial).color.set('#cdd4da');
      this.layGround(this.ground as any);
      const grid = new THREE.GridHelper(1200, 240, '#8f9aa5', '#b4bdc6');
      grid.position.y = 0.02;
      this.scene.add(grid);
      this.events.onImagery?.({ credit: 'No map · plain ground with a 5 m grid', warning: '', provider: 'none', zoom: 0 });
      return;
    }
    const base = this.opts.share ? `/api/share/${this.opts.share}` : '/api'; // a shared link loads its pictures through the link
    let zoom = 18, provider = 'esri', overlay: { sizeE: number; sizeN: number; dx: number; dz: number; rot: number; dark?: boolean } | null = null;
    this.picChoice = this.opts.picture;
    try {
      const info = await imageryInfo(base, lat, lng);
      zoom = info.zoom || 18; provider = info.provider || 'esri'; overlay = info.overlay || null;
      this.credit = info.credit || this.credit;
      if (overlay && overlay.sizeE > 0) {
        this.picInfo = { dark: !!overlay.dark, credit: this.credit, tilesCredit: info.tilesCredit || this.credit, warning: info.warning || '', provider, zoom };
        this.applyPicture();
      } else this.events.onImagery?.({ credit: this.credit, warning: info.warning || '', provider, zoom });
    } catch { /* keep default */ }
    if (this.disposed) return;
    const want = this.opts.ground || { span: 200, x: 0, z: 0 };
    // a site wider than 340 m gets the same number of tiles from a coarser zoom level, so all of it lies on the picture
    const most = Math.ceil(340 / (256 * metresPerPixel(lat, zoom)));
    while (want.span > 340 && zoom > 15 && Math.ceil(want.span / (256 * metresPerPixel(lat, zoom))) > most) zoom--;
    const mpp = metresPerPixel(lat, zoom);
    // Only the ground the layout needs is loaded: "span" metres across, centred x metres east and z metres south of the
    // site point (the middle of what is drawn). Every tile is a paid request.
    const n = Math.max(3, Math.min(16, Math.ceil(want.span / (256 * mpp))));
    const t = tileXY(lat, lng, zoom);
    const x0 = Math.round(t.x + want.x / (256 * mpp) - n / 2), y0 = Math.round(t.y + want.z / (256 * mpp) - n / 2);
    // tiles are collected at their own size in "src", then enlarged and sharpened into the picture on the ground
    const up = Math.max(1, Math.min(3, Math.floor((this.coarse ? 3072 : 4096) / (n * 256))));
    const src = document.createElement('canvas');
    src.width = src.height = n * 256;
    const sg = src.getContext('2d', { willReadFrequently: true })!;
    sg.fillStyle = '#b9c2c9'; sg.fillRect(0, 0, src.width, src.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = n * 256 * up;
    const g = canvas.getContext('2d')!;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.fillStyle = '#b9c2c9'; g.fillRect(0, 0, canvas.width, canvas.height);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const size = n * 256 * mpp;
    this.ground.geometry.dispose();
    this.ground.geometry = new THREE.PlaneGeometry(size, size);
    this.ground.position.set((n * 128 - (t.x - x0) * 256) * mpp, 0, (n * 128 - (t.y - y0) * 256) * mpp);
    (this.ground.material as THREE.MeshLambertMaterial).dispose();
    this.ground.material = new THREE.MeshLambertMaterial({ map: tex });
    this.layGround(this.ground as any);
    const jobs: Promise<void>[] = [];
    // The ground picture is large. It is sent to the graphics card at most three times a second while tiles arrive,
    // not once for every tile, so the screen stays smooth during loading.
    let due: any = 0, failed = 0;
    const show = () => { due = 0; if (this.disposed) return; tex.needsUpdate = true; this.dirty = true; };
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      jobs.push(new Promise((resolve) => {
        const img = new Image();
        img.onload = () => { sg.drawImage(img, i * 256, j * 256, 256, 256); g.drawImage(img, i * 256 * up, j * 256 * up, 256 * up, 256 * up); if (!due) due = setTimeout(show, 330); resolve(); };
        img.onerror = () => { failed++; resolve(); };
        img.src = `${base}/tile/${zoom}/${x0 + i}/${y0 + j}${provider === 'google' ? '?p=google' : ''}`;
      }));
    }
    // the sharp aerial picture of the site itself (Google Solar API), laid just above the tiles
    if (overlay && overlay.sizeE > 0) {
      const o = overlay;
      jobs.push(new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          if (this.disposed) return resolve();
          const t = new THREE.Texture(img);
          t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.renderer.capabilities.getMaxAnisotropy(); t.needsUpdate = true;
          const pic = new THREE.Mesh(new THREE.PlaneGeometry(o.sizeE, o.sizeN), new THREE.MeshLambertMaterial({ map: t, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
          pic.rotation.x = -Math.PI / 2; this.layGround(pic);
          const holder = new THREE.Group();
          holder.add(pic); holder.position.set(o.dx, 0.004, o.dz); holder.rotation.y = (-o.rot * Math.PI) / 180;
          this.scene.add(holder);
          this.pic = holder;
          this.applyPicture(); resolve();
        };
        img.onerror = () => resolve();
        img.src = `${base}/solar?lat=${lat}&lng=${lng}`;
      }));
    }
    await Promise.all(jobs);
    clearTimeout(due);
    if (failed > (n * n) / 2) forgetImagery(base, lat, lng); // the remembered source no longer answers: ask again next time
    if (this.disposed) return;
    try {
      sharpen(sg, src.width, src.height, 0.4);
      g.drawImage(src, 0, 0, canvas.width, canvas.height);
      tex.needsUpdate = true;
    } catch { /* keep the plain picture */ }
    this.dirty = true;
  }

  // Which picture lies under the layout. Not set: the Google Solar API picture, unless it was taken in poor light.
  setPicture(choice?: 'auto' | 'solar' | 'tiles') { this.picChoice = choice; this.applyPicture(); }
  private applyPicture() {
    const p = this.picInfo;
    if (!p) return;
    const shown = this.picChoice === 'solar' || (this.picChoice !== 'tiles' && !p.dark);
    if (this.pic) this.pic.visible = shown;
    this.credit = shown ? p.credit : p.tilesCredit;
    this.events.onImagery?.({ credit: this.credit, warning: p.warning, provider: p.provider, zoom: p.zoom, solar: { shown } });
    this.dirty = true;
  }

  // ---------- data ----------
  setData(design: Design, mods: ModuleSpec[], results: Results | null) {
    this.design = design; this.mods = mods; this.results = results;
    this.rebuild();
  }

  private tex(orientation: string, blue: boolean) {
    const k = `${orientation}-${blue}`;
    if (!this.textures[k]) this.textures[k] = orientation === 'portrait' ? panelTexture(6, 12, blue) : panelTexture(12, 6, blue);
    return this.textures[k];
  }

  private clearContent() {
    this.content.traverse((o: any) => {
      if (o.geometry) o.geometry.dispose();
      if (o.userData.ownMap) o.material.map?.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => m.dispose());
    });
    this.content.clear();
    this.pickables = []; this.outlines = []; this.ghosts = []; this.handles = []; this.movers = []; this.labels = []; this.roofShade = [];
  }

  private rebuild() {
    const d = this.design;
    this.clearContent();
    if (!d) return;
    const colored = this.colorMode !== 'normal';
    let maxIrr = 0;
    if (this.results) for (const v of Object.values(this.results.poaByBlock || {})) maxIrr = Math.max(maxIrr, v);
    const side = new THREE.MeshLambertMaterial({ color: '#2b3440' });
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    for (const b of d.blocks) {
      const m = findModule(this.mods, b.moduleId);
      const { L, active: on, ghost: off } = blockSlots(b, m, d);
      const group = new THREE.Group();
      group.position.set(b.x, 0, b.z);
      group.rotation.y = blockYaw(b.azimuth);
      group.userData.sel = { kind: 'block', id: b.id };
      const onShed = !!b.shedId && (d.sheds || []).some((s) => s.id === b.shedId);
      const geo = new THREE.BoxGeometry(L.Lu, PANEL_THICK, L.Lv);
      const top = new THREE.MeshLambertMaterial({ map: this.tex(b.orientation, !colored) });
      const access = this.results?.access?.[b.id] || {};
      const blockIrr = this.results?.poaByBlock?.[b.id] ?? 0;
      if (on.length) {
        const mesh = new THREE.InstancedMesh(geo, [side, side, top, side, side, side], on.length);
        on.forEach((s, i) => {
          dummy.position.set(s.lx, s.ly, s.lz); dummy.rotation.set(L.tilt, 0, 0); dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          const a = access[s.key] ?? 1;
          if (this.colorMode === 'access') ramp(ACCESS_RAMP, (a - 0.5) * 2, col);
          else if (this.colorMode === 'irradiance') ramp(IRR_RAMP, maxIrr ? ((blockIrr * a) / maxIrr - 0.6) / 0.4 : 1, col);
          else col.setRGB(1, 1, 1);
          mesh.setColorAt(i, col);
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.castShadow = true; mesh.receiveShadow = true;
        mesh.userData = { sel: group.userData.sel, keys: on.map((s) => s.key), action: 'remove' };
        mesh.computeBoundingSphere();
        group.add(mesh); this.pickables.push(mesh);
      }
      if (off.length) {
        const ghost = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.32, depthWrite: false }), off.length);
        off.forEach((s, i) => { dummy.position.set(s.lx, s.ly, s.lz); dummy.rotation.set(L.tilt, 0, 0); dummy.updateMatrix(); ghost.setMatrixAt(i, dummy.matrix); });
        ghost.userData = { sel: group.userData.sel, keys: off.map((s) => s.key), action: 'add' };
        ghost.visible = this.tool === 'panels';
        ghost.computeBoundingSphere();
        group.add(ghost); this.ghosts.push(ghost); this.pickables.push(ghost);
      }
      // a home stand with its legs, rafters and concrete blocks
      const home = !!structureOf(b).home;
      if (home) {
        const all = mountParts(b, L, on, 60000), one = new THREE.BoxGeometry(1, 1, 1);
        const put = (parts: Part[], color: string) => {
          if (!parts.length) return;
          const mesh = new THREE.InstancedMesh(one.clone(), new THREE.MeshLambertMaterial({ color }), parts.length);
          parts.forEach((p, i) => mesh.setMatrixAt(i, dummy.matrix.fromArray(partMatrix(p))));
          mesh.castShadow = mesh.receiveShadow = true;
          group.add(mesh);
        };
        put(all.filter((p) => p.kind !== 'block'), '#a9b2ba'); put(all.filter((p) => p.kind === 'block'), '#c3bfb6');
        one.dispose();
      }
      // support posts so raised panels do not look like they float
      if (b.mountHeight >= 0.3 && !onShed && !home) {
        const nx = Math.max(1, Math.round(L.width / 4));
        const backH = b.mounting === 'flush' ? L.topY : b.mountHeight + L.Lv * Math.sin(L.tilt);
        const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 1, 0.08), new THREE.MeshLambertMaterial({ color: '#8d969e' }), (nx + 1) * 2);
        let k = 0;
        for (let i = 0; i <= nx; i++) for (const [zz, h] of [[L.depth / 2 - 0.05, b.mountHeight], [-L.depth / 2 + 0.05, backH]]) {
          dummy.position.set(-L.width / 2 + (L.width * i) / nx, h / 2 - 0.02, zz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, Math.max(h - 0.04, 0.01), 1); dummy.updateMatrix();
          posts.setMatrixAt(k++, dummy.matrix);
        }
        dummy.scale.set(1, 1, 1);
        posts.castShadow = true;
        group.add(posts);
      }
      // outline follows the panel plane: high edge at the back, low edge at the front
      const hw = L.width / 2 + 0.12, hd = L.depth / 2 + 0.12, y = L.topY + 0.08;
      const yf = b.mounting === 'flush' ? b.mountHeight + 0.08 : y;
      const line = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-hw, y, -hd), new THREE.Vector3(hw, y, -hd), new THREE.Vector3(hw, yf, hd), new THREE.Vector3(-hw, yf, hd)]),
        new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthTest: false }));
      line.renderOrder = 5;
      group.add(line);
      this.outlines.push({ line, kind: 'block', id: b.id });
      this.content.add(group);
    }

    // sheds: a see-through building under the panels, drawn from the outline the user clicked
    type Y = (x: number, z: number) => number;
    const loop = (pts: Pt[], y: Y, color: string) => {
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.map(([x, z]) => new THREE.Vector3(x, y(x, z), z))),
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false }));
      line.renderOrder = 6;
      return line;
    };
    const addHandles = (kind: DrawKind, id: string, pts: Pt[], y: Y, some = (_: number) => true) => {
      const owner = kind === 'ridge' ? 'shed' : kind;
      if (!this.opts.interactive || this.also.length || this.selected?.kind !== owner || this.selected.id !== id) return;
      pts.forEach(([x, z], index) => {
        if (!some(index)) return;
        const h = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: kind === 'ridge' ? '#ffffff' : '#ff8a00', depthTest: false }));
        h.position.set(x, y(x, z), z); h.renderOrder = 8;
        h.userData = { vertex: { kind, id, index }, ref: { kind: owner, id }, px: this.coarse ? 11 : 6.5, most: this.coarse ? 2.4 : 1.2 };
        this.content.add(h); this.handles.push(h);
      });
    };
    // a selected shed (or no-panel area) can be dragged by its outline or by this handle, which panels never cover
    const addMover = (kind: 'shed' | 'keepout', id: string, pts: Pt[], y: Y) => {
      const ref = { kind, id } as Item;
      if (!this.opts.interactive || this.tool === 'panels' || !(this.also.length ? this.also.some((a) => sameItem(a, ref)) : this.selected && sameItem(this.selected, ref))) return;
      const [cx, cz] = polyCentre(pts), xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
      const most = Math.max(0.3, Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) * 0.2);
      if (!this.textures.move) this.textures.move = moveTexture();
      const h = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshBasicMaterial({ map: this.textures.move, transparent: true, depthTest: false }));
      h.rotation.x = -Math.PI / 2; h.position.set(cx, y(cx, cz) + 0.3, cz); h.renderOrder = 8;
      h.userData = { sel: ref, ref, px: this.coarse ? 23 : 17, most: this.coarse ? most * 1.5 : most };
      this.content.add(h); this.movers.push(h);
    };
    for (const sh of d.sheds || []) {
      if (sh.points.length < 3) continue;
      const hgt = Math.max(sh.height, 0.05);
      const ridge = ridgeOf(sh), rim = bendAt(sh.points, ridge); // the outline, with a point where the walls rise to the ridge
      const geo = new THREE.ExtrudeGeometry(shape(rim), { depth: hgt, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      if ((sh.tilt || 0) > 0) { // sloped roof: lift the top of the building to the roof plane
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) if (pos.getY(i) > hgt / 2) pos.setY(i, Math.max(shedRoofY(sh, pos.getX(i), pos.getZ(i)), 0.05));
        pos.needsUpdate = true;
        geo.computeVertexNormals();
      }
      const top: Y = (x, z) => Math.max(shedRoofY(sh, x, z), 0.05), roofY: Y = (x, z) => top(x, z) + 0.05;
      // the walls are solid; the roof is drawn apart from them, below
      const mesh = new THREE.Mesh(geo, [
        new THREE.MeshBasicMaterial({ visible: false }), // still found by a click
        new THREE.MeshLambertMaterial({ color: '#c5ced7' }), // outer faces only: seen through the roof, the inside of the far walls would make the shed look like an open box
      ]);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.sel = { kind: 'shed', id: sh.id };
      mesh.userData.locked = true;
      const line = loop(rim, roofY, '#ffffff');
      this.outlines.push({ line, kind: 'shed', id: sh.id });
      const extra: THREE.Object3D[] = [];
      if (ridge) {
        const ends = ridge.map(([x, z]) => new THREE.Vector3(x, roofY(x, z), z));
        const dash = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ends), new THREE.LineDashedMaterial({ color: '#ffffff', dashSize: 1.2, gapSize: 0.7, transparent: true, opacity: 0.9, depthTest: false })).computeLineDistances();
        dash.renderOrder = 6;
        this.outlines.push({ line: dash, kind: 'shed', id: sh.id });
        // when the sun stands lower than the roof is steep, the shadow on the ground is that of the ridge
        const wall = new THREE.BufferGeometry().setFromPoints([0, 1].flatMap((i) => [new THREE.Vector3(ends[i].x, 0, ends[i].z), new THREE.Vector3(ends[i].x, ends[i].y - 0.2, ends[i].z)]));
        wall.setIndex([0, 1, 2, 2, 1, 3]);
        const cast = new THREE.Mesh(wall, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
        cast.castShadow = true;
        extra.push(dash, cast);
      }
      // a line up every corner, so the plain walls read as separate faces
      const corners = new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(rim.flatMap(([x, z]) => [new THREE.Vector3(x, 0, z), new THREE.Vector3(x, roofY(x, z) - 0.05, z)])),
        new THREE.LineBasicMaterial({ color: '#86909b' }));
      // The roof stays see-through so the satellite picture shows in the plan. Three layers: "cover" draws nothing and marks
      // the roof for the ground picture, "roof" is the tint, "shade" the shadows that fall on it. The highest roof comes
      // first and marks its place with a 2, so a lower roof seen through it shows no shadows there.
      for (const part of roofParts(sh)) {
        const flat = flatShape(part.points, top), [px, pz] = polyCentre(part.points);
        const cover = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp }));
        const roof = new THREE.Mesh(flat, new THREE.MeshLambertMaterial({ color: '#dfe6ee', transparent: true, opacity: 0.42, depthWrite: false }));
        const shade = new THREE.Mesh(flat, new THREE.ShadowMaterial({ depthWrite: false, stencilWrite: true, stencilRef: 2, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp }));
        cover.renderOrder = -1; shade.renderOrder = 1 / (2 + top(px, pz)); // before the ground picture; after the tints, the highest first
        shade.receiveShadow = true;
        this.roofShade.push({ mat: shade.material, up: shedNormal(part) });
        extra.push(cover, roof, shade);
      }
      for (const o of [line, corners, ...extra]) o.userData.ref = mesh.userData.sel; // all of it moves when the shed is dragged
      this.content.add(mesh, line, corners, ...extra); this.pickables.push(mesh);
      addMover('shed', sh.id, sh.points, roofY);
      addHandles('shed', sh.id, sh.points, roofY);
      if (ridge) addHandles('ridge', sh.id, ridge, roofY, (i) => sh.ridge![i] % 1 !== 0); // an end that is a corner of the outline moves with that corner
      if (this.opts.interactive && d.sheds.length > 1) { // names, so the sheds can be told apart
        const map = labelTexture(sh.name), pic = map.image as HTMLCanvasElement;
        const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true }));
        const zs = sh.points.map((q) => q[1]), [cx] = polyCentre(sh.points), z0 = Math.min(...zs);
        tag.position.set(cx, roofY(cx, z0) + 0.4, z0); tag.center.set(0.5, -0.25); // stands just above the north edge
        tag.renderOrder = 7; tag.userData = { ref: mesh.userData.sel, ownMap: true, px: 22, wide: pic.width / pic.height };
        this.content.add(tag); this.labels.push(tag);
      }
    }
    for (const k of d.keepouts || []) {
      if (k.points.length < 3) continue;
      const [cx, cz] = polyCentre(k.points);
      const under = (d.sheds || []).filter((sh) => pointInPoly(cx, cz, sh.points));
      const ky: Y = (x, z) => under.reduce((h, sh) => Math.max(h, shedRoofY(sh, x, z)), 0) + 0.14; // lies on the roof it is drawn over
      const bend = under.map(ridgeOf).find((l) => l && [1, -1].every((s) => cutAt(k.points, l, s as 1 | -1).length > 2)) || null; // it goes over the ridge of this roof
      const pieces = (bend ? [cutAt(k.points, bend, 1), cutAt(k.points, bend, -1)] : [k.points]).map((p) => flatShape(p, ky)), mesh = new THREE.Mesh(pieces.length > 1 ? mergeGeometries(pieces)! : pieces[0], new THREE.MeshBasicMaterial({ color: '#e5484d', transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }));
      if (pieces.length > 1) pieces.forEach((p) => p.dispose());
      mesh.renderOrder = 3;
      mesh.userData.sel = { kind: 'keepout', id: k.id };
      mesh.userData.locked = true;
      const line = loop(bendAt(k.points, bend), (x, z) => ky(x, z) + 0.02, '#e5484d');
      this.outlines.push({ line, kind: 'keepout', id: k.id });
      line.userData.ref = mesh.userData.sel;
      this.content.add(mesh, line); this.pickables.push(mesh);
      addMover('keepout', k.id, k.points, (x, z) => ky(x, z) + 0.02);
      addHandles('keepout', k.id, k.points, (x, z) => ky(x, z) + 0.02);
    }

    const box = (o: { id: string; x: number; z: number; w: number; l: number; h: number; rotation: number; type?: string }, kind: 'obstruction' | 'walkway') => {
      const isWalk = kind === 'walkway';
      let mesh: THREE.Mesh;
      if (isWalk) {
        // a yellow grating: square meshes about 4 cm across, see-through between the bars
        const geo = new THREE.BoxGeometry(o.w, 0.04, o.l);
        const nx = Math.max(1, Math.round(o.w / 0.04)), nz = Math.max(1, Math.round(o.l / 0.04)), uv = geo.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * nx, uv.getY(i) * nz);
        if (!this.textures.grating) this.textures.grating = gratingTexture();
        const edge = new THREE.MeshLambertMaterial({ color: '#e0a80c' });
        const top = new THREE.MeshLambertMaterial({ map: this.textures.grating, alphaTest: 0.5, side: THREE.DoubleSide });
        mesh = new THREE.Mesh(geo, [edge, edge, top, top, edge, edge]);
      } else if (o.type === 'fan') {
        const geo = fanGeometry(); geo.scale(o.w, o.h, o.l);
        if (!this.textures.vanes) this.textures.vanes = vaneTexture();
        mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: '#c9cfd5', map: this.textures.vanes }));
      } else if (o.type === 'skylight') {
        // a clear roof sheet: light comes through it, so it is drawn see-through
        mesh = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, o.l), new THREE.MeshLambertMaterial({ color: '#bfe6ff', transparent: true, opacity: 0.62, depthWrite: false }));
        mesh.renderOrder = 2;
      } else mesh = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, o.l), new THREE.MeshLambertMaterial({ color: '#a7b0b9' }));
      // On a shed these sit on the roof: a walkway lies on the roof surface and follows its tilt, an obstruction stands on it.
      const roof = shedUnder(d, o.x, o.z);
      const base = roof ? shedRoofY(roof, o.x, o.z) : 0;
      const up = new THREE.Vector3(0, 1, 0);
      const turn = new THREE.Quaternion().setFromAxisAngle(up, -rad(o.rotation));
      if (roof) {
        const n = new THREE.Vector3(...shedNormal(roof));
        // a walkway lies just above the panels, straight over its place on the plan; an obstruction stands on the roof with its foot at that place
        if (isWalk) mesh.position.set(o.x, base + 0.2, o.z);
        else mesh.position.set(o.x, base, o.z).addScaledVector(n, o.h / 2);
        mesh.quaternion.copy(new THREE.Quaternion().setFromUnitVectors(up, n).multiply(turn));
      } else {
        mesh.position.set(o.x, isWalk ? o.h + 0.03 : o.h / 2, o.z);
        mesh.quaternion.copy(turn);
      }
      mesh.castShadow = !isWalk && o.type !== 'skylight'; mesh.receiveShadow = true;
      mesh.userData.sel = { kind, id: o.id };
      const hw = o.w / 2 + 0.1, hl = o.l / 2 + 0.1, y = (isWalk ? 0.03 : o.h / 2) + 0.08;
      const line = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-hw, y, -hl), new THREE.Vector3(hw, y, -hl), new THREE.Vector3(hw, y, hl), new THREE.Vector3(-hw, y, hl)]),
        new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, depthTest: false }));
      line.renderOrder = 5;
      if (isWalk) line.userData.quiet = true; // a walkway shows its outline only while it is selected
      mesh.add(line);
      this.outlines.push({ line, kind, id: o.id });
      this.content.add(mesh); this.pickables.push(mesh);
    };
    d.obstructions.forEach((o) => box(o, 'obstruction'));
    d.walkways.forEach((o) => box(o, 'walkway'));
    if (this.drag) this.takeHold(); // drawn anew in the middle of a drag: hold on to the new objects
    this.applySelection();
    this.applySun();
    this.dirty = true; this.shadowDirty = true;
  }

  // ---------- state ----------
  setSelected(s: Selection) {
    const shapes = (x: Selection) => !!x && (x.kind === 'shed' || x.kind === 'keepout');
    const redo = shapes(s) || shapes(this.selected);
    this.selected = s;
    if (redo) this.rebuild(); else this.applySelection(); // corner handles belong to the selected outline
    this.dirty = true;
  }
  setAlso(list: NonNullable<Selection>[]) {
    const sheds = (l: Item[]) => l.some((x) => x.kind === 'shed');
    const redo = sheds(list) || sheds(this.also);
    this.also = list;
    if (redo) this.rebuild(); else this.applySelection(); // the move handles belong to the selected sheds
    this.dirty = true;
  }
  private applySelection() {
    for (const o of this.outlines) {
      const sel = (!!this.selected && this.selected.kind === o.kind && this.selected.id === o.id) || this.also.some((a) => a.kind === o.kind && a.id === o.id);
      const mat = o.line.material as THREE.LineBasicMaterial;
      mat.color.set(sel ? '#ff8a00' : o.kind === 'keepout' ? '#e5484d' : '#ffffff');
      mat.opacity = sel ? 1 : o.kind === 'block' ? 0.55 : o.kind === 'shed' || o.kind === 'keepout' ? 0.9 : 0.4;
      o.line.visible = o.line.userData.quiet ? sel : this.opts.interactive || sel || o.kind === 'shed' || o.kind === 'keepout';
    }
  }
  setTool(t: Tool) {
    this.tool = t;
    if (this.draw) this.cancelDraw();
    if (this.design) this.rebuild();
    this.ghosts.forEach((g) => (g.visible = t === 'panels'));
    this.renderer.domElement.style.cursor = t === 'area' ? 'crosshair' : 'default';
    this.dirty = true;
  }
  setColorMode(m: ColorMode) { if (m !== this.colorMode) { this.colorMode = m; this.rebuild(); } }
  setResults(r: Results | null) { this.results = r; if (this.colorMode !== 'normal') this.rebuild(); }
  setSun(dir: [number, number, number] | null) { this.sunDir = dir; this.applySun(); this.dirty = true; this.shadowDirty = true; }

  private applySun() {
    const dir = this.sunDir;
    if (!dir) { this.ambient.intensity = Math.PI; this.sunLight.intensity = 0; this.sunLight.castShadow = false; return; }
    if (dir[1] <= 0.02) { this.ambient.intensity = Math.PI * 0.28; this.sunLight.intensity = 0; this.sunLight.castShadow = false; return; }
    const b = designBounds(this.design || ({ blocks: [], obstructions: [], walkways: [] } as any), this.mods);
    const R = b.size * 0.8 + 40;
    this.ambient.intensity = Math.PI * 0.42;
    this.sunLight.intensity = (Math.PI * 0.62) / Math.max(dir[1], 0.3);
    this.sunLight.castShadow = true;
    this.sunLight.target.position.set(b.cx, 0, b.cz);
    this.sunLight.position.set(b.cx + dir[0] * 800, dir[1] * 800, b.cz + dir[2] * 800);
    const cam = this.sunLight.shadow.camera;
    cam.left = -R; cam.right = R; cam.top = R; cam.bottom = -R; cam.near = 10; cam.far = 2000;
    cam.updateProjectionMatrix();
    // A shadow starts this far above a surface: one and a half dots of the shadow picture, the least that keeps the panels free of stripes.
    this.sunLight.shadow.normalBias = Math.max(0.02, (1.5 * 2 * R) / this.sunLight.shadow.mapSize.x);
    // A roof in shadow gets as dark as the open ground does: only the light of the sky is left (0.42), without that of the sun.
    for (const { mat, up } of this.roofShade) {
      const sun = (0.62 / Math.max(dir[1], 0.3)) * Math.max(0, up[0] * dir[0] + up[1] * dir[1] + up[2] * dir[2]);
      mat.opacity = 1 - (0.42 / (0.42 + sun)) ** (1 / 2.2);
    }
  }

  // ---------- cameras ----------
  private makeControls() {
    const target = this.controls ? this.controls.target.clone() : new THREE.Vector3();
    this.controls?.dispose();
    const c = new OrbitControls(this.camera as any, this.renderer.domElement);
    c.target.copy(target);
    c.zoomToCursor = true;
    if (this.view === '2d') {
      c.enableRotate = false; c.screenSpacePanning = true;
      c.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
      c.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
      c.minZoom = 0.2; c.maxZoom = 40;
    } else {
      c.screenSpacePanning = false; c.maxPolarAngle = this.aimHeight() ? 1.65 : 1.5; c.minDistance = 3; c.maxDistance = 1500;
    }
    c.addEventListener('change', () => {
      this.dirty = true; this.aimDue = true;
      this.events.onAzimuth?.(this.view === '3d' ? THREE.MathUtils.radToDeg(c.getAzimuthalAngle()) : 0);
    });
    this.controls = c;
    c.update();
  }

  // The height the 3D view turns around: the ground, or on a home the panels on their stand, so that zooming in ends at the stand and not at the wall of the house.
  private aimHeight() { return (this.design?.blocks || []).reduce((y, b) => (structureOf(b).home ? Math.max(y, b.mountHeight) : y), 0); }

  setView(v: '2d' | '3d') {
    if (v === this.view) return;
    const target = this.controls.target.clone(); target.y = v === '3d' ? this.aimHeight() : 0;
    this.view = v;
    if (v === '2d') {
      this.camera = this.ortho;
      this.ortho.position.set(target.x, 600, target.z);
      this.ortho.zoom = 1;
    } else {
      this.camera = this.persp;
      const dist = Math.max(this.orthoSize / Math.max(this.ortho.zoom, 0.01), 12);
      this.persp.position.set(target.x, target.y + dist * 0.75, target.z + dist * 0.85);
    }
    this.controls.target.copy(target);
    this.makeControls();
    if (v === '2d') { this.ortho.lookAt(target); this.fit(); }
    this.resize();
    this.events.onAzimuth?.(v === '3d' ? THREE.MathUtils.radToDeg(this.controls.getAzimuthalAngle()) : 0);
  }

  // Shows the whole layout, or only the outline that is given.
  fit(only?: Pt[]) {
    const xs = only?.map((p) => p[0]) || [], zs = only?.map((p) => p[1]) || [], x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const b = only?.length ? { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, size: Math.max(x1 - x0, z1 - z0, 10), w: Math.max(x1 - x0, 6), h: Math.max(z1 - z0, 6), empty: false }
      : designBounds(this.design || ({ blocks: [], obstructions: [], walkways: [] } as any), this.mods);
    const size = b.empty ? 70 : b.size * 1.5 + 12;
    const a = Math.max(this.el.clientWidth, 10) / Math.max(this.el.clientHeight, 10), tall = a < 1; // a phone held upright: the width decides
    this.glide = null;
    const up = this.view === '3d' ? this.aimHeight() : 0;
    this.controls.target.set(b.cx, up, b.cz); if (this.view === '3d') this.controls.maxPolarAngle = up ? 1.65 : 1.5;
    if (this.view === '2d') {
      this.orthoSize = tall ? Math.max(b.h * 1.25 + 8, (b.w * 1.25 + 8) / a) : size; this.ortho.zoom = 1;
      this.ortho.position.set(b.cx, 600, b.cz);
      this.ortho.lookAt(b.cx, 0, b.cz);
    } else {
      const k = tall ? Math.min(0.85 / a, 2.4) : 1;
      this.persp.position.set(b.cx, up + size * 0.7 * k, b.cz + size * 0.85 * k);
    }
    this.lastH = 0; // the size just worked out is for the canvas as it is now
    this.resize();
    this.controls.update();
    this.dirty = true;
  }

  viewCentre(): { x: number; z: number } { return { x: this.controls.target.x, z: this.controls.target.z }; }

  private resize() {
    const w = Math.max(this.el.clientWidth, 10), h = Math.max(this.el.clientHeight, 10);
    this.renderer.setSize(w, h);
    const a = w / h;
    this.persp.aspect = a; this.persp.updateProjectionMatrix();
    // touch screens: bars and panels come and go below the map; the plan keeps its scale meanwhile, as maps do
    if (this.coarse && this.lastH > 50 && h > 50) this.orthoSize *= h / this.lastH;
    this.lastH = h;
    const half = this.orthoSize / 2;
    this.ortho.left = -half * a; this.ortho.right = half * a; this.ortho.top = half; this.ortho.bottom = -half;
    this.ortho.updateProjectionMatrix();
    this.dirty = true;
  }

  // ---------- pointer ----------
  private ray = new THREE.Raycaster();
  private ndc(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }
  private pick(e: PointerEvent) {
    this.ray.setFromCamera(this.ndc(e), this.camera);
    const hits = this.ray.intersectObjects(this.pickables.filter((p) => p.visible), false);
    // panels, obstructions and walkways win over the shed or no-panel area they sit on
    const flat = (h: THREE.Intersection) => { const k = h.object.userData.sel?.kind; return k === 'shed' || k === 'keepout'; };
    return hits.find((h) => !flat(h)) || hits[0] || null;
  }
  // A finger is wider than the gap between two panels, or than a walkway or a fan: when it lands just beside one, that one is meant.
  private pickTouch(e: PointerEvent) {
    const hit = this.pick(e), kind = hit?.object.userData.sel?.kind;
    if (hit && kind !== 'shed' && kind !== 'keepout') return hit;
    for (const [far, kinds] of [[4, ['block', 'obstruction', 'walkway']], [13, ['obstruction', 'walkway']]] as [number, string[]][]) for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) * Math.PI) / 4, near = this.pick({ clientX: e.clientX + Math.cos(a) * far, clientY: e.clientY + Math.sin(a) * far } as PointerEvent);
      if (near && kinds.includes(near.object.userData.sel?.kind)) return near;
    }
    return hit;
  }
  // The corner dot or move handle nearest to a finger, within reach of it.
  private nearMark(e: PointerEvent, reach = 28): THREE.Mesh | null {
    const r = this.renderer.domElement.getBoundingClientRect(), p = new THREE.Vector3();
    let best: THREE.Mesh | null = null, least = reach;
    for (const m of [...this.handles, ...this.movers]) {
      m.getWorldPosition(p).project(this.camera);
      const far = Math.hypot(r.left + ((p.x + 1) / 2) * r.width - e.clientX, r.top + ((1 - p.y) / 2) * r.height - e.clientY);
      if (far < least) { least = far; best = m; }
    }
    return best;
  }
  // Point under the pointer on the level plane at height y (0 = the ground).
  private groundPoint(e: PointerEvent, y = 0) {
    this.ray.setFromCamera(this.ndc(e), this.camera);
    const p = new THREE.Vector3();
    return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), p) ? p : null;
  }
  // Everything drawn that moves with the dragged items: a shed takes what stands on it along.
  private takeHold() {
    const dr = this.drag, d = this.design;
    if (!dr || !d) return;
    const on = ridersOf(d, dr.items.filter((i) => i.kind === 'shed').map((i) => i.id));
    dr.objs = this.content.children.filter((o) => {
      const ref = (o.userData.ref || o.userData.sel) as Item | undefined;
      return !!ref && (on.has(ref.kind + ref.id) || dr.items.some((i) => sameItem(i, ref)));
    }).map((o) => ({ o, x: o.position.x, z: o.position.z }));
    this.shift();
  }
  private shift() {
    const dr = this.drag!;
    for (const q of dr.objs) { q.o.position.x = q.x + dr.dx; q.o.position.z = q.z + dr.dz; }
    this.dirty = true; this.shadowDirty = true;
  }
  private placeOf(i: Item): { x: number; z: number } {
    const d = this.design!, l: { id: string; x: number; z: number }[] = i.kind === 'block' ? d.blocks : i.kind === 'obstruction' ? d.obstructions : i.kind === 'walkway' ? d.walkways : [];
    return l.find((o) => o.id === i.id) || { x: 0, z: 0 };
  }

  // ---------- drawing an outline by clicking its corners ----------
  // rect: the outline is a rectangle set with three clicks: two corners along one edge, then the far side
  // aim: for touch screens. The corner is not where the finger is (which would hide it) but under a crosshair that stays in
  // the middle of the map: the map is moved below it and addCorner() sets the corner. A tap brings that place under the crosshair.
  startDraw(kind: DrawKind, rect = false, aim = false) {
    const shed = kind === 'ridge' ? this.design?.sheds.find((s) => this.selected?.kind === 'shed' && s.id === this.selected.id) : null;
    if (kind === 'ridge' && !shed) return;
    this.draw = { kind, pts: [], cursor: null, rect, aim, ...(shed ? { on: shed.points, y: shedTopY(shed) } : { y: 0 }) };
    this.renderer.domElement.style.cursor = 'crosshair';
    this.redrawPreview();
    this.tellDraw();
    if (aim) this.aimDue = true;
  }
  private tellDraw() {
    const d = this.draw;
    if (!d) return;
    const c = d.cursor, closing = !d.rect && !d.on && d.pts.length >= 3 && !!c && Math.hypot(c[0] - d.pts[0][0], c[1] - d.pts[0][1]) < this.closeRadius();
    this.events.onDraw?.({ kind: d.kind, points: [...d.pts], cursor: c, closing });
  }
  private aimMoved() {
    if (!this.draw?.aim) return;
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const p = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    this.draw.cursor = p ? this.onEdge(p.x, p.z) : null;
    this.redrawPreview();
    this.tellDraw();
  }
  // While a ridge is drawn, the pointer stands for the nearest place on the outline, and near the middle of a side for that middle.
  private onEdge(x: number, z: number): Pt {
    const on = this.draw?.on; if (!on) return [x, z];
    const at = nearOutline(on, x, z), side = Math.floor(at), mid = outlineAt(on, side + 0.5), q = outlineAt(on, at), a = outlineAt(on, side), b = outlineAt(on, side + 1);
    return Math.hypot(mid[0] - q[0], mid[1] - q[1]) < Math.max(this.closeRadius() * 1.2, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.04) ? mid : q;
  }
  // Sets a corner under the crosshair. False when there is no ground there or it is the corner just set.
  addCorner(): boolean {
    if (!this.draw?.aim) return false;
    if (this.glide) { this.shiftView(this.glide.x * (1 - this.glide.done), this.glide.z * (1 - this.glide.done)); this.glide = null; }
    this.aimMoved();
    const c = this.draw.cursor;
    return !!c && this.placeCorner(c[0], c[1]);
  }
  private placeCorner(x: number, z: number): boolean {
    const d = this.draw!, pt: Pt = d.on ? this.onEdge(x, z) : [Math.round(x * 100) / 100, Math.round(z * 100) / 100];
    if (!d.rect && d.pts.length >= 3 && Math.hypot(pt[0] - d.pts[0][0], pt[1] - d.pts[0][1]) < this.closeRadius()) return this.finishDraw();
    const last = d.pts[d.pts.length - 1];
    if (last && Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 0.05) return false; // second click of a double-click
    if (d.rect && d.pts.length === 2) { // third click: the far side of the rectangle
      d.pts = this.rectFrom(d.pts[0], d.pts[1], pt); d.rect = false;
      return this.finishDraw();
    }
    if (d.on && last && Math.floor(nearOutline(d.on, pt[0], pt[1])) === Math.floor(nearOutline(d.on, last[0], last[1]))) return false; // a ridge ends on another side than it starts
    d.pts.push(pt);
    if (d.on && d.pts.length === 2) return this.finishDraw();
    if (!d.aim) d.cursor = pt;
    this.redrawPreview();
    this.tellDraw();
    return true;
  }
  private shiftView(dx: number, dz: number) {
    this.controls.target.x += dx; this.controls.target.z += dz;
    this.camera.position.x += dx; this.camera.position.z += dz;
    this.controls.update();
    this.dirty = true; this.aimDue = true;
  }
  private slide() {
    const g = this.glide!, t = Math.min(1, (performance.now() - g.from) / 200), k = 1 - (1 - t) ** 3;
    this.shiftView(g.x * (k - g.done), g.z * (k - g.done));
    g.done = k;
    if (t >= 1) this.glide = null;
  }
  cancelDraw() {
    if (!this.draw) return;
    this.draw = null;
    this.redrawPreview();
    this.renderer.domElement.style.cursor = 'default';
    this.events.onDraw?.(null);
  }
  finishDraw() {
    const d = this.draw;
    if (!d || d.pts.length < (d.on ? 2 : 3) || d.rect) return false;
    this.draw = null;
    this.redrawPreview();
    this.renderer.domElement.style.cursor = 'default';
    this.events.onDraw?.(null);
    this.events.onDrawDone?.(d.kind, d.pts);
    return true;
  }
  undoDrawPoint() {
    if (!this.draw || !this.draw.pts.length) return;
    this.draw.pts.pop();
    this.redrawPreview();
    this.tellDraw();
  }
  // The rectangle on the edge a-b that reaches as far across as point c.
  private rectFrom(a: Pt, b: Pt, c: Pt): Pt[] {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / len, nz = (b[0] - a[0]) / len;
    const w = (c[0] - a[0]) * nx + (c[1] - a[1]) * nz, r = (v: number) => Math.round(v * 100) / 100;
    return [a, b, [r(b[0] + nx * w), r(b[1] + nz * w)], [r(a[0] + nx * w), r(a[1] + nz * w)]];
  }
  private closeRadius() { // metres that count as "clicked the first corner again"
    if (this.view === '2d') return Math.max((this.orthoSize / Math.max(this.ortho.zoom, 0.01) / Math.max(this.el.clientHeight, 1)) * (this.draw?.aim ? 18 : 14), 0.15);
    return 0.8;
  }
  // An outline as it is being drawn. On a touch screen it is a band about 3 pixels wide: a hairline is lost on a satellite picture.
  private band(v: THREE.Vector3[], color: string): THREE.Object3D {
    if (!this.coarse || this.view !== '2d') return new THREE.Line(new THREE.BufferGeometry().setFromPoints(v), new THREE.LineBasicMaterial({ color, depthTest: false }));
    const half = (this.orthoSize / Math.max(this.ortho.zoom, 0.01) / Math.max(this.el.clientHeight, 1)) * 1.6, at: number[] = [];
    for (let i = 1; i < v.length; i++) {
      const a = v[i - 1], b = v[i], len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 1e-6) continue;
      const ux = ((b.x - a.x) / len) * half, uz = ((b.z - a.z) / len) * half; // the ends reach out a little, so corners close
      const p = [a.x - ux - uz, a.z - uz + ux], q = [b.x + ux - uz, b.z + uz + ux], r = [b.x + ux + uz, b.z + uz - ux], s = [a.x - ux + uz, a.z - uz - ux];
      for (const [x, z] of [p, q, r, p, r, s]) at.push(x, a.y, z);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, depthTest: false, side: THREE.DoubleSide }));
  }
  private redrawPreview() {
    this.drawGroup.traverse((o: any) => { o.geometry?.dispose(); o.material?.dispose(); });
    this.drawGroup.clear();
    const d = this.draw;
    if (d?.on) { // the middle of every side is marked: a ridge mostly runs from middle to middle
      const r = Math.max(this.closeRadius() * 0.5, 0.2), dot = ([x, z]: Pt, color: string, k = 1) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r * k, 14, 10), new THREE.MeshBasicMaterial({ color, depthTest: false })); m.position.set(x, d.y + 0.3, z); m.renderOrder = 10; this.drawGroup.add(m); };
      d.on.forEach((_, i) => dot(outlineAt(d.on!, i + 0.5), '#ffffff', 0.7));
      const ends = [...d.pts, ...(d.cursor ? [d.cursor] : [])].slice(0, 2);
      if (ends.length === 2) { const line = this.band(ends.map(([x, z]) => new THREE.Vector3(x, d.y + 0.3, z)), '#ffb000'); line.renderOrder = 9; this.drawGroup.add(line); }
      ends.forEach((p) => dot(p, '#ff8a00', 1.2));
    } else if (d && d.pts.length) {
      const color = d.kind === 'shed' ? '#ffb000' : '#ff5a5f';
      const pts = d.rect && d.pts.length === 2 && d.cursor ? this.rectFrom(d.pts[0], d.pts[1], d.cursor) : [...d.pts, ...(d.cursor ? [d.cursor] : [])];
      const v = pts.map(([x, z]) => new THREE.Vector3(x, 0.3, z));
      if (pts.length >= 3) v.push(v[0].clone());
      const line = this.band(v, color);
      line.renderOrder = 9;
      this.drawGroup.add(line);
      const r = Math.max(this.closeRadius() * 0.45, 0.2);
      d.pts.forEach(([x, z], i) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(i === 0 ? r * 1.5 : r, 14, 10), new THREE.MeshBasicMaterial({ color: i === 0 ? '#ffffff' : color, depthTest: false }));
        m.position.set(x, 0.3, z); m.renderOrder = 10;
        this.drawGroup.add(m);
      });
    }
    this.dirty = true;
  }

  // ---------- touch ----------
  // One finger moves the map (or turns the 3D view), two fingers always move and zoom, a tap selects. Only an item that is
  // selected already can be dragged, and a shed only by its round handle, so moving the map never moves the layout.
  private touchDown(e: PointerEvent) {
    const mark = this.nearMark(e);
    if (mark?.userData.vertex) {
      const y = mark.position.y, gp = this.groundPoint(e, y);
      this.vdrag = { mesh: mark, y, ox: gp ? mark.position.x - gp.x : 0, oz: gp ? mark.position.z - gp.z : 0, touch: true };
      this.controls.enabled = false;
      this.renderer.domElement.setPointerCapture(e.pointerId);
      this.showLoupe(e.clientX, e.clientY);
      this.reshapePreview();
      return;
    }
    const hit = mark ? null : this.pickTouch(e), sel = (mark || hit?.object)?.userData.sel as Item | undefined;
    if (!sel || (!mark && (sel.kind === 'shed' || sel.kind === 'keepout'))) return;
    const group = this.also.length > 1 && this.also.some((a) => sameItem(a, sel));
    if (!group && !(this.selected && sameItem(this.selected, sel))) return;
    const gy = Math.max(mark ? mark.position.y : hit!.point.y, 0), gp = this.groundPoint(e, gy);
    if (!gp) return;
    const at = this.placeOf(sel);
    this.drag = { items: group ? [...this.also] : [sel], objs: [], bx: at.x, bz: at.z, gx: gp.x, gz: gp.z, gy, dx: 0, dz: 0, moved: false };
    this.collapse = group && !mark ? sel : null;
    this.controls.enabled = false;
    this.renderer.domElement.setPointerCapture(e.pointerId);
  }
  // A second finger came down: whatever the first one was doing is put back, and both now move and zoom the map.
  private pinch() {
    const busy = this.drag || this.vdrag || this.area, first = [...this.fingers][0];
    this.letGo();
    if (!busy || !first) return;
    this.replay = true; // the camera controls never saw the first finger: tell them about it
    this.renderer.domElement.dispatchEvent(new PointerEvent('pointerdown', { pointerId: first[0], pointerType: 'touch', clientX: first[1].x, clientY: first[1].y, button: 0, buttons: 1 }));
    this.replay = false;
  }
  private letGo() {
    this.down = null; this.collapse = null; this.pendingMove = null;
    if (this.drag) { this.drag.dx = this.drag.dz = 0; this.shift(); this.drag = null; }
    if (this.vdrag) { this.endCorner(); this.rebuild(); }
    if (this.area) { this.area.el.remove(); this.area = null; }
    this.controls.enabled = true;
  }
  private endCorner() {
    this.vdrag = null;
    this.loupe?.remove(); this.loupe = null;
    this.redrawPreview();
    this.events.onCorner?.(null);
  }
  // While a corner is dragged: the outline as it would become, and the lengths of the two sides that meet there.
  private reshapePreview() {
    const v = this.vdrag, d = this.design;
    if (!v || !d) return;
    const u = v.mesh.userData.vertex as { kind: DrawKind; id: string; index: number };
    const from = (u.kind === 'keepout' ? d.keepouts : d.sheds).find((o) => o.id === u.id);
    if (!from) return;
    if (u.kind === 'ridge') { // the end slides along the outline; the lengths are those from it to the two corners of its side
      const on = from.points, at = this.ridgeAt(on, v.mesh.position.x, v.mesh.position.z), end = outlineAt(on, at), other = outlineAt(on, (from as Shed).ridge![1 - u.index]), side = Math.floor(at);
      v.mesh.position.x = end[0]; v.mesh.position.z = end[1];
      this.redrawPreview();
      const line = this.band([end, other].map(([x, z]) => new THREE.Vector3(x, v.y + 0.05, z)), '#ff8a00');
      line.renderOrder = 9; this.drawGroup.add(line);
      this.events.onCorner?.([side, side + 1].map((i) => { const c = outlineAt(on, i); return Math.hypot(c[0] - end[0], c[1] - end[1]); }) as [number, number]);
      return;
    }
    const pts = from.points.map((p, i): Pt => (i === u.index ? [v.mesh.position.x, v.mesh.position.z] : p)), n = pts.length;
    this.redrawPreview();
    const line = this.band([...pts, pts[0]].map(([x, z]) => new THREE.Vector3(x, v.y + 0.05, z)), '#ff8a00');
    line.renderOrder = 9;
    this.drawGroup.add(line);
    const side = (q: Pt) => Math.hypot(q[0] - pts[u.index][0], q[1] - pts[u.index][1]);
    this.events.onCorner?.([side(pts[(u.index + n - 1) % n]), side(pts[(u.index + 1) % n])]);
  }
  // The place on the outline nearest to a point; close to the middle of a side it is that middle.
  private ridgeAt(on: Pt[], x: number, z: number): number {
    const at = nearOutline(on, x, z), side = Math.floor(at), a = outlineAt(on, side), b = outlineAt(on, side + 1), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return Math.abs(at - side - 0.5) * len < Math.min(0.4, len * 0.03) ? side + 0.5 : at;
  }
  private showLoupe(x: number, y: number) {
    const r = this.el.getBoundingClientRect(), S = 128;
    if (!this.loupe) {
      this.loupe = document.createElement('canvas');
      this.loupe.className = 'loupe'; this.loupe.width = this.loupe.height = S * 2;
      this.el.appendChild(this.loupe);
    }
    // above the finger; beside it near the top edge
    const fx = x - r.left, fy = y - r.top, over = fy - S - 44 > 0;
    const left = over ? fx - S / 2 : fx > r.width / 2 ? fx - S - 52 : fx + 52;
    Object.assign(this.loupe.style, { left: `${Math.max(8, Math.min(r.width - S - 8, left))}px`, top: `${over ? fy - S - 44 : Math.max(8, fy - S / 2)}px` });
  }
  private drawLoupe() {
    const g = this.loupe?.getContext('2d'), v = this.vdrag;
    if (!g || !v) return;
    const dom = this.renderer.domElement, W = this.loupe!.width, pr = this.renderer.getPixelRatio(), p = v.mesh.getWorldPosition(new THREE.Vector3()).project(this.camera);
    const cx = ((p.x + 1) / 2) * dom.width, cy = ((1 - p.y) / 2) * dom.height, half = 27 * pr;
    g.fillStyle = '#1c1c1e'; g.fillRect(0, 0, W, W);
    g.drawImage(dom, cx - half, cy - half, half * 2, half * 2, 0, 0, W, W);
  }

  private onDown = (e: PointerEvent) => {
    if (this.replay || e.button !== 0) return;
    const touch = e.pointerType === 'touch';
    this.glide = null;
    if (touch) {
      if (e.isPrimary) this.fingers.clear();
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.fingers.size > 1) { this.pinch(); return; }
    }
    this.down = { x: e.clientX, y: e.clientY, slop: touch ? 10 : 4 };
    if (this.draw) return;
    if (!this.opts.interactive || this.tool === 'panels') return;
    if (this.view === '2d' && (this.tool === 'area' || e.shiftKey)) { // a selection box; a press without a drag counts as a click on the item
      const r = this.el.getBoundingClientRect(), box = document.createElement('div');
      box.className = 'area-box'; box.style.display = 'none';
      this.el.appendChild(box);
      this.area = { x: e.clientX - r.left, y: e.clientY - r.top, el: box };
      this.controls.enabled = false;
      this.renderer.domElement.setPointerCapture(e.pointerId);
      return;
    }
    if (touch) { this.touchDown(e); return; }
    if (this.handles.length) {
      this.ray.setFromCamera(this.ndc(e), this.camera);
      const hh = this.ray.intersectObjects(this.handles, false)[0];
      if (hh) {
        this.vdrag = { mesh: hh.object as THREE.Mesh, y: hh.object.position.y, ox: 0, oz: 0, touch: false };
        this.controls.enabled = false;
        this.renderer.domElement.setPointerCapture(e.pointerId);
        return;
      }
    }
    this.ray.setFromCamera(this.ndc(e), this.camera);
    const mover = this.ray.intersectObjects(this.movers, false)[0];
    const hit = mover || this.pick(e);
    const sel = hit?.object.userData.sel as NonNullable<Selection> | undefined;
    if (hit && sel) {
      const add = this.tool === 'area' || e.ctrlKey || e.metaKey || e.shiftKey;
      const group = this.also.length > 1 && this.also.some((a) => sameItem(a, sel));
      const chosen = group || (!!this.selected && sameItem(this.selected, sel));
      // the drag is measured at the height where the item was grabbed, so on a roof it stays under the pointer in 3D too
      const gy = Math.max(hit.point.y, 0);
      // Ctrl+click only selects, it never drags. A shed is large: it can be dragged only once it is selected, so moving the map never moves a shed.
      const gp = add || (hit.object.userData.locked && !chosen) ? null : this.groundPoint(e, gy);
      if (add) { this.controls.enabled = false; setTimeout(() => { if (!this.drag && !this.vdrag) this.controls.enabled = true; }, 0); }
      if (gp) {
        const at = this.placeOf(sel);
        this.drag = { items: group ? [...this.also] : [sel], objs: [], bx: at.x, bz: at.z, gx: gp.x, gz: gp.z, gy, dx: 0, dz: 0, moved: false };
        this.controls.enabled = false;
        this.renderer.domElement.setPointerCapture(e.pointerId);
      }
      // pressing an item of a multi-selection may be the start of dragging all of it: it is selected alone only on a plain click
      if (group && !add) this.collapse = mover ? null : sel;
      else if (add || !chosen) this.events.onSelect?.(sel, add);
    }
  };
  // The browser took the pointer away (for example a system gesture): everything goes back to where it was.
  private onCancel = (e: PointerEvent) => { this.fingers.delete(e.pointerId); this.letGo(); };

  private onMove = (e: PointerEvent) => {
    const f = this.fingers.get(e.pointerId);
    if (f) { f.x = e.clientX; f.y = e.clientY; if (this.fingers.size > 1) return; } // two fingers: only the camera controls are listening
    this.pendingMove = e;
    if (!this.moveRaf) this.moveRaf = requestAnimationFrame(this.flushMove);
  };
  private flushMove = () => {
    cancelAnimationFrame(this.moveRaf);
    this.moveRaf = 0;
    const e = this.pendingMove;
    this.pendingMove = null;
    if (e && !this.disposed) this.handleMove(e);
  };
  private handleMove(e: PointerEvent) {
    if (this.vdrag) {
      this.ray.setFromCamera(this.ndc(e), this.camera);
      const p = new THREE.Vector3();
      if (this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.vdrag.y), p)) {
        this.vdrag.mesh.position.set(p.x + this.vdrag.ox, this.vdrag.y, p.z + this.vdrag.oz);
        if (this.vdrag.touch) this.showLoupe(e.clientX, e.clientY);
        this.reshapePreview();
        this.dirty = true;
      }
      return;
    }
    if (this.area) {
      const r = this.el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, a = this.area;
      if (Math.hypot(x - a.x, y - a.y) < (this.down?.slop ?? 4) && a.el.style.display === 'none') return;
      Object.assign(a.el.style, { display: 'block', left: `${Math.min(x, a.x)}px`, top: `${Math.min(y, a.y)}px`, width: `${Math.abs(x - a.x)}px`, height: `${Math.abs(y - a.y)}px` });
      return;
    }
    if (this.draw) {
      if (this.draw.aim) return; // the crosshair says where the corner goes
      const gp = this.groundPoint(e, this.draw.y);
      this.draw.cursor = gp ? this.onEdge(gp.x, gp.z) : null;
      this.redrawPreview();
      this.tellDraw();
      return;
    }
    if (this.drag) {
      if (!this.drag.moved && this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < this.down.slop) return;
      const gp = this.groundPoint(e, this.drag.gy);
      if (!gp) return;
      const dr = this.drag, r = (v: number) => Math.round(v * 100) / 100, r3 = (v: number) => Math.round(v * 1000) / 1000;
      if (!dr.moved) { dr.moved = true; this.takeHold(); }
      this.renderer.domElement.style.cursor = 'grabbing';
      const nx = r3(r(dr.bx + gp.x - dr.gx) - dr.bx), nz = r3(r(dr.bz + gp.z - dr.gz) - dr.bz);
      const ok = (x: number, z: number) => !this.events.canMoveBy || this.events.canMoveBy(dr.items, x, z);
      // a place the items may not stand on is skipped; they slide along the limit where they can
      const to = ok(nx, nz) ? [nx, nz] : nx !== dr.dx && ok(nx, dr.dz) ? [nx, dr.dz] : nz !== dr.dz && ok(dr.dx, nz) ? [dr.dx, nz] : null;
      if (to) { dr.dx = to[0]; dr.dz = to[1]; this.shift(); }
      return;
    }
    if (e.buttons) return;
    if (this.tool === 'area') { this.renderer.domElement.style.cursor = 'crosshair'; return; }
    if (this.movers.length) {
      this.ray.setFromCamera(this.ndc(e), this.camera);
      if (this.ray.intersectObjects([...this.handles, ...this.movers], false).length) { this.renderer.domElement.style.cursor = 'move'; return; }
    }
    const hit = this.pick(e);
    if (this.tool === 'panels') {
      const action = hit?.object.userData.action as 'remove' | 'add' | undefined;
      this.renderer.domElement.style.cursor = action ? 'pointer' : 'default';
      this.events.onHover?.(action ? { action, x: e.clientX, y: e.clientY } : null);
    } else if (this.opts.interactive) {
      this.renderer.domElement.style.cursor = hit?.object.userData.sel ? (hit.object.userData.locked && ![...this.also, this.selected].some((a) => a && sameItem(a, hit.object.userData.sel)) ? 'pointer' : 'grab') : 'default';
    }
  }

  private onUp = (e: PointerEvent) => {
    if (this.pendingMove) this.flushMove(); // the last move before the button was released still counts
    this.fingers.delete(e.pointerId);
    const click = !!this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < this.down.slop, touch = e.pointerType === 'touch';
    this.down = null;
    if (this.vdrag) {
      const v = this.vdrag, u = v.mesh.userData.vertex;
      this.endCorner();
      this.controls.enabled = true;
      if (click && touch) { this.rebuild(); return; } // a tap on a corner is not a move
      if (u.kind === 'ridge') { const s = this.design?.sheds.find((q) => q.id === u.id); if (s) this.events.onRidgeMove?.(u.id, u.index, this.ridgeAt(s.points, v.mesh.position.x, v.mesh.position.z)); return; }
      this.events.onVertexMove?.(u.kind, u.id, u.index, Math.round(v.mesh.position.x * 100) / 100, Math.round(v.mesh.position.z * 100) / 100);
      return;
    }
    if (this.area) {
      const a = this.area, r = this.el.getBoundingClientRect();
      a.el.remove(); this.area = null;
      this.controls.enabled = true;
      if (click) {
        const sel = (touch ? this.pickTouch(e) : this.pick(e))?.object.userData.sel as Item | undefined;
        if (sel) this.events.onSelect?.(sel, true);
        return;
      }
      const from = this.groundPoint({ clientX: a.x + r.left, clientY: a.y + r.top } as PointerEvent), to = this.groundPoint(e);
      if (from && to) this.events.onArea?.({ x0: Math.min(from.x, to.x), x1: Math.max(from.x, to.x), z0: Math.min(from.z, to.z), z1: Math.max(from.z, to.z) });
      return;
    }
    if (this.draw) {
      if (!click || e.button !== 0) return;
      const gp = this.groundPoint(e, this.draw.y);
      if (!gp) return;
      if (this.draw.aim) { // the place that was tapped slides under the crosshair
        const c = this.draw.cursor;
        if (c) this.glide = { x: gp.x - this.controls.target.x, z: gp.z - this.controls.target.z, from: performance.now(), done: 0 };
      } else this.placeCorner(gp.x, gp.z);
      return;
    }
    if (this.drag) {
      const d = this.drag;
      this.drag = null;
      this.controls.enabled = true;
      this.renderer.domElement.style.cursor = 'grab';
      const alone = this.collapse; this.collapse = null;
      if (d.dx || d.dz) this.events.onMoveBy?.(d.items, d.dx, d.dz);
      else if (alone && !d.moved) this.events.onSelect?.(alone);
      return;
    }
    if (!click || e.button !== 0) return;
    const hit = this.pick(e);
    if (this.tool === 'panels') {
      const u = hit?.object.userData;
      if (hit && u?.keys && hit.instanceId != null) this.events.onTogglePanel?.(u.sel.id, u.keys[hit.instanceId], u.action);
      return;
    }
    if (this.opts.interactive && touch) this.events.onSelect?.((this.pickTouch(e)?.object.userData.sel as Item | undefined) || null);
    else if (this.opts.interactive && !hit) this.events.onSelect?.(null);
  };

  // ---------- pictures ----------
  // Top-down picture of the whole layout, north up. Used for thumbnails and the report.
  snapshot(o: { size?: number; sun?: [number, number, number] | null; colorMode?: ColorMode; quality?: number } = {}): string {
    const size = o.size || 900;
    const keep = { sun: this.sunDir, mode: this.colorMode, sel: this.selected, also: this.also, tool: this.tool };
    this.selected = null; this.also = [];
    this.tool = 'select';
    if ((o.colorMode || 'normal') !== this.colorMode) { this.colorMode = o.colorMode || 'normal'; }
    this.sunDir = o.sun === undefined ? null : o.sun;
    this.rebuild();
    this.outlines.forEach((x) => (x.line.visible = false));
    this.labels.forEach((x) => (x.visible = false));
    const b = designBounds(this.design || ({ blocks: [], obstructions: [], walkways: [] } as any), this.mods);
    const half = Math.max(b.size * 0.72 + 10, 28);
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 3000);
    cam.up.set(0, 0, -1);
    cam.position.set(b.cx, 600, b.cz);
    cam.lookAt(b.cx, 0, b.cz);
    const pr = this.renderer.getPixelRatio();
    const w = this.el.clientWidth, h = this.el.clientHeight;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(size, size, false);
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, cam);
    const url = this.renderer.domElement.toDataURL('image/jpeg', o.quality || 0.88);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(Math.max(w, 10), Math.max(h, 10));
    this.sunDir = keep.sun; this.colorMode = keep.mode; this.selected = keep.sel; this.also = keep.also; this.tool = keep.tool;
    this.rebuild();
    this.ghosts.forEach((g) => (g.visible = this.tool === 'panels'));
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
    return url;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.moveRaf);
    this.ro.disconnect();
    this.controls.dispose();
    this.clearContent();
    Object.values(this.textures).forEach((t) => t.dispose());
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
