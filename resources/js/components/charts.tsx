import { useEffect, useRef } from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { cx } from './ui';

// Grafik batang sederhana (SVG/CSS) tanpa dependensi tambahan
export function BarChart({
  data,
  height = 200,
  format = (v: number) => String(v),
  tone = 'bg-navy-700',
  highlightLast = false,
}: {
  data: { label: string; value: number; sub?: string }[];
  height?: number;
  format?: (v: number) => string;
  tone?: string;
  highlightLast?: boolean;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-2 sm:gap-3" style={{ height }}>
      {data.map((d, i) => {
        const h = Math.max(4, (d.value / max) * (height - 46));
        const isLast = highlightLast && i === data.length - 1;
        return (
          <div key={d.label + i} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
            <span className="whitespace-nowrap text-[10px] font-semibold text-slate-500 opacity-0 transition-opacity group-hover:opacity-100 sm:text-[11px]">
              {format(d.value)}
            </span>
            <div className="relative w-full max-w-[48px] flex-1 flex items-end">
              <div
                className={cx('w-full origin-bottom rounded-t-lg transition-all duration-300 animate-grow', isLast ? 'bg-emerald-500' : tone, 'group-hover:opacity-80')}
                style={{ height: h, animationDelay: `${i * 50}ms` }}
                title={`${d.label}: ${format(d.value)}`}
              />
            </div>
            <span className="truncate text-[10px] font-medium text-slate-500 sm:text-[11px]">{d.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function HorizontalBars({ items, format = (v: number) => String(v), tone = 'bg-navy-700' }: { items: { label: string; value: number; sub?: string }[]; format?: (v: number) => string; tone?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="space-y-3.5">
      {items.map((it, idx) => (
        <div key={it.label + idx}>
          <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
            <span className="min-w-0 truncate font-semibold text-slate-700">{it.label}</span>
            <span className="shrink-0 font-bold text-slate-900">{format(it.value)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div className={cx('h-full rounded-full transition-all duration-700 ease-out', tone)} style={{ width: `${(it.value / max) * 100}%` }} />
          </div>
          {it.sub && <p className="mt-1 text-[11px] text-slate-400">{it.sub}</p>}
        </div>
      ))}
    </div>
  );
}

// Peta interaktif (Leaflet + OpenStreetMap, layanan publik untuk prototype)
export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  label: string;
  sub?: string;
  color?: MapColor;
  shape?: 'circle' | 'triangle';
  salesmanId?: string;
  draggable?: boolean;
}

export type MapColor = 'emerald' | 'blue' | 'violet' | 'amber' | 'rose' | 'cyan' | 'slate' | 'navy';
export const MAP_COLORS: Record<MapColor, string> = {
  emerald: '#059669', blue: '#2563eb', violet: '#7c3aed', amber: '#d97706',
  rose: '#e11d48', cyan: '#0891b2', slate: '#94a3b8', navy: '#1e3a8a',
};
const SALESMAN_COLORS: MapColor[] = ['emerald', 'blue', 'violet', 'amber', 'rose', 'cyan'];

export function salesmanMapColor(id: string, salesmen: { id: string }[]): MapColor {
  const sortedIds = salesmen.map((salesman) => salesman.id).sort();
  const index = sortedIds.indexOf(id);
  return index < 0 ? 'navy' : SALESMAN_COLORS[index % SALESMAN_COLORS.length];
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

export function LeafletMap({
  markers,
  trails = [],
  center = [-6.5, 107.2],
  zoom = 10,
  height = 380,
  onMarkerClick,
  onMapClick,
  onMarkerDragEnd,
  followCenter = false,
  fitMaxZoom = 13,
  fitKey = '',
  pulseIds = [],
  focusSalesmanId = null,
  focusVersion = 0,
}: {
  markers: MapMarker[];
  trails?: { id: string; points: [number, number][]; color?: string }[];
  center?: [number, number];
  zoom?: number;
  height?: number;
  onMarkerClick?: (id: string) => void;
  onMapClick?: (lat: number, lng: number) => void;
  onMarkerDragEnd?: (id: string, lat: number, lng: number) => void;
  followCenter?: boolean;
  fitMaxZoom?: number;
  fitKey?: string;
  pulseIds?: string[];
  focusSalesmanId?: string | null;
  focusVersion?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const trailLayerRef = useRef<L.LayerGroup | null>(null);
  const onMarkerClickRef = useRef(onMarkerClick);
  const onMarkerDragEndRef = useRef(onMarkerDragEnd);
  const fittedRef = useRef(false);
  const fittedKeyRef = useRef('');
  const focusedRef = useRef<string | null>(null);
  onMarkerClickRef.current = onMarkerClick;
  onMarkerDragEndRef.current = onMarkerDragEnd;

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, { zoomControl: true, attributionControl: true }).setView(center, zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);
    mapRef.current = map;
    trailLayerRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);
    setTimeout(() => map.invalidateSize(), 150);
    return () => {
      map.remove();
      mapRef.current = null;
      markerLayerRef.current = null;
      trailLayerRef.current = null;
      fittedRef.current = false;
      fittedKeyRef.current = '';
      focusedRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = markerLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    markers.forEach((m) => {
      const c = MAP_COLORS[m.color ?? 'navy'];
      const pulse = pulseIds.includes(m.id);
      const triangle = m.shape === 'triangle';
      const html = triangle
        ? `<div style="position:relative;width:22px;height:24px;filter:drop-shadow(0 2px 3px rgba(15,23,42,.35))"><span style="position:absolute;inset:0;background:white;clip-path:polygon(50% 100%,0 0,100% 0)"></span><span style="position:absolute;inset:3px 3px 5px;background:${c};clip-path:polygon(50% 100%,0 0,100% 0)"></span></div>`
        : `<div style="position:relative;width:18px;height:18px">${
          pulse ? `<span style="position:absolute;inset:0;border-radius:9999px;background:${c};opacity:.5;animation:pingSlow 2s infinite"></span>` : ''
        }<span style="position:absolute;inset:0;border-radius:9999px;border:3px solid #fff;background:${c};box-shadow:0 0 0 1px rgba(15,23,42,.15),0 2px 6px rgba(15,23,42,.3)"></span></div>`;
      const icon = L.divIcon({ className: '', html, iconSize: triangle ? [22, 24] : [18, 18], iconAnchor: triangle ? [11, 24] : [9, 9] });
      const marker = L.marker([m.lat, m.lng], { icon, draggable: m.draggable ?? false })
        .bindPopup(`<div style="font-family:Plus Jakarta Sans,sans-serif"><b>${esc(m.label)}</b>${m.sub ? `<br/><span style="color:#64748b;font-size:12px">${esc(m.sub)}</span>` : ''}</div>`)
        .on('click', () => onMarkerClickRef.current?.(m.id))
        .addTo(layer);
      if (m.draggable) marker.on('dragend', () => {
        const point = marker.getLatLng();
        onMarkerDragEndRef.current?.(m.id, point.lat, point.lng);
      });
    });
    if ((!fittedRef.current || fittedKeyRef.current !== fitKey) && markers.length > 0) {
      const b = L.latLngBounds(markers.map((m) => [m.lat, m.lng] as [number, number]));
      map.fitBounds(b.pad(0.3), { maxZoom: fitMaxZoom, padding: [24, 24] });
      fittedRef.current = true;
      fittedKeyRef.current = fitKey;
    }
  }, [markers, pulseIds, fitMaxZoom, fitKey]);

  useEffect(() => {
    const layer = trailLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    trails.forEach((trail) => {
      if (trail.points.length > 1) {
        L.polyline(trail.points, { color: trail.color ?? '#1e3a8a', weight: 3, opacity: 0.6, dashArray: '2 6' }).addTo(layer);
      }
    });
  }, [trails]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusSalesmanId) return;
    const focusKey = `${focusSalesmanId}:${focusVersion}`;
    if (focusedRef.current === focusKey) return;
    const salesman = markers.find((marker) => marker.id === focusSalesmanId && marker.shape !== 'triangle');
    if (salesman) {
      focusedRef.current = focusKey;
      map.flyTo([salesman.lat, salesman.lng], Math.max(map.getZoom(), 14), { duration: 0.6 });
      return;
    }
    const outlets = markers.filter((marker) => marker.salesmanId === focusSalesmanId && marker.shape === 'triangle');
    if (outlets.length) {
      focusedRef.current = focusKey;
      map.flyToBounds(L.latLngBounds(outlets.map((marker) => [marker.lat, marker.lng])), {
        maxZoom: 14, padding: [32, 32], duration: 0.6,
      });
    }
  }, [focusSalesmanId, focusVersion, markers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onMapClick) return;
    const handleClick = (event: L.LeafletMouseEvent) => onMapClick(event.latlng.lat, event.latlng.lng);
    map.on('click', handleClick);
    return () => { map.off('click', handleClick); };
  }, [onMapClick]);

  useEffect(() => {
    if (followCenter) mapRef.current?.setView(center, zoom);
  }, [followCenter, center[0], center[1], zoom]);

  return <div ref={ref} style={{ height }} className="z-0 w-full overflow-hidden rounded-xl border border-slate-200" />;
}
