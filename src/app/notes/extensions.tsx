import { Node, Extension, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { useEffect, useRef, useState } from 'react';
import { Icon, IB } from '../ui';
import { api, blobToBase64 } from '../../lib/api';
import { fileUrl, readFile } from '../../lib/files';
import { download } from '../../lib/device';
import { fmtSize, plural } from '../../lib/format';
import { evaluateLines } from '../../lib/math';
import { render, isDark, type InkAttrs } from './ink';
import { toast, useStore } from '../../lib/store';

// ── Media: photos, scans, PDFs, files, recordings ──

function MediaView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const a = node.attrs as { path: string; kind: string; name: string; mime: string; size: number; text: string; pages?: string[] };
  const [url, setUrl] = useState<string | null>(null);
  const [thumb, setThumb] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [showText, setShowText] = useState(false);
  const [busy, setBusy] = useState(false);
  const ai = useStore((s) => !!s.config?.ai && !!s.session);
  const online = useStore((s) => s.online);
  const isImage = a.mime?.startsWith('image/');
  const isAudio = a.mime?.startsWith('audio/');
  useEffect(() => {
    let live = true;
    if (a.path) fileUrl(a.path).then((u) => { if (live) { setUrl(u); setMissing(false); } }).catch(() => live && setMissing(true));
    if (a.pages?.[0]) fileUrl(a.pages[0]).then((u) => live && setThumb(u)).catch(() => undefined);
    return () => { live = false; };
  }, [a.path, a.pages, online]);

  async function open() {
    try { const f = await readFile(a.path); if (isImage && url && !('Capacitor' in window && /android/i.test(navigator.userAgent))) window.open(url, '_blank'); else await download(f.blob, a.name || f.name); }
    catch (e) { toast((e as Error).message); }
  }
  async function recognise() {
    setBusy(true);
    try {
      const blobs = a.pages?.length ? await Promise.all(a.pages.map(async (p) => (await readFile(p)).blob)) : [(await readFile(a.path)).blob];
      let text = '';
      for (const b of blobs) text += (text ? '\n\n' : '') + (await api<{ text: string }>('/api/vision', { mode: isAudio ? 'transcribe' : 'ocr', data: await blobToBase64(b), mime: b.type || a.mime })).text;
      updateAttributes({ text });
      setShowText(true);
      if (!text.trim()) toast('No text found.');
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  }
  const label = a.kind === 'scan' ? `Scan${a.pages?.length ? `, ${plural(a.pages.length, 'page')}` : ''}` : isAudio ? 'Recording' : isImage ? 'Photo' : 'File';
  return (
    <NodeViewWrapper className={`media ${selected ? 'ProseMirror-selectednode' : ''}`} data-drag-handle contentEditable={false}>
      {isImage && url && <img src={url} alt={a.text ? a.text.slice(0, 120) : a.name} onClick={open} />}
      {!isImage && thumb && <img src={thumb} alt={`First page of ${a.name}`} onClick={open} />}
      {isAudio && url && <audio controls src={url} preload="metadata" />}
      <div className="f">
        {!isImage && <Icon name={isAudio ? 'mic' : a.kind === 'scan' ? 'scan' : 'doc'} size={22} />}
        <div className="grow"><b className="ell" style={{ display: 'block', fontWeight: 500 }}>{a.name || label}</b><span className="small muted">{missing ? 'Not on this device yet' : `${label}, ${fmtSize(a.size)}`}</span></div>
        <IB icon="download" label={`Save ${a.name || label}`} tone="bare" size="sm" onClick={async () => { try { await download((await readFile(a.path)).blob, a.name); } catch (e) { toast((e as Error).message); } }} />
        <IB icon="trash" label="Remove from note" tone="bare" size="sm" onClick={() => deleteNode()} />
      </div>
      {(a.text || (ai && (isImage || isAudio || a.mime === 'application/pdf'))) && <div className="acts">
        {a.text ? <button className="chip sm quiet" onClick={() => setShowText(!showText)}>{showText ? 'Hide text' : isAudio ? 'Transcript' : 'Show text'}</button>
          : <button className="chip sm quiet" disabled={busy} onClick={recognise}>{busy ? 'Reading…' : isAudio ? 'Transcribe' : 'Read text'}</button>}
        {a.text && <button className="chip sm quiet" onClick={() => { void navigator.clipboard.writeText(a.text); toast('Text copied.'); }}>Copy text</button>}
      </div>}
      {showText && a.text && <div className="ocr">{a.text}</div>}
    </NodeViewWrapper>
  );
}

export const Media = Node.create({
  name: 'media',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      path: { default: '' }, kind: { default: 'file' }, name: { default: '' }, mime: { default: '' },
      size: { default: 0 }, text: { default: '' }, pages: { default: null },
    };
  },
  parseHTML() { return [{ tag: 'div[data-media]' }]; },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { 'data-media': '' })]; },
  addNodeView() { return ReactNodeViewRenderer(MediaView); },
});

// ── Ink: handwriting & sketches ──────────────────────────────────────

export type InkEditor = (attrs: InkAttrs, save: (a: InkAttrs) => void, remove: () => void) => void;

function InkView({ node, updateAttributes, deleteNode, extension, selected }: NodeViewProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const a = node.attrs as InkAttrs;
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const draw = () => render(c, a, isDark());
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [a]);
  const edit = () => (extension.options.onEdit as InkEditor)(a, (n) => updateAttributes(n), () => deleteNode());
  return (
    <NodeViewWrapper className={`inkn ${selected ? 'ProseMirror-selectednode' : ''}`} contentEditable={false} data-drag-handle>
      <canvas ref={ref} style={{ aspectRatio: `${a.w} / ${a.h}` }} onClick={edit} role="img"
        aria-label={a.text ? `Handwriting: ${a.text.slice(0, 120)}` : 'Drawing. Click to edit.'} />
      <IB icon="pencil" label="Edit drawing" size="sm" onClick={edit} />
    </NodeViewWrapper>
  );
}

export const Ink = Node.create<{ onEdit: InkEditor }>({
  name: 'ink',
  group: 'block',
  atom: true,
  draggable: true,
  addOptions() { return { onEdit: () => undefined }; },
  addAttributes() {
    return { strokes: { default: [] }, w: { default: 800 }, h: { default: 500 }, paper: { default: 'plain' }, text: { default: '' } };
  },
  parseHTML() { return [{ tag: 'div[data-ink]' }]; },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { 'data-ink': '' })]; },
  addNodeView() { return ReactNodeViewRenderer(InkView); },
});

// ── Math Notes + #tags ───────────────────────────────────────────────

type Hit = { end: number; value: string };
const mathKey = new PluginKey<{ deco: DecorationSet; hits: Hit[] }>('math');

function compute(doc: PMNode) {
  // A line ends at the end of its paragraph or at a line break inside it, as in text pasted from a chat.
  const lines: { text: string; start: number; end: number }[] = [];
  const decos: Decoration[] = [];
  doc.descendants((n, pos) => {
    if (!n.isTextblock || n.type.name === 'codeBlock') return !n.isTextblock;
    if (/[\u0600-\u06ff]/.test(n.textContent)) decos.push(Decoration.node(pos, pos + n.nodeSize, { lang: 'ur' }));
    let line = { text: '', start: pos + 1, end: pos + 1 };
    n.forEach((c, at) => {
      if (c.type.name === 'hardBreak') { lines.push(line); line = { text: '', start: pos + 1 + at + c.nodeSize, end: pos + 1 + at + c.nodeSize }; }
      else { line.text += c.isText ? c.text : ' '.repeat(c.nodeSize); line.end = pos + 1 + at + c.nodeSize; }
    });
    lines.push(line);
    return false;
  });
  const results = evaluateLines(lines.map((b) => b.text));
  const hits: Hit[] = [];
  results.forEach((r, i) => {
    const b = lines[i];
    if (r?.kind !== 'result') return;
    hits.push({ end: b.end, value: r.value });
    decos.push(Decoration.widget(b.end, () => {
      const s = document.createElement('span');
      s.className = 'math-result';
      s.dataset.end = String(b.end);
      s.title = 'Keep this answer';
      s.textContent = r.value;
      const k = document.createElement('kbd');
      k.textContent = 'Tab';
      s.appendChild(k);
      return s;
    }, { side: 1, key: `m${b.end}:${r.value}` }));
  });
  for (const b of lines) {
    for (const m of b.text.matchAll(/(^|\s)(#[\p{L}\p{N}_-]{1,40})/gu)) {
      const from = b.start + (m.index ?? 0) + m[1].length;
      decos.push(Decoration.inline(from, from + m[2].length, { class: 'hashtag' }));
    }
  }
  return { deco: DecorationSet.create(doc, decos), hits };
}

/** Writes the answer into the note, in the same style as the sum before it. */
function keep(view: EditorView, hit: Hit) {
  const { state } = view;
  const gap = /\s$/.test(state.doc.textBetween(Math.max(0, hit.end - 1), hit.end)) ? '' : ' ';
  const text = `${gap}${hit.value}`;
  const tr = state.tr.insert(hit.end, state.schema.text(text, state.doc.resolve(hit.end).marks()));
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, hit.end + text.length)));
  toast('Answer kept in your note', { label: 'Undo', run: () => {
    if (view.isDestroyed) return;
    const { doc } = view.state, to = hit.end + text.length;
    if (to <= doc.content.size && doc.textBetween(hit.end, to) === text) view.dispatch(view.state.tr.delete(hit.end, to));
    else toast('The note has changed since, so the answer stays.', undefined, 'info');
  } });
}
/** The answer under a tap: on it, or in the empty space next to it on the same line. */
function touched(view: EditorView, e: MouseEvent): Hit | null {
  if (!view.editable || e.button) return null;
  for (const el of view.dom.querySelectorAll<HTMLElement>('.math-result')) {
    const r = el.getBoundingClientRect();
    if (e.clientX >= r.left - 6 && e.clientY >= r.top - 5 && e.clientY <= r.bottom + 5) return mathKey.getState(view.state)?.hits.find((h) => h.end === Number(el.dataset.end)) ?? null;
  }
  return null;
}

export const MathAndTags = Extension.create({
  name: 'mathAndTags',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: mathKey,
      state: {
        init: (_, { doc }) => compute(doc),
        apply: (tr, prev) => (tr.docChanged ? compute(tr.doc) : prev),
      },
      props: {
        decorations: (state) => mathKey.getState(state)?.deco,
        handleDOMEvents: {
          // The cursor stays where it is until the tap ends, and the keyboard does not jump.
          mousedown: (view, e) => { if (!touched(view, e)) return false; e.preventDefault(); return true; },
          click: (view, e) => { const hit = touched(view, e); if (!hit) return false; e.preventDefault(); keep(view, hit); return true; },
        },
      },
    })];
  },
  addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => {
        const { state } = editor;
        const { from, empty } = state.selection;
        if (!empty) return false;
        const hit = mathKey.getState(state)?.hits.find((h) => h.end === from);
        if (!hit) return false;
        keep(editor.view, hit);
        return true;
      },
    };
  },
});
