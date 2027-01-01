// Apps that may use this Pinboard, such as Claude: saying yes, and ending it.
import { useEffect, useState } from 'react';
import { api, type ApiError } from '../lib/api';
import { noteStamp } from '../lib/format';
import { SITE } from '../lib/platform';
import { go, sync, toast, useStore } from '../lib/store';
import { Picture } from './art';
import { Bar } from './Board';
import { Banner, confirm, Empty, Head, Icon, Row, Switch, useWide } from './ui';

type App = { id: string; name: string; money: boolean; write: boolean; at: string; used: string };

/** Where Claude sends the person to decide. Nothing is given before they tap the button. */
export function Connect() {
  const q = useStore((s) => s.route.query), session = useStore((s) => s.session), expired = useStore((s) => s.expired);
  const [who, setWho] = useState<{ name: string; here: boolean; email: string; write: boolean } | null>(null), [err, setErr] = useState(q.get('problem') ?? ''), [busy, setBusy] = useState(false), [money, setMoney] = useState(true), [write, setWrite] = useState(true), [gone, setGone] = useState(false);
  const ask = Object.fromEntries(q), ready = !!session && !expired;
  useEffect(() => {
    if (err) return;
    if (!ready) { sessionStorage.setItem('pinboard.connect', q.toString()); go('signin'); return; }
    api<NonNullable<typeof who>>('/api/oauth/approve', { ask }).then(setWho).catch((e: ApiError) => setErr(e.message));
  }, [ready]);
  const say = async (answer: 'yes' | 'no') => {
    setBusy(true);
    try { if (answer === 'yes') await sync(); const r = await api<{ to: string }>('/api/oauth/approve', { ask, answer, money, write: write && !!who?.write }); setGone(true); location.replace(r.to); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const sees = (icon: 'doc' | 'bell' | 'cake' | 'target', title: string, sub: string) => <div className="item"><Icon name={icon} size={22} /><span className="tx"><b>{title}</b><span>{sub}</span></span><Icon name="check" size={18} /></div>;
  return <div className="state"><div className="in">
    {err ? <><Picture icon="link" /><h1 className="h-m">That didn't work</h1><p className="muted">{err}</p><div className="foot"><button className="btn ink" onClick={() => go('board', { replace: true })}>Go to my board</button></div></>
      : !who ? <div className="row muted" role="status"><span className="spin" />One moment</div>
      : gone ? <><Picture icon="check" /><h1 className="h-m">Going back to {who.name}</h1><p className="muted">You can close this page if nothing happens.</p></>
      : <><Picture icon="eye" size={150} /><h1 className="h-m">Let {who.name} use your Pinboard?</h1><p className="muted">Signed in as {who.email}. This is what it can see:</p>
        {who.here && <Banner tone="warn" icon="triangle-alert">This is for an app on this computer. Only go on if you just started it yourself.</Banner>}
        <div className="group" style={{ width: '100%', textAlign: 'left' }}>{sees('doc', 'Notes', 'Not the locked ones, only their titles')}{sees('bell', 'Reminders and lists', 'With comments in shared lists')}{sees('cake', 'Dates', 'Birthdays and special days')}{sees('target', 'Habits, goals and time', 'How they are going')}
          <div className="item"><Icon name="wallet" size={22} /><span className="tx"><b>Money and Khata</b><span>What you spend, and who owes whom</span></span><Switch on={money} set={setMoney} label="Money and Khata" /></div></div>
        {who.write && <div className="group" style={{ width: '100%', textAlign: 'left' }}><div className="item"><Icon name="pencil" size={22} /><span className="tx"><b>Add and change things</b><span>{write ? 'Write notes, set reminders, tick things off. It can’t delete anything for good.' : 'Off. It can only look.'}</span></span><Switch on={write} set={setWrite} label="Add and change things" /></div></div>}
        <p className="small muted">What it reads goes to {who.here ? 'that app' : 'Anthropic, who make Claude'}. End it any time in Settings, Connected apps.</p>
        <div className="foot"><button className="btn pin" disabled={busy} onClick={() => void say('yes')}>{busy ? <><span className="spin" />One moment</> : write && who.write ? 'Yes, go on' : 'Yes, only look'}</button><button className="btn" disabled={busy} onClick={() => void say('no')}>No</button></div></>}
  </div></div>;
}

export function Apps() {
  const session = useStore((s) => s.session), wide = useWide();
  const [d, setD] = useState<{ url: string; apps: App[] } | null>(null), [err, setErr] = useState('');
  const load = () => { setErr(''); api<NonNullable<typeof d>>('/api/oauth/apps').then(setD).catch((e: ApiError) => setErr(e.message)); };
  useEffect(() => { if (session) load(); }, [session?.user.id]);
  if (!session) return <div className="in thin"><Bar title="Connected apps" to="settings" /><Empty icon="plug" title="Connecting needs an account"><p>Claude reads what is backed up in your account.</p><button className="btn ink" onClick={() => go('signin')}>Sign in</button></Empty></div>;
  const url = d?.url ?? `${SITE}/mcp`;
  const end = async (a: App) => { if (!(await confirm({ title: `Disconnect ${a.name}?`, text: 'It can read and change nothing from now on. What it read before stays in your chats there.', ok: 'Disconnect', danger: true }))) return; try { setD(await api('/api/oauth/apps', { id: a.id }, 'DELETE')); toast(`${a.name} is disconnected.`, undefined, 'check'); } catch (e) { toast((e as Error).message); } };
  const copy = () => { void navigator.clipboard.writeText(url).then(() => toast('Address copied.', undefined, 'check'), () => toast('Hold the address to copy it.')); };
  const connected = <>{!!d?.apps.length && <><Head title="Can use your Pinboard" /><div className="group">{d.apps.map((a) => <div key={a.id} className="item"><span className="tile paper-peach"><Icon name={a.write ? 'pencil' : 'eye'} size={21} /></span><span className="tx"><b>{a.name}</b><span>{a.write ? 'Reads and changes' : 'Only reads'}{a.money ? '' : ', without Money'}. Last used {noteStamp(a.used)}</span></span><button className="chip sm quiet" onClick={() => void end(a)}>Disconnect</button></div>)}</div></>}{err && <Banner tone="bad" icon="circle-alert">{err} <button style={{ textDecoration: 'underline', fontWeight: 600 }} onClick={load}>Try again</button></Banner>}</>;
  return <div className="in"><Bar title="Connected apps" to="settings" /><div className={wide ? 'grid2' : 'col gap16'}><div className="col gap16">{connected}
    <section className="card big col gap12"><div><h2 className="h-s">Use Pinboard from Claude</h2><p className="small muted" style={{ marginTop: 4 }}>Claude can look through your notes, reminders and dates, and write things down for you. You choose which when you connect.</p></div>
      <div className="addbar"><input readOnly aria-label="Address for Claude" value={url} onFocus={(e) => e.target.select()} /><button className="btn ink sm" onClick={copy}><Icon name="copy" size={17} />Copy</button></div>
      <ol className="steps small"><li>In Claude, open Settings, then Connectors.</li><li>Choose “Add custom connector” and paste the address.</li><li>Tap Connect, sign in to Pinboard, and choose what it may do.</li></ol>
      <p className="small muted">Then try “Put milk on my Groceries list in Pinboard”. To change what it may do, disconnect it and connect again.</p></section></div>
    <div className="group"><Row icon="calendar" paper="blue" title="Google" sub="Calendar, Tasks and Gmail, shown in Pinboard" to="settings/calendars" /><Row icon="calendar" paper="none" title="Apple or Outlook calendar" sub="With a link" to="settings/calendars" /></div></div></div>;
}
