import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 4173;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function httpRequest(method, urlPath, bodyObj = null, timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    const payload = bodyObj ? Buffer.from(JSON.stringify(bodyObj), 'utf8') : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: PORT,
        path: urlPath,
        method,
        timeout: timeoutMs,
        headers: payload
          ? {
              'Content-Type': 'application/json; charset=utf-8',
              'Content-Length': payload.length,
            }
          : {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          try {
            resolve({ status: res.statusCode, data: JSON.parse(text) });
          } catch {
            resolve({ status: res.statusCode, data: text });
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('timeout'));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function isServerAlive() {
  try {
    const res = await httpRequest('GET', '/api/health', null, 600);
    return res.status === 200 && res.data && res.data.ok === true;
  } catch {
    return false;
  }
}

async function ensureServerRunning() {
  if (await isServerAlive()) return true;

  const serverScript = path.join(__dirname, 'server.mjs');
  const child = spawn(process.execPath, [serverScript], {
    cwd: __dirname,
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT) },
  });
  child.unref();

  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 100));
    if (await isServerAlive()) return true;
  }
  return false;
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    const child = spawn('cmd.exe', ['/c', 'start', '', url], {
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    });
    child.unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

async function main() {
  const args = process.argv.slice(2).filter((a) => a && a.trim() !== '');
  const noBrowser = args.includes('--no-browser');
  const fileArg = args.find((a) => !a.startsWith('--'));

  const ok = await ensureServerRunning();
  if (!ok) {
    console.error('Nano Metal Viewer sunucusu baslatilamadi.');
    process.exit(1);
  }

  let targetUrl = `${BASE_URL}/`;

  if (fileArg) {
    const resolved = path.resolve(fileArg);
    if (fs.existsSync(resolved)) {
      const reg = await httpRequest('POST', '/api/register-file', { path: resolved }, 3000);
      if (reg.status === 200 && reg.data?.token) {
        targetUrl = `${BASE_URL}/?open=${encodeURIComponent(reg.data.token)}`;
      }
    }
  }

  if (noBrowser) {
    console.log(targetUrl);
  } else {
    openBrowser(targetUrl);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
