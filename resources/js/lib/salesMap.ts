import type { MapMarker } from '../components/charts';
import { salesmanMapColor } from '../components/charts';
import type { Outlet, Salesman } from '../types';

export function outletMapMarkers(outlets: Outlet[], salesmen: Salesman[]): MapMarker[] {
  return outlets.flatMap((outlet) => {
    const lat = Number(outlet.lat);
    const lng = Number(outlet.lng);
    if (outlet.status !== 'Aktif' || !Number.isFinite(lat) || !Number.isFinite(lng) ||
      Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return [];
    return [{
      id: `outlet:${outlet.id}`, salesmanId: outlet.salesmanId, shape: 'triangle' as const,
      lat, lng, label: `Outlet: ${outlet.name}`, sub: outlet.address,
      color: salesmanMapColor(outlet.salesmanId, salesmen),
    }];
  });
}
