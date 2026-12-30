import { useEffect, useRef, useState } from 'react';
import { BrandMark } from './BrandMark';
import { Button, Card } from './ui';

export function NetworkStatus() {
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const [checking, setChecking] = useState(false);
  const probeSequence = useRef(0);

  const check = async () => {
    const sequence = ++probeSequence.current;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    setChecking(true);
    try {
      await fetch(`/pwa-status.txt?t=${Date.now()}`, { cache: 'no-store', signal: controller.signal });
      if (sequence === probeSequence.current) setOffline(false);
    } catch {
      if (sequence === probeSequence.current) setOffline(true);
    } finally {
      window.clearTimeout(timeout);
      if (sequence === probeSequence.current) setChecking(false);
    }
  };

  useEffect(() => {
    const onOffline = () => { probeSequence.current += 1; setChecking(false); setOffline(true); };
    const onOnline = () => { void check(); };
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    const interval = window.setInterval(() => { if (document.visibilityState === 'visible') void check(); }, 30000);
    void check();
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(interval);
      probeSequence.current += 1;
    };
  }, []);

  if (!offline) return null;

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-50 px-5" role="alert" aria-live="assertive">
      <Card className="w-full max-w-sm text-center shadow-xl" padding>
        <div className="mb-5 flex justify-center"><BrandMark size="lg" /></div>
        <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-rose-50 text-rose-600" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 8.8a15 15 0 0 1 20 0M5.5 12.4a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0M12 20h.01"/><path d="M3 3 21 21"/></svg>
        </span>
        <h1 className="text-xl font-extrabold text-navy-950">Internet tidak tersedia</h1>
        <p className="my-3 text-sm leading-relaxed text-slate-500">Periksa koneksi atau kuota internet Anda. Data aplikasi memerlukan sambungan ke server.</p>
        <Button block loading={checking} onClick={() => { void check(); }}>Coba lagi</Button>
      </Card>
    </div>
  );
}
