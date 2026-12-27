import { KEYS, getData, saveData, insertData, updateData, generateId } from '../lib/storage';
import { todayStr } from '../lib/utils';
import { BizError, requirePerm, getCurrentUser, writeAudit, notify, generateNo, nowIso, getSalesmanIdFor, getSalesman } from './core';
import type { Product, ProductionReceipt, StockBalance, SalesmanStock, StockRequest, StockReturn, Movement, MovementType, Salesman, User } from '../types';

const isPosInt = (n: unknown) => Number.isInteger(Number(n)) && Number(n) > 0;

export function productById(id: string): Product | undefined {
  return getData<Product>(KEYS.products).find((p) => p.id === id);
}

export function productName(id: string): string {
  const p = productById(id);
  return p ? `${p.brand} ${p.variant}` : id;
}

// Format stok dalam slop + pack, contoh: "2 slop 3 pack (23 pack)"
export function qtyLabel(packs: number, product?: Product): string {
  if (!product) return `${packs} pack`;
  const slop = Math.floor(packs / product.packPerSlop);
  const rest = packs % product.packPerSlop;
  if (slop === 0) return `${packs} pack`;
  return `${slop} slop${rest ? ` ${rest} pack` : ''}`;
}

export function getWarehouseQty(productId: string): number {
  return getData<StockBalance>(KEYS.warehouseStock).find((r) => r.productId === productId)?.qtyPack ?? 0;
}

export function getSalesmanQty(salesmanId: string, productId: string): number {
  return getData<SalesmanStock>(KEYS.salesmanStock).find((r) => r.salesmanId === salesmanId && r.productId === productId)?.qtyPack ?? 0;
}

export function getSalesmanTotalQty(salesmanId: string): number {
  return getData<SalesmanStock>(KEYS.salesmanStock)
    .filter((r) => r.salesmanId === salesmanId)
    .reduce((s, r) => s + r.qtyPack, 0);
}

// Stok yang sedang dalam proses pengembalian (belum dikonfirmasi gudang) tidak boleh dijual.
export function getPendingReturnQty(salesmanId: string, productId: string): number {
  return getData<StockReturn>(KEYS.stockReturns)
    .filter((r) => r.salesmanId === salesmanId && r.status === 'Submitted')
    .flatMap((r) => r.items)
    .filter((i) => i.productId === productId)
    .reduce((s, i) => s + i.qtyPack, 0);
}

export function getSalesmanAvailable(salesmanId: string, productId: string): number {
  return Math.max(0, getSalesmanQty(salesmanId, productId) - getPendingReturnQty(salesmanId, productId));
}

export function getTotalWarehouseQty(): number {
  return getData<StockBalance>(KEYS.warehouseStock).reduce((s, r) => s + r.qtyPack, 0);
}

function pushMovement(m: {
  date?: string;
  type: MovementType;
  productId: string;
  location: 'WAREHOUSE' | 'SALESMAN';
  salesmanId?: string | null;
  delta: number;
  balanceAfter: number;
  refNo: string;
  note: string;
}) {
  const u = getCurrentUser();
  insertData<Movement>(KEYS.stockMovements, {
    id: generateId('MV'),
    createdAt: nowIso(),
    ts: nowIso(),
    date: m.date ?? todayStr(),
    type: m.type,
    productId: m.productId,
    location: m.location,
    salesmanId: m.salesmanId ?? null,
    delta: m.delta,
    balanceAfter: m.balanceAfter,
    refNo: m.refNo,
    userId: u?.id ?? 'SYSTEM',
    userName: u?.name ?? 'Sistem',
    note: m.note,
  });
}

function setWarehouseQty(productId: string, qty: number) {
  const rows = getData<StockBalance>(KEYS.warehouseStock);
  const idx = rows.findIndex((r) => r.productId === productId);
  const next = [...rows];
  if (idx >= 0) next[idx] = { ...rows[idx], qtyPack: qty, updatedAt: nowIso() };
  else next.push({ id: `WS-${productId}`, createdAt: nowIso(), updatedAt: nowIso(), productId, qtyPack: qty });
  saveData(KEYS.warehouseStock, next);
}

function setSalesmanQty(salesmanId: string, productId: string, qty: number) {
  const rows = getData<SalesmanStock>(KEYS.salesmanStock);
  const idx = rows.findIndex((r) => r.salesmanId === salesmanId && r.productId === productId);
  const next = [...rows];
  if (idx >= 0) next[idx] = { ...rows[idx], qtyPack: qty, updatedAt: nowIso() };
  else next.push({ id: `SS-${salesmanId}-${productId}`, createdAt: nowIso(), updatedAt: nowIso(), salesmanId, productId, qtyPack: qty });
  saveData(KEYS.salesmanStock, next);
}

// Mutasi stok gudang: selalu tercatat di stock movement, tidak boleh negatif.
export function applyWarehouseStock(productId: string, delta: number, type: MovementType, refNo: string, note: string, date?: string) {
  const before = getWarehouseQty(productId);
  const after = before + delta;
  if (after < 0) throw new BizError(`Stok gudang ${productName(productId)} tidak mencukupi. Tersedia ${before} pack.`);
  setWarehouseQty(productId, after);
  pushMovement({ date, type, productId, location: 'WAREHOUSE', delta, balanceAfter: after, refNo, note });
}

export function applySalesmanStock(salesmanId: string, productId: string, delta: number, type: MovementType, refNo: string, note: string) {
  const before = getSalesmanQty(salesmanId, productId);
  const after = before + delta;
  if (after < 0) throw new BizError(`Stok salesman untuk ${productName(productId)} tidak mencukupi.`);
  setSalesmanQty(salesmanId, productId, after);
  pushMovement({ type, productId, location: 'SALESMAN', salesmanId, delta, balanceAfter: after, refNo, note });
}

// Saldo awal pada tanggal tertentu (sebelum tanggal tsb) dihitung dari histori movement.
export function balanceBeforeDate(location: 'WAREHOUSE' | 'SALESMAN', salesmanId: string | null, productId: string, date: string): number {
  return getData<Movement>(KEYS.stockMovements)
    .filter((m) => m.location === location && m.productId === productId && (location === 'WAREHOUSE' || m.salesmanId === salesmanId) && m.date < date)
    .reduce((s, m) => s + m.delta, 0);
}

// ---------- PENERIMAAN PRODUKSI ----------
export function createProductionReceipt(input: { date: string; productId: string; producedPack: number; productionNote: string; note: string }): ProductionReceipt {
  requirePerm('produksi.terima');
  if (!productById(input.productId)) throw new BizError('Produk wajib dipilih.');
  if (!isPosInt(input.producedPack)) throw new BizError('Jumlah produksi harus bilangan bulat lebih dari 0 (pack).');
  if (!input.productionNote.trim() || input.productionNote.trim().length < 3) throw new BizError('Nomor catatan produksi wajib diisi.');
  if (input.date > todayStr()) throw new BizError('Tanggal penerimaan tidak boleh di masa depan.');
  const row = insertData<ProductionReceipt>(KEYS.productionReceipts, {
    id: generateId('RCV'),
    createdAt: nowIso(),
    no: generateNo('PRD', input.date, KEYS.productionReceipts),
    date: input.date,
    productId: input.productId,
    producedPack: Number(input.producedPack),
    receivedPack: null,
    productionNote: input.productionNote.trim(),
    status: 'Draft',
    note: input.note.trim(),
    confirmedAt: null,
    confirmedBy: null,
    confirmedByName: null,
  });
  writeAudit({ module: 'Penerimaan Produksi', action: 'CREATE', description: `Mencatat penerimaan produksi ${row.no} (Draft)`, entityId: row.id });
  return row;
}

// Stok gudang hanya bertambah setelah penerimaan dikonfirmasi.
export function confirmProductionReceipt(id: string, receivedPack: number, note: string) {
  const u = requirePerm('produksi.terima');
  const r = getData<ProductionReceipt>(KEYS.productionReceipts).find((x) => x.id === id);
  if (!r) throw new BizError('Penerimaan tidak ditemukan.');
  if (r.status !== 'Draft') throw new BizError('Penerimaan ini sudah dikonfirmasi.');
  if (!isPosInt(receivedPack)) throw new BizError('Jumlah fisik yang diterima harus bilangan bulat lebih dari 0.');
  applyWarehouseStock(r.productId, Number(receivedPack), 'PRODUCTION_RECEIVE', r.no, `Penerimaan produksi ${r.productionNote}`, r.date);
  updateData(KEYS.productionReceipts, id, {
    status: 'Diterima',
    receivedPack: Number(receivedPack),
    confirmedAt: nowIso(),
    confirmedBy: u.id,
    confirmedByName: u.name,
    note: note.trim() || r.note,
  });
  writeAudit({
    module: 'Penerimaan Produksi',
    action: 'CONFIRM',
    description: `Warehouse menerima hasil produksi ${r.no}: ${receivedPack} pack ${productName(r.productId)}`,
    entityId: id,
    changes: r.producedPack !== Number(receivedPack) ? `Produksi ${r.producedPack} vs fisik ${receivedPack}` : '',
  });
}

// ---------- PERMINTAAN STOK ----------
export function createStockRequest(input: { items: { productId: string; requestedPack: number }[]; notes: string; submit: boolean }): StockRequest {
  const actor = requirePerm('permintaan.ajukan');
  const salesmanId = getSalesmanIdFor(actor);
  if (!salesmanId) throw new BizError('Akun Anda tidak terhubung dengan data salesman.');
  const items = input.items.filter((i) => Number(i.requestedPack) > 0);
  if (!items.length) throw new BizError('Pilih minimal satu produk dengan jumlah lebih dari 0.');
  if (items.some((i) => !isPosInt(i.requestedPack))) throw new BizError('Jumlah permintaan harus bilangan bulat (pack).');
  if (new Set(items.map((i) => i.productId)).size !== items.length) throw new BizError('Produk tidak boleh ganda dalam satu permintaan.');
  const today = todayStr();
  const sm = getSalesman(salesmanId);
  const row = insertData<StockRequest>(KEYS.stockRequests, {
    id: generateId('REQ'),
    createdAt: nowIso(),
    no: generateNo('REQ', today, KEYS.stockRequests),
    date: today,
    salesmanId,
    status: input.submit ? 'Submitted' : 'Draft',
    items: items.map((i) => ({ productId: i.productId, requestedPack: Number(i.requestedPack), issuedPack: null })),
    notes: input.notes.trim(),
    submittedAt: input.submit ? nowIso() : null,
    processedBy: null,
    processedByName: null,
    processedAt: null,
    readyAt: null,
    issuedAt: null,
    deliveredByName: null,
    receivedByName: null,
    rejectReason: '',
  });
  if (input.submit) {
    notify({ title: 'Permintaan stok baru', message: `${sm?.name ?? 'Salesman'} mengajukan permintaan ${row.no} (${items.length} produk).`, type: 'info', roles: ['warehouse'], link: '/inventory/permintaan' });
  }
  writeAudit({ module: 'Permintaan Stok', action: input.submit ? 'SUBMIT' : 'DRAFT', description: `${sm?.name ?? ''} membuat permintaan stok ${row.no}`, entityId: row.id });
  return row;
}

function ownRequest(id: string): StockRequest {
  const actor = requirePerm('permintaan.ajukan');
  const r = getData<StockRequest>(KEYS.stockRequests).find((x) => x.id === id);
  if (!r) throw new BizError('Permintaan tidak ditemukan.');
  if (r.salesmanId !== getSalesmanIdFor(actor)) throw new BizError('Anda hanya dapat mengelola permintaan milik Anda.');
  return r;
}

export function submitStockRequest(id: string) {
  const r = ownRequest(id);
  if (r.status !== 'Draft') throw new BizError('Hanya permintaan Draft yang dapat diajukan.');
  updateData(KEYS.stockRequests, id, { status: 'Submitted', submittedAt: nowIso() });
  notify({ title: 'Permintaan stok baru', message: `Permintaan ${r.no} menunggu diproses gudang.`, type: 'info', roles: ['warehouse'], link: '/inventory/permintaan' });
  writeAudit({ module: 'Permintaan Stok', action: 'SUBMIT', description: `Mengajukan permintaan ${r.no}`, entityId: id });
}

export function cancelStockRequest(id: string) {
  const r = ownRequest(id);
  if (!['Draft', 'Submitted'].includes(r.status)) throw new BizError('Permintaan yang sudah diproses tidak dapat dibatalkan.');
  updateData(KEYS.stockRequests, id, { status: 'Cancelled' });
  writeAudit({ module: 'Permintaan Stok', action: 'CANCEL', description: `Membatalkan permintaan ${r.no}`, entityId: id });
}

export function startProcessing(id: string) {
  const u = requirePerm('permintaan.proses');
  const r = getData<StockRequest>(KEYS.stockRequests).find((x) => x.id === id);
  if (!r || r.status !== 'Submitted') throw new BizError('Permintaan tidak dalam status Submitted.');
  updateData(KEYS.stockRequests, id, { status: 'Processing', processedBy: u.id, processedByName: u.name, processedAt: nowIso() });
  writeAudit({ module: 'Permintaan Stok', action: 'PROCESS', description: `Memproses permintaan ${r.no}`, entityId: id });
}

// Jumlah aktual dapat berbeda dari permintaan apabila stok terbatas.
export function prepareStockRequest(id: string, issued: Record<string, number>) {
  const u = requirePerm('permintaan.proses');
  const r = getData<StockRequest>(KEYS.stockRequests).find((x) => x.id === id);
  if (!r || !['Submitted', 'Processing'].includes(r.status)) throw new BizError('Permintaan tidak dapat disiapkan pada status ini.');
  const items = r.items.map((it) => {
    const v = Number(issued[it.productId] ?? 0);
    if (!Number.isInteger(v) || v < 0) throw new BizError(`Jumlah siap untuk ${productName(it.productId)} tidak valid.`);
    if (v > it.requestedPack) throw new BizError(`Jumlah siap ${productName(it.productId)} melebihi permintaan (${it.requestedPack} pack).`);
    if (v > getWarehouseQty(it.productId)) throw new BizError(`Stok gudang ${productName(it.productId)} hanya ${getWarehouseQty(it.productId)} pack.`);
    return { ...it, issuedPack: v };
  });
  if (items.every((i) => (i.issuedPack ?? 0) === 0)) throw new BizError('Minimal satu produk harus disiapkan.');
  updateData(KEYS.stockRequests, id, { items, status: 'Ready', readyAt: nowIso(), processedBy: u.id, processedByName: u.name, processedAt: r.processedAt ?? nowIso() });
  const sm = getSalesman(r.salesmanId);
  if (sm) notify({ title: 'Stok siap diambil', message: `Permintaan ${r.no} sudah disiapkan. Silakan periksa dan konfirmasi penerimaan.`, type: 'success', userId: sm.userId, link: '/inventory/permintaan' });
  writeAudit({ module: 'Permintaan Stok', action: 'READY', description: `Menyiapkan permintaan ${r.no}`, entityId: id });
}

export function rejectStockRequest(id: string, reason: string) {
  requirePerm('permintaan.proses');
  if (reason.trim().length < 5) throw new BizError('Alasan penolakan wajib diisi.');
  const r = getData<StockRequest>(KEYS.stockRequests).find((x) => x.id === id);
  if (!r || !['Submitted', 'Processing'].includes(r.status)) throw new BizError('Permintaan tidak dapat ditolak pada status ini.');
  updateData(KEYS.stockRequests, id, { status: 'Rejected', rejectReason: reason.trim() });
  const sm = getSalesman(r.salesmanId);
  if (sm) notify({ title: 'Permintaan stok ditolak', message: `${r.no}: ${reason.trim()}`, type: 'danger', userId: sm.userId, link: '/inventory/permintaan' });
  writeAudit({ module: 'Permintaan Stok', action: 'REJECT', description: `Menolak permintaan ${r.no}: ${reason.trim()}`, entityId: id });
}

// Serah terima dikonfirmasi salesman: barang berpindah dari gudang ke stok salesman.
export function confirmStockRequest(id: string) {
  const actor = requirePerm('permintaan.ajukan');
  const r = ownRequest(id);
  if (r.status !== 'Ready') throw new BizError('Permintaan belum siap diambil.');
  for (const it of r.items) {
    const q = it.issuedPack ?? 0;
    if (q > getWarehouseQty(it.productId)) throw new BizError(`Stok gudang ${productName(it.productId)} tidak mencukupi untuk diserahkan.`);
  }
  for (const it of r.items) {
    const q = it.issuedPack ?? 0;
    if (q <= 0) continue;
    applyWarehouseStock(it.productId, -q, 'STOCK_ISSUE', r.no, `Pengeluaran stok ke salesman (${r.no})`);
    applySalesmanStock(r.salesmanId, it.productId, q, 'STOCK_ISSUE', r.no, `Penerimaan stok dari gudang (${r.no})`);
  }
  updateData(KEYS.stockRequests, id, {
    status: 'Issued',
    issuedAt: nowIso(),
    deliveredByName: r.processedByName,
    receivedByName: actor.name,
  });
  notify({ title: 'Pengambilan stok berhasil', message: `${actor.name} telah mengonfirmasi penerimaan ${r.no}.`, type: 'success', roles: ['warehouse'], link: '/inventory/pengeluaran' });
  writeAudit({ module: 'Pengeluaran Stok', action: 'ISSUE', description: `Pengeluaran stok ${r.no} diserahkan kepada ${actor.name}`, entityId: id });
}

// ---------- PENGEMBALIAN STOK ----------
export function createStockReturn(input: { items: { productId: string; qtyPack: number }[]; note: string }): StockReturn {
  const actor = requirePerm('pengembalian.ajukan');
  const salesmanId = getSalesmanIdFor(actor);
  if (!salesmanId) throw new BizError('Akun Anda tidak terhubung dengan data salesman.');
  const items = input.items.filter((i) => Number(i.qtyPack) > 0);
  if (!items.length) throw new BizError('Masukkan jumlah pengembalian minimal untuk satu produk.');
  for (const it of items) {
    if (!isPosInt(it.qtyPack)) throw new BizError('Jumlah pengembalian harus bilangan bulat.');
    const avail = getSalesmanAvailable(salesmanId, it.productId);
    if (it.qtyPack > avail) throw new BizError(`Jumlah kembali ${productName(it.productId)} melebihi stok yang Anda bawa (${avail} pack).`);
  }
  const today = todayStr();
  const row = insertData<StockReturn>(KEYS.stockReturns, {
    id: generateId('RTN'),
    createdAt: nowIso(),
    no: generateNo('RTN', today, KEYS.stockReturns),
    date: today,
    salesmanId,
    status: 'Submitted',
    items: items.map((i) => ({ productId: i.productId, qtyPack: Number(i.qtyPack), receivedPack: null })),
    note: input.note.trim(),
    submittedAt: nowIso(),
    confirmedAt: null,
    confirmedBy: null,
    confirmedByName: null,
    rejectReason: '',
  });
  notify({ title: 'Pengembalian stok menunggu verifikasi', message: `${actor.name} mengajukan pengembalian ${row.no}.`, type: 'info', roles: ['warehouse'], link: '/inventory/pengembalian' });
  writeAudit({ module: 'Pengembalian Stok', action: 'SUBMIT', description: `Mengajukan pengembalian stok ${row.no}`, entityId: row.id });
  return row;
}

export function confirmStockReturn(id: string, received: Record<string, number>, note: string) {
  const u = requirePerm('pengembalian.verifikasi');
  const r = getData<StockReturn>(KEYS.stockReturns).find((x) => x.id === id);
  if (!r || r.status !== 'Submitted') throw new BizError('Pengembalian tidak dalam status menunggu verifikasi.');
  const items = r.items.map((it) => {
    const v = received[it.productId] === undefined ? it.qtyPack : Number(received[it.productId]);
    if (!Number.isInteger(v) || v < 0 || v > it.qtyPack) throw new BizError(`Jumlah fisik ${productName(it.productId)} harus 0 - ${it.qtyPack} pack.`);
    return { ...it, receivedPack: v };
  });
  for (const it of items) {
    if ((it.receivedPack ?? 0) <= 0) continue;
    applySalesmanStock(r.salesmanId, it.productId, -(it.receivedPack as number), 'STOCK_RETURN', r.no, `Pengembalian stok ke gudang (${r.no})`);
    applyWarehouseStock(it.productId, it.receivedPack as number, 'STOCK_RETURN', r.no, `Pengembalian dari salesman (${r.no})`);
  }
  updateData(KEYS.stockReturns, id, {
    items,
    status: 'Confirmed',
    confirmedAt: nowIso(),
    confirmedBy: u.id,
    confirmedByName: u.name,
    note: note.trim() ? `${r.note ? r.note + ' | ' : ''}${note.trim()}` : r.note,
  });
  const sm = getSalesman(r.salesmanId);
  if (sm) notify({ title: 'Pengembalian stok berhasil', message: `Gudang telah menerima pengembalian ${r.no}.`, type: 'success', userId: sm.userId, link: '/inventory/pengembalian' });
  const diff = items.filter((i) => (i.receivedPack ?? 0) !== i.qtyPack);
  writeAudit({
    module: 'Pengembalian Stok',
    action: 'CONFIRM',
    description: `Warehouse ${u.name} mengonfirmasi pengembalian ${r.no}`,
    entityId: id,
    changes: diff.length ? `Selisih pada ${diff.length} produk` : '',
  });
}

export function rejectStockReturn(id: string, reason: string) {
  requirePerm('pengembalian.verifikasi');
  if (reason.trim().length < 5) throw new BizError('Alasan penolakan wajib diisi.');
  const r = getData<StockReturn>(KEYS.stockReturns).find((x) => x.id === id);
  if (!r || r.status !== 'Submitted') throw new BizError('Pengembalian tidak dapat ditolak.');
  updateData(KEYS.stockReturns, id, { status: 'Rejected', rejectReason: reason.trim() });
  const sm = getSalesman(r.salesmanId);
  if (sm) notify({ title: 'Pengembalian stok ditolak', message: `${r.no}: ${reason.trim()}`, type: 'danger', userId: sm.userId });
  writeAudit({ module: 'Pengembalian Stok', action: 'REJECT', description: `Menolak pengembalian ${r.no}`, entityId: id });
}

// ---------- KOREKSI STOK (Admin, dengan alasan & audit) ----------
export function adjustWarehouseStock(productId: string, newQty: number, reason: string) {
  requirePerm('stok.koreksi');
  if (reason.trim().length < 5) throw new BizError('Alasan koreksi wajib diisi (minimal 5 karakter).');
  if (!Number.isInteger(Number(newQty)) || Number(newQty) < 0) throw new BizError('Stok akhir harus bilangan bulat dan tidak negatif.');
  const cur = getWarehouseQty(productId);
  const delta = Number(newQty) - cur;
  if (delta === 0) throw new BizError('Tidak ada perubahan stok.');
  applyWarehouseStock(productId, delta, 'ADJUSTMENT', generateId('ADJ'), `Koreksi stok: ${reason.trim()}`);
  writeAudit({
    module: 'Inventory',
    action: 'ADJUSTMENT',
    description: `Koreksi stok gudang ${productName(productId)}: ${cur} -> ${newQty} pack`,
    entityId: productId,
    changes: reason.trim(),
  });
}

export type { Salesman, User };
