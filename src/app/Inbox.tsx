// What others did in shared lists, invitations, and the people you share with.
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { noteStamp, plural } from '../lib/format';
import { useNews } from '../lib/inbox';
import { go, loadInvites, saveSettings, sorted, sync, toast, useStore, type Invite } from '../lib/store';
import { listColor } from '../lib/format';
import type { Avatar } from '../../shared/avatar';
import type { ReminderList } from '../../shared/types';
import { Me, Pic } from './avatar';
import { Bar } from './Board';
import { ShareList } from './Together';
import { Empty, Icon, IB, Row, Sheet, useWide } from './ui';

const NeedAccount = ({ icon, title, text }: { icon: 'inbox' | 'users'; title: string; text: string }) => <Empty icon={icon} title={title}><p>{text}</p><button className="btn ink" onClick={() => go('signin')}>Sign in</button></Empty>;

export function Inbox() {
  const { news, seen } = useNews();
  const { session, invites, lastSync, notes, reminders, dates } = useStore();
  const [tab, setTab] = useState<'all' | 'you' | 'invites'>('all');
  // What was new when the page opened stays marked while it is read.
  const [old, setOld] = useState(seen);
  useEffect(() => { void loadInvites(); void sync(); }, []);
  const newest = news[0]?.at ?? '';
  useEffect(() => { if (newest <= seen) return; const t = setTimeout(() => saveSettings({ inboxSeen: newest }), 1500); return () => clearTimeout(t); }, [newest, seen]);
  if (!session) return <div className="in thin"><Bar title="Inbox" to="board" /><NeedAccount icon="inbox" title="Nothing here yet" text="When you share a list, you see here what the others tick off and say. Sharing needs an account." /></div>;
  const shown = tab === 'invites' ? [] : news, count = news.length + invites.length;
  const chip = (k: typeof tab, l: string, n: number) => <button className="chip" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}{n > 0 && <span className="n">{n}</span>}</button>;
  return <div className="in thin"><Bar title="Inbox" to="board" end={news.some((n) => n.at > old) && <IB icon="check" label="Mark all as read" tone="bare" onClick={() => { setOld(newest); saveSettings({ inboxSeen: newest }); }} />} />
    <div className="chips" role="group" aria-label="Show">{chip('all', 'All', count)}{chip('you', 'From people', news.length)}{chip('invites', 'Invitations', invites.length)}</div>
    {(!!shown.length || (tab !== 'you' && !!invites.length) || (tab === 'all' && !!lastSync)) && <div className="group">
      {tab !== 'you' && invites.map((i) => <Invitation key={i.list} i={i} />)}
      {shown.map((n) => <button key={n.key} className="item" onClick={() => go(n.to)}><Pic a={n.avatar} name={n.name} /><span className="tx"><b>{n.title}</b><span className="ell">{n.sub}</span></span><span className="val">{noteStamp(n.at)}</span>{n.at > old && <i className="newdot" role="img" aria-label="New" />}</button>)}
      {tab === 'all' && lastSync && <Row icon="cloud" paper="green" title="Your backup is done" sub={plural(notes.length + reminders.filter((r) => !r.parent_id).length + dates.length, 'thing')} value={noteStamp(new Date(lastSync).toISOString())} />}</div>}
    {tab !== 'all' && !(tab === 'you' ? news : invites).length && <Empty icon={tab === 'you' ? 'chat' : 'users'} title={tab === 'you' ? 'All quiet' : 'No invitations'}><p>{tab === 'you' ? 'What people tick off or say in your shared lists shows up here.' : 'When someone invites your email address to a list, it waits here.'}</p></Empty>}
  </div>;
}
function Invitation({ i }: { i: Invite }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  const say = async (yes: boolean) => {
    setBusy(true);
    try { await api('/api/share', yes ? { accept: i.list } : { decline: i.list }); await loadInvites(); if (yes) { await sync(); go(`reminders/list/${i.list}`); toast(`You're in. Everyone sees what changes in ${i.name}.`, undefined, 'check'); } else { setOpen(false); toast('Invitation declined.'); } }
    catch (e) { toast((e as Error).message); setBusy(false); void loadInvites(); }
  };
  return <><div className="item"><Pic a={i.avatar} name={i.by} /><span className="tx"><b>{i.by} invited you to a list</b><span className="ell">{i.name}</span></span><button className="chip sm quiet" onClick={() => setOpen(true)}>Look</button></div>
    {open && <Sheet className="small" title={`Join “${i.name}”?`} onClose={() => setOpen(false)}><div className="row gap12"><Pic a={i.avatar} name={i.by} size={56} /><p className="muted grow">{i.by} would like your help. What anyone ticks off, everyone sees.{i.people > 1 ? ` ${i.people} people use it.` : ''} They see your name and picture.</p></div><button className="btn ink" disabled={busy} onClick={() => void say(true)}>{busy ? <><span className="spin" />One moment</> : 'Join the list'}</button><button className="btn" disabled={busy} onClick={() => void say(false)}>No, thanks</button></Sheet>}</>;
}

export function People() {
  const { session, lists, sent } = useStore(), wide = useWide(), me = session?.user.id;
  const [pick, setPick] = useState(false), [share, setShare] = useState<ReminderList | null>(null);
  useEffect(() => { void loadInvites(); }, []);
  if (!session) return <div className="in thin"><Bar title="People" to="settings" /><NeedAccount icon="users" title="Better together" text="Share a list with family or friends, and everyone sees what is done." /></div>;
  const shared = lists.filter((l) => l.shared), others = new Map<string, { name: string; avatar?: Avatar | null; lists: string[] }>();
  for (const l of shared) for (const m of l.shared!.members) if (m.id !== me) others.set(m.id, { name: m.name, avatar: m.avatar, lists: [...(others.get(m.id)?.lists ?? []), l.name] });
  const made = shared.filter((l) => l.shared!.owner === me).length, live = share && lists.find((l) => l.id === share.id);
  const again = async (list: string, email: string) => { try { const r = await api<{ sent: boolean }>('/api/share', { list, invite: email }); toast(r.sent ? 'Sent again.' : 'It is waiting in their Inbox.', undefined, 'check'); void loadInvites(); } catch (e) { toast((e as Error).message); } };
  const back = async (list: string, email: string) => { try { await api('/api/share', { list, uninvite: email }); await loadInvites(); toast('Invitation taken back.'); } catch (e) { toast((e as Error).message); } };
  const invite = <button className="btn ink" onClick={() => setPick(true)}><Icon name="plus" />Invite someone</button>;
  return <div className="in thin"><Bar title="People" to="settings" end={wide ? invite : undefined} />
    <p className="muted">Everyone you share a list with. They only see that list.</p>
    <div className="group"><Row lead={<Me size={44} />} title={`${session.user.name || 'You'}${session.user.name ? ', you' : ''}`} sub={made ? `Shares ${plural(made, 'list')}` : 'Not sharing yet'} />
      {[...others].map(([id, p]) => <Row key={id} lead={<Pic a={p.avatar} name={p.name} />} title={p.name} sub={p.lists.join(', ')} />)}
      {sent.map((s) => <div key={s.list + s.email} className="item"><Pic name={s.email} /><span className="tx"><b className="ell">{s.email}</b><span className="ell">Invited to {lists.find((l) => l.id === s.list)?.name ?? 'a list'}, not joined yet</span></span><button className="chip sm quiet" onClick={() => void again(s.list, s.email)}>Resend</button><IB icon="x" label={`Take back the invitation to ${s.email}`} tone="bare" size="sm" onClick={() => void back(s.list, s.email)} /></div>)}</div>
    {!wide && <div className="foot" style={{ display: 'grid' }}>{invite}</div>}
    {pick && <Sheet className="small" title="To which list?" onClose={() => setPick(false)}><div className="group">{sorted(lists).filter((l) => !l.shared || l.shared.owner === me).map((l) => <Row key={l.id} lead={<span className="tile" style={{ background: listColor(l.color), color: '#111113' }}><Icon name={l.shared ? 'users' : 'list'} size={21} /></span>} title={l.name} onClick={() => { setPick(false); setShare(l); }} />)}</div></Sheet>}
    {live && <ShareList list={live} onClose={() => setShare(null)} />}
  </div>;
}
