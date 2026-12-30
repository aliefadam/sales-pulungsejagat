import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { hydrate } from './lib/storage';

if (import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator) {
  const register = () => { navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(console.error); };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

const startupController = new AbortController();
const startupTimeout = window.setTimeout(() => startupController.abort(), 12000);
hydrate({ signal: startupController.signal }).catch(() => {}).finally(() => {
  window.clearTimeout(startupTimeout);
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
});
