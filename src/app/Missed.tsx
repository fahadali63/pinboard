// The bell: what is late, what is coming this week, and whether alerts are being held back.
import { create } from 'zustand';
import type { KeepDate, Reminder } from '../../shared/types';
import { milestoneLabel, whenLabel } from '../../shared/dates';
import { go, saveReminder, state, toast, useStore } from '../lib/store';
import { tomorrow } from '../lib/today';
import { clock, dueLabel, plural } from '../lib/format';
import { Pic } from './avatar';
import { Icon, IB, Row, Sheet } from './ui';
import { useDays, useToday } from './data';
import { useNews } from '../lib/inbox';
import { Picture } from './art';

const move = (r: Reminder) => saveReminder(r.id, tomorrow(r, state().profile.settings.defaultTime));
const useOpen = create(() => ({ open: false }));
export const Bell = () => { const t = useToday(), { unread } = useNews(); return <IB icon="bell" label={t.overdue.length ? `What you missed, ${plural(t.overdue.length, 'thing')} late` : 'What you missed'} dot={t.overdue.length > 0 || unread > 0} onClick={() => useOpen.setState({ open: true })} />; };

export function Missed() {
  const { open } = useOpen();
  return open ? <Panel onClose={() => useOpen.setState({ open: false })} /> : null;
}
function Panel({ onClose }: { onClose: () => void }) {
  const t = useToday(), days = useDays().filter((d) => d.days <= 7), q = useStore((s) => s.profile.settings.quiet);
  const to = (path: string) => () => { onClose(); go(path); };
  const later = () => {
    const old = t.overdue.map((r) => ({ id: r.id, due_at: r.due_at, all_day: r.all_day }));
    t.overdue.forEach(move);
    toast(`Moved ${plural(old.length, 'thing')} to tomorrow`, { label: 'Undo', run: () => old.forEach(({ id, ...x }) => saveReminder(id, x)) }, 'check');
  };
  const { unread } = useNews(), none = !t.overdue.length && !days.length;
  return (
    <Sheet className="small" title="What you missed" onClose={onClose}>
      {none ? <div className="empty"><Picture icon="bell" size={150} /><h3 className="h-t">You're up to date</h3><p>Late reminders and dates coming this week show up here.</p></div>
        : <div className="group">{t.overdue.slice(0, 6).map((r) => <div key={r.id} className="item"><span className="tile paper-peach"><Icon name="flag" size={21} /></span><button className="tx" style={{ textAlign: 'left' }} onClick={to(`reminders?open=${r.id}`)}><b>{r.title}</b><span className="dangertext">Was due {dueLabel(r).toLowerCase()}</span></button><button className="chip sm quiet" onClick={() => move(r)}>Tomorrow</button></div>)}
          {days.map((d) => <Row key={d.item.id} lead={<Pic name={d.item.title} />} title={d.item.title} sub={[whenLabel(d.days), milestoneLabel(d.item, d.occ)].filter(Boolean).join(', ')} onClick={to((d.item.src as KeepDate) ? `dates/day/${d.item.id}` : 'dates')} />)}</div>}
      <div className="group"><Row icon="inbox" title="Inbox" sub={unread ? `${unread} new from people` : 'What others did in shared lists'} onClick={to('inbox')} /><Row icon="moon" title={q?.on ? `Quiet until ${clock(q.to)}` : 'Quiet hours are off'} sub={q?.on ? 'Alerts are held back at night' : 'Hold alerts back at night'} onClick={to('settings/notifications')} /></div>
      {t.overdue.length > 1 && <button className="btn" onClick={later}>Move all {t.overdue.length} to tomorrow</button>}
    </Sheet>
  );
}
