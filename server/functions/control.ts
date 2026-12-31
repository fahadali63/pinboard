// POST /api/control { test: 'mail' } sends the owner a test email.
// GET /api/control: the owner's Control center (is everything connected, usage today, recent alerts).
import { db } from '../lib/db.ts';
import { aiLimit, handler, json, optEnv, requireUser, today } from '../lib/env.ts';
import { mailReady, sendTest } from '../lib/mail.ts';
import { textModel } from '../lib/gemini.ts';
import { syncIndex } from '../lib/semantic.ts';

async function check(name: string, fn: () => Promise<string>) {
  try { return { name, ok: true, detail: await fn() }; }
  catch (e) { return { name, ok: false, detail: (e as Error).message.slice(0, 160) }; }
}

export default handler(async (req) => {
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  if (!user.owner) return json({ error: 'Only the owner can open this.' }, 403);
  if (req.method === 'POST') {
    const b = await req.json().catch(() => ({})) as { test?: string };
    if (b.test !== 'mail') return json({ error: 'Bad request' }, 400);
    if (!mailReady()) return json({ error: 'Add SMTP_USER and SMTP_PASS in Vercel first, then deploy again.' }, 503);
    // The owner sees the mail server's own words: they say what is wrong with the settings.
    try { await sendTest(user.email); return json({ ok: true, to: user.email }); }
    catch (e) { const m = (e as Error).message; return json({ error: /535|Username and Password/i.test(m) ? 'Gmail refused the password. Use an app password, not your usual one, and check SMTP_USER is the same account.' : m.slice(0, 200) }, 502); }
  }
  const d = await db();
  const health = await Promise.all([
    check('Database and sign-in', async () => {
      const n = await d.users.estimatedDocumentCount();
      const ways = [mailReady() && 'email', (optEnv('GOOGLE_CLIENT_ID') || optEnv('VITE_GOOGLE_CLIENT_ID')) && 'Google'].filter(Boolean);
      if (!ways.length) throw new Error('No way to sign in: add SMTP settings or a Google client ID');
      return `${n} ${n === 1 ? 'account' : 'accounts'} · ${ways.join(' and ')}`;
    }),
    check('Email sign-in', async () => { if (!mailReady()) throw new Error('Off. Add SMTP_USER and SMTP_PASS in Vercel'); return optEnv('SMTP_USER')!; }),
    check('Capture (Gemini)', async () => {
      const key = optEnv('GEMINI_API_KEY');
      if (!key) throw new Error('GEMINI_API_KEY missing');
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${textModel()}`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(6000) });
      if (!r.ok) throw new Error(`${textModel()} answered ${r.status}`);
      return textModel();
    }),
    check('Smart search', async () => {
      if (!optEnv('GEMINI_API_KEY')) throw new Error('GEMINI_API_KEY missing');
      const s = await syncIndex(user.id);
      return `${s.total - s.remaining} of ${s.total} items ready`;
    }),
    check('Push delivery', async () => {
      if (!(optEnv('VAPID_PUBLIC_KEY') || optEnv('VITE_VAPID_PUBLIC_KEY')) || !optEnv('VAPID_PRIVATE_KEY')) throw new Error('VAPID key missing');
      const n = await d.push.countDocuments({ user: user.id });
      return `${n} ${n === 1 ? 'device' : 'devices'}`;
    }),
  ]);
  const [usage, recent] = await Promise.all([
    d.usage.find({ user: user.id, day: today() }).toArray(),
    d.alerts.find({ user: user.id }).sort({ at: -1 }).limit(8).toArray(),
  ]);
  return json({ health, limit: aiLimit(), usage: Object.fromEntries(usage.map((u) => [u.kind, u.n])), deliveries: recent.map((r) => ({ title: r.title, ok: r.ok, at: r.at })) });
});

export const paths = ['/api/control'];
