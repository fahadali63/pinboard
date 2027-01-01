// Turns dist and the server into .vercel/output, which Vercel publishes as it is.
// One function answers everything under /api, /cal and /mcp. It runs in Mumbai, next to the database.
// https://vercel.com/docs/build-output-api
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'vite';

const out = '.vercel/output';
const fn = `${out}/functions/api.func`;
rmSync(out, { recursive: true, force: true });
mkdirSync(fn, { recursive: true });
cpSync('dist', `${out}/static`, { recursive: true });

await build({
  configFile: false, publicDir: false, logLevel: 'warn',
  ssr: { noExternal: true, target: 'node' },
  build: { ssr: 'server/index.ts', outDir: fn, emptyOutDir: true, target: 'node24', rollupOptions: { output: { entryFileNames: 'index.mjs' } } },
});
const write = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2));
write(`${fn}/package.json`, { type: 'module' });
write(`${fn}/.vc-config.json`, { runtime: 'nodejs24.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 60, regions: [process.env.FUNCTION_REGION || 'bom1'] });

// Google's sign-in button is the only outside script. Gemini, MongoDB and mail are only ever reached from the server.
const csp = "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self' blob: https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests";
write(`${out}/config.json`, {
  version: 3,
  routes: [
    { src: '^/.*$', continue: true, headers: {
      'content-security-policy': csp,
      'strict-transport-security': 'max-age=63072000; includeSubDomains; preload',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), interest-cohort=()',
      'cross-origin-opener-policy': 'same-origin-allow-popups',
    } },
    // The website may be found by search engines. The app is private.
    { src: '^/app(/.*)?$', continue: true, headers: { 'x-robots-tag': 'noindex, nofollow' } },
    // The service worker must never be cached, or updates and alerts go stale.
    { src: '^/sw\\.js$', continue: true, headers: { 'cache-control': 'no-cache' } },
    { src: '^/(api|cal)/.*$', dest: '/api' },
    // The connector for Claude, and where it finds out how to ask for access.
    { src: '^/(mcp/?|\\.well-known/oauth-.*)$', dest: '/api' },
    { src: '^/$', dest: '/index.html' },
    { src: '^/app/?$', dest: '/app/index.html' },
    { handle: 'filesystem' },
    { src: '^/assets/.*$', status: 404 },
    { src: '^/app/.*$', dest: '/app/index.html' },
    // Links from before version 3.
    { src: '^/.*$', status: 302, headers: { location: '/' } },
    { handle: 'hit' },
    { src: '^/assets/.*$', continue: true, headers: { 'cache-control': 'public, max-age=31536000, immutable' } },
  ],
  // Vercel's free plan runs a job once a day. It catches anything the 5-minute call missed and empties old trash.
  crons: [{ path: '/api/dispatch', schedule: '0 3 * * *' }],
});
