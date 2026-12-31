// Small note actions used outside the editor, kept apart so the editor loads only when a note opens.
import type { Note } from '../../../shared/types';
import { createReminder, go, saveSettings, state, toast } from '../../lib/store';
import { createPassword, isUnlocked, unlock } from '../../lib/crypto';
import { bio } from '../../lib/native';
import { prompt } from '../ui';

export const tomorrowAt = () => { const d = new Date(); const [h, m] = (state().profile.settings.defaultTime ?? '09:00').split(':').map(Number); d.setDate(d.getDate() + 1); d.setHours(h, m, 0, 0); return d.toISOString(); };
export const remindAbout = (n: Note) => { const r = createReminder({ title: n.title || 'Note', note_id: n.id, due_at: tomorrowAt() }); go(`reminders?open=${r.id}`); };

/** Fingerprint or face, where the person turned it on. */
export async function openWithFinger(): Promise<boolean> {
  const check = state().profile.settings.lockCheck;
  if (!check || !(await bio.state()).saved) return false;
  const p = await bio.read();
  if (!p) return false;
  if (await unlock(p, check)) return true;
  // The password was changed on another device.
  await bio.clear();
  toast('The notes password has changed. Type the new one.');
  return false;
}

/** Asks for the notes password, or lets the person make one the first time. */
export async function ensureKey(): Promise<boolean> {
  if (isUnlocked()) return true;
  const check = state().profile.settings.lockCheck;
  if (!check) {
    const a = await prompt({ title: 'Make a notes password', text: 'One password opens all your locked notes. It never leaves your device, so nobody can reset it for you.', secret: true, placeholder: 'At least 4 characters', ok: 'Next' });
    if (!a) return false;
    if (a.length < 4) { toast('Use at least 4 characters.'); return false; }
    const b = await prompt({ title: 'Type it once more', secret: true, ok: 'Set password' });
    if (b === null) return false;
    if (a !== b) { toast("Those didn't match. Try again."); return false; }
    saveSettings({ lockCheck: await createPassword(a) });
    return true;
  }
  if (await openWithFinger()) return true;
  const p = await prompt({ title: 'Notes password', secret: true, ok: 'Unlock' });
  if (!p) return false;
  if (await unlock(p, check)) return true;
  toast('Wrong password.');
  return false;
}
