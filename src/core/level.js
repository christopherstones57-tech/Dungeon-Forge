import { TILE, TILE_DEFS, MAX_TILE_ID, isWalkable, isHazard, isExit } from './tiles.js';
import { GRID } from './iso.js';
import { isFinishedGame, finishedField } from './finished.js';

export const SAVE_KEY = 'dungeon-forge-level-v1';
// A level can stack up to ten floors that share the same 128×128 grid.
export const MAX_FLOORS = 10;
const DEFAULT_START = { x: 30, y: 70 };

export function cellIndex(x, y) {
  return y * GRID + x;
}

export function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < GRID && y < GRID;
}

// Tile helpers take a single floor object: it carries the tiles, props,
// enemies and lifts of one storey.
export function getTile(level, x, y) {
  if (!inBounds(x, y)) return TILE.VOID;
  return level.tiles[cellIndex(x, y)];
}

export function setTile(level, x, y, tileId) {
  if (!inBounds(x, y)) return;
  level.tiles[cellIndex(x, y)] = tileId;
}

function carve(level, x0, y0, x1, y1, tileId) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) setTile(level, x, y, tileId);
  }
}

function stamp(level, cells, tileId) {
  for (const [x, y] of cells) setTile(level, x, y, tileId);
}

export function blankFloor() {
  return {
    tiles: new Uint8Array(GRID * GRID),
    props: [],
    enemies: [],
    lifts: []
  };
}

function blankLevel() {
  return {
    version: 2,
    width: GRID,
    height: GRID,
    floorCount: 1,
    start: { ...DEFAULT_START },
    heroSprite: null,
    enemySprite: null,
    musicId: null,
    enemyHp: {},
    heroHp: {},
    floors: [blankFloor()]
  };
}

/// Returns floor `index`, creating blank storeys up to it when the editor opens
/// a floor tab that has never been used. level.floorCount always matches the
/// number of floors that exist.
export function ensureFloor(level, index) {
  const i = Math.max(0, Math.min(MAX_FLOORS - 1, index));
  if (!Array.isArray(level.floors)) level.floors = [];
  while (level.floors.length <= i) level.floors.push(blankFloor());
  level.floorCount = level.floors.length;
  return level.floors[i];
}

// --- Lift shafts -------------------------------------------------------------
// A lift is a TILE.LIFT cell plus an entry in the floor's `lifts` list:
// { x, y, toFloor, toX, toY }. Paired shafts point at each other; an entry with
// toFloor null is an unpaired shaft.

export function getLiftAt(floor, x, y) {
  if (!floor) return null;
  for (const lift of floor.lifts || []) {
    if (lift.x === x && lift.y === y) return lift;
  }
  return null;
}

function ensureLiftEntry(floor, x, y) {
  const existing = getLiftAt(floor, x, y);
  if (existing) return existing;
  const entry = { x, y, toFloor: null, toX: 0, toY: 0 };
  if (!floor.lifts) floor.lifts = [];
  floor.lifts.push(entry);
  return entry;
}

/// Where riding the shaft at (x, y) on `floorIndex` leads, or null when the
/// cell is not a paired lift.
export function getLiftDestination(level, floorIndex, x, y) {
  const floor = level.floors ? level.floors[floorIndex] : null;
  if (!floor) return null;
  if (getTile(floor, x, y) !== TILE.LIFT) return null;
  const entry = getLiftAt(floor, x, y);
  if (!entry || !Number.isInteger(entry.toFloor)) return null;
  if (entry.toFloor === floorIndex) return null;
  const dest = level.floors[entry.toFloor];
  if (!dest) return null;
  if (!inBounds(entry.toX, entry.toY)) return null;
  if (getTile(dest, entry.toX, entry.toY) !== TILE.LIFT) return null;
  return { floor: entry.toFloor, x: entry.toX, y: entry.toY };
}

/// Lays a lift tile and its (unpaired) entry on a floor.
export function placeLift(level, floorIndex, x, y) {
  if (!inBounds(x, y)) return null;
  const floor = ensureFloor(level, floorIndex);
  setTile(floor, x, y, TILE.LIFT);
  return ensureLiftEntry(floor, x, y);
}

/// Breaks the link between an entry and its partner on the other floor.
export function clearLiftLink(level, floorIndex, entry) {
  if (!entry) return;
  if (Number.isInteger(entry.toFloor)) {
    const partnerFloor = level.floors ? level.floors[entry.toFloor] : null;
    const partner = partnerFloor ? getLiftAt(partnerFloor, entry.toX, entry.toY) : null;
    if (
      partner &&
      partner.toFloor === floorIndex &&
      partner.toX === entry.x &&
      partner.toY === entry.y
    ) {
      partner.toFloor = null;
      partner.toX = 0;
      partner.toY = 0;
    }
  }
  entry.toFloor = null;
  entry.toX = 0;
  entry.toY = 0;
}

/// Links the shaft at (ax, ay) on aFloor with the one at (bx, by) on bFloor.
/// Both cells become lift tiles with entries that point at each other.
export function pairLifts(level, aFloor, ax, ay, bFloor, bx, by) {
  if (aFloor === bFloor) return false;
  if (aFloor < 0 || bFloor < 0 || aFloor >= MAX_FLOORS || bFloor >= MAX_FLOORS) return false;
  if (!inBounds(ax, ay) || !inBounds(bx, by)) return false;
  const fa = ensureFloor(level, aFloor);
  const fb = ensureFloor(level, bFloor);
  const a = ensureLiftEntry(fa, ax, ay);
  const b = ensureLiftEntry(fb, bx, by);
  clearLiftLink(level, aFloor, a);
  clearLiftLink(level, bFloor, b);
  setTile(fa, ax, ay, TILE.LIFT);
  setTile(fb, bx, by, TILE.LIFT);
  a.toFloor = bFloor;
  a.toX = bx;
  a.toY = by;
  b.toFloor = aFloor;
  b.toX = ax;
  b.toY = ay;
  return true;
}

/// Drops a lift's entry and unlinks its partner. The tile itself is left for
/// the caller to repaint.
export function removeLift(level, floorIndex, x, y) {
  const floor = level.floors ? level.floors[floorIndex] : null;
  if (!floor) return;
  const entry = getLiftAt(floor, x, y);
  if (!entry) return;
  clearLiftLink(level, floorIndex, entry);
  floor.lifts = (floor.lifts || []).filter((l) => l !== entry);
}

/// Empties one floor, breaking the live links of its lifts first.
export function clearFloor(level, floorIndex) {
  const floor = level.floors ? level.floors[floorIndex] : null;
  if (!floor) return;
  for (const entry of [...(floor.lifts || [])]) clearLiftLink(level, floorIndex, entry);
  floor.tiles = new Uint8Array(GRID * GRID);
  floor.props = [];
  floor.enemies = [];
  floor.lifts = [];
}

/// Copies one floor's tiles, props, enemies and shafts into another floor. The
/// copied shafts arrive unpaired so they can be linked to a different floor.
export function copyFloor(level, fromIndex, toIndex) {
  if (fromIndex === toIndex) return false;
  const src = level.floors ? level.floors[fromIndex] : null;
  if (!src) return false;
  if (toIndex < 0 || toIndex >= MAX_FLOORS) return false;
  const dest = ensureFloor(level, toIndex);
  dest.tiles = Uint8Array.from(src.tiles);
  dest.props = (src.props || []).map((p) => ({ ...p }));
  dest.enemies = (src.enemies || []).map((e) => ({ ...e }));
  dest.lifts = (src.lifts || []).map((l) => ({ x: l.x, y: l.y, toFloor: null, toX: 0, toY: 0 }));
  return true;
}

/// Turns every empty cell touching the carved dungeon into a wall.
function wallRing(floor) {
  const walls = [];
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (getTile(floor, x, y) !== TILE.VOID) continue;
      let touches = false;
      for (let oy = -1; oy <= 1 && !touches; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          if (getTile(floor, x + ox, y + oy) !== TILE.VOID) {
            touches = true;
            break;
          }
        }
      }
      if (touches) walls.push([x, y]);
    }
  }
  stamp(floor, walls, TILE.WALL);
}

/// Builds the 128×128 sample dungeon across two floors: the entrance hall,
/// slime hall, portal chamber and side vault on the ground floor, and an upper
/// gallery reached by the lift in the entrance hall.
export function createSampleLevel() {
  const level = blankLevel();
  const ground = level.floors[0];

  // 1. Walkable floors.
  carve(ground, 18, 58, 44, 80, TILE.STONE); // Entrance hall (A)
  carve(ground, 45, 68, 56, 70, TILE.STONE); // Corridor A → B
  carve(ground, 57, 52, 88, 86, TILE.CAVE); // Slime hall (B)
  carve(ground, 89, 67, 98, 69, TILE.CAVE); // Corridor B → C
  carve(ground, 99, 56, 114, 80, TILE.STONE); // Portal chamber (C)
  carve(ground, 30, 81, 32, 90, TILE.CAVE); // Corridor A → D
  carve(ground, 22, 91, 42, 104, TILE.CAVE); // Side vault (D)

  // 2. Doorways.
  stamp(ground, [
    [45, 69],
    [56, 69],
    [89, 68],
    [98, 68],
    [31, 81],
    [31, 90]
  ], TILE.DOOR);

  // 3. Entrance hall dressing.
  stamp(ground, [
    [19, 59],
    [43, 59],
    [19, 79],
    [43, 79]
  ], TILE.BRAZIER);
  stamp(ground, [
    [42, 60],
    [43, 60],
    [42, 61],
    [20, 78]
  ], TILE.CRATE);
  stamp(ground, [
    [24, 64],
    [25, 64],
    [24, 65],
    [38, 74],
    [39, 74]
  ], TILE.WALL);

  // 4. Slime hall hazards and cover.
  stamp(ground, [
    [58, 53],
    [87, 53],
    [58, 85],
    [87, 85]
  ], TILE.BRAZIER);
  stamp(ground, [
    [66, 60],
    [74, 60],
    [66, 78],
    [74, 78]
  ], TILE.WALL);
  stamp(ground, [
    [86, 56],
    [87, 56],
    [86, 57]
  ], TILE.CRATE);
  stamp(ground, [
    [68, 64],
    [69, 64],
    [78, 63],
    [78, 64],
    [70, 73],
    [71, 73]
  ], TILE.SPIKES);

  // 5. Portal chamber.
  stamp(ground, [
    [100, 57],
    [113, 57],
    [100, 79],
    [113, 79]
  ], TILE.BRAZIER);
  stamp(ground, [
    [102, 60],
    [110, 60],
    [102, 76],
    [110, 76]
  ], TILE.WALL);
  stamp(ground, [
    [112, 60],
    [113, 60],
    [99, 77],
    [100, 77]
  ], TILE.CRATE);
  stamp(ground, [
    [104, 72],
    [105, 72],
    [109, 66],
    [110, 66]
  ], TILE.SPIKES);
  stamp(ground, [[107, 68]], TILE.EXIT);

  // 6. Side vault off the entrance hall.
  stamp(ground, [
    [23, 92],
    [41, 92],
    [23, 103],
    [41, 103]
  ], TILE.BRAZIER);
  stamp(ground, [
    [24, 93],
    [25, 93]
  ], TILE.CRATE);
  stamp(ground, [
    [30, 97],
    [31, 97],
    [32, 98]
  ], TILE.SPIKES);

  wallRing(ground);
  ground.enemies = [
    { type: 'skeleton', x: 22, y: 62 },
    { type: 'slime', x: 72, y: 68 },
    { type: 'bat', x: 70, y: 60 },
    { type: 'imp', x: 62, y: 80 },
    { type: 'spider', x: 36, y: 96 },
    { type: 'goblin', x: 104, y: 62 }
  ];

  // 7. Upper gallery, reached by the lift in the entrance hall.
  const upper = ensureFloor(level, 1);
  carve(upper, 20, 58, 40, 76, TILE.STONE);
  stamp(upper, [
    [21, 59],
    [39, 59],
    [21, 75],
    [39, 75]
  ], TILE.BRAZIER);
  stamp(upper, [
    [38, 60],
    [39, 60]
  ], TILE.CRATE);
  stamp(upper, [
    [26, 64],
    [27, 64],
    [34, 71]
  ], TILE.SPIKES);
  wallRing(upper);
  upper.enemies = [
    { type: 'skeleton', x: 24, y: 72 },
    { type: 'bat', x: 36, y: 66 }
  ];

  pairLifts(level, 0, 30, 66, 1, 30, 66);

  level.start = { x: 30, y: 70 };
  return level;
}

/// Finds the closest tile that matches `accept`, searching outward from `pos`.
function findClosest(level, pos, accept) {
  const cx = pos?.x ?? 0;
  const cy = pos?.y ?? 0;
  let best = null;
  let bestDist = Infinity;
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (!accept(getTile(level, x, y))) continue;
      const d = Math.abs(x - cx) + Math.abs(y - cy);
      if (d < bestDist) {
        bestDist = d;
        best = { x, y };
      }
    }
  }
  return best;
}

/// Where an actor placed at `pos` should really stand. If the tile was painted
/// over in the editor, it falls back to the nearest safe floor tile.
export function resolveWalkable(level, pos, { preferSafe = true } = {}) {
  const here = inBounds(pos?.x ?? -1, pos?.y ?? -1) ? getTile(level, pos.x, pos.y) : TILE.VOID;
  if (preferSafe) {
    if (isWalkable(here) && !isHazard(here) && !isExit(here)) return { x: pos.x, y: pos.y };
  } else if (isWalkable(here)) {
    return { x: pos.x, y: pos.y };
  }

  const safe = preferSafe
    ? findClosest(level, pos, (t) => isWalkable(t) && !isHazard(t) && !isExit(t))
    : null;
  if (safe) return safe;
  const any = findClosest(level, pos, (t) => isWalkable(t));
  return any || { x: 0, y: 0 };
}

/// True when a tile blocks movement.
export function blocksMovement(tileId) {
  return !TILE_DEFS[tileId]?.walkable;
}

export function cloneFloor(floor) {
  return {
    tiles: Uint8Array.from(floor.tiles),
    props: (floor.props || []).map((p) => ({ ...p })),
    enemies: (floor.enemies || []).map((e) => ({ ...e })),
    lifts: (floor.lifts || []).map((l) => ({ ...l }))
  };
}

export function cloneLevel(level) {
  const floors = (level.floors || []).map(cloneFloor);
  if (!floors.length) floors.push(blankFloor());
  return {
    version: 2,
    width: GRID,
    height: GRID,
    floorCount: floors.length,
    start: { ...level.start },
    heroSprite: level.heroSprite || null,
    enemySprite: level.enemySprite || null,
    musicId: level.musicId || null,
    enemyHp: sanitizeEnemyHp(level.enemyHp),
    heroHp: sanitizeHeroHp(level.heroHp),
    floors
  };
}

// --- Enemy placements -------------------------------------------------------
// One enemy per cell; the editor stamps them and Play mode spawns them.
// `level.enemyHp` and `level.heroHp` hold the builder's per-type hit point
// overrides, so every slime (or boss) and hero in this level starts with the
// chosen number of hit points.

export const ENEMY_HP_MIN = 1;
export const ENEMY_HP_MAX = 99;
export const HERO_HP_MIN = 1;
export const HERO_HP_MAX = 99;

function clampHp(value, min, max) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizeHpMap(raw, min, max) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, value] of Object.entries(raw)) {
    if (typeof id !== 'string' || id.length === 0 || id.length > 24) continue;
    const hp = clampHp(value, min, max);
    if (hp !== null) out[id] = hp;
  }
  return out;
}

function hpFromMap(level, field, type, fallback, min, max) {
  const raw =
    level && level[field] && typeof level[field] === 'object' ? level[field][type] : undefined;
  const hp = clampHp(raw, min, max);
  return hp === null ? fallback : hp;
}

function setHpInMap(level, field, type, value, min, max) {
  if (!level || typeof type !== 'string' || !type) return false;
  const hp = clampHp(value, min, max);
  if (hp === null) return false;
  if (!level[field] || typeof level[field] !== 'object') level[field] = {};
  level[field][type] = hp;
  return true;
}

export function sanitizeEnemyHp(raw) {
  return sanitizeHpMap(raw, ENEMY_HP_MIN, ENEMY_HP_MAX);
}

export function sanitizeHeroHp(raw) {
  return sanitizeHpMap(raw, HERO_HP_MIN, HERO_HP_MAX);
}

/// Hit points enemies of `type` start with in this level: the chosen value
/// when set, otherwise the type's built-in default.
export function getEnemyHp(level, type, fallback) {
  return hpFromMap(level, 'enemyHp', type, fallback, ENEMY_HP_MIN, ENEMY_HP_MAX);
}

export function setEnemyHp(level, type, value) {
  return setHpInMap(level, 'enemyHp', type, value, ENEMY_HP_MIN, ENEMY_HP_MAX);
}

/// Life points a hero of `heroId` starts with in this level: the chosen value
/// when set, otherwise the hero's built-in default.
export function getHeroHp(level, heroId, fallback) {
  return hpFromMap(level, 'heroHp', heroId, fallback, HERO_HP_MIN, HERO_HP_MAX);
}

export function setHeroHp(level, heroId, value) {
  return setHpInMap(level, 'heroHp', heroId, value, HERO_HP_MIN, HERO_HP_MAX);
}

export function getEnemyAt(level, x, y) {
  const list = level.enemies || [];
  for (const enemy of list) {
    if (enemy.x === x && enemy.y === y) return enemy;
  }
  return null;
}

export function setEnemyAt(level, x, y, type) {
  if (!level.enemies) level.enemies = [];
  const existing = getEnemyAt(level, x, y);
  if (existing) {
    existing.type = type;
    return existing;
  }
  const enemy = { type, x, y };
  level.enemies.push(enemy);
  return enemy;
}

export function removeEnemyAt(level, x, y) {
  const list = level.enemies || [];
  const index = list.findIndex((e) => e.x === x && e.y === y);
  if (index < 0) return null;
  return list.splice(index, 1)[0];
}

// --- Custom sprite placements ----------------------------------------------
// Props and blocks drawn in the Sprite Studio live beside the tile grid so the
// floor underneath them stays intact.

export function getPropAt(level, x, y) {
  const list = level.props || [];
  for (const prop of list) {
    if (prop.x === x && prop.y === y) return prop;
  }
  return null;
}

export function setPropAt(level, x, y, spriteId) {
  if (!level.props) level.props = [];
  const existing = getPropAt(level, x, y);
  if (existing) {
    existing.spriteId = spriteId;
    return existing;
  }
  const prop = { x, y, spriteId };
  level.props.push(prop);
  return prop;
}

export function removePropAt(level, x, y) {
  const list = level.props || [];
  const index = list.findIndex((p) => p.x === x && p.y === y);
  if (index < 0) return null;
  return list.splice(index, 1)[0];
}

/// The plain JSON form of a level, ready to autosave or bake into an export.
export function levelSaveData(level) {
  const floors = (level.floors || []).slice(0, MAX_FLOORS);
  if (!floors.length) floors.push(blankFloor());
  return {
    version: 2,
    width: GRID,
    height: GRID,
    floorCount: floors.length,
    start: { x: level.start.x, y: level.start.y },
    heroSprite: level.heroSprite || null,
    enemySprite: level.enemySprite || null,
    musicId: typeof level.musicId === 'string' ? level.musicId : null,
    enemyHp: sanitizeEnemyHp(level.enemyHp),
    heroHp: sanitizeHeroHp(level.heroHp),
    floors: floors.map((floor) => ({
      tiles: Array.from(floor.tiles),
      props: (floor.props || []).map((p) => [p.x, p.y, p.spriteId]),
      enemies: (floor.enemies || []).map((e) =>
        e.guardian ? [e.type, e.x, e.y, 1] : [e.type, e.x, e.y]
      ),
      lifts: (floor.lifts || []).map((l) => [l.x, l.y, l.toFloor ?? null, l.toX ?? 0, l.toY ?? 0])
    }))
  };
}

export function saveLevel(level) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(levelSaveData(level)));
    return true;
  } catch (err) {
    return false;
  }
}

/// Everything stored about the level, for the export panel to bake into a build.
export function exportLevelData() {
  return levelSaveData(loadLevel());
}

function validTileArray(arr) {
  if (!Array.isArray(arr) || arr.length !== GRID * GRID) return false;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (!Number.isInteger(v) || v < 0 || v > MAX_TILE_ID) return false;
  }
  return true;
}

// Levels saved before the map grew to 128×128 are 64×64; they are lifted into
// the larger grid so an autosave from an earlier session keeps working.
const LEGACY_GRID = 64;

function validLegacyTileArray(arr) {
  if (!Array.isArray(arr) || arr.length !== LEGACY_GRID * LEGACY_GRID) return false;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (!Number.isInteger(v) || v < 0 || v > MAX_TILE_ID) return false;
  }
  return true;
}

function validPoint(p) {
  return p && Number.isInteger(p.x) && Number.isInteger(p.y) && inBounds(p.x, p.y);
}

function readTiles(raw) {
  if (validTileArray(raw)) return Uint8Array.from(raw);
  if (validLegacyTileArray(raw)) {
    const tiles = new Uint8Array(GRID * GRID);
    for (let y = 0; y < LEGACY_GRID; y++) {
      for (let x = 0; x < LEGACY_GRID; x++) {
        tiles[y * GRID + x] = raw[y * LEGACY_GRID + x];
      }
    }
    return tiles;
  }
  return null;
}

/// Rebuilds one floor from its saved form. Returns null when the tile data is
/// missing or unreadable.
function loadFloor(data, legacySlime) {
  const tiles = readTiles(data?.tiles);
  if (!tiles) return null;
  const floor = blankFloor();
  floor.tiles = tiles;

  if (Array.isArray(data.enemies)) {
    for (const entry of data.enemies) {
      if (!Array.isArray(entry) || entry.length < 3) continue;
      const [type, ex, ey, guardian] = entry;
      if (typeof type !== 'string' || type.length > 24) continue;
      if (!Number.isInteger(ex) || !Number.isInteger(ey) || !inBounds(ex, ey)) continue;
      removeEnemyAt(floor, ex, ey);
      const placed = { type, x: ex, y: ey };
      if (guardian === 1 || guardian === true) placed.guardian = true;
      floor.enemies.push(placed);
    }
  } else if (validPoint(legacySlime)) {
    // Levels saved before the enemy roster kept a single slime placement.
    floor.enemies.push({ type: 'slime', x: legacySlime.x, y: legacySlime.y });
  }

  if (Array.isArray(data.props)) {
    for (const entry of data.props) {
      if (!Array.isArray(entry) || entry.length < 3) continue;
      const [px, py, spriteId] = entry;
      if (!Number.isInteger(px) || !Number.isInteger(py)) continue;
      if (!inBounds(px, py) || typeof spriteId !== 'string') continue;
      // One placement per cell: the last one saved wins.
      removePropAt(floor, px, py);
      floor.props.push({ x: px, y: py, spriteId });
    }
  }

  if (Array.isArray(data.lifts)) {
    for (const entry of data.lifts) {
      if (!Array.isArray(entry) || entry.length < 2) continue;
      const [lx, ly, toFloor, toX, toY] = entry;
      if (!Number.isInteger(lx) || !Number.isInteger(ly) || !inBounds(lx, ly)) continue;
      if (getLiftAt(floor, lx, ly)) continue;
      let tf = Number.isInteger(toFloor) ? toFloor : null;
      let tx = Number.isInteger(toX) ? toX : 0;
      let ty = Number.isInteger(toY) ? toY : 0;
      if (tf !== null && (!inBounds(tx, ty) || tf < 0 || tf >= MAX_FLOORS)) {
        tf = null;
        tx = 0;
        ty = 0;
      }
      floor.lifts.push({ x: lx, y: ly, toFloor: tf, toX: tx, toY: ty });
      if (getTile(floor, lx, ly) !== TILE.LIFT) setTile(floor, lx, ly, TILE.LIFT);
    }
  }
  return floor;
}

/// Makes the lift data self-consistent after a load: every entry has its lift
/// tile and every link is two-way.
function sanitizeLifts(level) {
  for (let i = 0; i < level.floors.length; i++) {
    const floor = level.floors[i];
    const seen = new Set();
    floor.lifts = (floor.lifts || []).filter((l) => {
      if (!inBounds(l.x, l.y)) return false;
      const k = cellIndex(l.x, l.y);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    for (const l of floor.lifts) {
      if (getTile(floor, l.x, l.y) !== TILE.LIFT) setTile(floor, l.x, l.y, TILE.LIFT);
    }
  }
  for (let i = 0; i < level.floors.length; i++) {
    for (const l of level.floors[i].lifts) {
      if (!Number.isInteger(l.toFloor)) {
        l.toFloor = null;
        l.toX = 0;
        l.toY = 0;
        continue;
      }
      const dest =
        l.toFloor >= 0 && l.toFloor < level.floors.length && l.toFloor !== i
          ? level.floors[l.toFloor]
          : null;
      const partner = dest ? getLiftAt(dest, l.toX, l.toY) : null;
      if (!partner || partner.toFloor !== i || partner.toX !== l.x || partner.toY !== l.y) {
        l.toFloor = null;
        l.toX = 0;
        l.toY = 0;
      }
    }
  }
}

/// Rebuilds a level from its saved JSON form, or returns null when the data is
/// missing or unreadable.
function levelFromData(data) {
  const level = blankLevel();

  if (data && data.version === 2 && Array.isArray(data.floors) && data.floors.length) {
    const first = loadFloor(data.floors[0], null);
    if (!first) return null;
    const wanted = Number.isInteger(data.floorCount) ? data.floorCount : data.floors.length;
    const count = Math.max(1, Math.min(MAX_FLOORS, wanted, data.floors.length));
    level.floors = [first];
    for (let i = 1; i < count; i++) {
      const floor = loadFloor(data.floors[i], null);
      level.floors.push(floor || blankFloor());
    }
    level.floorCount = level.floors.length;
  } else if (data && readTiles(data.tiles)) {
    // Single-floor save from before the map had storeys.
    const ground = loadFloor(data, data.slime);
    if (!ground) return null;
    level.floors = [ground];
    level.floorCount = 1;
  } else {
    return null;
  }

  level.start = validPoint(data.start) ? { x: data.start.x, y: data.start.y } : { ...DEFAULT_START };
  level.heroSprite = typeof data.heroSprite === 'string' ? data.heroSprite : null;
  level.enemySprite = typeof data.enemySprite === 'string' ? data.enemySprite : null;
  level.musicId = typeof data.musicId === 'string' ? data.musicId : null;
  level.enemyHp = sanitizeEnemyHp(data.enemyHp);
  level.heroHp = sanitizeHeroHp(data.heroHp);
  sanitizeLifts(level);
  return level;
}

/// Returns the autosaved level, or a fresh sample dungeon on first run. Older
/// single-floor saves are lifted into the ground floor of the stacked layout.
/// A finished game reads its baked level directly, so it cannot be edited.
export function loadLevel() {
  if (isFinishedGame()) {
    try {
      return levelFromData(finishedField('level')) || createSampleLevel();
    } catch (err) {
      return createSampleLevel();
    }
  }
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return createSampleLevel();
    return levelFromData(JSON.parse(raw)) || createSampleLevel();
  } catch (err) {
    return createSampleLevel();
  }
}

/// Throws away the saved level and returns a fresh sample dungeon.
export function resetSavedLevel() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (err) {
    // Storage can be unavailable in private browsing; the in-memory level still works.
  }
  return createSampleLevel();
}
