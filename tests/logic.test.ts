// Run with: npm test  (Node 24 runs TypeScript directly)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateLines, evaluate } from '../src/lib/math.ts';
import { nextDue, describeRepeat } from '../shared/recur.ts';
import { localIsoToUtc, localParts } from '../shared/time.ts';
import { ruleDate, allDayItems, nextOccurrence, resolveDates } from '../shared/dates.ts';
import { textToDoc, docToPlain, appendChecklistItems, notePreview, hashtags } from '../shared/doc.ts';
import { cleanActions } from '../netlify/lib/assistant.ts';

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
  assert.equal(describeRepeat({ freq: 'weekly', days: [1, 4] }), 'Weekly on Mon, Thu');
});

test('dates', () => {
  assert.deepEqual(ruleDate({ m: 5, nth: 2, wd: 0 }, 2027), { y: 2027, m: 5, d: 9 });
  const items = allDayItems([{ id: 'x', user_id: 'u', title: 'Birthday', type: 'birthday', date: '1999-03-14', yearly: true, know_year: true, notes: null, alerts: null, legacy_id: null, created_at: '' }], resolveDates({}));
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
  const { looksSane } = await import('../netlify/lib/assistant.ts');
  assert.equal(looksSane({ reply: '', actions: [{ type: 'create_reminder', title: 'Call the bank' }] } as never), true);
  assert.equal(looksSane({ reply: '', actions: [{ type: 'create_reminder', title: 'Call the bank, due_local: 2026-11-30T17:00 - wait' }] } as never), false);
});

test('stray characters from another script are caught', async () => {
  const { looksSane } = await import('../netlify/lib/assistant.ts');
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
  const { safeCalendarUrl, eventsBetween } = await import('../netlify/functions/calendar-events.ts');
  for (const bad of ['http://example.com/a.ics', 'https://127.0.0.1/a.ics', 'https://169.254.169.254/latest', 'https://localhost/x', 'https://10.0.0.5/x']) {
    await assert.rejects(safeCalendarUrl(bad));
  }
  const ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:a\r\nSUMMARY:Standup\r\nDTSTART:20261201T090000Z\r\nDTEND:20261201T091500Z\r\nRRULE:FREQ=DAILY;COUNT=5\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
  const ev = eventsBetween(ics, new Date('2026-12-02T00:00:00Z'), new Date('2026-12-04T00:00:00Z'), { name: 'Work' });
  assert.deepEqual(ev.map((e) => e.start), ['2026-12-02T09:00:00.000Z', '2026-12-03T09:00:00.000Z']);
});
