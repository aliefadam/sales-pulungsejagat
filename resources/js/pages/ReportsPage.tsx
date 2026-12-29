import { useMemo, useState } from 'react';
import { useData } from '../hooks/useData';
import { KEYS } from '../lib/storage';
import { Button, Card, Icon, PageHeader, StatCard, StatusBadge, cx, useToast } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';
import { DatePicker, Select } from '../components/forms';
import type { Deposit, Movement, Outlet, Payment, Product, ProductionReceipt, Receivable, Sale, Salesman, SalesmanStock, StockBalance, StockRequest, StockReturn, Target, Territory, Visit, WorkSession, TrackPoint } from '../types';
import { addDays, angka, downloadCsv, fmtDate, fmtDateTime, pct, rupiah, todayStr } from '../lib/utils';
import { salesSlopOn, targetFor } from '../services/field';
import { expectedCollection } from '../services/sales';
import { getWarehouseQty, getSalesmanAvailable } from '../services/inventory';

type FilterKey = 'date' | 'sm' | 'outlet' | 'product' | 'wilayah' | 'status';
interface Filters {
  from: string;
  to: string;
  sm: string;
  outlet: string;
  product: string;
  wilayah: string;
  status: string;
}
type Fmt = 'rp' | 'num' | 'text' | 'date' | 'status';
interface Col {
  key: string;
  label: string;
  fmt?: Fmt;
}
interface Built {
  columns: Col[];
  rows: Record<string, any>[];
  summary: { label: string; value: string }[];
}
interface Ctx {
  sales: Sale[];
  payments: Payment[];
  receivables: Receivable[];
  deposits: Deposit[];
  salesmen: Salesman[];
  outlets: Outlet[];
  products: Product[];
  territories: Territory[];
  smStock: SalesmanStock[];
  receipts: ProductionReceipt[];
  requests: StockRequest[];
  returns: StockReturn[];
  visits: Visit[];
  sessions: WorkSession[];
  points: TrackPoint[];
  targets: Target[];
}
interface ReportDef {
  key: string;
  label: string;
  icon: string;
  desc: string;
  uses: FilterKey[];
  statusOpts?: { value: string; label: string }[];
  build: (c: Ctx, f: Filters) => Built;
}

const inRange = (d: string, f: Filters) => d >= f.from && d <= f.to;
const smOk = (id: string, f: Filters) => f.sm === 'all' || id === f.sm;
const outOk = (id: string, f: Filters) => f.outlet === 'all' || id === f.outlet;
const prodOk = (id: string, f: Filters) => f.product === 'all' || id === f.product;
const terrOfSm = (c: Ctx, id: string) => c.salesmen.find((s) => s.id === id)?.territoryId;
const wilOk = (c: Ctx, salesmanId: string, f: Filters) => f.wilayah === 'all' || terrOfSm(c, salesmanId) === f.wilayah;

const REPORTS: ReportDef[] = [
  {
    key: 'penjualan',
    label: 'Laporan Penjualan',
    icon: 'receipt',
    desc: 'Seluruh transaksi valid beserta pembayaran dan sisa piutang.',
    uses: ['date', 'sm', 'outlet', 'product', 'wilayah'],
    build: (c, f) => {
      const sm = (id: string) => c.salesmen.find((s) => s.id === id)?.name ?? '-';
      const out = (id: string) => c.outlets.find((o) => o.id === id)?.name ?? '-';
      const pn = (id: string) => c.products.find((p) => p.id === id)?.variant ?? id;
      const rows = c.sales
        .filter((s) => s.status !== 'Dibatalkan' && inRange(s.date, f) && smOk(s.salesmanId, f) && outOk(s.outletId, f) && wilOk(c, s.salesmanId, f) && (f.product === 'all' || s.items.some((i) => prodOk(i.productId, f))))
        .map((s) => ({ tgl: s.date, no: s.no, salesman: sm(s.salesmanId), outlet: out(s.outletId), produk: s.items.map((i) => pn(i.productId)).join(', '), total: s.total, dibayar: s.paid, sisa: s.balance, status: s.status }));
      const total = rows.reduce((a, r) => a + r.total, 0);
      return {
        columns: [
          { key: 'tgl', label: 'Tanggal', fmt: 'date' },
          { key: 'no', label: 'No. Transaksi' },
          { key: 'salesman', label: 'Salesman' },
          { key: 'outlet', label: 'Outlet' },
          { key: 'produk', label: 'Produk' },
          { key: 'total', label: 'Total', fmt: 'rp' },
          { key: 'dibayar', label: 'Dibayar', fmt: 'rp' },
          { key: 'sisa', label: 'Sisa', fmt: 'rp' },
          { key: 'status', label: 'Status', fmt: 'status' },
        ],
        rows,
        summary: [
          { label: 'Omzet', value: rupiah(total) },
          { label: 'Transaksi', value: `${rows.length}` },
          { label: 'Sisa piutang', value: rupiah(rows.reduce((a, r) => a + r.sisa, 0)) },
        ],
      };
    },
  },
  {
    key: 'produk',
    label: 'Penjualan per Produk',
    icon: 'box',
    desc: 'Total jumlah slop, pack, dan nilai penjualan per merek dan varian.',
    uses: ['date', 'sm', 'product', 'wilayah'],
    build: (c, f) => {
      const agg = new Map<string, { slop: number; pack: number; nilai: number }>();
      c.sales
        .filter((s) => s.status !== 'Dibatalkan' && inRange(s.date, f) && smOk(s.salesmanId, f) && wilOk(c, s.salesmanId, f))
        .forEach((s) =>
          s.items
            .filter((i) => prodOk(i.productId, f))
            .forEach((i) => {
              const p = c.products.find((x) => x.id === i.productId);
              const cur = agg.get(i.productId) ?? { slop: 0, pack: 0, nilai: 0 };
              cur.pack += i.qtyPack;
              cur.slop += i.qtyPack / (p?.packPerSlop ?? 10);
              cur.nilai += i.subtotal;
              agg.set(i.productId, cur);
            }),
        );
      const rows = [...agg.entries()].map(([pid, v]) => {
        const p = c.products.find((x) => x.id === pid);
        return { produk: `${p?.brand ?? ''} ${p?.variant ?? pid}`, sku: p?.sku ?? '-', slop: +v.slop.toFixed(2), pack: v.pack, nilai: v.nilai };
      });
      return {
        columns: [
          { key: 'produk', label: 'Produk' },
          { key: 'sku', label: 'SKU' },
          { key: 'slop', label: 'Slop', fmt: 'num' },
          { key: 'pack', label: 'Pack', fmt: 'num' },
          { key: 'nilai', label: 'Nilai Penjualan', fmt: 'rp' },
        ],
        rows,
        summary: [
          { label: 'Total slop', value: `${angka(rows.reduce((a, r) => a + r.slop, 0), 1)} slop` },
          { label: 'Total nilai', value: rupiah(rows.reduce((a, r) => a + r.nilai, 0)) },
        ],
      };
    },
  },
  {
    key: 'salesman',
    label: 'Penjualan per Salesman',
    icon: 'user',
    desc: 'Omzet, slop, dan pembayaran yang dibedakan antara penjualan baru dan penagihan.',
    uses: ['date', 'sm', 'wilayah'],
    build: (c, f) => {
      const rows = c.salesmen
        .filter((s) => smOk(s.id, f) && wilOk(c, s.id, f))
        .map((s) => {
          const sales = c.sales.filter((x) => x.salesmanId === s.id && x.status !== 'Dibatalkan' && inRange(x.date, f));
          const pays = c.payments.filter((p) => p.salesmanId === s.id && inRange(p.date, f));
          const slop = sales.reduce((a, x) => a + x.items.reduce((b, i) => b + i.qtyPack / (c.products.find((p) => p.id === i.productId)?.packPerSlop ?? 10), 0), 0);
          return {
            salesman: s.name,
            wilayah: c.territories.find((t) => t.id === s.territoryId)?.name ?? '-',
            trx: sales.length,
            slop: +slop.toFixed(2),
            omzet: sales.reduce((a, x) => a + x.total, 0),
            baru: pays.filter((p) => p.kind === 'PENJUALAN').reduce((a, p) => a + p.amount, 0),
            tagih: pays.filter((p) => p.kind === 'PENAGIHAN').reduce((a, p) => a + p.amount, 0),
          };
        });
      return {
        columns: [
          { key: 'salesman', label: 'Salesman' },
          { key: 'wilayah', label: 'Wilayah' },
          { key: 'trx', label: 'Transaksi', fmt: 'num' },
          { key: 'slop', label: 'Slop', fmt: 'num' },
          { key: 'omzet', label: 'Omzet', fmt: 'rp' },
          { key: 'baru', label: 'Bayar Penjualan Baru', fmt: 'rp' },
          { key: 'tagih', label: 'Penagihan Lama', fmt: 'rp' },
        ],
        rows,
        summary: [{ label: 'Total omzet', value: rupiah(rows.reduce((a, r) => a + r.omzet, 0)) }],
      };
    },
  },
  {
    key: 'outlet',
    label: 'Penjualan per Outlet',
    icon: 'shop',
    desc: 'Transaksi, pembayaran, dan piutang berjalan per outlet.',
    uses: ['date', 'sm', 'outlet', 'wilayah'],
    build: (c, f) => {
      const rows = c.outlets
        .filter((o) => outOk(o.id, f) && smOk(o.salesmanId, f) && wilOk(c, o.salesmanId, f))
        .map((o) => {
          const sales = c.sales.filter((x) => x.outletId === o.id && x.status !== 'Dibatalkan' && inRange(x.date, f));
          return {
            outlet: o.name,
            kode: o.code,
            salesman: c.salesmen.find((s) => s.id === o.salesmanId)?.name ?? '-',
            status: o.status,
            trx: sales.length,
            omzet: sales.reduce((a, x) => a + x.total, 0),
            bayar: c.payments.filter((p) => p.outletId === o.id && inRange(p.date, f)).reduce((a, p) => a + p.amount, 0),
            piutang: c.receivables.filter((r) => r.outletId === o.id && r.status !== 'Dibatalkan').reduce((a, r) => a + r.remaining, 0),
          };
        });
      return {
        columns: [
          { key: 'outlet', label: 'Outlet' },
          { key: 'kode', label: 'Kode' },
          { key: 'salesman', label: 'Salesman' },
          { key: 'trx', label: 'Transaksi', fmt: 'num' },
          { key: 'omzet', label: 'Omzet', fmt: 'rp' },
          { key: 'bayar', label: 'Pembayaran', fmt: 'rp' },
          { key: 'piutang', label: 'Piutang Saat Ini', fmt: 'rp' },
          { key: 'status', label: 'Status Outlet', fmt: 'status' },
        ],
        rows,
        summary: [{ label: 'Total piutang outlet', value: rupiah(rows.reduce((a, r) => a + r.piutang, 0)) }],
      };
    },
  },
  {
    key: 'stok-gudang',
    label: 'Laporan Stok Gudang',
    icon: 'boxes',
    desc: 'Posisi stok gudang saat ini per produk.',
    uses: ['product'],
    build: (c, f) => {
      const rows = c.products
        .filter((p) => prodOk(p.id, f))
        .map((p) => {
          const q = getWarehouseQty(p.id);
          return { produk: `${p.brand} ${p.variant}`, sku: p.sku, pack: q, slop: +(q / p.packPerSlop).toFixed(2), batang: q * p.basePerPack, status: q === 0 ? 'Habis' : q < 200 ? 'Rendah' : 'Normal' };
        });
      return {
        columns: [
          { key: 'produk', label: 'Produk' },
          { key: 'sku', label: 'SKU' },
          { key: 'pack', label: 'Pack', fmt: 'num' },
          { key: 'slop', label: 'Slop', fmt: 'num' },
          { key: 'batang', label: 'Satuan Dasar (batang)', fmt: 'num' },
          { key: 'status', label: 'Indikator', fmt: 'text' },
        ],
        rows,
        summary: [{ label: 'Total pack', value: angka(rows.reduce((a, r) => a + r.pack, 0)) }],
      };
    },
  },
  {
    key: 'stok-salesman',
    label: 'Laporan Stok Salesman',
    icon: 'cube',
    desc: 'Stok yang dibawa setiap salesman, termasuk yang tersedia untuk dijual.',
    uses: ['sm', 'product', 'wilayah'],
    build: (c, f) => {
      const rows = c.smStock
        .filter((r) => r.qtyPack > 0 && smOk(r.salesmanId, f) && prodOk(r.productId, f) && wilOk(c, r.salesmanId, f))
        .map((r) => {
          const p = c.products.find((x) => x.id === r.productId);
          return { salesman: c.salesmen.find((s) => s.id === r.salesmanId)?.name ?? '-', produk: `${p?.brand ?? ''} ${p?.variant ?? ''}`, qty: r.qtyPack, tersedia: getSalesmanAvailable(r.salesmanId, r.productId) };
        });
      return {
        columns: [
          { key: 'salesman', label: 'Salesman' },
          { key: 'produk', label: 'Produk' },
          { key: 'qty', label: 'Stok Dibawa (pack)', fmt: 'num' },
          { key: 'tersedia', label: 'Tersedia Dijual (pack)', fmt: 'num' },
        ],
        rows,
        summary: [{ label: 'Total stok dibawa', value: `${angka(rows.reduce((a, r) => a + r.qty, 0))} pack` }],
      };
    },
  },
  {
    key: 'penerimaan',
    label: 'Laporan Penerimaan Produksi',
    icon: 'box-check',
    desc: 'Penerimaan hasil produksi ke gudang beserta jumlah fisik.',
    uses: ['date', 'product'],
    build: (c, f) => {
      const rows = c.receipts
        .filter((r) => inRange(r.date, f) && prodOk(r.productId, f))
        .map((r) => ({ tgl: r.date, no: r.no, catatan: r.productionNote, produk: `${c.products.find((p) => p.id === r.productId)?.variant ?? ''}`, produksi: r.producedPack, diterima: r.receivedPack ?? 0, status: r.status, petugas: r.confirmedByName ?? '-' }));
      return {
        columns: [
          { key: 'tgl', label: 'Tanggal', fmt: 'date' },
          { key: 'no', label: 'No. Penerimaan' },
          { key: 'catatan', label: 'Catatan Produksi' },
          { key: 'produk', label: 'Produk' },
          { key: 'produksi', label: 'Produksi (pack)', fmt: 'num' },
          { key: 'diterima', label: 'Diterima (pack)', fmt: 'num' },
          { key: 'status', label: 'Status', fmt: 'status' },
          { key: 'petugas', label: 'Petugas' },
        ],
        rows,
        summary: [{ label: 'Total diterima', value: `${angka(rows.reduce((a, r) => a + r.diterima, 0))} pack` }],
      };
    },
  },
  {
    key: 'pengeluaran',
    label: 'Laporan Pengeluaran Stok',
    icon: 'truck-side',
    desc: 'Barang yang diserahkan dari gudang ke salesman.',
    uses: ['date', 'sm', 'product'],
    build: (c, f) => {
      const rows = c.requests
        .filter((r) => r.status === 'Issued' && inRange((r.issuedAt ?? '').slice(0, 10), f) && smOk(r.salesmanId, f))
        .flatMap((r) =>
          r.items
            .filter((i) => (i.issuedPack ?? 0) > 0 && prodOk(i.productId, f))
            .map((i) => ({ tgl: (r.issuedAt ?? '').slice(0, 10), no: r.no, salesman: c.salesmen.find((s) => s.id === r.salesmanId)?.name ?? '-', produk: c.products.find((p) => p.id === i.productId)?.variant ?? '', qty: i.issuedPack ?? 0, penyerah: r.deliveredByName ?? '-', penerima: r.receivedByName ?? '-' })),
        );
      return {
        columns: [
          { key: 'tgl', label: 'Tanggal', fmt: 'date' },
          { key: 'no', label: 'No. Pengeluaran' },
          { key: 'salesman', label: 'Salesman' },
          { key: 'produk', label: 'Produk' },
          { key: 'qty', label: 'Jumlah (pack)', fmt: 'num' },
          { key: 'penyerah', label: 'Diserahkan Oleh' },
          { key: 'penerima', label: 'Diterima Oleh' },
        ],
        rows,
        summary: [{ label: 'Total pengeluaran', value: `${angka(rows.reduce((a, r) => a + r.qty, 0))} pack` }],
      };
    },
  },
  {
    key: 'pengembalian',
    label: 'Laporan Pengembalian Stok',
    icon: 'undo',
    desc: 'Pengembalian sisa stok yang telah dikonfirmasi gudang.',
    uses: ['date', 'sm', 'product'],
    build: (c, f) => {
      const rows = c.returns
        .filter((r) => r.status === 'Confirmed' && inRange((r.confirmedAt ?? '').slice(0, 10), f) && smOk(r.salesmanId, f))
        .flatMap((r) =>
          r.items
            .filter((i) => prodOk(i.productId, f))
            .map((i) => ({ tgl: (r.confirmedAt ?? '').slice(0, 10), no: r.no, salesman: c.salesmen.find((s) => s.id === r.salesmanId)?.name ?? '-', produk: c.products.find((p) => p.id === i.productId)?.variant ?? '', diajukan: i.qtyPack, diterima: i.receivedPack ?? 0, petugas: r.confirmedByName ?? '-' })),
        );
      return {
        columns: [
          { key: 'tgl', label: 'Tanggal', fmt: 'date' },
          { key: 'no', label: 'No. Pengembalian' },
          { key: 'salesman', label: 'Salesman' },
          { key: 'produk', label: 'Produk' },
          { key: 'diajukan', label: 'Diajukan (pack)', fmt: 'num' },
          { key: 'diterima', label: 'Diterima (pack)', fmt: 'num' },
          { key: 'petugas', label: 'Petugas Gudang' },
        ],
        rows,
        summary: [{ label: 'Total diterima gudang', value: `${angka(rows.reduce((a, r) => a + r.diterima, 0))} pack` }],
      };
    },
  },
  {
    key: 'piutang',
    label: 'Laporan Piutang',
    icon: 'file-invoice',
    desc: 'Piutang outlet per transaksi dengan umur piutang.',
    uses: ['sm', 'outlet', 'wilayah', 'status'],
    statusOpts: [
      { value: 'all', label: 'Semua status' },
      { value: 'Belum Dibayar', label: 'Belum dibayar' },
      { value: 'Sebagian', label: 'Sebagian' },
      { value: 'Lunas', label: 'Lunas' },
    ],
    build: (c, f) => {
      const today = todayStr();
      const rows = c.receivables
        .filter((r) => r.status !== 'Dibatalkan' && smOk(r.salesmanId, f) && outOk(r.outletId, f) && wilOk(c, r.salesmanId, f) && (f.status === 'all' || r.status === f.status))
        .map((r) => ({
          outlet: c.outlets.find((o) => o.id === r.outletId)?.name ?? '-',
          salesman: c.salesmen.find((s) => s.id === r.salesmanId)?.name ?? '-',
          no: r.saleNo,
          tgl: r.date,
          umur: Math.max(0, Math.round((new Date(today).getTime() - new Date(r.date).getTime()) / 86400000)),
          tagihan: r.totalBill,
          bayar: r.totalPaid,
          sisa: r.remaining,
          status: r.status,
        }));
      return {
        columns: [
          { key: 'outlet', label: 'Outlet' },
          { key: 'salesman', label: 'Salesman' },
          { key: 'no', label: 'No. Transaksi' },
          { key: 'tgl', label: 'Tanggal', fmt: 'date' },
          { key: 'umur', label: 'Umur (hari)', fmt: 'num' },
          { key: 'tagihan', label: 'Tagihan', fmt: 'rp' },
          { key: 'bayar', label: 'Dibayar', fmt: 'rp' },
          { key: 'sisa', label: 'Sisa', fmt: 'rp' },
          { key: 'status', label: 'Status', fmt: 'text' },
        ],
        rows,
        summary: [
          { label: 'Total piutang', value: rupiah(rows.reduce((a, r) => a + r.sisa, 0)) },
          { label: 'Transaksi berpiutang', value: `${rows.filter((r) => r.sisa > 0).length}` },
        ],
      };
    },
  },
  {
    key: 'pembayaran',
    label: 'Laporan Pembayaran Outlet',
    icon: 'wallet',
    desc: 'Seluruh pembayaran, dibedakan antara penjualan baru dan penagihan piutang lama.',
    uses: ['date', 'sm', 'outlet'],
    build: (c, f) => {
      const rows = c.payments
        .filter((p) => inRange(p.date, f) && smOk(p.salesmanId, f) && outOk(p.outletId, f))
        .map((p) => ({
          tgl: p.date,
          no: p.no,
          jenis: p.kind === 'PENJUALAN' ? 'Penjualan Baru' : 'Penagihan Piutang Lama',
          outlet: c.outlets.find((o) => o.id === p.outletId)?.name ?? '-',
          referensi: p.saleNo,
          nominal: p.amount,
          metode: p.method === 'Cash' ? 'Tunai' : 'Transfer',
          salesman: c.salesmen.find((s) => s.id === p.salesmanId)?.name ?? '-',
        }));
      return {
        columns: [
          { key: 'tgl', label: 'Tanggal', fmt: 'date' },
          { key: 'no', label: 'No. Pembayaran' },
          { key: 'jenis', label: 'Jenis' },
          { key: 'outlet', label: 'Outlet' },
          { key: 'referensi', label: 'Referensi' },
          { key: 'nominal', label: 'Nominal', fmt: 'rp' },
          { key: 'metode', label: 'Metode' },
          { key: 'salesman', label: 'Salesman' },
        ],
        rows,
        summary: [
          { label: 'Penjualan baru', value: rupiah(rows.filter((r) => r.jenis === 'Penjualan Baru').reduce((a, r) => a + r.nominal, 0)) },
          { label: 'Penagihan lama', value: rupiah(rows.filter((r) => r.jenis !== 'Penjualan Baru').reduce((a, r) => a + r.nominal, 0)) },
        ],
      };
    },
  },
  {
    key: 'setoran',
    label: 'Laporan Setoran Salesman',
    icon: 'money-bill-wave',
    desc: 'Setoran harian, nilai seharusnya, dan selisih.',
    uses: ['date', 'sm', 'status'],
    statusOpts: [
      { value: 'all', label: 'Semua status' },
      { value: 'Submitted', label: 'Submitted' },
      { value: 'Under Review', label: 'Under Review' },
      { value: 'Approved', label: 'Approved' },
      { value: 'Rejected', label: 'Rejected' },
    ],
    build: (c, f) => {
      const rows = c.deposits
        .filter((d) => inRange(d.date, f) && smOk(d.salesmanId, f) && (f.status === 'all' || d.status === f.status))
        .map((d) => ({ tgl: d.date, no: d.no, salesman: c.salesmen.find((s) => s.id === d.salesmanId)?.name ?? '-', nominal: d.amount, seharusnya: d.expected, selisih: d.diff, metode: d.method, status: d.status, petugas: d.verifiedByName ?? '-' }));
      return {
        columns: [
          { key: 'tgl', label: 'Tanggal', fmt: 'date' },
          { key: 'no', label: 'No. Setoran' },
          { key: 'salesman', label: 'Salesman' },
          { key: 'nominal', label: 'Nominal Setor', fmt: 'rp' },
          { key: 'seharusnya', label: 'Seharusnya', fmt: 'rp' },
          { key: 'selisih', label: 'Selisih', fmt: 'rp' },
          { key: 'metode', label: 'Metode' },
          { key: 'status', label: 'Status', fmt: 'status' },
          { key: 'petugas', label: 'Petugas Finance' },
        ],
        rows,
        summary: [
          { label: 'Total setoran', value: rupiah(rows.filter((r) => r.status === 'Approved').reduce((a, r) => a + r.nominal, 0)) },
          { label: 'Total selisih', value: rupiah(rows.reduce((a, r) => a + r.selisih, 0)) },
        ],
      };
    },
  },
  {
    key: 'target',
    label: 'Laporan Pencapaian Target',
    icon: 'bullseye',
    desc: 'Target dibandingkan realisasi penjualan dalam slop per hari.',
    uses: ['date', 'sm', 'wilayah'],
    build: (c, f) => {
      const rows: Record<string, any>[] = [];
      c.salesmen
        .filter((s) => smOk(s.id, f) && wilOk(c, s.id, f))
        .forEach((s) => {
          for (let d = f.from; d <= f.to && rows.length < 2000; d = addDays(d, 1)) {
            const t = targetFor(s.id, d);
            const real = salesSlopOn(s.id, d).slop;
            rows.push({ tgl: d, salesman: s.name, target: t, realisasi: +real.toFixed(2), pencapaian: pct(real, t), kurang: Math.max(0, +(t - real).toFixed(2)) });
          }
        });
      return {
        columns: [
          { key: 'tgl', label: 'Tanggal', fmt: 'date' },
          { key: 'salesman', label: 'Salesman' },
          { key: 'target', label: 'Target (slop)', fmt: 'num' },
          { key: 'realisasi', label: 'Realisasi (slop)', fmt: 'num' },
          { key: 'pencapaian', label: 'Pencapaian (%)', fmt: 'num' },
          { key: 'kurang', label: 'Kekurangan (slop)', fmt: 'num' },
        ],
        rows,
        summary: [
          { label: 'Tercapai', value: `${rows.filter((r) => r.pencapaian >= 100).length} hari` },
          { label: 'Rata-rata pencapaian', value: `${rows.length ? Math.round(rows.reduce((a, r) => a + r.pencapaian, 0) / rows.length) : 0}%` },
        ],
      };
    },
  },
  {
    key: 'kunjungan',
    label: 'Laporan Kunjungan Outlet',
    icon: 'marker',
    desc: 'Riwayat kunjungan, hasil, dan catatan salesman.',
    uses: ['date', 'sm', 'outlet'],
    build: (c, f) => {
      const rows = c.visits
        .filter((v) => inRange(v.date, f) && smOk(v.salesmanId, f) && outOk(v.outletId, f))
        .map((v) => ({ waktu: v.ts, salesman: c.salesmen.find((s) => s.id === v.salesmanId)?.name ?? '-', outlet: c.outlets.find((o) => o.id === v.outletId)?.name ?? '-', hasil: v.result, catatan: v.note, transaksi: v.saleId ? 'Ya' : 'Tidak' }))
        .sort((a, b) => b.waktu.localeCompare(a.waktu));
      return {
        columns: [
          { key: 'waktu', label: 'Waktu', fmt: 'text' },
          { key: 'salesman', label: 'Salesman' },
          { key: 'outlet', label: 'Outlet' },
          { key: 'hasil', label: 'Hasil' },
          { key: 'catatan', label: 'Catatan' },
          { key: 'transaksi', label: 'Ada Transaksi' },
        ],
        rows,
        summary: [
          { label: 'Total kunjungan', value: `${rows.length}` },
          { label: 'Berhasil menjual', value: `${rows.filter((r) => r.hasil === 'Berhasil Menjual').length}` },
        ],
      };
    },
  },
  {
    key: 'gps',
    label: 'Laporan Aktivitas GPS',
    icon: 'route',
    desc: 'Sesi aktivitas kerja dan jumlah titik lokasi tersimpan.',
    uses: ['date', 'sm'],
    build: (c, f) => {
      const rows = c.sessions
        .filter((s) => inRange(s.date, f) && smOk(s.salesmanId, f))
        .map((s) => ({ tgl: s.date, salesman: c.salesmen.find((x) => x.id === s.salesmanId)?.name ?? '-', mulai: s.startAt, selesai: s.endAt ?? '-', durasi: s.durationMin, sumber: s.source, titik: c.points.filter((p) => p.sessionId === s.id).length, status: s.status }))
        .sort((a, b) => b.mulai.localeCompare(a.mulai));
      return {
        columns: [
          { key: 'tgl', label: 'Tanggal', fmt: 'date' },
          { key: 'salesman', label: 'Salesman' },
          { key: 'mulai', label: 'Mulai', fmt: 'text' },
          { key: 'selesai', label: 'Selesai', fmt: 'text' },
          { key: 'durasi', label: 'Durasi (menit)', fmt: 'num' },
          { key: 'sumber', label: 'Sumber Lokasi' },
          { key: 'titik', label: 'Jumlah Titik', fmt: 'num' },
          { key: 'status', label: 'Status', fmt: 'status' },
        ],
        rows,
        summary: [{ label: 'Total sesi', value: `${rows.length}` }, { label: 'Total durasi', value: `${angka(rows.reduce((a, r) => a + r.durasi, 0))} menit` }],
      };
    },
  },
];

const VISIBLE_REPORTS = REPORTS.filter((report) => !['stok-gudang', 'penerimaan', 'pengeluaran', 'pengembalian', 'setoran'].includes(report.key));

const fmtCell = (v: any, fmt?: Fmt) => {
  if (v === null || v === undefined || v === '') return <span className="text-slate-400">-</span>;
  if (fmt === 'rp') return <span className="font-semibold">{rupiah(v)}</span>;
  if (fmt === 'num') return <span>{typeof v === 'number' ? angka(v, Number.isInteger(v) ? 0 : 2) : v}</span>;
  if (fmt === 'date') return <span className="whitespace-nowrap text-xs">{fmtDate(String(v))}</span>;
  if (fmt === 'status') return <StatusBadge status={String(v)} />;
  return <span className="text-xs text-slate-700">{String(v)}</span>;
};

export function LaporanPage() {
  const toast = useToast();
  const [reportKey, setReportKey] = useState(VISIBLE_REPORTS[0].key);
  const [f, setF] = useState<Filters>({ from: addDays(todayStr(), -30), to: todayStr(), sm: 'all', outlet: 'all', product: 'all', wilayah: 'all', status: 'all' });
  const ctx: Ctx = {
    sales: useData<Sale>(KEYS.sales),
    payments: useData<Payment>(KEYS.payments),
    receivables: useData<Receivable>(KEYS.receivables),
    deposits: useData<Deposit>(KEYS.deposits),
    salesmen: useData<Salesman>(KEYS.salesmen),
    outlets: useData<Outlet>(KEYS.outlets),
    products: useData<Product>(KEYS.products),
    territories: useData<Territory>(KEYS.territories),
    smStock: useData<SalesmanStock>(KEYS.salesmanStock),
    receipts: useData<ProductionReceipt>(KEYS.productionReceipts),
    requests: useData<StockRequest>(KEYS.stockRequests),
    returns: useData<StockReturn>(KEYS.stockReturns),
    visits: useData<Visit>(KEYS.visits),
    sessions: useData<WorkSession>(KEYS.workSessions),
    points: useData<TrackPoint>(KEYS.gpsTracking),
    targets: useData<Target>(KEYS.targets),
  };
  void useData<StockBalance>(KEYS.warehouseStock);
  void useData<Movement>(KEYS.stockMovements);
  void expectedCollection;
  const report = VISIBLE_REPORTS.find((r) => r.key === reportKey) ?? VISIBLE_REPORTS[0];
  const built = useMemo(() => report.build(ctx, f), [report, f, ctx.sales, ctx.payments, ctx.receivables, ctx.deposits, ctx.salesmen, ctx.outlets, ctx.products, ctx.smStock, ctx.receipts, ctx.requests, ctx.returns, ctx.visits, ctx.sessions, ctx.points, ctx.targets]);
  const rows: Record<string, any>[] = built.rows.map((r, i) => ({ ...r, _id: i }));
  const columns: Column<any>[] = built.columns.map((c) => ({
    key: c.key,
    header: c.label,
    align: c.fmt === 'rp' || c.fmt === 'num' ? 'right' : 'left',
    cell: (r: any) => fmtCell(r[c.key], c.fmt),
    hideMobile: false,
  }));
  const set = (k: keyof Filters, v: string) => setF((p) => ({ ...p, [k]: v }));
  const has = (k: FilterKey) => report.uses.includes(k);
  const smOpts = [{ value: 'all', label: 'Semua salesman' }, ...ctx.salesmen.map((s) => ({ value: s.id, label: s.name }))];
  const exportCsv = () => {
    if (!rows.length) return toast.warning('Tidak ada data untuk diekspor');
    downloadCsv(`${report.key}-${f.from}-sd-${f.to}.csv`, built.rows, built.columns.map((c) => ({ key: c.key, label: c.label })));
    toast.success('CSV diunduh', `${rows.length} baris - ${report.label}`);
  };

  return (
    <>
      <PageHeader title="Reports" subtitle="Laporan operasional dan keuangan. Gunakan filter tanggal, salesman, outlet, produk, dan wilayah sesuai kebutuhan. Export ke CSV tersedia." />

      <div className="mb-5 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {VISIBLE_REPORTS.map((r) => (
          <button
            key={r.key}
            onClick={() => {
              setReportKey(r.key);
              setF((p) => ({ ...p, status: 'all' }));
            }}
            className={cx('group flex items-start gap-3 rounded-2xl border bg-white p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md', report.key === r.key ? 'border-navy-400 ring-4 ring-navy-50' : 'border-slate-200 hover:border-slate-300')}
          >
            <span className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-xl transition', report.key === r.key ? 'bg-navy-800 text-white' : 'bg-navy-50 text-navy-700')}>
              <Icon name={r.icon} className="text-[14px]" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-slate-900">{r.label}</span>
              <span className="mt-0.5 line-clamp-2 block text-[11px] leading-relaxed text-slate-500">{r.desc}</span>
            </span>
          </button>
        ))}
      </div>

      <Card className="mb-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <DatePicker value={f.from} onChange={(v) => set('from', v)} max={f.to} placeholder="Dari tanggal" />
          <DatePicker value={f.to} onChange={(v) => set('to', v)} min={f.from} max={todayStr()} placeholder="Sampai tanggal" />
          {has('sm') && <Select value={f.sm} onChange={(v) => set('sm', v)} options={smOpts} />}
          {has('outlet') && <Select value={f.outlet} onChange={(v) => set('outlet', v)} searchable options={[{ value: 'all', label: 'Semua outlet' }, ...ctx.outlets.map((o) => ({ value: o.id, label: o.name }))]} />}
          {has('product') && <Select value={f.product} onChange={(v) => set('product', v)} searchable options={[{ value: 'all', label: 'Semua produk' }, ...ctx.products.map((p) => ({ value: p.id, label: `${p.brand} ${p.variant}` }))]} />}
          {has('wilayah') && <Select value={f.wilayah} onChange={(v) => set('wilayah', v)} options={[{ value: 'all', label: 'Semua wilayah' }, ...ctx.territories.map((t) => ({ value: t.id, label: t.name }))]} />}
          {has('status') && report.statusOpts && <Select value={f.status} onChange={(v) => set('status', v)} options={report.statusOpts} />}
        </div>
      </Card>

      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        {built.summary.map((s) => (
          <StatCard key={s.label} label={s.label} value={s.value} icon="chart-histogram" tone="primary" />
        ))}
      </div>

      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => String(r._id)}
        mobileTitle={(r) => String(r[built.columns[0].key] ?? '-')}
        mobileSubtitle={(r) => String(r[built.columns[1]?.key] ?? '')}
        searchFields={(r) => Object.values(r).join(' ')}
        searchPlaceholder="Cari dalam laporan..."
        onRefresh={() => {}}
        pageSize={12}
        toolbarExtra={
          <Button variant="primary" icon="download" onClick={exportCsv}>
            Export CSV
          </Button>
        }
        emptyTitle="Tidak ada data pada filter ini"
        emptyDesc="Ubah rentang tanggal atau filter untuk melihat data laporan."
        emptyIcon="file-invoice"
      />
      <p className="mt-4 text-[11px] text-slate-400">
        Periode: {fmtDate(f.from)} s.d. {fmtDate(f.to)}. Data diambil dari penyimpanan LocalStorage browser ini. {fmtDateTime(new Date().toISOString())}
      </p>
    </>
  );
}

export { getWarehouseQty, getSalesmanAvailable, Card };
