import { textToNodes } from './doc.ts';
import type { Doc, DocNode } from './types.ts';

/** A note as Markdown, for export. */
export function toMarkdown(doc: Doc): string {
  const inline = (n: DocNode): string => {
    if (n.type === 'text') {
      let t = n.text ?? '';
      for (const m of n.marks ?? []) {
        if (m.type === 'bold') t = `**${t}**`;
        else if (m.type === 'italic') t = `*${t}*`;
        else if (m.type === 'strike') t = `~~${t}~~`;
        else if (m.type === 'code') t = `\`${t}\``;
        else if (m.type === 'link') t = `[${t}](${m.attrs?.href})`;
      }
      return t;
    }
    if (n.type === 'hardBreak') return '  \n';
    return (n.content ?? []).map(inline).join('');
  };
  const block = (n: DocNode, depth = 0): string => {
    const pad = '  '.repeat(depth);
    switch (n.type) {
      case 'heading': return `${'#'.repeat(Number(n.attrs?.level ?? 1))} ${inline(n)}`;
      case 'paragraph': return inline(n);
      case 'bulletList': return (n.content ?? []).map((li) => `${pad}- ${(li.content ?? []).map((c) => block(c, depth + 1)).join('\n').trim()}`).join('\n');
      case 'orderedList': return (n.content ?? []).map((li, i) => `${pad}${i + 1}. ${(li.content ?? []).map((c) => block(c, depth + 1)).join('\n').trim()}`).join('\n');
      case 'taskList': return (n.content ?? []).map((li) => `${pad}- [${li.attrs?.checked ? 'x' : ' '}] ${(li.content ?? []).map((c) => block(c, depth + 1)).join('\n').trim()}`).join('\n');
      case 'blockquote': return (n.content ?? []).map((c) => `> ${block(c)}`).join('\n');
      case 'codeBlock': return `\`\`\`\n${inline(n)}\n\`\`\``;
      case 'horizontalRule': return '---';
      case 'table': {
        const rows = (n.content ?? []).map((r) => `| ${(r.content ?? []).map((c) => (c.content ?? []).map(inline).join(' ')).join(' | ')} |`);
        if (rows.length) rows.splice(1, 0, `|${' --- |'.repeat((n.content?.[0]?.content ?? []).length)}`);
        return rows.join('\n');
      }
      case 'media': return `[${n.attrs?.name || 'Attachment'}]${n.attrs?.text ? `\n\n${n.attrs.text}` : ''}`;
      case 'ink': return `[Drawing]${n.attrs?.text ? `\n\n${n.attrs.text}` : ''}`;
      default: return (n.content ?? []).map((c) => block(c, depth)).join('\n');
    }
  };
  return (doc.content ?? []).map((n) => block(n)).join('\n\n') + '\n';
}

/** Simple Markdown as nodes: headings, lists, checklists, and bold, code and web links inside a line. */
export function fromMarkdown(src: string): DocNode[] {
  const inline = (t: string): DocNode[] => {
    const out: DocNode[] = [];
    let at = 0;
    const plain = (s: string) => { if (s) out.push({ type: 'text', text: s }); };
    for (const m of t.matchAll(/\*\*([^*\n]+)\*\*|`([^`\n]+)`|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g)) {
      plain(t.slice(at, m.index)); at = m.index + m[0].length;
      out.push(m[1] ? { type: 'text', text: m[1], marks: [{ type: 'bold' }] } : m[2] ? { type: 'text', text: m[2], marks: [{ type: 'code' }] } : { type: 'text', text: m[3], marks: [{ type: 'link', attrs: { href: m[4] } }] });
    }
    plain(t.slice(at));
    return out;
  };
  const rich = (n: DocNode): DocNode => (n.type === 'paragraph' ? { ...n, content: inline((n.content ?? []).map((c) => c.text ?? '').join('')) } : n.content ? { ...n, content: n.content.map(rich) } : n);
  const empty = (n: DocNode) => n.type === 'paragraph' && !n.content?.length;
  return textToNodes(src).filter((n) => !empty(n)).map((n) => {
    const h = n.type === 'paragraph' ? /^(#{1,3})\s+(.+)$/.exec(n.content![0].text ?? '') : null;
    return h ? { type: 'heading', attrs: { level: h[1].length }, content: inline(h[2]) } : rich(n);
  });
}
