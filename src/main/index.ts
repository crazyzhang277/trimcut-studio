import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { DetectionOptions, ExportRequestItem } from '../shared/types';
import { scanVideoFile } from './detector';
import { BatchExporter, DEFAULT_OUTPUT_SUBDIR } from './exporter';
import { detectBestEncoder, getBinaryPaths, grabFrameDataUrl } from './ffmpeg';
import { AppUpdater } from './updater';

const VIDEO_EXTS = new Set(['.mp4', '.mov', '.mkv', '.avi', '.webm', '.m4v', '.flv', '.ts']);

let mainWindow: BrowserWindow | null = null;
const exporter = new BatchExporter();
const updater = new AppUpdater(() => mainWindow);

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, 'zh-CN', { numeric: true, sensitivity: 'base' });
}

function collectVideosInDir(dirPath: string, depth = 0): string[] {
  const results: string[] = [];
  if (depth > 5) return results;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return results;
  }
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (VIDEO_EXTS.has(ext) && !entry.name.endsWith('.trimcut.tmp.mp4')) {
        results.push(fullPath);
      }
    } else if (entry.isDirectory() && entry.name !== DEFAULT_OUTPUT_SUBDIR) {
      results.push(...collectVideosInDir(fullPath, depth + 1));
    }
  }
  return depth === 0
    ? results.sort((a, b) => naturalCompare(path.basename(a), path.basename(b)))
    : results;
}

function createWindow(): void {
  const iconPath = path.join(__dirname, '..', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 780,
    minHeight: 560,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#f5f4f1',
    show: false,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    updater.init();
    setTimeout(() => {
      void updater.check(true);
    }, 4000);
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  exporter.cancel();
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('window:action', (_ev, action: 'minimize' | 'maximize' | 'close') => {
  if (!mainWindow) return;
  if (action === 'minimize') mainWindow.minimize();
  else if (action === 'maximize') {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  } else if (action === 'close') mainWindow.close();
});

ipcMain.handle('window:setTheme', (_ev, theme: 'light' | 'dark') => {
  if (!mainWindow) return;
  mainWindow.setBackgroundColor(theme === 'dark' ? '#121418' : '#f5f4f1');
});

ipcMain.handle('app:info', async () => {
  const encoder = await detectBestEncoder();
  const { ffmpeg } = getBinaryPaths();
  return {
    version: app.getVersion(),
    encoder,
    ffmpegPath: ffmpeg
  };
});

ipcMain.handle('dialog:pickFiles', async () => {
  if (!mainWindow) return [];
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '选择视频文件',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: '视频文件', extensions: ['mp4', 'mov', 'mkv', 'avi', 'webm', 'm4v', 'flv', 'ts'] }
    ]
  });
  if (res.canceled) return [];
  return res.filePaths.sort((a, b) => naturalCompare(path.basename(a), path.basename(b)));
});

ipcMain.handle('dialog:pickFolder', async () => {
  if (!mainWindow) return null;
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '选择视频文件夹',
    properties: ['openDirectory']
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const folder = res.filePaths[0];
  const files = collectVideosInDir(folder);
  return { folder, files };
});

ipcMain.handle('dialog:pickOutputDir', async (_ev, defaultPath?: string) => {
  if (!mainWindow) return null;
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '选择导出目标文件夹',
    defaultPath: defaultPath || undefined,
    properties: ['openDirectory', 'createDirectory']
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  return res.filePaths[0];
});

ipcMain.handle('fs:expandDroppedPaths', async (_ev, rawPaths: string[]) => {
  const seen = new Set<string>();
  const files: string[] = [];
  let rootDir: string | null = null;

  for (const p of rawPaths) {
    if (!p || !fs.existsSync(p)) continue;
    const stat = fs.statSync(p);
    if (stat.isDirectory()) {
      if (path.basename(p) === DEFAULT_OUTPUT_SUBDIR) continue;
      if (!rootDir) rootDir = p;
      for (const f of collectVideosInDir(p)) {
        const key = path.resolve(f).toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          files.push(f);
        }
      }
    } else if (stat.isFile()) {
      const ext = path.extname(p).toLowerCase();
      if (VIDEO_EXTS.has(ext) && !p.endsWith('.trimcut.tmp.mp4')) {
        if (!rootDir) rootDir = path.dirname(p);
        const key = path.resolve(p).toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          files.push(p);
        }
      }
    }
  }

  files.sort((a, b) => naturalCompare(path.basename(a), path.basename(b)));
  return { rootDir, files };
});

ipcMain.handle('video:scan', async (_ev, filePath: string, options: DetectionOptions) => {
  return scanVideoFile(filePath, options);
});

ipcMain.handle('video:grabFrame', async (_ev, filePath: string, frameIndex: number, fps: number) => {
  return grabFrameDataUrl(filePath, frameIndex, fps);
});

ipcMain.handle(
  'video:exportBatch',
  async (_ev, items: ExportRequestItem[], customOutputDir: string | null) => {
    return exporter.exportAll(items, customOutputDir, (progressEv) => {
      mainWindow?.webContents.send('export:progress', progressEv);
    });
  }
);

ipcMain.handle('video:cancelExport', async () => {
  exporter.cancel();
});

ipcMain.handle('shell:openPath', async (_ev, targetPath: string) => {
  await shell.openPath(targetPath);
});

ipcMain.handle('shell:showInFolder', async (_ev, targetPath: string) => {
  shell.showItemInFolder(targetPath);
});

ipcMain.handle('shell:openExternal', async (_ev, url: string) => {
  if (/^https?:\/\//i.test(url)) {
    await shell.openExternal(url);
  }
});

ipcMain.handle('update:check', async () => {
  await updater.check(false);
});

ipcMain.handle('update:download', async () => {
  await updater.download();
});

ipcMain.handle('update:install', () => {
  updater.installNow();
});
