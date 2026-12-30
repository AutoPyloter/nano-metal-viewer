import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const targetDir = path.join(root, 'public', 'wasm');

fs.mkdirSync(targetDir, { recursive: true });

const filesToCopy = [
  ['node_modules/occt-import-js/dist/occt-import-js.js', 'occt-import-js.js'],
  ['node_modules/occt-import-js/dist/occt-import-js.wasm', 'occt-import-js.wasm'],
  ['node_modules/web-ifc/web-ifc.wasm', 'web-ifc.wasm'],
];

for (const [srcRel, destName] of filesToCopy) {
  const src = path.join(root, srcRel);
  const dest = path.join(targetDir, destName);
  if (!fs.existsSync(src)) {
    throw new Error(`Eksik WASM/JS dosyasi: ${src}`);
  }
  fs.copyFileSync(src, dest);
}

console.log('WASM dosyalari public/wasm/ klasorune kopyalandi.');
