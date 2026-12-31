// Notes to start from. The body uses the same marks as Capture: "- [ ] " for checklists, "- " for lists, "## " for headings.
import type { KindId } from './kinds.ts';
import { textToNodes } from './doc.ts';
import type { Doc, DocNode } from './types.ts';

export type Template = { id: string; name: string; hint: string; icon: string; kind: KindId | null; color: string; title: (day: string, month: string) => string; body: string };
export const TEMPLATES: readonly Template[] = [
  { id: 'meeting', name: 'Meeting', hint: 'Agenda, notes, who does what', icon: 'briefcase', kind: 'work', color: 'sand', title: (d) => `Meeting, ${d}`, body: '## Who was there\n- \n## To talk about\n- \n## Decided\n- \n## Next steps\n- [ ] ' },
  { id: 'trip', name: 'Trip', hint: 'Plan, bookings, packing', icon: 'pin-map', kind: 'travel', color: 'blue', title: () => 'Trip to ', body: '## Dates\n\n## Bookings\n- [ ] Travel\n- [ ] Place to stay\n## Places to see\n- \n## Pack\n- [ ] Passport or ID card\n- [ ] Charger\n- [ ] Medicines\n- [ ] Warm layer\n## Budget\ntravel = 0\nstay = 0\nfood = 0\ntravel + stay + food =' },
  { id: 'recipe', name: 'Recipe', hint: 'Ingredients and steps', icon: 'pot', kind: 'recipe', color: 'peach', title: () => 'Recipe: ', body: 'Serves 4, 45 minutes\n## Ingredients\n- [ ] \n## Steps\n- \n## Next time\n' },
  { id: 'week', name: 'Weekly plan', hint: 'One look at the week', icon: 'calendar', kind: null, color: 'lilac', title: (d) => `Week of ${d}`, body: '## Three things that matter\n- [ ] \n- [ ] \n- [ ] \n## Monday\n- [ ] \n## Tuesday\n- [ ] \n## Wednesday\n- [ ] \n## Thursday\n- [ ] \n## Friday\n- [ ] \n## Weekend\n- [ ] ' },
  { id: 'shopping', name: 'Shopping list', hint: 'Tick as you go', icon: 'bag', kind: 'shopping', color: 'green', title: () => 'Shopping list', body: '## Fresh\n- [ ] \n## Cupboard\n- [ ] \n## House\n- [ ] ' },
  { id: 'budget', name: 'Monthly budget', hint: 'Adds itself up', icon: 'wallet', kind: 'money', color: 'yellow', title: (_d, m) => `Budget, ${m}`, body: 'income = 0\n## Going out\nrent = 0\nfood = 0\nbills = 0\ntransport = 0\nsavings = 0\n## Left over\nincome - rent - food - bills - transport - savings =' },
  { id: 'book', name: 'Book notes', hint: 'What stayed with you', icon: 'book', kind: 'watch', color: 'lilac', title: () => 'Book: ', body: 'Author: \n## In one sentence\n\n## Worth keeping\n- \n## Try this\n- [ ] ' },
  { id: 'day', name: 'Journal', hint: 'A few lines about today', icon: 'sun', kind: null, color: 'yellow', title: (d) => d, body: '## What happened\n\n## Grateful for\n- \n## Tomorrow\n- [ ] ' },
];

export function templateDoc(t: Template, now = new Date()): Doc {
  const day = now.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }), month = now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const text = (s: string): DocNode[] => (s ? [{ type: 'text', text: s }] : []);
  const out: DocNode[] = [{ type: 'heading', attrs: { level: 1 }, content: text(t.title(day, month)) }];
  let block: string[] = [];
  const flush = () => { if (block.length) out.push(...textToNodes(block.join('\n'))); block = []; };
  for (const l of t.body.split('\n')) {
    if (l.startsWith('## ')) { flush(); out.push({ type: 'heading', attrs: { level: 2 }, content: text(l.slice(3)) }); }
    // An empty bullet has nothing after its dash, so it is made here.
    else if (l === '- ') { flush(); out.push({ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }] }); }
    else block.push(l);
  }
  flush();
  return { type: 'doc', content: out };
}
