import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/host-grotesk';
import '@fontsource/noto-nastaliq-urdu/arabic-400.css';
import '@fontsource/noto-nastaliq-urdu/arabic-700.css';
import './tokens.css';
import './app/app.css';
import { App, Guard } from './app/App';
import { boot, setState } from './lib/store';
import { isNative } from './lib/platform';

createRoot(document.getElementById('root')!).render(<StrictMode><Guard><App /></Guard></StrictMode>);
void boot();

if (!isNative && import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').then((reg) => {
    const offer = (w: ServiceWorker | null) => { if (w && navigator.serviceWorker.controller) setState({ update: () => { w.postMessage('activate'); } }); };
    offer(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); }); });
    setInterval(() => void reg.update().catch(() => undefined), 3600e3);
  });
  let had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); had = true; });
}
