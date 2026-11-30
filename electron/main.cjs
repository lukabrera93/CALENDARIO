'use strict';

const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let mainWindow = null;
let closeServer = null;

app.setAppUserModelId('com.luciocabrera.districal');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

async function bootApp() {
  const userDataDir = path.join(app.getPath('userData'), 'data');
  const distDir = path.join(__dirname, '..', 'dist');
  const serverEntry = path.join(__dirname, '..', 'dist-server', 'server.mjs');

  process.env.NODE_ENV = 'production';
  process.env.DISTRICAL_ELECTRON = '1';
  process.env.DISTRICAL_HOST = '127.0.0.1';
  process.env.PORT = '0';
  process.env.DISTRICAL_DATA_DIR = userDataDir;
  process.env.DISTRICAL_DIST_DIR = distDir;

  const serverModule = await import(pathToFileURL(serverEntry).href);
  const started = await serverModule.startServer();
  closeServer = started.close;

  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'DistriCal — Gestión de Distritos y Servicios',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow) {
      mainWindow.show();
    }
  });

  // Open WhatsApp / external links in the Windows default browser or WhatsApp Desktop
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.hostname !== '127.0.0.1') {
        void shell.openExternal(url);
      }
    } catch {
      // Ignore malformed URLs
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      const parsed = new URL(url);
      if (parsed.hostname !== '127.0.0.1') {
        event.preventDefault();
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          void shell.openExternal(url);
        }
      }
    } catch {
      event.preventDefault();
    }
  });

  await mainWindow.loadURL(`http://127.0.0.1:${started.port}`);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  bootApp().catch((err) => {
    console.error('Error al iniciar DistriCal Desktop:', err);
    app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void bootApp();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  if (typeof closeServer === 'function') {
    closeServer();
    closeServer = null;
  }
});
