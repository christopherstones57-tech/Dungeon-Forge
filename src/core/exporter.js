// Export pipeline for the Windows standalone app. The current level, custom
// sprites, music, sound effects and selected hero are collected from local
// storage, copied alongside the game's own runtime files (fetched from the
// project manifest) into an offline HTML5 build, and wrapped in a tiny Electron
// shell with .bat scripts that either launch it or package a single .exe. The
// exported build is marked finished: it boots to a locked start screen with the
// game's name and PRESS START TO PLAY, and carries no builder or studios.

import { exportLevelData } from './level.js';
import { exportSpriteData } from '../sprites/library.js';
import { exportMusicData } from './music.js';
import { exportSfxData } from './sfx.js';
import { loadSelectedHero, HERO_BY_ID } from '../sprites/heroes.js';
import { createZip, textBytes } from './zip.js';
import { FINISHED_GAME_NAME, GAME_VERSION } from './finished.js';

export const EXPORT_FILENAME = 'DungeonForge-Windows-App.zip';
const WRAPPER_DIR = 'DungeonForge-Windows';

/// Everything the player has made, ready to embed as window.DUNGEON_FORGE_EXPORT.
export function collectExportData() {
  const level = exportLevelData();
  const sprites = exportSpriteData();
  const music = exportMusicData();
  const sfx = exportSfxData();
  const hero = loadSelectedHero();
  return {
    seed: `export-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    finished: true,
    gameName: FINISHED_GAME_NAME,
    version: GAME_VERSION,
    level,
    sprites,
    music,
    sfx,
    hero
  };
}

/// Human-readable counts for the Export panel.
export function summarizeExport(payload) {
  const floors = payload.level?.floors || [];
  let tiles = 0;
  let enemies = 0;
  for (const floor of floors) {
    const arr = floor.tiles || [];
    for (let i = 0; i < arr.length; i++) if (arr[i] !== 0) tiles += 1;
    enemies += (floor.enemies || []).length;
  }
  const heroDef = HERO_BY_ID[payload.hero];
  return {
    floors: floors.length,
    tiles,
    enemies,
    sprites: payload.sprites?.sprites?.length || 0,
    songs: payload.music?.songs?.length || 0,
    effects: payload.sfx?.effects?.length || 0,
    heroName: heroDef ? heroDef.name : 'Knight'
  };
}

async function fetchManifest() {
  const res = await fetch('game-files.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Could not read the file list (${res.status})`);
  const data = await res.json();
  const files = Array.isArray(data?.files) ? data.files : [];
  if (!files.length) throw new Error('The file list is empty');
  return files;
}

async function fetchProjectFiles(files, onProgress) {
  const out = new Map();
  for (let i = 0; i < files.length; i++) {
    const path = files[i];
    if (onProgress) onProgress(i + 1, files.length, path);
    const res = await fetch(path, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Missing game file: ${path}`);
    out.set(path, new Uint8Array(await res.arrayBuffer()));
  }
  return out;
}

function injectExportScript(html) {
  const tag = '<script src="export-data.js"></script>\n';
  if (html.includes('<script type="module"')) {
    return html.replace('<script type="module"', `${tag}<script type="module"`);
  }
  return `${html}\n${tag}`;
}

// --- Electron shell templates ----------------------------------------------

function electronMainSource() {
  return `// Dungeon Forge - standalone Windows launcher.
// Serves the bundled offline game over a tiny local HTTP server (so ES modules
// load cleanly on Windows) and opens it in a game window. The server prefers a
// steady local port so saved progress in the app is kept between launches.
const { app, BrowserWindow } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const GAME_DIR = path.join(__dirname, 'game');
const BASE_PORT = 17321;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function requestHandler(req, res) {
  let rel = decodeURIComponent((req.url || '/').split('?')[0]);
  if (rel === '/' || rel === '') rel = '/index.html';
  rel = rel.replace(/^\\/+/, '');
  const filePath = path.resolve(GAME_DIR, rel);
  if (filePath !== GAME_DIR && !filePath.startsWith(GAME_DIR + path.sep)) {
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
      'Cache-Control': 'no-cache'
    });
    res.end(data);
  });
}

function listenOn(port) {
  return new Promise((resolve) => {
    const server = http.createServer(requestHandler);
    const onError = () => {
      server.removeListener('listening', onListening);
      resolve(null);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      resolve(server);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });
}

async function startServer() {
  for (let port = BASE_PORT; port < BASE_PORT + 10; port++) {
    const server = await listenOn(port);
    if (server) return server;
  }
  const fallback = await listenOn(0);
  if (!fallback) throw new Error('Could not open a local port');
  return fallback;
}

let win = null;

function openWindow(port) {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 640,
    minHeight: 420,
    backgroundColor: '#090813',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });
  if (fs.existsSync(path.join(__dirname, 'icon.png'))) {
    try {
      win.setIcon(path.join(__dirname, 'icon.png'));
    } catch (err) {
      // The window icon is optional.
    }
  }
  win.setMenuBarVisibility(false);
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    win = null;
  });
  win.loadURL('http://127.0.0.1:' + port + '/index.html');
}

app.whenReady().then(async () => {
  try {
    const server = await startServer();
    openWindow(server.address().port);
  } catch (err) {
    const { dialog } = require('electron');
    dialog.showErrorBox('Dungeon Forge', 'Could not start the local game server:\\n' + err.message);
    app.quit();
  }
  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const server = await startServer();
      openWindow(server.address().port);
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
`;
}

function wrapperPackageJson() {
  return JSON.stringify(
    {
      name: 'dungeon-forge-exported-game',
      version: '1.0.0',
      private: true,
      description: 'Standalone Windows app for your Dungeon Forge game',
      main: 'main.js',
      scripts: {
        start: 'electron .',
        dist: 'electron-builder --win portable --x64'
      },
      devDependencies: {
        electron: '^31.0.0',
        'electron-builder': '^25.1.0'
      },
      build: {
        appId: 'com.dungeonforge.exportedgame',
        productName: 'Dungeon Forge',
        artifactName: 'Dungeon Forge.exe',
        files: ['main.js', 'game/**/*', 'package.json', 'icon.png'],
        win: {
          target: ['portable']
        },
        directories: {
          output: 'dist'
        }
      }
    },
    null,
    2
  );
}

function buildExeBat() {
  return [
    '@echo off',
    'setlocal',
    'cd /d "%~dp0"',
    'where node >nul 2>nul',
    'if errorlevel 1 (',
    '  echo Node.js is required to build the exe. Download the LTS version from https://nodejs.org and run this file again.',
    '  pause',
    '  exit /b 1',
    ')',
    'if not exist node_modules (',
    '  echo Installing Electron and the packager - first build only, needs internet...',
    '  call npm install',
    '  if errorlevel 1 (',
    '    echo npm install failed. Check your internet connection and try again.',
    '    pause',
    '    exit /b 1',
    '  )',
    ')',
    'echo Building the standalone exe...',
    'call npm run dist',
    'if errorlevel 1 (',
    '  echo Build failed. Read the messages above.',
    '  pause',
    '  exit /b 1',
    ')',
    'echo Done! Your standalone exe is inside the dist folder.',
    'pause'
  ].join('\r\n');
}

function startGameBat() {
  return [
    '@echo off',
    'setlocal',
    'cd /d "%~dp0"',
    'where node >nul 2>nul',
    'if errorlevel 1 (',
    '  echo Node.js is required for this quick launcher. Install it from https://nodejs.org,',
    '  echo or run build-exe.bat on a PC with Node.js to make a true standalone exe.',
    '  pause',
    '  exit /b 1',
    ')',
    'if not exist node_modules (',
    '  echo First run - installing the app shell, needs internet...',
    '  call npm install',
    '  if errorlevel 1 (',
    '    echo npm install failed. Check your internet connection and try again.',
    '    pause',
    '    exit /b 1',
    '  )',
    ')',
    'call npm start'
  ].join('\r\n');
}

function readmeText(summary) {
  return [
    'DUNGEON FORGE - WINDOWS STANDALONE PACKAGE',
    '===========================================',
    '',
    'This folder holds your exported game as a self-contained offline build.',
    'It opens on a start screen with the game name, version, a hero picker and',
    'PRESS START TO PLAY, and runs as a complete game: there is no level builder or editor.',
    'Players can choose the Knight, Wizard, Elf or Assassin before each run.',
    '',
    'Included content:',
    `  - Level: ${summary.floors} floor(s), ${summary.tiles} painted tiles, ${summary.enemies} enemies`,
    `  - Default hero: ${summary.heroName} (players can choose another on the start screen)`,
    `  - Custom sprites: ${summary.sprites}`,
    `  - Music: ${summary.songs} song(s)`,
    `  - Sound effects: ${summary.effects}`,
    '',
    'PLAY RIGHT AWAY (quick launcher)',
    '  1. Install Node.js (LTS) from https://nodejs.org if this PC does not have it.',
    '  2. Double-click start-game.bat.',
    '     The first run downloads the Electron shell (needs internet); later runs open instantly.',
    '',
    'BUILD A SINGLE STANDALONE EXE',
    '  1. Install Node.js (LTS) from https://nodejs.org if this PC does not have it.',
    '  2. Double-click build-exe.bat.',
    '     The first build downloads Electron and the packager (needs internet).',
    '  3. When it finishes, open the "dist" folder and double-click "Dungeon Forge.exe".',
    '     That exe is fully self-contained: it needs no Node.js and no internet.',
    '',
    'WHAT IS INSIDE',
    '  game\\      the complete offline finished game: your level, sprites, music, effects and hero,',
    '              locked and played from the start screen (no builder or studios)',
    '  main.js     the Electron window that serves the game locally',
    '  package.json  app settings and build target (portable Windows exe)',
    '  build-exe.bat  packages the single portable exe into dist\\',
    '  start-game.bat  runs the game window without packaging',
    '',
    'You can copy the whole folder to any Windows PC. The exported content is',
    'baked in and cannot be edited from inside the game.',
    ''
  ].join('\r\n');
}

/// Builds the Windows app ZIP: every runtime game file plus the baked player
/// content, wrapped in the Electron launcher and .bat build scripts.
export async function buildWindowsPackage(payload, onProgress) {
  const files = await fetchManifest();
  const project = await fetchProjectFiles(files, (done, total, path) => {
    if (onProgress) onProgress({ phase: 'files', done, total, path });
  });

  const entries = [];
  const exportJs = `window.DUNGEON_FORGE_EXPORT = ${JSON.stringify(payload)};\n`;
  const prefix = `${WRAPPER_DIR}/`;

  for (const path of files) {
    const data = project.get(path);
    if (!data) continue;
    if (path === 'index.html') {
      const html = injectExportScript(new TextDecoder().decode(data));
      entries.push({ name: `${prefix}game/index.html`, data: textBytes(html) });
    } else {
      entries.push({ name: `${prefix}game/${path}`, data });
    }
  }
  entries.push({ name: `${prefix}game/export-data.js`, data: textBytes(exportJs) });

  const summary = summarizeExport(payload);
  entries.push(
    { name: `${prefix}main.js`, data: textBytes(electronMainSource()) },
    { name: `${prefix}package.json`, data: textBytes(wrapperPackageJson()) },
    { name: `${prefix}build-exe.bat`, data: textBytes(buildExeBat()) },
    { name: `${prefix}start-game.bat`, data: textBytes(startGameBat()) },
    { name: `${prefix}README.txt`, data: textBytes(readmeText(summary)) }
  );
  const icon = project.get('assets/icon.png');
  if (icon) entries.push({ name: `${prefix}icon.png`, data: icon });

  if (onProgress) onProgress({ phase: 'zip', done: 0, total: 1 });
  const blob = createZip(entries);
  return { blob, filename: EXPORT_FILENAME, fileCount: entries.length, summary };
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
