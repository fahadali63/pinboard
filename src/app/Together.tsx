// Sharing a reminder list with other people.
import { useEffect, useState } from 'react';
import type { ReminderList } from '../../shared/types';
import { api, ApiError } from '../lib/api';
import { shareText } from '../lib/device';
import { SITE } from '../lib/platform';
import { go, start, sync, toast, useStore } from '../lib/store';
import { initials } from '../lib/format';
import { Banner, confirm, Icon, IB, Sheet } from './ui';
import { Sticker } from './art';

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
  const out = async (id: string, name: string) => { if (await confirm({ title: `Remove ${name}?`, text: 'The list goes from their Pinboard.', ok: 'Remove', danger: true })) await run(() => api('/api/share', { leave: list.id, member: id })); };
  const end = async () => {
    if (!(await confirm(owner ? { title: 'Stop sharing?', text: 'You keep the list and everything in it. It goes from everyone else.', ok: 'Stop sharing', danger: true } : { title: `Leave ${list.name}?`, text: 'It goes from your Pinboard. The others keep it.', ok: 'Leave', danger: true }))) return;
    if (!owner) go('reminders/lists', { replace: true });
    onClose();
    await run(() => api('/api/share', { leave: list.id }));
  };
  return (
    <Sheet className="small" title={`Share ${list.name}`} onClose={onClose}>
      {!me ? <><p className="muted">Sharing goes through your account, so everyone sees changes on their own devices.</p><button className="btn volt" onClick={() => { onClose(); go('signin'); }}>Sign in</button></> : <>
        {list.shared ? <div className="card rows" style={{ paddingBlock: 4 }}>{list.shared.members.map((m) => <div key={m.id} className="item"><span className="avatar">{initials(m.name)}</span><span className="tx"><b>{m.name}{m.id === me.id ? ' (you)' : ''}</b>{m.id === list.shared!.owner && <span>Made this list</span>}</span>{owner && m.id !== me.id && <IB icon="x" label={`Remove ${m.name}`} tone="bare" size="sm" disabled={busy} onClick={() => void out(m.id, m.name)} />}</div>)}</div>
          : <p className="muted">Send a link. Whoever opens it and signs in can see, add, tick off and delete what is in this list, now and later. Nothing else of yours is shared.</p>}
        {owner && <button className="btn volt" disabled={busy} onClick={() => void invite()}><Icon name="share" size={18} />{busy ? 'One moment…' : 'Send an invitation'}</button>}
        {owner && <p className="hint">They need to be able to sign in to this Pinboard. A new link replaces the one before.</p>}
        {list.shared && <button className="btn quiet dangertext" disabled={busy} onClick={() => void end()}>{owner ? 'Stop sharing' : 'Leave this list'}</button>}
      </>}
    </Sheet>
  );
}

/** Where an invitation link lands. */
export function Join({ token }: { token: string }) {
  const session = useStore((s) => s.session);
  const [look, setLook] = useState<{ list: string; name: string; by: string; people: number; inside: boolean } | null>(null);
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
  return <div className="state"><div className="in"><Sticker a="var(--p-lilac)" b="var(--p-green)" badge="users" tone="volt" />
    {err ? <><h1 className="h1">This link doesn't work</h1><Banner tone="bad" icon="circle-alert">{err}</Banner><div className="foot"><button className="btn" onClick={() => go('board', { replace: true })}>Go to my board</button></div></>
      : !session ? <><h1 className="h1">You're invited to a list</h1><p className="muted">Sign in and it shows up in your Reminders, always up to date.</p><div className="foot"><button className="btn volt" onClick={signin}>Sign in to join</button></div></>
      : !look ? <div className="card row"><span className="spin" />Opening the invitation…</div>
      : <><h1 className="h1">{look.name}</h1><p className="muted">{look.by} invites you to share this list.{look.people > 1 ? ` ${look.people} people use it.` : ''} Everyone in it can add, tick off and delete.</p><div className="foot"><button className="btn volt" disabled={busy} onClick={() => (look.inside ? go(`reminders/list/${look.list}`, { replace: true }) : void join())}>{look.inside ? 'Open the list' : busy ? 'Joining…' : 'Join the list'}</button><button className="btn quiet" onClick={() => go('board', { replace: true })}>Not now</button></div></>}
  </div></div>;
}
