'use client';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

// Small satellite map with a pin the user can drag onto the exact roof.
// The corner label shows the address of the pin in place of the map library's own mark; the imagery credit stays.
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

// a rough position is shown from further away, so the true place is somewhere on the picture
const closeness = (accuracy?: number | null) => (accuracy ? (accuracy > 1000 ? 13 : accuracy > 150 ? 16 : 18) : 0);

export default function LocationPicker({ lat, lng, address, accuracy, onChange }: { lat: number | null; lng: number | null; address?: string; accuracy?: number | null; onChange: (lat: number, lng: number) => void }) {
  // accuracy: the pin is this device's own position, right to about this many metres; a circle shows how far off it may be
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const marker = useRef<any>(null);
  const circle = useRef<any>(null);
  const cb = useRef(onChange);
  cb.current = onChange;
  const now = useRef({ lat, lng, address, accuracy }); // the map loads in the background: the place may be found before it is there
  now.current = { lat, lng, address, accuracy };

  useEffect(() => {
    let dead = false;
    // Google satellite tiles when the app has a Google key, otherwise the free Esri ones
    const source = fetch('/api/imagery/source').then((r) => (r.ok ? r.json() : null)).then((j) => !!j?.google).catch(() => false);
    Promise.all([import('leaflet'), source]).then(([mod, google]) => {
      const L: any = (mod as any).default || mod;
      if (dead || !host.current || map.current) return;
      const { lat, lng, address, accuracy } = now.current;
      const m = L.map(host.current, { zoomControl: true, attributionControl: true }).setView([lat ?? 22.5, lng ?? 79], lat == null ? 4 : closeness(accuracy) || 18);
      if (google) L.tileLayer('/api/tile/{z}/{x}/{y}?p=google', { maxNativeZoom: 20, maxZoom: 22, attribution: 'Imagery © Google' }).addTo(m);
      else L.tileLayer('/api/tile/{z}/{x}/{y}', { maxNativeZoom: 18, maxZoom: 21, attribution: 'Imagery © Esri, Maxar' }).addTo(m);
      const icon = L.divIcon({ className: '', html: '<div class="pin"></div>', iconSize: [22, 22], iconAnchor: [11, 22] });
      const mk = L.marker([lat ?? 22.5, lng ?? 79], { draggable: true, icon, opacity: lat == null ? 0 : 1 }).addTo(m);
      mk.on('dragend', () => { const p = mk.getLatLng(); cb.current(p.lat, p.lng); });
      m.on('click', (e: any) => { mk.setLatLng(e.latlng); mk.setOpacity(1); cb.current(e.latlng.lat, e.latlng.lng); });
      m.attributionControl.setPrefix(address ? esc(address) : false);
      circle.current = L.circle([lat ?? 22.5, lng ?? 79], { radius: accuracy || 0, stroke: false, fillColor: '#2f7cf6', fillOpacity: accuracy ? 0.22 : 0, interactive: false }).addTo(m);
      map.current = m; marker.current = mk;
    });
    return () => { dead = true; map.current?.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!map.current || lat == null || lng == null) return;
    const cur = marker.current.getLatLng();
    marker.current.setOpacity(1);
    if (Math.abs(cur.lat - lat) > 1e-7 || Math.abs(cur.lng - lng) > 1e-7) {
      marker.current.setLatLng([lat, lng]);
      map.current.setView([lat, lng], closeness(accuracy) || Math.max(map.current.getZoom(), 18));
    }
    circle.current.setLatLng([lat, lng]).setRadius(accuracy || 0).setStyle({ fillOpacity: accuracy ? 0.22 : 0 });
  }, [lat, lng, accuracy]);

  useEffect(() => { map.current?.attributionControl.setPrefix(address ? esc(address) : false); }, [address]);

  return <div className="pick-map" ref={host} />;
}
