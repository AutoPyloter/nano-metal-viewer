import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const outDir = path.resolve(projectRoot, '..', 'NanoMetalViewer-Portable');

const distDir = path.join(projectRoot, 'dist');
if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('HATA: Once "npm run build" calistirin.');
  process.exit(1);
}

console.log('Tasinabilir paket hazirlaniyor:', outDir);
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'runtime'), { recursive: true });

// 1. dist/ klasorunu (tum WASM + JS + CSS + logo + ornekler) kopyala
fs.cpSync(distDir, path.join(outDir, 'dist'), { recursive: true });

// 2. Calistirma scriptlerini kopyala
const rootFiles = [
  'server.mjs',
  'open-file.mjs',
  'NanoMetalViewer.vbs',
  'baslat.bat',
  'Varsayilan_Uygulama_Yap.bat',
  'Varsayilan_Kaldir.bat',
];

for (const file of rootFiles) {
  fs.copyFileSync(path.join(projectRoot, file), path.join(outDir, file));
}

// 3. Tasinabilir Node.js calisma zamanini (node.exe) gom -> hedef PC'de hicbir kurulum gerekmez!
const nodeSrc = process.execPath;
const nodeDest = path.join(outDir, 'runtime', 'node.exe');
fs.copyFileSync(nodeSrc, nodeDest);

// 4. Kullanma kilavuzu
const guide = `NANO METAL VIEWER — TASINABILIR (OFFLINE) SURUM
Gelistirici: https://github.com/AutoPyloter
====================================================================

1) OFFLINE CALISMA:
   Bu klasor %100 cevrimdisi (internetsiz) calisir.
   Hedef bilgisayarda Node.js, Python, Blender veya baska HICBIR
   programin kurulu olmasina gerek yoktur.

2) BASKA BIR BILGISAYARA TASIMA:
   "NanoMetalViewer-Portable" klasorunun tamamini USB bellek veya
   ZIP ile diger Windows bilgisayara kopyalayin (ornegin C:\\NanoMetalViewer\\).

3) CALISTIRMA:
   - "baslat.bat" veya "NanoMetalViewer.vbs" dosyasina cift tiklayin.
   - Tarayiciniz otomatik olarak acilacaktir.

4) IFC / STEP / IGES DOSYALARINI CIFT TIKLA DOGRUDAN ACMA:
   - Klasoru kalici olarak koyacaginiz yere tasidiktan sonra
     "Varsayilan_Uygulama_Yap.bat" dosyasina cift tiklayin (Yonetici izni gerekmez).
   - .ifc, .step, .stp, .iges ve .igs dosyalari Nano Metal logosuyla
     eslesir ve Masaustune "Nano Metal Viewer" kisayolu olusur.
   - Artik herhangi bir IFC, STEP veya IGES dosyasina cift tikladiginizda
     dosya dogrudan Nano Metal Viewer icinde acilir!
   - Not: Klasoru baska bir yere tasirsaniz "Varsayilan_Uygulama_Yap.bat"
     dosyasini yeni konumda tekrar calistirin.
   - Iliskilendirmeyi kaldirmak icin "Varsayilan_Kaldir.bat" calistirin.
`;

fs.writeFileSync(path.join(outDir, 'KULLANIM.txt'), guide, 'utf8');

// Toplam boyutu hesapla
function dirSize(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    total += entry.isDirectory() ? dirSize(full) : fs.statSync(full).size;
  }
  return total;
}

const totalMb = (dirSize(outDir) / (1024 * 1024)).toFixed(1);
console.log(`TAMAMLANDI! Tasinabilir paket boyutu: ${totalMb} MB`);
console.log(`Klasor: ${outDir}`);
