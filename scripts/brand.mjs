// Draws every icon from the one mark: node scripts/brand.mjs (needs Playwright's Chromium).
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const CARD = 'M32.29 12C32.1 12.97 32 13.97 32 15C32 24.39 39.61 32 49 32C50.03 32 51.03 31.9 52 31.71V44C52 51.73 45.73 58 38 58H20C12.27 58 6 51.73 6 44V26C6 18.27 12.27 12 20 12H32.29Z';
/** A card with a bite out of its corner, and the pin that sits in it. On a 64 square. */
const mark = (card, pin) => `<path d="${CARD}" fill="${card}"/><circle cx="49" cy="15" r="12" fill="${pin}"/>`;
const PIN = '#FF4A1C', INK = '#111113';
const SKIN = { ink: [INK, '#FFFFFF', PIN], paper: ['#FFFFFF', INK, PIN], volt: [PIN, INK, '#FFFFFF'] };
/** The mark on a 1024 square, optically centred; `k` is the size of its 64 square, `r` the corner radius. */
const icon = ([bg, ...c], k = 758, r = 0) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${bg ? `<rect width="1024" height="1024" rx="${r}" fill="${bg}"/>` : ''}<g transform="translate(${512 - 33.5 * (k / 64)} ${512 - 30.5 * (k / 64)}) scale(${k / 64})">${mark(...c)}</g></svg>`;
mkdirSync('public/icons', { recursive: true }); mkdirSync('public/brand', { recursive: true }); mkdirSync('build', { recursive: true });
for (const k of Object.keys(SKIN)) writeFileSync(`public/icons/tab-${k}.svg`, icon(SKIN[k], 790, 256));
const bare = (...c) => `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="2 0 62 62">${mark(...c)}</svg>`;
writeFileSync('public/brand/pinboard-mark.svg', bare(INK, PIN));
writeFileSync('public/brand/pinboard-mark-dark.svg', bare('#FFFFFF', PIN));
const b = await chromium.launch();
const png = async (svg, size, path) => { const p = await b.newPage({ viewport: { width: size, height: size } }); await p.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`); await p.screenshot({ path, omitBackground: true }); await p.close(); };
const round = icon(SKIN.ink, 758, 256), square = icon(SKIN.ink, 758);
await png(round, 192, 'public/icons/app-icon-192.png');
await png(round, 512, 'public/icons/app-icon-512.png');
await png(icon(SKIN.ink, 600), 512, 'public/icons/maskable-512.png');
await png(square, 180, 'public/icons/apple-touch-icon.png');
await png(round, 32, 'public/icons/favicon-32.png');
// One colour, for Android's status bar. The bite keeps the two shapes apart.
const badge = (k = 1080) => icon(['', '#fff', '#fff'], k);
await png(badge(), 96, 'public/icons/badge.png');
await png(icon(SKIN.ink, 700, 220).replace('viewBox="0 0 1024 1024"', 'viewBox="-100 -100 1224 1224"'), 1024, 'build/icon.png');
await png(badge(), 32, 'build/tray.png');
await png(round, 64, 'build/tray-color.png');
const A = 'android/app/src/main/res';
for (const [d, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
  if (process.argv.includes('--android')) {
    mkdirSync(`${A}/drawable-${d}`, { recursive: true }); mkdirSync(`${A}/mipmap-${d}`, { recursive: true });
    await png(badge(), 24 * k, `${A}/drawable-${d}/ic_stat_pin.png`);
    await png(round, 48 * k, `${A}/mipmap-${d}/ic_launcher.png`);
    await png(icon(SKIN.ink, 700, 512), 48 * k, `${A}/mipmap-${d}/ic_launcher_round.png`);
    await png(icon(['', ...SKIN.ink.slice(1)], 540), 108 * k, `${A}/mipmap-${d}/ic_launcher_foreground.png`);
    await png(badge(540), 108 * k, `${A}/mipmap-${d}/ic_launcher_monochrome.png`);
  }
}
await b.close();
