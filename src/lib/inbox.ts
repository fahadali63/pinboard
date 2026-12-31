// What other people did in shared lists, made from what is already on the device.
import { useMemo } from 'react';
import type { Avatar } from '../../shared/avatar';
import { useStore } from './store';

export type News = { key: string; kind: 'comment' | 'tick'; at: string; name: string; avatar?: Avatar | null; title: string; sub: string; to: string };
const KEEP = 30 * 864e5;

export function useNews() {
  const { session, comments, reminders, lists } = useStore(), seen = useStore((s) => s.profile.settings.inboxSeen ?? ''), invites = useStore((s) => s.invites);
  const me = session?.user.id;
  const news = useMemo(() => {
    if (!me) return [];
    const since = new Date(Date.now() - KEEP).toISOString(), out: News[] = [];
    const shared = new Map(lists.filter((l) => l.shared).map((l) => [l.id, l])), rem = new Map(reminders.map((r) => [r.id, r]));
    const who = (list: string | null, id: string) => shared.get(list ?? '')?.shared!.members.find((m) => m.id === id);
    for (const c of comments) {
      const r = rem.get(c.reminder_id), m = r && who(r.list_id, c.by);
      if (!r || c.by === me || c.created_at < since || !shared.has(r.list_id ?? '')) continue;
      const name = m?.name ?? 'Someone';
      out.push({ key: c.id, kind: 'comment', at: c.created_at, name, avatar: m?.avatar, title: /[?؟]\s*$/.test(c.text) ? `${name} asked about ${r.title}` : `${name} wrote about ${r.title}`, sub: `“${c.text}”`, to: `reminders/talk/${r.id}` });
    }
    for (const r of reminders) {
      const m = r.done_by && r.done_by !== me && r.completed_at && r.completed_at >= since && !r.parent_id ? who(r.list_id, r.done_by) : null;
      if (m) out.push({ key: `t${r.id}`, kind: 'tick', at: r.completed_at!, name: m.name, avatar: m.avatar, title: `${m.name} ticked off ${r.title}`, sub: shared.get(r.list_id!)!.name, to: `reminders/list/${r.list_id}` });
    }
    return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100);
  }, [me, comments, reminders, lists]);
  return { news, seen, unread: news.filter((n) => n.at > seen).length + invites.length };
}
