import { ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { EncoderInfo, ExportProgressEvent, ExportRequestItem } from '../shared/types';
import { detectBestEncoder, getBinaryPaths } from './ffmpeg';

export const DEFAULT_OUTPUT_SUBDIR = '已处理';

export class BatchExporter {
  private activeProcs = new Set<ChildProcess>();
  private cancelled = false;

  cancel(): void {
    this.cancelled = true;
    for (const proc of this.activeProcs) {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
    }
    this.activeProcs.clear();
  }

  async exportAll(
    items: ExportRequestItem[],
    customOutputDir: string | null,
    onProgress: (ev: ExportProgressEvent) => void
  ): Promise<{ ok: number; copied: number; failed: number }> {
    this.cancelled = false;
    const encoder = await detectBestEncoder();
    const concurrency = encoder.hardware ? 2 : Math.max(1, Math.min(2, Math.floor((require('node:os').cpus().length || 4) / 4)));

    let cursor = 0;
    let ok = 0;
    let copied = 0;
    let failed = 0;

    const worker = async () => {
      while (!this.cancelled) {
        const idx = cursor++;
        if (idx >= items.length) break;
        const item = items[idx];
        const started = Date.now();

        const targetDir = customOutputDir
          ? customOutputDir
          : path.join(item.dirPath, DEFAULT_OUTPUT_SUBDIR);
        fs.mkdirSync(targetDir, { recursive: true });
        const outputPath = path.join(targetDir, item.fileName);

        // Guard: never overwrite the input file itself
        if (path.resolve(outputPath).toLowerCase() === path.resolve(item.filePath).toLowerCase()) {
          failed++;
          onProgress({
            id: item.id,
            status: 'error',
            progress: 0,
            error: '输出路径与源文件相同，已阻止覆盖原文件'
          });
          continue;
        }

        const needsTrim = item.trimStartFrame > 0 || item.trimEndFrame < item.totalFrames;

        if (!needsTrim) {
          try {
            onProgress({ id: item.id, status: 'exporting', progress: 35 });
            await fs.promises.copyFile(item.filePath, outputPath);
            const stat = fs.statSync(outputPath);
            copied++;
            onProgress({
              id: item.id,
              status: 'copied',
              progress: 100,
              outputPath,
              outputSize: stat.size,
              elapsedMs: Date.now() - started
            });
          } catch (err) {
            failed++;
            onProgress({
              id: item.id,
              status: 'error',
              progress: 0,
              error: err instanceof Error ? err.message : String(err)
            });
          }
          continue;
        }

        try {
          onProgress({ id: item.id, status: 'exporting', progress: 1 });
          await this.encodeOne(item, outputPath, encoder, (pct) => {
            onProgress({ id: item.id, status: 'exporting', progress: pct });
          });
          if (this.cancelled) {
            try {
              if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
            } catch {
              // ignore cleanup
            }
            break;
          }
          const stat = fs.statSync(outputPath);
          ok++;
          onProgress({
            id: item.id,
            status: 'done',
            progress: 100,
            outputPath,
            outputSize: stat.size,
            elapsedMs: Date.now() - started
          });
        } catch (err) {
          if (this.cancelled) break;
          failed++;
          onProgress({
            id: item.id,
            status: 'error',
            progress: 0,
            error: err instanceof Error ? err.message : String(err)
          });
        }
      }
    };

    const workers = Array.from({ length: Math.min(concurrency, Math.max(1, items.length)) }, () => worker());
    await Promise.all(workers);

    return { ok, copied, failed };
  }

  private encodeOne(
    item: ExportRequestItem,
    outputPath: string,
    encoder: EncoderInfo,
    onPct: (pct: number) => void
  ): Promise<void> {
    const { ffmpeg } = getBinaryPaths();
    const fps = Math.max(item.fps, 1);
    const startSec = item.trimStartFrame / fps;
    const keptFrames = Math.max(1, item.trimEndFrame - item.trimStartFrame);
    const outDuration = keptFrames / fps;

    // Temporary file for atomic replacement so partial encodes never corrupt final file
    const tempPath = `${outputPath}.trimcut.tmp.mp4`;

    // Frame-accurate trim via filter_complex (video trim by exact frame index, audio atrim hard-cut with zero fade)
    const videoArgs: string[] = [];
    if (encoder.codec === 'h264_nvenc') {
      videoArgs.push('-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '18', '-b:v', '0', '-pix_fmt', 'yuv420p');
    } else if (encoder.codec === 'h264_qsv') {
      videoArgs.push('-c:v', 'h264_qsv', '-global_quality', '18', '-pix_fmt', 'nv12');
    } else if (encoder.codec === 'h264_amf') {
      videoArgs.push('-c:v', 'h264_amf', '-rc', 'cqp', '-qp_i', '18', '-qp_p', '18', '-quality', 'quality', '-pix_fmt', 'yuv420p');
    } else {
      videoArgs.push('-c:v', 'libx264', '-preset', 'faster', '-crf', '18', '-pix_fmt', 'yuv420p');
    }

    const args: string[] = [
      '-y',
      '-v', 'error',
      '-i', item.filePath
    ];

    if (item.hasAudio) {
      const filterGraph =
        `[0:v]trim=start_frame=${item.trimStartFrame}:end_frame=${item.trimEndFrame},setpts=PTS-STARTPTS[v];` +
        `[0:a]atrim=start=${startSec.toFixed(6)}:duration=${outDuration.toFixed(6)},asetpts=PTS-STARTPTS[a]`;
      args.push(
        '-filter_complex', filterGraph,
        '-map', '[v]',
        '-map', '[a]',
        ...videoArgs,
        '-c:a', 'aac',
        '-b:a', '192k'
      );
    } else {
      const filterGraph =
        `[0:v]trim=start_frame=${item.trimStartFrame}:end_frame=${item.trimEndFrame},setpts=PTS-STARTPTS[v]`;
      args.push(
        '-filter_complex', filterGraph,
        '-map', '[v]',
        ...videoArgs
      );
    }

    args.push(
      '-movflags', '+faststart',
      '-progress', 'pipe:1',
      '-nostats',
      tempPath
    );

    return new Promise((resolve, reject) => {
      const proc = spawn(ffmpeg, args, { windowsHide: true });
      this.activeProcs.add(proc);
      let stderrText = '';
      let buffer = '';

      proc.stdout.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (line.startsWith('frame=')) {
            const f = Number(line.slice(6).trim());
            if (Number.isFinite(f)) {
              const pct = Math.min(99, Math.max(1, Math.round((f / keptFrames) * 100)));
              onPct(pct);
            }
          } else if (line.startsWith('out_time_us=')) {
            const us = Number(line.slice(12).trim());
            if (Number.isFinite(us) && outDuration > 0) {
              const pct = Math.min(99, Math.max(1, Math.round((us / 1_000_000 / outDuration) * 100)));
              onPct(pct);
            }
          }
        }
      });

      proc.stderr.on('data', (chunk: Buffer) => {
        stderrText += chunk.toString('utf8');
      });

      proc.on('error', (err) => {
        this.activeProcs.delete(proc);
        reject(err);
      });

      proc.on('close', (code) => {
        this.activeProcs.delete(proc);
        if (this.cancelled) {
          try {
            if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
          } catch {
            // ignore
          }
          resolve();
          return;
        }
        if (code === 0 && fs.existsSync(tempPath)) {
          try {
            fs.renameSync(tempPath, outputPath);
            resolve();
          } catch (renameErr) {
            try {
              fs.copyFileSync(tempPath, outputPath);
              fs.unlinkSync(tempPath);
              resolve();
            } catch {
              reject(renameErr);
            }
          }
        } else {
          try {
            if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
          } catch {
            // ignore
          }
          reject(new Error(`导出编码失败 (exit ${code}): ${stderrText.trim().slice(-300)}`));
        }
      });
    });
  }
}
