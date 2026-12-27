import { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useData, errorText } from '../hooks/useData';
import { KEYS } from '../lib/storage';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Icon, Modal, PageHeader, ProgressBar, StatCard, StatusBadge, cx, useConfirm, useToast } from '../components/ui';
import type { Tone } from '../lib/utils';
import { DataTable, type Column } from '../components/DataTable';
import { DatePicker, Field, QtyInput, Select, TextArea, TextInput } from '../components/forms';
import type { Movement, Outlet, Product, ProductionReceipt, Salesman, SalesmanStock, StockBalance, StockRequest, StockReturn, User } from '../types';
import { angka, fmtDate, fmtDateTime, relative, todayStr } from '../lib/utils';
import { getSettings, getSalesmanIdFor } from '../services/core';
import {
  adjustWarehouseStock,
  balanceBeforeDate,
  cancelStockRequest,
  confirmProductionReceipt,
  confirmStockRequest,
  confirmStockReturn,
  createProductionReceipt,
  createStockRequest,
  createStockReturn,
  getPendingReturnQty,
  getSalesmanAvailable,
  getSalesmanQty,
  getWarehouseQty,
  prepareStockRequest,
  qtyLabel,
  rejectStockRequest,
  rejectStockReturn,
  startProcessing,
  submitStockRequest,
} from '../services/inventory';

export const MOVE_LABEL: Record<string, string> = {
  PRODUCTION_RECEIVE: 'Penerimaan Produksi',
  STOCK_ISSUE: 'Pengeluaran Stok',
  SALE_DEDUCTION: 'Penjualan',
  STOCK_RETURN: 'Pengembalian',
  ADJUSTMENT: 'Koreksi Stok',
};
const MOVE_TONE: Record<string, Tone> = {
  PRODUCTION_RECEIVE: 'success',
  STOCK_ISSUE: 'info',
  SALE_DEDUCTION: 'warning',
  STOCK_RETURN: 'primary',
  ADJUSTMENT: 'danger',
};
const REQ_ACTIVE = ['Submitted', 'Processing', 'Ready'];

function useProducts() {
  const products = useData<Product>(KEYS.products);
  return products;
}
const pName = (products: Product[], id: string) => {
  const p = products.find((x) => x.id === id);
  return p ? `${p.brand} ${p.variant}` : id;
};

// Modal alasan generik (dipakai beberapa modul)
export function ReasonModal({
  open,
  onClose,
  title,
  label,
  confirmText,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  label: string;
  confirmText: string;
  onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal
      open={open}
      onClose={() => {
        setReason('');
        setErr(null);
        onClose();
      }}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Batal</Button>
          <Button variant="danger" onClick={() => {
            if (reason.trim().length < 5) return setErr('Alasan wajib diisi (minimal 5 karakter).');
            onSubmit(reason.trim());
            setReason('');
          }}>
            {confirmText}
          </Button>
        </>
      }
    >
      <Field label={label} required error={err}>
        <TextArea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Tuliskan alasan yang jelas untuk audit" error={!!err} />
      </Field>
    </Modal>
  );
}

// Kartu stok (riwayat pergerakan) untuk produk dan lokasi tertentu
export function StockCardModal({
  productId,
  location,
  salesmanId,
  onClose,
}: {
  productId: string;
  location: 'WAREHOUSE' | 'SALESMAN';
  salesmanId?: string | null;
  onClose: () => void;
}) {
  const products = useProducts();
  const movements = useData<Movement>(KEYS.stockMovements);
  const p = products.find((x) => x.id === productId);
  const rows = useMemo(
    () =>
      movements
        .filter((m) => m.productId === productId && m.location === location && (location === 'WAREHOUSE' || m.salesmanId === salesmanId))
        .sort((a, b) => b.ts.localeCompare(a.ts)),
    [movements, productId, location, salesmanId],
  );
  const columns: Column<Movement>[] = [
    { key: 'ts', header: 'Waktu', cell: (m) => <span className="whitespace-nowrap text-xs">{fmtDateTime(m.ts)}</span> },
    { key: 'type', header: 'Tipe', cell: (m) => <Badge tone={MOVE_TONE[m.type]}>{MOVE_LABEL[m.type]}</Badge> },
    {
      key: 'delta',
      header: 'Perubahan',
      align: 'right',
      cell: (m) => <span className={cx('font-bold', m.delta >= 0 ? 'text-emerald-600' : 'text-rose-600')}>{m.delta >= 0 ? '+' : ''}{m.delta}</span>,
    },
    { key: 'saldo', header: 'Saldo', align: 'right', cell: (m) => <span className="font-semibold">{m.balanceAfter}</span> },
    { key: 'ref', header: 'Referensi', cell: (m) => <span className="font-mono text-xs">{m.refNo}</span> },
    { key: 'user', header: 'Petugas', cell: (m) => <span className="text-xs">{m.userName}</span> },
    { key: 'note', header: 'Keterangan', hideMobile: true, cell: (m) => <span className="block max-w-[220px] truncate text-xs text-slate-500">{m.note}</span> },
  ];
  return (
    <Modal open onClose={onClose} size="xl" title={`Stock Card - ${p ? `${p.brand} ${p.variant}` : productId}`} subtitle={location === 'WAREHOUSE' ? 'Lokasi: Gudang' : 'Lokasi: Stok salesman'}>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(m) => m.id}
        mobileTitle={(m) => `${m.delta >= 0 ? '+' : ''}${m.delta} pack - ${MOVE_LABEL[m.type]}`}
        mobileSubtitle={(m) => fmtDateTime(m.ts)}
        mobileBadge={(m) => <span className="text-xs font-bold text-slate-700">Saldo {m.balanceAfter}</span>}
        searchFields={(m) => `${m.refNo} ${m.note} ${m.userName} ${MOVE_LABEL[m.type]}`}
        searchPlaceholder="Cari referensi atau keterangan..."
        onRefresh={() => {}}
        pageSize={8}
        emptyTitle="Belum ada pergerakan"
        emptyDesc="Pergerakan stok produk ini akan tercatat otomatis."
      />
    </Modal>
  );
}

// ---------- STOK GUDANG ----------
export function StokGudangPage() {
  const { can } = useAuth();
  const products = useProducts();
  const whStock = useData<StockBalance>(KEYS.warehouseStock);
  const threshold = getSettings().lowStockThreshold;
  const [brand, setBrand] = useState('all');
  const [status, setStatus] = useState('all');
  const [card, setCard] = useState<string | null>(null);
  const [adjust, setAdjust] = useState<Product | null>(null);

  const data = useMemo(() => products.map((p) => ({ p, qty: whStock.find((w) => w.productId === p.id)?.qtyPack ?? 0 })), [products, whStock]);
  const stat = (qty: number) => (qty === 0 ? 'Habis' : qty < threshold ? 'Rendah' : 'Normal');
  const rows = data.filter((r) => (brand === 'all' || r.p.brand === brand) && (status === 'all' || (status === 'tersedia' ? r.qty > 0 : status === 'rendah' ? r.qty > 0 && r.qty < threshold : r.qty === 0)));
  const totalPack = data.reduce((s, r) => s + r.qty, 0);
  const totalBatang = data.reduce((s, r) => s + r.qty * r.p.basePerPack, 0);
  const lowCount = data.filter((r) => r.qty > 0 && r.qty < threshold).length;
  const emptyCount = data.filter((r) => r.qty === 0).length;
  const brands = [...new Set(products.map((p) => p.brand))];

  const columns: Column<{ p: Product; qty: number }>[] = [
    { key: 'produk', header: 'Produk', cell: (r) => <div className="min-w-[180px]"><p className="font-semibold text-slate-900">{r.p.brand} {r.p.variant}</p><p className="font-mono text-[11px] text-slate-500">{r.p.sku}</p></div> },
    { key: 'stok', header: 'Stok (Slop & Pack)', cell: (r) => <span className="text-sm font-semibold">{qtyLabel(r.qty, r.p)}</span> },
    { key: 'pack', header: 'Stok Pack', align: 'right', cell: (r) => <span className="font-bold">{angka(r.qty)}</span> },
    { key: 'base', header: 'Total Satuan Dasar', align: 'right', cell: (r) => <span className="text-sm">{angka(r.qty * r.p.basePerPack)} {r.p.baseUnit}</span> },
    { key: 'status', header: 'Indikator', cell: (r) => <StatusBadge status={stat(r.qty)} label={stat(r.qty) === 'Normal' ? 'Normal' : stat(r.qty) === 'Rendah' ? 'Stok Rendah' : 'Habis'} /> },
  ];

  return (
    <>
      <PageHeader title="Stok Gudang" subtitle="Stok hasil produksi yang tersedia di gudang. Stok berubah hanya setelah penerimaan atau serah terima dikonfirmasi." />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Total Stok" value={`${angka(totalPack)} pack`} icon="boxes" tone="primary" />
        <StatCard label="Satuan Dasar" value={`${angka(totalBatang)} batang`} icon="cube" tone="info" />
        <StatCard label="Stok Rendah" value={`${lowCount} produk`} icon="triangle-warning" tone={lowCount ? 'warning' : 'success'} hint={`Ambang ${threshold} pack`} />
        <StatCard label="Stok Habis" value={`${emptyCount} produk`} icon="cross-circle" tone={emptyCount ? 'danger' : 'success'} />
      </div>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.p.id}
        mobileTitle={(r) => `${r.p.brand} ${r.p.variant}`}
        mobileSubtitle={(r) => r.p.sku}
        mobileBadge={(r) => <StatusBadge status={stat(r.qty)} label={stat(r.qty) === 'Normal' ? 'Normal' : stat(r.qty) === 'Rendah' ? 'Rendah' : 'Habis'} />}
        searchFields={(r) => `${r.p.sku} ${r.p.brand} ${r.p.variant}`}
        searchPlaceholder="Cari produk atau SKU..."
        onRefresh={() => {}}
        filters={
          <>
            <Select value={brand} onChange={setBrand} options={[{ value: 'all', label: 'Semua merek' }, ...brands.map((b) => ({ value: b, label: b }))]} className="w-40" />
            <Select value={status} onChange={setStatus} options={[{ value: 'all', label: 'Semua stok' }, { value: 'tersedia', label: 'Tersedia' }, { value: 'rendah', label: 'Stok rendah' }, { value: 'habis', label: 'Habis' }]} className="w-40" />
          </>
        }
        actions={(r) => [
          { label: 'Stock card', icon: 'list-check', onSelect: () => setCard(r.p.id) },
          { label: 'Koreksi stok', icon: 'pencil', hidden: !can('stok.koreksi'), onSelect: () => setAdjust(r.p) },
        ]}
        emptyTitle="Produk belum tersedia"
        emptyDesc="Stok gudang muncul setelah produk ditambahkan dan penerimaan produksi dikonfirmasi."
      />
      {card && <StockCardModal productId={card} location="WAREHOUSE" onClose={() => setCard(null)} />}
      {adjust && <AdjustModal product={adjust} current={data.find((d) => d.p.id === adjust.id)?.qty ?? 0} onClose={() => setAdjust(null)} />}
    </>
  );
}

function AdjustModal({ product, current, onClose }: { product: Product; current: number; onClose: () => void }) {
  const toast = useToast();
  const [qty, setQty] = useState(current);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    if (reason.trim().length < 5) return setErr('Alasan koreksi wajib diisi (minimal 5 karakter).');
    try {
      adjustWarehouseStock(product.id, qty, reason);
      toast.success('Stok dikoreksi', `${product.brand} ${product.variant}: ${current} -> ${qty} pack`);
      onClose();
    } catch (e) {
      toast.error('Koreksi gagal', errorText(e));
    }
  };
  return (
    <Modal open onClose={onClose} title="Koreksi Stok Gudang" subtitle="Hanya Admin. Perubahan tercatat di stock movement dan audit log." size="sm" footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button onClick={submit}>Simpan Koreksi</Button></>}>
      <div className="space-y-4">
        <div className="rounded-xl bg-slate-50 p-3 text-sm">
          <p className="font-semibold">{product.brand} {product.variant}</p>
          <p className="text-xs text-slate-500">Stok saat ini: {current} pack</p>
        </div>
        <Field label="Stok akhir yang benar (pack)" required>
          <QtyInput value={qty} onChange={setQty} min={0} />
        </Field>
        <Field label="Alasan koreksi" required error={err}>
          <TextArea value={reason} onChange={(e) => setReason(e.target.value)} error={!!err} placeholder="Contoh: selisih hasil stock opname fisik" />
        </Field>
      </div>
    </Modal>
  );
}

// ---------- PENERIMAAN PRODUKSI ----------
export function PenerimaanPage() {
  const { can } = useAuth();
  const products = useProducts();
  const receipts = useData<ProductionReceipt>(KEYS.productionReceipts);
  const confirm = useConfirm();
  const toast = useToast();
  const [status, setStatus] = useState('all');
  const [creating, setCreating] = useState(false);
  const [confirming, setConfirming] = useState<ProductionReceipt | null>(null);
  const canEdit = can('produksi.terima');
  const rows = receipts.filter((r) => status === 'all' || r.status === status).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  const today = todayStr();
  const todayIn = receipts.filter((r) => r.date === today && r.status === 'Diterima').reduce((s, r) => s + (r.receivedPack ?? 0), 0);

  const columns: Column<ProductionReceipt>[] = [
    { key: 'no', header: 'No. Penerimaan', cell: (r) => <div><p className="font-mono text-xs font-semibold">{r.no}</p><p className="text-[11px] text-slate-500">Catatan produksi: {r.productionNote}</p></div> },
    { key: 'tgl', header: 'Tanggal', cell: (r) => fmtDate(r.date) },
    { key: 'produk', header: 'Produk', cell: (r) => <span className="font-semibold text-slate-800">{pName(products, r.productId)}</span> },
    { key: 'prod', header: 'Jumlah Produksi', align: 'right', cell: (r) => <span>{angka(r.producedPack)} pack</span> },
    { key: 'rcv', header: 'Diterima Fisik', align: 'right', cell: (r) => <span className="font-bold">{r.receivedPack !== null ? `${angka(r.receivedPack)} pack` : '-'}</span> },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
    { key: 'petugas', header: 'Petugas Gudang', cell: (r) => <span className="text-xs">{r.confirmedByName ?? '-'}</span> },
  ];

  const doConfirm = (r: ProductionReceipt) => setConfirming(r);

  return (
    <>
      <PageHeader title="Penerimaan Produksi" subtitle="Penyerahan hasil produksi dari bagian produksi ke gudang. Stok gudang bertambah setelah penerimaan dikonfirmasi." />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4">
        <StatCard label="Diterima Hari Ini" value={`${angka(todayIn)} pack`} icon="box-check" tone="success" />
        <StatCard label="Menunggu Pemeriksaan" value={`${receipts.filter((r) => r.status === 'Draft').length} penerimaan`} icon="clipboard-list" tone="warning" hint="Status Draft" />
      </div>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.id}
        mobileTitle={(r) => pName(products, r.productId)}
        mobileSubtitle={(r) => `${r.no} - ${fmtDate(r.date)}`}
        mobileBadge={(r) => <StatusBadge status={r.status} />}
        searchFields={(r) => `${r.no} ${r.productionNote} ${pName(products, r.productId)}`}
        searchPlaceholder="Cari no. penerimaan atau catatan produksi..."
        onRefresh={() => {}}
        filters={
          <Select value={status} onChange={setStatus} options={[{ value: 'all', label: 'Semua status' }, { value: 'Draft', label: 'Draft' }, { value: 'Diterima', label: 'Diterima' }]} className="w-40" />
        }
        toolbarExtra={canEdit ? <Button icon="plus" onClick={() => setCreating(true)}>Catat Penerimaan</Button> : undefined}
        actions={(r) => [
          { label: 'Konfirmasi pemeriksaan fisik', icon: 'check-circle', hidden: !canEdit || r.status !== 'Draft', onSelect: () => doConfirm(r) },
        ]}
        emptyTitle="Belum ada penerimaan"
        emptyDesc="Catat penerimaan hasil produksi dari bagian produksi."
        emptyAction={canEdit ? <Button icon="plus" onClick={() => setCreating(true)}>Catat Penerimaan</Button> : undefined}
      />
      {creating && <ReceiptForm onClose={() => setCreating(false)} />}
      {confirming && (
        <ReceiptConfirm receipt={confirming} productName={pName(products, confirming.productId)} onClose={() => setConfirming(null)} onDone={() => toast.success('Stok gudang bertambah', 'Penerimaan produksi telah dikonfirmasi.')} confirmFn={confirm} />
      )}
    </>
  );
}

function ReceiptForm({ onClose }: { onClose: () => void }) {
  const products = useProducts().filter((p) => p.active);
  const toast = useToast();
  const [f, setF] = useState({ date: todayStr(), productId: products[0]?.id ?? '', producedPack: '', productionNote: '', note: '' });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const submit = () => {
    const e: Record<string, string> = {};
    if (!f.date) e.date = 'Tanggal wajib diisi';
    if (!f.productId) e.productId = 'Produk wajib dipilih';
    if (!(Number(f.producedPack) > 0)) e.producedPack = 'Jumlah produksi harus lebih dari 0';
    if (f.productionNote.trim().length < 3) e.productionNote = 'Nomor catatan produksi wajib diisi';
    setErrs(e);
    if (Object.keys(e).length) return;
    try {
      const r = createProductionReceipt({ ...f, producedPack: Number(f.producedPack) });
      toast.success('Penerimaan dicatat sebagai Draft', `${r.no} - lakukan pemeriksaan fisik untuk menambah stok.`);
      onClose();
    } catch (err) {
      toast.error('Penerimaan belum valid', errorText(err));
    }
  };
  return (
    <Modal open onClose={onClose} title="Catat Penerimaan Produksi" subtitle="Status awal Draft. Stok bertambah setelah pemeriksaan fisik dikonfirmasi." footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button icon="check" onClick={submit}>Simpan Draft</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tanggal Penerimaan" required error={errs.date}>
          <DatePicker value={f.date} onChange={(v) => set('date', v)} max={todayStr()} error={!!errs.date} />
        </Field>
        <Field label="Produk" required error={errs.productId}>
          <Select value={f.productId} onChange={(v) => set('productId', v)} searchable options={products.map((p) => ({ value: p.id, label: `${p.brand} ${p.variant}`, sub: p.sku }))} error={!!errs.productId} />
        </Field>
        <Field label="Jumlah Produksi (pack)" required error={errs.producedPack} hint="Sesuai catatan produksi">
          <TextInput type="number" value={f.producedPack} onChange={(e) => set('producedPack', e.target.value)} error={!!errs.producedPack} />
        </Field>
        <Field label="Nomor Catatan Produksi" required error={errs.productionNote}>
          <TextInput value={f.productionNote} onChange={(e) => set('productionNote', e.target.value)} placeholder="BPR-20250101-01" error={!!errs.productionNote} />
        </Field>
        <Field label="Catatan" className="sm:col-span-2">
          <TextArea value={f.note} onChange={(e) => set('note', e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function ReceiptConfirm({
  receipt,
  productName,
  onClose,
  onDone,
  confirmFn,
}: {
  receipt: ProductionReceipt;
  productName: string;
  onClose: () => void;
  onDone: () => void;
  confirmFn: (o: any) => Promise<boolean>;
}) {
  const toast = useToast();
  const [qty, setQty] = useState(receipt.producedPack);
  const [note, setNote] = useState('');
  const submit = async () => {
    if (qty <= 0) return toast.error('Jumlah fisik harus lebih dari 0');
    const ok = await confirmFn({
      title: 'Konfirmasi penerimaan?',
      message: `Stok gudang ${productName} akan bertambah ${qty} pack. Tindakan ini tercatat di stock movement.`,
      confirmText: 'Konfirmasi & Tambah Stok',
      tone: 'primary',
      icon: 'box-check',
    });
    if (!ok) return;
    try {
      confirmProductionReceipt(receipt.id, qty, note);
      onDone();
      onClose();
    } catch (e) {
      toast.error('Konfirmasi gagal', errorText(e));
    }
  };
  return (
    <Modal open onClose={onClose} title="Pemeriksaan Fisik Penerimaan" subtitle={`${receipt.no} - ${productName}`} size="sm" footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button icon="check" onClick={submit}>Konfirmasi</Button></>}>
      <div className="space-y-4">
        <div className="rounded-xl bg-slate-50 p-3 text-sm">
          <p className="text-xs text-slate-500">Jumlah dari bagian produksi</p>
          <p className="font-bold">{angka(receipt.producedPack)} pack</p>
        </div>
        <Field label="Jumlah fisik yang diperiksa (pack)" required hint={qty !== receipt.producedPack ? 'Berbeda dari catatan produksi, selisih akan tercatat di audit.' : undefined}>
          <QtyInput value={qty} onChange={setQty} min={0} />
        </Field>
        <Field label="Catatan pemeriksaan">
          <TextArea value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

// ---------- PERMINTAAN STOK ----------
export function PermintaanPage() {
  const { user } = useAuth();
  if (user?.role === 'salesman') return <SalesmanRequests />;
  return <WarehouseQueue />;
}

function SalesmanRequests() {
  const { salesmanId } = useAuth();
  const products = useProducts();
  const requests = useData<StockRequest>(KEYS.stockRequests);
  const confirm = useConfirm();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState<StockRequest | null>(null);
  const mine = requests.filter((r) => r.salesmanId === salesmanId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const ready = mine.filter((r) => r.status === 'Ready');

  const doConfirm = async (r: StockRequest) => {
    const ok = await confirm({
      title: 'Konfirmasi penerimaan barang?',
      message: `Anda menyatakan barang pada ${r.no} sudah diperiksa secara fisik. Stok akan berpindah dari gudang ke stok Anda.`,
      confirmText: 'Ya, barang sudah diterima',
      tone: 'primary',
      icon: 'check-circle',
    });
    if (!ok) return;
    try {
      confirmStockRequest(r.id);
      toast.success('Pengambilan stok berhasil', `Stok ${r.no} sudah masuk ke stok Anda.`);
    } catch (e) {
      toast.error('Konfirmasi gagal', errorText(e));
    }
  };

  const columns: Column<StockRequest>[] = [
    { key: 'no', header: 'No. Permintaan', cell: (r) => <div><p className="font-mono text-xs font-semibold">{r.no}</p><p className="text-[11px] text-slate-500">{fmtDateTime(r.createdAt)}</p></div> },
    { key: 'produk', header: 'Produk', cell: (r) => <span className="text-xs text-slate-600">{r.items.map((i) => pName(products, i.productId)).join(', ')}</span> },
    { key: 'diminta', header: 'Diminta', align: 'right', cell: (r) => <span className="font-semibold">{angka(r.items.reduce((s, i) => s + i.requestedPack, 0))} pack</span> },
    { key: 'disiapkan', header: 'Disiapkan', align: 'right', cell: (r) => <span>{r.items.some((i) => i.issuedPack !== null) ? `${angka(r.items.reduce((s, i) => s + (i.issuedPack ?? 0), 0))} pack` : '-'}</span> },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  ];

  return (
    <>
      <PageHeader title="Permintaan Stok" subtitle="Ajukan permintaan stok berkali-kali dalam sehari. Stok berpindah hanya setelah barang diserahkan dan Anda konfirmasi." />
      {ready.length > 0 && (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 sm:flex-row sm:items-center sm:justify-between animate-slide-up">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-100 text-amber-700"><Icon name="box-check" /></span>
            <div>
              <p className="text-sm font-bold text-slate-900">{ready.length} permintaan siap diambil</p>
              <p className="text-xs text-slate-600">Periksa barang secara fisik lalu konfirmasi penerimaan.</p>
            </div>
          </div>
          <Button variant="primary" size="sm" onClick={() => setDetail(ready[0])}>Periksa sekarang</Button>
        </div>
      )}
      <DataTable
        rows={mine}
        columns={columns}
        rowKey={(r) => r.id}
        mobileTitle={(r) => r.no}
        mobileSubtitle={(r) => fmtDateTime(r.createdAt)}
        mobileBadge={(r) => <StatusBadge status={r.status} />}
        searchFields={(r) => `${r.no} ${r.status} ${r.items.map((i) => pName(products, i.productId)).join(' ')}`}
        searchPlaceholder="Cari no. permintaan atau produk..."
        onRefresh={() => {}}
        toolbarExtra={<Button icon="plus" onClick={() => setCreating(true)}>Buat Permintaan</Button>}
        onRowClick={(r) => setDetail(r)}
        actions={(r) => [
          { label: 'Lihat detail', icon: 'eye', onSelect: () => setDetail(r) },
          { label: 'Ajukan permintaan', icon: 'paper-plane', hidden: r.status !== 'Draft', onSelect: () => { submitStockRequest(r.id); toast.success('Permintaan diajukan', 'Menunggu diproses gudang.'); } },
          { label: 'Konfirmasi penerimaan', icon: 'check-circle', hidden: r.status !== 'Ready', onSelect: () => doConfirm(r) },
          { label: 'Batalkan permintaan', icon: 'ban', danger: true, hidden: !['Draft', 'Submitted'].includes(r.status), onSelect: () => { cancelStockRequest(r.id); toast.info('Permintaan dibatalkan'); } },
        ]}
        emptyTitle="Belum ada permintaan"
        emptyDesc="Buat permintaan stok untuk produk yang ingin Anda bawa hari ini."
        emptyAction={<Button icon="plus" onClick={() => setCreating(true)}>Buat Permintaan</Button>}
      />
      {creating && <RequestForm onClose={() => setCreating(false)} />}
      {detail && <RequestDetail request={requests.find((r) => r.id === detail.id) ?? detail} onClose={() => setDetail(null)} onConfirm={doConfirm} />}
    </>
  );
}

function RequestForm({ onClose }: { onClose: () => void }) {
  const { salesmanId } = useAuth();
  const products = useProducts().filter((p) => p.active);
  const toast = useToast();
  const [items, setItems] = useState<{ productId: string; qty: number }[]>([{ productId: '', qty: 10 }]);
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const used = new Set(items.map((i) => i.productId));
  const setItem = (idx: number, patch: Partial<{ productId: string; qty: number }>) => setItems((arr) => arr.map((x, i) => (i === idx ? { ...x, ...patch } : x)));

  const save = (submit: boolean) => {
    const valid = items.filter((i) => i.productId && i.qty > 0);
    if (!valid.length) return setErr('Pilih minimal satu produk dengan jumlah lebih dari 0.');
    if (new Set(valid.map((i) => i.productId)).size !== valid.length) return setErr('Produk tidak boleh ganda dalam satu permintaan.');
    try {
      const r = createStockRequest({ items: valid.map((i) => ({ productId: i.productId, requestedPack: i.qty })), notes, submit });
      toast.success(submit ? 'Permintaan diajukan' : 'Draft tersimpan', `${r.no} - ${submit ? 'menunggu diproses gudang' : 'belum dikirim ke gudang'}`);
      onClose();
    } catch (e) {
      toast.error('Permintaan belum valid', errorText(e));
    }
  };

  const heldLabel = (pid: string) => {
    if (!salesmanId || !pid) return '';
    const p = products.find((x) => x.id === pid);
    const q = getSalesmanQty(salesmanId, pid);
    return `Stok dibawa: ${qtyLabel(q, p)}`;
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Buat Permintaan Stok"
      subtitle="Pilih produk dan jumlah pack yang ingin dibawa. Jumlah aktual dapat berbeda jika stok gudang terbatas."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={() => save(false)}>Simpan Draft</Button>
          <Button icon="paper-plane" onClick={() => save(true)}>Ajukan ke Gudang</Button>
        </>
      }
    >
      <div className="space-y-3">
        {items.map((it, idx) => (
          <div key={idx} className="grid items-end gap-3 rounded-xl border border-slate-200 p-3.5 sm:grid-cols-[1fr_200px_auto]">
            <Field label={`Produk ${idx + 1}`} hint={heldLabel(it.productId) || undefined}>
              <Select
                value={it.productId}
                onChange={(v) => setItem(idx, { productId: v })}
                searchable
                placeholder="Pilih produk"
                options={products.map((p) => ({ value: p.id, label: `${p.brand} ${p.variant}`, sub: `${p.sku} - ${qtyLabel(getWarehouseQty(p.id), p)} di gudang`, disabled: used.has(p.id) && it.productId !== p.id }))}
              />
            </Field>
            <Field label="Jumlah (pack)">
              <QtyInput value={it.qty} onChange={(v) => setItem(idx, { qty: v })} min={0} />
            </Field>
            <Button variant="ghost" size="icon" icon="trash" disabled={items.length === 1} onClick={() => setItems((arr) => arr.filter((_, i) => i !== idx))} />
          </div>
        ))}
        <Button variant="outline" size="sm" icon="plus" onClick={() => setItems((arr) => [...arr, { productId: '', qty: 10 }])}>
          Tambah produk
        </Button>
        {err && <p className="text-xs font-medium text-rose-600">{err}</p>}
        <Field label="Catatan untuk gudang" className="pt-2">
          <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Contoh: butuh sebelum jam 10 pagi" />
        </Field>
      </div>
    </Modal>
  );
}

function RequestDetail({ request, onClose, onConfirm }: { request: StockRequest; onClose: () => void; onConfirm: (r: StockRequest) => void }) {
  const products = useProducts();
  const steps = [
    { label: 'Diajukan', at: request.submittedAt ?? request.createdAt },
    { label: 'Diproses gudang', at: request.processedAt },
    { label: 'Siap diambil', at: request.readyAt },
    { label: 'Diterima salesman', at: request.issuedAt },
  ];
  return (
    <Modal open onClose={onClose} title={`Detail ${request.no}`} subtitle={`Status: ${request.status}`} size="lg" footer={
      <>
        <Button variant="secondary" onClick={onClose}>Tutup</Button>
        {request.status === 'Ready' && <Button variant="primary" icon="check-circle" onClick={() => onConfirm(request)}>Konfirmasi Penerimaan</Button>}
      </>
    }>
      <div className="space-y-5">
        <ol className="grid gap-3 sm:grid-cols-4">
          {steps.map((s) => (
            <li key={s.label} className={cx('rounded-xl border p-3', s.at ? 'border-emerald-200 bg-emerald-50/50' : 'border-slate-200 bg-slate-50')}>
              <p className="text-xs font-bold text-slate-800">{s.label}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">{s.at ? fmtDateTime(s.at) : 'Belum'}</p>
            </li>
          ))}
        </ol>
        {request.rejectReason && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">Alasan penolakan: {request.rejectReason}</div>}
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Produk</th>
                <th className="px-4 py-2.5 text-right">Diminta</th>
                <th className="px-4 py-2.5 text-right">Disiapkan</th>
                <th className="px-4 py-2.5 text-right">Stok Gudang</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {request.items.map((i) => {
                const p = products.find((x) => x.id === i.productId);
                return (
                  <tr key={i.productId}>
                    <td className="px-4 py-2.5 font-semibold text-slate-800">{p ? `${p.brand} ${p.variant}` : i.productId}</td>
                    <td className="px-4 py-2.5 text-right">{qtyLabel(i.requestedPack, p)}</td>
                    <td className="px-4 py-2.5 text-right font-bold">{i.issuedPack !== null ? qtyLabel(i.issuedPack, p) : '-'}</td>
                    <td className="px-4 py-2.5 text-right text-xs text-slate-500">{p ? qtyLabel(getWarehouseQty(p.id), p) : '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="grid gap-3 text-xs text-slate-600 sm:grid-cols-2">
          <p>Petugas gudang (penyiapan): <b>{request.processedByName ?? '-'}</b></p>
          <p>Petugas penyerah: <b>{request.deliveredByName ?? '-'}</b></p>
          <p>Salesman penerima: <b>{request.receivedByName ?? '-'}</b></p>
          <p>Catatan: <b>{request.notes || '-'}</b></p>
        </div>
      </div>
    </Modal>
  );
}

function WarehouseQueue() {
  const products = useProducts();
  const requests = useData<StockRequest>(KEYS.stockRequests);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const toast = useToast();
  const [status, setStatus] = useState('active');
  const [sm, setSm] = useState('all');
  const [prepare, setPrepare] = useState<StockRequest | null>(null);
  const [reject, setReject] = useState<StockRequest | null>(null);
  const [detail, setDetail] = useState<StockRequest | null>(null);
  const sName = (id: string) => salesmen.find((s) => s.id === id)?.name ?? '-';
  const rows = requests
    .filter((r) => (status === 'active' ? REQ_ACTIVE.includes(r.status) : status === 'all' || r.status === status))
    .filter((r) => sm === 'all' || r.salesmanId === sm)
    .sort((a, b) => {
      const pa = REQ_ACTIVE.indexOf(a.status);
      const pb = REQ_ACTIVE.indexOf(b.status);
      return (pa < 0 ? 9 : pa) - (pb < 0 ? 9 : pb) || b.createdAt.localeCompare(a.createdAt);
    });

  const counts = {
    submitted: requests.filter((r) => r.status === 'Submitted').length,
    processing: requests.filter((r) => r.status === 'Processing').length,
    ready: requests.filter((r) => r.status === 'Ready').length,
  };

  const columns: Column<StockRequest>[] = [
    { key: 'no', header: 'No. Permintaan', cell: (r) => <div><p className="font-mono text-xs font-semibold">{r.no}</p><p className="text-[11px] text-slate-500">{fmtDateTime(r.submittedAt ?? r.createdAt)}</p></div> },
    { key: 'sm', header: 'Salesman', cell: (r) => <div className="flex items-center gap-2"><Avatar name={sName(r.salesmanId)} size="sm" /><span className="text-sm font-semibold">{sName(r.salesmanId)}</span></div> },
    { key: 'produk', header: 'Produk', cell: (r) => <span className="text-xs text-slate-600">{r.items.map((i) => `${pName(products, i.productId)} (${i.requestedPack})`).join(', ')}</span> },
    { key: 'diminta', header: 'Total Diminta', align: 'right', cell: (r) => <span className="font-semibold">{angka(r.items.reduce((s, i) => s + i.requestedPack, 0))} pack</span> },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  ];

  const run = (fn: () => void, msg: string) => {
    try {
      fn();
      toast.success(msg);
    } catch (e) {
      toast.error('Aksi gagal', errorText(e));
    }
  };

  return (
    <>
      <PageHeader title="Permintaan Stok" subtitle="Antrian permintaan dari salesman. Gudang memeriksa ketersediaan, menyiapkan barang, lalu salesman mengonfirmasi penerimaan." />
      <div className="mb-5 grid grid-cols-3 gap-3">
        <StatCard label="Submitted" value={counts.submitted} icon="paper-plane" tone="info" hint="Perlu diproses" />
        <StatCard label="Processing" value={counts.processing} icon="bars-progress" tone="primary" hint="Sedang disiapkan" />
        <StatCard label="Ready" value={counts.ready} icon="box-check" tone="warning" hint="Menunggu salesman" />
      </div>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.id}
        mobileTitle={(r) => `${r.no}`}
        mobileSubtitle={(r) => `${sName(r.salesmanId)} - ${relative(r.submittedAt ?? r.createdAt)}`}
        mobileBadge={(r) => <StatusBadge status={r.status} />}
        searchFields={(r) => `${r.no} ${sName(r.salesmanId)} ${r.items.map((i) => pName(products, i.productId)).join(' ')}`}
        searchPlaceholder="Cari no. permintaan, salesman, atau produk..."
        onRefresh={() => {}}
        onRowClick={(r) => setDetail(r)}
        filters={
          <>
            <Select value={status} onChange={setStatus} options={[{ value: 'active', label: 'Aktif (belum selesai)' }, { value: 'all', label: 'Semua status' }, { value: 'Submitted', label: 'Submitted' }, { value: 'Processing', label: 'Processing' }, { value: 'Ready', label: 'Ready' }, { value: 'Issued', label: 'Issued' }, { value: 'Rejected', label: 'Rejected' }]} className="w-48" />
            <Select value={sm} onChange={setSm} options={[{ value: 'all', label: 'Semua salesman' }, ...salesmen.map((s) => ({ value: s.id, label: s.name }))]} className="w-44" />
          </>
        }
        actions={(r) => [
          { label: 'Lihat detail', icon: 'eye', onSelect: () => setDetail(r) },
          { label: 'Proses permintaan', icon: 'bars-progress', hidden: r.status !== 'Submitted', onSelect: () => run(() => startProcessing(r.id), 'Permintaan sedang diproses') },
          { label: 'Siapkan barang', icon: 'box-check', hidden: !['Submitted', 'Processing'].includes(r.status), onSelect: () => setPrepare(r) },
          { label: 'Tolak permintaan', icon: 'cross-circle', danger: true, hidden: !['Submitted', 'Processing'].includes(r.status), onSelect: () => setReject(r) },
        ]}
        emptyTitle="Tidak ada permintaan aktif"
        emptyDesc="Permintaan baru dari salesman akan muncul di antrian ini."
      />
      {prepare && <PrepareModal request={prepare} onClose={() => setPrepare(null)} />}
      {reject && (
        <ReasonModal open onClose={() => setReject(null)} title="Tolak Permintaan Stok" label="Alasan penolakan" confirmText="Tolak Permintaan" onSubmit={(reason) => { run(() => rejectStockRequest(reject.id, reason), 'Permintaan ditolak'); setReject(null); }} />
      )}
      {detail && <RequestDetail request={requests.find((r) => r.id === detail.id) ?? detail} onClose={() => setDetail(null)} onConfirm={() => {}} />}
    </>
  );
}

function PrepareModal({ request, onClose }: { request: StockRequest; onClose: () => void }) {
  const products = useProducts();
  const toast = useToast();
  const [qty, setQty] = useState<Record<string, number>>(() =>
    Object.fromEntries(request.items.map((i) => [i.productId, Math.min(i.requestedPack, getWarehouseQty(i.productId))])),
  );
  const submit = () => {
    try {
      prepareStockRequest(request.id, qty);
      toast.success('Barang siap diambil', `${request.no} telah disiapkan. Salesman akan diberi notifikasi.`);
      onClose();
    } catch (e) {
      toast.error('Penyiapan gagal', errorText(e));
    }
  };
  const short = request.items.some((i) => (qty[i.productId] ?? 0) < i.requestedPack);
  return (
    <Modal open onClose={onClose} title="Siapkan Barang" subtitle={`${request.no} - Jumlah aktual dapat lebih kecil dari permintaan jika stok terbatas.`} size="lg" footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button icon="box-check" onClick={submit}>Tandai Siap Diambil</Button></>}>
      <div className="space-y-3">
        {request.items.map((i) => {
          const p = products.find((x) => x.id === i.productId);
          const avail = getWarehouseQty(i.productId);
          const v = qty[i.productId] ?? 0;
          return (
            <div key={i.productId} className="grid items-center gap-3 rounded-xl border border-slate-200 p-3.5 sm:grid-cols-[1fr_auto_170px]">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-800">{p ? `${p.brand} ${p.variant}` : i.productId}</p>
                <p className="text-xs text-slate-500">
                  Diminta {i.requestedPack} pack - Stok gudang {avail} pack
                </p>
                {avail < i.requestedPack && <p className="mt-1 text-[11px] font-semibold text-amber-600">Stok terbatas</p>}
              </div>
              <Badge tone={v >= i.requestedPack ? 'success' : v > 0 ? 'warning' : 'danger'}>{v >= i.requestedPack ? 'Lengkap' : v > 0 ? 'Sebagian' : 'Kosong'}</Badge>
              <QtyInput value={v} onChange={(n) => setQty((q) => ({ ...q, [i.productId]: Math.min(n, i.requestedPack, avail) }))} min={0} max={Math.min(i.requestedPack, avail)} />
            </div>
          );
        })}
        {short && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-700">Beberapa produk disiapkan lebih sedikit dari permintaan karena stok gudang terbatas.</p>}
      </div>
    </Modal>
  );
}

// ---------- PENGELUARAN STOK ----------
export function PengeluaranPage() {
  const { user, salesmanId } = useAuth();
  const products = useProducts();
  const requests = useData<StockRequest>(KEYS.stockRequests);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const isSalesman = user?.role === 'salesman';
  const [sm, setSm] = useState('all');
  const sName = (id: string) => salesmen.find((s) => s.id === id)?.name ?? '-';
  const base = requests.filter((r) => r.status === 'Issued' && (!isSalesman || r.salesmanId === salesmanId));
  const rows = base.filter((r) => sm === 'all' || r.salesmanId === sm).sort((a, b) => (b.issuedAt ?? '').localeCompare(a.issuedAt ?? ''));
  const today = todayStr();
  const todayPack = base.filter((r) => (r.issuedAt ?? '').slice(0, 10) === today).reduce((s, r) => s + r.items.reduce((x, i) => x + (i.issuedPack ?? 0), 0), 0);
  const columns: Column<StockRequest>[] = [
    { key: 'no', header: 'No. Pengeluaran', cell: (r) => <div><p className="font-mono text-xs font-semibold">{r.no}</p><p className="text-[11px] text-slate-500">{fmtDateTime(r.issuedAt)}</p></div> },
    { key: 'sm', header: 'Salesman', cell: (r) => <span className="text-sm font-semibold">{sName(r.salesmanId)}</span> },
    { key: 'produk', header: 'Produk Diserahkan', cell: (r) => <span className="text-xs text-slate-600">{r.items.filter((i) => (i.issuedPack ?? 0) > 0).map((i) => `${pName(products, i.productId)} (${i.issuedPack})`).join(', ')}</span> },
    { key: 'total', header: 'Total Pack', align: 'right', cell: (r) => <span className="font-bold">{angka(r.items.reduce((s, i) => s + (i.issuedPack ?? 0), 0))}</span> },
    { key: 'penyerah', header: 'Diserahkan Oleh', hideMobile: true, cell: (r) => <span className="text-xs">{r.deliveredByName ?? '-'}</span> },
    { key: 'penerima', header: 'Diterima Oleh', hideMobile: true, cell: (r) => <span className="text-xs">{r.receivedByName ?? '-'}</span> },
  ];
  return (
    <>
      <PageHeader title="Pengeluaran Stok" subtitle="Histori barang yang diserahkan dari gudang ke salesman. Setiap pengambilan memiliki nomor transaksi unik." />
      <div className="mb-5 grid grid-cols-2 gap-3">
        <StatCard label="Pengeluaran Hari Ini" value={`${angka(todayPack)} pack`} icon="truck-side" tone="info" />
        <StatCard label="Total Pengambilan" value={`${base.length} transaksi`} icon="receipt" tone="primary" />
      </div>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.id}
        mobileTitle={(r) => sName(r.salesmanId)}
        mobileSubtitle={(r) => `${r.no} - ${fmtDateTime(r.issuedAt)}`}
        mobileBadge={(r) => <span className="text-xs font-bold">{angka(r.items.reduce((s, i) => s + (i.issuedPack ?? 0), 0))} pack</span>}
        searchFields={(r) => `${r.no} ${sName(r.salesmanId)} ${r.items.map((i) => pName(products, i.productId)).join(' ')}`}
        searchPlaceholder="Cari no. pengeluaran, salesman, atau produk..."
        onRefresh={() => {}}
        filters={!isSalesman ? <Select value={sm} onChange={setSm} options={[{ value: 'all', label: 'Semua salesman' }, ...salesmen.map((s) => ({ value: s.id, label: s.name }))]} className="w-44" /> : undefined}
        emptyTitle="Belum ada pengeluaran"
        emptyDesc="Pengeluaran stok muncul setelah salesman mengonfirmasi penerimaan barang."
      />
    </>
  );
}

// ---------- PENGEMBALIAN STOK ----------
export function PengembalianPage() {
  const { user, salesmanId } = useAuth();
  const products = useProducts();
  const returns = useData<StockReturn>(KEYS.stockReturns);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const stock = useData<SalesmanStock>(KEYS.salesmanStock);
  const toast = useToast();
  const isSalesman = user?.role === 'salesman';
  const [status, setStatus] = useState('all');
  const [creating, setCreating] = useState(false);
  const [verify, setVerify] = useState<StockReturn | null>(null);
  const [reject, setReject] = useState<StockReturn | null>(null);
  const sName = (id: string) => salesmen.find((s) => s.id === id)?.name ?? '-';
  const base = returns.filter((r) => !isSalesman || r.salesmanId === salesmanId);
  const rows = base.filter((r) => status === 'all' || r.status === status).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  const held = stock.filter((s) => s.salesmanId === salesmanId && s.qtyPack > 0).length;

  const columns: Column<StockReturn>[] = [
    { key: 'no', header: 'No. Pengembalian', cell: (r) => <div><p className="font-mono text-xs font-semibold">{r.no}</p><p className="text-[11px] text-slate-500">{fmtDateTime(r.submittedAt)}</p></div> },
    { key: 'sm', header: 'Salesman', cell: (r) => <span className="text-sm font-semibold">{sName(r.salesmanId)}</span> },
    { key: 'produk', header: 'Produk', cell: (r) => <span className="text-xs text-slate-600">{r.items.map((i) => `${pName(products, i.productId)} (${i.qtyPack})`).join(', ')}</span> },
    { key: 'diajukan', header: 'Diajukan', align: 'right', cell: (r) => <span className="font-semibold">{angka(r.items.reduce((s, i) => s + i.qtyPack, 0))} pack</span> },
    { key: 'diterima', header: 'Diterima Gudang', align: 'right', cell: (r) => <span>{r.status === 'Confirmed' ? `${angka(r.items.reduce((s, i) => s + (i.receivedPack ?? 0), 0))} pack` : '-'}</span> },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  ];

  const doVerify = (r: StockReturn) => setVerify(r);

  return (
    <>
      <PageHeader
        title="Pengembalian Stok"
        subtitle={isSalesman ? 'Kembalikan seluruh sisa stok di akhir hari. Stok yang sedang diajukan tidak dapat dijual.' : 'Verifikasi fisik pengembalian stok dari salesman. Stok gudang bertambah setelah dikonfirmasi.'}
      />
      {isSalesman && held > 0 && (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-navy-100 bg-navy-50/50 p-4 sm:flex-row sm:items-center sm:justify-between animate-slide-up">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-navy-700 shadow-sm"><Icon name="cube" /></span>
            <p className="text-sm text-slate-700">Anda masih membawa stok untuk <b>{held} produk</b>. Pastikan seluruhnya dikembalikan sebelum closing.</p>
          </div>
          <Button size="sm" icon="undo" onClick={() => setCreating(true)}>Kembalikan Stok</Button>
        </div>
      )}
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.id}
        mobileTitle={(r) => sName(r.salesmanId)}
        mobileSubtitle={(r) => `${r.no} - ${fmtDateTime(r.submittedAt)}`}
        mobileBadge={(r) => <StatusBadge status={r.status} />}
        searchFields={(r) => `${r.no} ${sName(r.salesmanId)} ${r.items.map((i) => pName(products, i.productId)).join(' ')}`}
        searchPlaceholder="Cari no. pengembalian atau produk..."
        onRefresh={() => {}}
        filters={
          <Select value={status} onChange={setStatus} options={[{ value: 'all', label: 'Semua status' }, { value: 'Submitted', label: 'Menunggu verifikasi' }, { value: 'Confirmed', label: 'Dikonfirmasi' }, { value: 'Rejected', label: 'Ditolak' }]} className="w-48" />
        }
        toolbarExtra={isSalesman ? <Button icon="undo" onClick={() => setCreating(true)}>Ajukan Pengembalian</Button> : undefined}
        actions={(r) => [
          { label: 'Verifikasi fisik', icon: 'check-circle', hidden: isSalesman || r.status !== 'Submitted', onSelect: () => doVerify(r) },
          { label: 'Tolak pengembalian', icon: 'cross-circle', danger: true, hidden: isSalesman || r.status !== 'Submitted', onSelect: () => setReject(r) },
        ]}
        emptyTitle="Belum ada pengembalian"
        emptyDesc={isSalesman ? 'Ajukan pengembalian sisa stok di akhir hari.' : 'Pengembalian dari salesman akan muncul di sini.'}
        emptyAction={isSalesman ? <Button icon="undo" onClick={() => setCreating(true)}>Ajukan Pengembalian</Button> : undefined}
      />
      {creating && <ReturnForm onClose={() => setCreating(false)} />}
      {verify && <VerifyReturn record={verify} onClose={() => setVerify(null)} />}
      {reject && (
        <ReasonModal open onClose={() => setReject(null)} title="Tolak Pengembalian" label="Alasan penolakan" confirmText="Tolak" onSubmit={(reason) => { try { rejectStockReturn(reject.id, reason); toast.info('Pengembalian ditolak'); } catch (e) { toast.error('Gagal', errorText(e)); } setReject(null); }} />
      )}
    </>
  );
}

function ReturnForm({ onClose }: { onClose: () => void }) {
  const { salesmanId } = useAuth();
  const products = useProducts();
  const toast = useToast();
  const held = products.map((p) => ({ p, avail: salesmanId ? getSalesmanAvailable(salesmanId, p.id) : 0, pending: salesmanId ? getPendingReturnQty(salesmanId, p.id) : 0 })).filter((x) => x.avail > 0);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const total = Object.values(qty).reduce((s, v) => s + v, 0);
  const submit = () => {
    const items = Object.entries(qty).filter(([, v]) => v > 0).map(([productId, qtyPack]) => ({ productId, qtyPack }));
    if (!items.length) return setErr('Masukkan jumlah pengembalian minimal untuk satu produk.');
    try {
      const r = createStockReturn({ items, note });
      toast.success('Pengembalian diajukan', `${r.no} - menunggu verifikasi gudang.`);
      onClose();
    } catch (e) {
      setErr(errorText(e));
    }
  };
  return (
    <Modal open onClose={onClose} title="Ajukan Pengembalian Stok" subtitle="Input jumlah barang yang dikembalikan. Stok salesman berkurang setelah gudang mengonfirmasi." size="lg" footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button icon="undo" onClick={submit} disabled={total === 0}>Ajukan ({total} pack)</Button></>}>
      {held.length === 0 ? (
        <EmptyState icon="cube" title="Tidak ada stok yang dibawa" description="Seluruh stok Anda sudah dikembalikan atau belum pernah diambil." />
      ) : (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button size="sm" variant="outline" onClick={() => setQty(Object.fromEntries(held.map((h) => [h.p.id, h.avail])))}>Kembalikan semua</Button>
          </div>
          {held.map((h) => (
            <div key={h.p.id} className="grid items-center gap-3 rounded-xl border border-slate-200 p-3.5 sm:grid-cols-[1fr_auto_170px]">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-800">{h.p.brand} {h.p.variant}</p>
                <p className="text-xs text-slate-500">Tersedia {h.avail} pack{h.pending ? ` - ${h.pending} sedang diajukan` : ''}</p>
              </div>
              <span className="text-xs text-slate-400 sm:text-right">maks. {h.avail}</span>
              <QtyInput value={qty[h.p.id] ?? 0} onChange={(v) => setQty((q) => ({ ...q, [h.p.id]: Math.min(v, h.avail) }))} min={0} max={h.avail} />
            </div>
          ))}
          <Field label="Catatan pengembalian" error={err}>
            <TextArea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opsional" />
          </Field>
        </div>
      )}
    </Modal>
  );
}

function VerifyReturn({ record, onClose }: { record: StockReturn; onClose: () => void }) {
  const products = useProducts();
  const toast = useToast();
  const [recv, setRecv] = useState<Record<string, number>>(() => Object.fromEntries(record.items.map((i) => [i.productId, i.qtyPack])));
  const [note, setNote] = useState('');
  const submit = () => {
    try {
      confirmStockReturn(record.id, recv, note);
      toast.success('Pengembalian dikonfirmasi', 'Stok gudang bertambah dan stok salesman berkurang.');
      onClose();
    } catch (e) {
      toast.error('Verifikasi gagal', errorText(e));
    }
  };
  return (
    <Modal open onClose={onClose} title="Verifikasi Pengembalian" subtitle={`${record.no} - periksa jumlah fisik barang`} size="lg" footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button icon="check" onClick={submit}>Konfirmasi Penerimaan</Button></>}>
      <div className="space-y-3">
        {record.items.map((i) => {
          const p = products.find((x) => x.id === i.productId);
          const v = recv[i.productId] ?? i.qtyPack;
          return (
            <div key={i.productId} className="grid items-center gap-3 rounded-xl border border-slate-200 p-3.5 sm:grid-cols-[1fr_auto_170px]">
              <div>
                <p className="text-sm font-semibold text-slate-800">{p ? `${p.brand} ${p.variant}` : i.productId}</p>
                <p className="text-xs text-slate-500">Diajukan {i.qtyPack} pack</p>
              </div>
              {v !== i.qtyPack && <Badge tone="warning">Selisih {i.qtyPack - v}</Badge>}
              <QtyInput value={v} onChange={(n) => setRecv((r) => ({ ...r, [i.productId]: Math.min(n, i.qtyPack) }))} min={0} max={i.qtyPack} />
            </div>
          );
        })}
        <Field label="Catatan pemeriksaan">
          <TextArea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opsional, misalnya kondisi barang" />
        </Field>
      </div>
    </Modal>
  );
}

// ---------- STOCK MOVEMENT ----------
export function MovementPage() {
  const { user, salesmanId } = useAuth();
  const products = useProducts();
  const movements = useData<Movement>(KEYS.stockMovements);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const isSalesman = user?.role === 'salesman';
  const [type, setType] = useState('all');
  const [loc, setLoc] = useState('all');
  const [prod, setProd] = useState('all');
  const [sm, setSm] = useState('all');
  const sName = (id: string | null) => salesmen.find((s) => s.id === id)?.name ?? '-';
  const base = useMemo(() => movements.filter((m) => !isSalesman || m.salesmanId === salesmanId).sort((a, b) => b.ts.localeCompare(a.ts)), [movements, isSalesman, salesmanId]);
  const rows = base.filter((m) => (type === 'all' || m.type === type) && (loc === 'all' || m.location === loc) && (prod === 'all' || m.productId === prod) && (sm === 'all' || m.salesmanId === sm));
  const columns: Column<Movement>[] = [
    { key: 'ts', header: 'Waktu', cell: (m) => <span className="whitespace-nowrap text-xs">{fmtDateTime(m.ts)}</span> },
    { key: 'type', header: 'Tipe', cell: (m) => <Badge tone={MOVE_TONE[m.type]}>{MOVE_LABEL[m.type]}</Badge> },
    { key: 'produk', header: 'Produk', cell: (m) => <span className="text-sm font-semibold">{pName(products, m.productId)}</span> },
    { key: 'lokasi', header: 'Lokasi', cell: (m) => <span className="text-xs">{m.location === 'WAREHOUSE' ? 'Gudang' : `Salesman: ${sName(m.salesmanId)}`}</span> },
    { key: 'delta', header: 'Perubahan', align: 'right', cell: (m) => <span className={cx('font-bold', m.delta >= 0 ? 'text-emerald-600' : 'text-rose-600')}>{m.delta >= 0 ? '+' : ''}{m.delta}</span> },
    { key: 'saldo', header: 'Saldo', align: 'right', cell: (m) => <span className="font-semibold">{m.balanceAfter}</span> },
    { key: 'ref', header: 'Referensi', hideMobile: true, cell: (m) => <span className="font-mono text-xs">{m.refNo}</span> },
    { key: 'user', header: 'Petugas', hideMobile: true, cell: (m) => <span className="text-xs">{m.userName}</span> },
  ];
  return (
    <>
      <PageHeader title="Stock Movement" subtitle="Histori seluruh pergerakan stok: penerimaan produksi, pengeluaran, penjualan, pengembalian, dan koreksi. Histori tidak dapat diubah diam-diam." />
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(m) => m.id}
        mobileTitle={(m) => pName(products, m.productId)}
        mobileSubtitle={(m) => `${MOVE_LABEL[m.type]} - ${fmtDateTime(m.ts)}`}
        mobileBadge={(m) => <span className={cx('text-sm font-extrabold', m.delta >= 0 ? 'text-emerald-600' : 'text-rose-600')}>{m.delta >= 0 ? '+' : ''}{m.delta}</span>}
        searchFields={(m) => `${m.refNo} ${m.note} ${pName(products, m.productId)} ${m.userName} ${sName(m.salesmanId)}`}
        searchPlaceholder="Cari referensi, produk, atau petugas..."
        onRefresh={() => {}}
        filters={
          <>
            <Select value={type} onChange={setType} options={[{ value: 'all', label: 'Semua tipe' }, ...Object.entries(MOVE_LABEL).map(([k, v]) => ({ value: k, label: v }))]} className="w-48" />
            {!isSalesman && <Select value={loc} onChange={setLoc} options={[{ value: 'all', label: 'Semua lokasi' }, { value: 'WAREHOUSE', label: 'Gudang' }, { value: 'SALESMAN', label: 'Salesman' }]} className="w-36" />}
            <Select value={prod} onChange={setProd} options={[{ value: 'all', label: 'Semua produk' }, ...products.map((p) => ({ value: p.id, label: `${p.brand} ${p.variant}` }))]} className="w-44" />
            {!isSalesman && <Select value={sm} onChange={setSm} options={[{ value: 'all', label: 'Semua salesman' }, ...salesmen.map((s) => ({ value: s.id, label: s.name }))]} className="w-44" />}
          </>
        }
        emptyTitle="Belum ada pergerakan stok"
        emptyDesc="Setiap penerimaan, pengeluaran, penjualan, dan pengembalian akan tercatat di sini."
      />
    </>
  );
}

// ---------- STOK SAYA (SALESMAN) ----------
export function StokSayaPage() {
  const { salesmanId } = useAuth();
  const products = useProducts();
  const stock = useData<SalesmanStock>(KEYS.salesmanStock);
  const movements = useData<Movement>(KEYS.stockMovements);
  const [card, setCard] = useState<string | null>(null);
  const today = todayStr();
  const sid = salesmanId ?? '';
  const data = products
    .filter((p) => p.active)
    .map((p) => {
      const qty = stock.find((s) => s.salesmanId === sid && s.productId === p.id)?.qtyPack ?? 0;
      const todays = movements.filter((m) => m.location === 'SALESMAN' && m.salesmanId === sid && m.productId === p.id && m.date === today);
      const masuk = todays.filter((m) => m.type === 'STOCK_ISSUE').reduce((s, m) => s + m.delta, 0);
      const terjual = -todays.filter((m) => m.type === 'SALE_DEDUCTION').reduce((s, m) => s + m.delta, 0);
      const kembali = -todays.filter((m) => m.type === 'STOCK_RETURN').reduce((s, m) => s + m.delta, 0);
      return { p, qty, awal: balanceBeforeDate('SALESMAN', sid, p.id, today), masuk, terjual, kembali, tersedia: getSalesmanAvailable(sid, p.id), pending: getPendingReturnQty(sid, p.id) };
    });
  const totalQty = data.reduce((s, d) => s + d.qty, 0);
  const totalAvail = data.reduce((s, d) => s + d.tersedia, 0);
  const totalPending = data.reduce((s, d) => s + d.pending, 0);
  const columns: Column<(typeof data)[number]>[] = [
    { key: 'produk', header: 'Produk', cell: (d) => <div><p className="font-semibold text-slate-900">{d.p.brand} {d.p.variant}</p><p className="font-mono text-[11px] text-slate-500">{d.p.sku}</p></div> },
    { key: 'awal', header: 'Stok Awal Hari Ini', align: 'right', cell: (d) => <span>{d.awal}</span> },
    { key: 'masuk', header: 'Total Masuk', align: 'right', cell: (d) => <span className="font-semibold text-emerald-600">+{d.masuk}</span> },
    { key: 'terjual', header: 'Terjual', align: 'right', cell: (d) => <span className="font-semibold text-rose-600">-{d.terjual}</span> },
    { key: 'kembali', header: 'Kembali', align: 'right', cell: (d) => <span className="font-semibold text-navy-700">-{d.kembali}</span> },
    { key: 'qty', header: 'Stok Saat Ini', align: 'right', cell: (d) => <span className="font-bold">{d.qty}</span> },
    { key: 'tersedia', header: 'Tersedia Dijual', align: 'right', cell: (d) => <div className="text-right"><span className="font-extrabold text-slate-900">{d.tersedia}</span>{d.pending > 0 && <p className="text-[10px] text-amber-600">{d.pending} menunggu gudang</p>}</div> },
  ];
  return (
    <>
      <PageHeader title="Stok Saya" subtitle="Stok yang Anda bawa dari gudang. Penjualan mengurangi stok; pengembalian mengurangi stok setelah diverifikasi gudang." />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard label="Total Stok Dibawa" value={`${angka(totalQty)} pack`} icon="cube" tone="primary" hint={`${qtyLabel(totalQty, undefined)}`} />
        <StatCard label="Tersedia untuk Dijual" value={`${angka(totalAvail)} pack`} icon="check-circle" tone="success" />
        <StatCard label="Menunggu Verifikasi Gudang" value={`${angka(totalPending)} pack`} icon="clipboard-list" tone={totalPending ? 'warning' : 'success'} />
      </div>
      <DataTable
        rows={data}
        columns={columns}
        rowKey={(d) => d.p.id}
        mobileTitle={(d) => `${d.p.brand} ${d.p.variant}`}
        mobileSubtitle={(d) => d.p.sku}
        mobileBadge={(d) => <span className="text-sm font-extrabold text-slate-900">{d.tersedia}</span>}
        searchFields={(d) => `${d.p.sku} ${d.p.brand} ${d.p.variant}`}
        searchPlaceholder="Cari produk..."
        onRefresh={() => {}}
        actions={(d) => [{ label: 'Riwayat stok', icon: 'list-check', onSelect: () => setCard(d.p.id) }]}
        emptyTitle="Belum ada stok"
        emptyDesc="Ajukan permintaan stok ke gudang untuk mulai membawa barang."
      />
      {card && <StockCardModal productId={card} location="SALESMAN" salesmanId={salesmanId} onClose={() => setCard(null)} />}
    </>
  );
}

export { getSalesmanIdFor, Icon, EmptyState, Card, CardHeader, ProgressBar, Button as _B, TextInput as _T, useConfirm as _c, ProgressBar as _pb, fmtDate as _fd, todayStr as _t, relative as _r, cx as _cx, useConfirm as _uc, getSettings as _gs, getWarehouseQty as _gwq };
