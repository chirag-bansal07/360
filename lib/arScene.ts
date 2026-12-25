// The live camera view on Android (WebXR). It finds the roof surface, takes the corners the user marks, and keeps the design on
// the roof in true size while the user walks around. Browser only. Axes of the room: y = up, metres, the start point is the origin.
import * as THREE from 'three';
import { angleGap, cameraHeading, FACE, marksSwapped, panelFace, place, sideFault, solvePose, turnTo, type ArModel, type CornerPair, type Pose } from './ar';
import { partMatrix, type V3 } from './mount';
import { ArCapture, IDLE, type FilmInfo, type Take } from './arCapture';

export type ArStep = 'corner1' | 'corner2' | 'check' | 'placed';
export type ArInfo = {
  step: ArStep; floor: boolean; // floor = the camera sees a surface to aim at
  far: number; // metres from the phone to the aim point
  side: number; // corner 2: metres marked so far
  fault: number; // check: how much the marked side differs from the drawn one
  level: number; // check: how much the two corners differ in height, beyond the design
  turned: boolean; // placed: the compass says the design faces the wrong way
  film: boolean; // the page gets the camera picture, so it can record
} & FilmInfo;
type Mark = { p: THREE.Vector3; anchor: XRAnchor | null; off: THREE.Vector3; eye: THREE.Vector3 }; // eye = where the phone was
const START: ArInfo = { step: 'corner1', floor: false, far: 0, side: 0, fault: 0, level: 0, turned: false, film: false, ...IDLE };
const v3 = (p: V3) => new THREE.Vector3(...p), arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

export const arOnThisPhone = async (): Promise<boolean> => { try { return !!(await navigator.xr?.isSessionSupported('immersive-ar')); } catch { return false; } };

// Some phones lost the camera view when a page asked for the camera picture. Where that happened, it is not asked for again in this tab.
const NO_FILM = 'sc:ar:nofilm';
const mayFilm = () => { try { return !sessionStorage.getItem(NO_FILM); } catch { return true; } };

export class ArScene {
  info: ArInfo = { ...START };
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera();
  private home = new THREE.Group(); private frame = new THREE.Group(); private solid = new THREE.Group();
  private aim: THREE.Group; private tape: THREE.Mesh; private pin: THREE.Mesh;
  private session: XRSession | null = null; private hits: XRHitTestSource | null = null;
  private seen: { t: number; p: THREE.Vector3 }[] = []; private aimAt: THREE.Vector3 | null = null;
  private marks: Mark[] = []; private want: ((e: string) => void) | null = null;
  private turnBy = 0; private moved = new THREE.Vector3(); private half = false; // set by hand; half = turned round
  private free: { pose: Pose; anchor: XRAnchor | null; base: THREE.Vector3 | null } | null = null; // placed without corners; base = where its anchor was first
  private film: ArCapture; private lines = true; // lines = the outline of the roof is wanted
  private compass: number | null = null; private bin: { dispose(): void }[] = [];

  constructor(private root: HTMLElement, private model: ArModel, public pair: CornerPair, sun: V3 | null, private onInfo: (i: ArInfo) => void, private onEnd: () => void, onTake: (t: Take | string) => void) {
    const r = this.r = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.film = new ArCapture(r, this.scene, onTake);
    r.domElement.addEventListener('webglcontextlost', () => {
      if (!this.session) return;
      if (this.session.enabledFeatures?.includes('camera-access') && document.visibilityState === 'visible') { try { sessionStorage.setItem(NO_FILM, '1'); } catch { /* storage off */ } onTake('The camera view stopped. Open it again. Video and Panorama are off for now: use the screen recorder of the phone.'); }
      this.film.cancel(); this.stop();
    });
    r.xr.enabled = true; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.sky(); this.build(sun);
    const paint = (color: string, opacity = 1) => this.keep(new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthTest: false }));
    this.aim = new THREE.Group();
    const ring = new THREE.Mesh(this.keep(new THREE.RingGeometry(0.11, 0.135, 40).rotateX(-Math.PI / 2)), paint('#ff8a00')), dot = new THREE.Mesh(this.keep(new THREE.CircleGeometry(0.018, 20).rotateX(-Math.PI / 2)), paint('#ffffff'));
    this.aim.add(ring, dot); this.aim.renderOrder = 10; ring.renderOrder = dot.renderOrder = 10;
    this.tape = new THREE.Mesh(this.keep(new THREE.BoxGeometry(1, 1, 1)), paint('#ffffff', 0.9)); this.tape.renderOrder = 9;
    this.pin = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 24)), paint('#ff8a00')); this.pin.renderOrder = 9;
    for (const o of [this.aim, this.tape, this.pin, this.home]) { o.visible = false; this.scene.add(o); }
  }
  private keep<T extends { dispose(): void }>(x: T): T { this.bin.push(x); return x; }

  // A plain sky with a bright horizon, so glass and steel have something to reflect.
  private sky() {
    const s = new THREE.Scene(), geo = new THREE.SphereGeometry(10, 24, 12), mat = new THREE.ShaderMaterial({ side: THREE.BackSide,
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 d; void main(){ float h = normalize(d).y; vec3 up = mix(vec3(0.95,0.97,1.0), vec3(0.30,0.48,0.80), smoothstep(0.0, 0.8, h)); gl_FragColor = vec4(h > 0.0 ? up : mix(vec3(0.62,0.60,0.56), vec3(0.42,0.40,0.38), smoothstep(0.0, 0.4, -h)), 1.0); }' });
    s.add(new THREE.Mesh(geo, mat));
    const p = new THREE.PMREMGenerator(this.r), t = this.keep(p.fromScene(s));
    this.scene.environment = t.texture; this.scene.environmentIntensity = 0.75;
    p.dispose(); geo.dispose(); mat.dispose();
  }

  private build(sun: V3 | null) {
    const { model: m, solid } = this, box = this.keep(new THREE.BoxGeometry(1, 1, 1)), mat = new THREE.Matrix4();
    const std = (color: string, metalness: number, roughness: number) => this.keep(new THREE.MeshStandardMaterial({ color, metalness, roughness }));
    const rgb = panelFace(), px = new Uint8Array(FACE.w * FACE.h * 4);
    for (let i = 0; i < FACE.w * FACE.h; i++) { px[i * 4] = rgb[i * 3]; px[i * 4 + 1] = rgb[i * 3 + 1]; px[i * 4 + 2] = rgb[i * 3 + 2]; px[i * 4 + 3] = 255; }
    const map = this.keep(new THREE.DataTexture(px, FACE.w, FACE.h)); map.colorSpace = THREE.SRGBColorSpace; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.anisotropy = 8; map.needsUpdate = true;
    const glass = this.keep(new THREE.MeshStandardMaterial({ map, metalness: 0, roughness: 0.14 })), rim = std('#aeb4ba', 0.7, 0.4), back = std('#c9cdd2', 0, 0.55);
    const put = (list: ArModel['boxes'], g: THREE.BufferGeometry, q: THREE.Material | THREE.Material[]) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(g, q, list.length);
      list.forEach((b, i) => mesh.setMatrixAt(i, mat.fromArray(partMatrix(b))));
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; solid.add(mesh); this.bin.push(mesh);
    };
    const turned = this.keep(box.clone()), uv = turned.attributes.uv; // a panel on its long side: the picture is turned with it
    for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, 1 - v, u); }
    const faces = [rim, rim, glass, back, rim, rim];
    put(m.boxes.filter((b) => b.kind === 'panel' && !b.turned), box, faces); put(m.boxes.filter((b) => b.kind === 'panel' && b.turned), turned, faces);
    put(m.boxes.filter((b) => b.kind !== 'panel' && b.kind !== 'block'), box, std('#a4abb2', 0.65, 0.45)); put(m.boxes.filter((b) => b.kind === 'block'), box, std('#a8a296', 0, 0.95));
    // the light of the real sun at this hour; the shadow falls on the real roof
    const up = sun && sun[1] > 0.12 ? sun : ([0.25, 0.9, 0.35] as V3), far = m.radius + 6, light = new THREE.DirectionalLight('#fff4e2', sun && sun[1] > 0.12 ? 2.6 : 1.2);
    light.position.set(up[0] * 40, up[1] * 40, up[2] * 40); light.castShadow = true; light.shadow.mapSize.set(2048, 2048); light.shadow.bias = -0.002; light.shadow.normalBias = 0.045; light.shadow.radius = 2;
    Object.assign(light.shadow.camera, { left: -far, right: far, top: far, bottom: -far, near: 1, far: 90 });
    solid.add(light, light.target);
    const flat = (grow: number) => new THREE.Shape(m.edge.map((p) => { const l = Math.hypot(p[0], p[2]) || 1; return new THREE.Vector2(p[0] * (1 + grow / l), -p[2] * (1 + grow / l)); }));
    const g = this.keep(new THREE.ShapeGeometry(flat(1)).rotateX(-Math.PI / 2));
    if (!m.roof.flat) { // the roof plane through its first corners
      const plane = new THREE.Plane().setFromCoplanarPoints(v3(m.edge[0]), v3(m.edge[1]), v3(m.edge[2])), at = g.attributes.position;
      for (let i = 0; i < at.count; i++) at.setY(i, -(plane.normal.x * at.getX(i) + plane.normal.z * at.getZ(i) + plane.constant) / (plane.normal.y || 1));
      g.computeVertexNormals();
    }
    const floor = new THREE.Mesh(g, this.keep(new THREE.ShadowMaterial({ opacity: 0.42 }))); floor.receiveShadow = true; floor.position.y = 0.004; solid.add(floor);
    const line = this.keep(new THREE.MeshBasicMaterial({ color: '#ff8a00', transparent: true, opacity: 0.95 }));
    m.edge.forEach((p, i) => { const a = v3(p), b = v3(m.edge[(i + 1) % m.edge.length]), bar = new THREE.Mesh(box, line); this.stretch(bar, a, b, 0.045); this.frame.add(bar); });
    this.home.add(solid, this.frame);
  }
  private stretch(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, w: number) {
    const d = b.clone().sub(a), l = d.length();
    o.position.copy(a).add(b).multiplyScalar(0.5); o.position.y += 0.008; o.scale.set(w, 0.008, Math.max(l, 1e-3));
    if (l > 1e-3) o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.divideScalar(l));
  }

  // Must be called from a tap: the browser asks for the camera.
  async start() {
    const s = await navigator.xr!.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'dom-overlay'], optionalFeatures: ['anchors', ...(mayFilm() ? ['camera-access'] : [])], domOverlay: { root: this.root } } as XRSessionInit);
    this.session = s;
    s.addEventListener('end', this.ended);
    window.addEventListener('deviceorientationabsolute' as any, this.needle);
    try {
      this.r.xr.setReferenceSpaceType('local');
      await this.r.xr.setSession(s);
      this.hits = (await s.requestHitTestSource!({ space: await s.requestReferenceSpace('viewer') })) ?? null;
      this.r.setAnimationLoop(this.draw);
    } catch (e) { s.end().catch(() => {}); throw e; }
  }
  private needle = (e: DeviceOrientationEvent) => { this.compass = e.alpha == null || e.beta == null || e.gamma == null ? null : cameraHeading(e.alpha, e.beta, e.gamma); };
  private ended = () => { this.session = null; if (this.info.take) this.film.finish(); this.r.setAnimationLoop(null); window.removeEventListener('deviceorientationabsolute' as any, this.needle); this.want?.('ended'); this.want = null; this.onEnd(); };
  stop() { this.session?.end().catch(() => {}); }
  dispose() { this.stop(); this.r.setAnimationLoop(null); window.removeEventListener('deviceorientationabsolute' as any, this.needle); this.film.dispose(); this.bin.forEach((x) => x.dispose()); this.r.dispose(); }

  private tell(p: Partial<ArInfo>) {
    const n = { ...this.info, ...p };
    if ((Object.keys(n) as (keyof ArInfo)[]).some((k) => n[k] !== this.info[k])) { this.info = n; this.onInfo(n); }
  }

  // ---------- what the buttons do ----------
  // Marks the corner under the aim. Gives a reason when it cannot, or an empty text.
  mark(): Promise<string> {
    if (!this.aimAt) return Promise.resolve('Point the camera at the roof floor first.');
    return new Promise((ok) => { this.want?.(''); this.want = ok; }); // taken in the next picture: an anchor can be made only there
  }
  back() {
    const gone = this.marks.pop(); gone?.anchor?.delete();
    if (this.info.step === 'placed' || this.info.step === 'check' || this.marks.length === 0) this.again(); else this.tell({ step: 'corner1' });
  }
  again(pair?: CornerPair) {
    this.marks.forEach((m) => m.anchor?.delete()); this.free?.anchor?.delete();
    this.marks = []; this.free = null; this.turnBy = 0; this.moved.set(0, 0, 0); this.half = false; if (pair) this.pair = pair;
    this.home.visible = this.pin.visible = this.tape.visible = false;
    this.tell({ ...START, floor: this.info.floor, far: this.info.far, film: this.info.film });
  }
  accept() { this.settle(); }
  turnRound() { this.half = !this.half; this.tell({ turned: false }); }
  keepSide() { this.tell({ turned: false }); }
  // Puts the middle of the design at the aim point, without corners. The compass turns it to the right direction, or the user does.
  drop(): string {
    if (!this.aimAt) return 'Point the camera at the roof floor first.';
    const at = this.aimAt.clone(), yaw = this.northYaw() ?? this.facingYaw();
    this.again(); this.free = { pose: { yaw, x: at.x, y: at.y, z: at.z }, anchor: null, base: null };
    this.want = () => {}; // its anchor is made in the next picture
    this.tell({ step: 'placed' });
    return '';
  }
  showOutline(on: boolean) { this.lines = on; }
  // Recording. The design is locked meanwhile: a finger on the screen does not move it, and it stays on its marks.
  record(kind: 'video' | 'pano'): string { const why = this.film.start(kind); if (!why) this.tell(this.film.info); return why; }
  finish() { this.film.finish(); this.tell(this.film.info); }
  cancel() { this.film.cancel(); this.tell(this.film.info); }
  showPano(to: HTMLCanvasElement | null) { this.film.preview = to; }
  // A finger moved on the screen from one point to another (0..1 across and down): the design follows it over the roof.
  drag(ax: number, ay: number, bx: number, by: number) {
    if (this.info.take) return;
    const a = this.onRoof(ax, ay), b = this.onRoof(bx, by);
    if (a && b && a.distanceTo(b) < 3) { this.moved.x += b.x - a.x; this.moved.z += b.z - a.z; }
  }
  twist(by: number) { if (!this.info.take) this.turnBy += by; }

  private eye() { const c = this.r.xr.getCamera(); return (c.cameras[0] ?? c) as THREE.PerspectiveCamera; }
  private onRoof(x: number, y: number): THREE.Vector3 | null {
    const c = this.eye(), o = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld);
    const d = new THREE.Vector3(x * 2 - 1, 1 - y * 2, 0.5).applyMatrix4(c.projectionMatrixInverse).applyMatrix4(c.matrixWorld).sub(o).normalize();
    if (d.y > -0.03) return null;
    return o.addScaledVector(d, (this.home.position.y - o.y) / d.y);
  }
  private looking() { const d = new THREE.Vector3(0, 0, -1).transformDirection(this.eye().matrixWorld); return Math.hypot(d.x, d.z) < 0.25 ? null : d; }
  private northYaw(): number | null { // from the compass: rough, within some 15 degrees
    const d = this.looking(); if (!d || this.compass == null) return null;
    const h = (this.compass * Math.PI) / 180; return turnTo([Math.sin(h), -Math.cos(h)], [d.x, d.z]);
  }
  private facingYaw() { const d = this.looking(); return d ? turnTo([0, -1], [d.x, d.z]) : 0; } // the user looks at the front of the panels

  // ---------- every picture ----------
  private draw = (time: number, frame?: XRFrame) => {
    const space = this.r.xr.getReferenceSpace();
    if (!frame || !space) return;
    const hit = this.hits ? frame.getHitTestResults(this.hits).find((h) => { const m = h.getPose(space)?.transform.matrix; return m && m[5] > (this.model.roof.flat ? 0.9 : 0.6); }) : undefined; // walls do not count
    const pose = hit?.getPose(space);
    if (pose) {
      const { x, y, z } = pose.transform.position, p = new THREE.Vector3(x, y, z);
      if (this.seen.length && this.seen[this.seen.length - 1].p.distanceTo(p) > 0.25) this.seen = [];
      this.seen.push({ t: time, p });
    }
    this.seen = this.seen.filter((q) => time - q.t < 350);
    this.aimAt = this.seen.length ? this.seen.reduce((s, q) => s.add(q.p), new THREE.Vector3()).multiplyScalar(1 / this.seen.length) : null; // the mean of a third of a second: a steady hand counts
    if (this.want) this.take(hit, pose);
    this.follow(frame, space);
    this.frame.visible = this.lines && !this.info.take; // the outline is for lining up, not for the film
    this.r.render(this.scene, this.camera);
    const lens = (frame.getViewerPose(space)?.views[0] as any)?.camera, tex = lens ? this.r.xr.getCameraTexture(lens) : null; // lasts for this moment only
    if (tex && !this.info.film) this.film.warm();
    this.tell({ film: this.info.film || !!tex, ...(tex ? this.film.frame(time, this.eye(), tex) : {}) });
  };

  private take(hit?: XRHitTestResult, pose?: XRPose) {
    const done = this.want!, pin = (set: (a: XRAnchor) => void) => { try { hit?.createAnchor?.()?.then(set, () => {}); } catch { /* this phone has no anchors: the place is kept as it is */ } };
    if (this.free) { const f = this.free; if (hit) { this.want = null; pin((a) => { f.anchor = a; }); } return; }
    if (!this.aimAt) { this.want = null; return done('The camera lost the roof. Point it at the floor and hold still.'); }
    this.want = null;
    const m: Mark = { p: this.aimAt.clone(), anchor: null, off: new THREE.Vector3(), eye: new THREE.Vector3().setFromMatrixPosition(this.eye().matrixWorld) };
    if (this.marks.length && m.p.distanceTo(this.marks[0].p) < 0.8) return done('This is still corner 1. Walk to corner 2 first.');
    const spot = pose ? new THREE.Vector3(pose.transform.position.x, pose.transform.position.y, pose.transform.position.z) : m.p;
    m.off.copy(m.p).sub(spot); pin((a) => { m.anchor = a; });
    this.marks.push(m);
    if (this.marks.length === 1) this.tell({ step: 'corner2', side: 0 });
    else {
      const flat = Math.hypot(m.p.x - this.marks[0].p.x, m.p.z - this.marks[0].p.z), fault = sideFault(this.pair.length, flat), level = m.p.y - this.marks[0].p.y - (this.pair.b[1] - this.pair.a[1]);
      if (fault || Math.abs(level) > 0.35) this.tell({ step: 'check', fault, level: Math.abs(level) > 0.35 ? level : 0 }); else this.settle();
    }
    done('');
  }
  // The pose from corner 1 and corner 2 (or the aim, on the way there), whichever of the two was marked first.
  private fit(one: THREE.Vector3, two: THREE.Vector3, eye: THREE.Vector3): { pose: Pose; first: V3 } {
    const { a, b } = this.pair, pts = marksSwapped(arr(one), arr(two), arr(eye)) ? [b, a] : [a, b];
    return { pose: solvePose(pts, [arr(one), arr(two)]), first: pts[0] };
  }
  private standing() { return this.marks[0].eye.clone().add(this.marks[1].eye).multiplyScalar(0.5); }
  private settle() {
    const yaw = this.fit(this.marks[0].p, this.marks[1].p, this.standing()).pose.yaw, north = this.northYaw();
    this.tell({ step: 'placed', turned: north != null && angleGap(yaw, north) > 110 });
  }

  // Anchors move a little when the phone learns more about the place; the design moves with them, softly.
  private follow(frame: XRFrame, space: XRReferenceSpace) {
    const read = (a: XRAnchor | null) => { if (!a) return null; try { const t = frame.getPose(a.anchorSpace, space)?.transform.position; return t ? new THREE.Vector3(t.x, t.y, t.z) : null; } catch { return null; } };
    for (const m of this.marks) { const p = read(m.anchor); if (p) m.p.lerp(p.add(m.off), 0.15); }
    const { step } = this.info, eye = new THREE.Vector3().setFromMatrixPosition(this.eye().matrixWorld), aim = this.aimAt;
    const marking = step === 'corner1' || step === 'corner2';
    this.aim.visible = marking && !!aim; if (aim) { this.aim.position.copy(aim); this.aim.scale.setScalar(Math.max(0.6, eye.distanceTo(aim) / 2.5)); }
    const one = this.marks[0], end = this.marks[1]?.p ?? (step === 'corner2' ? aim : null);
    this.pin.visible = !!one && step !== 'placed'; if (one) this.pin.position.copy(one.p);
    this.tape.visible = !!one && !!end && step !== 'placed'; if (one && end) this.stretch(this.tape, one.p, end, 0.03);

    let pose: Pose | null = null;
    if (step === 'placed' && this.free) {
      const p = read(this.free.anchor), f = this.free;
      if (p) f.base ||= p.clone();
      pose = p && f.base ? { ...f.pose, x: f.pose.x + p.x - f.base.x, y: f.pose.y + p.y - f.base.y, z: f.pose.z + p.z - f.base.z } : f.pose;
    } else if (this.marks.length === 2) pose = this.fit(this.marks[0].p, this.marks[1].p, this.standing()).pose;
    else if (step === 'corner2' && one && aim && Math.hypot(aim.x - one.p.x, aim.z - one.p.z) > 0.8) { // a preview: the outline swings around corner 1
      const f = this.fit(one.p, aim, one.eye), a = place(f.pose, f.first);
      pose = f.pose; pose = { ...pose, x: pose.x + one.p.x - a[0], y: pose.y + one.p.y - a[1], z: pose.z + one.p.z - a[2] };
    }
    if (pose && this.half && step === 'placed') pose = { ...pose, yaw: pose.yaw + Math.PI };
    this.solid.visible = step === 'placed';
    if (!pose) this.home.visible = false;
    else {
      const to = new THREE.Vector3(pose.x, pose.y, pose.z).add(this.moved), yaw = pose.yaw + (step === 'placed' ? this.turnBy : 0), jump = !this.home.visible || step !== 'placed';
      this.home.visible = true;
      if (jump) { this.home.position.copy(to); this.home.rotation.y = yaw; }
      else { this.home.position.lerp(to, 0.35); const d = ((yaw - this.home.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI; this.home.rotation.y += Math.abs(d) > 1 ? d : d * 0.35; }
    }
    const round = (n: number, k = 10) => Math.round(n * k) / k;
    this.tell({ floor: !!aim, far: aim ? round(eye.distanceTo(aim), 2) : 0, ...(step === 'corner2' && one && aim ? { side: round(Math.hypot(aim.x - one.p.x, aim.z - one.p.z)) } : {}) });
  }
}
