import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { go, openCapture, openSearch, newNote, setState, state, sync, useStore, waitingNames, back, sorted, continueWithoutAccount, toast, liveNotes } from '../lib/store';
import { VERSION, isAndroid, isMac, deviceWord } from '../lib/platform';
import { initials, listColor, plural } from '../lib/format';
import { startAlerts } from '../lib/notify';
import { Hosts, Icon, IB, Link, Row, useWide, confirm } from './ui';
import { Logo, Mark, Sticker, type IconName } from './art';
import { AddBar, addFolder, Board, mainMenu } from './Board';
import { newList, Reminders } from './Reminders';
import { Dates } from './Dates';
import { Money } from './Money';
import { Pager, TABS } from './Pager';
import { ShareIn } from './ShareIn';
import { Join } from './Together';
import { countKinds } from '../lib/organize';
import { listenIncoming, takeShared } from '../lib/incoming';
import { startNative } from '../lib/native';
import { Dashboard, GoogleBack } from './Dashboard';
import { Capture, Search } from './Capture';
import { About, Control, Help, PAGES, Privacy, Settings } from './Settings';
import { Approve, LinkSignIn, SignIn, StartWithout, Tour, TurnOn, Welcome } from './Gate';
import { useDays, useToday } from './data';
import { openMenu } from './ui';

const NotePage = lazy(() => import('./notes/NotePage').then((m) => ({ default: m.NotePage })));
const GATE = ['welcome', 'tour', 'start', 'signin', 'notifications'];
const OPEN = [...GATE, 'join', 'help', 'faq', 'about', 'privacy', 'setup'];

function useTheme() {
  const theme = useStore((s) => s.profile.settings.theme);
  const amoled = useStore((s) => s.profile.settings.amoled);
  const icon = useStore((s) => s.profile.settings.appIcon ?? 'ink');
  const ready = useStore((s) => s.ready);
  useEffect(() => {
    if (!ready) return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const put = () => {
      const pref = theme ?? 'system', dark = pref === 'dark' || (pref === 'system' && mq.matches), el = document.documentElement;
      el.dataset.theme = dark ? 'dark' : 'light';
      if (amoled) el.dataset.amoled = 'on'; else delete el.dataset.amoled;
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? (amoled ? '#000000' : '#0c0e0b') : '#f4f5f0');
      window.pinboardDesktop?.setTheme(pref);
      if (isAndroid) void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => undefined);
      // Read by theme.js before the first paint next time.
      try { localStorage.setItem('pinboard.theme', JSON.stringify({ theme: pref, amoled: !!amoled })); } catch { /* ignore */ }
    };
    put();
    mq.addEventListener('change', put);
    return () => mq.removeEventListener('change', put);
  }, [theme, amoled, ready]);
  useEffect(() => { if (ready) document.querySelector('link[rel=icon]')?.setAttribute('href', `/icons/tab-${icon}.svg`); }, [icon, ready]);
}

export function App() {
  useTheme();
  const { ready, started, route, capture, search, firstSync, expired, incoming } = useStore();
  const [splash, setSplash] = useState(true);
  useEffect(() => { if (ready) { const t = setTimeout(() => setSplash(false), 420); void startAlerts(); if (isAndroid) void import('@capacitor/splash-screen').then((m) => m.SplashScreen.hide()); return () => clearTimeout(t); } }, [ready]);
  useEffect(() => { if (ready) { startNative(); listenIncoming(); } }, [ready]);
  useKeys();
  useAndroidBack();
  const page = route.path[0] ?? '';
  useEffect(() => {
    if (!ready) return;
    if (page.startsWith('signin=') || page.startsWith('link=')) return;
    if (page === 'shared') { go('board', { replace: true }); void takeShared().catch(() => toast("Couldn't open what was shared. Try again.")); return; }
    if (page === 'new') { go('board', { replace: true }); if (route.path[1] === 'note') newNote(); else if (route.path[1] === 'reminder') openCapture({ text: '' }); else openCapture(); return; }
    if (!started && !OPEN.includes(page)) go('welcome', { replace: true });
    else if (started && (!page || page === 'welcome' || page === 'tour' || page === 'start')) go('board', { replace: true });
  }, [ready, started, page]);

  let view: ReactNode = null;
  if (ready) {
    if (page.startsWith('signin=')) view = <LinkSignIn token={page.slice(7)} />;
    else if (page.startsWith('link=')) view = <Approve hash={page.slice(5)} />;
    else if (page === 'join') view = <Join token={route.path[1] ?? ''} />;
    else if (page === 'signin') view = <SignIn />;
    else if (page === 'notifications') view = <TurnOn />;
    else if (page === 'sync') view = <NotSynced />;
    else if (page === 'offline') view = <Offline />;
    else if (page === 'setup') view = <SetUp />;
    else if (!started) view = page === 'tour' ? <Tour /> : page === 'start' ? <StartWithout /> : page === 'help' || page === 'faq' || page === 'about' || page === 'privacy' ? <div className="page bare"><Main page={page} /></div> : <Welcome />;
    else view = <Shell page={page} />;
  }
  return <>
    <div className="app">{view}</div>
    {ready && started && capture !== false && <Capture seed={capture} />}
    {ready && started && search && <Search />}
    {ready && started && incoming && <ShareIn x={incoming} />}
    {expired && started && page !== 'signin' && !page.startsWith('signin=') && <SignedOut />}
    <Hosts />
    {splash && <div className={`splash ${ready ? 'bye' : ''}`}><Mark size={92} on="dark" /><span style={{ font: '700 38px/1 var(--display)', letterSpacing: '-.03em' }}>pinboard<span style={{ color: 'var(--volt)' }}>.</span></span>{firstSync && <div className="dots"><div><i /><i /><i /></div>Syncing your board</div>}</div>}
  </>;
}

function Main({ page }: { page: string }) {
  const id = useStore((s) => s.route.path[1]);
  switch (page) {
    case 'note': return null;
    case 'reminders': return <Reminders />;
    case 'google': return <GoogleBack />;
    case 'dashboard': return <Dashboard />;
    case 'dates': return <Dates />;
    case 'money': return <Money />;
    case 'settings': return <Settings />;
    case 'control': return <Control />;
    case 'help': return <Help />;
    case 'faq': return <Help only />;
    case 'about': return <About />;
    case 'privacy': return <Privacy />;
    case 'board': case '': return <Board key={id} />;
    default: return <div className="in"><div className="empty" style={{ flex: 1, minHeight: 420 }}><Sticker a="var(--p-lilac)" badge="search" /><h1 className="h1">That page isn't here</h1><p>The link may be old.</p><button className="btn volt" onClick={() => go('board')}>Back to Board</button></div></div>;
  }
}

const SECTIONS = ['board', 'dashboard', 'reminders', 'dates', 'money'];
function Shell({ page }: { page: string }) {
  const wide = useWide();
  const path = useStore((s) => s.route.path);
  const section = page === 'note' ? 'board' : SECTIONS.includes(page) ? page : 'settings';
  const key = path.slice(0, 3).join('/');
  const tab = TABS.indexOf(path.join('/') || 'board');
  const last = useRef(Math.max(0, tab));
  if (tab >= 0) last.current = tab;
  const inner = page === 'note' ? <Suspense fallback={<div className="ed" style={{ background: 'var(--surface)' }} />}><NotePage id={path[1]} /></Suspense> : null;
  if (wide) return <div className="shell"><Side section={section} /><main className="main"><Top />{inner ?? <div className="scroll" key={key} tabIndex={-1}><Notice /><Main page={page} /></div>}</main></div>;
  const bar = tab >= 0 || page === 'board';
  return <main className="phone">
    <Pager at={last.current} on={tab >= 0} bar={bar} section={section} render={(t) => <><Notice />{screen(t)}</>} />
    {tab < 0 && <div className="over-pager">{inner ?? <div className={`page push ${bar ? '' : 'bare'}`} key={key}><Main page={page} /></div>}</div>}
  </main>;
}
/** A main screen, whatever the address says: the phone draws its neighbours too. */
function screen(tab: string) {
  switch (tab) {
    case 'board': return <Board root />;
    case 'dashboard': return <Dashboard />;
    case 'dates': return <Dates root />;
    case 'money': case 'money/khata': return <Money tab={tab} />;
    case 'settings': return <Settings root />;
    default: return <Reminders tab={tab.split('/')[1] ?? 'today'} />;
  }
}

/** One line at the top when something needs saying: offline, not synced, a new version. */
function Notice() {
  const { online, session, syncError, waiting, update, expired } = useStore();
  const pill = (icon: 'wifi-off' | 'circle-alert' | 'sparkle', text: string, run: () => void, end: string) => <button className="offline" style={{ marginBottom: 12, maxWidth: 720, marginInline: 'auto' }} onClick={run}><Icon name={icon} size={18} /><span className="grow">{text}</span><span style={{ color: 'var(--volt)', fontWeight: 500 }}>{end}</span></button>;
  if (update) return pill('sparkle', 'A new Pinboard is ready.', update, 'Update');
  if (!session || expired) return null;
  if (!online) return pill('wifi-off', 'Offline. Changes are saved here.', () => go('offline'), 'Details');
  if (syncError && waiting > 0) return pill('circle-alert', "Couldn't sync the last changes.", () => go('sync'), 'Look');
  return null;
}

function Side({ section }: { section: string }) {
  const s = useStore();
  const { path } = s.route;
  const t = useToday();
  const soon = useDays().filter((d) => d.days <= 30 && d.item.kind === 'mine').length;
  const here = path.join('/');
  const is = (to: string) => (here === to ? 'true' as const : undefined);
  const live = liveNotes(s.notes);
  const { kinds, unsorted } = countKinds(live);
  const tags = [...new Map(live.flatMap((n) => n.labels).map((l) => [l, 0])).keys()].slice(0, 8);
  const name = s.profile.display_name || s.session?.user.name;
  const mod = isMac ? '⌘' : 'Ctrl';
  return (
    <nav className="side" aria-label="Main">
      <Logo size={26} on="dark" />
      <button className="sfind" onClick={openSearch}><Icon name="search" size={18} />Search<span className="kbd">{mod} K</span></button>
      {([['board', 'Board', 'board', live.length], ['dashboard', 'Dashboard', 'activity', 0], ['reminders', 'Reminders', 'bell', t.dueToday], ['dates', 'Dates', 'gift', soon], ['money', 'Money', 'wallet', 0]] as const).map(([k, l, i, n]) => <Link key={k} to={k} aria-current={section === k ? 'page' : undefined}><Icon name={i} size={19} />{l}{n > 0 && <span className="n">{n}</span>}</Link>)}
      {section === 'board' && <>{!!kinds.length && <><div className="over">About</div>{kinds.map(({ kind, count }) => <Link key={kind.id} to={`board/kind/${kind.id}`} aria-current={is(`board/kind/${kind.id}`)}><Icon name={kind.icon as IconName} size={18} /><span className="ell">{kind.label}</span><span className="n">{count}</span></Link>)}{unsorted > 0 && <Link to="board/kind/other" aria-current={is('board/kind/other')}><Icon name="inbox" size={18} /><span className="ell">Not sorted</span><span className="n">{unsorted}</span></Link>}</>}<div className="over">Folders<button aria-label="New folder" title="New folder" onClick={addFolder}><Icon name="plus" size={15} /></button></div>{sorted(s.folders).map((f) => <Link key={f.id} to={`board/folder/${f.id}`} aria-current={is(`board/folder/${f.id}`)}><Icon name="folder" size={18} /><span className="ell">{f.name}</span><span className="n">{live.filter((n) => n.folder_id === f.id).length}</span></Link>)}{!s.folders.length && <span className="small" style={{ padding: '0 12px', color: '#8d9287' }}>None yet</span>}
        {!!tags.length && <><div className="over">Tags</div>{tags.map((l) => <Link key={l} to={`board/tag/${encodeURIComponent(l)}`} aria-current={is(`board/tag/${l}`)}><Icon name="tag" size={18} />{l}</Link>)}</>}</>}
      {section === 'reminders' && <><div className="over">Smart lists</div>{([['reminders', 'Today', 'calendar', t.dueToday], ['reminders/schedule', 'Schedule', 'clock', 0], ['reminders/flagged', 'Flagged', 'flag', t.open.filter((r) => r.flagged).length], ['reminders/all', 'All', 'list', t.open.length], ['reminders/done', 'Done', 'circle-check', 0], ['reminders/habits', 'Habits', 'flame', 0]] as const).map(([to, l, i, n]) => <Link key={to} to={to} aria-current={is(to)}><Icon name={i} size={18} />{l}{n > 0 && <span className="n">{n}</span>}</Link>)}
        <div className="over">Lists<button aria-label="New list" title="New list" onClick={newList}><Icon name="plus" size={15} /></button></div>{sorted(s.lists).map((l) => <Link key={l.id} to={`reminders/list/${l.id}`} aria-current={is(`reminders/list/${l.id}`)}><i className="dotc" style={{ color: listColor(l.color), width: 10, height: 10, margin: '0 4px' }} /><span className="ell">{l.name}</span><span className="n">{t.open.filter((r) => r.list_id === l.id).length}</span></Link>)}</>}
      {section === 'dates' && <><div className="over">In Dates</div>{([['dates', 'Coming up', 'calendar'], ['dates/ideas', 'Ideas', 'gift'], ['dates/messages', 'Messages', 'chat'], ['dates/setup', 'Set up', 'settings']] as const).map(([to, l, i]) => <Link key={to} to={to} aria-current={is(to)}><Icon name={i} size={18} />{l}</Link>)}</>}
      {section === 'money' && <><div className="over">In Money</div>{([['money', 'Spending', 'wallet'], ['money/khata', 'Khata', 'handshake']] as const).map(([to, l, i]) => <Link key={to} to={to} aria-current={is(to)}><Icon name={i} size={18} />{l}</Link>)}</>}
      {section === 'settings' && <><div className="over">Settings</div>{PAGES.map(([k, l, i]) => <Link key={k} to={`settings/${k}`} aria-current={is(`settings/${k}`) ?? (here === 'settings' && k === 'account' ? 'true' : undefined)}><Icon name={i} size={18} />{l}</Link>)}<Link to="help" aria-current={is('help')}><Icon name="help" size={18} />Help</Link><Link to="about" aria-current={is('about')}><Icon name="info" size={18} />About</Link></>}
      <span style={{ flex: 1, minHeight: 14 }} />
      {section !== 'settings' && <><Link to="board/archive" aria-current={is('board/archive')}><Icon name="archive" size={18} />Archive</Link><Link to="board/trash" aria-current={is('board/trash')}><Icon name="trash" size={18} />Recently Deleted</Link><Link to="settings"><Icon name="settings" size={18} />Settings</Link></>}
      <Link to={s.session ? 'settings/account' : 'signin'} className="me"><span className="avatar" style={{ width: 36, height: 36 }}>{s.session ? initials(name || s.session.user.email) : <Icon name="user" size={18} />}</span><span className="tx"><span className="ell" style={{ display: 'block', color: '#fff', fontSize: 14, fontWeight: 500 }}>{s.session ? name || s.session.user.email : 'On this device'}</span><span>{s.session ? (s.expired ? 'Signed out' : s.syncError ? 'Waiting to sync' : s.syncing ? 'Syncing…' : 'Synced') : 'Sign in to back up'}</span></span></Link>
    </nav>
  );
}
function Top() {
  const { profile, session } = useStore();
  const t = useToday();
  const dark = document.documentElement.dataset.theme === 'dark';
  const name = profile.display_name || session?.user.name || session?.user.email;
  return <header className="top"><AddBar big /><span className="grow" /><span className="chip line" style={{ boxShadow: 'none' }}><Icon name="calendar" size={17} />{new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span><IB icon={dark ? 'sun' : 'moon'} label={dark ? 'Light theme' : 'Dark theme'} onClick={() => import('../lib/store').then((m) => m.saveSettings({ theme: dark ? 'light' : 'dark' }))} /><IB icon="bell" label={t.dueToday ? `${plural(t.dueToday, 'reminder')} today` : 'Reminders'} dot={t.overdue.length > 0} onClick={() => go('reminders')} /><button className="avatar" aria-label="Menu" onClick={(e) => openMenu(e, mainMenu())}>{name ? initials(name) : <Icon name="user" size={18} />}</button></header>;
}

// ── Whole-page states ──

const State = ({ children, x = true }: { children: ReactNode; x?: boolean }) => <div className="state"><div className="in">{x && <div className="x" style={{ alignSelf: 'flex-start' }}><IB icon="chevron-left" label="Back" onClick={() => back()} /></div>}{children}</div></div>;
function Offline() {
  const { online, waiting } = useStore();
  useEffect(() => { if (online) back(); }, [online]);
  return <State><Sticker b="var(--p-blue)" badge="wifi-off" /><h1 className="h1">You're offline</h1><p className="muted">Keep going. Everything you add is saved on this {deviceWord} and goes to your account when you're back.</p>{waiting > 0 && <div className="card row" style={{ width: '100%', textAlign: 'left' }}><span className="tile"><Icon name="cloud" size={18} /></span><span className="grow">{plural(waiting, 'change')} waiting</span></div>}<div className="foot"><button className="btn volt" onClick={() => back()}>Back to my board</button></div></State>;
}
function NotSynced() {
  const { waiting, syncError, syncing } = useStore();
  useEffect(() => { if (!waiting && !syncError) { toast('Everything is synced.', undefined, 'check'); back(); } }, [waiting, syncError]);
  const names = waitingNames();
  return <State><Sticker b="var(--p-peach)" badge="cloud" tone="bad" /><h1 className="h1">Couldn't sync</h1><p className="muted">{syncError} Your changes are safe on this {deviceWord}.</p>{!!names.length && <div className="card rows" style={{ width: '100%', textAlign: 'left', paddingBlock: 4 }}>{names.slice(0, 4).map((n, i) => <Row key={i} icon="doc" title={n} />)}{names.length > 4 && <p className="small muted" style={{ padding: 10 }}>and {names.length - 4} more</p>}</div>}<div className="foot"><button className="btn volt" disabled={syncing} onClick={() => void sync()}>{syncing ? 'Trying…' : 'Try again'}</button><button className="btn quiet" onClick={() => back()}>Keep working</button></div></State>;
}
function SignedOut() {
  const w = useStore((s) => s.waiting);
  return <State x={false}><Sticker b="var(--p-lilac)" badge="lock" /><h1 className="h1">You've been signed out</h1><p className="muted">This happens after a long break, or when you sign out everywhere. Everything on this {deviceWord} is still here{w ? `, with ${plural(w, 'change')} waiting to sync` : ''}.</p><div className="foot"><button className="btn volt" onClick={() => go('signin')}>Sign in again</button><button className="btn quiet" onClick={async () => { if (await confirm({ title: 'Continue without an account?', text: 'This device keeps its copy, but it stops backing up.', ok: 'Continue' })) { await continueWithoutAccount(); go('board'); } }}>Use without an account</button></div></State>;
}
function SetUp() {
  const steps: [string, string][] = [['Create a free database', 'A MongoDB Atlas free cluster is enough. Copy its connection string.'], ['Add it to your site', 'Set MONGODB_URI and SESSION_SECRET in your Vercel environment variables.'], ['Choose how people sign in', 'An email sender (SMTP) or a Google client ID.']];
  return <State><Sticker a="var(--p-green)" badge="settings" tone="volt" /><h1 className="h1">Almost there</h1><p className="muted">This Pinboard works on its own already. Accounts and sync need three things from the person who runs it.</p><div className="card rows" style={{ width: '100%', textAlign: 'left' }}>{steps.map(([a, b], i) => <div key={a} className="item"><span className="tile brand"><b>{i + 1}</b></span><span className="tx"><b>{a}</b><span>{b}</span></span></div>)}</div><div className="foot"><button className="btn volt" onClick={() => window.open('https://github.com/fahadali63/pinboard/blob/main/INSTRUCTIONS.md', '_blank', 'noopener')}>Open the setup guide</button><button className="btn quiet" onClick={() => back('welcome')}>Use on this device</button></div></State>;
}

export class Guard extends Component<{ children: ReactNode }, { e: Error | null }> {
  state = { e: null as Error | null };
  static getDerivedStateFromError(e: Error) { return { e }; }
  componentDidCatch(e: Error) { console.error(e); }
  render() {
    const { e } = this.state;
    if (!e) return this.props.children;
    const text = `Pinboard ${VERSION}\n${location.hash.replace(/=[^&]+/g, '=…')}\n${e.stack ?? e.message}`;
    return <State x={false}><Sticker b="var(--p-yellow)" badge="triangle-alert" tone="warn" /><h1 className="h1">Something broke</h1><p className="muted">Your notes are safe. Reloading usually fixes it.</p><code className="chip sm mono ell" style={{ maxWidth: '100%', display: 'block', lineHeight: '34px' }}>{e.message.slice(0, 80)}</code><div className="foot"><button className="btn volt" onClick={() => { location.hash = '#/board'; location.reload(); }}>Reload</button><button className="btn quiet" onClick={() => void navigator.clipboard.writeText(text)}>Copy error details</button></div></State>;
  }
}

function useKeys() {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const s = state();
      if (!s.started || document.querySelector('dialog.full, dialog.alert')) return;
      const mod = isMac ? e.metaKey : e.ctrlKey;
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if (s.search) setState({ search: false }); else openSearch(); }
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'j') { e.preventDefault(); if (s.capture !== false) setState({ capture: false }); else openCapture(); }
      if (e.altKey && e.code === 'KeyN' && !mod) { e.preventDefault(); newNote(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
}
function useAndroidBack() {
  useEffect(() => {
    if (!isAndroid) return;
    const off = import('@capacitor/app').then(({ App: A }) => A.addListener('backButton', () => {
      const d = [...document.querySelectorAll('dialog[open]')].pop();
      if (d) { d.dispatchEvent(new Event('cancel', { cancelable: true })); return; }
      const p = state().route.path;
      if (p.length <= 1 && ['board', 'welcome', undefined].includes(p[0])) void A.minimizeApp(); else back(p.length > 1 ? p[0] : 'board');
    }));
    return () => { void off.then((l) => l.remove()); };
  }, []);
}
