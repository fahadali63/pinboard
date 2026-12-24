import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret!'; process.env.GOOGLE_CLIENT_ID = 'cid'; process.env.GOOGLE_CLIENT_SECRET = 'cs';
const g = await import('../server/lib/google.ts');

/** Answers Google's addresses from a table, and lists what was asked. */
async function withGoogle(answers: Record<string, unknown>, fn: (asked: { url: string; init?: RequestInit }[]) => Promise<void>) {
  const real = globalThis.fetch, asked: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    asked.push({ url: String(u), init });
    const hit = Object.entries(answers).find(([k]) => String(u).includes(k));
    return hit ? Response.json(hit[1]) : Response.json({}, { status: 404 });
  }) as typeof fetch;
  try { await fn(asked); } finally { globalThis.fetch = real; }
}

test('the saved Google sign-in opens only for its owner, unchanged', () => {
  const box = g.seal('refresh', 'me');
  assert.ok(!Buffer.from(box, 'base64url').toString().includes('refresh'));
  assert.equal(g.unseal(box, 'me'), 'refresh');
  assert.equal(g.unseal(box, 'you'), null);
  assert.equal(g.unseal(`${box.slice(0, 20)}${box[20] === 'A' ? 'B' : 'A'}${box.slice(21)}`, 'me'), null);
  assert.equal(g.unseal('x', 'me'), null);
});

test('Google is asked for read-only events and never for the text of email', () => {
  const u = new URL(g.authUrl('st', 'https://x/api/google/callback'));
  assert.deepEqual([u.host, u.searchParams.get('state'), u.searchParams.get('access_type')], ['accounts.google.com', 'st', 'offline']);
  const scopes = u.searchParams.get('scope')!;
  assert.match(scopes, /calendar\.events\.readonly/); assert.match(scopes, /gmail\.metadata/);
  assert.doesNotMatch(scopes, /gmail\.(readonly|modify|send)|mail\.google\.com/);
});

test('events keep all-day days as days, and skip cancelled ones', () => withGoogle({ '/events': { items: [
  { summary: 'Standup', start: { dateTime: '2026-12-24T09:00:00+05:00' }, end: { dateTime: '2026-12-24T09:15:00+05:00' } },
  { start: { date: '2026-12-25' }, end: { date: '2026-12-26' } }, { status: 'cancelled', start: { date: '2026-12-25' } },
] } }, async (asked) => {
  const e = await g.events('t', new Date('2026-12-24T10:00:00Z'));
  assert.deepEqual(e.map((x) => [x.title, x.start, x.allDay]), [['Standup', '2026-12-24T09:00:00+05:00', false], ['Busy', '2026-12-25', true]]);
  assert.equal(new URL(asked[0].url).searchParams.get('timeMin'), '2026-12-23T10:00:00.000Z');
}));

test('tasks from every list, soonest first, undated last', () => withGoogle({ '/users/@me/lists': { items: [{ id: 'a', title: 'Home' }, { id: 'b', title: 'Work' }] }, '/lists/a/tasks': { items: [{ id: '1', title: 'Later' }, { id: '2', title: 'Soon', due: '2026-12-25T00:00:00.000Z' }, { id: '3', title: ' ' }] }, '/lists/b/tasks': { items: [{ id: '4', title: 'First', due: '2026-12-20T00:00:00.000Z' }] } }, async () => {
  assert.deepEqual((await g.tasks('t')).map((t) => [t.title, t.due, t.listName]), [['First', '2026-12-20', 'Work'], ['Soon', '2026-12-25', 'Home'], ['Later', null, 'Home']]);
}));

test('email: starred always, important only for a week, each once', () => {
  const now = new Date('2026-12-24T10:00:00Z');
  const msg = (id: string, from: string, days: number) => ({ id, threadId: `t${id}`, internalDate: String(now.getTime() - days * 864e5), payload: { headers: [{ name: 'Subject', value: `S${id}` }, { name: 'FROM', value: from }] } });
  return withGoogle({ 'labelIds=STARRED': { messages: [{ id: 'm1' }, { id: 'm2' }] }, 'labelIds=IMPORTANT': { messages: [{ id: 'm2' }, { id: 'm3' }, { id: 'm4' }] }, '/m1?': msg('m1', '"Sana K" <s@x.com>', 40), '/m2?': msg('m2', '<b@x.com>', 1), '/m3?': msg('m3', 'Bank <n@x.com>', 9), '/m4?': msg('m4', 'Ali <a@x.com>', 2) }, async (asked) => {
    assert.deepEqual((await g.mail('t', now)).map((m) => [m.id, m.from, m.starred]), [['m2', 'b@x.com', true], ['m4', 'Ali', false], ['m1', 'Sana K', true]]);
    assert.ok(asked.filter((a) => a.url.includes('?format=')).every((a) => a.url.includes('format=metadata')));
  });
});
