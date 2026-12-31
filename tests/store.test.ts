// The real store and its sync, against stand-ins for browser storage and the server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Disk, Server, open, session, settle, type Store } from './store-env.ts';

const lockCheck = { salt: 's', iv: 'i', data: 'd' };
const names = (rows: Record<string, unknown>[]) => rows.map((r) => r.name).sort();
const settingsOn = (server: Server) => server.data('profile', 'me')?.settings;
/** A signed-in device, in step with an account that already has the two starter lists. */
async function device(tab?: string) {
  const disk = new Disk(), server = new Server();
  server.save([
    { t: 'lists', id: 'l1', op: 'set', patch: { name: 'Reminders', color: 'blue', sort: 0, created_at: 'x' } },
    { t: 'lists', id: 'l2', op: 'set', patch: { name: 'Groceries', color: 'green', sort: 1, created_at: 'x' } },
    { t: 'profile', id: 'me', op: 'set', patch: { display_name: 'Ali', timezone: 'UTC', settings: { theme: 'dark' } } },
  ]);
  const app = await open(disk, server, { signedIn: true, tab });
  return { disk, server, app };
}
const titles = (app: Store) => app.state().reminders.map((r) => r.title);

test('signing in with empty storage does not double the starter lists', async () => {
  const { disk, server, app } = await device();
  assert.deepEqual(names(server.all('lists')), ['Groceries', 'Reminders']);
  assert.deepEqual(names(app.state().lists as never), ['Groceries', 'Reminders']);
  assert.deepEqual(disk.ops, []);
  assert.equal(app.state().waiting, 0);
});

test('what was made without an account still joins it', async () => {
  const disk = new Disk(), server = new Server();
  server.save([{ t: 'lists', id: 'l1', op: 'set', patch: { name: 'Reminders', color: 'blue', sort: 0, created_at: 'x' } }]);
  const app = await open(disk, server);
  const mine = app.state().lists.find((l) => l.name === 'Groceries')!;
  app.createReminder({ title: 'Milk', list_id: mine.id });
  app.createReminder({ title: 'Call', list_id: app.state().lists.find((l) => l.name === 'Reminders')!.id });
  await app.signIn(session);
  assert.deepEqual(names(server.all('lists')), ['Groceries', 'Reminders']);
  assert.deepEqual(server.all('reminders').map((r) => [r.title, r.list_id]).sort(), [['Call', 'l1'], ['Milk', mine.id]]);
});

test('changing one setting keeps what another device saved', async () => {
  const { server, app } = await device();
  server.save([{ t: 'profile', id: 'me', op: 'set', patch: { settings: { theme: 'dark', lockCheck } } }]);
  app.saveSettings({ notesView: 'list' });
  await app.sync();
  assert.deepEqual(settingsOn(server), { theme: 'dark', lockCheck, notesView: 'list' });
  assert.deepEqual(app.state().profile.settings, { theme: 'dark', lockCheck, notesView: 'list' });
  assert.deepEqual(Object.keys(server.got.at(-1)!).sort(), ['id', 'op', 'patch', 't']); // notes for this device are not sent
});

test('settings changed offline, over a restart and a failed sync, keep both sides', async () => {
  const { disk, server, app } = await device();
  server.online = false;
  app.saveSettings({ notesView: 'list' });
  await app.sync();
  app.saveSettings({ theme: 'light' });
  await settle();
  server.save([{ t: 'profile', id: 'me', op: 'set', patch: { settings: { theme: 'dark', lockCheck } } }]);
  // The connection drops again after the first answer, and the app is closed.
  server.online = true;
  server.before = () => { server.online = false; };
  const second = await open(disk, server);
  assert.equal(second.state().waiting, 1);
  server.save([{ t: 'profile', id: 'me', op: 'set', patch: { settings: { theme: 'dark', lockCheck, amoled: true } } }]);
  server.online = true;
  await open(disk, server);
  assert.deepEqual(settingsOn(server), { theme: 'light', lockCheck, amoled: true, notesView: 'list' });
  assert.deepEqual(disk.ops, []);
});

test('two devices changing the same setting: the last one to sync wins', async () => {
  const { server, app } = await device();
  app.saveSettings({ theme: 'light' });
  server.save([{ t: 'profile', id: 'me', op: 'set', patch: { settings: { theme: 'system', amoled: true } } }]);
  await app.sync();
  assert.deepEqual(settingsOn(server), { theme: 'light', amoled: true });
});

test('unsent settings from an older version are still sent', async () => {
  const { disk, server } = await device();
  disk.tables.get('ops')!.rows.set('["old","profile:me"]', { key: ['old', 'profile:me'], value: { k: 'profile:me', tab: 'old', t: 'profile', id: 'me', op: 'set', patch: { settings: { theme: 'light' } } } });
  await open(disk, server);
  assert.deepEqual(settingsOn(server), { theme: 'light' });
  assert.deepEqual(disk.ops, []);
});

test('editing something deleted on another device leaves nothing behind', async () => {
  const { disk, server, app } = await device();
  const { id } = app.createReminder({ title: 'Call' });
  await app.sync();
  server.save([{ t: 'reminders', id, op: 'del' }]);
  await app.sync();
  app.saveReminder(id, { title: 'Late' });
  await app.sync(); await settle();
  assert.deepEqual(titles(app), []);
  assert.deepEqual(disk.rows.filter((r) => r.t === 'reminders'), []);
});

test('editing something deleted here does not cancel the deletion; Undo does', async () => {
  const { server, app } = await device();
  const a = app.createReminder({ title: 'Call' }), b = app.createReminder({ title: 'Bank' });
  await app.sync();
  app.deleteReminder(a.id);
  app.saveReminder(a.id, { title: 'Late' });
  app.deleteReminder(b.id);
  app.state().toasts.at(-1)!.action!.run();
  await app.sync();
  assert.deepEqual(server.all('reminders').map((r) => r.title), ['Bank']);
  assert.deepEqual(titles(app), ['Bank']);
});

for (const [first, second] of [['a', 'z'], ['z', 'a']]) {
  test(`after closing two tabs offline the newer edit wins (tab ${second} edited last)`, async () => {
    const { disk, server, app } = await device(first);
    const { id } = app.createReminder({ title: 'Call' });
    await app.sync();
    server.online = false;
    const other = await open(disk, server, { tab: second });
    app.saveReminder(id, { title: 'Older' });
    await settle();
    other.saveReminder(id, { title: 'Newer' });
    await settle();
    server.online = true;
    const again = await open(disk, server);
    assert.equal(server.data('reminders', id)!.title, 'Newer');
    assert.deepEqual(titles(again), ['Newer']);
  });
}

test('an edit and a sync in the same moment are both saved', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { disk, server, app } = await device();
  const { id } = app.createReminder({ title: 'Call' });
  await app.sync();
  app.saveReminder(id, { title: 'Now' });
  await app.sync(); await settle();
  assert.deepEqual(app.state().toasts, []);
  assert.equal(server.data('reminders', id)!.title, 'Now');
  assert.equal((disk.rows.find((r) => r.id === id)!.data).title, 'Now');
  assert.deepEqual(disk.ops, []);
});

test('a failed sync loses no edits', async () => {
  const { disk, server, app } = await device();
  const { id } = app.createReminder({ title: 'Call' });
  await app.sync();
  server.online = false;
  app.saveReminder(id, { title: 'Offline', flagged: true });
  await settle();
  const trying = app.sync();
  app.saveReminder(id, { title: 'Newer' });
  await trying; await settle();
  assert.equal(app.state().waiting, 1);
  server.online = true;
  await open(disk, server);
  const r = server.data('reminders', id)!;
  assert.deepEqual([r.title, r.flagged], ['Newer', true]);
  assert.deepEqual(disk.ops, []);
});

test('an updated app fetches the kinds of rows it could not have before, once', async () => {
  const { disk, server } = await device();
  // As an older version left it: in step with the account, but with no word of what it understands.
  disk.tables.get('meta')!.rows.delete(JSON.stringify('schema'));
  server.save([{ t: 'people', id: 'p1', op: 'set', patch: { name: 'Bilal', phone: null, created_at: 'x' } }]);
  disk.tables.get('meta')!.rows.set(JSON.stringify('cursor'), { key: 'cursor', value: 99 });
  const app = await open(disk, server, { signedIn: true });
  assert.deepEqual(app.state().people.map((p) => p.name), ['Bilal']);
  assert.deepEqual(names(app.state().lists as never), ['Groceries', 'Reminders']);
  const since: number[] = [], real = server.fetch;
  server.fetch = async (u, i) => { if (String(u).includes('/api/sync')) since.push(JSON.parse(String(i!.body)).since); return real(u, i); };
  const again = await open(disk, server, { signedIn: true });
  assert.ok(since.every((n) => n > 0), String(since));
  assert.equal(again.state().people.length, 1);
});
