import axios from 'axios';
import { KEYS, getData, insertData, updateData, deleteData, generateId, alive, cacheData } from '../lib/storage';
import { hashPassword, isValidPhone, distanceMeters, rupiah } from '../lib/utils';
import { BizError, requirePerm, writeAudit, nowIso, getCurrentUser, getSalesmanIdFor, canRole } from './core';
import type { Outlet, Product, Role, Salesman, Territory, User, Target } from '../types';

// ---------- PRODUK ----------
export function saveProduct(
  input: Partial<Product> & { sku: string; brand: string; variant: string },
  id?: string,
): Product {
  requirePerm('produk.kelola');
  const sku = (input.sku || '').trim().toUpperCase();
  if (!sku) throw new BizError('Kode produk / SKU wajib diisi.');
  if (!/^[A-Z0-9-]{3,20}$/.test(sku)) throw new BizError('SKU hanya boleh huruf, angka, dan tanda minus (3-20 karakter).');
  if (!input.brand?.trim()) throw new BizError('Nama merek wajib diisi.');
  if (!input.variant?.trim()) throw new BizError('Nama varian wajib diisi.');
  const pricePerPack = Number(input.pricePerPack);
  const pricePerSlop = Number(input.pricePerSlop);
  if (!(pricePerPack > 0)) throw new BizError('Harga jual per pack harus lebih dari 0.');
  if (!(pricePerSlop > 0)) throw new BizError('Harga jual per slop harus lebih dari 0.');
  const basePerPack = Number(input.basePerPack);
  const packPerSlop = Number(input.packPerSlop);
  if (!Number.isInteger(basePerPack) || basePerPack <= 0) throw new BizError('Konversi 1 pack ke satuan dasar harus bilangan bulat lebih dari 0.');
  if (!Number.isInteger(packPerSlop) || packPerSlop <= 0) throw new BizError('Jumlah pack dalam 1 slop harus bilangan bulat lebih dari 0.');
  const products = getData<Product>(KEYS.products);
  if (products.some((p) => p.sku === sku && p.id !== id && !p.deletedAt)) throw new BizError(`SKU ${sku} sudah digunakan produk lain.`);
  const payload = {
    sku,
    brand: input.brand.trim(),
    variant: input.variant.trim(),
    description: (input.description || '').trim(),
    pricePerPack,
    pricePerSlop,
    baseUnit: input.baseUnit?.trim() || 'batang',
    basePerPack,
    packPerSlop,
    active: input.active ?? true,
  };
  if (id) {
    const old = products.find((p) => p.id === id);
    if (!old) throw new BizError('Produk tidak ditemukan.');
    const changes: string[] = [];
    if (old.pricePerPack !== pricePerPack) changes.push(`harga pack ${rupiah(old.pricePerPack)} -> ${rupiah(pricePerPack)}`);
    if (old.pricePerSlop !== pricePerSlop) changes.push(`harga slop ${rupiah(old.pricePerSlop)} -> ${rupiah(pricePerSlop)}`);
    if (old.packPerSlop !== packPerSlop) changes.push(`konversi slop ${old.packPerSlop} -> ${packPerSlop} pack`);
    updateData(KEYS.products, id, payload);
    writeAudit({
      module: 'Produk',
      action: changes.some((c) => c.startsWith('harga')) ? 'UBAH_HARGA' : 'UPDATE',
      description: `Mengubah produk ${sku}${changes.length ? ': ' + changes.join(', ') : ''}`,
      entityId: id,
      changes: changes.join('; '),
    });
    return { ...old, ...payload };
  }
  const row = insertData<Product>(KEYS.products, { id: generateId('PRD'), createdAt: nowIso(), ...payload });
  writeAudit({ module: 'Produk', action: 'CREATE', description: `Menambah produk ${sku} - ${payload.brand} ${payload.variant}`, entityId: row.id });
  return row;
}

export function toggleProductActive(id: string) {
  requirePerm('produk.kelola');
  const p = getData<Product>(KEYS.products).find((x) => x.id === id);
  if (!p) return;
  updateData(KEYS.products, id, { active: !p.active });
  writeAudit({ module: 'Produk', action: 'STATUS', description: `${p.active ? 'Menonaktifkan' : 'Mengaktifkan'} produk ${p.sku}`, entityId: id });
}

// ---------- WILAYAH ----------
export async function saveTerritory(input: { code: string; name: string; description: string; lat: number; lng: number }, id?: string) {
  requirePerm('wilayah.kelola');
  const code = input.code.trim().toUpperCase();
  if (!code) throw new BizError('Kode wilayah wajib diisi.');
  if (!input.name.trim()) throw new BizError('Nama wilayah wajib diisi.');
  const rows = alive(getData<Territory>(KEYS.territories));
  if (rows.some((t) => t.code === code && t.id !== id)) throw new BizError(`Kode wilayah ${code} sudah digunakan.`);
  const lat = Number(input.lat);
  const lng = Number(input.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng)) throw new BizError('Koordinat pusat wilayah tidak valid.');
  const payload = { code, name: input.name.trim(), description: input.description.trim(), lat, lng };
  if (id) {
    const existing = rows.find((t) => t.id === id);
    if (!existing) throw new BizError('Wilayah tidak ditemukan. Muat ulang halaman.');
    const updated = { ...existing, ...payload };
    await axios.post(`/api/data/${KEYS.territories}`, { id, payload: updated });
    cacheData(KEYS.territories, rows.map((t) => t.id === id ? updated : t));
    writeAudit({ module: 'Wilayah', action: 'UPDATE', description: `Mengubah wilayah ${code}`, entityId: id });
    return;
  }
  const row = { id: generateId('TRW'), createdAt: nowIso(), ...payload };
  await axios.post(`/api/data/${KEYS.territories}`, { id: row.id, payload: row });
  cacheData(KEYS.territories, [...rows, row]);
  writeAudit({ module: 'Wilayah', action: 'CREATE', description: `Menambah wilayah ${code} - ${payload.name}`, entityId: row.id });
}

export function deleteTerritory(id: string) {
  requirePerm('wilayah.kelola');
  const used = alive(getData<Salesman>(KEYS.salesmen)).filter((s) => s.territoryId === id && s.active);
  if (used.length) throw new BizError(`Wilayah masih digunakan oleh ${used.length} salesman aktif. Pindahkan salesman terlebih dahulu.`);
  deleteData(KEYS.territories, id, true);
  writeAudit({ module: 'Wilayah', action: 'DELETE', description: 'Menghapus wilayah (soft delete)', entityId: id });
}

// ---------- PENGGUNA ----------
export function saveUser(input: { name: string; username: string; role: Role; phone: string; password?: string; active: boolean }, id?: string) {
  const actor = requirePerm('pengguna.kelola');
  if (input.role === 'salesman') throw new BizError('Akun salesman dikelola melalui menu Master Data > Salesman.');
  const users = getData<User>(KEYS.users).filter((u) => !u.deletedAt);
  const old = id ? users.find((u) => u.id === id) : undefined;
  if (id && !old) throw new BizError('Pengguna tidak ditemukan.');
  if (old?.role === 'salesman') throw new BizError('Akun salesman dikelola melalui menu Master Data > Salesman.');
  if (actor.role === 'admin' && (['superadmin', 'admin'] as Role[]).includes(input.role)) {
    throw new BizError('Admin tidak dapat membuat akun Super Admin atau Admin.');
  }
  if (actor.role === 'admin' && old && (['superadmin', 'admin'] as Role[]).includes(old.role)) {
    throw new BizError('Admin tidak dapat mengubah akun Super Admin atau Admin.');
  }
  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9._]{4,20}$/.test(username)) throw new BizError('Username 4-20 karakter: huruf kecil, angka, titik, atau garis bawah.');
  if (!input.name.trim() || input.name.trim().length < 3) throw new BizError('Nama lengkap wajib diisi (minimal 3 karakter).');
  if (!isValidPhone(input.phone)) throw new BizError('Nomor telepon tidak valid.');
  if (users.some((u) => u.username === username && u.id !== id)) throw new BizError(`Username ${username} sudah digunakan.`);
  if (!old && (!input.password || input.password.length < 6)) throw new BizError('Password awal wajib diisi (minimal 6 karakter).');
  if (input.password && input.password.length < 6) throw new BizError('Password minimal 6 karakter.');
  const payload: Partial<User> = {
    name: input.name.trim(),
    username,
    role: input.role,
    phone: input.phone.trim(),
    active: input.active,
  };
  if (input.password) payload.passwordHash = hashPassword(input.password);
  if (old) {
    updateData(KEYS.users, old.id, payload);
    writeAudit({ module: 'Pengguna', action: 'UPDATE', description: `Mengubah pengguna ${username} (${input.role})`, entityId: old.id });
    return;
  }
  const row = insertData<User>(KEYS.users, {
    id: generateId('USR'),
    createdAt: nowIso(),
    deletedAt: null,
    passwordHash: hashPassword(input.password!),
    ...(payload as any),
  });
  writeAudit({ module: 'Pengguna', action: 'CREATE', description: `Menambah pengguna ${username} dengan role ${input.role}`, entityId: row.id });
}

export function toggleUserActive(id: string) {
  const actor = requirePerm('pengguna.kelola');
  const u = getData<User>(KEYS.users).find((x) => x.id === id);
  if (!u) return;
  if (u.id === actor.id) throw new BizError('Anda tidak dapat menonaktifkan akun sendiri.');
  if (u.role === 'superadmin' && actor.role !== 'superadmin') throw new BizError('Hanya Super Admin yang dapat mengubah akun Super Admin.');
  if (u.role === 'admin' && actor.role !== 'superadmin') throw new BizError('Hanya Super Admin yang dapat mengubah akun Admin.');
  updateData(KEYS.users, id, { active: !u.active });
  writeAudit({ module: 'Pengguna', action: 'STATUS', description: `${u.active ? 'Menonaktifkan' : 'Mengaktifkan'} akun ${u.username}`, entityId: id });
}

// ---------- SALESMAN ----------
export function saveSalesman(
  input: { name: string; username: string; password?: string; phone: string; address: string; territoryId: string; dailyTargetSlop: number },
  id?: string,
) {
  requirePerm('salesman.kelola');
  if (!input.name.trim() || input.name.trim().length < 3) throw new BizError('Nama lengkap wajib diisi (minimal 3 karakter).');
  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9._]{4,20}$/.test(username)) throw new BizError('Username 4-20 karakter: huruf kecil, angka, titik, atau garis bawah.');
  if (!isValidPhone(input.phone)) throw new BizError('Nomor telepon tidak valid.');
  if (!input.address.trim() || input.address.trim().length < 8) throw new BizError('Alamat lengkap wajib diisi (minimal 8 karakter).');
  if (!getData<Territory>(KEYS.territories).some((t) => t.id === input.territoryId && !t.deletedAt)) throw new BizError('Wilayah penjualan wajib dipilih.');
  const target = Number(input.dailyTargetSlop);
  if (!Number.isInteger(target) || target < 1 || target > 10000) throw new BizError('Target harian harus bilangan bulat (slop) antara 1 - 10.000.');
  const users = getData<User>(KEYS.users).filter((u) => !u.deletedAt);
  const salesmen = getData<Salesman>(KEYS.salesmen);
  const old = id ? salesmen.find((s) => s.id === id) : undefined;
  if (users.some((u) => u.username === username && u.id !== old?.userId)) throw new BizError(`Username ${username} sudah digunakan.`);
  if (!old && (!input.password || input.password.length < 6)) throw new BizError('Password awal wajib diisi (minimal 6 karakter).');
  if (input.password && input.password.length < 6) throw new BizError('Password minimal 6 karakter.');

  if (old) {
    const uPatch: Record<string, any> = { name: input.name.trim(), username, phone: input.phone.trim() };
    if (input.password) uPatch.passwordHash = hashPassword(input.password);
    updateData(KEYS.users, old.userId, uPatch);
    updateData(KEYS.salesmen, old.id, {
      name: input.name.trim(),
      username,
      phone: input.phone.trim(),
      address: input.address.trim(),
      territoryId: input.territoryId,
      dailyTargetSlop: target,
    });
    if (target !== old.dailyTargetSlop) {
      insertData<Target>(KEYS.targets, {
        id: generateId('TGT'),
        createdAt: nowIso(),
        salesmanId: old.id,
        dailyTargetSlop: target,
        effectiveFrom: new Date().toISOString().slice(0, 10),
        note: 'Perubahan target dari data salesman',
        updatedBy: getCurrentUser()?.name ?? 'Sistem',
      });
    }
    writeAudit({ module: 'Salesman', action: 'UPDATE', description: `Mengubah data salesman ${input.name.trim()}`, entityId: old.id });
    return;
  }

  const userId = generateId('USR');
  const salesmanId = generateId('SLS');
  const createdAt = nowIso();
  insertData<User>(KEYS.users, {
    id: userId,
    createdAt,
    deletedAt: null,
    name: input.name.trim(),
    username,
    passwordHash: hashPassword(input.password!),
    role: 'salesman',
    phone: input.phone.trim(),
    active: true,
  });
  const row = insertData<Salesman>(KEYS.salesmen, {
    id: salesmanId,
    createdAt,
    userId,
    name: input.name.trim(),
    username,
    phone: input.phone.trim(),
    address: input.address.trim(),
    territoryId: input.territoryId,
    dailyTargetSlop: target,
    active: true,
  });
  insertData<Target>(KEYS.targets, {
    id: generateId('TGT'),
    createdAt,
    salesmanId,
    dailyTargetSlop: target,
    effectiveFrom: new Date().toISOString().slice(0, 10),
    note: 'Target awal salesman',
    updatedBy: getCurrentUser()?.name ?? 'Sistem',
  });
  writeAudit({ module: 'Salesman', action: 'CREATE', description: `Menambah salesman ${row.name} (${username})`, entityId: salesmanId });
}

export function toggleSalesmanActive(id: string) {
  requirePerm('salesman.kelola');
  const s = getData<Salesman>(KEYS.salesmen).find((x) => x.id === id);
  if (!s) return;
  updateData(KEYS.salesmen, id, { active: !s.active });
  updateData(KEYS.users, s.userId, { active: !s.active });
  writeAudit({ module: 'Salesman', action: 'STATUS', description: `${s.active ? 'Menonaktifkan' : 'Mengaktifkan'} salesman ${s.name}`, entityId: id });
}

// ---------- OUTLET ----------
export interface OutletInput {
  name: string;
  owner: string;
  phone: string;
  address: string;
  lat: number;
  lng: number;
  salesmanId: string;
  notes: string;
}

export class DuplicateOutletError extends BizError {
  dups: { outlet: Outlet; reasons: string[] }[];
  constructor(dups: { outlet: Outlet; reasons: string[] }[]) {
    super('Kemungkinan outlet duplikat ditemukan.');
    this.dups = dups;
  }
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const digits = (s: string) => s.replace(/\D/g, '');

export function findDuplicateOutlets(input: { name: string; phone: string; lat: number; lng: number }, excludeId?: string) {
  const nameN = norm(input.name);
  const phoneN = digits(input.phone);
  return alive(getData<Outlet>(KEYS.outlets))
    .filter((o) => o.id !== excludeId)
    .map((o) => {
      const reasons: string[] = [];
      const on = norm(o.name);
      if (nameN && (on === nameN || (nameN.length >= 6 && on.length >= 6 && (on.includes(nameN) || nameN.includes(on))))) reasons.push('Nama toko mirip');
      if (phoneN && digits(o.phone) === phoneN) reasons.push('Nomor telepon sama');
      if (input.lat && input.lng && o.lat && o.lng && distanceMeters(input.lat, input.lng, o.lat, o.lng) < 100) reasons.push('Lokasi berdekatan (< 100 m)');
      return { outlet: o, reasons };
    })
    .filter((x) => x.reasons.length > 0);
}

export function saveOutlet(input: OutletInput, id?: string, force = false): Outlet {
  const actor = getCurrentUser();
  if (!actor) throw new BizError('Sesi berakhir. Silakan login kembali.');
  const isSalesman = actor.role === 'salesman';
  if (isSalesman) requirePerm('outlet.daftar');
  else requirePerm('outlet.kelola');
  if (input.name.trim().length < 3) throw new BizError('Nama toko wajib diisi (minimal 3 karakter).');
  if (input.owner.trim().length < 3) throw new BizError('Nama pemilik wajib diisi (minimal 3 karakter).');
  if (!isValidPhone(input.phone)) throw new BizError('Nomor telepon tidak valid (9-18 digit).');
  if (input.address.trim().length < 8) throw new BizError('Alamat lengkap wajib diisi (minimal 8 karakter).');
  const lat = Number(input.lat);
  const lng = Number(input.lng);
  if (!lat || !lng || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new BizError('Koordinat GPS wajib diisi dengan benar.');

  const salesmen = getData<Salesman>(KEYS.salesmen);
  let salesmanId = input.salesmanId;
  const outlets = getData<Outlet>(KEYS.outlets);
  const old = id ? outlets.find((o) => o.id === id) : undefined;
  if (id && !old) throw new BizError('Outlet tidak ditemukan.');
  if (isSalesman) {
    const own = getSalesmanIdFor(actor);
    if (!own) throw new BizError('Akun Anda tidak terhubung dengan data salesman.');
    if (old && old.salesmanId !== own) throw new BizError('Anda hanya dapat mengubah outlet milik Anda sendiri.');
    if (old && old.status === 'Diarsipkan') throw new BizError('Outlet yang diarsipkan tidak dapat diubah.');
    salesmanId = own;
  }
  if (!salesmanId) throw new BizError('Salesman penanggung jawab wajib dipilih.');
  const sm = salesmen.find((s) => s.id === salesmanId && s.active);
  if (!sm) throw new BizError('Salesman penanggung jawab tidak valid atau nonaktif.');

  const dups = findDuplicateOutlets({ name: input.name, phone: input.phone, lat, lng }, id);
  if (dups.length && !force) throw new DuplicateOutletError(dups);

  const payload = {
    name: input.name.trim(),
    owner: input.owner.trim(),
    phone: input.phone.trim(),
    address: input.address.trim(),
    lat,
    lng,
    salesmanId,
    territoryId: sm.territoryId,
    notes: input.notes.trim(),
  };
  if (old) {
    updateData(KEYS.outlets, old.id, payload);
    writeAudit({ module: 'Outlet', action: 'UPDATE', description: `Mengubah data outlet ${payload.name}`, entityId: old.id });
    return { ...old, ...payload };
  }
  const row = insertData<Outlet>(KEYS.outlets, {
    id: generateId('OUT'),
    createdAt: nowIso(),
    code: `OTL-${String(outlets.length + 1).padStart(4, '0')}`,
    status: 'Aktif',
    registeredAt: new Date().toISOString().slice(0, 10),
    archivedAt: null,
    deletedAt: null,
    ...payload,
  });
  writeAudit({
    module: 'Outlet',
    action: 'CREATE',
    description: `${actor.role === 'salesman' ? 'Salesman' : actor.name} mendaftarkan outlet baru ${row.name} (${row.code})`,
    entityId: row.id,
  });
  return row;
}

export function archiveOutlet(id: string) {
  const actor = getCurrentUser();
  if (!actor) throw new BizError('Sesi berakhir.');
  const o = getData<Outlet>(KEYS.outlets).find((x) => x.id === id);
  if (!o) throw new BizError('Outlet tidak ditemukan.');
  if (actor.role === 'salesman') {
    if (getSalesmanIdFor(actor) !== o.salesmanId) throw new BizError('Anda hanya dapat mengarsipkan outlet milik Anda.');
  } else {
    requirePerm('outlet.kelola');
  }
  updateData(KEYS.outlets, id, { status: 'Diarsipkan', archivedAt: nowIso() });
  writeAudit({
    module: 'Outlet',
    action: 'ARCHIVE',
    description: `Mengarsipkan outlet ${o.name}. Riwayat transaksi dan pembayaran tetap tersimpan.`,
    entityId: id,
  });
}

export function restoreOutlet(id: string) {
  requirePerm('outlet.kelola');
  const o = getData<Outlet>(KEYS.outlets).find((x) => x.id === id);
  if (!o) return;
  updateData(KEYS.outlets, id, { status: 'Aktif', archivedAt: null });
  writeAudit({ module: 'Outlet', action: 'RESTORE', description: `Mengaktifkan kembali outlet ${o.name}`, entityId: id });
}

export function assignOutlet(id: string, salesmanId: string) {
  const actor = getCurrentUser();
  if (!actor || !(canRole(actor.role, 'outlet.kelola') || actor.role === 'supervisor')) throw new BizError('Anda tidak memiliki hak untuk mengubah penugasan outlet.');
  const sm = getData<Salesman>(KEYS.salesmen).find((s) => s.id === salesmanId);
  if (!sm) throw new BizError('Salesman tidak ditemukan.');
  const o = getData<Outlet>(KEYS.outlets).find((x) => x.id === id);
  if (!o) return;
  updateData(KEYS.outlets, id, { salesmanId, territoryId: sm.territoryId });
  writeAudit({ module: 'Outlet', action: 'ASSIGN', description: `Menugaskan outlet ${o.name} ke ${sm.name}`, entityId: id });
}
