import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Button, Icon, useToast, cx } from '../components/ui';
import { Field, TextInput } from '../components/forms';
import { ROLE_LABEL } from '../lib/utils';

const DEMO = [
  { role: 'superadmin', username: 'superadmin', password: 'super123', desc: 'Akses penuh seluruh modul dan pengaturan' },
  { role: 'admin', username: 'admin', password: 'admin123', desc: 'Master data, outlet, target, dan laporan' },
  { role: 'warehouse', username: 'gudang1', password: 'gudang123', desc: 'Stok gudang, penerimaan, permintaan, pengembalian' },
  { role: 'finance', username: 'finance', password: 'finance123', desc: 'Setoran, verifikasi, rekonsiliasi, piutang' },
  { role: 'supervisor', username: 'spv1', password: 'spv123', desc: 'Monitoring GPS, kunjungan, dan target' },
  { role: 'salesman', username: 'sales1', password: 'sales123', desc: 'Aktivitas lapangan, penjualan, penagihan, setoran' },
];

const FEATURES = [
  { icon: 'boxes', title: 'Inventory terkontrol', text: 'Stok gudang dan stok salesman berubah hanya setelah serah terima dikonfirmasi.' },
  { icon: 'receipt', title: 'Penjualan & piutang otomatis', text: 'Pembayaran sebagian, penagihan, dan sisa piutang dihitung otomatis.' },
  { icon: 'money-bill-wave', title: 'Setoran & rekonsiliasi', text: 'Setoran harian diverifikasi Finance dan selisih langsung terlihat.' },
  { icon: 'map-marker', title: 'Monitoring lapangan', text: 'Aktivitas, kunjungan outlet, dan target penjualan dalam satu layar.' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const toast = useToast();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!username.trim()) return setError('Username wajib diisi.');
    if (!password) return setError('Password wajib diisi.');
    setLoading(true);
    setError(null);
    setTimeout(() => {
      const r = login(username, password);
      setLoading(false);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast.success(`Selamat datang, ${r.user.name}`, `Masuk sebagai ${ROLE_LABEL[r.user.role]}`);
    }, 350);
  };

  return (
    <div className="min-h-dvh bg-slate-50 lg:grid lg:grid-cols-[1.05fr_1fr]">
      {/* Panel brand */}
      <aside className="relative hidden overflow-hidden bg-navy-950 p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full border border-white/5" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full border border-white/5" />
        <div className="relative flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-navy-900">
            <Icon name="box-check" className="text-lg" />
          </span>
          <div>
            <p className="text-base font-extrabold tracking-tight">Mahkota Distribusi</p>
            <p className="text-[11px] uppercase tracking-[0.18em] text-slate-400">Manajemen Distribusi & Penjualan</p>
          </div>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight">Kelola distribusi dari gudang sampai outlet.</h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-400">
            Satu platform untuk stok, penjualan, piutang, setoran harian, dan pemantauan salesman di lapangan.
          </p>
          <ul className="mt-8 space-y-4">
            {FEATURES.map((f) => (
              <li key={f.title} className="flex gap-3.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/10 text-emerald-300">
                  <Icon name={f.icon} className="text-[14px]" />
                </span>
                <div>
                  <p className="text-sm font-semibold">{f.title}</p>
                  <p className="text-xs leading-relaxed text-slate-400">{f.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative rounded-xl border border-white/10 bg-white/5 p-4 text-[11px] leading-relaxed text-slate-400">
          Mode prototype operasional. Seluruh data tersimpan di LocalStorage browser ini dan tidak tersinkronisasi antarperangkat. Autentikasi bersifat simulasi.
        </p>
      </aside>

      {/* Form */}
      <main className="flex min-h-dvh flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-md animate-slide-up">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-navy-900 text-white">
              <Icon name="box-check" className="text-base" />
            </span>
            <p className="text-base font-extrabold tracking-tight text-slate-900">Mahkota Distribusi</p>
          </div>
          <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">Masuk ke akun Anda</h2>
          <p className="mt-1.5 text-sm text-slate-500">Gunakan akun yang diberikan Admin atau pilih akun demo di bawah.</p>

          <form onSubmit={submit} className="mt-7 space-y-5">
            <Field label="Username" required>
              <TextInput
                leftIcon="user"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="contoh: sales1"
                autoComplete="username"
                error={!!error && !username.trim()}
              />
            </Field>
            <Field label="Password" required error={error}>
              <div className="relative">
                <TextInput
                  leftIcon="lock"
                  type={show ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  autoComplete="current-password"
                  className="pr-11"
                  error={!!error}
                />
                <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Tampilkan password">
                  <Icon name={show ? 'eye-crossed' : 'eye'} className="text-[14px]" />
                </button>
              </div>
            </Field>
            <Button type="submit" block size="lg" loading={loading} iconRight="arrow-right">
              Masuk
            </Button>
          </form>

          <div className="mt-9">
            <div className="mb-3 flex items-center gap-3">
              <span className="h-px flex-1 bg-slate-200" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Akun demo per role</span>
              <span className="h-px flex-1 bg-slate-200" />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {DEMO.map((d) => (
                <button
                  key={d.username}
                  type="button"
                  onClick={() => {
                    setUsername(d.username);
                    setPassword(d.password);
                    setError(null);
                  }}
                  className={cx('group flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-navy-300 hover:shadow-md')}
                >
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-navy-50 text-navy-700 transition group-hover:bg-navy-800 group-hover:text-white">
                    <Icon name="user" className="text-[13px]" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-slate-800">{ROLE_LABEL[d.role]}</span>
                    <span className="block truncate text-[11px] font-medium text-navy-700">
                      {d.username} / {d.password}
                    </span>
                    <span className="mt-0.5 block text-[10px] leading-snug text-slate-500">{d.desc}</span>
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-4 text-center text-[11px] text-slate-400">Klik salah satu akun untuk mengisi form otomatis.</p>
          </div>
        </div>
      </main>
    </div>
  );
}
