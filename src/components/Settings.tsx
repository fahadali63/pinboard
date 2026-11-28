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
  const [wa, setWa] = useState(p?.whatsapp_number ?? '');
  const [busy, setBusy] = useState(false);
  const prompt = usePrompt();
  const legacy = readLegacyLocal();
  useEffect(() => { pushState().then(setPush); }, []);
  if (!p) return null;
  const st = p.settings;
  const theme = st.theme ?? 'system';

  async function togglePush(on: boolean) {
    try {
      if (on) { await enablePush(p!.id); await s.updateSettings({ pushReminders: true }); s.toast('Notifications on for this device'); }
      else { await disablePush(); s.toast('Notifications off for this device'); }
    } catch (e) { s.toast((e as Error).message); }
    setPush(await pushState());
  }

  async function saveWa() {
    const digits = wa.replace(/\D/g, '');
    if (digits && digits.length < 8) { s.toast('Include the country code, e.g. 92 300 1234567'); return; }
    try { await s.updateProfile({ whatsapp_number: digits || null }); s.toast(digits ? 'WhatsApp number linked' : 'WhatsApp unlinked'); }
    catch (e) { if (String((e as Error).message).includes('duplicate')) s.toast('That number is linked to another account.'); }
  }

  async function importLegacy(source: 'local' | File) {
    setBusy(true);
    try {
      const raw = source === 'local' ? readLegacyLocal() : JSON.parse(await source.text());
      if (!raw) throw new Error('No Keepsake v1 data found');
      const { settings, dates } = mapLegacy(raw);
      const existing = new Set(s.dates.map((d) => d.legacy_id).filter(Boolean));
      let n = 0;
      for (const d of dates) if (!existing.has(d.legacy_id)) { await s.createDate(d); n++; }
      await s.updateSettings({ keepsake: { ...resolveKeepsake(st.keepsake), ...settings }, legacyImported: true });
      s.toast(`Imported ${n} date${n === 1 ? '' : 's'} and your Keepsake settings`);
    } catch (e) { s.toast(`Import failed: ${(e as Error).message}`); } finally { setBusy(false); }
  }

  async function exportAll() {
    const tables = ['folders', 'notes', 'attachments', 'reminder_lists', 'reminders', 'dates'];
    const out: Record<string, unknown> = { exported_at: new Date().toISOString(), profile: p };
    for (const t of tables) out[t] = (await supabase.from(t).select('*')).data;
    download(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }), `keepsake-export-${new Date().toISOString().slice(0, 10)}.json`);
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
    'no-key': 'Push keys are not set up on the server yet.',
    unsupported: 'This browser cannot show background notifications.',
    'needs-install': 'On iPhone, tap Share → Add to Home Screen, open Keepsake from there, then turn this on.',
    denied: 'Notifications are blocked for this site in your browser settings.',
    off: 'Alerts for reminders and special days on this device.',
    on: 'This device gets reminder alerts.',
  };

  return (
    <section className="column" aria-label="Settings">
      <div className="column-head" style={{ maxWidth: 752, width: '100%', margin: '0 auto' }}>
        <div className="column-title">
          <button className="icon-btn back" aria-label="Back" onClick={() => s.setPane('nav')}><Icon name="left" /></button>
          <h1>Settings</h1>
        </div>
      </div>
      <div className="column-scroll">
        <div className="panel-page">
          <div>
            <h2>Account</h2>
            <div className="group">
              <div className="group-row"><span className="grow">Signed in as<span className="small muted" style={{ display: 'block' }}>{s.session?.user.email}</span></span>
                <button className="btn" onClick={() => { forgetKey(); supabase.auth.signOut(); }}>Sign out</button></div>
              <div className="group-row"><span className="grow">Name</span><input className="input" defaultValue={p.display_name ?? ''} onBlur={(e) => s.updateProfile({ display_name: e.target.value })} aria-label="Name" /></div>
              <div className="group-row"><span className="grow">Time zone<span className="small muted" style={{ display: 'block' }}>Used for "tomorrow at 9" and alerts</span></span>
                <select className="select" value={p.timezone} onChange={(e) => s.updateProfile({ timezone: e.target.value })} aria-label="Time zone">
                  {(TZS.length ? TZS : [p.timezone]).map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
                </select></div>
              <div className="group-row"><span className="grow">Appearance</span>
                <div className="seg" role="group" aria-label="Appearance">
                  {(['system', 'light', 'dark'] as const).map((t) => <button key={t} aria-pressed={theme === t} onClick={() => s.updateSettings({ theme: t })}>{t[0].toUpperCase() + t.slice(1)}</button>)}
                </div></div>
            </div>
          </div>

          <div>
            <h2>Notifications</h2>
            <div className="group">
              <div className="group-row"><Icon name="bell" /><span className="grow">Push on this device<span className="small muted" style={{ display: 'block' }}>{pushNote[push]}</span></span>
                <Switch label="Push on this device" checked={push === 'on'} onChange={togglePush} /></div>
              <div className="group-row"><Icon name="message" /><span className="grow">Also send reminders on WhatsApp<span className="small muted" style={{ display: 'block' }}>Free-form messages work within 24 h of your last message to the bot; after that a Meta-approved template is needed.</span></span>
                <Switch label="WhatsApp reminders" checked={st.waReminders !== false} onChange={(v) => s.updateSettings({ waReminders: v })} /></div>
            </div>
          </div>

          <div>
            <h2>WhatsApp assistant</h2>
            <div className="group">
              <div className="group-row" style={{ flexWrap: 'wrap' }}>
                <span className="grow">Your WhatsApp number<span className="small muted" style={{ display: 'block' }}>With country code. Only this number can control your account.</span></span>
                <input className="input" style={{ textAlign: 'left', minWidth: 180, background: 'var(--surface-2)', padding: '8px 10px', borderRadius: 6 }} inputMode="tel" placeholder="+92 300 1234567" value={wa} onChange={(e) => setWa(e.target.value)} aria-label="Your WhatsApp number" />
                <button className="btn primary" onClick={saveWa}>Save</button>
              </div>
              {p.whatsapp_number && (
                <div className="group-row"><span className="grow small">
                  Linked. Message the Keepsake bot{BOT ? <> at <a href={`https://wa.me/${BOT.replace(/\D/g, '')}?text=help`} target="_blank" rel="noreferrer">+{BOT.replace(/\D/g, '')}</a></> : ''} with things like
                  “remind me to bring onions tomorrow” or send a voice note or photo.
                  {p.wa_last_inbound ? ` Last message ${new Date(p.wa_last_inbound).toLocaleString()}.` : ' No messages received yet.'}
                </span></div>
              )}
            </div>
          </div>

          <div>
            <h2>Locked notes</h2>
            <div className="group">
              <div className="group-row"><Icon name="lock" /><span className="grow">{st.lockCheck ? 'Notes password is set' : 'No notes password yet'}<span className="small muted" style={{ display: 'block' }}>Locked notes are encrypted on this device before upload. A forgotten password cannot be recovered.</span></span>
                {!st.lockCheck && <button className="btn" onClick={changePassword}>Set password</button>}</div>
            </div>
          </div>

          <div>
            <h2>Your data</h2>
            <div className="group">
              <div className="group-row"><Icon name="heart" /><span className="grow">Import from Keepsake v1<span className="small muted" style={{ display: 'block' }}>
                {legacy ? `Found ${legacy.events?.length ?? 0} saved date(s) from the old Keepsake in this browser.` : 'Your old dates live in the browser you used. Open this page there, or pick a keepsake-backup file.'}
                {st.legacyImported ? ' Already imported once; running again skips duplicates.' : ''}</span></span>
                {legacy && <button className="btn primary" disabled={busy} onClick={() => importLegacy('local')}>Import</button>}
                <label className="btn">Backup file<input type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && importLegacy(e.target.files[0])} /></label>
              </div>
              <div className="group-row"><Icon name="download" /><span className="grow">Export everything<span className="small muted" style={{ display: 'block' }}>Notes, reminders, lists and dates as JSON. Attachments stay in storage.</span></span>
                <button className="btn" onClick={exportAll}>Export</button></div>
            </div>
          </div>
          <p className="small faint" style={{ margin: 0, textAlign: 'center' }}>Keepsake 2.0</p>
        </div>
      </div>
      {prompt.node}
    </section>
  );
}
