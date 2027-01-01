import { readFileSync, renameSync, rmSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { defineConfig, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const { version, homepage } = JSON.parse(readFileSync('package.json', 'utf8'));

/** Runs the server on this machine, so `npm run dev` is the whole product. */
function localApi(): Plugin {
  type Serve = (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  let server: Promise<Serve> | null = null;
  const load = async (): Promise<Serve> => {
    try { process.loadEnvFile('.env'); } catch { /* no .env: the app runs on the device only */ }
    process.env.SITE_URL ||= 'http://localhost:5173';
    return (await import(pathToFileURL('server/index.ts').href)).default;
  };
  const serve: Connect.NextHandleFunction = (req, res, next) => {
    if (!/^\/(api\/|cal\/|mcp\/?(\?|$)|\.well-known\/oauth-)/.test(req.url ?? '')) return next();
    void (server ??= load()).then((s) => s(req, res)).catch(next);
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
    define: { __APP_VERSION__: JSON.stringify(version), ...(native ? { 'import.meta.env.VITE_API_BASE': JSON.stringify(process.env.VITE_API_BASE || homepage) } : {}) },
    build: { target: 'es2022', sourcemap: false, outDir: native ? 'dist-native' : 'dist', chunkSizeWarningLimit: 900, rollupOptions: { input: native ? ['app/index.html'] : ['index.html', 'app/index.html'] } },
  };
});
