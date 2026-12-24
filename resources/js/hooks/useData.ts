import { useMemo, useSyncExternalStore } from 'react';
import axios from 'axios';
import { getData, getVersion, subscribe, KEYS } from '../lib/storage';

// Membaca data LocalStorage secara reaktif: setiap perubahan data memicu render ulang otomatis.
// Data yang di-soft-delete (deletedAt terisi) tidak ditampilkan.
export function useData<T = any>(key: string): T[] {
  const version = useSyncExternalStore(subscribe, getVersion, getVersion);
  return useMemo(() => (getData<any>(key) as any[]).filter((r) => !r.deletedAt) as T[], [version, key]);
}

export function errorText(e: unknown): string {
  if (axios.isAxiosError(e)) {
    const status = e.response?.status;
    const data = e.response?.data;
    const message = data && typeof data === 'object' && 'message' in data && typeof data.message === 'string' ? data.message : e.message;
    if (document.querySelector('meta[name="app-debug"]')?.getAttribute('content') === 'true') return `${status ? `HTTP ${status}: ` : ''}${message}`;
    return status === 401 ? 'Sesi server berakhir. Silakan login kembali.' : 'Permintaan gagal. Silakan coba lagi.';
  }
  if (e instanceof Error && e.message) return e.message;
  return 'Terjadi kesalahan. Silakan coba lagi.';
}

export { KEYS };
