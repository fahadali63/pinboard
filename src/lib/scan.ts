// Document scanning: perspective correction + paper filters, all on-device.
export type Pt = { x: number; y: number };
export type Filter = 'color' | 'enhance' | 'gray' | 'bw';

export async function loadImage(file: Blob, maxSide = 2400): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}

/** Solves the 3x3 homography that maps the unit rectangle (w×h) onto quad q. */
function homography(w: number, h: number, q: Pt[]) {
  const src = [[0, 0], [w, 0], [w, h], [0, h]];
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const { x: u, y: v } = q[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  // Gaussian elimination
  for (let c = 0; c < 8; c++) {
    let piv = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]]; [b[c], b[piv]] = [b[piv], b[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  return b.map((v, i) => v / A[i][i]);
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Crops the quad (TL, TR, BR, BL in source pixels) into a flat rectangle. */
export function warp(srcCanvas: HTMLCanvasElement, q: Pt[], maxSide = 2000): HTMLCanvasElement {
  let w = Math.max(dist(q[0], q[1]), dist(q[3], q[2]));
  let h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  const s = Math.min(1, maxSide / Math.max(w, h));
  w = Math.round(w * s); h = Math.round(h * s);
  const H = homography(w, h, q);
  const sctx = srcCanvas.getContext('2d')!;
  const sd = sctx.getImageData(0, 0, srcCanvas.width, srcCanvas.height).data;
  const SW = srcCanvas.width, SH = srcCanvas.height;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const octx = out.getContext('2d')!;
  const img = octx.createImageData(w, h);
  const od = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const den = H[6] * x + H[7] * y + 1;
      const u = (H[0] * x + H[1] * y + H[2]) / den;
      const v = (H[3] * x + H[4] * y + H[5]) / den;
      const x0 = Math.floor(u), y0 = Math.floor(v);
      const o = (y * w + x) * 4;
      if (x0 < 0 || y0 < 0 || x0 >= SW - 1 || y0 >= SH - 1) { od[o] = od[o + 1] = od[o + 2] = 255; od[o + 3] = 255; continue; }
      const fx = u - x0, fy = v - y0;
      const i00 = (y0 * SW + x0) * 4, i10 = i00 + 4, i01 = i00 + SW * 4, i11 = i01 + 4;
      for (let c = 0; c < 3; c++) {
        od[o + c] = (sd[i00 + c] * (1 - fx) + sd[i10 + c] * fx) * (1 - fy) + (sd[i01 + c] * (1 - fx) + sd[i11 + c] * fx) * fy;
      }
      od[o + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

/** Paper filters. "bw" uses a local-mean threshold so shadows don't turn black. */
export function applyFilter(src: HTMLCanvasElement, f: Filter): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  if (f === 'color') return c;
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const W = c.width, Hh = c.height;
  const gray = new Float32Array(W * Hh);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) gray[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

  if (f === 'enhance') {
    // Stretch contrast using the 2nd–98th percentile, keep colour.
    const hist = new Uint32Array(256);
    for (const g of gray) hist[g | 0]++;
    const total = gray.length;
    let lo = 0, hi = 255, acc = 0;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc > total * 0.02) { lo = i; break; } }
    acc = 0;
    for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc > total * 0.02) { hi = i; break; } }
    const k = 255 / Math.max(1, hi - lo);
    for (let i = 0; i < d.length; i += 4) for (let ch = 0; ch < 3; ch++) d[i + ch] = Math.max(0, Math.min(255, (d[i + ch] - lo) * k * 1.04));
  } else if (f === 'gray') {
    for (let i = 0, p = 0; i < d.length; i += 4, p++) d[i] = d[i + 1] = d[i + 2] = gray[p];
  } else {
    // Integral image → mean over a window ~1/16 of the page.
    const integ = new Float64Array((W + 1) * (Hh + 1));
    for (let y = 0; y < Hh; y++) {
      let row = 0;
      for (let x = 0; x < W; x++) { row += gray[y * W + x]; integ[(y + 1) * (W + 1) + x + 1] = integ[y * (W + 1) + x + 1] + row; }
    }
    const r = Math.max(8, Math.round(Math.max(W, Hh) / 32));
    for (let y = 0; y < Hh; y++) {
      const y1 = Math.max(0, y - r), y2 = Math.min(Hh, y + r + 1);
      for (let x = 0; x < W; x++) {
        const x1 = Math.max(0, x - r), x2 = Math.min(W, x + r + 1);
        const sum = integ[y2 * (W + 1) + x2] - integ[y1 * (W + 1) + x2] - integ[y2 * (W + 1) + x1] + integ[y1 * (W + 1) + x1];
        const mean = sum / ((x2 - x1) * (y2 - y1));
        const v = gray[y * W + x] < mean * 0.86 ? 0 : 255;
        const o = (y * W + x) * 4;
        d[o] = d[o + 1] = d[o + 2] = v;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export const toBlob = (c: HTMLCanvasElement, type = 'image/jpeg', q = 0.85) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Encode failed'))), type, q));

export function defaultCorners(w: number, h: number): Pt[] {
  const m = 0.06;
  return [{ x: w * m, y: h * m }, { x: w * (1 - m), y: h * m }, { x: w * (1 - m), y: h * (1 - m) }, { x: w * m, y: h * (1 - m) }];
}

export function scaledCopy(src: HTMLCanvasElement, maxSide: number) {
  const s = Math.min(1, maxSide / Math.max(src.width, src.height));
  const c = document.createElement('canvas');
  c.width = Math.round(src.width * s); c.height = Math.round(src.height * s);
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
