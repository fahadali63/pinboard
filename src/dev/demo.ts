// Development-only sample data for mockups and screenshots: /?demo=board|reminders|note|capture|dates&theme=light|dark|amoled
// Imported only behind import.meta.env.DEV, so it never ships in a production build.
import { useStore } from '../lib/store';
import type { Note, Reminder, KeepDate, Doc } from '../../shared/types';

export function seedDemo(params: URLSearchParams) {
  const view = params.get('demo') || 'board';
  const theme = params.get('theme') || 'light';
  const now = new Date();
  const iso = (d: Date) => d.toISOString();
  const day = (n: number, h = 9, m = 0) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, m, 0, 0); return iso(d); };
  const u = 'demo';
  const base = { user_id: u, labels: [] as string[], color: null as string | null, pinned: false, archived: false, trashed_at: null, locked: false, cipher: null, paper: 'plain', created_at: iso(now), preview: null as Note['preview'], content: null };
  const wave: number[] = [];
  for (let x = 0; x <= 240; x += 6) wave.push(40 + x, 120 - Math.sin(x / 30) * 50, 0.6);

  const groceries: Doc = { type: 'doc', content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Groceries' }] },
    { type: 'taskList', content: [
      { type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Onions, 2 kg' }] }] },
      { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Tomatoes' }] }] },
      { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Milk' }] }] },
    ] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Weekly budget' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'veg = 1,800' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'dairy = 950' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'veg + dairy =' }] },
    { type: 'paragraph', content: [{ type: 'text', text: '12 x 450 =' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Ask about the good tomatoes at the corner shop ' }, { type: 'text', text: '#home' }] },
  ] };

  const notes: Note[] = [
    { ...base, id: 'n1', folder_id: 'f1', title: 'Groceries', plain: 'Groceries\n[x] Onions, 2 kg\n[ ] Tomatoes\n[ ] Milk\n12 x 450 =', color: theme === 'amoled' ? null : 'butter', pinned: true, updated_at: iso(now),
      preview: { checklist: [{ text: 'Onions, 2 kg', done: true }, { text: 'Tomatoes', done: false }, { text: 'Milk', done: false }], checklistTotal: 3 } },
    { ...base, id: 'n2', folder_id: 'f1', title: 'Rent agreement', plain: 'Rent agreement #home', labels: ['home'], color: 'sand', updated_at: day(-1, 18), preview: { scanPages: 2 } },
    { ...base, id: 'n3', folder_id: 'f1', title: 'Site sketch', plain: 'Site sketch', color: 'sky', updated_at: day(-2, 11),
      preview: { ink: { w: 460, h: 200, strokes: [{ tool: 'highlighter', color: '#FFD84D', width: 16, pts: [40, 150, 0.5, 260, 150, 0.5] }, { tool: 'pen', color: '#191716', width: 3, pts: wave }] }, attachments: 1 } },
    { ...base, id: 'n4', folder_id: 'f1', title: 'Office wifi', plain: 'Office wifi\nThe password is on the fridge, under the calendar.', color: 'lilac', updated_at: day(-3, 9) },
    { ...base, id: 'n5', folder_id: 'f1', title: "Ammi's gift ideas", plain: "Ammi's gift ideas\nShawl from the bazaar, the green one she stopped at. Ask Sara about size.", color: 'blush', updated_at: day(-4, 20) },
    { ...base, id: 'n6', folder_id: 'f1', title: 'Car service', plain: 'Car service\nOil change, check brakes. Next one at 45,000 km.', updated_at: day(-6, 10) },
  ];
  const R = (o: Partial<Reminder>): Reminder => ({ id: '', user_id: u, list_id: 'l1', note_id: null, parent_id: null, title: '', notes: null, due_at: null, all_day: false, repeat: null, early_minutes: 0, priority: 0, flagged: false, tags: [], url: null, completed_at: null, notified_at: null, early_notified_at: null, source: 'app', sort: 0, created_at: iso(now), updated_at: iso(now), ...o });
  const reminders: Reminder[] = [
    R({ id: 'r1', list_id: 'l2', title: 'Bring onions', due_at: day(0, 18), source: 'whatsapp' }),
    R({ id: 'r2', title: 'Pay electricity bill', due_at: day(-1, 10), priority: 2, source: 'voice' }),
    R({ id: 'r3', title: 'Call the bank about the card', due_at: day(0, 15, 30), early_minutes: 15 }),
    R({ id: 'r4', title: 'Gym', due_at: day(0, 19), repeat: { freq: 'weekly', days: [1, 3, 5] } }),
    R({ id: 'r5', title: "Ammi's birthday", due_at: day(5, 9), all_day: true, repeat: { freq: 'yearly' }, flagged: true }),
    R({ id: 'r6', title: 'Call the plumber', due_at: day(0, 11, 42), completed_at: day(0, 11, 42) }),
  ];
  const dates: KeepDate[] = [
    { id: 'd1', user_id: u, title: "Ammi's birthday", type: 'birthday', date: `${new Date(day(5)).getFullYear() - 58}-${String(new Date(day(5)).getMonth() + 1).padStart(2, '0')}-${String(new Date(day(5)).getDate()).padStart(2, '0')}`, yearly: true, know_year: true, notes: 'Shawl from the bazaar', alerts: null, legacy_id: null, created_at: iso(now) },
    { id: 'd2', user_id: u, title: 'Our anniversary', type: 'anniversary', date: '2021-02-20', yearly: true, know_year: true, notes: null, alerts: null, legacy_id: null, created_at: iso(now) },
  ];

  const views = {
    board: { view: { section: 'notes', filter: { type: 'all' } }, pane: 'list', noteId: null },
    reminders: { view: { section: 'reminders', filter: { type: 'today' } }, pane: 'list', noteId: null },
    note: { view: { section: 'notes', filter: { type: 'all' } }, pane: 'detail', noteId: 'n1' },
    capture: { view: { section: 'notes', filter: { type: 'all' } }, pane: 'list', noteId: null, captureOpen: true },
    dates: { view: { section: 'days' }, pane: 'list', noteId: null },
  } as const;

  useStore.setState({
    ready: true,
    session: { user: { id: u, email: 'demo@example.com', user_metadata: {} }, access_token: 'demo' } as never,
    profile: { id: u, display_name: 'Demo', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, whatsapp_number: null, wa_last_inbound: null,
      settings: { theme: theme === 'light' ? 'light' : 'dark', amoled: theme === 'amoled', keepsake: { herName: 'Sara', myName: 'Fahad' } } },
    folders: [{ id: 'f1', user_id: u, name: 'Notes', parent_id: null, sort: 0, created_at: iso(now) }],
    notes, reminders, dates,
    contents: { n1: groceries },
    lists: [{ id: 'l1', user_id: u, name: 'Reminders', color: 'brass', sort: 0, created_at: iso(now) }, { id: 'l2', user_id: u, name: 'Groceries', color: 'green', sort: 1, created_at: iso(now) }],
    ...(views[view as keyof typeof views] ?? views.board),
  } as never);
}
