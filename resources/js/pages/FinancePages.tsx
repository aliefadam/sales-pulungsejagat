import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useData, errorText } from '../hooks/useData';
import { KEYS, hydrate } from '../lib/storage';
import { Avatar, Badge, Button, Card, CardHeader, Icon, KV, Modal, PageHeader, ProgressBar, StatCard, StatusBadge, cx, useConfirm, useToast } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';
import { DatePicker, Field, FileField, QtyInput, Segmented, Select, TextArea, TextInput, type FileMeta } from '../components/forms';
import type { Deposit, Payment, Salesman, DailyClosing, FinanceHandover, Proof, Product, SalesmanStock, Sale, Outlet } from '../types';
import { fmtDate, fmtDateLong, fmtDateTime, rupiah, todayStr, downloadCsv } from '../lib/utils';
import { getSettings } from '../services/core';
import { closeDay, closingStatus, expectedCollection, recordFinanceHandover, startDepositReview, submitDeposit, verifyDeposit } from '../services/sales';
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
        title={isSalesman ? 'Riwayat Setoran' : 'Setoran Salesman'}
        subtitle={isSalesman ? 'Finance mencatat uang yang Anda serahkan saat kembali ke kantor.' : 'Setoran harian yang dicatat Finance. Selisih dihitung otomatis.'}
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
                <p className="mt-1 text-xs text-slate-500">Setoran akan muncul setelah Finance mencatat penerimaan uang.</p>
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
        emptyDesc={isSalesman ? 'Setoran yang dicatat Finance akan tampil di sini.' : 'Setoran salesman akan muncul di sini.'}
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
  const [selectedClosing, setSelectedClosing] = useState<DailyClosing | null>(null);
  const today = todayStr();
  const st = salesmanId ? closingStatus(salesmanId, today) : null;
  if (!salesmanId || !st) return null;
  const alreadyClosed = closings.some((c) => c.salesmanId === salesmanId && c.date === today);
  const visibleChecks = st.checks.filter((c) => c.key !== 'stock' && c.key !== 'wh');
  const checklistComplete = st.stockDone && st.depositSubmitted && st.activityDone && st.warehouseDone;
  const canClose = checklistComplete && !alreadyClosed;
  const submitClose = async () => {
    try {
      await closeDay(salesmanId, today);
      toast.success('Closing hari ini berhasil', `Status: ${closingStatus(salesmanId, today).status}`);
    } catch (e) {
      toast.error('Closing belum dapat diselesaikan', errorText(e));
    }
  };
  const linkFor: Record<string, string> = { activity: '/aktivitas', sales: '/penjualan', pay: '/pembayaran' };
  const closedRows = closings.filter((c) => c.salesmanId === salesmanId).sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <PageHeader title="Daily Closing" subtitle={`Penyelesaian hari ini (${fmtDate(today)}): pertanggungjawaban stok, uang, dan aktivitas kerja.`} />
      <div>
        <Card>
          <CardHeader icon="list-check" title="Checklist" />
          <ul className="space-y-2.5">
            {visibleChecks.map((c) => (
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

      <div className="mt-5">
        <Card>
          <CardHeader icon="badge-check" title="Closing" subtitle="Tersedia setelah serah terima dicatat Finance dan aktivitas selesai" />
          <ProgressBar value={visibleChecks.filter((c) => c.done).length} max={visibleChecks.length} tone={checklistComplete ? 'success' : 'primary'} height={8} />
          <p className="mt-2 text-xs text-slate-500">{visibleChecks.filter((c) => c.done).length} dari {visibleChecks.length} item selesai</p>
          <Button block size="lg" className="mt-5" icon="badge-check" onClick={submitClose} disabled={!canClose}>
            {alreadyClosed ? 'Anda sudah melakukan closing hari ini' : 'Closing'}
          </Button>
          {!canClose && !alreadyClosed && <p className="mt-3 text-center text-[11px] text-slate-400">{!st.stockDone || !st.warehouseDone ? 'Masih ada serah terima barang yang perlu dibereskan bersama Finance sebelum closing.' : 'Tunggu Finance mencatat setoran dan sisa barang, lalu selesaikan aktivitas kerja.'}</p>}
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
            { key: 'aksi', header: 'Aksi', cell: (c) => <Button size="sm" variant="outline" icon="eye" onClick={(event) => { event.stopPropagation(); setSelectedClosing(c); }}>Lihat detail</Button> },
          ]}
          rowKey={(c) => c.id}
          onRowClick={setSelectedClosing}
          mobileTitle={(c) => fmtDate(c.date)}
          mobileSubtitle={(c) => fmtDateTime(c.closedAt)}
          mobileBadge={(c) => <StatusBadge status={c.status} />}
          searchFields={(c) => `${c.date} ${c.status}`}
          onRefresh={() => {}}
          emptyTitle="Belum ada closing"
          emptyDesc="Riwayat closing harian akan muncul di sini."
        />
      </Card>
      {selectedClosing && <ClosingSalesDetail closing={selectedClosing} onClose={() => setSelectedClosing(null)} />}
    </>
  );
}

function ClosingSalesDetail({ closing, onClose }: { closing: DailyClosing; onClose: () => void }) {
  const sales = useData<Sale>(KEYS.sales).filter((s) => s.salesmanId === closing.salesmanId && s.date === closing.date && s.status !== 'Dibatalkan');
  const payments = useData<Payment>(KEYS.payments).filter((p) => p.salesmanId === closing.salesmanId && p.date === closing.date);
  const deposits = useData<Deposit>(KEYS.deposits);
  const handovers = useData<FinanceHandover>(KEYS.financeHandovers);
  const outlets = useData<Outlet>(KEYS.outlets);
  const omzet = sales.reduce((sum, sale) => sum + sale.total, 0);
  const paidNew = payments.filter((payment) => payment.kind === 'PENJUALAN').reduce((sum, payment) => sum + payment.amount, 0);
  const collectedOld = payments.filter((payment) => payment.kind === 'PENAGIHAN').reduce((sum, payment) => sum + payment.amount, 0);
  const handover = handovers.find((item) => item.salesmanId === closing.salesmanId && item.date === closing.date);
  const deposit = deposits.find((item) => item.id === handover?.depositId);
  const outletName = (id: string) => outlets.find((outlet) => outlet.id === id)?.name ?? id;

  return (
    <Modal open onClose={onClose} title={`Rangkuman Penjualan ${fmtDate(closing.date)}`} subtitle={`Closing pada ${fmtDateTime(closing.closedAt)}`} size="lg" footer={<Button variant="secondary" onClick={onClose}>Tutup</Button>}>
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-navy-50 p-4 shadow-sm shadow-slate-900/10"><p className="text-[11px] font-bold uppercase text-navy-700">Total penjualan baru</p><p className="mt-1 text-lg font-extrabold text-slate-900">{rupiah(omzet)}</p><p className="text-xs text-slate-500">{sales.length} transaksi</p></div>
          <div className="rounded-xl bg-emerald-50 p-4 shadow-sm shadow-slate-900/10"><p className="text-[11px] font-bold uppercase text-emerald-700">Dibayar dari penjualan baru</p><p className="mt-1 text-lg font-extrabold text-slate-900">{rupiah(paidNew)}</p></div>
          <div className="rounded-xl bg-slate-50 p-4 shadow-sm shadow-slate-900/10"><p className="text-[11px] font-bold uppercase text-slate-600">Penagihan piutang lama</p><p className="mt-1 text-lg font-extrabold text-slate-900">{rupiah(collectedOld)}</p></div>
          <div className="rounded-xl bg-amber-50 p-4 shadow-sm shadow-slate-900/10"><p className="text-[11px] font-bold uppercase text-amber-700">Belum dibayar dari penjualan baru</p><p className="mt-1 text-lg font-extrabold text-slate-900">{rupiah(Math.max(0, omzet - paidNew))}</p></div>
        </div>
        <div className="grid gap-x-6 gap-y-5 rounded-xl border border-slate-200 p-4 text-sm sm:grid-cols-2">
          <div className="space-y-1.5"><p className="text-xs text-slate-500">Uang diterima Finance</p><p className="font-bold">{deposit ? rupiah(deposit.amount) : '-'}</p></div>
          <div className="space-y-1.5"><p className="text-xs text-slate-500">Barang dikembalikan</p><p className="font-bold">{handover ? `${handover.returnedPack} pack` : '-'}</p></div>
          <div className="space-y-1.5"><p className="text-xs text-slate-500">Status closing</p><StatusBadge status={closing.status} /></div>
          <div className="space-y-1.5"><p className="text-xs text-slate-500">Dicatat Finance</p><p className="font-semibold">{handover?.recordedByName ?? '-'}</p></div>
        </div>
        <div>
          <p className="mb-2 text-sm font-bold text-slate-800">Transaksi penjualan {fmtDateLong(closing.date)}</p>
          {sales.length === 0 ? <p className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-sm text-slate-500">Tidak ada penjualan pada tanggal ini.</p> : (
            <div className="thin-scroll max-h-80 overflow-x-auto overflow-y-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-[11px] font-bold uppercase text-slate-500"><tr><th className="px-4 py-3">No. Transaksi</th><th className="px-4 py-3">Outlet</th><th className="px-4 py-3 text-right">Barang</th><th className="px-4 py-3 text-right">Total</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{sales.map((sale) => <tr key={sale.id}><td className="px-4 py-3 font-mono text-xs">{sale.no}</td><td className="px-4 py-3">{outletName(sale.outletId)}</td><td className="px-4 py-3 text-right">{sale.items.reduce((sum, item) => sum + item.qtyPack, 0)} pack</td><td className="px-4 py-3 text-right font-semibold">{rupiah(sale.total)}</td></tr>)}</tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

function useNavigate_() {
  return useNavigate();
}

// ---------- SERAH TERIMA AKHIR HARI (FINANCE) ----------
export function FinanceClosingPage() {
  const salesmen = useData<Salesman>(KEYS.salesmen).filter((s) => s.active);
  const products = useData<Product>(KEYS.products);
  const stock = useData<SalesmanStock>(KEYS.salesmanStock);
  const handovers = useData<FinanceHandover>(KEYS.financeHandovers);
  const toast = useToast();
  const [salesmanId, setSalesmanId] = useState('');
  const [date, setDate] = useState(todayStr());
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<'Tunai' | 'Transfer'>('Tunai');
  const [note, setNote] = useState('');
  const [returned, setReturned] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(true);
  const [syncError, setSyncError] = useState(false);
  const [amountEdited, setAmountEdited] = useState(false);
  const nameOf = (id: string) => salesmen.find((s) => s.id === id)?.name ?? id;
  const held = useMemo(() => stock.filter((s) => s.salesmanId === salesmanId && s.qtyPack > 0), [stock, salesmanId]);
  const expected = salesmanId ? expectedCollection(salesmanId, date).total : 0;
  const existing = handovers.some((h) => h.salesmanId === salesmanId && h.date === date);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await hydrate();
      setSyncError(false);
    } catch (error) {
      setSyncError(true);
      toast.error('Gagal memuat data terbaru', errorText(error));
    } finally {
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    void refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);

  useEffect(() => {
    if (!amountEdited) setAmount(expected);
  }, [expected, amountEdited]);

  useEffect(() => {
    const available = new Map(held.map((item) => [item.productId, item.qtyPack]));
    setReturned((current) => {
      let changed = false;
      const next: Record<string, number> = {};
      for (const [productId, quantity] of Object.entries(current)) {
        const limit = available.get(productId);
        if (limit === undefined) { changed = true; continue; }
        next[productId] = Math.min(quantity, limit);
        if (next[productId] !== quantity) changed = true;
      }
      return changed ? next : current;
    });
  }, [held]);

  const submit = async () => {
    if (refreshing || syncError) return toast.error('Muat data terbaru terlebih dahulu');
    if (!salesmanId) return toast.error('Pilih salesman terlebih dahulu');
    if (existing) return toast.error('Serah terima hari ini sudah dicatat');
    if (!Number.isInteger(amount) || amount < 0) return toast.error('Nominal setoran harus bilangan bulat positif');
    const items = held.filter((s) => (returned[s.productId] ?? 0) > 0).map((s) => ({ productId: s.productId, qtyPack: returned[s.productId] }));
    setSaving(true);
    try {
      const record = await recordFinanceHandover({ salesmanId, date, amount, method, note, items });
      toast.success('Serah terima sore tercatat', `${nameOf(salesmanId)}: ${rupiah(record.amount)}, ${record.returnedPack} pack kembali.`);
      setSalesmanId('');
      setAmount(0);
      setAmountEdited(false);
      setReturned({});
      setNote('');
    } catch (error) {
      toast.error('Gagal mencatat serah terima', errorText(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="Daily Closing Sales" subtitle="Catat uang setoran dan barang sisa yang benar-benar diterima dari salesman. Setelah dicatat, sales dapat menyelesaikan closing." actions={<Button variant="secondary" icon="refresh" loading={refreshing} onClick={() => void refresh()}>Refresh Data</Button>} />
      <div className="grid gap-5 xl:grid-cols-[1.1fr_1fr]">
        <Card>
          <CardHeader icon="badge-check" title="Pencatatan serah terima sore" subtitle="Satu catatan per salesman per tanggal" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Salesman" required>
              <Select value={salesmanId} onChange={(value) => { setSalesmanId(value); setReturned({}); setAmountEdited(false); setAmount(value ? expectedCollection(value, date).total : 0); }} searchable placeholder="Pilih salesman" options={salesmen.map((s) => ({ value: s.id, label: s.name, sub: s.username }))} />
            </Field>
            <Field label="Tanggal kerja" required>
              <DatePicker value={date} onChange={(value) => { setDate(value); setAmountEdited(false); setAmount(salesmanId ? expectedCollection(salesmanId, value).total : 0); }} max={todayStr()} />
            </Field>
            <Field label="Uang diterima Finance (Rp)" required hint={`Tercatat dari pembayaran: ${rupiah(expected)}`}>
              <TextInput type="number" min={0} value={amount} onChange={(event) => { setAmountEdited(true); setAmount(Number(event.target.value)); }} />
            </Field>
            <Field label="Metode setoran" required>
              <Select value={method} onChange={(value) => setMethod(value as 'Tunai' | 'Transfer')} options={[{ value: 'Tunai', label: 'Tunai' }, { value: 'Transfer', label: 'Transfer' }]} />
            </Field>
          </div>
          {salesmanId && (
            <div className="mt-5">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Sisa barang yang diterima</p>
              {held.length === 0 ? <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Tidak ada stok tersisa. Pengembalian barang dapat dicatat nol.</p> : (
                <div className="space-y-2">
                  <Button size="sm" variant="outline" onClick={() => setReturned(Object.fromEntries(held.map((s) => [s.productId, s.qtyPack])))}>Isi seluruh sisa stok</Button>
                  {held.map((item) => {
                    const product = products.find((p) => p.id === item.productId);
                    return <div key={item.productId} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                      <div><p className="text-sm font-semibold">{product ? `${product.brand} ${product.variant}` : item.productId}</p><p className="text-xs text-slate-500">Dibawa: {item.qtyPack} pack</p></div>
                      <div className="w-32"><QtyInput value={returned[item.productId] ?? 0} onChange={(value) => setReturned((current) => ({ ...current, [item.productId]: Math.min(value, item.qtyPack) }))} min={0} max={item.qtyPack} /></div>
                    </div>;
                  })}
                </div>
              )}
            </div>
          )}
          <Field label="Catatan Finance" className="mt-4"><TextArea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Opsional: keterangan selisih uang atau kondisi barang" /></Field>
          {existing && <p className="mt-3 text-xs font-semibold text-amber-700">Serah terima salesman untuk tanggal ini sudah tercatat.</p>}
          {syncError && <p className="mt-4 text-xs text-rose-600">Data terbaru belum termuat. Tekan Refresh Data sebelum mencatat serah terima.</p>}
          <Button className="mt-5" icon="check" loading={saving} disabled={!salesmanId || !date || existing || refreshing || syncError} onClick={submit}>Simpan Serah Terima</Button>
        </Card>
        <Card>
          <CardHeader icon="list-check" title="Ringkasan pencatatan" />
          <div className="space-y-3 text-sm">
            <div className="flex justify-between rounded-xl bg-slate-50 p-3"><span>Seharusnya disetor</span><b>{rupiah(expected)}</b></div>
            <div className="flex justify-between rounded-xl bg-slate-50 p-3"><span>Diterima Finance</span><b>{rupiah(amount)}</b></div>
            <div className="flex justify-between rounded-xl bg-slate-50 p-3"><span>Selisih</span><b>{rupiah(expected - amount)}</b></div>
            <div className="flex justify-between rounded-xl bg-slate-50 p-3"><span>Barang kembali</span><b>{Object.values(returned).reduce((sum, quantity) => sum + quantity, 0)} pack</b></div>
          </div>
          <p className="mt-4 text-xs text-slate-500">Jika masih ada barang yang dibawa, sales tetap tidak dapat closing sampai seluruh stok dipertanggungjawabkan.</p>
        </Card>
      </div>
      <div className="mt-5">
        <DataTable rows={handovers.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))} columns={[
          { key: 'tanggal', header: 'Tanggal', cell: (h) => fmtDate(h.date) },
          { key: 'salesman', header: 'Salesman', cell: (h) => nameOf(h.salesmanId) },
          { key: 'setoran', header: 'Uang Diterima', cell: (h) => rupiah(h.amount) },
          { key: 'barang', header: 'Barang Kembali', cell: (h) => `${h.returnedPack} pack` },
          { key: 'petugas', header: 'Dicatat Oleh', cell: (h) => h.recordedByName },
        ]} rowKey={(h) => h.id} mobileTitle={(h) => nameOf(h.salesmanId)} mobileSubtitle={(h) => fmtDate(h.date)} searchFields={(h) => `${nameOf(h.salesmanId)} ${h.date} ${h.recordedByName}`} emptyTitle="Belum ada serah terima" emptyDesc="Catatan sore hari akan tampil di sini." />
      </div>
    </>
  );
}


