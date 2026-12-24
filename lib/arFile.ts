// Answers with the AR file (USDZ) of one roof of a home. Server only.
import type { Design, ModuleSpec } from './types';
import { arModel, arRoofs, AR_MAX_PANELS } from './ar';
import { usdz } from './usdz';
import { fail } from './store';

export function arFile(design: Design, type: string, mods: ModuleSpec[], roof?: string | null): Response {
  if (type !== 'residential') return fail('The AR view is for residential projects.', 400);
  const hit = arRoofs(design, mods).find((r, i) => (roof ? r.shed.id === roof : i === 0));
  if (!hit) return fail('Put panels on a roof first.', 404);
  const model = hit.panels > AR_MAX_PANELS ? null : arModel(design, mods, hit.shed.id);
  if (!model || model.big) return fail('This layout is too large for the AR view.', 400);
  const file = usdz(model);
  return new Response(new Uint8Array(file), { headers: { 'Content-Type': 'model/vnd.usdz+zip', 'Content-Length': String(file.length), 'Content-Disposition': 'inline; filename="roof.usdz"', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}
