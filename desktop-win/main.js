'use strict';

const { app, BrowserWindow, session } = require('electron');
const { spawn } = require('child_process');
const http = require('http');
const net = require('net');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let serverProc = null;

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function waitForHealth(port, timeoutMs) {
  const start = Date.now();
  return new Promise((resolve) => {
    const check = () => {
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) {
          resolve(true);
          return;
        }
        retry();
      });
      req.on('error', retry);
      req.setTimeout(800, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() - start >= timeoutMs) {
        resolve(false);
        return;
      }
      setTimeout(check, 200);
    };
    check();
  });
}

function resolvePaths() {
  if (app.isPackaged) {
    return {
      serverScript: path.join(process.resourcesPath, 'studio_server.py'),
      webDir: path.join(process.resourcesPath, 'web')
    };
  }
  const root = path.resolve(__dirname, '..');
  const distDir = path.join(root, 'dist');
  return {
    serverScript: path.join(root, 'studio_server.py'),
    webDir: fs.existsSync(path.join(distDir, 'index.html')) ? distDir : root
  };
}

function stopCompanionServer() {
  if (serverProc && !serverProc.killed) {
    try {
      serverProc.kill();
    } catch (_) {}
    serverProc = null;
  }
}

async function startCompanionServer(serverScript, webDir) {
  if (!fs.existsSync(serverScript)) return null;
  const port = await getFreePort();
  const pythonBin = process.platform === 'win32' ? 'python' : 'python3';

  return new Promise((resolve) => {
    try {
      const proc = spawn(pythonBin, [serverScript, '--host', '127.0.0.1', '--port', String(port), '--dir', webDir], {
        stdio: 'ignore',
        windowsHide: true
      });
      serverProc = proc;
      proc.on('error', () => {
        serverProc = null;
        resolve(null);
      });
      waitForHealth(port, 4500).then((ok) => {
        resolve(ok ? port : null);
      });
    } catch (_) {
      resolve(null);
    }
  });
}

async function createWindow() {
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => {
    return permission === 'media' || permission === 'audioCapture' || permission === 'microphone';
  });
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    if (permission === 'media' || permission === 'audioCapture' || permission === 'microphone') {
      callback(true);
    } else {
      callback(false);
    }
  });

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 900,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: '#0b0d11',
    title: 'Anish Studio — 48 kHz Workstation',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  const { serverScript, webDir } = resolvePaths();
  const port = await startCompanionServer(serverScript, webDir);
  if (port) {
    await mainWindow.loadURL(`http://127.0.0.1:${port}/index.html`);
  } else {
    await mainWindow.loadFile(path.join(webDir, 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  stopCompanionServer();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  stopCompanionServer();
});
