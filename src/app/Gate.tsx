// First run: welcome, a short tour, signing in, turning alerts on.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError } from '../lib/api';
import { back, go, saveSettings, start, state, toast, useStore } from '../lib/store';
import { alertReach, alertState, enableAlerts, type AlertState } from '../lib/notify';
import { isNative } from '../lib/platform';
import { Banner, Check, Icon, IB, Link, Sheet, useWide } from './ui';
import { Groceries, Logo, PaperPile, Sticker, Wave, type IconName } from './art';
import { googleButton, matchCode, sendEmail, verify, viaBrowser } from './account';

const Links = ({ light }: { light?: boolean }) => <div className="row gap24 small" style={{ justifyContent: 'center', opacity: light ? 0.8 : 1 }}><Link to="about" className="muted">About</Link><Link to="faq" className="muted">FAQ</Link><Link to="privacy" className="muted">Privacy</Link></div>;
export const begin = () => { start(); go(state().profile.settings.notifyAsked ? 'board' : 'notifications', { replace: true }); };

export function Welcome() {
  const wide = useWide();
  const without = <button className="btn quiet" onClick={() => go('start')}>Use without an account</button>;
  if (wide) return (
    <div className="gate2 flip"><div className="side2"><Logo on="volt" size={30} /><div className="art"><div style={{ scale: '1.35' }}><PaperPile volt /></div></div><span className="small">Notes, reminders and dates on one board.</span></div>
      <div className="form"><div className="in" style={{ width: 'min(470px,100%)' }}><h1 className="d-l">Everything you keep, <span className="serif">held by one pin.</span></h1><p className="lead">Notes, reminders and the dates you care about, all on one calm board.</p><div className="row gap12 wrap" style={{ marginTop: 10 }}><button className="btn volt" style={{ minHeight: 56, paddingInline: 28 }} onClick={() => go('tour')}>Get started<Icon name="arrow-right" size={18} /></button><button className="btn" style={{ minHeight: 56 }} onClick={() => go('signin')}>Sign in</button></div><div>{without}</div><div style={{ marginTop: 40, display: 'flex' }}><Links /></div></div></div></div>
  );
  return (
    <div className="gate"><div className="in"><div className="row" style={{ justifyContent: 'space-between' }}><Logo /><button className="btn sm line" onClick={() => go('help')}>Help</button></div>
      <div style={{ flex: 1, display: 'grid', alignItems: 'center', minHeight: 250 }}><PaperPile /></div>
      <h1 className="d-l center" style={{ fontSize: 'clamp(36px,11.4vw,46px)', lineHeight: 1.03 }}>Everything you keep, <span className="serif">held by one pin.</span></h1><p className="lead center">Notes, reminders and the dates you care about, all on one calm board.</p>
      <Swipe onDone={() => go('tour')} />{without}<Links /></div></div>
  );
}
function Swipe({ onDone }: { onDone: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0);
  const from = useRef<number | null>(null);
  const max = () => box.current!.clientWidth - 60;
  const end = () => { if (from.current === null) return; from.current = null; if (x > max() * 0.7) { setX(max()); setTimeout(onDone, 140); } else setX(0); };
  return <div className="slide" ref={box}><span className="fill" style={{ width: x ? x + 60 : 0 }} /><span style={{ opacity: Math.max(0, 1 - x / 140), paddingLeft: 30 }}>Swipe to get started</span><span className="end" style={{ opacity: Math.max(0, 1 - x / 200) }}><Icon name="arrow-right" size={18} /></span>
    <button className="knob" aria-label="Get started" style={{ transform: `translateX(${x}px)`, transition: from.current === null ? 'transform var(--slow) var(--spring)' : 'none', touchAction: 'none' }} onClick={(e) => { if (e.detail === 0 || x < 4) onDone(); }} onPointerDown={(e) => { from.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { if (from.current !== null) setX(Math.max(0, Math.min(max(), e.clientX - from.current))); }} onPointerUp={end} onPointerCancel={end}><Icon name="arrow-right" /></button></div>;
}

const STEPS: { a: string; b: string; text: string; demo: ReactNode; bg: string }[] = [
  { a: 'Type it', b: 'or say it.', text: 'Write the way you talk. Pinboard finds the day, the time and the list.', bg: 'var(--p-lilac)', demo: <div className="col gap12" style={{ width: 'min(330px,86%)' }}><div className="card" style={{ borderRadius: 26 }}>“Remind me to call mum at 6 tomorrow”<div style={{ marginTop: 10 }}><Wave live n={22} /></div></div><div className="card row"><span className="tile brand"><Icon name="bell" /></span><span><b style={{ display: 'block' }}>Call mum</b><span className="row gap8" style={{ marginTop: 4 }}><span className="tag" style={{ background: 'var(--volt)', color: '#0c0e0b' }}>Tomorrow, 6:00 PM</span></span></span></div></div> },
  { a: 'Notes that', b: 'keep up.', text: 'Checklists, scans, drawings and sums that work themselves out.', bg: 'var(--p-green)', demo: <div style={{ position: 'relative', width: 280, height: 250 }}><div style={{ position: 'absolute', left: 30, top: 32 }}><Groceries w={196} tilt={-4} /></div><span className="math-result mono" style={{ position: 'absolute', right: -14, bottom: 14, boxShadow: 'var(--e2)', padding: '7px 14px', borderRadius: 14 }}>12 x 450 = 5,400</span></div> },
  { a: 'Never miss', b: 'what matters.', text: 'Birthdays days ahead, reminders on time, and one tap to finish them.', bg: 'var(--p-peach)', demo: <div className="col gap12" style={{ width: 'min(320px,86%)' }}><div className="stat volt" style={{ minHeight: 130, borderRadius: 32 }}><span className="over" style={{ color: 'inherit' }}>Next up</span><span className="num" style={{ fontSize: 46, lineHeight: '46px' }}>5<span className="serif" style={{ fontSize: 30, marginLeft: 8 }}>days</span></span><span className="small">Ayesha's birthday</span></div><div className="card row"><Check on toggle={() => undefined} label="Example" /><span><b style={{ display: 'block' }}>Take medicine</b><span className="small muted">Every day, 9:00 AM</span></span></div></div> },
];
export function Tour() {
  const wide = useWide();
  const [i, setI] = useState(0);
  const s = STEPS[i], last = i === STEPS.length - 1;
  const x0 = useRef(0);
  const next = () => (last ? go('signin') : setI(i + 1));
  const top = <div className="row" style={{ justifyContent: 'space-between' }}><IB icon="chevron-left" label="Back" onClick={() => (i ? setI(i - 1) : go('welcome'))} /><button className="btn sm line" onClick={() => go('signin')}>Skip</button></div>;
  const words = <><h1 className="d-l" style={wide ? undefined : { fontSize: 44, lineHeight: '46px' }}>{s.a} <span className="serif">{s.b}</span></h1><p className="lead">{s.text}</p></>;
  const pips = <div className="pips" aria-label={`Step ${i + 1} of 3`}>{STEPS.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</div>;
  if (wide) return <div className="gate2 flip"><div className="side2" style={{ background: s.bg, transition: 'background .4s', color: 'var(--text)' }}><Logo /><div className="art" key={i} style={{ scale: '1.2', animation: 'rise .5s var(--out)' }}>{s.demo}</div><span /></div><div className="form"><div className="in" style={{ width: 'min(440px,100%)' }}>{top}<div style={{ height: 40 }} />{words}{pips}<button className="btn volt" style={{ minHeight: 56, marginTop: 16 }} onClick={next}>{last ? 'Start using Pinboard' : 'Next'}</button></div></div></div>;
  return <div className="gate"><div className="in" onPointerDown={(e) => { x0.current = e.clientX; }} onPointerUp={(e) => { const d = e.clientX - x0.current; if (d < -60 && !last) setI(i + 1); if (d > 60 && i) setI(i - 1); }}>{top}<div key={i} style={{ flex: 1, minHeight: 300, display: 'grid', placeItems: 'center', borderRadius: 40, background: s.bg, animation: 'fade .4s' }}>{s.demo}</div>{words}<div className="row" style={{ justifyContent: 'space-between', marginTop: 6 }}>{pips}<button className="btn volt" style={{ minHeight: 56, paddingInline: 28 }} onClick={next}>{last ? 'Start using Pinboard' : 'Next'}</button></div></div></div>;
}

const Frame = ({ children, dark }: { children: ReactNode; dark?: boolean }) => { const wide = useWide(); return wide ? <div className="gate2"><div className={`side2 ${dark ? 'dark' : ''}`}><Logo on={dark ? 'dark' : 'volt'} size={30} /><div className="art"><div style={{ scale: '1.2' }}><PaperPile volt={!dark} /></div></div><div className="d-m">Your board, <span className="serif">on every device.</span></div></div><div className="form"><div className="in">{children}</div></div></div> : <div className="gate"><div className="in">{children}</div></div>; };
const WHY: [IconName, string, string][] = [['cloud', 'Backed up automatically', 'A lost phone is not a lost board.'], ['phone', 'On every device', 'Phone, computer and browser stay the same.'], ['bell', 'Alerts when the app is closed', 'Also in your browser.'], ['sparkle', 'Smarter Capture and search', 'Speak freely, find by meaning.']];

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
      <div className="row" style={{ justifyContent: 'space-between' }}><IB icon="chevron-left" label="Back" onClick={leave} />{!wide && <Logo size={22} />}<span style={{ width: 44 }} /></div>
      <h1 className="d-m" style={{ marginTop: wide ? 20 : 8 }}>{expired ? 'Welcome back' : 'Sign in'}</h1>
      <p className="lead">{expired ? 'Sign in again to keep syncing. Everything on this device is still here.' : 'We\'ll email you a link and a code. No password to remember.'}</p>
      {!online && <Banner tone="info" icon="wifi-off">You're offline. You can sign in once you're connected.</Banner>}
      {err && <Banner tone="bad" icon="circle-alert">{err}</Banner>}
      {!ok ? <><Banner tone="info">Accounts are not switched on for this Pinboard yet. Everything works on this device without one. <Link to="setup">Is this your Pinboard?</Link></Banner><button className="btn volt" onClick={() => (started ? back() : begin())}>Use on this device</button></> : <>
        {(config?.email ?? true) && <form className="col gap12" onSubmit={mail} noValidate><div className="field"><label htmlFor="email">Email</label><input id="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" className={`input ${err ? 'bad' : ''}`} placeholder="you@example.com" value={email} onChange={(e) => { setEmail(e.target.value); setErr(''); }} /></div><button className="btn volt" style={{ minHeight: 54 }} disabled={busy || !online}>{busy ? <><span className="spin" />Sending…</> : <><Icon name="mail" />Email me a link</>}</button></form>}
        {(isNative || config?.google) && (config?.email ?? true) && <div className="or">or</div>}
        {isNative ? <button className="btn ink" style={{ minHeight: 54 }} onClick={browser} disabled={!online}><Icon name="globe" />Sign in with your browser</button> : config?.google && <div ref={g} style={{ minHeight: 44, display: 'grid', justifyItems: 'center', colorScheme: 'light' }} />}
        {!expired && <div className="card" style={{ marginTop: 6 }}><div className="over" style={{ marginBottom: 10 }}>Why sign in</div>{WHY.map(([i, a, b]) => <div key={a} className="row" style={{ padding: '7px 0', alignItems: 'flex-start' }}><span className="brandtext"><Icon name={i} /></span><span><b style={{ fontWeight: 500, display: 'block' }}>{a}</b><span className="small muted">{b}</span></span></div>)}</div>}
        {!started && <button className="btn quiet" onClick={() => go('start')}>Skip for now</button>}
      </>}
      {link && <Sheet title="Continue in your browser" className="small" onClose={() => { stop.current?.abort(); setLink(null); }}><p className="muted">Sign in there, then check that it shows the same number:</p><p className="num center" style={{ fontSize: 48, lineHeight: '60px', letterSpacing: '.08em' }}>{link}</p><p className="row muted small" style={{ justifyContent: 'center' }}><span className="spin" />Waiting for your browser</p></Sheet>}
    </Frame>
  );
}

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
      <div style={{ display: 'grid', placeItems: 'center', padding: '10px 0' }}><Sticker a="var(--p-lilac)" badge="mail" tone="volt"><span className="small center" style={{ padding: 12 }}>Your sign-in link</span></Sticker></div>
      <h1 className="d-m center">Check your email</h1><p className="lead center">We sent a link and a 6-digit code to <b style={{ color: 'var(--text)' }}>{email}</b>.</p>
      <div className="code" aria-hidden={false}>{Array.from({ length: 6 }, (_, i) => <i key={i} className={i === code.length ? 'at' : ''} aria-hidden="true">{code[i] ?? ''}</i>)}<input aria-label="6-digit code" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} onChange={(e) => void put(e.target.value)} /></div>
      {err && <Banner tone="bad" icon="circle-alert">{err}</Banner>}{busy && <p className="muted center">Checking…</p>}
      <p className="small muted center">It works for 15 minutes. Look in spam too.</p>
      <button className="btn" disabled={left > 0} onClick={async () => { try { await sendEmail(email); setLeft(45); toast('Sent again.', undefined, 'check'); } catch (e) { setErr((e as Error).message); } }}>{left > 0 ? `Send again in 0:${String(left).padStart(2, '0')}` : 'Send again'}</button><button className="btn quiet" onClick={onBack}>Use a different email</button>
    </Frame>
  );
}

/** Opened from the emailed link. */
export function LinkSignIn({ token }: { token: string }) {
  const [dead, setDead] = useState('');
  const once = useRef(false);
  useEffect(() => { if (once.current) return; once.current = true; verify({ link: token }).catch((e: ApiError) => setDead(e.message)); }, []);
  return <Frame>{dead ? <div className="empty" style={{ flex: 1 }}><Sticker b="var(--p-peach)" badge="clock" tone="bad" /><h1 className="h1">That link has expired</h1><p>Links work once, for 15 minutes. Ask for a new one and use it right away.</p><button className="btn volt block" onClick={() => go('signin', { replace: true })}>Get a new link</button></div> : <div className="empty" style={{ flex: 1 }} role="status"><span className="spin" style={{ width: 34, height: 34 }} /><h1 className="h2">Signing you in…</h1></div>}</Frame>;
}

/** Opened in a browser by the Android or desktop app. */
export function Approve({ hash }: { hash: string }) {
  const session = useStore((s) => s.session);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (!session) { sessionStorage.setItem('pinboard.approve', hash); go('signin'); } }, [session]);
  if (!session) return null;
  return <Frame><div className="empty" style={{ flex: 1, gap: 14 }}><Sticker a="var(--p-blue)" badge={done ? 'check' : 'phone'} tone="volt" />{done ? <><h1 className="h1">You're signed in there</h1><p>Go back to the Pinboard app. You can close this page.</p><button className="btn" onClick={() => go('board', { replace: true })}>Open my board here</button></> : <><h1 className="h1">Sign in to the app?</h1><p>Only continue if you just asked for this in the Pinboard app and it shows this number:</p><b className="num" style={{ fontSize: 48, lineHeight: '56px', letterSpacing: '.08em' }}>{matchCode(hash)}</b><p className="small">as {session.user.email}</p>{err && <Banner tone="bad" icon="circle-alert">{err}</Banner>}<button className="btn volt block" onClick={async () => { try { await api('/api/auth/device', { approve: hash }); setDone(true); } catch (e) { setErr((e as Error).message); } }}>Yes, sign me in</button><button className="btn quiet" onClick={() => go('board', { replace: true })}>Cancel</button></>}</div></Frame>;
}

export function StartWithout() {
  const checks = ['Your board lives only on this device', 'If you clear this app\'s data, it is gone', 'You can sign in any time and keep everything'];
  return <><Welcome /><Sheet className="small" title="Use without an account" onClose={() => back('welcome')}><Banner tone="warn" icon="info">There is no backup until you sign in.</Banner><div className="card rows">{checks.map((c) => <div key={c} className="item" style={{ minHeight: 48 }}><span className="brandtext"><Icon name="check" size={18} /></span><span>{c}</span></div>)}</div><p className="small muted">Notes, reminders, dates, scans and typing into Capture all work without one.</p><div className="two"><button className="btn" onClick={() => back('welcome')}>Go back</button><button className="btn volt" onClick={begin}>Continue</button></div></Sheet></>;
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
    <Frame dark>
      <div style={{ flex: wide ? undefined : 1, minHeight: 240, borderRadius: 40, background: 'linear-gradient(#a88bff,#ff9a52)', display: 'grid', placeItems: 'center', alignContent: 'center', gap: 22, color: '#141612', padding: 18 }} aria-hidden="true"><span className="num" style={{ fontSize: 64, lineHeight: '64px' }}>9:41</span><div className="card row" style={{ width: '100%', maxWidth: 330, background: 'rgb(255 255 255 / .82)', color: '#141612' }}><img src="/icons/app-icon-192.png" alt="" width={40} height={40} style={{ borderRadius: 11 }} /><span><b style={{ display: 'block' }}>Call mum</b><span className="small">Today, 6:00 PM</span></span></div></div>
      <h1 className="d-m">Never miss a reminder</h1>
      {reach === 'open' ? <><p className="lead">Alerts are on while Pinboard is open in a tab. To get them with it closed, sign in, or install the app for Android, Windows, Mac or Linux.</p><button className="btn volt" onClick={leave}>Open my board</button></>
        : st === 'denied' ? <><p className="lead">Notifications are blocked for Pinboard. Allow them in your {isNative ? 'phone\'s' : 'browser\'s'} settings, then come back.</p><button className="btn volt" onClick={leave}>Open my board</button></>
        : st === 'needs-install' ? <><p className="lead">On iPhone, first add Pinboard to your Home Screen: tap Share, then Add to Home Screen. Open it from there to turn alerts on.</p><button className="btn volt" onClick={leave}>Open my board</button></>
        : <><p className="lead">Get a nudge on time, with Done and Snooze right on the alert.</p><button className="btn volt" style={{ minHeight: 54 }} onClick={on}>Turn on notifications</button><button className="btn quiet" onClick={leave}>Not now</button></>}
    </Frame>
  );
}
