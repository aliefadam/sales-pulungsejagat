import axios from 'axios';
import { KEYS, getData, cacheData, insertData, updateData, generateId, hydrate } from '../lib/storage';
import { todayStr, rupiah } from '../lib/utils';
import { BizError, requirePerm, getCurrentUser, getSalesmanIdFor, writeAudit, notify, nowIso, getSettings, getSalesman } from './core';
import { productById } from './inventory';
import type { Outlet, Product, Sale, Salesman, Target, TrackPoint, Visit, VisitResult, WorkSession } from '../types';

// ---------- GEOLOCATION ----------
// Mengambil lokasi perangkat jika izin tersedia. Mengembalikan null jika ditolak / tidak tersedia.
export async function getGeo(timeoutMs = 6000): Promise<{ lat: number; lng: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation || !window.isSecureContext) return null;
  try {
    return await requestPosition({ enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 10000 });
  } catch (reason) {
    try {
      return await requestPosition({ enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 10000 });
    } catch { return null; }
  }
}

function requestPosition(options: PositionOptions): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
      reject,
      options,
    );
  });
}

export class GeoAccessError extends BizError {
  constructor(message: string, public readonly diagnostic: string, public readonly permission: PermissionState | null = null) {
    super(message);
  }
}

type GeoWaitOptions = { signal?: AbortSignal; onProgress?: (attempt: number) => void };

export async function getRequiredGeo({ signal, onProgress }: GeoWaitOptions = {}): Promise<{ lat: number; lng: number }> {
  if (!window.isSecureContext) throw new GeoAccessError('Lokasi perangkat memerlukan HTTPS atau localhost.', 'Konteks aman: tidak. Buka situs melalui HTTPS.');
  if (!navigator.geolocation) throw new GeoAccessError('Browser ini tidak menyediakan API lokasi.', 'Konteks aman: ya; API geolocation: tidak tersedia.');
  const policy = (document as Document & {
    permissionsPolicy?: { allowsFeature: (feature: string) => boolean };
    featurePolicy?: { allowsFeature: (feature: string) => boolean };
  }).permissionsPolicy ?? (document as Document & { featurePolicy?: { allowsFeature: (feature: string) => boolean } }).featurePolicy;
  const policyAllowed = policy ? policy.allowsFeature('geolocation') : null;
  if (policyAllowed === false) throw new GeoAccessError('GPS diblokir oleh Permissions-Policy halaman ini. Pengelola hosting perlu mengizinkan geolocation.', 'Konteks aman: ya; kebijakan geolocation: diblokir.');
  const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const maxWaitMs = 40000;
    const failures: string[] = [];
    let attempts = 0;
    let finished = false;
    let lastError: GeolocationPositionError | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let deadlineTimer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      finished = true;
      clearTimeout(retryTimer);
      clearTimeout(deadlineTimer);
      signal?.removeEventListener('abort', abort);
    };
    const abort = () => {
      if (finished) return;
      cleanup();
      reject(new DOMException('Pencarian lokasi dibatalkan.', 'AbortError'));
    };
    const fail = async (error?: GeolocationPositionError, knownPermission?: PermissionState) => {
      if (finished) return;
      cleanup();
      let permission: PermissionState | null = knownPermission ?? null;
      if (!permission) {
        try {
          permission = (await navigator.permissions?.query({ name: 'geolocation' }))?.state ?? null;
        } catch { /* Tidak semua browser mendukung pemeriksaan izin. */ }
      }
      const diagnostic = `Konteks aman: ya; izin situs: ${permission ?? 'tidak diketahui'}; kebijakan geolocation: ${policyAllowed === null ? 'tidak terbaca' : 'diizinkan'}; durasi: ${Math.round((Date.now() - startedAt) / 1000)} detik; percobaan: ${attempts}; hasil: ${failures.join('; ') || 'tidak ada respons'}`;
      console.warn('GPS gagal memperoleh lokasi:', { permission, secure: window.isSecureContext, attempts, failures });
      reject(new GeoAccessError(
        error && /permissions.policy|feature.policy/i.test(error.message)
          ? 'GPS diblokir oleh kebijakan browser atau hosting.'
          : error?.code === 1 && permission !== 'granted'
            ? isIOS
              ? 'Safari atau Chrome iPhone menolak lokasi. Periksa Layanan Lokasi iPhone dan izin lokasi situs, lalu coba lagi.'
              : 'Izin lokasi untuk situs ini belum aktif di browser. Periksa izin lokasi Chrome dan izin lokasi situs, lalu coba lagi.'
          : 'Belum mendapat koordinat asli setelah menunggu 40 detik. Coba lagi atau gunakan tombol lokasi browser di bawah.',
        diagnostic,
        permission,
      ));
    };
    const scheduleRetry = () => {
      if (attempts < 12 && !retryTimer && !finished) {
        retryTimer = setTimeout(() => {
          retryTimer = undefined;
          request();
        }, 3000);
      }
    };
    const request = () => {
      if (finished || signal?.aborted) return;
      const attempt = ++attempts;
      onProgress?.(attempt);
      const remaining = Math.max(1000, maxWaitMs - (Date.now() - startedAt));
      navigator.geolocation.getCurrentPosition(
        (position) => {
          // Tetap menerima keberhasilan yang datang sesudah callback error sebelumnya.
          if (finished || signal?.aborted) return;
          cleanup();
          resolve({ lat: position.coords.latitude, lng: position.coords.longitude });
        },
        (error) => {
          if (finished || signal?.aborted) return;
          lastError = error;
          failures.push(`${attempt}: kode ${error.code} (${error.message || '-'})`);
          if (/permissions.policy|feature.policy/i.test(error.message)) {
            void fail(error);
            return;
          }
          if (error.code === 1 && attempt === 1 && navigator.permissions) {
            void navigator.permissions.query({ name: 'geolocation' }).then(({ state }) => {
              if (finished) return;
              // Safari iOS bisa melaporkan "prompt" walau izin situs sudah diberikan.
              if (state === 'denied' || (state === 'prompt' && !isIOS)) void fail(error, state);
              else scheduleRetry();
            }).catch(scheduleRetry);
            return;
          }
          // Izin sudah aktif: satu error tidak menutup pencarian.
          scheduleRetry();
        },
        { enableHighAccuracy: true, timeout: Math.min(20000, remaining), maximumAge: 0 },
      );
    };

    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) {
      abort();
      return;
    }
    deadlineTimer = setTimeout(() => { void fail(lastError); }, maxWaitMs);
    request();
  });
}

export function getActiveSession(salesmanId: string): WorkSession | null {
  return getData<WorkSession>(KEYS.workSessions).find((s) => s.salesmanId === salesmanId && s.status === 'Aktif') ?? null;
}

export function lastPoint(sessionId: string): TrackPoint | undefined {
  const pts = getData<TrackPoint>(KEYS.gpsTracking).filter((p) => p.sessionId === sessionId);
  return pts[pts.length - 1];
}

export async function startActivity(browserPosition?: GeolocationPosition, waitOptions?: GeoWaitOptions): Promise<{ session: WorkSession; source: 'GPS' | 'SIMULASI' }> {
  const actor = requirePerm('aktivitas');
  const salesmanId = getSalesmanIdFor(actor);
  if (!salesmanId) throw new BizError('Akun Anda tidak terhubung dengan data salesman.');
  if (getActiveSession(salesmanId)) throw new BizError('Aktivitas sudah berjalan.');
  const pos = browserPosition
    ? { lat: browserPosition.coords.latitude, lng: browserPosition.coords.longitude }
    : await getRequiredGeo(waitOptions);
  if (waitOptions?.signal?.aborted) throw new DOMException('Pencarian lokasi dibatalkan.', 'AbortError');
  if (!Number.isFinite(pos.lat) || !Number.isFinite(pos.lng) || Math.abs(pos.lat) > 90 || Math.abs(pos.lng) > 180) {
    throw new BizError('Koordinat yang diterima browser tidak valid. Coba akses lokasi lagi.');
  }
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

const trackingInFlight = new Map<string, Promise<void>>();
const stoppingSessions = new Set<string>();

export function addTrackingPoint(sessionId: string): Promise<void> {
  if (stoppingSessions.has(sessionId)) return Promise.resolve();
  const pending = trackingInFlight.get(sessionId);
  if (pending) return pending;
  const task = (async () => {
    const s = getData<WorkSession>(KEYS.workSessions).find((x) => x.id === sessionId);
    if (!s || s.status !== 'Aktif' || s.source !== 'GPS') return;
    const pos = await getGeo(10000);
    if (!pos || stoppingSessions.has(sessionId)) return;
    const current = getData<WorkSession>(KEYS.workSessions).find((x) => x.id === sessionId);
    if (!current || current.status !== 'Aktif') return;
    const ts = nowIso();
    const point: TrackPoint = {
      id: generateId('GPS'), createdAt: ts, salesmanId: s.salesmanId,
      sessionId, ts, lat: pos.lat, lng: pos.lng, source: 'GPS',
    };
    await axios.post(`/api/data/${KEYS.gpsTracking}`, { id: point.id, payload: point });
    cacheData(KEYS.gpsTracking, [...getData<TrackPoint>(KEYS.gpsTracking), point]);
    const updated = { ...current, lastAt: ts };
    await axios.post(`/api/data/${KEYS.workSessions}`, { id: sessionId, payload: updated });
    cacheData(KEYS.workSessions, getData<WorkSession>(KEYS.workSessions).map((row) => row.id === sessionId ? updated : row));
  })();
  trackingInFlight.set(sessionId, task);
  void task.finally(() => { if (trackingInFlight.get(sessionId) === task) trackingInFlight.delete(sessionId); }).catch(() => {});
  return task;
}

export async function stopActivity(sessionId: string): Promise<void> {
  const actor = requirePerm('aktivitas');
  const s = getData<WorkSession>(KEYS.workSessions).find((x) => x.id === sessionId);
  if (!s || s.status !== 'Aktif') throw new BizError('Tidak ada aktivitas yang sedang berjalan.');
  if (s.salesmanId !== getSalesmanIdFor(actor)) throw new BizError('Aktivitas ini bukan milik Anda.');
  stoppingSessions.add(sessionId);
  try {
    const pending = trackingInFlight.get(sessionId);
    if (pending) await pending.catch(() => {});
    const end = nowIso();
    const last = lastPoint(sessionId);
    const durationMin = Math.max(1, Math.round((new Date(end).getTime() - new Date(s.startAt).getTime()) / 60000));
    const updated: WorkSession = {
      ...s, status: 'Selesai', endAt: end,
      endLat: last?.lat ?? s.startLat, endLng: last?.lng ?? s.startLng,
      durationMin, lastAt: end,
    };
    await axios.post(`/api/data/${KEYS.workSessions}`, { id: sessionId, payload: updated });
    cacheData(KEYS.workSessions, getData<WorkSession>(KEYS.workSessions).map((row) => row.id === sessionId ? updated : row));
    notify({
      title: 'Aktivitas salesman selesai',
      message: `${actor.name} menyelesaikan aktivitas. Durasi ${durationMin} menit.`,
      type: 'success', roles: ['supervisor', 'admin'], link: '/gps',
    });
    writeAudit({ module: 'Aktivitas', action: 'STOP', description: `${actor.name} menyelesaikan aktivitas kerja (${durationMin} menit)`, entityId: sessionId });
  } finally {
    stoppingSessions.delete(sessionId);
  }
}

// ---------- KUNJUNGAN OUTLET ----------
export async function recordVisit(input: { outletId: string; result: VisitResult; note: string; photoIds: string[] }): Promise<Visit> {
  const actor = requirePerm('kunjungan.catat');
  const salesmanId = getSalesmanIdFor(actor);
  if (!salesmanId) throw new BizError('Akun Anda tidak terhubung dengan data salesman.');
  const outlet = getData<Outlet>(KEYS.outlets).find((o) => o.id === input.outletId);
  if (!outlet) throw new BizError('Outlet tidak ditemukan.');
  if (outlet.salesmanId !== salesmanId) throw new BizError('Anda hanya dapat mencatat kunjungan ke outlet Anda.');
  if (outlet.status === 'Diarsipkan') throw new BizError('Outlet diarsipkan.');
  if (input.result !== 'Berhasil Menjual' && input.note.trim().length < 5) throw new BizError('Catatan / alasan kunjungan wajib diisi jika tidak ada penjualan.');
  if (input.photoIds.length < 1 || input.photoIds.length > 3) throw new BizError('Foto kunjungan wajib diisi, maksimal 3 foto.');
  const geo = await getGeo(4000);
  const response = await axios.post<{ data: Visit }>('/api/visits', {
    outletId: outlet.id,
    lat: geo?.lat ?? outlet.lat,
    lng: geo?.lng ?? outlet.lng,
    result: input.result,
    note: input.note.trim(),
    photoIds: input.photoIds,
  });
  await hydrate();
  const row = response.data.data;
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
