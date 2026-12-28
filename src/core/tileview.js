// Viewport-culled isometric tile rendering. Only the cells inside the camera's
// view (plus a small margin) own a sprite, so a 128×128 dungeon stays smooth:
// panning creates the tiles that scroll in and drops the ones that leave.

import { TILE, TILE_DEFS, tileTexture } from './tiles.js';
import { GRID, cellCenter, worldToCell, tileDepth, floorDepth } from './iso.js';
import { getTile } from './level.js';

export class TileView {
  constructor(scene, floor, options = {}) {
    this.scene = scene;
    this.floor = floor;
    this.margin = options.margin ?? 3;
    this.frame = options.frame ?? 0;
    this.onCreate = options.onCreate || null;
    this.onDestroy = options.onDestroy || null;
    this.entries = new Map();
    this.bounds = null;
  }

  key(gx, gy) {
    return gy * GRID + gx;
  }

  /// The cells the camera can see right now, padded by the margin. Derived
  /// from the camera's scroll, size and zoom so it is valid even on the first
  /// frame, before the camera has rendered once.
  computeBounds(camera) {
    const zoom = camera.zoom || 1;
    const ox = camera.originX ?? 0.5;
    const oy = camera.originY ?? 0.5;
    const viewW = camera.width / zoom;
    const viewH = camera.height / zoom;
    const left = camera.scrollX + camera.width * ox - viewW / 2;
    const top = camera.scrollY + camera.height * oy - viewH / 2;
    const right = left + viewW;
    const bottom = top + viewH;
    const corners = [
      worldToCell(left, top),
      worldToCell(right, top),
      worldToCell(left, bottom),
      worldToCell(right, bottom)
    ];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const c of corners) {
      if (c.x < minX) minX = c.x;
      if (c.x > maxX) maxX = c.x;
      if (c.y < minY) minY = c.y;
      if (c.y > maxY) maxY = c.y;
    }
    return {
      minX: Math.max(0, minX - this.margin),
      maxX: Math.min(GRID - 1, maxX + this.margin),
      minY: Math.max(0, minY - this.margin),
      maxY: Math.min(GRID - 1, maxY + this.margin)
    };
  }

  sameBounds(a, b) {
    return (
      a && b && a.minX === b.minX && a.maxX === b.maxX && a.minY === b.minY && a.maxY === b.maxY
    );
  }

  /// Syncs the rendered tiles with the camera. Pass force to rebuild from the
  /// level data (after bulk edits, undo or a level swap).
  refresh(camera, force = false) {
    if (force) this.clear();
    const b = this.computeBounds(camera);
    if (!force && this.sameBounds(b, this.bounds)) return;
    this.bounds = b;

    for (const [key, entry] of [...this.entries]) {
      if (entry.gx < b.minX || entry.gx > b.maxX || entry.gy < b.minY || entry.gy > b.maxY) {
        this.destroyEntry(key);
      }
    }
    for (let gy = b.minY; gy <= b.maxY; gy++) {
      for (let gx = b.minX; gx <= b.maxX; gx++) {
        const key = this.key(gx, gy);
        if (this.entries.has(key)) continue;
        const tileId = getTile(this.floor, gx, gy);
        if (tileId === TILE.VOID) continue;
        this.createEntry(gx, gy, tileId);
      }
    }
  }

  createEntry(gx, gy, tileId) {
    const def = TILE_DEFS[tileId];
    if (!def) return;
    const key = tileTexture(tileId, gx, gy, this.frame);
    if (!key) return;
    const center = cellCenter(gx, gy);
    const img = this.scene.add.image(center.x, center.y, key);
    img.setOrigin(0.5, def.anchorY / img.height);
    img.setDepth(def.ground ? floorDepth(gx, gy) : tileDepth(gx, gy));
    const entry = { img, gx, gy, tileId };
    this.entries.set(this.key(gx, gy), entry);
    if (this.onCreate) this.onCreate(entry);
  }

  destroyEntry(key) {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    if (this.onDestroy) this.onDestroy(entry);
    entry.img.destroy();
  }

  /// Re-renders a single cell after the editor changed it.
  setCell(gx, gy, tileId) {
    const key = this.key(gx, gy);
    if (this.entries.has(key)) this.destroyEntry(key);
    const b = this.bounds;
    if (!b || gx < b.minX || gx > b.maxX || gy < b.minY || gy > b.maxY) return;
    if (tileId !== TILE.VOID) this.createEntry(gx, gy, tileId);
  }

  /// Advances every animated tile (portals, lifts, water and lava) to the
  /// next shared frame.
  setFrame(frame) {
    if (frame === this.frame) return;
    this.frame = frame;
    for (const entry of this.entries.values()) {
      if (!TILE_DEFS[entry.tileId]?.animated) continue;
      entry.img.setTexture(tileTexture(entry.tileId, entry.gx, entry.gy, frame));
    }
  }

  clear() {
    for (const key of [...this.entries.keys()]) this.destroyEntry(key);
    this.bounds = null;
  }
}
