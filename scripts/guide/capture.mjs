// Takes the screenshots of the customer guide, and measures where the numbered marks go.
//   PLAYWRIGHT=<folder that holds node_modules/playwright> CHROME=<chrome.exe>
//   BASE=<app with an empty data folder> LOGIN=<app started as the hosted one, for the sign-in page>
//   node scripts/guide/capture.mjs [shot id ...]
// The app at BASE is filled with made-up projects. Never point it at real data: it stops when it finds any project.
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = createRequire(path.join(process.env.PLAYWRIGHT || ROOT, 'x.js'))('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:3611', LOGIN = process.env.LOGIN || '';
const OUT = process.env.OUT || path.join(ROOT, 'public', 'guide'), MARKS = process.env.MARKS || path.join(ROOT, 'lib', 'guideMarks.json');
const only = new Set(process.argv.slice(2)), want = (id) => !only.size || only.has(id);
fs.mkdirSync(OUT, { recursive: true });
let marksOut = {}; try { marksOut = JSON.parse(fs.readFileSync(MARKS, 'utf8')); } catch { /* first run */ }
const missing = [];

const VW = 1280, VH = 800;
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1.6, locale: 'en-IN', timezoneId: 'Asia/Kolkata', reducedMotion: 'reduce' });
let page = await ctx.newPage();
page.setDefaultTimeout(15000);
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
const wait = (ms) => page.waitForTimeout(ms);

// marks: a locator, a list of locators (one box round them all), or {x,y,w,h} in screen pixels; [mark, 'tr'] puts the number at that corner
async function boxOf(m) {
  if (m && typeof m.x === 'number') return m;
  const list = Array.isArray(m) ? m : [m];
  let b = null;
  for (const l of list) {
    const r = await l.first().boundingBox({ timeout: 2500 }).catch(() => null);
    if (!r) continue;
    const q = { x: r.x, y: r.y, r: r.x + r.width, b: r.y + r.height };
    b = b ? { x: Math.min(b.x, q.x), y: Math.min(b.y, q.y), r: Math.max(b.r, q.r), b: Math.max(b.b, q.b) } : q;
  }
  return b && { x: b.x, y: b.y, w: b.r - b.x, h: b.b - b.y };
}
async function shot(id, marks = [], clipTo) {
  if (!want(id)) return;
  const vp = page.viewportSize();
  let c = { x: 0, y: 0, w: vp.width, h: vp.height };
  if (clipTo) { const b = await boxOf(clipTo); if (b) { const x = Math.max(0, b.x), y = Math.max(0, b.y); c = { x, y, w: Math.min(vp.width, b.x + b.w) - x, h: Math.min(vp.height, b.y + b.h) - y }; } else missing.push(`${id}: clip`); }
  await page.mouse.move(2, 2);
  await page.evaluate(() => { // what a signed-in customer sees, and no real address
    const f = document.querySelector('.side-foot'); if (f && /saved on this computer/.test(f.textContent)) f.innerHTML = 'SunCraft3D · Solar plant layout planner<br><span>Asha Verma</span><br><a href="#">Sign out</a>';
    const a = document.querySelector('.leaflet-control-attribution'); if (a) a.textContent = 'IMT Manesar, Gurugram, Haryana, India | Imagery © Esri, Maxar';
  });
  await page.screenshot({ path: path.join(OUT, `${id}.jpg`), type: 'jpeg', quality: 80, clip: { x: c.x, y: c.y, width: c.w, height: c.h } });
  const pct = (v, t) => Math.round((v / t) * 10000) / 100, out = [];
  for (const [i, raw] of marks.entries()) {
    const [m, at] = Array.isArray(raw) && typeof raw[raw.length - 1] === 'string' ? [raw.length > 2 ? raw.slice(0, -1) : raw[0], raw[raw.length - 1]] : [raw, undefined];
    const b = m && await boxOf(m);
    if (!b) { missing.push(`${id}: mark ${i + 1}`); out.push(null); continue; }
    const p = 3, x0 = Math.max(c.x, b.x - p), y0 = Math.max(c.y, b.y - p), x1 = Math.min(c.x + c.w, b.x + b.w + p), y1 = Math.min(c.y + c.h, b.y + b.h + p);
    if (x1 <= x0 || y1 <= y0) { missing.push(`${id}: mark ${i + 1} is outside the picture`); out.push(null); continue; }
    out.push({ x: pct(x0 - c.x, c.w), y: pct(y0 - c.y, c.h), w: pct(x1 - x0, c.w), h: pct(y1 - y0, c.h), ...(at ? { at } : {}) });
  }
  try { marksOut = JSON.parse(fs.readFileSync(MARKS, 'utf8')); } catch { /* first shot */ } // another run may have added shots
  marksOut[id] = { width: Math.round(c.w * 1.6), height: Math.round(c.h * 1.6), marks: out };
  fs.writeFileSync(MARKS, JSON.stringify(marksOut, null, 1) + '\n');
  console.log('shot', id);
}
const api = async (url, method = 'GET', body) => {
  const r = await fetch(BASE + url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${j.error || ''}`);
  return j;
};
const btn = (name, exact = false) => page.getByRole('button', { name, exact });
const sec = (title) => page.locator('.ed-sec', { has: page.locator('.t', { hasText: title }) });
const field = (label) => page.locator('.field, .ef', { hasText: label });

// ---------- made-up data ----------
const LOGO = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="420" height="110" viewBox="0 0 420 110"><circle cx="55" cy="55" r="27" fill="#f2a900"/><path d="M12 82h86L84 56H26z" fill="#0b5d6b"/><path d="M41 56l-7 26M55 56v26M69 56l7 26M20 69h70" stroke="#fff" stroke-width="3"/><text x="116" y="58" font-family="Segoe UI,Arial" font-size="38" font-weight="700" fill="#0b5d6b">Suryoday</text><text x="117" y="87" font-family="Segoe UI,Arial" font-size="21" fill="#4b5b60">Solar Projects</text></svg>').toString('base64');
const COMPANY = { name: 'Suryoday Solar Projects', email: 'design@suryoday.example', phone: '+91 00000 12345', address: 'Industrial Estate, Vadodara, Gujarat', logo: LOGO };
let nid = 0; const uid = () => `g${Date.now().toString(36)}${(nid++).toString(36)}`;
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const set = (shed, name, x, z, rows, cols, o = {}) => { // lies on the roof of a shed that slopes towards slopeAz
  const t = ((shed.tilt || 0) * Math.PI) / 180, a = ((shed.slopeAz ?? 180) * Math.PI) / 180, ux = -Math.sin(a), uz = Math.cos(a), lv = 2.278, gapV = 0.025;
  const depth = (rows * lv + (rows - 1) * gapV) * Math.cos(t), low = Math.min(...shed.points.map(([px, pz]) => px * ux + pz * uz));
  const fx = x - ux * (depth / 2), fz = z - uz * (depth / 2);
  return { id: uid(), name: `${shed.name} · ${name}`, x, z, azimuth: shed.slopeAz ?? 180, rows, cols, orientation: 'portrait', structure: 'monorail', moduleId: 'm590', mounting: 'flush', tilt: shed.tilt || 0,
    ownTilt: false, mountHeight: Math.round((shed.height + 0.1 + Math.tan(t) * (fx * ux + fz * uz - low)) * 100) / 100, gapH: 0.025, gapV, aisleRowsEvery: 0, aisleRowsGap: 0.6, aisleColsEvery: 0, aisleColsGap: 0.6, removed: [], shedId: shed.id, ...o };
};
const shedOf = (name, points, height, tilt, slopeAz) => ({ id: uid(), name, points, height, setback: 0.3, tilt, slopeAz });

async function seed() {
  const has = (await api('/api/projects')).projects;
  if (has.length) {
    if (!has.every((p) => p.clientName.endsWith('(example)'))) throw new Error('BASE holds real projects. Start the app with an empty data folder.');
    const find = (n) => has.find((p) => p.name === n);
    const open = async (n) => (await api(`/api/projects/${find(n).id}`)).project;
    return { map: await open('Greenfield Textiles, Unit 2'), row: await open('Navkar Warehouse Park') };
  }
  if (want('setup')) { // the first sign-in question, on the still empty app
    await page.goto(BASE); await page.locator('.modal').waitFor({ timeout: 60000 }).catch(() => {}); await wait(800);
    const m = page.locator('.modal').last();
    for (const [k, v] of [['name', COMPANY.name], ['phone', COMPANY.phone], ['email', COMPANY.email], ['addr', COMPANY.address]]) await m.locator(`#cs-${k}`).fill(v);
    await m.locator('input[type=file]').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(LOGO.split(',')[1], 'base64') }).catch(() => {});
    await wait(600);
    await shot('setup', [m.locator('.field', { hasText: 'ompany name' }), m.locator('.field', { has: page.locator('#cs-logo') }), [m.locator('.field', { hasText: 'Phone' }), m.locator('.field', { hasText: 'Address' })], [m.locator('.modal-foot .btn.primary'), 'tr'], [m.getByText('Do this later'), 'tl']], m);
  }
  const s = (await api('/api/settings')).settings;
  await api('/api/settings', 'PUT', { ...s, company: COMPANY, setupDone: true, customModules: [{ id: 'c1', name: 'Example Solar ES-600N TOPCon', watt: 600, length: 2.382, width: 1.134 }] });
  const mk = (b) => api('/api/projects', 'POST', { phone: '+91 00000 67890', email: 'office@client.example', type: 'commercial', ...b, clientName: `${b.clientName} (example)` }).then((r) => r.project);
  for (const [name, clientName, address, type, l, w, t] of [['Patel Residence', 'R. Patel', 'Vadodara, Gujarat', 'residential', 12, 9, 0], ['Shree Cold Storage', 'Shree Foods', 'Nashik, Maharashtra', 'commercial', 60, 28, 8], ['Orbit Packaging', 'Orbit Packaging', 'Pune, Maharashtra', 'commercial', 72, 36, 6]]) {
    const p = await mk({ name, clientName, address, type, noMap: true, lat: 20, lng: 73.8, sheds: [{ length: l, width: w, height: 5, tilt: t, slopeAz: 180, setback: 0.3 }] });
    const d = p.designs[0], sh = d.sheds[0], rows = Math.floor((w - 1.5) / 2.303), cols = Math.floor((l - 1.5) / 1.159);
    await api(`/api/designs/${d.id}`, 'PUT', { blocks: [set(sh, 'set 1', 0, 0, rows, cols)] });
  }
  // several sheds without a map: four sheds that do not line up yet
  const row = await mk({ name: 'Navkar Warehouse Park', clientName: 'Navkar Logistics', address: 'Bhiwandi, Maharashtra', noMap: true, lat: 19.2967, lng: 73.0631, sheds: [{ length: 40, width: 24, height: 7, tilt: 6, slopeAz: 180, setback: 0.3 }] });
  {
    const S = [['Shed A', -88, -12, 7], ['Shed B', -43, -7, 7], ['Shed C', 2, -15, 9], ['Shed D', 50, -10, 6]].map(([n, x, z, h]) => shedOf(n, rect(x, z, x + 40, z + 24), h, 6, 180));
    const blocks = S.map((q) => { const [x, z] = q.points[0]; return set(q, 'set 1', x + 20, z + 12, 9, 32); });
    await api(`/api/designs/${row.designs[0].id}`, 'PUT', { name: 'Four sheds', sheds: S, blocks, inverter: { name: 'String inverter', kw: 100, qty: 5 } });
  }
  // a site on the satellite picture: four real roofs in a row
  const map = await mk({ name: 'Greenfield Textiles, Unit 2', clientName: 'Greenfield Textiles', address: 'IMT Manesar, Gurugram, Haryana', displayAddress: 'Plot 00, IMT Manesar, Haryana', lat: 28.362572, lng: 76.920953 });
  {
    const C = shedOf('Main shed', rect(-22, -30.5, 22.4, 30.5), 8, 4, 90), D = shedOf('Finishing shed', rect(27.2, -25, 61, 40), 7, 4, 90), B = shedOf('Godown', rect(-61.5, -33, -28.4, 41), 6, 0, 90);
    const m1 = set(C, 'set 1', 12, 0, 8, 50), m2 = set(C, 'set 2', -11.6, 0, 8, 50), d1 = set(D, 'set 1', 52.3, 7.5, 7, 52), d2 = set(D, 'set 2', 35.6, 7.5, 6, 52);
    const ob = (type, name, x, z, w, l, h) => ({ id: uid(), name, type, x, z, w, l, h, rotation: 0 });
    await api(`/api/designs/${map.designs[0].id}`, 'PUT', {
      name: 'Option A', sheds: [B, C, D], blocks: [m1, m2, d1, d2],
      obstructions: [ob('fan', 'Exhaust fan 1', 0.7, -20, 0.6, 0.6, 0.6), ob('fan', 'Exhaust fan 2', 0.7, 0, 0.6, 0.6, 0.6), ob('fan', 'Exhaust fan 3', 0.7, 20, 0.6, 0.6, 0.6), ob('custom', 'Water tank', -45, -26, 4, 4, 3)],
      walkways: [0, 1, 2].map((i) => ({ id: uid(), name: `Walkway ${i + 1}`, x: 0.1, z: -13 + i * 3.66, w: 0.31, l: 3.66, h: 1, rotation: 0 })), inverter: { name: 'String inverter', kw: 110, qty: 7 },
    });
    await api(`/api/projects/${map.id}/designs`, 'POST', { copyFrom: map.designs[0].id, name: 'Option B' });
    await api(`/api/designs/${map.designs[0].id}/calculate`, 'POST');
    await api(`/api/designs/${row.designs[0].id}/calculate`, 'POST');
    await api(`/api/designs/${map.designs[0].id}/reports`, 'POST');
  }
  // the list pictures are made by the editor when it is left
  for (const p of (await api('/api/projects')).projects) for (const d of (await api(`/api/projects/${p.id}`)).project.designs) { await edit(d.id); await btn('Design summary').click(); await page.waitForURL(/designs\/[^/]+$/); await wait(500); }
  const again = async (id) => (await api(`/api/projects/${id}`)).project;
  return { map: await again(map.id), row: await again(row.id) };
}

// ---------- the editor ----------
async function edit(id) {
  await page.goto(`${BASE}/designs/${id}/edit`);
  await page.locator('.scene canvas').waitFor({ timeout: 90000 });
  await page.waitForLoadState('networkidle').catch(() => {});
  await wait(1800);
  await page.locator('.tool', { hasText: 'Fit to layout' }).click(); await wait(500);
}
const tool = (t) => page.locator('.tool', { hasText: t });
const designNow = async (id) => (await api(`/api/designs/${id}`)).design;
// screen position of a place on the plan, right after "Fit to layout"
async function plan(d) {
  const pts = [...d.sheds, ...d.keepouts].flatMap((s) => s.points).concat([...d.obstructions, ...d.walkways].flatMap((o) => rect(o.x - o.w / 2, o.z - o.l / 2, o.x + o.w / 2, o.z + o.l / 2)));
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]), mid = (a) => (Math.min(...a) + Math.max(...a)) / 2, span = (a) => Math.max(...a) - Math.min(...a);
  const size = Math.max(span(xs), span(zs), 10) * 1.5 + 12, c = await page.locator('.scene').boundingBox(), k = c.height / size;
  const at = (x, z) => ({ x: c.x + c.width / 2 + (x - mid(xs)) * k, y: c.y + c.height / 2 + (z - mid(zs)) * k });
  return { at, area: (x0, z0, x1, z1) => { const a = at(x0, z0), b = at(x1, z1); return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }; }, click: async (x, z, o) => { const p = at(x, z); await page.mouse.click(p.x, p.y, o); await wait(350); } };
}
const sideTrim = async () => { const b = await side().boundingBox(), e = await sec('Sun').boundingBox(); return { x: b.x, y: b.y, w: b.width, h: Math.min(b.height, e.y - b.y) }; };
const side = () => page.locator('.ed-side');
const tall = async (h) => { await page.setViewportSize({ width: VW, height: h }); await wait(500); };
const normal = () => tall(VH);

// ---------- run ----------
const { map, row } = await seed();
if (only.has('seed')) { await browser.close(); console.log(missing.join(' | ') || 'seeded'); process.exit(0); }
const mapId = map.designs[0].id, tryId = map.designs[1].id, rowId = row.designs[0].id;

if (want('password')) { // the question a new customer gets: the app is told that the first password is still in use
  const me = '**/api/auth/me', no = (r) => r.fulfill({ json: { hosted: true, user: { email: 'suryoday', name: 'Suryoday Solar Projects', role: 'company', mustChange: true } } });
  await page.route(me, no); await page.goto(BASE + '/'); const m = page.getByRole('dialog', { name: 'Choose your password' }); await m.waitFor(); await wait(900);
  await page.locator('#pw-password').fill('example-pass-1'); await page.locator('#pw-again').fill('example-pass-1');
  await shot('password', [page.locator('#pw-password'), page.locator('#pw-again'), m.locator('.btn.primary')], m);
  await page.unroute(me); await page.evaluate(() => localStorage.clear()); await page.reload(); await wait(500);
}

if (LOGIN && want('signin')) {
  await page.goto(`${LOGIN}/login`); await page.locator('#li-id').waitFor(); await wait(400);
  const f = (l) => page.locator('form div', { has: page.locator('label', { hasText: l }) }).last();
  await page.setViewportSize({ width: 860, height: 560 });
  await page.locator('#li-id').fill('suryoday'); await page.locator('#li-pw').fill('example-password');
  await shot('signin', [[f('login ID')], [f('Password')], page.locator('form .btn.primary')]);
  await normal();
}
if (want('dashboard')) {
  await page.goto(BASE); await page.locator('.table tr').first().waitFor(); await page.waitForLoadState('networkidle'); await wait(800);
  await shot('dashboard', [page.locator('.company-head'), page.locator('.nav'), page.locator('.page-head .btn.primary, a.btn.primary').first(), page.locator('.tiles'), [page.locator('.card').last(), 'tr']]);
}
const modal = page.locator('.modal').last(), mf = (l) => modal.locator('.field', { hasText: l });
if (want('create-map')) {
  await page.goto(`${BASE}/projects?new=1`); await modal.waitFor(); await tall(900); await wait(1500);
  await modal.locator('.field input').first().fill('28.362572, 76.920953'); await btn('Find', true).click();
  await page.waitForLoadState('networkidle').catch(() => {}); await wait(4500);
  await mf('Project name').locator('input').fill('Greenfield Textiles, Unit 2'); await mf('Client name').locator('input').fill('Greenfield Textiles');
  await mf('Display address').locator('input').fill('Plot 00, IMT Manesar, Haryana');
  await shot('create-map', [modal.locator('.seg').first(), mf('Location').locator('input').first(), btn('Use my live location'), [[mf('Project name'), mf('Project type')], 'l'], [page.locator('.pick-map'), 'tr'], [modal.locator('.modal-foot .btn.primary'), 'r']], modal);
}
if (want('create-shed')) {
  await page.goto(`${BASE}/projects?new=1`); await modal.waitFor(); await tall(940);
  await btn('Shed dimensions (no map)').click();
  await mf('Nearest town').locator('input').fill('Bhiwandi'); await mf('Project name').locator('input').fill('Navkar Warehouse Park'); await mf('Client name').locator('input').fill('Navkar Logistics');
  const num = (l, v) => mf(l).locator('input').fill(String(v));
  await num('Length', 40); await num('Width', 24); await num('Roof tilt', 6);
  for (const w of [24, 30, 24]) { await btn('+ Add shed').click(); await num('Width', w); }
  await mf(/per row|each row/i).locator('input').fill('2').catch(() => {});
  await wait(500);
  await shot('create-shed', [mf('Nearest town'), [page.locator('.shed-tabs'), 'r'], [page.locator('.shed-plan'), 'l'], [[mf('Length'), mf('Edge margin')], 'l'], [[mf('Gap between sheds'), mf(/per row|each row/i)], 'l']], modal);
}
await normal();
if (want('project')) {
  await page.goto(`${BASE}/projects/${map.id}`); await page.getByText('Yearly generation').waitFor(); await page.waitForLoadState('networkidle'); await tall(960); await wait(600);
  const card = page.locator('.design-card').first();
  await shot('project', [btn('✎ Edit'), card.locator('.pic'), [card.locator('.foot .row'), 'br'], page.locator('.design-card.add'), [page.locator('.card', { hasText: 'Reports' }).last(), 'tr']]);
  await normal();
}

// these three change the layout and undo it, so they use the second design
const CHANGE = ['single', 'extras', 'keepout'];
for (const did of [mapId, tryId]) {
  const want = (id) => (!only.size || only.has(id)) && CHANGE.includes(id) === (did === tryId);
  if (!['cover', 'editor', 'sun', 'panelset', 'shed', 'single', 'keepout', 'extras', 'draw', 'measure'].some(want)) continue;
  await edit(did);
  const d = await designNow(did), P = await plan(d), [godown, main] = d.sheds;
  if (want('cover')) { const h = await page.addStyleTag({ content: '.ed-canvas .hint { visibility: hidden; }' }); await shot('cover', [], page.locator('.ed-canvas')); await h.evaluate((e) => e.remove()); }
  await shot('editor', [[page.locator('.ed-tools'), 'tr'], [btn('↶ Undo'), page.locator('.ed-top .small'), 'b'], [page.locator('.ed-top .eseg'), 'b'], [btn('3D view ↗'), btn('Report ↗'), 'b'], [P.area(-22, -30.5, 22.4, 30.5), 'tl'], [side(), 'l'], [page.locator('.ed-canvas .hint').last(), 'l']]);
  if (want('sun')) {
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.locator('.ed-side input[type=checkbox]').last().check(); const sl = page.locator('.ed-side .slider');
    await sl.nth(0).fill('11'); await sl.nth(1).fill('9'); await tall(1000); await wait(800);
    { const c = await page.locator('.scene').boundingBox(); await page.mouse.move(c.x + 60, c.y + 90); await page.mouse.down(); await page.mouse.move(c.x + 260, c.y + 90, { steps: 8 }); await page.mouse.move(c.x + 440, c.y + 60, { steps: 8 }); await page.mouse.up(); await wait(1200); }
    await sec('Sun').scrollIntoViewIfNeeded();
    await shot('sun', [page.locator('.ed-top .eseg'), page.locator('.ed-side .switch').last(), [[sec('Sun').locator('.kv').first(), sl.nth(1)], 'l']]);
    await page.locator('.ed-side input[type=checkbox]').last().uncheck(); await normal();
    await btn('2D plan').click(); await wait(600); await tool('Fit to layout').click(); await wait(400);
  }
  if (want('panelset')) {
    await P.click(10.9, 5.3); await tall(1500);
    await shot('panelset', [sec('Summary'), [sec('Panels').first().locator('.ef', { hasText: 'Rows' }), sec('Panels').first().locator('.ef', { hasText: 'Columns' })], [sec('Gaps'), 'tr'], [page.locator('.ed-side .ef', { hasText: 'Sunmount mounting structure' })], [[page.locator('.ed-side .ef', { hasText: 'Panel tilt' }), page.locator('.ed-side .ef', { hasText: 'slope down towards' })], 'tr']], await sideTrim());
    await normal(); await page.keyboard.press('Escape');
  }
  if (want('shed')) {
    await P.click(-45, 10); await tall(1500);
    await shot('shed', [page.locator('.ed-side input').first(), [page.locator('.ed-side .ef', { hasText: 'Roof height' }), page.locator('.ed-side .ef', { hasText: 'Roof tilt' })], [page.locator('.ed-side').getByRole('button', { name: 'Two slopes' }), 'tr'], page.locator('.ed-side .ef', { hasText: 'Edge margin' }), [sec('Size and position'), 'tr'], [sec('Make copies'), 'tr'], [sec('Panel sets on this shed'), 'tr']], await sideTrim());
    await normal(); await page.keyboard.press('Escape');
  }
  if (want('draw') || want('measure')) {
    await tool('Draw shed').click(); await wait(400); const sub = page.locator('.tool-sub button');
    await shot('draw', [tool('Draw shed'), [sub.nth(0), 'r'], [sub.nth(1), 'r'], [sub.nth(2), 'r']], { x: 0, y: 0, w: 560, h: 420 });
    await sub.nth(0).click(); await P.click(-104, -32); const e = P.at(-74.6, -32); await page.mouse.move(e.x, e.y); await page.mouse.click(e.x, e.y); const f = P.at(-80, 28); await page.mouse.move(f.x, f.y); await wait(500);
    await shotKeepMouse('measure', [P.area(-104, -32, -74.6, 28), [page.locator('.ed-canvas .hint').last(), 'l']], f);
    await page.keyboard.press('Escape'); await wait(300);
  }
  if (want('single')) {
    await tool('Add / remove panels').click(); await wait(400);
    for (const [x, z] of [[-9.8, 2.2], [-9.8, 3.4], [-12.2, 2.2], [-12.2, 3.4]]) await P.click(x, z);
    await wait(600);
    await shot('single', [tool('Add / remove panels'), P.area(-14.5, 0.5, -7.6, 5)], { x: 0, y: 52, w: 700, h: 470 });
    await page.keyboard.press('Escape'); for (let i = 0; i < 4; i++) await btn('↶ Undo').click(); await wait(1500);
  }
  if (want('extras')) {
    await P.click(0.7, 0); await tool('Add obstruction').click(); await wait(400);
    await shot('extras', [[tool('Add obstruction'), page.locator('.tool-sub')], tool('Add walkway'), P.area(-0.9, -22, 1.9, 22), [side(), 'l']]);
    await tool('Add obstruction').click(); await page.keyboard.press('Escape');
  }
  if (want('keepout')) {
    await tool('No-panel area').click();
    for (const [x, z] of [[-15, 8], [-6, 8], [-6, 16], [-15, 16], [-15, 8]]) { const p = P.at(x, z); await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y); await wait(300); }
    await wait(500);
    await shot('keepout', [tool('No-panel area'), P.area(-15, 8, -6, 16), [side(), 'l']]);
    await btn('↶ Undo').click(); await wait(1500);
  }
  void godown; void main;
}
// like shot(), but the pointer stays where it is (an outline is being drawn)
async function shotKeepMouse(id, marks, at) { const mv = page.mouse.move.bind(page.mouse); page.mouse.move = () => mv(at.x, at.y); try { await shot(id, marks); } finally { page.mouse.move = mv; } }

if (['several', 'group'].some(want)) {
  await edit(rowId); await page.keyboard.press('Control+a'); await wait(700);
  const d = await designNow(rowId), P = await plan(d), zs = d.sheds.flatMap((s) => s.points.map((p) => p[1]));
  void zs; const c = d.sheds[1].points, cx = (c[0][0] + c[2][0]) / 2, cz = (c[0][1] + c[2][1]) / 2;
  await shot('several', [tool('Select several'), (() => { const o = P.at(cx, cz); return { x: o.x - 18, y: o.y - 18, w: 36, h: 36 }; })(), [sec('Selected'), 'l'], [sec('Line up'), 'l']]);
  await tall(1500);
  await shot('group', [sec('Line up'), [sec('Spacing'), 'tr'], [[btn('Equal gaps across'), btn('Equal gaps down')], 'tr'], [btn(/match the first/i), 'tr'], [sec('Same for all'), 'tr'], [[btn('Duplicate these sheds'), btn(/Delete all/)], 'br']], await sideTrim());
  await normal();
}
if (want('generation')) {
  await page.goto(`${BASE}/designs/${mapId}`); await page.locator('.bars').waitFor(); await page.waitForLoadState('networkidle'); await tall(930); await wait(600);
  await wait(2500); await shot('generation', [btn('Recalculate'), page.locator('.card').first(), page.locator('.bars')]);
  await normal();
}
if (want('view') || want('access')) {
  await page.goto(`${BASE}/designs/${mapId}/view`); await page.locator('.scene canvas').waitFor(); await page.waitForLoadState('networkidle').catch(() => {}); await wait(2500);
  await tall(900); await btn('Dec 21 | 9:00 AM').click(); await wait(1200);
  const vs = page.locator('.viewer-side .vsec'), c = await page.locator('.ed-canvas').boundingBox();
  await shot('view', [{ x: c.x + c.width * 0.08, y: c.y + c.height * 0.3, w: c.width * 0.84, h: c.height * 0.42 }, page.locator('.viewer-top .seg'), vs.nth(0).locator('.switch'), [vs.nth(1), 'l'], [vs.nth(2), 'l']]);
  if (want('access')) { await page.locator('.switch', { hasText: 'Solar access map' }).locator('input').check(); await wait(1200); await shot('access', [], page.locator('.ed-canvas')); }
  await normal();
}
if (want('sld')) {
  await page.goto(`${BASE}/designs/${mapId}/sld`); await page.locator('.sld-sheet').first().waitFor(); await wait(600);
  await shot('sld', [[page.locator('.sld-scroll').first(), 'tl'], [page.locator('.sld-ok'), 'l'], [page.locator('.sld-part', { hasText: 'Names on the drawing' }), 'tr'], [btn(/Download PDF/), 'b']]);
}
if (want('report') || want('schedule')) {
  await page.goto(`${BASE}/designs/${mapId}/report`); await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /Download PDF/.test(b.textContent) && !b.disabled), null, { timeout: 180000 }); await wait(800);
  await shot('report', [[btn('Recalculate'), 'b'], [btn('Share', true), 'b'], [btn(/Download PDF/), 'b'], [page.locator('.rp.cover .rp-cover-top img'), 'l']]);
  if (want('schedule')) { const s = page.locator('.rp', { hasText: /shed schedule/i }).first(); if (await s.count()) { await tall(1250); await s.scrollIntoViewIfNeeded(); await page.evaluate(() => { const e = [...document.querySelectorAll('.rp')].find((x) => /shed schedule/i.test(x.textContent)); window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 70); }); await wait(500); const b = await s.boundingBox(); await shot('schedule', [], { x: b.x, y: b.y, w: b.width, h: Math.min(b.height, 420) }); } else missing.push('schedule: page not found'); }
  await normal();
}
if (want('share')) {
  await page.goto(`${BASE}/projects/${map.id}`); await page.locator('.design-card').first().waitFor(); await wait(600);
  await page.locator('.design-card').first().getByLabel(/Share the 3D/).click(); await page.locator('#share-url').waitFor();
  // the link as a customer sees it, not the address of this computer
  await page.evaluate(() => { document.querySelector('#share-url').value = 'https://suncraft3d.vercel.app/view/3f0c…'; document.querySelector('.modal .note')?.remove(); });
  await shot('share', [btn('Copy link'), [page.getByText('Send on WhatsApp'), page.getByText('Send by email')], btn('Turn off link')], modal);
}
if (want('phone')) {
  const phone = await browser.newContext({ viewport: { width: 390, height: 720 }, deviceScaleFactor: 1.6, hasTouch: true, isMobile: true, locale: 'en-IN', timezoneId: 'Asia/Kolkata', reducedMotion: 'reduce' }), desk = page;
  page = await phone.newPage(); page.setDefaultTimeout(15000);
  await page.goto(`${BASE}/designs/${mapId}/edit`); await page.locator('.ed-canvas canvas').first().waitFor(); await page.waitForLoadState('networkidle').catch(() => {}); await wait(5000);
  await page.locator('.m-dock').getByRole('button', { name: 'Shed', exact: true }).tap(); await page.getByRole('menuitem', { name: /Rectangle/ }).tap(); await wait(1200);
  await shot('phone', [[page.locator('.ed-top .eseg'), 'b'], page.locator('.aim'), [btn('Set first corner'), 'tl']]);
  await phone.close(); page = desk;
}
if (want('settings') || want('losses')) {
  await page.goto(`${BASE}/settings`); await page.locator('.card').first().waitFor(); await tall(1000); await wait(800);
  // the admin's own card is not shown to customers
  await page.evaluate(() => [...document.querySelectorAll('.card')].find((c) => /Google Maps API key/.test(c.textContent))?.remove());
  await shot('settings', [page.locator('.card').first(), btn('+ Add your own module'), btn('Save settings')]);
  const g = page.locator('.card', { hasText: 'Generation calculation' }).last(); await g.scrollIntoViewIfNeeded(); await wait(300);
  await shot('losses', [[[g.locator('.field').first(), g.locator('.field').last()], 'tl'], btn('Reset to defaults')], g);
}
await browser.close();
console.log(missing.length ? `CHECK: ${missing.join(' | ')}` : 'All marks found.');
