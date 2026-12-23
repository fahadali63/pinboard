// Sign-in. No passwords: an email with a 6-digit code and a link, or Google.
//   GET  /api/auth/config                    what this Pinboard has switched on
//   POST /api/auth/email   { email }         sends the code
//   POST /api/auth/verify  { email, code } | { link }
//   POST /api/auth/google  { credential, nonce }
//   POST /api/auth/device  { secret } | { approve }    signs the desktop or Android app in through a browser
import type { Config } from '@netlify/functions';
import { createPublicKey, createVerify, randomInt } from 'node:crypto';
import { db, type UserDoc } from '../lib/db.ts';
import { handler, hit, hmacHex, isAllowed, isOwner, json, optEnv, randomToken, requireUser, safeEqual, sessionSecret, sha256, signSession, siteUrl } from '../lib/env.ts';
import { mailReady, sendSignIn } from '../lib/mail.ts';

const EMAIL = /^[^\s@<>"',;]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,24}$/i;
const googleId = () => optEnv('GOOGLE_CLIENT_ID') || optEnv('VITE_GOOGLE_CLIENT_ID');
const ipOf = (req: Request) => req.headers.get('x-nf-client-connection-ip') ?? 'local';
const tooMany = () => json({ error: 'Too many tries. Wait a few minutes and try again.' }, 429);

async function signedIn(email: string, extra: Partial<UserDoc> = {}) {
  const e = email.toLowerCase();
  if (!isAllowed(e)) return json({ error: 'This account is not allowed to use this Pinboard.', code: 'forbidden' }, 403);
  const { users } = await db();
  const u = await users.findOneAndUpdate(
    { email: e },
    { $setOnInsert: { _id: crypto.randomUUID(), session: 1, rev: 0, created_at: new Date() }, ...(Object.keys(extra).length ? { $set: extra } : {}) },
    { upsert: true, returnDocument: 'after' },
  );
  return json({ token: await signSession(u!), user: { id: u!._id, email: u!.email, name: u!.name ?? null, owner: isOwner(e) } });
}

type Jwk = { kid: string; kty: string; n: string; e: string };
let keys: { at: number; list: Jwk[] } | null = null;

/** Checks a Google ID token: signature, audience, issuer, expiry and the nonce this device made. */
export async function verifyGoogle(jwt: string, nonce: string, aud: string, fetchKeys = async (): Promise<Jwk[]> => (await (await fetch('https://www.googleapis.com/oauth2/v3/certs')).json()).keys) {
  const [h, p, s] = jwt.split('.');
  if (!h || !p || !s) return null;
  const head = JSON.parse(Buffer.from(h, 'base64url').toString());
  if (head.alg !== 'RS256') return null;
  if (!keys || Date.now() - keys.at > 3600e3 || !keys.list.some((k) => k.kid === head.kid)) keys = { at: Date.now(), list: await fetchKeys() };
  const jwk = keys.list.find((k) => k.kid === head.kid);
  if (!jwk) return null;
  const ok = createVerify('RSA-SHA256').update(`${h}.${p}`).verify(createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s, 'base64url'));
  const c = JSON.parse(Buffer.from(p, 'base64url').toString());
  if (!ok || c.aud !== aud || !['accounts.google.com', 'https://accounts.google.com'].includes(c.iss) || !(c.exp > Date.now() / 1000)) return null;
  if (!nonce || c.nonce !== nonce || !c.email || c.email_verified !== true) return null;
  return { email: String(c.email), name: c.name ? String(c.name).slice(0, 80) : null, sub: String(c.sub) };
}

export default handler(async (req) => {
  const what = new URL(req.url).pathname.split('/').pop();
  if (what === 'config') {
    const database = !!(optEnv('MONGODB_URI') && optEnv('SESSION_SECRET'));
    return json({
      database, email: database && mailReady(), google: database ? googleId() || null : null,
      ai: !!optEnv('GEMINI_API_KEY'), push: (optEnv('VAPID_PRIVATE_KEY') && (optEnv('VAPID_PUBLIC_KEY') || optEnv('VITE_VAPID_PUBLIC_KEY'))) || null,
    });
  }
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  sessionSecret();
  const { logins, devices } = await db();

  if (what === 'email') {
    if (!mailReady()) return json({ error: 'Email sign-in is not set up on this Pinboard.' }, 503);
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!EMAIL.test(email)) return json({ error: 'That email looks incomplete. Check the part after @.' }, 400);
    if (!(await hit(`mail:${email}`, 5, 3600)) || !(await hit(`mailip:${ipOf(req)}`, 20, 3600))) return tooMany();
    if (!isAllowed(email)) return json({ ok: true }); // don't reveal who is on the list
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const link = randomToken();
    await logins.updateOne({ _id: email }, { $set: { code: await hmacHex(sessionSecret(), `code:${email}:${code}`), link: await sha256(link), tries: 0, until: new Date(Date.now() + 15 * 60e3) } }, { upsert: true });
    try { await sendSignIn(email, code, `${siteUrl(req)}/app/#signin=${link}`); }
    catch (e) { console.error('sign-in email', (e as Error).message); return json({ error: "We couldn't send the email. Try again in a moment." }, 502); }
    return json({ ok: true });
  }

  if (what === 'verify') {
    if (!(await hit(`verify:${ipOf(req)}`, 60, 3600))) return tooMany();
    const bad = () => json({ error: 'That code is wrong or has expired. Ask for a new one.', code: 'expired' }, 400);
    if (typeof body.link === 'string') {
      const l = await logins.findOneAndDelete({ link: await sha256(body.link), until: { $gt: new Date() } });
      return l ? signedIn(l._id) : bad();
    }
    const email = String(body.email ?? '').trim().toLowerCase();
    const l = await logins.findOneAndUpdate({ _id: email, until: { $gt: new Date() }, tries: { $lt: 5 } }, { $inc: { tries: 1 } });
    if (!l || !safeEqual(l.code, await hmacHex(sessionSecret(), `code:${email}:${String(body.code ?? '').replace(/\D/g, '')}`))) return bad();
    // Whoever deletes it first gets in, so a code works once.
    return (await logins.deleteOne({ _id: email, code: l.code })).deletedCount ? signedIn(email) : bad();
  }

  if (what === 'google') {
    const aud = googleId();
    if (!aud) return json({ error: 'Google sign-in is not set up on this Pinboard.' }, 503);
    const g = await verifyGoogle(String(body.credential ?? ''), String(body.nonce ?? ''), aud).catch(() => null);
    if (!g) return json({ error: 'Google sign-in did not finish. Try again.' }, 401);
    return signedIn(g.email, { google: g.sub, ...(g.name ? { name: g.name } : {}) });
  }

  if (what === 'device') {
    // The app keeps `secret` and opens the browser with its hash. The person, signed in there, approves it.
    if (typeof body.approve === 'string') {
      const user = await requireUser(req);
      if (user instanceof Response) return user;
      if (!/^[0-9a-f]{64}$/.test(body.approve)) return json({ error: 'That link is not valid.' }, 400);
      await devices.updateOne({ _id: body.approve }, { $set: { user: user.id, until: new Date(Date.now() + 5 * 60e3) } }, { upsert: true });
      return json({ ok: true });
    }
    if (typeof body.secret !== 'string' || body.secret.length < 40) return json({ error: 'Bad request' }, 400);
    const d = await devices.findOneAndDelete({ _id: await sha256(body.secret), until: { $gt: new Date() } });
    if (!d?.user) return json({ waiting: true });
    const u = await (await db()).users.findOne({ _id: d.user });
    return u ? signedIn(u.email) : json({ waiting: true });
  }
  return json({ error: 'Not found' }, 404);
});

export const config: Config = { path: ['/api/auth/config', '/api/auth/email', '/api/auth/verify', '/api/auth/google', '/api/auth/device'] };
