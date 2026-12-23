import { readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { defineConfig, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

/** Runs netlify/functions on this machine, so `npm run dev` is the whole product. */
function localApi(): Plugin {
  type Fn = { test: (path: string) => boolean; run: (r: Request, c: unknown) => Promise<Response> };
  let fns: Promise<Fn[]> | null = null;
  const load = async () => {
    try { process.loadEnvFile('.env'); } catch { /* no .env: the app runs on the device only */ }
    process.env.SITE_URL ||= 'http://localhost:5173';
    process.env.FILE_STORE ||= 'mongo';
    const out: Fn[] = [];
    for (const f of readdirSync('netlify/functions')) {
      const m = await import(pathToFileURL(`netlify/functions/${f}`).href);
      for (const p of [m.config?.path ?? []].flat() as string[]) {
        const re = new RegExp(`^${p.replace(/:\w+/g, '[^/]+')}$`);
        out.push({ test: (x) => re.test(x), run: m.default });
      }
    }
    return out;
  };
  const serve: Connect.NextHandleFunction = (req: IncomingMessage, res: ServerResponse, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost:5173');
    if (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/cal/')) return next();
    void (async () => {
      try {
        const fn = (await (fns ??= load())).find((f) => f.test(url.pathname));
        if (!fn) { res.statusCode = 404; res.end('{"error":"Not found"}'); return; }
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const body = chunks.length ? Buffer.concat(chunks) : undefined;
        const r = await fn.run(new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers as Record<string, string>, body }), { params: {}, ip: '127.0.0.1' });
        res.statusCode = r.status;
        r.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(Buffer.from(await r.arrayBuffer()));
      } catch (e) { console.error(e); res.statusCode = 500; res.end('{"error":"Server error"}'); }
    })();
  };
  return { name: 'pinboard-api', configureServer: (s) => { s.middlewares.use(serve); }, configurePreviewServer: (s) => { s.middlewares.use(serve); } };
}

/** `vite build --mode native` makes the bundle inside the Android and desktop apps: only the app, at the root. */
function nativeShell(): Plugin {
  return { name: 'pinboard-native', closeBundle() { renameSync('dist-native/app/index.html', 'dist-native/index.html'); rmSync('dist-native/app', { recursive: true }); for (const f of ['sw.js', 'robots.txt', 'site']) rmSync(`dist-native/${f}`, { recursive: true, force: true }); } };
}

export default defineConfig(({ mode }) => {
  const native = mode === 'native';
  return {
    plugins: [react(), localApi(), ...(native ? [nativeShell()] : [])],
    define: { __APP_VERSION__: JSON.stringify(version), ...(native ? { 'import.meta.env.VITE_API_BASE': JSON.stringify(process.env.VITE_API_BASE || 'https://pinboardai.netlify.app') } : {}) },
    build: { target: 'es2022', sourcemap: false, outDir: native ? 'dist-native' : 'dist', chunkSizeWarningLimit: 900, rollupOptions: { input: native ? ['app/index.html'] : ['index.html', 'app/index.html'] } },
  };
});
