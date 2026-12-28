// Isometric projection for the 128×128 dungeon grid.
//
// Gameplay (movement, collision, enemy AI) happens in a plain top-down "logical"
// grid measured in logical pixels (TILE = 32). This module turns those logical
// positions into the staggered 64×32 diamond world that the camera draws.

export const GRID = 128;
export const TILE = 32;
export const HALF_TILE = TILE / 2;
export const TILE_W = 64;
export const TILE_H = 32;
export const HALF_W = TILE_W / 2;
export const HALF_H = TILE_H / 2;

/// Projects a logical point (u, v) to iso world pixels. The centre of tile
/// (gx, gy) lands exactly on (gx - gy) * 32, (gx + gy) * 16.
export function project(u, v) {
  return { x: u - v, y: 0.5 * (u + v) - HALF_H };
}

/// Screen-space centre of a tile (its floor diamond centre).
export function cellCenter(gx, gy) {
  return { x: (gx - gy) * HALF_W, y: (gx + gy) * HALF_H };
}

/// Centre of a tile in logical top-down coordinates.
export function tileLogical(gx, gy) {
  return { x: (gx + 0.5) * TILE, y: (gy + 0.5) * TILE };
}

/// The grid cell a logical point lies in.
export function cellFromLogical(lx, ly) {
  return { x: Math.floor(lx / TILE), y: Math.floor(ly / TILE) };
}

/// Converts an iso world point back to tile coordinates (floors included).
export function worldToCell(wx, wy) {
  const along = (wy + HALF_H) / TILE; // 0.5 * (u + v) / TILE
  const across = wx / (2 * TILE); // 0.5 * (u - v) / TILE
  return { x: Math.floor(along + across), y: Math.floor(along - across) };
}

/// Depth for tile art. Actors use `actorDepth`, which sorts them by the cell
/// they stand in so they stay above their own floor tile but still hide behind
/// the walls and props of the cells in front.
export function tileDepth(gx, gy) {
  return gx + gy;
}

/// Flat ground tiles (floors, lifts, spikes, portals) and ground decals live on
/// their own layer far below the sorted actors, walls and props. Their diamonds
/// reach into the neighbouring cells, so at this depth they can never cover a
/// character's feet when it stands at a tile's edge.
export const FLOOR_LAYER = -10000;

export function floorDepth(gx, gy) {
  return FLOOR_LAYER + gx + gy;
}

export function actorDepth(lx, ly) {
  const cx = Math.floor(lx / TILE);
  const cy = Math.floor(ly / TILE);
  const fx = lx / TILE - cx;
  const fy = ly / TILE - cy;
  // Above the actor's own cell (cx + cy) and below the cells in front of it
  // (cx + cy + 1), so a floor tile can never cover the actor while they walk.
  return cx + cy + 0.12 + (fx + fy) * 0.35;
}

/// World-pixel position for an actor sprite standing at a logical point.
export function actorScreen(lx, ly) {
  const p = project(lx, ly);
  return { x: p.x, y: p.y + 5 };
}

/// The logical world-space bounds of the whole board.
export function logicalBounds() {
  return { x: 0, y: 0, width: GRID * TILE, height: GRID * TILE };
}

/// Camera bounds with padding around the iso board.
export function cameraBounds() {
  const reach = (GRID - 1) * HALF_W;
  const bottom = (GRID - 1) * TILE_H + 16;
  return {
    x: -reach - 180,
    y: -180,
    width: reach * 2 + 360,
    height: bottom + 180 + 240
  };
}

/// A camera zoom that keeps the hero readable on any panel size.
export function playZoom(width, height) {
  return Phaser.Math.Clamp(Math.min(width, height) / 330, 1.35, 2.15);
}
