import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scanVideoFile } from '../dist/main/detector.js';
import { BatchExporter } from '../dist/main/exporter.js';
import { detectBestEncoder } from '../dist/main/ffmpeg.js';

const sampleDir = 'C:\\Users\\EDY\\Downloads\\6-15';
const testOutDir = path.join(process.cwd(), '.test-out');
fs.rmSync(testOutDir, { recursive: true, force: true });

const encoder = await detectBestEncoder();
console.log('Encoder:', encoder);

const files = fs
  .readdirSync(sampleDir)
  .filter((f) => f.endsWith('.mp4'))
  .sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }))
  .map((f) => path.join(sampleDir, f));

console.log(`\nScanning all ${files.length} videos in ${sampleDir}...`);
const scanned = [];
for (const file of files) {
  const { meta, detection } = await scanVideoFile(file, {
    removeHead: true,
    removeTail: true,
    allowFreezeOnlyTail: false
  });
  const tailRemoved = meta.totalFrames - detection.tailCutFrame;
  const tailSec = (tailRemoved / meta.fps).toFixed(2);
  console.log(
    `${path.basename(file).padEnd(7)} | ${meta.totalFrames}f (${meta.duration.toFixed(2)}s) | ` +
      `HEAD: -${detection.headTrimFrames}f (${detection.headReason}) | ` +
      `TAIL: cut@${detection.tailCutFrame} (-${tailRemoved}f / ${tailSec}s, peakY=${detection.tailFlashPeakLuma}, ${detection.tailReason}) | ` +
      `thumbs=${Object.keys(detection.thumbnails).length}`
  );

  // Every video in 6-15 must detect single-frame head cover AND white-flash+freeze tail
  assert.equal(detection.headTrimFrames, 1, `${path.basename(file)} head trim should be 1 frame`);
  assert.equal(detection.tailReason, 'white_flash_freeze', `${path.basename(file)} tail should be white_flash_freeze`);
  assert.ok(tailRemoved >= 70 && tailRemoved <= 95, `${path.basename(file)} tail removed frames (${tailRemoved}) out of expected range`);
  assert.ok(detection.thumbnails.headRemoved && detection.thumbnails.headKept && detection.thumbnails.tailKept && detection.thumbnails.tailRemoved);
  scanned.push({ file, meta, detection });
}

// End-to-end export test on 2 representative videos (6.mp4 normal freeze, 12.mp4 with trailing black frames)
console.log('\nTesting end-to-end export on 6.mp4 and 12.mp4...');
const exporter = new BatchExporter();
const subset = scanned.filter((s) => ['6.mp4', '12.mp4'].includes(path.basename(s.file)));
const req = subset.map((s) => ({
  id: path.basename(s.file),
  filePath: s.file,
  fileName: path.basename(s.file),
  dirPath: sampleDir,
  fps: s.meta.fps,
  totalFrames: s.meta.totalFrames,
  duration: s.meta.duration,
  bitRate: s.meta.bitRate,
  trimStartFrame: s.detection.headTrimFrames,
  trimEndFrame: s.detection.tailCutFrame,
  hasAudio: Boolean(s.meta.audioCodec)
}));

const summary = await exporter.exportAll(req, testOutDir, (ev) => {
  if (ev.status === 'done' || ev.status === 'error') {
    console.log(`  Export [${ev.id}]: ${ev.status} (${((ev.elapsedMs || 0) / 1000).toFixed(2)}s, ${((ev.outputSize || 0) / 1048576).toFixed(1)} MB) ${ev.error || ''}`);
  }
});
assert.equal(summary.ok, 2, 'Both exports should succeed');
assert.equal(summary.failed, 0, 'Zero failures expected');

// Re-scan the exported files to confirm BOTH head cover and tail white-flash/freeze are GONE!
console.log('\nRe-scanning exported outputs to verify clean head & tail...');
for (const s of subset) {
  const outPath = path.join(testOutDir, path.basename(s.file));
  const check = await scanVideoFile(outPath, {
    removeHead: true,
    removeTail: true,
    allowFreezeOnlyTail: true
  });
  const expectedFrames = s.detection.tailCutFrame - s.detection.headTrimFrames;
  console.log(
    `  Output ${path.basename(s.file)}: ${check.meta.totalFrames}f (expected ~${expectedFrames}f) | ` +
      `re-scan HEAD=${check.detection.headReason} (-${check.detection.headTrimFrames}f) | ` +
      `re-scan TAIL=${check.detection.tailReason} (-${check.meta.totalFrames - check.detection.tailCutFrame}f)`
  );
  assert.ok(Math.abs(check.meta.totalFrames - expectedFrames) <= 2, 'Output frame count matches expected');
  assert.equal(check.detection.headTrimFrames, 0, 'Exported video should have NO head cover left');
  assert.equal(check.detection.tailReason, 'none', 'Exported video should have NO tail flash/freeze left');
}

fs.rmSync(testOutDir, { recursive: true, force: true });
console.log('\nALL 15 VIDEOS + END-TO-END EXPORT & RE-SCAN VERIFIED SUCCESSFULLY!');
