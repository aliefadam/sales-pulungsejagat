import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useData, errorText } from '../hooks/useData';
import { useMonitoringRefresh } from '../hooks/useMonitoringRefresh';
import { KEYS } from '../lib/storage';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Icon, KV, Modal, PageHeader, ProgressBar, StatCard, StatusBadge, Tabs, cx, useConfirm, useToast } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';
import { DatePicker, Field, Segmented, Select, TextArea, TextInput } from '../components/forms';
import { BarChart, HorizontalBars, LeafletMap, MAP_COLORS, salesmanMapColor, type MapMarker } from '../components/charts';
import { SalesMapLegend } from '../components/SalesMapLegend';
import { outletMapMarkers } from '../lib/salesMap';
import { VisitPhotoField } from '../components/VisitPhotoField';
import { VisitPhotoThumbnails } from '../components/VisitPhotoThumbnails';
import { BrowserLocationControl, needsBrowserLocationControl } from '../components/BrowserLocationControl';
import type { Outlet, Sale, Salesman, Visit, VisitResult, WorkSession, TrackPoint, Target } from '../types';
import { addDays, angka, fmtDate, fmtDateTime, fmtDuration, fmtTime, pct, todayStr, relative, WEEKDAYS, parseDate } from '../lib/utils';
import { getSalesmanIdFor, getSettings } from '../services/core';
import { GeoAccessError, getActiveSession, lastPoint, recordVisit, saveTarget, salesSlopOn, startActivity, stopActivity, targetFor, slopOfSales } from '../services/field';
import { productById } from '../services/inventory';
import { PenjualanBaruPage } from './SalesPages';
import { uploadVisitPhoto } from '../services/visitPhoto';

const RESULTS: VisitResult[] = ['Berhasil Menjual', 'Toko Tutup', 'Pemilik Tidak Ada', 'Tidak Ingin Membeli', 'Stok Masih Tersedia', 'Alasan Lainnya'];

// ---------- AKTIVITAS KERJA (SALESMAN) ----------
export function AktivitasPage() {
  const { salesmanId } = useAuth();
  const sessions = useData<WorkSession>(KEYS.workSessions);
  const points = useData<TrackPoint>(KEYS.gpsTracking);
  const visits = useData<Visit>(KEYS.visits);
  const outlets = useData<Outlet>(KEYS.outlets);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const sales = useData<Sale>(KEYS.sales);
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState<'aktivitas' | 'riwayat'>('aktivitas');
  const [starting, setStarting] = useState(false);
  const [locationProgress, setLocationProgress] = useState<number | null>(null);
  const [locationError, setLocationError] = useState<{ message: string; diagnostic: string; permission?: PermissionState | null } | null>(null);
  const startController = useRef<AbortController | null>(null);
  const useBrowserStart = needsBrowserLocationControl();
  const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
  const isIOS = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
  const isChromeIOS = isIOS && /CriOS/i.test(navigator.userAgent);
  const [now, setNow] = useState(Date.now());
  const active = salesmanId ? getActiveSession(salesmanId) : null;
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => () => startController.current?.abort(), []);
  const today = todayStr();
  const myVisitsToday = visits.filter((v) => v.salesmanId === salesmanId && v.date === today);
  const myOutlets = outlets.filter((o) => o.salesmanId === salesmanId && o.status === 'Aktif');
  const visitedIds = new Set(myVisitsToday.map((v) => v.outletId));
  const mySales = sales.filter((s) => s.salesmanId === salesmanId && s.date === today && s.status !== 'Dibatalkan');
  const slop = salesmanId ? slopOfSales(mySales).slop : 0;
  const trail = active ? points.filter((p) => p.sessionId === active.id).sort((a, b) => a.ts.localeCompare(b.ts)) : [];
  const last = active ? lastPoint(active.id) : undefined;
  const mapMarkers = useMemo<MapMarker[]>(() => [
    ...outletMapMarkers(outlets.filter((outlet) => outlet.salesmanId === salesmanId), salesmen),
    ...(last ? [{ id: 'me', lat: last.lat, lng: last.lng, label: 'Posisi terakhir', sub: `${last.source} - ${fmtTime(last.ts)}`, color: 'emerald' as const }] : []),
  ], [outlets, salesmen, salesmanId, last]);
  const pulseIds = useMemo(() => last ? ['me'] : [], [last?.id]);
  const mySessions = sessions.filter((s) => s.salesmanId === salesmanId).sort((a, b) => b.startAt.localeCompare(a.startAt));
  const durasi = active ? Math.round((now - new Date(active.startAt).getTime()) / 60000) : 0;

  const start = async () => {
    if (starting) return;
    const controller = new AbortController();
    startController.current = controller;
    setStarting(true);
    setLocationProgress(0);
    setLocationError(null);
    try {
      await startActivity(undefined, { signal: controller.signal, onProgress: setLocationProgress });
      toast.success('Aktivitas dimulai', 'Tracking menggunakan lokasi asli perangkat.');
    } catch (e) {
      if (controller.signal.aborted) return;
      const message = errorText(e);
      setLocationError({ message, diagnostic: e instanceof GeoAccessError ? e.diagnostic : '', permission: e instanceof GeoAccessError ? e.permission : null });
      toast.error('Gagal memulai aktivitas', message);
    } finally {
      if (startController.current === controller) startController.current = null;
      setLocationProgress(null);
      setStarting(false);
    }
  };

  const startFromBrowserControl = async (position: GeolocationPosition) => {
    if (starting) return;
    setStarting(true);
    setLocationError(null);
    try {
      await startActivity(position);
      toast.success('Aktivitas dimulai', 'Lokasi diperoleh langsung dari kontrol browser.');
    } catch (e) {
      const message = errorText(e);
      setLocationError({ message, diagnostic: e instanceof GeoAccessError ? e.diagnostic : '', permission: e instanceof GeoAccessError ? e.permission : null });
      toast.error('Gagal memulai aktivitas', message);
    } finally {
      setStarting(false);
    }
  };

  const onBrowserControlError = (error: GeolocationPositionError) => {
    setLocationError({
      message: 'Tombol lokasi browser belum mendapat koordinat. Periksa izin lokasi browser pada perangkat lalu coba lagi.',
      diagnostic: `Kontrol browser: kode ${error.code}; pesan: ${error.message || '-'}`,
    });
  };

  const stop = async () => {
    if (!active) return;
    const ok = await confirm({
      title: 'Selesaikan aktivitas?',
      message: 'Tracking GPS akan dihentikan, waktu selesai dan durasi kerja akan dicatat.',
      confirmText: 'Selesaikan',
      tone: 'primary',
      icon: 'check-circle',
    });
    if (!ok) return;
    try {
      await stopActivity(active.id);
      toast.success('Aktivitas diselesaikan', `Durasi ${fmtDuration(durasi)}. Tracking dihentikan.`);
    } catch (e) {
      toast.error('Gagal menyelesaikan', errorText(e));
    }
  };

  return (
    <>
      <PageHeader title="Aktivitas Kerja" subtitle="Mulai aktivitas saat tiba di lapangan. Lokasi hanya dikumpulkan selama aktivitas berjalan." />
      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'aktivitas', label: 'Aktivitas', icon: 'route' },
          { key: 'riwayat', label: 'Riwayat Aktivitas', count: mySessions.length, icon: 'time-past' },
        ]}
      />

      {tab === 'aktivitas' && (
        <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
          {active ? (
            <Card className="relative overflow-hidden border-emerald-200">
              <div className="flex items-center gap-3">
                <span className="relative flex h-3 w-3">
                  <span className="absolute inset-0 animate-ping-slow rounded-full bg-emerald-400" />
                  <span className="relative h-3 w-3 rounded-full bg-emerald-500" />
                </span>
                <p className="text-sm font-bold text-emerald-700">{active.source === 'GPS' ? 'GPS tracking aktif' : 'Aktivitas simulasi lama'}</p>
                <Badge tone={active.source === 'GPS' ? 'success' : 'warning'}>{active.source === 'GPS' ? 'Lokasi perangkat' : 'Bukan lokasi asli'}</Badge>
              </div>
              <p className="mt-4 text-4xl font-extrabold tracking-tight text-slate-900">{fmtDuration(durasi)}</p>
              <p className="text-xs text-slate-500">Durasi kerja sejak {fmtTime(active.startAt)}</p>
              <dl className="mt-5 grid grid-cols-2 gap-4">
                <KV label="Waktu mulai">{fmtDateTime(active.startAt)}</KV>
                <KV label="Pembaruan lokasi terakhir">{relative(last?.ts ?? active.lastAt)}</KV>
                <KV label="Posisi terakhir">{last ? `${last.lat.toFixed(5)}, ${last.lng.toFixed(5)}` : '-'}</KV>
                <KV label="Interval tracking">{getSettings().gpsIntervalSec} detik</KV>
              </dl>
              <Button block size="lg" variant="danger" icon="check" className="mt-6" onClick={stop}>
                Selesaikan Aktivitas
              </Button>
              <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
                Browser hanya dapat melacak selama halaman aplikasi terbuka. Pelacakan tidak berjalan saat aplikasi ditutup atau berpindah ke background pada prototype ini.
              </p>
            </Card>
          ) : (
            <Card className="flex flex-col items-center justify-center py-10 text-center">
              <span className="grid h-16 w-16 place-items-center rounded-2xl bg-navy-50 text-navy-700">
                <Icon name="route" className="text-2xl" />
              </span>
              <p className="mt-5 text-lg font-extrabold text-slate-900">Belum ada aktivitas berjalan</p>
              <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-500">
                Izinkan lokasi perangkat untuk memulai aktivitas dan mengaktifkan tracking selama aktivitas berlangsung.
              </p>
              {useBrowserStart ? (
                <div className="mt-6 flex w-full flex-col items-center rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
                  <p className="text-sm font-bold text-slate-900">Mulai Aktivitas</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">Tekan tombol lokasi di bawah. Aktivitas dimulai otomatis setelah koordinat diterima.</p>
                  <BrowserLocationControl className="mt-3 inline-block rounded-xl bg-navy-900 px-5 py-3 text-sm font-semibold text-white" label="Izinkan lokasi dan mulai aktivitas" onPosition={startFromBrowserControl} onError={onBrowserControlError} />
                </div>
              ) : (
                <Button size="lg" icon="route" className="mt-6 min-w-[220px]" loading={starting} onClick={start}>
                  Mulai Aktivitas
                </Button>
              )}
              {starting && (
                <div className="mt-3 flex flex-col items-center gap-2" role="status">
                  <p className="text-xs text-slate-600">Menunggu posisi asli perangkat hingga 40 detik{locationProgress ? ` · percobaan ${locationProgress}` : ''}…</p>
                  <Button variant="secondary" size="sm" onClick={() => startController.current?.abort()}>Batalkan pencarian</Button>
                </div>
              )}
              {locationError && (
                <div className="mt-4 w-full rounded-xl border border-rose-200 bg-rose-50 p-4 text-left text-xs leading-relaxed text-rose-800" role="alert">
                  <p className="font-semibold">Lokasi belum bisa diakses</p>
                  <p className="mt-1">{locationError.message}</p>
                  {locationError.diagnostic && <p className="mt-2 break-words rounded-lg bg-white/70 p-2 font-mono text-[11px] text-slate-700">{locationError.diagnostic}</p>}
                  {isAndroid && locationError.permission && locationError.permission !== 'granted' && (
                    <div className="mt-3 rounded-lg bg-white/80 p-3 text-slate-700">
                      <p className="font-semibold">Periksa dua izin di HP Android:</p>
                      <ol className="mt-1 list-decimal space-y-1 pl-5">
                        <li>Setelan HP → Aplikasi → Chrome → Izin → Lokasi: pilih Izinkan saat aplikasi digunakan dan aktifkan Lokasi akurat.</li>
                        <li>Di Chrome, buka halaman ini lalu ketuk ikon di kiri alamat → Izin → Lokasi: pilih Izinkan saat mengunjungi situs.</li>
                      </ol>
                      <p className="mt-2">Muat ulang halaman setelah mengubah izin.</p>
                    </div>
                  )}
                  {isIOS && (
                    <div className="mt-3 rounded-lg bg-white/80 p-3 text-slate-700">
                      <p className="font-semibold">Periksa izin lokasi di iPhone:</p>
                      <ol className="mt-1 list-decimal space-y-1 pl-5">
                        <li>Pengaturan → Privasi & Keamanan → Layanan Lokasi: aktifkan lokasi, lalu izinkan {isChromeIOS ? 'Chrome' : 'Safari Websites'} saat aplikasi digunakan dan aktifkan Lokasi Presisi.</li>
                        <li>{isChromeIOS ? 'Di Pengaturan → Aplikasi → Chrome → Lokasi, pastikan akses lokasi diizinkan.' : 'Di Safari, buka menu halaman → Pengaturan Situs Web → Lokasi dan pilih Izinkan untuk situs ini.'}</li>
                      </ol>
                      <p className="mt-2">Setelah mengubah izin, muat ulang halaman lalu tekan Mulai Aktivitas.</p>
                    </div>
                  )}
                </div>
              )}
              <p className="mt-4 text-[11px] text-slate-400">Lokasi perangkat wajib diizinkan. Gunakan HTTPS atau localhost; aktivitas tidak dimulai jika posisi belum tersedia.</p>
            </Card>
          )}

          <div className="space-y-5">
            <Card>
              <CardHeader icon="shop" title="Ringkasan hari ini" />
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-50 p-3.5"><p className="text-[11px] font-semibold uppercase text-slate-500">Outlet dikunjungi</p><p className="mt-1 text-lg font-extrabold">{visitedIds.size} / {myOutlets.length}</p></div>
                <div className="rounded-xl bg-slate-50 p-3.5"><p className="text-[11px] font-semibold uppercase text-slate-500">Transaksi</p><p className="mt-1 text-lg font-extrabold">{mySales.length}</p></div>
                <div className="col-span-2 rounded-xl bg-slate-50 p-3.5"><p className="text-[11px] font-semibold uppercase text-slate-500">Realisasi</p><p className="mt-1 text-lg font-extrabold">{angka(slop, 1)} slop</p></div>
              </div>
            </Card>
            <Card padding={false} className="overflow-hidden">
              <div className="p-5 pb-3"><CardHeader icon="location-pin" title="Jejak perjalanan" subtitle="Lingkaran menunjukkan posisi Anda; segitiga menunjukkan outlet Anda." /></div>
              <LeafletMap
                markers={mapMarkers}
                trails={trail.length > 1 ? [{ id: 't', points: trail.map((p) => [p.lat, p.lng] as [number, number]) }] : []}
                center={last ? [last.lat, last.lng] : [-6.5, 107.2]}
                zoom={last ? 14 : 10}
                height={260}
                fitKey={`${active?.id ?? 'idle'}:${last ? 'gps' : 'none'}`}
                pulseIds={pulseIds}
              />
            </Card>
          </div>
        </div>
      )}

      {tab === 'riwayat' && (
        <DataTable
          rows={mySessions}
          columns={[
            { key: 'tgl', header: 'Tanggal', cell: (s) => fmtDate(s.date) },
            { key: 'mulai', header: 'Mulai', cell: (s) => fmtTime(s.startAt) },
            { key: 'selesai', header: 'Selesai', cell: (s) => (s.endAt ? fmtTime(s.endAt) : <Badge tone="success">Berjalan</Badge>) },
            { key: 'durasi', header: 'Durasi', cell: (s) => (s.status === 'Selesai' ? fmtDuration(s.durationMin) : fmtDuration(Math.round((now - new Date(s.startAt).getTime()) / 60000))) },
            { key: 'sumber', header: 'Sumber Lokasi', cell: (s) => <Badge tone={s.source === 'GPS' ? 'success' : 'warning'}>{s.source}</Badge> },
            { key: 'status', header: 'Status', cell: (s) => <StatusBadge status={s.status} /> },
          ]}
          rowKey={(s) => s.id}
          mobileTitle={(s) => fmtDate(s.date)}
          mobileSubtitle={(s) => `${fmtTime(s.startAt)} - ${s.endAt ? fmtTime(s.endAt) : 'berjalan'}`}
          mobileBadge={(s) => <StatusBadge status={s.status} />}
          searchFields={(s) => `${s.date} ${s.source} ${s.status}`}
          searchPlaceholder="Cari tanggal atau sumber lokasi..."
          onRefresh={() => {}}
          emptyTitle="Belum ada riwayat aktivitas"
          emptyDesc="Riwayat kerja akan tercatat setelah Anda memulai aktivitas."
        />
      )}
    </>
  );
}

// ---------- KUNJUNGAN OUTLET ----------
export function KunjunganPage() {
  const { user, salesmanId } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const visits = useData<Visit>(KEYS.visits);
  const outlets = useData<Outlet>(KEYS.outlets);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const isSalesman = user?.role === 'salesman';
  const [sm, setSm] = useState('all');
  const [result, setResult] = useState('all');
  const today = todayStr();
  const sName = (id: string) => salesmen.find((s) => s.id === id)?.name ?? '-';
  const oName = (id: string) => outlets.find((o) => o.id === id)?.name ?? '-';
  const base = visits.filter((v) => !isSalesman || v.salesmanId === salesmanId);
  const rows = base.filter((v) => (sm === 'all' || v.salesmanId === sm) && (result === 'all' || v.result === result)).sort((a, b) => b.ts.localeCompare(a.ts));
  const myOutlets = outlets.filter((o) => o.status === 'Aktif' && (!isSalesman || o.salesmanId === salesmanId));
  const visitedToday = new Set(base.filter((v) => v.date === today).map((v) => v.outletId));
  const notVisited = myOutlets.filter((o) => !visitedToday.has(o.id));

  useEffect(() => {
    const outletId = params.get('outlet');
    if (isSalesman && outletId) navigate(`/kunjungan/baru?outlet=${encodeURIComponent(outletId)}`, { replace: true });
  }, [isSalesman, navigate, params]);

  const columns: Column<Visit>[] = [
    { key: 'ts', header: 'Tanggal & Jam', cell: (v) => <span className="whitespace-nowrap text-xs">{fmtDateTime(v.ts)}</span> },
    { key: 'outlet', header: 'Outlet', cell: (v) => <span className="block max-w-[200px] truncate text-sm font-semibold">{oName(v.outletId)}</span> },
    ...(!isSalesman ? [{ key: 'sm', header: 'Salesman', cell: (v: Visit) => <span className="text-xs">{sName(v.salesmanId)}</span> } as Column<Visit>] : []),
    { key: 'hasil', header: 'Hasil', cell: (v: Visit) => <StatusBadge status={v.result} /> },
    { key: 'catatan', header: 'Catatan', hideMobile: true, cell: (v: Visit) => <span className="block max-w-[260px] truncate text-xs text-slate-500">{v.note || '-'}</span> },
    { key: 'foto', header: 'Foto', cell: (v: Visit) => <VisitPhotoThumbnails visit={v} /> },
    { key: 'trx', header: 'Transaksi', cell: (v: Visit) => (v.saleId ? <Badge tone="success">Ada transaksi</Badge> : <span className="text-xs text-slate-400">Tidak ada</span>) },
  ];

  return (
    <>
      <PageHeader
        title={isSalesman ? 'Kunjungan Outlet' : 'Monitoring Kunjungan'}
        subtitle={isSalesman ? 'Kunjungan tidak wajib menghasilkan transaksi. Jika tidak ada penjualan, wajib mencatat alasan.' : 'Riwayat kunjungan seluruh salesman beserta hasil dan catatan.'}
        actions={isSalesman ? <Button icon="plus" onClick={() => navigate('/kunjungan/baru')}>Catat Kunjungan</Button> : undefined}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Outlet Ditugaskan" value={`${myOutlets.length}`} icon="shop" tone="primary" />
        <StatCard label="Sudah Dikunjungi Hari Ini" value={`${visitedToday.size}`} icon="check-circle" tone="success" />
        <StatCard label="Belum Dikunjungi" value={`${notVisited.length}`} icon="marker" tone={notVisited.length ? 'warning' : 'success'} />
        <StatCard label="Berhasil Menjual" value={`${base.filter((v) => v.result === 'Berhasil Menjual').length}`} icon="receipt" tone="info" hint="Seluruh periode" />
      </div>

      {isSalesman && notVisited.length > 0 && (
        <Card className="mb-5">
          <CardHeader icon="marker" title="Outlet belum dikunjungi hari ini" subtitle="Tidak ada target jumlah kunjungan harian, daftar ini hanya untuk membantu perencanaan" />
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {notVisited.slice(0, 6).map((o) => (
              <button key={o.id} onClick={() => navigate(`/kunjungan/baru?outlet=${encodeURIComponent(o.id)}`)} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-left transition hover:-translate-y-0.5 hover:border-navy-300 hover:shadow-sm">
                <Avatar name={o.name} size="sm" tone="slate" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-800">{o.name}</span>
                  <span className="block truncate text-[11px] text-slate-500">{o.address}</span>
                </span>
                <Icon name="angle-small-right" className="text-slate-400" />
              </button>
            ))}
          </div>
        </Card>
      )}

      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(v) => v.id}
        mobileTitle={(v) => oName(v.outletId)}
        mobileSubtitle={(v) => fmtDateTime(v.ts)}
        mobileBadge={(v) => <StatusBadge status={v.result} />}
        searchFields={(v) => `${oName(v.outletId)} ${sName(v.salesmanId)} ${v.result} ${v.note}`}
        searchPlaceholder="Cari outlet, salesman, atau catatan..."
        onRefresh={() => {}}
        filters={
          <>
            <Select value={result} onChange={setResult} options={[{ value: 'all', label: 'Semua hasil' }, ...RESULTS.map((r) => ({ value: r, label: r }))]} className="w-52" />
            {!isSalesman && <Select value={sm} onChange={setSm} options={[{ value: 'all', label: 'Semua salesman' }, ...salesmen.map((s) => ({ value: s.id, label: s.name }))]} className="w-44" />}
          </>
        }
        emptyTitle="Belum ada kunjungan"
        emptyDesc="Catat kunjungan ke outlet yang ditugaskan kepada Anda."
        emptyAction={isSalesman ? <Button icon="plus" onClick={() => navigate('/kunjungan/baru')}>Catat Kunjungan</Button> : undefined}
      />
    </>
  );
}

export function KunjunganBaruPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { salesmanId } = useAuth();
  const toast = useToast();
  const allOutlets = useData<Outlet>(KEYS.outlets);
  const outlets = allOutlets.filter((o) => o.status === 'Aktif' && o.salesmanId === salesmanId).sort((a, b) => a.name.localeCompare(b.name));
  const initialOutlet = params.get('outlet');
  const [outletId, setOutletId] = useState(outlets.some((o) => o.id === initialOutlet) ? initialOutlet! : outlets[0]?.id ?? '');
  const [result, setResult] = useState<VisitResult>('Berhasil Menjual');
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const needNote = result !== 'Berhasil Menjual';
  const selectedOutlet = outlets.find((o) => o.id === outletId);
  const requirePhoto = () => {
    setPhotoError('Foto kunjungan wajib diambil atau dipilih.');
    requestAnimationFrame(() => document.getElementById('visit-photo-field')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };

  const submit = async () => {
    setErr(null);
    if (!outletId) return setErr('Pilih outlet.');
    if (needNote && note.trim().length < 5) return setErr('Alasan wajib diisi jika tidak ada penjualan.');
    if (photos.length === 0) return requirePhoto();
    setSaving(true);
    try {
      const photoIds = await Promise.all(photos.map(uploadVisitPhoto));
      await recordVisit({ outletId, result, note, photoIds });
      toast.success('Kunjungan tercatat', `${outlets.find((o) => o.id === outletId)?.name ?? ''} - ${result}`);
      navigate('/kunjungan');
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  if (outlets.length === 0) return <EmptyState icon="shop" title="Belum ada outlet aktif" description="Daftarkan outlet terlebih dahulu untuk mencatat kunjungan." action={<Button icon="plus" onClick={() => navigate('/outlet/baru')}>Daftarkan Outlet</Button>} />;

  return (
    <>
      <PageHeader title="Catat Kunjungan Outlet" subtitle="Catat hasil kunjungan dan transaksi penjualan dalam satu halaman." actions={<Button variant="secondary" icon="arrow-left" onClick={() => navigate('/kunjungan')}>Kembali</Button>} />
      <div className="space-y-5">
        <Card>
          <CardHeader icon="marker" title="Informasi kunjungan" subtitle="Pilih outlet dan hasil kunjungan. Jika berhasil menjual, isi transaksi di bawah." />
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-4">
              <Field label="Outlet" required>
                <Select value={outletId} onChange={setOutletId} searchable options={outlets.map((o) => ({ value: o.id, label: o.name, sub: o.address }))} />
              </Field>
              {selectedOutlet && (
                <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-3.5">
                  <Avatar name={selectedOutlet.name} size="sm" />
                  <div className="min-w-0 text-xs text-slate-500">
                    <p className="text-sm font-bold text-slate-800">{selectedOutlet.name}</p>
                    <p className="mt-0.5">{selectedOutlet.address}</p>
                  </div>
                </div>
              )}
            </div>
            <div className="space-y-4">
              <Field label="Hasil kunjungan" required>
                <Select value={result} onChange={(v) => setResult(v as VisitResult)} options={RESULTS.map((r) => ({ value: r, label: r }))} />
              </Field>
              <Field label={needNote ? 'Alasan / catatan' : 'Catatan kunjungan (opsional)'} required={needNote} hint={needNote ? 'Wajib diisi jika tidak ada penjualan' : undefined}>
                <TextArea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contoh: pemilik akan kembali besok pagi" />
              </Field>
            </div>
          </div>
          <div id="visit-photo-field" className="mt-5 border-t border-slate-100 pt-5">
            <Field label="Foto kunjungan" required error={photoError}>
              <VisitPhotoField value={photos} onChange={(files) => { setPhotos(files); setPhotoError(null); }} />
            </Field>
          </div>
          {needNote && (
            <>
              {err && <p className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700" role="alert">{err}</p>}
              <div className="mt-6 flex flex-col-reverse gap-2 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
                <Button variant="secondary" onClick={() => navigate('/kunjungan')}>Batal</Button>
                <Button icon="check" loading={saving} onClick={submit}>Simpan Kunjungan</Button>
              </div>
            </>
          )}
        </Card>
        {!needNote && <PenjualanBaruPage visitMode={{ outletId, note, photos, onPhotoRequired: requirePhoto, onSuccess: () => navigate('/kunjungan') }} />}
      </div>
    </>
  );
}

// ---------- GPS TRACKING (SUPERVISOR) ----------
export function GpsPage() {
  useMonitoringRefresh();
  const sessions = useData<WorkSession>(KEYS.workSessions);
  const points = useData<TrackPoint>(KEYS.gpsTracking);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const visits = useData<Visit>(KEYS.visits);
  const outlets = useData<Outlet>(KEYS.outlets);
  const today = todayStr();
  const [selected, setSelected] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const [focusVersion, setFocusVersion] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  const info = useMemo(
    () =>
      salesmen.map((s) => {
        const todaySessions = sessions.filter((x) => x.salesmanId === s.id && x.date === today).sort((a, b) => b.startAt.localeCompare(a.startAt));
        const sess = todaySessions.find((x) => x.status === 'Aktif') ?? todaySessions[0];
        const pts = sess ? points.filter((p) => p.sessionId === sess.id).sort((a, b) => a.ts.localeCompare(b.ts)) : [];
        const last = pts[pts.length - 1];
        return { s, sess, pts, last, active: sess?.status === 'Aktif' };
      }),
    [salesmen, sessions, points, today],
  );
  const sel = info.find((i) => i.s.id === (selected ?? info.find((x) => x.active)?.s.id ?? info[0]?.s.id)) ?? info[0];
  const markers: MapMarker[] = useMemo(
    () =>
      [
        ...outletMapMarkers(outlets, salesmen),
        ...info.filter((i) => i.active && i.last).map((i) => ({
          id: i.s.id, salesmanId: i.s.id, lat: i.last!.lat, lng: i.last!.lng,
          label: i.s.name, sub: `${i.active ? 'Aktif' : 'Selesai'} - ${i.last!.source} - ${fmtTime(i.last!.ts)}`,
          color: salesmanMapColor(i.s.id, salesmen),
        })),
      ],
    [info, outlets, salesmen],
  );
  const pulse = useMemo(() => info.filter((i) => i.active && i.last).map((i) => i.s.id), [info]);
  const trail = sel?.active ? sel.pts.map((p) => [p.lat, p.lng] as [number, number]) : [];
  const visitsSel = visits.filter((v) => v.salesmanId === sel?.s.id && v.date === today);
  const activeCount = info.filter((i) => i.active).length;

  return (
    <>
      <PageHeader title="GPS Tracking" subtitle="Posisi terakhir salesman saat aktivitas berjalan. Lokasi bertanda SIMULASI adalah simulasi prototype, bukan posisi GPS aktual." />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard label="Salesman Aktif" value={`${activeCount} orang`} icon="route" tone="success" hint="Sedang beraktivitas" />
        <StatCard label="Titik Lokasi Hari Ini" value={`${points.filter((p) => p.ts.slice(0, 10) === today).length}`} icon="location-pin" tone="info" hint="Tersimpan di server" />
        <StatCard label="Interval Tracking" value={`${getSettings().gpsIntervalSec} detik`} icon="time-past" tone="primary" hint="Diatur di Pengaturan" />
      </div>
      <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
        <div className="space-y-3">
          {info.map((i) => (
            <button
              key={i.s.id}
              onClick={() => { setSelected(i.s.id); setFocusTarget(i.s.id); setFocusVersion((version) => version + 1); }}
              className={cx('flex w-full items-center gap-3 rounded-2xl border bg-white p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md', sel?.s.id === i.s.id ? 'border-navy-400 ring-4 ring-navy-50' : 'border-slate-200')}
            >
              <div className="relative">
                <Avatar name={i.s.name} size="md" />
                <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full ring-2 ring-white" style={{ backgroundColor: MAP_COLORS[salesmanMapColor(i.s.id, salesmen)] }} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-bold text-slate-900">{i.s.name}</p>
                  <StatusBadge status={i.active ? 'Aktif' : i.sess ? 'Selesai' : 'Nonaktif'} label={i.active ? 'Aktif' : i.sess ? 'Selesai' : 'Belum mulai'} />
                </div>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">
                  {i.last ? `Update ${relative(i.last.ts)} - ${i.sess?.source ?? ''}` : 'Belum ada lokasi hari ini'}
                </p>
                {i.sess && <p className="mt-0.5 text-[11px] text-slate-400">Durasi {fmtDuration(i.active ? Math.round((now - new Date(i.sess.startAt).getTime()) / 60000) : i.sess.durationMin)}</p>}
              </div>
            </button>
          ))}
          {info.length === 0 && <EmptyState icon="route" title="Belum ada salesman" description="Salesman yang aktif akan tampil di sini." />}
        </div>

        <div className="space-y-5">
          <Card padding={false} className="overflow-hidden">
            <div className="flex items-center justify-between p-5 pb-3">
              <CardHeader icon="location-pin" title="Peta monitoring" subtitle="Lingkaran = sales, segitiga = outlet. Warna menunjukkan sales penanggung jawab." />
            </div>
            <LeafletMap markers={markers} trails={trail.length > 1 ? [{ id: 'trail', points: trail, color: '#1e3a8a' }] : []} height={340} zoom={11} fitMaxZoom={13} center={[-6.5, 107.2]} pulseIds={pulse} focusSalesmanId={focusTarget} focusVersion={focusVersion} onMarkerClick={(id) => { const marker = markers.find((point) => point.id === id); if (marker?.salesmanId) setSelected(marker.salesmanId); }} />
            <SalesMapLegend salesmen={salesmen} />
          </Card>

          {sel && (
            <div className="grid gap-5 lg:grid-cols-2">
              <Card>
                <CardHeader icon="user" title={sel.s.name} subtitle={sel.sess ? `Mulai ${fmtDateTime(sel.sess.startAt)}` : 'Belum ada aktivitas hari ini'} actions={sel.sess ? <Badge tone={sel.sess.source === 'GPS' ? 'success' : 'warning'}>{sel.sess.source}</Badge> : undefined} />
                <dl className="grid grid-cols-2 gap-4">
                  <KV label="Status aktivitas">{sel.active ? 'Aktif' : sel.sess ? 'Selesai' : 'Nonaktif'}</KV>
                  <KV label="Durasi">{sel.sess ? fmtDuration(sel.active ? Math.round((now - new Date(sel.sess.startAt).getTime()) / 60000) : sel.sess.durationMin) : '-'}</KV>
                  <KV label="Posisi terakhir">{sel.last ? `${sel.last.lat.toFixed(5)}, ${sel.last.lng.toFixed(5)}` : '-'}</KV>
                  <KV label="Waktu pembaruan">{sel.last ? fmtDateTime(sel.last.ts) : '-'}</KV>
                </dl>
                <p className="mb-2 mt-5 text-[11px] font-bold uppercase tracking-wide text-slate-500">Riwayat perjalanan</p>
                <ol className="thin-scroll max-h-52 space-y-2 overflow-y-auto pr-1">
                  {sel.pts.slice().reverse().slice(0, 12).map((p) => (
                    <li key={p.id} className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                      <span className="font-mono font-semibold text-slate-700">{fmtTime(p.ts)}</span>
                      <span className="flex-1 truncate font-mono text-slate-500">{p.lat.toFixed(5)}, {p.lng.toFixed(5)}</span>
                      <Badge tone={p.source === 'GPS' ? 'success' : 'warning'}>{p.source}</Badge>
                    </li>
                  ))}
                  {sel.pts.length === 0 && <li className="py-4 text-center text-xs text-slate-400">Belum ada titik lokasi</li>}
                </ol>
              </Card>
              <Card>
                <CardHeader icon="shop" title="Outlet yang telah dikunjungi" subtitle="Hari ini" />
                <ul className="space-y-2.5">
                  {visitsSel.map((v) => (
                    <li key={v.id} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-800">{outlets.find((o) => o.id === v.outletId)?.name}</p>
                        <p className="text-[11px] text-slate-500">{fmtTime(v.ts)}</p>
                      </div>
                      <StatusBadge status={v.result} />
                    </li>
                  ))}
                  {visitsSel.length === 0 && <li className="py-6 text-center text-xs text-slate-400">Belum ada kunjungan hari ini</li>}
                </ul>
                <p className="mt-4 rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-500">
                  Lokasi hanya dikumpulkan selama aktivitas kerja berjalan. Tracking tidak berjalan di luar aktivitas.
                </p>
              </Card>
            </div>
          )}
        </div>
      </div>

      <div className="mt-5">
        <DataTable
          rows={sessions.slice().sort((a, b) => b.startAt.localeCompare(a.startAt))}
          columns={[
            { key: 'tgl', header: 'Tanggal', cell: (s) => fmtDate(s.date) },
            { key: 'sm', header: 'Salesman', cell: (s) => <span className="text-sm font-semibold">{salesmen.find((x) => x.id === s.salesmanId)?.name}</span> },
            { key: 'mulai', header: 'Mulai', cell: (s) => fmtTime(s.startAt) },
            { key: 'selesai', header: 'Selesai', cell: (s) => (s.endAt ? fmtTime(s.endAt) : '-') },
            { key: 'durasi', header: 'Durasi', cell: (s) => fmtDuration(s.durationMin || Math.round((now - new Date(s.startAt).getTime()) / 60000)) },
            { key: 'sumber', header: 'Sumber', cell: (s) => <Badge tone={s.source === 'GPS' ? 'success' : 'warning'}>{s.source}</Badge> },
            { key: 'status', header: 'Status', cell: (s) => <StatusBadge status={s.status} /> },
          ]}
          rowKey={(s) => s.id}
          mobileTitle={(s) => salesmen.find((x) => x.id === s.salesmanId)?.name ?? '-'}
          mobileSubtitle={(s) => `${fmtDate(s.date)} - ${fmtTime(s.startAt)}`}
          mobileBadge={(s) => <StatusBadge status={s.status} />}
          searchFields={(s) => `${s.date} ${salesmen.find((x) => x.id === s.salesmanId)?.name} ${s.source}`}
          searchPlaceholder="Cari salesman atau tanggal..."
          onRefresh={() => {}}
          pageSize={6}
          emptyTitle="Belum ada sesi GPS"
          emptyDesc="Riwayat aktivitas GPS salesman akan tampil di sini."
        />
      </div>
    </>
  );
}

// ---------- TARGET PENJUALAN ----------
export function TargetPage() {
  const { user, salesmanId, can } = useAuth();
  const sales = useData<Sale>(KEYS.sales);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  useData<Target>(KEYS.targets);
  const isSalesman = user?.role === 'salesman';
  const [range, setRange] = useState<'today' | 'week'>('today');
  const [sm, setSm] = useState('all');
  const [setting, setSetting] = useState(false);
  const today = todayStr();
  const from = range === 'today' ? today : addDays(today, -6);
  const visible = salesmen.filter((s) => s.active && (!isSalesman || s.id === salesmanId) && (sm === 'all' || s.id === sm));

  const per = useMemo(() => {
    const out: { s: Salesman; date: string; target: number; real: number; p: number; kurang: number; byProduct: Record<string, number> }[] = [];
    visible.forEach((s) => {
      for (let d = from; d <= today; d = addDays(d, 1)) {
        const t = targetFor(s.id, d);
        const info = salesSlopOn(s.id, d);
        out.push({ s, date: d, target: t, real: info.slop, p: pct(info.slop, t), kurang: Math.max(0, +(t - info.slop).toFixed(2)), byProduct: info.byProduct });
      }
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible.map((s) => s.id).join(','), from, today, sales.length]);

  const summary = visible.map((s) => {
    const rows = per.filter((r) => r.s.id === s.id);
    const target = rows.reduce((a, r) => a + r.target, 0);
    const real = rows.reduce((a, r) => a + r.real, 0);
    const byProduct: Record<string, number> = {};
    rows.forEach((r) => Object.entries(r.byProduct).forEach(([k, v]) => (byProduct[k] = (byProduct[k] ?? 0) + v)));
    return { s, target, real: Math.round(real * 100) / 100, p: pct(real, target), byProduct };
  });
  const teamTarget = summary.reduce((a, x) => a + x.target, 0);
  const teamReal = summary.reduce((a, x) => a + x.real, 0);
  const trendData = Array.from({ length: 7 }).map((_, i) => {
    const d = addDays(today, i - 6);
    const real = visible.reduce((a, s) => a + salesSlopOn(s.id, d).slop, 0);
    return { label: WEEKDAYS[(parseDate(d).getDay() + 6) % 7], value: Math.round(real * 10) / 10 };
  });
  const productBars = useMemo(() => {
    const agg: Record<string, number> = {};
    summary.forEach((x) => Object.entries(x.byProduct).forEach(([k, v]) => (agg[k] = (agg[k] ?? 0) + v)));
    return Object.entries(agg)
      .map(([k, v]) => ({ label: `${productById(k)?.brand ?? ''} ${productById(k)?.variant ?? k}`, value: Math.round(v * 10) / 10, sub: '' }))
      .sort((a, b) => b.value - a.value);
  }, [summary]);

  const columns: Column<(typeof per)[number]>[] = [
    { key: 'tgl', header: 'Tanggal', cell: (r) => <span className="text-xs font-semibold">{fmtDate(r.date)}</span> },
    { key: 'sm', header: 'Salesman', cell: (r) => <span className="text-sm font-semibold text-slate-800">{r.s.name}</span> },
    { key: 'target', header: 'Target', align: 'right', cell: (r) => <span>{r.target} slop</span> },
    { key: 'real', header: 'Realisasi', align: 'right', cell: (r) => <span className="font-bold">{angka(r.real, 1)} slop</span> },
    { key: 'pct', header: 'Pencapaian', cell: (r) => <div className="flex min-w-[140px] items-center gap-2"><ProgressBar value={r.p} max={100} tone={r.p >= 100 ? 'success' : 'primary'} className="flex-1" height={6} /><span className="w-12 text-right text-xs font-bold">{r.p}%</span></div> },
    { key: 'kurang', header: 'Kekurangan', align: 'right', cell: (r) => <span className={cx('text-xs font-semibold', r.kurang > 0 ? 'text-amber-600' : 'text-emerald-600')}>{r.kurang > 0 ? `${angka(r.kurang, 1)} slop` : 'Tercapai'}</span> },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.p >= 100 ? 'Tercapai' : 'Belum Tercapai'} /> },
  ];

  return (
    <>
      <PageHeader
        title="Target Penjualan"
        subtitle="Target harian dihitung dari total slop seluruh merek dan varian. Pack dikonversi ke slop menggunakan konfigurasi produk."
        actions={can('target.kelola') ? <Button icon="bullseye" onClick={() => setSetting(true)}>Atur Target</Button> : undefined}
      />
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented value={range} onChange={setRange} options={[{ value: 'today', label: 'Hari ini' }, { value: 'week', label: '7 hari terakhir' }]} className="sm:w-80" />
        {!isSalesman && <Select value={sm} onChange={setSm} options={[{ value: 'all', label: 'Semua salesman' }, ...salesmen.map((s) => ({ value: s.id, label: s.name }))]} className="sm:w-56" />}
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Target Tim" value={`${teamTarget} slop`} icon="bullseye" tone="primary" hint={range === 'today' ? 'Hari ini' : '7 hari'} />
        <StatCard label="Realisasi Tim" value={`${angka(teamReal, 1)} slop`} icon="box" tone="info" />
        <StatCard label="Pencapaian Tim" value={`${pct(teamReal, teamTarget)}%`} icon="chart-histogram" tone={pct(teamReal, teamTarget) >= 100 ? 'success' : 'warning'} />
        <StatCard label="Salesman Tercapai" value={`${summary.filter((x) => x.p >= 100).length} / ${summary.length}`} icon="trophy" tone="success" />
      </div>

      <div className="mb-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader icon="chart-histogram" title="Realisasi 7 hari terakhir" subtitle="Total slop seluruh salesman yang terlihat" />
          <BarChart data={trendData} height={200} format={(v) => `${v}`} highlightLast />
        </Card>
        <Card>
          <CardHeader icon="box" title="Penjualan per produk" subtitle="Slop, sesuai periode" />
          {productBars.length ? <HorizontalBars items={productBars} format={(v) => `${v} slop`} /> : <p className="py-10 text-center text-xs text-slate-400">Belum ada penjualan pada periode ini</p>}
        </Card>
      </div>

      <div className="mb-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {summary.map((x) => (
          <Card key={x.s.id} className="relative">
            <div className="flex items-center gap-3">
              <Avatar name={x.s.name} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-900">{x.s.name}</p>
                <p className="text-[11px] text-slate-500">Target {x.target} slop</p>
              </div>
              <Badge tone={x.p >= 100 ? 'success' : x.p >= 60 ? 'primary' : 'warning'}>{x.p}%</Badge>
            </div>
            <div className="mt-4 flex items-end justify-between">
              <p className="text-2xl font-extrabold text-slate-900">{angka(x.real, 1)}<span className="ml-1 text-sm font-semibold text-slate-500">slop</span></p>
              <p className="text-xs text-slate-500">{x.target - x.real > 0 ? `Kurang ${angka(x.target - x.real, 1)}` : 'Target tercapai'}</p>
            </div>
            <ProgressBar value={x.real} max={Math.max(x.target, 1)} tone={x.p >= 100 ? 'success' : 'primary'} height={8} className="mt-3" />
          </Card>
        ))}
        {summary.length === 0 && <EmptyState icon="bullseye" title="Belum ada data target" description="Target akan tampil setelah salesman aktif terdaftar." />}
      </div>

      <DataTable
        rows={per.slice().sort((a, b) => b.date.localeCompare(a.date))}
        columns={columns}
        rowKey={(r) => `${r.s.id}-${r.date}`}
        mobileTitle={(r) => r.s.name}
        mobileSubtitle={(r) => fmtDate(r.date)}
        mobileBadge={(r) => <StatusBadge status={r.p >= 100 ? 'Tercapai' : 'Belum Tercapai'} />}
        searchFields={(r) => `${r.s.name} ${r.date}`}
        searchPlaceholder="Cari salesman atau tanggal..."
        onRefresh={() => {}}
        pageSize={8}
        emptyTitle="Belum ada histori target"
        emptyDesc="Histori pencapaian akan tampil setelah ada data penjualan."
      />

      {setting && <TargetForm salesmen={salesmen} onClose={() => setSetting(false)} />}
    </>
  );
}

function TargetForm({ salesmen, onClose }: { salesmen: Salesman[]; onClose: () => void }) {
  const toast = useToast();
  const [sid, setSid] = useState(salesmen[0]?.id ?? '');
  const sm = salesmen.find((s) => s.id === sid);
  const [val, setVal] = useState(String(sm?.dailyTargetSlop ?? 10));
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    try {
      saveTarget(sid, Number(val), note);
      toast.success('Target diperbarui', `${sm?.name}: ${val} slop per hari`);
      onClose();
    } catch (e) {
      setErr(errorText(e));
    }
  };
  return (
    <Modal open onClose={onClose} title="Atur Target Penjualan Harian" subtitle="Target dihitung dalam slop. Perubahan tercatat di histori target." footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button icon="check" onClick={submit}>Simpan Target</Button></>}>
      <div className="space-y-4">
        <Field label="Salesman" required>
          <Select value={sid} onChange={(v) => { setSid(v); setVal(String(salesmen.find((s) => s.id === v)?.dailyTargetSlop ?? 10)); }} searchable options={salesmen.map((s) => ({ value: s.id, label: s.name, sub: `Target saat ini ${s.dailyTargetSlop} slop` }))} />
        </Field>
        <Field label="Target harian (slop)" required error={err} hint="Contoh: 100 slop per hari">
          <TextInput type="number" value={val} onChange={(e) => setVal(e.target.value)} error={!!err} />
        </Field>
        <Field label="Catatan perubahan">
          <TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contoh: penyesuaian musim ramai" />
        </Field>
      </div>
    </Modal>
  );
}

export { getSalesmanIdFor, slopOfSales, ProgressBar, Card, Button, Modal, TextArea, startActivity as _sa, stopActivity as _so, lastPoint as _lp, getActiveSession as _gas, PageHeader as _ph, CardHeader as _ch, fmtDate as _fd, addDays as _ad, parseDate as _pd, WEEKDAYS as _w, getSettings as _gs, toIsoSafe as _x, DatePicker as _dp, Icon as _i, useConfirm as _uc, closeTo as _ct, Tabs as _tb };
function toIsoSafe(s: string) {
  return s;
}
function closeTo(a: number, b: number) {
  return Math.abs(a - b) < 0.01;
}
