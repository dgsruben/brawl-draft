// Ventana de escritorio: arranca el servidor interno en un puerto libre y lo muestra en su propia ventana.
const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');
const net = require('node:net');

if (!app.requestSingleInstanceLock()) app.quit();

const freePort = () => new Promise(res => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
});

let win = null;
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(async () => {
  const port = +process.env.BRAWLDRAFT_PORT || await freePort();
  process.env.PORT = String(port);
  process.env.BRAWLDRAFT_DIST = path.join(__dirname, '..', 'dist');
  require('../build/server.cjs');

  win = new BrowserWindow({ icon: path.join(__dirname, '..', 'build-res', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    width: 1300, height: 880, minWidth: 420, minHeight: 600,
    title: 'OutDrafted', backgroundColor: '#1450d8', autoHideMenuBar: true, show: false,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  win.setMenu(null);
  win.once('ready-to-show', () => win.show());
  // Los enlaces externos (p. ej. developer.brawlstars.com) se abren en el navegador
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(`http://127.0.0.1:${port}`)) { e.preventDefault(); shell.openExternal(url); } });

  for (let i = 0; i < 60; i++) {
    try { await fetch(`http://127.0.0.1:${port}/api/status`); break; } catch { await new Promise(r => setTimeout(r, 100)); }
  }
  win.loadURL(`http://127.0.0.1:${port}`);
});

app.on('window-all-closed', () => app.quit());
