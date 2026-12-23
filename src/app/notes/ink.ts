// Stroke model shared by the drawing pad and the in-note preview.
export type Tool = 'pen' | 'marker' | 'highlighter' | 'eraser';
export type Stroke = { tool: Exclude<Tool, 'eraser'>; color: string; width: number; pts: number[] /* x,y,pressure triples */ };
export type InkAttrs = { strokes: Stroke[]; w: number; h: number; paper: string; text?: string };

/** Pens: ink, blue, red, green, amber. Stored as they look on light paper. */
export const INK_COLORS = ['#141612', '#2f6fe0', '#d43c2a', '#5c8a12', '#d99a0b'];
export const HIGHLIGHTER = '#cbee5b';
// Same pens as they appear on the dark theme (older notes used other values).
const DARK: Record<string, string> = { '#141612': '#fafaf7', '#191716': '#fafaf7', '#1d1b18': '#fafaf7', '#2f6fe0': '#8fc4ff', '#2F5FD0': '#8fc4ff', '#8A5D00': '#f5b524', '#d43c2a': '#ff8d7e', '#B42318': '#ff8d7e', '#5c8a12': '#cbee5b', '#2B7A4B': '#a9d86b', '#d99a0b': '#f5b524' };

export function drawPaper(ctx: CanvasRenderingContext2D, w: number, h: number, paper: string, dark: boolean) {
  ctx.save();
  ctx.strokeStyle = dark ? '#33372f' : '#e2e4dc';
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = 1;
  if (paper === 'lined') for (let y = 40; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke(); }
  if (paper === 'grid') {
    for (let y = 24; y < h; y += 24) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke(); }
    for (let x = 24; x < w; x += 24) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke(); }
  }
  if (paper === 'dotted') for (let y = 22; y < h; y += 22) for (let x = 22; x < w; x += 22) { ctx.beginPath(); ctx.arc(x, y, 1.1, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

/** Pressure-aware smooth stroke (quadratic through midpoints). */
export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, dark: boolean) {
  const p = s.pts;
  if (p.length < 3) return;
  ctx.save();
  const color = dark ? DARK[s.color] ?? s.color : s.color;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (s.tool === 'highlighter') { ctx.globalAlpha = dark ? 0.3 : 0.45; ctx.globalCompositeOperation = dark ? 'lighter' : 'multiply'; }
  if (s.tool === 'marker') ctx.globalAlpha = 0.9;
  const widthAt = (i: number) => (s.tool === 'pen' ? s.width * (0.35 + (p[i + 2] || 0.5) * 1.1) : s.width);
  if (p.length === 3) { ctx.beginPath(); ctx.arc(p[0], p[1], widthAt(0) / 2, 0, Math.PI * 2); ctx.fill(); ctx.restore(); return; }
  if (s.tool === 'highlighter') {
    // One path so overlapping segments don't darken.
    ctx.lineWidth = s.width;
    ctx.beginPath(); ctx.moveTo(p[0], p[1]);
    for (let i = 3; i < p.length; i += 3) ctx.lineTo(p[i], p[i + 1]);
    ctx.stroke(); ctx.restore(); return;
  }
  for (let i = 3; i < p.length; i += 3) {
    const x0 = p[i - 3], y0 = p[i - 2], x1 = p[i], y1 = p[i + 1];
    const mx0 = i >= 6 ? (p[i - 6] + x0) / 2 : x0, my0 = i >= 6 ? (p[i - 5] + y0) / 2 : y0;
    const mx1 = (x0 + x1) / 2, my1 = (y0 + y1) / 2;
    ctx.lineWidth = (widthAt(i - 3) + widthAt(i)) / 2;
    ctx.beginPath(); ctx.moveTo(mx0, my0); ctx.quadraticCurveTo(x0, y0, mx1, my1); ctx.stroke();
  }
  const n = p.length - 3;
  ctx.lineWidth = widthAt(n);
  ctx.beginPath(); ctx.moveTo((p[n - 3] + p[n]) / 2, (p[n - 2] + p[n + 1]) / 2); ctx.lineTo(p[n], p[n + 1]); ctx.stroke();
  ctx.restore();
}

export function render(canvas: HTMLCanvasElement, a: InkAttrs, dark: boolean, opts: { paper?: boolean; bg?: string } = {}) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = canvas.clientWidth || a.w;
  const scale = cssW / a.w;
  canvas.width = Math.round(a.w * scale * dpr);
  canvas.height = Math.round(a.h * scale * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  ctx.clearRect(0, 0, a.w, a.h);
  if (opts.bg) { ctx.fillStyle = opts.bg; ctx.fillRect(0, 0, a.w, a.h); }
  if (opts.paper !== false) drawPaper(ctx, a.w, a.h, a.paper, dark);
  for (const s of a.strokes) drawStroke(ctx, s, dark);
}

/** Flattens the drawing to a PNG (white paper) for handwriting recognition. */
export function toPng(a: InkAttrs): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = a.w; c.height = a.h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, a.w, a.h);
  for (const s of a.strokes) drawStroke(ctx, s, false);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG failed'))), 'image/png'));
}

export function hitStroke(s: Stroke, x: number, y: number, r: number) {
  for (let i = 0; i < s.pts.length; i += 3) if (Math.hypot(s.pts[i] - x, s.pts[i + 1] - y) < r + s.width / 2) return true;
  return false;
}

export const isDark = () => document.documentElement.dataset.theme === 'dark';
