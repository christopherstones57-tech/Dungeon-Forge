// Lightweight syntax check for every browser module and build script. Each file
// is parsed as an ES module by `node --check`, without running any code.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function collect(dir, ext, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collect(full, ext, out);
    else if (entry.name.endsWith(ext)) out.push(full);
  }
  return out;
}

const files = [...collect(path.join(root, 'src'), '.js'), ...collect(path.join(root, 'scripts'), '.mjs')];
const unique = [...new Set(files)];
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dungeon-forge-check-'));
let failed = 0;

unique.forEach((file, index) => {
  // A temporary .mjs copy makes Node parse every file as an ES module even
  // when the real file sits beside a CommonJS package.json.
  const tempFile = path.join(tempDir, `check-${index}.mjs`);
  fs.writeFileSync(tempFile, fs.readFileSync(file));
  const result = spawnSync(process.execPath, ['--check', tempFile], { encoding: 'utf8' });
  if (result.status !== 0) {
    failed += 1;
    console.error(`Syntax error in ${path.relative(root, file)}:\n${result.stderr || result.stdout}`);
  }
});
fs.rmSync(tempDir, { recursive: true, force: true });

if (failed) {
  console.error(`${failed} file(s) failed the syntax check.`);
  process.exit(1);
}
console.log(`Syntax OK: ${unique.length} files checked.`);
