// The minimap: one canvas pixel per tile, drawn into a small texture that the
// editor and the play HUD scale up and lay markers over.

import { TILE } from './tiles.js';
import { GRID } from './iso.js';
import { getTile } from './level.js';

const COLORS = {
  [TILE.VOID]: '#0b0a18',
  [TILE.STONE]: '#5d6688',
  [TILE.CAVE]: '#6b5952',
  [TILE.WALL]: '#2a2f4c',
  [TILE.DOOR]: '#9a7b3b',
  [TILE.SPIKES]: '#c85050',
  [TILE.BRAZIER]: '#d98a2b',
  [TILE.CRATE]: '#8d5a34',
  [TILE.EXIT]: '#35e08f',
  [TILE.LIFT]: '#49d6ff',
  [TILE.WATER]: '#2f8ed6',
  [TILE.LAVA]: '#ff6a2a',
  [TILE.GRASS]: '#4f9a58',
  [TILE.DIRT]: '#7a5a3c',
  [TILE.SAND]: '#d6b46c',
  [TILE.SNOW]: '#dbe7f8',
  [TILE.ICE]: '#7fc6e8',
  [TILE.WOOD]: '#9a6a3a',
  [TILE.BRICK]: '#a45644',
  [TILE.MARBLE]: '#d8cfba',
  [TILE.CARPET]: '#a72c44',
  [TILE.CRYSTAL]: '#8a78e8',
  [TILE.FUNGUS]: '#4e8a72',
  [TILE.BONE]: '#b9b09a'
};

export function ensureMinimapTexture(scene, key) {
  if (scene.textures.exists(key)) return scene.textures.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = GRID;
  canvas.height = GRID;
  return scene.textures.addCanvas(key, canvas);
}

/// Redraws the minimap texture from a floor's tiles.
export function renderMinimap(scene, key, floor) {
  const tex = ensureMinimapTexture(scene, key);
  const canvas = tex.getCanvas ? tex.getCanvas() : tex.canvas;
  const ctx = canvas.getContext('2d');
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      ctx.fillStyle = COLORS[getTile(floor, gx, gy)] || COLORS[TILE.VOID];
      ctx.fillRect(gx, gy, 1, 1);
    }
  }
  if (tex.refresh) tex.refresh();
  return tex;
}
