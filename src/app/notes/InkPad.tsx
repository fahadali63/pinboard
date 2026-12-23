import { useEffect, useRef, useState } from 'react';
import { Icon, IB, Modal, confirm } from '../ui';
import { INK_COLORS, HIGHLIGHTER, drawPaper, drawStroke, hitStroke, isDark, toPng, type InkAttrs, type Stroke, type Tool } from './ink';
import { api, blobToBase64 } from '../../lib/api';
import { toast, useStore } from '../../lib/store';

const NAMES = ['Ink', 'Blue', 'Red', 'Green', 'Amber'];
const WIDTHS: Record<Exclude<Tool, 'eraser'>, number[]> = { pen: [2, 3.5, 6], marker: [5, 9, 14], highlighter: [14, 22, 32] };

/** Full-screen drawing pad: pressure pen, marker, highlighter, stroke eraser, undo/redo, paper styles, palm rejection. */
export function InkPad({ initial, onSave, onClose, onDelete, onInsertText }: {
  initial: InkAttrs; onSave: (a: InkAttrs) => void; onClose: () => void; onDelete?: () => void; onInsertText?: (t: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [strokes, setStrokes] = useState<Stroke[]>(initial.strokes);
  const [redo, setRedo] = useState<Stroke[]>([]);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState(INK_COLORS[0]);
  const [widthIx, setWidthIx] = useState(1);
  const [paper, setPaper] = useState(initial.paper || 'plain');
  const [size, setSize] = useState({ w: initial.w, h: Math.max(initial.h, Math.round(innerHeight - 70)) });
  const [busy, setBusy] = useState(false);
  const [fingerDraws, setFingerDraws] = useState(true);
  const [papers, setPapers] = useState(false);
  const ai = useStore((s) => !!s.config?.ai && !!s.session);
  const live = useRef<Stroke | null>(null);
  const penSeen = useRef(false);

  const redraw = (list = strokes) => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = size.w * dpr; c.height = size.h * dpr;
    const k = Math.min(1.4, c.parentElement!.clientWidth / size.w);
    c.style.width = `${size.w * k}px`; c.style.height = `${size.h * k}px`;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPaper(ctx, size.w, size.h, paper, isDark());
    for (const s of list) drawStroke(ctx, s, isDark());
    if (live.current) drawStroke(ctx, live.current, isDark());
  };
  useEffect(() => { redraw(); });

  const point = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * size.w, y: ((e.clientY - r.top) / r.height) * size.h, p: e.pressure || 0.5 };
  };

  function down(e: React.PointerEvent) {
    // Palm rejection: the first stylus touch switches fingers to scrolling (toggle with the hand button).
    if (e.pointerType === 'pen' && !penSeen.current) { penSeen.current = true; setFingerDraws(false); }
    if (e.pointerType === 'touch' && !fingerDraws) return;
    canvas.current!.setPointerCapture(e.pointerId);
    const { x, y, p } = point(e);
    if (tool === 'eraser') { erase(x, y); return; }
    live.current = { tool, color: tool === 'highlighter' ? HIGHLIGHTER : color, width: WIDTHS[tool][widthIx], pts: [x, y, p] };
  }
  function move(e: React.PointerEvent) {
    if (!canvas.current?.hasPointerCapture(e.pointerId)) return;
    const evs = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of evs) {
      const { x, y, p } = point(ev as unknown as React.PointerEvent);
      if (tool === 'eraser') erase(x, y);
      else if (live.current) live.current.pts.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(p * 100) / 100);
    }
    redraw();
  }
  function up() {
    if (live.current) {
      const s = live.current;
      live.current = null;
      setStrokes((prev) => [...prev, s]);
      setRedo([]);
      // Grow the page when drawing near the bottom.
      const maxY = Math.max(...s.pts.filter((_, i) => i % 3 === 1));
      if (maxY > size.h - 80) setSize((sz) => ({ ...sz, h: sz.h + 300 }));
    }
  }
  function erase(x: number, y: number) {
    setStrokes((prev) => {
      const keep = prev.filter((s) => !hitStroke(s, x, y, 10));
      if (keep.length !== prev.length) setRedo([]);
      return keep.length === prev.length ? prev : keep;
    });
  }
  const undo = () => setStrokes((prev) => { if (!prev.length) return prev; setRedo((r) => [...r, prev[prev.length - 1]]); return prev.slice(0, -1); });
  const redoIt = () => setRedo((r) => { if (!r.length) return r; setStrokes((s) => [...s, r[r.length - 1]]); return r.slice(0, -1); });

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redoIt(); else undo(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  /** The page saved with the note ends a little below the last stroke. */
  const attrs = (): InkAttrs => {
    let y = 160;
    for (const s of strokes) for (let i = 1; i < s.pts.length; i += 3) y = Math.max(y, s.pts[i]);
    return { strokes, w: size.w, h: Math.round(Math.min(size.h, y + 60)), paper, text: initial.text };
  };

  async function toText() {
    if (!strokes.length) return;
    setBusy(true);
    try {
      const png = await toPng(attrs());
      const { text } = await api<{ text: string }>('/api/vision', { mode: 'handwriting', data: await blobToBase64(png), mime: 'image/png' });
      if (!text.trim()) { toast("Couldn't find any writing."); return; }
      onSave({ ...attrs(), text });
      onInsertText?.(text);
      toast('Your handwriting is added as text below the drawing.');
      onClose();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  }

  const done = () => { onSave(attrs()); onClose(); };
  return (
    <Modal className="full" label="Drawing" onClose={done}>
      <div className="in">
        <div className="bar">
          <IB icon="x" label="Close without saving" tone="soft" onClick={async () => { if (JSON.stringify(strokes) === JSON.stringify(initial.strokes) || await confirm({ title: 'Discard your changes?', ok: 'Discard', danger: true })) onClose(); }} />
          <div className="row gap8"><IB icon="undo" label="Undo" tone="soft" onClick={undo} disabled={!strokes.length} /><IB icon="redo" label="Redo" tone="soft" onClick={redoIt} disabled={!redo.length} /></div>
          <div className="row gap8">{onDelete && <IB icon="trash" label="Delete drawing" tone="soft" onClick={() => { onDelete(); onClose(); }} />}<button className="btn volt sm" onClick={done}>Done</button></div>
        </div>
        <div className="inkstage"><canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ touchAction: fingerDraws ? 'none' : 'pan-y', cursor: tool === 'eraser' ? 'cell' : 'crosshair' }} aria-label="Drawing canvas" /></div>
        <div className="inkfoot">
          {papers && <div className="seg" role="group" aria-label="Paper" style={{ background: 'var(--surface-3)', boxShadow: 'var(--e2)' }}>{(['plain', 'lined', 'grid', 'dotted'] as const).map((x) => <button key={x} aria-pressed={paper === x} onClick={() => setPaper(x)}>{x[0].toUpperCase() + x.slice(1)}</button>)}</div>}
          <div className="row gap8 wrap" style={{ justifyContent: 'center' }}>
            {ai && <button className="chip" style={{ boxShadow: 'var(--e2)', background: 'var(--surface)' }} onClick={toText} disabled={busy || !strokes.length}><Icon name="sparkle" size={17} />{busy ? 'Reading…' : 'Convert to text'}</button>}
            <button className="chip" style={{ boxShadow: 'var(--e2)', background: 'var(--surface)' }} aria-expanded={papers} onClick={() => setPapers(!papers)}><Icon name="table" size={17} />Paper</button>
            <button className="chip" style={{ boxShadow: 'var(--e2)', background: 'var(--surface)' }} onClick={() => setFingerDraws(!fingerDraws)}><Icon name="hand" size={17} />{fingerDraws ? 'Finger draws' : 'Finger scrolls'}</button>
          </div>
          <div className="dock" role="toolbar" aria-label="Drawing tools">
            {([['pen', 'pencil', 'Pen'], ['marker', 'marker', 'Marker'], ['highlighter', 'highlighter', 'Highlighter'], ['eraser', 'eraser', 'Eraser']] as const).map(([t, icon, label]) => <IB key={t} icon={icon} label={tool === t && t !== 'eraser' ? `${label}, tap to change thickness (${['thin', 'medium', 'thick'][widthIx]})` : label} on={tool === t} onClick={() => { if (tool === t) setWidthIx((widthIx + 1) % 3); setTool(t); }} />)}
            <hr />
            {INK_COLORS.map((c, i) => <button key={c} className="c" style={{ background: i ? c : '#fff' }} aria-label={`${NAMES[i]} colour`} title={NAMES[i]} aria-pressed={color === c && tool !== 'eraser' && tool !== 'highlighter'} onClick={() => { setColor(c); if (tool === 'eraser' || tool === 'highlighter') setTool('pen'); }} />)}
          </div>
        </div>
      </div>
    </Modal>
  );
}
