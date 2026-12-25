// Records the live camera view of lib/arScene.ts: a video, or a panorama made while the user turns on the spot. Browser only.
// Chrome shows the camera behind the page, so no picture with both exists. When the user allows it ("camera-access"), the page gets
// the camera picture of every moment. The design is drawn on it a second time, in a picture of our own. Nothing leaves the phone.
import * as THREE from 'three';
import { across, DOWN, fullPart, sweepFrom, sweepOn, TURN, unwrap, UP, type Sweep } from './panorama';

export type Take = { kind: 'video' | 'pano'; url: string; file: File; w: number; h: number; secs: number };
export type FilmInfo = { take: '' | 'video' | 'pano'; count: number; hint: '' | 'starting' | 'slower' | 'stay' }; // count = seconds, or degrees turned
export const IDLE: FilmInfo = { take: '', count: 0, hint: '' };
const SHORT = 720, FPS = 30, LONGEST = 120, LEAST = 25; // pixels on the short side; seconds; degrees a panorama needs
const TYPES = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp8', 'video/webm']; // MP4 first: every phone and WhatsApp plays it. The next one if the phone does not get it going
const canRecord = () => (typeof MediaRecorder === 'undefined' ? [] : TYPES.filter((t) => MediaRecorder.isTypeSupported(t)));
const NO_VIDEO = 'This browser cannot record a video. Use the screen recorder of the phone.';
// The browser keeps the screen upright in the camera view. 1 or -1 = the user holds the phone on its side: its right or its left edge is up.
const onSide = (eye: THREE.PerspectiveCamera) => { const up = eye.matrixWorld.elements[1]; return Math.abs(up) > 0.7 ? Math.sign(up) : 0; };
const deg = (r: number) => Math.round((r * 180) / Math.PI);

export class ArCapture {
  info: FilmInfo = IDLE;
  preview: HTMLCanvasElement | null = null; // where the growing panorama is shown
  private over = new THREE.Scene(); private flat = new THREE.Camera(); private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private behind = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); // the camera picture, behind the design. In one drawing with it: phones forget a picture between two
  private cam = new THREE.PerspectiveCamera(); private at = 0;
  private film: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D; rec: MediaRecorder; side: number; on: boolean; since: number; secs: number } | null = null; private type = 0; // on = the phone really records: the first time that takes a moment
  private pano: { shot: THREE.WebGLRenderTarget; all: THREE.WebGLRenderTarget; s: Sweep; f: number; half: number; eye: THREE.Vector3; body: THREE.Vector3; dir: number; speed: number; warn: number } | null = null;
  private look = new THREE.ShaderMaterial({ uniforms: { map: { value: null } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D map; varying vec2 at; void main(){ gl_FragColor = vec4(texture2D(map, at).rgb, 1.0); }' });
  // Lays one picture on the cylinder, "wide" to both sides of the direction yaw. strip = how far it covers what is there, to the left and to the right, with soft edges; 0 = it goes under what is there.
  private wrap = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, yaw: { value: 0 }, wide: { value: 1 }, turn: { value: 0 }, strip: { value: new THREE.Vector2() }, into: { value: new THREE.Matrix3() }, lens: { value: new THREE.Matrix4() } }, depthTest: false, depthWrite: false, transparent: true,
    vertexShader: `uniform float yaw, wide, turn; varying float side, up; void main(){ side = position.x * wide; up = mix(${UP.toFixed(2)}, -${DOWN.toFixed(2)}, uv.y);
      gl_Position = vec4((fract(yaw / ${TURN}) + side / ${TURN} + turn) * 2.0 - 1.0, position.y, 0.0, 1.0); }`,
    fragmentShader: `uniform sampler2D map; uniform float yaw; uniform vec2 strip; uniform mat3 into; uniform mat4 lens; varying float side, up; void main(){
      vec3 c = into * vec3(sin(yaw + side), up, -cos(yaw + side)); if (c.z > -0.01) discard;
      vec4 p = lens * vec4(c, 1.0); vec2 n = p.xy / p.w; if (max(abs(n.x), abs(n.y)) > 0.985) discard;
      float w = side > 0.0 ? strip.y : strip.x; gl_FragColor = vec4(texture2D(map, n * 0.5 + 0.5).rgb, w > 0.0 ? 1.0 - smoothstep(w - min(w * 0.6, 0.12), w, abs(side)) : 1.0); }` });
  private small = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, from: { value: 0 } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D map; uniform float from; varying vec2 at; void main(){ gl_FragColor = texture2D(map, vec2(from + at.x, 1.0 - at.y)); }' });

  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, private onTake: (t: Take | string) => void) {
    this.quad.frustumCulled = this.behind.frustumCulled = false; this.over.add(this.quad);
    this.behind.material = this.look; this.behind.renderOrder = -1000; this.behind.visible = false; scene.add(this.behind);
    this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false;
  }

  // The first video after the browser was opened takes seconds to get going. A tiny one before it, thrown away, takes that time.
  warm() {
    const type = canRecord()[0]; if (!type) return;
    try {
      const c = document.createElement('canvas'); c.width = 320; c.height = 240;
      const g = c.getContext('2d')!, rec = new MediaRecorder(c.captureStream(10), { mimeType: type }), tick = setInterval(() => g.fillRect(0, 0, 320, 240), 100);
      const end = () => { clearInterval(tick); clearTimeout(late); if (rec.state !== 'inactive') rec.stop(); rec.stream.getTracks().forEach((t) => t.stop()); }, late = setTimeout(end, 10000);
      rec.onstart = rec.onerror = end; rec.start();
    } catch { /* then the first video starts a little later */ }
  }

  // Gives a reason when it cannot start, or an empty text.
  start(kind: 'video' | 'pano'): string {
    if (this.info.take) return '';
    if (kind === 'video' && !canRecord()[this.type]) return NO_VIDEO;
    this.at = 0; this.info = { take: kind, count: 0, hint: kind === 'video' ? 'starting' : '' };
    return '';
  }

  // One moment of the camera view: tex = the camera picture, eye = the place and lens of the phone.
  frame(time: number, eye: THREE.PerspectiveCamera, tex: THREE.Texture): FilmInfo {
    if (!this.info.take) return this.info;
    if (this.info.take === 'video') this.shoot(time, eye, tex); else this.sweep(time, eye, tex);
    return this.info;
  }

  // Ends the recording and hands it over. At the end of the camera view nothing more is drawn, so what there is counts.
  finish() {
    const { take } = this.info, film = this.film;
    this.info = IDLE; this.film = null;
    if (take === 'video') { if (film?.on && film.rec.state !== 'inactive') film.rec.stop(); else { this.film = film; this.halt(); this.onTake('It was stopped before the video had started. Try again.'); } } // its last part arrives a moment later
    if (take === 'pano') this.develop();
  }
  // Throws away what was made so far.
  cancel() { this.halt(); this.drop(); this.info = IDLE; }
  dispose() {
    this.cancel(); this.scene.remove(this.behind);
    this.quad.geometry.dispose(); this.behind.geometry.dispose(); [this.look, this.wrap, this.small].forEach((m) => m.dispose());
  }
  private halt() {
    const rec = this.film?.rec; this.film = null;
    if (rec) { rec.onstart = rec.ondataavailable = rec.onstop = rec.onerror = null; if (rec.state !== 'inactive') rec.stop(); rec.stream.getTracks().forEach((t) => t.stop()); }
  }
  private drop() { this.pano?.shot.dispose(); this.pano?.all.dispose(); this.pano = null; }

  // ---------- drawing ----------
  // Draws outside of the camera view, and leaves the renderer as it was.
  private aside(to: THREE.WebGLRenderTarget | null, w: number, h: number, draw: () => void, keep = false) {
    const { r } = this, was = { to: r.getRenderTarget(), xr: r.xr.enabled, shade: r.shadowMap.autoUpdate, clear: r.autoClear, view: r.getViewport(new THREE.Vector4()) };
    r.xr.enabled = false; r.shadowMap.autoUpdate = false; r.autoClear = false; // the shadows of this moment are there already
    r.setRenderTarget(to); if (!to) r.setViewport(0, 0, w, h);
    if (!keep) r.clear();
    draw();
    if (!to) r.setViewport(was.view);
    r.xr.enabled = was.xr; r.shadowMap.autoUpdate = was.shade; r.autoClear = was.clear; r.setRenderTarget(was.to);
  }
  private lay(m: THREE.ShaderMaterial) { this.quad.material = m; this.r.render(this.over, this.flat); }
  private paint(to: THREE.WebGLRenderTarget | null, w: number, h: number, eye: THREE.PerspectiveCamera, tex: THREE.Texture) {
    const c = this.cam;
    c.matrixWorld.copy(eye.matrixWorld); c.matrixWorldInverse.copy(eye.matrixWorld).invert(); c.projectionMatrix.copy(eye.projectionMatrix); c.projectionMatrixInverse.copy(eye.projectionMatrixInverse);
    this.look.uniforms.map.value = tex;
    this.behind.visible = true;
    this.aside(to, w, h, () => this.r.render(this.scene, c));
    this.behind.visible = false;
  }
  // The size of our picture: the shape of the camera view, 720 pixels on the short side, never larger than the view itself.
  private size(eye: THREE.PerspectiveCamera): [number, number] {
    const m = eye.projectionMatrix.elements, shape = m[5] / m[0], [w, h] = shape < 1 ? [SHORT, SHORT / shape] : [SHORT * shape, SHORT], el = this.r.domElement, k = Math.min(1, el.width / w, el.height / h);
    return [Math.max(16, Math.floor((w * k) / 16 + 1e-6) * 16), Math.max(16, Math.floor((h * k) / 16 + 1e-6) * 16)]; // the video chips of phones want steps of 16
  }

  // ---------- video ----------
  private shoot(time: number, eye: THREE.PerspectiveCamera, tex: THREE.Texture) {
    if (this.film && time - this.at < 1000 / FPS - 6) return;
    if (this.film && !this.film.on && time - this.film.since > 6000) { this.halt(); this.type++; }
    this.at = time;
    const [w, h] = this.size(eye);
    this.paint(null, w, h, eye, tex);
    try { this.film ??= this.camera(w, h, onSide(eye), time); } catch { this.cancel(); return this.onTake(NO_VIDEO); }
    const f = this.film, el = this.r.domElement;
    f.g.setTransform(1, 0, 0, 1, f.canvas.width / 2, f.canvas.height / 2); f.g.rotate((-f.side * Math.PI) / 2);
    f.g.drawImage(el, 0, el.height - h, w, h, -w / 2, -h / 2, w, h);
    if (f.rec.state === 'inactive') f.rec.start();
    if (!f.on) return;
    const secs = Math.floor((f.secs = (time - f.since) / 1000)); // the pictures from before the start are in it too
    if (secs !== this.info.count || this.info.hint) this.info = { ...this.info, count: secs, hint: '' };
    if (secs >= LONGEST) this.finish();
  }
  private camera(sw: number, sh: number, side: number, since: number) {
    const type = canRecord()[this.type]; if (!type) throw new Error('no video');
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d', { alpha: false })!, parts: Blob[] = [];
    const [w, h] = side ? [sh, sw] : [sw, sh]; // held on its side: a wide video, as from the camera of the phone
    canvas.width = w; canvas.height = h;
    const rec = new MediaRecorder(canvas.captureStream(FPS), { mimeType: type, videoBitsPerSecond: 6e6 });
    const film = { canvas, g, rec, side, on: false, since, secs: 0 };
    let failed = false;
    rec.onstart = () => { film.on = true; };
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    rec.onerror = () => { failed = true; };
    rec.onstop = () => { // also when the phone itself ended the recording
      const blob = new Blob(parts, { type: type.split(';')[0] });
      rec.stream.getTracks().forEach((t) => t.stop()); if (this.film === film) { this.film = null; this.info = IDLE; }
      if (failed || blob.size < 2000) this.onTake('The phone could not record this. Use its own screen recorder.'); else this.onTake(this.take('video', blob, w, h, Math.max(1, Math.round(film.secs))));
    };
    return film;
  }
  private take(kind: Take['kind'], blob: Blob, w: number, h: number, secs: number): Take {
    const d = new Date(), two = (n: number) => String(n).padStart(2, '0'), end = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'video/mp4' ? 'mp4' : 'webm';
    const file = new File([blob], `SunCraft3D-${kind === 'pano' ? 'panorama' : 'video'}-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.${end}`, { type: blob.type });
    return { kind, url: URL.createObjectURL(file), file, w, h, secs };
  }

  // ---------- panorama ----------
  private sweep(time: number, eye: THREE.PerspectiveCamera, tex: THREE.Texture) {
    const m = eye.matrixWorld.elements, dir = new THREE.Vector3(-m[8], -m[9], -m[10]).normalize(), pitch = Math.asin(dir.y), yaw = Math.atan2(dir.x, -dir.z), spot = new THREE.Vector3().setFromMatrixPosition(eye.matrixWorld);
    const body = new THREE.Vector3(spot.x - Math.sin(yaw) * 0.45, 0, spot.z + Math.cos(yaw) * 0.45); // the user, at arm's length from the phone
    if (Math.abs(pitch) > 1.05) return; // straight up or down has no direction
    let p = this.pano, first = false;
    if (!p) {
      const [w, h] = this.size(eye), e = eye.projectionMatrix.elements, f = Math.min(800, this.r.capabilities.maxTextureSize / TURN, (h * e[5]) / 2); // pixels for one radian
      const make = (W: number, H: number, o: THREE.RenderTargetOptions) => { const t = new THREE.WebGLRenderTarget(W, H, { colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8', ...o }); (t as any).isXRRenderTarget = true; return t; }; // colours as on the screen, not in the renderer's own scale
      p = this.pano = { shot: make(w, h, { samples: 4 }), all: make(Math.floor(TURN * f), Math.floor((UP + DOWN) * f), { depthBuffer: false, wrapS: THREE.RepeatWrapping }), s: sweepFrom(yaw, pitch), f, half: Math.atan(1 / e[onSide(eye) ? 5 : 0]), eye: spot, body, dir: yaw, speed: 0, warn: -1e4 };
      this.aside(p.all, 0, 0, () => {}); first = true;
    }
    // too fast makes a blurred picture, and walking a crooked one
    if (!first) p.speed += (Math.abs(unwrap(p.dir, yaw) - p.dir) / Math.max(1, time - this.at) - p.speed) * 0.2;
    this.at = time; p.dir = yaw;
    let hint: FilmInfo['hint'] = Math.min(Math.hypot(spot.x - p.eye.x, spot.z - p.eye.z), Math.hypot(body.x - p.body.x, body.z - p.body.z)) > 0.6 ? 'stay' : p.speed > 0.0008 ? 'slower' : '';
    if (hint === 'slower') p.warn = time; else if (!hint && time - p.warn < 900) hint = 'slower';
    const next = first ? p.s : sweepOn(p.s, yaw, pitch);
    if (next) {
      const step = Math.abs(next.yaw - p.s.yaw), u = this.wrap.uniforms;
      p.s = next;
      this.paint(p.shot, 0, 0, eye, tex);
      u.map.value = p.shot.texture; u.yaw.value = yaw; u.into.value.setFromMatrix4(eye.matrixWorld).transpose(); u.lens.value.copy(eye.projectionMatrix);
      this.aside(p.all, 0, 0, () => {
        const mid = Math.max(0.06, step * 1.5), end = p.half * 0.97, free = TURN - (p.s.max - p.s.min); // free = not seen yet: the end does not cover the beginning
        this.stick(0, 0, Math.min(Math.PI, p.half * 2 + Math.abs(pitch))); // fills what is still empty
        // the middle of a picture is its best part: it covers what was there. The newest picture at each end is used as a whole
        this.stick(p.s.yaw <= p.s.min ? Math.max(mid, Math.min(end, free)) : mid, p.s.yaw >= p.s.max ? Math.max(mid, Math.min(end, free)) : mid);
      }, true);
      this.show(p);
    }
    const count = Math.min(360, deg(p.s.max - p.s.min));
    if (count !== this.info.count || hint !== this.info.hint) this.info = { ...this.info, count, hint };
    if (p.s.max - p.s.min >= TURN) this.finish();
  }
  private stick(left: number, right: number, wide = Math.max(left, right)) {
    const u = this.wrap.uniforms, m = this.wrap;
    m.blending = left ? THREE.NormalBlending : THREE.CustomBlending; m.blendSrc = THREE.OneMinusDstAlphaFactor; m.blendDst = THREE.OneFactor;
    u.strip.value.set(left, right); u.wide.value = wide;
    const at = (((u.yaw.value / TURN) % 1) + 1) % 1, side = u.wide.value / TURN;
    for (const turn of [0, ...(at < side ? [1] : []), ...(at + side > 1 ? [-1] : [])]) { u.turn.value = turn; this.lay(m); } // over the seam of the cylinder
  }
  private show(p: NonNullable<ArCapture['pano']>) {
    const c = this.preview, g = c?.getContext('2d'); if (!c || !g) return;
    const el = this.r.domElement, w = Math.min(c.width, el.width), h = Math.min(c.height, el.height);
    this.small.uniforms.map.value = p.all.texture; this.small.uniforms.from.value = across(p.s, p.half).from / TURN;
    this.aside(null, w, h, () => this.lay(this.small));
    g.clearRect(0, 0, c.width, c.height); g.drawImage(el, 0, el.height - h, w, h, 0, 0, c.width, c.height);
  }
  private develop() {
    const p = this.pano;
    if (!p || deg(p.s.max - p.s.min) < LEAST) { this.drop(); return this.onTake(`The panorama is too narrow. Turn at least ${LEAST} degrees.`); }
    const W = p.all.width, H = p.all.height, { from, wide } = across(p.s, p.half), w = Math.min(W, Math.floor(wide * p.f)), x0 = (((Math.round((from / TURN) * W) % W) + W) % W);
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d', { alpha: false })!, STEP = 6, first: number[] = [], last: number[] = [], pieces: [number, ImageData][] = [];
    try {
      for (let x = 0; x < w;) { // in two parts when it goes over the seam
        const at = (x0 + x) % W, n = Math.min(w - x, W - at), px = new Uint8ClampedArray(n * H * 4);
        this.r.readRenderTargetPixels(p.all, at, 0, n, H, px);
        for (let i = first.length * STEP - x; i < n; i += STEP) { let a = 0, b = H - 1; while (a < H && !px[(a * n + i) * 4 + 3]) a++; while (b > a && !px[(b * n + i) * 4 + 3]) b--; first.push(a + 2); last.push(b - 1); }
        pieces.push([x, new ImageData(px, n, H)]); x += n;
      }
      const k = fullPart(first, last), left = (k?.from ?? 0) * STEP;
      if (!k || k.low - k.top < 40) throw new Error('empty');
      canvas.width = k.from === 0 && k.to === first.length - 1 ? w : (k.to - k.from) * STEP; canvas.height = k.low - k.top;
      for (const [x, d] of pieces) g.putImageData(d, x - left, -k.top);
    } catch { this.drop(); return this.onTake('The panorama could not be made. Try again, and turn slowly.'); }
    this.drop();
    canvas.toBlob((b) => this.onTake(b ? this.take('pano', b, canvas.width, canvas.height, 0) : 'The panorama could not be made. Try again, and turn slowly.'), 'image/jpeg', 0.9);
  }
}
