import axios from 'axios';
import { KEYS, getData, insertData, updateData, generateId, hydrate } from '../lib/storage';
import { todayStr, fmtDate, rupiah } from '../lib/utils';
import { BizError, requirePerm, getSalesmanIdFor, writeAudit, notify, generateNo, nowIso, getSalesman } from './core';
import { productById, productName, getSalesmanAvailable, applySalesmanStock, qtyLabel } from './inventory';
import { targetFor, salesSlopOn, getActiveSession } from './field';
import type { Deposit, Outlet, Payment, PaymentMethod, Proof, Receivable, Sale, SaleItem, DailyClosing, FinanceHandover, Visit, Salesman, WorkSession, StockReturn, SalesmanStock } from '../types';

export async function recordFinanceHandover(input: { salesmanId: string; date: string; amount: number; method: 'Tunai' | 'Transfer'; note: string; items: { productId: string; qtyPack: number }[] }): Promise<FinanceHandover> {
  requirePerm('closing.finance');
  const response = await axios.post<{ data: FinanceHandover }>('/api/finance-handovers', input);
  try { await hydrate(); } catch (error) { console.error('Serah terima tersimpan, tetapi pemuatan ulang data gagal.', error); }
  return response.data.data;
}

const isPosInt = (n: unknown) => Number.isInteger(Number(n)) && Number(n) > 0;

export interface SaleInput {
  outletId: string;
  items: { productId: string; unit: 'pack' | 'slop'; qty: number }[];
  payments: { amount: number; method: PaymentMethod; note: string; proof: Proof | null }[];
  notes: string;
  visitId?: string | null;
  visit?: { note: string; lat: number | null; lng: number | null; photoId?: string | null };
}

// ---------- TRANSAKSI PENJUALAN ----------
export async function createSale(input: SaleInput): Promise<Sale> {
  const actor = requirePerm('penjualan.catat');
  const salesmanId = getSalesmanIdFor(actor);
  if (!salesmanId) throw new BizError('Akun Anda tidak terhubung dengan data salesman.');
  const outlet = getData<Outlet>(KEYS.outlets).find((o) => o.id === input.outletId);
  if (!outlet) throw new BizError('Outlet tidak ditemukan.');
  if (outlet.salesmanId !== salesmanId) throw new BizError('Outlet ini bukan tanggung jawab Anda. Transaksi tidak dapat dicatat.');
  if (outlet.status === 'Diarsipkan') throw new BizError('Outlet diarsipkan dan tidak dapat digunakan untuk transaksi baru.');
  if (!input.items.length) throw new BizError('Tambahkan minimal satu produk.');

  // Agregasi qty per produk (pack) dan validasi harga dari master produk (tidak dapat diubah salesman)
  const agg = new Map<string, { qtyPack: number; items: SaleItem[] }>();
  for (const it of input.items) {
    const p = productById(it.productId);
    if (!p || !p.active) throw new BizError('Produk tidak aktif atau tidak ditemukan.');
    if (!isPosInt(it.qty)) throw new BizError(`Jumlah ${productName(it.productId)} harus bilangan bulat lebih dari 0.`);
    const qtyPack = it.unit === 'slop' ? Number(it.qty) * p.packPerSlop : Number(it.qty);
    const price = it.unit === 'slop' ? p.pricePerSlop : p.pricePerPack;
    const item: SaleItem = { productId: p.id, unit: it.unit, qty: Number(it.qty), qtyPack, price, subtotal: price * Number(it.qty) };
    const cur = agg.get(p.id) ?? { qtyPack: 0, items: [] };
    cur.qtyPack += qtyPack;
    cur.items.push(item);
    agg.set(p.id, cur);
  }
  for (const [pid, v] of agg) {
    const avail = getSalesmanAvailable(salesmanId, pid);
    const p = productById(pid)!;
    if (v.qtyPack > avail) {
      throw new BizError(`Stok ${productName(pid)} tidak mencukupi. Anda membawa ${qtyLabel(avail, p)}, diminta ${qtyLabel(v.qtyPack, p)}.`);
    }
  }
  const items = [...agg.values()].flatMap((v) => v.items);
  const total = items.reduce((s, i) => s + i.subtotal, 0);
  const paid = input.payments.reduce((s, p) => s + Number(p.amount || 0), 0);
  for (const p of input.payments) {
    if (!isPosInt(p.amount)) throw new BizError('Nominal pembayaran harus bilangan bulat lebih dari 0.');
    if (p.method === 'Bank Transfer' && !p.proof) throw new BizError('Pembayaran transfer wajib melampirkan bukti transfer (simulasi).');
  }
  if (paid > total) throw new BizError(`Total pembayaran (${rupiah(paid)}) melebihi total transaksi (${rupiah(total)}).`);
  const response = await axios.post<{ data: Sale }>('/api/sales', input);
  await hydrate();
  const sale = response.data.data;

  writeAudit({
    module: 'Penjualan',
    action: 'CREATE',
    description: `${actor.name} membuat transaksi ${sale.no} di ${outlet.name}: ${rupiah(sale.total)} (${sale.status})`,
    entityId: sale.id,
  });
  if (input.visit && sale.visitId) {
    writeAudit({ module: 'Kunjungan', action: 'CREATE', description: `Kunjungan ke ${outlet.name}: Berhasil Menjual`, entityId: sale.visitId });
  }

  // Notifikasi pencapaian target (dihitung dari slop yang benar-benar terjual)
  const target = targetFor(salesmanId, sale.date);
  const slopToday = salesSlopOn(salesmanId, sale.date).slop;
  if (target > 0 && slopToday >= target) {
    const sm = getSalesman(salesmanId);
    notify({
      title: 'Target penjualan tercapai',
      message: `${sm?.name ?? 'Salesman'} mencapai ${slopToday.toFixed(1)} dari target ${target} slop hari ini.`,
      type: 'success',
      roles: ['supervisor', 'admin'],
      link: '/target',
      key: `TARGET-${salesmanId}-${sale.date}`,
    });
  }
  return sale;
}

export function voidSale(saleId: string, reason: string) {
  const actor = requirePerm('penjualan.koreksi');
  if (reason.trim().length < 5) throw new BizError('Alasan koreksi wajib diisi (minimal 5 karakter).');
  const sale = getData<Sale>(KEYS.sales).find((s) => s.id === saleId);
  if (!sale) throw new BizError('Transaksi tidak ditemukan.');
  if (sale.status === 'Dibatalkan') throw new BizError('Transaksi sudah dibatalkan sebelumnya.');
  for (const it of sale.items) {
    applySalesmanStock(sale.salesmanId, it.productId, it.qtyPack, 'ADJUSTMENT', sale.no, `Koreksi pembatalan transaksi ${sale.no}`);
  }
  updateData(KEYS.sales, saleId, { status: 'Dibatalkan', voidedAt: nowIso(), voidReason: reason.trim() });
  const rec = getData<Receivable>(KEYS.receivables).find((r) => r.saleId === saleId);
  if (rec) updateData(KEYS.receivables, rec.id, { status: 'Dibatalkan', remaining: 0 });
  writeAudit({
    module: 'Penjualan',
    action: 'VOID',
    description: `Koreksi/pembatalan transaksi ${sale.no}. Stok dikembalikan ke salesman. Riwayat pembayaran tetap tersimpan.`,
    entityId: saleId,
    changes: reason.trim(),
  });
  void actor;
}

// ---------- PEMBAYARAN & PIUTANG ----------
export function collectReceivable(receivableId: string, input: { amount: number; method: PaymentMethod; note: string; proof: Proof | null }): Payment {
  const actor = requirePerm('penagihan');
  const salesmanId = getSalesmanIdFor(actor);
  const rec = getData<Receivable>(KEYS.receivables).find((r) => r.id === receivableId);
  if (!rec) throw new BizError('Piutang tidak ditemukan.');
  if (rec.salesmanId !== salesmanId) throw new BizError('Anda hanya dapat menagih piutang outlet Anda.');
  if (rec.status === 'Dibatalkan' || rec.remaining <= 0) throw new BizError('Piutang ini sudah lunas atau dibatalkan.');
  if (!isPosInt(input.amount)) throw new BizError('Nominal pembayaran harus bilangan bulat lebih dari 0.');
  if (input.amount > rec.remaining) throw new BizError(`Nominal melebihi sisa piutang (${rupiah(rec.remaining)}).`);
  if (input.method === 'Bank Transfer' && !input.proof) throw new BizError('Pembayaran transfer wajib melampirkan bukti transfer (simulasi).');
  const date = todayStr();
  const ts = nowIso();
  const amount = Number(input.amount);
  const payment = insertData<Payment>(KEYS.payments, {
    id: generateId('PAY'),
    createdAt: ts,
    no: generateNo('PAY', date, KEYS.payments),
    date,
    ts,
    kind: 'PENAGIHAN',
    saleId: rec.saleId,
    saleNo: rec.saleNo,
    outletId: rec.outletId,
    salesmanId: rec.salesmanId,
    amount,
    method: input.method,
    note: input.note.trim() || 'Penagihan piutang lama',
    proof: input.method === 'Bank Transfer' ? input.proof : null,
    userId: actor.id,
    userName: actor.name,
  });
  const remaining = rec.remaining - amount;
  updateData(KEYS.receivables, rec.id, {
    totalPaid: rec.totalPaid + amount,
    remaining,
    status: remaining === 0 ? 'Lunas' : 'Sebagian',
  });
  const sale = getData<Sale>(KEYS.sales).find((s) => s.id === rec.saleId);
  if (sale) {
    const balance = sale.balance - amount;
    updateData(KEYS.sales, sale.id, {
      paid: sale.paid + amount,
      balance,
      status: balance === 0 ? 'Lunas' : 'Dibayar Sebagian',
    });
  }
  writeAudit({
    module: 'Piutang',
    action: 'COLLECT',
    description: `${actor.name} menagih ${rupiah(amount)} untuk transaksi ${rec.saleNo}. Sisa piutang ${rupiah(remaining)}.`,
    entityId: rec.id,
  });
  return payment;
}

// Pembayaran piutang lama TIDAK dihitung sebagai penjualan baru (lihat field.ts > salesSlopOn).
export function expectedCollection(salesmanId: string, date: string) {
  const pays = getData<Payment>(KEYS.payments).filter((p) => p.salesmanId === salesmanId && p.date === date);
  const newSales = pays.filter((p) => p.kind === 'PENJUALAN').reduce((s, p) => s + p.amount, 0);
  const collections = pays.filter((p) => p.kind === 'PENAGIHAN').reduce((s, p) => s + p.amount, 0);
  return { newSales, collections, total: newSales + collections };
}

// ---------- SETORAN ----------
export function submitDeposit(input: { date: string; amount: number; method: 'Transfer' | 'Tunai'; proof: Proof | null; note: string }): Deposit {
  const actor = requirePerm('setoran.ajukan');
  const salesmanId = getSalesmanIdFor(actor);
  if (!salesmanId) throw new BizError('Akun Anda tidak terhubung dengan data salesman.');
  if (input.date > todayStr()) throw new BizError('Tanggal setoran tidak boleh di masa depan.');
  if (!Number.isInteger(Number(input.amount)) || Number(input.amount) < 0) throw new BizError('Nominal setoran tidak valid.');
  if (input.method === 'Transfer' && !input.proof) throw new BizError('Setoran transfer wajib mengunggah bukti transfer (simulasi).');
  const exists = getData<Deposit>(KEYS.deposits).find(
    (d) => d.salesmanId === salesmanId && d.date === input.date && ['Submitted', 'Under Review', 'Approved'].includes(d.status),
  );
  if (exists) throw new BizError(`Setoran tanggal ${fmtDate(input.date)} sudah diajukan (${exists.no}).`);
  const exp = expectedCollection(salesmanId, input.date);
  const amount = Number(input.amount);
  const row = insertData<Deposit>(KEYS.deposits, {
    id: generateId('DEP'),
    createdAt: nowIso(),
    no: generateNo('STR', input.date, KEYS.deposits),
    date: input.date,
    salesmanId,
    amount,
    expected: exp.total,
    diff: exp.total - amount,
    method: input.method,
    proof: input.method === 'Transfer' ? input.proof : null,
    status: 'Submitted',
    note: input.note.trim(),
    submittedAt: nowIso(),
    verifiedBy: null,
    verifiedByName: null,
    verifiedAt: null,
    financeNote: '',
  });
  notify({
    title: 'Setoran menunggu verifikasi',
    message: `${actor.name} mengajukan setoran ${row.no} sebesar ${rupiah(amount)}.`,
    type: 'warning',
    roles: ['finance'],
    link: '/setoran',
  });
  writeAudit({ module: 'Setoran', action: 'SUBMIT', description: `${actor.name} mengajukan setoran ${row.no} (${rupiah(amount)})`, entityId: row.id });
  return row;
}

export function startDepositReview(id: string) {
  const u = requirePerm('setoran.verifikasi');
  const d = getData<Deposit>(KEYS.deposits).find((x) => x.id === id);
  if (!d || d.status !== 'Submitted') throw new BizError('Setoran tidak dalam status Submitted.');
  updateData(KEYS.deposits, id, { status: 'Under Review', verifiedBy: u.id, verifiedByName: u.name });
  writeAudit({ module: 'Setoran', action: 'REVIEW', description: `Memeriksa setoran ${d.no}`, entityId: id });
}

export function verifyDeposit(id: string, decision: 'Approved' | 'Rejected', note: string) {
  const u = requirePerm('setoran.verifikasi');
  const d = getData<Deposit>(KEYS.deposits).find((x) => x.id === id);
  if (!d || !['Submitted', 'Under Review'].includes(d.status)) throw new BizError('Setoran tidak dapat diverifikasi pada status ini.');
  if (decision === 'Rejected' && note.trim().length < 5) throw new BizError('Catatan Finance wajib diisi saat menolak setoran.');
  updateData(KEYS.deposits, id, {
    status: decision,
    verifiedBy: u.id,
    verifiedByName: u.name,
    verifiedAt: nowIso(),
    financeNote: note.trim() || (decision === 'Approved' ? 'Sesuai mutasi rekening' : ''),
  });
  const sm = getSalesman(d.salesmanId);
  if (sm) {
    notify(
      decision === 'Approved'
        ? { title: 'Setoran disetujui', message: `Setoran ${d.no} telah disetujui Finance.`, type: 'success', userId: sm.userId, link: '/setoran' }
        : { title: 'Setoran ditolak', message: `Setoran ${d.no} ditolak: ${note.trim()}`, type: 'danger', userId: sm.userId, link: '/setoran' },
    );
  }
  writeAudit({
    module: 'Setoran',
    action: decision === 'Approved' ? 'APPROVE' : 'REJECT',
    description: `${u.name} ${decision === 'Approved' ? 'menyetujui' : 'menolak'} setoran ${d.no}`,
    entityId: id,
    changes: note.trim(),
  });
}

// ---------- DAILY CLOSING ----------
export interface ClosingCheck {
  key: string;
  label: string;
  done: boolean;
  detail: string;
  group: 'stok' | 'uang' | 'aktivitas' | 'penjualan';
}

export function closingStatus(salesmanId: string, date: string) {
  const handover = getData<FinanceHandover>(KEYS.financeHandovers).find((h) => h.salesmanId === salesmanId && h.date === date);
  const stockRows = getData<SalesmanStock>(KEYS.salesmanStock).filter((r) => r.salesmanId === salesmanId && r.qtyPack > 0);
  const remainingPack = stockRows.reduce((s, r) => s + r.qtyPack, 0);
  const pendingReturns = getData<StockReturn>(KEYS.stockReturns).filter((r) => r.salesmanId === salesmanId && r.status === 'Submitted');
  const pendingCount = pendingReturns.length;
  const deposits = getData<Deposit>(KEYS.deposits).filter((d) => d.salesmanId === salesmanId && d.date === date && d.status !== 'Rejected');
  const deposit = deposits[deposits.length - 1];
  const activeSession: WorkSession | null = getActiveSession(salesmanId);
  const salesCount = getData<Sale>(KEYS.sales).filter((s) => s.salesmanId === salesmanId && s.date === date).length;
  const payCount = getData<Payment>(KEYS.payments).filter((p) => p.salesmanId === salesmanId && p.date === date).length;

  const stockDone = remainingPack === 0;
  const warehouseDone = pendingCount === 0;
  const depositSubmitted = !!handover && deposit?.status === 'Approved';
  const activityDone = !activeSession;

  const checks: ClosingCheck[] = [
    { key: 'sales', label: 'Seluruh penjualan hari ini tercatat', done: true, detail: `${salesCount} transaksi tercatat`, group: 'penjualan' },
    { key: 'pay', label: 'Seluruh pembayaran outlet tercatat', done: true, detail: `${payCount} pembayaran tercatat`, group: 'penjualan' },
    {
      key: 'stock',
      label: 'Seluruh sisa stok telah dikembalikan',
      done: stockDone,
      detail: stockDone ? 'Stok yang dibawa sudah nol' : `Masih membawa ${remainingPack} pack`,
      group: 'stok',
    },
    {
      key: 'wh',
      label: 'Tidak ada pengembalian lama menunggu gudang',
      done: warehouseDone,
      detail: warehouseDone ? 'Tidak ada pengembalian menunggu' : `${pendingCount} pengembalian menunggu verifikasi gudang`,
      group: 'stok',
    },
    {
      key: 'deposit',
      label: 'Finance telah mencatat setoran dan sisa barang',
      done: depositSubmitted,
      detail: depositSubmitted ? `${deposit?.no} - dicatat ${handover?.recordedByName}` : 'Menunggu pencatatan serah terima oleh Finance',
      group: 'uang',
    },
    {
      key: 'activity',
      label: 'Aktivitas kerja telah diselesaikan',
      done: activityDone,
      detail: activityDone ? 'Tidak ada aktivitas yang berjalan' : 'Aktivitas GPS masih aktif',
      group: 'aktivitas',
    },
  ];

  let status: string;
  if (!stockDone || !depositSubmitted || !activityDone) status = 'Belum Selesai';
  else if (!warehouseDone || (deposit && ['Submitted', 'Under Review'].includes(deposit.status))) status = 'Menunggu Verifikasi';
  else if (deposit && deposit.status === 'Approved' && deposit.diff !== 0) status = 'Terdapat Selisih';
  else if (deposit && deposit.status === 'Approved') status = 'Selesai';
  else status = 'Belum Selesai';

  const warehouseStatus = warehouseDone ? 'Terverifikasi' : 'Menunggu';
  const financeStatus = !handover ? 'Belum Dicatat' : 'Dicatat';
  return { checks, status, deposit: deposit ?? null, remainingPack, warehouseStatus, financeStatus, stockDone, depositSubmitted, activityDone, warehouseDone };
}

export async function closeDay(salesmanId: string, date: string): Promise<DailyClosing> {
  requirePerm('closing');
  const st = closingStatus(salesmanId, date);
  const blocking = st.checks.filter((c) => !c.done && ['stock', 'deposit', 'activity', 'wh'].includes(c.key));
  if (blocking.length) {
    throw new BizError(`Closing belum dapat diselesaikan: ${blocking.map((b) => b.label.toLowerCase()).join('; ')}.`);
  }
  const response = await axios.post<{ data: DailyClosing }>('/api/sales-closing', { salesmanId, date });
  try { await hydrate(); } catch (error) { console.error('Closing tersimpan, tetapi pemuatan ulang data gagal.', error); }
  return response.data.data;
}

export type { Salesman, Visit };
