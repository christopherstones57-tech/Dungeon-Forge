// Integration test for the native Windows launcher stub. Builds a tiny test
// EXE (stub + store-only ZIP payload + trailer), runs its --selftest mode and
// starts --serve-only to check real HTTP file serving and the AppData save API
// from Node. Used by the Windows GitHub Actions job.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createZip, crc32, textBytes } from '../src/core/zip.js';
import { assembleWindowsExe, verifyExportExe } from '../src/core/exe.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stubPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(root, 'assets', 'windows', 'DungeonForgeLauncher.bin');

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(stubPath)) fail(`Launcher stub not found at ${stubPath}`);
const stub = new Uint8Array(fs.readFileSync(stubPath));
if (stub[0] !== 0x4d || stub[1] !== 0x5a) fail('Launcher stub does not start with MZ');

const payload = {
  seed: 'launcher-test',
  finished: true,
  gameName: 'Launcher Test',
  version: '1.0.0',
  developer: 'CI',
  description: 'Launcher integration test',
  slug: 'launcher-test',
  titleScreen: {
    background: { type: 'preset', value: 'dungeon' },
    logo: { type: 'text', value: null },
    menuFont: 'serif',
    colors: { primary: '#ffe08a', accent: '#f4b942', bg: '#090813', panel: '#171329', text: '#f3efe6' },
    colorPreset: 'gold',
    music: 'default',
    buttonStyle: 'rounded',
    icon: null
  },
  hero: 'knight',
  level: { version: 2, width: 128, height: 128, floorCount: 1, start: { x: 30, y: 70 }, floors: [{ tiles: new Array(128 * 128).fill(1), props: [], enemies: [], lifts: [] }] },
  sprites: { version: 1, sprites: [] },
  music: { version: 1, songs: [{ id: 'm1' }], menuThemeId: 'm1' },
  sfx: { version: 1, effects: [{ id: 's1' }], assignments: {} }
};

const files = [
  { name: 'index.html', data: '<!doctype html><title>Launcher Test</title><div>DF-TEST-INDEX</div>' },
  { name: 'app.js', data: 'console.log("DF-TEST-APP");' },
  { name: 'export-data.js', data: `window.DUNGEON_FORGE_EXPORT = ${JSON.stringify(payload)};\n` }
];
const manifest = {
  format: 1,
  gameName: payload.gameName,
  version: payload.version,
  files: files.map((f) => {
    const bytes = textBytes(String(f.data));
    return { path: f.name, size: bytes.length, crc32: crc32(bytes) };
  })
};
const entries = files.map((f) => ({ name: f.name, data: textBytes(String(f.data)) }));
entries.push({ name: 'manifest.json', data: textBytes(JSON.stringify(manifest)) });

const zipBlob = createZip(entries);
const zipBytes = new Uint8Array(await zipBlob.arrayBuffer());
const exeBytes = assembleWindowsExe(stub, zipBytes);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dungeon-forge-launcher-'));
const exePath = path.join(tmpDir, 'LauncherTest.exe');
fs.writeFileSync(exePath, exeBytes);

const verification = verifyExportExe(exeBytes, {
  requiredFiles: ['index.html', 'export-data.js', 'app.js'],
  manifestPath: 'manifest.json'
});
if (!verification.ok) fail(`Exported EXE verification failed: ${verification.errors.join('; ')}`);
console.log(`Assembled test EXE: ${exeBytes.length} bytes, ${verification.entryCount} archived files`);

// 1) Built-in --selftest mode (HTTP server + AppData save API).
const resultPath = path.join(tmpDir, 'selftest.txt');
const selftest = spawnSync(exePath, ['--selftest', resultPath], { timeout: 30000 });
const report = fs.existsSync(resultPath) ? fs.readFileSync(resultPath, 'utf8') : '';
console.log(report.trim());
if (selftest.status !== 0 || !report.includes('RESULT: PASS')) {
  fail(`--selftest failed (exit ${selftest.status}${selftest.error ? `, ${selftest.error.message}` : ''})`);
}
console.log('PASS: native launcher self-test');

// 2) --serve-only mode driven from Node over real HTTP.
const portFile = path.join(tmpDir, 'port.txt');
const quitFile = path.join(tmpDir, 'quit.txt');
const child = spawn(exePath, ['--serve-only', portFile, quitFile], { stdio: 'ignore' });
let exited = false;
let exitCode = null;
child.on('exit', (code) => {
  exited = true;
  exitCode = code;
});

async function waitForPort() {
  for (let i = 0; i < 150; i++) {
    if (fs.existsSync(portFile)) {
      const port = Number(fs.readFileSync(portFile, 'utf8').trim());
      if (Number.isInteger(port) && port > 0) return port;
    }
    if (exited) throw new Error(`serve-only exited early with code ${exitCode}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('serve-only did not write its port file');
}

function request(port, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, method, path: urlPath, headers: body ? { 'Content-Length': Buffer.byteLength(body) } : {} },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () =>
          resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') })
        );
      }
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

try {
  const port = await waitForPort();
  console.log(`serve-only listening on 127.0.0.1:${port}`);
  const index = await request(port, 'GET', '/index.html');
  if (index.status !== 200 || !index.body.includes('DF-TEST-INDEX')) fail('serve-only index.html failed');
  if (!String(index.headers['content-type'] || '').startsWith('text/html')) fail('index.html MIME type wrong');
  const js = await request(port, 'GET', '/app.js');
  if (js.status !== 200 || !String(js.headers['content-type'] || '').includes('text/javascript')) {
    fail('app.js MIME type is not text/javascript');
  }
  const ping = await request(port, 'GET', '/__api/ping');
  const pingJson = JSON.parse(ping.body);
  if (pingJson.native !== true) fail('ping did not report native launcher');
  const saved = await request(port, 'POST', '/__api/save?key=roundtrip', '{"hello":"world"}');
  if (saved.status !== 200) fail('save API failed');
  const loaded = await request(port, 'GET', '/__api/load?key=roundtrip');
  if (loaded.status !== 200 || loaded.body !== '{"hello":"world"}') fail('load API did not return saved data');
  const deleted = await request(port, 'POST', '/__api/delete?key=roundtrip', '');
  if (deleted.status !== 200) fail('delete API failed');
  const gone = await request(port, 'GET', '/__api/load?key=roundtrip');
  if (gone.status !== 404) fail('deleted save was still readable');
  fs.writeFileSync(quitFile, 'quit');
  for (let i = 0; i < 100 && !exited; i++) await new Promise((r) => setTimeout(r, 100));
  if (!exited) {
    child.kill();
    fail('serve-only did not exit after quit file was written');
  }
  if (exitCode !== 0) fail(`serve-only exited with code ${exitCode}`);
  console.log('PASS: native launcher HTTP server, save API and clean exit');
} catch (err) {
  if (!exited) child.kill();
  fail(err && err.message ? err.message : String(err));
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
