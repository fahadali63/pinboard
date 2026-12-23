// The only bridge between the page and the computer.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pinboardDesktop', {
  platform: process.platform,
  notify: (n) => ipcRenderer.send('notify', n),
  onAction: (cb) => { ipcRenderer.on('action', (_e, a) => cb(a)); ipcRenderer.send('ready'); },
  setTheme: (t) => ipcRenderer.send('theme', t),
  openAtLogin: (on) => ipcRenderer.invoke('login', on),
});
