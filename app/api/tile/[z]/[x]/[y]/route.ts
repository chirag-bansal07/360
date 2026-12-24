import { getGoogleKey } from '@/lib/store';
import { googleTilesAllowed, guard, requireUserId } from '@/lib/auth';
import { tileResponse } from '@/lib/imagery';

export const dynamic = 'force-dynamic';

// Satellite tiles for signed-in screens. With ?p=google the tile comes from Google Map Tiles.
export const GET = guard(async function GET(req: Request, ctx: { params: Promise<{ z: string; x: string; y: string }> }) {
  const p = await ctx.params, google = new URL(req.url).searchParams.get('p') === 'google';
  if (google && !(await googleTilesAllowed(await requireUserId()))) return new Response('daily limit reached', { status: 429 });
  return tileResponse(parseInt(p.z), parseInt(p.x), parseInt(p.y), google, getGoogleKey);
});
