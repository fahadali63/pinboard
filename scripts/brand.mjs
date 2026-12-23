// Draws every icon from the one mark: node scripts/brand.mjs (needs Playwright's Chromium).
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const mark = (stem, head, hole) => `<rect width="16.66" height="49.97" rx="8.33" fill="${stem}"/><circle cx="25.74" cy="18.17" r="18.17" fill="${head}"/><circle cx="25.74" cy="18.17" r="5.3" fill="${hole}"/>`;
const SKIN = { ink: ['#141612', '#FAFAF7', '#CBEE5B', '#0C0E0B'], paper: ['#FFFFFF', '#141612', '#CBEE5B', '#0C0E0B'], volt: ['#CBEE5B', '#0C0E0B', '#0C0E0B', '#CBEE5B'] };
const W = 43.91, H = 49.97;
/** The mark centred on a 1024 square; `k` is its height, `r` the corner radius. */
const icon = ([bg, ...c], k = 560, r = 0) => { const s = k / H; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${bg ? `<rect width="1024" height="1024" rx="${r}" fill="${bg}"/>` : ''}<g transform="translate(${512 - (W * s) / 2} ${512 - k / 2}) scale(${s})">${mark(...c)}</g></svg>`; };
mkdirSync('public/icons', { recursive: true }); mkdirSync('public/brand', { recursive: true }); mkdirSync('build', { recursive: true });
for (const k of Object.keys(SKIN)) writeFileSync(`public/icons/tab-${k}.svg`, icon(SKIN[k], 640, 240));
const bare = (...c) => `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="50" viewBox="0 0 44 50">${mark(...c)}</svg>`;
writeFileSync('public/brand/pinboard-mark.svg', bare('#141612', '#CBEE5B', '#0C0E0B'));
writeFileSync('public/brand/pinboard-mark-dark.svg', bare('#FAFAF7', '#CBEE5B', '#0C0E0B'));
writeFileSync('public/brand/pinboard-mark-volt.svg', bare('#0C0E0B', '#0C0E0B', '#CBEE5B'));
const b = await chromium.launch();
const png = async (svg, size, path) => { const p = await b.newPage({ viewport: { width: size, height: size } }); await p.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`); await p.screenshot({ path, omitBackground: true }); await p.close(); };
const round = icon(SKIN.ink, 560, 232), square = icon(SKIN.ink, 560), white = ['', '#fff', '#fff', '#000'];
await png(round, 192, 'public/icons/app-icon-192.png');
await png(round, 512, 'public/icons/app-icon-512.png');
await png(icon(SKIN.ink, 440), 512, 'public/icons/maskable-512.png');
await png(square, 180, 'public/icons/apple-touch-icon.png');
await png(round, 32, 'public/icons/favicon-32.png');
// One-colour with a real hole, for Android's status bar.
const badge = (h = 800) => { const s = h / H; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs><mask id="m"><rect width="44" height="50" fill="#fff"/><circle cx="25.74" cy="18.17" r="7" fill="#000"/></mask></defs><g transform="translate(${512 - (W * s) / 2} ${512 - h / 2}) scale(${s})"><g mask="url(#m)">${mark(...white.slice(1, 3), '#fff')}</g></g></svg>`; };
await png(badge(), 96, 'public/icons/badge.png');
await png(icon(SKIN.ink, 460, 200).replace('viewBox="0 0 1024 1024"', 'viewBox="-100 -100 1224 1224"'), 1024, 'build/icon.png');
await png(badge(), 32, 'build/tray.png');
await png(round, 64, 'build/tray-color.png');
const A = 'android/app/src/main/res';
for (const [d, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
  if (process.argv.includes('--android')) {
    mkdirSync(`${A}/drawable-${d}`, { recursive: true }); mkdirSync(`${A}/mipmap-${d}`, { recursive: true });
    await png(badge(), 24 * k, `${A}/drawable-${d}/ic_stat_pin.png`);
    await png(round, 48 * k, `${A}/mipmap-${d}/ic_launcher.png`);
    await png(icon(SKIN.ink, 540, 512), 48 * k, `${A}/mipmap-${d}/ic_launcher_round.png`);
    await png(icon(['', ...SKIN.ink.slice(1)], 440), 108 * k, `${A}/mipmap-${d}/ic_launcher_foreground.png`);
    await png(badge(440), 108 * k, `${A}/mipmap-${d}/ic_launcher_monochrome.png`);
  }
}
await b.close();
