import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ifc': 'text/plain; charset=utf-8',
  '.step': 'text/plain; charset=utf-8',
  '.stp': 'text/plain; charset=utf-8',
  '.iges': 'text/plain; charset=utf-8',
  '.igs': 'text/plain; charset=utf-8',
  '.brep': 'text/plain; charset=utf-8',
  '.skp': 'application/octet-stream',
};

const ALLOWED_CAD_EXTS = new Set(['.ifc', '.step', '.stp', '.iges', '.igs', '.brep', '.skp']);
const registeredFiles = new Map(); // token -> { filePath, fileName, createdAt }

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('HATA: dist klasoru bulunamadi. Once "npm run build" calistirin.');
  process.exit(1);
}

function registerLocalFile(rawPath) {
  const resolved = path.resolve(rawPath);
  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_CAD_EXTS.has(ext)) {
    throw new Error(`Desteklenmeyen uzanti: ${ext}`);
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error(`Dosya bulunamadi: ${resolved}`);
  }

  // Eski tokenlari temizle (son 30 dosya tut)
  if (registeredFiles.size > 30) {
    const oldestKey = registeredFiles.keys().next().value;
    if (oldestKey) registeredFiles.delete(oldestKey);
  }

  const token = crypto.randomBytes(12).toString('hex');
  const fileName = path.basename(resolved);
  registeredFiles.set(token, {
    filePath: resolved,
    fileName,
    createdAt: Date.now(),
  });
  return { token, fileName };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 64 * 1024) {
        reject(new Error('Istek cok buyuk'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url || '/', 'http://127.0.0.1');
  const pathname = decodeURIComponent(parsedUrl.pathname);

  // Saglik kontrolu
  if (pathname === '/api/health' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, app: 'Nano Metal Viewer', pid: process.pid }));
    return;
  }

  // Yerel CLI'dan acilacak dosyayi kaydet
  if (pathname === '/api/register-file' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      if (!body.path || typeof body.path !== 'string') {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'path alani gerekli' }));
        return;
      }
      const info = registerLocalFile(body.path);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(info));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
    }
    return;
  }

  // Kayitli dosyayi token ile tarayiciya sun
  if (pathname === '/api/file' && req.method === 'GET') {
    const token = parsedUrl.searchParams.get('token') || '';
    const entry = registeredFiles.get(token);
    if (!entry || !fs.existsSync(entry.filePath)) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Dosya bulunamadi veya oturum suresi doldu' }));
      return;
    }
    const stat = fs.statSync(entry.filePath);
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': stat.size,
      'X-File-Name': encodeURIComponent(entry.fileName),
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(entry.filePath).pipe(res);
    return;
  }

  // Statik uygulama dosyalari (dist/)
  let filePath = path.join(distDir, pathname === '/' ? 'index.html' : pathname);
  if (!filePath.startsWith(distDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': ext === '.wasm' ? 'public, max-age=86400' : 'no-cache',
  });

  fs.createReadStream(filePath).pipe(res);
});

const basePort = Number(process.env.PORT) || 4173;
const allowLan = process.argv.includes('--lan') || process.env.HOST === '0.0.0.0';
const bindHost = allowLan ? '0.0.0.0' : (process.env.HOST || '127.0.0.1');

function getLanIps() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

function listenOn(port) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && port < basePort + 20) {
      listenOn(port + 1);
    } else {
      console.error('Sunucu baslatilamadi:', err);
      process.exit(1);
    }
  });

  server.listen(port, bindHost, () => {
    console.log(`Nano Metal Viewer hazir: http://127.0.0.1:${port}`);
    if (allowLan) {
      const ips = getLanIps();
      for (const ip of ips) {
        console.log(`Telefon / Tablet (Ayni Wi-Fi): http://${ip}:${port}`);
      }
    }
    console.log('Kapatmak icin Ctrl+C tuslarina basin veya bu pencereyi kapatin.');
  });
}

listenOn(basePort);
