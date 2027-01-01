// CI runtime test: serves a staged finished Dungeon Forge build over HTTP and
// runs the real exported runtime in headless Chromium via Playwright. It calls
// the same window.__DF_SELFTEST__() routine the exporter runs in its hidden
// iframe, which drives the title screen, options, New Game, dungeon loading,
// controls, save/load, pause menu and exit paths.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const siteDir = path.resolve(process.argv[2] || path.join(root, 'build', 'finished'));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

if (!fs.existsSync(path.join(siteDir, 'index.html'))) {
  console.error(`No finished build at ${siteDir}`);
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const filePath = path.resolve(siteDir, rel);
  if (!filePath.startsWith(siteDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(data);
  });
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;
console.log(`Serving finished build at ${baseUrl}`);

const browser = await chromium.launch({ headless: true });
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 720 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err && err.message ? err.message : err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log(`[browser console] ${msg.text()}`);
  });
  await page.goto(`${baseUrl}/index.html?runtimeTest=1`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => typeof window.__DF_SELFTEST__ === 'function', null, { timeout: 30000 });
  const result = await page.evaluate(() => window.__DF_SELFTEST__());
  console.log(JSON.stringify(result, null, 2));
  if (!result || !result.ok) {
    failed = true;
    console.error('Runtime self-test reported failures.');
  }
  if (errors.length) {
    console.error(`Page errors: ${errors.join(' | ')}`);
    failed = true;
  }
  if (!failed) console.log(`PASS: exported runtime self-test (${result.checks.length} checks)`);
} catch (err) {
  failed = true;
  console.error(`Runtime test error: ${err && err.stack ? err.stack : err}`);
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
