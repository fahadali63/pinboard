// The connector Claude reads through: who gets in, what can be read, and what can be changed.
// Needs MONGODB_URI, like backend.test.ts. It uses a database of its own.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createHash, randomBytes } from 'node:crypto';

const skip = process.env.MONGODB_URI ? false : 'needs MONGODB_URI';
const SITE = 'https://board.example', BACK = 'https://claude.ai/api/mcp/auth_callback';
let route: (r: Request) => Promise<Response>, lib: typeof import('../server/lib/env.ts'), dbm: typeof import('../server/lib/db.ts');
before(async () => {
  if (skip) return;
  Object.assign(process.env, { MONGODB_DB: `pinboard_mcp_${Date.now()}`, SESSION_SECRET: 'x'.repeat(40), SITE_URL: SITE, ALLOWED_EMAILS: '', VERCEL_PROJECT_PRODUCTION_URL: '' });
  ({ route } = await import('../server/router.ts')); lib = await import('../server/lib/env.ts'); dbm = await import('../server/lib/db.ts');
});
after(async () => {
  if (skip) return;
  const { MongoClient } = await import('mongodb'), c = await new MongoClient(process.env.MONGODB_URI!).connect();
  await c.db(process.env.MONGODB_DB).dropDatabase(); await c.close(); await dbm.closeDb();
});

const http = async (path: string, o: { body?: unknown; form?: Record<string, string>; token?: string; method?: string; headers?: Record<string, string> } = {}) => {
  const r = await route(new Request(path.startsWith('http') ? path : `${SITE}${path}`, { method: o.method ?? (o.body || o.form ? 'POST' : 'GET'), headers: { ...(o.form ? { 'content-type': 'application/x-www-form-urlencoded' } : o.body ? { 'content-type': 'application/json' } : {}), ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...o.headers }, ...(o.form ? { body: new URLSearchParams(o.form).toString() } : o.body ? { body: JSON.stringify(o.body) } : {}) }));
  const t = await r.text(); let data: any = t; // Older versions of the protocol get their answer as one event.
  try { data = JSON.parse(/^event: message\ndata: (.*)$/m.exec(t)?.[1] ?? t); } catch { /* not json */ }
  return { status: r.status, headers: r.headers, data };
};
async function person(email: string) {
  const d = await dbm.db(), _id = email.split('@')[0]; await d.users.insertOne({ _id, email, session: 1, rev: 0, created_at: new Date() });
  return { id: _id, token: await lib.signSession({ _id, session: 1 }) };
}
const verifier = () => randomBytes(32).toString('base64url'), challenge = (v: string) => createHash('sha256').update(v).digest('base64url');
const register = async (uri = BACK, name = 'Claude') => (await http('/api/oauth/register', { body: { client_name: name, redirect_uris: [uri] } })).data.client_id as string;
const asking = (client_id: string, v: string, x: Record<string, string> = {}) => ({ response_type: 'code', client_id, redirect_uri: BACK, code_challenge: challenge(v), code_challenge_method: 'S256', state: 's 1', resource: `${SITE}/mcp`, ...x });
async function connect(token: string, money = true, write = false) {
  const client_id = await register(), v = verifier();
  const to = new URL((await http('/api/oauth/approve', { body: { ask: asking(client_id, v), answer: 'yes', money, write }, token })).data.to);
  const t = (await http('/api/oauth/token', { form: { grant_type: 'authorization_code', code: to.searchParams.get('code')!, client_id, redirect_uri: BACK, code_verifier: v, resource: `${SITE}/mcp` } })).data;
  return { client_id, ...t } as { client_id: string; access_token: string; refresh_token: string };
}
let n = 0;
const rpc = async (token: string, method: string, params: object = {}) => http('/mcp', { token, body: { jsonrpc: '2.0', id: ++n, method, params }, headers: { accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' } });
const use = async (token: string, name: string, args: object = {}) => { const r = await rpc(token, 'tools/call', { name, arguments: args }); const c = r.data.result; return c?.isError ? { error: c.content[0].text } : JSON.parse(c.content[0].text); };
const save = (token: string, changes: object[]) => http('/api/sync', { token, body: { since: 0, changes, v: 3 } });
const set = (t: string, id: string, patch: object) => ({ t, id, op: 'set', patch: { created_at: '2026-01-01T00:00:00.000Z', ...patch } });
const note = (id: string, title: string, text: string, x: object = {}) => set('notes', id, { title, plain: text, content: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: title }] }, { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }] }] }, labels: [], pinned: false, archived: false, trashed_at: null, locked: false, cipher: null, folder_id: null, updated_at: '2026-01-02T00:00:00.000Z', ...x });
const todo = (id: string, title: string, x: object = {}) => set('reminders', id, { title, list_id: null, note_id: null, parent_id: null, due_at: null, all_day: false, repeat: null, priority: 0, flagged: false, completed_at: null, ...x });

test('Claude finds out how to ask', { skip }, async () => {
  const r = await http('/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'initialize' } });
  assert.equal(r.status, 401);
  const where = /resource_metadata="([^"]+)"/.exec(r.headers.get('www-authenticate')!)![1]; assert.equal(where, `${SITE}/.well-known/oauth-protected-resource/mcp`);
  const p = (await http(where)).data; assert.deepEqual([p.resource, p.authorization_servers], [`${SITE}/mcp`, [SITE]]);
  const a = (await http('/.well-known/oauth-authorization-server')).data;
  assert.deepEqual([a.issuer, a.code_challenge_methods_supported, a.token_endpoint_auth_methods_supported, a.registration_endpoint], [SITE, ['S256'], ['none'], `${SITE}/api/oauth/register`]);
  assert.match((await http('/mcp', { headers: { accept: 'text/html' } })).headers.get('location')!, /settings\/apps$/);
});

test('only Claude or this computer can be given access', { skip }, async () => {
  for (const u of ['https://evil.example/cb', 'https://claude.ai.evil.example/api/mcp/auth_callback', 'https://claude.ai/other', 'http://claude.ai/api/mcp/auth_callback', 'http://localhost.evil.example/cb', 'http://a@localhost/cb', 'javascript:alert(1)', 'http://192.168.1.4/cb']) assert.equal((await http('/api/oauth/register', { body: { client_name: 'Claude', redirect_uris: [u] } })).status, 400, u);
  const c = await register(), v = verifier();
  const go = async (x: Record<string, string>) => (await http(`/api/oauth/authorize?${new URLSearchParams(asking(c, v, x))}`)).headers.get('location')!;
  assert.match(await go({}), /^https:\/\/board\.example\/app\/#\/connect\?.*client_id=/);
  assert.match(await go({ redirect_uri: 'https://evil.example/cb' }), /connect\?problem=/, 'a wrong address is never followed');
  assert.match(await go({ client_id: `${c}x` }), /connect\?problem=/);
  for (const x of [{ code_challenge_method: 'plain' }, { code_challenge: 'short' }, { response_type: 'token' }, { resource: 'https://other.example/mcp' }]) { const u = new URL(await go(x as never)); assert.equal(u.origin, 'https://claude.ai'); assert.ok(u.searchParams.get('error')); assert.equal(u.searchParams.get('state'), 's 1'); }
  // Claude Code picks a free port each time
  const mine = await register('http://localhost/callback', 'Claude <b>Code</b>'), ann = await person('port@example.com');
  const look = await http('/api/oauth/approve', { body: { ask: asking(mine, v, { redirect_uri: 'http://localhost:3118/callback' }) }, token: ann.token });
  assert.deepEqual([look.data.here, look.data.name], [true, 'Claude bCodeb']);
});

test('a yes gives one code, one use, for whoever asked', { skip }, async () => {
  const p = await person('code@example.com'), client_id = await register(), v = verifier(), ask = asking(client_id, v);
  assert.equal((await http('/api/oauth/approve', { body: { ask, answer: 'yes' } })).status, 401, 'nobody can say yes without being signed in');
  const no = new URL((await http('/api/oauth/approve', { body: { ask, answer: 'no' }, token: p.token })).data.to); assert.equal(no.searchParams.get('error'), 'access_denied');
  const code = async () => { const u = new URL((await http('/api/oauth/approve', { body: { ask, answer: 'yes' }, token: p.token })).data.to); assert.deepEqual([u.searchParams.get('state'), u.searchParams.get('iss')], ['s 1', SITE]); return u.searchParams.get('code')!; };
  const swap = (c: string, x: Record<string, string> = {}) => http('/api/oauth/token', { form: { grant_type: 'authorization_code', code: c, client_id, redirect_uri: BACK, code_verifier: v, ...x } });
  const other = await register(BACK, 'Other');
  for (const x of [{ code_verifier: verifier() }, { client_id: other }, { redirect_uri: 'https://claude.com/api/mcp/auth_callback' }, { code_verifier: '' }]) { const r = await swap(await code(), x as never); assert.deepEqual([r.status, r.data.error], [400, 'invalid_grant']); }
  const c = await code(), ok = await swap(c); assert.equal(ok.status, 200); assert.equal(ok.data.token_type, 'Bearer');
  assert.equal((await swap(c)).data.error, 'invalid_grant', 'a code works once');
});

test('access is for reading only, and ends when it should', { skip }, async () => {
  const p = await person('end@example.com'), t = await connect(p.token);
  assert.equal((await rpc(t.access_token, 'tools/list')).status, 200);
  // It is not a session: every other address turns it away. And a session does not open the connector.
  for (const [path, o] of [['/api/sync', { body: { since: 0, changes: [set('notes', 'x', { title: 'x' })] } }], ['/api/me', {}], ['/api/me', { method: 'DELETE' }], ['/api/oauth/apps', {}], ['/api/share', { body: { mine: true } }], ['/api/ask', { body: { q: 'x' } }], ['/api/push', { body: {} }]] as const) assert.equal((await http(path, { ...o, token: t.access_token } as never)).status, 401, path);
  assert.equal((await http('/api/oauth/approve', { body: { ask: asking(t.client_id, verifier()), answer: 'yes' }, token: t.access_token })).status, 401);
  for (const bad of [p.token, t.refresh_token, `${t.access_token}x`, t.access_token.split('.')[0], '']) assert.equal((await rpc(bad, 'tools/list')).status, 401);
  const [b] = t.access_token.split('.'), late = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(b, 'base64url').toString()), e: 1 })).toString('base64url');
  assert.equal((await rpc(`${late}.${await lib.hmacHex(lib.sessionSecret(), `mcp:${late}`)}`, 'tools/list')).status, 401, 'after an hour it has ended');
  assert.equal((await http('/mcp', { token: t.access_token, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' }, headers: { origin: 'https://evil.example' } })).status, 403);

  // Refreshing: the token changes each time; an old copy ends it for everyone
  const again = (r: string, c = t.client_id) => http('/api/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: r, client_id: c } });
  assert.equal((await again(t.refresh_token, await register(BACK, 'Other'))).data.error, 'invalid_grant');
  const two = (await again(t.refresh_token)).data; assert.notEqual(two.refresh_token, t.refresh_token);
  const lost = (await again(t.refresh_token)).data; assert.ok(lost.access_token, 'an answer that got lost can be asked for again');
  await (await dbm.db()).grants.updateMany({ user: p.id }, { $set: { beforeUntil: new Date(0) } });
  assert.equal((await again(t.refresh_token)).data.error, 'invalid_grant'); assert.equal((await rpc(lost.access_token, 'tools/list')).status, 401);

  // The person ends it, signs out everywhere, or the app gives it back
  const three = await connect(p.token), q = await person('other@example.com'), list = (await http('/api/oauth/apps', { token: p.token })).data.apps;
  assert.equal(list.length, 1); assert.ok(!JSON.stringify(list).includes('refresh'));
  await http('/api/oauth/apps', { token: q.token, method: 'DELETE', body: { id: list[0].id } }); assert.equal((await rpc(three.access_token, 'ping')).status, 200, 'nobody ends it for someone else');
  await http('/api/oauth/apps', { token: p.token, method: 'DELETE', body: { id: list[0].id } }); assert.equal((await rpc(three.access_token, 'ping')).status, 401);
  const four = await connect(p.token); await http('/api/oauth/revoke', { form: { token: four.refresh_token } }); assert.equal((await rpc(four.access_token, 'ping')).status, 401);
  const five = await connect(p.token); await (await dbm.db()).users.updateOne({ _id: p.id }, { $inc: { session: 1 } }); assert.equal((await rpc(five.access_token, 'ping')).status, 401);
});

test('what Claude reads, and what it never does', { skip }, async () => {
  const a = await person('ann@example.com'), b = await person('bob@example.com'), day = (d: number) => new Date(Date.now() + d * 864e5).toISOString();
  await save(a.token, [set('profile', 'me', { display_name: 'Ann', timezone: 'Asia/Karachi', settings: { limits: { Food: 1000 } } }), set('folders', 'f1', { name: 'Home', sort: 0 }), set('lists', 'l1', { name: 'Groceries', color: 'green', sort: 0 }),
    note('n1', 'Karahi', 'Two tomatoes', { folder_id: 'f1', labels: ['food'] }), note('n2', 'Bank papers', 'PIN 4321', { locked: true, content: null, cipher: 'c1ph3r', labels: [] }), note('n3', 'Thrown away', 'gone', { trashed_at: '2026-01-01T00:00:00.000Z' }), note('n4', 'Long one', 'x'.repeat(70_000)),
    todo('r1', 'Milk', { list_id: 'l1', due_at: day(-1) }), todo('r2', 'Dentist', { due_at: day(3), notes: 'bring the card' }), todo('r3', 'Old bill', { completed_at: day(-2) }), todo('r4', 'Skimmed', { parent_id: 'r1' }), todo('h1', 'Walk', { habit: true, log: ['2026-01-01'], repeat: { freq: 'daily' } }),
    set('dates', 'd1', { title: 'Zara', type: 'birthday', date: '1998-03-05', yearly: true, know_year: true, notes: null, alerts: null }), set('goals', 'g1', { title: 'Books', unit: 'books', money: false, target: 12, done: 3, step: 1, color: 'blue' }), set('times', 't1', { title: 'Thesis', day: '2026-01-05', ms: 36e5, running: null, open: false }),
    set('people', 'p1', { name: 'Bilal', phone: '+92 300 1234567' }), set('entries', 'e1', { person_id: 'p1', amount: 4500, note: 'jeep', day: '2026-01-02' }), set('expenses', 'x1', { title: 'Chai', amount: 500, category: 'Food', day: '2026-01-03', note: null, source: 'typed' })]);
  await save(b.token, [note('s1', 'Bob only', 'karahi secret'), todo('s2', 'Bob milk')]);
  const d = await dbm.db(), shot = async () => JSON.stringify(await d.rows.find({}).sort({ _id: 1 }).toArray()), before = await shot();
  const t = (await connect(a.token)).access_token;

  const raw = await rpc(t, 'tools/list'); assert.equal(raw.status, 200, JSON.stringify(raw.data)); assert.ok(raw.data.result, JSON.stringify(raw.data));
  const tools = raw.data.result.tools as { name: string; title: string; annotations: { readOnlyHint: boolean; destructiveHint: boolean } }[];
  assert.deepEqual(tools.map((x) => x.name).sort(), ['get_note', 'get_reminder', 'goals', 'habits', 'khata', 'list_notes', 'list_reminders', 'overview', 'search', 'spending', 'time_spent', 'upcoming_dates']);
  assert.ok(tools.every((x) => x.title && x.annotations.readOnlyHint && !x.annotations.destructiveHint));

  const o = await use(t, 'overview'); assert.deepEqual([o.name, o.timezone, o.notes.total, o.notes.locked, o.reminders.open, o.reminders.late, o.habits], ['Ann', 'Asia/Karachi', 3, 1, 2, 1, 1]);
  const s = await use(t, 'search', { query: 'karahi' }); assert.deepEqual(s.notes.items.map((x: { id: string }) => x.id), ['n1'], 'never the notes of someone else');
  const one = await use(t, 'get_note', { id: 'n1' }); assert.match(one.text, /^# Karahi[\s\S]*- \[x\] Two tomatoes/); assert.equal(one.folder, 'Home');
  for (const id of ['s1', 'n3', 'nope']) assert.ok((await use(t, 'get_note', { id })).error, id);
  assert.ok((await use(t, 'get_reminder', { id: 's2' })).error);
  const long = await use(t, 'get_note', { id: 'n4' }); assert.ok(long.text.length === 60_000 && long.next_offset === 60_000); assert.ok((await use(t, 'get_note', { id: 'n4', offset: 60_000 })).text.length > 9000);
  // A locked note: its title, and nothing that was in it
  const all = JSON.stringify([await use(t, 'get_note', { id: 'n2' }), await use(t, 'list_notes'), await use(t, 'search', { query: 'bank' }), await use(t, 'search', { query: '4321' })]);
  assert.ok(all.includes('Bank papers') && !all.includes('4321') && !all.includes('c1ph3r'), all); assert.equal((await use(t, 'search', { query: '4321' })).notes.total, 0);

  assert.deepEqual((await use(t, 'list_reminders', { show: 'late' })).items.map((x: { title: string; list: string }) => [x.title, x.list]), [['Milk', 'Groceries']]);
  assert.equal((await use(t, 'list_reminders', { show: 'done' })).items[0].title, 'Old bill'); assert.equal((await use(t, 'list_reminders', { limit: 1 })).next_offset, 1);
  const r1 = await use(t, 'get_reminder', { id: 'r1' }); assert.deepEqual(r1.steps, [{ title: 'Skimmed', done: false }]);
  assert.equal((await use(t, 'upcoming_dates', { within_days: 366 })).items[0].title, 'Zara'); assert.equal((await use(t, 'habits')).items[0].title, 'Walk'); assert.equal((await use(t, 'goals')).items[0].percent, 25);
  assert.equal((await use(t, 'time_spent', { from: '2026-01-01', to: '2026-01-31' })).minutes, 60);
  const k = await use(t, 'khata', { name: 'bilal' }); assert.deepEqual([k.owed_to_me, k.history[0].what], [4500, 'Lent']); assert.ok(!JSON.stringify(k).includes('1234567'), 'phone numbers stay out');
  const m = await use(t, 'spending', { month: '2026-01' }); assert.deepEqual([m.total, m.by_category[0].limit], [500, 1000]);
  assert.ok((await rpc(t, 'tools/call', { name: 'get_note', arguments: { id: '../x' } })).data.result?.isError ?? true);
  for (const name of ['create_note', 'trash_note', 'update_reminder', 'add_expense']) { const r = (await rpc(t, 'tools/call', { name, arguments: {} })).data; assert.ok(r.error || r.result.isError); }

  // Without Money, those tools are not there at all
  const less = (await connect(a.token, false)).access_token; const names = (await rpc(less, 'tools/list')).data.result.tools.map((x: { name: string }) => x.name);
  assert.ok(!names.includes('khata') && !names.includes('spending')); const r = (await rpc(less, 'tools/call', { name: 'khata', arguments: {} })).data; assert.ok(r.error || r.result.isError);
  assert.equal(await shot(), before, 'reading changed nothing');
  await http('/api/me', { token: a.token, method: 'DELETE' }); assert.equal((await rpc(t, 'ping')).status, 401); assert.equal(await d.grants.countDocuments({ user: a.id }), 0);
});

test('changing things, when that was allowed', { skip }, async () => {
  const a = await person('cat@example.com'), b = await person('dan@example.com');
  await save(a.token, [set('profile', 'me', { display_name: 'Cat', timezone: 'Asia/Karachi', settings: {} }), set('lists', 'g1', { name: 'Groceries', color: 'green', sort: 0 }), set('folders', 'fo', { name: 'Home', sort: 0 }), set('people', 'p1', { name: 'Bilal Khan', phone: null }),
    note('w1', 'Trip', 'Tent'), note('w2', 'Secret', 'x', { locked: true, content: null, cipher: 'zz' }), todo('w3', 'Gym', { list_id: 'g1', due_at: '2026-01-05T04:00:00.000Z', repeat: { freq: 'daily', interval: 1 } }), todo('w4', 'Walk', { habit: true, log: [], repeat: { freq: 'daily' } })]);
  await save(b.token, [note('o1', 'Dan only', 'mine')]);
  const t = (await connect(a.token, true, true)).access_token, d = await dbm.db(), data = async (t2: string, id: string, u = a.id) => (await d.rows.findOne({ _id: `${u}:${t2}:${id}` }))?.data as any;
  const tools = (await rpc(t, 'tools/list')).data.result.tools as { name: string; annotations: { readOnlyHint: boolean } }[]; assert.equal(tools.length, 26);
  assert.ok(!tools.some((x) => /delete/.test(x.name)), 'nothing deletes for good');

  const n = await use(t, 'create_note', { title: 'Eid', text: 'Buy **early** #eid\n- [ ] Bangles\n- [x] Shoes\n[go](javascript:alert(1)) [map](https://maps.example/a)', folder: 'home', pinned: true });
  const made = await data('notes', n.id); assert.deepEqual([made.title, made.labels, made.folder_id, made.preview.checklistTotal, made.pinned], ['Eid', ['eid'], 'fo', 2, true]); assert.ok(!JSON.stringify(made.content).includes('"href":"javascript'));
  assert.ok((await http('/api/sync', { token: a.token, body: { since: 0, changes: [], v: 3 } })).data.rows.some((r: { id: string }) => r.id === n.id), 'their devices get it');
  await use(t, 'add_to_note', { id: 'w1', text: '- [ ] Torch' }); await use(t, 'check_note_item', { id: 'w1', item: 'torch' }); await use(t, 'replace_in_note', { id: 'w1', find: 'Tent', replace_with: 'Big tent' });
  assert.match((await use(t, 'get_note', { id: 'w1' })).text, /- \[x\] Big tent\n- \[x\] Torch/);
  for (const [name, args] of [['add_to_note', { id: 'w2', text: 'x' }], ['replace_in_note', { id: 'w1', find: 't', replace_with: '' }], ['replace_in_note', { id: 'w1', find: 'nowhere', replace_with: '' }], ['add_to_note', { id: 'o1', text: 'x' }], ['trash_note', { id: 'o1' }], ['create_reminder', { title: 'x', list: 'Nope' }], ['create_reminder', { title: 'x', due: 'tomorrow' }], ['create_reminder', { title: 'x', repeat: { freq: 'daily' } }], ['create_date', { title: 'x', date: '2026-02-31' }], ['add_khata_entry', { person: 'Nobody', direction: 'i_gave', amount: 5 }], ['add_expense', { what: 'x', amount: -5, category: 'Food' }], ['complete_reminder', { id: 'w4' }]] as const) assert.ok((await use(t, name, args)).error, `${name} ${JSON.stringify(args)}`);
  assert.equal((await data('notes', 'o1', b.id)).plain, 'mine');
  await use(t, 'trash_note', { id: 'w1' }); assert.ok((await data('notes', 'w1')).trashed_at); assert.ok((await use(t, 'add_to_note', { id: 'w1', text: 'x' })).error); await use(t, 'trash_note', { id: 'w1', restore: true }); assert.equal((await data('notes', 'w1')).trashed_at, null);

  const r = await use(t, 'create_reminder', { title: 'Call Ammi', due: '2027-03-01T18:00', list: 'groceries', priority: 'high' }); assert.deepEqual([r.due, r.list, r.priority], ['2027-03-01T18:00', 'Groceries', 'high']); assert.equal((await data('reminders', r.id)).due_at, '2027-03-01T13:00:00.000Z');
  assert.equal((await use(t, 'update_reminder', { id: r.id, due: '2027-03-02' })).due, '2027-03-02'); assert.ok(!(await use(t, 'update_reminder', { id: r.id, due: null })).due);
  await use(t, 'complete_reminder', { id: 'w3' }); assert.ok(Date.parse((await data('reminders', 'w3')).due_at) > Date.now() - 1000 && !(await data('reminders', 'w3')).completed_at); assert.equal((await use(t, 'list_reminders', { show: 'done' })).items[0].title, 'Gym');
  await use(t, 'tick_habit', { id: 'w4' }); assert.equal((await use(t, 'habits')).items[0].done_today, true); await use(t, 'tick_habit', { id: 'w4' }); assert.equal((await use(t, 'habits')).items[0].done_today, true, 'twice is once');
  assert.equal((await use(t, 'create_list', { name: 'Uni' })).saved, true); assert.ok((await use(t, 'create_list', { name: 'uni ' })).error);
  await use(t, 'create_date', { title: 'Zara', date: '03-05', type: 'birthday' }); assert.equal((await use(t, 'upcoming_dates', { within_days: 366 })).items[0].year_began, undefined);
  const k = await use(t, 'add_khata_entry', { person: 'bilal', direction: 'i_got', amount: 300 }); assert.equal(k.people[0].balance, -300); await use(t, 'add_expense', { what: 'Chai', amount: 120, category: 'Food', day: '2026-01-03' }); assert.equal((await use(t, 'spending', { month: '2026-01' })).total, 120);

  // In a shared list the others get it, as from the app
  const link = (await http('/api/share', { token: a.token, body: { list: 'g1' } })).data.token; await http('/api/share', { token: b.token, body: { join: link } });
  const s = await use(t, 'create_reminder', { title: 'Milk', list: 'Groceries' }); assert.equal((await data('reminders', s.id, b.id)).title, 'Milk'); await use(t, 'complete_reminder', { id: s.id }); assert.equal((await data('reminders', s.id, b.id)).done_by, a.id);

  // An app that only asked to read never gets more; refreshing keeps what was chosen
  const c = await register(), v = verifier(), to = new URL((await http('/api/oauth/approve', { token: a.token, body: { ask: asking(c, v, { scope: 'read' }), answer: 'yes', money: true, write: true } })).data.to);
  const only = (await http('/api/oauth/token', { form: { grant_type: 'authorization_code', code: to.searchParams.get('code')!, client_id: c, redirect_uri: BACK, code_verifier: v } })).data; assert.equal(only.scope, 'read'); assert.equal((await rpc(only.access_token, 'tools/list')).data.result.tools.length, 12);
  const full = await connect(a.token, false, true), next = (await http('/api/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: full.refresh_token, client_id: full.client_id } })).data; assert.equal(next.scope, 'read write');
  const names = (await rpc(next.access_token, 'tools/list')).data.result.tools.map((x: { name: string }) => x.name); assert.ok(names.includes('create_note') && !names.includes('add_expense') && !names.includes('add_khata_entry'));
});
