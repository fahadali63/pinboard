import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import { Icon } from './Icon';
import { api } from '../lib/supabase';

type Data = {
  health: { name: string; ok: boolean; detail: string; ms: number }[];
  counts: Record<string, number>;
  usage: { limit: number; today: { kind: string; count: number }[] };
  deliveries: { reminders: { title: string; due_at: string; notified_at: string; source: string }[]; specialDays: { key: string; sent_at: string }[] };
};

/** Owner-only view of the moving parts: connections, today's AI usage, deliveries. */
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
      <div className="column-head wide">
        <div className="column-title">
          <button className="icon-btn back" aria-label="Back to Settings" onClick={() => s.go({ section: 'settings' })}><Icon name="left" /></button>
          <h1>Control center</h1>
          <button className="btn sm" onClick={load} disabled={loading}>{loading ? 'Checking' : 'Check again'}</button>
        </div>
      </div>
      <div className="column-scroll">
        <div className="panel-page wide">
          {err && <div className="banner">{err === 'Owner only.' ? 'Only the owner (OWNER_EMAIL on Netlify) can open this page.' : err}</div>}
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
              </div>
            </div>
            <div>
              <h2>Your data</h2>
              <div className="group stat-row">
                {Object.entries(data.counts).map(([k, v]) => <div key={k}><b>{v}</b><span>{label[k] ?? k}</span></div>)}
              </div>
            </div>
            <div>
              <h2>AI requests today</h2>
              <div className="group stat-row">
                {(['assist', 'vision', 'search'] as const).map((k) => (
                  <div key={k}><b>{data.usage.today.find((u) => u.kind === k)?.count ?? 0}</b><span>{{ assist: 'Capture', vision: 'Reading', search: 'Smart search' }[k]} of {data.usage.limit}</span></div>
                ))}
              </div>
            </div>
            <div>
              <h2>Recent deliveries</h2>
              <div className="group log">
                {data.deliveries.reminders.length + data.deliveries.specialDays.length === 0 && <div className="muted">Nothing sent yet.</div>}
                {data.deliveries.reminders.map((r, i) => (
                  <div key={i}><span className="in">{r.title}</span><span className="small faint">Due {new Date(r.due_at).toLocaleString()} · sent {new Date(r.notified_at).toLocaleString()}</span></div>
                ))}
                {data.deliveries.specialDays.map((d) => (
                  <div key={d.key}><span className="in">{d.key.split(':').slice(0, -3).join(':').replace(/^sp:/, '')}</span><span className="small faint">Date alert sent {new Date(d.sent_at).toLocaleString()}</span></div>
                ))}
              </div>
            </div>
          </>}
        </div>
      </div>
    </section>
  );
}
