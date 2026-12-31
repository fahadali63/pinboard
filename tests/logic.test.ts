// Run with: npm test  (Node 24 runs TypeScript directly)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateLines, evaluate } from '../src/lib/math.ts';
import ICAL from 'ical.js';
import { nextDue, latestDue, describeRepeat } from '../shared/recur.ts';
import { localIsoNow, localIsoToUtc, localParts } from '../shared/time.ts';
import { buildIcs, type FeedReminder } from '../shared/ics.ts';
import type { Repeat } from '../shared/types.ts';
import { ruleDate, allDayItems, nextOccurrence, resolveDates } from '../shared/dates.ts';
import { textToDoc, docToPlain, appendChecklistItems, notePreview, hashtags } from '../shared/doc.ts';
import { cleanActions } from '../server/lib/assistant.ts';

const val = (r: unknown) => (r as { value?: string } | null)?.value ?? null;

test('math notes', () => {
  assert.equal(val(evaluateLines(['12 * 4 ='])[0]), '48');
  assert.equal(val(evaluateLines(['12 x 450 ='])[0]), '5,400');
  assert.equal(evaluate('max(3, 9) + 1'), 10);
  assert.deepEqual(evaluateLines(['rent = 1,200', 'food = 300', 'rent + food =']).map(val), [null, null, '1,500']);
  assert.deepEqual(evaluateLines(['electric bill = 80', 'electric bill * 2 =']).map(val), [null, '160']);
  assert.equal(evaluate('20% of 150'), 30);
  assert.equal(evaluate('2^10'), 1024);
  assert.deepEqual(evaluateLines(['Groceries', 'buy eggs =']), [null, null]);
  assert.equal(evaluate('alert(1)'), null);
  const one = (l: string) => val(evaluateLines([l])[0]);
  // With words in front, the way people write in a khata note
  for (const [l, v] of [['Bilal: 470+620+4140-500=', '4,730'], ['Bilal : 470 + 620 =', '1,090'], ['Lunch 500+200=', '700'], ['Room 3 5+5=', '10'], ['Bilal - 470+620=', '1,090'], ['Ali (2 days) 300 x 2 =', '600'],
    ['Rs 500 + Rs 200 =', 'Rs 700'], ['Rs. 1,500 - 300/- =', 'Rs 1,200'], ['500 rupees + 200 =', '700'], ['1,00,000 + 50,000 =', '150,000'], ['۵۰۰ + ۲۰۰ =', '700'], ['$12 + 3 =', '$15'], ['5+5=', '10'], ['5 + 5 = ', '10'], ['(2+3)*4=', '20'], ['-5+3=', '-2']]) assert.equal(one(l), v, l);
  for (const l of ['3 apples + 2 =', 'chai =', 'Bilal: 500 =', '5+5= 10', 'a = b', '12:30 =', 'meeting 10:30-11:30 =', '=']) assert.equal(one(l), null, l);
  // An answer kept in the note does not break the lines below it
  assert.deepEqual(evaluateLines(['total = 5 + 5 = 10', 'total * 2 =']).map(val), [null, '20']);
  assert.deepEqual(evaluateLines(['rent = Rs 9,000', 'food = Rs 1,000', 'rent + food =']).map(val), [null, null, '10,000']);
});

test('repeating reminders keep local wall time', () => {
  const tz = 'Asia/Karachi';
  const d = localIsoToUtc('2026-11-29T09:00', tz)!;
  assert.equal(d.toISOString(), '2026-11-29T04:00:00.000Z');
  assert.equal(nextDue(d.toISOString(), { freq: 'daily' }, tz, d)!.toISOString(), '2026-11-30T04:00:00.000Z');
  assert.equal(localParts(nextDue(localIsoToUtc('2026-11-27T09:00', tz)!.toISOString(), { freq: 'weekdays' }, tz, new Date('2026-11-27T05:00Z'))!, tz).wd, 1);
  assert.equal(nextDue(localIsoToUtc('2027-01-31T10:00', tz)!.toISOString(), { freq: 'monthly' }, tz, new Date('2027-01-31T06:00Z'))!.toISOString().slice(0, 10), '2027-02-28');
  const ny = 'America/New_York';
  assert.equal(localParts(nextDue(localIsoToUtc('2027-03-13T09:00', ny)!.toISOString(), { freq: 'daily' }, ny, new Date('2027-03-13T15:00Z'))!, ny).hh, 9);
  assert.equal(describeRepeat({ freq: 'weekly', days: [1, 4] }), 'Weekly on Mon and Thu');
});

test('dates', () => {
  assert.deepEqual(ruleDate({ m: 5, nth: 2, wd: 0 }, 2027), { y: 2027, m: 5, d: 9 });
  const items = allDayItems([{ id: 'x', title: 'Birthday', type: 'birthday', date: '1999-03-14', yearly: true, know_year: true, notes: null, alerts: null, created_at: '' }], resolveDates({}));
  assert.deepEqual(nextOccurrence(items.find((i) => i.id === 'x')!, { y: 2026, m: 11, d: 28 }), { y: 2027, m: 3, d: 14 });
});

test('documents and card previews', () => {
  const doc = textToDoc('Groceries\n- [ ] milk\n- [x] eggs\n- bread #home');
  assert.equal(docToPlain(doc), 'Groceries\n[ ] milk\n[x] eggs\nbread #home');
  assert.equal(docToPlain(appendChecklistItems(doc, ['onions'])), 'Groceries\n[ ] milk\n[x] eggs\n[ ] onions\nbread #home');
  assert.deepEqual(notePreview(doc).checklist, [{ text: 'milk', done: false }, { text: 'eggs', done: true }]);
  assert.deepEqual(hashtags(docToPlain(doc)), ['home']);
});

test('actions sent back by the app are sanitised', () => {
  const out = cleanActions([
    { type: 'create_reminder', title: 'x'.repeat(999), due_local: '2026-12-01T09:00', priority: 9, list_name: 'Groceries' },
    { type: 'query_reminders' },
    { type: 'drop_tables' },
    { type: 'create_note', due_local: 'tomorrow; drop', checklist_items: ['a', 2] },
  ]);
  assert.equal(out.length, 2);
  assert.equal(out[0].title!.length, 300);
  assert.equal(out[0].priority, null);
  assert.equal(out[1].due_local, null);
  assert.deepEqual(out[1].checklist_items, ['a', '2']);
  assert.deepEqual(cleanActions('nope'), []);
});

test('older Dates settings carry over and couple days follow who you celebrate', () => {
  const st = resolveDates({ keepsake: { relationship: 'wife', herName: 'Sara', myName: 'Ali' } } as never);
  assert.equal(st.partner, 'wife');
  assert.equal(st.partnerName, 'Sara');
  const ids = allDayItems([], st).map((i) => i.id);
  assert.ok(ids.includes('sp:wife'));
  assert.ok(!ids.includes('sp:husband'));
  const none = allDayItems([], resolveDates({ dates: { partner: 'none' } } as never)).map((i) => i.id);
  assert.ok(!none.includes('sp:valentine'));
  assert.ok(none.includes('sp:mothers'));
});

test('garbled model answers are caught', async () => {
  const { looksSane } = await import('../server/lib/assistant.ts');
  assert.equal(looksSane({ reply: '', actions: [{ type: 'create_reminder', title: 'Call the bank' }] } as never), true);
  assert.equal(looksSane({ reply: '', actions: [{ type: 'create_reminder', title: 'Call the bank, due_local: 2026-11-30T17:00 - wait' }] } as never), false);
});

test('stray characters from another script are caught', async () => {
  const { looksSane } = await import('../server/lib/assistant.ts');
  assert.equal(looksSane({ reply: '', actions: [{ type: 'create_reminder', title: 'Call the bank\u0DBA' }] } as never, 'remind me to call the bank'), false);
  assert.equal(looksSane({ reply: '', actions: [{ type: 'create_reminder', title: 'Ammi ki dawai' }] } as never, 'remind me Ammi ki dawai'), true);
});

test('calendar feed: repeats map to RRULE and events fold correctly', async () => {
  const { buildIcs, rrule } = await import('../shared/ics.ts');
  assert.equal(rrule({ freq: 'weekly', days: [1, 3] }), 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE');
  assert.equal(rrule({ freq: 'weekdays' }), 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR');
  assert.equal(rrule({ freq: 'monthly', interval: 2 }), 'RRULE:FREQ=MONTHLY;INTERVAL=2');
  const ics = buildIcs({ name: 'Pinboard', host: 'x', reminders: [{ id: '1', title: 'Pay rent, flat; 2', due_at: '2026-12-01T05:00:00Z', all_day: false, repeat: { freq: 'monthly' } }], dates: [{ id: 'd', title: 'Mum', type: 'birthday', date: '1968-12-04', yearly: true }] });
  assert.ok(ics.includes('SUMMARY:Pay rent\\, flat\\; 2'));
  assert.match(ics, /DTSTART:20261201T050000Z/);
  assert.match(ics, /DTSTART;VALUE=DATE:19681204\r\nDTEND;VALUE=DATE:19681205/);
  assert.ok(ics.split('\r\n').every((l) => l.length <= 75));
});

test('calendar import: private and non-https addresses are refused', async () => {
  const { safeCalendarUrl, eventsBetween } = await import('../server/functions/calendar-events.ts');
  for (const bad of ['http://example.com/a.ics', 'https://127.0.0.1/a.ics', 'https://169.254.169.254/latest', 'https://localhost/x', 'https://10.0.0.5/x']) {
    await assert.rejects(safeCalendarUrl(bad));
  }
  const ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:a\r\nSUMMARY:Standup\r\nDTSTART:20261201T090000Z\r\nDTEND:20261201T091500Z\r\nRRULE:FREQ=DAILY;COUNT=5\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
  const ev = eventsBetween(ics, new Date('2026-12-02T00:00:00Z'), new Date('2026-12-04T00:00:00Z'), { name: 'Work' });
  assert.deepEqual(ev.map((e) => e.start), ['2026-12-02T09:00:00.000Z', '2026-12-03T09:00:00.000Z']);
});

// ── Clock changes and repeats ──

const NY = 'America/New_York';
const at = (local: string, tz: string) => localIsoToUtc(local, tz)!;
const next = (local: string, r: Repeat, tz: string, now: string) => { const d = nextDue(at(local, tz).toISOString(), r, tz, at(now, tz)); return d && localIsoNow(tz, d); };

test('a time skipped by a clock change moves forward, never to the day before', () => {
  assert.equal(localIsoNow(NY, at('2027-03-14T02:30', NY)), '2027-03-14T03:30');
  assert.equal(localIsoNow('Europe/Berlin', at('2027-03-28T02:30', 'Europe/Berlin')), '2027-03-28T03:30');
  assert.equal(localIsoNow('America/Santiago', at('2026-09-06T00:00', 'America/Santiago')), '2026-09-06T01:00');
  assert.equal(localIsoNow('Australia/Lord_Howe', at('2026-10-04T02:10', 'Australia/Lord_Howe')), '2026-10-04T02:40');
});

test('a time that happens twice is the first one', () => {
  assert.equal(at('2026-11-01T01:30', NY).toISOString(), '2026-11-01T05:30:00.000Z');
  assert.equal(at('2026-10-25T02:30', 'Europe/Berlin').toISOString(), '2026-10-25T00:30:00.000Z');
  assert.equal(at('2027-04-04T02:30', 'Australia/Sydney').toISOString(), '2027-04-03T15:30:00.000Z');
});

test('ordinary times are right all year, on both sides of UTC', () => {
  for (const tz of [NY, 'Europe/Berlin', 'Asia/Karachi', 'Australia/Sydney', 'Pacific/Auckland', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'America/Santiago', 'Africa/Casablanca']) {
    for (let d = Date.UTC(2026, 0, 1, 12); d < Date.UTC(2028, 0, 1); d += 864e5) {
      const local = new Date(d).toISOString().slice(0, 16);
      assert.equal(localIsoNow(tz, at(local, tz)), local, tz);
    }
  }
});

test('catching up counts from the original date and time', () => {
  assert.equal(next('2027-01-31T10:00', { freq: 'monthly' }, 'UTC', '2027-03-01T00:00'), '2027-03-31T10:00');
  assert.equal(next('2024-02-29T10:00', { freq: 'yearly' }, 'UTC', '2027-06-01T00:00'), '2028-02-29T10:00');
  assert.equal(next('2027-03-10T02:30', { freq: 'daily' }, NY, '2027-03-20T12:00'), '2027-03-21T02:30');
  assert.equal(localIsoNow('UTC', latestDue('2027-01-31T10:00:00Z', { freq: 'monthly' }, 'UTC', new Date('2027-04-01T00:00Z'))), '2027-03-31T10:00');
});

test('repeats ignored for a long time still catch up', () => {
  const due = '2026-01-01T00:15:00.000Z', now = new Date('2028-06-01T10:20:00Z');
  assert.equal(nextDue(due, { freq: 'hourly' }, 'UTC', now)!.toISOString(), '2028-06-01T11:15:00.000Z');
  assert.equal(latestDue(due, { freq: 'hourly' }, 'UTC', now).toISOString(), '2028-06-01T10:15:00.000Z');
  assert.equal(latestDue(due, { freq: 'hourly', until: '2026-01-02' }, 'UTC', now).toISOString(), '2026-01-02T23:15:00.000Z');
  assert.equal(nextDue(due, { freq: 'hourly', until: '2026-01-02' }, 'UTC', now), null);
});

test('weekly repeats keep their days', () => {
  assert.equal(next('2027-01-06T09:00', { freq: 'weekly', days: [1, 3, 5] }, NY, '2027-01-06T09:00'), '2027-01-08T09:00');
  assert.equal(next('2027-01-06T09:00', { freq: 'weekly', days: [1, 3, 5] }, NY, '2027-01-08T09:00'), '2027-01-11T09:00');
  assert.equal(next('2027-01-04T09:00', { freq: 'weekly', days: [0, 1], interval: 2 }, NY, '2027-01-04T09:00'), '2027-01-17T09:00');
  assert.equal(next('2027-01-04T09:00', { freq: 'weekly', interval: 3 }, NY, '2027-02-01T09:00'), '2027-02-15T09:00');
  assert.equal(next('2027-01-02T09:00', { freq: 'weekdays' }, NY, '2027-01-02T09:00'), '2027-01-04T09:00');
});

// ── The calendar feed, read back the way a calendar app does ──

/** The first `n` times of the only reminder in a feed: a plain date when it is all day. */
function read(ics: string, n: number) {
  const cal = new ICAL.Component(ICAL.parse(ics));
  for (const tz of cal.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz);
  const ev = new ICAL.Event(cal.getFirstSubcomponent('vevent')!);
  const show = (t: InstanceType<typeof ICAL.Time>) => (t.isDate ? t.toString() : t.toJSDate().toISOString());
  if (!ev.isRecurring()) return [show(ev.startDate)];
  const it = ev.iterator(), out: string[] = [];
  for (let t; out.length < n && (t = it.next());) out.push(show(t));
  return out;
}
const feed = (local: string, tz: string, repeat: Repeat | null, all_day = false, title = 'Test') => buildIcs({ name: 'Pinboard', host: 'x', tz, dates: [], reminders: [{ id: '1', title, due_at: at(local, tz).toISOString(), all_day, repeat } satisfies FeedReminder] });
/** What Pinboard itself says, step by step. */
function app(local: string, tz: string, r: Repeat, n: number, all_day = false) {
  const due = at(local, tz), out = [due];
  for (let d; out.length < n && (d = nextDue(due.toISOString(), r, tz, out.at(-1)!));) out.push(d);
  return out.map((d) => (all_day ? localIsoNow(tz, d).slice(0, 10) : d.toISOString()));
}

test('calendar feed: an all-day reminder is on the right day everywhere', () => {
  for (const tz of ['Australia/Sydney', 'Pacific/Auckland', 'Asia/Karachi', 'UTC', NY, 'Pacific/Pago_Pago']) {
    for (const time of ['00:00', '09:00', '23:00']) assert.deepEqual(read(feed(`2027-01-10T${time}`, tz, null, true), 1), ['2027-01-10'], tz);
  }
});

test('calendar feed: repeats keep their time and day after a clock change', () => {
  const cases: [string, string, Repeat][] = [
    ['2027-03-10T09:00', NY, { freq: 'daily' }],
    ['2027-01-04T02:00', 'Asia/Karachi', { freq: 'weekly', days: [1] }],
    ['2026-10-01T18:00', 'Europe/Berlin', { freq: 'weekdays' }],
    ['2026-09-25T08:00', 'Australia/Sydney', { freq: 'daily', interval: 2 }],
    ['2026-01-15T07:30', 'Africa/Casablanca', { freq: 'monthly' }],
    ['2027-03-13T20:15', NY, { freq: 'hourly', interval: 5 }],
  ];
  for (const [local, tz, r] of cases) assert.deepEqual(read(feed(local, tz, r), 40), app(local, tz, r, 40), `${tz} ${r.freq}`);
});

test('calendar feed: the time zone is described for five years ahead', () => {
  const ics = feed('2027-03-10T09:00', NY, { freq: 'daily' });
  assert.match(ics, /DTSTART;TZID=America\/New_York:20270310T090000\r\n/);
  assert.match(ics, /BEGIN:DAYLIGHT\r\nDTSTART:20270314T020000\r\nTZOFFSETFROM:-0500\r\nTZOFFSETTO:-0400\r\n/);
  assert.match(ics, /BEGIN:STANDARD\r\nDTSTART:20311102T020000\r\nTZOFFSETFROM:-0400\r\nTZOFFSETTO:-0500\r\n/);
  assert.equal(ics.match(/BEGIN:VTIMEZONE/g)!.length, 1);
  assert.ok(!feed('2027-03-10T09:00', NY, null).includes('VTIMEZONE')); // one time only: UTC is enough
  assert.match(feed('2027-03-10T09:00', NY, null), /DTSTART:20270310T140000Z/);
  // A time zone this server does not know must not break the whole feed.
  const odd = buildIcs({ name: 'P', host: 'x', tz: 'Mars/Base', dates: [], reminders: [{ id: '1', title: 'A', due_at: '2027-01-01T09:00:00Z', all_day: false, repeat: { freq: 'daily' } }] });
  assert.match(odd, /DTSTART:20270101T090000Z/);
});

test('calendar feed: a repeat includes its last day', () => {
  for (const tz of [NY, 'Asia/Karachi', 'Australia/Sydney']) {
    for (const time of ['00:30', '20:00']) {
      const r: Repeat = { freq: 'daily', until: '2027-02-03' }, local = `2027-02-01T${time}`;
      assert.equal(read(feed(local, tz, r), 9).length, 3, `${tz} ${time}`);
      assert.deepEqual(read(feed(local, tz, r), 9), app(local, tz, r, 9));
      assert.deepEqual(read(feed(local, tz, r, true), 9), ['2027-02-01', '2027-02-02', '2027-02-03']);
    }
  }
  assert.match(feed('2027-02-01T09:00', NY, { freq: 'daily', until: '2027-02-03' }, true), /UNTIL=20270203\r\n/);
});

test('calendar feed: every 2 weeks with a Sunday agrees with the app', () => {
  const r: Repeat = { freq: 'weekly', days: [0, 1], interval: 2 };
  assert.deepEqual(read(feed('2027-01-03T09:00', NY, r), 12), app('2027-01-03T09:00', NY, r, 12));
});

test('calendar feed: the end of a short month counts as the 29th, 30th or 31st', () => {
  for (const d of ['29', '30', '31']) {
    assert.deepEqual(read(feed(`2027-01-${d}T09:00`, NY, { freq: 'monthly' }), 14), app(`2027-01-${d}T09:00`, NY, { freq: 'monthly' }, 14), d);
    assert.deepEqual(read(feed(`2027-01-${d}T09:00`, NY, { freq: 'monthly' }, true), 14), app(`2027-01-${d}T09:00`, NY, { freq: 'monthly' }, 14, true), d);
  }
  assert.deepEqual(read(feed('2026-12-30T09:00', NY, { freq: 'monthly', interval: 2 }), 14), app('2026-12-30T09:00', NY, { freq: 'monthly', interval: 2 }, 14));
  const ends: Repeat = { freq: 'monthly', until: '2028-02-28' }; // before 29 February 2028
  assert.deepEqual(read(feed('2027-01-30T09:00', NY, ends), 20), app('2027-01-30T09:00', NY, ends, 20));
  assert.deepEqual(read(feed('2028-02-29T09:00', NY, { freq: 'yearly' }), 6), app('2028-02-29T09:00', NY, { freq: 'yearly' }, 6));
  const born = buildIcs({ name: 'P', host: 'x', reminders: [], dates: [{ id: 'd', title: 'Sara', type: 'birthday', date: '2000-02-29', yearly: true }] });
  assert.deepEqual(read(born, 5), ['2000-02-29', '2001-02-28', '2002-02-28', '2003-02-28', '2004-02-29']);
});

test('calendar feed: long titles fold by bytes and never inside a character', () => {
  const title = `${'a'.repeat(62)}${'\u{1F389}'.repeat(30)} ${'\u0627\u062F\u0648\u06CC\u0627\u062A '.repeat(20).trim()}`;
  const ics = feed('2027-01-10T09:00', 'UTC', null, false, title);
  for (const line of ics.split('\r\n')) {
    assert.ok(Buffer.byteLength(line) <= 75, line);
    assert.doesNotThrow(() => encodeURIComponent(line), line); // throws on half a character
  }
  assert.equal(new ICAL.Event(new ICAL.Component(ICAL.parse(ics)).getFirstSubcomponent('vevent')!).summary, title);
});

test('one-off dates far ahead are found', () => {
  const item = (date: string, yearly: boolean, know_year = true) => allDayItems([{ id: 'x', title: 'Trip', type: 'other', date, yearly, know_year, notes: null, alerts: null, created_at: '' }], resolveDates({})).find((i) => i.id === 'x')!;
  const today = { y: 2026, m: 12, d: 14 };
  assert.deepEqual(nextOccurrence(item('2029-05-02', false), today), { y: 2029, m: 5, d: 2 });
  assert.deepEqual(nextOccurrence(item('2029-05-02', true), today), { y: 2029, m: 5, d: 2 });
  assert.deepEqual(nextOccurrence(item('2027-05-02', false), today), { y: 2027, m: 5, d: 2 });
  assert.equal(nextOccurrence(item('2025-05-02', false), today), null);
});
