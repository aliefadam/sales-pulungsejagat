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
    const serverMessage = data && typeof data === 'object' && 'message' in data && typeof data.message === 'string' ? data.message : null;
    const message = serverMessage ?? e.message;
    if (document.querySelector('meta[name="app-debug"]')?.getAttribute('content') === 'true') return `${status ? `HTTP ${status}: ` : ''}${message}`;
    if (status === 401 || status === 419) return 'Sesi berakhir. Muat ulang halaman lalu login kembali.';
    if (status === 403) return 'Anda tidak memiliki izin untuk melakukan tindakan ini.';
    if (status === 404) return 'Data yang diminta tidak ditemukan.';
    if (status === 400 || status === 409 || status === 422 || status === 429) {
      const safeMessage = serverMessage?.replace(/\bHTTP\s*\d{3}\s*:?\s*/gi, '').trim();
      if (safeMessage && !/SQLSTATE|Exception|Stack trace|\bselect\s+\*?\s*from\b|Connection:|Request failed with status code/i.test(safeMessage)) return safeMessage;
    }
    return status ? 'Permintaan gagal. Silakan coba lagi.' : 'Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.';
  }
  if (e instanceof Error && e.message) return e.message;
  return 'Terjadi kesalahan. Silakan coba lagi.';
}

export { KEYS };
