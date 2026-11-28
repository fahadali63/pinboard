import { useEffect, useRef, useState } from 'react';
import { Sheet } from '../ui';
import { Icon } from '../Icon';
import { INK_COLORS, drawPaper, drawStroke, hitStroke, isDark, toPng, type InkAttrs, type Stroke, type Tool } from './ink';
import { api, blobToBase64 } from '../../lib/supabase';
import { useStore } from '../../lib/store';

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
  const [size, setSize] = useState({ w: initial.w, h: initial.h });
  const [busy, setBusy] = useState(false);
  const [fingerDraws, setFingerDraws] = useState(true);
  const toast = useStore((s) => s.toast);
  const live = useRef<Stroke | null>(null);
  const penSeen = useRef(false);

  const redraw = (list = strokes) => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = size.w * dpr; c.height = size.h * dpr;
    c.style.width = `${size.w}px`; c.style.height = `${size.h}px`;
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
    live.current = { tool, color, width: WIDTHS[tool][widthIx], pts: [x, y, p] };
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

  const attrs = (): InkAttrs => ({ strokes, w: size.w, h: size.h, paper, text: initial.text });

  async function toText() {
    if (!strokes.length) return;
    setBusy(true);
    try {
      const png = await toPng(attrs());
      const { text } = await api<{ text: string }>('/api/vision', { mode: 'handwriting', data: await blobToBase64(png), mime: 'image/png' });
      if (!text.trim()) { toast("Couldn't find any writing."); return; }
      onSave({ ...attrs(), text });
      onInsertText?.(text);
      toast('Handwriting added as text below the drawing');
      onClose();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  }

  const ToolBtn = ({ t, icon, label }: { t: Tool; icon: Parameters<typeof Icon>[0]['name']; label: string }) => (
    <button className="icon-btn" aria-pressed={tool === t} aria-label={label} title={label} onClick={() => setTool(t)}><Icon name={icon} /></button>
  );

  return (
    <Sheet full title="Drawing" onClose={() => { onSave(attrs()); onClose(); }}
      left={onDelete && <button className="btn ghost danger" style={{ color: 'var(--danger)' }} onClick={() => { onDelete(); onClose(); }}>Delete</button>}>
      <div className="ink-stage">
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          style={{ touchAction: fingerDraws ? 'none' : 'pan-y', cursor: tool === 'eraser' ? 'cell' : 'crosshair' }} aria-label="Drawing canvas" />
      </div>
      <div className="ink-tools" role="toolbar" aria-label="Drawing tools">
        <button className="icon-btn" onClick={undo} disabled={!strokes.length} aria-label="Undo"><Icon name="undo" /></button>
        <button className="icon-btn" onClick={redoIt} disabled={!redo.length} aria-label="Redo"><Icon name="redo" /></button>
        <span className="sep" style={{ width: 1, height: 22, background: 'var(--line-strong)', margin: '0 6px' }} />
        <ToolBtn t="pen" icon="pen" label="Pen" />
        <ToolBtn t="marker" icon="marker" label="Marker" />
        <ToolBtn t="highlighter" icon="highlighter" label="Highlighter" />
        <ToolBtn t="eraser" icon="eraser" label="Eraser" />
        <span className="sep" style={{ width: 1, height: 22, background: 'var(--line-strong)', margin: '0 6px' }} />
        {tool !== 'eraser' && [0, 1, 2].map((i) => (
          <button key={i} className="ink-width" aria-pressed={widthIx === i} aria-label={['Thin', 'Medium', 'Thick'][i]} onClick={() => setWidthIx(i)}>
            <i style={{ width: 4 + i * 4, height: 4 + i * 4 }} />
          </button>
        ))}
        {INK_COLORS.map((c) => (
          <button key={c} className="ink-color" style={{ background: c }} aria-pressed={color === c} aria-label={`Colour ${c}`} onClick={() => { setColor(c); if (tool === 'eraser') setTool('pen'); }} />
        ))}
        <span className="sep" style={{ width: 1, height: 22, background: 'var(--line-strong)', margin: '0 6px' }} />
        <select className="select" style={{ width: 'auto', minHeight: 34, padding: '4px 8px' }} value={paper} onChange={(e) => setPaper(e.target.value)} aria-label="Paper">
          <option value="plain">Plain</option><option value="lined">Lined</option><option value="grid">Grid</option><option value="dotted">Dotted</option>
        </select>
        <button className="icon-btn" aria-pressed={fingerDraws} title={fingerDraws ? 'Finger draws' : 'Finger scrolls'} aria-label="Draw with finger" onClick={() => setFingerDraws(!fingerDraws)}><Icon name="hand" /></button>
        <button className="btn" onClick={toText} disabled={busy || !strokes.length}>{busy ? 'Reading…' : 'Convert to text'}</button>
        <button className="btn primary" onClick={() => { onSave(attrs()); onClose(); }}>Done</button>
      </div>
    </Sheet>
  );
}
