import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useData, errorText } from '../hooks/useData';
import { KEYS } from '../lib/storage';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Icon, KV, Modal, PageHeader, ProgressBar, StatCard, StatusBadge, cx, useToast } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';
import { DatePicker, Field, FileField, QtyInput, Segmented, Select, TextArea, TextInput, type FileMeta } from '../components/forms';
import type { Outlet, Payment, Product, Receivable, Sale, Salesman, Visit, PaymentMethod, Proof } from '../types';
import { addDays, angka, fmtDate, fmtDateTime, rupiah, todayStr } from '../lib/utils';
import { collectReceivable, createSale, voidSale } from '../services/sales';
import { getSalesmanAvailable, productById, qtyLabel } from '../services/inventory';
import { getSalesmanIdFor } from '../services/core';
import { getGeo } from '../services/field';
import { uploadVisitPhoto } from '../services/visitPhoto';
import { ReasonModal } from './InventoryPages';

const PAY_KIND: Record<string, string> = { PENJUALAN: 'Penjualan Baru', PENAGIHAN: 'Penagihan Piutang Lama' };
const SALE_STATUS_OPTS = [
  { value: 'all', label: 'Semua status' },
  { value: 'Lunas', label: 'Lunas' },
  { value: 'Dibayar Sebagian', label: 'Dibayar sebagian' },
  { value: 'Belum Lunas', label: 'Belum lunas' },
  { value: 'Dibatalkan', label: 'Dibatalkan' },
];
const proofOf = (p: Proof | null) => (p ? `${p.name} (${(p.size / 1024).toFixed(0)} KB)` : '-');
const toProof = (f: FileMeta | null): Proof | null => (f ? { name: f.name, size: f.size, type: f.type } : null);

// ---------- DAFTAR TRANSAKSI ----------
export function PenjualanPage() {
  const { user, salesmanId, can } = useAuth();
  const navigate = useNavigate();
  const sales = useData<Sale>(KEYS.sales);
  const outlets = useData<Outlet>(KEYS.outlets);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const isSalesman = user?.role === 'salesman';
  const [status, setStatus] = useState('all');
  const [sm, setSm] = useState('all');
  const [from, setFrom] = useState(addDays(todayStr(), -30));
  const [to, setTo] = useState(todayStr());
  const [detail, setDetail] = useState<Sale | null>(null);
  const [voiding, setVoiding] = useState<Sale | null>(null);
  const toast = useToast();
  const oName = (id: string) => outlets.find((o) => o.id === id)?.name ?? '-';
  const sName = (id: string) => salesmen.find((s) => s.id === id)?.name ?? '-';
  const base = useMemo(() => sales.filter((s) => !isSalesman || s.salesmanId === salesmanId), [sales, isSalesman, salesmanId]);
  const rows = useMemo(
    () =>
      base
        .filter((s) => (status === 'all' || s.status === status) && (sm === 'all' || s.salesmanId === sm) && s.date >= from && s.date <= to)
        .sort((a, b) => b.ts.localeCompare(a.ts)),
    [base, status, sm, from, to],
  );
  const valid = rows.filter((s) => s.status !== 'Dibatalkan');
  const omzet = valid.reduce((s, x) => s + x.total, 0);
  const sisa = valid.reduce((s, x) => s + x.balance, 0);
  const itemSummary = (s: Sale) => s.items.map((i) => productById(i.productId)?.variant ?? '').join(', ');

  const columns: Column<Sale>[] = [
    { key: 'no', header: 'No. Transaksi', cell: (s) => <div><p className="font-mono text-xs font-semibold">{s.no}</p><p className="text-[11px] text-slate-500">{fmtDateTime(s.ts)}</p></div> },
    { key: 'outlet', header: 'Outlet', cell: (s) => <span className="block max-w-[200px] truncate text-sm font-semibold text-slate-800">{oName(s.outletId)}</span> },
    ...(!isSalesman ? [{ key: 'sm', header: 'Salesman', cell: (s: Sale) => <span className="text-xs">{sName(s.salesmanId)}</span> } as Column<Sale>] : []),
    { key: 'produk', header: 'Produk', hideMobile: true, cell: (s: Sale) => <span className="block max-w-[220px] truncate text-xs text-slate-500">{itemSummary(s)}</span> },
    { key: 'total', header: 'Total', align: 'right', cell: (s) => <span className="font-bold text-slate-900">{rupiah(s.total)}</span> },
    { key: 'paid', header: 'Dibayar', align: 'right', cell: (s) => <span className="text-slate-600">{rupiah(s.paid)}</span> },
    { key: 'bal', header: 'Sisa', align: 'right', cell: (s) => <span className={cx('font-semibold', s.balance > 0 ? 'text-rose-600' : 'text-emerald-600')}>{rupiah(s.balance)}</span> },
    { key: 'status', header: 'Status', cell: (s) => <StatusBadge status={s.status} /> },
  ];

  return (
    <>
      <PageHeader
        title={isSalesman ? 'Penjualan Saya' : 'Transaksi Penjualan'}
        subtitle="Transaksi tersimpan sebagai histori permanen. Perubahan dilakukan melalui koreksi dengan audit log."
        actions={isSalesman ? <Button icon="plus" onClick={() => navigate('/penjualan/baru')}>Transaksi Baru</Button> : undefined}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard label="Omzet (sesuai filter)" value={rupiah(omzet)} icon="receipt" tone="primary" hint={`${valid.length} transaksi valid`} />
        <StatCard label="Sisa Piutang Transaksi" value={rupiah(sisa)} icon="file-invoice" tone={sisa > 0 ? 'warning' : 'success'} />
        <StatCard label="Total Slop Terjual" value={`${angka(valid.reduce((s, x) => s + x.items.reduce((a, i) => a + i.qtyPack / (productById(i.productId)?.packPerSlop ?? 10), 0), 0), 1)} slop`} icon="box" tone="info" hint="Dikonversi dari pack" />
      </div>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(s) => s.id}
        onRowClick={(s) => setDetail(s)}
        mobileTitle={(s) => oName(s.outletId)}
        mobileSubtitle={(s) => `${s.no} - ${fmtDateTime(s.ts)}`}
        mobileBadge={(s) => <StatusBadge status={s.status} />}
        searchFields={(s) => `${s.no} ${oName(s.outletId)} ${sName(s.salesmanId)} ${itemSummary(s)}`}
        searchPlaceholder="Cari no. transaksi, outlet, atau produk..."
        onRefresh={() => {}}
        filters={
          <>
            <DatePicker value={from} onChange={setFrom} max={to} align="end" className="w-36" />
            <DatePicker value={to} onChange={setTo} min={from} max={todayStr()} align="end" className="w-36" />
            <Select value={status} onChange={setStatus} options={SALE_STATUS_OPTS} className="w-44" />
            {!isSalesman && <Select value={sm} onChange={setSm} options={[{ value: 'all', label: 'Semua salesman' }, ...salesmen.map((s) => ({ value: s.id, label: s.name }))]} className="w-44" />}
          </>
        }
        actions={(s) => [
          { label: 'Lihat detail', icon: 'eye', onSelect: () => setDetail(s) },
          { label: 'Tagih piutang', icon: 'hand-holding-usd', hidden: !(isSalesman && s.balance > 0 && s.status !== 'Dibatalkan'), onSelect: () => navigate('/piutang') },
          { label: 'Koreksi / batalkan', icon: 'undo', danger: true, hidden: !can('penjualan.koreksi') || s.status === 'Dibatalkan', onSelect: () => setVoiding(s) },
        ]}
        emptyTitle="Belum ada transaksi"
        emptyDesc={isSalesman ? 'Catat transaksi penjualan saat mengunjungi outlet.' : 'Transaksi penjualan dari salesman akan muncul di sini.'}
        emptyAction={isSalesman ? <Button icon="plus" onClick={() => navigate('/penjualan/baru')}>Transaksi Baru</Button> : undefined}
      />
      {detail && <SaleDetail sale={sales.find((s) => s.id === detail.id) ?? detail} outletName={oName(detail.outletId)} salesmanName={sName(detail.salesmanId)} onClose={() => setDetail(null)} />}
      {voiding && (
        <ReasonModal
          open
          onClose={() => setVoiding(null)}
          title={`Koreksi transaksi ${voiding.no}`}
          label="Alasan koreksi / pembatalan"
          confirmText="Batalkan Transaksi"
          onSubmit={(reason) => {
            try {
              voidSale(voiding.id, reason);
              toast.success('Transaksi dikoreksi', 'Stok dikembalikan ke salesman dan riwayat tetap tersimpan.');
            } catch (e) {
              toast.error('Koreksi gagal', errorText(e));
            }
            setVoiding(null);
          }}
        />
      )}
    </>
  );
}

function SaleDetail({ sale, outletName, salesmanName, onClose }: { sale: Sale; outletName: string; salesmanName: string; onClose: () => void }) {
  const payments = useData<Payment>(KEYS.payments).filter((p) => p.saleId === sale.id).sort((a, b) => a.ts.localeCompare(b.ts));
  return (
    <Modal open onClose={onClose} title={`Transaksi ${sale.no}`} subtitle={`${outletName} - ${salesmanName}`} size="lg">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={sale.status} />
          <span className="text-xs text-slate-500">{fmtDateTime(sale.ts)}</span>
          {sale.visitId && <Badge tone="info">Dari kunjungan outlet</Badge>}
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Produk</th>
                <th className="px-4 py-2.5 text-right">Jumlah</th>
                <th className="px-4 py-2.5 text-right">Harga Satuan</th>
                <th className="px-4 py-2.5 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sale.items.map((i, idx) => {
                const p = productById(i.productId);
                return (
                  <tr key={idx}>
                    <td className="px-4 py-2.5"><p className="font-semibold text-slate-800">{p ? `${p.brand} ${p.variant}` : i.productId}</p><p className="text-[11px] text-slate-500">{qtyLabel(i.qtyPack, p)}</p></td>
                    <td className="px-4 py-2.5 text-right">{i.qty} {i.unit}</td>
                    <td className="px-4 py-2.5 text-right text-slate-600">{rupiah(i.price)}</td>
                    <td className="px-4 py-2.5 text-right font-bold">{rupiah(i.subtotal)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3.5"><p className="text-[11px] font-semibold uppercase text-slate-500">Total Transaksi</p><p className="mt-1 text-base font-extrabold">{rupiah(sale.total)}</p></div>
          <div className="rounded-xl bg-slate-50 p-3.5"><p className="text-[11px] font-semibold uppercase text-slate-500">Total Pembayaran</p><p className="mt-1 text-base font-extrabold text-emerald-600">{rupiah(sale.paid)}</p></div>
          <div className="rounded-xl bg-slate-50 p-3.5"><p className="text-[11px] font-semibold uppercase text-slate-500">Sisa Piutang</p><p className={cx('mt-1 text-base font-extrabold', sale.balance > 0 ? 'text-rose-600' : 'text-slate-900')}>{rupiah(sale.balance)}</p></div>
        </div>
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Riwayat pembayaran transaksi ini</p>
          {payments.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">Belum ada pembayaran</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {payments.map((p) => (
                <li key={p.id} className="flex items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-800">{PAY_KIND[p.kind]} - {p.no}</p>
                    <p className="text-[11px] text-slate-500">{fmtDateTime(p.ts)} - {p.method === 'Cash' ? 'Tunai' : 'Transfer'} - {proofOf(p.proof)}</p>
                  </div>
                  <span className="text-sm font-bold">{rupiah(p.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {sale.status === 'Dibatalkan' && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">Dibatalkan {fmtDateTime(sale.voidedAt)}. Alasan: {sale.voidReason}</div>}
        {sale.notes && <p className="text-xs text-slate-500">Catatan: {sale.notes}</p>}
      </div>
    </Modal>
  );
}

// ---------- TRANSAKSI BARU (SALESMAN) ----------
type CartRow = { productId: string; unit: 'pack' | 'slop'; qty: number };
type PayRow = { amount: number; method: PaymentMethod; note: string; proof: FileMeta | null };

export function PenjualanBaruPage({ visitMode }: { visitMode?: { outletId: string; note: string; photos: File[]; onPhotoRequired: () => void; onSuccess: (sale: Sale) => void } } = {}) {
  const { salesmanId } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const outlets = useData<Outlet>(KEYS.outlets);
  const products = useData<Product>(KEYS.products);
  const visits = useData<Visit>(KEYS.visits);
  const stockRows = useData<{ salesmanId: string; productId: string; qtyPack: number }>(KEYS.salesmanStock);
  const myOutlets = outlets.filter((o) => o.salesmanId === salesmanId && o.status === 'Aktif').sort((a, b) => a.name.localeCompare(b.name));
  const visitId = params.get('visit');
  const visit = visits.find((v) => v.id === visitId);
  const [chosenOutletId, setOutletId] = useState(params.get('outlet') ?? myOutlets[0]?.id ?? '');
  const outletId = visitMode?.outletId ?? chosenOutletId;
  const [cart, setCart] = useState<CartRow[]>([{ productId: '', unit: 'pack', qty: 1 }]);
  const [pays, setPays] = useState<PayRow[]>([]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const outlet = myOutlets.find((o) => o.id === outletId);
  const activeProducts = products.filter((p) => p.active);

  const avail = (pid: string) => (salesmanId ? getSalesmanAvailable(salesmanId, pid) : 0);
  void stockRows;

  const lines = cart.map((c) => {
    const p = activeProducts.find((x) => x.id === c.productId);
    if (!p || !c.qty) return { ...c, p, qtyPack: 0, price: 0, subtotal: 0 };
    const qtyPack = c.unit === 'slop' ? c.qty * p.packPerSlop : c.qty;
    const price = c.unit === 'slop' ? p.pricePerSlop : p.pricePerPack;
    return { ...c, p, qtyPack, price, subtotal: price * c.qty };
  });
  const usedPack = (pid: string) => lines.filter((l) => l.productId === pid).reduce((s, l) => s + l.qtyPack, 0);
  const total = lines.reduce((s, l) => s + l.subtotal, 0);
  const paid = pays.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const balance = total - paid;
  const overStock = lines.some((l) => l.productId && usedPack(l.productId) > avail(l.productId));
  const hasItems = lines.some((l) => l.productId && l.qty > 0);

  const setLine = (i: number, patch: Partial<CartRow>) => setCart((c) => c.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));
  const setPay = (i: number, patch: Partial<PayRow>) => setPays((c) => c.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));

  const submit = async () => {
    setErr(null);
    if (!outletId) return setErr('Pilih outlet terlebih dahulu.');
    if (visitMode && visitMode.photos.length === 0) {
      visitMode.onPhotoRequired();
      return;
    }
    if (!hasItems) return setErr('Tambahkan minimal satu produk dengan jumlah lebih dari 0.');
    if (overStock) return setErr('Ada produk yang melebihi stok yang Anda bawa. Kurangi jumlah.');
    if (paid > total) return setErr('Total pembayaran melebihi total transaksi.');
    const badPay = pays.find((p) => p.amount > 0 && p.method === 'Bank Transfer' && !p.proof);
    if (badPay) return setErr('Pembayaran transfer wajib melampirkan bukti transfer (simulasi).');
    setSaving(true);
    try {
      const geo = visitMode ? await getGeo(4000) : null;
      const photoIds = visitMode ? await Promise.all(visitMode.photos.map(uploadVisitPhoto)) : [];
      const sale = await createSale({
        outletId,
        items: cart.filter((c) => c.productId && c.qty > 0),
        payments: pays.filter((p) => p.amount > 0).map((p) => ({ amount: Number(p.amount), method: p.method, note: p.note, proof: toProof(p.proof) })),
        notes,
        visitId: visitMode ? null : visit?.id ?? null,
        visit: visitMode ? { note: visitMode.note, lat: geo?.lat ?? null, lng: geo?.lng ?? null, photoIds } : undefined,
      });
      toast.success(visitMode ? 'Kunjungan dan transaksi tersimpan' : 'Transaksi tersimpan', `${sale.no} - ${rupiah(sale.total)} (${sale.status})`);
      if (visitMode) visitMode.onSuccess(sale);
      else navigate('/penjualan');
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  if (myOutlets.length === 0) {
    return <EmptyState icon="shop" title="Belum ada outlet aktif" description="Daftarkan outlet terlebih dahulu. Outlet baru langsung dapat digunakan untuk transaksi." action={<Button icon="plus" onClick={() => navigate('/outlet/baru')}>Daftarkan Outlet</Button>} />;
  }

  return (
    <>
      {!visitMode && <PageHeader title="Transaksi Penjualan Baru" subtitle="Harga mengikuti master produk dan tidak dapat diubah. Penjualan hanya dapat berasal dari stok yang Anda bawa." actions={<Button variant="secondary" icon="arrow-left" onClick={() => navigate(-1)}>Kembali</Button>} />}
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          {!visitMode && <Card>
            <CardHeader icon="shop" title="1. Pilih outlet" subtitle="Sistem memastikan outlet adalah tanggung jawab Anda" actions={visit ? <Badge tone="info">Dari kunjungan: {visit.result}</Badge> : undefined} />
            <Select value={outletId} onChange={setOutletId} searchable options={myOutlets.map((o) => ({ value: o.id, label: o.name, sub: `${o.code} - ${o.address}` }))} />
            {outlet && (
              <div className="mt-4 flex items-start gap-3 rounded-xl bg-slate-50 p-3.5 animate-fade-in">
                <Avatar name={outlet.name} size="sm" />
                <div className="min-w-0 flex-1 text-xs">
                  <p className="text-sm font-bold text-slate-800">{outlet.name}</p>
                  <p className="text-slate-500">{outlet.owner} - {outlet.phone}</p>
                  <p className="mt-0.5 text-slate-500">{outlet.address}</p>
                </div>
              </div>
            )}
          </Card>}

          <Card>
            <CardHeader
              icon="box"
              title={visitMode ? 'Produk dijual' : '2. Pilih produk'}
              subtitle="Pack atau slop sesuai konversi produk"
              actions={
                <Button size="sm" variant="outline" icon="plus" onClick={() => setCart((c) => [...c, { productId: '', unit: 'pack', qty: 1 }])}>
                  Tambah produk
                </Button>
              }
            />
            <div className="space-y-3">
              {cart.map((c, i) => {
                const line = lines[i];
                const a = c.productId ? avail(c.productId) : 0;
                const over = c.productId && usedPack(c.productId) > a;
                return (
                  <div key={i} className={cx('rounded-xl border p-3.5 transition', over ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200')}>
                    <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                      <Select
                        value={c.productId}
                        onChange={(v) => setLine(i, { productId: v })}
                        searchable
                        placeholder="Pilih produk"
                        options={activeProducts.map((p) => ({ value: p.id, label: `${p.brand} ${p.variant}`, sub: `Stok dibawa: ${qtyLabel(avail(p.id), p)}`, disabled: avail(p.id) === 0 }))}
                        error={!!over}
                      />
                      <Segmented value={c.unit} onChange={(u) => setLine(i, { unit: u })} options={[{ value: 'pack', label: 'Pack' }, { value: 'slop', label: 'Slop' }]} className="w-full sm:w-48" />
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <QtyInput value={c.qty} onChange={(v) => setLine(i, { qty: v })} min={0} className="w-40" error={!!over} />
                      <div className="min-w-0 flex-1 text-xs">
                        {c.productId && line.p ? (
                          <>
                            <p className="text-slate-500">
                              {rupiah(line.price)} / {c.unit} - {qtyLabel(line.qtyPack, line.p)} ({line.qtyPack} pack)
                            </p>
                            {over ? (
                              <p className="font-semibold text-rose-600">Melebihi stok Anda. Tersedia {a} pack.</p>
                            ) : (
                              <p className="text-slate-500">Stok tersedia: {a} pack</p>
                            )}
                          </>
                        ) : (
                          <p className="text-slate-400">Pilih produk untuk melihat harga dan stok</p>
                        )}
                      </div>
                      <span className="text-sm font-extrabold text-slate-900">{rupiah(line.subtotal)}</span>
                      {cart.length > 1 && (
                        <Button variant="ghost" size="icon" icon="trash" onClick={() => setCart((arr) => arr.filter((_, idx) => idx !== i))} />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card>
            <CardHeader
              icon="wallet"
              title={visitMode ? 'Pembayaran' : '3. Pembayaran'}
              subtitle="Boleh dibayar sebagian. Sisa menjadi piutang outlet."
              actions={
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setPays([{ amount: total, method: 'Cash', note: '', proof: null }])} disabled={total === 0}>
                    Lunas tunai
                  </Button>
                  <Button size="sm" variant="outline" icon="plus" onClick={() => setPays((p) => [...p, { amount: 0, method: 'Cash', note: '', proof: null }])} disabled={pays.length >= 3}>
                    Tambah pembayaran
                  </Button>
                </div>
              }
            />
            {pays.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center">
                <p className="text-sm font-semibold text-slate-700">Belum ada pembayaran</p>
                <p className="mt-1 text-xs text-slate-500">Jika outlet belum membayar, transaksi tercatat sebagai Belum Lunas dan menjadi piutang.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {pays.map((p, i) => (
                  <div key={i} className="space-y-3 rounded-xl border border-slate-200 p-3.5">
                    <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                      <Field label="Nominal (Rp)">
                        <TextInput type="number" value={p.amount || ''} onChange={(e) => setPay(i, { amount: Number(e.target.value) || 0 })} />
                      </Field>
                      <Field label="Metode">
                        <Segmented value={p.method} onChange={(m) => setPay(i, { method: m, proof: m === 'Cash' ? null : p.proof })} options={[{ value: 'Cash', label: 'Tunai', icon: 'money-bill-wave' }, { value: 'Bank Transfer', label: 'Transfer', icon: 'credit-card' }]} />
                      </Field>
                      <Button variant="ghost" size="icon" icon="trash" onClick={() => setPays((arr) => arr.filter((_, idx) => idx !== i))} />
                    </div>
                    <TextInput value={p.note} onChange={(e) => setPay(i, { note: e.target.value })} placeholder="Catatan pembayaran (opsional)" />
                    {p.method === 'Bank Transfer' && <FileField value={p.proof} onChange={(f) => setPay(i, { proof: f })} />}
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4">
              <Field label="Catatan transaksi">
                <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Opsional" />
              </Field>
            </div>
          </Card>
        </div>

        <div className="lg:sticky lg:top-24 lg:self-start">
          <Card className="space-y-4">
            <CardHeader icon="receipt" title="Ringkasan transaksi" />
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between text-slate-600"><span>Jumlah produk</span><span className="font-semibold">{lines.filter((l) => l.productId && l.qty > 0).length}</span></div>
              <div className="flex justify-between text-slate-600"><span>Total pack</span><span className="font-semibold">{lines.reduce((s, l) => s + l.qtyPack, 0)}</span></div>
              <div className="flex justify-between border-t border-slate-100 pt-3 text-base"><span className="font-bold text-slate-900">Total transaksi</span><span className="font-extrabold text-slate-900">{rupiah(total)}</span></div>
              <div className="flex justify-between text-slate-600"><span>Total pembayaran</span><span className="font-semibold text-emerald-600">{rupiah(paid)}</span></div>
              <div className="flex justify-between text-slate-600"><span>Sisa piutang</span><span className={cx('font-bold', balance > 0 ? 'text-rose-600' : 'text-slate-900')}>{rupiah(Math.max(0, balance))}</span></div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-700">
                Status: {total === 0 ? 'Belum ada item' : balance === 0 ? 'Lunas' : paid > 0 ? 'Dibayar Sebagian' : 'Belum Lunas'}
              </p>
              <ProgressBar value={paid} max={Math.max(total, 1)} tone={balance === 0 && total > 0 ? 'success' : 'primary'} className="mt-2" />
            </div>
            {err && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 animate-fade-in">{err}</p>}
            <Button block size="lg" icon="check" loading={saving} onClick={submit} disabled={!hasItems}>
              {visitMode ? 'Simpan Kunjungan & Transaksi' : 'Simpan Transaksi'}
            </Button>
            <p className="text-center text-[11px] text-slate-400">Stok salesman berkurang setelah transaksi disimpan.</p>
          </Card>
        </div>
      </div>
    </>
  );
}

// ---------- PEMBAYARAN ----------
export function PembayaranPage() {
  const { user, salesmanId } = useAuth();
  const payments = useData<Payment>(KEYS.payments);
  const outlets = useData<Outlet>(KEYS.outlets);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const isSalesman = user?.role === 'salesman';
  const [kind, setKind] = useState('all');
  const [method, setMethod] = useState('all');
  const [sm, setSm] = useState('all');
  const [from, setFrom] = useState(addDays(todayStr(), -30));
  const [to, setTo] = useState(todayStr());
  const oName = (id: string) => outlets.find((o) => o.id === id)?.name ?? '-';
  const sName = (id: string) => salesmen.find((s) => s.id === id)?.name ?? '-';
  const base = payments.filter((p) => !isSalesman || p.salesmanId === salesmanId);
  const rows = base
    .filter((p) => (kind === 'all' || p.kind === kind) && (method === 'all' || p.method === method) && (sm === 'all' || p.salesmanId === sm) && p.date >= from && p.date <= to)
    .sort((a, b) => b.ts.localeCompare(a.ts));
  const newSales = rows.filter((p) => p.kind === 'PENJUALAN').reduce((s, p) => s + p.amount, 0);
  const coll = rows.filter((p) => p.kind === 'PENAGIHAN').reduce((s, p) => s + p.amount, 0);
  const cash = rows.filter((p) => p.method === 'Cash').reduce((s, p) => s + p.amount, 0);
  const transfer = rows.filter((p) => p.method === 'Bank Transfer').reduce((s, p) => s + p.amount, 0);

  const columns: Column<Payment>[] = [
    { key: 'no', header: 'No. Pembayaran', cell: (p) => <div><p className="font-mono text-xs font-semibold">{p.no}</p><p className="text-[11px] text-slate-500">{fmtDateTime(p.ts)}</p></div> },
    { key: 'jenis', header: 'Jenis', cell: (p) => <Badge tone={p.kind === 'PENJUALAN' ? 'primary' : 'info'}>{PAY_KIND[p.kind]}</Badge> },
    { key: 'outlet', header: 'Outlet', cell: (p) => <span className="block max-w-[180px] truncate text-sm font-semibold">{oName(p.outletId)}</span> },
    { key: 'ref', header: 'Referensi', cell: (p) => <span className="font-mono text-xs">{p.saleNo}</span> },
    { key: 'nominal', header: 'Nominal', align: 'right', cell: (p) => <span className="font-extrabold">{rupiah(p.amount)}</span> },
    { key: 'metode', header: 'Metode', cell: (p) => <StatusBadge status={p.method} label={p.method === 'Cash' ? 'Tunai' : 'Transfer'} /> },
    { key: 'bukti', header: 'Bukti', hideMobile: true, cell: (p) => <span className="block max-w-[180px] truncate text-[11px] text-slate-500">{proofOf(p.proof)}</span> },
    ...(!isSalesman ? [{ key: 'sm', header: 'Salesman', hideMobile: true, cell: (p: Payment) => <span className="text-xs">{sName(p.salesmanId)}</span> } as Column<Payment>] : []),
  ];

  return (
    <>
      <PageHeader title="Pembayaran Outlet" subtitle="Pembayaran penjualan baru dan penagihan piutang lama dibedakan dalam laporan." />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Penjualan Baru" value={rupiah(newSales)} icon="receipt" tone="primary" hint="Omzet kas baru" />
        <StatCard label="Penagihan Piutang Lama" value={rupiah(coll)} icon="hand-holding-usd" tone="info" hint="Bukan omzet baru" />
        <StatCard label="Tunai" value={rupiah(cash)} icon="money-bill-wave" tone="success" />
        <StatCard label="Transfer" value={rupiah(transfer)} icon="credit-card" tone="info" />
      </div>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(p) => p.id}
        mobileTitle={(p) => rupiah(p.amount)}
        mobileSubtitle={(p) => `${oName(p.outletId)} - ${fmtDateTime(p.ts)}`}
        mobileBadge={(p) => <Badge tone={p.kind === 'PENJUALAN' ? 'primary' : 'info'}>{p.kind === 'PENJUALAN' ? 'Baru' : 'Piutang'}</Badge>}
        searchFields={(p) => `${p.no} ${p.saleNo} ${oName(p.outletId)} ${sName(p.salesmanId)}`}
        searchPlaceholder="Cari no. pembayaran, referensi, atau outlet..."
        onRefresh={() => {}}
        filters={
          <>
            <DatePicker value={from} onChange={setFrom} max={to} align="end" className="w-36" />
            <DatePicker value={to} onChange={setTo} min={from} max={todayStr()} align="end" className="w-36" />
            <Select value={kind} onChange={setKind} options={[{ value: 'all', label: 'Semua jenis' }, { value: 'PENJUALAN', label: 'Penjualan baru' }, { value: 'PENAGIHAN', label: 'Penagihan piutang' }]} className="w-44" />
            <Select value={method} onChange={setMethod} options={[{ value: 'all', label: 'Semua metode' }, { value: 'Cash', label: 'Tunai' }, { value: 'Bank Transfer', label: 'Transfer' }]} className="w-36" />
            {!isSalesman && <Select value={sm} onChange={setSm} options={[{ value: 'all', label: 'Semua salesman' }, ...salesmen.map((s) => ({ value: s.id, label: s.name }))]} className="w-44" />}
          </>
        }
        emptyTitle="Belum ada pembayaran"
        emptyDesc="Pembayaran saat transaksi maupun penagihan piutang akan tercatat di sini."
      />
    </>
  );
}

// ---------- PIUTANG ----------
export function PiutangPage() {
  const { user, salesmanId } = useAuth();
  const navigate = useNavigate();
  const receivables = useData<Receivable>(KEYS.receivables);
  const outlets = useData<Outlet>(KEYS.outlets);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const toast = useToast();
  const isSalesman = user?.role === 'salesman';
  const [status, setStatus] = useState('open');
  const [sm, setSm] = useState('all');
  const [collecting, setCollecting] = useState<Receivable | null>(null);
  const oName = (id: string) => outlets.find((o) => o.id === id)?.name ?? '-';
  const sName = (id: string) => salesmen.find((s) => s.id === id)?.name ?? '-';
  const base = receivables.filter((r) => r.status !== 'Dibatalkan' && (!isSalesman || r.salesmanId === salesmanId));
  const rows = base
    .filter((r) => (status === 'open' ? r.remaining > 0 : status === 'all' || r.status === status) && (sm === 'all' || r.salesmanId === sm))
    .sort((a, b) => b.date.localeCompare(a.date));
  const totalSisa = base.reduce((s, r) => s + r.remaining, 0);
  const outletsOwing = new Set(base.filter((r) => r.remaining > 0).map((r) => r.outletId)).size;
  const older = base.filter((r) => r.remaining > 0 && daysOld(r.date) > 7).length;
  const umur = (d: string) => daysOld(d);

  const columns: Column<Receivable>[] = [
    { key: 'outlet', header: 'Outlet', cell: (r) => <span className="block max-w-[200px] truncate text-sm font-semibold text-slate-800">{oName(r.outletId)}</span> },
    { key: 'trx', header: 'No. Transaksi', cell: (r) => <div><p className="font-mono text-xs">{r.saleNo}</p><p className="text-[11px] text-slate-500">{fmtDate(r.date)}</p></div> },
    { key: 'umur', header: 'Umur', cell: (r) => <Badge tone={umur(r.date) > 14 ? 'danger' : umur(r.date) > 7 ? 'warning' : 'neutral'}>{umur(r.date)} hari</Badge> },
    { key: 'tagihan', header: 'Total Tagihan', align: 'right', cell: (r) => <span>{rupiah(r.totalBill)}</span> },
    { key: 'bayar', header: 'Dibayar', align: 'right', cell: (r) => <span className="text-emerald-600">{rupiah(r.totalPaid)}</span> },
    { key: 'sisa', header: 'Sisa', align: 'right', cell: (r) => <span className="font-extrabold text-rose-600">{rupiah(r.remaining)}</span> },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status === 'Sebagian' ? 'Dibayar Sebagian' : r.status === 'Belum Dibayar' ? 'Belum Lunas' : r.status} label={r.status === 'Sebagian' ? 'Sebagian' : r.status === 'Belum Dibayar' ? 'Belum Dibayar' : r.status} /> },
    ...(!isSalesman ? [{ key: 'sm', header: 'Salesman', hideMobile: true, cell: (r: Receivable) => <span className="text-xs">{sName(r.salesmanId)}</span> } as Column<Receivable>] : []),
  ];

  return (
    <>
      <PageHeader title={isSalesman ? 'Piutang & Penagihan' : 'Piutang Outlet'} subtitle="Piutang tercatat otomatis dari transaksi yang belum lunas. Pembayaran hanya mengurangi piutang jika dicatat sebagai pembayaran." />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Total Piutang" value={rupiah(totalSisa)} icon="file-invoice" tone={totalSisa > 0 ? 'warning' : 'success'} />
        <StatCard label="Outlet Berhutang" value={`${outletsOwing} outlet`} icon="shop" tone="primary" />
        <StatCard label="Piutang > 7 Hari" value={`${older} transaksi`} icon="time-past" tone={older ? 'danger' : 'success'} />
        <StatCard label="Transaksi Lunas" value={`${base.filter((r) => r.status === 'Lunas').length}`} icon="check-circle" tone="success" />
      </div>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.id}
        mobileTitle={(r) => oName(r.outletId)}
        mobileSubtitle={(r) => `${r.saleNo} - ${fmtDate(r.date)}`}
        mobileBadge={(r) => <span className="text-sm font-extrabold text-rose-600">{rupiah(r.remaining)}</span>}
        searchFields={(r) => `${oName(r.outletId)} ${r.saleNo} ${sName(r.salesmanId)}`}
        searchPlaceholder="Cari outlet atau no. transaksi..."
        onRefresh={() => {}}
        filters={
          <>
            <Select value={status} onChange={setStatus} options={[{ value: 'open', label: 'Belum lunas' }, { value: 'all', label: 'Semua' }, { value: 'Lunas', label: 'Lunas' }, { value: 'Sebagian', label: 'Sebagian' }, { value: 'Belum Dibayar', label: 'Belum dibayar' }]} className="w-44" />
            {!isSalesman && <Select value={sm} onChange={setSm} options={[{ value: 'all', label: 'Semua salesman' }, ...salesmen.map((s) => ({ value: s.id, label: s.name }))]} className="w-44" />}
          </>
        }
        actions={(r) => [
          { label: 'Tagih pembayaran', icon: 'hand-holding-usd', hidden: !(isSalesman && r.remaining > 0), onSelect: () => setCollecting(r) },
          { label: 'Lihat detail outlet', icon: 'shop', onSelect: () => navigate(`/outlet/${r.outletId}`) },
        ]}
        emptyTitle="Tidak ada piutang"
        emptyDesc="Seluruh transaksi outlet sudah lunas."
      />
      {collecting && (
        <CollectModal
          receivable={collecting}
          outletName={oName(collecting.outletId)}
          onClose={() => setCollecting(null)}
          onDone={(amount) => {
            toast.success('Penagihan tersimpan', `${rupiah(amount)} diterima. Sisa piutang diperbarui.`);
          }}
        />
      )}
    </>
  );
}

function daysOld(d: string) {
  return Math.max(0, Math.round((Date.now() - new Date(d + 'T00:00:00').getTime()) / 86400000));
}

function CollectModal({ receivable, outletName, onClose, onDone }: { receivable: Receivable; outletName: string; onClose: () => void; onDone: (amount: number) => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState(receivable.remaining);
  const [method, setMethod] = useState<PaymentMethod>('Cash');
  const [note, setNote] = useState('');
  const [proof, setProof] = useState<FileMeta | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    setErr(null);
    try {
      collectReceivable(receivable.id, { amount, method, note, proof: toProof(proof) });
      onDone(amount);
      onClose();
    } catch (e) {
      setErr(errorText(e));
      toast.error('Penagihan gagal', errorText(e));
    }
  };
  return (
    <Modal open onClose={onClose} title="Tagih Piutang Outlet" subtitle={`${outletName} - transaksi ${receivable.saleNo}`} footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button icon="check" onClick={submit}>Simpan Penagihan</Button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4">
          <KV label="Total tagihan">{rupiah(receivable.totalBill)}</KV>
          <KV label="Sisa piutang"><span className="font-extrabold text-rose-600">{rupiah(receivable.remaining)}</span></KV>
        </div>
        <Field label="Nominal ditagih (Rp)" required error={err} hint={`Maksimal ${rupiah(receivable.remaining)}`}>
          <div className="flex gap-2">
            <TextInput type="number" value={amount || ''} onChange={(e) => setAmount(Number(e.target.value) || 0)} error={!!err} />
            <Button variant="outline" size="md" onClick={() => setAmount(receivable.remaining)}>Lunasi</Button>
            <Button variant="secondary" size="md" onClick={() => setAmount(Math.floor(receivable.remaining / 2 / 1000) * 1000 || receivable.remaining)}>50%</Button>
          </div>
        </Field>
        <Field label="Metode pembayaran" required>
          <Segmented value={method} onChange={setMethod} options={[{ value: 'Cash', label: 'Tunai', icon: 'money-bill-wave' }, { value: 'Bank Transfer', label: 'Transfer', icon: 'credit-card' }]} />
        </Field>
        {method === 'Bank Transfer' && <FileField value={proof} onChange={setProof} />}
        <Field label="Catatan">
          <TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contoh: pembayaran cicilan minggu ini" />
        </Field>
      </div>
    </Modal>
  );
}

export { getSalesmanIdFor, Link, Icon, KV };
