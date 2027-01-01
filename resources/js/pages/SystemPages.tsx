import { useMemo, useState } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { useData, errorText } from '../hooks/useData';
import { KEYS, clearCachedCollections } from '../lib/storage';
import { Avatar, Badge, Button, Card, CardHeader, Icon, PageHeader, StatCard, StatusBadge, cx, useConfirm, useToast } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';
import { Field, Select, Switch, TextInput } from '../components/forms';
import type { AppNotification, AuditLog } from '../types';
import { ROLE_LABEL, downloadCsv, fmtDateTime, relative, todayStr } from '../lib/utils';
import { seedAccounts } from '../lib/demoAccounts';
import { ACCENT_OPTIONS, normalizeAccent } from '../lib/accent';
import { getSettings, markAllNotificationsRead, markNotificationRead, notificationsFor, updateSettings } from '../services/core';

// ---------- AUDIT LOG ----------
export function AuditPage() {
  const allLogs = useData<AuditLog>(KEYS.auditLogs);
  const logs = useMemo(() => allLogs.filter((log) => log.role !== 'superadmin'), [allLogs]);
  const toast = useToast();
  const [mod, setMod] = useState('all');
  const [role, setRole] = useState('all');
  const modules = useMemo(() => [...new Set(logs.map((l) => l.module))].sort(), [logs]);
  const rows = useMemo(
    () => logs.filter((l) => (mod === 'all' || l.module === mod) && (role === 'all' || l.role === role)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [logs, mod, role],
  );
  const columns: Column<AuditLog>[] = [
    { key: 'waktu', header: 'Waktu', cell: (l) => <span className="whitespace-nowrap text-xs">{fmtDateTime(l.createdAt)}</span> },
    { key: 'user', header: 'Pengguna', cell: (l) => <div className="flex items-center gap-2"><Avatar name={l.userName} size="sm" tone="slate" /><div><p className="text-xs font-semibold text-slate-800">{l.userName}</p><p className="text-[10px] text-slate-500">{ROLE_LABEL[l.role] ?? l.role}</p></div></div> },
    { key: 'modul', header: 'Modul', cell: (l) => <Badge tone="primary">{l.module}</Badge> },
    { key: 'aksi', header: 'Aktivitas', cell: (l) => <span className="font-mono text-[11px] font-semibold text-slate-600">{l.action}</span> },
    { key: 'ket', header: 'Keterangan', cell: (l) => <span className="block max-w-[380px] text-xs leading-relaxed text-slate-700">{l.description}</span> },
    { key: 'ubah', header: 'Data Berubah', hideMobile: true, cell: (l) => <span className="block max-w-[200px] truncate text-[11px] text-slate-500">{l.changes || '-'}</span> },
  ];
  return (
    <>
      <PageHeader title="Audit Log" subtitle="Jejak seluruh aktivitas penting: perubahan harga, transaksi, penerimaan, pengeluaran stok, dan verifikasi setoran. Audit log tidak dapat dihapus oleh pengguna." />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard label="Total Catatan" value={`${logs.length}`} icon="shield-check" tone="primary" />
        <StatCard label="Hari Ini" value={`${logs.filter((l) => l.createdAt.slice(0, 10) === todayStr()).length}`} icon="time-past" tone="info" />
        <StatCard label="Modul" value={`${modules.length}`} icon="apps" tone="success" />
      </div>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(l) => l.id}
        mobileTitle={(l) => l.description}
        mobileSubtitle={(l) => `${l.userName} - ${relative(l.createdAt)}`}
        mobileBadge={(l) => <Badge tone="primary">{l.module}</Badge>}
        searchFields={(l) => `${l.description} ${l.userName} ${l.module} ${l.action} ${l.changes}`}
        searchPlaceholder="Cari aktivitas, pengguna, atau modul..."
        onRefresh={() => {}}
        pageSize={12}
        filters={
          <>
            <Select value={mod} onChange={setMod} options={[{ value: 'all', label: 'Semua modul' }, ...modules.map((m) => ({ value: m, label: m }))]} className="w-48" />
            <Select value={role} onChange={setRole} options={[{ value: 'all', label: 'Semua role' }, ...Object.entries(ROLE_LABEL).filter(([key]) => key !== 'superadmin').map(([k, v]) => ({ value: k, label: v }))]} className="w-40" />
          </>
        }
        toolbarExtra={
          <Button variant="secondary" icon="download" onClick={() => { downloadCsv('audit-log.csv', rows as any, [{ key: 'createdAt', label: 'Waktu' }, { key: 'userName', label: 'Pengguna' }, { key: 'role', label: 'Role' }, { key: 'module', label: 'Modul' }, { key: 'action', label: 'Aktivitas' }, { key: 'description', label: 'Keterangan' }, { key: 'changes', label: 'Perubahan' }]); toast.success('Audit log diekspor'); }}>
            Export CSV
          </Button>
        }
        emptyTitle="Belum ada audit log"
        emptyDesc="Aktivitas penting akan dicatat otomatis."
      />
    </>
  );
}

// ---------- NOTIFIKASI ----------
export function NotifikasiPage() {
  const { user } = useAuth();
  const raw = useData<AppNotification>(KEYS.notifications);
  const toast = useToast();
  const navigate = useNavigate_();
  const [status, setStatus] = useState('all');
  const [type, setType] = useState('all');
  const list = useMemo(() => notificationsFor(user), [user, raw]);
  const isRead = (n: AppNotification) => !!user && n.readBy.includes(user.id);
  const rows = list.filter((n) => (status === 'all' || (status === 'unread' ? !isRead(n) : isRead(n))) && (type === 'all' || n.type === type));
  const unread = list.filter((n) => !isRead(n)).length;
  const columns: Column<AppNotification>[] = [
    { key: 'waktu', header: 'Waktu', cell: (n) => <span className="whitespace-nowrap text-xs">{fmtDateTime(n.createdAt)}</span> },
    { key: 'judul', header: 'Notifikasi', cell: (n) => <div className="max-w-[460px]"><p className={cx('text-sm', isRead(n) ? 'font-medium text-slate-700' : 'font-bold text-slate-900')}>{n.title}</p><p className="text-xs leading-relaxed text-slate-500">{n.message}</p></div> },
    { key: 'tipe', header: 'Tipe', cell: (n) => <StatusBadge status={n.type === 'success' ? 'Diterima' : n.type === 'danger' ? 'Rejected' : n.type === 'warning' ? 'Menunggu Verifikasi' : 'Submitted'} label={n.type === 'success' ? 'Sukses' : n.type === 'danger' ? 'Penting' : n.type === 'warning' ? 'Peringatan' : 'Info'} /> },
    { key: 'status', header: 'Status', cell: (n) => <Badge tone={isRead(n) ? 'neutral' : 'primary'}>{isRead(n) ? 'Dibaca' : 'Baru'}</Badge> },
  ];
  return (
    <>
      <PageHeader title="Notifikasi" subtitle="Seluruh notifikasi internal untuk peran Anda: permintaan stok, setoran, target, dan aktivitas salesman." actions={<Button variant="secondary" icon="check" onClick={() => { markAllNotificationsRead(user); toast.success('Semua notifikasi ditandai dibaca'); }} disabled={unread === 0}>Tandai semua dibaca</Button>} />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4">
        <StatCard label="Belum Dibaca" value={`${unread}`} icon="bell" tone={unread ? 'warning' : 'success'} />
        <StatCard label="Total Notifikasi" value={`${list.length}`} icon="inbox" tone="primary" />
      </div>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(n) => n.id}
        mobileTitle={(n) => n.title}
        mobileSubtitle={(n) => relative(n.createdAt)}
        mobileBadge={(n) => <Badge tone={isRead(n) ? 'neutral' : 'primary'}>{isRead(n) ? 'Dibaca' : 'Baru'}</Badge>}
        searchFields={(n) => `${n.title} ${n.message}`}
        searchPlaceholder="Cari notifikasi..."
        onRefresh={() => {}}
        filters={
          <>
            <Select value={status} onChange={setStatus} options={[{ value: 'all', label: 'Semua status' }, { value: 'unread', label: 'Belum dibaca' }, { value: 'read', label: 'Sudah dibaca' }]} className="w-40" />
            <Select value={type} onChange={setType} options={[{ value: 'all', label: 'Semua tipe' }, { value: 'info', label: 'Info' }, { value: 'success', label: 'Sukses' }, { value: 'warning', label: 'Peringatan' }, { value: 'danger', label: 'Penting' }]} className="w-40" />
          </>
        }
        actions={(n) => [
          { label: 'Tandai dibaca', icon: 'check', hidden: isRead(n), onSelect: () => markNotificationRead(n.id) },
          { label: 'Buka halaman terkait', icon: 'arrow-right', hidden: !n.link, onSelect: () => n.link && navigate(n.link) },
        ]}
        onRowClick={(n) => { markNotificationRead(n.id); if (n.link) navigate(n.link); }}
        emptyTitle="Tidak ada notifikasi"
        emptyDesc="Notifikasi baru akan muncul di sini sesuai aktivitas peran Anda."
        emptyIcon="bell"
      />
    </>
  );
}

function useNavigate_() {
  return (path: string) => {
    window.location.hash = '#' + path;
  };
}

// ---------- PENGATURAN ----------
export function PengaturanPage() {
  const confirm = useConfirm();
  const toast = useToast();
  const settings = getSettings();
  const [f, setF] = useState({ companyName: settings.companyName, gpsIntervalSec: String(settings.gpsIntervalSec), lowStockThreshold: String(settings.lowStockThreshold), depositAccount: settings.depositAccount, accentColor: normalizeAccent(settings.accentColor) });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [track, setTrack] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const save = async () => {
    const e: Record<string, string> = {};
    const gi = Number(f.gpsIntervalSec);
    const lt = Number(f.lowStockThreshold);
    if (!Number.isInteger(gi) || gi < 10 || gi > 600) e.gpsIntervalSec = 'Interval 10 - 600 detik';
    if (!Number.isInteger(lt) || lt < 0) e.lowStockThreshold = 'Ambang stok tidak valid';
    if (f.companyName.trim().length < 3) e.companyName = 'Nama perusahaan wajib diisi';
    setErrs(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      await updateSettings({ companyName: f.companyName.trim(), gpsIntervalSec: gi, lowStockThreshold: lt, depositAccount: f.depositAccount.trim(), accentColor: f.accentColor });
      toast.success('Pengaturan disimpan', 'Warna aksen berlaku untuk seluruh pengguna. Interval GPS baru berlaku pada titik tracking berikutnya.');
    } catch (err) {
      toast.error('Gagal menyimpan', errorText(err));
    } finally {
      setSaving(false);
    }
  };
  const deleteTransactions = async () => {
    const ok = await confirm({
      title: 'Hapus semua data transaksi?',
      message: 'Penjualan, pembayaran, setoran, riwayat stok, saldo stok, closing, aktivitas lapangan, dan notifikasi akan dihapus permanen. Data master, target, pengaturan, dan akun tetap tersimpan. Tindakan ini tidak dapat dibatalkan.',
      confirmText: 'Ya, hapus transaksi',
      tone: 'danger',
      icon: 'trash',
    });
    if (!ok) return;
    setDeleting(true);
    try {
      const response = await axios.delete<{ deleted: number; collections: string[] }>('/api/transactions');
      clearCachedCollections(response.data.collections);
      toast.success('Data transaksi dihapus', `${response.data.deleted} data dihapus. Data master tetap tersimpan.`);
    } catch (err) {
      toast.error('Gagal menghapus data transaksi', errorText(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <PageHeader title="Pengaturan" subtitle="Pengaturan sistem dan pengelolaan data transaksi. Hanya dapat diakses Super Admin." />
      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader icon="settings" title="Pengaturan umum" subtitle="Berlaku untuk seluruh pengguna aplikasi" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama perusahaan" required error={errs.companyName} className="sm:col-span-2">
              <TextInput value={f.companyName} onChange={(e) => set('companyName', e.target.value)} error={!!errs.companyName} />
            </Field>
            <Field label="Interval tracking GPS (detik)" required error={errs.gpsIntervalSec} hint="Antara 10 - 600 detik">
              <TextInput type="number" value={f.gpsIntervalSec} onChange={(e) => set('gpsIntervalSec', e.target.value)} error={!!errs.gpsIntervalSec} />
            </Field>
            <Field label="Ambang stok rendah (pack)" required error={errs.lowStockThreshold} hint="Produk di bawah nilai ini ditandai stok rendah">
              <TextInput type="number" value={f.lowStockThreshold} onChange={(e) => set('lowStockThreshold', e.target.value)} error={!!errs.lowStockThreshold} />
            </Field>
            <Field label="Rekening setoran" className="sm:col-span-2" hint="Ditampilkan kepada salesman saat menyetor">
              <TextInput value={f.depositAccount} onChange={(e) => set('depositAccount', e.target.value)} />
            </Field>
            <Field label="Warna aksen aplikasi" className="sm:col-span-2" hint="Berlaku untuk website dan aplikasi yang terpasang setelah pengaturan disimpan.">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label="Pilihan warna aksen">
                {ACCENT_OPTIONS.map((option) => (
                  <button key={option.value} type="button" aria-pressed={f.accentColor === option.value}
                    onClick={() => set('accentColor', option.value)}
                    className={cx('flex min-h-11 items-center gap-2 rounded-xl border px-3 text-left text-xs font-semibold transition-colors', f.accentColor === option.value ? 'border-navy-500 bg-navy-50 text-navy-900 ring-2 ring-navy-100' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300')}>
                    <span className="h-5 w-5 shrink-0 rounded-full border border-black/10" style={{ backgroundColor: option.value }} />
                    <span>{option.label}</span>
                    {f.accentColor === option.value && <Icon name="check" className="ml-auto" />}
                  </button>
                ))}
              </div>
            </Field>
          </div>
          <div className="mt-6 flex justify-end">
            <Button icon="check" onClick={save} loading={saving}>Simpan Pengaturan</Button>
          </div>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader icon="trash" title="Hapus Data Transaksi" subtitle="Bersihkan transaksi dari database untuk memulai pencatatan baru" />
            <p className="text-xs leading-relaxed text-slate-600">
              Menghapus penjualan, pembayaran, setoran, mutasi dan saldo stok, closing, aktivitas lapangan, serta notifikasi. Produk, outlet, salesman, wilayah, pengguna, target, dan pengaturan tetap tersimpan.
            </p>
            <Button variant="danger" block className="mt-4" icon="trash" onClick={deleteTransactions} disabled={deleting}>
              {deleting ? 'Menghapus data...' : 'Hapus Data Transaksi'}
            </Button>
          </Card>
          <Card>
            <CardHeader icon="shield-check" title="Keterbatasan GPS" />
            <div className="flex items-start gap-3 text-xs leading-relaxed text-slate-600">
              <Switch checked={track} onChange={setTrack} label="Tampilkan catatan keterbatasan" description="Browser tidak dapat melacak lokasi ketika aplikasi ditutup atau berjalan di background." />
            </div>
            {track && (
              <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
                GPS hanya aktif setelah salesman menekan Mulai Aktivitas. Pada prototype, tracking hanya berjalan selama halaman terbuka. Mode simulasi ditandai jelas dan tidak dianggap lokasi GPS aktual.
              </p>
            )}
          </Card>
          {seedAccounts.length > 0 && <Card>
            <CardHeader icon="user" title="Akun demo" subtitle="Password demo untuk pengujian setiap role" />
            <ul className="space-y-2 text-xs">
              {seedAccounts.map((account) => (
                <li key={account.role} className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2">
                  <span className="font-semibold text-slate-700">{ROLE_LABEL[account.role]}</span>
                  <span className="font-mono text-slate-500">{account.username} / {account.password}</span>
                </li>
              ))}
            </ul>
          </Card>}
        </div>
      </div>
      <p className="sr-only">{Icon.name}{Select.name}</p>
    </>
  );
}

export { Badge as _Badge, Button as _Button, StatusBadge as _SB, cx as _cx, Icon as _I };
