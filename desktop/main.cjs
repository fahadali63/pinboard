// Pinboard for Windows, Mac and Linux. The app itself is the same bundle as the web app, served from
// disk on app://pinboard, so it opens offline and has its own storage.
const { app, BrowserWindow, Menu, Notification, Tray, ipcMain, nativeImage, nativeTheme, net, protocol, session, shell } = require('electron');
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..', 'dist-native');
const SITE = process.env.PINBOARD_SITE || require('../package.json').homepage;
const CSP = `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self' blob: ${SITE}; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'`;
const HIDDEN = process.argv.includes('--hidden');
let win = null, tray = null, quitting = false, pageReady = false;
const pending = [];

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }]);
if (process.platform === 'win32') app.setAppUserModelId('app.netlify.pinboardai');
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', show);
  app.on('activate', show);
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => { if (!tray && process.platform !== 'darwin') app.quit(); });
  app.whenReady().then(start);
}

const stateFile = () => path.join(app.getPath('userData'), 'window.json');
function readState() { try { return JSON.parse(readFileSync(stateFile(), 'utf8')); } catch { return {}; } }
function writeState(patch) { try { mkdirSync(app.getPath('userData'), { recursive: true }); writeFileSync(stateFile(), JSON.stringify({ ...readState(), ...patch })); } catch { /* not important */ } }

function start() {
  protocol.handle('app', async (req) => {
    const url = new URL(req.url);
    const file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
    if (url.host !== 'pinboard' || (file !== ROOT && !file.startsWith(ROOT + path.sep))) return new Response('Not found', { status: 404 });
    const target = url.pathname === '/' ? path.join(ROOT, 'index.html') : file;
    if (!existsSync(target)) return new Response('Not found', { status: 404 });
    const r = await net.fetch(pathToFileURL(target).href);
    const headers = new Headers(r.headers);
    headers.set('content-security-policy', CSP);
    headers.set('x-content-type-options', 'nosniff');
    return new Response(r.body, { status: r.status, headers });
  });
  // The microphone and camera, for this app's own pages only.
  const mine = (u) => { try { return new URL(u).origin === 'app://pinboard' || u.startsWith('app://pinboard'); } catch { return false; } };
  const allowed = new Set(['media', 'clipboard-sanitized-write', 'fullscreen']);
  session.defaultSession.setPermissionRequestHandler((wc, p, cb) => cb(allowed.has(p) && mine(wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc, p, origin) => allowed.has(p) && mine(origin || wc?.getURL() || ''));

  ipcMain.on('notify', (_e, n) => notify(n));
  ipcMain.on('ready', () => { pageReady = true; for (const a of pending.splice(0)) win.webContents.send('action', a); });
  ipcMain.on('theme', (_e, t) => { if (['system', 'light', 'dark'].includes(t)) { nativeTheme.themeSource = t; writeState({ theme: t }); } });
  ipcMain.handle('login', (_e, on) => login(on));

  nativeTheme.themeSource = readState().theme || 'system';
  Menu.setApplicationMenu(menu());
  makeTray();
  open(!HIDDEN);
}

function open(visible = true) {
  const s = readState();
  win = new BrowserWindow({
    width: s.width || 1280, height: s.height || 860, x: s.x, y: s.y, minWidth: 380, minHeight: 560, show: false, title: 'Pinboard',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0c0e0b' : '#f4f5f0', autoHideMenuBar: true,
    icon: process.platform === 'linux' ? path.join(__dirname, '..', 'dist-native', 'icons', 'app-icon-512.png') : undefined,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true, backgroundThrottling: false },
  });
  if (s.maximized) win.maximize();
  if (!visible) win.hide(); else win.once('ready-to-show', () => win.show());
  pageReady = false;
  void win.loadURL('app://pinboard/');
  win.on('close', (e) => {
    if (!win.isMinimized() && !win.isMaximized()) writeState(win.getBounds());
    writeState({ maximized: win.isMaximized() });
    // Stay in the tray, so reminders still arrive.
    if (!quitting && (tray || process.platform === 'darwin')) {
      e.preventDefault(); win.hide();
      if (tray && process.platform !== 'darwin' && !readState().told) { writeState({ told: true }); notify({ title: 'Pinboard is still running', body: 'It stays here so your reminders arrive. Quit it from the tray icon.' }); }
    }
  });
  win.on('closed', () => { win = null; });
  const outside = (url) => { if (/^(https?|mailto|webcals?):/.test(url)) void shell.openExternal(url); };
  win.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://pinboard/')) { e.preventDefault(); outside(url); } });
  win.webContents.on('context-menu', (_e, p) => {
    const items = [...(p.misspelledWord ? p.dictionarySuggestions.slice(0, 4).map((w) => ({ label: w, click: () => win.webContents.replaceMisspelling(w) })) : []), ...(p.isEditable ? [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }] : p.selectionText ? [{ role: 'copy' }] : [])];
    if (items.length) Menu.buildFromTemplate(items).popup();
  });
}
function show() { if (!app.isReady()) return; if (!win) open(); if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
function send(a, front) { if (front) show(); if (win && pageReady) win.webContents.send('action', a); else pending.push(a); }

const live = new Set();
function notify(n) {
  if (!Notification.isSupported()) return;
  const snooze = n.snooze >= 60 ? `Snooze ${n.snooze / 60} ${n.snooze === 60 ? 'hour' : 'hours'}` : `Snooze ${n.snooze} min`;
  const does = ['complete', 'snooze'];
  const x = new Notification({ title: String(n.title), body: String(n.body || ''), icon: path.join(ROOT, 'icons', 'app-icon-192.png'), actions: n.reminderId ? [{ type: 'button', text: 'Done' }, { type: 'button', text: snooze }] : [] });
  live.add(x);
  // Newer Electron passes the index on the event, older on the second argument.
  x.on('action', (e, i) => { const k = typeof i === 'number' ? i : e.actionIndex; send({ action: does[k] || 'open', reminderId: n.reminderId, url: n.url }, false); });
  x.on('click', () => send({ action: 'open', reminderId: n.reminderId, url: n.url }, true));
  x.on('close', () => live.delete(x));
  x.show();
}

function login(on) {
  if (process.platform === 'linux') {
    const file = path.join(app.getPath('appData'), 'autostart', 'pinboard.desktop');
    if (on !== undefined) {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, `[Desktop Entry]\nType=Application\nName=Pinboard\nExec="${process.env.APPIMAGE || process.execPath}" --hidden\nX-GNOME-Autostart-enabled=${!!on}\nHidden=${!on}\n`);
    }
    return existsSync(file) && !/Hidden=true/.test(readFileSync(file, 'utf8'));
  }
  if (on !== undefined) app.setLoginItemSettings({ openAtLogin: !!on, args: ['--hidden'] });
  return app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin;
}

const goTo = (url) => () => send({ action: 'open', url }, true);
function makeTray() {
  try {
    const mac = process.platform === 'darwin';
    const img = nativeImage.createFromPath(path.join(__dirname, '..', 'build', mac ? 'tray.png' : 'tray-color.png')).resize({ width: mac ? 18 : 24 });
    if (mac) img.setTemplateImage(true);
    tray = new Tray(img);
    tray.setToolTip('Pinboard');
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Pinboard', click: show }, { label: 'New note', click: goTo('new/note') }, { label: 'New reminder', click: goTo('new/reminder') }, { type: 'separator' }, { label: 'Quit', click: () => app.quit() }]));
    if (!mac) tray.on('click', show);
  } catch { tray = null; }
}
function menu() {
  const mac = process.platform === 'darwin';
  return Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [{ label: 'New Note', accelerator: 'CmdOrCtrl+N', click: goTo('new/note') }, { label: 'New Reminder', accelerator: 'CmdOrCtrl+Shift+N', click: goTo('new/reminder') }, { type: 'separator' }, { label: 'Settings', accelerator: 'CmdOrCtrl+,', click: goTo('settings') }, { type: 'separator' }, mac ? { role: 'close' } : { role: 'quit' }] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ label: 'Board', accelerator: 'CmdOrCtrl+1', click: goTo('board') }, { label: 'Reminders', accelerator: 'CmdOrCtrl+2', click: goTo('reminders') }, { label: 'Dates', accelerator: 'CmdOrCtrl+3', click: goTo('dates') }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
  ]);
}
