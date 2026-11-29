import { useEffect, useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { renderGoogleButton, googleRedirect, GOOGLE_CLIENT_ID } from '../lib/auth';
import { forgetKey } from '../lib/crypto';
import { Icon } from './Icon';
import { Menu, Sheet, type MenuItem } from './ui';

/** Name, email and Google photo of whoever is signed in. */
export function useAccount() {
  const session = useStore((s) => s.session);
  const profile = useStore((s) => s.profile);
  const guest = useStore((s) => s.guest);
  const meta = (session?.user.user_metadata ?? {}) as { avatar_url?: string; picture?: string; full_name?: string; name?: string };
  const email = session?.user.email ?? '';
  const name = profile?.display_name || meta.full_name || meta.name || email.split('@')[0] || (guest ? 'Guest' : '');
  const photo = meta.avatar_url || meta.picture || '';
  return { signedIn: !!session, guest, email, name, photo: /^https:\/\//.test(photo) ? photo : '' };
}

export function Avatar({ size = 32 }: { size?: number }) {
  const { name, photo, signedIn } = useAccount();
  const [broken, setBroken] = useState(false);
  const initials = name.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }} aria-hidden="true">
      {photo && !broken
        ? <img src={photo} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setBroken(true)} />
        : signedIn && initials ? initials : <Icon name="person" size={Math.round(size * 0.6)} />}
    </span>
  );
}

/** Top-right account button: shows who is signed in at a glance, opens the account menu. */
export function ProfileButton({ className = '' }: { className?: string }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const acc = useAccount();
  const items = useAccountMenu();
  return (
    <>
      <button className={`profile-btn ${className}`} onClick={(e) => setEl(el ? null : e.currentTarget)} aria-haspopup="menu" aria-expanded={!!el}
        aria-label={acc.signedIn ? `Account: ${acc.email}` : 'Not signed in. Account options'} title={acc.signedIn ? acc.email : 'Not signed in'}>
        <Avatar size={32} />
        {acc.guest && <span className="profile-dot" aria-hidden="true" />}
      </button>
      {el && <Menu anchor={el} items={items} onClose={() => setEl(null)} />}
    </>
  );
}

export function useAccountMenu(): MenuItem[] {
  const s = useStore();
  const acc = useAccount();
  const head: MenuItem = {
    custom: (
      <div className="menu-account">
        <Avatar size={40} />
        <div>
          <b>{acc.signedIn ? acc.name : 'Not signed in'}</b>
          <span>{acc.signedIn ? acc.email : 'Saved in this browser only. No backup.'}</span>
        </div>
      </div>
    ),
  };
  return [
    head,
    { sep: true },
    ...(acc.guest ? [{ label: 'Sign in to back up', icon: 'cloud' as const, run: () => s.leaveGuest() }] : []),
    { label: 'Settings', icon: 'gear', run: () => s.go({ section: 'settings' }) },
    ...(s.owner ? [{ label: 'Control center', icon: 'pulse' as const, run: () => s.go({ section: 'control' }) }] : []),
    { label: 'Help and FAQ', icon: 'help', run: () => s.showInfo('help') },
    { label: 'Privacy', icon: 'shield', run: () => s.showInfo('privacy') },
    { label: 'About Pinboard', icon: 'info', run: () => s.showInfo('about') },
    ...(acc.signedIn ? [{ sep: true } as MenuItem, { label: 'Sign out', icon: 'logout' as const, run: () => { forgetKey(); supabase.auth.signOut(); } }] : []),
  ];
}

const REASONS: { icon: Parameters<typeof Icon>[0]['name']; title: string; body: string }[] = [
  { icon: 'cloud', title: 'Backed up automatically', body: 'Every change is saved to your account. A lost phone loses nothing.' },
  { icon: 'device', title: 'On every device', body: 'Phone, laptop and tablet stay in sync.' },
  { icon: 'bell', title: 'Alerts when the app is closed', body: 'Reminders and dates arrive as notifications.' },
  { icon: 'sparkle', title: 'Capture and smart search', body: 'Plain-language input, scan reading and search by meaning.' },
];

/** First screen for someone who is not signed in: why an account helps, then sign in or skip. */
export function Welcome() {
  const s = useStore();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [skipAsk, setSkipAsk] = useState(false);
  const [gsiFailed, setGsiFailed] = useState(!GOOGLE_CLIENT_ID);
  const [step, setStep] = useState<'intro' | 'signin'>('intro');
  const gBox = useRef<HTMLDivElement>(null);
  const dark = document.documentElement.dataset.resolvedTheme === 'dark';

  useEffect(() => {
    if (step !== 'signin' || !GOOGLE_CLIENT_ID || !gBox.current) return;
    renderGoogleButton(gBox.current, { dark, width: gBox.current.clientWidth || 320, onError: setErr }).catch(() => setGsiFailed(true));
  }, [dark, step]);

  const footer = (
    <footer className="welcome-foot">
      <nav aria-label="About Pinboard">
        <button onClick={() => s.showInfo('about')}>About</button>
        <button onClick={() => s.showInfo('help')}>Help</button>
        <button onClick={() => s.showInfo('faq')}>FAQ</button>
        <button onClick={() => s.showInfo('privacy')}>Privacy</button>
      </nav>
      <span>© {new Date().getFullYear()} Pinboard. All rights reserved.</span>
    </footer>
  );

  return (
    <main className="welcome">
      {step === 'intro' ? (
        <div className="welcome-card intro">
          <img className="lockup on-light" src="/brand/pinboard-lockup-horizontal.svg" alt="Pinboard" width={136} height={34} />
          <img className="lockup on-dark" src="/brand/pinboard-lockup-horizontal-reversed.svg" alt="Pinboard" width={136} height={34} />
          <div className="hero-cards" aria-hidden="true">
            <div className="hc back" />
            <div className="hc front">
              <b>Groceries</b>
              <span className="hc-row"><span className="box done"><Icon name="check" size={11} strokeWidth={3} /></span><s>Onions, 2 kg</s></span>
              <span className="hc-row"><span className="box" />Tomatoes</span>
              <span className="math-pill">12 x 450 = <b>5,400</b></span>
            </div>
            <span className="hc-pin" />
          </div>
          <div className="intro-text">
            <h1>Everything you keep, held by one pin.</h1>
            <p className="lede">Notes, scans, handwriting and every reminder in one place. Type it or say it.</p>
          </div>
          <div className="intro-actions">
            <button className="btn primary big" onClick={() => setStep('signin')}>Get started</button>
            <button className="btn quiet big" onClick={() => setSkipAsk(true)}>Use without an account</button>
          </div>
          {footer}
        </div>
      ) : (
        <div className="welcome-card">
          <header className="signin-head">
            <button className="icon-btn" aria-label="Back" onClick={() => setStep('intro')}><Icon name="left" /></button>
            <h1>Sign in</h1>
          </header>
          <p className="lede">Sign in to keep everything safe. We'll email you a link, no password to remember.</p>

          <section className="why" aria-labelledby="why-title">
            <h2 id="why-title">Why sign in</h2>
            <ul>
              {REASONS.map((r) => (
                <li key={r.title}><span className="why-ico"><Icon name={r.icon} size={20} /></span><div><b>{r.title}</b><span>{r.body}</span></div></li>
              ))}
            </ul>
          </section>

          <div className="signin">
            {sent ? <p className="banner"><Icon name="check" /><span>Check <b>{email}</b> for a sign-in link.</span></p> : (
              <form className="email-form" onSubmit={async (e) => {
                e.preventDefault();
                const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin } });
                if (error) setErr(error.message); else setSent(true);
              }}>
                <label htmlFor="signin-email">Email</label>
                <input id="signin-email" className="input big" type="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
                <button className="btn primary big" type="submit">Email me a link</button>
              </form>
            )}
            <div className="or">or</div>
            <div ref={gBox} className="gsi-box" hidden={gsiFailed} />
            {gsiFailed && (
              <button className="btn big google-outline" onClick={async () => { const { error } = await googleRedirect(); if (error) setErr(error.message); }}>
                <GoogleG />Continue with Google
              </button>
            )}
            {err && <p className="form-error" role="alert">{err}</p>}
            <div className="privacy-note"><Icon name="lock" /><p>Your notes belong to you. Locked notes are encrypted on this device before they're saved.</p></div>
            <button className="btn quiet skip" onClick={() => setSkipAsk(true)}>Skip for now</button>
          </div>
          {footer}
        </div>
      )}

      {skipAsk && (
        <Sheet title="Use without an account?" onClose={() => setSkipAsk(false)}
          footer={<>
            <button className="btn sm quiet" onClick={() => setSkipAsk(false)}>Go back</button>
            <button className="btn sm primary" onClick={() => { setSkipAsk(false); s.startGuest(); }}>Use without account</button>
          </>}>
          <div className="sheet-body skip-body">
            <div className="banner warn"><Icon name="alert" /><span><b>There is no backup.</b> Notes stay only in this browser. Clearing browsing data, using private mode or losing this device deletes them for good.</span></div>
            <ul className="plain-list">
              <li>Capture in plain words, scan reading and smart search need an account.</li>
              <li>Reminder alerts only show while Pinboard is open.</li>
              <li>Sign in any time from the account button. Everything you made is backed up automatically then.</li>
            </ul>
          </div>
        </Sheet>
      )}
    </main>
  );
}

export function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
  );
}
