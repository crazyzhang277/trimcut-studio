import assert from 'node:assert/strict';
import { analyzeHeadFrames, analyzeTailFrames } from '../dist/main/detector.js';

function makeFrame(val, seed = 0) {
  const buf = new Uint8Array(48 * 84);
  for (let i = 0; i < buf.length; i++) {
    buf[i] = Math.max(0, Math.min(255, Math.round(val + ((i * 7 + seed * 13) % 15) - 7)));
  }
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i];
  return { data: buf, luma: sum / buf.length };
}

// 1. Single-frame cover
{
  const frames = [makeFrame(210, 1)];
  for (let i = 1; i < 60; i++) frames.push(makeFrame(70 + (i % 4), 2 + (i % 2)));
  const r = analyzeHeadFrames(frames, 30);
  assert.equal(r.trimFrames, 1);
  assert.equal(r.reason, 'single_frame_cover');
}

// 2. Multi-frame static cover (45 frames = 1.5s) then sharp cut
{
  const frames = [];
  const cover = makeFrame(160, 1);
  for (let i = 0; i < 45; i++) frames.push(cover);
  for (let i = 0; i < 60; i++) frames.push(makeFrame(60 + (i % 3), 5 + i));
  const r = analyzeHeadFrames(frames, 30);
  assert.equal(r.trimFrames, 45);
  assert.equal(r.reason, 'static_multi_frame_cover');
}

// 3. Clean video (no cover)
{
  const frames = [];
  for (let i = 0; i < 60; i++) frames.push(makeFrame(90 + Math.sin(i * 0.3) * 15, i));
  const r = analyzeHeadFrames(frames, 30);
  assert.equal(r.trimFrames, 0);
  assert.equal(r.reason, 'none');
}

// 4. Freeze-only tail: ignored when allowFreezeOnly=false, caught when true
{
  const frames = [];
  for (let i = 0; i < 90; i++) frames.push(makeFrame(80 + (i % 10) * 4, i));
  const frozen = makeFrame(85, 999);
  for (let i = 0; i < 60; i++) frames.push(frozen); // 2.0s freeze
  const rOff = analyzeTailFrames(frames, 2000, 30, false);
  assert.equal(rOff.reason, 'none');
  const rOn = analyzeTailFrames(frames, 2000, 30, true);
  assert.equal(rOn.reason, 'freeze_only');
  assert.ok(2000 - rOn.cutFrame >= 58 && 2000 - rOn.cutFrame <= 62);
}

console.log('EDGE CASE UNIT TESTS PASSED (4/4)!');
