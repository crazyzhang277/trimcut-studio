import type {
  DetectionOptions,
  DetectionResult,
  HeadReason,
  TailReason,
  ThumbnailSet,
  VideoMeta
} from '../shared/types';
import { getBinaryPaths, grabFrameDataUrl, probeVideo, runExecBuffer } from './ffmpeg';

const SAMPLE_W = 48;
const SAMPLE_H = 84;
const FRAME_BYTES = SAMPLE_W * SAMPLE_H;

interface FrameSample {
  data: Uint8Array;
  luma: number;
}

function meanLuma(buf: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i];
  return sum / buf.length;
}

function frameMad(a: Uint8Array, b: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d < 0 ? -d : d;
  }
  return sum / a.length;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

async function readGraySamples(
  filePath: string,
  startSec: number | null,
  durationSec: number | null
): Promise<FrameSample[]> {
  const { ffmpeg } = getBinaryPaths();
  const args: string[] = ['-v', 'error'];
  if (startSec !== null && startSec > 0) {
    args.push('-ss', startSec.toFixed(3));
  }
  args.push('-i', filePath);
  if (durationSec !== null && durationSec > 0) {
    args.push('-t', durationSec.toFixed(3));
  }
  args.push(
    '-vf', `scale=${SAMPLE_W}:${SAMPLE_H}`,
    '-f', 'rawvideo',
    '-pix_fmt', 'gray',
    '-'
  );

  const res = await runExecBuffer(ffmpeg, args, 30000);
  if (res.code !== 0) {
    throw new Error(`抽帧分析失败: ${res.stderr.trim()}`);
  }

  const count = Math.floor(res.stdout.length / FRAME_BYTES);
  const frames: FrameSample[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const slice = res.stdout.subarray(i * FRAME_BYTES, (i + 1) * FRAME_BYTES);
    frames[i] = { data: slice, luma: meanLuma(slice) };
  }
  return frames;
}

export function analyzeHeadFrames(
  frames: FrameSample[],
  fps: number
): { trimFrames: number; reason: HeadReason; detail: string } {
  if (frames.length < 6) {
    return { trimFrames: 0, reason: 'none', detail: '视频过短，跳过开头检测' };
  }

  const diffs: number[] = [];
  for (let i = 0; i < frames.length - 1; i++) {
    diffs.push(frameMad(frames[i].data, frames[i + 1].data));
  }

  // Case 1: Single-frame cover (frame 0 jumps abruptly into continuing shot at frame 1+)
  const d0 = diffs[0];
  const d1 = diffs[1];
  const d0to2 = frameMad(frames[0].data, frames[2].data);
  if (d0 >= 26 && d0to2 >= 24 && (d1 < d0 * 0.72 || d0 >= 42)) {
    return {
      trimFrames: 1,
      reason: 'single_frame_cover',
      detail: `识别到第 1 帧单帧封面（跳变强度 ${d0.toFixed(1)}）`
    };
  }

  // Case 2: Multi-frame static cover (0.07s .. 3.5s) followed by a sharp cut into live footage
  const maxCoverFrames = Math.min(frames.length - 5, Math.round(fps * 3.5));
  let staticEnd = 0; // last frame index belonging to static prefix
  for (let i = 0; i < maxCoverFrames; i++) {
    const stepDiff = diffs[i];
    const driftFromStart = frameMad(frames[0].data, frames[i + 1].data);
    if (stepDiff <= 0.9 && driftFromStart <= 1.8) {
      staticEnd = i + 1;
    } else {
      break;
    }
  }

  if (staticEnd >= 1 && staticEnd < maxCoverFrames) {
    const cutJump = diffs[staticEnd];
    const diffAfter = frameMad(frames[0].data, frames[staticEnd + 1].data);
    // Avoid mistaking a pure-black intro fade for a cover image
    const notPureBlack = frames[0].luma >= 12;
    if (notPureBlack && cutJump >= 20 && diffAfter >= 20) {
      const trimCount = staticEnd + 1;
      const secs = (trimCount / Math.max(fps, 1)).toFixed(2);
      return {
        trimFrames: trimCount,
        reason: 'static_multi_frame_cover',
        detail: `识别到静态多帧封面（共 ${trimCount} 帧 / ${secs}s，切点跳变 ${cutJump.toFixed(1)}）`
      };
    }
  }

  return {
    trimFrames: 0,
    reason: 'none',
    detail: '开头直接进入正片，未检测到封面'
  };
}

export function analyzeTailFrames(
  frames: FrameSample[],
  totalFrames: number,
  fps: number,
  allowFreezeOnly: boolean
): {
  cutFrame: number;
  reason: TailReason;
  detail: string;
  flashPeakFrame?: number;
  flashPeakLuma?: number;
  freezeFrames?: number;
} {
  const n = frames.length;
  if (n < Math.round(fps * 1.2)) {
    return { cutFrame: totalFrames, reason: 'none', detail: '视频过短，跳过结尾检测' };
  }

  const tailOriginFrame = Math.max(0, totalFrames - n);
  const diffs: number[] = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    diffs[i] = frameMad(frames[i - 1].data, frames[i].data);
  }

  // Strip up to 1.0s of trailing near-black frames (e.g. 2 black frames after a freeze)
  let effectiveEnd = n - 1;
  const maxBlackStrip = Math.min(Math.round(fps * 1.0), Math.floor(n / 4));
  let strippedBlack = 0;
  while (effectiveEnd > 10 && strippedBlack < maxBlackStrip && frames[effectiveEnd].luma < 12) {
    effectiveEnd--;
    strippedBlack++;
  }

  // Measure trailing freeze run ending at effectiveEnd
  let freezeStart = effectiveEnd;
  let ultraStillCount = 0;
  while (freezeStart > 2 && diffs[freezeStart] <= 1.8) {
    if (diffs[freezeStart] <= 0.6) ultraStillCount++;
    freezeStart--;
  }
  const freezeLen = effectiveEnd - freezeStart;
  const minFlashFreeze = Math.round(fps * 0.45);
  const hasRealFreeze = freezeLen >= minFlashFreeze && ultraStillCount >= Math.round(fps * 0.35);

  // Primary detection: White flash ramp -> peak -> decay -> freeze
  if (hasRealFreeze) {
    const searchFrom = Math.max(2, freezeStart - Math.round(fps * 1.6));
    const searchTo = Math.min(effectiveEnd, freezeStart + 4);

    let peakIdx = -1;
    let peakLuma = -1;
    for (let i = searchFrom; i <= searchTo; i++) {
      if (frames[i].luma > peakLuma) {
        peakLuma = frames[i].luma;
        peakIdx = i;
      }
    }

    if (peakIdx >= 2 && peakLuma >= 185) {
      // Walk backwards down the whitening ramp to locate the last normal frame before brightening
      let lastNormal = peakIdx;
      let flatAllowance = 2; // allow 1-2 peak plateau frames
      while (lastNormal > 1) {
        const rise = frames[lastNormal].luma - frames[lastNormal - 1].luma;
        if (rise >= 4.5) {
          lastNormal--;
          flatAllowance = 0;
        } else if (flatAllowance > 0 && frames[lastNormal].luma >= peakLuma - 6 && rise >= -2) {
          lastNormal--;
          flatAllowance--;
        } else {
          break;
        }
      }

      // Compute baseline luma just before flash started
      const baseWindow: number[] = [];
      for (let i = Math.max(0, lastNormal - 6); i <= lastNormal; i++) {
        baseWindow.push(frames[i].luma);
      }
      const baseLuma = median(baseWindow);
      const lumaJump = peakLuma - baseLuma;

      // Validate genuine white flash (either very bright >= 210 with clear jump, or sharp >= 85 jump)
      if ((peakLuma >= 205 && lumaJump >= 55) || (peakLuma >= 185 && lumaJump >= 85)) {
        const firstRemovedLocal = Math.min(n - 1, lastNormal + 1);
        const cutFrame = tailOriginFrame + firstRemovedLocal;
        const removedFrames = totalFrames - cutFrame;
        const removedSecs = (removedFrames / Math.max(fps, 1)).toFixed(2);
        return {
          cutFrame,
          reason: 'white_flash_freeze',
          detail: `识别到结尾闪白+定格（白峰亮度 ${Math.round(peakLuma)}，共切除 ${removedFrames} 帧 / ${removedSecs}s）`,
          flashPeakFrame: tailOriginFrame + peakIdx,
          flashPeakLuma: Math.round(peakLuma),
          freezeFrames: freezeLen + strippedBlack
        };
      }
    }
  }

  // Optional fallback: Freeze-only tail (no white flash)
  if (allowFreezeOnly) {
    const minFreezeOnly = Math.round(fps * 1.2);
    const stillRatio = freezeLen > 0 ? ultraStillCount / freezeLen : 0;
    if (freezeLen >= minFreezeOnly && stillRatio >= 0.78) {
      const cutFrame = tailOriginFrame + freezeStart + 1;
      const removedFrames = totalFrames - cutFrame;
      const removedSecs = (removedFrames / Math.max(fps, 1)).toFixed(2);
      return {
        cutFrame,
        reason: 'freeze_only',
        detail: `识别到结尾纯定格（共切除 ${removedFrames} 帧 / ${removedSecs}s）`,
        freezeFrames: freezeLen + strippedBlack
      };
    }
  }

  return {
    cutFrame: totalFrames,
    reason: 'none',
    detail: '结尾为正常画面，未检测到闪白定格'
  };
}

export async function scanVideoFile(
  filePath: string,
  options: DetectionOptions
): Promise<{ meta: VideoMeta; detection: DetectionResult }> {
  const meta = await probeVideo(filePath);
  const headDur = Math.min(4.0, Math.max(1.0, meta.duration * 0.4));
  const tailWindow = Math.min(8.0, Math.max(2.0, meta.duration * 0.5));
  const tailStartSec = Math.max(0, meta.duration - tailWindow);

  const [headSamples, tailSamples] = await Promise.all([
    options.removeHead ? readGraySamples(filePath, 0, headDur) : Promise.resolve([]),
    options.removeTail ? readGraySamples(filePath, tailStartSec, null) : Promise.resolve([])
  ]);

  const head = options.removeHead
    ? analyzeHeadFrames(headSamples, meta.fps)
    : { trimFrames: 0, reason: 'none' as HeadReason, detail: '已关闭开头检测' };

  const tail = options.removeTail
    ? analyzeTailFrames(tailSamples, meta.totalFrames, meta.fps, options.allowFreezeOnlyTail)
    : { cutFrame: meta.totalFrames, reason: 'none' as TailReason, detail: '已关闭结尾检测' };

  // Safety guard: never collapse entire video
  let safeHead = head.trimFrames;
  let safeTail = tail.cutFrame;
  if (safeTail - safeHead < Math.round(meta.fps * 0.5)) {
    safeHead = 0;
    safeTail = meta.totalFrames;
  }

  // Generate before/after preview thumbnails in parallel
  const thumbnails: ThumbnailSet = {};
  const thumbJobs: Array<Promise<void>> = [];

  if (safeHead > 0) {
    thumbJobs.push(
      grabFrameDataUrl(filePath, 0, meta.fps).then((u) => {
        thumbnails.headRemoved = u;
      })
    );
  }
  thumbJobs.push(
    grabFrameDataUrl(filePath, safeHead, meta.fps).then((u) => {
      thumbnails.headKept = u;
    })
  );
  thumbJobs.push(
    grabFrameDataUrl(filePath, Math.max(safeHead, safeTail - 1), meta.fps).then((u) => {
      thumbnails.tailKept = u;
    })
  );
  if (safeTail < meta.totalFrames) {
    // Show the white flash peak (or the first frozen frame right after cut) so user sees what is removed
    const previewRemovedFrame =
      tail.flashPeakFrame !== undefined
        ? tail.flashPeakFrame
        : Math.min(meta.totalFrames - 1, safeTail + Math.round(meta.fps * 0.35));
    thumbJobs.push(
      grabFrameDataUrl(filePath, previewRemovedFrame, meta.fps).then((u) => {
        thumbnails.tailRemoved = u;
      })
    );
  }

  await Promise.all(thumbJobs);

  return {
    meta,
    detection: {
      headTrimFrames: safeHead,
      headReason: head.reason,
      headDetail: head.detail,
      tailCutFrame: safeTail,
      tailReason: tail.reason,
      tailDetail: tail.detail,
      tailFlashPeakFrame: tail.flashPeakFrame,
      tailFlashPeakLuma: tail.flashPeakLuma,
      tailFreezeFrames: tail.freezeFrames,
      thumbnails
    }
  };
}
