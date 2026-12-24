import { KEYS, getData, insertData, updateData, generateId } from '../lib/storage';
import { todayStr, rupiah } from '../lib/utils';
import { BizError, requirePerm, getCurrentUser, getSalesmanIdFor, writeAudit, notify, nowIso, getSettings, getSalesman } from './core';
import { productById } from './inventory';
import type { Outlet, Product, Sale, Salesman, Target, TrackPoint, Visit, VisitResult, WorkSession } from '../types';

// ---------- GEOLOCATION ----------
// Mengambil lokasi perangkat jika izin tersedia. Mengembalikan null jika ditolak / tidak tersedia.
export function getGeo(timeoutMs = 6000): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    );
  });
}

function getRequiredGeo(): Promise<{ lat: number; lng: number }> {
  if (!window.isSecureContext) throw new BizError('Lokasi perangkat memerlukan HTTPS atau localhost. Buka aplikasi melalui alamat yang aman.');
  if (!navigator.geolocation) throw new BizError('Browser atau perangkat ini tidak menyediakan lokasi. Aktifkan layanan lokasi lalu coba lagi.');
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
      (error) => reject(new BizError(error.code === 1
        ? 'Izin lokasi ditolak. Izinkan lokasi untuk situs ini di pengaturan browser lalu coba lagi.'
        : error.code === 3
          ? 'Lokasi perangkat belum ditemukan dalam waktu yang tersedia. Pastikan GPS aktif lalu coba lagi.'
          : 'Lokasi perangkat tidak tersedia. Pastikan layanan lokasi aktif lalu coba lagi.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}

export function getActiveSession(salesmanId: string): WorkSession | null {
  return getData<WorkSession>(KEYS.workSessions).find((s) => s.salesmanId === salesmanId && s.status === 'Aktif') ?? null;
}

export function lastPoint(sessionId: string): TrackPoint | undefined {
  const pts = getData<TrackPoint>(KEYS.gpsTracking).filter((p) => p.sessionId === sessionId);
  return pts[pts.length - 1];
}

export async function startActivity(): Promise<{ session: WorkSession; source: 'GPS' | 'SIMULASI' }> {
  const actor = requirePerm('aktivitas');
  const salesmanId = getSalesmanIdFor(actor);
  if (!salesmanId) throw new BizError('Akun Anda tidak terhubung dengan data salesman.');
  if (getActiveSession(salesmanId)) throw new BizError('Aktivitas sudah berjalan.');
  const pos = await getRequiredGeo();
  const source = 'GPS';
  const startAt = nowIso();
  const sessionId = generateId('WS');
  const session = insertData<WorkSession>(KEYS.workSessions, {
    id: sessionId,
    createdAt: startAt,
    salesmanId,
    date: todayStr(),
    startAt,
    endAt: null,
    status: 'Aktif',
    source,
    startLat: pos.lat,
    startLng: pos.lng,
    endLat: null,
    endLng: null,
    durationMin: 0,
    intervalSec: getSettings().gpsIntervalSec,
    lastAt: startAt,
  });
  insertData<TrackPoint>(KEYS.gpsTracking, {
    id: generateId('GPS'),
    createdAt: startAt,
    salesmanId,
    sessionId,
    ts: startAt,
    lat: pos.lat,
    lng: pos.lng,
    source,
  });
  notify({
    title: 'Aktivitas salesman dimulai',
    message: `${actor.name} memulai aktivitas (lokasi perangkat).`,
    type: 'info',
    roles: ['supervisor', 'admin'],
    link: '/gps',
  });
  writeAudit({ module: 'Aktivitas', action: 'START', description: `${actor.name} memulai aktivitas kerja (${source})`, entityId: sessionId });
  return { session, source };
}

export async function addTrackingPoint(sessionId: string): Promise<void> {
  const s = getData<WorkSession>(KEYS.workSessions).find((x) => x.id === sessionId);
  if (!s || s.status !== 'Aktif') return;
  if (s.source !== 'GPS') return;
  const pos = await getGeo(10000);
  if (!pos) return;
  const source = 'GPS';
  const current = getData<WorkSession>(KEYS.workSessions).find((x) => x.id === sessionId);
  if (!current || current.status !== 'Aktif') return;
  insertData<TrackPoint>(KEYS.gpsTracking, {
    id: generateId('GPS'),
    createdAt: nowIso(),
    salesmanId: s.salesmanId,
    sessionId,
    ts: nowIso(),
    lat: pos.lat,
    lng: pos.lng,
    source,
  });
  updateData(KEYS.workSessions, sessionId, { lastAt: nowIso() });
}

export function stopActivity(sessionId: string) {
  const actor = requirePerm('aktivitas');
  const s = getData<WorkSession>(KEYS.workSessions).find((x) => x.id === sessionId);
  if (!s || s.status !== 'Aktif') throw new BizError('Tidak ada aktivitas yang sedang berjalan.');
  if (s.salesmanId !== getSalesmanIdFor(actor)) throw new BizError('Aktivitas ini bukan milik Anda.');
  const end = nowIso();
  const last = lastPoint(sessionId);
  const durationMin = Math.max(1, Math.round((new Date(end).getTime() - new Date(s.startAt).getTime()) / 60000));
  updateData(KEYS.workSessions, sessionId, {
    status: 'Selesai',
    endAt: end,
    endLat: last?.lat ?? s.startLat,
    endLng: last?.lng ?? s.startLng,
    durationMin,
    lastAt: end,
  });
  notify({
    title: 'Aktivitas salesman selesai',
    message: `${actor.name} menyelesaikan aktivitas. Durasi ${durationMin} menit.`,
    type: 'success',
    roles: ['supervisor', 'admin'],
    link: '/gps',
  });
  writeAudit({ module: 'Aktivitas', action: 'STOP', description: `${actor.name} menyelesaikan aktivitas kerja (${durationMin} menit)`, entityId: sessionId });
}

// ---------- KUNJUNGAN OUTLET ----------
export async function recordVisit(input: { outletId: string; result: VisitResult; note: string }): Promise<Visit> {
  const actor = requirePerm('kunjungan.catat');
  const salesmanId = getSalesmanIdFor(actor);
  if (!salesmanId) throw new BizError('Akun Anda tidak terhubung dengan data salesman.');
  const outlet = getData<Outlet>(KEYS.outlets).find((o) => o.id === input.outletId);
  if (!outlet) throw new BizError('Outlet tidak ditemukan.');
  if (outlet.salesmanId !== salesmanId) throw new BizError('Anda hanya dapat mencatat kunjungan ke outlet Anda.');
  if (outlet.status === 'Diarsipkan') throw new BizError('Outlet diarsipkan.');
  if (input.result !== 'Berhasil Menjual' && input.note.trim().length < 5) throw new BizError('Catatan / alasan kunjungan wajib diisi jika tidak ada penjualan.');
  const geo = await getGeo(4000);
  const row = insertData<Visit>(KEYS.visits, {
    id: generateId('VST'),
    createdAt: nowIso(),
    outletId: outlet.id,
    salesmanId,
    date: todayStr(),
    ts: nowIso(),
    lat: geo?.lat ?? outlet.lat,
    lng: geo?.lng ?? outlet.lng,
    result: input.result,
    note: input.note.trim(),
    saleId: null,
  });
  writeAudit({ module: 'Kunjungan', action: 'CREATE', description: `Kunjungan ke ${outlet.name}: ${input.result}`, entityId: row.id });
  return row;
}

// ---------- TARGET ----------
export function saveTarget(salesmanId: string, dailyTargetSlop: number, note: string) {
  const actor = requirePerm('target.kelola');
  if (!Number.isInteger(Number(dailyTargetSlop)) || Number(dailyTargetSlop) < 1) throw new BizError('Target harus bilangan bulat (slop) minimal 1.');
  const sm = getSalesman(salesmanId);
  if (!sm) throw new BizError('Salesman tidak ditemukan.');
  insertData<Target>(KEYS.targets, {
    id: generateId('TGT'),
    createdAt: nowIso(),
    salesmanId,
    dailyTargetSlop: Number(dailyTargetSlop),
    effectiveFrom: todayStr(),
    note: note.trim() || 'Pengaturan target',
    updatedBy: actor.name,
  });
  updateData(KEYS.salesmen, salesmanId, { dailyTargetSlop: Number(dailyTargetSlop) });
  writeAudit({ module: 'Target', action: 'UPDATE', description: `Mengubah target harian ${sm.name} menjadi ${dailyTargetSlop} slop`, entityId: salesmanId });
}

export function targetFor(salesmanId: string, date: string): number {
  const list = getData<Target>(KEYS.targets)
    .filter((t) => t.salesmanId === salesmanId && t.effectiveFrom <= date)
    .sort((a, b) => (a.effectiveFrom === b.effectiveFrom ? a.createdAt.localeCompare(b.createdAt) : a.effectiveFrom.localeCompare(b.effectiveFrom)));
  if (list.length) return list[list.length - 1].dailyTargetSlop;
  return getSalesman(salesmanId)?.dailyTargetSlop ?? 0;
}

// Penjualan dihitung dalam slop dari transaksi valid saja (bukan stok diambil, bukan piutang lama).
export function salesSlopOn(salesmanId: string, date: string, filterFn?: (s: Sale) => boolean) {
  const sales = getData<Sale>(KEYS.sales).filter((s) => s.salesmanId === salesmanId && s.date === date && s.status !== 'Dibatalkan' && (!filterFn || filterFn(s)));
  return slopOfSales(sales);
}

export function slopOfSales(sales: Sale[]) {
  const byProduct: Record<string, number> = {};
  let slop = 0;
  let packs = 0;
  for (const s of sales) {
    for (const it of s.items) {
      const p: Product | undefined = productById(it.productId);
      const pps = p?.packPerSlop ?? 10;
      const v = it.qtyPack / pps;
      byProduct[it.productId] = (byProduct[it.productId] ?? 0) + v;
      slop += v;
      packs += it.qtyPack;
    }
  }
  return { slop: Math.round(slop * 100) / 100, packs, byProduct };
}

export function outletOf(id: string) {
  return getData<Outlet>(KEYS.outlets).find((o) => o.id === id);
}

export function salesmanOf(id: string): Salesman | undefined {
  return getSalesman(id);
}

export { rupiah, getCurrentUser };
