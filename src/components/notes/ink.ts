// Stroke model shared by the drawing pad and the in-note preview.
export type Tool = 'pen' | 'marker' | 'highlighter' | 'eraser';
export type Stroke = { tool: Exclude<Tool, 'eraser'>; color: string; width: number; pts: number[] /* x,y,pressure triples */ };
export type InkAttrs = { strokes: Stroke[]; w: number; h: number; paper: string; text?: string };

/** Brand pens: ink, blue, gold (pin-strong), plus red and green for marking up. Stored as light-theme values. */
export const INK_COLORS = ['#191716', '#2F5FD0', '#8A5D00', '#B42318', '#2B7A4B'];
export const HIGHLIGHTER = '#FFD84D';
// Same pens as they appear on the dark theme (older notes used #1d1b18 for ink).
const DARK: Record<string, string> = { '#191716': '#EEEFEA', '#1d1b18': '#EEEFEA', '#2F5FD0': '#7FA6FF', '#8A5D00': '#F0C35A', '#B42318': '#FF8A7A', '#2B7A4B': '#62C98E' };

export function drawPaper(ctx: CanvasRenderingContext2D, w: number, h: number, paper: string, dark: boolean) {
  ctx.save();
  ctx.strokeStyle = dark ? '#2E2C28' : '#D6D8D0';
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

export const isDark = () => document.documentElement.dataset.resolvedTheme === 'dark';
