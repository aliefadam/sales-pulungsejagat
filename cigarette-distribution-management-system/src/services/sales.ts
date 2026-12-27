import { KEYS, getData, insertData, updateData, generateId } from '../lib/storage';
import { todayStr, fmtDate, rupiah } from '../lib/utils';
import { BizError, requirePerm, getSalesmanIdFor, writeAudit, notify, generateNo, nowIso, getSalesman } from './core';
import { productById, productName, getSalesmanAvailable, applySalesmanStock, qtyLabel } from './inventory';
import { targetFor, salesSlopOn, getActiveSession } from './field';
import type { Deposit, Outlet, Payment, PaymentMethod, Proof, Receivable, Sale, SaleItem, DailyClosing, Visit, Salesman, WorkSession, StockReturn, SalesmanStock } from '../types';

const isPosInt = (n: unknown) => Number.isInteger(Number(n)) && Number(n) > 0;

export interface SaleInput {
  outletId: string;
  items: { productId: string; unit: 'pack' | 'slop'; qty: number }[];
  payments: { amount: number; method: PaymentMethod; note: string; proof: Proof | null }[];
  notes: string;
  visitId?: string | null;
}

// ---------- TRANSAKSI PENJUALAN ----------
export function createSale(input: SaleInput): Sale {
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
  const balance = total - paid;
  const status = balance === 0 ? 'Lunas' : paid > 0 ? 'Dibayar Sebagian' : 'Belum Lunas';
  const date = todayStr();
  const ts = nowIso();
  const no = generateNo('INV', date, KEYS.sales);
  const saleId = generateId('SAL');

  const sale = insertData<Sale>(KEYS.sales, {
    id: saleId,
    createdAt: ts,
    no,
    date,
    ts,
    salesmanId,
    outletId: outlet.id,
    items,
    total,
    paid,
    balance,
    status,
    notes: input.notes.trim(),
    visitId: input.visitId ?? null,
    createdBy: actor.id,
    voidedAt: null,
  });

  for (const p of input.payments) {
    insertData<Payment>(KEYS.payments, {
      id: generateId('PAY'),
      createdAt: ts,
      no: generateNo('PAY', date, KEYS.payments),
      date,
      ts,
      kind: 'PENJUALAN',
      saleId,
      saleNo: no,
      outletId: outlet.id,
      salesmanId,
      amount: Number(p.amount),
      method: p.method,
      note: p.note.trim() || 'Pembayaran saat transaksi',
      proof: p.method === 'Bank Transfer' ? p.proof : null,
      userId: actor.id,
      userName: actor.name,
    });
  }

  insertData<Receivable>(KEYS.receivables, {
    id: generateId('RCV'),
    createdAt: ts,
    saleId,
    saleNo: no,
    outletId: outlet.id,
    salesmanId,
    date,
    totalBill: total,
    totalPaid: paid,
    remaining: balance,
    status: balance === 0 ? 'Lunas' : paid > 0 ? 'Sebagian' : 'Belum Dibayar',
  });

  for (const [pid, v] of agg) {
    applySalesmanStock(salesmanId, pid, -v.qtyPack, 'SALE_DEDUCTION', no, `Penjualan ke ${outlet.name}`);
  }

  if (input.visitId) {
    updateData(KEYS.visits, input.visitId, { saleId });
  }

  writeAudit({
    module: 'Penjualan',
    action: 'CREATE',
    description: `${actor.name} membuat transaksi ${no} di ${outlet.name}: ${rupiah(total)} (${status})`,
    entityId: saleId,
  });

  // Notifikasi pencapaian target (dihitung dari slop yang benar-benar terjual)
  const target = targetFor(salesmanId, date);
  const slopToday = salesSlopOn(salesmanId, date).slop;
  if (target > 0 && slopToday >= target) {
    const sm = getSalesman(salesmanId);
    notify({
      title: 'Target penjualan tercapai',
      message: `${sm?.name ?? 'Salesman'} mencapai ${slopToday.toFixed(1)} dari target ${target} slop hari ini.`,
      type: 'success',
      roles: ['supervisor', 'admin'],
      link: '/target',
      key: `TARGET-${salesmanId}-${date}`,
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
  const depositSubmitted = !!deposit;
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
      label: 'Gudang telah mengonfirmasi pengembalian stok',
      done: warehouseDone,
      detail: warehouseDone ? 'Tidak ada pengembalian menunggu' : `${pendingCount} pengembalian menunggu verifikasi gudang`,
      group: 'stok',
    },
    {
      key: 'deposit',
      label: 'Setoran harian telah diajukan',
      done: depositSubmitted,
      detail: depositSubmitted ? `${deposit.no} - ${deposit.status}` : 'Belum ada setoran untuk tanggal ini',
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
  const financeStatus = !deposit ? 'Belum Diajukan' : deposit.status === 'Approved' ? 'Disetujui' : deposit.status === 'Rejected' ? 'Ditolak' : 'Menunggu';
  return { checks, status, deposit: deposit ?? null, remainingPack, warehouseStatus, financeStatus, stockDone, depositSubmitted, activityDone, warehouseDone };
}

export function closeDay(salesmanId: string, date: string): DailyClosing {
  requirePerm('closing');
  const st = closingStatus(salesmanId, date);
  const blocking = st.checks.filter((c) => !c.done && ['stock', 'deposit', 'activity'].includes(c.key));
  if (blocking.length) {
    throw new BizError(`Closing belum dapat diselesaikan: ${blocking.map((b) => b.label.toLowerCase()).join('; ')}.`);
  }
  const existing = getData<DailyClosing>(KEYS.closings).find((c) => c.salesmanId === salesmanId && c.date === date);
  const payload = { status: st.status, closedAt: nowIso() };
  if (existing) {
    updateData(KEYS.closings, existing.id, payload);
  }
  const row = existing
    ? { ...existing, ...payload }
    : insertData<DailyClosing>(KEYS.closings, { id: generateId('CLS'), createdAt: nowIso(), salesmanId, date, ...payload });
  const sm = getSalesman(salesmanId);
  writeAudit({ module: 'Daily Closing', action: 'CLOSE', description: `Closing ${sm?.name ?? ''} tanggal ${fmtDate(date)}: ${st.status}`, entityId: row.id });
  return row;
}

export type { Salesman, Visit };
