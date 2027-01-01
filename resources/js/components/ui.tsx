import { createContext, forwardRef, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { statusTone, type Tone } from '../lib/utils';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

// Alias untuk ikon yang tidak tersedia di paket UIcons Flaticon (dipetakan ke ikon setara).
const ICON_ALIAS: Record<string, string> = { 'location-pin': 'map-marker' };

export function Icon({ name, className = '' }: { name: string; className?: string }) {
  const n = ICON_ALIAS[name] ?? name;
  return <i className={cx('fi', `fi-rr-${n}`, className)} aria-hidden="true" />;
}

// ---------- BUTTON ----------
type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline' | 'inverse' | 'success';
interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: BtnVariant;
  size?: 'sm' | 'md' | 'lg' | 'icon';
  icon?: string;
  iconRight?: string;
  loading?: boolean;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button(
  { variant = 'primary', size = 'md', icon, iconRight, loading, block, className, children, disabled, ...rest },
  ref,
) {
  const variants: Record<BtnVariant, string> = {
    primary: 'bg-navy-800 text-white hover:bg-navy-700 shadow-sm shadow-navy-900/10',
    secondary: 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 hover:border-slate-300 shadow-sm',
    ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
    outline: 'border border-navy-200 text-navy-800 bg-navy-50/60 hover:bg-navy-100',
    inverse: 'border border-white/25 bg-white/10 text-white hover:border-white/40 hover:bg-white/15',
    danger: 'bg-rose-600 text-white hover:bg-rose-700 shadow-sm',
    success: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm',
  };
  const sizes = {
    sm: 'h-8 px-3 text-xs rounded-lg',
    md: 'h-10 px-4 text-sm rounded-xl',
    lg: 'h-12 px-6 text-base rounded-xl',
    icon: 'h-9 w-9 rounded-xl',
  };
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap font-semibold transition-all duration-200 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-navy-100',
        variants[variant],
        sizes[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
      ) : (
        icon && <Icon name={icon} className="text-[0.9em]" />
      )}
      {children}
      {iconRight && !loading && <Icon name={iconRight} className="text-[0.9em]" />}
    </button>
  );
});

// ---------- CARD & LAYOUT ----------
export function Card({ children, className, padding = true }: { children: ReactNode; className?: string; padding?: boolean }) {
  return (
    <div className={cx('rounded-2xl border border-slate-200/70 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] animate-fade-in', padding && 'p-4 sm:p-5', className)}>
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, actions, icon }: { title: string; subtitle?: string; actions?: ReactNode; icon?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {icon && (
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-navy-50 text-navy-700">
            <Icon name={icon} className="text-[15px]" />
          </span>
        )}
        <div className="min-w-0">
          <h3 className="truncate text-sm font-bold text-slate-900">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between animate-slide-up">
      <div className="min-w-0">
        <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">{children}</p>;
}

export function KV({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx('min-w-0', className)}>
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-slate-800 break-words">{children}</dd>
    </div>
  );
}

export function Avatar({ name, tone = 'navy', size = 'md' }: { name: string; tone?: 'navy' | 'slate' | 'emerald'; size?: 'sm' | 'md' | 'lg' }) {
  const tones = { navy: 'bg-navy-100 text-navy-800', slate: 'bg-slate-100 text-slate-700', emerald: 'bg-emerald-100 text-emerald-800' };
  const sizes = { sm: 'h-7 w-7 text-[10px]', md: 'h-9 w-9 text-xs', lg: 'h-14 w-14 text-lg' };
  const ini = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
  return <span className={cx('grid shrink-0 place-items-center rounded-full font-bold', tones[tone], sizes[size])}>{ini || '?'}</span>;
}

// ---------- BADGE ----------
const TONES: Record<Tone, string> = {
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15',
  warning: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  danger: 'bg-rose-50 text-rose-700 ring-rose-600/15',
  info: 'bg-sky-50 text-sky-700 ring-sky-600/15',
  neutral: 'bg-slate-100 text-slate-600 ring-slate-500/15',
  primary: 'bg-navy-100 text-navy-800 ring-navy-600/15',
};
const DOTS: Record<Tone, string> = {
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-rose-500',
  info: 'bg-sky-500',
  neutral: 'bg-slate-400',
  primary: 'bg-navy-600',
};

export function Badge({ tone = 'neutral', children, dot = true, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset', TONES[tone], className)}>
      {dot && <span className={cx('h-1.5 w-1.5 rounded-full', DOTS[tone])} />}
      {children}
    </span>
  );
}

export function StatusBadge({ status, label, className }: { status: string; label?: string; className?: string }) {
  return (
    <Badge tone={statusTone(status)} className={className}>
      {label ?? status}
    </Badge>
  );
}

// ---------- MODAL ----------
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  const widths = { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' };
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px] animate-fade-in" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={cx('relative flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl animate-slide-up sm:max-h-[88vh] sm:rounded-2xl', widths[size])}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" aria-label="Tutup">
            <Icon name="cross-small" className="text-lg" />
          </button>
        </div>
        <div className="thin-scroll flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer && <div className="flex flex-col-reverse gap-2 rounded-b-2xl border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 sm:flex-row sm:justify-end sm:px-6">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// ---------- CONFIRM DIALOG ----------
interface ConfirmOpts {
  title: string;
  message: ReactNode;
  confirmText?: string;
  cancelText?: string;
  tone?: 'danger' | 'primary';
  icon?: string;
}
type ConfirmFn = (o: ConfirmOpts) => Promise<boolean>;
const ConfirmCtx = createContext<ConfirmFn>(() => Promise.resolve(false));
export const useConfirm = () => useContext(ConfirmCtx);

// ---------- TOAST ----------
interface ToastItem {
  id: number;
  tone: Tone;
  title: string;
  message?: string;
}
const ToastCtx = createContext<(t: Omit<ToastItem, 'id'>) => void>(() => {});
export function useToast() {
  const push = useContext(ToastCtx);
  return useMemo(
    () => ({
      success: (title: string, message?: string) => push({ tone: 'success', title, message }),
      error: (title: string, message?: string) => push({ tone: 'danger', title, message }),
      info: (title: string, message?: string) => push({ tone: 'info', title, message }),
      warning: (title: string, message?: string) => push({ tone: 'warning', title, message }),
    }),
    [push],
  );
}

export function UiProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<{ opts: ConfirmOpts; resolve: (v: boolean) => void } | null>(null);
  const idRef = useRef(0);

  const push = useCallback((t: Omit<ToastItem, 'id'>) => {
    const id = ++idRef.current;
    setToasts((prev) => [...prev.slice(-3), { ...t, id }]);
    setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), 3800);
  }, []);

  const confirm = useCallback<ConfirmFn>(
    (opts) => new Promise<boolean>((resolve) => setConfirmState({ opts, resolve })),
    [],
  );

  const close = (v: boolean) => {
    confirmState?.resolve(v);
    setConfirmState(null);
  };

  const toneIcon: Record<Tone, string> = { success: 'check-circle', danger: 'cross-circle', warning: 'triangle-warning', info: 'info', neutral: 'info', primary: 'info' };
  const toneBar: Record<Tone, string> = { success: 'bg-emerald-500', danger: 'bg-rose-500', warning: 'bg-amber-500', info: 'bg-sky-500', neutral: 'bg-slate-400', primary: 'bg-navy-600' };
  const toneText: Record<Tone, string> = { success: 'text-emerald-600', danger: 'text-rose-600', warning: 'text-amber-600', info: 'text-sky-600', neutral: 'text-slate-500', primary: 'text-navy-700' };

  return (
    <ToastCtx.Provider value={push}>
      <ConfirmCtx.Provider value={confirm}>
        {children}
        {createPortal(
          <div className="pointer-events-none fixed inset-x-3 bottom-20 z-[80] flex flex-col items-center gap-2 sm:inset-x-auto sm:bottom-auto sm:right-5 sm:top-5 sm:items-end">
            {toasts.map((t) => (
              <div key={t.id} className="pointer-events-auto flex w-full max-w-sm animate-toast overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg shadow-slate-900/10">
                <span className={cx('w-1 shrink-0', toneBar[t.tone])} />
                <div className="flex min-w-0 flex-1 items-start gap-3 px-4 py-3">
                  <Icon name={toneIcon[t.tone]} className={cx('mt-0.5 text-base', toneText[t.tone])} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900">{t.title}</p>
                    {t.message && <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{t.message}</p>}
                  </div>
                  <button onClick={() => setToasts((p) => p.filter((x) => x.id !== t.id))} className="text-slate-400 hover:text-slate-600">
                    <Icon name="cross-small" />
                  </button>
                </div>
              </div>
            ))}
          </div>,
          document.body,
        )}
        <Modal
          open={!!confirmState}
          onClose={() => close(false)}
          title={confirmState?.opts.title ?? ''}
          size="sm"
          footer={
            <>
              <Button variant="secondary" onClick={() => close(false)}>
                {confirmState?.opts.cancelText ?? 'Batal'}
              </Button>
              <Button variant={confirmState?.opts.tone === 'danger' ? 'danger' : 'primary'} onClick={() => close(true)}>
                {confirmState?.opts.confirmText ?? 'Ya, lanjutkan'}
              </Button>
            </>
          }
        >
          <div className="flex gap-4">
            <span className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-full', confirmState?.opts.tone === 'danger' ? 'bg-rose-50 text-rose-600' : 'bg-navy-50 text-navy-700')}>
              <Icon name={confirmState?.opts.icon ?? (confirmState?.opts.tone === 'danger' ? 'triangle-warning' : 'info')} className="text-lg" />
            </span>
            <div className="text-sm leading-relaxed text-slate-600">{confirmState?.opts.message}</div>
          </div>
        </Modal>
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  );
}

// ---------- POPOVER / DROPDOWN ----------
export function Popover({
  anchor,
  open,
  onClose,
  children,
  width,
  align = 'start',
}: {
  anchor: HTMLElement | null;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  align?: 'start' | 'end';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    if (!open || !anchor) return;
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const w = Math.min(width ?? r.width, window.innerWidth - 16);
      const spaceBelow = window.innerHeight - r.bottom;
      const up = spaceBelow < 280 && r.top > spaceBelow;
      let left = align === 'end' ? r.right - w : r.left;
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
      setPos({
        top: up ? undefined : r.bottom + 6,
        bottom: up ? window.innerHeight - r.top + 6 : undefined,
        left,
        width: w,
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, anchor, width, align]);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor?.contains(t)) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open, anchor, onClose]);

  if (!open || !pos) return null;
  return createPortal(
    <div
      ref={ref}
      style={{ position: 'fixed', top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width, zIndex: 70 }}
      className="animate-pop overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10"
    >
      {children}
    </div>,
    document.body,
  );
}

export interface MenuItem {
  label: string;
  icon?: string;
  onSelect?: () => void;
  danger?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  divider?: boolean;
  staticText?: boolean;
}

export function Dropdown({ items, children, align = 'end', width = 220 }: { items: MenuItem[]; children: ReactNode; align?: 'start' | 'end'; width?: number }) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  const visible = items.filter((i) => !i.hidden);
  return (
    <>
      <span ref={setAnchor} onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }} className="inline-flex cursor-pointer">
        {children}
      </span>
      <Popover anchor={anchor} open={open} onClose={close} width={width} align={align}>
        <div className="p-1.5">
          {visible.length === 0 && <p className="px-3 py-2 text-xs text-slate-400">Tidak ada aksi</p>}
          {visible.map((it, idx) =>
            it.divider ? (
              <div key={`d${idx}`} className="my-1 h-px bg-slate-100" />
            ) : it.staticText ? (
              <div key={it.label + idx} className="flex items-center gap-2.5 px-3 py-2 text-sm font-semibold text-slate-800">
                {it.icon && <Icon name={it.icon} className="text-[14px] text-navy-600" />}
                <span className="min-w-0 truncate">{it.label}</span>
              </div>
            ) : (
              <button
                key={it.label + idx}
                type="button"
                disabled={it.disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  it.onSelect?.();
                }}
                className={cx(
                  'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                  it.danger ? 'text-rose-600 hover:bg-rose-50' : 'text-slate-700 hover:bg-slate-100',
                )}
              >
                {it.icon && <Icon name={it.icon} className="text-[14px] opacity-80" />}
                {it.label}
              </button>
            ),
          )}
        </div>
      </Popover>
    </>
  );
}

// ---------- TABS ----------
export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { key: T; label: string; count?: number; icon?: string }[]; value: T; onChange: (k: T) => void; className?: string }) {
  return (
    <div className={cx('no-scrollbar flex gap-1 overflow-x-auto rounded-xl bg-slate-100/80 p-1', className)}>
      {tabs.map((t) => (
        <button
          key={t.key}
          onClick={() => onChange(t.key)}
          className={cx(
            'flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-all duration-200',
            value === t.key ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-slate-800',
          )}
        >
          {t.icon && <Icon name={t.icon} className="text-[13px]" />}
          {t.label}
          {t.count !== undefined && (
            <span className={cx('rounded-md px-1.5 py-px text-[11px]', value === t.key ? 'bg-navy-100 text-navy-800' : 'bg-slate-200/70 text-slate-600')}>{t.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

// ---------- TOOLTIP ----------
export function Tooltip({ content, children, placement = 'top' }: { content: string; children: ReactNode; placement?: 'top' | 'right' }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!open || placement !== 'right') return;
    const place = () => {
      const rect = anchor.current?.getBoundingClientRect();
      if (rect) setPosition({ top: rect.top + rect.height / 2, left: rect.right + 8 });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, placement]);

  return (
    <span
      ref={anchor}
      className={cx('group/tt relative inline-flex', placement === 'right' && 'w-full')}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {placement === 'top' && <span className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 -translate-x-1/2 translate-y-1 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white opacity-0 shadow-lg transition-all duration-150 group-hover/tt:translate-y-0 group-hover/tt:opacity-100">{content}</span>}
      {placement === 'right' && open && position && createPortal(
        <span role="tooltip" className="pointer-events-none fixed z-[80] -translate-y-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white shadow-lg animate-fade-in" style={position}>
          {content}
        </span>,
        document.body,
      )}
    </span>
  );
}

// ---------- PAGINATION ----------
export function Pagination({ page, pageCount, onChange, total, pageSize }: { page: number; pageCount: number; onChange: (p: number) => void; total: number; pageSize: number }) {
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const pages: number[] = [];
  const start = Math.max(1, Math.min(page - 2, pageCount - 4));
  for (let p = start; p <= Math.min(pageCount, start + 4); p++) pages.push(p);
  return (
    <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
      <p className="text-xs text-slate-500">
        Menampilkan <span className="font-semibold text-slate-700">{from}-{to}</span> dari <span className="font-semibold text-slate-700">{total}</span> data
      </p>
      {pageCount > 1 && (
        <div className="flex items-center gap-1">
          <button disabled={page <= 1} onClick={() => onChange(page - 1)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 disabled:opacity-30">
            <Icon name="angle-small-left" className="text-base" />
          </button>
          {pages.map((p) => (
            <button
              key={p}
              onClick={() => onChange(p)}
              className={cx('h-8 min-w-8 rounded-lg px-2 text-xs font-semibold transition', p === page ? 'bg-navy-800 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100')}
            >
              {p}
            </button>
          ))}
          <button disabled={page >= pageCount} onClick={() => onChange(page + 1)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 disabled:opacity-30">
            <Icon name="angle-small-right" className="text-base" />
          </button>
        </div>
      )}
    </div>
  );
}

// ---------- SKELETON / EMPTY / STATS ----------
export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton rounded-lg', className)} />;
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 rounded-2xl border border-slate-200/70 bg-white p-4">
          <Skeleton className="h-9 w-9 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
          <Skeleton className="hidden h-6 w-20 rounded-full sm:block" />
        </div>
      ))}
    </div>
  );
}

export function StatSkeleton() {
  return (
    <div className="rounded-2xl border border-slate-200/70 bg-white p-5">
      <Skeleton className="mb-4 h-9 w-9 rounded-xl" />
      <Skeleton className="mb-2 h-3 w-2/3" />
      <Skeleton className="h-6 w-1/2" />
    </div>
  );
}

export function EmptyState({ icon = 'inbox', title, description, action }: { icon?: string; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-12 text-center animate-fade-in">
      <span className="relative mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-slate-100 text-slate-400">
        <Icon name={icon} className="text-2xl" />
      </span>
      <p className="text-sm font-bold text-slate-800">{title}</p>
      {description && <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  icon,
  tone = 'primary',
  hint,
  onClick,
}: {
  label: string;
  value: ReactNode;
  icon: string;
  tone?: 'primary' | 'success' | 'warning' | 'danger' | 'info';
  hint?: ReactNode;
  onClick?: () => void;
}) {
  const tones = {
    primary: 'bg-navy-50 text-navy-700',
    success: 'bg-emerald-50 text-emerald-600',
    warning: 'bg-amber-50 text-amber-600',
    danger: 'bg-rose-50 text-rose-600',
    info: 'bg-sky-50 text-sky-600',
  };
  return (
    <div
      onClick={onClick}
      className={cx(
        'rounded-2xl border border-slate-200/70 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-200 animate-slide-up sm:p-5',
        onClick && 'cursor-pointer hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className={cx('grid h-9 w-9 place-items-center rounded-xl', tones[tone])}>
          <Icon name={icon} className="text-[15px]" />
        </span>
      </div>
      <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 truncate text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">{value}</p>
      {hint && <p className="mt-1 truncate text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function ProgressBar({ value, max = 100, tone = 'primary', height = 8, className }: { value: number; max?: number; tone?: 'primary' | 'success' | 'warning' | 'danger'; height?: number; className?: string }) {
  const pctVal = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const colors = { primary: 'bg-navy-700', success: 'bg-emerald-500', warning: 'bg-amber-500', danger: 'bg-rose-500' };
  return (
    <div className={cx('w-full overflow-hidden rounded-full bg-slate-100', className)} style={{ height }}>
      <div className={cx('h-full rounded-full transition-all duration-700 ease-out', colors[tone])} style={{ width: `${pctVal}%` }} />
    </div>
  );
}

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-center gap-2 overflow-x-auto no-scrollbar">
      {steps.map((s, i) => (
        <li key={s} className="flex shrink-0 items-center gap-2">
          <span className={cx('grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold transition', i <= current ? 'bg-navy-800 text-white' : 'bg-slate-200 text-slate-500')}>{i + 1}</span>
          <span className={cx('text-xs font-semibold', i === current ? 'text-slate-900' : 'text-slate-400')}>{s}</span>
          {i < steps.length - 1 && <span className="mx-1 h-px w-6 bg-slate-200" />}
        </li>
      ))}
    </ol>
  );
}
