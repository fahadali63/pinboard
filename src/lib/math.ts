// Math Notes: "12 * 4 =" shows 48; "rent = 1,200" defines a variable used by later lines.
type Tok = { t: 'num' | 'id' | 'op' | 'lp' | 'rp' | 'comma'; v: string };

const FUNCS: Record<string, (...a: number[]) => number> = {
  sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
  floor: Math.floor, ceil: Math.ceil, sin: (x) => Math.sin((x * Math.PI) / 180), cos: (x) => Math.cos((x * Math.PI) / 180),
  tan: (x) => Math.tan((x * Math.PI) / 180), log: Math.log10, ln: Math.log, exp: Math.exp,
  min: Math.min, max: Math.max, avg: (...a) => a.reduce((s, x) => s + x, 0) / a.length, sum: (...a) => a.reduce((s, x) => s + x, 0),
};
const CONSTS: Record<string, number> = { pi: Math.PI, π: Math.PI, e: Math.E };

function lex(src: string): Tok[] | null {
  const s = src.replace(/×/g, '*').replace(/(?<=[\d)]\s*)x(?=\s*[\d(.])/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/[$€£₹¥]/g, '');
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const num = /^(\d{1,3}(,\d{3})+(\.\d+)?|\d*\.?\d+(e[+-]?\d+)?)/i.exec(s.slice(i));
    if (num && /[\d.]/.test(c)) { out.push({ t: 'num', v: num[0].replace(/,/g, '') }); i += num[0].length; continue; }
    const id = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(s.slice(i));
    if (id) { out.push({ t: 'id', v: id[0].toLowerCase() }); i += id[0].length; continue; }
    if ('+-*/^%'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    if (c === '(') { out.push({ t: 'lp', v: c }); i++; continue; }
    if (c === ')') { out.push({ t: 'rp', v: c }); i++; continue; }
    if (c === ',') { out.push({ t: 'comma', v: c }); i++; continue; }
    return null;
  }
  return out;
}

/** Pratt parser. Returns null for anything that isn't a clean expression. */
export function evaluate(src: string, vars: Record<string, number> = {}): number | null {
  const lexed = lex(src);
  if (!lexed?.length) return null;
  const toks: Tok[] = lexed;
  let p = 0;
  const peek = () => toks[p];
  const bp = (op: string) => (op === '+' || op === '-' ? 10 : op === '*' || op === '/' ? 20 : op === '^' ? 30 : 0);

  function prefix(): number {
    const tk = toks[p++];
    if (!tk) throw 0;
    if (tk.t === 'num') return parseFloat(tk.v);
    if (tk.t === 'op' && tk.v === '-') return -expr(25);
    if (tk.t === 'op' && tk.v === '+') return expr(25);
    if (tk.t === 'lp') { const v = expr(0); if (toks[p++]?.t !== 'rp') throw 0; return v; }
    if (tk.t === 'id') {
      if (FUNCS[tk.v] && peek()?.t === 'lp') {
        p++;
        const args: number[] = [];
        if (peek()?.t !== 'rp') { args.push(expr(0)); while (peek()?.t === 'comma') { p++; args.push(expr(0)); } }
        if (toks[p++]?.t !== 'rp') throw 0;
        return FUNCS[tk.v](...args);
      }
      if (tk.v in vars) return vars[tk.v];
      if (tk.v in CONSTS) return CONSTS[tk.v];
    }
    throw 0;
  }

  function expr(minBp: number): number {
    let left = prefix();
    for (;;) {
      const tk = peek();
      if (!tk) break;
      if (tk.t === 'op' && tk.v === '%') {
        p++;
        // "20% of 150"
        if (peek()?.t === 'id' && peek()!.v === 'of') { p++; left = (left / 100) * expr(20); }
        else left = left / 100;
        continue;
      }
      // implicit multiplication: 2(3) or 2pi
      if ((tk.t === 'lp' || tk.t === 'id') && 20 > minBp && tk.v !== 'of') { left *= expr(20); continue; }
      if (tk.t !== 'op') break;
      const b = bp(tk.v);
      if (b <= minBp) break;
      p++;
      const right = expr(tk.v === '^' ? b - 1 : b);
      left = tk.v === '+' ? left + right : tk.v === '-' ? left - right : tk.v === '*' ? left * right : tk.v === '/' ? left / right : left ** right;
    }
    return left;
  }

  try {
    const v = expr(0);
    if (p !== toks.length || !Number.isFinite(v)) return null;
    // A bare number or variable isn't a calculation worth answering.
    if (toks.length === 1) return null;
    return v;
  } catch {
    return null;
  }
}

export function formatNumber(n: number, currency = '') {
  const abs = Math.abs(n);
  const digits = abs !== 0 && abs < 0.001 ? 6 : abs < 1 ? 4 : 2;
  const s = n.toLocaleString(undefined, { maximumFractionDigits: digits });
  return currency ? (n < 0 ? `-${currency}${s.slice(1)}` : `${currency}${s}`) : s;
}

export type MathLine = { kind: 'result'; value: string } | { kind: 'assign'; name: string } | null;

/** Evaluates lines top to bottom so variables flow down the note. */
export function evaluateLines(lines: string[]): MathLine[] {
  const vars: Record<string, number> = {};
  return lines.map((line) => {
    const cur = /[$€£₹¥]/.exec(line)?.[0] ?? '';
    const assign = /^\s*([\p{L}_][\p{L}\p{N}_ ]{0,30}?)\s*=\s*([^=]+?)\s*(=\s*)?$/u.exec(line);
    if (assign && !/^\d/.test(assign[1])) {
      const name = assign[1].trim().toLowerCase().replace(/\s+/g, '_');
      const v = evaluate(assign[2], vars) ?? (/^[\d.,]+$/.test(assign[2].replace(/[$€£₹¥\s]/g, '')) ? parseFloat(assign[2].replace(/[^\d.-]/g, '')) : null);
      if (v !== null && Number.isFinite(v)) {
        vars[name] = v;
        return assign[3] !== undefined ? { kind: 'result', value: formatNumber(v, cur) } : { kind: 'assign', name };
      }
      return null;
    }
    const q = /^(.*?)=\s*$/.exec(line);
    if (q && q[1].trim()) {
      // allow named variables with spaces, e.g. "rent + food ="
      const expr = q[1].replace(/([\p{L}_][\p{L}\p{N}_]*(?: [\p{L}_][\p{L}\p{N}_]*)+)/gu, (m) => {
        const k = m.trim().toLowerCase().replace(/\s+/g, '_');
        return k in vars ? k : m;
      });
      const v = evaluate(expr, vars);
      if (v !== null) return { kind: 'result', value: formatNumber(v, cur) };
    }
    return null;
  });
}
