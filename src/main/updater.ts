import { app, BrowserWindow, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

interface PortableReleaseAsset {
  version: string;
  name: string;
  downloadUrl: string;
  size: number;
  releaseUrl: string;
}

export class AppUpdater {
  private getWindow: () => BrowserWindow | null;
  private portableExePath: string | null;
  private initialized = false;
  private latestReleaseUrl = RELEASES_URL;
  private portableAsset: PortableReleaseAsset | null = null;
  private downloadedPortableTmp: string | null = null;
  private silentCheck = false;

  constructor(getWindow: () => BrowserWindow | null) {
    this.getWindow = getWindow;
    const portablePath = process.env.PORTABLE_EXECUTABLE_FILE || '';
    this.portableExePath = portablePath && fs.existsSync(portablePath) ? portablePath : null;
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

    // Clean any leftover temp update swap script from a previous portable update
    try {
      const leftoverBat = path.join(os.tmpdir(), 'trimcut-portable-swap.cmd');
      if (fs.existsSync(leftoverBat)) fs.unlinkSync(leftoverBat);
    } catch {
      // ignore
    }

    if (!app.isPackaged || this.portableExePath) {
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
        message: `发现新版本 v${info.version}（将自动覆盖旧版）`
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
        message: `v${info.version} 已下载就绪，重启将静默覆盖旧版`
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

    if (app.isPackaged && !this.portableExePath) {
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

      const data = (await res.json()) as {
        tag_name?: string;
        html_url?: string;
        assets?: Array<{ name?: string; browser_download_url?: string; size?: number }>;
      };
      const latest = (data.tag_name || '').replace(/^v/i, '');
      this.latestReleaseUrl = data.html_url || RELEASES_URL;

      const portableMatch = data.assets?.find(
        (a) => a.name && /portable.*\.exe$/i.test(a.name) && a.browser_download_url
      );

      if (latest && compareSemver(latest, app.getVersion()) > 0) {
        this.portableAsset = portableMatch
          ? {
              version: latest,
              name: portableMatch.name!,
              downloadUrl: portableMatch.browser_download_url!,
              size: portableMatch.size || 0,
              releaseUrl: this.latestReleaseUrl
            }
          : null;

        const canSelfReplace = Boolean(this.portableExePath && this.portableAsset);
        this.emit({
          status: 'available',
          version: latest,
          releaseUrl: this.latestReleaseUrl,
          isPortable: !canSelfReplace,
          message: canSelfReplace
            ? `发现新版本 v${latest}（下载后将自动替换并删除旧版）`
            : `发现新版本 v${latest}`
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
    if (app.isPackaged && !this.portableExePath) {
      this.silentCheck = false;
      this.emit({ status: 'downloading', percent: 0, message: '开始下载更新...' });
      await autoUpdater.downloadUpdate();
      return;
    }

    if (this.portableExePath && this.portableAsset) {
      await this.downloadPortableAsset(this.portableAsset);
      return;
    }

    await shell.openExternal(this.latestReleaseUrl);
  }

  private async downloadPortableAsset(asset: PortableReleaseAsset): Promise<void> {
    if (!this.portableExePath) return;
    const dir = path.dirname(this.portableExePath);
    const tmpPath = path.join(dir, `${asset.name}.update.tmp`);

    this.emit({ status: 'downloading', percent: 0, message: '开始下载新版便携程序...' });

    try {
      const res = await fetch(asset.downloadUrl, {
        headers: { 'User-Agent': `TrimCut/${app.getVersion()}` }
      });
      if (!res.ok || !res.body) {
        throw new Error(`下载失败 (HTTP ${res.status})`);
      }

      const totalBytes = Number(res.headers.get('content-length')) || asset.size || 0;
      const writer = fs.createWriteStream(tmpPath);
      const reader = res.body.getReader();
      let received = 0;
      let lastPct = -1;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          writer.write(Buffer.from(value));
          received += value.byteLength;
          if (totalBytes > 0) {
            const pct = Math.min(99, Math.round((received / totalBytes) * 100));
            if (pct !== lastPct) {
              lastPct = pct;
              this.emit({ status: 'downloading', percent: pct, message: `正在下载更新 ${pct}%` });
            }
          }
        }
      }

      await new Promise<void>((resolve, reject) => {
        writer.end(() => resolve());
        writer.on('error', reject);
      });

      const finalSize = fs.statSync(tmpPath).size;
      if (asset.size > 0 && finalSize !== asset.size) {
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // ignore
        }
        throw new Error(`文件校验不完整 (${finalSize}/${asset.size} 字节)`);
      }

      this.downloadedPortableTmp = tmpPath;
      this.emit({
        status: 'downloaded',
        version: asset.version,
        message: `v${asset.version} 已下载就绪，重启将自动删除旧版并启动新版`
      });
    } catch (err) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
      this.emit({
        status: 'error',
        message: `下载更新失败：${err instanceof Error ? err.message : String(err)}`
      });
    }
  }

  installNow(): void {
    // Installed NSIS app: silent in-place overwrite of old version + auto-relaunch
    if (app.isPackaged && !this.portableExePath) {
      autoUpdater.quitAndInstall(true, true);
      return;
    }

    // Portable app: spawn a detached swap helper that waits for exit, moves new exe into place, deletes old exe, and launches new exe
    if (this.portableExePath && this.portableAsset && this.downloadedPortableTmp && fs.existsSync(this.downloadedPortableTmp)) {
      const oldExe = this.portableExePath;
      const targetDir = path.dirname(oldExe);
      const newExe = path.join(targetDir, this.portableAsset.name);
      const tmpFile = this.downloadedPortableTmp;
      const sameFileName = path.resolve(oldExe).toLowerCase() === path.resolve(newExe).toLowerCase();

      const batPath = path.join(os.tmpdir(), 'trimcut-portable-swap.cmd');
      const esc = (s: string) => s.replace(/%/g, '%%');

      // Wait until current app releases lock on oldExe, atomically move newExe in, delete oldExe if renamed, launch newExe
      const script = [
        '@echo off',
        'chcp 65001 >nul',
        `set "OLD=${esc(oldExe)}"`,
        `set "NEW=${esc(newExe)}"`,
        `set "TMP=${esc(tmpFile)}"`,
        'set /a RETRIES=0',
        ':waitloop',
        'timeout /t 1 /nobreak >nul',
        'set /a RETRIES+=1',
        'if %RETRIES% GEQ 25 goto doinstall',
        '2>nul (>>"%OLD%" call ) && goto doinstall',
        'goto waitloop',
        ':doinstall',
        sameFileName
          ? 'move /y "%TMP%" "%NEW%" >nul'
          : 'move /y "%TMP%" "%NEW%" >nul && if exist "%NEW%" del /f /q "%OLD%" >nul 2>&1',
        'if exist "%NEW%" start "" "%NEW%"',
        'del /f /q "%~f0" >nul 2>&1',
        ''
      ].join('\r\n');

      fs.writeFileSync(batPath, script, 'utf8');
      const child = spawn('cmd.exe', ['/c', batPath], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      });
      child.unref();
      app.quit();
      return;
    }

    void shell.openExternal(this.latestReleaseUrl);
  }
}
