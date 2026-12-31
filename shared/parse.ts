// Reads plain English on the device: "remind me to pay rent on the 1st every month at 10am".
// Used without an account, offline, and when Gemini is not set up or busy.
import { fromRomanUrdu } from './urdu.ts';
import type { Action } from './actions.ts';
import type { Repeat } from './types.ts';
import { dayNum, daysInMonth, fromDayNum, localParts, pad, ymdOf } from './time.ts';

export type ParseCtx = { tz: string; now?: Date; defaultTime?: string; lists?: string[]; notes?: string[] };

const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WD_RE = '(sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?';
const wdOf = (s: string) => WD.findIndex((d) => d.startsWith(s.toLowerCase().slice(0, 3)));
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, half: 0.5 };
const N_RE = '(\\d{1,3}|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty)';
const num = (s: string) => NUM[s.toLowerCase()] ?? Number(s);

type When = { ymd?: { y: number; m: number; d: number }; time?: { hh: number; mm: number }; repeat?: Repeat; /** The day of the month as typed, before a short month cut it. */ typed?: number; rest: string };

/** Pulls date, time and repeat phrases out of a sentence and returns what is left. */
export function readWhen(text: string, tz: string, now = new Date()): When {
  let s = ` ${text} `;
  const out: When = { rest: '' };
  const t = localParts(now, tz);
  const today = dayNum(t.y, t.m, t.d);
  const take = (re: RegExp, fn: (m: RegExpExecArray) => boolean | void) => {
    const m = re.exec(s);
    if (!m || fn(m) === false) return false;
    s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`;
    return true;
  };
  const day = (n: number) => { const { y, m, d } = fromDayNum(n); out.ymd = { y, m, d }; };
  const nextWd = (wd: number, skip = 0) => today + (((wd - t.wd + 7) % 7) || 7) + skip;
  const rx = (r: string) => new RegExp(`(?<=\\s)${r}(?=[\\s,.!?])`, 'i');

  const PART: Record<string, number> = { morning: 9, afternoon: 14, evening: 18, night: 21 };
  let guessed = false; // "at 7" was taken as the evening
  const midnight = () => { if (out.time!.hh % 12 || out.time!.mm) return false; out.time = { hh: 23, mm: 59 }; return true; };
  const part = (p: string) => {
    const h = out.time?.hh;
    if (h === undefined) out.time = { hh: PART[p], mm: 0 };
    else if (guessed && (p === 'morning' || (p === 'night' && h < 16))) { out.time!.hh = h - 12; guessed = false; } // "at 7 in the morning", "at 2 at night"
    else if (p === 'night' && midnight()) return;
    else if (p !== 'morning' && h < 12) out.time!.hh = h + 12; // "at nine in the evening"
  };

  // Repeats
  let every = '';
  take(rx('(?:every|each)\\s+weekdays?|(?:on\\s+)?weekdays'), () => { out.repeat = { freq: 'weekdays' }; })
  || take(rx(`(?:every|each)\\s+(other\\s+)?${WD_RE}s?((?:\\s*(?:,|and|&)\\s*(?:and\\s+)?${WD_RE}s?)*)`), (m) => {
    const days = [wdOf(m[2]), ...[...(m[3] ?? '').matchAll(new RegExp(WD_RE, 'gi'))].map((x) => wdOf(x[1]))];
    out.repeat = { freq: 'weekly', days: [...new Set(days)].sort(), ...(m[1] ? { interval: 2 } : {}) };
  })
  || take(rx(`(?:(?<=\\d(?:st|nd|rd|th)\\s+)of\\s+)?(?:every|each)\\s+(?:(other)|${N_RE})?\\s*(hour|day|week|month|year)s?`), (m) => {
    const freq = ({ hour: 'hourly', day: 'daily', week: 'weekly', month: 'monthly', year: 'yearly' } as const)[m[3].toLowerCase() as 'day'];
    const n = m[1] ? 2 : m[2] ? num(m[2]) : 1;
    out.repeat = { freq, ...(n > 1 ? { interval: n } : {}) };
  })
  || take(rx('(hourly|daily|weekly|monthly|yearly|annually)'), (m) => { const f = m[1].toLowerCase(); out.repeat = { freq: (f === 'annually' ? 'yearly' : f) as Repeat['freq'] }; })
  || take(rx('every\\s+(morning|afternoon|evening|night)'), (m) => {
    out.repeat = { freq: 'daily' };
    every = m[1].toLowerCase();
  });

  // "in 2 hours", "in half an hour"
  take(rx(`in\\s+(?:(half)\\s+an?|${N_RE})\\s*(minute|min|hour|hr|day|week|month)s?`), (m) => {
    const n = m[1] ? 0.5 : num(m[2]);
    const unit = m[3].toLowerCase();
    if (/^(min|hour|hr|minute)/.test(unit)) {
      const l = localParts(new Date(now.getTime() + n * (unit.startsWith('m') ? 60e3 : 3600e3)), tz);
      out.ymd = { y: l.y, m: l.m, d: l.d }; out.time = { hh: l.hh, mm: l.mm };
    } else if (unit === 'month') { const k = t.m - 1 + n; const y = t.y + Math.floor(k / 12), mo = (k % 12) + 1; out.ymd = { y, m: mo, d: Math.min(t.d, daysInMonth(y, mo)) }; }
    else day(today + n * (unit === 'week' ? 7 : 1));
  });

  // Clock times
  const clock = (h: number, mm: number, ap?: string) => {
    if (h > 23 || mm > 59 || (ap && (h > 12 || h < 1))) return false;
    if (ap) h = (h % 12) + (/^p/i.test(ap) ? 12 : 0);
    out.time = { hh: h, mm };
  };
  if (!out.time) {
    const words = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve';
    take(rx(`(?:at\\s+|by\\s+|@\\s*)?(\\d{1,2})(?:[:.](\\d{2}))?\\s*([ap])\\.?m\\.?`), (m) => clock(+m[1], +(m[2] ?? 0), m[3]))
    || take(rx('(?:at\\s+|by\\s+|@\\s*)?([01]?\\d|2[0-3]):([0-5]\\d)'), (m) => clock(+m[1], +m[2]))
    || take(rx('(?:at\\s+)?(noon|midday)'), () => clock(12, 0)) || take(rx('(?:at\\s+)?midnight'), () => clock(23, 59))
    || take(rx(`(?:at|by|@)\\s*(\\d{1,2}|${words})(?:\\s+(thirty|fifteen|o'?clock))?(?:\\s*([ap])\\.?m\\.?)?(?!(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON_RE})`), (m) => {
      const h = num(m[1]), mm = /thirty/i.test(m[2] ?? '') ? 30 : /fifteen/i.test(m[2] ?? '') ? 15 : 0;
      guessed = !m[3] && h > 0 && h <= 7;
      return clock(m[3] || h > 7 || h === 0 ? h : h + 12, mm, m[3]); // "at 5" means the afternoon, "at 9" the morning
    });
  }
  if (every) part(every);

  // Days
  if (!out.ymd) {
    take(rx('(?:the\\s+)?day after tomorrow'), () => day(today + 2))
    || take(rx('tonight'), () => { day(today); out.time ??= { hh: 20, mm: 0 }; if (!midnight() && out.time.hh < 12 && out.time.hh > 3) out.time.hh += 12; })
    || take(rx('(?:tomorrow|tmrw?|tmr)(?:\\s+(morning|afternoon|evening|night))?'), (m) => { day(today + 1); if (m[1]) part(m[1].toLowerCase()); })
    || take(/(?<=\s)(?:today|this (morning|afternoon|evening))(?!['\w])/i, (m) => { day(today); if (m[1]) part(m[1].toLowerCase()); })
    || take(rx('next week'), () => day(nextWd(1)))
    || take(rx('next month'), () => { const m = t.m === 12 ? 1 : t.m + 1; out.ymd = { y: t.m === 12 ? t.y + 1 : t.y, m, d: 1 }; })
    || take(rx('(?:this |on the )?weekend'), () => day(nextWd(6)))
    || take(rx(`(?:on\\s+)?(\\d{4})-(\\d{2})-(\\d{2})`), (m) => {
      const [y, mo, d] = [+m[1], +m[2], +m[3]];
      if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return false;
      out.ymd = { y, m: mo, d };
    })
    || take(rx(`(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON_RE}(?:,?\\s+(\\d{4}))?`), (m) => named(+m[1], m[2], m[3]))
    || take(rx(`(?:on\\s+)?${MON_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`), (m) => named(+m[2], m[1], m[3]))
    || take(rx(`(?:on\\s+)?(next\\s+|this\\s+)?${WD_RE}(?:\\s+(morning|afternoon|evening|night))?`), (m) => {
      // "He sat down", "sun cream": a bare short form counts only at the end ("gym sat").
      if (/^(sat|sun|wed|mon)$/i.test(m[0].trim()) && s.slice(m.index + m[0].length).replace(/[\s.!?]/g, '')) return false;
      day(nextWd(wdOf(m[2]))); if (m[3]) part(m[3].toLowerCase());
    })
    || take(rx('(?:on\\s+)?the\\s+(\\d{1,2})(?:st|nd|rd|th)'), (m) => {
      const d = +m[1]; if (d < 1 || d > 31) return false;
      let y = t.y, mo = t.m;
      if (d < t.d) { mo++; if (mo > 12) { mo = 1; y++; } }
      out.ymd = { y, m: mo, d: Math.min(d, daysInMonth(y, mo)) };
    });
  }
  take(rx('in the (morning|afternoon|evening)|at (night)'), (m) => part((m[1] ?? m[2]).toLowerCase()));

  function named(d: number, mon: string, y?: string) {
    const m = MONTHS.indexOf(mon.toLowerCase().slice(0, 3)) + 1;
    if (d < 1 || d > 31) return false;
    let year = y ? +y : t.y;
    if (!y && dayNum(year, m, d) < today) year++;
    out.ymd = { y: year, m, d: Math.min(d, daysInMonth(year, m)) };
    out.typed = d;
  }

  // A repeat or a bare time still needs a first day.
  if (!out.ymd && (out.repeat || out.time)) {
    const passed = (x: { hh: number; mm: number }) => x.hh * 60 + x.mm <= t.hh * 60 + t.mm;
    if (out.repeat?.days?.length) {
      let n = today;
      while (!out.repeat.days.includes(fromDayNum(n).wd) || (n === today && passed(out.time ?? { hh: 9, mm: 0 }))) n++;
      day(n);
    } else if (out.repeat?.freq === 'weekdays') {
      let n = today;
      while ([0, 6].includes(fromDayNum(n).wd) || (n === today && passed(out.time ?? { hh: 9, mm: 0 }))) n++;
      day(n);
    } else if (out.repeat?.freq === 'hourly' && !out.time) {
      const l = localParts(new Date(now.getTime() + (out.repeat.interval ?? 1) * 3600e3), tz);
      out.ymd = { y: l.y, m: l.m, d: l.d }; out.time = { hh: l.hh, mm: 0 };
    } else day(passed(out.time ?? { hh: 9, mm: 0 }) ? today + 1 : today);
  }
  out.rest = s.replace(/\s+/g, ' ').replace(/\s+([,.!?])/g, '$1').trim();
  return out;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const tidy = (s: string) => cap(s.replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '').replace(/^(?:to|that|about)\s+/i, '').replace(/\s+(?:on|at|by|to|for|and|from|starting)$/i, '').trim());
const items = (s: string) => s.split(/\s*,\s*(?:and\s+)?|\s+and\s+|\s*\n\s*/i).map((x) => tidy(x.replace(/^(?:some|a|an)\s+/i, ''))).filter(Boolean);
const same = (a: string, b: string) => a.toLowerCase().replace(/\s*list$/, '').trim() === b.toLowerCase().replace(/\s*list$/, '').trim();

export function parseCapture(raw: string, ctx: ParseCtx): Action[] {
  const said = raw.trim().replace(/[\u2018\u2019]/g, "'").replace(/\s+$/g, '');
  if (!said) return [];
  const text = said.length < 160 && !said.includes('\n') ? fromRomanUrdu(said) : said;
  const now = ctx.now ?? new Date();
  let m: RegExpExecArray | null;

  // Questions
  if (/^(what('s| is| do i have)|show|anything|do i have)\b/i.test(text) && /\b(today|tomorrow|week|overdue|due|reminders?|on)\b/i.test(text)) {
    if (/birthday|dates|anniversar/i.test(text)) return [{ type: 'upcoming_dates' }];
    return [{ type: 'query_reminders', range: /tomorrow/i.test(text) ? 'tomorrow' : /week/i.test(text) ? 'week' : /overdue|late/i.test(text) ? 'overdue' : /all/i.test(text) ? 'all' : 'today' }];
  }
  if (/^(upcoming|what('s| are)( the)?( next| upcoming)?) (dates|birthdays)/i.test(text)) return [{ type: 'upcoming_dates' }];
  if ((m = /^(?:find|search(?: for)?|where(?:'s| is| did i (?:put|write)))\s+(.+)$/i.exec(text))) return [{ type: 'search_notes', target: m[1].replace(/[?.]+$/, '') }];

  // Changes to reminders that exist
  if ((m = /^(?:done with|finished|completed|i did)\s+(.+)$/i.exec(text) ?? /^(?:mark|tick)\s+(?:off\s+)?(.+?)\s+(?:as\s+)?(?:done|off|complete)$/i.exec(text))) return [{ type: 'complete_reminder', target: tidy(m[1]) }];
  if ((m = /^(?:delete|cancel|remove)\s+(?:the\s+|my\s+)?(.+?)\s*reminder$/i.exec(text) ?? /^(?:delete|cancel)\s+(?:the\s+|my\s+)?reminder\s+(?:to\s+|about\s+|for\s+)?(.+)$/i.exec(text))) return [{ type: 'delete_reminder', target: tidy(m[1]) }];
  if ((m = /^(?:move|push|reschedule)\s+(?:the\s+|my\s+)?(.+)$/i.exec(text))) {
    const w = readWhen(m[1], ctx.tz, now);
    if (w.ymd) return [{ type: 'reschedule_reminder', target: tidy(w.rest), ...due(w, ctx) }];
  }

  // Dates to keep every year
  if ((m = /^(.+?(?:birthday|anniversary|b'?day))\s+(?:is\s+)?(?:on\s+)?(.+)$/i.exec(text)) && !/^remind/i.test(text) || (m = /^((?:birthday|anniversary)\s+of\s+\S+)\s+(?:is\s+)?(?:on\s+)?(.+)$/i.exec(text))) {
    const w = readWhen(m[2], ctx.tz, now);
    if (w.ymd && !w.rest.replace(/[,.!]/g, '')) {
      const year = /\b(19|20)\d{2}\b/.test(m[2]);
      const y = year ? w.ymd.y : 2000; // a leap year, so 29 February fits
      return [{ type: 'add_date', title: tidy(m[1].replace(/^(?:add|save|note that)\s+/i, '')), date: `${y}-${pad(w.ymd.m)}-${pad(Math.min(w.typed ?? w.ymd.d, daysInMonth(y, w.ymd.m)))}`, know_year: year, date_type: /anniv/i.test(m[1]) ? 'anniversary' : 'birthday' }];
    }
  }

  // "Add milk, eggs and bread to groceries"
  if ((m = /^(?:add|put)\s+(.+?)\s+(?:to|on|in)\s+(?:my\s+|the\s+)?([\p{L}\p{N}' -]{2,40}?)(?:\s+list)?$/iu.exec(text))) {
    const target = m[2].trim();
    const list = items(m[1]);
    const note = ctx.notes?.find((n) => same(n, target));
    if (note) return [{ type: 'append_note', target: note, checklist_items: list }];
    const known = ctx.lists?.find((l) => same(l, target));
    if (known) return list.map((title) => ({ type: 'create_reminder', title, list_name: known }));
    if (!readWhen(target, ctx.tz, now).ymd) return [{ type: 'create_note', title: cap(target), checklist_items: list }];
  }

  if ((m = /^(?:note(?: that| to self)?|write down|jot down)[:,]?\s+(.+)$/is.exec(text))) return [note(m[1])];

  // Reminders: asked for, or anything short with a day or time in it
  const asked = /^(?:please\s+)?(?:remind me|set a reminder|reminder|don'?t (?:let me )?forget|remember)\b[:,]?\s*/i.exec(text);
  if (!text.includes('\n') && (asked || text.length < 160)) {
    let body = asked ? text.slice(asked[0].length) : text;
    let priority: number | null = null, flagged: boolean | null = null, list_name: string | null = null;
    if (/\b(urgent(ly)?|high priority|important)\b/i.test(body)) { priority = 3; body = body.replace(/[,(]?\s*\b(it'?s\s+)?(urgent(ly)?|high priority|important)\b\)?/i, ' '); }
    body = body.replace(/[\s,]+$/, '');
    if (/\bflag(ged)?\b( it)?$/i.test(body)) { flagged = true; body = body.replace(/[, ]*\b(and )?flag(ged)?\b( it)?$/i, ''); }
    for (const l of ctx.lists ?? []) {
      const re = new RegExp(`\\s+(?:in|on|to)\\s+(?:my\\s+|the\\s+)?${l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s+list)?$`, 'i');
      if (re.test(body)) { list_name = l; body = body.replace(re, ''); break; }
    }
    const w = readWhen(body, ctx.tz, now);
    const title = tidy(w.rest);
    if (title && (asked || w.ymd)) {
      return [{ type: 'create_reminder', title: title.slice(0, 200), ...due(w, ctx), ...(w.repeat ? { repeat_freq: w.repeat.freq, repeat_interval: w.repeat.interval ?? null, repeat_days: w.repeat.days ?? null } : {}), priority, flagged, list_name }];
    }
  }
  return [note(said)];
}

function due(w: When, ctx: ParseCtx): Partial<Action> {
  if (!w.ymd) return {};
  const [hh, mm] = w.time ? [w.time.hh, w.time.mm] : (ctx.defaultTime ?? '09:00').split(':').map(Number);
  return { due_local: `${ymdOf(w.ymd)}T${pad(hh)}:${pad(mm)}`, all_day: !w.time };
}

function note(text: string): Action {
  const [first, ...rest] = text.trim().split('\n');
  if (first.length <= 80) return { type: 'create_note', title: cap(first.trim()), body: rest.join('\n').trim() || null };
  return { type: 'create_note', title: `${cap(first.slice(0, 60).replace(/\s+\S*$/, ''))}…`, body: text };
}
