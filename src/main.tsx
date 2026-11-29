import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { registerSW } from './lib/device';
import { useStore } from './lib/store';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import './styles.css';

async function start() {
  // Dev only: /?demo=board|reminders|note|capture|dates&theme=light|dark|amoled loads sample data for mockups.
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('demo')) {
    (window as unknown as { __demo: boolean }).__demo = true;
    (await import('./dev/demo')).seedDemo(new URLSearchParams(location.search));
  }
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
}
start();

if (import.meta.env.PROD) registerSW();
// Dev only: lets the browser console inspect state.
if (import.meta.env.DEV) (window as unknown as { __store: typeof useStore }).__store = useStore;
