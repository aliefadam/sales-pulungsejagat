import { createElement, useEffect, useRef } from 'react';

type BrowserLocationElement = HTMLElement & {
  position?: GeolocationPosition | null;
  error?: GeolocationPositionError | null;
};

export function needsBrowserLocationControl(): boolean {
  return typeof window !== 'undefined'
    && 'HTMLGeolocationElement' in window
    && typeof navigator !== 'undefined'
    && /Edg(?:A|iOS)?\//i.test(navigator.userAgent);
}

export function BrowserLocationControl({ onPosition, onError, className, label }: {
  onPosition: (position: GeolocationPosition) => void;
  onError: (error: GeolocationPositionError) => void;
  className?: string;
  label: string;
}) {
  const ref = useRef<BrowserLocationElement | null>(null);
  useEffect(() => {
    const control = ref.current;
    if (!control) return;
    const handleLocation = () => {
      if (control.position) onPosition(control.position);
      else if (control.error) onError(control.error);
    };
    control.addEventListener('location', handleLocation);
    return () => control.removeEventListener('location', handleLocation);
  }, [onPosition, onError]);

  return createElement('geolocation', {
    ref,
    className: className ?? 'inline-block rounded-xl bg-navy-900 px-5 py-3 text-sm font-semibold text-white',
    'aria-label': label,
    accuracymode: 'precise',
    lang: 'id',
  });
}
