import { solarJpeg } from '@/lib/solar';
import { guard, solarAllowed } from '@/lib/auth';
import { hasSite, readDb } from '@/lib/store';

export const dynamic = 'force-dynamic';

// The kept Google Solar API picture of the site of one of the caller's own projects (signed-in screens).
export const GET = guard(async function GET(req: Request) {
  const u = new URL(req.url);
  const lat = Number(u.searchParams.get('lat')), lng = Number(u.searchParams.get('lng'));
  const jpeg = (await solarAllowed()) && hasSite(await readDb(), lat, lng) ? await solarJpeg(lat, lng) : null;
  if (!jpeg) return new Response('not available', { status: 404 });
  return new Response(new Uint8Array(jpeg), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' } });
});
