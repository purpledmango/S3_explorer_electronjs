// electron/main.js
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const isDev = process.env.NODE_ENV === 'development' || process.env.ELECTRON_DEV_MODE;

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#0b0d12',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
    icon: path.join(__dirname, '../assets/icon.png'),
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../build/index.html'));
  }
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// ── IPC: Save file to disk ─────────────────────────────────────────────────────
ipcMain.handle('save-file', async (event, { filename, buffer }) => {
  const { filePath, canceled } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: path.join(os.homedir(), 'Downloads', filename),
    buttonLabel: 'Save',
  });
  if (canceled || !filePath) return { success: false };
  fs.writeFileSync(filePath, Buffer.from(buffer));
  shell.showItemInFolder(filePath);
  return { success: true, filePath };
});

// ── IPC: Open file picker ──────────────────────────────────────────────────────
ipcMain.handle('open-file', async () => {
  const { filePaths, canceled } = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    buttonLabel: 'Upload',
  });
  if (canceled || !filePaths[0]) return null;
  const fpath = filePaths[0];
  const buffer = fs.readFileSync(fpath);
  const name = path.basename(fpath);
  const ext = path.extname(fpath).slice(1).toLowerCase();
  const mimeTypes = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
    pdf: 'application/pdf', txt: 'text/plain', json: 'application/json',
    zip: 'application/zip', mp4: 'video/mp4', mp3: 'audio/mpeg',
  };
  return { name, buffer: Array.from(buffer), type: mimeTypes[ext] || 'application/octet-stream' };
});

// ── IPC: Store credentials ─────────────────────────────────────────────────────
const configPath = path.join(app.getPath('userData'), 's3config.json');

ipcMain.handle('load-config', () => {
  try { return JSON.parse(fs.readFileSync(configPath, 'utf-8')); }
  catch { return null; }
});

ipcMain.handle('save-config', (event, config) => {
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  return true;
});

ipcMain.handle('clear-config', () => {
  try { fs.unlinkSync(configPath); } catch {}
  return true;
});
