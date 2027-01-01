import { useEffect, useLayoutEffect } from 'react';
import axios from 'axios';
import { useData } from '../hooks/useData';
import { applyAccent, normalizeAccent } from '../lib/accent';
import { cacheData, getSessionRaw, KEYS } from '../lib/storage';
import type { Settings } from '../types';

export function AccentTheme() {
  const settings = useData<Settings>(KEYS.settings);
  const accentColor = normalizeAccent(settings[0]?.accentColor);

  useLayoutEffect(() => { applyAccent(accentColor); }, [accentColor]);

  const userId = getSessionRaw()?.userId;
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const response = await axios.get<{ data: Record<string, Settings[]> }>('/api/data', { params: { collection: KEYS.settings } });
        if (active) cacheData(KEYS.settings, response.data.data[KEYS.settings] ?? []);
      } catch { /* Keep the last known theme when offline. */ }
    };
    const onVisible = () => { void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    const interval = window.setInterval(() => { void refresh(); }, 60000);
    return () => { active = false; document.removeEventListener('visibilitychange', onVisible); window.clearInterval(interval); };
  }, [userId]);
  return null;
}
