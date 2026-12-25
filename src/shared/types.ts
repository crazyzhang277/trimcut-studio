export type VideoStatus =
  | 'queued'
  | 'scanning'
  | 'ready'
  | 'exporting'
  | 'done'
  | 'copied'
  | 'error';

export type HeadReason =
  | 'single_frame_cover'
  | 'static_multi_frame_cover'
  | 'none'
  | 'manual';

export type TailReason =
  | 'white_flash_freeze'
  | 'freeze_only'
  | 'none'
  | 'manual';

export interface DetectionOptions {
  removeHead: boolean;
  removeTail: boolean;
  allowFreezeOnlyTail: boolean;
}

export interface VideoMeta {
  width: number;
  height: number;
  fps: number;
  duration: number;
  totalFrames: number;
  videoCodec: string;
  audioCodec: string | null;
  bitRate: number;
  fileSize: number;
}

export interface ThumbnailSet {
  headRemoved?: string; // data URL of removed cover frame (frame 0)
  headKept?: string;    // data URL of new first frame
  tailKept?: string;    // data URL of new last frame
  tailRemoved?: string; // data URL of removed flash/freeze frame
}

export interface DetectionResult {
  headTrimFrames: number; // frames removed from start (0 = keep from frame 0)
  headReason: HeadReason;
  headDetail: string;

  tailCutFrame: number;   // exclusive end frame index (totalFrames = keep to end)
  tailReason: TailReason;
  tailDetail: string;
  tailFlashPeakFrame?: number;
  tailFlashPeakLuma?: number;
  tailFreezeFrames?: number;

  thumbnails: ThumbnailSet;
}

export interface VideoItem {
  id: string;
  filePath: string;
  fileName: string;
  dirPath: string;
  status: VideoStatus;
  selected: boolean;
  meta?: VideoMeta;
  detection?: DetectionResult;
  // User-editable overrides (defaults match detection)
  trimStartFrame: number;
  trimEndFrame: number;
  applyHead: boolean;
  applyTail: boolean;
  progress: number; // 0..100 during export
  outputPath?: string;
  outputSize?: number;
  elapsedMs?: number;
  error?: string;
}

export interface EncoderInfo {
  codec: 'h264_nvenc' | 'h264_qsv' | 'h264_amf' | 'h264_mf' | 'libx264';
  label: string;
  hardware: boolean;
}

export interface ExportRequestItem {
  id: string;
  filePath: string;
  fileName: string;
  dirPath: string;
  fps: number;
  totalFrames: number;
  duration: number;
  bitRate: number;
  trimStartFrame: number;
  trimEndFrame: number;
  hasAudio: boolean;
}

export interface ExportProgressEvent {
  id: string;
  status: VideoStatus;
  progress: number;
  outputPath?: string;
  outputSize?: number;
  elapsedMs?: number;
  error?: string;
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error';

export interface UpdateEvent {
  status: UpdateStatus;
  version?: string;
  percent?: number;
  releaseUrl?: string;
  isPortable?: boolean;
  message?: string;
}

export interface TrimCutAPI {
  getAppInfo: () => Promise<{ version: string; encoder: EncoderInfo; ffmpegPath: string }>;
  pickFiles: () => Promise<string[]>;
  pickFolder: () => Promise<{ folder: string; files: string[] } | null>;
  pickOutputDir: (defaultPath?: string) => Promise<string | null>;
  expandDroppedPaths: (paths: string[]) => Promise<{ rootDir: string | null; files: string[] }>;
  scanVideo: (filePath: string, options: DetectionOptions) => Promise<{ meta: VideoMeta; detection: DetectionResult }>;
  grabFrame: (filePath: string, frameIndex: number, fps: number) => Promise<string>;
  exportBatch: (items: ExportRequestItem[], customOutputDir: string | null) => Promise<{ ok: number; copied: number; failed: number }>;
  cancelExport: () => Promise<void>;
  openPath: (targetPath: string) => Promise<void>;
  showInFolder: (targetPath: string) => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  checkForUpdates: () => Promise<void>;
  downloadUpdate: () => Promise<void>;
  installUpdate: () => Promise<void>;
  onExportProgress: (cb: (ev: ExportProgressEvent) => void) => () => void;
  onUpdateEvent: (cb: (ev: UpdateEvent) => void) => () => void;
  windowAction: (action: 'minimize' | 'maximize' | 'close') => Promise<void>;
  setWindowTheme: (theme: 'light' | 'dark') => Promise<void>;
}
