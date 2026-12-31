// First run: welcome, a short tour, signing in, turning alerts on.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError } from '../lib/api';
import { back, go, saveSettings, start, state, toast, useStore } from '../lib/store';
import { alertReach, alertState, enableAlerts, type AlertState } from '../lib/notify';
import { isNative } from '../lib/platform';
import { Banner, Bars, Icon, IB, Link, Row, Sheet, useWide } from './ui';
import { AppTile, Logo, Picture } from './art';
import { googleButton, matchCode, sendEmail, verify, viaBrowser } from './account';

const Links = () => <div className="row gap24 small" style={{ justifyContent: 'center' }}><Link to="about" className="muted">About</Link><Link to="faq" className="muted">Questions</Link><Link to="privacy" className="muted">Privacy</Link></div>;
export const begin = () => { start(); go(state().profile.settings.notifyAsked ? 'board' : 'notifications', { replace: true }); };

const Slip = ({ c, kind, title, body, pin }: { c: string; kind: string; title: string; body: string; pin?: boolean }) => <div className={`note paper-${c}`}><span className="top1"><span>{kind}</span>{pin && <i />}</span><h3>{title}</h3><p>{body}</p></div>;
const Slips = () => <div className="demo" data-theme="light" aria-hidden="true" style={LIGHT}><Slip c="peach" kind="Dates" title="Ayesha's birthday" body="In 4 days" pin /><Slip c="yellow" kind="Recipes" title="Ammi's karahi" body="Never rush it" /></div>;
/** Paper on the dark cover stays light in every theme. */
const LIGHT = { '--p-peach': '#ffddd2', '--p-yellow': '#f7eccb', '--p-blue': '#e0e7ef', '--p-white': '#fff', '--text': '#111113', '--text-2': '#5f5f67' } as React.CSSProperties;

export function Welcome() {
  const wide = useWide();
  const without = <button className="btn sm" onClick={() => go('start')}>Use without an account</button>;
  if (wide) return (
    <div className="gate2"><div className="side2"><Logo on="dark" size={34} /><div className="mid"><Slips /></div><div className="d-l">Everything in its place.</div></div>
      <div className="form"><div className="in"><h1 className="d-m">Say it once. Stop carrying it.</h1><p className="lead">Notes, reminders, dates and money, on one board. Free, and it works without an account.</p><button className="btn pin" style={{ minHeight: 56, marginTop: 8 }} onClick={() => go('tour')}>Start<Icon name="arrow-right" /></button><button className="btn" style={{ minHeight: 56 }} onClick={() => go('signin')}>I already have a board</button><div className="center">{without}</div><div style={{ marginTop: 24 }}><Links /></div></div></div></div>
  );
  return (
    <div className="hello"><div className="dark"><Logo on="dark" size={34} /><Slips /><h1 className="d-l">Everything in its place.</h1></div>
      <div className="low"><p className="lead" style={{ color: 'var(--text)' }}>Notes, reminders, dates and money, on one board.</p><Swipe onDone={() => go('tour')} /><div className="row gap8 wrap" style={{ justifyContent: 'center' }}><button className="btn sm" onClick={() => go('signin')}>I already have a board</button>{without}</div><Links /></div></div>
  );
}
function Swipe({ onDone }: { onDone: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0);
  const from = useRef<number | null>(null);
  const max = () => box.current!.clientWidth - 64;
  const end = () => { if (from.current === null) return; from.current = null; if (x > max() * 0.7) { setX(max()); setTimeout(onDone, 140); } else setX(0); };
  return <div className="slide" ref={box}><span className="end" /><span style={{ zIndex: 1 }}>{x > max0(box.current) * 0.35 ? 'Keep going' : 'Slide to start'}</span>
    <button className="knob" aria-label="Start" style={{ transform: `translateX(${x}px)`, zIndex: 2, transition: from.current === null ? 'transform var(--slow) var(--spring)' : 'none', touchAction: 'none' }} onClick={(e) => { if (e.detail === 0 || x < 4) onDone(); }} onPointerDown={(e) => { from.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { if (from.current !== null) setX(Math.max(0, Math.min(max(), e.clientX - from.current))); }} onPointerUp={end} onPointerCancel={end}><Icon name="arrow-right" /></button></div>;
}
const max0 = (el: HTMLElement | null) => (el ? el.clientWidth - 64 : 1);

const Card = ({ children }: { children: ReactNode }) => <div className="card row" style={{ width: '100%', borderRadius: 28 }}>{children}</div>;
const STEPS: { t: string; text: string; bg: string; demo: ReactNode }[] = [
  { t: "Type it the way you'd say it", text: '“Kal 6 baje ammi ko call.” Pinboard finds the day, the time and the list, and shows you before it saves.', bg: 'var(--p-yellow)', demo: <div className="col gap12" style={{ width: 'min(330px, 100%)' }}><span className="bubble" style={{ alignSelf: 'flex-end' }}>Kal 6 baje ammi ko call</span><Card><span className="check" aria-checked="true" role="img" aria-label="Kept"><Icon name="check" size={15} w={3} /></span><span className="tx"><b>Call Ammi</b><span>Tomorrow, 6:00 PM</span></span></Card></div> },
  { t: 'Never miss a birthday, or a bill', text: 'You get a nudge days before, and on the day. Tick it off right from the alert.', bg: 'var(--p-peach)', demo: <Picture icon="cake" /> },
  { t: 'Everything finds its own place', text: "Share a bill, a recipe or a map from any app. Pinboard reads what it's about and puts it away.", bg: 'var(--p-green)', demo: <div className="demo"><Slip c="white" kind="Money" title="Gas bill" body="Due Friday" pin /><Slip c="blue" kind="Places" title="Karimabad" body="From Maps" /></div> },
];
export function Tour() {
  const wide = useWide();
  const [i, setI] = useState(0);
  const s = STEPS[i], last = i === STEPS.length - 1;
  const x0 = useRef(0);
  const next = () => (last ? go('signin') : setI(i + 1));
  const back1 = <IB icon="chevron-left" label="Back" onClick={() => (i ? setI(i - 1) : go('welcome'))} />, skip = <button className="btn white sm" onClick={() => go('signin')}>Skip</button>;
  const words = <><div role="img" aria-label={`Step ${i + 1} of 3`}><Bars done={i + 1} of={3} /></div><h1 className="d-m" style={{ minHeight: wide ? undefined : 80 }}>{s.t}</h1><p className="lead" style={{ minHeight: 72 }}>{s.text}</p><button className="btn ink" style={{ minHeight: 56 }} onClick={next}>{last ? 'Start' : 'Next'}</button></>;
  if (wide) return <div className="gate2"><div className="side2" style={{ background: s.bg, transition: 'background .3s', color: 'var(--text)' }}><Logo size={34} /><div className="mid" key={i} style={{ animation: 'rise .4s var(--out)' }}>{s.demo}</div><span /></div><div className="form"><div className="in"><div className="sect">{back1}<button className="btn sm" onClick={() => go('signin')}>Skip</button></div>{words}</div></div></div>;
  return <div className="tour" onPointerDown={(e) => { x0.current = e.clientX; }} onPointerUp={(e) => { const d = e.clientX - x0.current; if (d < -60 && !last) setI(i + 1); if (d > 60 && i) setI(i - 1); }}><div className="show" style={{ background: s.bg }}>{back1}{skip}<div key={i} style={{ display: 'grid', placeItems: 'center', width: '100%', animation: 'rise .4s var(--out)' }}>{s.demo}</div></div><div className="words">{words}</div></div>;
}

const Frame = ({ children }: { children: ReactNode }) => { const wide = useWide(); return wide ? <div className="gate2"><div className="side2"><Logo on="dark" size={34} /><div className="mid"><Slips /></div><div className="d-l">Lost phone, not a lost board.</div></div><div className="form"><div className="in">{children}</div></div></div> : <div className="gate"><div className="in">{children}</div></div>; };

export function SignIn() {
  const wide = useWide();
  const { config, started, online, expired, session } = useStore();
  const [email, setEmail] = useState(session?.user.email ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState('');
  const [link, setLink] = useState<string | null>(null);
  const g = useRef<HTMLDivElement>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => { if (config?.google && !isNative && g.current) googleButton(g.current, config.google).catch(() => undefined); }, [config?.google, sent]);
  const ok = !config || config.database;
  async function mail(e?: React.FormEvent) {
    e?.preventDefault();
    if (!/^\S+@\S+\.\S{2,}$/.test(email.trim())) { setErr('That email looks incomplete. Check the part after @.'); return; }
    setBusy(true); setErr('');
    try { await sendEmail(email.trim()); setSent(email.trim()); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }
  async function browser() {
    stop.current = new AbortController();
    try { await viaBrowser(setLink, stop.current.signal); } catch (e) { setErr((e as Error).message); } finally { setLink(null); }
  }
  if (sent) return <Code email={sent} onBack={() => setSent('')} />;
  const leave = () => (started ? back('settings') : back('welcome'));
  return (
    <Frame>
      <div className="mbar"><IB icon="chevron-left" label="Back" onClick={leave} /><span /><span /></div>
      {!wide && <AppTile size={56} />}
      <h1 className="d-m">{expired ? 'Welcome back' : 'Keep your board safe'}</h1>
      <p className="lead">{expired ? 'Sign in again to keep backing up. Everything on this device is still here.' : "Sign in and it's backed up, and the same on every device. Lost phone, not a lost board."}</p>
      {!online && <Banner tone="info" icon="wifi-off">You're offline. You can sign in once you're connected.</Banner>}
      {err && <Banner tone="bad" icon="circle-alert">{err}</Banner>}
      {!ok ? <><Banner tone="info">Accounts are not switched on for this Pinboard yet. Everything works on this device without one. <Link to="setup">Is this your Pinboard?</Link></Banner><button className="btn ink" onClick={() => (started ? back() : begin())}>Use on this device</button></> : <>
        {(config?.email ?? true) && <form className="col gap12" onSubmit={mail} noValidate><div className="field"><label htmlFor="email">Email</label><input id="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" className={`input ${err ? 'bad' : ''}`} placeholder="name@example.com" value={email} onChange={(e) => { setEmail(e.target.value); setErr(''); }} /></div><button className="btn ink" style={{ minHeight: 56 }} disabled={busy || !online}>{busy ? <><span className="spin" />Sending</> : 'Email me a link'}</button></form>}
        {(isNative || config?.google) && (config?.email ?? true) && <div className="or">or</div>}
        {isNative ? <button className="btn line" style={{ minHeight: 56 }} onClick={browser} disabled={!online}><Icon name="globe" />Sign in with your browser</button> : config?.google && <div ref={g} style={{ minHeight: 44, display: 'grid', justifyItems: 'center', colorScheme: 'light' }} />}
        {!started && <button className="btn" style={{ minHeight: 56 }} onClick={() => go('start')}>Use without an account</button>}
      </>}
      {link && <Sheet title="Continue in your browser" className="small" onClose={() => { stop.current?.abort(); setLink(null); }}><p className="muted">Sign in there, then check that it shows the same number:</p><Digits n={link} /><p className="row muted small" style={{ justifyContent: 'center' }}><span className="spin" />Waiting for your browser</p></Sheet>}
    </Frame>
  );
}

const Digits = ({ n }: { n: string }) => <div className="code show" role="img" aria-label={n.split('').join(' ')}>{[...n].map((c, i) => <i key={i}>{c}</i>)}</div>;

function Code({ email, onBack }: { email: string; onBack: () => void }) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [left, setLeft] = useState(45);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
  async function put(v: string) {
    const c = v.replace(/\D/g, '').slice(0, 6);
    setCode(c); setErr('');
    if (c.length < 6 || busy) return;
    setBusy(true);
    try { await verify({ email, code: c }); } catch (e) { setErr((e as Error).message); setCode(''); } finally { setBusy(false); }
  }
  return (
    <Frame>
      <div className="row"><IB icon="chevron-left" label="Back" onClick={onBack} /></div>
      <Picture icon="mail" size={168} />
      <h1 className="d-m">Check your email</h1><p className="lead">We sent a link and a 6-digit code to <b style={{ color: 'var(--text)' }}>{email}</b>. It works for 15 minutes. Look in spam too.</p>
      <div className="code" aria-hidden={false}>{Array.from({ length: 6 }, (_, i) => <i key={i} className={i === code.length ? 'at' : ''} aria-hidden="true">{code[i] ?? ''}</i>)}<input aria-label="6-digit code" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} onChange={(e) => void put(e.target.value)} /></div>
      {err && <Banner tone="bad" icon="circle-alert">{err}</Banner>}{busy && <p className="muted row"><span className="spin" />Checking</p>}
      <div className="row gap8 wrap"><button className="btn" disabled={left > 0} onClick={async () => { try { await sendEmail(email); setLeft(45); toast('Sent again.', undefined, 'check'); } catch (e) { setErr((e as Error).message); } }}>{left > 0 ? `Send again in 0:${String(left).padStart(2, '0')}` : 'Send again'}</button><button className="btn" onClick={onBack}>Other email</button></div>
    </Frame>
  );
}

/** Opened from the emailed link. */
export function LinkSignIn({ token }: { token: string }) {
  const [dead, setDead] = useState('');
  const once = useRef(false);
  useEffect(() => { if (once.current) return; once.current = true; verify({ link: token }).catch((e: ApiError) => setDead(e.message)); }, []);
  return <Frame>{dead ? <div className="empty" style={{ flex: 1 }}><Picture icon="mail" /><h1 className="h-m">That link has expired</h1><p>Links work once, for 15 minutes. Ask for a new one and use it right away.</p><button className="btn ink" onClick={() => go('signin', { replace: true })}>Get a new link</button></div> : <div className="empty" style={{ flex: 1 }} role="status"><span className="spin" style={{ width: 40, height: 40, margin: 10 }} /><h1 className="h-t">Signing you in</h1></div>}</Frame>;
}

/** Opened in a browser by the Android or desktop app. */
export function Approve({ hash }: { hash: string }) {
  const session = useStore((s) => s.session);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (!session) { sessionStorage.setItem('pinboard.approve', hash); go('signin'); } }, [session]);
  if (!session) return null;
  return <Frame><div className="empty" style={{ flex: 1 }}><Picture icon={done ? 'check' : 'lock'} />{done ? <><h1 className="h-m">You're signed in there</h1><p>Go back to the Pinboard app. You can close this page.</p><button className="btn" onClick={() => go('board', { replace: true })}>Open my board here</button></> : <><h1 className="h-m">Is this you?</h1><p>You asked to sign in on another device. Only go on if it shows this number too.</p><Digits n={matchCode(hash)} /><p className="small">as {session.user.email}</p>{err && <Banner tone="bad" icon="circle-alert">{err}</Banner>}<button className="btn ink block" onClick={async () => { try { await api('/api/auth/device', { approve: hash }); setDone(true); } catch (e) { setErr((e as Error).message); } }}>Yes, sign me in</button><button className="btn danger-soft block" onClick={() => go('board', { replace: true })}>No, that's not me</button></>}</div></Frame>;
}

export function StartWithout() {
  return <><Welcome /><Sheet className="small" title="Just this device?" onClose={() => back('welcome')}><p className="muted">That works. Everything but these three things is the same, and you can sign in later and keep it all.</p><div className="group"><Row icon="cloud" title="No backup" sub="If you clear this app, the board goes too" /><Row icon="laptop" title="One device" sub="Your board won't show anywhere else" /><Row icon="mic" title="Typing first" sub="Reading photos needs an account, and so does talking on some devices" /></div><button className="btn ink" onClick={begin}>Use on this device</button><button className="btn" onClick={() => go('signin')}>Sign in instead</button></Sheet></>;
}

export function TurnOn() {
  const [st, setSt] = useState<AlertState | null>(null);
  const [reach, setReach] = useState('');
  const wide = useWide();
  const leave = () => { saveSettings({ notifyAsked: true }); go('board', { replace: true }); };
  useEffect(() => { alertState().then((s) => { setSt(s); if (s === 'on' || s === 'unsupported') leave(); }); }, []);
  async function on() {
    const s = await enableAlerts();
    setSt(s);
    if (s !== 'on') return;
    if ((await alertReach()) === 'open') { setReach('open'); return; }
    toast('Alerts are on.', undefined, 'check'); leave();
  }
  if (!st) return null;
  return (
    <Frame>
      <div className="col gap16" style={{ flex: wide ? undefined : 1, justifyContent: 'center', alignItems: 'center' }} aria-hidden="true"><Picture icon="bell" /><div className="card row" style={{ width: '100%', boxShadow: 'inset 0 0 0 1px var(--line)' }}><AppTile size={40} /><span className="tx"><b>Call Ammi</b><span>Now</span></span></div></div>
      <h1 className="d-m">Can we ring when it's time?</h1>
      {reach === 'open' ? <><p className="lead">Alerts are on while Pinboard is open in a tab. To get them with it closed, sign in, or install the app for Android, Windows, Mac or Linux.</p><button className="btn ink" onClick={leave}>Open my board</button></>
        : st === 'denied' ? <><p className="lead">Notifications are blocked for Pinboard. Allow them in your {isNative ? 'phone\'s' : 'browser\'s'} settings, then come back.</p><button className="btn ink" onClick={leave}>Open my board</button></>
        : st === 'needs-install' ? <><p className="lead">On iPhone, first add Pinboard to your Home Screen: tap Share, then Add to Home Screen. Open it from there to turn alerts on.</p><button className="btn ink" onClick={leave}>Open my board</button></>
        : <><p className="lead">Birthdays days ahead, reminders on time, and one tap to finish them.</p><button className="btn ink" style={{ minHeight: 54 }} onClick={on}>Turn on alerts</button><button className="btn" onClick={leave}>Not now</button></>}
    </Frame>
  );
}
