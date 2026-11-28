import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { registerSW } from './lib/device';
import { useStore } from './lib/store';
import './styles.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

if (import.meta.env.PROD) registerSW();
// Dev only: lets the browser console inspect state.
if (import.meta.env.DEV) (window as unknown as { __store: typeof useStore }).__store = useStore;
