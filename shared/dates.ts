// Dates engine: works on plain calendar dates so it behaves the same in any timezone.
import { SPECIAL_DAYS, DEFAULT_ALERTS, EVENT_TYPES, type Alert, type DayRule, type Partner } from './dates-data.ts';
import type { KeepDate, DatesSettings, ProfileSettings } from './types.ts';
import { daysInMonth, dayNum, fromDayNum } from './time.ts';

export * from './dates-data.ts';

export type Ymd = { y: number; m: number; d: number };

export const defaultDates = (): DatesSettings => ({
  partner: 'partner',
  partnerName: '',
  myName: '',
  specialAlerts: DEFAULT_ALERTS.map((a) => ({ ...a })),
  dateAlerts: DEFAULT_ALERTS.map((a) => ({ ...a })),
  disabledSpecial: SPECIAL_DAYS.filter((s) => s.off).map((s) => s.id),
  enabledSpecial: [],
});

/** Reads settings.dates, falling back to the older settings.keepsake shape. */
export function resolveDates(settings?: ProfileSettings | null): DatesSettings {
  const cur = settings?.dates;
  const old = (settings as { keepsake?: Record<string, unknown> } | undefined)?.keepsake;
  const fromOld: Partial<DatesSettings> = old ? {
    partner: ({ gf: 'girlfriend', wife: 'wife', both: 'partner' } as Record<string, Partner>)[String(old.relationship)] ?? 'partner',
    partnerName: String(old.herName ?? ''), myName: String(old.myName ?? ''),
    ...(Array.isArray(old.specialAlerts) ? { specialAlerts: old.specialAlerts as Alert[] } : {}),
    ...(Array.isArray(old.dateAlerts) ? { dateAlerts: old.dateAlerts as Alert[] } : {}),
    ...(Array.isArray(old.disabledSpecial) ? { disabledSpecial: old.disabledSpecial as string[] } : {}),
    ...(Array.isArray(old.enabledSpecial) ? { enabledSpecial: old.enabledSpecial as string[] } : {}),
  } : {};
  return { ...defaultDates(), ...fromOld, ...(cur ?? {}) };
}

const hijriFmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
const hijriCache = new Map<string, Ymd>();
/** First day in Gregorian year `y` that falls on Hijri month `m`, day `d`. */
function hijriDate(m: number, d: number, y: number): Ymd {
  const key = `${y}-${m}-${d}`;
  let hit = hijriCache.get(key);
  if (!hit) {
    for (let n = dayNum(y, 1, 1); n < dayNum(y + 1, 1, 1); n++) {
      const p = Object.fromEntries(hijriFmt.formatToParts(new Date(n * 864e5)).map((x) => [x.type, x.value]));
      if (+p.month === m && +p.day === d) { hit = fromDayNum(n); break; }
    }
    hit ??= { y, m: 1, d: 1 };
    hijriCache.set(key, hit);
  }
  return { y: hit.y, m: hit.m, d: hit.d };
}

export function ruleDate(rule: DayRule, y: number): Ymd {
  if (rule.hijri) return hijriDate(rule.m, rule.d ?? 1, y);
  if (rule.d) return { y, m: rule.m, d: Math.min(rule.d, daysInMonth(y, rule.m)) };
  const wd = rule.wd ?? 0;
  if ((rule.nth ?? 1) > 0) {
    const firstWd = fromDayNum(dayNum(y, rule.m, 1)).wd;
    const off = (wd - firstWd + 7) % 7;
    return { y, m: rule.m, d: 1 + off + ((rule.nth ?? 1) - 1) * 7 };
  }
  const last = daysInMonth(y, rule.m);
  const lastWd = fromDayNum(dayNum(y, rule.m, last)).wd;
  return { y, m: rule.m, d: last - ((lastWd - wd + 7) % 7) };
}

export type DayItem = {
  id: string;
  kind: 'special' | 'mine';
  title: string;
  cat: string;
  key: boolean;
  enabled: boolean;
  about?: string;
  idea?: string | null;
  alerts: Alert[];
  /** original date for "mine" items: used for age / years */
  origin?: Ymd & { knowYear: boolean };
  dateFor: (y: number) => Ymd | null;
  src: KeepDate | (typeof SPECIAL_DAYS)[number];
};

export function specialEnabled(id: string, who: Partner[] | undefined, st: DatesSettings) {
  if (st.enabledSpecial.includes(id)) return true;
  if (st.disabledSpecial.includes(id)) return false;
  return !who || who.includes(st.partner);
}

export function allDayItems(dates: KeepDate[], st: DatesSettings, includeDisabled = false): DayItem[] {
  const items: DayItem[] = [];
  for (const s of SPECIAL_DAYS) {
    const on = specialEnabled(s.id, s.for, st);
    if (!on && !includeDisabled) continue;
    items.push({
      id: 'sp:' + s.id, kind: 'special', title: s.name, cat: s.cat, key: !!s.key, enabled: on,
      about: s.about, idea: s.idea, alerts: st.specialAlerts, src: s,
      dateFor: (y) => ruleDate(s.rule, y),
    });
  }
  for (const e of dates) {
    const [y0, m, d] = e.date.split('-').map(Number);
    items.push({
      id: e.id, kind: 'mine', title: e.title, cat: EVENT_TYPES[e.type]?.label ?? 'Other', key: true, enabled: true,
      idea: e.notes, alerts: e.alerts ?? st.dateAlerts, src: e,
      origin: { y: y0, m, d, knowYear: e.know_year },
      dateFor: (y) => {
        if (!e.yearly) return y === y0 ? { y: y0, m, d } : null;
        if (y < y0 && e.know_year) return null;
        return { y, m, d: Math.min(d, daysInMonth(y, m)) };
      },
    });
  }
  return items;
}

export function nextOccurrence(item: DayItem, from: Ymd): Ymd | null {
  const fromN = dayNum(from.y, from.m, from.d);
  // The date's own year too: a date that does not repeat can be years ahead.
  for (const y of [from.y, from.y + 1, item.origin?.y ?? from.y]) {
    const o = item.dateFor(y);
    if (o && dayNum(o.y, o.m, o.d) >= fromN) return o;
  }
  return null;
}

export const daysBetween = (a: Ymd, b: Ymd) => dayNum(b.y, b.m, b.d) - dayNum(a.y, a.m, a.d);

export function whenLabel(n: number) {
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n < 14) return `In ${n} days`;
  if (n < 60) return `In ${Math.round(n / 7)} weeks`;
  return `In ${Math.round(n / 30.4)} months`;
}

/** "Turns 27" / "3 years" for dates with a known year. */
export function milestoneLabel(item: DayItem, occ: Ymd) {
  if (!item.origin?.knowYear) return null;
  const n = occ.y - item.origin.y;
  if (n <= 0) return null;
  const src = item.src as KeepDate;
  if (src.type === 'birthday') return `Turns ${n}`;
  return `${n} ${n === 1 ? 'year' : 'years'}`;
}
