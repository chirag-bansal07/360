// The place where this phone or computer is now.
export type Fix = { lat: number; lng: number; accuracy: number }; // accuracy: metres, the true place is most likely within it

const GOOD = 10; // metres: near enough to stop listening
const REFINE = 12000; // ms to go on after the first answer, which is often rough: satellite positioning sharpens over some seconds
const DENIED = 'Location is blocked for this site. Allow it in the browser’s site settings (the icon beside the address), then press the button again.';
const NONE = 'Your location could not be found. Turn on Location (GPS) on this device and try again, or search for the place.';

// Calls onFix each time a more exact position arrives, and ends with the best one. Aborting ends it early with the best so far
// (null when there is none yet).
export function locate(onFix: (f: Fix) => void, signal: AbortSignal): Promise<Fix | null> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) { reject(new Error('This browser cannot give your location. Search for the place instead.')); return; }
    let best: Fix | null = null, timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { navigator.geolocation.clearWatch(watch); clearTimeout(timer); signal.removeEventListener('abort', done); };
    const done = () => { stop(); resolve(best); };
    const watch = navigator.geolocation.watchPosition((p) => {
      const f = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy };
      if (!best) timer = setTimeout(done, REFINE); // counted from the first answer, not while the browser is still asking for permission
      if (best && f.accuracy >= best.accuracy) return;
      best = f;
      onFix(f);
      if (f.accuracy <= GOOD) done();
    }, (e) => {
      if (best) return; // a later miss does not undo the position already found
      stop();
      reject(new Error(e.code === e.PERMISSION_DENIED ? DENIED : NONE));
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    signal.addEventListener('abort', done);
  });
}

export const nearText = (m: number) => (m < 1000 ? `${Math.max(1, Math.round(m))} m` : `${Math.round(m / 100) / 10} km`);
