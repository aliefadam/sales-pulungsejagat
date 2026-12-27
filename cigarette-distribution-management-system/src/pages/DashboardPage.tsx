import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useData } from '../hooks/useData';
import { KEYS } from '../lib/storage';
import { Avatar, Badge, Button, Card, CardHeader, Icon, PageHeader, ProgressBar, StatCard, StatusBadge, cx, SectionLabel } from '../components/ui';
import { HorizontalBars, LeafletMap, BarChart, type MapMarker } from '../components/charts';
import { angka, fmtDate, fmtDateLong, fmtDateTime, pct, rupiah, rupiahShort, todayStr, addDays, relative, WEEKDAYS, ROLE_LABEL, parseDate } from '../lib/utils';
import { getSettings } from '../services/core';
import { getActiveSession, salesSlopOn, slopOfSales, targetFor } from '../services/field';
import { getSalesmanQty, getSalesmanTotalQty, getWarehouseQty, productById } from '../services/inventory';
import type { AuditLog, Deposit, Outlet, Payment, Product, Receivable, Sale, Salesman, StockRequest, StockReturn, ProductionReceipt, Visit, WorkSession, TrackPoint, SalesmanStock, StockBalance } from '../types';

export default function DashboardPage() {
  const { user, salesmanId } = useAuth();
  if (!user) return null;
  if (user.role === 'salesman') return <SalesmanDashboard salesmanId={salesmanId} name={user.name} />;
  if (user.role === 'warehouse') return <WarehouseDashboard name={user.name} />;
  if (user.role === 'finance') return <FinanceDashboard name={user.name} />;
  if (user.role === 'supervisor') return <SupervisorDashboard name={user.name} />;
  return <AdminDashboard name={user.name} role={user.role} />;
}

function Hello({ name, role }: { name: string; role: string }) {
  return <PageHeader title={`Selamat datang, ${name.split(' ')[0]}`} subtitle={`${ROLE_LABEL[role] ?? role} - ${fmtDateLong(todayStr())}`} />;
}

function ActivityList({ logs }: { logs: AuditLog[] }) {
  if (!logs.length) return <p className="py-6 text-center text-xs text-slate-400">Belum ada aktivitas</p>;
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
      {logs.map((l) => (
        <li key={l.id} className="relative">
          <span className="absolute -left-[26px] top-1 grid h-3 w-3 place-items-center rounded-full bg-white ring-2 ring-navy-200">
            <span className="h-1.5 w-1.5 rounded-full bg-navy-700" />
          </span>
          <p className="text-xs font-semibold text-slate-800">{l.description}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {l.userName} - {l.module} - {relative(l.createdAt)}
          </p>
        </li>
      ))}
    </ol>
  );
}

function useCore() {
  const sales = useData<Sale>(KEYS.sales);
  const payments = useData<Payment>(KEYS.payments);
  const receivables = useData<Receivable>(KEYS.receivables);
  const deposits = useData<Deposit>(KEYS.deposits);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const outlets = useData<Outlet>(KEYS.outlets);
  const visits = useData<Visit>(KEYS.visits);
  const products = useData<Product>(KEYS.products);
  const sessions = useData<WorkSession>(KEYS.workSessions);
  const gps = useData<TrackPoint>(KEYS.gpsTracking);
  const whStock = useData<StockBalance>(KEYS.warehouseStock);
  const requests = useData<StockRequest>(KEYS.stockRequests);
  const returns = useData<StockReturn>(KEYS.stockReturns);
  const receipts = useData<ProductionReceipt>(KEYS.productionReceipts);
  const audit = useData<AuditLog>(KEYS.auditLogs);
  const smStock = useData<SalesmanStock>(KEYS.salesmanStock);
  return { sales, payments, receivables, deposits, salesmen, outlets, visits, products, sessions, gps, whStock, requests, returns, receipts, audit, smStock };
}

// ---------- ADMIN / SUPER ADMIN ----------
function AdminDashboard({ name, role }: { name: string; role: string }) {
  const navigate = useNavigate();
  const d = useCore();
  const today = todayStr();
  const todaySales = d.sales.filter((s) => s.date === today && s.status !== 'Dibatalkan');
  const totalRp = todaySales.reduce((s, x) => s + x.total, 0);
  const slopInfo = slopOfSales(todaySales);
  const activeSalesmen = d.salesmen.filter((s) => s.active).length;
  const activeSessions = d.sessions.filter((s) => s.status === 'Aktif').length;
  const outletsActive = d.outlets.filter((o) => o.status === 'Aktif').length;
  const outletsArchived = d.outlets.length - outletsActive;
  const whTotal = d.whStock.reduce((s, r) => s + r.qtyPack, 0);
  const whBatang = d.whStock.reduce((s, r) => s + r.qtyPack * (d.products.find((p) => p.id === r.productId)?.basePerPack ?? 20), 0);
  const piutang = d.receivables.filter((r) => r.status !== 'Dibatalkan').reduce((s, r) => s + r.remaining, 0);
  const depToday = d.deposits.filter((x) => x.date === today && x.status !== 'Rejected').reduce((s, x) => s + x.amount, 0);
  const pending = d.deposits.filter((x) => ['Submitted', 'Under Review'].includes(x.status)).length;

  const trend = useMemo(() => {
    return Array.from({ length: 7 }).map((_, i) => {
      const date = addDays(today, i - 6);
      const v = d.sales.filter((s) => s.date === date && s.status !== 'Dibatalkan').reduce((s, x) => s + x.total, 0);
      return { label: WEEKDAYS[(parseDate(date).getDay() + 6) % 7], value: v };
    });
  }, [d.sales, today]);

  return (
    <>
      <Hello name={name} role={role} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Penjualan Hari Ini" value={rupiah(totalRp)} icon="receipt" tone="primary" hint={`${todaySales.length} transaksi`} onClick={() => navigate('/penjualan')} />
        <StatCard label="Produk Terjual" value={`${angka(slopInfo.slop, 1)} slop`} icon="box" tone="info" hint={`${angka(slopInfo.packs)} pack`} />
        <StatCard label="Salesman Aktif" value={`${activeSalesmen} orang`} icon="users" tone="success" hint={`${activeSessions} sedang beraktivitas`} onClick={() => navigate('/gps')} />
        <StatCard label="Outlet" value={`${outletsActive} aktif`} icon="shop" tone="primary" hint={`${outletsArchived} diarsipkan`} onClick={() => navigate('/outlet')} />
        <StatCard label="Total Stok Gudang" value={`${angka(whTotal)} pack`} icon="boxes" tone="info" hint={`${angka(whBatang)} batang`} onClick={() => navigate('/inventory/stok-gudang')} />
        <StatCard label="Total Piutang" value={rupiahShort(piutang)} icon="file-invoice" tone="warning" hint={rupiah(piutang)} onClick={() => navigate('/piutang')} />
        <StatCard label="Total Setoran Hari Ini" value={rupiahShort(depToday)} icon="money-bill-wave" tone="success" hint={rupiah(depToday)} onClick={() => navigate('/setoran')} />
        <StatCard label="Menunggu Verifikasi" value={`${pending} setoran`} icon="clipboard-list" tone={pending ? 'warning' : 'success'} hint="Butuh tindak lanjut Finance" onClick={() => navigate('/setoran')} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader icon="chart-histogram" title="Grafik penjualan 7 hari terakhir" subtitle="Total nilai transaksi valid per hari" />
          <BarChart data={trend} height={230} format={(v) => rupiahShort(v)} highlightLast />
        </Card>
        <Card>
          <CardHeader icon="time-past" title="Aktivitas terbaru" subtitle="Jejak audit sistem" actions={<Link to="/audit" className="text-xs font-semibold text-navy-700 hover:underline">Lihat semua</Link>} />
          <ActivityList logs={d.audit.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6)} />
        </Card>
      </div>
    </>
  );
}

// ---------- WAREHOUSE ----------
function WarehouseDashboard({ name }: { name: string }) {
  const navigate = useNavigate();
  const d = useCore();
  const today = todayStr();
  const threshold = getSettings().lowStockThreshold;
  const whTotal = d.whStock.reduce((s, r) => s + r.qtyPack, 0);
  const receiptToday = d.receipts.filter((r) => r.date === today && r.status === 'Diterima');
  const pendingReq = d.requests.filter((r) => ['Submitted', 'Processing', 'Ready'].includes(r.status));
  const issuedToday = d.requests.filter((r) => r.status === 'Issued' && (r.issuedAt ?? '').slice(0, 10) === today);
  const issuedPack = issuedToday.reduce((s, r) => s + r.items.reduce((x, i) => x + (i.issuedPack ?? 0), 0), 0);
  const returnToday = d.returns.filter((r) => r.status === 'Confirmed' && (r.confirmedAt ?? '').slice(0, 10) === today);
  const returnPack = returnToday.reduce((s, r) => s + r.items.reduce((x, i) => x + (i.receivedPack ?? 0), 0), 0);
  const low = d.products.filter((p) => getWarehouseQty(p.id) < threshold);
  const stockList = d.products
    .map((p) => ({ label: `${p.brand} ${p.variant}`, value: getWarehouseQty(p.id), sub: p.sku }))
    .sort((a, b) => b.value - a.value);

  return (
    <>
      <Hello name={name} role="warehouse" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard label="Total Stok Gudang" value={`${angka(whTotal)} pack`} icon="boxes" tone="primary" hint={`${angka(whTotal * 20)} batang`} onClick={() => navigate('/inventory/stok-gudang')} />
        <StatCard label="Penerimaan Produksi Hari Ini" value={`${angka(receiptToday.reduce((s, r) => s + (r.receivedPack ?? 0), 0))} pack`} icon="box-check" tone="success" hint={`${receiptToday.length} penerimaan dikonfirmasi`} onClick={() => navigate('/inventory/penerimaan')} />
        <StatCard label="Permintaan Stok Aktif" value={`${pendingReq.length} permintaan`} icon="clipboard-list" tone={pendingReq.length ? 'warning' : 'success'} hint="Submitted, Processing, Ready" onClick={() => navigate('/inventory/permintaan')} />
        <StatCard label="Pengeluaran Stok Hari Ini" value={`${angka(issuedPack)} pack`} icon="truck-side" tone="info" hint={`${issuedToday.length} pengambilan berhasil`} onClick={() => navigate('/inventory/pengeluaran')} />
        <StatCard label="Pengembalian Stok Hari Ini" value={`${angka(returnPack)} pack`} icon="undo" tone="info" hint={`${returnToday.length} pengembalian dikonfirmasi`} onClick={() => navigate('/inventory/pengembalian')} />
        <StatCard label="Produk Stok Rendah" value={`${low.length} produk`} icon="triangle-warning" tone={low.length ? 'danger' : 'success'} hint={`Ambang batas ${threshold} pack`} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" padding={false}>
          <div className="p-5 pb-0">
            <CardHeader icon="clipboard-list" title="Antrian permintaan stok" subtitle="Permintaan salesman yang perlu diproses" actions={<Button size="sm" variant="secondary" onClick={() => navigate('/inventory/permintaan')}>Buka antrian</Button>} />
          </div>
          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {pendingReq.slice(0, 6).map((r) => {
              const sm = d.salesmen.find((s) => s.id === r.salesmanId);
              return (
                <div key={r.id} className="flex items-center gap-3 px-5 py-3.5">
                  <Avatar name={sm?.name ?? '?'} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-800">
                      {r.no} - {sm?.name}
                    </p>
                    <p className="truncate text-xs text-slate-500">{r.items.length} produk - diajukan {relative(r.submittedAt)}</p>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
              );
            })}
            {pendingReq.length === 0 && <p className="px-5 py-10 text-center text-xs text-slate-400">Tidak ada permintaan yang menunggu</p>}
          </div>
        </Card>
        <Card>
          <CardHeader icon="boxes" title="Stok per produk" subtitle="Dalam pack" />
          <div className="space-y-3.5">
            {stockList.slice(0, 8).map((s) => (
              <div key={s.sub}>
                <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-semibold text-slate-700">{s.label}</span>
                  <span className={cx('shrink-0 font-bold', s.value < threshold ? 'text-rose-600' : 'text-slate-900')}>{angka(s.value)}</span>
                </div>
                <ProgressBar value={s.value} max={Math.max(...stockList.map((x) => x.value), 1)} tone={s.value < threshold ? 'danger' : 'primary'} height={6} />
              </div>
            ))}
          </div>
          {low.length > 0 && (
            <div className="mt-5 rounded-xl border border-rose-100 bg-rose-50/60 p-3">
              <p className="text-xs font-bold text-rose-700">Stok rendah</p>
              <p className="mt-1 text-[11px] leading-relaxed text-rose-700/80">{low.map((p) => `${p.brand} ${p.variant}`).join(', ')}</p>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

// ---------- FINANCE ----------
function FinanceDashboard({ name }: { name: string }) {
  const navigate = useNavigate();
  const d = useCore();
  const today = todayStr();
  const collectedToday = d.payments.filter((p) => p.date === today).reduce((s, p) => s + p.amount, 0);
  const depToday = d.deposits.filter((x) => x.date === today && x.status !== 'Rejected').reduce((s, x) => s + x.amount, 0);
  const pending = d.deposits.filter((x) => ['Submitted', 'Under Review'].includes(x.status));
  const approved = d.deposits.filter((x) => x.status === 'Approved');
  const rejected = d.deposits.filter((x) => x.status === 'Rejected');
  const diffs = d.deposits.filter((x) => x.status === 'Approved' && x.diff !== 0);
  const selisih = diffs.reduce((s, x) => s + x.diff, 0);
  const piutang = d.receivables.filter((r) => r.status !== 'Dibatalkan').reduce((s, r) => s + r.remaining, 0);
  const trend = Array.from({ length: 7 }).map((_, i) => {
    const date = addDays(today, i - 6);
    return { label: WEEKDAYS[(parseDate(date).getDay() + 6) % 7], value: d.deposits.filter((x) => x.date === date && x.status === 'Approved').reduce((s, x) => s + x.amount, 0) };
  });

  return (
    <>
      <Hello name={name} role="finance" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Uang Diterima Salesman Hari Ini" value={rupiahShort(collectedToday)} icon="wallet" tone="primary" hint={rupiah(collectedToday)} onClick={() => navigate('/pembayaran')} />
        <StatCard label="Total Setoran Hari Ini" value={rupiahShort(depToday)} icon="money-bill-wave" tone="info" hint={rupiah(depToday)} onClick={() => navigate('/setoran')} />
        <StatCard label="Setoran Menunggu Verifikasi" value={`${pending.length} setoran`} icon="clipboard-list" tone={pending.length ? 'warning' : 'success'} hint="Submitted & Under Review" onClick={() => navigate('/setoran')} />
        <StatCard label="Selisih Setoran" value={rupiah(selisih)} icon="triangle-warning" tone={diffs.length ? 'danger' : 'success'} hint={`${diffs.length} setoran dengan selisih`} onClick={() => navigate('/rekonsiliasi')} />
        <StatCard label="Setoran Disetujui" value={`${approved.length}`} icon="check-circle" tone="success" hint="Periode data demo" />
        <StatCard label="Setoran Ditolak" value={`${rejected.length}`} icon="cross-circle" tone="danger" hint="Perlu diajukan ulang" />
        <StatCard label="Total Piutang Outlet" value={rupiahShort(piutang)} icon="file-invoice" tone="warning" hint={rupiah(piutang)} onClick={() => navigate('/piutang')} />
        <StatCard label="Rekonsiliasi" value="Harian" icon="list-check" tone="primary" hint="Cek selisih per salesman" onClick={() => navigate('/rekonsiliasi')} />
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader icon="chart-histogram" title="Setoran disetujui 7 hari terakhir" />
          <BarChart data={trend} height={220} format={(v) => rupiahShort(v)} tone="bg-emerald-600" highlightLast />
        </Card>
        <Card>
          <CardHeader icon="clipboard-list" title="Setoran terbaru" actions={<Link to="/setoran" className="text-xs font-semibold text-navy-700 hover:underline">Buka</Link>} />
          <div className="space-y-3">
            {d.deposits
              .slice()
              .sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''))
              .slice(0, 5)
              .map((x) => {
                const sm = d.salesmen.find((s) => s.id === x.salesmanId);
                return (
                  <div key={x.id} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3">
                    <Avatar name={sm?.name ?? '?'} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-800">{sm?.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {fmtDate(x.date)} - {rupiah(x.amount)}
                      </p>
                    </div>
                    <StatusBadge status={x.status} />
                  </div>
                );
              })}
          </div>
        </Card>
      </div>
    </>
  );
}

// ---------- SUPERVISOR ----------
function SupervisorDashboard({ name }: { name: string }) {
  const navigate = useNavigate();
  const d = useCore();
  const today = todayStr();
  const activeSessions = d.sessions.filter((s) => s.status === 'Aktif');
  const todaySales = d.sales.filter((s) => s.date === today && s.status !== 'Dibatalkan');
  const slopAll = slopOfSales(todaySales);
  const targetAll = d.salesmen.filter((s) => s.active).reduce((s, sm) => s + targetFor(sm.id, today), 0);
  const visitedToday = new Set(d.visits.filter((v) => v.date === today).map((v) => v.outletId));
  const activeOutlets = d.outlets.filter((o) => o.status === 'Aktif');
  const notVisited = activeOutlets.filter((o) => !visitedToday.has(o.id));

  const ranking = d.salesmen
    .filter((s) => s.active)
    .map((s) => {
      const t = targetFor(s.id, today);
      const real = salesSlopOn(s.id, today).slop;
      return { s, t, real, p: pct(real, t) };
    })
    .sort((a, b) => b.p - a.p);

  const markers: MapMarker[] = useMemo(() => {
    const out: MapMarker[] = [];
    d.salesmen.forEach((s) => {
      const sess = d.sessions.find((x) => x.salesmanId === s.id && x.date === today && x.status === 'Aktif');
      const pts = d.gps.filter((g) => g.salesmanId === s.id && g.sessionId === sess?.id);
      const last = pts[pts.length - 1];
      if (sess && last) out.push({ id: s.id, lat: last.lat, lng: last.lng, label: s.name, sub: `Update ${fmtDateTime(last.ts)} - ${last.source}`, color: 'emerald' });
    });
    return out;
  }, [d.gps, d.sessions, d.salesmen, today]);

  return (
    <>
      <Hello name={name} role="supervisor" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-5">
        <StatCard label="Salesman Aktif" value={`${d.salesmen.filter((s) => s.active).length}`} icon="users" tone="primary" hint={`${activeSessions.length} sedang aktif di lapangan`} onClick={() => navigate('/gps')} />
        <StatCard label="Realisasi vs Target" value={`${angka(slopAll.slop, 1)} / ${targetAll}`} icon="bullseye" tone="info" hint={`${pct(slopAll.slop, targetAll)}% tercapai (slop)`} onClick={() => navigate('/target')} />
        <StatCard label="Total Produk Terjual" value={`${angka(slopAll.slop, 1)} slop`} icon="box" tone="success" hint={`${angka(slopAll.packs)} pack`} />
        <StatCard label="Outlet Dikunjungi" value={`${visitedToday.size} outlet`} icon="marker" tone="success" hint="Hari ini" onClick={() => navigate('/kunjungan')} />
        <StatCard label="Outlet Belum Dikunjungi" value={`${notVisited.length} outlet`} icon="marker" tone={notVisited.length ? 'warning' : 'success'} hint="Hari ini" onClick={() => navigate('/kunjungan')} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" padding={false}>
          <div className="p-5 pb-3">
            <CardHeader icon="location-pin" title="Posisi GPS salesman" subtitle="Hanya salesman dengan aktivitas berjalan. Lokasi bertanda SIMULASI bukan posisi GPS aktual." actions={<Button size="sm" variant="secondary" onClick={() => navigate('/gps')}>Buka monitoring</Button>} />
          </div>
          <LeafletMap markers={markers} height={300} zoom={11} center={[-6.5, 107.2]} />
        </Card>
        <Card>
          <CardHeader icon="trophy" title="Ranking penjualan hari ini" subtitle="Berdasarkan % pencapaian target (slop)" />
          <ol className="space-y-4">
            {ranking.map((r, i) => (
              <li key={r.s.id} className="flex items-center gap-3">
                <span className={cx('grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold', i === 0 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600')}>{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold text-slate-800">{r.s.name}</span>
                    <span className="shrink-0 font-bold text-slate-700">{r.p}%</span>
                  </div>
                  <ProgressBar value={r.p} max={100} tone={r.p >= 100 ? 'success' : r.p >= 60 ? 'primary' : 'warning'} height={6} />
                  <p className="mt-1 text-[11px] text-slate-500">
                    {angka(r.real, 1)} dari {r.t} slop
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader icon="time-past" title="Histori aktivitas" actions={<Link to="/audit" className="text-xs font-semibold text-navy-700 hover:underline">Audit log</Link>} />
        <ActivityList logs={d.audit.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6)} />
      </Card>
    </>
  );
}

// ---------- SALESMAN ----------
function SalesmanDashboard({ salesmanId, name }: { salesmanId: string | null; name: string }) {
  const navigate = useNavigate();
  const d = useCore();
  const today = todayStr();
  if (!salesmanId) return <p className="text-sm text-slate-500">Akun belum terhubung dengan data salesman.</p>;
  const target = targetFor(salesmanId, today);
  const slopInfo = salesSlopOn(salesmanId, today);
  const realPct = pct(slopInfo.slop, target);
  const kurang = Math.max(0, +(target - slopInfo.slop).toFixed(2));
  const mySales = d.sales.filter((s) => s.salesmanId === salesmanId && s.date === today && s.status !== 'Dibatalkan');
  const totalRp = mySales.reduce((s, x) => s + x.total, 0);
  const payToday = d.payments.filter((p) => p.salesmanId === salesmanId && p.date === today);
  const collected = payToday.filter((p) => p.kind === 'PENAGIHAN').reduce((s, p) => s + p.amount, 0);
  const receivedSales = payToday.filter((p) => p.kind === 'PENJUALAN').reduce((s, p) => s + p.amount, 0);
  const dep = d.deposits.filter((x) => x.salesmanId === salesmanId && x.date === today && x.status !== 'Rejected').slice(-1)[0];
  const held = getSalesmanTotalQty(salesmanId);
  const heldSlop = d.products.reduce((s, p) => s + getSalesmanQty(salesmanId, p.id) / p.packPerSlop, 0);
  const visited = new Set(d.visits.filter((v) => v.salesmanId === salesmanId && v.date === today).map((v) => v.outletId)).size;
  const myOutlets = d.outlets.filter((o) => o.salesmanId === salesmanId && o.status === 'Aktif').length;
  const session = getActiveSession(salesmanId);
  const byProduct = Object.entries(slopInfo.byProduct)
    .map(([pid, v]) => ({ label: `${productById(pid)?.brand ?? ''} ${productById(pid)?.variant ?? pid}`, value: +v.toFixed(2), sub: '' }))
    .sort((a, b) => b.value - a.value);

  return (
    <>
      <Hello name={name} role="salesman" />

      <Card className="relative overflow-hidden">
        <div className="grid gap-6 md:grid-cols-[1.2fr_1fr] md:items-center">
          <div>
            <SectionLabel>Target penjualan hari ini</SectionLabel>
            <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
              <p className="text-3xl font-extrabold tracking-tight text-slate-900">{angka(slopInfo.slop, 1)}</p>
              <p className="pb-1 text-sm font-semibold text-slate-500">dari {target} slop</p>
              <Badge tone={realPct >= 100 ? 'success' : realPct >= 60 ? 'primary' : 'warning'}>{realPct >= 100 ? 'Target tercapai' : `${realPct}% tercapai`}</Badge>
            </div>
            <ProgressBar value={slopInfo.slop} max={Math.max(target, 1)} tone={realPct >= 100 ? 'success' : 'primary'} height={10} className="mt-4" />
            <p className="mt-2.5 text-xs text-slate-500">{kurang > 0 ? `Kekurangan ${angka(kurang, 1)} slop lagi untuk mencapai target.` : 'Selamat, target harian sudah tercapai.'}</p>
          </div>
          <div className="space-y-2.5">
            <button onClick={() => navigate('/aktivitas')} className={cx('flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition hover:shadow-md', session ? 'border-emerald-200 bg-emerald-50/60' : 'border-slate-200 bg-slate-50 hover:bg-white')}>
              <span className="flex items-center gap-3">
                <span className={cx('grid h-9 w-9 place-items-center rounded-xl', session ? 'bg-emerald-500 text-white' : 'bg-white text-slate-500 shadow-sm')}>
                  <Icon name="route" className="text-[14px]" />
                </span>
                <span>
                  <span className="block text-sm font-bold text-slate-800">Status GPS: {session ? 'Aktif' : 'Nonaktif'}</span>
                  <span className="block text-[11px] text-slate-500">{session ? `Mode ${session.source === 'GPS' ? 'lokasi perangkat' : 'simulasi'} sejak ${fmtDateTime(session.startAt)}` : 'Mulai aktivitas untuk mengaktifkan tracking'}</span>
                </span>
              </span>
              <Icon name="angle-small-right" className="text-slate-400" />
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <Button variant="primary" icon="receipt" onClick={() => navigate('/penjualan/baru')}>Transaksi</Button>
              <Button variant="secondary" icon="marker" onClick={() => navigate('/kunjungan')}>Kunjungan</Button>
            </div>
          </div>
        </div>
      </Card>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Penjualan Hari Ini" value={rupiahShort(totalRp)} icon="receipt" tone="primary" hint={`${mySales.length} transaksi`} onClick={() => navigate('/penjualan')} />
        <StatCard label="Pembayaran Diterima" value={rupiahShort(receivedSales)} icon="wallet" tone="success" hint="Dari penjualan baru" onClick={() => navigate('/pembayaran')} />
        <StatCard label="Piutang Berhasil Ditagih" value={rupiahShort(collected)} icon="hand-holding-usd" tone="info" hint="Pembayaran piutang lama" onClick={() => navigate('/piutang')} />
        <StatCard label="Setoran Hari Ini" value={dep ? dep.status : 'Belum diajukan'} icon="money-bill-wave" tone={dep?.status === 'Approved' ? 'success' : dep ? 'warning' : 'danger'} hint={dep ? rupiah(dep.amount) : 'Ajukan sebelum closing'} onClick={() => navigate('/setoran')} />
        <StatCard label="Stok yang Dibawa" value={`${angka(held)} pack`} icon="cube" tone="info" hint={`${angka(heldSlop, 1)} slop`} onClick={() => navigate('/inventory/stok-saya')} />
        <StatCard label="Outlet Dikunjungi" value={`${visited} / ${myOutlets}`} icon="shop" tone="primary" hint="Hari ini" onClick={() => navigate('/kunjungan')} />
        <StatCard label="Permintaan Stok" value="Ajukan" icon="clipboard-list" tone="warning" hint="Ambil stok tambahan" onClick={() => navigate('/inventory/permintaan')} />
        <StatCard label="Daily Closing" value="Tutup hari" icon="badge-check" tone="success" hint="Stok, uang, dan aktivitas" onClick={() => navigate('/closing')} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader icon="bullseye" title="Penjualan per produk (slop)" subtitle="Hanya transaksi valid hari ini" />
          {byProduct.length ? <HorizontalBars items={byProduct} format={(v) => `${v} slop`} /> : <p className="py-8 text-center text-xs text-slate-400">Belum ada penjualan hari ini</p>}
        </Card>
        <Card>
          <CardHeader icon="receipt" title="Transaksi terakhir" actions={<Link to="/penjualan" className="text-xs font-semibold text-navy-700 hover:underline">Semua</Link>} />
          <div className="space-y-2.5">
            {mySales.slice(0, 4).map((s) => {
              const outlet = d.outlets.find((o) => o.id === s.outletId);
              return (
                <div key={s.id} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-800">{outlet?.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {s.no} - {fmtDateTime(s.ts).split(', ').pop()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-bold text-slate-900">{rupiah(s.total)}</p>
                    <StatusBadge status={s.status} className="mt-1" />
                  </div>
                </div>
              );
            })}
            {mySales.length === 0 && <p className="py-8 text-center text-xs text-slate-400">Belum ada transaksi hari ini. Mulai dari menu Transaksi.</p>}
          </div>
        </Card>
      </div>
    </>
  );
}

export { getSalesmanQty };
