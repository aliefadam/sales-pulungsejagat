import { useEffect } from 'react';
import { useData } from './useData';
import { hydrate, KEYS } from '../lib/storage';
import { getSettings } from '../services/core';
import type { Settings } from '../types';

// Supervisor membaca ulang posisi dan status sesi dari server sesuai interval GPS.
export function useMonitoringRefresh(): void {
  useData<Settings>(KEYS.settings);
  const intervalMs = Math.max(10, getSettings().gpsIntervalSec) * 1000;

  useEffect(() => {
    let active = true;
    let refreshing = false;
    const refresh = async () => {
      if (!active || refreshing || document.visibilityState === 'hidden') return;
      refreshing = true;
      try {
        await hydrate();
      } catch (error) {
        console.error('Gagal memperbarui monitoring GPS.', error);
      } finally {
        refreshing = false;
      }
    };
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, intervalMs);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [intervalMs]);
}
