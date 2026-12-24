import { json, getGoogleKey, hasSite, readDb } from '@/lib/store';
import { pickImagery } from '@/lib/imagery';
import { HOSTED } from '@/lib/session';
import { isAdmin, requireUserId, solarAllowed, guard } from '@/lib/auth';
import { allow } from '@/lib/pg';
import { NEW_SITES_PER_DAY } from '@/lib/solar';

export const dynamic = 'force-dynamic';

export const GET = guard(async function GET(req: Request) {
  const u = new URL(req.url);
  const lat = Number(u.searchParams.get('lat')), lng = Number(u.searchParams.get('lng'));
  // A new aerial picture is bought only for the site of one of the caller's own projects, and only so many a day.
  const mayFetch = async () => {
    if (!hasSite(await readDb(), lat, lng)) return false;
    return HOSTED ? allow(`solar:${await requireUserId()}`, NEW_SITES_PER_DAY, 86400) : true;
  };
  const [key, solar] = await Promise.all([getGoogleKey(), solarAllowed()]);
  const r = await pickImagery(lat, lng, key, solar, mayFetch);
  if (!r.warning) return json(r);
  // what went wrong with the Google key is for the admin; a company login is told what it means for the picture
  console.warn('imagery', r.warning);
  return json((await isAdmin()) ? r : { ...r, warning: 'The sharper Google picture is not available right now, so standard imagery is shown.' });
});
