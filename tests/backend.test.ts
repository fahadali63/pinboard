// The API end to end. Needs a MongoDB: MONGODB_URI=mongodb://127.0.0.1:27017 npm test
// Skipped when MONGODB_URI is not set.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:net';
import { generateKeyPairSync, createSign, randomBytes } from 'node:crypto';

const skip = !process.env.MONGODB_URI;
process.env.MONGODB_DB = `pinboard_test_${randomBytes(4).toString('hex')}`;
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret!';
process.env.SMTP_USER = 'pin@example.com'; process.env.SMTP_PASS = 'x'; process.env.SMTP_HOST = '127.0.0.1'; process.env.SMTP_INSECURE = 'test';
process.env.OWNER_EMAIL = 'owner@example.com';
process.env.GOOGLE_CLIENT_ID = 'cid';
delete process.env.GEMINI_API_KEY;

let smtp: Server; let mails: string[] = [];
type Fn = (r: Request) => Promise<Response>;
const fn: Record<string, Fn> = {};
const { db, closeDb } = await import('../server/lib/db.ts');

before(async () => {
  if (skip) return;
  smtp = createServer((s) => {
    let data = false, buf = '';
    s.write('220 test\r\n');
    s.on('data', (d) => {
      buf += d;
      if (data) { if (buf.includes('\r\n.\r\n')) { mails.push(buf); buf = ''; data = false; s.write('250 ok\r\n'); } return; }
      for (let i; (i = buf.indexOf('\r\n')) >= 0;) {
        const l = buf.slice(0, i).toUpperCase(); buf = buf.slice(i + 2);
        if (l.startsWith('EHLO')) s.write('250-test\r\n250 AUTH PLAIN LOGIN\r\n');
        else if (l.startsWith('AUTH')) s.write('235 ok\r\n');
        else if (l === 'DATA') { data = true; s.write('354 go\r\n'); return; }
        else if (l === 'QUIT') { s.end('221 bye\r\n'); return; }
        else s.write('250 ok\r\n');
      }
    });
    s.on('error', () => {});
  });
  await new Promise<void>((r) => smtp.listen(0, '127.0.0.1', r));
  process.env.SMTP_PORT = String((smtp.address() as { port: number }).port);
  for (const n of ['ask', 'auth', 'sync', 'files', 'me', 'push', 'calendar-feed', 'reminder-action', 'control', 'assist', 'google', 'share', 'organize']) fn[n] = (await import(`../server/functions/${n}.ts`)).default;
});
after(async () => {
  if (skip) return;
  smtp.close();
  const { MongoClient } = await import('mongodb');
  const c = await new MongoClient(process.env.MONGODB_URI!).connect();
  await c.db(process.env.MONGODB_DB).dropDatabase();
  await c.close(); await closeDb();
});

const call = async (f: string, path: string, body?: unknown, token?: string, method = body === undefined ? 'GET' : 'POST', headers: Record<string, string> = {}) => {
  const r = await fn[f](new Request(`http://localhost${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, ...(body === undefined ? {} : { body: body instanceof Uint8Array ? body as BodyInit : JSON.stringify(body) }) }));
  return { status: r.status, headers: r.headers, data: r.headers.get('content-type')?.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer()) };
};
let from = 0;
async function signIn(email: string) {
  mails = [];
  // Each from an address of its own: one address may only ask for 20 codes an hour.
  assert.equal((await call('auth', '/api/auth/email', { email }, undefined, 'POST', { 'x-real-ip': `10.0.0.${++from}`, 'x-forwarded-for': `10.0.0.${from}` })).status, 200);
  const code = /Subject: (\d{6})/.exec(mails[0])![1];
  const r = await call('auth', '/api/auth/verify', { email, code });
  assert.equal(r.status, 200);
  return { token: r.data.token as string, id: r.data.user.id as string, code };
}
const sync = async (token: string, since: number, changes: unknown[] = []) => (await call('sync', '/api/sync', { since, changes }, token)).data;
const note = (id: string, x = {}) => ({ t: 'notes', id, op: 'set', patch: { title: 'A', plain: 'a', pinned: false, created_at: 'now', ...x } });

test('sign in by code and by link, once each', { skip }, async () => {
  const a = await signIn('Ali@Example.com');
  assert.equal((await call('auth', '/api/auth/verify', { email: 'ali@example.com', code: a.code })).status, 400);
  mails = [];
  await call('auth', '/api/auth/email', { email: 'ali@example.com' });
  const link = /#signin=3?D?([\w-]+(?:=\r\n[\w-]+)?)/.exec(mails[0])![1].replace('=\r\n', '');
  const viaLink = await call('auth', '/api/auth/verify', { link });
  assert.equal(viaLink.data.user.id, a.id);
  assert.equal((await call('auth', '/api/auth/verify', { link })).status, 400);
  assert.equal((await call('me', '/api/me', undefined, a.token)).data.user.email, 'ali@example.com');
  assert.equal((await call('me', '/api/me', undefined, a.token.slice(0, -1) + (a.token.endsWith('0') ? '1' : '0'))).status, 401);
  assert.equal((await call('me', '/api/me')).status, 401);
});

test('wrong codes run out', { skip }, async () => {
  mails = [];
  await call('auth', '/api/auth/email', { email: 'guess@example.com' });
  const code = /Subject: (\d{6})/.exec(mails[0])![1];
  for (let i = 0; i < 5; i++) assert.equal((await call('auth', '/api/auth/verify', { email: 'guess@example.com', code: code === '000000' ? '111111' : '000000' })).status, 400);
  assert.equal((await call('auth', '/api/auth/verify', { email: 'guess@example.com', code })).status, 400);
});

test('email bodies that are not strings cannot reach the database as queries', { skip }, async () => {
  assert.equal((await call('auth', '/api/auth/verify', { email: { $ne: null }, code: { $ne: null } })).status, 400);
  assert.equal((await call('auth', '/api/auth/verify', { link: { $ne: null } })).status, 400);
});

/** Google sign-in tokens as Google would sign them, and the key to check them with. One key for all tests, because the server remembers it. */
let tokens: ReturnType<typeof makeTokens> | undefined;
const googleTokens = () => (tokens ??= makeTokens());
async function makeTokens() {
  const { sha256 } = await import('../server/lib/env.ts');
  const hashed = await sha256('n');
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k' } as never;
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const make = (c: object) => { const p = `${b({ alg: 'RS256', kid: 'k' })}.${b({ iss: 'https://accounts.google.com', aud: 'cid', sub: '1', email: 'g@x.com', email_verified: true, exp: Date.now() / 1000 + 60, nonce: hashed, ...c })}`; return `${p}.${createSign('RSA-SHA256').update(p).sign(privateKey).toString('base64url')}`; };
  return { jwk, b, make, hashed };
}

test('google tokens: signature, audience and nonce are checked', async () => {
  const { verifyGoogle } = await import('../server/functions/auth.ts');
  const { jwk, b, make, hashed } = await googleTokens();
  const keys = async () => [jwk];
  assert.equal((await verifyGoogle(make({}), 'n', 'cid', keys))?.email, 'g@x.com');
  for (const bad of [{ aud: 'other' }, { nonce: 'x' }, { nonce: 'n' }, { exp: 1 }, { email_verified: false }, { iss: 'evil' }]) assert.equal(await verifyGoogle(make(bad), 'n', 'cid', keys), null);
  const t = make({}).split('.');
  assert.equal(await verifyGoogle(`${t[0]}.${b({ iss: 'https://accounts.google.com', aud: 'cid', email: 'owner@example.com', email_verified: true, exp: 9e9, nonce: hashed })}.${t[2]}`, 'n', 'cid', keys), null);
});

test('google sign-in works the whole way through, as the app does it', { skip }, async () => {
  const { jwk, make } = await googleTokens();
  const real = globalThis.fetch;
  globalThis.fetch = (async () => Response.json({ keys: [jwk] })) as typeof fetch;
  try {
    const r = await call('auth', '/api/auth/google', { credential: make({ email: 'owner@example.com', name: 'Owner' }), nonce: 'n' });
    assert.equal(r.status, 200);
    assert.equal((await call('me', '/api/me', undefined, r.data.token)).status, 200);
    assert.equal((await call('auth', '/api/auth/google', { credential: make({}), nonce: 'other' })).status, 401);
  } finally { globalThis.fetch = real; }
});

test('sync merges edits by field, keeps people apart and never revives deleted rows', { skip }, async () => {
  const a = await signIn('a@example.com'), b = await signIn('b@example.com');
  let r = await sync(a.token, 0, [note('note-1'), { t: 'profile', id: 'me', op: 'set', patch: { timezone: 'Asia/Karachi', settings: { theme: 'dark' } } }]);
  assert.equal(r.rows.length, 2);
  const cur = r.cursor;
  await sync(a.token, cur, [{ t: 'notes', id: 'note-1', op: 'set', patch: { title: 'Phone' } }]);
  r = await sync(a.token, cur, [{ t: 'notes', id: 'note-1', op: 'set', patch: { pinned: true } }]);
  const n = r.rows.find((x: { id: string }) => x.id === 'note-1');
  assert.deepEqual([n.data.title, n.data.pinned], ['Phone', true]);
  assert.deepEqual((await sync(b.token, 0)).rows, []);
  await sync(b.token, 0, [{ t: 'notes', id: 'note-1', op: 'set', patch: { title: 'stolen' } }]);
  assert.equal((await sync(a.token, 0)).rows.find((x: { id: string }) => x.id === 'note-1').data.title, 'Phone');
  await sync(a.token, 0, [{ t: 'notes', id: 'note-1', op: 'del' }]);
  await sync(a.token, 0, [{ t: 'notes', id: 'note-1', op: 'set', patch: { title: 'late' } }]);
  assert.equal((await sync(a.token, 0)).rows.find((x: { id: string }) => x.id === 'note-1').deleted, true);
  await sync(a.token, 0, [note('note-1', { title: 'Undo' })]);
  const back = (await sync(a.token, 0)).rows.find((x: { id: string }) => x.id === 'note-1');
  assert.deepEqual([back.deleted, back.data.title], [undefined, 'Undo']);
  for (const bad of [[{ t: 'users', id: 'x', op: 'set', patch: {} }], [{ t: 'notes', id: 'x', op: 'set', patch: { 'a.b': 1 } }], [{ t: 'notes', id: 'x', op: 'set', patch: { $where: 1 } }], [{ t: 'notes', id: 'a:b', op: 'del' }]]) {
    assert.equal((await call('sync', '/api/sync', { since: 0, changes: bad }, a.token)).status, 400);
  }
});

test('many devices writing at once lose nothing', { skip }, async () => {
  const a = await signIn('race@example.com');
  await Promise.all(Array.from({ length: 20 }, (_, i) => sync(a.token, 0, [note(`race-${i}`), note(`race-b-${i}`)])));
  let since = 0, seen = new Set<string>();
  for (;;) { const r = await sync(a.token, since); r.rows.forEach((x: { id: string }) => seen.add(x.id)); if (!r.more) break; since = r.cursor; }
  assert.equal(seen.size, 40);
});

test('files: parts, privacy, quota and clean-up with the note', { skip }, async () => {
  const a = await signIn('f@example.com'), b = await signIn('f2@example.com');
  const big = randomBytes(4_000_000), tail = randomBytes(1234);
  assert.equal((await call('files', '/api/files/file-0001?part=0&parts=2', new Uint8Array(big), a.token, 'PUT')).status, 200);
  assert.equal((await call('files', '/api/files/file-0001', undefined, a.token)).status, 404);
  assert.equal((await call('files', '/api/files/file-0001?part=1&parts=2&mime=audio/webm&kind=audio&name=x', new Uint8Array(tail), a.token, 'PUT')).status, 200);
  const g = await call('files', '/api/files/file-0001?part=1', undefined, a.token);
  assert.ok(Buffer.from(g.data).equals(tail)); assert.equal(g.headers.get('x-parts'), '2');
  assert.equal((await call('files', '/api/files/file-0001', undefined, b.token)).status, 404);
  assert.equal((await call('me', '/api/me', undefined, a.token)).data.storage.used.audio, 4_001_234);
  assert.equal((await call('files', '/api/files/file-0002?part=0&parts=9', new Uint8Array(5), a.token, 'PUT')).status, 413);
  await sync(a.token, 0, [note('with-file', { files: ['file-0001'] })]);
  await sync(a.token, 0, [{ t: 'notes', id: 'with-file', op: 'del' }]);
  assert.equal((await call('files', '/api/files/file-0001', undefined, a.token)).status, 404);
  assert.equal(await (await db()).chunks.countDocuments({ user: a.id }), 0);
});

test('reminders are announced once, respect quiet hours, and Done moves a repeat on', { skip }, async () => {
  const { run } = await import('../server/functions/dispatch.ts');
  const { signAction } = await import('../server/lib/notify.ts');
  const a = await signIn('r@example.com');
  const now = new Date('2026-12-14T10:00:00Z');
  await sync(a.token, 0, [
    { t: 'profile', id: 'me', op: 'set', patch: { timezone: 'UTC', settings: {} } },
    { t: 'reminders', id: 'rem-00001', op: 'set', patch: { title: 'Pill', due_at: '2026-12-10T09:59:00.000Z', completed_at: null, repeat: { freq: 'daily' }, early_minutes: 0, created_at: 'x' } },
    { t: 'reminders', id: 'rem-00002', op: 'set', patch: { title: 'Old', due_at: '2026-12-10T09:00:00.000Z', completed_at: null, repeat: null, early_minutes: 0, created_at: 'x' } },
  ]);
  const { rows } = await db();
  const row = (id: string) => rows.findOne({ _id: `${a.id}:reminders:${id}` });
  await sync(a.token, 0, [{ t: 'profile', id: 'me', op: 'set', patch: { settings: { quiet: { on: true, from: '09:00', to: '11:00' } } } }]);
  await run(now); assert.equal((await row('rem-00001'))!.sent, undefined);
  await sync(a.token, 0, [{ t: 'profile', id: 'me', op: 'set', patch: { settings: {} } }]);
  await run(now);
  assert.equal((await row('rem-00001'))!.sent, '2026-12-14T09:59:00.000Z');
  assert.equal((await row('rem-00002'))!.sent, undefined);
  const exp = Math.floor(Date.now() / 1000) + 60;
  const sig = await signAction(a.id, 'rem-00001', 'complete', exp);
  assert.equal((await call('reminder-action', '/api/reminder-action', { user: a.id, id: 'rem-00001', action: 'snooze', exp, sig })).status, 403);
  const before = (await sync(a.token, 0)).cursor;
  assert.equal((await call('reminder-action', '/api/reminder-action', { user: a.id, id: 'rem-00001', action: 'complete', exp, sig })).status, 200);
  const r = (await sync(a.token, before)).rows.find((x: { rev: number }) => x.rev > before);
  assert.equal(r.data.completed_at, null); assert.ok(Date.parse(r.data.due_at) > Date.now());
});

test('calendar link works only while it is on', { skip }, async () => {
  const a = await signIn('c@example.com');
  await sync(a.token, 0, [{ t: 'reminders', id: 'rem-00009', op: 'set', patch: { title: 'Bank', due_at: '2026-12-10T09:59:00.000Z', completed_at: null, all_day: false, repeat: null, created_at: 'x' } }]);
  const { token } = (await call('calendar-feed', '/api/calendar/feed', { on: true }, a.token)).data;
  assert.match(new TextDecoder().decode((await call('calendar-feed', `/cal/${token}.ics`)).data), /SUMMARY:Bank/);
  await call('calendar-feed', '/api/calendar/feed', { on: false }, a.token);
  assert.equal((await call('calendar-feed', `/cal/${token}.ics`)).status, 404);
});

test('a browser that is signed in can sign in the desktop or Android app', { skip }, async () => {
  const a = await signIn('d@example.com');
  const secret = randomBytes(32).toString('base64url');
  const { sha256 } = await import('../server/lib/env.ts');
  assert.equal((await call('auth', '/api/auth/device', { secret })).data.waiting, true);
  assert.equal((await call('auth', '/api/auth/device', { approve: await sha256(secret) })).status, 401);
  await call('auth', '/api/auth/device', { approve: await sha256(secret) }, a.token);
  assert.equal((await call('auth', '/api/auth/device', { secret })).data.user.id, a.id);
  assert.equal((await call('auth', '/api/auth/device', { secret })).data.waiting, true);
});

test('owner tools, push addresses, CORS and deleting the account', { skip }, async () => {
  const a = await signIn('x@example.com'), o = await signIn('owner@example.com');
  assert.equal((await call('control', '/api/control', undefined, a.token)).status, 403);
  const c = await call('control', '/api/control', undefined, o.token);
  const health = (n: string) => c.data.health.find((h: { name: string }) => h.name.startsWith(n)).ok;
  assert.deepEqual([health('Database'), health('Email'), health('Capture')], [true, true, false]);
  mails = []; assert.equal((await call('control', '/api/control', { test: 'mail' }, o.token)).status, 200); assert.match(mails[0], /Email works/);
  assert.equal((await call('control', '/api/control', { test: 'mail' }, a.token)).status, 403);
  const keys = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };
  assert.equal((await call('push', '/api/push', { subscription: { endpoint: 'https://169.254.169.254/x', keys } }, a.token)).status, 400);
  assert.equal((await call('push', '/api/push', { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys } }, a.token)).status, 200);
  assert.equal((await call('assist', '/api/assist', { text: 'hi' }, a.token)).data.code, 'noai');
  const pre = await call('sync', '/api/sync', undefined, undefined, 'OPTIONS', { origin: 'app://pinboard' });
  assert.equal(pre.headers.get('access-control-allow-origin'), 'app://pinboard');
  assert.equal((await call('sync', '/api/sync', undefined, undefined, 'OPTIONS', { origin: 'https://evil.example' })).headers.get('access-control-allow-origin'), null);
  await sync(a.token, 0, [note('gone-1')]);
  assert.equal((await call('me', '/api/me', undefined, a.token, 'DELETE')).status, 200);
  assert.equal((await call('me', '/api/me', undefined, a.token)).status, 401);
  assert.equal(await (await db()).rows.countDocuments({ user: a.id }), 0);
});

test('Google: only the person who started can finish, and it can be ended', { skip }, async () => {
  const o = await signIn('owner@example.com'), a = await signIn('g@example.com');
  assert.equal((await call('google', '/api/google', undefined, o.token)).data.ready, false); // no client secret
  process.env.GOOGLE_CLIENT_SECRET = 'cs';
  const real = globalThis.fetch; let dead = false, revoked = 0;
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    const url = String(u), body = String(init?.body ?? '');
    if (url.endsWith('/revoke')) { revoked++; return Response.json({}); }
    if (url.endsWith('/token')) return dead ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : Response.json({ access_token: 'at', expires_in: 3600, ...(body.includes('authorization_code') ? { refresh_token: 'secret-refresh', scope: 'openid https://www.googleapis.com/auth/tasks', id_token: `x.${Buffer.from('{"email":"me@gmail.com"}').toString('base64url')}.x` } : {}) });
    if (url.includes('/lists?')) return Response.json({ items: [{ id: 'l', title: 'My tasks' }] });
    if (url.includes('/tasks/t1')) return Response.json({});
    if (url.includes('/tasks?')) return Response.json({ items: [{ id: 't1', title: 'Post parcel' }] });
    return Response.json({}, { status: 500 });
  }) as typeof fetch;
  try {
    assert.equal((await call('google', '/api/google', undefined, a.token)).data.ready, false); // not the owner
    assert.equal((await call('google', '/api/google/start', {}, a.token)).status, 503);
    const state = async () => new URL((await call('google', '/api/google/start', {}, o.token)).data.url).searchParams.get('state')!;
    const s1 = await state();
    process.env.ALLOWED_EMAILS = 'g@example.com';
    assert.equal((await call('google', '/api/google/finish', { code: 'c', state: s1 }, a.token)).status, 400);
    delete process.env.ALLOWED_EMAILS;
    assert.equal((await call('google', '/api/google/finish', { code: 'c', state: s1 })).status, 401);
    assert.equal((await call('google', '/api/google/finish', { code: 'c', state: s1 }, o.token)).status, 200);
    assert.equal((await call('google', '/api/google/finish', { code: 'c', state: s1 }, o.token)).status, 400);
    assert.ok(!JSON.stringify(await (await db()).google.find().toArray()).includes('secret-refresh'));
    const r = (await call('google', '/api/google', undefined, o.token)).data;
    assert.deepEqual([r.connected, r.email, r.parts, r.tasks.length, r.failed], [true, 'me@gmail.com', ['tasks'], 1, []]);
    assert.equal((await call('google', '/api/google/task', { list: 'l', id: 't1', done: true }, o.token)).status, 200);
    assert.equal((await call('google', '/api/google/task', { list: 'l', id: 't1' }, o.token)).status, 400);
    dead = true;
    assert.deepEqual((({ connected, ended }) => [connected, ended])((await call('google', '/api/google', undefined, o.token)).data), [false, true]);
    await call('google', '/api/google', undefined, o.token, 'DELETE');
    assert.equal(revoked, 1); assert.equal(await (await db()).google.countDocuments(), 0);
  } finally { globalThis.fetch = real; delete process.env.GOOGLE_CLIENT_SECRET; delete process.env.ALLOWED_EMAILS; }
  const back = await fn.google(new Request('http://localhost/api/google/callback?code=a%26b&state=s&x=1'));
  assert.deepEqual([back.status, back.headers.get('location')], [302, '/app/#/google?code=a%26b&state=s']);
});

test('the router finds every address and guards the reminder job', { skip }, async () => {
  const { route } = await import('../server/router.ts');
  const get = (path: string, headers: Record<string, string> = {}) => route(new Request(`http://localhost${path}`, { headers }));
  assert.equal((await (await get('/api/auth/config')).json()).database, true);
  for (const p of ['/api/me', '/api/files/abcdefgh1234', '/api/control']) assert.equal((await get(p)).status, 401, p);
  assert.equal((await get('/cal/short.ics')).status, 404);
  assert.equal((await get('/api/nothing')).status, 404);
  delete process.env.CRON_SECRET;
  assert.equal((await get('/api/dispatch', { authorization: 'Bearer ' })).status, 503);
  process.env.CRON_SECRET = 'cron-secret-cron-secret';
  assert.equal((await get('/api/dispatch')).status, 401);
  assert.equal((await get('/api/dispatch', { authorization: 'Bearer cron-secret-cron-secreT' })).status, 401);
  assert.equal((await get('/api/dispatch', { authorization: 'Bearer cron-secret-cron-secret' })).status, 200);
});

test('a shared list: everyone sees changes, private things stay private', { skip }, async () => {
  const people: Awaited<ReturnType<typeof signIn>>[] = []; for (const n of ['ann', 'ben', 'cal']) people.push(await signIn(`${n}@share.com`));
  const [ann, ben, cal] = people.map((p) => p.token);
  const cur = new Map<string, number>();
  const sync = async (t: string, changes: object[] = []) => { const r = await call('sync', '/api/sync', { since: 0, changes }, t); assert.equal(r.status, 200); cur.set(t, r.data.cursor); return r.data.rows as { t: string; id: string; deleted?: boolean; data?: Record<string, any> }[]; };
  const at = '2026-01-01T00:00:00.000Z';
  const rem = (id: string, list_id: string, x: object = {}) => ({ t: 'reminders', id, op: 'set', patch: { title: id, list_id, note_id: null, parent_id: null, due_at: null, completed_at: null, created_at: at, ...x } });
  const find = (rows: Awaited<ReturnType<typeof sync>>, id: string) => rows.find((r) => r.id === id);
  const live = async (t: string, id: string) => { const r = find(await sync(t), id); return r && !r.deleted ? r.data! : null; };

  await sync(ann, [{ t: 'lists', id: 'food', op: 'set', patch: { name: 'Food', color: 'green', sort: 0, created_at: at, shared: { owner: 'x', members: [] } } }, { t: 'lists', id: 'mine', op: 'set', patch: { name: 'Mine', color: 'blue', sort: 1, created_at: at } }, rem('milk', 'food', { note_id: 'secret-note' }), rem('diary', 'mine')]);
  assert.equal((await live(ann, 'food'))!.shared, undefined, 'a device cannot say who shares a list');
  await sync(ben, [{ t: 'lists', id: 'bens', op: 'set', patch: { name: 'Bens', color: 'blue', sort: 0, created_at: at } }, rem('clash', 'bens')]);

  // Inviting
  assert.equal((await call('share', '/api/share', { list: 'food' }, ben)).status, 404);
  const old = (await call('share', '/api/share', { list: 'food' }, ann)).data.token;
  const token = (await call('share', '/api/share', { list: 'food' }, ann)).data.token;
  assert.equal((await call('share', '/api/share', { look: old }, ben)).status, 404, 'a new link replaces the old one');
  const look = (await call('share', '/api/share', { look: token }, ben)).data;
  assert.deepEqual([look.name, look.by, look.inside], ['Food', 'ann', false]);
  assert.equal((await call('share', '/api/share', { join: token })).status, 401);
  assert.equal((await call('share', '/api/share', { join: token }, ben)).status, 200);
  assert.equal((await call('share', '/api/share', { join: token }, ben)).status, 200, 'joining twice is fine');
  await call('share', '/api/share', { join: token }, cal);
  assert.equal((await live(ben, 'food'))!.shared.members.length, 3);
  assert.equal((await live(ben, 'milk'))!.title, 'milk');
  assert.equal((await live(ben, 'milk'))!.note_id, null, 'a private note is not mentioned');
  assert.equal(await live(ben, 'diary'), null);
  assert.equal((await call('share', '/api/share', { list: 'food' }, ben)).status, 403);

  // Changes go both ways, field by field
  await sync(ben, [{ t: 'reminders', id: 'milk', op: 'set', patch: { completed_at: at } }, rem('eggs', 'food'), { t: 'lists', id: 'food', op: 'set', patch: { name: 'Groceries', sort: 9 } }]);
  await sync(ann, [{ t: 'reminders', id: 'milk', op: 'set', patch: { title: 'Milk, 2 litres' } }]);
  for (const t of [ann, ben, cal]) { const m = await live(t, 'milk'); assert.deepEqual([m!.title, m!.completed_at], ['Milk, 2 litres', at]); assert.ok(await live(t, 'eggs')); assert.equal((await live(t, 'food'))!.name, 'Groceries'); }
  assert.equal((await live(ann, 'food'))!.sort, 0, 'the order of lists is personal');
  assert.equal((await live(ann, 'milk'))!.note_id, 'secret-note');

  // A row someone keeps in their own list cannot be reached through a shared one
  await sync(ann, [rem('clash', 'food', { title: 'overwritten' })]);
  assert.deepEqual([(await live(ben, 'clash'))!.title, (await live(cal, 'clash'))!.title], ['clash', 'overwritten']);
  await sync(ann, [{ t: 'reminders', id: 'clash', op: 'del' }]);
  assert.ok(await live(ben, 'clash')); assert.equal(await live(cal, 'clash'), null);

  // Moving in and out, and deleting
  await sync(ann, [{ t: 'reminders', id: 'diary', op: 'set', patch: { list_id: 'food' } }]);
  assert.equal((await live(cal, 'diary'))!.title, 'diary');
  await sync(ann, [{ t: 'reminders', id: 'diary', op: 'set', patch: { list_id: 'mine' } }]);
  assert.equal(await live(cal, 'diary'), null); assert.ok(await live(ann, 'diary'));
  await sync(cal, [{ t: 'reminders', id: 'eggs', op: 'del' }]);
  assert.equal(await live(ann, 'eggs'), null);

  // Someone deleting the list on their device leaves it; the others keep everything
  await sync(cal, [{ t: 'reminders', id: 'milk', op: 'del' }, { t: 'lists', id: 'food', op: 'del' }]);
  assert.ok(await live(ann, 'milk')); assert.ok(await live(ben, 'milk')); assert.equal((await live(ann, 'food'))!.shared.members.length, 2);
  await sync(ann, [rem('tea', 'food')]);
  assert.equal(await live(cal, 'tea'), null);

  // Names and pictures follow the person, in every copy. Anything that is not a picture is dropped.
  const pic = { k: 'letters', text: 'B', color: 'blue' }, ben1 = async (t: string) => (await live(t, 'food'))!.shared.members.find((m: { id: string }) => m.id === people[1].id);
  await sync(ben, [{ t: 'profile', id: 'me', op: 'set', patch: { display_name: 'Benny', settings: { avatar: pic, theme: 'dark' } } }]);
  assert.deepEqual(await ben1(ann), { id: people[1].id, name: 'Benny', avatar: pic });
  await sync(ben, [{ t: 'profile', id: 'me', op: 'set', patch: { settings: { avatar: { k: 'photo', src: 'https://tracker.example/x.png' } } } }]);
  assert.equal((await ben1(ann)).avatar, null);

  // The owner takes someone out, then ends it for everyone
  assert.equal((await call('share', '/api/share', { leave: 'food', member: 'whoever' }, ben)).status, 403);
  await call('share', '/api/share', { join: token }, cal);
  await call('share', '/api/share', { leave: 'food', member: people[2].id }, ann);
  assert.equal(await live(cal, 'food'), null); assert.equal(await live(cal, 'tea'), null); assert.ok(await live(ben, 'tea'));
  await call('share', '/api/share', { leave: 'food' }, ann);
  assert.equal(await live(ben, 'food'), null); assert.equal(await live(ben, 'tea'), null); assert.ok(await live(ben, 'clash'));
  assert.equal((await live(ann, 'food'))!.shared, null); assert.ok(await live(ann, 'tea'));
  assert.equal((await call('share', '/api/share', { join: token }, ben)).status, 404);

  // An account that goes leaves the list with the others
  const again = (await call('share', '/api/share', { list: 'food' }, ann)).data.token;
  await call('share', '/api/share', { join: again }, ben);
  await call('me', '/api/me', undefined, ann, 'DELETE');
  assert.ok(await live(ben, 'tea')); assert.equal((await live(ben, 'food'))!.shared, null);
});

test('comments, who ticked it off, and invitations by address', { skip }, async () => {
  const people: Awaited<ReturnType<typeof signIn>>[] = []; for (const n of ['dua', 'eli', 'fay']) people.push(await signIn(`${n}@talk.com`));
  const [dua, eli, fay] = people.map((p) => p.token), at = '2026-01-01T00:00:00.000Z';
  const sync = async (t: string, changes: object[] = [], v = 3) => { const r = await call('sync', '/api/sync', { since: 0, changes, v }, t); assert.equal(r.status, 200); return r.data.rows as { t: string; id: string; deleted?: boolean; data?: Record<string, any> }[]; };
  const live = async (t: string, id: string, v = 3) => { const r = (await sync(t, [], v)).find((x) => x.id === id); return r && !r.deleted ? r.data! : null; };
  const say = (id: string, reminder_id: string, text: string, x: object = {}) => ({ t: 'comments', id, op: 'set', patch: { reminder_id, by: 'someone-else', text, created_at: at, ...x } });
  const rem = (id: string, list_id: string, x: object = {}) => ({ t: 'reminders', id, op: 'set', patch: { title: id, list_id, note_id: null, parent_id: null, due_at: null, completed_at: null, created_at: at, ...x } });
  await sync(dua, [{ t: 'lists', id: 'eid', op: 'set', patch: { name: 'Eid', color: 'green', sort: 0, created_at: at } }, { t: 'lists', id: 'own', op: 'set', patch: { name: 'Own', color: 'blue', sort: 1, created_at: at } }, rem('bangles', 'eid', { goal_id: 'g1' }), rem('secret', 'own'), { t: 'goals', id: 'g1', op: 'set', patch: { title: 'Goal', target: 3, done: 0, created_at: at } }]);

  // By address: only that person sees it, and nobody learns whether an address has an account
  const invite = (email: string, t = dua) => call('share', '/api/share', { list: 'eid', invite: email }, t);
  assert.deepEqual([(await invite('nope')).status, (await invite('dua@talk.com')).status, (await invite('eli@talk.com', eli)).status], [400, 400, 404]);
  assert.deepEqual((await invite('Eli@Talk.com')).data.ok, (await invite('nobody@talk.com')).data.ok);
  const mine = async (t: string) => (await call('share', '/api/share', { mine: true }, t)).data;
  const got = (await mine(eli)).invites; assert.deepEqual([got.length, got[0].name, got[0].by], [1, 'Eid', 'dua']);
  assert.equal((await mine(fay)).invites.length, 0);
  assert.deepEqual((await mine(dua)).sent.map((s: { email: string }) => s.email).sort(), ['eli@talk.com', 'nobody@talk.com']);
  assert.equal((await call('share', '/api/share', { accept: 'eid' }, fay)).status, 404, 'an invitation is for one address');
  await call('share', '/api/share', { list: 'eid', uninvite: 'nobody@talk.com' }, dua);
  assert.equal((await call('share', '/api/share', { accept: 'eid' }, eli)).status, 200);
  assert.deepEqual([(await mine(eli)).invites.length, (await mine(dua)).sent.length], [0, 0]);
  await invite('fay@talk.com'); await call('share', '/api/share', { decline: 'eid' }, fay);
  assert.equal(await live(fay, 'bangles'), null);

  // Comments reach the people in the list, signed by whoever wrote them
  await sync(dua, [say('c1', 'bangles', ' Red or green? '), say('c2', 'secret', 'for me')]);
  const c1 = (await live(eli, 'c1'))!; assert.deepEqual([c1.by, c1.text], [people[0].id, 'Red or green?']);
  assert.equal(await live(eli, 'c2'), null, 'not from a private list'); assert.equal(await live(fay, 'c1'), null);
  await sync(eli, [say('c1', 'bangles', 'changed'), { t: 'comments', id: 'c1', op: 'del' }, say('c3', 'bangles', 'Green')]);
  assert.equal((await live(dua, 'c1'))!.text, 'Red or green?', 'nobody changes the words of someone else'); assert.equal((await live(eli, 'c1'))!.text, 'Red or green?');
  assert.equal((await live(dua, 'c3'))!.by, people[1].id);
  await sync(eli, [{ t: 'comments', id: 'c3', op: 'del' }]); assert.equal(await live(dua, 'c3'), null);
  await sync(eli, [say('c4', 'bangles', 'x'.repeat(5000), { created_at: '2999-01-01T00:00:00.000Z' }), say('c5', 'bangles', '  ')]);
  const c4 = (await live(dua, 'c4'))!; assert.ok(c4.text.length === 1000 && Date.parse(c4.created_at) <= Date.now()); assert.equal(await live(dua, 'c5'), null);

  // Who ticked it off, and whose goal it is
  await sync(eli, [{ t: 'reminders', id: 'bangles', op: 'set', patch: { completed_at: at, done_by: people[0].id } }]);
  for (const t of [dua, eli]) assert.equal((await live(t, 'bangles'))!.done_by, people[1].id);
  assert.equal((await live(dua, 'bangles'))!.goal_id, 'g1'); assert.ok(!(await live(eli, 'bangles'))!.goal_id, 'a goal is private');
  await sync(dua, [{ t: 'reminders', id: 'bangles', op: 'set', patch: { completed_at: null } }]); assert.equal((await live(eli, 'bangles'))!.done_by, null);

  // Someone who joins later sees what was said; someone who leaves keeps nothing
  await invite('fay@talk.com'); await call('share', '/api/share', { accept: 'eid' }, fay); assert.ok(await live(fay, 'c1'));
  await call('share', '/api/share', { leave: 'eid' }, eli); assert.equal(await live(eli, 'c1'), null); assert.ok(await live(dua, 'c1'));

  // Apps from before do not know these kinds
  assert.ok(!(await sync(dua, [], 2)).some((r) => ['goals', 'comments', 'times'].includes(r.t)));
  assert.equal((await call('ask', '/api/ask', { q: 'hi' })).status, 401); assert.equal((await call('ask', '/api/ask', { q: ' ' }, dua)).status, 400);
});

test('money only goes to apps that know it', { skip }, async () => {
  const { token } = await signIn('money@example.com');
  const ask = async (v?: number, changes: object[] = []) => (await call('sync', '/api/sync', { since: 0, changes, ...(v ? { v } : {}) }, token)).data as { rows: { t: string }[]; cursor: number };
  await ask(2, [note('n1'), { t: 'people', id: 'p1', op: 'set', patch: { name: 'Bilal', phone: null, created_at: 'now' } }, { t: 'entries', id: 'e1', op: 'set', patch: { person_id: 'p1', amount: 500, note: null, day: '2026-12-31', created_at: 'now' } }, { t: 'expenses', id: 'x1', op: 'set', patch: { title: 'Chai', amount: 100, category: 'Food', day: '2026-12-31', created_at: 'now' } }]);
  assert.deepEqual((await ask()).rows.map((r) => r.t), ['notes']);
  assert.deepEqual((await ask(2)).rows.map((r) => r.t).sort(), ['entries', 'expenses', 'notes', 'people']);
});
