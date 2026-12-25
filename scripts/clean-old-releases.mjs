import fs from 'node:fs';
import path from 'node:path';

const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
const currentVer = pkg.version;
const releaseDir = path.join(process.cwd(), 'release');

if (!fs.existsSync(releaseDir)) {
  process.exit(0);
}

const keep = new Set([
  `TrimCut-Setup-${currentVer}.exe`,
  `TrimCut-Setup-${currentVer}.exe.blockmap`,
  `TrimCut-${currentVer}-Portable.exe`,
  'latest.yml',
  'win-unpacked'
]);

const removed = [];
for (const entry of fs.readdirSync(releaseDir)) {
  if (keep.has(entry)) continue;
  const full = path.join(releaseDir, entry);
  try {
    fs.rmSync(full, { recursive: true, force: true });
    removed.push(entry);
  } catch (err) {
    console.warn(`跳过清理 ${entry}:`, err instanceof Error ? err.message : String(err));
  }
}

if (removed.length > 0) {
  console.log(`已自动清理旧版产物 (${removed.length} 项): ${removed.join(', ')}`);
}
