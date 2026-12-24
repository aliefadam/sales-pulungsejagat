export const ROLE_LABEL: Record<string, string> = {
  superadmin: 'Super Admin',
  admin: 'Admin',
  warehouse: 'Warehouse',
  finance: 'Finance',
  supervisor: 'Supervisor',
  salesman: 'Salesman',
};

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'primary';

const TONE_MAP: Record<string, Tone> = {
  Lunas: 'success',
  Sebagian: 'warning',
  'Dibayar Sebagian': 'warning',
  'Belum Lunas': 'danger',
  'Belum Dibayar': 'danger',
  Dibatalkan: 'neutral',
  Draft: 'neutral',
  Submitted: 'info',
  Processing: 'info',
  Ready: 'primary',
  Issued: 'success',
  Rejected: 'danger',
  Cancelled: 'neutral',
  'Under Review': 'info',
  Approved: 'success',
  Confirmed: 'success',
  Diterima: 'success',
  Aktif: 'success',
  Nonaktif: 'neutral',
  Diarsipkan: 'neutral',
  Selesai: 'success',
  'Belum Selesai': 'neutral',
  'Menunggu Verifikasi': 'warning',
  'Terdapat Selisih': 'danger',
  'Berhasil Menjual': 'success',
  'Toko Tutup': 'danger',
  'Pemilik Tidak Ada': 'warning',
  'Tidak Ingin Membeli': 'neutral',
  'Stok Masih Tersedia': 'info',
  'Alasan Lainnya': 'neutral',
  SIMULASI: 'warning',
  GPS: 'success',
  Cash: 'success',
  Tunai: 'success',
  'Bank Transfer': 'info',
  Transfer: 'info',
  PENJUALAN: 'primary',
  PENAGIHAN: 'info',
  Terverifikasi: 'success',
  Menunggu: 'warning',
  Normal: 'success',
  Rendah: 'danger',
  Habis: 'danger',
  Tercapai: 'success',
  'Belum Tercapai': 'warning',
};

export function statusTone(status: string): Tone {
  return TONE_MAP[status] ?? 'neutral';
}

export function rupiah(n: number | undefined | null): string {
  return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
}

export function rupiahShort(n: number | undefined | null): string {
  const v = Math.round(Number(n) || 0);
  const abs = Math.abs(v);
  if (abs >= 1_000_000_000) return 'Rp ' + (v / 1_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' M';
  if (abs >= 1_000_000) return 'Rp ' + (v / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt';
  if (abs >= 1_000) return 'Rp ' + (v / 1_000).toLocaleString('id-ID', { maximumFractionDigits: 0 }) + ' rb';
  return 'Rp ' + v.toLocaleString('id-ID');
}

export function angka(n: number | undefined | null, digits = 0): string {
  return (Number(n) || 0).toLocaleString('id-ID', { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function todayStr(): string {
  return toDateStr(new Date());
}

export function parseDate(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(dateStr: string, n: number): string {
  const d = parseDate(dateStr);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86400000);
}

export function fmtDate(s?: string | null): string {
  if (!s) return '-';
  const d = s.length <= 10 ? parseDate(s) : new Date(s);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function fmtDateLong(s?: string | null): string {
  if (!s) return '-';
  const d = s.length <= 10 ? parseDate(s) : new Date(s);
  return d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

export function fmtDateTime(iso?: string | null): string {
  if (!iso) return '-';
  return new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function fmtTime(iso?: string | null): string {
  if (!iso) return '-';
  return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

export function fmtDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h > 0 ? `${h} jam ${m} mnt` : `${m} mnt`;
}

export function relative(iso?: string | null): string {
  if (!iso) return '-';
  const diff = (Date.now() - new Date(iso).getTime()) / 60000;
  if (diff < 1) return 'baru saja';
  if (diff < 60) return `${Math.floor(diff)} menit lalu`;
  if (diff < 1440) return `${Math.floor(diff / 60)} jam lalu`;
  return fmtDate(iso);
}

export const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export function hashPassword(pw: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  const s = `mahkota-demo::${pw}`;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 'sim$' + (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function verifyPassword(pw: string, hash: string): boolean {
  return hashPassword(pw) === hash || pw === hash;
}

export function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

export function pct(part: number, whole: number): number {
  if (!whole) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

export function sum<T>(arr: T[], fn: (t: T) => number): number {
  return arr.reduce((s, x) => s + (Number(fn(x)) || 0), 0);
}

export function isValidPhone(p: string): boolean {
  return /^[0-9+\-\s()]{9,18}$/.test(p.trim());
}

export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: Record<string, unknown>[], columns: { key: string; label: string }[]): string {
  const head = columns.map((c) => csvCell(c.label)).join(';');
  const body = rows.map((r) => columns.map((c) => csvCell(r[c.key])).join(';'));
  return [head, ...body].join('\r\n');
}

export function downloadCsv(filename: string, rows: Record<string, unknown>[], columns: { key: string; label: string }[]) {
  const csv = toCsv(rows, columns);
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
