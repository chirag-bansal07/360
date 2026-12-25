'use client';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import { TOUCH, useMedia } from '@/lib/useMedia';

// Small satellite map with a pin the user can drag onto the exact roof. It is made only once a place is known, and it has no
// zoom: every new view is made of paid tiles. A rough place opens from further away, and a click there comes closer.
// The corner label shows the address of the pin in place of the map library's own mark; the imagery credit stays.
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

// a rough position is shown from further away, so the true place is somewhere on the picture
const FAR = 13, MID = 16, CLOSE = 18;
const closeness = (metres?: number | null) => (!metres || metres <= 150 ? CLOSE : metres > 1000 ? FAR : MID);

export default function LocationPicker({ lat, lng, address, accuracy, within, onChange }: { lat: number; lng: number; address?: string; accuracy?: number | null; within?: number; onChange: (lat: number, lng: number) => void }) {
  // accuracy: the pin is this device's own position, right to about this many metres; a circle shows how far off it may be
  // within: the pin is the middle of a place (a town, an area) that reaches this many metres out
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const marker = useRef<any>(null);
  const circle = useRef<any>(null);
  const cb = useRef(onChange);
  cb.current = onChange;
  const now = useRef({ lat, lng, address, accuracy, within }); // the map loads in the background: the place may change before it is there
  now.current = { lat, lng, address, accuracy, within };
  const [far, setFar] = useState(false);
  const hint = `${useMedia(TOUCH) ? 'Tap' : 'Click'} your site on the map to come closer`;

  useEffect(() => {
    let dead = false;
    // Google satellite tiles when the app has a Google key, otherwise the free Esri ones
    const source = fetch('/api/imagery/source').then((r) => (r.ok ? r.json() : null)).then((j) => !!j?.google).catch(() => false);
    Promise.all([import('leaflet'), source]).then(([mod, google]) => {
      const L: any = (mod as any).default || mod;
      if (dead || !host.current || map.current) return;
      const { lat, lng, address, accuracy, within } = now.current;
      const m = L.map(host.current, { zoomControl: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false, boxZoom: false, keyboard: false, attributionControl: true });
      m.on('zoomend', () => setFar(m.getZoom() < CLOSE));
      m.setView([lat, lng], closeness(accuracy || within));
      setFar(m.getZoom() < CLOSE);
      if (google) L.tileLayer('/api/tile/{z}/{x}/{y}?p=google', { maxNativeZoom: 20, maxZoom: 22, attribution: 'Imagery © Google' }).addTo(m);
      else L.tileLayer('/api/tile/{z}/{x}/{y}', { maxNativeZoom: 18, maxZoom: 21, attribution: 'Imagery © Esri, Maxar' }).addTo(m);
      const icon = L.divIcon({ className: '', html: '<div class="pin"></div>', iconSize: [22, 22], iconAnchor: [11, 22] });
      const mk = L.marker([lat, lng], { draggable: true, icon }).addTo(m);
      const put = (p: any) => { if (m.getZoom() < CLOSE) m.setView(p, m.getZoom() < MID ? MID : CLOSE, { animate: false }); cb.current(p.lat, p.lng); };
      mk.on('dragend', () => put(mk.getLatLng()));
      m.on('click', (e: any) => { mk.setLatLng(e.latlng); put(e.latlng); });
      m.attributionControl.setPrefix(address ? esc(address) : false);
      circle.current = L.circle([lat, lng], { radius: accuracy || 0, stroke: false, fillColor: '#2f7cf6', fillOpacity: accuracy ? 0.22 : 0, interactive: false }).addTo(m);
      map.current = m; marker.current = mk;
    });
    return () => { dead = true; map.current?.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!map.current) return;
    const cur = marker.current.getLatLng();
    if (Math.abs(cur.lat - lat) > 1e-7 || Math.abs(cur.lng - lng) > 1e-7) {
      marker.current.setLatLng([lat, lng]);
      map.current.setView([lat, lng], closeness(accuracy || within), { animate: false });
    }
    circle.current.setLatLng([lat, lng]).setRadius(accuracy || 0).setStyle({ fillOpacity: accuracy ? 0.22 : 0 });
  }, [lat, lng, accuracy, within]);

  useEffect(() => { map.current?.attributionControl.setPrefix(address ? esc(address) : false); }, [address]);

  return <div className="pick-wrap"><div className="pick-map" ref={host} />{far && <div className="pick-hint">{hint}</div>}</div>;
}
