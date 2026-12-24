// A person's own Google Calendar, Google Tasks and Gmail, on their Dashboard.
//   GET    /api/google            what is connected, and what is in it
//   POST   /api/google/start      → { url }, Google's page that asks for permission
//   GET    /api/google/callback   Google sends the browser back here; it goes on to the app
//   POST   /api/google/finish     { code, state }
//   POST   /api/google/task       { list, id, done }
//   DELETE /api/google            disconnects, here and at Google
// Nothing that is read is stored. Only the sign-in is, encrypted.
import { db } from '../lib/db.ts';
import { handler, hit, isOwner, json, optEnv, randomToken, requireUser, sha256, siteUrl, type User } from '../lib/env.ts';
import * as g from '../lib/google.ts';
import type { GoogleData, GooglePart } from '../../shared/google.ts';

/** Google has not reviewed this app, so it is for the owner and the people they listed, not for everyone. */
const may = (u: User) => g.googleReady() && (isOwner(u.email) || !!optEnv('ALLOWED_EMAILS').trim());
const nothing = (ready: boolean, connected = false): GoogleData => ({ ready, connected, parts: [], events: [], tasks: [], mail: [], failed: [] });

/** Forgets a person's Google sign-in, and tells Google to do the same. */
export async function disconnect(user: string) {
  const { google } = await db();
  const row = await google.findOneAndDelete({ _id: user });
  const refresh = row && g.unseal(row.token, user);
  if (refresh) await g.revoke(refresh);
}

export default handler(async (req) => {
  const url = new URL(req.url), what = url.pathname.replace(/^\/api\/google\/?/, '');
  const redirect = `${siteUrl(req)}/api/google/callback`;
  if (what === 'callback') {
    const q = new URLSearchParams();
    for (const k of ['code', 'state', 'error']) { const v = url.searchParams.get(k); if (v) q.set(k, v.slice(0, 2048)); }
    // Only the signed-in app can finish. That keeps a link made by someone else from connecting your Google to their account.
    return new Response(null, { status: 302, headers: { location: `/app/#/google?${q}`, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  }
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  if (what === '' && req.method === 'DELETE') { await disconnect(user.id); return json({ ok: true }); }
  if (!may(user)) return what === '' ? json(nothing(false)) : json({ error: 'Google is not set up on this Pinboard.' }, 503);
  if (!(await hit(`google:${user.id}`, 240, 3600))) return json({ error: 'Too many tries. Wait a few minutes and try again.' }, 429);
  const d = await db();
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) as Record<string, unknown> : {};

  if (what === 'start' && req.method === 'POST') {
    const state = randomToken();
    await d.states.insertOne({ _id: await sha256(state), user: user.id, until: new Date(Date.now() + 15 * 60e3) });
    return json({ url: g.authUrl(state, redirect) });
  }
  if (what === 'finish' && req.method === 'POST') {
    const again = () => json({ error: 'That did not finish. Try connecting again.' }, 400);
    if (typeof body.code !== 'string' || typeof body.state !== 'string') return again();
    if (!(await d.states.findOneAndDelete({ _id: await sha256(body.state), user: user.id, until: { $gt: new Date() } }))) return again();
    const t = await g.exchange(body.code, redirect).catch((e) => { console.error('google finish', (e as Error).message); return null; });
    if (!t?.refresh) return again();
    const parts = (Object.keys(g.SCOPE) as GooglePart[]).filter((p) => t.scopes.includes(g.SCOPE[p]));
    if (!parts.length) { await g.revoke(t.refresh); return json({ error: 'Nothing was ticked on Google\'s page, so there is nothing to show. Try again and tick what you want to see.' }, 400); }
    await d.google.replaceOne({ _id: user.id }, { token: g.seal(t.refresh, user.id), email: t.email, parts, at: new Date() }, { upsert: true });
    return json({ ok: true });
  }

  const row = await d.google.findOne({ _id: user.id });
  const refresh = row && g.unseal(row.token, user.id);
  const ended = () => json({ ...nothing(true), ended: true });
  if (what === '' && req.method === 'GET') {
    if (!row) return json(nothing(true));
    if (!refresh) return ended();
    let access: string;
    try { access = await g.accessToken(refresh); } catch (e) { if (e instanceof g.Ended) return ended(); throw e; }
    const out: GoogleData = { ...nothing(true, true), email: row.email, parts: row.parts };
    const read = async (p: GooglePart, run: () => Promise<void>) => { if (row.parts.includes(p)) await run().catch((e) => { console.error('google', p, (e as Error).message); out.failed.push(p); }); };
    await Promise.all([
      read('calendar', async () => { out.events = await g.events(access); }),
      read('tasks', async () => { out.tasks = await g.tasks(access); }),
      read('mail', async () => { out.mail = await g.mail(access); }),
    ]);
    return json(out);
  }
  if (what === 'task' && req.method === 'POST') {
    if (typeof body.list !== 'string' || typeof body.id !== 'string' || typeof body.done !== 'boolean' || !row?.parts.includes('tasks') || !refresh) return json({ error: 'Bad request' }, 400);
    try { await g.setTask(await g.accessToken(refresh), body.list, body.id, body.done); }
    catch (e) { console.error('google task', (e as Error).message); return json({ error: "Google Tasks didn't take that. Try again in a moment." }, 502); }
    return json({ ok: true });
  }
  return json({ error: 'Not found' }, 404);
});

export const paths = ['/api/google', '/api/google/start', '/api/google/callback', '/api/google/finish', '/api/google/task'];
