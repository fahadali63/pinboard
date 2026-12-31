// POST /api/share { list }            makes a link to invite people to a list (replaces the one before)
// POST /api/share { look: token }     what the link is for
// POST /api/share { join: token }     joins the list
// POST /api/share { list, invite: email }    invites an address; { list, uninvite: email } takes it back
// POST /api/share { mine: true }      invitations waiting for this person, and the ones they sent
// POST /api/share { accept: list } or { decline: list }
// POST /api/share { leave: list, member? }   leaves; the owner can take someone out, or end sharing
import { db } from '../lib/db.ts';
import { handler, hit, isAllowed, json, randomToken, requireUser, sha256, siteUrl } from '../lib/env.ts';
import { mailReady, sendInvite } from '../lib/mail.ts';
import { cardOf, join, MAX_PEOPLE, removeMember, stop } from '../lib/share.ts';

const DAYS = 7;
const EMAIL = /^[^\s@<>"',;]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,24}$/i;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

export default handler(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const { shares, rows } = await db();
  const text = (v: unknown) => (typeof v === 'string' && ID.test(v) ? v : null);

  if (b.mine) {
    const [to, from] = await Promise.all([
      shares.find({ 'invites.email': user.email, members: { $ne: user.id } }).limit(30).toArray(),
      shares.find({ owner: user.id, 'invites.0': { $exists: true } }).limit(50).toArray(),
    ]);
    const invites = await Promise.all(to.map(async (s) => {
      const row = await rows.findOne({ _id: `${s.owner}:lists:${s._id}`, deleted: { $ne: true } }, { projection: { 'data.name': 1 } });
      const by = row && await cardOf(s.owner);
      return by && { list: s._id, name: String(row.data.name ?? 'List'), by: by.name, avatar: by.avatar, people: s.members.length, at: s.invites!.find((i) => i.email === user.email)!.at };
    }));
    return json({ invites: invites.filter(Boolean), sent: from.flatMap((s) => s.invites!.map((i) => ({ list: s._id, email: i.email, at: i.at }))) });
  }
  const answer = text(b.accept) ?? text(b.decline);
  if (answer) {
    const s = await shares.findOne({ _id: answer, 'invites.email': user.email });
    if (!s) return json({ error: 'This invitation has ended. Ask for a new one.', code: 'ended' }, 404);
    if (b.accept && !s.members.includes(user.id) && !(await join(s, user.id))) return json({ error: `This list already has ${MAX_PEOPLE} people.` }, 409);
    await shares.updateOne({ _id: answer }, { $pull: { invites: { email: user.email } } });
    return json({ list: answer });
  }

  const list = text(b.list);
  if (list) {
    const row = await rows.findOne({ _id: `${user.id}:lists:${list}`, deleted: { $ne: true } });
    if (!row) return json({ error: 'That list has not reached your account yet. Try again in a moment.' }, 404);
    const s = await shares.findOne({ _id: list });
    if (s && s.owner !== user.id) return json({ error: 'Only the person who made this list can invite people.' }, 403);
    if (s && s.members.length >= MAX_PEOPLE) return json({ error: `A list can have up to ${MAX_PEOPLE} people.` }, 409);
    const mail = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
    if (b.uninvite) { await shares.updateOne({ _id: list }, { $pull: { invites: { email: mail(b.uninvite) } } }); return json({ ok: true }); }
    if (b.invite) {
      const email = mail(b.invite);
      if (!EMAIL.test(email)) return json({ error: 'That email looks incomplete. Check the part after @.' }, 400);
      if (email === user.email) return json({ error: 'That is your own address.' }, 400);
      if (!(await hit(`invite:${user.id}`, 20, 86400))) return json({ error: "That's all the invitations for today. Send a link instead." }, 429);
      if ((s?.invites?.length ?? 0) >= MAX_PEOPLE && !s!.invites!.some((i) => i.email === email)) return json({ error: `Up to ${MAX_PEOPLE} invitations can wait at a time.` }, 409);
      await shares.updateOne({ _id: list }, { $setOnInsert: { owner: user.id, members: [user.id], at: new Date() }, $pull: { invites: { email } } }, { upsert: true });
      await shares.updateOne({ _id: list }, { $push: { invites: { email, at: new Date() } } });
      // The answer never says whether that address has an account.
      let sent = false;
      if (mailReady() && isAllowed(email)) { const by = (await cardOf(user.id)).name; sent = await sendInvite(email, by, String(row.data.name ?? 'a list'), `${siteUrl(req)}/app/#/inbox`).then(() => true, (e) => { console.error('invite email', (e as Error).message); return false; }); }
      return json({ ok: true, sent });
    }
    const token = randomToken(24);
    await shares.updateOne({ _id: list }, { $set: { token: await sha256(token), until: new Date(Date.now() + DAYS * 864e5) }, $setOnInsert: { owner: user.id, members: [user.id], at: new Date() } }, { upsert: true });
    return json({ token, days: DAYS });
  }

  const token = text(b.look) ?? text(b.join);
  if (token) {
    if (!(await hit(`join:${user.id}`, 40, 3600))) return json({ error: 'Too many tries. Wait a while and try again.' }, 429);
    const s = await shares.findOne({ token: await sha256(token), until: { $gt: new Date() } });
    const row = s && await rows.findOne({ _id: `${s.owner}:lists:${s._id}`, deleted: { $ne: true } });
    if (!s || !row) return json({ error: 'This invitation has ended. Ask for a new link.', code: 'ended' }, 404);
    const inside = s.members.includes(user.id);
    if (b.look) { const by = await cardOf(s.owner); return json({ list: s._id, name: row.data.name, by: by.name, avatar: by.avatar, people: s.members.length, inside }); }
    if (!inside && !(await join(s, user.id))) return json({ error: `This list already has ${MAX_PEOPLE} people.` }, 409);
    await shares.updateOne({ _id: s._id }, { $pull: { invites: { email: user.email } } });
    return json({ list: s._id, name: row.data.name });
  }

  const leave = text(b.leave), member = text(b.member);
  if (leave) {
    const s = await shares.findOne({ _id: leave, members: user.id });
    if (!s) return json({ ok: true });
    if (s.owner !== user.id) { if (member && member !== user.id) return json({ error: 'Only the person who made this list can do that.' }, 403); await removeMember(leave, user.id); }
    else if (member && member !== user.id) await removeMember(leave, member);
    else await stop(leave);
    return json({ ok: true });
  }
  return json({ error: 'Bad request' }, 400);
});

export const paths = ['/api/share'];
