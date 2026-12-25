import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { EncoderInfo, VideoMeta } from '../shared/types';

let cachedBins: { ffmpeg: string; ffprobe: string } | null = null;
let cachedEncoder: EncoderInfo | null = null;

function isElectronPackaged(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const electron = require('electron');
    return Boolean(electron?.app?.isPackaged);
  } catch {
    return false;
  }
}

export function getBinaryPaths(): { ffmpeg: string; ffprobe: string } {
  if (cachedBins) return cachedBins;

  if (isElectronPackaged()) {
    const binDir = path.join(process.resourcesPath, 'bin');
    const ffmpeg = path.join(binDir, 'ffmpeg.exe');
    const ffprobe = path.join(binDir, 'ffprobe.exe');
    if (fs.existsSync(ffmpeg) && fs.existsSync(ffprobe)) {
      cachedBins = { ffmpeg, ffprobe };
      return cachedBins;
    }
  }

  let ffmpegPath = 'ffmpeg';
  let ffprobePath = 'ffprobe';

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const f = require('ffmpeg-static') as string | null;
    if (f && fs.existsSync(f)) ffmpegPath = f;
  } catch {
    // fallback to PATH
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const p = require('ffprobe-static') as { path?: string } | null;
    if (p?.path && fs.existsSync(p.path)) ffprobePath = p.path;
  } catch {
    // fallback to PATH
  }

  cachedBins = { ffmpeg: ffmpegPath, ffprobe: ffprobePath };
  return cachedBins;
}

export function runExecBuffer(
  bin: string,
  args: string[],
  timeoutMs = 60000
): Promise<{ stdout: Buffer; stderr: string; code: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { windowsHide: true });
    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        reject(new Error(`命令执行超时 (${timeoutMs}ms): ${path.basename(bin)}`));
      }
    }, timeoutMs);

    child.stdout.on('data', (d: Buffer) => outChunks.push(d));
    child.stderr.on('data', (d: Buffer) => errChunks.push(d));
    child.on('error', (err) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        resolve({
          stdout: Buffer.concat(outChunks),
          stderr: Buffer.concat(errChunks).toString('utf8'),
          code: code ?? -1
        });
      }
    });
  });
}

function parseFraction(frac?: string): number {
  if (!frac) return 30;
  const parts = frac.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return num / den;
    }
  }
  const v = Number(frac);
  return Number.isFinite(v) && v > 0 ? v : 30;
}

export async function probeVideo(filePath: string): Promise<VideoMeta> {
  const { ffprobe } = getBinaryPaths();
  const stat = fs.statSync(filePath);
  const res = await runExecBuffer(ffprobe, [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    filePath
  ]);

  if (res.code !== 0) {
    throw new Error(`ffprobe 失败: ${res.stderr.trim() || '无法读取视频信息'}`);
  }

  const info = JSON.parse(res.stdout.toString('utf8')) as {
    format?: { duration?: string; bit_rate?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
      avg_frame_rate?: string;
      nb_frames?: string;
      duration?: string;
      bit_rate?: string;
    }>;
  };

  const vStream = info.streams?.find((s) => s.codec_type === 'video');
  if (!vStream) {
    throw new Error('文件中未找到视频轨');
  }
  const aStream = info.streams?.find((s) => s.codec_type === 'audio');

  const fps = parseFraction(vStream.r_frame_rate || vStream.avg_frame_rate);
  const duration = Number(vStream.duration || info.format?.duration || 0);
  const nbFramesRaw = Number(vStream.nb_frames);
  const totalFrames =
    Number.isFinite(nbFramesRaw) && nbFramesRaw > 0
      ? Math.round(nbFramesRaw)
      : Math.max(1, Math.round(duration * fps));
  const bitRate = Number(vStream.bit_rate || info.format?.bit_rate || 0) || Math.round((stat.size * 8) / Math.max(duration, 1));

  return {
    width: vStream.width || 1080,
    height: vStream.height || 1920,
    fps,
    duration,
    totalFrames,
    videoCodec: vStream.codec_name || 'h264',
    audioCodec: aStream?.codec_name || null,
    bitRate,
    fileSize: stat.size
  };
}

export async function detectBestEncoder(): Promise<EncoderInfo> {
  if (cachedEncoder) return cachedEncoder;
  const { ffmpeg } = getBinaryPaths();

  const candidates: Array<{ info: EncoderInfo; extraArgs: string[] }> = [
    {
      info: { codec: 'h264_nvenc', label: 'NVIDIA NVENC 硬件加速', hardware: true },
      extraArgs: ['-c:v', 'h264_nvenc', '-preset', 'p5', '-cq', '18']
    },
    {
      info: { codec: 'h264_qsv', label: 'Intel QSV 硬件加速', hardware: true },
      extraArgs: ['-c:v', 'h264_qsv', '-global_quality', '18']
    },
    {
      info: { codec: 'h264_amf', label: 'AMD AMF 硬件加速', hardware: true },
      extraArgs: ['-c:v', 'h264_amf', '-quality', 'quality']
    }
  ];

  for (const cand of candidates) {
    try {
      const res = await runExecBuffer(
        ffmpeg,
        [
          '-v', 'error',
          '-f', 'lavfi',
          '-i', 'color=c=black:s=256x256:d=0.1:r=30',
          '-pix_fmt', 'yuv420p',
          ...cand.extraArgs,
          '-f', 'null',
          '-'
        ],
        8000
      );
      if (res.code === 0) {
        cachedEncoder = cand.info;
        return cachedEncoder;
      }
    } catch {
      // try next encoder
    }
  }

  cachedEncoder = {
    codec: 'libx264',
    label: 'CPU x264 高画质编码',
    hardware: false
  };
  return cachedEncoder;
}

export async function grabFrameDataUrl(
  filePath: string,
  frameIndex: number,
  fps: number,
  maxHeight = 240
): Promise<string> {
  const { ffmpeg } = getBinaryPaths();
  const safeFrame = Math.max(0, Math.round(frameIndex));
  const ts = safeFrame / Math.max(fps, 1);

  // Use accurate seeking: fast seek 1.5s earlier, then fine seek to exact frame
  const fastSeek = Math.max(0, ts - 1.5);
  const fineSeek = ts - fastSeek;

  const args = [
    '-v', 'error',
    ...(fastSeek > 0 ? ['-ss', fastSeek.toFixed(4)] : []),
    '-i', filePath,
    ...(fineSeek > 0 ? ['-ss', fineSeek.toFixed(4)] : []),
    '-frames:v', '1',
    '-vf', `scale=-2:'min(${maxHeight},ih)'`,
    '-q:v', '4',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-'
  ];

  const res = await runExecBuffer(ffmpeg, args, 15000);
  if (res.code !== 0 || res.stdout.length === 0) {
    // Fallback for frames very near EOF: seek from end
    const fallbackArgs = [
      '-v', 'error',
      '-sseof', '-0.15',
      '-i', filePath,
      '-frames:v', '1',
      '-vf', `scale=-2:'min(${maxHeight},ih)'`,
      '-q:v', '4',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-'
    ];
    const fb = await runExecBuffer(ffmpeg, fallbackArgs, 15000);
    if (fb.code === 0 && fb.stdout.length > 0) {
      return `data:image/jpeg;base64,${fb.stdout.toString('base64')}`;
    }
    return '';
  }

  return `data:image/jpeg;base64,${res.stdout.toString('base64')}`;
}
