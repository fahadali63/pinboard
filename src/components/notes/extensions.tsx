import { Node, Extension, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../Icon';
import { api, fileUrl, blobToBase64 } from '../../lib/supabase';
import { evaluateLines } from '../../lib/math';
import { render, isDark, type InkAttrs } from './ink';
import { useStore } from '../../lib/store';

// ── Media: images, scans, PDFs, files, audio ─────────────────────────

const fmtSize = (n?: number) => (!n ? '' : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

function MediaView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const a = node.attrs as { path: string; kind: string; name: string; mime: string; size: number; text: string; pages?: string[] };
  const [url, setUrl] = useState<string | null>(null);
  const [thumb, setThumb] = useState<string | null>(null);
  const [showText, setShowText] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useStore((s) => s.toast);
  const isImage = a.mime?.startsWith('image/');
  const isAudio = a.mime?.startsWith('audio/');

  useEffect(() => {
    let live = true;
    if (a.path) fileUrl(a.path).then((u) => live && setUrl(u)).catch(() => live && setUrl(null));
    if (a.pages?.[0]) fileUrl(a.pages[0]).then((u) => live && setThumb(u)).catch(() => undefined);
    return () => { live = false; };
  }, [a.path, a.pages]);

  async function recognise() {
    if (!url) return;
    setBusy(true);
    try {
      const blob = await (await fetch(url)).blob();
      const data = await blobToBase64(blob);
      const out = await api<{ text: string; title?: string }>('/api/vision', { mode: isAudio ? 'transcribe' : 'ocr', data, mime: a.mime });
      updateAttributes({ text: out.text });
      setShowText(true);
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  }

  const label = a.kind === 'scan' ? 'Scanned document' : isAudio ? 'Recording' : isImage ? 'Image' : 'File';
  return (
    <NodeViewWrapper className={`node-media ${selected ? 'ProseMirror-selectednode' : ''}`} data-drag-handle contentEditable={false}>
      {isImage && url && <img src={url} alt={a.text ? a.text.slice(0, 120) : a.name} loading="lazy" />}
      {!isImage && thumb && <img src={thumb} alt={`First page of ${a.name}`} loading="lazy" />}
      {isAudio && url && <div style={{ padding: 12 }}><audio controls src={url} preload="metadata" /></div>}
      {!isImage && (
        <div className="media-file">
          <div className="ico-box"><Icon name={isAudio ? 'mic' : a.kind === 'scan' ? 'scan' : 'file'} /></div>
          <div className="meta"><b>{a.name || label}</b><span className="small muted">{[label, fmtSize(a.size)].filter(Boolean).join(' · ')}</span></div>
        </div>
      )}
      <div className="media-actions">
        {url && <a className="btn sm quiet" href={url} target="_blank" rel="noreferrer">Open</a>}
        {a.text
          ? <button className="btn sm quiet" onClick={() => setShowText(!showText)}>{showText ? 'Hide text' : isAudio ? 'Transcript' : 'Text'}</button>
          : (isImage || isAudio || a.mime === 'application/pdf') && <button className="btn sm quiet" disabled={busy || !url} onClick={recognise}>{busy ? 'Reading…' : isAudio ? 'Transcribe' : 'Grab text'}</button>}
        {a.text && <button className="btn sm quiet" onClick={() => { navigator.clipboard.writeText(a.text); toast('Copied text'); }}>Copy text</button>}
        <span style={{ flex: 1 }} />
        <button className="icon-btn" aria-label="Remove attachment" onClick={() => deleteNode()}><Icon name="trash" size={18} /></button>
      </div>
      {showText && a.text && <div className="media-text">{a.text}</div>}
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
    <NodeViewWrapper className={`node-ink ${selected ? 'ProseMirror-selectednode' : ''}`} contentEditable={false} data-drag-handle>
      <canvas ref={ref} style={{ aspectRatio: `${a.w} / ${a.h}` }} onClick={edit} role="img"
        aria-label={a.text ? `Handwriting: ${a.text.slice(0, 120)}` : 'Drawing. Click to edit.'} />
      <div className="hint"><span>{a.text ? a.text.slice(0, 80) : 'Drawing'}</span><button className="btn sm quiet" onClick={edit}>Edit</button></div>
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
  const blocks: { text: string; end: number; start: number }[] = [];
  doc.descendants((n, pos) => {
    if (n.isTextblock && n.type.name !== 'codeBlock') { blocks.push({ text: n.textContent, start: pos + 1, end: pos + 1 + n.content.size }); return false; }
    return true;
  });
  const results = evaluateLines(blocks.map((b) => b.text));
  const decos: Decoration[] = [];
  const hits: Hit[] = [];
  results.forEach((r, i) => {
    const b = blocks[i];
    if (r?.kind === 'result') {
      hits.push({ end: b.end, value: r.value });
      decos.push(Decoration.widget(b.end, () => {
        const s = document.createElement('span');
        s.className = 'math-result';
        s.textContent = r.value;
        const k = document.createElement('kbd');
        k.textContent = 'Tab';
        s.appendChild(k);
        return s;
      }, { side: 1, key: `m${b.end}:${r.value}` }));
    }
  });
  for (const b of blocks) {
    for (const m of b.text.matchAll(/(^|\s)(#[\p{L}\p{N}_-]{1,40})/gu)) {
      const from = b.start + (m.index ?? 0) + m[1].length;
      decos.push(Decoration.inline(from, from + m[2].length, { class: 'hashtag' }));
    }
  }
  return { deco: DecorationSet.create(doc, decos), hits };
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
      props: { decorations: (state) => mathKey.getState(state)?.deco },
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
        // Commit the result as text, Apple-Notes style.
        editor.chain().insertContent(` ${hit.value}`).run();
        return true;
      },
    };
  },
});
