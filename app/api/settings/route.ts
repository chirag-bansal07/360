import { readDb, updateDb, json, fail, getGoogleKey, setGoogleKey, settingsOut, isLogoUrl } from '@/lib/store';
import { isAdmin, guard } from '@/lib/auth';
import { BUILTIN_MODULES, DEFAULT_LOSSES, newDesign } from '@/lib/catalog';
import { readBody } from '@/lib/validate';

export const dynamic = 'force-dynamic';

// The Google key is write-only: pages learn only whether one is saved.
// Only the admin can see that a key exists or change it. Company logins get no key information at all.
async function masked(s: any) {
  const admin = await isAdmin();
  return { ...settingsOut(s), canSetKey: admin, hasGoogleKey: admin ? !!(await getGoogleKey()) : false };
}

export const GET = guard(async function GET() {
  return json({ settings: await masked((await readDb()).settings) });
});

export const PUT = guard(async function PUT(req: Request) {
  const b = await readBody(req);
  const res = await updateDb((db) => {
  const s = db.settings;
  if (b.company) {
    let logo = String(b.company.logo || '');
    if (isLogoUrl(logo)) logo = s.company.logo; // the screen sends back the address it was given: the logo is unchanged
    else if (logo && !/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(logo)) return fail('The logo must be a PNG, JPG, WebP or SVG picture.');
    if (logo.length > 700000) return fail('The logo file is too large. Use an image under 500 KB.');
    s.company = { name: String(b.company.name || '').trim().slice(0, 120) || 'SunCraft3D', email: String(b.company.email || '').trim().slice(0, 200), phone: String(b.company.phone || '').trim().slice(0, 60), address: String(b.company.address || '').trim().slice(0, 300), logo };
  }
  if (Array.isArray(b.customModules)) {
    if (b.customModules.length > 200) return fail('You can keep at most 200 modules of your own.');
    const mods: { id: string; name: string; watt: number; length: number; width: number }[] = [];
    for (const m of b.customModules) {
      if (!m || typeof m !== 'object' || !/^[\w-]{1,60}$/.test(String(m.id)) || BUILTIN_MODULES.some((q) => q.id === m.id) || mods.some((q) => q.id === m.id)) return fail('The module list could not be read. Reload the page and try again.');
      const watt = Number(m.watt), length = Number(m.length), width = Number(m.width);
      if (!String(m.name || '').trim()) return fail('Every module needs a name.');
      if (!(watt > 0 && watt < 2000) || !(length > 0.3 && length < 4) || !(width > 0.3 && width < 4)) return fail(`Check the watt and size values of "${String(m.name).slice(0, 120)}".`);
      mods.push({ id: String(m.id), name: String(m.name).trim().slice(0, 120), watt, length: Math.max(length, width), width: Math.min(length, width) });
    }
    // a module that a design still uses may not disappear: the design would silently change to another module and size
    const left = new Set(mods.map((m) => m.id)), had = new Set((s.customModules || []).map((m) => m.id));
    for (const p of db.projects) for (const d of p.designs) for (const x of d.blocks) if (had.has(x.moduleId) && !left.has(x.moduleId)) return fail(`“${s.customModules.find((m) => m.id === x.moduleId)?.name}” is still used in ${p.name} (${d.name}). Change the module there first, then remove it here.`);
    // a removed module that was only the starting choice for new sets: those designs start with the usual one again
    for (const p of db.projects) for (const d of p.designs) if (had.has(d.defaultModuleId) && !left.has(d.defaultModuleId)) d.defaultModuleId = newDesign('').defaultModuleId;
    s.customModules = mods;
  }
  if (b.losses) {
    const out: any = { ...DEFAULT_LOSSES };
    for (const k of Object.keys(DEFAULT_LOSSES)) {
      const v = Number(b.losses[k]);
      if (!isFinite(v)) return fail('Loss values must be numbers.');
      out[k] = v;
    }
    if (out.inverterEff <= 50 || out.inverterEff > 100) return fail('Inverter efficiency must be between 50 and 100 %.');
    for (const k of ['soiling', 'lid', 'mismatch', 'dcWiring', 'acWiring', 'unavailability', 'degradation']) if (out[k] < 0 || out[k] > 50) return fail('Losses must be between 0 and 50 %.');
    if (out.tempCoeff > 0 || out.tempCoeff < -2 || Math.abs(out.irradianceAdjust) > 60) return fail('Check the temperature coefficient and the irradiance adjustment.');
    s.losses = out;
  }
  if (b.setupDone === true) s.setupDone = true;
  return json({});
  });
  if (!res.ok) return res;
  const newKey = typeof b.googleMapsKey === 'string' ? b.googleMapsKey.trim() : '';
  if (b.removeGoogleKey === true || newKey) {
    if (!(await isAdmin())) return fail('Only the admin can change the Google Maps key.', 403);
    if (newKey.length > 200) return fail('That does not look like a Google Maps key.');
    await setGoogleKey(b.removeGoogleKey === true ? '' : newKey);
  }
  return json({ settings: await masked((await readDb()).settings) });
});
