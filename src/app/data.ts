// Figures several screens share: what is due today, what is next, which date is coming.
import { useMemo } from 'react';
import type { Reminder } from '../../shared/types';
import { allDayItems, daysBetween, nextOccurrence, resolveDates, type DayItem, type Ymd } from '../../shared/dates';
import { localParts } from '../../shared/time';
import { tzNow, useStore } from '../lib/store';
import { dayDiff, isOverdue, isToday, startOfDay } from '../lib/format';
import { useTick } from './ui';

export const byDue = (a: Reminder, b: Reminder) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9') || b.priority - a.priority || a.sort - b.sort || a.created_at.localeCompare(b.created_at);

export function useToday() {
  const reminders = useStore((s) => s.reminders);
  const tick = useTick();
  return useMemo(() => {
    const top = reminders.filter((r) => !r.parent_id);
    const open = top.filter((r) => !r.completed_at).sort(byDue);
    const today = open.filter((r) => isToday(r.due_at) && !isOverdue(r));
    const overdue = open.filter(isOverdue);
    const done = top.filter((r) => isToday(r.completed_at));
    const next = open.find((r) => r.due_at && !r.all_day && Date.parse(r.due_at) >= Date.now()) ?? null;
    const week = startOfDay(); week.setDate(week.getDate() - ((week.getDay() + 6) % 7));
    const weekDone = top.filter((r) => r.completed_at && Date.parse(r.completed_at) >= week.getTime()).length;
    const dueToday = today.length + overdue.length;
    return { open, today, overdue, done, next, weekDone, dueToday, total: dueToday + done.length };
  }, [reminders, tick]);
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
