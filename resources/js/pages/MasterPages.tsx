import { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useData, errorText } from '../hooks/useData';
import { KEYS } from '../lib/storage';
import { Avatar, Badge, Button, Card, Modal, PageHeader, StatusBadge, cx, useConfirm, useToast } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';
import { Field, Select, Switch, TextArea, TextInput } from '../components/forms';
import type { Outlet, Product, Role, Salesman, Territory, User } from '../types';
import { ROLE_LABEL, rupiah, angka } from '../lib/utils';
import { saveProduct, toggleProductActive, saveTerritory, deleteTerritory, saveSalesman, toggleSalesmanActive, saveUser, toggleUserActive, deleteUserAccount } from '../services/master';

// ---------- PRODUK ----------
export function ProdukPage() {
  const { can } = useAuth();
  const canEdit = can('produk.kelola');
  const products = useData<Product>(KEYS.products);
  const confirm = useConfirm();
  const toast = useToast();
  const [brand, setBrand] = useState('all');
  const [status, setStatus] = useState('all');
  const [editing, setEditing] = useState<Product | 'new' | null>(null);

  const brands = useMemo(() => [...new Set(products.map((p) => p.brand))].sort(), [products]);
  const rows = useMemo(
    () =>
      products
        .filter((p) => (brand === 'all' || p.brand === brand) && (status === 'all' || (status === 'aktif' ? p.active : !p.active)))
        .sort((a, b) => a.sku.localeCompare(b.sku)),
    [products, brand, status],
  );

  const columns: Column<Product>[] = [
    { key: 'sku', header: 'SKU', cell: (p) => <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-[11px] font-semibold text-slate-700">{p.sku}</span> },
    {
      key: 'produk',
      header: 'Produk',
      cell: (p) => (
        <div className="min-w-[180px]">
          <p className="font-semibold text-slate-900">{p.brand} {p.variant}</p>
          <p className="truncate text-xs text-slate-500">{p.description || '-'}</p>
        </div>
      ),
    },
    { key: 'pack', header: 'Harga / Pack', align: 'right', cell: (p) => <span className="font-semibold">{rupiah(p.pricePerPack)}</span> },
    { key: 'slop', header: 'Harga / Slop', align: 'right', cell: (p) => <span className="font-semibold">{rupiah(p.pricePerSlop)}</span> },
    {
      key: 'konv',
      header: 'Konversi',
      cell: (p) => (
        <div className="text-xs leading-relaxed text-slate-600">
          <p>1 slop = <b>{p.packPerSlop}</b> pack</p>
          <p>1 pack = <b>{p.basePerPack}</b> {p.baseUnit}</p>
        </div>
      ),
    },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.active ? 'Aktif' : 'Nonaktif'} /> },
  ];

  const onToggle = async (p: Product) => {
    const ok = await confirm({
      title: p.active ? 'Nonaktifkan produk?' : 'Aktifkan produk?',
      message: p.active ? `${p.brand} ${p.variant} tidak dapat dipilih pada transaksi baru.` : `${p.brand} ${p.variant} kembali dapat dijual.`,
      tone: p.active ? 'danger' : 'primary',
      confirmText: p.active ? 'Nonaktifkan' : 'Aktifkan',
    });
    if (!ok) return;
    try {
      toggleProductActive(p.id);
      toast.success(p.active ? 'Produk dinonaktifkan' : 'Produk diaktifkan');
    } catch (e) {
      toast.error('Gagal mengubah status', errorText(e));
    }
  };

  return (
    <>
      <PageHeader title="Master Produk" subtitle="Kode produk, harga jual, dan konversi satuan. Harga berlaku sama untuk seluruh outlet." />
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(p) => p.id}
        mobileTitle={(p) => `${p.brand} ${p.variant}`}
        mobileSubtitle={(p) => p.sku}
        mobileBadge={(p) => <StatusBadge status={p.active ? 'Aktif' : 'Nonaktif'} />}
        searchFields={(p) => `${p.sku} ${p.brand} ${p.variant} ${p.description}`}
        searchPlaceholder="Cari SKU, merek, atau varian..."
        onRefresh={() => {}}
        filters={
          <>
            <Select value={brand} onChange={setBrand} options={[{ value: 'all', label: 'Semua merek' }, ...brands.map((b) => ({ value: b, label: b }))]} className="w-40" />
            <Select value={status} onChange={setStatus} options={[{ value: 'all', label: 'Semua status' }, { value: 'aktif', label: 'Aktif' }, { value: 'nonaktif', label: 'Nonaktif' }]} className="w-40" />
          </>
        }
        toolbarExtra={canEdit ? <Button icon="plus" onClick={() => setEditing('new')}>Tambah Produk</Button> : undefined}
        actions={
          canEdit
            ? (p) => [
                { label: 'Ubah data & harga', icon: 'pencil', onSelect: () => setEditing(p) },
                { label: p.active ? 'Nonaktifkan' : 'Aktifkan', icon: p.active ? 'ban' : 'check-circle', danger: p.active, onSelect: () => onToggle(p) },
              ]
            : undefined
        }
        emptyTitle="Belum ada produk"
        emptyDesc="Tambahkan produk rokok pertama untuk mulai mengelola stok dan penjualan."
        emptyAction={canEdit ? <Button icon="plus" onClick={() => setEditing('new')}>Tambah Produk</Button> : undefined}
      />
      {editing && <ProductForm product={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function ProductForm({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState({
    sku: product?.sku ?? '',
    brand: product?.brand ?? '',
    variant: product?.variant ?? '',
    description: product?.description ?? '',
    pricePerPack: String(product?.pricePerPack ?? ''),
    pricePerSlop: String(product?.pricePerSlop ?? ''),
    basePerPack: String(product?.basePerPack ?? 20),
    packPerSlop: String(product?.packPerSlop ?? 10),
    baseUnit: product?.baseUnit ?? 'batang',
    active: product?.active ?? true,
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f, v: string | boolean) => setF((p) => ({ ...p, [k]: v }));

  const submit = () => {
    const e: Record<string, string> = {};
    if (!f.sku.trim()) e.sku = 'Kode SKU wajib diisi';
    if (!f.brand.trim()) e.brand = 'Nama merek wajib diisi';
    if (!f.variant.trim()) e.variant = 'Nama varian wajib diisi';
    if (!(Number(f.pricePerPack) > 0)) e.pricePerPack = 'Harga pack harus lebih dari 0';
    if (!(Number(f.pricePerSlop) > 0)) e.pricePerSlop = 'Harga slop harus lebih dari 0';
    if (!(Number(f.packPerSlop) > 0)) e.packPerSlop = 'Isi pack per slop wajib diisi';
    setErrs(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      saveProduct({ ...f, pricePerPack: Number(f.pricePerPack), pricePerSlop: Number(f.pricePerSlop), basePerPack: Number(f.basePerPack), packPerSlop: Number(f.packPerSlop) } as any, product?.id);
      toast.success(product ? 'Produk diperbarui' : 'Produk ditambahkan', `${f.brand} ${f.variant}`);
      onClose();
    } catch (err) {
      toast.error('Data produk belum valid', errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const slopCalc = Number(f.pricePerPack) * Number(f.packPerSlop);
  return (
    <Modal
      open
      onClose={onClose}
      title={product ? 'Ubah Produk & Harga' : 'Tambah Produk'}
      subtitle="Harga jual ditentukan perusahaan dan tidak dapat diubah oleh salesman."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Batal</Button>
          <Button loading={saving} onClick={submit} icon="check">Simpan</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kode Produk / SKU" required error={errs.sku}>
          <TextInput value={f.sku} onChange={(e) => set('sku', e.target.value.toUpperCase())} placeholder="MHK-KF12" error={!!errs.sku} />
        </Field>
        <Field label="Nama Merek" required error={errs.brand}>
          <TextInput value={f.brand} onChange={(e) => set('brand', e.target.value)} placeholder="Mahkota" error={!!errs.brand} />
        </Field>
        <Field label="Nama Varian" required error={errs.variant}>
          <TextInput value={f.variant} onChange={(e) => set('variant', e.target.value)} placeholder="Kretek Filter 12" error={!!errs.variant} />
        </Field>
        <Field label="Satuan Dasar" hint="Contoh: batang">
          <TextInput value={f.baseUnit} onChange={(e) => set('baseUnit', e.target.value)} />
        </Field>
        <Field label="Harga Jual / Pack (Rp)" required error={errs.pricePerPack}>
          <TextInput type="number" value={f.pricePerPack} onChange={(e) => set('pricePerPack', e.target.value)} error={!!errs.pricePerPack} />
        </Field>
        <Field label="Harga Jual / Slop (Rp)" required error={errs.pricePerSlop} hint={slopCalc ? `Setara ${packsHint(f.packPerSlop)} x harga pack = ${rupiah(slopCalc)}` : undefined}>
          <TextInput type="number" value={f.pricePerSlop} onChange={(e) => set('pricePerSlop', e.target.value)} error={!!errs.pricePerSlop} />
        </Field>
        <Field label="Konversi: Batang per Pack" required hint="Jumlah satuan dasar dalam 1 pack">
          <TextInput type="number" value={f.basePerPack} onChange={(e) => set('basePerPack', e.target.value)} />
        </Field>
        <Field label="Konversi: Pack per Slop" required error={errs.packPerSlop} hint="Mengikuti ketentuan perusahaan">
          <TextInput type="number" value={f.packPerSlop} onChange={(e) => set('packPerSlop', e.target.value)} error={!!errs.packPerSlop} />
        </Field>
        <Field label="Deskripsi" className="sm:col-span-2">
          <TextArea value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="Keterangan singkat produk" />
        </Field>
        <div className="sm:col-span-2">
          <Switch checked={f.active} onChange={(v) => set('active', v)} label="Status produk aktif" description="Produk nonaktif tidak dapat dipilih untuk permintaan stok atau transaksi baru." />
        </div>
      </div>
    </Modal>
  );
}

function packsHint(v: string) {
  return `${v || 0} pack`;
}

// ---------- SALESMAN ----------
export function SalesmanPage() {
  const { can } = useAuth();
  const canEdit = can('salesman.kelola');
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const territories = useData<Territory>(KEYS.territories);
  const outlets = useData<Outlet>(KEYS.outlets);
  const confirm = useConfirm();
  const toast = useToast();
  const [terr, setTerr] = useState('all');
  const [status, setStatus] = useState('all');
  const [editing, setEditing] = useState<Salesman | 'new' | null>(null);
  const tName = (id: string) => territories.find((t) => t.id === id)?.name ?? '-';
  const rows = useMemo(
    () => salesmen.filter((s) => (terr === 'all' || s.territoryId === terr) && (status === 'all' || (status === 'aktif' ? s.active : !s.active))),
    [salesmen, terr, status],
  );

  const columns: Column<Salesman>[] = [
    {
      key: 'nama',
      header: 'Salesman',
      cell: (s) => (
        <div className="flex items-center gap-3">
          <Avatar name={s.name} size="sm" />
          <div>
            <p className="font-semibold text-slate-900">{s.name}</p>
            <p className="text-xs text-slate-500">@{s.username}</p>
          </div>
        </div>
      ),
    },
    { key: 'wilayah', header: 'Wilayah', cell: (s) => <Badge tone="primary">{tName(s.territoryId)}</Badge> },
    {
      key: 'kontak',
      header: 'Kontak',
      cell: (s) => (
        <div className="max-w-[240px]">
          <p className="text-sm">{s.phone}</p>
          <p className="truncate text-xs text-slate-500">{s.address}</p>
        </div>
      ),
    },
    { key: 'target', header: 'Target / Hari', align: 'right', cell: (s) => <span className="font-bold">{s.dailyTargetSlop} slop</span> },
    { key: 'outlet', header: 'Outlet Aktif', align: 'right', cell: (s) => <span>{outlets.filter((o) => o.salesmanId === s.id && o.status === 'Aktif').length}</span> },
    { key: 'status', header: 'Status', cell: (s) => <StatusBadge status={s.active ? 'Aktif' : 'Nonaktif'} /> },
  ];

  const onToggle = async (s: Salesman) => {
    const ok = await confirm({
      title: s.active ? 'Nonaktifkan salesman?' : 'Aktifkan salesman?',
      message: s.active ? `${s.name} tidak dapat login dan tidak dapat membuat transaksi baru. Riwayat tetap tersimpan.` : `${s.name} kembali dapat login dan bertransaksi.`,
      tone: s.active ? 'danger' : 'primary',
      confirmText: s.active ? 'Nonaktifkan' : 'Aktifkan',
    });
    if (!ok) return;
    try {
      await toggleSalesmanActive(s.id);
      toast.success(s.active ? 'Salesman dinonaktifkan' : 'Salesman diaktifkan');
    } catch (e) {
      toast.error('Gagal mengubah status', errorText(e));
    }
  };

  return (
    <>
      <PageHeader title="Master Salesman" subtitle="Data salesman, akun login, wilayah penjualan, dan target harian (slop)." />
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(s) => s.id}
        mobileTitle={(s) => s.name}
        mobileSubtitle={(s) => `@${s.username} - ${tName(s.territoryId)}`}
        mobileBadge={(s) => <StatusBadge status={s.active ? 'Aktif' : 'Nonaktif'} />}
        searchFields={(s) => `${s.name} ${s.username} ${s.phone} ${tName(s.territoryId)}`}
        searchPlaceholder="Cari nama, username, atau wilayah..."
        onRefresh={() => {}}
        filters={
          <>
            <Select value={terr} onChange={setTerr} options={[{ value: 'all', label: 'Semua wilayah' }, ...territories.map((t) => ({ value: t.id, label: t.name }))]} className="w-44" />
            <Select value={status} onChange={setStatus} options={[{ value: 'all', label: 'Semua status' }, { value: 'aktif', label: 'Aktif' }, { value: 'nonaktif', label: 'Nonaktif' }]} className="w-40" />
          </>
        }
        toolbarExtra={canEdit ? <Button icon="user-add" onClick={() => setEditing('new')}>Tambah Salesman</Button> : undefined}
        actions={
          canEdit
            ? (s) => [
                { label: 'Ubah data', icon: 'pencil', onSelect: () => setEditing(s) },
                { label: s.active ? 'Nonaktifkan' : 'Aktifkan', icon: s.active ? 'ban' : 'check-circle', danger: s.active, onSelect: () => onToggle(s) },
              ]
            : undefined
        }
        emptyTitle="Belum ada salesman"
        emptyDesc="Tambahkan salesman dan buat akun login untuk memulai operasional lapangan."
      />
      {editing && <SalesmanForm salesman={editing === 'new' ? null : editing} territories={territories} onClose={() => setEditing(null)} />}
    </>
  );
}

function SalesmanForm({ salesman, territories, onClose }: { salesman: Salesman | null; territories: Territory[]; onClose: () => void }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState({
    name: salesman?.name ?? '',
    username: salesman?.username ?? '',
    password: '',
    phone: salesman?.phone ?? '',
    address: salesman?.address ?? '',
    territoryId: salesman?.territoryId ?? territories[0]?.id ?? '',
    dailyTargetSlop: String(salesman?.dailyTargetSlop ?? 10),
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  const submit = async () => {
    const e: Record<string, string> = {};
    if (f.name.trim().length < 3) e.name = 'Nama minimal 3 karakter';
    if (!/^[a-z0-9._]{4,20}$/i.test(f.username.trim())) e.username = '4-20 karakter: huruf, angka, titik, garis bawah';
    if (!salesman && f.password.length < 6) e.password = 'Password awal minimal 6 karakter';
    if (f.password && f.password.length < 6) e.password = 'Password minimal 6 karakter';
    if (!f.phone.trim()) e.phone = 'Nomor telepon wajib diisi';
    if (f.address.trim().length < 8) e.address = 'Alamat lengkap minimal 8 karakter';
    if (!f.territoryId) e.territoryId = 'Wilayah wajib dipilih';
    if (!(Number(f.dailyTargetSlop) >= 1)) e.dailyTargetSlop = 'Target minimal 1 slop';
    setErrs(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      await saveSalesman({ ...f, dailyTargetSlop: Number(f.dailyTargetSlop) }, salesman?.id);
      toast.success(salesman ? 'Data salesman diperbarui' : 'Salesman ditambahkan', f.name);
      onClose();
    } catch (err) {
      toast.error('Data salesman belum valid', errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={salesman ? 'Ubah Data Salesman' : 'Tambah Salesman'}
      subtitle="Akun login salesman dibuat otomatis. Password disimpan dalam bentuk hash (simulasi)."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Batal</Button>
          <Button loading={saving} onClick={submit} icon="check">Simpan</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nama Lengkap" required error={errs.name}>
          <TextInput value={f.name} onChange={(e) => set('name', e.target.value)} error={!!errs.name} />
        </Field>
        <Field label="Username" required error={errs.username}>
          <TextInput value={f.username} onChange={(e) => set('username', e.target.value.toLowerCase())} error={!!errs.username} />
        </Field>
        <Field label={salesman ? 'Password Baru (opsional)' : 'Password Awal'} required={!salesman} error={errs.password} hint={salesman ? 'Kosongkan jika tidak diubah' : undefined}>
          <TextInput type="password" value={f.password} onChange={(e) => set('password', e.target.value)} error={!!errs.password} />
        </Field>
        <Field label="Nomor Telepon" required error={errs.phone}>
          <TextInput value={f.phone} onChange={(e) => set('phone', e.target.value)} error={!!errs.phone} />
        </Field>
        <Field label="Wilayah Penjualan" required error={errs.territoryId}>
          <Select value={f.territoryId} onChange={(v) => set('territoryId', v)} options={territories.map((t) => ({ value: t.id, label: t.name, sub: t.code }))} error={!!errs.territoryId} />
        </Field>
        <Field label="Target Harian (slop)" required error={errs.dailyTargetSlop} hint="Dihitung dari total slop seluruh produk">
          <TextInput type="number" value={f.dailyTargetSlop} onChange={(e) => set('dailyTargetSlop', e.target.value)} error={!!errs.dailyTargetSlop} />
        </Field>
        <Field label="Alamat" required error={errs.address} className="sm:col-span-2">
          <TextArea value={f.address} onChange={(e) => set('address', e.target.value)} error={!!errs.address} />
        </Field>
      </div>
    </Modal>
  );
}

// ---------- WILAYAH ----------
export function WilayahPage() {
  const territories = useData<Territory>(KEYS.territories);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const outlets = useData<Outlet>(KEYS.outlets);
  const confirm = useConfirm();
  const toast = useToast();
  const [editing, setEditing] = useState<Territory | 'new' | null>(null);

  const columns: Column<Territory>[] = [
    { key: 'kode', header: 'Kode', cell: (t) => <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-[11px] font-semibold">{t.code}</span> },
    { key: 'nama', header: 'Nama Wilayah', cell: (t) => <div><p className="font-semibold text-slate-900">{t.name}</p><p className="text-xs text-slate-500">{t.description}</p></div> },
    { key: 'salesman', header: 'Salesman', align: 'center', cell: (t) => <Badge tone="info">{salesmen.filter((s) => s.territoryId === t.id && s.active).length} orang</Badge> },
    { key: 'outlet', header: 'Outlet', align: 'center', cell: (t) => <Badge tone="primary">{outlets.filter((o) => o.territoryId === t.id && o.status === 'Aktif').length} outlet</Badge> },
  ];

  const onDelete = async (t: Territory) => {
    const ok = await confirm({ title: 'Hapus wilayah?', message: `${t.name} akan dinonaktifkan dari daftar. Data historis tetap tersimpan.`, confirmText: 'Hapus', tone: 'danger' });
    if (!ok) return;
    try {
      deleteTerritory(t.id);
      toast.success('Wilayah dihapus');
    } catch (e) {
      toast.error('Wilayah tidak dapat dihapus', errorText(e));
    }
  };

  return (
    <>
      <PageHeader title="Master Wilayah" subtitle="Wilayah penjualan, daftar salesman, dan jumlah outlet per wilayah." />
      <DataTable
        rows={territories}
        columns={columns}
        rowKey={(t) => t.id}
        mobileTitle={(t) => t.name}
        mobileSubtitle={(t) => t.code}
        searchFields={(t) => `${t.code} ${t.name} ${t.description}`}
        searchPlaceholder="Cari kode atau nama wilayah..."
        onRefresh={() => {}}
        toolbarExtra={<Button icon="plus" onClick={() => setEditing('new')}>Tambah Wilayah</Button>}
        actions={(t) => [
          { label: 'Ubah wilayah', icon: 'pencil', onSelect: () => setEditing(t) },
          { label: 'Hapus wilayah', icon: 'trash', danger: true, onSelect: () => onDelete(t) },
        ]}
        emptyTitle="Belum ada wilayah"
        emptyDesc="Tambahkan wilayah penjualan untuk mengelompokkan salesman dan outlet."
      />
      {editing && <TerritoryForm territory={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function TerritoryForm({ territory, onClose }: { territory: Territory | null; onClose: () => void }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState({
    code: territory?.code ?? '',
    name: territory?.name ?? '',
    description: territory?.description ?? '',
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const submit = async () => {
    const e: Record<string, string> = {};
    if (!f.code.trim()) e.code = 'Kode wilayah wajib diisi';
    if (!f.name.trim()) e.name = 'Nama wilayah wajib diisi';
    setErrs(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      await saveTerritory({ ...f, lat: territory?.lat ?? 0, lng: territory?.lng ?? 0 }, territory?.id);
      toast.success(territory ? 'Wilayah diperbarui' : 'Wilayah ditambahkan');
      onClose();
    } catch (err) {
      toast.error('Gagal menyimpan wilayah', errorText(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={territory ? 'Ubah Wilayah' : 'Tambah Wilayah'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Batal</Button>
          <Button onClick={submit} icon="check" loading={saving}>Simpan</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kode Wilayah" required error={errs.code}>
          <TextInput value={f.code} onChange={(e) => set('code', e.target.value.toUpperCase())} placeholder="WIL-JKT" error={!!errs.code} />
        </Field>
        <Field label="Nama Wilayah" required error={errs.name}>
          <TextInput value={f.name} onChange={(e) => set('name', e.target.value)} error={!!errs.name} />
        </Field>
        <Field label="Deskripsi" className="sm:col-span-2">
          <TextArea value={f.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

// ---------- PENGGUNA ----------
const MANAGED_ROLES: Role[] = ['admin', 'salesman', 'warehouse', 'finance', 'supervisor'];

export function PenggunaPage() {
  const { user } = useAuth();
  const users = useData<User>(KEYS.users).filter((u) => u.role !== 'superadmin');
  const confirm = useConfirm();
  const toast = useToast();
  const [role, setRole] = useState('all');
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const roleOptions = MANAGED_ROLES.map((r) => ({ value: r, label: r === 'salesman' ? 'Sales' : ROLE_LABEL[r] }));
  const rows = useMemo(() => users.filter((u) => role === 'all' || u.role === role), [users, role]);

  const columns: Column<User>[] = [
    {
      key: 'nama',
      header: 'Pengguna',
      cell: (u) => (
        <div className="flex items-center gap-3">
          <Avatar name={u.name} size="sm" tone="slate" />
          <div>
            <p className="font-semibold text-slate-900">{u.name}</p>
            <p className="text-xs text-slate-500">@{u.username}</p>
          </div>
        </div>
      ),
    },
    { key: 'role', header: 'Role', cell: (u) => <Badge tone="primary">{ROLE_LABEL[u.role]}</Badge> },
    { key: 'phone', header: 'Telepon', cell: (u) => <span className="text-sm">{u.phone}</span> },
    { key: 'status', header: 'Status', cell: (u) => <StatusBadge status={u.active ? 'Aktif' : 'Nonaktif'} /> },
  ];

  const onToggle = async (u: User) => {
    const ok = await confirm({
      title: u.active ? 'Nonaktifkan akun?' : 'Aktifkan akun?',
      message: `Akun ${u.username} ${u.active ? 'tidak dapat login hingga diaktifkan kembali' : 'dapat login kembali'}.${u.id === user?.id && u.active ? ' Sesi Anda akan langsung berakhir.' : ''}`,
      tone: u.active ? 'danger' : 'primary',
      confirmText: u.active ? 'Nonaktifkan' : 'Aktifkan',
    });
    if (!ok) return;
    try {
      await toggleUserActive(u.id);
      toast.success(u.active ? 'Akun dinonaktifkan' : 'Akun diaktifkan');
    } catch (e) {
      toast.error('Gagal mengubah status akun', errorText(e));
    }
  };

  const onDelete = async (u: User) => {
    const ok = await confirm({
      title: 'Hapus akun pengguna?',
      message: `Akun ${u.name} (@${u.username}) akan dihapus dan tidak dapat login. Data transaksi yang sudah tercatat tetap tersimpan.${u.id === user?.id ? ' Sesi Anda akan langsung berakhir.' : ''}`,
      tone: 'danger',
      confirmText: 'Hapus akun',
      icon: 'trash',
    });
    if (!ok) return;
    try {
      await deleteUserAccount(u.id);
      toast.success('Akun dihapus', u.name);
    } catch (e) {
      toast.error('Gagal menghapus akun', errorText(e));
    }
  };

  return (
    <>
      <PageHeader title="Pengguna Sistem" subtitle="Kelola akun Admin, Sales, Warehouse, Finance, dan Supervisor. Akun Sales juga tercatat di Master Salesman." />
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(u) => u.id}
        mobileTitle={(u) => u.name}
        mobileSubtitle={(u) => `@${u.username}`}
        mobileBadge={(u) => <StatusBadge status={u.active ? 'Aktif' : 'Nonaktif'} />}
        searchFields={(u) => `${u.name} ${u.username} ${ROLE_LABEL[u.role]}`}
        searchPlaceholder="Cari nama atau username..."
        onRefresh={() => {}}
        filters={<Select value={role} onChange={setRole} options={[{ value: 'all', label: 'Semua role' }, ...roleOptions]} className="w-44" />}
        toolbarExtra={<Button icon="user-add" onClick={() => setEditing('new')}>Tambah Pengguna</Button>}
        actions={(u) => [
          { label: 'Ubah data', icon: 'pencil', onSelect: () => setEditing(u) },
          { label: u.active ? 'Nonaktifkan' : 'Aktifkan', icon: u.active ? 'ban' : 'check-circle', danger: u.active, onSelect: () => onToggle(u) },
          { label: 'Hapus akun', icon: 'trash', danger: true, onSelect: () => onDelete(u) },
        ]}
        emptyTitle="Belum ada pengguna"
        emptyDesc="Tambahkan akun pengguna sesuai kewenangan."
      />
      {editing && <UserForm target={editing === 'new' ? null : editing} roles={roleOptions} onClose={() => setEditing(null)} />}
    </>
  );
}

function UserForm({ target, roles, onClose }: { target: User | null; roles: { value: string; label: string }[]; onClose: () => void }) {
  const toast = useToast();
  const territories = useData<Territory>(KEYS.territories);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const linkedSalesman = salesmen.find((salesman) => salesman.userId === target?.id);
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState({
    name: target?.name ?? '',
    username: target?.username ?? '',
    role: (target?.role ?? roles[0]?.value ?? 'admin') as Role,
    phone: target?.phone ?? '',
    password: '',
    active: target?.active ?? true,
    address: linkedSalesman?.address ?? '',
    territoryId: linkedSalesman?.territoryId ?? territories[0]?.id ?? '',
    dailyTargetSlop: String(linkedSalesman?.dailyTargetSlop ?? 10),
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f, v: any) => setF((p) => ({ ...p, [k]: v }));
  const submit = async () => {
    const e: Record<string, string> = {};
    if (f.name.trim().length < 3) e.name = 'Nama minimal 3 karakter';
    if (!/^[a-z0-9._]{4,20}$/i.test(f.username.trim())) e.username = '4-20 karakter: huruf, angka, titik, garis bawah';
    if (!f.phone.trim()) e.phone = 'Nomor telepon wajib diisi';
    if (!target && f.password.length < 6) e.password = 'Password awal minimal 6 karakter';
    if (f.password && f.password.length < 6) e.password = 'Password minimal 6 karakter';
    if (f.role === 'salesman') {
      if (f.address.trim().length < 8) e.address = 'Alamat minimal 8 karakter';
      if (!f.territoryId) e.territoryId = 'Wilayah penjualan wajib dipilih';
      if (!Number.isInteger(Number(f.dailyTargetSlop)) || Number(f.dailyTargetSlop) < 1) e.dailyTargetSlop = 'Target minimal 1 slop';
    }
    setErrs(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      await saveUser({ ...f, username: f.username.trim().toLowerCase(), dailyTargetSlop: Number(f.dailyTargetSlop) }, target?.id);
      toast.success(target ? 'Pengguna diperbarui' : 'Pengguna ditambahkan', f.name);
      onClose();
    } catch (err) {
      toast.error('Data pengguna belum valid', errorText(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={target ? 'Ubah Pengguna' : 'Tambah Pengguna'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Batal</Button>
          <Button loading={saving} onClick={submit} icon="check">Simpan</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nama Lengkap" required error={errs.name}>
          <TextInput value={f.name} onChange={(e) => set('name', e.target.value)} error={!!errs.name} />
        </Field>
        <Field label="Username" required error={errs.username}>
          <TextInput value={f.username} onChange={(e) => set('username', e.target.value)} error={!!errs.username} />
        </Field>
        <Field label="Role" required>
          <Select value={f.role} onChange={(v) => set('role', v)} options={target ? roles.map((option) => ({ ...option, disabled: (target.role === 'salesman') !== (option.value === 'salesman') })) : roles} />
        </Field>
        <Field label="Nomor Telepon" required error={errs.phone}>
          <TextInput value={f.phone} onChange={(e) => set('phone', e.target.value)} error={!!errs.phone} />
        </Field>
        <Field label={target ? 'Password Baru (opsional)' : 'Password Awal'} required={!target} error={errs.password}>
          <TextInput type="password" value={f.password} onChange={(e) => set('password', e.target.value)} error={!!errs.password} />
        </Field>
        <div className="flex items-end">
          <Switch checked={f.active} onChange={(v) => set('active', v)} label="Akun aktif" description="Akun nonaktif tidak dapat login." />
        </div>
        {f.role === 'salesman' && (
          <>
            <Field label="Wilayah Penjualan" required error={errs.territoryId}>
              <Select value={f.territoryId} onChange={(value) => set('territoryId', value)} options={territories.map((territory) => ({ value: territory.id, label: territory.name }))} />
            </Field>
            <Field label="Target Harian (slop)" required error={errs.dailyTargetSlop}>
              <TextInput type="number" min="1" value={f.dailyTargetSlop} onChange={(event) => set('dailyTargetSlop', event.target.value)} error={!!errs.dailyTargetSlop} />
            </Field>
            <Field label="Alamat" required error={errs.address} className="sm:col-span-2">
              <TextArea value={f.address} onChange={(event) => set('address', event.target.value)} error={!!errs.address} />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}

export { cx, StatusBadge, Card, angka };
