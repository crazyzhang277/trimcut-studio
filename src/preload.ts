import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  DetectionOptions,
  ExportProgressEvent,
  ExportRequestItem,
  TrimCutAPI,
  UpdateEvent
} from './shared/types';

const api: TrimCutAPI & { getPathForFile: (file: File) => string } = {
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  pickFiles: () => ipcRenderer.invoke('dialog:pickFiles'),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  pickOutputDir: (defaultPath?: string) => ipcRenderer.invoke('dialog:pickOutputDir', defaultPath),
  expandDroppedPaths: (paths: string[]) => ipcRenderer.invoke('fs:expandDroppedPaths', paths),
  scanVideo: (filePath: string, options: DetectionOptions) =>
    ipcRenderer.invoke('video:scan', filePath, options),
  grabFrame: (filePath: string, frameIndex: number, fps: number) =>
    ipcRenderer.invoke('video:grabFrame', filePath, frameIndex, fps),
  exportBatch: (items: ExportRequestItem[], customOutputDir: string | null) =>
    ipcRenderer.invoke('video:exportBatch', items, customOutputDir),
  cancelExport: () => ipcRenderer.invoke('video:cancelExport'),
  openPath: (targetPath: string) => ipcRenderer.invoke('shell:openPath', targetPath),
  showInFolder: (targetPath: string) => ipcRenderer.invoke('shell:showInFolder', targetPath),
  openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  windowAction: (action: 'minimize' | 'maximize' | 'close') =>
    ipcRenderer.invoke('window:action', action),
  setWindowTheme: (theme: 'light' | 'dark') =>
    ipcRenderer.invoke('window:setTheme', theme),
  onExportProgress: (cb: (ev: ExportProgressEvent) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: ExportProgressEvent) => cb(payload);
    ipcRenderer.on('export:progress', handler);
    return () => ipcRenderer.removeListener('export:progress', handler);
  },
  onUpdateEvent: (cb: (ev: UpdateEvent) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: UpdateEvent) => cb(payload);
    ipcRenderer.on('update:status', handler);
    return () => ipcRenderer.removeListener('update:status', handler);
  },
  getPathForFile: (file: File) => webUtils.getPathForFile(file)
};

contextBridge.exposeInMainWorld('trimcut', api);
