import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import { Icon } from './Icon';
import { api } from '../lib/supabase';

type Data = {
  health: { name: string; ok: boolean; detail: string; ms: number }[];
  counts: Record<string, number>;
  whatsapp: { log: { id: string; body: string; reply: string | null; created_at: string }[]; unlinked: { from_number: string; created_at: string }[]; webhook: string };
  deliveries: { reminders: { title: string; due_at: string; notified_at: string; source: string }[]; specialDays: { key: string; sent_at: string }[] };
};

/** Owner-only view of the moving parts: connections, the WhatsApp agent's log, deliveries. */
export function ControlView() {
  const s = useStore();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true); setErr(null);
    try { setData(await api<Data>('/api/control', undefined, 'GET')); }
    catch (e) { setErr((e as Error).message); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const label: Record<string, string> = { notes: 'Notes', reminders: 'Reminders', openReminders: 'Open', dates: 'Dates', attachments: 'Files', folders: 'Folders', reminder_lists: 'Lists' };

  return (
    <section className="column" aria-label="Control center">
      <div className="column-head" style={{ maxWidth: 752, width: '100%', margin: '0 auto' }}>
        <div className="column-title">
          <button className="icon-btn back" aria-label="Back" onClick={() => s.setPane('nav')}><Icon name="left" /></button>
          <h1>Control center</h1>
          <button className="btn" onClick={load} disabled={loading}>{loading ? 'Checking…' : 'Refresh'}</button>
        </div>
      </div>
      <div className="column-scroll">
        <div className="panel-page">
          {err && <div className="banner">{err === 'Owner only.' ? 'Only the owner email set in ADMIN_EMAIL can open this page.' : err}</div>}
          {data && <>
            <div>
              <h2>Connections</h2>
              <div className="group">
                {data.health.map((h) => (
                  <div className="group-row" key={h.name}>
                    <span className={`status-dot ${h.ok ? 'ok' : 'bad'}`} aria-label={h.ok ? 'Working' : 'Problem'} />
                    <span className="grow"><b>{h.name}</b><span className="small muted" style={{ display: 'block' }}>{h.detail}</span></span>
                    <span className="small faint">{h.ms} ms</span>
                  </div>
                ))}
                <div className="group-row"><span className="grow small">WhatsApp webhook URL<br /><code className="k">{data.whatsapp.webhook}</code></span>
                  <button className="btn" onClick={() => { navigator.clipboard.writeText(data.whatsapp.webhook); s.toast('Copied'); }}>Copy</button></div>
              </div>
            </div>
            <div>
              <h2>Your data</h2>
              <div className="group stat-row">
                {Object.entries(data.counts).map(([k, v]) => <div key={k}><b>{v}</b><span>{label[k] ?? k}</span></div>)}
              </div>
            </div>
            <div>
              <h2>WhatsApp agent · last 50 messages</h2>
              <div className="group log">
                {data.whatsapp.log.length === 0 && <div className="muted">No messages yet. Link your number in Settings, then message the bot.</div>}
                {data.whatsapp.log.map((m) => (
                  <div key={m.id}>
                    <span className="small faint">{new Date(m.created_at).toLocaleString()}</span>
                    <span className="in">{m.body}</span>
                    <span className="out">{m.reply ?? '(no reply sent)'}</span>
                  </div>
                ))}
              </div>
              {data.whatsapp.unlinked.length > 0 && <p className="small muted">Messages from unlinked numbers were refused: {data.whatsapp.unlinked.map((u) => `+${u.from_number}`).join(', ')}</p>}
            </div>
            <div>
              <h2>Recent deliveries</h2>
              <div className="group log">
                {data.deliveries.reminders.length + data.deliveries.specialDays.length === 0 && <div className="muted">Nothing sent yet.</div>}
                {data.deliveries.reminders.map((r, i) => (
                  <div key={i}><span className="in">{r.title}</span><span className="small faint">Due {new Date(r.due_at).toLocaleString()} · sent {new Date(r.notified_at).toLocaleString()}</span></div>
                ))}
                {data.deliveries.specialDays.map((d) => (
                  <div key={d.key}><span className="in">{d.key.split(':').slice(0, -3).join(':').replace(/^sp:/, '')}</span><span className="small faint">Special-day alert sent {new Date(d.sent_at).toLocaleString()}</span></div>
                ))}
              </div>
            </div>
          </>}
        </div>
      </div>
    </section>
  );
}
