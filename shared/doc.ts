import type { Doc, DocNode } from './types.ts';

const text = (t: string): DocNode[] => (t ? [{ type: 'text', text: t }] : []);
export const para = (t = ''): DocNode => ({ type: 'paragraph', content: text(t) });
export const taskItem = (t: string, checked = false): DocNode => ({ type: 'taskItem', attrs: { checked }, content: [para(t)] });
export const taskList = (items: string[]): DocNode => ({ type: 'taskList', content: items.map((i) => taskItem(i)) });

/** Plain text (with "- [ ]" and "- " markers) → TipTap nodes. */
export function textToNodes(src: string): DocNode[] {
  const out: DocNode[] = [];
  const lines = src.replace(/\r/g, '').split('\n');
  let bullets: DocNode | null = null;
  let tasks: DocNode | null = null;
  for (const raw of lines) {
    const task = /^\s*(?:[-*]\s*)?\[( |x|X)\]\s*(.*)$/.exec(raw);
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(raw);
    if (task) {
      bullets = null;
      if (!tasks) { tasks = { type: 'taskList', content: [] }; out.push(tasks); }
      tasks.content!.push(taskItem(task[2], task[1].toLowerCase() === 'x'));
    } else if (bullet) {
      tasks = null;
      if (!bullets) { bullets = { type: 'bulletList', content: [] }; out.push(bullets); }
      bullets.content!.push({ type: 'listItem', content: [para(bullet[1])] });
    } else {
      bullets = tasks = null;
      out.push(para(raw));
    }
  }
  return out;
}

export const textToDoc = (src: string): Doc => ({ type: 'doc', content: textToNodes(src) });
export const emptyDoc = (): Doc => ({ type: 'doc', content: [para()] });

const BLOCKS = new Set(['paragraph', 'heading', 'codeBlock', 'blockquote', 'tableRow', 'horizontalRule']);

/** Searchable text, including OCR / transcripts stored on media nodes. */
export function docToPlain(node: DocNode | null | undefined): string {
  if (!node) return '';
  let s = '';
  const walk = (n: DocNode) => {
    if (n.type === 'text') s += n.text ?? '';
    else if (n.type === 'hardBreak') s += '\n';
    else if (n.type === 'taskItem') s += n.attrs?.checked ? '[x] ' : '[ ] ';
    if (n.type === 'media' || n.type === 'ink') {
      const t = (n.attrs?.text as string) || (n.attrs?.name as string) || '';
      if (t) s += `\n${t}\n`;
    }
    n.content?.forEach(walk);
    if (BLOCKS.has(n.type)) s += '\n';
    if (n.type === 'tableCell' || n.type === 'tableHeader') s += '\t';
  };
  walk(node);
  return s.replace(/\n{3,}/g, '\n\n').trim();
}

/** First non-empty line, used as the note title. */
export function titleFrom(plain: string) {
  const line = plain.split('\n').map((l) => l.replace(/^\[[ x]\]\s*/, '').trim()).find(Boolean) ?? '';
  return line.slice(0, 120);
}

export function appendNodes(doc: Doc | null, nodes: DocNode[]): Doc {
  const base: Doc = doc && doc.type === 'doc' ? structuredClone(doc) : emptyDoc();
  base.content = [...(base.content ?? []), ...nodes];
  return base;
}

/** Add items to the last checklist in the doc, or start a new one. */
export function appendChecklistItems(doc: Doc | null, items: string[]): Doc {
  const base: Doc = doc && doc.type === 'doc' ? structuredClone(doc) : emptyDoc();
  const content = base.content ?? (base.content = []);
  const last = [...content].reverse().find((n) => n.type === 'taskList');
  if (last) last.content!.push(...items.map((i) => taskItem(i)));
  else content.push(taskList(items));
  return base;
}

export function hashtags(plain: string): string[] {
  return [...new Set([...plain.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]{1,40})/gu)].map((m) => m[1].toLowerCase()))];
}
