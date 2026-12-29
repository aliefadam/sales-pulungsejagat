import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useData, errorText } from '../hooks/useData';
import { KEYS } from '../lib/storage';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Icon, KV, Modal, PageHeader, Popover, StatusBadge, Tabs, cx, useConfirm, useToast } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';
import { Field, Select, TextArea, TextInput } from '../components/forms';
import { LeafletMap } from '../components/charts';
import { BrowserLocationControl, needsBrowserLocationControl } from '../components/BrowserLocationControl';
import type { Outlet, Payment, Receivable, Sale, Salesman, Territory, Visit } from '../types';
import { fmtDate, fmtDateTime, rupiah, angka, isValidPhone } from '../lib/utils';
import { archiveOutlet, assignOutlet, findDuplicateOutlets, restoreOutlet, saveOutlet, DuplicateOutletError, type OutletInput } from '../services/master';
import { getRequiredGeo } from '../services/field';
import { VisitPhotoThumbnails } from '../components/VisitPhotoThumbnails';
import { VisitPhotoField } from '../components/VisitPhotoField';
import { outletPhotoUrl, uploadOutletPhoto } from '../services/outletPhoto';
import { searchLocations, type LocationSearchResult } from '../services/locationSearch';
import { productById, qtyLabel } from '../services/inventory';

const PAY_KIND: Record<string, string> = { PENJUALAN: 'Penjualan Baru', PENAGIHAN: 'Penagihan Piutang' };

// ---------- DAFTAR OUTLET ----------
export function OutletListPage() {
  const { user, salesmanId, can } = useAuth();
  const navigate = useNavigate();
  const outlets = useData<Outlet>(KEYS.outlets);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const territories = useData<Territory>(KEYS.territories);
  const confirm = useConfirm();
  const toast = useToast();
  const isSalesman = user?.role === 'salesman';
  const isAdmin = can('outlet.kelola');
  const [sm, setSm] = useState('all');
  const [terr, setTerr] = useState('all');
  const [status, setStatus] = useState('all');
  const [assigning, setAssigning] = useState<Outlet | null>(null);

  const base = useMemo(() => (isSalesman ? outlets.filter((o) => o.salesmanId === salesmanId) : outlets), [outlets, isSalesman, salesmanId]);
  const rows = useMemo(
    () =>
      base
        .filter((o) => (sm === 'all' || o.salesmanId === sm) && (terr === 'all' || o.territoryId === terr) && (status === 'all' || o.status === status))
        .sort((a, b) => a.code.localeCompare(b.code)),
    [base, sm, terr, status],
  );
  const outletMarkers = useMemo(() => base.flatMap((outlet) => {
    const lat = Number(outlet.lat);
    const lng = Number(outlet.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return [];
    return [{ id: outlet.id, lat, lng, label: outlet.name, sub: outlet.address, shape: 'triangle' as const, color: outlet.status === 'Aktif' ? (isSalesman ? 'emerald' as const : 'navy' as const) : 'slate' as const }];
  }), [base, isSalesman]);
  const sName = (id: string) => salesmen.find((s) => s.id === id)?.name ?? '-';
  const tName = (id: string) => territories.find((t) => t.id === id)?.name ?? '-';

  const canEdit = (o: Outlet) => (isSalesman ? o.salesmanId === salesmanId && o.status === 'Aktif' : isAdmin);
  const canArchive = (o: Outlet) => o.status === 'Aktif' && (isSalesman ? o.salesmanId === salesmanId : isAdmin);

  const doArchive = async (o: Outlet) => {
    const ok = await confirm({
      title: 'Arsipkan outlet?',
      message: `${o.name} tidak dapat digunakan untuk transaksi baru. Seluruh riwayat transaksi dan pembayaran tetap tersimpan.`,
      confirmText: 'Arsipkan',
      tone: 'danger',
      icon: 'archive',
    });
    if (!ok) return;
    try {
      archiveOutlet(o.id);
      toast.success('Outlet diarsipkan', o.name);
    } catch (e) {
      toast.error('Gagal mengarsipkan', errorText(e));
    }
  };

  const columns: Column<Outlet>[] = [
    {
      key: 'outlet',
      header: 'Outlet',
      cell: (o) => (
        <div className="min-w-[180px]">
          <p className="font-semibold text-slate-900">{o.name}</p>
          <p className="text-xs text-slate-500">
            {o.code} - {o.owner}
          </p>
        </div>
      ),
    },
    { key: 'alamat', header: 'Alamat', cell: (o) => <span className="block max-w-[260px] truncate text-xs text-slate-600">{o.address}</span> },
    ...(!isSalesman ? [{ key: 'salesman', header: 'Salesman', cell: (o: Outlet) => <span className="text-sm font-medium">{sName(o.salesmanId)}</span> } as Column<Outlet>] : []),
    { key: 'wilayah', header: 'Wilayah', cell: (o: Outlet) => <Badge tone="primary">{tName(o.territoryId)}</Badge> },
    { key: 'reg', header: 'Terdaftar', cell: (o: Outlet) => <span className="text-xs text-slate-600">{fmtDate(o.registeredAt)}</span> },
    { key: 'status', header: 'Status', cell: (o: Outlet) => <StatusBadge status={o.status} /> },
  ];

  return (
    <>
      <PageHeader
        title={isSalesman ? 'Outlet Saya' : 'Master Outlet'}
        subtitle={isSalesman ? 'Outlet yang menjadi tanggung jawab Anda. Outlet baru langsung aktif tanpa approval.' : 'Seluruh outlet, penanggung jawab salesman, dan status outlet.'}
      />
      <Card padding={false} className="mb-5">
        <div className="p-4 pb-0 sm:p-5 sm:pb-0">
          <CardHeader
            icon="location-pin"
            title="Peta Outlet"
            subtitle={outletMarkers.length ? `${outletMarkers.length} titik outlet terdaftar. Klik pin untuk melihat nama dan alamat.` : 'Belum ada outlet dengan titik lokasi.'}
          />
        </div>
        <div className="px-4 pb-4 sm:px-5 sm:pb-5">
          <LeafletMap markers={outletMarkers} center={[-6.8, 110.85]} zoom={10} fitMaxZoom={16} height={320} />
        </div>
      </Card>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(o) => o.id}
        onRowClick={(o) => navigate(`/outlet/${o.id}`)}
        mobileTitle={(o) => o.name}
        mobileSubtitle={(o) => `${o.code} - ${tName(o.territoryId)}`}
        mobileBadge={(o) => <StatusBadge status={o.status} />}
        searchFields={(o) => `${o.name} ${o.owner} ${o.phone} ${o.address} ${o.code}`}
        searchPlaceholder="Cari nama toko, pemilik, telepon, alamat..."
        onRefresh={() => {}}
        filters={
          <>
            {!isSalesman && <Select value={sm} onChange={setSm} options={[{ value: 'all', label: 'Semua salesman' }, ...salesmen.map((s) => ({ value: s.id, label: s.name }))]} className="w-44" />}
            <Select value={terr} onChange={setTerr} options={[{ value: 'all', label: 'Semua wilayah' }, ...territories.map((t) => ({ value: t.id, label: t.name }))]} className="w-40" />
            <Select value={status} onChange={setStatus} options={[{ value: 'all', label: 'Semua status' }, { value: 'Aktif', label: 'Aktif' }, { value: 'Diarsipkan', label: 'Diarsipkan' }]} className="w-36" />
          </>
        }
        toolbarExtra={isSalesman || isAdmin ? <Button icon="plus" onClick={() => navigate('/outlet/baru')}>Tambah Outlet</Button> : undefined}
        actions={(o) => [
          { label: 'Lihat detail', icon: 'eye', onSelect: () => navigate(`/outlet/${o.id}`) },
          { label: 'Ubah data outlet', icon: 'pencil', hidden: !canEdit(o), onSelect: () => navigate(`/outlet/${o.id}/edit`) },
          { label: 'Buat transaksi', icon: 'receipt', hidden: !(isSalesman && o.status === 'Aktif'), onSelect: () => navigate(`/penjualan/baru?outlet=${o.id}`) },
          { label: 'Catat kunjungan', icon: 'marker', hidden: !(isSalesman && o.status === 'Aktif'), onSelect: () => navigate(`/kunjungan/baru?outlet=${encodeURIComponent(o.id)}`) },
          { label: 'Tugaskan ulang', icon: 'exchange', hidden: isSalesman || !(isAdmin || user?.role === 'supervisor'), onSelect: () => setAssigning(o) },
          { label: 'Arsipkan outlet', icon: 'archive', danger: true, hidden: !canArchive(o), onSelect: () => doArchive(o) },
          { label: 'Aktifkan kembali', icon: 'refresh', hidden: !(isAdmin && o.status === 'Diarsipkan'), onSelect: () => { restoreOutlet(o.id); toast.success('Outlet diaktifkan kembali'); } },
        ]}
        emptyTitle={isSalesman ? 'Belum ada outlet' : 'Belum ada outlet'}
        emptyDesc={isSalesman ? 'Daftarkan outlet baru agar dapat langsung dipakai untuk transaksi.' : 'Outlet akan muncul setelah didaftarkan salesman atau Admin.'}
        emptyAction={isSalesman ? <Button icon="plus" onClick={() => navigate('/outlet/baru')}>Daftarkan Outlet</Button> : undefined}
      />
      {assigning && <AssignModal outlet={assigning} salesmen={salesmen.filter((s) => s.active)} onClose={() => setAssigning(null)} />}
    </>
  );
}

function AssignModal({ outlet, salesmen, onClose }: { outlet: Outlet; salesmen: Salesman[]; onClose: () => void }) {
  const toast = useToast();
  const [sid, setSid] = useState(outlet.salesmanId);
  const submit = () => {
    try {
      assignOutlet(outlet.id, sid);
      toast.success('Penugasan diperbarui', outlet.name);
      onClose();
    } catch (e) {
      toast.error('Gagal menugaskan', errorText(e));
    }
  };
  return (
    <Modal open onClose={onClose} title="Tugaskan Ulang Outlet" subtitle={`Satu outlet hanya memiliki satu salesman penanggung jawab. ${outlet.name}`} footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button icon="check" onClick={submit}>Simpan Penugasan</Button></>}>
      <Field label="Salesman penanggung jawab" required>
        <Select value={sid} onChange={setSid} searchable options={salesmen.map((s) => ({ value: s.id, label: s.name, sub: `Aktif - ${s.phone}` }))} />
      </Field>
    </Modal>
  );
}

// ---------- FORM OUTLET (TAMBAH / UBAH) ----------
export function OutletFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, salesmanId } = useAuth();
  const outlets = useData<Outlet>(KEYS.outlets);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const toast = useToast();
  const isSalesman = user?.role === 'salesman';
  const editing = id ? outlets.find((o) => o.id === id) : undefined;
  const ownSalesman = salesmen.find((s) => s.id === salesmanId);

  const [f, setF] = useState({
    name: editing?.name ?? '',
    owner: editing?.owner ?? '',
    phone: editing?.phone ?? '',
    address: editing?.address ?? '',
    lat: editing ? String(editing.lat) : '',
    lng: editing ? String(editing.lng) : '',
    notes: editing?.notes ?? '',
    salesmanId: editing?.salesmanId ?? (isSalesman ? salesmanId ?? '' : salesmen[0]?.id ?? ''),
  });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [photos, setPhotos] = useState<File[]>([]);
  const [removeExistingPhoto, setRemoveExistingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<LocationSearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchAnchor, setSearchAnchor] = useState<HTMLInputElement | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const searchController = useRef<AbortController | null>(null);
  const searchTimer = useRef<number | null>(null);
  const lastSearchAt = useRef(0);
  const [locationAttempt, setLocationAttempt] = useState(0);
  const locationController = useRef<AbortController | null>(null);
  const useBrowserLocation = needsBrowserLocationControl();
  const [dupes, setDupes] = useState<{ outlet: Outlet; reasons: string[] }[] | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  useEffect(() => () => {
    locationController.current?.abort();
    searchController.current?.abort();
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
  }, []);

  const liveDupes = useMemo(() => {
    const lat = Number(f.lat);
    const lng = Number(f.lng);
    if (f.name.trim().length < 3 && !f.phone.trim()) return [];
    return findDuplicateOutlets({ name: f.name, phone: f.phone, lat, lng }, editing?.id).slice(0, 3);
  }, [f.name, f.phone, f.lat, f.lng, editing?.id]);

  if (editing && isSalesman && (editing.salesmanId !== salesmanId || editing.status === 'Diarsipkan')) {
    return <EmptyState icon="lock" title="Outlet tidak dapat diubah" description="Salesman hanya dapat mengubah outlet miliknya yang masih aktif." action={<Button variant="secondary" onClick={() => navigate('/outlet')}>Kembali ke daftar</Button>} />;
  }

  const setPinLocation = (lat: number, lng: number): boolean => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      toast.error('Titik lokasi tidak valid', 'Pilih titik lain dan coba lagi.');
      return false;
    }
    setF((prev) => ({ ...prev, lat: lat.toFixed(6), lng: lng.toFixed(6) }));
    setErrs((prev) => ({ ...prev, location: '' }));
    return true;
  };

  const applyDeviceLocation = (lat: number, lng: number) => {
    if (!setPinLocation(lat, lng)) return;
    toast.success('Lokasi perangkat diambil', 'Pastikan posisi pada peta sesuai dengan lokasi toko.');
  };

  const scheduleLocationSearch = (value: string) => {
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    searchController.current?.abort();
    searchController.current = null;
    setSearchResults(null);
    setSearchError(null);
    setActiveSuggestion(-1);
    const query = value.trim();
    if (query.length < 3) {
      setSearching(false);
      setSuggestionsOpen(false);
      return;
    }
    setSearching(true);
    setSuggestionsOpen(true);
    const delay = Math.max(650, 1100 - (Date.now() - lastSearchAt.current));
    searchTimer.current = window.setTimeout(async () => {
      searchTimer.current = null;
      const controller = new AbortController();
      searchController.current = controller;
      lastSearchAt.current = Date.now();
      try {
        const results = await searchLocations(query, controller.signal);
        if (!controller.signal.aborted) setSearchResults(results);
      } catch (error) {
        if (!controller.signal.aborted) {
          setSearchError(errorText(error));
          setSuggestionsOpen(false);
        }
      } finally {
        if (searchController.current === controller) {
          searchController.current = null;
          setSearching(false);
        }
      }
    }, delay);
  };

  const chooseSearchResult = (result: LocationSearchResult) => {
    if (!setPinLocation(result.lat, result.lng)) return;
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    searchController.current?.abort();
    searchController.current = null;
    setSearching(false);
    setSearchQuery(result.label);
    setSearchResults(null);
    setSearchError(null);
    setSuggestionsOpen(false);
  };

  const useDevice = async () => {
    if (locating) return;
    const controller = new AbortController();
    locationController.current = controller;
    setLocating(true);
    setLocationAttempt(0);
    try {
      const position = await getRequiredGeo({ signal: controller.signal, onProgress: setLocationAttempt });
      if (!controller.signal.aborted) applyDeviceLocation(position.lat, position.lng);
    } catch (e) {
      if (!controller.signal.aborted) toast.warning('Lokasi perangkat belum tersedia', errorText(e));
    } finally {
      if (locationController.current === controller) locationController.current = null;
      setLocating(false);
      setLocationAttempt(0);
    }
  };

  const useBrowserDevice = (position: GeolocationPosition) => {
    applyDeviceLocation(position.coords.latitude, position.coords.longitude);
  };

  const onBrowserLocationError = (error: GeolocationPositionError) => {
    toast.warning('Lokasi perangkat belum tersedia', error.message || 'Periksa izin lokasi browser lalu coba lagi.');
  };

  const buildPayload = (photoId?: string | null): OutletInput => ({
    name: f.name,
    owner: f.owner,
    phone: f.phone,
    address: f.address,
    lat: Number(f.lat),
    lng: Number(f.lng),
    salesmanId: isSalesman ? salesmanId ?? '' : f.salesmanId,
    notes: f.notes,
    photoId,
  });

  const persist = async (force: boolean) => {
    if (!f.lat || !f.lng || !Number.isFinite(Number(f.lat)) || !Number.isFinite(Number(f.lng))) {
      setErrs((prev) => ({ ...prev, location: 'Taruh pin pada peta sebelum menyimpan outlet.' }));
      toast.error('Pin lokasi belum dipilih', 'Cari tempat atau klik peta untuk menaruh pin.');
      return;
    }
    setSaving(true);
    try {
      if (!force) {
        const matches = findDuplicateOutlets({ name: f.name, phone: f.phone, lat: Number(f.lat), lng: Number(f.lng) }, editing?.id);
        if (matches.length) throw new DuplicateOutletError(matches);
      }
      const photoId = photos[0] ? await uploadOutletPhoto(photos[0]) : removeExistingPhoto ? null : editing?.photoId;
      const row = saveOutlet(buildPayload(photoId), editing?.id, force);
      toast.success(editing ? 'Data outlet diperbarui' : 'Outlet berhasil didaftarkan', `${row.name} siap digunakan untuk transaksi.`);
      navigate(`/outlet/${row.id}`);
    } catch (e) {
      if (e instanceof DuplicateOutletError) {
        setDupes(e.dups);
      } else {
        toast.error('Outlet gagal disimpan', errorText(e));
      }
    } finally {
      setSaving(false);
    }
  };

  const submit = () => {
    const e: Record<string, string> = {};
    if (f.name.trim().length < 3) e.name = 'Nama toko minimal 3 karakter';
    if (f.owner.trim().length < 3) e.owner = 'Nama pemilik minimal 3 karakter';
    if (!isValidPhone(f.phone)) e.phone = 'Nomor telepon harus 9–18 karakter yang valid';
    if (f.address.trim().length < 8) e.address = 'Alamat lengkap minimal 8 karakter';
    if (!f.lat || !f.lng || !Number.isFinite(Number(f.lat)) || !Number.isFinite(Number(f.lng)) || Math.abs(Number(f.lat)) > 90 || Math.abs(Number(f.lng)) > 180) e.location = 'Taruh pin pada peta sebelum menyimpan outlet. Cari tempat, klik peta, atau gunakan lokasi perangkat.';
    if (!isSalesman && !f.salesmanId) e.salesmanId = 'Salesman penanggung jawab wajib dipilih';
    setErrs(e);
    if (Object.keys(e).length) {
      toast.error('Periksa kembali form', 'Ada data wajib yang belum lengkap atau tidak valid.');
      return;
    }
    void persist(false);
  };

  return (
    <>
      <PageHeader
        title={editing ? 'Ubah Data Outlet' : 'Daftarkan Outlet Baru'}
        subtitle={editing ? editing.code : 'Outlet langsung tersimpan dan aktif untuk transaksi. Tidak memerlukan approval.'}
        actions={<Button variant="secondary" icon="arrow-left" onClick={() => navigate(-1)}>Kembali</Button>}
      />
      <div>
        <Card>
          <CardHeader icon="shop" title="Informasi outlet" subtitle="Field bertanda * wajib diisi" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama Toko" required error={errs.name}>
              <TextInput value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Contoh: Warung Berkah Jaya" error={!!errs.name} />
            </Field>
            <Field label="Nama Pemilik" required error={errs.owner}>
              <TextInput value={f.owner} onChange={(e) => set('owner', e.target.value)} placeholder="Pak Ahmad" error={!!errs.owner} />
            </Field>
            <Field label="Nomor Telepon" required error={errs.phone}>
              <TextInput value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="0812xxxxxxx" leftIcon="phone-call" error={!!errs.phone} />
            </Field>
            <Field label="Penanggung Jawab">
              {isSalesman ? (
                <div className="flex h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-700">
                  <Avatar name={ownSalesman?.name ?? '?'} size="sm" />
                  {ownSalesman?.name ?? '-'} <span className="text-xs text-slate-400">(otomatis)</span>
                </div>
              ) : (
                <Select value={f.salesmanId} onChange={(v) => set('salesmanId', v)} searchable options={salesmen.filter((s) => s.active).map((s) => ({ value: s.id, label: s.name, sub: s.phone }))} error={!!errs.salesmanId} />
              )}
            </Field>
            <Field label="Alamat Lengkap" required error={errs.address} className="sm:col-span-2">
              <TextArea value={f.address} onChange={(e) => set('address', e.target.value)} placeholder="Jalan, nomor, RT/RW, kelurahan, kecamatan" error={!!errs.address} />
            </Field>
            <section className="space-y-4 border-t border-slate-100 pt-5 sm:col-span-2" aria-label="Titik lokasi outlet">
              <CardHeader icon="location-pin" title="Titik lokasi outlet" subtitle="Cari lokasi, klik peta, atau geser pin untuk menentukan titik." />
              <Field label="Cari alamat atau nama tempat" hint="Saran tempat muncul saat Anda mengetik minimal 3 karakter.">
                <TextInput
                  ref={setSearchAnchor}
                  value={searchQuery}
                  onChange={(event) => {
                    setSearchQuery(event.target.value);
                    scheduleLocationSearch(event.target.value);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setSuggestionsOpen(false);
                    if (event.key === 'ArrowDown' && suggestionsOpen && searchResults?.length) {
                      event.preventDefault();
                      setActiveSuggestion((index) => Math.min(index + 1, searchResults.length - 1));
                    }
                    if (event.key === 'ArrowUp' && suggestionsOpen && searchResults?.length) {
                      event.preventDefault();
                      setActiveSuggestion((index) => Math.max(index - 1, 0));
                    }
                    if (event.key === 'Enter' && suggestionsOpen && searchResults?.length) {
                      event.preventDefault();
                      chooseSearchResult(searchResults[activeSuggestion >= 0 ? activeSuggestion : 0]);
                    }
                  }}
                  onKeyUp={(event) => {
                    if (event.nativeEvent.isComposing || ['ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
                    scheduleLocationSearch(event.currentTarget.value);
                  }}
                  onFocus={() => { if (searchResults) setSuggestionsOpen(true); }}
                  placeholder="Contoh: Jalan Sunan Kudus"
                  leftIcon="search"
                  autoComplete="off"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={suggestionsOpen && (searching || searchResults !== null)}
                  aria-controls="outlet-location-results"
                  aria-activedescendant={suggestionsOpen && activeSuggestion >= 0 ? `outlet-location-option-${activeSuggestion}` : undefined}
                />
              </Field>
              <Popover anchor={searchAnchor} open={suggestionsOpen && (searching || searchResults !== null)} onClose={() => setSuggestionsOpen(false)}>
                <div id="outlet-location-results" role="listbox" className="thin-scroll max-h-64 overflow-y-auto p-1.5" aria-label="Saran lokasi">
                  {searching && <p className="flex items-center gap-3 px-3 py-3 text-sm text-slate-500" role="status"><span aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent text-navy-600" />Mencari lokasi...</p>}
                  {!searching && searchResults?.length === 0 && <p className="px-3 py-3 text-sm text-slate-500">Lokasi tidak ditemukan. Coba kata kunci lain atau pilih titik pada peta.</p>}
                  {!searching && searchResults?.map((result, index) => (
                    <button
                      key={result.id}
                      id={`outlet-location-option-${index}`}
                      type="button"
                      role="option"
                      aria-selected={index === activeSuggestion}
                      onMouseEnter={() => setActiveSuggestion(index)}
                      onClick={() => chooseSearchResult(result)}
                      className={cx('flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left text-sm leading-relaxed transition', index === activeSuggestion ? 'bg-navy-50 text-navy-900' : 'text-slate-700 hover:bg-slate-100')}
                    >
                      <Icon name="location-pin" className="mt-0.5 shrink-0 text-navy-700" />
                      <span className="line-clamp-2">{result.label}</span>
                    </button>
                  ))}
                </div>
              </Popover>
              {searchError && <p className="text-xs font-medium text-rose-600" role="alert">{searchError}</p>}
              <LeafletMap
                markers={f.lat && f.lng ? [{ id: 'p', lat: Number(f.lat), lng: Number(f.lng), label: f.name || 'Outlet', sub: 'Geser pin untuk memperbaiki posisi', color: 'navy', draggable: true }] : []}
                center={f.lat && f.lng ? [Number(f.lat), Number(f.lng)] : [-6.2, 106.8]}
                zoom={f.lat && f.lng ? 15 : 10}
                followCenter
                onMapClick={setPinLocation}
                onMarkerDragEnd={(_, lat, lng) => { setPinLocation(lat, lng); }}
                height={280}
              />
              <p className="text-xs leading-relaxed text-slate-500">Pilih hasil pencarian atau klik peta untuk menaruh pin, lalu geser jika perlu. Data pencarian: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="font-semibold text-navy-700 hover:underline">&copy; OpenStreetMap contributors</a>. Titik digunakan untuk pemeriksaan duplikat (100 m) dan monitoring.</p>
              {useBrowserLocation ? (
                <BrowserLocationControl
                  className="inline-block rounded-xl border border-navy-200 bg-navy-50 px-5 py-3 text-sm font-semibold text-navy-900"
                  label="Gunakan lokasi perangkat saat ini"
                  onPosition={useBrowserDevice}
                  onError={onBrowserLocationError}
                />
              ) : (
                <Button variant="outline" icon="location-pin" loading={locating} onClick={useDevice} className="w-full sm:w-auto">
                  Gunakan lokasi perangkat saat ini
                </Button>
              )}
              {locating && <p className="mt-2 text-xs text-slate-500" role="status">Menunggu koordinat asli perangkat hingga 40 detik{locationAttempt > 1 ? ` (percobaan ${locationAttempt})` : ''}...</p>}
              {f.lat && f.lng && <p className="mt-2 text-xs font-medium text-emerald-700" role="status">Lokasi outlet siap disimpan. Periksa posisi pada peta.</p>}
              {errs.location && <p className="mt-2 text-xs font-medium text-rose-600" role="alert">{errs.location}</p>}
            </section>
            {liveDupes.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 sm:col-span-2">
                <p className="text-sm font-semibold text-amber-900">Kemungkinan outlet duplikat</p>
                <p className="mt-1 text-xs text-amber-800">Periksa sebelum menyimpan agar tidak ada data ganda.</p>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {liveDupes.map((d) => (
                    <li key={d.outlet.id} className="rounded-xl bg-white p-3 text-xs">
                      <p className="font-bold text-slate-800">{d.outlet.name}</p>
                      <p className="text-slate-500">{d.outlet.code} - {d.outlet.phone}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1">{d.reasons.map((r) => <Badge key={r} tone="warning">{r}</Badge>)}</div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Field label="Foto outlet (opsional)" className="sm:col-span-2">
              {editing?.photoId && !removeExistingPhoto && photos.length === 0 && (
                <div className="mb-3 flex items-center gap-3">
                  <a href={outletPhotoUrl(editing.photoId)} target="_blank" rel="noreferrer"><img src={outletPhotoUrl(editing.photoId)} alt="Foto outlet saat ini" className="h-20 w-20 rounded-xl border border-slate-200 object-cover" /></a>
                  <Button type="button" variant="secondary" onClick={() => setRemoveExistingPhoto(true)}>Hapus foto</Button>
                </div>
              )}
              <VisitPhotoField value={photos} onChange={setPhotos} maxPhotos={1} subject="outlet" />
            </Field>
            <Field label="Catatan" className="sm:col-span-2">
              <TextArea value={f.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Catatan tambahan (opsional)" />
            </Field>
          </div>
          <div className="mt-6 flex flex-col-reverse gap-2 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => navigate(-1)}>Batal</Button>
            <Button loading={saving} onClick={submit} icon="check">
              {editing ? 'Simpan Perubahan' : 'Simpan Outlet'}
            </Button>
          </div>
        </Card>

      </div>

      <Modal
        open={!!dupes}
        onClose={() => setDupes(null)}
        title="Outlet mirip sudah terdaftar"
        subtitle="Sistem menemukan kemungkinan duplikat berdasarkan nama, nomor telepon, atau lokasi."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDupes(null)}>Periksa kembali</Button>
            <Button
              variant="primary"
              onClick={() => {
                setDupes(null);
                void persist(true);
              }}
            >
              Tetap simpan
            </Button>
          </>
        }
      >
        <ul className="space-y-2.5">
          {(dupes ?? []).map((d) => (
            <li key={d.outlet.id} className="rounded-xl border border-slate-200 p-3.5">
              <p className="text-sm font-bold text-slate-800">{d.outlet.name}</p>
              <p className="text-xs text-slate-500">
                {d.outlet.code} - {d.outlet.address}
              </p>
              <div className="mt-2 flex flex-wrap gap-1">
                {d.reasons.map((r) => (
                  <Badge key={r} tone="warning">{r}</Badge>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  );
}

// ---------- DETAIL OUTLET ----------
export function OutletDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, salesmanId, can } = useAuth();
  const outlets = useData<Outlet>(KEYS.outlets);
  const sales = useData<Sale>(KEYS.sales);
  const payments = useData<Payment>(KEYS.payments);
  const receivables = useData<Receivable>(KEYS.receivables);
  const visits = useData<Visit>(KEYS.visits);
  const salesmen = useData<Salesman>(KEYS.salesmen);
  const territories = useData<Territory>(KEYS.territories);
  const [tab, setTab] = useState<'overview' | 'sales' | 'payments' | 'receivables' | 'visits'>('overview');
  const o = outlets.find((x) => x.id === id && (user?.role !== 'salesman' || x.salesmanId === salesmanId));

  if (!o) return <EmptyState icon="shop" title="Outlet tidak ditemukan" description="Data outlet mungkin sudah dihapus atau tautan tidak valid." action={<Button variant="secondary" onClick={() => navigate('/outlet')}>Ke daftar outlet</Button>} />;

  const isSalesman = user?.role === 'salesman';
  const own = isSalesman && o.salesmanId === salesmanId;
  const sm = salesmen.find((s) => s.id === o.salesmanId);
  const terr = territories.find((t) => t.id === o.territoryId);
  const mySales = sales.filter((s) => s.outletId === o.id).sort((a, b) => b.ts.localeCompare(a.ts));
  const validSales = mySales.filter((s) => s.status !== 'Dibatalkan');
  const myPay = payments.filter((p) => p.outletId === o.id).sort((a, b) => b.ts.localeCompare(a.ts));
  const myRec = receivables.filter((r) => r.outletId === o.id).sort((a, b) => b.date.localeCompare(a.date));
  const myVisits = visits.filter((v) => v.outletId === o.id).sort((a, b) => b.ts.localeCompare(a.ts));
  const totalTrx = validSales.reduce((s, x) => s + x.total, 0);
  const totalPiutang = myRec.filter((r) => r.status !== 'Dibatalkan').reduce((s, r) => s + r.remaining, 0);
  const totalBayar = myPay.reduce((s, p) => s + p.amount, 0);

  const prodSummary = (s: Sale) => s.items.map((i) => `${productById(i.productId)?.variant ?? i.productId} (${i.unit === 'slop' ? `${i.qty} slop` : `${i.qty} pack`})`).join(', ');

  const saleCols: Column<Sale>[] = [
    { key: 'tgl', header: 'Tanggal', cell: (s) => <span className="whitespace-nowrap text-xs">{fmtDateTime(s.ts)}</span> },
    { key: 'no', header: 'No. Transaksi', cell: (s) => <span className="font-mono text-xs font-semibold">{s.no}</span> },
    { key: 'produk', header: 'Produk', cell: (s) => <span className="block max-w-[260px] truncate text-xs text-slate-600">{prodSummary(s)}</span> },
    { key: 'total', header: 'Total', align: 'right', cell: (s) => <span className="font-bold">{rupiah(s.total)}</span> },
    { key: 'status', header: 'Status Bayar', cell: (s) => <StatusBadge status={s.status} /> },
  ];
  const payCols: Column<Payment>[] = [
    { key: 'tgl', header: 'Tanggal', cell: (p) => <span className="whitespace-nowrap text-xs">{fmtDateTime(p.ts)}</span> },
    { key: 'no', header: 'No. Pembayaran', cell: (p) => <span className="font-mono text-xs">{p.no}</span> },
    { key: 'jenis', header: 'Jenis', cell: (p) => <Badge tone={p.kind === 'PENJUALAN' ? 'primary' : 'info'}>{PAY_KIND[p.kind]}</Badge> },
    { key: 'nominal', header: 'Nominal', align: 'right', cell: (p) => <span className="font-bold">{rupiah(p.amount)}</span> },
    { key: 'metode', header: 'Metode', cell: (p) => <StatusBadge status={p.method} label={p.method === 'Cash' ? 'Tunai' : 'Transfer'} /> },
    { key: 'ref', header: 'Referensi', cell: (p) => <span className="font-mono text-xs">{p.saleNo}</span> },
  ];
  const recCols: Column<Receivable>[] = [
    { key: 'trx', header: 'No. Transaksi', cell: (r) => <span className="font-mono text-xs font-semibold">{r.saleNo}</span> },
    { key: 'tgl', header: 'Tanggal', cell: (r) => fmtDate(r.date) },
    { key: 'umur', header: 'Umur', cell: (r) => `${Math.max(0, Math.round((Date.now() - new Date(r.date).getTime()) / 86400000))} hari` },
    { key: 'tagihan', header: 'Total Tagihan', align: 'right', cell: (r) => rupiah(r.totalBill) },
    { key: 'bayar', header: 'Total Bayar', align: 'right', cell: (r) => rupiah(r.totalPaid) },
    { key: 'sisa', header: 'Sisa', align: 'right', cell: (r) => <span className="font-bold text-rose-600">{rupiah(r.remaining)}</span> },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status === 'Sebagian' ? 'Dibayar Sebagian' : r.status === 'Belum Dibayar' ? 'Belum Lunas' : r.status} label={r.status} /> },
  ];
  const visitCols: Column<Visit>[] = [
    { key: 'tgl', header: 'Tanggal & Jam', cell: (v) => <span className="whitespace-nowrap text-xs">{fmtDateTime(v.ts)}</span> },
    { key: 'foto', header: 'Foto', cell: (v) => <VisitPhotoThumbnails visit={v} /> },
    { key: 'hasil', header: 'Hasil', cell: (v) => <StatusBadge status={v.result} /> },
    { key: 'catatan', header: 'Catatan Salesman', cell: (v) => <span className="block max-w-[300px] text-xs text-slate-600">{v.note || '-'}</span> },
    { key: 'trx', header: 'Transaksi', cell: (v) => (v.saleId ? <Badge tone="success">Ada transaksi</Badge> : <span className="text-xs text-slate-400">-</span>) },
  ];

  return (
    <>
      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 animate-slide-up">
          <Link to="/outlet" className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-navy-700">
            <Icon name="arrow-left" className="text-[11px]" /> Daftar outlet
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">{o.name}</h1>
            <StatusBadge status={o.status} />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {o.code} - {terr?.name} - {o.owner}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(own || can('outlet.kelola')) && o.status === 'Aktif' && (
            <Button variant="secondary" icon="pencil" onClick={() => navigate(`/outlet/${o.id}/edit`)}>
              Ubah
            </Button>
          )}
          {own && o.status === 'Aktif' && (
            <>
              <Button variant="secondary" icon="marker" onClick={() => navigate(`/kunjungan/baru?outlet=${encodeURIComponent(o.id)}`)}>
                Catat Kunjungan
              </Button>
              <Button icon="receipt" onClick={() => navigate(`/penjualan/baru?outlet=${o.id}`)}>
                Buat Transaksi
              </Button>
            </>
          )}
        </div>
      </div>

      {o.status === 'Diarsipkan' && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-100/70 p-4 text-sm text-slate-600 animate-fade-in">
          <Icon name="archive" className="mt-0.5 text-slate-500" />
          <p>Outlet ini diarsipkan{o.archivedAt ? ` pada ${fmtDate(o.archivedAt)}` : ''}. Tidak dapat digunakan untuk transaksi baru, tetapi seluruh riwayat transaksi dan pembayaran tetap tersimpan.</p>
        </div>
      )}

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card padding={false} className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Total Transaksi</p>
          <p className="mt-1 text-lg font-extrabold text-slate-900">{rupiah(totalTrx)}</p>
          <p className="text-xs text-slate-500">{validSales.length} transaksi valid</p>
        </Card>
        <Card padding={false} className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Total Piutang</p>
          <p className={cx('mt-1 text-lg font-extrabold', totalPiutang > 0 ? 'text-rose-600' : 'text-emerald-600')}>{rupiah(totalPiutang)}</p>
          <p className="text-xs text-slate-500">Total pembayaran tercatat {rupiah(totalBayar)}</p>
        </Card>
        <Card padding={false} className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Kunjungan</p>
          <p className="mt-1 text-lg font-extrabold text-slate-900">{myVisits.length} kali</p>
          <p className="text-xs text-slate-500">{myVisits.filter((v) => v.result === 'Berhasil Menjual').length} berhasil menjual</p>
        </Card>
      </div>

      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'overview', label: 'Overview', icon: 'eye' },
          { key: 'sales', label: 'Riwayat Penjualan', count: mySales.length },
          { key: 'payments', label: 'Riwayat Pembayaran', count: myPay.length },
          { key: 'receivables', label: 'Piutang', count: myRec.filter((r) => r.remaining > 0).length },
          { key: 'visits', label: 'Riwayat Kunjungan', count: myVisits.length },
        ]}
      />

      {tab === 'overview' && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader icon="shop" title="Informasi outlet" />
            <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
              <KV label="Nama toko">{o.name}</KV>
              <KV label="Nama pemilik">{o.owner}</KV>
              <KV label="Nomor telepon">
                <a href={`tel:${o.phone}`} className="text-navy-700 hover:underline">{o.phone}</a>
              </KV>
              <KV label="Tanggal pendaftaran">{fmtDate(o.registeredAt)}</KV>
              <KV label="Alamat lengkap" className="sm:col-span-2">{o.address}</KV>
              <KV label="Koordinat">{o.lat.toFixed(6)}, {o.lng.toFixed(6)}</KV>
              <KV label="Wilayah">{terr?.name ?? '-'}</KV>
              <KV label="Catatan">{o.notes || '-'}</KV>
              {o.photoId && <div className="sm:col-span-2"><dt className="mb-2 text-xs font-semibold text-slate-500">Foto outlet</dt><dd><a href={outletPhotoUrl(o.photoId)} target="_blank" rel="noreferrer"><img src={outletPhotoUrl(o.photoId)} alt={`Foto ${o.name}`} className="h-24 w-24 rounded-xl border border-slate-200 object-cover" /></a></dd></div>}
            </dl>
          </Card>
          <div className="space-y-5">
            <Card>
              <CardHeader icon="user" title="Salesman penanggung jawab" />
              <div className="flex items-center gap-3">
                <Avatar name={sm?.name ?? '?'} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">{sm?.name ?? '-'}</p>
                  <p className="text-xs text-slate-500">{sm?.phone}</p>
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-500">Satu outlet hanya memiliki satu salesman penanggung jawab.</p>
            </Card>
            <Card padding={false} className="overflow-hidden">
              <div className="p-5 pb-3">
                <CardHeader icon="location-pin" title="Lokasi outlet" />
              </div>
              <LeafletMap markers={[{ id: o.id, lat: o.lat, lng: o.lng, label: o.name, sub: o.address, color: o.status === 'Aktif' ? 'navy' : 'slate' }]} center={[o.lat, o.lng]} zoom={15} height={220} />
            </Card>
          </div>
        </div>
      )}

      {tab === 'sales' && (
        <DataTable
          rows={mySales}
          columns={saleCols}
          rowKey={(s) => s.id}
          mobileTitle={(s) => s.no}
          mobileSubtitle={(s) => fmtDateTime(s.ts)}
          mobileBadge={(s) => <StatusBadge status={s.status} />}
          searchFields={(s) => `${s.no} ${prodSummary(s)} ${s.status}`}
          searchPlaceholder="Cari no. transaksi atau produk..."
          onRefresh={() => {}}
          emptyTitle="Belum ada penjualan"
          emptyDesc="Transaksi ke outlet ini akan tercatat di sini."
        />
      )}
      {tab === 'payments' && (
        <DataTable
          rows={myPay}
          columns={payCols}
          rowKey={(p) => p.id}
          mobileTitle={(p) => rupiah(p.amount)}
          mobileSubtitle={(p) => `${p.no} - ${fmtDateTime(p.ts)}`}
          mobileBadge={(p) => <Badge tone={p.kind === 'PENJUALAN' ? 'primary' : 'info'}>{PAY_KIND[p.kind]}</Badge>}
          searchFields={(p) => `${p.no} ${p.saleNo} ${p.method}`}
          searchPlaceholder="Cari no. pembayaran atau referensi..."
          onRefresh={() => {}}
          emptyTitle="Belum ada pembayaran"
          emptyDesc="Pembayaran dari outlet ini akan tercatat di sini."
        />
      )}
      {tab === 'receivables' && (
        <DataTable
          rows={myRec}
          columns={recCols}
          rowKey={(r) => r.id}
          mobileTitle={(r) => r.saleNo}
          mobileSubtitle={(r) => fmtDate(r.date)}
          mobileBadge={(r) => <StatusBadge status={r.status === 'Sebagian' ? 'Dibayar Sebagian' : r.status === 'Belum Dibayar' ? 'Belum Lunas' : r.status} label={r.status} />}
          searchFields={(r) => `${r.saleNo} ${r.status}`}
          searchPlaceholder="Cari no. transaksi..."
          onRefresh={() => {}}
          emptyTitle="Tidak ada piutang"
          emptyDesc="Outlet ini tidak memiliki piutang."
        />
      )}
      {tab === 'visits' && (
        <DataTable
          rows={myVisits}
          columns={visitCols}
          rowKey={(v) => v.id}
          mobileTitle={(v) => v.result}
          mobileSubtitle={(v) => fmtDateTime(v.ts)}
          mobileBadge={(v) => <StatusBadge status={v.result} />}
          searchFields={(v) => `${v.result} ${v.note}`}
          searchPlaceholder="Cari hasil atau catatan..."
          onRefresh={() => {}}
          emptyTitle="Belum ada kunjungan"
          emptyDesc="Kunjungan salesman ke outlet ini akan muncul di sini."
        />
      )}
      <p className="sr-only">{angka(0)}{qtyLabel(0)}</p>
    </>
  );
}
