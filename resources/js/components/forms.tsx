import { forwardRef, useMemo, useState, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { Icon, Popover, cx } from './ui';
import { MONTHS, WEEKDAYS, fmtDate, parseDate, toDateStr, todayStr, pad2 } from '../lib/utils';

export const inputBase =
  'rounded-xl border bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-all duration-200 focus:outline-none focus:ring-4';
export const inputCls = (error?: boolean) =>
  cx(inputBase, 'h-11 w-full', error ? 'border-rose-300 focus:border-rose-400 focus:ring-rose-100' : 'border-slate-200 hover:border-slate-300 focus:border-navy-500 focus:ring-navy-100');

export function Field({ label, error, hint, required, children, className }: { label?: string; error?: string | null; hint?: string; required?: boolean; children: ReactNode; className?: string }) {
  return (
    <div className={cx('space-y-1.5', className)}>
      {label && (
        <label className="block text-xs font-semibold text-slate-700">
          {label}
          {required && <span className="ml-0.5 text-rose-500">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="flex items-center gap-1 text-xs font-medium text-rose-600 animate-fade-in">
          <Icon name="info" className="text-[11px]" />
          {error}
        </p>
      ) : hint ? (
        <p className="text-[11px] text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { error?: boolean; leftIcon?: string }>(function TextInput(
  { error, leftIcon, className, ...rest },
  ref,
) {
  return (
    <div className="relative">
      {leftIcon && <Icon name={leftIcon} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[14px] text-slate-400" />}
      <input ref={ref} className={cx(inputCls(error), leftIcon && 'pl-10', className)} {...rest} />
    </div>
  );
});

export function TextArea({ error, className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { error?: boolean }) {
  return <textarea rows={3} className={cx(inputBase, 'w-full resize-none py-2.5', error ? 'border-rose-300 focus:ring-rose-100' : 'border-slate-200 hover:border-slate-300 focus:border-navy-500 focus:ring-navy-100', className)} {...rest} />;
}

export function SearchInput({ value, onChange, placeholder = 'Cari...', className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={cx('relative', className)}>
      <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[13px] text-slate-400" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-9 text-sm text-slate-900 transition placeholder:text-slate-400 focus:border-navy-500 focus:outline-none focus:ring-4 focus:ring-navy-100"
      />
      {value && (
        <button type="button" onClick={() => onChange('')} className="absolute right-2.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600">
          <Icon name="cross-small" className="text-xs" />
        </button>
      )}
    </div>
  );
}

// ---------- SELECT (custom dropdown + searchable) ----------
export interface Option {
  value: string;
  label: string;
  sub?: string;
  disabled?: boolean;
}

export function Select({
  value,
  onChange,
  options,
  placeholder = 'Pilih...',
  searchable = false,
  disabled,
  error,
  className,
  emptyText = 'Tidak ada pilihan',
  align = 'start',
}: {
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  placeholder?: string;
  searchable?: boolean;
  disabled?: boolean;
  error?: boolean;
  className?: string;
  emptyText?: string;
  align?: 'start' | 'end';
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const selected = options.find((o) => o.value === value);
  const filtered = useMemo(() => {
    if (!searchable || !q.trim()) return options;
    const s = q.toLowerCase();
    return options.filter((o) => `${o.label} ${o.sub ?? ''}`.toLowerCase().includes(s));
  }, [options, q, searchable]);

  return (
    <>
      <button
        type="button"
        ref={setAnchor}
        disabled={disabled}
        onClick={() => {
          setOpen((o) => !o);
          setQ('');
        }}
        className={cx(
          inputBase,
          'flex h-11 items-center justify-between gap-2 text-left disabled:opacity-60',
          !/(^|\s)(?:[\w-]+:)?w-\S+/.test(className ?? '') && 'w-full',
          error ? 'border-rose-300 focus:ring-rose-100' : 'border-slate-200 hover:border-slate-300 focus:border-navy-500 focus:ring-navy-100',
          open && 'border-navy-500 ring-4 ring-navy-100',
          className,
        )}
      >
        <span className={cx('min-w-0 truncate', selected ? 'text-slate-900' : 'text-slate-400')}>{selected ? selected.label : placeholder}</span>
        <Icon name="angle-small-down" className={cx('shrink-0 text-base text-slate-400 transition-transform duration-200', open && 'rotate-180')} />
      </button>
      <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} align={align}>
        {searchable && (
          <div className="border-b border-slate-100 p-2">
            <div className="relative">
              <Icon name="search" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] text-slate-400" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ketik untuk mencari..." className="h-9 w-full rounded-lg bg-slate-50 pl-8 pr-3 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-100" />
            </div>
          </div>
        )}
        <ul className="thin-scroll max-h-64 overflow-y-auto p-1.5">
          {filtered.map((o) => (
            <li key={o.value}>
              <button
                type="button"
                disabled={o.disabled}
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                className={cx(
                  'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition disabled:opacity-40',
                  o.value === value ? 'bg-navy-50 text-navy-900' : 'text-slate-700 hover:bg-slate-100',
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{o.label}</span>
                  {o.sub && <span className="block truncate text-[11px] text-slate-500">{o.sub}</span>}
                </span>
                {o.value === value && <Icon name="check" className="shrink-0 text-xs text-navy-700" />}
              </button>
            </li>
          ))}
          {filtered.length === 0 && <li className="px-3 py-6 text-center text-xs text-slate-400">{emptyText}</li>}
        </ul>
      </Popover>
    </>
  );
}

export function SearchableSelect(props: Omit<Parameters<typeof Select>[0], 'searchable'>) {
  return <Select {...props} searchable />;
}

// ---------- DATE PICKER ----------
export function DatePicker({
  value,
  onChange,
  placeholder = 'Pilih tanggal',
  min,
  max,
  error,
  disabled,
  className,
  align = 'start',
  clearable = false,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  min?: string;
  max?: string;
  error?: boolean;
  disabled?: boolean;
  className?: string;
  align?: 'start' | 'end';
  clearable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const base = value ? parseDate(value) : new Date();
  const [view, setView] = useState({ y: base.getFullYear(), m: base.getMonth() });
  const first = new Date(view.y, view.m, 1);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7 !== 0) cells.push(null);
  const today = todayStr();

  const openPicker = () => {
    const b = value ? parseDate(value) : new Date();
    setView({ y: b.getFullYear(), m: b.getMonth() });
    setOpen((o) => !o);
  };
  const shift = (d: number) => {
    const n = new Date(view.y, view.m + d, 1);
    setView({ y: n.getFullYear(), m: n.getMonth() });
  };

  return (
    <>
      <button
        type="button"
        ref={setAnchor}
        disabled={disabled}
        onClick={openPicker}
        className={cx(
          inputBase,
          'flex h-11 items-center gap-2.5 text-left disabled:opacity-60',
          !/(^|\s)(?:[\w-]+:)?w-\S+/.test(className ?? '') && 'w-full',
          error ? 'border-rose-300 focus:ring-rose-100' : 'border-slate-200 hover:border-slate-300 focus:border-navy-500 focus:ring-navy-100',
          open && 'border-navy-500 ring-4 ring-navy-100',
          className,
        )}
      >
        <Icon name="calendar" className="shrink-0 text-[14px] text-slate-400" />
        <span className={cx('min-w-0 flex-1 truncate', value ? 'text-slate-900' : 'text-slate-400')}>{value ? fmtDate(value) : placeholder}</span>
        {clearable && value && (
          <span
            role="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            className="grid h-6 w-6 place-items-center rounded-md text-slate-400 hover:bg-slate-100"
          >
            <Icon name="cross-small" className="text-xs" />
          </span>
        )}
      </button>
      <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} width={296} align={align}>
        <div className="p-3">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => shift(-1)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
              <Icon name="angle-small-left" className="text-base" />
            </button>
            <p className="text-sm font-bold text-slate-900">
              {MONTHS[view.m]} {view.y}
            </p>
            <button type="button" onClick={() => shift(1)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
              <Icon name="angle-small-right" className="text-base" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-y-1 text-center">
            {WEEKDAYS.map((w) => (
              <span key={w} className="py-1 text-[10px] font-bold uppercase text-slate-400">
                {w}
              </span>
            ))}
            {cells.map((d, i) => {
              if (!d) return <span key={i} />;
              const ds = `${view.y}-${pad2(view.m + 1)}-${pad2(d)}`;
              const disabledDay = (min && ds < min) || (max && ds > max);
              const selected = ds === value;
              const isToday = ds === today;
              return (
                <button
                  key={i}
                  type="button"
                  disabled={!!disabledDay}
                  onClick={() => {
                    onChange(ds);
                    setOpen(false);
                  }}
                  className={cx(
                    'mx-auto grid h-8 w-8 place-items-center rounded-lg text-xs font-semibold transition',
                    selected ? 'bg-navy-800 text-white shadow-sm' : isToday ? 'text-navy-700 ring-1 ring-navy-200 hover:bg-navy-50' : 'text-slate-700 hover:bg-slate-100',
                    disabledDay && 'pointer-events-none opacity-30',
                  )}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
            <button type="button" onClick={() => { onChange(toDateStr(new Date())); setOpen(false); }} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-navy-700 hover:bg-navy-50">
              Hari ini
            </button>
            <button type="button" onClick={() => { onChange(''); setOpen(false); }} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100">
              Kosongkan
            </button>
          </div>
        </div>
      </Popover>
    </>
  );
}

// ---------- SEGMENTED ----------
export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; icon?: string }[]; className?: string }) {
  return (
    <div className={cx('grid gap-2 rounded-xl bg-slate-100 p-1', className)} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            'flex h-9 items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-all duration-200',
            value === o.value ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-slate-800',
          )}
        >
          {o.icon && <Icon name={o.icon} className="text-[13px]" />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- QTY STEPPER ----------
export function QtyInput({ value, onChange, min = 0, max, className, error }: { value: number; onChange: (v: number) => void; min?: number; max?: number; className?: string; error?: boolean }) {
  const clamp = (v: number) => Math.max(min, max !== undefined ? Math.min(max, v) : v);
  return (
    <div className={cx('flex h-10 items-center rounded-xl border bg-white', error ? 'border-rose-300' : 'border-slate-200', className)}>
      <button type="button" onClick={() => onChange(clamp(value - 1))} className="grid h-full w-10 place-items-center rounded-l-xl text-slate-500 hover:bg-slate-50 hover:text-slate-800">
        <Icon name="minus-small" className="text-base" />
      </button>
      <input
        inputMode="numeric"
        value={Number.isNaN(value) ? '' : value}
        onChange={(e) => {
          const n = parseInt(e.target.value.replace(/\D/g, ''), 10);
          onChange(Number.isNaN(n) ? 0 : clamp(n));
        }}
        className="h-full w-full min-w-0 flex-1 bg-transparent text-center text-sm font-bold text-slate-900 focus:outline-none"
      />
      <button type="button" onClick={() => onChange(clamp(value + 1))} className="grid h-full w-10 place-items-center rounded-r-xl text-slate-500 hover:bg-slate-50 hover:text-slate-800">
        <Icon name="plus-small" className="text-base" />
      </button>
    </div>
  );
}

// ---------- FILE (metadata only, tidak menyimpan isi file ke LocalStorage) ----------
export interface FileMeta {
  name: string;
  size: number;
  type: string;
}

export function FileField({ value, onChange, accept = 'image/*,.pdf', hint, error }: { value: FileMeta | null; onChange: (v: FileMeta | null) => void; accept?: string; hint?: string; error?: boolean }) {
  const [localErr, setLocalErr] = useState<string | null>(null);
  return (
    <div>
      {value ? (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-3 animate-fade-in">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-emerald-600 shadow-sm">
            <Icon name="file" className="text-[15px]" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-800">{value.name}</p>
            <p className="text-[11px] text-slate-500">{(value.size / 1024).toFixed(0)} KB - metadata disimpan (simulasi)</p>
          </div>
          <button type="button" onClick={() => onChange(null)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-white hover:text-rose-600">
            <Icon name="trash" className="text-sm" />
          </button>
        </div>
      ) : (
        <label
          className={cx(
            'flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-5 text-center transition hover:border-navy-300 hover:bg-navy-50/40',
            error ? 'border-rose-300' : 'border-slate-200',
          )}
        >
          <span className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-slate-500">
            <Icon name="cloud-upload" className="text-[15px]" />
          </span>
          <span className="text-xs font-semibold text-slate-700">Unggah bukti transfer</span>
          <span className="text-[11px] text-slate-400">{hint ?? 'JPG, PNG, atau PDF. Maks. 2 MB'}</span>
          {localErr && <span className="text-[11px] font-semibold text-rose-600">{localErr}</span>}
          <input
            type="file"
            accept={accept}
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (f.size > 2 * 1024 * 1024) {
                e.target.value = '';
                onChange(null);
                setLocalErr('Ukuran file maksimal 2 MB.');
                return;
              }
              setLocalErr(null);
              onChange({ name: f.name, size: f.size, type: f.type || 'application/octet-stream' });
            }}
          />
        </label>
      )}
    </div>
  );
}



// ---------- SWITCH ----------
export function Switch({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; description?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label ?? 'Aktifkan opsi'}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx('flex w-full items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-left transition-colors hover:border-slate-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-navy-100 disabled:cursor-not-allowed disabled:opacity-60')}
    >
      <span className="min-w-0">
        {label && <span className="block text-sm font-semibold text-slate-800">{label}</span>}
        {description && <span className="block text-xs text-slate-500">{description}</span>}
      </span>
      <span aria-hidden="true" className={cx('relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200', checked ? 'bg-emerald-500' : 'bg-slate-300')}>
        <span className={cx('absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200', checked && 'translate-x-5')} />
      </span>
    </button>
  );
}

export function formatDateLabel(s: string) {
  return s ? fmtDate(s) : '';
}
