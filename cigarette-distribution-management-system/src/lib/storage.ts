// Layanan LocalStorage terpusat. Seluruh modul membaca/menulis data melalui fungsi di file ini.
// Untuk migrasi ke backend, cukup ganti implementasi fungsi-fungsi ini (atau services/*) tanpa mengubah UI.

export const KEYS = {
  users: 'app_users',
  products: 'app_products',
  outlets: 'app_outlets',
  salesmen: 'app_salesmen',
  territories: 'app_territories',
  warehouseStock: 'app_warehouse_stock',
  stockMovements: 'app_stock_movements',
  stockRequests: 'app_stock_requests',
  stockReturns: 'app_stock_returns',
  salesmanStock: 'app_salesman_stock',
  productionReceipts: 'app_production_receipts',
  sales: 'app_sales',
  payments: 'app_payments',
  receivables: 'app_receivables',
  deposits: 'app_deposits',
  visits: 'app_visits',
  gpsTracking: 'app_gps_tracking',
  workSessions: 'app_work_sessions',
  targets: 'app_targets',
  closings: 'app_daily_closings',
  settings: 'app_settings',
  notifications: 'app_notifications',
  auditLogs: 'app_audit_logs',
  session: 'app_session',
  seedVersion: 'app_seed_version',
} as const;

type Listener = () => void;
const listeners = new Set<Listener>();
const memo = new Map<string, unknown[]>();
let version = 0;

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getVersion(): number {
  return version;
}

function emit() {
  version++;
  listeners.forEach((l) => l());
}

export function generateId(prefix = 'ID'): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}${rand}`;
}

export function getData<T = any>(key: string): T[] {
  if (memo.has(key)) return memo.get(key) as T[];
  let rows: T[] = [];
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    rows = Array.isArray(parsed) ? parsed : [];
  } catch {
    rows = [];
  }
  memo.set(key, rows);
  return rows;
}

export function saveData<T = any>(key: string, rows: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(rows));
  } catch {
    throw new Error('Penyimpanan browser penuh atau tidak tersedia. Hapus data demo atau kosongkan cache browser.');
  }
  memo.set(key, rows);
  emit();
}

export function insertData<T>(key: string, row: T): T {
  const rows = getData<T>(key);
  saveData(key, [...rows, row]);
  return row;
}

export function updateData(key: string, id: string, patch: Record<string, any>): any {
  const rows = getData<any>(key);
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const next = { ...rows[idx], ...patch, updatedAt: new Date().toISOString() };
  const copy = [...rows];
  copy[idx] = next;
  saveData(key, copy);
  return next;
}

// Soft delete: data relasi transaksi tidak pernah dihapus permanen.
export function deleteData(key: string, id: string, soft = true): void {
  if (soft) {
    updateData(key, id, { deletedAt: new Date().toISOString() });
    return;
  }
  saveData(key, getData<any>(key).filter((r) => r.id !== id));
}

export function alive<T extends { deletedAt?: string | null }>(rows: T[]): T[] {
  return rows.filter((r) => !r.deletedAt);
}

export function clearAllData(): void {
  Object.keys(localStorage)
    .filter((k) => k.startsWith('app_'))
    .forEach((k) => localStorage.removeItem(k));
  memo.clear();
  emit();
}

export function getSessionRaw(): { userId: string; at: string } | null {
  try {
    const raw = localStorage.getItem(KEYS.session);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setSessionRaw(session: { userId: string; at: string } | null): void {
  if (session) localStorage.setItem(KEYS.session, JSON.stringify(session));
  else localStorage.removeItem(KEYS.session);
  emit();
}
