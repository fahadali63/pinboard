// Things that arrive from outside a note: shared to the installed web app, dropped on the window, or pasted.
// Everything opens in the same sheet, so nothing is saved before the person has seen it.
import { MAX_FILE } from './files';
import { setState, state } from './store';

export type Incoming = { title: string; text: string; files: File[]; skipped?: number };
export function bring(files: File[], text = '', title = '') {
  const ok = files.filter((f) => f.size <= MAX_FILE).slice(0, 10);
  if (!ok.length && !text.trim() && !title.trim() && !files.length) return;
  setState({ incoming: { title, text, files: ok, skipped: files.length - ok.length }, capture: false, search: false });
}

/** The service worker keeps what was shared until the app asks for it. */
export async function takeShared() {
  const c = await caches.open('pinboard-shared');
  const form = await (await c.match('/shared'))?.formData().catch(() => null);
  await c.delete('/shared');
  if (!form) return;
  const s = (k: string) => String(form.get(k) ?? '').trim();
  bring(form.getAll('files').filter((f): f is File => f instanceof File && f.size > 0), [s('text'), s('url')].filter((x, i, l) => x && l.indexOf(x) === i).join('\n'), s('title'));
}

const busy = () => !state().started || !!state().incoming || !!document.querySelector('dialog[open]') || state().route.path[0] === 'note';
let on = false;
/** Call once; again does nothing. */
export function listenIncoming() {
  if (on) return;
  on = true;
  addEventListener('dragover', (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  addEventListener('drop', (e: DragEvent) => { if (e.defaultPrevented || !e.dataTransfer?.files.length) return; e.preventDefault(); if (!busy()) bring([...e.dataTransfer.files]); });
  addEventListener('paste', (e: ClipboardEvent) => {
    if (busy() || (e.target as HTMLElement).closest?.('input, textarea, [contenteditable]')) return;
    const files = [...(e.clipboardData?.files ?? [])], text = e.clipboardData?.getData('text/plain') ?? '';
    if (files.length || text.trim()) bring(files, files.length ? '' : text);
  });
}
