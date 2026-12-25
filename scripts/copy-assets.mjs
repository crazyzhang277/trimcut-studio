import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const srcDir = path.join(root, 'src', 'renderer');
const outDir = path.join(root, 'dist', 'renderer');
fs.mkdirSync(outDir, { recursive: true });

for (const file of ['index.html', 'styles.css']) {
  const from = path.join(srcDir, file);
  const to = path.join(outDir, file);
  if (fs.existsSync(from)) {
    fs.copyFileSync(from, to);
  }
}

const iconSrc = path.join(root, 'assets', 'icon.png');
const iconDst = path.join(root, 'dist', 'icon.png');
if (fs.existsSync(iconSrc)) {
  fs.copyFileSync(iconSrc, iconDst);
}
