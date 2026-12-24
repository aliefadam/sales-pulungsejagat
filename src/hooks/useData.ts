import { useMemo, useSyncExternalStore } from 'react';
import { getData, getVersion, subscribe, KEYS } from '../lib/storage';

// Membaca data LocalStorage secara reaktif: setiap perubahan data memicu render ulang otomatis.
// Data yang di-soft-delete (deletedAt terisi) tidak ditampilkan.
export function useData<T = any>(key: string): T[] {
  const version = useSyncExternalStore(subscribe, getVersion, getVersion);
  return useMemo(() => (getData<any>(key) as any[]).filter((r) => !r.deletedAt) as T[], [version, key]);
}

export function errorText(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  return 'Terjadi kesalahan. Silakan coba lagi.';
}

export { KEYS };
