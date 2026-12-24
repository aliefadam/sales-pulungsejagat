import { KEYS, saveData, clearAllData } from '../lib/storage';
import { hashPassword, addDays, todayStr, mulberry32, parseDate } from '../lib/utils';
import { SETTINGS_DEFAULT } from './core';
import type { Sale, Payment, Receivable, Deposit, Visit, WorkSession, TrackPoint, StockRequest, StockReturn, ProductionReceipt, Movement, Product } from '../types';

export const SEED_VERSION = '2025.1-demo';

const PRODUCT_DEFS = [
  { sku: 'MHK-KF12', brand: 'Mahkota', variant: 'Kretek Filter 12', pack: 18500, slop: 183000, pps: 10, prod: 2500, desc: 'Kretek filter 12 mg, isi 20 batang per pack' },
  { sku: 'MHK-KM16', brand: 'Mahkota', variant: 'Kretek Mild 16', pack: 19000, slop: 188000, pps: 10, prod: 2000, desc: 'Kretek mild 16 mg, isi 20 batang per pack' },
  { sku: 'MHK-KS20', brand: 'Mahkota', variant: 'Kretek Special 20', pack: 22000, slop: 218000, pps: 10, prod: 900, desc: 'Kretek special 20 mg, varian premium' },
  { sku: 'NSA-MLD16', brand: 'Nusa', variant: 'Mild Premium 16', pack: 21500, slop: 213000, pps: 10, prod: 1600, desc: 'Mild premium, rasa ringan' },
  { sku: 'NSA-PRM20', brand: 'Nusa', variant: 'Premium Lights 20', pack: 24000, slop: 238000, pps: 10, prod: 300, desc: 'Lights premium 20 mg' },
  { sku: 'BHR-KRT12', brand: 'Bahari', variant: 'Kretek 12', pack: 15500, slop: 153000, pps: 10, prod: 2200, desc: 'Kretek ekonomis 12 mg' },
  { sku: 'BHR-MNT16', brand: 'Bahari', variant: 'Filter Menthol 16', pack: 17000, slop: 168000, pps: 10, prod: 1100, desc: 'Filter menthol segar' },
  { sku: 'GRD-FLT16', brand: 'Garuda', variant: 'Filter 16', pack: 16500, slop: 163000, pps: 10, prod: 1400, desc: 'Filter 16 mg' },
  { sku: 'GRD-SPC20', brand: 'Garuda', variant: 'Special 20', pack: 20000, slop: 232000, pps: 12, prod: 250, desc: 'Special 20 mg, 12 pack per slop (konfigurasi khusus)' },
  { sku: 'SNR-LGT14', brand: 'Sinar', variant: 'Light 14', pack: 18000, slop: 178000, pps: 10, prod: 1800, desc: 'Light 14 mg' },
];

const TERRITORIES = [
  { id: 'TRW-JKS', code: 'WIL-JKS', name: 'Jakarta Selatan', description: 'Outlet area Jakarta Selatan dan sekitarnya', lat: -6.2615, lng: 106.8106 },
  { id: 'TRW-BDG', code: 'WIL-BDG', name: 'Bandung Kota', description: 'Outlet area Bandung Kota dan Cimahi', lat: -6.9175, lng: 107.6191 },
  { id: 'TRW-BKS', code: 'WIL-BKS', name: 'Bekasi', description: 'Outlet area Bekasi dan Bekasi Utara', lat: -6.2383, lng: 107.0003 },
];

const USERS = [
  { id: 'U-SA', name: 'Budi Santoso', username: 'superadmin', pw: 'super123', role: 'superadmin', phone: '0811-100-001' },
  { id: 'U-AD', name: 'Sari Wulandari', username: 'admin', pw: 'admin123', role: 'admin', phone: '0811-100-002' },
  { id: 'U-WH1', name: 'Herman Gudang', username: 'gudang1', pw: 'gudang123', role: 'warehouse', phone: '0811-100-003' },
  { id: 'U-WH2', name: 'Yanti Stok', username: 'gudang2', pw: 'gudang123', role: 'warehouse', phone: '0811-100-004' },
  { id: 'U-FN', name: 'Maya Finance', username: 'finance', pw: 'finance123', role: 'finance', phone: '0811-100-005' },
  { id: 'U-SV1', name: 'Andi Supervisor', username: 'spv1', pw: 'spv123', role: 'supervisor', phone: '0811-100-006' },
  { id: 'U-SV2', name: 'Lestari Supervisor', username: 'spv2', pw: 'spv123', role: 'supervisor', phone: '0811-100-007' },
];

const SALESMEN = [
  { name: 'Rizky Pratama', terr: 'TRW-JKS', target: 12, address: 'Jl. Cipete Raya No. 12, Jakarta Selatan' },
  { name: 'Dimas Saputra', terr: 'TRW-JKS', target: 10, address: 'Jl. Fatmawati No. 45, Jakarta Selatan' },
  { name: 'Agus Setiawan', terr: 'TRW-BDG', target: 14, address: 'Jl. Dago Atas No. 8, Bandung' },
  { name: 'Fajar Nugroho', terr: 'TRW-BDG', target: 9, address: 'Jl. Setiabudi No. 21, Bandung' },
  { name: 'Bayu Hidayat', terr: 'TRW-BKS', target: 13, address: 'Jl. Ahmad Yani No. 60, Bekasi' },
  { name: 'Eko Wibowo', terr: 'TRW-BKS', target: 8, address: 'Jl. Chairil Anwar No. 17, Bekasi' },
];

const OUTLET_NAMES = [
  'Warung Berkah Jaya', 'Toko Sumber Rejeki', 'Kios Pak Man', 'Minimarket Sejahtera',
  'Warung Bu Tini', 'Toko Maju Bersama', 'Kios Sinar Pagi', 'Toko Barokah',
  'Warung Mbak Rini', 'Kios Anggrek', 'Toko Sentosa', 'Warung Pojok',
  'Kios Melati', 'Toko Makmur Abadi', 'Warung Sabar', 'Toko Tiga Saudara',
  'Kios Pelita', 'Warung Kopi Asik', 'Toko Ciptaan', 'Kios Harapan',
  'Warung Bang Jo', 'Toko Sejati', 'Kios Cahaya', 'Minimarket Pelangi',
];
const OWNERS = ['Pak Ahmad', 'Bu Siti', 'Pak Joko', 'Bu Dewi', 'Pak Hasan', 'Bu Yuli', 'Pak Surya', 'Bu Ratna', 'Pak Dedi', 'Bu Mega', 'Pak Wahyu', 'Bu Nur'];
const STREETS = ['Jl. Melati', 'Jl. Mawar', 'Jl. Anggrek', 'Jl. Kenanga', 'Jl. Dahlia', 'Jl. Cempaka', 'Jl. Flamboyan', 'Jl. Kamboja'];

export function buildSeed(): Record<string, any[]> {
  const rnd = mulberry32(20250101);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
  const today = todayStr();
  const ts = (date: string, h: number, m = 0) => {
    const d = parseDate(date);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  };
  const created = ts(addDays(today, -30), 8);

  const seqs: Record<string, number> = {};
  const noFor = (prefix: string, date: string) => {
    const k = prefix + date;
    seqs[k] = (seqs[k] || 0) + 1;
    return `${prefix}-${date.replace(/-/g, '')}-${String(seqs[k]).padStart(4, '0')}`;
  };
  let seq = 0;
  const nid = (p: string) => `${p}-${String(++seq).padStart(5, '0')}`;

  // Data
  const products: Product[] = PRODUCT_DEFS.map((p, i) => ({
    id: `PRD-${String(i + 1).padStart(2, '0')}`,
    createdAt: created,
    deletedAt: null,
    sku: p.sku,
    brand: p.brand,
    variant: p.variant,
    description: p.desc,
    pricePerPack: p.pack,
    pricePerSlop: p.slop,
    baseUnit: 'batang',
    basePerPack: 20,
    packPerSlop: p.pps,
    active: true,
  }));
  const pid = (i: number) => products[i].id;
  const prodOf = (id: string) => products.find((p) => p.id === id)!;

  const users = [
    ...USERS.map((u) => ({ id: u.id, createdAt: created, deletedAt: null, name: u.name, username: u.username, passwordHash: hashPassword(u.pw), role: u.role, phone: u.phone, active: true })),
    ...SALESMEN.map((s, i) => ({ id: `U-SL${i + 1}`, createdAt: created, deletedAt: null, name: s.name, username: `sales${i + 1}`, passwordHash: hashPassword('sales123'), role: 'salesman', phone: `0813-200-00${i + 1}`, active: true })),
  ];
  const userName = (id: string) => users.find((u) => u.id === id)?.name ?? 'Sistem';

  const territories = TERRITORIES.map((t) => ({ ...t, createdAt: created, deletedAt: null }));
  const salesmen = SALESMEN.map((s, i) => ({
    id: `SM-0${i + 1}`,
    createdAt: created,
    deletedAt: null,
    userId: `U-SL${i + 1}`,
    name: s.name,
    username: `sales${i + 1}`,
    phone: `0813-200-00${i + 1}`,
    address: s.address,
    territoryId: s.terr,
    dailyTargetSlop: s.target,
    active: true,
  }));

  const targets: any[] = [];
  salesmen.forEach((s, i) => {
    targets.push({ id: nid('TGT'), createdAt: created, salesmanId: s.id, dailyTargetSlop: i === 0 ? s.dailyTargetSlop - 2 : s.dailyTargetSlop, effectiveFrom: addDays(today, -30), note: 'Target awal salesman', updatedBy: 'Maya Finance' });
    if (i === 0) targets.push({ id: nid('TGT'), createdAt: ts(addDays(today, -10), 8), salesmanId: s.id, dailyTargetSlop: s.dailyTargetSlop, effectiveFrom: addDays(today, -10), note: 'Penyesuaian target musim ramai', updatedBy: 'Sari Wulandari' });
  });

  // Outlet (24), salesman 1 : 4 outlet. Outlet ke-24 diarsipkan (demo arsip).
  const outlets = OUTLET_NAMES.map((name, i) => {
    const sIdx = Math.floor(i / 4);
    const s = salesmen[sIdx];
    const t = territories.find((x) => x.id === s.territoryId)!;
    return {
      id: `OUT-${String(i + 1).padStart(3, '0')}`,
      createdAt: ts(addDays(today, -(40 - i)), 9),
      deletedAt: null,
      code: `OTL-${String(i + 1).padStart(4, '0')}`,
      name,
      owner: OWNERS[i % OWNERS.length],
      phone: `0812${String(3000000 + i * 137331).slice(-8)}`,
      address: `${pick(STREETS)} No. ${10 + i * 3}, ${t.name}`,
      lat: +(t.lat + (rnd() - 0.5) * 0.05).toFixed(6),
      lng: +(t.lng + (rnd() - 0.5) * 0.05).toFixed(6),
      salesmanId: s.id,
      territoryId: s.territoryId,
      status: i === 23 ? 'Diarsipkan' : 'Aktif',
      registeredAt: addDays(today, -(40 - i)),
      notes: '',
      archivedAt: i === 23 ? ts(addDays(today, -5), 16) : null,
    };
  });
  const activeOutlets = (sIdx: number) => outlets.filter((o) => o.salesmanId === salesmen[sIdx].id && o.status === 'Aktif');

  // Simulasi stok
  const wh: Record<string, number> = {};
  products.forEach((p) => (wh[p.id] = 0));
  const sm: Record<string, Record<string, number>> = {};
  const movements: Movement[] = [];
  const addMv = (m: Partial<Movement> & { ts: string; date: string; type: Movement['type']; productId: string; location: Movement['location']; delta: number; balanceAfter: number; refNo: string; userId: string; userName: string; note: string; salesmanId?: string | null }) => {
    movements.push({ id: nid('MV'), createdAt: m.ts, salesmanId: null, ...m } as Movement);
  };
  const whAdj = (p: string, delta: number, m: { ts: string; date: string; type: Movement['type']; refNo: string; userId: string; note: string }) => {
    wh[p] += delta;
    addMv({ ...m, userName: userName(m.userId), productId: p, location: 'WAREHOUSE', delta, balanceAfter: wh[p] });
  };
  const smAdj = (sid: string, p: string, delta: number, m: { ts: string; date: string; type: Movement['type']; refNo: string; userId: string; note: string }) => {
    sm[sid] = sm[sid] || {};
    sm[sid][p] = (sm[sid][p] || 0) + delta;
    addMv({ ...m, userName: userName(m.userId), productId: p, location: 'SALESMAN', salesmanId: sid, delta, balanceAfter: sm[sid][p] });
  };

  const receipts: ProductionReceipt[] = [];
  const requests: StockRequest[] = [];
  const returns: StockReturn[] = [];
  const sales: Sale[] = [];
  const payments: Payment[] = [];
  const receivables: Receivable[] = [];
  const deposits: Deposit[] = [];
  const visits: Visit[] = [];
  const sessions: WorkSession[] = [];
  const gps: TrackPoint[] = [];
  const notifications: any[] = [];
  const audit: any[] = [];

  const notif = (title: string, message: string, type: any, roles: string[], userId: string | null, at: string, link: string | null = null, readBy: string[] = []) =>
    notifications.push({ id: nid('NTF'), createdAt: at, title, message, type, roles, userId, readBy, link });
  const audt = (userId: string, module: string, action: string, description: string, at: string, changes = '') =>
    audit.push({ id: nid('AUD'), createdAt: at, userId, userName: userName(userId), role: users.find((u) => u.id === userId)?.role ?? 'system', module, action, entityId: '', description, changes });

  const addReceipt = (date: string, productId: string, produced: number, note: string, userId: string, status: 'Draft' | 'Diterima') => {
    const r: ProductionReceipt = {
      id: nid('RCV'),
      createdAt: ts(date, 7),
      deletedAt: null,
      no: noFor('PRD', date),
      date,
      productId,
      producedPack: produced,
      receivedPack: status === 'Diterima' ? produced : null,
      productionNote: `BPR-${date.replace(/-/g, '')}-${String(seq % 97).padStart(2, '0')}`,
      status,
      note,
      confirmedAt: status === 'Diterima' ? ts(date, 8) : null,
      confirmedBy: status === 'Diterima' ? userId : null,
      confirmedByName: status === 'Diterima' ? userName(userId) : null,
    };
    receipts.push(r);
    if (status === 'Diterima') whAdj(productId, produced, { ts: ts(date, 8, 30), date, type: 'PRODUCTION_RECEIVE', refNo: r.no, userId, note: `Penerimaan produksi ${r.productionNote}` });
    return r;
  };

  const makeReq = (salesmanIdx: number, date: string, items: { p: string; req: number; issued: number | null }[], status: StockRequest['status'], opts: Partial<StockRequest> = {}) => {
    const sid = salesmen[salesmanIdx].id;
    const r: StockRequest = {
      id: nid('REQ'),
      createdAt: ts(date, 7, 30),
      deletedAt: null,
      no: noFor('REQ', date),
      date,
      salesmanId: sid,
      status,
      items: items.map((i) => ({ productId: i.p, requestedPack: i.req, issuedPack: i.issued })),
      notes: '',
      submittedAt: status === 'Draft' ? null : ts(date, 7, 45),
      processedBy: null,
      processedByName: null,
      processedAt: null,
      readyAt: null,
      issuedAt: null,
      deliveredByName: null,
      receivedByName: null,
      rejectReason: '',
      ...opts,
    };
    requests.push(r);
    return r;
  };

  // ---- Simulasi harian: 7 hari lalu s.d. hari ini ----
  for (let off = 7; off >= 0; off--) {
    const date = addDays(today, -off);

    if (off === 7) {
      products.forEach((p, i) => addReceipt(date, p.id, PRODUCT_DEFS[i].prod, 'Penerimaan produksi awal periode', 'U-WH1', 'Diterima'));
    }
    if (off === 3) {
      addReceipt(date, pid(0), 500, 'Tambahan produksi', 'U-WH2', 'Diterima');
      addReceipt(date, pid(5), 400, 'Tambahan produksi', 'U-WH2', 'Diterima');
    }
    if (off === 0) {
      addReceipt(date, pid(0), 500, 'Menunggu pemeriksaan fisik', 'U-WH1', 'Draft');
    }

    // Permintaan & pengeluaran stok
    for (let i = 0; i < 6; i++) {
      if (off === 0 && i >= 3) continue;
      if (off === 0 && i < 3) {
        // lanjutan: salesman 1 juga mengajukan draft tambahan
      }
      const picks = [0, 1, 2].map((k) => (i * 2 + off + k * 3) % 10);
      const uniq = [...new Set(picks)];
      const items = uniq.map((p) => {
        const req = 60 + Math.floor(rnd() * 90);
        const issued = Math.min(req, wh[pid(p)]);
        return { p: pid(p), req, issued };
      });
      const r = makeReq(i, date, items.map((x) => ({ p: x.p, req: x.req, issued: x.issued })), 'Issued', {
        processedBy: i % 2 === 0 ? 'U-WH1' : 'U-WH2',
        processedByName: userName(i % 2 === 0 ? 'U-WH1' : 'U-WH2'),
        processedAt: ts(date, 8),
        readyAt: ts(date, 8, 30),
        issuedAt: ts(date, 9),
        deliveredByName: userName(i % 2 === 0 ? 'U-WH1' : 'U-WH2'),
        receivedByName: salesmen[i].name,
      });
      r.items.forEach((it) => {
        if ((it.issuedPack ?? 0) > 0) {
          const m = { ts: ts(date, 9, 5), date, type: 'STOCK_ISSUE' as const, refNo: r.no, userId: r.processedBy!, note: 'Pengeluaran stok ke salesman' };
          whAdj(it.productId, -(it.issuedPack as number), m);
          smAdj(salesmen[i].id, it.productId, it.issuedPack as number, { ...m, note: 'Penerimaan stok dari gudang' });
        }
      });
      if (off === 0 && i === 0) {
        // Draft tambahan (belum diajukan)
        makeReq(0, date, [{ p: pid(3), req: 40, issued: null }], 'Draft');
      }
      if (off === 4 && i === 1) {
        makeReq(1, date, [{ p: pid(4), req: 50, issued: null }], 'Rejected', { rejectReason: 'Stok produk habis, mohon ajukan kembali besok.' });
      }
    }

    // Pesanan pending hari ini
    if (off === 0) {
      makeReq(3, date, [{ p: pid(2), req: 80, issued: null }, { p: pid(5), req: 60, issued: null }], 'Submitted', { submittedAt: ts(date, 10, 30) });
      makeReq(4, date, [{ p: pid(1), req: 50, issued: null }, { p: pid(7), req: 50, issued: null }], 'Processing', {
        submittedAt: ts(date, 10, 10),
        processedBy: 'U-WH2',
        processedByName: 'Yanti Stok',
        processedAt: ts(date, 10, 25),
      });
      makeReq(5, date, [{ p: pid(0), req: 70, issued: 70 }, { p: pid(9), req: 40, issued: 25 }], 'Ready', {
        submittedAt: ts(date, 9, 40),
        processedBy: 'U-WH1',
        processedByName: 'Herman Gudang',
        processedAt: ts(date, 9, 50),
        readyAt: ts(date, 10, 5),
      });
    }

    // Penjualan per salesman
    for (let i = 0; i < 6; i++) {
      if (off === 0 && i >= 3) continue;
      const outs = activeOutlets(i);
      const count = 3 + (i % 2);
      for (let k = 0; k < count; k++) {
        const hour = 9 + k * 2 + Math.floor(rnd() * 2);
        const saleTs = ts(date, hour, Math.floor(rnd() * 50));
        const outlet = pick(outs);
        const sid = salesmen[i].id;
        const candidates = products.map((p) => p.id).filter((p) => (sm[sid]?.[p] ?? 0) > 0);
        if (!candidates.length) break;
        const kItems = 1 + Math.floor(rnd() * 3);
        const chosen = [...new Set(Array.from({ length: kItems }, () => pick(candidates)))];
        const saleNo = noFor('INV', date);
        const items: Sale['items'] = [];
        for (const p of chosen) {
          const prod = prodOf(p);
          const avail = sm[sid][p];
          if (avail <= 0) continue;
          let unit: 'pack' | 'slop' = rnd() < 0.5 ? 'slop' : 'pack';
          let qtyPack: number;
          let qty: number;
          if (unit === 'slop') {
            qty = 1 + Math.floor(rnd() * 3);
            qtyPack = qty * prod.packPerSlop;
            if (qtyPack > avail) {
              unit = 'pack';
            }
          }
          if (unit === 'pack') {
            qtyPack = Math.min(avail, 4 + Math.floor(rnd() * 16));
            qty = qtyPack;
          } else {
            qtyPack = qty!;
            qtyPack = qty! * prod.packPerSlop;
          }
          if (qtyPack <= 0) continue;
          const price = unit === 'slop' ? prod.pricePerSlop : prod.pricePerPack;
          items.push({ productId: p, unit, qty: qty!, qtyPack, price, subtotal: price * qty! });
          smAdj(sid, p, -qtyPack, { ts: saleTs, date, type: 'SALE_DEDUCTION', refNo: saleNo, userId: users.find((u) => u.id === `U-SL${i + 1}`)!.id, note: `Penjualan ke ${outlet.name}` });
        }
        if (!items.length) continue;
        const total = items.reduce((s, it) => s + it.subtotal, 0);
        const r = rnd();
        const paid = r < 0.45 ? total : r < 0.75 ? Math.floor((total * (0.4 + rnd() * 0.3)) / 1000) * 1000 : 0;
        const balance = total - paid;
        const status: Sale['status'] = balance === 0 ? 'Lunas' : paid > 0 ? 'Dibayar Sebagian' : 'Belum Lunas';
        const saleId = nid('SAL');
        const visitId = nid('VST');
        const uid = `U-SL${i + 1}`;
        const method: 'Cash' | 'Bank Transfer' = rnd() < 0.5 ? 'Cash' : 'Bank Transfer';
        const proof = method === 'Bank Transfer' ? { name: 'bukti-transfer.jpg', size: 210000 + Math.floor(rnd() * 90000), type: 'image/jpeg' } : null;
        visits.push({ id: visitId, createdAt: saleTs, deletedAt: null, outletId: outlet.id, salesmanId: sid, date, ts: saleTs, lat: outlet.lat, lng: outlet.lng, result: 'Berhasil Menjual', note: 'Transaksi penjualan', saleId });
        sales.push({ id: saleId, createdAt: saleTs, deletedAt: null, no: saleNo, date, ts: saleTs, salesmanId: sid, outletId: outlet.id, items, total, paid, balance, status, notes: '', visitId, createdBy: uid, voidedAt: null });
        if (paid > 0) {
          payments.push({ id: nid('PAY'), createdAt: saleTs, deletedAt: null, no: noFor('PAY', date), date, ts: saleTs, kind: 'PENJUALAN', saleId, saleNo, outletId: outlet.id, salesmanId: sid, amount: paid, method, note: 'Pembayaran saat transaksi', proof, userId: uid, userName: salesmen[i].name });
        }
        receivables.push({ id: nid('RCV'), createdAt: saleTs, deletedAt: null, saleId, saleNo, outletId: outlet.id, salesmanId: sid, date, totalBill: total, totalPaid: paid, remaining: balance, status: balance === 0 ? 'Lunas' : paid > 0 ? 'Sebagian' : 'Belum Dibayar' });
      }

      // Kunjungan tanpa penjualan
      const visitedToday = new Set(visits.filter((v) => v.salesmanId === salesmen[i].id && v.date === date).map((v) => v.outletId));
      const extra = outs.filter((o) => !visitedToday.has(o.id));
      const noSaleResults: { r: Visit['result']; n: string }[] = [
        { r: 'Toko Tutup', n: 'Toko tutup sampai sore, dijadwalkan ulang.' },
        { r: 'Pemilik Tidak Ada', n: 'Pemilik sedang keluar kota, hubungi lagi minggu depan.' },
        { r: 'Tidak Ingin Membeli', n: 'Stok masih cukup dari kunjungan sebelumnya.' },
        { r: 'Stok Masih Tersedia', n: 'Stok masih banyak di etalase, belum perlu order.' },
        { r: 'Alasan Lainnya', n: 'Menunggu pencairan dana dari pemilik toko.' },
      ];
      for (let v = 0; v < 2 && extra.length; v++) {
        const o = extra.splice(Math.floor(rnd() * extra.length), 1)[0];
        const pickRes = pick(noSaleResults);
        visits.push({ id: nid('VST'), createdAt: ts(date, 15 + v), deletedAt: null, outletId: o.id, salesmanId: salesmen[i].id, date, ts: ts(date, 15 + v, 10), lat: o.lat, lng: o.lng, result: pickRes.r, note: pickRes.n, saleId: null });
      }

      // Penagihan piutang lama
      if (off >= 1) {
        receivables
          .filter((r) => r.salesmanId === salesmen[i].id && r.remaining > 0 && r.date < date && r.status !== 'Dibatalkan')
          .forEach((rec) => {
            if (rnd() < 0.5) return;
            const amount = rnd() < 0.5 ? rec.remaining : Math.max(1000, Math.floor((rec.remaining / 2) / 1000) * 1000);
            const method: 'Cash' | 'Bank Transfer' = rnd() < 0.5 ? 'Cash' : 'Bank Transfer';
            const at = ts(date, 16, Math.floor(rnd() * 50));
            payments.push({ id: nid('PAY'), createdAt: at, deletedAt: null, no: noFor('PAY', date), date, ts: at, kind: 'PENAGIHAN', saleId: rec.saleId, saleNo: rec.saleNo, outletId: rec.outletId, salesmanId: rec.salesmanId, amount, method, note: 'Penagihan piutang lama', proof: method === 'Bank Transfer' ? { name: 'bukti-tagihan.jpg', size: 150000, type: 'image/jpeg' } : null, userId: `U-SL${i + 1}`, userName: salesmen[i].name });
            rec.totalPaid += amount;
            rec.remaining -= amount;
            rec.status = rec.remaining === 0 ? 'Lunas' : 'Sebagian';
            const sale = sales.find((s) => s.id === rec.saleId)!;
            sale.paid += amount;
            sale.balance -= amount;
            sale.status = sale.balance === 0 ? 'Lunas' : 'Dibayar Sebagian';
          });
      }
    }

    // Pengembalian stok sisa (akhir hari) & sesi kerja (hari sebelumnya)
    if (off >= 1) {
      for (let i = 0; i < 6; i++) {
        const sid = salesmen[i].id;
        const held = products.map((p) => p.id).filter((p) => (sm[sid]?.[p] ?? 0) > 0);
        if (held.length) {
          const ruid = i % 2 === 0 ? 'U-WH1' : 'U-WH2';
          const retNo = noFor('RTN', date);
          const itemsR = held.map((p) => ({ productId: p, qtyPack: sm[sid][p], receivedPack: sm[sid][p] }));
          returns.push({ id: nid('RTN'), createdAt: ts(date, 17), deletedAt: null, no: retNo, date, salesmanId: sid, status: 'Confirmed', items: itemsR, note: 'Pengembalian sisa stok harian', submittedAt: ts(date, 17, 0), confirmedAt: ts(date, 17, 20), confirmedBy: ruid, confirmedByName: userName(ruid), rejectReason: '' });
          itemsR.forEach((it) => {
            const m = { ts: ts(date, 17, 20), date, type: 'STOCK_RETURN' as const, refNo: retNo, userId: ruid, note: 'Pengembalian sisa stok harian' };
            smAdj(sid, it.productId, -it.qtyPack, { ...m, note: 'Pengembalian ke gudang' });
            whAdj(it.productId, it.qtyPack, { ...m, note: `Pengembalian dari ${salesmen[i].name}` });
          });
        }

        // Setoran harian
        const pays = payments.filter((p) => p.salesmanId === sid && p.date === date);
        const expected = pays.reduce((s, p) => s + p.amount, 0);
        let amount = expected;
        let status: Deposit['status'] = 'Approved';
        let financeNote = 'Sesuai mutasi rekening';
        if (i === 1 && off === 2) {
          amount = expected - 50000;
          financeNote = 'Kurang setor Rp 50.000, sudah dikonfirmasi salesman.';
        }
        if (i === 2 && off === 1) {
          status = 'Rejected';
          financeNote = 'Bukti transfer tidak terbaca, mohon unggah ulang.';
        }
        deposits.push({
          id: nid('DEP'), createdAt: ts(date, 17, 40), deletedAt: null,
          no: noFor('STR', date), date, salesmanId: sid, amount, expected, diff: expected - amount,
          method: 'Transfer', proof: { name: 'bukti-setoran.jpg', size: 180432 + i * 1000, type: 'image/jpeg' },
          status, note: '', submittedAt: ts(date, 17, 40), verifiedBy: 'U-FN', verifiedByName: 'Maya Finance',
          verifiedAt: ts(addDays(date, 1), 9), financeNote,
        });
        notif(
          status === 'Approved' ? 'Setoran disetujui' : 'Setoran ditolak',
          status === 'Approved' ? `Setoran tanggal ${date} telah disetujui Finance.` : `Setoran tanggal ${date} ditolak: ${financeNote}`,
          status === 'Approved' ? 'success' : 'danger', [], `U-SL${i + 1}`, ts(addDays(date, 1), 9), '/setoran', [],
        );
      }

      // Sesi kerja selesai (lokasi simulasi)
      for (let i = 0; i < 6; i++) {
        const sid = salesmen[i].id;
        const t = territories.find((x) => x.id === salesmen[i].territoryId)!;
        const sessId = nid('WS');
        let lat = t.lat, lng = t.lng;
        const pts = 8;
        for (let k = 0; k < pts; k++) {
          lat += (rnd() - 0.4) * 0.006;
          lng += (rnd() - 0.4) * 0.006;
          gps.push({ id: nid('GPS'), createdAt: ts(date, 8 + k), deletedAt: null, salesmanId: sid, sessionId: sessId, ts: ts(date, 8, k * 60), lat, lng, source: 'SIMULASI' });
        }
        sessions.push({ id: sessId, createdAt: ts(date, 8), deletedAt: null, salesmanId: sid, date, startAt: ts(date, 8), endAt: ts(date, 16, 30), status: 'Selesai', source: 'SIMULASI', startLat: t.lat, startLng: t.lng, endLat: lat, endLng: lng, durationMin: 510, intervalSec: 30, lastAt: ts(date, 16, 30) });
      }
    }
  }

  // Hari ini: setoran diajukan (sebagian), salesman 1 aktif (GPS simulasi), pengembalian menunggu verifikasi
  for (let i = 0; i < 3; i++) {
    const sid = salesmen[i].id;
    const expected = payments.filter((p) => p.salesmanId === sid && p.date === today).reduce((s, p) => s + p.amount, 0);
    deposits.push({
      id: nid('DEP'), createdAt: ts(today, 15 + i), deletedAt: null, no: noFor('STR', today), date: today, salesmanId: sid,
      amount: expected, expected, diff: 0, method: 'Transfer', proof: { name: 'bukti-setoran.jpg', size: 176000, type: 'image/jpeg' },
      status: i === 1 ? 'Under Review' : 'Submitted', note: '', submittedAt: ts(today, 15 + i), verifiedBy: i === 1 ? 'U-FN' : null,
      verifiedByName: i === 1 ? 'Maya Finance' : null, verifiedAt: null, financeNote: '',
    });
    notif('Setoran menunggu verifikasi', `${salesmen[i].name} mengajukan setoran ${today} sebesar Rp ${expected.toLocaleString('id-ID')}.`, 'warning', ['finance'], null, ts(today, 15 + i), '/setoran', i === 1 ? ['U-FN'] : []);
  }
  {
    const sid = salesmen[1].id;
    const held = products.map((p) => p.id).filter((p) => (sm[sid]?.[p] ?? 0) > 0);
    if (held.length) {
      const p0 = held[0];
      returns.push({ id: nid('RTN'), createdAt: ts(today, 16), deletedAt: null, no: noFor('RTN', today), date: today, salesmanId: sid, status: 'Submitted', items: [{ productId: p0, qtyPack: Math.min(sm[sid][p0], 12), receivedPack: null }], note: 'Pengembalian sebagian stok sore hari', submittedAt: ts(today, 16), confirmedAt: null, confirmedBy: null, confirmedByName: null, rejectReason: '' });
      notif('Pengembalian stok menunggu verifikasi', `${salesmen[1].name} mengajukan pengembalian stok hari ini.`, 'info', ['warehouse'], null, ts(today, 16), '/inventory/pengembalian');
    }
  }
  {
    // Sesi aktif salesman 1 (simulasi) hari ini
    const sid = salesmen[0].id;
    const t = territories.find((x) => x.id === salesmen[0].territoryId)!;
    const sessId = nid('WS');
    let lat = t.lat + 0.004, lng = t.lng - 0.003;
    const startTs = ts(today, 8, 10);
    sessions.push({ id: sessId, createdAt: startTs, deletedAt: null, salesmanId: sid, date: today, startAt: startTs, endAt: null, status: 'Aktif', source: 'SIMULASI', startLat: lat, startLng: lng, endLat: null, endLng: null, durationMin: 0, intervalSec: 30, lastAt: startTs });
    for (let k = 0; k < 5; k++) {
      lat += (rnd() - 0.4) * 0.003;
      lng += (rnd() - 0.4) * 0.003;
      gps.push({ id: nid('GPS'), createdAt: startTs, deletedAt: null, salesmanId: sid, sessionId: sessId, ts: ts(today, 8, 10 + k * 3), lat, lng, source: 'SIMULASI' });
    }
    notif('Aktivitas salesman dimulai', `${salesmen[0].name} memulai aktivitas (mode simulasi lokasi).`, 'info', ['supervisor', 'admin'], null, startTs, '/gps');
  }

  // Notifikasi & audit tambahan
  notif('Permintaan stok baru', 'Permintaan REQ hari ini dari Dimas Saputra menunggu diproses.', 'info', ['warehouse'], null, ts(today, 10, 30), '/inventory/permintaan', ['U-WH1']);
  notif('Stok siap diambil', 'Permintaan hari ini sudah disiapkan oleh gudang. Silakan periksa dan konfirmasi.', 'success', [], 'U-SL6', ts(today, 10, 5), '/inventory/permintaan');
  notif('Target penjualan tercapai', 'Rizky Pratama mencapai target harian lebih awal.', 'success', ['supervisor', 'admin'], null, ts(today, 12), '/target', ['U-SV1']);
  notif('Pengambilan stok berhasil', 'Pengeluaran stok kemarin telah dikonfirmasi salesman.', 'success', ['warehouse'], null, ts(addDays(today, -1), 9, 30), '/inventory/pengeluaran', ['U-WH1', 'U-WH2']);
  audt('U-AD', 'Produk', 'UBAH_HARGA', `Admin mengubah harga produk ${products[8].sku}: harga slop disesuaikan`, ts(addDays(today, -6), 10), 'harga slop 225.000 -> 232.000');
  audt('U-AD', 'Salesman', 'UPDATE', 'Admin menyesuaikan target harian Rizky Pratama', ts(addDays(today, -10), 8));
  audt('U-WH1', 'Penerimaan Produksi', 'CONFIRM', 'Warehouse menerima hasil produksi awal periode', ts(addDays(today, -7), 8));
  audt('U-SL4', 'Outlet', 'ARCHIVE', `Salesman mengarsipkan outlet ${outlets[23].name}. Riwayat transaksi tetap tersimpan.`, ts(addDays(today, -5), 16));
  audt('U-FN', 'Setoran', 'APPROVE', 'Finance menyetujui setoran harian Rizky Pratama', ts(addDays(today, -1), 9));
  audt('SYSTEM', 'Sistem', 'SEED', 'Data demo berhasil dibuat (seed data)', ts(addDays(today, -30), 8));

  // Saldo akhir stok
  const nowStr = new Date().toISOString();
  const warehouseStock = products.map((p) => ({ id: `WS-${p.id}`, createdAt: created, updatedAt: nowStr, productId: p.id, qtyPack: wh[p.id] }));
  const salesmanStock: any[] = [];
  salesmen.forEach((s) => products.forEach((p) => salesmanStock.push({ id: `SS-${s.id}-${p.id}`, createdAt: created, updatedAt: nowStr, salesmanId: s.id, productId: p.id, qtyPack: sm[s.id]?.[p.id] ?? 0 })));

  const sortByTs = <T extends { createdAt: string }>(arr: T[]) => arr.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return {
    [KEYS.users]: users,
    [KEYS.products]: products,
    [KEYS.territories]: territories,
    [KEYS.salesmen]: salesmen,
    [KEYS.outlets]: outlets,
    [KEYS.targets]: targets,
    [KEYS.warehouseStock]: warehouseStock,
    [KEYS.salesmanStock]: salesmanStock,
    [KEYS.stockMovements]: sortByTs(movements),
    [KEYS.productionReceipts]: receipts,
    [KEYS.stockRequests]: requests,
    [KEYS.stockReturns]: returns,
    [KEYS.sales]: sortByTs(sales),
    [KEYS.payments]: sortByTs(payments),
    [KEYS.receivables]: receivables,
    [KEYS.deposits]: deposits,
    [KEYS.visits]: sortByTs(visits),
    [KEYS.workSessions]: sessions,
    [KEYS.gpsTracking]: sortByTs(gps),
    [KEYS.closings]: [],
    [KEYS.settings]: [SETTINGS_DEFAULT],
    [KEYS.notifications]: sortByTs(notifications),
    [KEYS.auditLogs]: sortByTs(audit),
  };
}

// Inisialisasi data demo. Dipanggil saat aplikasi dibuka pertama kali atau ketika versi seed berubah.
export function initializeSeedData(force = false): boolean {
  const current = localStorage.getItem(KEYS.seedVersion);
  if (!force && current === SEED_VERSION && localStorage.getItem(KEYS.users)) return false;
  clearAllData();
  const data = buildSeed();
  Object.entries(data).forEach(([key, rows]) => saveData(key, rows));
  localStorage.setItem(KEYS.seedVersion, SEED_VERSION);
  return true;
}

export function resetDemoData() {
  clearAllData();
  initializeSeedData(true);
}
