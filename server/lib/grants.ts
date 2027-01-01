// Apps a person lets use their Pinboard, such as Claude. This is a small OAuth 2.1 server: public clients, PKCE,
// short access tokens, and refresh tokens that change on every use.
// Its tokens only open the connector. They are not sessions, so no other address here accepts them.
import { db, type GrantDoc } from './db.ts';
import { hmacHex, isAllowed, randomToken, safeEqual, sessionSecret, sha256, type User } from './env.ts';

const HOUR = 3600, DAY = 86400;
export const SCOPES = ['read', 'write'] as const;
export const scopeOf = (write: boolean) => (write ? 'read write' : 'read');
/** An app that only asked to read is never given more. */
export const mayWrite = (scope: string | undefined) => !scope || scope.split(' ').includes('write');
const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString('base64url');
const sign = async (kind: string, x: unknown) => { const body = b64(x); return `${body}.${await hmacHex(sessionSecret(), `${kind}:${body}`)}`; };
async function open<T>(kind: string, token: string): Promise<T | null> {
  const [body, sig, more] = token.split('.');
  if (!body || !sig || more !== undefined || token.length > 4096 || !safeEqual(sig, await hmacHex(sessionSecret(), `${kind}:${body}`))) return null;
  try { return JSON.parse(Buffer.from(body, 'base64url').toString()) as T; } catch { return null; }
}

// ── Who may ask ──

const CLAUDE = new Set(['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback']);
const local = (u: URL) => u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) && !u.username && !u.password && !u.hash;
/** Access is only ever handed to Claude, or to an app on the person's own computer (Claude Code). */
export function goodRedirect(uri: unknown): uri is string {
  if (typeof uri !== 'string' || uri.length > 300) return false;
  if (CLAUDE.has(uri)) return true;
  try { return local(new URL(uri)); } catch { return false; }
}
/** An app on a computer picks a free port each time, so the port does not count there. */
const portless = (uri: string) => { const u = new URL(uri); if (local(u)) u.port = ''; return u.href; };

export type Client = { n: string; r: string[] };
/** The client's id holds its own registration, signed. Nothing has to be stored for apps that never finish. */
export const registerClient = (name: string, redirects: string[]) => sign('client', { n: name, r: redirects } satisfies Client);
export const readClient = (id: string) => open<Client>('client', id);

export type Ask = { client_id: string; redirect_uri: string; code_challenge: string; state?: string; resource?: string; scope?: string };
/** Checks a request for access. `back` says whether the answer may go to the redirect address. */
export async function checkAsk(q: Record<string, string | undefined>, resource: string): Promise<{ ok: true; ask: Ask; client: Client } | { ok: false; error: string; text: string; back: boolean }> {
  const no = (error: string, text: string, back = true) => ({ ok: false as const, error, text, back });
  const client = await readClient(q.client_id ?? '');
  if (!client) return no('invalid_client', 'This app is not registered here. Remove the connector and add it again.', false);
  const uri = q.redirect_uri ?? '';
  if (!goodRedirect(uri) || !client.r.some((r) => portless(r) === portless(uri))) return no('invalid_request', 'The address to return to is not the one this app registered.', false);
  if (q.response_type !== 'code') return no('unsupported_response_type', 'Only codes are supported.');
  if (q.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(q.code_challenge ?? '')) return no('invalid_request', 'PKCE with S256 is required.');
  if (q.resource && !sameResource(q.resource, resource)) return no('invalid_target', 'This server only gives access to itself.');
  return { ok: true, client, ask: { client_id: q.client_id!, redirect_uri: uri, code_challenge: q.code_challenge!, ...(q.scope ? { scope: q.scope } : {}), ...(q.state ? { state: q.state } : {}) } };
}
export const sameResource = (a: string, b: string) => { try { return new URL(a).href.replace(/\/$/, '') === new URL(b).href.replace(/\/$/, ''); } catch { return false; } };

// ── Handing out access ──

export async function makeCode(user: User, ask: Ask, name: string, money: boolean, write: boolean) {
  const code = randomToken(32), d = await db();
  await d.codes.insertOne({ _id: await sha256(code), user: user.id, client: await sha256(ask.client_id), redirect: ask.redirect_uri, challenge: ask.code_challenge, name, money, write: write && mayWrite(ask.scope), until: new Date(Date.now() + 5 * 60e3) });
  return code;
}
type Tokens = { access_token: string; token_type: 'Bearer'; expires_in: number; refresh_token: string; scope: string };
const access = (g: string) => sign('mcp', { g, e: Math.floor(Date.now() / 1000) + HOUR });
const give = async (g: string, refresh: string, write: boolean): Promise<Tokens> => ({ access_token: await access(g), token_type: 'Bearer', expires_in: HOUR, refresh_token: refresh, scope: scopeOf(write) });
const until = () => new Date(Date.now() + 90 * DAY * 1000);

export async function useCode(p: { code: string; client_id: string; redirect_uri: string; code_verifier: string }): Promise<Tokens | null> {
  const d = await db();
  const c = await d.codes.findOneAndDelete({ _id: await sha256(p.code), until: { $gt: new Date() } });
  if (!c || c.client !== await sha256(p.client_id) || c.redirect !== p.redirect_uri || !/^[A-Za-z0-9._~-]{43,128}$/.test(p.code_verifier)) return null;
  const made = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(p.code_verifier))).toString('base64url');
  const u = await d.users.findOne({ _id: c.user });
  if (!safeEqual(made, c.challenge) || !u || !isAllowed(u.email)) return null;
  const _id = crypto.randomUUID(), refresh = `${_id}.${randomToken(32)}`;
  await d.grants.insertOne({ _id, user: c.user, session: u.session, client: c.client, name: c.name, money: c.money, write: !!c.write, refresh: await sha256(refresh), at: new Date(), used: new Date(), until: until() });
  return give(_id, refresh, !!c.write);
}

export async function useRefresh(token: string, client_id: string): Promise<Tokens | null> {
  const d = await db(), _id = token.split('.')[0], h = await sha256(token), now = new Date();
  const g = _id ? await d.grants.findOne({ _id, until: { $gt: now } }) : null;
  if (!g || g.client !== await sha256(client_id)) return null;
  const fresh = `${_id}.${randomToken(32)}`;
  if (g.refresh !== h) {
    // The answer with the new token can get lost on the way, so the one before works for another minute.
    // After that, somebody has a copy: the access ends for everyone who holds it.
    if (g.before !== h) return null;
    if (!(g.beforeUntil && g.beforeUntil > now)) { await d.grants.deleteOne({ _id }); return null; }
    await d.grants.updateOne({ _id }, { $set: { refresh: await sha256(fresh), until: until() } });
    return give(_id, fresh, !!g.write);
  }
  const r = await d.grants.updateOne({ _id, refresh: h }, { $set: { refresh: await sha256(fresh), before: h, beforeUntil: new Date(Date.now() + 60e3), until: until() } });
  return r.modifiedCount ? give(_id, fresh, !!g.write) : null;
}

export type Reader = { id: string; email: string; money: boolean; write: boolean; grant: string };
/** Who a request may read for, or null. Looked up every time, so disconnecting works at once. */
export async function readerOf(req: Request): Promise<Reader | null> {
  const p = await open<{ g: string; e: number }>('mcp', req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '');
  if (!p || !(p.e > Date.now() / 1000)) return null;
  const d = await db(), g = await d.grants.findOne({ _id: p.g, until: { $gt: new Date() } });
  const u = g && await d.users.findOne({ _id: g.user });
  if (!g || !u || u.session !== g.session || !isAllowed(u.email)) return null;
  if (Date.now() - +g.used > 60e3) await d.grants.updateOne({ _id: g._id }, { $set: { used: new Date() } });
  return { id: u._id, email: u.email, money: g.money, write: !!g.write, grant: g._id };
}

export const grantsOf = async (user: string) => (await (await db()).grants.find({ user, until: { $gt: new Date() } }).sort({ at: -1 }).limit(50).toArray()).map((g: GrantDoc) => ({ id: g._id, name: g.name, money: g.money, write: !!g.write, at: g.at, used: g.used }));
export const endGrant = async (user: string, id: string) => { await (await db()).grants.deleteOne({ _id: id, user }); };
/** RFC 7009: an app gives its own access back. */
export async function revoke(token: string) {
  const a = await open<{ g: string }>('mcp', token), d = await db();
  if (a) await d.grants.deleteOne({ _id: a.g });
  else { const h = await sha256(token); await d.grants.deleteOne({ _id: token.split('.')[0], $or: [{ refresh: h }, { before: h }] }); }
}
