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

/** Small summary stored with each note so Board cards can preview it without loading the full document. */
export type NotePreview = {
  checklist?: { text: string; done: boolean }[];
  checklistTotal?: number;
  scanPages?: number;
  scanThumb?: string;
  ink?: { w: number; h: number; strokes: { tool: string; color: string; width: number; pts: number[] }[] };
  attachments?: number;
  audio?: number;
};

export function notePreview(doc: DocNode | null | undefined): NotePreview {
  const p: NotePreview = {};
  if (!doc) return p;
  const items: { text: string; done: boolean }[] = [];
  let attachments = 0, audio = 0;
  const walk = (n: DocNode) => {
    if (n.type === 'taskItem') items.push({ text: docToPlain({ type: 'doc', content: n.content }).split('\n')[0].slice(0, 80), done: !!n.attrs?.checked });
    if (n.type === 'media') {
      const a = n.attrs ?? {};
      if (a.kind === 'scan') {
        const pages = (a.pages as string[] | null) ?? [];
        p.scanPages = (p.scanPages ?? 0) + Math.max(1, pages.length);
        if (!p.scanThumb) p.scanThumb = pages[0] ?? (String(a.mime).startsWith('image/') ? String(a.path) : undefined);
      } else if (a.kind === 'audio') audio++;
      else attachments++;
      if (!p.scanThumb && a.kind === 'image') p.scanThumb = String(a.path);
    }
    if (n.type === 'ink' && !p.ink) {
      const a = n.attrs as { w: number; h: number; strokes: { tool: string; color: string; width: number; pts: number[] }[] };
      // Keep every 3rd point so the card preview stays small.
      const strokes = (a.strokes ?? []).slice(0, 80).map((s) => ({ ...s, pts: s.pts.filter((_, i) => Math.floor(i / 3) % 3 === 0 || i >= s.pts.length - 3) }));
      p.ink = { w: a.w, h: a.h, strokes };
    }
    if (n.type !== 'taskItem') n.content?.forEach(walk);
  };
  walk(doc);
  if (items.length) { p.checklist = items.slice(0, 5); p.checklistTotal = items.length; }
  if (attachments) p.attachments = attachments;
  if (audio) p.audio = audio;
  return p;
}
