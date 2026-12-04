import { MenuToggle } from './MenuToggle';
import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import { Icon } from './Icon';
import { Switch, usePrompt } from './ui';
import { supabase } from '../lib/supabase';
import { pushState, enablePush, disablePush, download, type PushState } from '../lib/device';
import { Avatar, useAccount } from './Account';
import { CalendarSettings } from './Calendars';
import { createPassword, forgetKey } from '../lib/crypto';

const TZS: string[] = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];

export function SettingsView() {
  const s = useStore();
  const p = s.profile;
  const [push, setPush] = useState<PushState>('off');
  const acc = useAccount();
  const prompt = usePrompt();
  useEffect(() => { pushState().then(setPush); }, []);
  if (!p) return null;
  const st = p.settings;
  const theme = st.theme ?? 'system';

  async function togglePush(on: boolean) {
    try {
      if (on) { await enablePush(p!.id); await s.updateSettings({ pushReminders: true }); s.toast('Done. Notifications are on for this device.'); }
      else { await disablePush(); s.toast('Notifications are off for this device.'); }
    } catch (e) { s.toast((e as Error).message); }
    setPush(await pushState());
  }

  async function exportAll() {
    const tables = ['folders', 'notes', 'attachments', 'reminder_lists', 'reminders', 'dates'];
    const out: Record<string, unknown> = { exported_at: new Date().toISOString(), profile: p };
    if (s.guest) {
      Object.assign(out, { folders: s.folders, notes: s.notes.map((n) => ({ ...n, content: s.contents[n.id] ?? null })), reminder_lists: s.lists, reminders: s.reminders, dates: s.dates });
    } else for (const t of tables) out[t] = (await supabase.from(t).select('*')).data;
    download(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }), `pinboard-export-${new Date().toISOString().slice(0, 10)}.json`);
  }

  async function changePassword() {
    if (st.lockCheck) return;
    const p1 = await prompt.ask('New notes password', '', { secret: true });
    if (!p1) return;
    const p2 = await prompt.ask('Enter it again', '', { secret: true });
    if (p1 !== p2) { s.toast("Passwords didn't match"); return; }
    await s.updateSettings({ lockCheck: await createPassword(p1) });
    s.toast('Notes password set');
  }

  const pushNote: Record<PushState, string> = {
    'no-key': 'Notifications are not set up on the server yet.',
    unsupported: 'This browser cannot show background notifications.',
    'needs-install': 'On iPhone, tap Share, then Add to Home Screen. Open Pinboard from there and turn this on.',
    denied: 'Notifications are blocked for this site in your browser settings.',
    off: 'Alerts for reminders and dates on this device.',
    on: 'This device gets reminder alerts.',
  };

  return (
    <main className="column" aria-label="Settings">
      <div className="column-head wide">
        <div className="column-title">
          <MenuToggle />
          <h1>Settings</h1>
        </div>
      </div>
      <div className="column-scroll">
        <div className="panel-page wide">
          <div>
            <h2>Account</h2>
            <div className="group">
              <div className="group-row account-row">
                <Avatar size={44} />
                <span className="grow">{acc.signedIn ? acc.name : 'Not signed in'}<span className="small muted" style={{ display: 'block' }}>{acc.signedIn ? acc.email : 'Everything is saved in this browser only.'}</span></span>
                {acc.signedIn
                  ? <button className="btn sm account-btn" onClick={() => { forgetKey(); supabase.auth.signOut(); }}>Sign out</button>
                  : <button className="btn sm primary account-btn" onClick={() => s.leaveGuest()}>Sign in</button>}
              </div>
              <div className="group-row"><Icon name="cloud" /><span className="grow">Automatic backup<span className="small muted" style={{ display: 'block' }}>
                {acc.signedIn ? 'On. Every change is saved to your account as you make it.' : 'Off. Sign in and everything here is backed up automatically.'}</span></span>
                <span className={`status-dot ${acc.signedIn ? 'ok' : 'bad'}`} aria-label={acc.signedIn ? 'On' : 'Off'} /></div>
              <div className="group-row"><span className="grow">Name</span><input className="input" defaultValue={p.display_name ?? ''} onBlur={(e) => s.updateProfile({ display_name: e.target.value })} aria-label="Name" /></div>
              <div className="group-row"><span className="grow">Time zone<span className="small muted" style={{ display: 'block' }}>Used for "tomorrow at 9" and alerts</span></span>
                <select className="select" value={p.timezone} onChange={(e) => s.updateProfile({ timezone: e.target.value })} aria-label="Time zone">
                  {(TZS.length ? TZS : [p.timezone]).map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
                </select></div>
              <div className="group-row"><span className="grow">Appearance</span>
                <div className="seg appearance-seg" role="group" aria-label="Appearance">
                  {(['system', 'light', 'dark'] as const).map((t) => <button key={t} aria-pressed={theme === t} onClick={() => s.updateSettings({ theme: t })}>{t[0].toUpperCase() + t.slice(1)}</button>)}
                </div></div>
              {theme !== 'light' && (
                <div className="group-row"><span className="grow">Pure black (AMOLED)<span className="small muted" style={{ display: 'block' }}>True black in dark mode. Saves battery on OLED screens.</span></span>
                  <Switch label="Pure black dark mode" checked={!!st.amoled} onChange={(v) => s.updateSettings({ amoled: v })} /></div>
              )}
            </div>
          </div>

          {!s.guest && (
            <div>
              <h2>Notifications</h2>
              <div className="group">
                <div className="group-row"><Icon name="bell" /><span className="grow">Push on this device<span className="small muted" style={{ display: 'block' }}>{pushNote[push]}</span></span>
                  <Switch label="Push on this device" checked={push === 'on'} onChange={togglePush} /></div>
              </div>
            </div>
          )}

          <CalendarSettings />

          <div>
            <h2>Locked notes</h2>
            <div className="group">
              <div className="group-row"><Icon name="lock" /><span className="grow">{st.lockCheck ? 'Notes password is set' : 'No notes password yet'}<span className="small muted" style={{ display: 'block' }}>Locked notes are encrypted on this device before upload. A forgotten password cannot be recovered.</span></span>
                {!st.lockCheck && <button className="btn sm" onClick={changePassword}>Set password</button>}</div>
            </div>
          </div>

          <div>
            <h2>Your data</h2>
            <div className="group">
              <div className="group-row"><Icon name="download" /><span className="grow">Export everything<span className="small muted" style={{ display: 'block' }}>Notes, reminders, lists and dates as a JSON file you keep.</span></span>
                <button className="btn sm" onClick={exportAll}>Export</button></div>
            </div>
          </div>
          <div>
            <h2>Help and information</h2>
            <div className="group">
              {s.owner && <button className="group-row link-row" onClick={() => s.go({ section: 'control' })}><Icon name="pulse" /><span className="grow">Control center<span className="small muted" style={{ display: 'block' }}>Connections, usage and deliveries. Only you see this.</span></span><Icon name="right" size={18} /></button>}
              <button className="group-row link-row" onClick={() => s.showInfo('help')}><Icon name="help" /><span className="grow">Help</span><Icon name="right" size={18} /></button>
              <button className="group-row link-row" onClick={() => s.showInfo('faq')}><Icon name="message" /><span className="grow">Frequently asked questions</span><Icon name="right" size={18} /></button>
              <button className="group-row link-row" onClick={() => s.showInfo('privacy')}><Icon name="shield" /><span className="grow">Privacy policy</span><Icon name="right" size={18} /></button>
              <button className="group-row link-row" onClick={() => s.showInfo('about')}><Icon name="info" /><span className="grow">About Pinboard</span><Icon name="right" size={18} /></button>
            </div>
          </div>
          <p className="legal">© {new Date().getFullYear()} Pinboard. All rights reserved.</p>
        </div>
      </div>
      {prompt.node}
    </main>
  );
}
