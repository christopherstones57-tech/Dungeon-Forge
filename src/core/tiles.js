// The ready-made dungeon blocks. Id 0 is empty void, which is also the eraser.

export const TILE = {
  VOID: 0,
  STONE: 1,
  CAVE: 2,
  WALL: 3,
  DOOR: 4,
  SPIKES: 5,
  BRAZIER: 6,
  CRATE: 7,
  EXIT: 8,
  LIFT: 9,
  WATER: 10,
  LAVA: 11,
  GRASS: 12,
  DIRT: 13,
  SAND: 14,
  SNOW: 15,
  ICE: 16,
  WOOD: 17,
  BRICK: 18,
  MARBLE: 19,
  CARPET: 20,
  CRYSTAL: 21,
  FUNGUS: 22,
  BONE: 23
};

/// Highest tile id in the table; saved maps reject anything above it.
export const MAX_TILE_ID = Math.max(...Object.values(TILE));

// anchorY is the pixel in the texture that sits on the tile's floor-diamond
// centre. lift is how far the artwork rises above that point (used by picking).
// ground marks tiles that lie flat on the floor and render in the ground layer
// below every actor, so they can never draw over a character's feet.
export const TILE_DEFS = {
  [TILE.VOID]: {
    id: TILE.VOID,
    name: 'Void',
    walkable: false,
    solid: false,
    anchorY: 16,
    lift: 0,
    textures: []
  },
  [TILE.STONE]: {
    id: TILE.STONE,
    name: 'Stone',
    walkable: true,
    solid: false,
    ground: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-stone-0', 'tile-stone-1', 'tile-stone-2']
  },
  [TILE.CAVE]: {
    id: TILE.CAVE,
    name: 'Cave',
    walkable: true,
    solid: false,
    ground: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-cave-0', 'tile-cave-1', 'tile-cave-2']
  },
  [TILE.WALL]: {
    id: TILE.WALL,
    name: 'Wall',
    walkable: false,
    solid: true,
    anchorY: 58,
    lift: 40,
    textures: ['tile-wall']
  },
  [TILE.DOOR]: {
    id: TILE.DOOR,
    name: 'Doorway',
    walkable: true,
    solid: false,
    anchorY: 68,
    lift: 44,
    textures: ['tile-door']
  },
  [TILE.SPIKES]: {
    id: TILE.SPIKES,
    name: 'Spikes',
    walkable: true,
    solid: false,
    hazard: true,
    ground: true,
    anchorY: 29,
    lift: 10,
    textures: ['tile-spikes']
  },
  [TILE.BRAZIER]: {
    id: TILE.BRAZIER,
    name: 'Brazier',
    walkable: false,
    solid: true,
    anchorY: 62,
    lift: 38,
    textures: ['tile-brazier'],
    // Warm torch flare fed to the dynamic lighting layer.
    light: { kind: 'torch', color: 0xffb45c, width: 240, height: 184, alpha: 0.55, offsetY: -24 }
  },
  [TILE.CRATE]: {
    id: TILE.CRATE,
    name: 'Crate',
    walkable: false,
    solid: true,
    anchorY: 46,
    lift: 24,
    textures: ['tile-crate']
  },
  [TILE.EXIT]: {
    id: TILE.EXIT,
    name: 'Exit',
    walkable: true,
    solid: false,
    exit: true,
    ground: true,
    animated: true,
    anchorY: 34,
    lift: 12,
    textures: ['tile-exit-0', 'tile-exit-1', 'tile-exit-2', 'tile-exit-3'],
    // Emerald portal glow fed to the dynamic lighting layer.
    light: { kind: 'portal', color: 0x3dffb0, width: 190, height: 150, alpha: 0.42, offsetY: -8 }
  },
  [TILE.LIFT]: {
    id: TILE.LIFT,
    name: 'Lift',
    walkable: true,
    solid: false,
    ground: true,
    animated: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-lift-0', 'tile-lift-1', 'tile-lift-2', 'tile-lift-3']
  },
  [TILE.WATER]: {
    id: TILE.WATER,
    name: 'Water',
    walkable: false,
    solid: true,
    ground: true,
    animated: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-water-0', 'tile-water-1', 'tile-water-2', 'tile-water-3']
  },
  [TILE.LAVA]: {
    id: TILE.LAVA,
    name: 'Lava',
    walkable: true,
    solid: false,
    hazard: true,
    ground: true,
    animated: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-lava-0', 'tile-lava-1', 'tile-lava-2', 'tile-lava-3'],
    // Molten glow fed to the dynamic lighting layer.
    light: { kind: 'lava', color: 0xff6a2a, width: 112, height: 84, alpha: 0.34, offsetY: -2 }
  },
  [TILE.GRASS]: {
    id: TILE.GRASS,
    name: 'Grass',
    walkable: true,
    solid: false,
    ground: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-grass-0', 'tile-grass-1', 'tile-grass-2']
  },
  [TILE.DIRT]: {
    id: TILE.DIRT,
    name: 'Dirt',
    walkable: true,
    solid: false,
    ground: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-dirt-0', 'tile-dirt-1', 'tile-dirt-2']
  },
  [TILE.SAND]: {
    id: TILE.SAND,
    name: 'Sand',
    walkable: true,
    solid: false,
    ground: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-sand-0', 'tile-sand-1', 'tile-sand-2']
  },
  [TILE.SNOW]: {
    id: TILE.SNOW,
    name: 'Snow',
    walkable: true,
    solid: false,
    ground: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-snow-0', 'tile-snow-1', 'tile-snow-2']
  },
  [TILE.ICE]: {
    id: TILE.ICE,
    name: 'Ice',
    walkable: true,
    solid: false,
    ground: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-ice-0', 'tile-ice-1', 'tile-ice-2']
  },
  [TILE.WOOD]: {
    id: TILE.WOOD,
    name: 'Wood',
    walkable: true,
    solid: false,
    ground: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-wood-0', 'tile-wood-1', 'tile-wood-2']
  },
  [TILE.BRICK]: {
    id: TILE.BRICK,
    name: 'Brick',
    walkable: true,
    solid: false,
    ground: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-brick-0', 'tile-brick-1', 'tile-brick-2']
  },
  [TILE.MARBLE]: {
    id: TILE.MARBLE,
    name: 'Marble',
    walkable: true,
    solid: false,
    ground: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-marble-0', 'tile-marble-1', 'tile-marble-2']
  },
  [TILE.CARPET]: {
    id: TILE.CARPET,
    name: 'Carpet',
    walkable: true,
    solid: false,
    ground: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-carpet-0', 'tile-carpet-1', 'tile-carpet-2']
  },
  [TILE.CRYSTAL]: {
    id: TILE.CRYSTAL,
    name: 'Crystal',
    walkable: true,
    solid: false,
    ground: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-crystal-0', 'tile-crystal-1', 'tile-crystal-2'],
    // Pale arcane shimmer fed to the dynamic lighting layer.
    light: { kind: 'portal', color: 0x9a86ff, width: 108, height: 82, alpha: 0.28, offsetY: -2 }
  },
  [TILE.FUNGUS]: {
    id: TILE.FUNGUS,
    name: 'Fungus',
    walkable: true,
    solid: false,
    ground: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-fungus-0', 'tile-fungus-1', 'tile-fungus-2'],
    // Bioluminescent cap glow fed to the dynamic lighting layer.
    light: { kind: 'portal', color: 0x56e3b4, width: 92, height: 70, alpha: 0.22, offsetY: -2 }
  },
  [TILE.BONE]: {
    id: TILE.BONE,
    name: 'Bone',
    walkable: true,
    solid: false,
    ground: true,
    anchorY: 16,
    lift: 0,
    textures: ['tile-bone-0', 'tile-bone-1', 'tile-bone-2']
  }
};

// Floor blocks come first so the background trays are the first thing the
// palette shows, then walls and props, hazards and the exit portal.
export const PALETTE_TILES = [
  TILE.STONE,
  TILE.CAVE,
  TILE.GRASS,
  TILE.DIRT,
  TILE.SAND,
  TILE.SNOW,
  TILE.ICE,
  TILE.WOOD,
  TILE.BRICK,
  TILE.MARBLE,
  TILE.CARPET,
  TILE.CRYSTAL,
  TILE.FUNGUS,
  TILE.BONE,
  TILE.WALL,
  TILE.DOOR,
  TILE.SPIKES,
  TILE.BRAZIER,
  TILE.CRATE,
  TILE.EXIT,
  TILE.WATER,
  TILE.LAVA
];

function hashCell(gx, gy, salt = 0) {
  let h = (gx * 374761393 + gy * 668265263 + salt * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/// Picks the visible texture key for a cell. Floors cycle through three
/// deterministic variants so a large room does not look stamped.
export function tileTexture(tileId, gx = 0, gy = 0, frame = 0) {
  const def = TILE_DEFS[tileId];
  if (!def || !def.textures.length) return null;
  if (def.textures.length === 1) return def.textures[0];
  // Animated tiles (portals, lifts, water, lava) advance frame by frame so
  // every copy of the tile shares one shimmer; static floors vary by cell.
  if (def.animated) return def.textures[frame % def.textures.length];
  return def.textures[hashCell(gx, gy) % def.textures.length];
}

export function isWalkable(tileId) {
  return !!TILE_DEFS[tileId]?.walkable;
}

export function isHazard(tileId) {
  return !!TILE_DEFS[tileId]?.hazard;
}

export function isExit(tileId) {
  return !!TILE_DEFS[tileId]?.exit;
}
