import { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useData, errorText } from '../hooks/useData';
import { KEYS, getData } from '../lib/storage';
import { Avatar, Badge, Button, Card, CardHeader, Icon, KV, PageHeader, StatCard, StatusBadge, cx, useConfirm, useToast } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';
import { Field, Select, Switch, TextInput } from '../components/forms';
import type { AppNotification, AuditLog } from '../types';
import { ROLE_LABEL, downloadCsv, fmtDateTime, relative, todayStr } from '../lib/utils';
import { getSettings, markAllNotificationsRead, markNotificationRead, notificationsFor, updateSettings } from '../services/core';
import { resetDemoData } from '../services/seed';

// ---------- AUDIT LOG ----------
export function AuditPage() {
  const logs = useData<AuditLog>(KEYS.auditLogs);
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
            <Select value={role} onChange={setRole} options={[{ value: 'all', label: 'Semua role' }, ...Object.entries(ROLE_LABEL).map(([k, v]) => ({ value: k, label: v }))]} className="w-40" />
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
  const [f, setF] = useState({ companyName: settings.companyName, gpsIntervalSec: String(settings.gpsIntervalSec), lowStockThreshold: String(settings.lowStockThreshold), depositAccount: settings.depositAccount });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [track, setTrack] = useState(true);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const storageInfo = useMemo(() => {
    let bytes = 0;
    let keys = 0;
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith('app_')) {
        keys++;
        bytes += (localStorage.getItem(k) ?? '').length * 2;
      }
    });
    return { bytes, keys, rows: getData(KEYS.sales).length + getData(KEYS.payments).length + getData(KEYS.stockMovements).length };
  }, []);
  const save = () => {
    const e: Record<string, string> = {};
    const gi = Number(f.gpsIntervalSec);
    const lt = Number(f.lowStockThreshold);
    if (!Number.isInteger(gi) || gi < 10 || gi > 600) e.gpsIntervalSec = 'Interval 10 - 600 detik';
    if (!Number.isInteger(lt) || lt < 0) e.lowStockThreshold = 'Ambang stok tidak valid';
    if (f.companyName.trim().length < 3) e.companyName = 'Nama perusahaan wajib diisi';
    setErrs(e);
    if (Object.keys(e).length) return;
    try {
      updateSettings({ companyName: f.companyName.trim(), gpsIntervalSec: gi, lowStockThreshold: lt, depositAccount: f.depositAccount.trim() });
      toast.success('Pengaturan disimpan', 'Interval GPS baru berlaku pada titik tracking berikutnya.');
    } catch (err) {
      toast.error('Gagal menyimpan', errorText(err));
    }
  };
  const doReset = async () => {
    const ok = await confirm({
      title: 'Reset seluruh data demo?',
      message: 'Seluruh data yang tersimpan di browser ini (transaksi, stok, setoran, dan log) akan dihapus dan diganti data demo awal. Tindakan ini tidak dapat dibatalkan.',
      confirmText: 'Ya, reset data demo',
      tone: 'danger',
      icon: 'refresh',
    });
    if (!ok) return;
    resetDemoData();
    toast.success('Data demo berhasil direset', 'Silakan masuk kembali.');
  };

  return (
    <>
      <PageHeader title="Pengaturan" subtitle="Pengaturan sistem, interval GPS, ambang stok rendah, dan data demo. Hanya dapat diakses Super Admin." />
      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader icon="settings" title="Pengaturan umum" subtitle="Berlaku untuk seluruh pengguna pada perangkat ini" />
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
          </div>
          <div className="mt-6 flex justify-end">
            <Button icon="check" onClick={save}>Simpan Pengaturan</Button>
          </div>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader icon="database" title="Penyimpanan data (LocalStorage)" subtitle="Data disimpan di browser ini, bukan di server" />
            <dl className="grid grid-cols-2 gap-4">
              <KV label="Kunci modul">{storageInfo.keys} key</KV>
              <KV label="Perkiraan ukuran">{(storageInfo.bytes / 1024).toFixed(0)} KB</KV>
            </dl>
            <p className="mt-4 rounded-xl bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-800">
              Prototype operasional lokal. Data tidak tersinkronisasi antarperangkat atau antarpengguna. Jangan menganggap LocalStorage sebagai penyimpanan aman.
            </p>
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
          <Card className="border-rose-200">
            <CardHeader icon="refresh" title="Reset data demo" subtitle="Mengembalikan seluruh data ke kondisi awal seed" />
            <p className="text-xs leading-relaxed text-slate-600">Seluruh transaksi, stok, setoran, dan audit log yang Anda buat akan dihapus. Gunakan hanya untuk demo atau pengujian ulang.</p>
            <Button variant="danger" block className="mt-4" icon="trash" onClick={doReset}>
              Reset Demo Data
            </Button>
          </Card>
          <Card>
            <CardHeader icon="user" title="Akun demo" subtitle="Password demo untuk pengujian setiap role" />
            <ul className="space-y-2 text-xs">
              {[
                ['Super Admin', 'superadmin / super123'],
                ['Admin', 'admin / admin123'],
                ['Warehouse', 'gudang1 / gudang123'],
                ['Finance', 'finance / finance123'],
                ['Supervisor', 'spv1 / spv123'],
                ['Salesman', 'sales1 - sales6 / sales123'],
              ].map(([r, a]) => (
                <li key={r} className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2">
                  <span className="font-semibold text-slate-700">{r}</span>
                  <span className="font-mono text-slate-500">{a}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
      <p className="sr-only">{Icon.name}{Select.name}{KV.name}</p>
    </>
  );
}

export { Badge as _Badge, Button as _Button, StatusBadge as _SB, cx as _cx, Icon as _I };
