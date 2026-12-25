import { app, BrowserWindow, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { UpdateEvent } from '../shared/types';

export const GITHUB_OWNER = 'crazyzhang277';
export const GITHUB_REPO = 'trimcut-studio';
export const RELEASES_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;

function parseSemver(v: string): [number, number, number] {
  const clean = v.trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((n) => Number.parseInt(n, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

export class AppUpdater {
  private getWindow: () => BrowserWindow | null;
  private isPortable: boolean;
  private initialized = false;
  private latestReleaseUrl = RELEASES_URL;
  private silentCheck = false;

  constructor(getWindow: () => BrowserWindow | null) {
    this.getWindow = getWindow;
    this.isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
  }

  private emit(ev: UpdateEvent): void {
    const win = this.getWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('update:status', ev);
    }
  }

  init(): void {
    if (this.initialized) return;
    this.initialized = true;

    if (!app.isPackaged || this.isPortable) {
      return;
    }

    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
      if (!this.silentCheck) {
        this.emit({ status: 'checking', message: '正在检查更新...' });
      }
    });

    autoUpdater.on('update-available', (info) => {
      this.emit({
        status: 'available',
        version: info.version,
        releaseUrl: RELEASES_URL,
        isPortable: false,
        message: `发现新版本 v${info.version}`
      });
    });

    autoUpdater.on('update-not-available', () => {
      if (!this.silentCheck) {
        this.emit({
          status: 'not-available',
          version: app.getVersion(),
          message: `已是最新版本 v${app.getVersion()}`
        });
      }
    });

    autoUpdater.on('download-progress', (p) => {
      this.emit({
        status: 'downloading',
        percent: Math.round(p.percent),
        message: `正在下载更新 ${Math.round(p.percent)}%`
      });
    });

    autoUpdater.on('update-downloaded', (info) => {
      this.emit({
        status: 'downloaded',
        version: info.version,
        message: `v${info.version} 已下载就绪，重启即可安装`
      });
    });

    autoUpdater.on('error', (err) => {
      if (!this.silentCheck) {
        this.emit({
          status: 'error',
          message: `检查更新失败：${err?.message || '网络连接异常'}`
        });
      }
    });
  }

  async check(silent = false): Promise<void> {
    this.silentCheck = silent;

    if (app.isPackaged && !this.isPortable) {
      try {
        await autoUpdater.checkForUpdates();
      } catch (err) {
        if (!silent) {
          this.emit({
            status: 'error',
            message: `检查更新失败：${err instanceof Error ? err.message : String(err)}`
          });
        }
      }
      return;
    }

    // Portable or dev mode: query GitHub Releases API directly
    if (!silent) {
      this.emit({ status: 'checking', message: '正在检查更新...' });
    }
    try {
      const res = await fetch(`https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `TrimCut/${app.getVersion()}`
        }
      });
      if (res.status === 404) {
        if (!silent) {
          this.emit({
            status: 'not-available',
            version: app.getVersion(),
            message: `已是最新版本 v${app.getVersion()}`
          });
        }
        return;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as { tag_name?: string; html_url?: string };
      const latest = (data.tag_name || '').replace(/^v/i, '');
      this.latestReleaseUrl = data.html_url || RELEASES_URL;

      if (latest && compareSemver(latest, app.getVersion()) > 0) {
        this.emit({
          status: 'available',
          version: latest,
          releaseUrl: this.latestReleaseUrl,
          isPortable: true,
          message: `发现新版本 v${latest}`
        });
      } else if (!silent) {
        this.emit({
          status: 'not-available',
          version: app.getVersion(),
          message: `已是最新版本 v${app.getVersion()}`
        });
      }
    } catch (err) {
      if (!silent) {
        this.emit({
          status: 'error',
          message: `检查更新失败：${err instanceof Error ? err.message : String(err)}`
        });
      }
    }
  }

  async download(): Promise<void> {
    if (app.isPackaged && !this.isPortable) {
      this.silentCheck = false;
      this.emit({ status: 'downloading', percent: 0, message: '开始下载更新...' });
      await autoUpdater.downloadUpdate();
    } else {
      await shell.openExternal(this.latestReleaseUrl);
    }
  }

  installNow(): void {
    if (app.isPackaged && !this.isPortable) {
      autoUpdater.quitAndInstall(false, true);
    } else {
      void shell.openExternal(this.latestReleaseUrl);
    }
  }
}
