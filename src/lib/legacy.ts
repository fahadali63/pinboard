// Imports data from Keepsake v1 (keepsakeai.netlify.app), which kept everything in this browser
// under localStorage "keepsake.v1", or from its "keepsake-backup-*.json" export.
import type { KeepsakeSettings } from '../../shared/types';

export const LEGACY_KEY = 'keepsake.v1';

type V1Event = { id: string; title: string; type?: string; date: string; yearly?: boolean; knowYear?: boolean; notes?: string; reminders?: { days: number; time: string }[] };
type V1State = { events?: V1Event[]; settings?: Record<string, unknown> };

export function readLegacyLocal(): V1State | null {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as V1State;
    return s.events?.length || s.settings ? s : null;
  } catch { return null; }
}

export function mapLegacy(s: V1State) {
  const st = s.settings ?? {};
  const settings: Partial<KeepsakeSettings> = {
    ...(st.relationship ? { relationship: st.relationship as KeepsakeSettings['relationship'] } : {}),
    ...(st.herName ? { herName: String(st.herName) } : {}),
    ...(st.myName ? { myName: String(st.myName) } : {}),
    ...(Array.isArray(st.specialReminders) ? { specialAlerts: st.specialReminders as KeepsakeSettings['specialAlerts'] } : {}),
    ...(Array.isArray(st.eventReminders) ? { dateAlerts: st.eventReminders as KeepsakeSettings['dateAlerts'] } : {}),
    ...(Array.isArray(st.disabledSpecial) ? { disabledSpecial: st.disabledSpecial as string[] } : {}),
    ...(Array.isArray(st.enabledSpecial) ? { enabledSpecial: st.enabledSpecial as string[] } : {}),
  };
  const dates = (s.events ?? []).filter((e) => e.title && /^\d{4}-\d{2}-\d{2}$/.test(e.date)).map((e) => ({
    legacy_id: e.id,
    title: e.title,
    type: e.type ?? 'other',
    date: e.date,
    yearly: e.yearly ?? true,
    know_year: e.knowYear ?? true,
    notes: e.notes || null,
    alerts: e.reminders?.length ? e.reminders : null,
  }));
  return { settings, dates };
}
