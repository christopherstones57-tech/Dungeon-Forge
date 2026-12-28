// The local sprite library behind the Sprite Studio: custom four-frame 24×24
// sprites drawn in the game, kept in localStorage and turned into canvas
// textures on demand for the studio preview, the level editor and Play mode.

import { isFinishedGame, finishedField } from '../core/finished.js';

export const SPRITE_SIZE = 24;
export const PIXELS = SPRITE_SIZE * SPRITE_SIZE;
export const FRAME_COUNT = 4;
export const STORAGE_KEY = 'dungeon-forge-sprites-v1';

export const KINDS = [
  { id: 'hero', label: 'Hero', icon: 'shield' },
  { id: 'enemy', label: 'Enemy', icon: 'skull' },
  { id: 'prop', label: 'Prop', icon: 'sparkles' },
  { id: 'block', label: 'Block', icon: 'box' }
];

// The dungeon palette offered by the studio: outline, metals, earth, gold,
// fire, blood, cloth, slime and skin. Any other colour comes from the mixer.
export const DUNGEON_COLORS = [
  0x0b0c1a, 0x2c334a, 0x525a7b, 0x93a1c4, 0xffffff,
  0x4d2f1e, 0x8d5a34, 0xf0b23f, 0xffe08a, 0xff6a2b,
  0xe45757, 0x2f45b8, 0x35e08f, 0xe0a678
];

export function kindInfo(id) {
  return KINDS.find((k) => k.id === id) || KINDS[0];
}

/// How a custom sprite of each kind stands in the world: its scale, how far
/// its feet sit below the tile centre (in world pixels) and whether it blocks
/// movement. Heroes and enemies are drawn at double size so they read clearly
/// against the 64×32 tiles.
export function placementFor(kind) {
  if (kind === 'block') return { scale: 2, offsetY: 14, solid: true };
  if (kind === 'prop') return { scale: 1, offsetY: 6, solid: false };
  return { scale: 2, offsetY: 5, solid: false };
}

export function emptyFrame() {
  return new Int32Array(PIXELS).fill(-1);
}

export function createFrameSet() {
  return [emptyFrame(), emptyFrame(), emptyFrame(), emptyFrame()];
}

export function makeId() {
  return `s${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export function nextSpriteName(lib, kind) {
  const label = kindInfo(kind).label;
  const used = new Set(lib.sprites.map((s) => s.name));
  let n = 1;
  while (used.has(`${label} ${n}`)) n++;
  return `${label} ${n}`;
}

export function findSprite(lib, id) {
  if (!id) return null;
  return lib.sprites.find((s) => s.id === id) || null;
}

// --- Persistence ------------------------------------------------------------

function hashFrame(frame) {
  let h = 2166136261;
  for (let i = 0; i < frame.length; i++) {
    h ^= frame[i] + 2;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function encodeFrames(frames) {
  const colors = [];
  const lookup = new Map();
  const encoded = [];
  for (const frame of frames) {
    let str = '';
    for (let i = 0; i < PIXELS; i++) {
      const c = frame[i];
      if (c < 0) {
        str += '0000';
        continue;
      }
      let idx = lookup.get(c);
      if (idx === undefined) {
        idx = colors.length + 1;
        lookup.set(c, idx);
        colors.push(c);
      }
      str += idx.toString(16).padStart(4, '0');
    }
    encoded.push(str);
  }
  return { colors, frames: encoded };
}

export function decodeSprite(data) {
  const colors = Array.isArray(data?.colors) ? data.colors : [];
  const frames = [];
  for (let f = 0; f < FRAME_COUNT; f++) {
    const frame = emptyFrame();
    const str = typeof data?.frames?.[f] === 'string' ? data.frames[f] : '';
    for (let i = 0; i < PIXELS; i++) {
      const idx = parseInt(str.slice(i * 4, i * 4 + 4), 16);
      if (idx > 0 && idx <= colors.length) frame[i] = colors[idx - 1];
    }
    frames.push(frame);
  }
  return {
    id: String(data?.id ?? makeId()),
    name: String(data?.name ?? 'Sprite'),
    kind: KINDS.some((k) => k.id === data?.kind) ? data.kind : 'hero',
    hero: typeof data?.hero === 'string' && data.hero ? data.hero : null,
    frames
  };
}

function emptyLibrary() {
  return { sprites: [], custom: [] };
}

function libraryFromData(data) {
  const lib = emptyLibrary();
  if (Array.isArray(data?.sprites)) {
    for (const entry of data.sprites) {
      if (!entry || typeof entry.id !== 'string') continue;
      lib.sprites.push(decodeSprite(entry));
    }
  }
  if (Array.isArray(data?.custom)) {
    lib.custom = data.custom.filter((c) => Number.isInteger(c)).slice(0, 4);
  }
  return lib;
}

export function loadLibrary() {
  // A finished game reads its baked library, never an editable local save.
  if (isFinishedGame()) {
    try {
      return libraryFromData(finishedField('sprites'));
    } catch (err) {
      return emptyLibrary();
    }
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyLibrary();
    return libraryFromData(JSON.parse(raw));
  } catch (err) {
    // Private browsing or full storage: the studio still works for this session.
  }
  return emptyLibrary();
}

/// The plain JSON form of the sprite library, ready to store or export.
export function spriteLibraryData(lib) {
  return {
    version: 1,
    sprites: lib.sprites.map((sprite) => ({
      id: sprite.id,
      name: sprite.name,
      kind: sprite.kind,
      hero: sprite.hero || null,
      ...encodeFrames(sprite.frames)
    })),
    custom: (lib.custom || []).slice(0, 4)
  };
}

export function saveLibrary(lib) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(spriteLibraryData(lib)));
    return true;
  } catch (err) {
    return false;
  }
}

/// Everything stored about custom sprites, for the export panel.
export function exportSpriteData() {
  return spriteLibraryData(loadLibrary());
}

// --- Textures ---------------------------------------------------------------

export function spriteKeys(id) {
  const keys = [];
  for (let f = 0; f < FRAME_COUNT; f++) keys.push(`custom-${id}-${f}`);
  return keys;
}

export function drawFrame(ctx, frame) {
  for (let y = 0; y < SPRITE_SIZE; y++) {
    for (let x = 0; x < SPRITE_SIZE; x++) {
      const c = frame[y * SPRITE_SIZE + x];
      if (c < 0) continue;
      ctx.fillStyle = `#${(c & 0xffffff).toString(16).padStart(6, '0')}`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

const rendered = new Map();

/// Makes sure `custom-<id>-<frame>` textures exist and match the sprite's
/// pixels, returning the four texture keys.
export function ensureSpriteTextures(scene, sprite) {
  const keys = spriteKeys(sprite.id);
  const signature = sprite.frames.map(hashFrame).join(':');
  if (rendered.get(sprite.id) === signature && keys.every((key) => scene.textures.exists(key))) {
    return keys;
  }
  for (let f = 0; f < FRAME_COUNT; f++) {
    const key = keys[f];
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const canvas = document.createElement('canvas');
    canvas.width = SPRITE_SIZE;
    canvas.height = SPRITE_SIZE;
    drawFrame(canvas.getContext('2d'), sprite.frames[f]);
    scene.textures.addCanvas(key, canvas);
  }
  rendered.set(sprite.id, signature);
  return keys;
}

/// Ensures the four frame textures for every sprite in the library.
export function ensureLibraryTextures(scene, lib) {
  for (const sprite of lib.sprites) ensureSpriteTextures(scene, sprite);
}

/// The four frame keys for a sprite id, falling back to `fallback` when the
/// sprite is missing from the library.
export function frameKeysFor(lib, id, fallback) {
  return findSprite(lib, id) ? spriteKeys(id) : fallback;
}
