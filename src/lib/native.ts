// What the Android app adds: things shared from other apps, the home screen widget and the fingerprint reader.
// The Java side is android/app/src/main/java/app/netlify/pinboardai/PinboardPlugin.java.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Reminder } from '../../shared/types';
import { go, openCapture, setState, state, toast, useStore } from './store';
import { isAndroid } from './platform';

type FromPhone = { open?: string; title?: string; text?: string; files?: { path: string; name: string; mime: string }[]; skipped?: number };
type Plugin = {
  take(): Promise<FromPhone>;
  widget(o: { items: string }): Promise<void>;
  bioReady(): Promise<{ ready: boolean; saved: boolean }>;
  bioSave(o: { secret: string }): Promise<void>;
  bioRead(): Promise<{ secret: string }>;
  bioClear(): Promise<void>;
  addListener(e: 'incoming', fn: () => void): Promise<PluginListenerHandle>;
};
// Never return this from an async function: a plugin answers to `then`, so awaiting it never ends.
const phone = registerPlugin<Plugin>('Pinboard');

async function receive() {
  const x = await phone.take();
  if (x.open === 'add') { openCapture(); return; }
  if (x.open) { go(x.open); return; }
  if (!x.text && !x.title && !x.files?.length) { if (x.skipped) toast("That file couldn't be opened. It may be over 25 MB, or the other app did not allow it."); return; }
  const files = await Promise.all((x.files ?? []).map(async (f) => new File([await (await fetch(Capacitor.convertFileSrc(f.path))).blob()], f.name, { type: f.mime })));
  setState({ incoming: { title: x.title ?? '', text: x.text ?? '', files, skipped: x.skipped ?? 0 }, capture: false, search: false });
}

const upNext = (rs: Reminder[]) => rs.filter((r) => r.due_at && !r.completed_at && !r.parent_id && !r.habit).sort((a, b) => a.due_at!.localeCompare(b.due_at!)).slice(0, 12).map((r) => ({ id: r.id, title: r.title, at: Date.parse(r.due_at!), day: r.all_day }));

let on = false;
/** Call once, when the data is ready. */
export function startNative() {
  if (!isAndroid || on) return;
  on = true;
  const get = () => void receive().catch((e) => { console.warn('share', e); toast("Couldn't open what was shared. Try again."); });
  void phone.addListener('incoming', get);
  get();
  let last = '';
  const show = () => { const items = JSON.stringify(upNext(state().reminders)); if (items !== last) { last = items; void phone.widget({ items }).catch((e) => console.warn('widget', e)); } };
  useStore.subscribe((a, b) => { if (a.reminders !== b.reminders) show(); });
  show();
}

// ── Fingerprint or face, for locked notes. The phone keeps the notes password, sealed by its secure hardware. ──

export const bio = {
  state: async () => (isAndroid ? phone.bioReady().catch(() => ({ ready: false, saved: false })) : { ready: false, saved: false }),
  save: (secret: string) => phone.bioSave({ secret }),
  /** The notes password, or null when it was cancelled or not recognised. */
  read: async () => { try { return (await phone.bioRead()).secret; } catch { return null; } },
  clear: async () => { if (isAndroid) await phone.bioClear().catch(() => undefined); },
};
