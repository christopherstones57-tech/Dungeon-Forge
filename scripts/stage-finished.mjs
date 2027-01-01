// Stages a finished (locked, player-only) Dungeon Forge build into a folder:
// copies every runtime file listed in game-files.json, bakes the sample dungeon
// and built-in libraries into export-data.js, and adds its script tag to
// index.html before the module entry point. The staged build boots straight to
// the title screen with the game name, version, hero picker and PRESS START TO
// PLAY — no builder, studios, music maker, SFX maker or export panel.
//
// Usage: node scripts/stage-finished.mjs <output-folder>

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSampleLevel, levelSaveData } from '../src/core/level.js';
import { spriteLibraryData } from '../src/sprites/library.js';
import { loadMusicLibrary, musicLibraryData } from '../src/core/music.js';
import { starterSfxLibrary, sfxLibraryData } from '../src/core/sfx.js';
import { FINISHED_GAME_NAME } from '../src/core/finished.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = process.argv[2];
if (!target) {
  console.error('Usage: node scripts/stage-finished.mjs <output-folder>');
  process.exit(1);
}
const outDir = path.resolve(process.cwd(), target);
if (outDir === root) {
  console.error('Refusing to stage into the project root itself.');
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'game-files.json'), 'utf8'));
const files = Array.isArray(manifest.files) ? manifest.files : [];
if (!files.length) {
  console.error('game-files.json has no runtime files.');
  process.exit(1);
}
const meta = JSON.parse(fs.readFileSync(path.join(root, 'game.json'), 'utf8'));
const gameName = (meta.name || FINISHED_GAME_NAME).trim() || FINISHED_GAME_NAME;
const version = meta.version || '0.0.0';

const payload = {
  seed: `release-${version}`,
  finished: true,
  gameName,
  version,
  developer: 'Dungeon Forge',
  description: 'A handcrafted dungeon adventure.',
  slug: 'dungeon-forge',
  level: levelSaveData(createSampleLevel()),
  sprites: spriteLibraryData({ sprites: [], custom: [] }),
  music: musicLibraryData(loadMusicLibrary()),
  sfx: sfxLibraryData(starterSfxLibrary()),
  hero: 'knight'
};

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const rel of files) {
  const src = path.join(root, rel);
  if (!fs.existsSync(src)) {
    console.error(`Missing runtime file: ${rel}`);
    process.exit(1);
  }
  const dest = path.join(outDir, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

const htmlPath = path.join(outDir, 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const tag = '<script src="export-data.js"></script>\n';
if (!html.includes('export-data.js')) {
  if (html.includes('<script type="module"')) {
    html = html.replace('<script type="module"', `${tag}<script type="module"`);
  } else {
    html = `${html}\n${tag}`;
  }
  fs.writeFileSync(htmlPath, html);
}
fs.writeFileSync(
  path.join(outDir, 'export-data.js'),
  `window.DUNGEON_FORGE_EXPORT = ${JSON.stringify(payload)};\n`
);

console.log(
  `Staged finished game "${gameName}" v${version} in ${path.relative(process.cwd(), outDir) || '.'} ` +
    `(${files.length} runtime files + export-data.js)`
);
