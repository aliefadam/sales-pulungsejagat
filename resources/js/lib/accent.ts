export const DEFAULT_ACCENT_COLOR = '#166534';
export const ACCENT_STORAGE_KEY = 'pulung-accent-color';

export const ACCENT_OPTIONS = [
  { label: 'Hijau logo', value: '#166534' },
  { label: 'Emerald (Tailwind)', value: '#047857' },
  { label: 'Biru', value: '#1b3361' },
  { label: 'Toska', value: '#0f766e' },
  { label: 'Ungu', value: '#6d28d9' },
  { label: 'Merah', value: '#b91c1c' },
  { label: 'Cokelat', value: '#92400e' },
] as const;

export function normalizeAccent(value: unknown): string {
  const option = ACCENT_OPTIONS.find((item) => item.value === value);
  return option?.value ?? DEFAULT_ACCENT_COLOR;
}

export function applyAccent(value: unknown): void {
  const color = normalizeAccent(value);
  document.documentElement.style.setProperty('--accent-base', color);
  try { localStorage.setItem(ACCENT_STORAGE_KEY, color); } catch { /* Storage can be unavailable. */ }
}
