import type { ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { UiProvider, Icon, Button } from './components/ui';
import { NetworkStatus } from './components/NetworkStatus';
import { AuthProvider, useAuth } from './context/AuthContext';
import { useData } from './hooks/useData';
import { KEYS } from './lib/storage';
import AppLayout from './layouts/AppLayout';
import type { Perm } from './services/core';
import type { WorkSession } from './types';
import LoginPage from './pages/LoginPage';
import ChangePasswordPage from './pages/ChangePasswordPage';
import DashboardPage from './pages/DashboardPage';
import { ProdukPage, SalesmanPage, WilayahPage, PenggunaPage } from './pages/MasterPages';
import { OutletListPage, OutletFormPage, OutletDetailPage } from './pages/OutletPages';
import { StokGudangPage, PenerimaanPage, PermintaanPage, PengeluaranPage, PengembalianPage, MovementPage, StokSayaPage } from './pages/InventoryPages';
import { PenjualanPage, PenjualanBaruPage, PembayaranPage, PiutangPage } from './pages/SalesPages';
import { SetoranPage, RekonsiliasiPage, ClosingPage, FinanceClosingPage } from './pages/FinancePages';
import { AktivitasPage, KunjunganPage, KunjunganBaruPage, GpsPage, TargetPage } from './pages/FieldPages';
import { LaporanPage } from './pages/ReportsPage';
import { AuditPage, NotifikasiPage, PengaturanPage } from './pages/SystemPages';

function RequireAuth() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <AppLayout />;
}

function AccessDenied() {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center animate-fade-in">
      <span className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-rose-50 text-rose-500">
        <Icon name="lock" className="text-2xl" />
      </span>
      <p className="text-sm font-bold text-slate-800">Akses ditolak</p>
      <p className="mt-1 max-w-sm text-xs text-slate-500">Role Anda tidak memiliki izin untuk membuka halaman ini. Gunakan menu yang tersedia untuk role Anda.</p>
      <div className="mt-5">
        <Link to="/"><Button variant="secondary" size="sm" icon="home">Kembali ke Dashboard</Button></Link>
      </div>
    </div>
  );
}

function G({ perms, children }: { perms: Perm[]; children: ReactNode }) {
  const { can } = useAuth();
  return can(...perms) ? <>{children}</> : <AccessDenied />;
}

function RequireWorkActivity({ children, feature }: { children: ReactNode; feature: 'visit' | 'sales' }) {
  const { user, salesmanId } = useAuth();
  const sessions = useData<WorkSession>(KEYS.workSessions);
  if (user?.role !== 'salesman' || sessions.some((session) => session.salesmanId === salesmanId && session.status === 'Aktif')) return <>{children}</>;
  return <Navigate to={feature === 'visit' ? '/kunjungan' : '/'} replace state={{ workRequired: feature }} />;
}

function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center animate-fade-in">
      <p className="text-5xl font-extrabold text-navy-800">404</p>
      <p className="mt-2 text-sm text-slate-500">Halaman tidak ditemukan.</p>
      <div className="mt-5">
        <Link to="/"><Button variant="primary" size="sm" icon="home">Ke Dashboard</Button></Link>
      </div>
    </div>
  );
}

function LoginGate() {
  const { user } = useAuth();
  if (user) return <Navigate to="/" replace />;
  return <LoginPage />;
}

export default function App() {
  return (
    <UiProvider>
      <NetworkStatus />
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginGate />} />
            <Route element={<RequireAuth />}>
              <Route index element={<DashboardPage />} />
              <Route path="ganti-password" element={<ChangePasswordPage />} />
              <Route path="master/produk" element={<G perms={['produk.lihat']}><ProdukPage /></G>} />
              <Route path="master/salesman" element={<G perms={['salesman.lihat']}><SalesmanPage /></G>} />
              <Route path="master/wilayah" element={<G perms={['wilayah.kelola']}><WilayahPage /></G>} />
              <Route path="master/pengguna" element={<G perms={['pengguna.kelola']}><PenggunaPage /></G>} />
              <Route path="outlet" element={<G perms={['outlet.lihat', 'outlet.daftar']}><OutletListPage /></G>} />
              <Route path="outlet/baru" element={<G perms={['outlet.daftar', 'outlet.kelola']}><OutletFormPage /></G>} />
              <Route path="outlet/:id/edit" element={<G perms={['outlet.daftar', 'outlet.kelola']}><OutletFormPage /></G>} />
              <Route path="outlet/:id" element={<G perms={['outlet.lihat', 'outlet.daftar', 'outlet.kelola']}><OutletDetailPage /></G>} />
              <Route path="inventory/stok-gudang" element={<G perms={['gudang.lihat']}><StokGudangPage /></G>} />
              <Route path="inventory/penerimaan" element={<G perms={['produksi.terima']}><PenerimaanPage /></G>} />
              <Route path="inventory/permintaan" element={<G perms={['permintaan.proses', 'permintaan.catat', 'permintaan.ajukan']}><PermintaanPage /></G>} />
              <Route path="inventory/pengeluaran" element={<G perms={['pengeluaran.lihat', 'permintaan.ajukan']}><PengeluaranPage /></G>} />
              <Route path="inventory/pengembalian" element={<G perms={['pengembalian.verifikasi', 'pengembalian.ajukan']}><PengembalianPage /></G>} />
              <Route path="inventory/movement" element={<G perms={['movement.lihat']}><MovementPage /></G>} />
              <Route path="inventory/stok-saya" element={<G perms={['stok.saya']}><StokSayaPage /></G>} />
              <Route path="penjualan" element={<G perms={['penjualan.lihat', 'penjualan.catat']}><RequireWorkActivity feature="sales"><PenjualanPage /></RequireWorkActivity></G>} />
              <Route path="penjualan/baru" element={<G perms={['penjualan.catat']}><RequireWorkActivity feature="sales"><PenjualanBaruPage /></RequireWorkActivity></G>} />
              <Route path="pembayaran" element={<G perms={['pembayaran.lihat']}><PembayaranPage /></G>} />
              <Route path="piutang" element={<G perms={['piutang.lihat', 'penagihan']}><PiutangPage /></G>} />
              <Route path="setoran" element={<G perms={['setoran.lihat', 'setoran.ajukan']}><SetoranPage /></G>} />
              <Route path="rekonsiliasi" element={<G perms={['rekonsiliasi']}><RekonsiliasiPage /></G>} />
              <Route path="closing" element={<G perms={['closing', 'closing.finance']}><ClosingPage /></G>} />
              <Route path="finance-closing" element={<G perms={['closing.finance']}><FinanceClosingPage /></G>} />
              <Route path="aktivitas" element={<G perms={['aktivitas']}><AktivitasPage /></G>} />
              <Route path="kunjungan" element={<G perms={['kunjungan.catat', 'kunjungan.lihat']}><KunjunganPage /></G>} />
              <Route path="kunjungan/baru" element={<G perms={['kunjungan.catat']}><RequireWorkActivity feature="visit"><KunjunganBaruPage /></RequireWorkActivity></G>} />
              <Route path="gps" element={<G perms={['gps.lihat']}><GpsPage /></G>} />
              <Route path="target" element={<G perms={['target.kelola', 'target.lihat']}><TargetPage /></G>} />
              <Route path="laporan" element={<G perms={['laporan']}><LaporanPage /></G>} />
              <Route path="audit" element={<G perms={['audit']}><AuditPage /></G>} />
              <Route path="pengaturan" element={<G perms={['pengaturan']}><PengaturanPage /></G>} />
              <Route path="notifikasi" element={<G perms={['notifikasi']}><NotifikasiPage /></G>} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </UiProvider>
  );
}
