// Figures several screens share: what is due today, what is next, which date is coming.
import { useMemo } from 'react';
import { allDayItems, daysBetween, nextOccurrence, resolveDates, type DayItem, type Ymd } from '../../shared/dates';
import { localParts } from '../../shared/time';
import { tzNow, useStore } from '../lib/store';
import { dayDiff } from '../lib/format';
import { summary } from '../lib/today';
import { useTick } from './ui';

export function useToday() {
  const reminders = useStore((s) => s.reminders);
  const tick = useTick();
  return useMemo(() => summary(reminders), [reminders, tick]);
}

export type Coming = { item: DayItem; occ: Ymd; days: number };
export function useDays() {
  const dates = useStore((s) => s.dates);
  const settings = useStore((s) => s.profile.settings);
  const day = new Date().toDateString();
  return useMemo(() => {
    const today = localParts(new Date(), tzNow());
    const set = resolveDates(settings);
    // Special days show once the person has set Dates up; their own dates always do.
    return allDayItems(dates, set).filter((i) => i.kind === 'mine' || !!settings.dates).map((item) => ({ item, occ: nextOccurrence(item, today) }))
      .filter((x): x is { item: DayItem; occ: Ymd } => !!x.occ).map((x) => ({ ...x, days: daysBetween(today, x.occ) })).sort((a, b) => a.days - b.days || Number(b.item.kind === 'mine') - Number(a.item.kind === 'mine')) as Coming[];
  }, [dates, settings, day]);
}
export const ymdDate = (o: Ymd) => new Date(o.y, o.m - 1, o.d);
export { dayDiff };
