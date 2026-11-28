import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import { Icon } from './Icon';
import { Switch, usePrompt } from './ui';
import { supabase } from '../lib/supabase';
import { pushState, enablePush, disablePush, download, type PushState } from '../lib/device';
import { readLegacyLocal, mapLegacy } from '../lib/legacy';
import { resolveKeepsake } from '../../shared/keepsake';
import { createPassword, forgetKey } from '../lib/crypto';

const TZS: string[] = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
const BOT = import.meta.env.VITE_WHATSAPP_BOT_NUMBER as string | undefined;

export function SettingsView() {
  const s = useStore();
  const p = s.profile;
  const [push, setPush] = useState<PushState>('off');
  const [busy, setBusy] = useState(false);
  const prompt = usePrompt();
  const legacy = readLegacyLocal();
  useEffect(() => { pushState().then(setPush); }, []);
  // While a link code is showing, check every 5 seconds whether WhatsApp linked the number.
  const waCode = s.profile?.settings.waLink?.code;
  const linked = !!s.profile?.whatsapp_number;
  useEffect(() => {
    if (!waCode || linked) return;
    const t = setInterval(() => s.loadAll(), 5000);
    return () => clearInterval(t);
  }, [waCode, linked]);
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

  async function newLinkCode() {
    const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
    const code = String(n).padStart(6, '0');
    await s.updateSettings({ waLink: { code, exp: Date.now() + 15 * 60e3 } });
  }
  const link = st.waLink && st.waLink.exp > Date.now() ? st.waLink : null;
  const botDigits = BOT?.replace(/\D/g, '');

  async function importLegacy(source: 'local' | File) {
    setBusy(true);
    try {
      const raw = source === 'local' ? readLegacyLocal() : JSON.parse(await source.text());
      if (!raw) throw new Error('No Keepsake data found in this browser');
      const { settings, dates } = mapLegacy(raw);
      const existing = new Set(s.dates.map((d) => d.legacy_id).filter(Boolean));
      let n = 0;
      for (const d of dates) if (!existing.has(d.legacy_id)) { await s.createDate(d); n++; }
      await s.updateSettings({ keepsake: { ...resolveKeepsake(st.keepsake), ...settings }, legacyImported: true });
      s.toast(`Done. Brought over ${n} ${n === 1 ? 'date' : 'dates'} from Keepsake.`);
    } catch (e) { s.toast(`Couldn't bring dates over: ${(e as Error).message}`); } finally { setBusy(false); }
  }

  async function exportAll() {
    const tables = ['folders', 'notes', 'attachments', 'reminder_lists', 'reminders', 'dates'];
    const out: Record<string, unknown> = { exported_at: new Date().toISOString(), profile: p };
    for (const t of tables) out[t] = (await supabase.from(t).select('*')).data;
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
    <section className="column" aria-label="Settings">
      <div className="column-head wide">
        <div className="column-title">
          <button className="icon-btn back" aria-label="Back" onClick={() => s.setPane('nav')}><Icon name="left" /></button>
          <h1>Settings</h1>
        </div>
      </div>
      <div className="column-scroll">
        <div className="panel-page wide">
          <div>
            <h2>Account</h2>
            <div className="group">
              <div className="group-row"><span className="grow">Signed in as<span className="small muted" style={{ display: 'block' }}>{s.session?.user.email}</span></span>
                <button className="btn sm" onClick={() => { forgetKey(); supabase.auth.signOut(); }}>Sign out</button></div>
              <div className="group-row"><span className="grow">Name</span><input className="input" defaultValue={p.display_name ?? ''} onBlur={(e) => s.updateProfile({ display_name: e.target.value })} aria-label="Name" /></div>
              <div className="group-row"><span className="grow">Time zone<span className="small muted" style={{ display: 'block' }}>Used for "tomorrow at 9" and alerts</span></span>
                <select className="select" value={p.timezone} onChange={(e) => s.updateProfile({ timezone: e.target.value })} aria-label="Time zone">
                  {(TZS.length ? TZS : [p.timezone]).map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
                </select></div>
              <div className="group-row"><span className="grow">Appearance</span>
                <div className="seg" role="group" aria-label="Appearance">
                  {(['system', 'light', 'dark'] as const).map((t) => <button key={t} aria-pressed={theme === t} onClick={() => s.updateSettings({ theme: t })}>{t[0].toUpperCase() + t.slice(1)}</button>)}
                </div></div>
              {theme !== 'light' && (
                <div className="group-row"><span className="grow">Pure black (AMOLED)<span className="small muted" style={{ display: 'block' }}>True black in dark mode. Saves battery on OLED screens.</span></span>
                  <Switch label="Pure black dark mode" checked={!!st.amoled} onChange={(v) => s.updateSettings({ amoled: v })} /></div>
              )}
            </div>
          </div>

          <div>
            <h2>Notifications</h2>
            <div className="group">
              <div className="group-row"><Icon name="bell" /><span className="grow">Push on this device<span className="small muted" style={{ display: 'block' }}>{pushNote[push]}</span></span>
                <Switch label="Push on this device" checked={push === 'on'} onChange={togglePush} /></div>
              <div className="group-row"><Icon name="message" /><span className="grow">Also send reminders on WhatsApp<span className="small muted" style={{ display: 'block' }}>WhatsApp allows free messages for 24 hours after you last wrote to Pinboard. After that, reminders need an approved message template.</span></span>
                <Switch label="WhatsApp reminders" checked={st.waReminders !== false} onChange={(v) => s.updateSettings({ waReminders: v })} /></div>
            </div>
          </div>

          <div>
            <h2>Pinboard on WhatsApp</h2>
            <div className="group">
              {p.whatsapp_number ? <>
                <div className="group-row">
                  <Icon name="message" />
                  <span className="grow">Linked to +{p.whatsapp_number}<span className="small muted" style={{ display: 'block' }}>
                    {p.wa_last_inbound ? `Last message ${new Date(p.wa_last_inbound).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : 'No messages yet'}
                  </span></span>
                  <button className="btn sm danger" onClick={() => s.updateProfile({ whatsapp_number: null })}>Unlink</button>
                </div>
                <div className="group-row"><span className="grow small muted">
                  Send things like "remind me to bring onions tomorrow", a voice note, or a photo to scan
                  {botDigits ? <> to <a href={`https://wa.me/${botDigits}?text=help`} target="_blank" rel="noreferrer noopener">+{botDigits}</a></> : ''}.
                </span></div>
              </> : link ? <>
                <div className="group-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <span>From the phone you want to link, send this message{botDigits ? <> to <b>+{botDigits}</b></> : ' to the Pinboard WhatsApp number'}:</span>
                  <div className="code-box" aria-label={`link ${link.code.split('').join(' ')}`}>link {link.code}</div>
                  <span className="small muted">The code works for 15 minutes. This page updates once the number is linked.</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {botDigits && <a className="btn sm primary" href={`https://wa.me/${botDigits}?text=${encodeURIComponent(`link ${link.code}`)}`} target="_blank" rel="noreferrer noopener">Open WhatsApp</a>}
                    <button className="btn sm" onClick={() => s.loadAll()}>Check again</button>
                  </div>
                </div>
              </> : (
                <div className="group-row">
                  <Icon name="message" />
                  <span className="grow">Link your number<span className="small muted" style={{ display: 'block' }}>You'll send a one-time code from your phone, so only your number can control your Pinboard.</span></span>
                  <button className="btn sm primary" onClick={newLinkCode}>Get code</button>
                </div>
              )}
            </div>
          </div>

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
              <div className="group-row"><Icon name="calendar" /><span className="grow">Bring over Keepsake dates<span className="small muted" style={{ display: 'block' }}>
                {legacy ? `Found ${legacy.events?.length ?? 0} saved ${legacy.events?.length === 1 ? 'date' : 'dates'} from Keepsake in this browser.` : 'Keepsake kept dates in the browser you used. Open Pinboard there, or choose a keepsake-backup file.'}
                {st.legacyImported ? ' Already brought over once. Running it again skips duplicates.' : ''}</span></span>
                {legacy && <button className="btn sm primary" disabled={busy} onClick={() => importLegacy('local')}>Bring over</button>}
                <label className="btn sm">Backup file<input type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && importLegacy(e.target.files[0])} /></label>
              </div>
              <div className="group-row"><Icon name="download" /><span className="grow">Export everything<span className="small muted" style={{ display: 'block' }}>Notes, reminders, lists and dates as JSON. Attachments stay in storage.</span></span>
                <button className="btn sm" onClick={exportAll}>Export</button></div>
            </div>
          </div>
          <p className="small faint" style={{ margin: 0, textAlign: 'center' }}>Pinboard 2.0 · <a href="https://github.com/fahadali63/pinboard" target="_blank" rel="noreferrer noopener">Source</a></p>
        </div>
      </div>
      {prompt.node}
    </section>
  );
}
