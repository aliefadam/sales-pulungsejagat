import axios from 'axios';
import { errorText } from '../hooks/useData';
import { postWithFreshCsrf } from '../lib/csrf';
import { KEYS, getData, saveData, cacheData, insertData, updateData, generateId, getSessionRaw, setSessionRaw, hydrate } from '../lib/storage';
import { DEFAULT_ACCENT_COLOR, normalizeAccent } from '../lib/accent';
import type { AppNotification, Role, Salesman, Settings, User } from '../types';

export class BizError extends Error {}

export type Perm =
  | 'dashboard'
  | 'produk.lihat'
  | 'produk.kelola'
  | 'salesman.lihat'
  | 'salesman.kelola'
  | 'wilayah.kelola'
  | 'pengguna.kelola'
  | 'outlet.lihat'
  | 'outlet.kelola'
  | 'outlet.daftar'
  | 'gudang.lihat'
  | 'produksi.terima'
  | 'permintaan.proses'
  | 'permintaan.catat'
  | 'permintaan.ajukan'
  | 'pengeluaran.lihat'
  | 'pengembalian.verifikasi'
  | 'pengembalian.ajukan'
  | 'movement.lihat'
  | 'stok.koreksi'
  | 'stok.saya'
  | 'penjualan.lihat'
  | 'penjualan.catat'
  | 'penjualan.koreksi'
  | 'pembayaran.lihat'
  | 'piutang.lihat'
  | 'penagihan'
  | 'setoran.lihat'
  | 'setoran.ajukan'
  | 'setoran.verifikasi'
  | 'rekonsiliasi'
  | 'closing'
  | 'closing.finance'
  | 'aktivitas'
  | 'gps.lihat'
  | 'kunjungan.catat'
  | 'kunjungan.lihat'
  | 'target.kelola'
  | 'target.lihat'
  | 'laporan'
  | 'audit'
  | 'pengaturan'
  | 'notifikasi';

const A: Role[] = ['superadmin', 'admin', 'warehouse', 'finance', 'supervisor', 'salesman'];

// Matriks hak akses (RBAC). Super Admin memiliki seluruh akses.
export const PERMS: Record<Perm, Role[]> = {
  dashboard: A,
  notifikasi: A,
  'produk.lihat': ['superadmin', 'admin', 'warehouse', 'supervisor', 'salesman'],
  'produk.kelola': ['superadmin', 'admin'],
  'salesman.lihat': ['superadmin', 'admin', 'supervisor', 'finance', 'warehouse'],
  'salesman.kelola': ['superadmin', 'admin'],
  'wilayah.kelola': ['superadmin', 'admin'],
  'pengguna.kelola': ['superadmin', 'admin'],
  'outlet.lihat': ['superadmin', 'admin', 'supervisor', 'finance'],
  'outlet.kelola': ['superadmin', 'admin'],
  'outlet.daftar': ['salesman'],
  'gudang.lihat': ['superadmin', 'admin', 'warehouse', 'supervisor'],
  'produksi.terima': ['superadmin', 'warehouse'],
  'permintaan.proses': ['superadmin', 'warehouse'],
  'permintaan.catat': ['superadmin', 'admin', 'finance'],
  'permintaan.ajukan': ['salesman'],
  'pengeluaran.lihat': ['superadmin', 'admin', 'warehouse', 'supervisor'],
  'pengembalian.verifikasi': ['superadmin', 'warehouse'],
  'pengembalian.ajukan': ['salesman'],
  'movement.lihat': ['superadmin', 'admin', 'warehouse', 'supervisor'],
  'stok.koreksi': ['superadmin', 'admin'],
  'stok.saya': ['salesman'],
  'penjualan.lihat': ['superadmin', 'admin', 'finance', 'supervisor'],
  'penjualan.catat': ['salesman'],
  'penjualan.koreksi': ['superadmin', 'admin'],
  'pembayaran.lihat': ['superadmin', 'admin', 'finance', 'supervisor'],
  'piutang.lihat': ['superadmin', 'admin', 'finance', 'supervisor'],
  penagihan: ['salesman'],
  'setoran.lihat': ['superadmin', 'admin', 'finance', 'supervisor'],
  'setoran.ajukan': ['salesman'],
  'setoran.verifikasi': ['superadmin', 'finance'],
  rekonsiliasi: ['superadmin', 'admin', 'finance'],
  closing: ['salesman'],
  'closing.finance': ['superadmin', 'admin', 'finance'],
  aktivitas: ['salesman'],
  'gps.lihat': ['superadmin', 'admin', 'supervisor'],
  'kunjungan.catat': ['salesman'],
  'kunjungan.lihat': ['superadmin', 'admin', 'supervisor'],
  'target.kelola': ['superadmin', 'admin', 'supervisor'],
  'target.lihat': ['superadmin', 'admin', 'supervisor', 'salesman'],
  laporan: ['superadmin', 'admin', 'supervisor', 'finance', 'warehouse'],
  audit: ['superadmin', 'admin'],
  pengaturan: ['superadmin'],
};

export function canRole(role: Role | undefined | null, perm: Perm): boolean {
  if (!role) return false;
  if (role === 'superadmin') return true;
  return PERMS[perm].includes(role);
}

export function canUser(user: User | null | undefined, ...perms: Perm[]): boolean {
  return !!user && perms.some((p) => canRole(user.role, p));
}

export function nowIso(): string {
  return new Date().toISOString();
}

export const SETTINGS_DEFAULT: Settings = {
  id: 'SETTINGS',
  companyName: 'Pulung Sejagat',
  gpsIntervalSec: 30,
  lowStockThreshold: 200,
  depositAccount: '',
  accentColor: DEFAULT_ACCENT_COLOR,
};

export function getSettings(): Settings {
  const saved = getData<Settings>(KEYS.settings)[0];
  if (!saved) return SETTINGS_DEFAULT;
  return {
    ...SETTINGS_DEFAULT,
    ...saved,
    companyName: typeof saved.companyName === 'string' && saved.companyName !== 'PT Mahkota Tembakau Nusantara' ? saved.companyName : SETTINGS_DEFAULT.companyName,
    gpsIntervalSec: typeof saved.gpsIntervalSec === 'number' && Number.isFinite(saved.gpsIntervalSec) ? saved.gpsIntervalSec : SETTINGS_DEFAULT.gpsIntervalSec,
    lowStockThreshold: typeof saved.lowStockThreshold === 'number' && Number.isFinite(saved.lowStockThreshold) ? saved.lowStockThreshold : SETTINGS_DEFAULT.lowStockThreshold,
    depositAccount: typeof saved.depositAccount === 'string' ? saved.depositAccount : '',
    accentColor: normalizeAccent(saved.accentColor),
  };
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  requirePerm('pengaturan');
  const cur = getSettings();
  const next = { ...cur, ...patch, id: 'SETTINGS' };
  await axios.post(`/api/data/${KEYS.settings}`, { id: next.id, payload: next });
  cacheData(KEYS.settings, [next]);
  writeAudit({ module: 'Pengaturan', action: 'UPDATE', description: 'Mengubah pengaturan sistem', entityId: 'SETTINGS' });
}

export function getCurrentUser(): User | null {
  const s = getSessionRaw();
  if (!s) return null;
  const u = getData<User>(KEYS.users).find((x) => x.id === s.userId);
  if (!u || u.deletedAt || !u.active) return null;
  return u;
}

export function requirePerm(...perms: Perm[]): User {
  const u = getCurrentUser();
  if (!u) throw new BizError('Sesi berakhir. Silakan login kembali.');
  if (!canUser(u, ...perms)) throw new BizError('Anda tidak memiliki hak akses untuk tindakan ini.');
  return u;
}

export function getSalesmanIdFor(user: User | null | undefined): string | null {
  if (!user) return null;
  return getData<Salesman>(KEYS.salesmen).find((s) => s.userId === user.id)?.id ?? null;
}

export function getSalesman(id: string): Salesman | undefined {
  return getData<Salesman>(KEYS.salesmen).find((s) => s.id === id);
}

export async function login(username: string, password: string): Promise<{ ok: true; user: User } | { ok: false; error: string }> {
  try {
    await postWithFreshCsrf('/api/auth/login', { username: username.trim(), password });
    await hydrate();
  } catch (error) {
    return { ok: false, error: errorText(error) };
  }
  const u = getData<User>(KEYS.users).find((x) => x.username.toLowerCase() === username.trim().toLowerCase() && !x.deletedAt);
  if (!u) {
    await postWithFreshCsrf('/api/auth/logout').catch(() => {});
    return { ok: false, error: 'Data akun tidak ditemukan. Hubungi Admin.' };
  }
  setSessionRaw({ userId: u.id, at: nowIso() });
  writeAudit({ module: 'Autentikasi', action: 'LOGIN', description: `${u.name} masuk ke aplikasi`, entityId: u.id });
  return { ok: true, user: u };
}

export async function logout(): Promise<void> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10000);
  try {
    try {
      await axios.post('/api/auth/logout', undefined, { signal: controller.signal });
    } catch (error) {
      if (!axios.isAxiosError(error) || error.response?.status !== 419) throw error;
      await postWithFreshCsrf('/api/auth/logout', undefined, { signal: controller.signal });
    }
    setSessionRaw(null);
  } finally {
    window.clearTimeout(timeout);
  }
}

export function writeAudit(e: { module: string; action: string; description: string; entityId?: string; changes?: string }) {
  const u = getCurrentUser();
  insertData(KEYS.auditLogs, {
    id: generateId('AUD'),
    createdAt: nowIso(),
    userId: u?.id ?? 'SYSTEM',
    userName: u?.name ?? 'Sistem',
    role: u?.role ?? 'system',
    module: e.module,
    action: e.action,
    entityId: e.entityId ?? '',
    description: e.description,
    changes: e.changes ?? '',
  });
}

export function notify(n: {
  title: string;
  message: string;
  type?: AppNotification['type'];
  roles?: Role[];
  userId?: string | null;
  link?: string | null;
  key?: string;
}) {
  if (n.key && getData<AppNotification>(KEYS.notifications).some((x) => x.key === n.key)) return;
  insertData(KEYS.notifications, {
    id: generateId('NTF'),
    createdAt: nowIso(),
    title: n.title,
    message: n.message,
    type: n.type ?? 'info',
    roles: n.roles ?? [],
    userId: n.userId ?? null,
    readBy: [],
    link: n.link ?? null,
    key: n.key,
  });
}

export function notificationsFor(user: User | null): AppNotification[] {
  if (!user) return [];
  return getData<AppNotification>(KEYS.notifications)
    .filter(
      (n) =>
        n.userId === user.id ||
        (n.userId == null && (n.roles.includes(user.role) || (user.role === 'superadmin' && n.roles.length > 0))),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function markNotificationRead(id: string) {
  const u = getCurrentUser();
  if (!u) return;
  const n = getData<AppNotification>(KEYS.notifications).find((x) => x.id === id);
  if (!n || n.readBy.includes(u.id)) return;
  updateData(KEYS.notifications, id, { readBy: [...n.readBy, u.id] });
}

export function markAllNotificationsRead(user: User | null) {
  if (!user) return;
  const list = notificationsFor(user).filter((n) => !n.readBy.includes(user.id));
  if (!list.length) return;
  const all = getData<AppNotification>(KEYS.notifications).map((n) =>
    list.some((x) => x.id === n.id) ? { ...n, readBy: [...n.readBy, user.id] } : n,
  );
  saveData(KEYS.notifications, all);
}

// Nomor transaksi unik per tanggal, contoh: REQ-20250101-0001
export function generateNo(prefix: string, date: string, key: string, field = 'no'): string {
  const base = `${prefix}-${date.replace(/-/g, '')}-`;
  const rows = getData<any>(key);
  const max = rows.reduce((current, row) => {
    const no = String(row[field] ?? '');
    if (!no.startsWith(base)) return current;
    const suffix = no.slice(base.length);
    return /^\d+$/.test(suffix) ? Math.max(current, Number(suffix)) : current;
  }, 0);
  return base + String(max + 1).padStart(4, '0');
}
