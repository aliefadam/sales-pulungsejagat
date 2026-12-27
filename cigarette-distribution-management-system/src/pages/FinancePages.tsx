import { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useData, errorText } from '../hooks/useData';
import { KEYS } from '../lib/storage';
import { Avatar, Badge, Button, Card, CardHeader, Icon, KV, Modal, PageHeader, ProgressBar, StatCard, StatusBadge, cx, useConfirm, useToast } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';
import { DatePicker, Field, FileField, Segmented, Select, TextArea, TextInput, type FileMeta } from '../components/forms';
import type { Deposit, Payment, Salesman, DailyClosing, Proof, Product } from '../types';
import { addDays, angka, fmtDate, fmtDateTime, rupiah, todayStr, downloadCsv } from '../lib/utils';
import { getSettings } from '../services/core';
import { closeDay, closingStatus, expectedCollection, startDepositReview, submitDeposit, verifyDeposit } from '../services/sales';
import { getSalesmanQty, productById, qtyLabel } from '../services/inventory';
import { getSalesmanIdFor } from '../services/core';
import { useState as useLocalState } from 'react';

const DEP_STATUS_OPTS = [
  { value: 'all', label: 'Semua status' },
  { value: 'Submitted', label: 'Submitted' },
  { value: 'Under Review', label: 'Under Review' },
  { value: 'Approved', label: 'Approved' },
  { value: 'Rejected', label: 'Rejected' },
];
const toProof = (f: FileMeta | null): Proof | null => (f ? { name: f.name, size: f.size, type: f.type } : null);
const proofOf = (p: Proof | null) => (p ? `${p.name} (${(p.size / 1024).toFixed(0)} KB)` : '-');

// ---------- SETORAN ----------
export function SetoranPage() {
  const { user, salesmanId, can } = useAuth();
  const deposits = useData<Deposit>(KEYS.deposits);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const isSalesman = user?.role === 'salesman';
  const [status, setStatus] = useState('all');
  const [sm, setSm] = useState('all');
  const [creating, setCreating] = useState(false);
  const [verify, setVerify] = useState<Deposit | null>(null);
  const toast = useToast();
  const confirm = useConfirm();
  const sName = (id: string) => salesmen.find((s) => s.id === id)?.name ?? '-';
  const today = todayStr();
  const base = deposits.filter((d) => !isSalesman || d.salesmanId === salesmanId);
  const rows = base.filter((d) => (status === 'all' || d.status === status) && (sm === 'all' || d.salesmanId === sm)).sort((a, b) => b.date.localeCompare(a.date) || (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''));
  const pending = base.filter((d) => ['Submitted', 'Under Review'].includes(d.status));
  const approved = base.filter((d) => d.status === 'Approved');
  const rejected = base.filter((d) => d.status === 'Rejected');
  const selisih = base.filter((d) => d.status === 'Approved').reduce((s, d) => s + d.diff, 0);
  const exp = salesmanId ? expectedCollection(salesmanId, today) : { newSales: 0, collections: 0, total: 0 };
  const todayDep = salesmanId ? base.find((d) => d.date === today && d.status !== 'Rejected') : undefined;

  const startReview = async (d: Deposit) => {
    try {
      startDepositReview(d.id);
      toast.info('Setoran sedang diperiksa', d.no);
    } catch (e) {
      toast.error('Gagal', errorText(e));
    }
  };

  const columns: Column<Deposit>[] = [
    { key: 'no', header: 'No. Setoran', cell: (d) => <div><p className="font-mono text-xs font-semibold">{d.no}</p><p className="text-[11px] text-slate-500">Diajukan {fmtDateTime(d.submittedAt)}</p></div> },
    { key: 'tgl', header: 'Tanggal', cell: (d) => fmtDate(d.date) },
    ...(!isSalesman ? [{ key: 'sm', header: 'Salesman', cell: (d: Deposit) => <div className="flex items-center gap-2"><Avatar name={sName(d.salesmanId)} size="sm" /><span className="text-sm font-semibold">{sName(d.salesmanId)}</span></div> } as Column<Deposit>] : []),
    { key: 'nominal', header: 'Nominal Setor', align: 'right', cell: (d) => <span className="font-extrabold">{rupiah(d.amount)}</span> },
    { key: 'expected', header: 'Seharusnya', align: 'right', hideMobile: true, cell: (d) => <span className="text-slate-500">{rupiah(d.expected)}</span> },
    { key: 'diff', header: 'Selisih', align: 'right', cell: (d) => <span className={cx('font-bold', d.diff === 0 ? 'text-emerald-600' : d.diff > 0 ? 'text-rose-600' : 'text-amber-600')}>{d.diff === 0 ? 'Rp 0' : rupiah(d.diff)}</span> },
    { key: 'metode', header: 'Metode', hideMobile: true, cell: (d) => <Badge tone="info">{d.method}</Badge> },
    { key: 'status', header: 'Status', cell: (d) => <StatusBadge status={d.status} /> },
  ];

  const depActions = (d: Deposit) => {
    const canVerify = can('setoran.verifikasi');
    return [
      { label: 'Periksa setoran', icon: 'eye', onSelect: () => setVerify(d) },
      { label: 'Mulai pemeriksaan', icon: 'bars-progress', hidden: !canVerify || d.status !== 'Submitted', onSelect: () => startReview(d) },
      { label: 'Setujui / tolak', icon: 'check-circle', hidden: !canVerify || !['Submitted', 'Under Review'].includes(d.status), onSelect: () => setVerify(d) },
    ];
  };

  return (
    <>
      <PageHeader
        title={isSalesman ? 'Setoran Harian' : 'Setoran Salesman'}
        subtitle={isSalesman ? 'Setiap hari wajib menyetor hasil penjualan dan penagihan. Setoran diverifikasi Finance.' : 'Verifikasi setoran harian salesman. Selisih dihitung otomatis.'}
        actions={isSalesman && !todayDep ? <Button icon="money-bill-wave" onClick={() => setCreating(true)}>Ajukan Setoran</Button> : undefined}
      />

      {isSalesman && (
        <div className="mb-5 grid gap-5 lg:grid-cols-[1.2fr_1fr]">
          <Card>
            <CardHeader icon="calculator" title="Perhitungan setoran hari ini" subtitle="Akumulasi pembayaran penjualan baru dan penagihan piutang lama" />
            <div className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-slate-600">Pembayaran penjualan baru</span><span className="font-semibold">{rupiah(exp.newSales)}</span></div>
              <div className="flex justify-between"><span className="text-slate-600">Penagihan piutang lama</span><span className="font-semibold">{rupiah(exp.collections)}</span></div>
              <div className="flex justify-between border-t border-slate-100 pt-3 text-base"><span className="font-bold">Total uang diterima (wajib disetor)</span><span className="font-extrabold">{rupiah(exp.total)}</span></div>
            </div>
            <p className="mt-4 rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-500">
              Penagihan piutang lama tidak dihitung sebagai omzet penjualan baru. Rekening tujuan: <b className="text-slate-700">{getSettings().depositAccount}</b>
            </p>
          </Card>
          <Card>
            <CardHeader icon="clipboard-list" title="Status setoran hari ini" />
            {todayDep ? (
              <div className="space-y-3">
                <StatusBadge status={todayDep.status} className="text-xs" />
                <p className="text-sm text-slate-700">{todayDep.no} sebesar <b>{rupiah(todayDep.amount)}</b></p>
                {todayDep.financeNote && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Catatan Finance: {todayDep.financeNote}</p>}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center">
                <p className="text-sm font-semibold text-slate-700">Belum ada setoran hari ini</p>
                <p className="mt-1 text-xs text-slate-500">Ajukan setoran setelah seluruh penjualan dan penagihan selesai.</p>
                <Button className="mt-4" size="sm" icon="money-bill-wave" onClick={() => setCreating(true)}>Ajukan Setoran</Button>
              </div>
            )}
          </Card>
        </div>
      )}

      {!isSalesman && (
        <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <StatCard label="Menunggu Verifikasi" value={`${pending.length}`} icon="clipboard-list" tone={pending.length ? 'warning' : 'success'} hint="Submitted & Under Review" />
          <StatCard label="Disetujui" value={`${approved.length}`} icon="check-circle" tone="success" hint={rupiah(approved.reduce((s, d) => s + d.amount, 0))} />
          <StatCard label="Ditolak" value={`${rejected.length}`} icon="cross-circle" tone="danger" />
          <StatCard label="Total Selisih Disetujui" value={rupiah(selisih)} icon="triangle-warning" tone={selisih ? 'danger' : 'success'} hint="Positif = kurang setor" />
        </div>
      )}

      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(d) => d.id}
        onRowClick={(d) => setVerify(d)}
        mobileTitle={(d) => (isSalesman ? fmtDate(d.date) : sName(d.salesmanId))}
        mobileSubtitle={(d) => `${d.no} - ${rupiah(d.amount)}`}
        mobileBadge={(d) => <StatusBadge status={d.status} />}
        searchFields={(d) => `${d.no} ${sName(d.salesmanId)} ${d.status}`}
        searchPlaceholder="Cari no. setoran atau salesman..."
        onRefresh={() => {}}
        filters={
          <>
            <Select value={status} onChange={setStatus} options={DEP_STATUS_OPTS} className="w-44" />
            {!isSalesman && <Select value={sm} onChange={setSm} options={[{ value: 'all', label: 'Semua salesman' }, ...salesmen.map((s) => ({ value: s.id, label: s.name }))]} className="w-44" />}
          </>
        }
        actions={(d) => (isSalesman ? [{ label: 'Lihat detail', icon: 'eye', onSelect: () => setVerify(d) }] : depActions(d))}
        emptyTitle="Belum ada setoran"
        emptyDesc={isSalesman ? 'Setoran harian yang Anda ajukan akan tampil di sini.' : 'Setoran dari salesman akan muncul untuk diverifikasi.'}
        emptyAction={isSalesman ? <Button icon="money-bill-wave" onClick={() => setCreating(true)}>Ajukan Setoran</Button> : undefined}
      />
      {creating && <DepositForm onClose={() => setCreating(false)} />}
      {verify && <DepositDetail deposit={deposits.find((d) => d.id === verify.id) ?? verify} salesmanName={sName(verify.salesmanId)} onClose={() => setVerify(null)} readOnly={isSalesman || !can('setoran.verifikasi')} confirm={confirm} />}
    </>
  );
}

function DepositForm({ onClose }: { onClose: () => void }) {
  const { salesmanId } = useAuth();
  const toast = useToast();
  const today = todayStr();
  const exp = salesmanId ? expectedCollection(salesmanId, today) : { total: 0, newSales: 0, collections: 0 };
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState(exp.total);
  const [method, setMethod] = useState<'Transfer' | 'Tunai'>('Transfer');
  const [proof, setProof] = useState<FileMeta | null>(null);
  const [note, setNote] = useState('');
  const [errs, setErrs] = useState<Record<string, string>>({});
  const expDate = salesmanId ? expectedCollection(salesmanId, date).total : 0;
  const diff = expDate - amount;
  const submit = () => {
    const e: Record<string, string> = {};
    if (!date) e.date = 'Tanggal wajib diisi';
    if (amount < 0 || !Number.isInteger(amount)) e.amount = 'Nominal tidak valid';
    if (method === 'Transfer' && !proof) e.proof = 'Bukti transfer wajib diunggah';
    setErrs(e);
    if (Object.keys(e).length) return;
    try {
      submitDeposit({ date, amount, method, proof: toProof(proof), note });
      toast.success('Setoran diajukan', 'Menunggu verifikasi Finance.');
      onClose();
    } catch (err) {
      toast.error('Setoran belum dapat diajukan', errorText(err));
    }
  };
  return (
    <Modal open onClose={onClose} title="Ajukan Setoran Harian" subtitle="Pastikan nominal sesuai dengan uang yang Anda setorkan." footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button icon="paper-plane" onClick={submit}>Ajukan Setoran</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 rounded-xl bg-slate-50 p-4 text-sm">
          <div className="flex justify-between"><span className="text-slate-600">Penjualan baru</span><b>{rupiah(exp.newSales)}</b></div>
          <div className="flex justify-between"><span className="text-slate-600">Penagihan piutang lama</span><b>{rupiah(exp.collections)}</b></div>
          <div className="flex justify-between border-t border-slate-200 pt-2"><span className="font-semibold">Total seharusnya disetor</span><b>{rupiah(expDate)}</b></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tanggal setoran" required error={errs.date}>
            <DatePicker value={date} onChange={(v) => { setDate(v); }} max={today} error={!!errs.date} />
          </Field>
          <Field label="Metode transfer" required>
            <Segmented value={method} onChange={setMethod} options={[{ value: 'Transfer', label: 'Transfer', icon: 'credit-card' }, { value: 'Tunai', label: 'Tunai', icon: 'money-bill-wave' }]} />
          </Field>
          <Field label="Nominal disetor (Rp)" required error={errs.amount} hint={diff > 0 ? `Kurang ${rupiah(diff)} akan dicatat sebagai selisih.` : diff < 0 ? `Lebih ${rupiah(-diff)} akan dicatat sebagai selisih.` : 'Sesuai dengan total yang seharusnya.'}>
            <div className="flex gap-2">
              <TextInput type="number" value={amount || ''} onChange={(e) => setAmount(Number(e.target.value) || 0)} error={!!errs.amount} />
              <Button variant="outline" onClick={() => setAmount(expDate)}>Isi penuh</Button>
            </div>
          </Field>
          <Field label="Catatan" className="sm:col-span-2">
            <TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opsional" />
          </Field>
        </div>
        {method === 'Transfer' && (
          <Field label="Bukti transfer" required error={errs.proof}>
            <FileField value={proof} onChange={setProof} error={!!errs.proof} />
          </Field>
        )}
        <p className="text-[11px] text-slate-500">Rekening tujuan: {getSettings().depositAccount}</p>
      </div>
    </Modal>
  );
}

function DepositDetail({
  deposit,
  salesmanName,
  onClose,
  readOnly,
  confirm,
}: {
  deposit: Deposit;
  salesmanName: string;
  onClose: () => void;
  readOnly: boolean;
  confirm: (o: any) => Promise<boolean>;
}) {
  const toast = useToast();
  const [note, setNote] = useLocalState(deposit.financeNote || '');
  const [err, setErr] = useLocalState<string | null>(null);
  const canDecide = !readOnly && ['Submitted', 'Under Review'].includes(deposit.status);
  const decide = async (decision: 'Approved' | 'Rejected') => {
    if (decision === 'Rejected' && note.trim().length < 5) return setErr('Catatan wajib diisi (minimal 5 karakter) saat menolak setoran.');
    const ok = await confirm({
      title: decision === 'Approved' ? 'Setujui setoran?' : 'Tolak setoran?',
      message: decision === 'Approved' ? `Setoran ${deposit.no} sebesar ${rupiah(deposit.amount)} dinyatakan sesuai mutasi.` : `Salesman akan diberi tahu dan dapat mengajukan ulang.`,
      confirmText: decision === 'Approved' ? 'Ya, setujui' : 'Ya, tolak',
      tone: decision === 'Approved' ? 'primary' : 'danger',
      icon: decision === 'Approved' ? 'check-circle' : 'cross-circle',
    });
    if (!ok) return;
    try {
      verifyDeposit(deposit.id, decision, note);
      toast.success(decision === 'Approved' ? 'Setoran disetujui' : 'Setoran ditolak');
      onClose();
    } catch (e) {
      toast.error('Verifikasi gagal', errorText(e));
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Setoran ${deposit.no}`}
      subtitle={`${salesmanName} - ${fmtDate(deposit.date)}`}
      size="lg"
      footer={
        canDecide ? (
          <>
            <Button variant="danger" icon="cross-circle" onClick={() => decide('Rejected')}>Tolak</Button>
            <Button icon="check-circle" onClick={() => decide('Approved')}>Setujui</Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>Tutup</Button>
        )
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2"><StatusBadge status={deposit.status} /><span className="text-xs text-slate-500">Diajukan {fmtDateTime(deposit.submittedAt)}</span></div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-4"><p className="text-[11px] font-semibold uppercase text-slate-500">Seharusnya</p><p className="mt-1 font-extrabold">{rupiah(deposit.expected)}</p></div>
          <div className="rounded-xl bg-slate-50 p-4"><p className="text-[11px] font-semibold uppercase text-slate-500">Disetor</p><p className="mt-1 font-extrabold">{rupiah(deposit.amount)}</p></div>
          <div className={cx('rounded-xl p-4', deposit.diff === 0 ? 'bg-emerald-50' : 'bg-rose-50')}><p className="text-[11px] font-semibold uppercase text-slate-500">Selisih</p><p className={cx('mt-1 font-extrabold', deposit.diff === 0 ? 'text-emerald-700' : 'text-rose-700')}>{deposit.diff === 0 ? 'Rp 0 (sesuai)' : rupiah(deposit.diff)}</p></div>
        </div>
        <dl className="grid gap-4 sm:grid-cols-2">
          <KV label="Metode">{deposit.method}</KV>
          <KV label="Bukti transfer">{proofOf(deposit.proof)}</KV>
          <KV label="Catatan salesman">{deposit.note || '-'}</KV>
          <KV label="Petugas Finance">{deposit.verifiedByName ?? '-'}</KV>
          <KV label="Waktu verifikasi">{fmtDateTime(deposit.verifiedAt)}</KV>
          <KV label="Catatan Finance">{deposit.financeNote || '-'}</KV>
        </dl>
        {canDecide && (
          <Field label="Catatan Finance" required={false} error={err} hint="Wajib diisi jika menolak setoran">
            <TextArea value={note} onChange={(e) => { setNote(e.target.value); setErr(null); }} placeholder="Contoh: nominal sesuai mutasi rekening tanggal ini" error={!!err} />
          </Field>
        )}
      </div>
    </Modal>
  );
}

// ---------- REKONSILIASI ----------
export function RekonsiliasiPage() {
  const payments = useData<Payment>(KEYS.payments);
  const deposits = useData<Deposit>(KEYS.deposits);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const [date, setDate] = useState(todayStr());
  const rows = useMemo(
    () =>
      salesmen.map((s) => {
        const e = expectedCollection(s.id, date);
        const dep = deposits.filter((d) => d.salesmanId === s.id && d.date === date && d.status !== 'Rejected').slice(-1)[0];
        const setor = dep ? dep.amount : 0;
        const selisih = dep ? e.total - dep.amount : e.total;
        const st = !dep ? (e.total === 0 ? 'Tidak ada transaksi' : 'Belum setor') : dep.status === 'Approved' ? (selisih === 0 ? 'Sesuai' : 'Terdapat Selisih') : 'Menunggu Verifikasi';
        return { id: s.id, name: s.name, newSales: e.newSales, collections: e.collections, total: e.total, setor, selisih, dep, st, depStatus: dep?.status ?? '-' };
      }),
    [salesmen, deposits, payments, date],
  );
  const totals = rows.reduce((a, r) => ({ n: a.n + r.newSales, c: a.c + r.collections, t: a.t + r.total, s: a.s + r.setor, d: a.d + (r.dep ? r.selisih : 0) }), { n: 0, c: 0, t: 0, s: 0, d: 0 });
  const columns: Column<(typeof rows)[number]>[] = [
    { key: 'sm', header: 'Salesman', cell: (r) => <div className="flex items-center gap-2"><Avatar name={r.name} size="sm" /><span className="font-semibold text-slate-800">{r.name}</span></div> },
    { key: 'baru', header: 'Penjualan Baru', align: 'right', cell: (r) => rupiah(r.newSales) },
    { key: 'lama', header: 'Penagihan Lama', align: 'right', cell: (r) => rupiah(r.collections) },
    { key: 'total', header: 'Total Diterima', align: 'right', cell: (r) => <span className="font-bold">{rupiah(r.total)}</span> },
    { key: 'setor', header: 'Setoran Diajukan', align: 'right', cell: (r) => rupiah(r.setor) },
    { key: 'selisih', header: 'Selisih', align: 'right', cell: (r) => <span className={cx('font-bold', !r.dep ? 'text-slate-400' : r.selisih === 0 ? 'text-emerald-600' : 'text-rose-600')}>{r.dep ? rupiah(r.selisih) : '-'}</span> },
    { key: 'st', header: 'Status', cell: (r) => <StatusBadge status={r.st === 'Sesuai' ? 'Approved' : r.st === 'Terdapat Selisih' ? 'Terdapat Selisih' : r.st === 'Belum setor' ? 'Draft' : r.st === 'Tidak ada transaksi' ? 'Nonaktif' : 'Submitted'} label={r.st} /> },
  ];
  const exportCsv = () =>
    downloadCsv(`rekonsiliasi-${date}.csv`, rows.map((r) => ({ salesman: r.name, penjualan_baru: r.newSales, penagihan_lama: r.collections, total_diterima: r.total, setoran: r.setor, selisih: r.dep ? r.selisih : '', status: r.st })), [
      { key: 'salesman', label: 'Salesman' },
      { key: 'penjualan_baru', label: 'Penjualan Baru' },
      { key: 'penagihan_lama', label: 'Penagihan Lama' },
      { key: 'total_diterima', label: 'Total Diterima' },
      { key: 'setoran', label: 'Setoran' },
      { key: 'selisih', label: 'Selisih' },
      { key: 'status', label: 'Status' },
    ]);

  return (
    <>
      <PageHeader title="Rekonsiliasi Harian" subtitle="Membedakan pembayaran outlet, uang yang masih dipegang salesman, setoran yang diajukan, dan setoran yang telah diverifikasi." />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Penjualan Baru" value={rupiah(totals.n)} icon="receipt" tone="primary" />
        <StatCard label="Penagihan Piutang Lama" value={rupiah(totals.c)} icon="hand-holding-usd" tone="info" hint="Tidak dihitung sebagai omzet" />
        <StatCard label="Setoran Diajukan" value={rupiah(totals.s)} icon="money-bill-wave" tone="success" />
        <StatCard label="Selisih Setoran" value={rupiah(totals.d)} icon="triangle-warning" tone={totals.d ? 'danger' : 'success'} hint="Tindak lanjuti jika tidak nol" />
      </div>
      <Card className="mb-5">
        <CardHeader icon="list-check" title="Contoh rekonsiliasi" subtitle="Ilustrasi perhitungan selisih" />
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <div className="flex justify-between rounded-xl bg-slate-50 px-4 py-2.5"><span>Pembayaran penjualan baru</span><b>Rp 2.000.000</b></div>
          <div className="flex justify-between rounded-xl bg-slate-50 px-4 py-2.5"><span>Penagihan piutang lama</span><b>Rp 500.000</b></div>
          <div className="flex justify-between rounded-xl bg-slate-50 px-4 py-2.5"><span>Total uang diterima</span><b>Rp 2.500.000</b></div>
          <div className="flex justify-between rounded-xl bg-slate-50 px-4 py-2.5"><span>Setoran diajukan / selisih</span><b>Rp 2.500.000 / Rp 0</b></div>
        </div>
      </Card>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.id}
        mobileTitle={(r) => r.name}
        mobileSubtitle={(r) => `Total diterima ${rupiah(r.total)}`}
        mobileBadge={(r) => <span className={cx('text-xs font-bold', r.dep && r.selisih !== 0 ? 'text-rose-600' : 'text-emerald-600')}>{r.dep ? (r.selisih === 0 ? 'Sesuai' : `Selisih ${rupiah(r.selisih)}`) : r.st}</span>}
        searchFields={(r) => `${r.name} ${r.st}`}
        searchPlaceholder="Cari salesman..."
        onRefresh={() => {}}
        filters={<DatePicker value={date} onChange={setDate} max={todayStr()} align="end" className="w-44" />}
        toolbarExtra={<Button variant="secondary" icon="download" onClick={exportCsv}>Export CSV</Button>}
        emptyTitle="Belum ada salesman"
        emptyDesc="Data rekonsiliasi muncul setelah salesman aktif terdaftar."
      />
    </>
  );
}

// ---------- DAILY CLOSING (SALESMAN) ----------
export function ClosingPage() {
  const { salesmanId } = useAuth();
  const navigate = useNavigate_();
  const toast = useToast();
  const closings = useData<DailyClosing>(KEYS.closings);
  const products = useData<Product>(KEYS.products);
  const today = todayStr();
  const st = salesmanId ? closingStatus(salesmanId, today) : null;
  if (!salesmanId || !st) return null;
  const heldProducts = products.filter((p) => getSalesmanQty(salesmanId, p.id) > 0);
  const canClose = st.stockDone && st.depositSubmitted && st.activityDone;
  const tone = st.status === 'Selesai' ? 'success' : st.status === 'Terdapat Selisih' ? 'danger' : st.status === 'Menunggu Verifikasi' ? 'warning' : 'neutral';
  const submitClose = () => {
    try {
      closeDay(salesmanId, today);
      toast.success('Closing hari ini diajukan', `Status: ${closingStatus(salesmanId, today).status}`);
    } catch (e) {
      toast.error('Closing belum dapat diselesaikan', errorText(e));
    }
  };
  const linkFor: Record<string, string> = { stock: '/inventory/pengembalian', wh: '/inventory/pengembalian', deposit: '/setoran', activity: '/aktivitas', sales: '/penjualan', pay: '/pembayaran' };
  const closedRows = closings.filter((c) => c.salesmanId === salesmanId).sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <PageHeader title="Daily Closing" subtitle={`Penyelesaian hari ini (${fmtDate(today)}): pertanggungjawaban stok, uang, dan aktivitas kerja.`} />
      <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Status closing</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">{st.status}</p>
            </div>
            <Badge tone={tone}>{st.status}</Badge>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-3.5">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Verifikasi Gudang</p>
              <p className={cx('mt-1 text-sm font-bold', st.warehouseStatus === 'Terverifikasi' ? 'text-emerald-600' : 'text-amber-600')}>{st.warehouseStatus}</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3.5">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Verifikasi Finance</p>
              <p className={cx('mt-1 text-sm font-bold', st.financeStatus === 'Disetujui' ? 'text-emerald-600' : st.financeStatus === 'Ditolak' ? 'text-rose-600' : 'text-amber-600')}>{st.financeStatus}</p>
            </div>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-slate-500">
            Closing tidak dapat dinyatakan selesai jika masih ada stok yang belum dipertanggungjawabkan atau setoran yang belum diajukan.
          </p>
        </Card>
        <Card>
          <CardHeader icon="list-check" title="Checklist" />
          <ul className="space-y-2.5">
            {st.checks.map((c) => (
              <li key={c.key} className={cx('flex items-start gap-3 rounded-xl border p-3.5', c.done ? 'border-emerald-100 bg-emerald-50/40' : 'border-slate-200')}>
                <span className={cx('mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full', c.done ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-500')}>
                  <Icon name={c.done ? 'check' : 'minus-small'} className="text-[12px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-800">{c.label}</p>
                  <p className="text-xs text-slate-500">{c.detail}</p>
                </div>
                {!c.done && linkFor[c.key] && (
                  <Button size="sm" variant="ghost" onClick={() => navigate(linkFor[c.key])}>
                    Buka
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader icon="cube" title="Stok yang masih dibawa" subtitle="Wajib dikembalikan sebelum closing" />
          {heldProducts.length === 0 ? (
            <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700">Tidak ada sisa stok. Seluruh stok sudah dikembalikan.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {heldProducts.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">{p.brand} {p.variant}</p>
                    <p className="text-xs text-slate-500">{qtyLabel(getSalesmanQty(salesmanId, p.id), p)}</p>
                  </div>
                  <Button size="sm" variant="outline" icon="undo" onClick={() => navigate('/inventory/pengembalian')}>Kembalikan</Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader icon="badge-check" title="Ajukan closing" subtitle="Hanya tersedia jika stok, setoran, dan aktivitas selesai" />
          <ProgressBar value={st.checks.filter((c) => c.done).length} max={st.checks.length} tone={canClose ? 'success' : 'primary'} height={8} />
          <p className="mt-2 text-xs text-slate-500">{st.checks.filter((c) => c.done).length} dari {st.checks.length} item selesai</p>
          <Button block size="lg" className="mt-5" icon="badge-check" onClick={submitClose} disabled={!canClose}>
            Ajukan Closing Hari Ini
          </Button>
          {!canClose && <p className="mt-3 text-center text-[11px] text-slate-400">Lengkapi stok, setoran, dan aktivitas untuk mengaktifkan tombol ini.</p>}
        </Card>
      </div>

      <Card padding={false} className="mt-5 overflow-hidden">
        <div className="p-5 pb-0">
          <CardHeader icon="time-past" title="Riwayat closing" />
        </div>
        <DataTable
          rows={closedRows}
          columns={[
            { key: 'tgl', header: 'Tanggal', cell: (c) => fmtDate(c.date) },
            { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
            { key: 'waktu', header: 'Waktu Closing', cell: (c) => fmtDateTime(c.closedAt) },
          ]}
          rowKey={(c) => c.id}
          mobileTitle={(c) => fmtDate(c.date)}
          mobileSubtitle={(c) => fmtDateTime(c.closedAt)}
          mobileBadge={(c) => <StatusBadge status={c.status} />}
          searchFields={(c) => `${c.date} ${c.status}`}
          onRefresh={() => {}}
          emptyTitle="Belum ada closing"
          emptyDesc="Riwayat closing harian akan muncul di sini."
        />
      </Card>
    </>
  );
}

function useNavigate_() {
  // helper kecil agar tidak mengimpor ulang hook pada bagian bawah file
  return (path: string) => {
    window.location.hash = '#' + path;
  };
}


