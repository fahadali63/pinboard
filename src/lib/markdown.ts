import type { Doc, DocNode } from '../../shared/types';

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
