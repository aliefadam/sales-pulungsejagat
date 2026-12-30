import axios, { type AxiosRequestConfig } from 'axios';

axios.defaults.withXSRFToken = true;

// Adapter persistence: state reaktif di browser, sumber data utama tetap MySQL via Laravel.
export const KEYS = {
  users: 'app_users', products: 'app_products', outlets: 'app_outlets', salesmen: 'app_salesmen', territories: 'app_territories',
  warehouseStock: 'app_warehouse_stock', stockMovements: 'app_stock_movements', stockRequests: 'app_stock_requests', stockReturns: 'app_stock_returns',
  salesmanStock: 'app_salesman_stock', productionReceipts: 'app_production_receipts', sales: 'app_sales', payments: 'app_payments', receivables: 'app_receivables',
  deposits: 'app_deposits', visits: 'app_visits', gpsTracking: 'app_gps_tracking', workSessions: 'app_work_sessions', targets: 'app_targets', closings: 'app_daily_closings',
  settings: 'app_settings', notifications: 'app_notifications', auditLogs: 'app_audit_logs', financeHandovers: 'app_finance_handovers', session: 'app_session', seedVersion: 'app_seed_version',
} as const;
type Listener = () => void;
const listeners = new Set<Listener>(); const memo = new Map<string, unknown[]>();
type AppSession = { userId: string; at: string };
function readSession(): AppSession | null {
  try {
    const raw = sessionStorage.getItem(KEYS.session);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === 'object' && 'userId' in value && typeof value.userId === 'string' && 'at' in value && typeof value.at === 'string') return value as AppSession;
  } catch { /* Storage may be unavailable or contain invalid data. */ }
  return null;
}
let version = 0; let session: AppSession | null = readSession();
export function subscribe(listener: Listener): () => void { listeners.add(listener); return () => listeners.delete(listener); }
export function getVersion(): number { return version; }
function emit() { version++; listeners.forEach((listener) => listener()); }
export function generateId(prefix = 'ID'): string { return `${prefix}-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 7).toUpperCase()}`; }
export function getData<T = any>(key: string): T[] { return (memo.get(key) ?? []) as T[]; }
export async function hydrate(config?: AxiosRequestConfig): Promise<void> {
  const response = await axios.get<{ data: Record<string, unknown[]> }>('/api/data', config);
  Object.values(KEYS).forEach((key) => {
    if (key !== KEYS.session && key !== KEYS.seedVersion) memo.set(key, []);
  });
  Object.entries(response.data.data).forEach(([key, rows]) => memo.set(key, rows)); emit();
  if (session) {
    try {
      const serverUser = await axios.get<{ username: string }>('/api/auth/user', config);
      const localUser = getData<{ id: string; username: string }>(KEYS.users).find((user) => user.id === session?.userId);
      if (!localUser || localUser.username !== serverUser.data.username) setSessionRaw(null);
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 401) setSessionRaw(null);
    }
  }
}
export function saveData<T = any>(key: string, rows: T[]): void {
  memo.set(key, rows); emit();
  Promise.all(rows.map((row: any) => axios.post(`/api/data/${key}`, { id: row.id, payload: row }))).catch(console.error);
}
export function cacheData<T = any>(key: string, rows: T[]): void { memo.set(key, rows); emit(); }
export function clearCachedCollections(keys: string[]): void { keys.forEach((key) => memo.set(key, [])); emit(); }
export function insertData<T extends { id: string }>(key: string, row: T): T { saveData(key, [...getData<T>(key), row]); return row; }
export function updateData(key: string, id: string, patch: Record<string, any>): any {
  const rows = getData<any>(key); const index = rows.findIndex((row) => row.id === id); if (index < 0) return null;
  const next = { ...rows[index], ...patch, updatedAt: new Date().toISOString() }; const copy = [...rows]; copy[index] = next; saveData(key, copy); return next;
}
export function deleteData(key: string, id: string, soft = true): void {
  if (soft) { updateData(key, id, { deletedAt: new Date().toISOString() }); return; }
  memo.set(key, getData<any>(key).filter((row) => row.id !== id)); emit(); axios.delete(`/api/data/${key}/${id}`).catch(console.error);
}
export function alive<T extends { deletedAt?: string | null }>(rows: T[]): T[] { return rows.filter((row) => !row.deletedAt); }
export function clearAllData(): void { memo.clear(); setSessionRaw(null); }
export function getSessionRaw(): AppSession | null { return session; }
export function setSessionRaw(value: AppSession | null): void {
  session = value;
  try {
    if (value) sessionStorage.setItem(KEYS.session, JSON.stringify(value));
    else sessionStorage.removeItem(KEYS.session);
  } catch { /* The current tab can still use its in-memory session. */ }
  emit();
}
