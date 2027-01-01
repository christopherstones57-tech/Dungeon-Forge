// Windows EXE assembly and verification helpers. An exported game is a real
// PE executable: a prebuilt native launcher stub (assets/windows/
// DungeonForgeLauncher.exe) with a store-only ZIP payload appended as a PE
// overlay, followed by a fixed 28-byte trailer that records the payload's
// offset, size and CRC-32. The launcher reads its own trailer, serves the
// payload over a loopback HTTP server and opens it in an app window.

import { crc32 } from './zip.js';

export const EXE_TRAILER_MAGIC = 'DFGEXE01';
export const EXE_TRAILER_SIZE = 28;

function asciiBytes(text) {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0x7f;
  return out;
}

function readU32(bytes, offset) {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function readU16(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

/// True when the bytes start with a valid Windows PE signature.
export function isValidPe(bytes) {
  if (!bytes || bytes.length < 0x40) return false;
  if (bytes[0] !== 0x4d || bytes[1] !== 0x5a) return false; // MZ
  const peOffset = readU32(bytes, 0x3c);
  if (peOffset < 0x40 || peOffset + 4 > bytes.length) return false;
  return bytes[peOffset] === 0x50 && bytes[peOffset + 1] === 0x45 && bytes[peOffset + 2] === 0 && bytes[peOffset + 3] === 0;
}

/// PE machine type (0x8664 = x64, 0x14c = x86) or null when unreadable.
export function peMachine(bytes) {
  if (!isValidPe(bytes)) return null;
  const peOffset = readU32(bytes, 0x3c);
  if (peOffset + 6 > bytes.length) return null;
  return readU16(bytes, peOffset + 4);
}

/// Appends the ZIP payload and its trailer to the launcher stub.
export function assembleWindowsExe(stubBytes, zipBytes) {
  if (!isValidPe(stubBytes)) throw new Error('Windows launcher stub is not a valid executable');
  if (!zipBytes || zipBytes.length < 22) throw new Error('Game payload archive is empty');
  const trailer = new Uint8Array(EXE_TRAILER_SIZE);
  trailer.set(asciiBytes(EXE_TRAILER_MAGIC), 0);
  const view = new DataView(trailer.buffer);
  view.setBigUint64(8, BigInt(stubBytes.length), true);
  view.setBigUint64(16, BigInt(zipBytes.length), true);
  view.setUint32(24, crc32(zipBytes), true);
  const out = new Uint8Array(stubBytes.length + zipBytes.length + EXE_TRAILER_SIZE);
  out.set(stubBytes, 0);
  out.set(zipBytes, stubBytes.length);
  out.set(trailer, stubBytes.length + zipBytes.length);
  return out;
}

/// Reads and validates the trailer and returns the embedded payload archive.
export function extractExePayload(exeBytes) {
  if (!exeBytes || exeBytes.length < EXE_TRAILER_SIZE) throw new Error('EXE is too small');
  const start = exeBytes.length - EXE_TRAILER_SIZE;
  let magic = '';
  for (let i = 0; i < 8; i++) magic += String.fromCharCode(exeBytes[start + i]);
  if (magic !== EXE_TRAILER_MAGIC) throw new Error('EXE payload trailer is missing');
  const view = new DataView(exeBytes.buffer, exeBytes.byteOffset + start, EXE_TRAILER_SIZE);
  const zipOffset = Number(view.getBigUint64(8, true));
  const zipSize = Number(view.getBigUint64(16, true));
  const storedCrc = view.getUint32(24, true);
  if (zipOffset + zipSize + EXE_TRAILER_SIZE !== exeBytes.length) {
    throw new Error('EXE payload size does not match the file');
  }
  const zipBytes = exeBytes.subarray(zipOffset, zipOffset + zipSize);
  const actualCrc = crc32(zipBytes);
  if (actualCrc !== storedCrc) throw new Error('EXE payload checksum mismatch');
  return { zipOffset, zipSize, zipBytes, crc32: storedCrc };
}

/// Parses a store-only ZIP (the format createZip writes) straight from bytes,
/// verifying every local/central header and CRC-32 checksum. Returns a map of
/// path -> { data, crc32, size }.
export function readStoredZip(zipBytes) {
  if (!zipBytes || zipBytes.length < 22) throw new Error('ZIP archive is empty');
  const bytes = zipBytes;
  const u16 = (o) => readU16(bytes, o);
  const u32 = (o) => readU32(bytes, o);

  let eocd = -1;
  const minPos = Math.max(0, bytes.length - 22 - 65535);
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (u32(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP end-of-central-directory record is missing');
  const total = u16(eocd + 10);
  const cdSize = u32(eocd + 12);
  const cdOffset = u32(eocd + 16);
  if (cdOffset + cdSize > bytes.length) throw new Error('ZIP central directory is out of range');

  const decoder = new TextDecoder();
  const entries = new Map();
  let p = cdOffset;
  for (let i = 0; i < total; i++) {
    if (u32(p) !== 0x02014b50) throw new Error(`Bad central directory entry ${i}`);
    const method = u16(p + 10);
    const expectedCrc = u32(p + 16);
    const compSize = u32(p + 20);
    const uncompSize = u32(p + 24);
    const nameLen = u16(p + 28);
    const extraLen = u16(p + 30);
    const commentLen = u16(p + 32);
    const localOffset = u32(p + 42);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (method !== 0) throw new Error(`Entry ${name} uses unsupported compression method ${method}`);
    if (u32(localOffset) !== 0x04034b50) throw new Error(`Bad local header for ${name}`);
    const lNameLen = u16(localOffset + 26);
    const lExtraLen = u16(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > bytes.length) throw new Error(`Entry ${name} runs past the end of the archive`);
    const data = bytes.subarray(dataStart, dataEnd);
    if (data.length !== uncompSize) throw new Error(`Size mismatch for ${name}`);
    const actualCrc = crc32(data);
    if (actualCrc !== expectedCrc) throw new Error(`CRC mismatch for ${name}`);
    entries.set(name, { data, crc32: expectedCrc, size: uncompSize });
  }
  return entries;
}

/// Full verification of an assembled Windows game EXE: PE headers, trailer,
/// payload archive, required runtime files, manifest and baked game data.
export function verifyExportExe(exeBytes, { requiredFiles = [], manifestPath = 'manifest.json' } = {}) {
  const errors = [];
  const checks = [];
  const add = (name, pass, detail = '') => {
    checks.push({ name, pass: !!pass, detail: String(detail || '') });
    if (!pass) errors.push(detail ? `${name}: ${detail}` : name);
  };

  const peOk = isValidPe(exeBytes);
  add('EXE file generated with valid Windows PE headers', peOk, peOk ? `machine 0x${(peMachine(exeBytes) || 0).toString(16)}` : 'missing MZ/PE signature');

  let payload = null;
  let entries = null;
  if (peOk) {
    try {
      const extracted = extractExePayload(exeBytes);
      add('Embedded game payload found and checksum verified', true, `${extracted.zipSize} bytes`);
      entries = readStoredZip(extracted.zipBytes);
      add('Game payload archive is intact', entries.size > 0, `${entries.size} files`);
    } catch (err) {
      add('Embedded game payload found and checksum verified', false, err && err.message ? err.message : String(err));
    }
  }

  if (entries) {
    const missing = requiredFiles.filter((path) => !entries.has(path));
    add('All runtime files are packaged', missing.length === 0, missing.length ? `missing ${missing.slice(0, 5).join(', ')}` : `${requiredFiles.length} files`);
    add('Game data file export-data.js is included', entries.has('export-data.js'), 'export-data.js');
    if (entries.has('export-data.js')) {
      try {
        const text = new TextDecoder().decode(entries.get('export-data.js').data);
        const match = text.match(/window\.DUNGEON_FORGE_EXPORT\s*=\s*([\s\S]*);\s*$/);
        if (!match) throw new Error('Export payload marker not found');
        payload = JSON.parse(match[1]);
        add('Baked game data parses correctly', true, payload.gameName || '');
      } catch (err) {
        add('Baked game data parses correctly', false, err && err.message ? err.message : String(err));
      }
    }
    if (entries.has(manifestPath)) {
      try {
        const manifest = JSON.parse(new TextDecoder().decode(entries.get(manifestPath).data));
        const files = Array.isArray(manifest.files) ? manifest.files : [];
        let bad = 0;
        for (const item of files) {
          const entry = entries.get(item.path);
          if (!entry || entry.size !== item.size || entry.crc32 !== item.crc32) bad += 1;
        }
        add('Payload manifest matches every packaged file', files.length > 0 && bad === 0, `${files.length} files listed`);
      } catch (err) {
        add('Payload manifest matches every packaged file', false, err && err.message ? err.message : String(err));
      }
    } else {
      add('Payload manifest matches every packaged file', false, 'manifest.json missing');
    }
  }

  if (payload) {
    const floors = payload.level && Array.isArray(payload.level.floors) ? payload.level.floors : [];
    const floor0 = floors[0];
    const tilesOk = !!floor0 && Array.isArray(floor0.tiles) && floor0.tiles.length === 128 * 128;
    add('Dungeon maps and levels are packaged', floors.length > 0 && tilesOk, `${floors.length} floor(s)`);
    add('Player settings and hero are packaged', typeof payload.hero === 'string' && !!payload.titleScreen, `hero ${payload.hero}`);
    const musicSongs = payload.music && Array.isArray(payload.music.songs) ? payload.music.songs.length : 0;
    const sfxEffects = payload.sfx && Array.isArray(payload.sfx.effects) ? payload.sfx.effects.length : 0;
    add('Music and sound effects are packaged', musicSongs > 0 && sfxEffects > 0, `${musicSongs} songs, ${sfxEffects} effects`);
    const sprites = payload.sprites && Array.isArray(payload.sprites.sprites) ? payload.sprites.sprites.length : 0;
    add('Custom sprites and animations are packaged', !!payload.sprites, `${sprites} custom sprites`);
  }

  const ok = errors.length === 0;
  return { ok, errors, checks, payload, entryCount: entries ? entries.size : 0 };
}
