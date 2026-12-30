import { useState, useSyncExternalStore } from 'react';
import { Button, Icon, Modal } from './ui';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type InstallState = { installed: boolean; prompt: InstallPromptEvent | null };
const listeners = new Set<() => void>();
const installedKey = 'pulung_sejagat_pwa_installed';

function runningAsApp() {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function savedInstall() {
  try { return localStorage.getItem(installedKey) === '1'; } catch { return false; }
}

function saveInstall(installed: boolean) {
  try {
    if (installed) localStorage.setItem(installedKey, '1');
    else localStorage.removeItem(installedKey);
  } catch { /* Installation still works when storage is unavailable. */ }
}

let state: InstallState = { installed: runningAsApp() || savedInstall(), prompt: null };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = () => state;
const update = (next: InstallState) => { state = next; listeners.forEach((listener) => listener()); };

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  saveInstall(false);
  update({ installed: false, prompt: event as InstallPromptEvent });
});
window.addEventListener('appinstalled', () => {
  saveInstall(true);
  update({ installed: true, prompt: null });
});
window.matchMedia('(display-mode: standalone)').addEventListener?.('change', () => {
  if (runningAsApp()) {
    saveInstall(true);
    update({ installed: true, prompt: null });
  }
});

function installInstructions() {
  if (!window.isSecureContext) return 'Instalasi memerlukan HTTPS. Buka alamat aplikasi yang sudah memakai HTTPS lalu coba lagi.';
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) return 'Buka menu Bagikan di Safari atau Chrome, pilih Tambahkan ke Layar Utama, lalu ketuk Tambah.';
  if (/Android/i.test(navigator.userAgent)) return 'Buka menu browser (⋮), lalu pilih Instal aplikasi atau Tambahkan ke layar utama.';
  return 'Buka menu Chrome atau Edge (⋮), lalu pilih Instal Pulung Sejagat. Jika pilihan itu belum ada, coba muat ulang halaman.';
}

export function InstallAppButton({ compact = false }: { compact?: boolean }) {
  const install = useSyncExternalStore(subscribe, snapshot);
  const [showHelp, setShowHelp] = useState(false);
  const [prompting, setPrompting] = useState(false);

  if (install.installed) return null;

  const onInstall = async () => {
    if (!install.prompt) {
      setShowHelp(true);
      return;
    }
    setPrompting(true);
    try {
      await install.prompt.prompt();
      const choice = await install.prompt.userChoice;
      if (choice.outcome === 'accepted') {
        saveInstall(true);
        update({ installed: true, prompt: null });
      } else {
        update({ installed: false, prompt: null });
      }
    } catch {
      setShowHelp(true);
    } finally {
      setPrompting(false);
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" loading={prompting} onClick={onInstall} aria-label="Unduh aplikasi Pulung Sejagat" className="shrink-0">
        {!prompting && <Icon name="download" className="text-[13px]" />}
        <span className={compact ? 'md:hidden lg:inline xl:hidden' : 'sm:hidden'}>Unduh</span>
        <span className={compact ? 'hidden xl:inline' : 'hidden sm:inline'}>Unduh Aplikasi</span>
      </Button>
      <Modal open={showHelp} onClose={() => setShowHelp(false)} title="Instal Pulung Sejagat" size="sm" footer={<Button onClick={() => setShowHelp(false)}>Mengerti</Button>}>
        <p className="text-sm leading-relaxed text-slate-600">{installInstructions()}</p>
      </Modal>
    </>
  );
}
