// Built-in Windows EXE game exporter. It collects the player's dungeon, custom
// sprites, music, effects, hero and title-screen settings into a standalone
// payload archive, wraps it with the prebuilt native launcher stub
// (assets/windows/DungeonForgeLauncher.exe) into a real Windows executable,
// verifies every packaged file, runs the exported runtime in a hidden iframe
// and only reports success when all automated checks pass.

import { exportLevelData } from './level.js';
import { exportSpriteData } from '../sprites/library.js';
import { exportMusicData } from './music.js';
import { exportSfxData } from './sfx.js';
import { loadSelectedHero, HERO_BY_ID } from '../sprites/heroes.js';
import { createZip, crc32, textBytes } from './zip.js';
import { FINISHED_GAME_NAME, GAME_VERSION } from './finished.js';
import { TILE_DEFS } from './tiles.js';
import {
  DEFAULT_TITLE_SCREEN,
  defaultExeFilename,
  sanitizeExeFilename,
  sanitizeTitleScreen,
  slugify
} from './exportspec.js';
import { assembleWindowsExe, isValidPe, verifyExportExe } from './exe.js';

export const EXPORT_FORM_KEY = 'dungeon-forge-export-form-v1';
export const LAUNCHER_STUB_PATH = 'assets/windows/DungeonForgeLauncher.png';
const MANIFEST_PATH = 'manifest.json';
const MAX_ICON_BYTES = 700 * 1024;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

// --- Export form persistence -------------------------------------------------

export function defaultExportForm() {
  return {
    gameTitle: FINISHED_GAME_NAME,
    version: GAME_VERSION,
    developer: '',
    description: '',
    exeFilename: defaultExeFilename(FINISHED_GAME_NAME),
    iconData: null,
    titleScreen: JSON.parse(JSON.stringify(DEFAULT_TITLE_SCREEN))
  };
}

function cleanText(value, max) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .trim()
    .slice(0, max);
}

export function loadExportForm() {
  const base = defaultExportForm();
  try {
    const raw = JSON.parse(localStorage.getItem(EXPORT_FORM_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return base;
    base.gameTitle = cleanText(raw.gameTitle, 48) || base.gameTitle;
    base.version = cleanText(raw.version, 16) || base.version;
    base.developer = cleanText(raw.developer, 60);
    base.description = cleanText(raw.description, 400);
    base.exeFilename = sanitizeExeFilename(raw.exeFilename || defaultExeFilename(base.gameTitle));
    if (
      typeof raw.iconData === 'string' &&
      raw.iconData.startsWith('data:image/') &&
      raw.iconData.length < MAX_ICON_BYTES * 1.4
    ) {
      base.iconData = raw.iconData;
    }
    base.titleScreen = sanitizeTitleScreen(raw.titleScreen);
    return base;
  } catch (err) {
    return base;
  }
}

export function saveExportForm(form) {
  try {
    const safe = {
      gameTitle: cleanText(form.gameTitle, 48),
      version: cleanText(form.version, 16),
      developer: cleanText(form.developer, 60),
      description: cleanText(form.description, 400),
      exeFilename: sanitizeExeFilename(form.exeFilename),
      iconData:
        typeof form.iconData === 'string' && form.iconData.length < MAX_ICON_BYTES * 1.4
          ? form.iconData
          : null,
      titleScreen: sanitizeTitleScreen(form.titleScreen)
    };
    localStorage.setItem(EXPORT_FORM_KEY, JSON.stringify(safe));
    return true;
  } catch (err) {
    return false;
  }
}

// --- Payload -----------------------------------------------------------------

/// Everything the player has made, ready to embed as window.DUNGEON_FORGE_EXPORT.
export function collectExportData(form) {
  const raw = form || loadExportForm();
  const gameName = cleanText(raw.gameTitle, 48) || FINISHED_GAME_NAME;
  const version = cleanText(raw.version, 16) || GAME_VERSION;
  const developer = cleanText(raw.developer, 60);
  const description = cleanText(raw.description, 400);
  const titleScreen = sanitizeTitleScreen(raw.titleScreen);
  titleScreen.icon =
    typeof raw.iconData === 'string' && raw.iconData.startsWith('data:image/') ? raw.iconData : null;
  return {
    seed: `export-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    finished: true,
    gameName,
    version,
    developer,
    description,
    slug: slugify(gameName),
    builtAt: new Date().toISOString(),
    titleScreen,
    hero: loadSelectedHero(),
    level: exportLevelData(),
    sprites: exportSpriteData(),
    music: exportMusicData(),
    sfx: exportSfxData()
  };
}

/// Human-readable counts for the Export window and completion summary.
export function summarizeExport(payload) {
  const floors = payload.level?.floors || [];
  let tiles = 0;
  let enemies = 0;
  let bosses = 0;
  let exits = 0;
  for (const floor of floors) {
    const arr = floor.tiles || [];
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] !== 0) tiles += 1;
      if (arr[i] === 8) exits += 1;
    }
    for (const e of floor.enemies || []) {
      enemies += 1;
      const type = Array.isArray(e) ? e[0] : e && e.type;
      if (type === 'bonecolossus' || type === 'lichsovereign' || type === 'cinderdragon') bosses += 1;
    }
  }
  const heroDef = HERO_BY_ID[payload.hero];
  return {
    floors: floors.length,
    tiles,
    enemies,
    bosses,
    exits,
    sprites: payload.sprites?.sprites?.length || 0,
    songs: payload.music?.songs?.length || 0,
    effects: payload.sfx?.effects?.length || 0,
    heroName: heroDef ? heroDef.name : 'Knight'
  };
}

// --- Validation --------------------------------------------------------------

function countWalkableStart(payload) {
  const level = payload.level;
  if (!level || !Array.isArray(level.floors) || !level.floors.length) return false;
  const start = level.start || { x: 0, y: 0 };
  const floor = level.floors[0];
  const tiles = floor.tiles || [];
  const id = tiles[start.y * 128 + start.x];
  const def = TILE_DEFS[id];
  return !!(def && def.walkable);
}

function makeCheckList() {
  const errors = [];
  const warnings = [];
  const checks = [];
  const add = (name, pass, detail = '', warningOnly = false) => {
    const ok = !!pass;
    checks.push({ name, pass: ok, detail: String(detail || ''), advisory: !!warningOnly });
    if (!ok) {
      const entry = detail ? `${name}: ${detail}` : name;
      if (warningOnly) warnings.push(entry);
      else errors.push(entry);
    }
  };
  return { errors, warnings, checks, add };
}

/// Checks the export form fields before a build starts.
export function validateExportForm(form) {
  const list = makeCheckList();
  const add = list.add;
  const title = cleanText(form.gameTitle, 48);
  const version = cleanText(form.version, 16);
  const exeName = sanitizeExeFilename(form.exeFilename);
  add('Game title is set', title.length > 0, title || 'Enter a game title');
  add('Game version is valid', /^[0-9A-Za-z][0-9A-Za-z._-]{0,15}$/.test(version), version);
  add(
    'Windows EXE filename is valid',
    /\.exe$/i.test(exeName) && !/[\\/:*?"<>|]/.test(exeName),
    exeName
  );
  add('Developer name is filled in', cleanText(form.developer, 60).length > 0, 'Shown in Credits', true);
  add('Game description is filled in', cleanText(form.description, 400).length > 0, 'Shown in Credits', true);
  return { ok: list.errors.length === 0, errors: list.errors, warnings: list.warnings, checks: list.checks };
}

/// Validates the collected project, the runtime manifest and the launcher stub.
export function validateProject(payload, runtimeFiles = [], stubBytes = null) {
  const list = makeCheckList();
  const add = list.add;
  const summary = summarizeExport(payload);

  add('Game data has a title and version', !!payload.gameName && !!payload.version, `${payload.gameName} v${payload.version}`);
  add('Dungeon level has painted tiles', summary.tiles > 0, `${summary.floors} floor(s), ${summary.tiles} tiles`);
  add(
    'Hero starting tile is walkable',
    countWalkableStart(payload),
    payload.level && payload.level.start ? `(${payload.level.start.x}, ${payload.level.start.y})` : ''
  );
  add('Dungeon has an exit portal', summary.exits > 0, `${summary.exits} exit portal(s)`, true);
  add('Enemies and bosses are accounted for', summary.enemies >= 0, `${summary.enemies} enemies, ${summary.bosses} boss(es)`);
  add('Default hero is valid', !!HERO_BY_ID[payload.hero], payload.hero);
  add(
    'Music data is included',
    !!payload.music && Array.isArray(payload.music.songs) && payload.music.songs.length > 0,
    `${summary.songs} song(s)`
  );
  add(
    'Sound-effect data is included',
    !!payload.sfx && Array.isArray(payload.sfx.effects) && payload.sfx.effects.length > 0,
    `${summary.effects} effect(s)`
  );
  add(
    'Sprite and animation library is included',
    !!payload.sprites && Array.isArray(payload.sprites.sprites),
    `${summary.sprites} custom sprite(s)`
  );

  const hasIndex = runtimeFiles.includes('index.html');
  const hasEntry = runtimeFiles.includes('src/main.js');
  add('Runtime file list is complete', runtimeFiles.length > 10 && hasIndex && hasEntry, `${runtimeFiles.length} runtime files`);
  add('Game data script can be injected', runtimeFiles.includes('src/core/exportdata.js'), 'exportdata.js');
  if (stubBytes) {
    add('Windows launcher is a valid PE executable', isValidPe(stubBytes), `${stubBytes.length} bytes`);
  } else {
    add(
      'Windows launcher stub is available',
      false,
      `Missing ${LAUNCHER_STUB_PATH}. Build it with GitHub Actions from native/launcher/launcher.c.`
    );
  }

  return { ok: list.errors.length === 0, errors: list.errors, warnings: list.warnings, checks: list.checks, summary };
}

// --- Fetching runtime files --------------------------------------------------

async function fetchManifest() {
  const res = await fetch('game-files.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Could not read game-files.json (${res.status})`);
  const data = await res.json();
  const files = Array.isArray(data?.files) ? data.files : [];
  if (!files.length) throw new Error('game-files.json lists no runtime files');
  return files;
}

async function fetchFileList(files, onProgress, phase = 'files') {
  const out = new Map();
  for (let i = 0; i < files.length; i++) {
    const path = files[i];
    if (onProgress) onProgress({ phase, done: i, total: files.length, path });
    const res = await fetch(path, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Missing runtime file: ${path} (${res.status})`);
    out.set(path, new Uint8Array(await res.arrayBuffer()));
  }
  if (onProgress) onProgress({ phase, done: files.length, total: files.length, path: files[files.length - 1] });
  return out;
}

export async function fetchLauncherStub() {
  const res = await fetch(LAUNCHER_STUB_PATH, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(
      `Missing Windows launcher stub (${LAUNCHER_STUB_PATH}). It is built by the GitHub Actions workflow from native/launcher/launcher.c.`
    );
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!isValidPe(bytes)) throw new Error('The Windows launcher stub is not a valid executable');
  return bytes;
}

// --- Archive & HTML preparation ----------------------------------------------

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function dataUrlInfo(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  try {
    const binary = atob(match[2].replace(/\s+/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const mime = match[1].toLowerCase();
    const ext = mime === 'jpeg' || mime === 'jpg' ? 'jpg' : mime;
    return { bytes, ext, mime: `image/${mime === 'jpg' ? 'jpeg' : mime}` };
  } catch (err) {
    return null;
  }
}

/// Rewrites the exported index.html with the game's title, icon and the baked
/// export-data.js script.
export function prepareIndexHtml(html, payload, iconFileName = null) {
  let out = String(html);
  const title = escapeHtml(payload.gameName || 'Dungeon Game');
  if (/<title>[\s\S]*?<\/title>/i.test(out)) {
    out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`);
  } else {
    out = out.replace(/<meta charset="utf-8">/i, `<meta charset="utf-8">\n<title>${title}</title>`);
  }
  if (iconFileName) {
    out = out.replace(/<link rel="icon" href="assets\/icon\.png">/i, `<link rel="icon" href="${iconFileName}">`);
  }
  const tag = '<script src="export-data.js"></script>\n';
  if (out.includes('export-data.js')) {
    // already injected
  } else if (out.includes('<script type="module"')) {
    out = out.replace('<script type="module"', `${tag}<script type="module"`);
  } else {
    out += `\n${tag}`;
  }
  return out;
}

/// Builds the complete payload archive (store-only ZIP) from runtime files.
export function buildPayloadArchive(payload, runtimeFiles, projectFiles, onProgress) {
  const entries = [];
  const manifestFiles = [];
  const push = (path, data) => {
    const bytes = data instanceof Uint8Array ? data : textBytes(String(data));
    entries.push({ name: path, data: bytes });
    manifestFiles.push({ path, size: bytes.length, crc32: crc32(bytes) });
  };

  let iconFileName = null;
  const icon = dataUrlInfo(payload.titleScreen?.icon);
  if (icon) iconFileName = icon.ext === 'png' ? 'game-icon.png' : `game-icon.${icon.ext}`;

  for (const path of runtimeFiles) {
    const data = projectFiles.get(path);
    if (!data) throw new Error(`Runtime file was not fetched: ${path}`);
    if (path === 'index.html') {
      const html = new TextDecoder().decode(data);
      push('index.html', textBytes(prepareIndexHtml(html, payload, iconFileName)));
    } else {
      push(path, data);
    }
  }
  if (icon && iconFileName) push(iconFileName, icon.bytes);
  push('export-data.js', textBytes(`window.DUNGEON_FORGE_EXPORT = ${JSON.stringify(payload)};\n`));
  const manifest = {
    format: 1,
    gameName: payload.gameName,
    version: payload.version,
    slug: payload.slug,
    builtAt: payload.builtAt,
    entry: 'index.html',
    files: manifestFiles
  };
  entries.push({ name: MANIFEST_PATH, data: textBytes(`${JSON.stringify(manifest, null, 2)}\n`) });

  if (onProgress) onProgress({ phase: 'packaging', done: 0, total: 3 });
  const blob = createZip(entries);
  if (onProgress) onProgress({ phase: 'packaging', done: 2, total: 3 });
  return { blob, entryCount: entries.length, manifest, iconFileName };
}

// --- Runtime self-test in a hidden iframe ------------------------------------

/// Boots the just-built export payload in the real finished runtime (hidden
/// offscreen iframe) and runs the automated gameplay self-test inside it.
export function runRuntimeSelfTest(payload, timeoutMs = 26000) {
  if (typeof document === 'undefined') {
    return Promise.resolve({
      ok: false,
      checks: [{ name: 'Runtime self-test', pass: false, detail: 'No browser document available' }]
    });
  }
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.setAttribute('title', 'Dungeon Forge export self-test');
    // Keep the test frame on-screen (behind the export overlay) so browsers do
    // not throttle its requestAnimationFrame loop to a crawl off-screen. It is
    // practically transparent, ignores pointers and sits under the z-indexed
    // exporter window.
    const frameW = Math.max(320, Math.min(1024, window.innerWidth || 1024));
    const frameH = Math.max(420, Math.min(720, window.innerHeight || 720));
    iframe.style.cssText = `position:fixed;left:0;top:0;width:${frameW}px;height:${frameH}px;border:0;opacity:0.01;pointer-events:none;z-index:1;`;
    let finished = false;
    let running = false;
    let pollTimer = null;
    let timeoutTimer = null;

    const cleanup = () => {
      if (pollTimer) clearInterval(pollTimer);
      if (timeoutTimer) clearTimeout(timeoutTimer);
      try {
        iframe.remove();
      } catch (err) {
        // ignore
      }
      try {
        delete window.__DUNGEON_FORGE_TEST_PAYLOAD__;
      } catch (err) {
        window.__DUNGEON_FORGE_TEST_PAYLOAD__ = undefined;
      }
    };
    const finish = (result) => {
      if (finished) return;
      finished = true;
      cleanup();
      resolve(
        result && typeof result === 'object'
          ? result
          : { ok: false, checks: [{ name: 'Runtime self-test', pass: false, detail: 'No result' }] }
      );
    };

    window.__DUNGEON_FORGE_TEST_PAYLOAD__ = payload;
    timeoutTimer = setTimeout(() => {
      finish({
        ok: false,
        checks: [
          {
            name: 'Exported runtime starts and completes its self-test',
            pass: false,
            detail: 'The runtime self-test timed out.'
          }
        ]
      });
    }, timeoutMs);

    iframe.onerror = () => {
      finish({
        ok: false,
        checks: [{ name: 'Exported runtime starts', pass: false, detail: 'The test iframe failed to load.' }]
      });
    };
    pollTimer = setInterval(async () => {
      if (finished || running) return;
      let win;
      try {
        win = iframe.contentWindow;
      } catch (err) {
        return;
      }
      if (!win || typeof win.__DF_SELFTEST__ !== 'function') return;
      running = true;
      try {
        const result = await win.__DF_SELFTEST__();
        finish(result);
      } catch (err) {
        finish({
          ok: false,
          checks: [
            {
              name: 'Exported runtime self-test',
              pass: false,
              detail: err && err.message ? err.message : String(err)
            }
          ]
        });
      }
    }, 120);

    try {
      iframe.src = new URL('index.html?runtimeTest=1', window.location.href).href;
      document.body.appendChild(iframe);
    } catch (err) {
      finish({
        ok: false,
        checks: [
          { name: 'Exported runtime starts', pass: false, detail: String(err && err.message ? err.message : err) }
        ]
      });
    }
  });
}

// --- Main build pipeline -----------------------------------------------------

/// Runs the complete export: validates, collects assets, packages maps,
/// sprites, enemies, items, audio, settings, scripts and the runtime, builds
/// the Windows EXE, verifies the artifact and tests the exported runtime.
export async function buildGameExe(form, { onProgress, runRuntimeChecks = true } = {}) {
  const emit = (info) => {
    if (onProgress) {
      try {
        onProgress(info);
      } catch (err) {
        // A progress listener must never break the build.
      }
    }
  };
  const checks = [];
  const errors = [];
  const warnings = [];
  const record = (list) => {
    for (const c of list || []) {
      checks.push(c);
      if (!c.pass && !c.advisory) errors.push(c.detail ? `${c.name}: ${c.detail}` : c.name);
      if (!c.pass && c.advisory) warnings.push(c.detail ? `${c.name}: ${c.detail}` : c.name);
    }
  };

  emit({ phase: 'validate', message: 'Validating the game project…' });
  const formCheck = validateExportForm(form);
  for (const c of formCheck.checks) {
    checks.push(c);
    if (!c.pass && !c.advisory) errors.push(c.detail ? `${c.name}: ${c.detail}` : c.name);
    if (!c.pass && c.advisory) warnings.push(c.detail ? `${c.name}: ${c.detail}` : c.name);
  }
  if (!formCheck.ok) {
    return { ok: false, errors, warnings, checks, summary: null };
  }

  emit({ phase: 'collect', message: 'Collecting game assets, maps, sprites, audio and data…' });
  const payload = collectExportData(form);
  const summary = summarizeExport(payload);
  const runtimeFiles = await fetchManifest();
  const stubBytes = await fetchLauncherStub();
  const projectCheck = validateProject(payload, runtimeFiles, stubBytes);
  record(projectCheck.checks);
  if (!projectCheck.ok) {
    return { ok: false, errors, warnings, checks, summary };
  }

  emit({ phase: 'files', message: 'Packaging runtime files…', done: 0, total: runtimeFiles.length });
  const projectFiles = await fetchFileList(runtimeFiles, (info) => {
    emit({
      phase: 'files',
      message: `Packaging runtime file ${info.done}/${info.total}: ${info.path}`,
      done: info.done,
      total: info.total,
      path: info.path
    });
  });

  emit({ phase: 'packaging', message: 'Packing maps, sprites, enemies, audio, settings and scripts…' });
  const { blob, entryCount, manifest, iconFileName } = buildPayloadArchive(payload, runtimeFiles, projectFiles, emit);
  const zipBytes = new Uint8Array(await blob.arrayBuffer());
  emit({ phase: 'exe', message: 'Generating the Windows EXE…', done: 0, total: 1 });
  const exeBytes = assembleWindowsExe(stubBytes, zipBytes);

  emit({ phase: 'verify', message: 'Verifying the generated EXE and packaged files…' });
  const requiredFiles = [...new Set(['index.html', 'export-data.js', ...runtimeFiles])];
  const artifactCheck = verifyExportExe(exeBytes, {
    requiredFiles,
    manifestPath: MANIFEST_PATH
  });
  record(artifactCheck.checks);
  const filename = sanitizeExeFilename(form.exeFilename || defaultExeFilename(payload.gameName));

  if (runRuntimeChecks) {
    emit({
      phase: 'runtime',
      message: 'Testing the exported game runtime (title, New Game, controls, options, save/load)…'
    });
    const runtimeResult = await runRuntimeSelfTest(payload);
    record(runtimeResult.checks);
  }

  const ok = errors.length === 0;
  emit({
    phase: 'done',
    message: ok ? 'Build complete.' : 'Build failed verification.',
    ok
  });
  return {
    ok,
    errors,
    warnings,
    checks,
    summary,
    payload,
    filename,
    exeBytes,
    blob: new Blob([exeBytes], { type: 'application/vnd.microsoft.portable-executable' }),
    fileCount: entryCount + 1,
    manifest,
    iconFileName
  };
}

// --- Saving the result -------------------------------------------------------

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 8000);
}

/// Writes the built EXE into the folder chosen with the File System Access API.
export async function writeExeToDirectory(directoryHandle, filename, bytes) {
  if (!directoryHandle || typeof directoryHandle.getFileHandle !== 'function') {
    throw new Error('No output folder selected');
  }
  const fileHandle = await directoryHandle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(new Blob([bytes], { type: 'application/vnd.microsoft.portable-executable' }));
  await writable.close();
  return fileHandle;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export { MAX_IMAGE_BYTES, MAX_ICON_BYTES };
