// Sharing a reminder list with other people.
import { useEffect, useState } from 'react';
import type { ReminderList } from '../../shared/types';
import { api, ApiError } from '../lib/api';
import { shareText } from '../lib/device';
import { SITE } from '../lib/platform';
import { go, loadInvites, start, sync, toast, useStore } from '../lib/store';
import type { Avatar } from '../../shared/avatar';
import { confirm, Icon, Sheet } from './ui';
import { Picture } from './art';
import { Me, Pic } from './avatar';

/** "With Ben and Zara", or nothing for a list that is not shared. */
export function sharedWith(l: ReminderList | undefined, me: string | undefined) {
  const others = l?.shared?.members.filter((m) => m.id !== me).map((m) => m.name) ?? [];
  return !others.length ? '' : others.length < 3 ? `With ${others.join(' and ')}` : `With ${others[0]} and ${others.length - 1} others`;
}

export function ShareList({ list, onClose }: { list: ReminderList; onClose: () => void }) {
  const me = useStore((s) => s.session?.user);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); await sync(); } catch (e) { toast((e as Error).message); } finally { setBusy(false); } };
  const owner = !list.shared || list.shared.owner === me?.id;
  const invite = () => run(async () => {
    await sync(); // the list has to be in the account before it can be shared
    const { token, days } = await api<{ token: string; days: number }>('/api/share', { list: list.id });
    const how = await shareText(`${list.name} on Pinboard`, `Join my list “${list.name}” on Pinboard: ${SITE}/app/#/join/${token}`);
    toast(how === 'copied' ? `Invitation copied. It works for ${days} days.` : `The invitation works for ${days} days.`, undefined, 'check');
  });
  const [mail, setMail] = useState(''), waiting = useStore((s) => s.sent).filter((s) => s.list === list.id);
  const byMail = () => run(async () => {
    await sync();
    const r = await api<{ sent: boolean }>('/api/share', { list: list.id, invite: mail });
    toast(r.sent ? `Sent to ${mail.trim()}.` : `When ${mail.trim()} signs in, it waits in their Inbox.`, undefined, 'check'); setMail(''); void loadInvites();
  });
  const out = async (id: string, name: string) => { if (await confirm({ title: `Remove ${name}?`, text: 'The list goes from their Pinboard.', ok: 'Remove', danger: true })) await run(() => api('/api/share', { leave: list.id, member: id })); };
  const end = async () => {
    if (!(await confirm(owner ? { title: 'Stop sharing?', text: 'You keep the list and everything in it. It goes from everyone else.', ok: 'Stop sharing', danger: true } : { title: `Leave ${list.name}?`, text: 'It goes from your Pinboard. The others keep it.', ok: 'Leave', danger: true }))) return;
    if (!owner) go('reminders/lists', { replace: true });
    onClose();
    await run(() => api('/api/share', { leave: list.id }));
  };
  return (
    <Sheet className="small" title={list.shared ? 'Who else?' : `Share ${list.name}`} onClose={onClose}>
      {!me ? <><p className="muted">Sharing goes through your account, so everyone sees changes on their own devices.</p><button className="btn ink" onClick={() => { onClose(); go('signin'); }}>Sign in</button></> : <>
        {owner && <div className="card col gap12" style={{ background: 'var(--pin-soft)' }}><div><b>Send them a link</b><p className="small" style={{ marginTop: 2 }}>It works for 7 days. A new one replaces the one before.</p></div><button className="btn ink sm" style={{ alignSelf: 'start' }} disabled={busy} onClick={() => void invite()}><Icon name="share" size={18} />{busy ? 'One moment' : 'Send invitation'}</button></div>}
        {owner && <form className="addbar" onSubmit={(e) => { e.preventDefault(); if (mail.trim()) void byMail(); }}><input type="email" aria-label="Or their email address" placeholder="Or their email address" autoCapitalize="none" value={mail} onChange={(e) => setMail(e.target.value)} /><button className="btn ink sm" disabled={busy || !mail.trim()}>Invite</button></form>}
        {waiting.map((w) => <p key={w.email} className="small muted">{w.email} is invited, and has not joined yet.</p>)}
        {list.shared ? <div className="group">{list.shared.members.map((m) => <div key={m.id} className="item"><Pic a={m.avatar} name={m.name} /><span className="tx"><b>{m.name}{m.id === me.id ? ', you' : ''}</b>{m.id === list.shared!.owner && <span>Made this list</span>}</span>{owner && m.id !== me.id && <button className="chip sm quiet" aria-label={`Remove ${m.name}`} disabled={busy} onClick={() => void out(m.id, m.name)}>Remove</button>}</div>)}</div>
          : <p className="small muted">Whoever opens the link and signs in can see, add, tick off and delete what is in this list, now and later. They see your name and picture, and nothing else of yours.</p>}
        {list.shared && <button className="btn danger-soft" disabled={busy} onClick={() => void end()}>{owner ? 'Stop sharing' : 'Leave this list'}</button>}
      </>}
    </Sheet>
  );
}

/** Where an invitation link lands. */
export function Join({ token }: { token: string }) {
  const session = useStore((s) => s.session);
  const [look, setLook] = useState<{ list: string; name: string; by: string; avatar?: Avatar | null; people: number; inside: boolean } | null>(null);
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!session) return;
    api<NonNullable<typeof look>>('/api/share', { look: token }).then(setLook).catch((e: ApiError) => setErr(e.message));
  }, [session?.user.id, token]);
  const signin = () => { sessionStorage.setItem('pinboard.join', token); go('signin'); };
  const join = async () => {
    setBusy(true);
    try { const r = await api<{ list: string; name: string }>('/api/share', { join: token }); start(); await sync(); go(`reminders/list/${r.list}`, { replace: true }); toast(`You're in. Everyone sees what changes in ${r.name}.`, undefined, 'check'); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return <div className="state"><div className="in">
    {err ? <><Picture icon="link" /><h1 className="h-m">This invitation doesn't work</h1><p className="muted">{err}</p><div className="foot"><button className="btn ink" onClick={() => go('board', { replace: true })}>Go to my board</button></div></>
      : !session ? <><Picture icon="users" /><h1 className="h-m">You're invited to a list</h1><p className="muted">Sign in and it shows up in your Reminders, always up to date.</p><div className="foot"><button className="btn ink" onClick={signin}>Sign in to join</button></div></>
      : !look ? <div className="row muted" role="status"><span className="spin" />Opening the invitation</div>
      : <><span className="stack"><Pic a={look.avatar} name={look.by} size={72} /><Me size={72} /></span><h1 className="h-m">{look.by} would like your help</h1><p className="muted">Join “{look.name}” and it shows up in your Reminders. What anyone ticks off, everyone sees.{look.people > 1 ? ` ${look.people} people use it.` : ''} They see your name and picture.</p><div className="foot"><button className="btn ink" disabled={busy} onClick={() => (look.inside ? go(`reminders/list/${look.list}`, { replace: true }) : void join())}>{look.inside ? 'Open the list' : busy ? <><span className="spin" />Joining</> : 'Join the list'}</button><button className="btn" onClick={() => go('board', { replace: true })}>Not now</button></div></>}
  </div></div>;
}
