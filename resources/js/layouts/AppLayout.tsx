import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, Outlet as RouteOutlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useData } from '../hooks/useData';
import { KEYS, getData } from '../lib/storage';
import { Avatar, Badge, Dropdown, Icon, Popover, Tooltip, cx, useConfirm, useToast } from '../components/ui';
import { ROLE_LABEL, relative, fmtDateTime } from '../lib/utils';
import { canRole, getSettings, markAllNotificationsRead, markNotificationRead, notificationsFor, type Perm } from '../services/core';
import { addTrackingPoint, getActiveSession } from '../services/field';
import type { AppNotification, User, WorkSession, Role } from '../types';

interface NavItem {
  label: string;
  to: string;
  icon: string;
  perm: Perm;
  only?: Role[];
  except?: Role[];
}
interface NavSection {
  title: string;
  items: NavItem[];
}

const NAV: NavSection[] = [
  { title: 'Utama', items: [{ label: 'Dashboard', to: '/', icon: 'home', perm: 'dashboard' }] },
  {
    title: 'Lapangan',
    items: [
      { label: 'Aktivitas Kerja', to: '/aktivitas', icon: 'route', perm: 'aktivitas', only: ['salesman'] },
      { label: 'Daftar Outlet', to: '/outlet', icon: 'shop', perm: 'outlet.daftar', only: ['salesman'] },
      { label: 'Kunjungan Outlet', to: '/kunjungan', icon: 'marker', perm: 'kunjungan.catat', only: ['salesman'] },
      { label: 'Target Penjualan', to: '/target', icon: 'bullseye', perm: 'target.lihat', only: ['salesman'] },
      { label: 'Daily Closing', to: '/closing', icon: 'badge-check', perm: 'closing', only: ['salesman'] },
    ],
  },
  {
    title: 'Master Data',
    items: [
      { label: 'Produk', to: '/master/produk', icon: 'box', perm: 'produk.lihat' },
      { label: 'Salesman', to: '/master/salesman', icon: 'user', perm: 'salesman.lihat' },
      { label: 'Outlet', to: '/outlet', icon: 'shop', perm: 'outlet.lihat' },
      { label: 'Wilayah', to: '/master/wilayah', icon: 'map-marker', perm: 'wilayah.kelola' },
      { label: 'Pengguna', to: '/master/pengguna', icon: 'users', perm: 'pengguna.kelola' },
    ],
  },
  {
    title: 'Inventory',
    items: [
      { label: 'Stok Gudang', to: '/inventory/stok-gudang', icon: 'boxes', perm: 'gudang.lihat' },
      { label: 'Penerimaan Produksi', to: '/inventory/penerimaan', icon: 'box-check', perm: 'produksi.terima' },
      { label: 'Barang Bawaan Sales', to: '/inventory/permintaan', icon: 'clipboard-list', perm: 'permintaan.proses' },
      { label: 'Barang Bawaan Sales', to: '/inventory/permintaan', icon: 'clipboard-list', perm: 'permintaan.catat', only: ['admin', 'finance'] },
      { label: 'Pengeluaran Stok', to: '/inventory/pengeluaran', icon: 'truck-side', perm: 'pengeluaran.lihat' },
      { label: 'Pengembalian Stok', to: '/inventory/pengembalian', icon: 'undo', perm: 'pengembalian.verifikasi' },
      { label: 'Stock Movement', to: '/inventory/movement', icon: 'exchange', perm: 'movement.lihat' },
      { label: 'Stok Dibawa', to: '/inventory/stok-saya', icon: 'cube', perm: 'stok.saya', only: ['salesman'] },
    ],
  },
  {
    title: 'Penjualan',
    items: [
      { label: 'Transaksi Penjualan', to: '/penjualan', icon: 'receipt', perm: 'penjualan.lihat' },
      { label: 'Penjualan', to: '/penjualan', icon: 'receipt', perm: 'penjualan.catat', only: ['salesman'] },
      { label: 'Pembayaran', to: '/pembayaran', icon: 'wallet', perm: 'pembayaran.lihat' },
      { label: 'Piutang', to: '/piutang', icon: 'file-invoice', perm: 'piutang.lihat' },
      { label: 'Piutang & Penagihan', to: '/piutang', icon: 'hand-holding-usd', perm: 'penagihan', only: ['salesman'] },
    ],
  },
  {
    title: 'Keuangan',
    items: [
      { label: 'Setoran Salesman', to: '/setoran', icon: 'money-bill-wave', perm: 'setoran.lihat', except: ['finance'] },
      { label: 'Daily Closing Sales', to: '/finance-closing', icon: 'badge-check', perm: 'closing.finance' },
      { label: 'Rekonsiliasi', to: '/rekonsiliasi', icon: 'list-check', perm: 'rekonsiliasi' },
    ],
  },
  {
    title: 'Monitoring',
    items: [
      { label: 'GPS Tracking', to: '/gps', icon: 'location-pin', perm: 'gps.lihat' },
      { label: 'Kunjungan Outlet', to: '/kunjungan', icon: 'marker', perm: 'kunjungan.lihat' },
      { label: 'Target Penjualan', to: '/target', icon: 'bullseye', perm: 'target.kelola' },
    ],
  },
  { title: 'Laporan', items: [{ label: 'Reports', to: '/laporan', icon: 'chart-histogram', perm: 'laporan' }] },
  {
    title: 'Sistem',
    items: [
      { label: 'Audit Log', to: '/audit', icon: 'shield-check', perm: 'audit' },
      { label: 'Pengaturan', to: '/pengaturan', icon: 'settings', perm: 'pengaturan' },
      { label: 'Notifikasi', to: '/notifikasi', icon: 'bell', perm: 'notifikasi', except: ['salesman'] },
    ],
  },
];

const CRUMBS: Record<string, string> = {
  master: 'Master Data',
  produk: 'Produk',
  salesman: 'Salesman',
  wilayah: 'Wilayah',
  pengguna: 'Pengguna',
  outlet: 'Outlet',
  baru: 'Tambah',
  edit: 'Edit',
  inventory: 'Inventory',
  'stok-gudang': 'Stok Gudang',
  penerimaan: 'Penerimaan Produksi',
  permintaan: 'Permintaan Stok',
  pengeluaran: 'Pengeluaran Stok',
  pengembalian: 'Pengembalian Stok',
  movement: 'Stock Movement',
  'stok-saya': 'Stok Dibawa',
  penjualan: 'Penjualan',
  pembayaran: 'Pembayaran',
  piutang: 'Piutang',
  setoran: 'Setoran',
  rekonsiliasi: 'Rekonsiliasi',
  closing: 'Daily Closing',
  aktivitas: 'Aktivitas Kerja',
  kunjungan: 'Kunjungan Outlet',
  gps: 'GPS Tracking',
  target: 'Target Penjualan',
  laporan: 'Reports',
  audit: 'Audit Log',
  pengaturan: 'Pengaturan',
  notifikasi: 'Notifikasi',
};

function isVisible(item: NavItem, user: User | null): boolean {
  if (!user) return false;
  if (item.except?.includes(user.role)) return false;
  if (item.only) return item.only.includes(user.role);
  return canRole(user.role, item.perm);
}

function visibleSections(user: User | null) {
  return NAV
    .filter((section) => user?.role !== 'supervisor' || !['Inventory', 'Keuangan'].includes(section.title))
    .map((section) => ({ ...section, items: section.items.filter((item) => isVisible(item, user)) }))
    .filter((section) => section.items.length > 0);
}

// Pelacak GPS: berjalan selama aktivitas aktif (selama aplikasi terbuka di browser).
function GpsTracker({ salesmanId }: { salesmanId: string | null }) {
  const sessions = useData<WorkSession>(KEYS.workSessions);
  const active = salesmanId ? sessions.find((s) => s.salesmanId === salesmanId && s.status === 'Aktif') : undefined;
  const activeId = active?.id;
  const interval = getSettings().gpsIntervalSec;
  useEffect(() => {
    if (!activeId) return;
    const t = setInterval(() => {
      void addTrackingPoint(activeId);
    }, Math.max(10, interval) * 1000);
    return () => clearInterval(t);
  }, [activeId, interval]);
  return null;
}

function NavEntry({ item, active, collapsed, onNavigate }: { item: NavItem; active: boolean; collapsed: boolean; onNavigate?: () => void }) {
  const link = (
    <Link
      to={item.to}
      onClick={onNavigate}
      className={cx(
        'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all duration-200',
        active ? 'bg-navy-100 font-semibold text-navy-900' : 'text-navy-700 hover:bg-navy-50 hover:text-navy-900',
        collapsed && 'justify-center px-0',
      )}
    >
      {active && <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-navy-600" />}
      <Icon name={item.icon} className="text-[15px]" />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </Link>
  );
  return collapsed ? <Tooltip content={item.label}>{link}</Tooltip> : link;
}

function Sidebar({ collapsed, activeTo, sections, onToggle }: { collapsed: boolean; activeTo: string | null; sections: ReturnType<typeof visibleSections>; onToggle: () => void }) {
  return (
    <aside className={cx('sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-slate-200 bg-white text-navy-700 transition-[width] duration-300 md:flex', collapsed ? 'w-[76px]' : 'w-64')}>
      <div className={cx('flex h-16 items-center gap-3 border-b border-slate-200 px-4', collapsed && 'justify-center px-0')}>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-navy-900 text-lg font-extrabold text-white shadow-sm">P</span>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold tracking-tight text-navy-900">Pulung Sejagat</p>
            <p className="truncate text-[10px] font-medium uppercase tracking-widest text-slate-500">Sales & Inventory</p>
          </div>
        )}
      </div>
      <nav className="thin-scroll flex-1 space-y-5 overflow-y-auto px-3 py-5">
        {sections.map((s) => (
          <div key={s.title}>
            {!collapsed && <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-navy-500">{s.title}</p>}
            <div className="space-y-0.5">
              {s.items.map((it) => (
                <NavEntry key={it.label + it.to} item={it} active={activeTo === it.to} collapsed={collapsed} />
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-slate-200 p-3">
        <button
          onClick={onToggle}
          className={cx('flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-navy-600 transition hover:bg-navy-50 hover:text-navy-900', collapsed && 'justify-center px-0')}
        >
          <Icon name={collapsed ? 'angle-double-right' : 'sidebar'} className="text-[14px]" />
          {!collapsed && 'Ciutkan menu'}
        </button>
      </div>
    </aside>
  );
}

function NotificationBell({ user }: { user: User | null }) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const navigate = useNavigate();
  const raw = useData<AppNotification>(KEYS.notifications);
  const list = useMemo(() => notificationsFor(user), [user, raw]);
  const unread = list.filter((n) => user && !n.readBy.includes(user.id));
  return (
    <>
      <button ref={setAnchor} onClick={() => setOpen((o) => !o)} className="relative grid h-10 w-10 place-items-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800" aria-label="Notifikasi">
        <Icon name="bell" className="text-[17px]" />
        {unread.length > 0 && (
          <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white ring-2 ring-white">
            {unread.length > 9 ? '9+' : unread.length}
          </span>
        )}
      </button>
      <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} width={360} align="end">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <p className="text-sm font-bold text-slate-900">Notifikasi</p>
          <button
            onClick={() => {
              markAllNotificationsRead(user);
            }}
            className="text-xs font-semibold text-navy-700 hover:underline"
          >
            Tandai semua dibaca
          </button>
        </div>
        <ul className="thin-scroll max-h-80 divide-y divide-slate-100 overflow-y-auto">
          {list.slice(0, 7).map((n) => {
            const unreadItem = user && !n.readBy.includes(user.id);
            return (
              <li key={n.id}>
                <button
                  onClick={() => {
                    markNotificationRead(n.id);
                    setOpen(false);
                    if (n.link) navigate(n.link);
                  }}
                  className={cx('flex w-full gap-3 px-4 py-3 text-left transition hover:bg-slate-50', unreadItem && 'bg-navy-50/40')}
                >
                  <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', unreadItem ? 'bg-navy-600' : 'bg-transparent')} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-bold text-slate-800">{n.title}</span>
                    <span className="mt-0.5 line-clamp-2 block text-[11px] leading-relaxed text-slate-500">{n.message}</span>
                    <span className="mt-1 block text-[10px] font-medium text-slate-400">{relative(n.createdAt)}</span>
                  </span>
                </button>
              </li>
            );
          })}
          {list.length === 0 && <li className="px-4 py-8 text-center text-xs text-slate-400">Belum ada notifikasi</li>}
        </ul>
        <button
          onClick={() => {
            setOpen(false);
            navigate('/notifikasi');
          }}
          className="w-full border-t border-slate-100 py-2.5 text-xs font-semibold text-navy-700 transition hover:bg-slate-50"
        >
          Lihat seluruh notifikasi
        </button>
      </Popover>
    </>
  );
}

export default function AppLayout() {
  const { user, salesmanId, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('ui_sidebar_collapsed') === '1');
  const [drawer, setDrawer] = useState(false);
  const sessions = useData<WorkSession>(KEYS.workSessions);

  useEffect(() => {
    localStorage.setItem('ui_sidebar_collapsed', collapsed ? '1' : '0');
  }, [collapsed]);
  useEffect(() => setDrawer(false), [location.pathname]);

  const sections = useMemo(() => visibleSections(user), [user]);
  const flat = useMemo(() => sections.flatMap((s) => s.items), [sections]);
  const activeTo = useMemo(() => {
    const matches = flat.filter((i) => location.pathname === i.to || (i.to !== '/' && location.pathname.startsWith(i.to + '/')));
    matches.sort((a, b) => b.to.length - a.to.length);
    return matches[0]?.to ?? null;
  }, [flat, location.pathname]);

  const crumbs = useMemo(() => {
    const parts = location.pathname.split('/').filter(Boolean);
    const out: { label: string; to: string }[] = [{ label: 'Beranda', to: '/' }];
    let acc = '';
    parts.forEach((p) => {
      acc += '/' + p;
      const label = CRUMBS[p] ?? (p.length > 10 ? 'Detail' : p);
      out.push({ label, to: acc });
    });
    return out;
  }, [location.pathname]);

  const pageTitle = crumbs[crumbs.length - 1]?.label ?? 'Beranda';
  const activeSession = salesmanId ? getActiveSession(salesmanId) : null;
  void sessions;
  const bottomNav = user?.role === 'salesman';

  const onLogout = async () => {
    const ok = await confirm({
      title: 'Keluar dari aplikasi?',
      message: 'Sesi Anda akan diakhiri. Data yang sudah tersimpan di perangkat ini tetap aman.',
      confirmText: 'Keluar',
      tone: 'danger',
      icon: 'sign-out-alt',
    });
    if (!ok) return;
    logout();
    toast.info('Anda telah keluar');
    navigate('/login', { replace: true });
  };

  const profileItems = [
    { label: `${user?.name ?? ''}`, icon: 'user', disabled: true },
    { label: `Role: ${ROLE_LABEL[user?.role ?? ''] ?? '-'}`, icon: 'shield-check', disabled: true },
    { divider: true, label: '' },
    { label: 'Pengaturan', icon: 'settings', onSelect: () => navigate('/pengaturan'), hidden: user?.role !== 'superadmin' },
    { label: 'Notifikasi', icon: 'bell', onSelect: () => navigate('/notifikasi') },
    { divider: true, label: '' },
    { label: 'Keluar', icon: 'sign-out-alt', danger: true, onSelect: onLogout },
  ];

  return (
    <div className="flex min-h-dvh bg-slate-50">
      <GpsTracker salesmanId={salesmanId} />
      <Sidebar collapsed={collapsed} activeTo={activeTo} sections={sections} onToggle={() => setCollapsed((c) => !c)} />

      {/* Drawer mobile */}
      {drawer && (
        <div className="fixed inset-0 z-[55] md:hidden">
          <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-[2px] animate-fade-in" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-[82%] max-w-xs animate-slide-left flex-col bg-white text-navy-700 shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
              <div className="flex items-center gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-navy-900 text-lg font-extrabold text-white">P</span>
                <p className="text-sm font-extrabold text-navy-900">Pulung Sejagat</p>
              </div>
              <button onClick={() => setDrawer(false)} className="grid h-9 w-9 place-items-center rounded-lg text-navy-500 hover:bg-navy-50" aria-label="Tutup menu">
                <Icon name="cross-small" className="text-lg" />
              </button>
            </div>
            <nav className="thin-scroll flex-1 space-y-5 overflow-y-auto px-3 py-5">
              {sections.map((s) => (
                <div key={s.title}>
                  <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-navy-500">{s.title}</p>
                  <div className="space-y-0.5">
                    {s.items.map((it) => (
                      <NavEntry key={it.label + it.to} item={it} active={activeTo === it.to} collapsed={false} onNavigate={() => setDrawer(false)} />
                    ))}
                  </div>
                </div>
              ))}
            </nav>
            <div className="border-t border-slate-200 p-4">
              <div className="flex items-center gap-3">
                <Avatar name={user?.name ?? '?'} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-navy-900">{user?.name}</p>
                  <p className="truncate text-[11px] text-slate-500">{ROLE_LABEL[user?.role ?? '']}</p>
                </div>
                <button onClick={onLogout} className="grid h-9 w-9 place-items-center rounded-lg text-navy-500 hover:bg-rose-50 hover:text-rose-600" aria-label="Keluar">
                  <Icon name="sign-out-alt" className="text-[15px]" />
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200/70 bg-white/85 px-4 backdrop-blur-md sm:px-6">
          <button onClick={() => setDrawer(true)} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-600 transition hover:bg-slate-100 md:hidden" aria-label="Menu">
            <Icon name="menu-burger" className="text-[17px]" />
          </button>
          <nav className="hidden min-w-0 items-center gap-1.5 text-xs md:flex" aria-label="Breadcrumb">
            {crumbs.map((c, i) => (
              <span key={c.to + i} className="flex min-w-0 items-center gap-1.5">
                {i > 0 && <Icon name="angle-small-right" className="text-[12px] text-slate-300" />}
                {i === crumbs.length - 1 ? (
                  <span className="truncate font-bold text-slate-800">{c.label}</span>
                ) : (
                  <Link to={c.to} className="truncate font-medium text-slate-400 transition hover:text-slate-700">
                    {c.label}
                  </Link>
                )}
              </span>
            ))}
          </nav>
          <p className="min-w-0 flex-1 truncate text-base font-extrabold text-slate-900 md:hidden">{pageTitle}</p>

          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            {bottomNav && (
              <span className={cx('hidden items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-semibold sm:flex', activeSession ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/15' : 'bg-slate-100 text-slate-500')}>
                <span className="relative flex h-2 w-2">
                  {activeSession && <span className="absolute inset-0 animate-ping-slow rounded-full bg-emerald-400" />}
                  <span className={cx('relative h-2 w-2 rounded-full', activeSession ? 'bg-emerald-500' : 'bg-slate-400')} />
                </span>
                GPS {activeSession ? `aktif (${activeSession.source === 'GPS' ? 'perangkat' : 'simulasi'})` : 'nonaktif'}
              </span>
            )}
            <NotificationBell user={user} />
            <Dropdown items={profileItems} width={228}>
              <span className="flex items-center gap-2.5 rounded-xl py-1 pl-1 pr-2 transition hover:bg-slate-100">
                <Avatar name={user?.name ?? '?'} size="md" />
                <span className="hidden min-w-0 text-left lg:block">
                  <span className="block max-w-[140px] truncate text-xs font-bold text-slate-800">{user?.name}</span>
                  <span className="block text-[10px] font-medium text-slate-500">{ROLE_LABEL[user?.role ?? '']}</span>
                </span>
                <Icon name="angle-small-down" className="hidden text-slate-400 sm:block" />
              </span>
            </Dropdown>
          </div>
        </header>

        <main className={cx('mx-auto w-full max-w-[1400px] flex-1 px-4 pt-5 sm:px-6 lg:px-8', bottomNav ? 'pb-28 md:pb-10' : 'pb-10')}>
          <div key={location.pathname} className="animate-slide-up">
            <RouteOutlet />
          </div>
        </main>
      </div>

      {bottomNav && <SalesmanBottomNav activeTo={activeTo} onMenu={() => setDrawer(true)} />}
    </div>
  );
}

function SalesmanBottomNav({ activeTo, onMenu }: { activeTo: string | null; onMenu: () => void }) {
  const items = [
    { label: 'Beranda', to: '/', icon: 'home' },
    { label: 'Aktivitas', to: '/aktivitas', icon: 'route' },
    { label: 'Kunjungan', to: '/kunjungan', icon: 'marker', highlight: true },
    { label: 'Outlet', to: '/outlet', icon: 'shop' },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      <div className="grid grid-cols-5">
        {items.map((it) => {
          const active = activeTo === it.to;
          return (
            <Link key={it.to} to={it.to} aria-current={active ? 'page' : undefined} className={cx('flex min-w-0 flex-col items-center gap-1 py-2.5 text-[10px] font-semibold transition', it.highlight ? '-mt-4 text-navy-800' : active ? 'text-navy-800' : 'text-slate-400')}>
              <span className={cx('grid place-items-center rounded-full transition', it.highlight ? 'h-12 w-12 bg-navy-800 text-white shadow-lg shadow-navy-900/20 ring-4 ring-white' : 'h-8 w-12', !it.highlight && active && 'bg-navy-100')}>
                <Icon name={it.icon} className={it.highlight ? 'text-[20px]' : 'text-[16px]'} />
              </span>
              {it.label}
            </Link>
          );
        })}
        <button onClick={onMenu} className="flex flex-col items-center gap-1 py-2.5 text-[10px] font-semibold text-slate-400">
          <span className="grid h-8 w-12 place-items-center rounded-full">
            <Icon name="menu-burger" className="text-[16px]" />
          </span>
          Menu
        </button>
      </div>
    </nav>
  );
}

export { fmtDateTime, getData, Badge, Popover };
export type { ReactNode };
