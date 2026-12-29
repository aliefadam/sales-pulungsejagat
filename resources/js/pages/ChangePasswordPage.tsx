import { useState, type FormEvent } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { Button, Card, CardHeader, Icon, PageHeader, useToast } from '../components/ui';
import { Field, TextInput } from '../components/forms';
import { errorText } from '../hooks/useData';
import { setSessionRaw } from '../lib/storage';
import { postWithFreshCsrf } from '../lib/csrf';

function PasswordField({ label, value, onChange, autoComplete, error }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  error?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <Field label={label} required error={error}>
      <div className="relative">
        <TextInput
          leftIcon="lock"
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          className="pr-11"
          error={!!error}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={`${visible ? 'Sembunyikan' : 'Tampilkan'} ${label.toLowerCase()}`}
          aria-pressed={visible}
          className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-navy-700"
        >
          <Icon name={visible ? 'eye-crossed' : 'eye'} className="text-[15px]" />
        </button>
      </div>
    </Field>
  );
}

export default function ChangePasswordPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!currentPassword) nextErrors.currentPassword = 'Password saat ini wajib diisi.';
    if (newPassword.length < 8) nextErrors.newPassword = 'Password baru minimal 8 karakter.';
    if (newPassword && newPassword === currentPassword) nextErrors.newPassword = 'Password baru harus berbeda dari password saat ini.';
    if (confirmation !== newPassword) nextErrors.newPassword_confirmation = 'Konfirmasi password tidak sesuai.';
    if (Object.keys(nextErrors).length) return setErrors(nextErrors);

    setSaving(true);
    setErrors({});
    try {
      await postWithFreshCsrf('/api/auth/change-password', {
        currentPassword, newPassword, newPassword_confirmation: confirmation,
      });
      setSessionRaw(null);
      navigate('/login', { replace: true });
      toast.success('Password berhasil diganti, silahkan login ulang!');
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.data?.errors) {
        const serverErrors = error.response.data.errors as Record<string, string[]>;
        setErrors(Object.fromEntries(Object.entries(serverErrors).map(([key, messages]) => [key, messages[0]])));
      } else {
        toast.error('Gagal mengganti password', errorText(error));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="Ganti Password" subtitle="Perbarui password akun Anda untuk menjaga akses tetap aman." />
      <Card className="max-w-2xl">
        <CardHeader icon="lock" title="Password akun" subtitle="Masukkan password saat ini, lalu buat password baru." />
        <form onSubmit={submit} className="space-y-5">
          <PasswordField label="Password saat ini" value={currentPassword} onChange={(value) => { setCurrentPassword(value); setErrors({}); }} autoComplete="current-password" error={errors.currentPassword} />
          <PasswordField label="Password baru" value={newPassword} onChange={(value) => { setNewPassword(value); setErrors({}); }} autoComplete="new-password" error={errors.newPassword} />
          <PasswordField label="Konfirmasi password baru" value={confirmation} onChange={(value) => { setConfirmation(value); setErrors({}); }} autoComplete="new-password" error={errors.newPassword_confirmation} />
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-5">
            <Button type="button" variant="secondary" onClick={() => navigate(-1)}>Batal</Button>
            <Button type="submit" icon="check" loading={saving}>Simpan Password</Button>
          </div>
        </form>
      </Card>
    </>
  );
}
