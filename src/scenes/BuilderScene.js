// Level builder: paint the 128×128 isometric dungeon from ready-made blocks and
// custom sprites, stamp the ten enemy types, pan with a drag, a pinch, the Pan
// tool or the minimap, zoom, flood fill and drag rectangles, and jump straight
// into Play. Every stroke autosaves locally and can be undone step by step. Hero
// and enemy markers show where the actors will appear; painting over those
// tiles relocates them to the nearest floor.

import { UI } from '../sprites/palette.js';
import {
  GRID,
  TILE as ISO_TILE,
  HALF_W,
  HALF_H,
  cellCenter,
  worldToCell,
  project,
  tileDepth,
  floorDepth,
  cameraBounds
} from '../core/iso.js';
import {
  TILE,
  TILE_DEFS,
  PALETTE_TILES,
  tileTexture,
  isWalkable,
  isHazard,
  isExit
} from '../core/tiles.js';
import {
  loadLevel,
  saveLevel,
  resetSavedLevel,
  getTile,
  setTile,
  cellIndex,
  inBounds,
  resolveWalkable,
  getPropAt,
  setPropAt,
  removePropAt,
  getEnemyAt,
  setEnemyAt,
  removeEnemyAt,
  getEnemyHp,
  setEnemyHp,
  ENEMY_HP_MIN,
  ENEMY_HP_MAX,
  getHeroHp,
  setHeroHp,
  HERO_HP_MIN,
  HERO_HP_MAX,
  MAX_FLOORS,
  blankFloor,
  ensureFloor,
  getLiftAt,
  placeLift,
  pairLifts,
  removeLift,
  clearFloor,
  copyFloor
} from '../core/level.js';
import { TileView } from '../core/tileview.js';
import { ensureMinimapTexture, renderMinimap } from '../core/minimap.js';
import { ENEMY_DEFS, ENEMY_BY_ID } from '../sprites/enemies.js';
import { HERO_DEFS, HERO_BY_ID, loadSelectedHero, resolveHeroKeys } from '../sprites/heroes.js';
import {
  loadLibrary,
  ensureLibraryTextures,
  findSprite,
  frameKeysFor,
  placementFor
} from '../sprites/library.js';
import { haptic } from '../haptics.js';
import { playTheme, tickMusic } from '../core/music.js';
import { mountFileMenu } from '../core/filemenu.js';
import {
  makeButton,
  drawRoundPanel,
  bodyStyle,
  displayStyle,
  isTouchDevice
} from '../core/ui.js';

const TOOL_LABELS = {
  hero: 'Place Hero',
  erase: 'Erase',
  pan: 'Pan',
  fill: 'Fill',
  rect: 'Rect',
  enemy: 'Enemy',
  lift: 'Lift'
};
const TOOL_ICONS = {
  erase: 'eraser',
  pan: 'hand',
  fill: 'paint-bucket',
  rect: 'square',
  enemy: 'skull',
  lift: 'chevrons-up-down'
};
const MARKER_DEPTH = 5000;
// Heroes and enemies are drawn at double size so they stand out against the
// 64×32 isometric tiles.
const ACTOR_SCALE = 2;
const DEFAULT_ENEMY_KEYS = ['slime-0', 'slime-1', 'slime-2', 'slime-3'];
const ZOOM_MIN = 0.45;
const ZOOM_MAX = 2.2;
const HISTORY_LIMIT = 40;
const MINIMAP_KEY = 'minimap-editor';

function isSpriteTool(tool) {
  return typeof tool === 'string' && tool.startsWith('sprite:');
}

function spriteIdOf(tool) {
  return isSpriteTool(tool) ? tool.slice(7) : null;
}

function pointInRect(x, y, r) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export class BuilderScene extends Phaser.Scene {
  constructor() {
    super('Builder');
  }

  create() {
    this.leaving = false;
    this.library = loadLibrary();
    ensureLibraryTextures(this, this.library);
    this.level = loadLevel();
    this.floorIndex = 0;
    this.floor = this.level.floors[0];
    playTheme(this.level.musicId || null);
    this.pendingLift = null;
    this.copyFloorArmed = null;
    this.tool = TILE.STONE;
    this.areaMaterial = TILE.STONE;
    this.touch = isTouchDevice();
    this.barH = 54;
    this.tools = this.buildTools();
    this.palettePage = 0;
    this.paletteButtons = [];
    this.paletteLayout = null;
    this.palettePrevButton = null;
    this.paletteNextButton = null;
    this.palettePageText = null;
    this.heroId = loadSelectedHero();
    this.heroKeys = resolveHeroKeys(this.library, this.heroId, this.level.heroSprite);
    this.enemyKeys = frameKeysFor(this.library, this.level.enemySprite, DEFAULT_ENEMY_KEYS);

    this.tileView = new TileView(this, this.floor, {
      margin: 3,
      onCreate: (entry) => {
        if (this.uiCam) this.uiCam.ignore(entry.img);
      }
    });
    this.propImages = new Map();
    this.enemyMarkers = [];
    this.enemyType = 'slime';
    this.enemyChips = [];
    this.enemyStripG = null;
    this.enemyStripY = 0;
    this.enemyStripCols = 5;
    this.enemyStripMetrics = null;
    this.enemyHpLabel = null;
    this.enemyHpValue = null;
    this.enemyHpMinus = null;
    this.enemyHpPlus = null;
    this.heroChips = [];
    this.heroStripG = null;
    this.heroStripH = 0;
    this.heroStripMetrics = null;
    this.heroHpLabel = null;
    this.heroHpValue = null;
    this.heroHpMinus = null;
    this.heroHpPlus = null;
    this.uiObjects = [];
    this.toolButtons = new Map();
    this.paletteRect = null;
    this.dragBottom = 0;
    this.minimapRect = null;
    this.controlsRect = null;
    this.minimapImage = null;
    this.minimapG = null;
    this.undoButton = null;
    this.redoButton = null;
    this.minimapPointerId = -1;
    this.floorTabs = [];
    this.copyFloorButton = null;
    this.clearFloorButton = null;
    this.liftG = null;

    this.painting = false;
    this.panning = false;
    this.paintPointerId = -1;
    this.panPointerId = -1;
    this.lastPaintCell = null;
    this.lastPanX = 0;
    this.lastPanY = 0;
    this.strokeTicked = false;
    this.strokeHistoryPushed = false;
    this.worldPointers = new Map();
    this.pinch = null;
    this.rectPointerId = -1;
    this.rectStart = null;
    this.rectCurrent = null;
    this.history = { undo: [], redo: [] };

    this.resetArmed = false;
    this.armTimer = null;
    this.saveTimer = null;
    this.flashMessage = null;
    this.flashTimer = null;
    this.saveState = 'Saved';

    this.markerTime = 0;
    this.markerKnightFrame = -1;

    const cam = this.cameras.main;
    cam.resetFX();
    cam.setBackgroundColor('#070611');
    this.zoomTarget = 1;
    cam.setZoom(this.zoomTarget);
    const bounds = cameraBounds();
    this.camBounds = bounds;
    cam.setBounds(bounds.x, bounds.y, bounds.width, bounds.height);
    this.panTarget = { x: cam.scrollX, y: cam.scrollY };

    // The editor interface lives on its own camera so zooming and panning the
    // map never scales or shifts the panels, minimap or buttons.
    const size = this.scale.gameSize;
    this.uiCam = this.cameras.add(0, 0, size.width, size.height, false, 'builder-ui');
    this.uiCam.setScroll(0, 0);

    this.drawBoardBackdrop();
    this.renderAllTiles();
    this.createMarkers();
    this.centerOnStart();
    this.rectPreviewG = this.add.graphics().setDepth(MARKER_DEPTH - 10);
    this.uiCam.ignore(this.rectPreviewG);
    // World-space rings around lift shafts: cyan for paired, gold for armed.
    this.liftG = this.add.graphics().setDepth(MARKER_DEPTH - 8);
    this.uiCam.ignore(this.liftG);

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);
    this.input.on('wheel', this.onWheel, this);

    this.scale.on('resize', this.onResize, this);
    this.fileMenuCleanup = mountFileMenu(this, {
      position: 'builder',
      onExport: () => {
        if (!this.leaving) this.openExport();
      }
    });
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      if (this.fileMenuCleanup) {
        this.fileMenuCleanup();
        this.fileMenuCleanup = null;
      }
      saveLevel(this.level);
      if (this.uiCam && this.cameras.getCamera('builder-ui')) this.cameras.remove(this.uiCam);
      this.uiCam = null;
    });

    this.buildUi(this.scale.gameSize);
    cam.fadeIn(220, 0, 0, 0);
  }

  /// Paint tools: the ready-made blocks, then any custom prop or block sprites
  /// drawn in the Sprite Studio, then the hero start, the enemy stamp, erase,
  /// flood fill, the rectangle tool and pan.
  buildTools() {
    const custom = this.library.sprites
      .filter((s) => s.kind === 'block' || s.kind === 'prop')
      .map((s) => `sprite:${s.id}`);
    return [...PALETTE_TILES, ...custom, 'hero', 'enemy', 'lift', 'erase', 'fill', 'rect', 'pan'];
  }

  // --- Board rendering -------------------------------------------------------

  drawBoardBackdrop() {
    const g = this.add.graphics().setDepth(-60);
    if (this.uiCam) this.uiCam.ignore(g);
    const size = GRID * ISO_TILE;
    const p00 = project(0, 0);
    const p10 = project(size, 0);
    const p11 = project(size, size);
    const p01 = project(0, size);

    // Soft floor tint over the whole buildable diamond.
    g.fillStyle(0x17132c, 0.72);
    g.beginPath();
    g.moveTo(p00.x, p00.y);
    g.lineTo(p10.x, p10.y);
    g.lineTo(p11.x, p11.y);
    g.lineTo(p01.x, p01.y);
    g.closePath();
    g.fillPath();

    // Every eighth grid line, so empty cells are still easy to judge.
    g.lineStyle(1, 0x5f5294, 0.16);
    for (let c = 8; c < GRID; c += 8) {
      const v = c * ISO_TILE;
      const a = project(0, v);
      const b = project(size, v);
      g.lineBetween(a.x, a.y, b.x, b.y);
      const c1 = project(v, 0);
      const c2 = project(v, size);
      g.lineBetween(c1.x, c1.y, c2.x, c2.y);
    }

    g.lineStyle(2, 0x7a68b8, 0.6);
    g.beginPath();
    g.moveTo(p00.x, p00.y);
    g.lineTo(p10.x, p10.y);
    g.lineTo(p11.x, p11.y);
    g.lineTo(p01.x, p01.y);
    g.closePath();
    g.strokePath();
  }

  renderAllTiles() {
    // A reset swaps in a fresh level object, so the view follows it.
    this.tileView.floor = this.floor;
    this.tileView.refresh(this.cameras.main, true);
    this.renderProps();
  }

  /// Rebuilds every custom prop and block sprite from the floor's data.
  renderProps() {
    for (const img of this.propImages.values()) {
      if (img) img.destroy();
    }
    this.propImages.clear();
    for (const prop of this.floor.props || []) {
      this.setPropVisual(prop.x, prop.y);
    }
  }

  /// Re-renders the visible board after bulk edits, undo/redo or a floor swap.
  refreshBoard() {
    this.tileView.floor = this.floor;
    this.tileView.refresh(this.cameras.main, true);
    this.renderProps();
  }

  // --- Custom sprite placements ---------------------------------------------

  createPropImage(gx, gy, prop) {
    const sprite = findSprite(this.library, prop.spriteId);
    if (!sprite) return null;
    const key = `custom-${sprite.id}-0`;
    if (!this.textures.exists(key)) return null;
    const place = placementFor(sprite.kind);
    const center = cellCenter(gx, gy);
    const img = this.add.image(center.x, center.y + place.offsetY, key);
    img.setOrigin(0.5, 1);
    img.setScale(place.scale);
    img.setDepth(place.solid ? tileDepth(gx, gy) : floorDepth(gx, gy) + 0.2);
    if (this.uiCam) this.uiCam.ignore(img);
    return img;
  }

  setPropVisual(gx, gy) {
    const idx = cellIndex(gx, gy);
    const old = this.propImages.get(idx);
    if (old) {
      old.destroy();
      this.propImages.delete(idx);
    }
    const prop = getPropAt(this.floor, gx, gy);
    if (!prop) return;
    const img = this.createPropImage(gx, gy, prop);
    if (img) this.propImages.set(idx, img);
  }

  // --- Start and enemy markers ----------------------------------------------

  createMarkers() {
    this.startGlow = this.add
      .image(0, 0, 'fx-glow')
      .setDisplaySize(86, 60)
      .setTint(0xf4b942)
      .setAlpha(0.24)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(MARKER_DEPTH - 3);
    this.startShadow = this.add
      .image(0, 0, 'fx-shadow')
      .setDisplaySize(58, 23)
      .setAlpha(0.5)
      .setDepth(MARKER_DEPTH - 2);
    this.startMarker = this.add
      .sprite(0, 0, this.heroKeys[0])
      .setOrigin(0.5, 1)
      .setScale(ACTOR_SCALE)
      .setDepth(MARKER_DEPTH + 1);

    if (this.uiCam) {
      this.uiCam.ignore([this.startGlow, this.startShadow, this.startMarker]);
    }

    this.updateMarkers();
  }

  /// Rebuilds the animated preview sprite standing on every enemy placement.
  refreshEnemyMarkers() {
    for (const marker of this.enemyMarkers) {
      if (marker.sprite) marker.sprite.destroy();
      if (marker.shadow) marker.shadow.destroy();
    }
    this.enemyMarkers = [];
    for (const enemy of this.floor.enemies || []) {
      const def = ENEMY_BY_ID[enemy.type];
      if (!def) continue;
      const cell = resolveWalkable(this.floor, enemy, { preferSafe: false });
      const c = cellCenter(cell.x, cell.y);
      const keys = def.id === 'slime' ? this.enemyKeys : def.keys;
      const lift = def.flying ? (def.boss ? -14 : -9) : 0;
      const shadowW = def.boss ? (def.flying ? 62 : 86) : def.flying ? 34 : 46;
      const shadowH = def.boss ? (def.flying ? 24 : 32) : def.flying ? 14 : 18;
      const shadow = this.add
        .image(c.x, c.y + 4, 'fx-shadow')
        .setDisplaySize(shadowW, shadowH)
        .setAlpha(def.flying ? 0.32 : 0.46)
        .setDepth(MARKER_DEPTH - 2);
      const sprite = this.add
        .sprite(c.x, c.y + 6 + lift, keys[0])
        .setOrigin(0.5, 0.95)
        .setScale(ACTOR_SCALE)
        .setDepth(MARKER_DEPTH);
      if (def.alpha) sprite.setAlpha(def.alpha);
      if (this.uiCam) this.uiCam.ignore([shadow, sprite]);
      this.enemyMarkers.push({ sprite, shadow, keys, def, frame: -1 });
    }
  }

  /// The hero marker only belongs to the ground floor, where runs begin.
  updateMarkers() {
    if (!this.startMarker) return;
    const onStartFloor = this.floorIndex === 0;
    this.startMarker.setVisible(onStartFloor);
    this.startShadow.setVisible(onStartFloor);
    this.startGlow.setVisible(onStartFloor);
    const s = resolveWalkable(this.level.floors[0], this.level.start);
    const c = cellCenter(s.x, s.y);
    this.startMarker.setPosition(c.x, c.y + 5);
    this.startShadow.setPosition(c.x, c.y + 4);
    this.startGlow.setPosition(c.x, c.y - 10);
    this.startCell = s;
    this.refreshEnemyMarkers();
  }

  centerOnStart() {
    const s = resolveWalkable(this.level.floors[0], this.level.start);
    const c = cellCenter(s.x, s.y);
    const cam = this.cameras.main;
    cam.centerOn(c.x, c.y);
    if (this.panTarget) this.syncPanTarget();
    if (this.tileView) this.tileView.refresh(cam, true);
  }

  // --- Camera pan & zoom -----------------------------------------------------

  syncPanTarget() {
    const cam = this.cameras.main;
    this.panTarget.x = cam.scrollX;
    this.panTarget.y = cam.scrollY;
  }

  clampPanTarget() {
    const b = this.camBounds;
    const cam = this.cameras.main;
    this.panTarget.x = Phaser.Math.Clamp(this.panTarget.x, b.x - cam.width, b.x + b.width + cam.width);
    this.panTarget.y = Phaser.Math.Clamp(this.panTarget.y, b.y - cam.height, b.y + b.height + cam.height);
  }

  setZoom(value) {
    this.zoomTarget = Phaser.Math.Clamp(value, ZOOM_MIN, ZOOM_MAX);
    this.clampPanTarget();
  }

  onWheel(pointer, currentlyOver, deltaX, deltaY) {
    if (this.leaving) return;
    if (!deltaY) return;
    if (!this.pointerInWorld(pointer)) return;
    this.setZoom(this.zoomTarget * (deltaY > 0 ? 0.9 : 1.1));
  }

  // --- UI construction -------------------------------------------------------

  track(obj) {
    this.uiObjects.push(obj);
    // Interface objects belong to the UI camera only, so the map camera's zoom
    // and pan never touch them (and its input hit test never sees them).
    if (this.cameras.main && this.cameras.main.ignore) this.cameras.main.ignore(obj);
    return obj;
  }

  destroyUi() {
    for (const obj of this.uiObjects) {
      if (obj && obj.destroy) obj.destroy();
    }
    this.uiObjects = [];
    this.toolButtons = new Map();
    this.paletteButtons = [];
    this.paletteLayout = null;
    this.palettePrevButton = null;
    this.paletteNextButton = null;
    this.palettePageText = null;
    this.enemyChips = [];
    this.enemyStripG = null;
    this.enemyStripMetrics = null;
    this.enemyHpLabel = null;
    this.enemyHpValue = null;
    this.enemyHpMinus = null;
    this.enemyHpPlus = null;
    this.heroChips = [];
    this.heroStripG = null;
    this.heroStripMetrics = null;
    this.heroHpLabel = null;
    this.heroHpValue = null;
    this.heroHpMinus = null;
    this.heroHpPlus = null;
    this.hintText = null;
    this.titleText = null;
    this.homeButton = null;
    this.playButton = null;
    this.resetButton = null;
    this.studioButton = null;
    this.heroPick = null;
    this.enemyPick = null;
    this.minimapImage = null;
    this.minimapG = null;
    this.minimapRect = null;
    this.controlsRect = null;
    this.undoButton = null;
    this.redoButton = null;
    this.zoomOutButton = null;
    this.zoomInButton = null;
    this.floorTabs = [];
    this.copyFloorButton = null;
    this.clearFloorButton = null;
  }

  /// Creates the block buttons for the current palette page, destroying the
  /// previous page's buttons first so paging never piles up objects.
  buildPaletteButtons() {
    if (this.paletteButtons.length) {
      const dead = new Set(this.paletteButtons.map((entry) => entry.container));
      for (const container of dead) container.destroy();
      this.uiObjects = this.uiObjects.filter((obj) => !dead.has(obj));
      this.paletteButtons = [];
    }
    this.toolButtons = new Map();
    const layout = this.paletteLayout;
    if (!layout) return;
    const start = this.palettePage * layout.pageSize;
    const end = Math.min(this.tools.length, start + layout.pageSize);
    for (let i = start; i < end; i++) {
      const slot = i - start;
      const col = slot % layout.cols;
      const row = Math.floor(slot / layout.cols);
      const cx = layout.x + col * (layout.btnW + layout.gap) + layout.btnW / 2;
      const cy = layout.y + row * (layout.btnH + layout.gap) + layout.btnH / 2;
      const entry = this.createToolButton(this.tools[i], cx, cy, layout.btnW, layout.btnH);
      this.paletteButtons.push(entry);
      this.toolButtons.set(this.tools[i], entry);
    }
  }

  /// Flips the palette to another page of blocks.
  setPalettePage(page) {
    const layout = this.paletteLayout;
    if (!layout) return;
    const next = Phaser.Math.Clamp(page, 0, layout.pages - 1);
    if (next === this.palettePage) return;
    this.palettePage = next;
    this.buildPaletteButtons();
    this.refreshPalettePage();
    this.refreshToolSelection();
  }

  refreshPalettePage() {
    const layout = this.paletteLayout;
    if (!layout) return;
    const multi = layout.pages > 1;
    if (this.palettePageText) {
      this.palettePageText.setText(
        multi ? `Blocks ${this.palettePage + 1} / ${layout.pages}` : 'Blocks'
      );
    }
    if (this.palettePrevButton) {
      this.palettePrevButton.setEnabled(multi && this.palettePage > 0);
    }
    if (this.paletteNextButton) {
      this.paletteNextButton.setEnabled(multi && this.palettePage < layout.pages - 1);
    }
  }

  buildUi(gameSize) {
    this.destroyUi();
    const w = gameSize.width;
    const h = gameSize.height;
    const barH = this.barH;

    // --- Top bar ---
    const topG = this.track(this.add.graphics().setScrollFactor(0).setDepth(300000));
    topG.fillStyle(0x0d0a1c, 0.95);
    topG.fillRect(0, 0, w, barH);
    topG.lineStyle(1, UI.border, 0.85);
    topG.lineBetween(0, barH, w, barH);
    topG.lineStyle(1, 0xffffff, 0.05);
    topG.lineBetween(0, barH - 1, w, barH - 1);
    this.topG = topG;

    const btnY = barH / 2;
    const small = w < 360;
    const gap = small ? 4 : 6;
    const pickW = small ? 34 : 38;
    let lx = small ? 6 : 12;

    this.homeButton = this.track(
      makeButton(this, {
        x: lx + 21,
        y: btnY,
        w: 42,
        h: 38,
        icon: 'house',
        iconSize: 22,
        variant: 'ghost',
        onClick: () => this.goMenu()
      })
    );
    lx += 42 + gap;

    this.studioButton = this.track(
      makeButton(this, {
        x: lx + pickW / 2,
        y: btnY,
        w: pickW,
        h: 38,
        icon: 'paintbrush',
        iconSize: 19,
        variant: 'ghost',
        onClick: () => this.openStudio()
      })
    );
    lx += pickW + gap;

    this.heroPick = this.createPickerButton(lx + pickW / 2, btnY, pickW, () => this.cycleHero());
    lx += pickW + gap;
    this.enemyPick = this.createPickerButton(lx + pickW / 2, btnY, pickW, () => this.cycleEnemy());
    lx += pickW + gap;

    if (w >= 560) {
      const titleSize = w < 700 ? 19 : 22;
      this.titleText = this.track(
        this.add
          .text(lx + 2, btnY, 'DUNGEON BUILDER', {
            ...displayStyle(titleSize, '#ffe08a'),
            stroke: '#24132f',
            strokeThickness: 3
          })
          .setOrigin(0, 0.5)
          .setScrollFactor(0)
          .setDepth(300020)
      );
    }

    const playW = small ? 88 : 104;
    this.playButton = this.track(
      makeButton(this, {
        x: w - 12 - playW / 2,
        y: btnY,
        w: playW,
        h: 40,
        label: 'Play',
        icon: 'play',
        iconSize: small ? 17 : 20,
        variant: 'primary',
        fontSize: small ? 15 : 17,
        onClick: () => this.startPlay()
      })
    );

    const resetW = pickW;
    this.resetButton = this.track(
      makeButton(this, {
        x: w - 12 - playW - gap - 2 - resetW / 2,
        y: btnY,
        w: resetW,
        h: 38,
        icon: 'rotate-ccw',
        iconSize: 20,
        variant: this.resetArmed ? 'danger' : 'ghost',
        onClick: () => this.handleResetClick()
      })
    );

    // --- Palette ---
    // The tray shows two rows of blocks at a time and pages through the rest,
    // so the growing library of floor and prop blocks never buries the map.
    // Wide windows and short landscape screens fit ten columns; narrow portrait
    // phones switch to six (or five) columns.
    const wide = w >= 620 || (w >= h * 1.4 && w >= 480);
    const cols = wide ? 10 : w >= 336 ? 6 : 5;
    const tools = this.tools;
    const rows = Math.min(2, Math.max(1, Math.ceil(tools.length / cols)));
    const pageSize = cols * rows;
    const pages = Math.max(1, Math.ceil(tools.length / pageSize));
    this.palettePage = Phaser.Math.Clamp(this.palettePage, 0, pages - 1);
    const sideMargin = wide ? 12 : 10;
    const availW = Math.min(w - sideMargin * 2, wide ? 800 : 560);
    const btnW = Math.max(46, Math.floor((availW - gap * (cols - 1)) / cols));
    const btnH = 60;
    const panelPad = 8;
    const pagerH = 24;
    const gridW = cols * btnW + (cols - 1) * gap;
    const panelW = Math.min(w - 8, gridW + panelPad * 2);
    const panelH = pagerH + 4 + rows * btnH + (rows - 1) * gap + panelPad * 2;
    const panelX = Math.round((w - panelW) / 2);
    const panelY = h - panelH - 8;

    this.paletteRect = { x: panelX, y: panelY, w: panelW, h: panelH };

    const paletteG = this.track(this.add.graphics().setScrollFactor(0).setDepth(300000));
    drawRoundPanel(paletteG, panelX, panelY, panelW, panelH, {
      fill: 0x110d22,
      alpha: 0.94,
      border: UI.border,
      radius: 16
    });
    paletteG.lineStyle(1, 0xffffff, 0.05);
    paletteG.lineBetween(panelX + 16, panelY + 1, panelX + panelW - 16, panelY + 1);
    this.paletteG = paletteG;

    // Pager strip along the top of the tray: previous page, page label, next.
    const pagerY = panelY + panelPad + pagerH / 2;
    this.palettePrevButton = this.track(
      makeButton(this, {
        x: panelX + panelPad + 15,
        y: pagerY,
        w: 32,
        h: 22,
        icon: 'chevron-left',
        iconSize: 15,
        variant: 'ghost',
        radius: 9,
        onClick: () => this.setPalettePage(this.palettePage - 1)
      })
    );
    this.paletteNextButton = this.track(
      makeButton(this, {
        x: panelX + panelW - panelPad - 15,
        y: pagerY,
        w: 32,
        h: 22,
        icon: 'chevron-right',
        iconSize: 15,
        variant: 'ghost',
        radius: 9,
        onClick: () => this.setPalettePage(this.palettePage + 1)
      })
    );
    this.palettePageText = this.track(
      this.add
        .text(w / 2, pagerY, '', bodyStyle(11, '#b4adce'))
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(300020)
    );

    const gridX = panelX + (panelW - gridW) / 2;
    const gridY = panelY + panelPad + pagerH + 4;
    this.paletteLayout = { x: gridX, y: gridY, cols, rows, btnW, btnH, gap, pageSize, pages };
    this.buildPaletteButtons();
    this.refreshPalettePage();

    this.hintText = this.track(
      this.add
        .text(w / 2, panelY - 8, '', bodyStyle(11, '#b4adce', {
          align: 'center',
          wordWrap: { width: Math.max(120, w - 24) }
        }))
        .setOrigin(0.5, 1)
        .setScrollFactor(0)
        .setDepth(300020)
    );

    this.buildEnemyStrip(w);
    this.buildHeroStrip(w);
    this.refreshToolSelection();
    this.refreshPickers();
    this.updateHint();
    this.buildFloatingControls(w);
    this.refreshMinimapOverlay();
  }

  /// The enemy roster strip that slides in above the palette while the Enemy
  /// tool is active: one chip per type — the ten foes and the three giant
  /// bosses — tap to choose what gets stamped. A hit-point stepper below the
  /// roster sets how many hits the selected type survives, saved with the level.
  buildEnemyStrip(w) {
    const stripW = Math.min(w - 16, 430);
    const cols = w >= 520 ? 7 : 5;
    const rows = Math.max(1, Math.ceil(ENEMY_DEFS.length / cols));
    const pad = 5;
    const gap = 4;
    const chipW = Math.floor((stripW - pad * 2 - gap * (cols - 1)) / cols);
    const chipH = 38;
    const hpGap = 4;
    const hpRowH = 30;
    const chipsH = rows * chipH + (rows - 1) * gap;
    const stripH = pad * 2 + chipsH + hpGap + hpRowH;
    this.enemyStripW = stripW;
    this.enemyStripH = stripH;
    this.enemyStripX = Math.round((w - stripW) / 2);
    this.enemyStripCols = cols;

    const btnW = 32;
    const btnH = 26;
    const valueW = 44;
    const controlsRight = stripW - pad - 2;
    const plusCx = controlsRight - btnW / 2;
    const valueCx = controlsRight - btnW - 4 - valueW / 2;
    const minusCx = controlsRight - btnW - 4 - valueW - 4 - btnW / 2;
    const hpCy = pad + chipsH + hpGap + hpRowH / 2;
    this.enemyStripMetrics = {
      pad,
      gap,
      chipW,
      chipH,
      cols,
      rows,
      btnW,
      btnH,
      valueW,
      labelX: pad + 4,
      plusCx,
      valueCx,
      minusCx,
      hpCy
    };

    this.enemyStripG = this.track(this.add.graphics().setScrollFactor(0).setDepth(300040).setVisible(false));
    drawRoundPanel(this.enemyStripG, 0, 0, stripW, stripH, {
      fill: 0x110d22,
      alpha: 0.96,
      border: UI.border,
      radius: 14
    });
    const dividerY = pad + chipsH + hpGap / 2;
    this.enemyStripG.lineStyle(1, UI.border, 0.6);
    this.enemyStripG.lineBetween(pad + 4, dividerY, stripW - pad - 4, dividerY);
    this.enemyStripG.fillStyle(0x070611, 0.88);
    this.enemyStripG.fillRoundedRect(valueCx - valueW / 2, hpCy - 11, valueW, 22, 7);
    this.enemyStripG.lineStyle(1, UI.border, 0.8);
    this.enemyStripG.strokeRoundedRect(valueCx - valueW / 2, hpCy - 11, valueW, 22, 7);

    this.enemyChips = [];
    for (let i = 0; i < ENEMY_DEFS.length; i++) {
      const def = ENEMY_DEFS[i];
      const boss = !!def.boss;
      const container = this.add.container(0, 0).setDepth(300050).setVisible(false);
      const bg = this.add
        .rectangle(0, 0, chipW, chipH, 0x1a1530, 0.95)
        .setStrokeStyle(1.2, boss ? 0x9a6a2e : 0x3a3260, 0.9);
      container.add(bg);
      const img = this.add.image(0, -6, def.keys[0]).setDisplaySize(24, 24);
      container.add(img);
      const label = this.add.text(0, 12, def.name, bodyStyle(8, boss ? '#f2c37a' : '#cfc8e2')).setOrigin(0.5);
      container.add(label);
      container.setSize(chipW, chipH);
      container.setScrollFactor(0, 0, true);
      container.setInteractive(
        new Phaser.Geom.Rectangle(0, 0, chipW, chipH),
        Phaser.Geom.Rectangle.Contains
      );
      container.on('pointerdown', (pointer, localX, localY, event) => {
        if (event && event.stopPropagation) event.stopPropagation();
        this.enemyType = def.id;
        this.refreshEnemyChips();
        this.refreshEnemyHpControl();
        this.updateHint();
        haptic('tick');
      });
      this.track(container);
      this.enemyChips.push({ id: def.id, boss, container, bg, img, label });
    }

    this.enemyHpLabel = this.track(
      this.add
        .text(0, 0, '', bodyStyle(11, '#e9e4f5', { fontStyle: '600' }))
        .setOrigin(0, 0.5)
        .setScrollFactor(0)
        .setDepth(300060)
        .setVisible(false)
    );
    this.enemyHpValue = this.track(
      this.add
        .text(0, 0, '', bodyStyle(13, '#ffe08a', { fontStyle: '700' }))
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(300060)
        .setVisible(false)
    );
    this.enemyHpMinus = this.track(
      makeButton(this, {
        x: 0,
        y: 0,
        w: btnW,
        h: btnH,
        icon: 'minus',
        iconSize: 14,
        variant: 'secondary',
        depth: 300060,
        onClick: () => this.adjustEnemyHp(-1)
      })
    );
    this.enemyHpPlus = this.track(
      makeButton(this, {
        x: 0,
        y: 0,
        w: btnW,
        h: btnH,
        icon: 'plus',
        iconSize: 14,
        variant: 'secondary',
        depth: 300060,
        onClick: () => this.adjustEnemyHp(1)
      })
    );
    this.enemyHpMinus.setVisible(false);
    this.enemyHpPlus.setVisible(false);
    this.refreshEnemyChips();
    this.refreshEnemyHpControl();
  }

  refreshEnemyChips() {
    for (const chip of this.enemyChips) {
      const selected = chip.id === this.enemyType;
      chip.bg.setFillStyle(selected ? 0x2c234c : 0x1a1530, selected ? 1 : 0.95);
      chip.bg.setStrokeStyle(
        selected ? 2 : 1.2,
        selected ? UI.gold : chip.boss ? 0x9a6a2e : 0x3a3260,
        selected ? 1 : 0.9
      );
      chip.label.setColor(selected ? '#ffe08a' : chip.boss ? '#f2c37a' : '#cfc8e2');
    }
  }

  /// Shows the selected enemy type's hit points and keeps the stepper within
  /// the allowed range.
  refreshEnemyHpControl() {
    if (!this.enemyHpValue) return;
    const def = ENEMY_BY_ID[this.enemyType];
    const fallback = def ? def.hp : 1;
    const hp = getEnemyHp(this.level, this.enemyType, fallback);
    if (this.enemyHpLabel) this.enemyHpLabel.setText(`${def ? def.name : 'Enemy'} HP`);
    this.enemyHpValue.setText(String(hp)).setColor(hp !== fallback ? '#ffe08a' : '#e9e4f5');
    if (this.enemyHpMinus) this.enemyHpMinus.setEnabled(hp > ENEMY_HP_MIN);
    if (this.enemyHpPlus) this.enemyHpPlus.setEnabled(hp < ENEMY_HP_MAX);
  }

  adjustEnemyHp(delta) {
    const def = ENEMY_BY_ID[this.enemyType];
    if (!def) return;
    const current = getEnemyHp(this.level, this.enemyType, def.hp);
    const next = Phaser.Math.Clamp(current + delta, ENEMY_HP_MIN, ENEMY_HP_MAX);
    if (next === current) return;
    this.pushHistory();
    setEnemyHp(this.level, this.enemyType, next);
    this.refreshEnemyHpControl();
    this.updateHint();
    this.scheduleSave();
    haptic('tick');
  }

  /// Places the roster strip just above the hint line, or hides it when the
  /// Enemy tool is not selected. Returns its top edge when visible.
  layoutEnemyStrip() {
    const visible = this.tool === 'enemy';
    const metrics = this.enemyStripMetrics;
    if (!this.paletteRect || !metrics) return null;
    const paletteY = this.paletteRect.y;
    const hintH = this.hintText ? Math.max(13, this.hintText.height) : 14;
    const stripY = paletteY - 8 - hintH - 8 - this.enemyStripH;
    this.enemyStripY = stripY;
    if (this.enemyStripG) {
      this.enemyStripG.setVisible(visible).setPosition(this.enemyStripX, stripY);
    }
    const { pad, gap, chipW, chipH, cols, hpCy, labelX, plusCx, valueCx, minusCx } = metrics;
    for (let i = 0; i < this.enemyChips.length; i++) {
      const chip = this.enemyChips[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      chip.container.setVisible(visible);
      chip.container.setPosition(
        this.enemyStripX + pad + col * (chipW + gap) + chipW / 2,
        stripY + pad + row * (chipH + gap) + chipH / 2
      );
    }
    if (this.enemyHpLabel) {
      this.enemyHpLabel.setPosition(this.enemyStripX + labelX, stripY + hpCy).setVisible(visible);
    }
    if (this.enemyHpValue) {
      this.enemyHpValue.setPosition(this.enemyStripX + valueCx, stripY + hpCy).setVisible(visible);
    }
    if (this.enemyHpMinus) {
      this.enemyHpMinus.setPosition(this.enemyStripX + minusCx, stripY + hpCy).setVisible(visible);
    }
    if (this.enemyHpPlus) {
      this.enemyHpPlus.setPosition(this.enemyStripX + plusCx, stripY + hpCy).setVisible(visible);
    }
    return visible ? stripY : null;
  }

  /// Hero roster strip shown while the Place Hero tool is active: pick one of
  /// the four heroes to preview on the start marker and set how many life
  /// points that hero type has in this level.
  buildHeroStrip(w) {
    const stripW = Math.min(w - 16, 430);
    const cols = 4;
    const rows = 1;
    const pad = 5;
    const gap = 4;
    const chipW = Math.floor((stripW - pad * 2 - gap * (cols - 1)) / cols);
    const chipH = 38;
    const hpGap = 4;
    const hpRowH = 30;
    const chipsH = rows * chipH + (rows - 1) * gap;
    const stripH = pad * 2 + chipsH + hpGap + hpRowH;
    this.heroStripW = stripW;
    this.heroStripH = stripH;
    this.heroStripX = Math.round((w - stripW) / 2);

    const btnW = 32;
    const btnH = 26;
    const valueW = 44;
    const controlsRight = stripW - pad - 2;
    const plusCx = controlsRight - btnW / 2;
    const valueCx = controlsRight - btnW - 4 - valueW / 2;
    const minusCx = controlsRight - btnW - 4 - valueW - 4 - btnW / 2;
    const hpCy = pad + chipsH + hpGap + hpRowH / 2;
    this.heroStripMetrics = {
      pad,
      gap,
      chipW,
      chipH,
      cols,
      rows,
      btnW,
      btnH,
      valueW,
      labelX: pad + 4,
      plusCx,
      valueCx,
      minusCx,
      hpCy
    };

    this.heroStripG = this.track(this.add.graphics().setScrollFactor(0).setDepth(300040).setVisible(false));
    drawRoundPanel(this.heroStripG, 0, 0, stripW, stripH, {
      fill: 0x110d22,
      alpha: 0.96,
      border: UI.border,
      radius: 14
    });
    const dividerY = pad + chipsH + hpGap / 2;
    this.heroStripG.lineStyle(1, UI.border, 0.6);
    this.heroStripG.lineBetween(pad + 4, dividerY, stripW - pad - 4, dividerY);
    this.heroStripG.fillStyle(0x070611, 0.88);
    this.heroStripG.fillRoundedRect(valueCx - valueW / 2, hpCy - 11, valueW, 22, 7);
    this.heroStripG.lineStyle(1, UI.border, 0.8);
    this.heroStripG.strokeRoundedRect(valueCx - valueW / 2, hpCy - 11, valueW, 22, 7);

    this.heroChips = [];
    for (let i = 0; i < HERO_DEFS.length; i++) {
      const def = HERO_DEFS[i];
      const container = this.add.container(0, 0).setDepth(300050).setVisible(false);
      const bg = this.add
        .rectangle(0, 0, chipW, chipH, 0x1a1530, 0.95)
        .setStrokeStyle(1.2, 0x3a3260, 0.9);
      container.add(bg);
      const img = this.add.image(0, -6, def.keys[0]).setDisplaySize(24, 24);
      container.add(img);
      const label = this.add.text(0, 12, def.name, bodyStyle(8, '#cfc8e2')).setOrigin(0.5);
      container.add(label);
      container.setSize(chipW, chipH);
      container.setScrollFactor(0, 0, true);
      container.setInteractive(
        new Phaser.Geom.Rectangle(0, 0, chipW, chipH),
        Phaser.Geom.Rectangle.Contains
      );
      container.on('pointerdown', (pointer, localX, localY, event) => {
        if (event && event.stopPropagation) event.stopPropagation();
        if (this.heroId !== def.id) this.setBuilderHero(def.id);
      });
      this.track(container);
      this.heroChips.push({ id: def.id, container, bg, img, label });
    }

    this.heroHpLabel = this.track(
      this.add
        .text(0, 0, '', bodyStyle(11, '#e9e4f5', { fontStyle: '600' }))
        .setOrigin(0, 0.5)
        .setScrollFactor(0)
        .setDepth(300060)
        .setVisible(false)
    );
    this.heroHpValue = this.track(
      this.add
        .text(0, 0, '', bodyStyle(13, '#ffe08a', { fontStyle: '700' }))
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(300060)
        .setVisible(false)
    );
    this.heroHpMinus = this.track(
      makeButton(this, {
        x: 0,
        y: 0,
        w: btnW,
        h: btnH,
        icon: 'minus',
        iconSize: 14,
        variant: 'secondary',
        depth: 300060,
        onClick: () => this.adjustHeroHp(-1)
      })
    );
    this.heroHpPlus = this.track(
      makeButton(this, {
        x: 0,
        y: 0,
        w: btnW,
        h: btnH,
        icon: 'plus',
        iconSize: 14,
        variant: 'secondary',
        depth: 300060,
        onClick: () => this.adjustHeroHp(1)
      })
    );
    this.heroHpMinus.setVisible(false);
    this.heroHpPlus.setVisible(false);
    this.refreshHeroChips();
    this.refreshHeroHpControl();
  }

  refreshHeroChips() {
    for (const chip of this.heroChips) {
      const selected = chip.id === this.heroId;
      chip.bg.setFillStyle(selected ? 0x2c234c : 0x1a1530, selected ? 1 : 0.95);
      chip.bg.setStrokeStyle(selected ? 2 : 1.2, selected ? UI.gold : 0x3a3260, selected ? 1 : 0.9);
      chip.label.setColor(selected ? '#ffe08a' : '#cfc8e2');
    }
  }

  refreshHeroHpControl() {
    if (!this.heroHpValue) return;
    const def = HERO_BY_ID[this.heroId] || HERO_DEFS[0];
    const fallback = def.hp;
    const hp = getHeroHp(this.level, def.id, fallback);
    if (this.heroHpLabel) this.heroHpLabel.setText(`${def.name} HP`);
    this.heroHpValue.setText(String(hp)).setColor(hp !== fallback ? '#ffe08a' : '#e9e4f5');
    if (this.heroHpMinus) this.heroHpMinus.setEnabled(hp > HERO_HP_MIN);
    if (this.heroHpPlus) this.heroHpPlus.setEnabled(hp < HERO_HP_MAX);
  }

  adjustHeroHp(delta) {
    const def = HERO_BY_ID[this.heroId] || HERO_DEFS[0];
    const current = getHeroHp(this.level, def.id, def.hp);
    const next = Phaser.Math.Clamp(current + delta, HERO_HP_MIN, HERO_HP_MAX);
    if (next === current) return;
    this.pushHistory();
    setHeroHp(this.level, def.id, next);
    this.refreshHeroHpControl();
    this.updateHint();
    this.scheduleSave();
    haptic('tick');
  }

  /// Switches the hero previewed on the start marker and targeted by the hero
  /// hit-point stepper.
  setBuilderHero(id) {
    if (!HERO_BY_ID[id]) return;
    this.heroId = id;
    this.heroKeys = resolveHeroKeys(this.library, this.heroId, this.level.heroSprite);
    this.markerKnightFrame = -1;
    if (this.startMarker) this.startMarker.setTexture(this.heroKeys[0]);
    this.refreshPickers();
    this.refreshHeroToolPreview();
    this.refreshHeroChips();
    this.refreshHeroHpControl();
    this.updateHint();
    haptic('tick');
  }

  layoutHeroStrip() {
    const visible = this.tool === 'hero';
    const metrics = this.heroStripMetrics;
    if (!this.paletteRect || !metrics) return null;
    const paletteY = this.paletteRect.y;
    const hintH = this.hintText ? Math.max(13, this.hintText.height) : 14;
    const stripY = paletteY - 8 - hintH - 8 - this.heroStripH;
    if (this.heroStripG) {
      this.heroStripG.setVisible(visible).setPosition(this.heroStripX, stripY);
    }
    const { pad, gap, chipW, chipH, cols, hpCy, labelX, plusCx, valueCx, minusCx } = metrics;
    for (let i = 0; i < this.heroChips.length; i++) {
      const chip = this.heroChips[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      chip.container.setVisible(visible);
      chip.container.setPosition(
        this.heroStripX + pad + col * (chipW + gap) + chipW / 2,
        stripY + pad + row * (chipH + gap) + chipH / 2
      );
    }
    if (this.heroHpLabel) {
      this.heroHpLabel.setPosition(this.heroStripX + labelX, stripY + hpCy).setVisible(visible);
    }
    if (this.heroHpValue) {
      this.heroHpValue.setPosition(this.heroStripX + valueCx, stripY + hpCy).setVisible(visible);
    }
    if (this.heroHpMinus) {
      this.heroHpMinus.setPosition(this.heroStripX + minusCx, stripY + hpCy).setVisible(visible);
    }
    if (this.heroHpPlus) {
      this.heroHpPlus.setPosition(this.heroStripX + plusCx, stripY + hpCy).setVisible(visible);
    }
    return visible ? stripY : null;
  }

  /// Minimap, undo/redo and zoom buttons floating over the map on the left,
  /// with the floor bar right under them.
  buildFloatingControls(w) {
    const barH = this.barH;
    const small = w < 360;
    const mapSize = small ? 78 : 92;
    const mapX = small ? 8 : 10;
    const mapY = barH + 8;

    this.minimapRect = { x: mapX, y: mapY, w: mapSize, h: mapSize };
    const panelG = this.track(this.add.graphics().setScrollFactor(0).setDepth(300000));
    drawRoundPanel(panelG, mapX - 5, mapY - 5, mapSize + 10, mapSize + 10, {
      fill: 0x110d22,
      alpha: 0.92,
      border: UI.border,
      radius: 12
    });
    ensureMinimapTexture(this, MINIMAP_KEY);
    renderMinimap(this, MINIMAP_KEY, this.floor);
    this.minimapImage = this.track(
      this.add
        .image(mapX, mapY, MINIMAP_KEY)
        .setOrigin(0, 0)
        .setDisplaySize(mapSize, mapSize)
        .setScrollFactor(0)
        .setDepth(300020)
    );
    this.minimapG = this.track(this.add.graphics().setScrollFactor(0).setDepth(300030));

    const btn = small ? 34 : 38;
    const gap = 6;
    const col1 = mapX + mapSize + 14;
    const col2 = col1 + btn + gap;
    const row1 = mapY;
    const row2 = row1 + btn + gap;

    this.undoButton = this.track(
      makeButton(this, {
        x: col1 + btn / 2,
        y: row1 + btn / 2,
        w: btn,
        h: btn,
        icon: 'undo-2',
        iconSize: 18,
        variant: 'secondary',
        onClick: () => this.undo()
      })
    );
    this.redoButton = this.track(
      makeButton(this, {
        x: col2 + btn / 2,
        y: row1 + btn / 2,
        w: btn,
        h: btn,
        icon: 'redo-2',
        iconSize: 18,
        variant: 'secondary',
        onClick: () => this.redo()
      })
    );
    this.zoomOutButton = this.track(
      makeButton(this, {
        x: col1 + btn / 2,
        y: row2 + btn / 2,
        w: btn,
        h: btn,
        icon: 'minus',
        iconSize: 18,
        variant: 'ghost',
        onClick: () => this.setZoom(this.zoomTarget / 1.25)
      })
    );
    this.zoomInButton = this.track(
      makeButton(this, {
        x: col2 + btn / 2,
        y: row2 + btn / 2,
        w: btn,
        h: btn,
        icon: 'plus',
        iconSize: 18,
        variant: 'ghost',
        onClick: () => this.setZoom(this.zoomTarget * 1.25)
      })
    );

    // Floor bar under the map: one tab per storey, then copy and clear. Ten
    // floors wrap onto extra rows instead of running off a narrow screen.
    const floorY = row2 + btn + 10 + 6;
    const tabW = small ? 28 : 32;
    const tabH = small ? 28 : 32;
    const tabGap = 4;
    const iconW = tabW + 2;
    const maxRowW = Math.max(tabW * 4 + tabGap * 3, Math.min(w - mapX * 2, 560));
    const items = [];
    for (let i = 0; i < MAX_FLOORS; i++) items.push({ type: 'tab', index: i, w: tabW });
    items.push({ type: 'copy', w: iconW });
    items.push({ type: 'clear', w: iconW });

    this.floorTabs = [];
    let fx = 0;
    let fy = 0;
    let right = col2 + btn + 6;
    let bottom = floorY;
    for (const item of items) {
      if (fx > 0 && fx + item.w > maxRowW) {
        fx = 0;
        fy += tabH + tabGap;
      }
      const cx = mapX + fx + item.w / 2;
      const cy = floorY + fy + tabH / 2;
      if (item.type === 'tab') {
        const tab = this.track(
          makeButton(this, {
            x: cx,
            y: cy,
            w: tabW,
            h: tabH,
            label: String(item.index + 1),
            fontSize: small ? 12 : 13,
            variant: 'secondary',
            onClick: () => this.handleFloorTab(item.index)
          })
        );
        this.floorTabs.push(tab);
      } else if (item.type === 'copy') {
        this.copyFloorButton = this.track(
          makeButton(this, {
            x: cx,
            y: cy,
            w: iconW,
            h: tabH,
            icon: 'copy',
            iconSize: 16,
            variant: 'ghost',
            onClick: () => this.handleCopyFloor()
          })
        );
      } else {
        this.clearFloorButton = this.track(
          makeButton(this, {
            x: cx,
            y: cy,
            w: iconW,
            h: tabH,
            icon: 'trash-2',
            iconSize: 16,
            variant: 'ghost',
            onClick: () => this.handleClearFloor()
          })
        );
      }
      right = Math.max(right, cx + item.w / 2 + 6);
      bottom = Math.max(bottom, floorY + fy + tabH);
      fx += item.w + tabGap;
    }

    const left = Math.max(0, mapX - 8);
    this.controlsRect = {
      x: left,
      y: barH,
      w: right - left,
      h: bottom + 8 - barH
    };
    this.refreshHistoryButtons();
    this.refreshFloorTabs();
  }

  refreshHistoryButtons() {
    if (this.undoButton) this.undoButton.setEnabled(this.history.undo.length > 0);
    if (this.redoButton) this.redoButton.setEnabled(this.history.redo.length > 0);
  }

  refreshFloorTabs() {
    for (let i = 0; i < this.floorTabs.length; i++) {
      const tab = this.floorTabs[i];
      const exists = i < this.level.floors.length;
      const active = i === this.floorIndex;
      const armed = this.copyFloorArmed === i;
      tab.setVariant(active ? 'primary' : armed ? 'danger' : exists ? 'secondary' : 'ghost');
      tab.setEnabled(true);
      tab.setAlpha(exists || active ? 1 : 0.72);
    }
    if (this.copyFloorButton) {
      this.copyFloorButton.setVariant(this.copyFloorArmed !== null ? 'primary' : 'ghost');
    }
    if (this.clearFloorButton) {
      this.clearFloorButton.setVariant('ghost');
    }
  }

  /// Switches the editor to another floor, creating the storey the first time
  /// its tab is opened.
  selectFloor(index) {
    const i = Phaser.Math.Clamp(index, 0, MAX_FLOORS - 1);
    if (i >= this.level.floors.length) ensureFloor(this.level, i);
    this.floorIndex = i;
    this.floor = this.level.floors[i];
    this.cancelGestures();
    this.lastPaintCell = null;
    this.tileView.floor = this.floor;
    this.refreshBoard();
    this.updateMarkers();
    this.refreshMinimap();
    this.refreshFloorTabs();
    this.updateHint();
    this.scheduleSave();
  }

  handleFloorTab(i) {
    haptic('tick');
    if (this.copyFloorArmed !== null) {
      const from = this.copyFloorArmed;
      this.copyFloorArmed = null;
      if (from !== i) {
        this.pushHistory();
        copyFloor(this.level, from, i);
        this.selectFloor(i);
        haptic('impact');
        this.flashHint(`Copied floor ${from + 1} to floor ${i + 1}`);
        return;
      }
      this.refreshFloorTabs();
      this.updateHint();
    }
    if (i === this.floorIndex) return;
    this.selectFloor(i);
  }

  handleCopyFloor() {
    if (this.copyFloorArmed === this.floorIndex) this.copyFloorArmed = null;
    else this.copyFloorArmed = this.floorIndex;
    this.refreshFloorTabs();
    this.updateHint();
  }

  handleClearFloor() {
    if (!this.floor) return;
    this.pushHistory();
    clearFloor(this.level, this.floorIndex);
    if (this.pendingLift && this.pendingLift.floor === this.floorIndex) this.pendingLift = null;
    this.tileView.floor = this.floor;
    this.refreshBoard();
    this.afterBulkEdit();
    this.refreshFloorTabs();
    haptic('impact');
    this.flashHint(`Floor ${this.floorIndex + 1} cleared`);
  }

  refreshMinimap() {
    renderMinimap(this, MINIMAP_KEY, this.floor);
  }

  refreshMinimapOverlay() {
    const g = this.minimapG;
    const r = this.minimapRect;
    if (!g || !r) return;
    g.clear();
    const cam = this.cameras.main;
    const zoom = cam.zoom || 1;
    const viewW = cam.width / zoom;
    const viewH = cam.height / zoom;
    const left = cam.scrollX + cam.width * cam.originX - viewW / 2;
    const top = cam.scrollY + cam.height * cam.originY - viewH / 2;
    const right = left + viewW;
    const bottom = top + viewH;
    const toMap = (wx, wy) => {
      const gx = wx / (HALF_W * 2) + wy / (HALF_H * 2);
      const gy = wy / (HALF_H * 2) - wx / (HALF_W * 2);
      return { x: r.x + (gx / GRID) * r.w, y: r.y + (gy / GRID) * r.h };
    };
    const corners = [toMap(left, top), toMap(right, top), toMap(right, bottom), toMap(left, bottom)];
    g.fillStyle(0xf4b942, 0.16);
    g.beginPath();
    g.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < 4; i++) g.lineTo(corners[i].x, corners[i].y);
    g.closePath();
    g.fillPath();
    g.lineStyle(1.4, 0xffe08a, 0.95);
    g.beginPath();
    g.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < 4; i++) g.lineTo(corners[i].x, corners[i].y);
    g.closePath();
    g.strokePath();

    const mark = (cell, color, radius = 2.6) => {
      if (!cell) return;
      const mx = r.x + ((cell.x + 0.5) / GRID) * r.w;
      const my = r.y + ((cell.y + 0.5) / GRID) * r.h;
      g.fillStyle(color, 1);
      g.fillCircle(mx, my, radius);
      g.lineStyle(1, 0x0b0a18, 0.9);
      g.strokeCircle(mx, my, radius);
    };
    if (this.floorIndex === 0) mark(this.startCell, 0xf4b942);
    for (const enemy of this.floor.enemies || []) {
      const def = ENEMY_BY_ID[enemy.type];
      mark(enemy, def ? def.tint : 0xe45757, 2.2);
    }
    for (const lift of this.floor.lifts || []) {
      mark(lift, Number.isInteger(lift.toFloor) ? 0x49d6ff : 0x8fa3c8, 2.4);
    }
    if (this.pendingLift && this.pendingLift.floor === this.floorIndex) {
      mark(this.pendingLift, 0xffd257, 3);
    }
  }

  /// A small thumbnail button in the top bar for the custom hero or enemy
  /// skin: tapping it cycles through the sprites saved in the studio.
  createPickerButton(x, y, size, onTap) {
    const container = this.add.container(x, y).setDepth(300030);
    const bg = this.add.rectangle(0, 0, size, size, 0x171329, 1).setStrokeStyle(1.2, UI.border, 0.9);
    container.add(bg);
    const img = this.add.image(0, 0, 'knight-0').setDisplaySize(size - 10, size - 10);
    container.add(img);
    container.setSize(size, size);
    container.setScrollFactor(0, 0, true);
    container.setInteractive(new Phaser.Geom.Rectangle(0, 0, size, size), Phaser.Geom.Rectangle.Contains);
    container.on('pointerdown', (pointer, localX, localY, event) => {
      if (event && event.stopPropagation) event.stopPropagation();
      haptic('tick');
      if (onTap) onTap();
    });
    const api = { container, bg, img, size };
    this.track(container);
    return api;
  }

  refreshPickers() {
    if (this.heroPick) {
      const hero = findSprite(this.library, this.level.heroSprite);
      const key = hero ? `custom-${hero.id}-0` : this.heroKeys[0];
      if (this.textures.exists(key)) {
        this.heroPick.img.setTexture(key);
        this.heroPick.img.setDisplaySize(this.heroPick.size - 10, this.heroPick.size - 10);
      }
      this.heroPick.bg.setStrokeStyle(hero ? 2 : 1.2, hero ? UI.gold : UI.border, hero ? 1 : 0.9);
    }
    if (this.enemyPick) {
      const enemy = findSprite(this.library, this.level.enemySprite);
      const key = enemy ? `custom-${enemy.id}-0` : 'slime-0';
      if (this.textures.exists(key)) {
        this.enemyPick.img.setTexture(key);
        this.enemyPick.img.setDisplaySize(this.enemyPick.size - 10, this.enemyPick.size - 10);
      }
      this.enemyPick.bg.setStrokeStyle(enemy ? 2 : 1.2, enemy ? UI.gold : UI.border, enemy ? 1 : 0.9);
    }
  }

  cycleHero() {
    this.cycleActorSprite('hero', 'heroSprite', null);
  }

  /// Keeps the Place Hero palette button showing the hero's current sprite.
  refreshHeroToolPreview() {
    const entry = this.toolButtons.get('hero');
    if (!entry || !entry.preview) return;
    const key = this.heroKeys[0];
    if (this.textures.exists(key)) entry.preview.setTexture(key);
  }

  cycleEnemy() {
    this.cycleActorSprite('enemy', 'enemySprite', DEFAULT_ENEMY_KEYS);
  }

  cycleActorSprite(kind, field, fallbackKeys) {
    const list = this.library.sprites.filter((s) => s.kind === kind);
    if (!list.length) {
      this.flashHint(`Draw ${kind === 'enemy' ? 'an enemy' : 'a hero'} in the Sprite Studio first`);
      return;
    }
    const ids = [null, ...list.map((s) => s.id)];
    const current = this.level[field] || null;
    const next = ids[(ids.indexOf(current) + 1) % ids.length];
    this.level[field] = next;
    if (kind === 'hero') {
      this.heroKeys = resolveHeroKeys(this.library, this.heroId, next);
      this.markerKnightFrame = -1;
      this.startMarker.setTexture(this.heroKeys[0]);
      this.refreshHeroToolPreview();
    } else {
      // The custom enemy skin dresses every slime the level spawns.
      this.enemyKeys = frameKeysFor(this.library, next, fallbackKeys);
    }
    const sprite = findSprite(this.library, next);
    this.flashHint(sprite ? sprite.name : kind === 'hero' ? 'Knight' : 'Slime');
    this.refreshPickers();
    this.updateMarkers();
    this.scheduleSave();
  }

  createToolButton(tool, cx, cy, btnW, btnH) {
    const isTile = typeof tool === 'number';
    const customId = spriteIdOf(tool);
    const customSprite = customId ? findSprite(this.library, customId) : null;
    const container = this.add.container(cx, cy).setDepth(300030);
    const bg = this.add.rectangle(0, 0, btnW, btnH, 0x1a1530, 0.92).setStrokeStyle(1.2, 0x3a3260, 0.9);
    container.add(bg);

    let preview;
    let iconPreview = false;
    if (isTile) {
      const key = tileTexture(tool, 0, 0, 0);
      preview = this.add.image(0, -9, key);
      const scale = Math.min((btnW - 14) / preview.width, 34 / preview.height);
      preview.setScale(scale);
      container.add(preview);
    } else if (customSprite) {
      const key = `custom-${customSprite.id}-0`;
      preview = this.add.image(0, -9, this.textures.exists(key) ? key : 'tile-crate');
      const scale = Math.min((btnW - 16) / 24, 34 / 24);
      preview.setScale(scale);
      container.add(preview);
    } else if (tool === 'hero') {
      preview = this.add.image(0, -9, this.heroKeys[0]);
      const scale = Math.min((btnW - 16) / 24, 34 / 24);
      preview.setScale(scale);
      container.add(preview);
    } else {
      const iconName = TOOL_ICONS[tool] || 'hand';
      preview = this.add.image(0, -9, `icon-${iconName}`).setDisplaySize(22, 22);
      iconPreview = true;
      container.add(preview);
    }

    let labelStr;
    if (isTile) labelStr = TILE_DEFS[tool].name;
    else if (customSprite) labelStr = customSprite.name;
    else labelStr = TOOL_LABELS[tool];
    const label = this.add.text(0, 22, labelStr, bodyStyle(10, '#d3cde6')).setOrigin(0.5);
    container.add(label);

    // Children of a Container do not inherit its scroll factor by default.
    container.setScrollFactor(0, 0, true);
    container.setSize(btnW, btnH);
    // Phaser normalises the pointer by the display origin, so the hit area
    // spans (0,0)–(btnW,btnH).
    container.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, btnW, btnH),
      Phaser.Geom.Rectangle.Contains
    );
    container.on('pointerover', () => {
      if (this.tool !== tool) bg.setFillStyle(0x231c40, 0.97);
    });
    container.on('pointerout', () => {
      if (this.tool !== tool) bg.setFillStyle(0x1a1530, 0.92);
    });
    container.on('pointerdown', (pointer, localX, localY, event) => {
      if (event && event.stopPropagation) event.stopPropagation();
      this.selectTool(tool);
      haptic('tick');
    });

    this.track(container);
    return { container, bg, label, preview, iconPreview, tool, custom: !!customSprite };
  }

  refreshToolSelection() {
    for (const entry of this.toolButtons.values()) {
      const selected = entry.tool === this.tool;
      entry.bg.setFillStyle(selected ? 0x2c234c : 0x1a1530, selected ? 1 : 0.92);
      entry.bg.setStrokeStyle(selected ? 2 : 1.2, selected ? UI.gold : 0x3a3260, selected ? 1 : 0.9);
      entry.label.setColor(selected ? '#ffe08a' : '#d3cde6');
      if (entry.iconPreview) entry.preview.setTint(selected ? 0xffe08a : 0xc7c0dc);
    }
  }

  selectTool(tool) {
    if (this.tool === tool) return;
    this.tool = tool;
    if (tool !== 'lift') this.pendingLift = null;
    if (typeof tool === 'number' || tool === 'erase') this.areaMaterial = tool;
    this.cancelGestures();
    this.lastPaintCell = null;
    this.refreshToolSelection();
    this.updateHint();
  }

  cancelGestures() {
    this.painting = false;
    this.panning = false;
    this.paintPointerId = -1;
    this.panPointerId = -1;
    this.rectPointerId = -1;
    this.rectStart = null;
    this.rectCurrent = null;
    this.pinch = null;
    this.minimapPointerId = -1;
    this.worldPointers.clear();
    this.clearRectPreview();
  }

  clearRectPreview() {
    if (this.rectPreviewG) this.rectPreviewG.clear();
  }

  updateHint() {
    if (!this.hintText || !this.hintText.active) return;
    let base;
    const customId = spriteIdOf(this.tool);
    const customSprite = customId ? findSprite(this.library, customId) : null;
    const materialName =
      this.areaMaterial === 'erase' ? 'erase' : TILE_DEFS[this.areaMaterial].name.toLowerCase();
    const enemyDef = ENEMY_BY_ID[this.enemyType];
    if (this.flashMessage) {
      base = this.flashMessage;
    } else if (this.resetArmed) {
      base = this.touch
        ? 'Tap reset again to restore the sample dungeon'
        : 'Click reset again to restore the sample dungeon';
    } else if (this.copyFloorArmed !== null) {
      base = `Copy floor ${this.copyFloorArmed + 1}: tap another floor tab to paste it there`;
    } else if (this.tool === 'lift') {
      if (this.pendingLift) {
        const pf = this.pendingLift.floor + 1;
        base =
          this.pendingLift.floor === this.floorIndex
            ? `Lift armed on floor ${pf}: switch to another floor tab and tap its partner cell`
            : `Lift armed on floor ${pf}: tap a cell on this floor to pair it`;
      } else {
        base = this.touch
          ? 'Lift: tap a floor cell to place a shaft, then tap its partner on another floor'
          : 'Lift: click a floor cell to place a shaft, then click its partner on another floor';
      }
    } else if (this.tool === 'pan') {
      base = this.touch
        ? 'Pan: drag to look around  ·  Pinch to zoom'
        : 'Pan: drag to look around  ·  Wheel zooms  ·  Right-drag works too';
    } else if (this.tool === 'fill') {
      base = this.touch
        ? `Fill: tap a region to flood it with ${materialName}`
        : `Fill: click a region to flood it with ${materialName}`;
    } else if (this.tool === 'rect') {
      base = `Rect: drag a rectangle of ${materialName}`;
    } else if (this.tool === 'hero') {
      const heroDef = HERO_BY_ID[this.heroId] || HERO_DEFS[0];
      const hp = getHeroHp(this.level, heroDef.id, heroDef.hp);
      if (this.floorIndex !== 0) {
        base = 'Place Hero: switch to floor 1 — runs always begin on the ground floor';
      } else {
        base = this.touch
          ? `Place Hero: tap a walkable floor tile to set the start (${heroDef.name} · ${hp} HP)`
          : `Place Hero: click a walkable floor tile to set the start (${heroDef.name} · ${hp} HP)`;
      }
    } else if (this.tool === 'enemy') {
      const label = enemyDef ? `${enemyDef.title}${enemyDef.boss ? ' (guardian)' : ''}` : 'enemy';
      const hp = enemyDef ? getEnemyHp(this.level, this.enemyType, enemyDef.hp) : 1;
      base = this.touch
        ? `Tap to place: ${label} (${hp} HP)`
        : `Click to place: ${label} (${hp} HP)`;
    } else if (this.tool === 'erase') {
      base = this.touch
        ? 'Erase: tap or drag tiles to clear them'
        : 'Erase: click or drag tiles to clear them';
    } else if (customId) {
      const what = customSprite && customSprite.kind === 'block' ? 'block' : 'prop';
      base = this.touch
        ? `Tap or drag to place ${customSprite ? customSprite.name : `your ${what}`}`
        : `Click or drag to place ${customSprite ? customSprite.name : `your ${what}`}`;
    } else {
      base = this.touch
        ? 'Tap or drag tiles to paint  ·  Use Pan to move the map'
        : 'Click or drag to paint  ·  Right-drag or Pan tool to move';
    }
    this.hintText.setText(`${base}   ·   ${this.saveState}`);
    if (this.paletteRect) {
      this.dragBottom = this.paletteRect.y - 10 - this.hintText.height - 4;
    }
    const stripTop = this.layoutEnemyStrip();
    const heroStripTop = this.layoutHeroStrip();
    const visibleStripTop = stripTop !== null ? stripTop : heroStripTop;
    if (visibleStripTop !== null) {
      this.dragBottom = visibleStripTop - 6;
    }
  }

  flashHint(text) {
    this.flashMessage = text;
    if (this.flashTimer) this.flashTimer.remove();
    this.flashTimer = this.time.delayedCall(1700, () => {
      this.flashTimer = null;
      this.flashMessage = null;
      this.updateHint();
    });
    this.updateHint();
  }

  // --- Undo / redo -----------------------------------------------------------

  snapshot() {
    return {
      start: { ...this.level.start },
      enemyHp: { ...(this.level.enemyHp || {}) },
      heroHp: { ...(this.level.heroHp || {}) },
      floors: this.level.floors.map((floor) => ({
        tiles: Uint8Array.from(floor.tiles),
        props: (floor.props || []).map((p) => ({ ...p })),
        enemies: (floor.enemies || []).map((e) => ({ ...e })),
        lifts: (floor.lifts || []).map((l) => ({ ...l }))
      }))
    };
  }

  pushHistory() {
    this.history.undo.push(this.snapshot());
    if (this.history.undo.length > HISTORY_LIMIT) this.history.undo.shift();
    this.history.redo.length = 0;
    this.refreshHistoryButtons();
  }

  undo() {
    if (!this.history.undo.length) return;
    this.history.redo.push(this.snapshot());
    this.restoreSnapshot(this.history.undo.pop());
    haptic('tick');
  }

  redo() {
    if (!this.history.redo.length) return;
    this.history.undo.push(this.snapshot());
    this.restoreSnapshot(this.history.redo.pop());
    haptic('tick');
  }

  restoreSnapshot(snap) {
    this.level.enemyHp = { ...(snap.enemyHp || {}) };
    this.level.heroHp = { ...(snap.heroHp || {}) };
    this.level.floors = (snap.floors || []).map((f) => ({
      tiles: Uint8Array.from(f.tiles),
      props: (f.props || []).map((p) => ({ ...p })),
      enemies: (f.enemies || []).map((e) => ({ ...e })),
      lifts: (f.lifts || []).map((l) => ({ ...l }))
    }));
    if (!this.level.floors.length) this.level.floors.push(blankFloor());
    this.level.floorCount = this.level.floors.length;
    if (snap.start && inBounds(snap.start.x, snap.start.y)) {
      this.level.start = { x: snap.start.x, y: snap.start.y };
    }
    this.floorIndex = Phaser.Math.Clamp(this.floorIndex, 0, this.level.floors.length - 1);
    this.floor = this.level.floors[this.floorIndex];
    this.pendingLift = null;
    this.tileView.floor = this.floor;
    this.refreshBoard();
    this.afterBulkEdit();
    this.refreshFloorTabs();
    this.refreshEnemyHpControl();
    this.refreshHeroHpControl();
    this.updateHint();
    this.refreshHistoryButtons();
  }

  afterBulkEdit() {
    this.updateMarkers();
    this.refreshMinimap();
    this.scheduleSave();
  }

  // --- Fill and rectangle tools ----------------------------------------------

  applyFloodFill(sx, sy) {
    const material = this.areaMaterial;
    const erase = material === 'erase';
    const target = getTile(this.floor, sx, sy);
    if (erase ? target === TILE.VOID : target === material) return;

    const seen = new Uint8Array(GRID * GRID);
    const stack = [[sx, sy]];
    const cells = [];
    while (stack.length) {
      const [x, y] = stack.pop();
      if (!inBounds(x, y)) continue;
      const i = cellIndex(x, y);
      if (seen[i]) continue;
      seen[i] = 1;
      if (getTile(this.floor, x, y) !== target) continue;
      cells.push([x, y]);
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    if (!cells.length) return;

    this.pushHistory();
    for (const [x, y] of cells) {
      if (erase) {
        removePropAt(this.floor, x, y);
        this.writeTile(x, y, TILE.VOID);
      } else {
        this.writeTile(x, y, material);
      }
    }
    this.refreshBoard();
    this.afterBulkEdit();
    haptic('tick');
  }

  applyRect() {
    const start = this.rectStart;
    const end = this.rectCurrent;
    this.rectPointerId = -1;
    this.rectStart = null;
    this.rectCurrent = null;
    this.clearRectPreview();
    if (!start || !end) return;

    const x0 = Math.min(start.x, end.x);
    const x1 = Math.max(start.x, end.x);
    const y0 = Math.min(start.y, end.y);
    const y1 = Math.max(start.y, end.y);
    const material = this.areaMaterial;
    const erase = material === 'erase';

    let changed = false;
    for (let y = y0; y <= y1 && !changed; y++) {
      for (let x = x0; x <= x1; x++) {
        if (erase) {
          if (getTile(this.floor, x, y) !== TILE.VOID || getPropAt(this.floor, x, y)) {
            changed = true;
            break;
          }
        } else if (getTile(this.floor, x, y) !== material) {
          changed = true;
          break;
        }
      }
    }
    if (!changed) return;

    this.pushHistory();
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (erase) {
          removePropAt(this.floor, x, y);
          this.writeTile(x, y, TILE.VOID);
        } else {
          this.writeTile(x, y, material);
        }
      }
    }
    this.refreshBoard();
    this.afterBulkEdit();
    haptic('tick');
  }

  drawRectPreview() {
    const g = this.rectPreviewG;
    if (!g) return;
    g.clear();
    if (!this.rectStart || !this.rectCurrent) return;
    const x0 = Math.min(this.rectStart.x, this.rectCurrent.x);
    const x1 = Math.max(this.rectStart.x, this.rectCurrent.x);
    const y0 = Math.min(this.rectStart.y, this.rectCurrent.y);
    const y1 = Math.max(this.rectStart.y, this.rectCurrent.y);
    // The four outer points of the isometric block of cells.
    const pts = [
      [(x0 - y0) * HALF_W, (x0 + y0) * HALF_H - HALF_H],
      [(x1 - y0) * HALF_W + HALF_W, (x1 + y0) * HALF_H],
      [(x1 - y1) * HALF_W, (x1 + y1) * HALF_H + HALF_H],
      [(x0 - y1) * HALF_W - HALF_W, (x0 + y1) * HALF_H]
    ];
    g.fillStyle(0xf4b942, 0.22);
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < 4; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    g.fillPath();
    g.lineStyle(2, 0xffe08a, 0.9);
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < 4; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    g.strokePath();
  }

  // --- Actions ---------------------------------------------------------------

  handleResetClick() {
    if (!this.resetArmed) {
      this.resetArmed = true;
      if (this.resetButton) this.resetButton.setVariant('danger');
      this.updateHint();
      if (this.armTimer) this.armTimer.remove();
      this.armTimer = this.time.delayedCall(2600, () => {
        this.armTimer = null;
        if (this.resetArmed) {
          this.resetArmed = false;
          if (this.resetButton) this.resetButton.setVariant('ghost');
          this.updateHint();
        }
      });
      return;
    }

    this.resetArmed = false;
    if (this.armTimer) {
      this.armTimer.remove();
      this.armTimer = null;
    }
    // Cancel any half-finished gesture before swapping the board.
    this.cancelGestures();
    this.lastPaintCell = null;

    this.level = resetSavedLevel();
    this.floorIndex = 0;
    this.floor = this.level.floors[0];
    playTheme(this.level.musicId || null);
    this.pendingLift = null;
    this.copyFloorArmed = null;
    this.tileView.floor = this.floor;
    this.heroKeys = resolveHeroKeys(this.library, this.heroId, this.level.heroSprite);
    this.enemyKeys = frameKeysFor(this.library, this.level.enemySprite, DEFAULT_ENEMY_KEYS);
    this.markerKnightFrame = -1;
    this.history.undo.length = 0;
    this.history.redo.length = 0;
    this.renderAllTiles();
    this.refreshPickers();
    this.refreshHeroToolPreview();
    this.updateMarkers();
    this.refreshMinimap();
    this.refreshHistoryButtons();
    this.refreshFloorTabs();
    this.refreshEnemyHpControl();
    this.refreshHeroHpControl();
    this.centerOnStart();
    saveLevel(this.level);
    this.saveState = 'Saved';
    if (this.resetButton) this.resetButton.setVariant('ghost');
    this.updateHint();
    haptic('tick');
  }

  scheduleSave() {
    this.saveState = 'Saving…';
    this.updateHint();
    if (this.saveTimer) this.saveTimer.remove();
    this.saveTimer = this.time.delayedCall(320, () => {
      this.saveTimer = null;
      this.saveState = saveLevel(this.level) ? 'Saved' : 'Storage off';
      this.updateHint();
    });
  }

  goMenu() {
    if (this.leaving) return;
    this.leaving = true;
    saveLevel(this.level);
    this.scene.start('Menu');
  }

  startPlay() {
    if (this.leaving) return;
    this.leaving = true;
    saveLevel(this.level);
    this.scene.start('Play');
  }

  openStudio() {
    if (this.leaving) return;
    this.leaving = true;
    saveLevel(this.level);
    this.scene.start('Studio', { from: 'Builder' });
  }

  openExport() {
    if (this.leaving) return;
    this.leaving = true;
    saveLevel(this.level);
    this.scene.start('Export', { from: 'Builder' });
  }

  // --- World pointer handling ------------------------------------------------

  pickCell(wx, wy) {
    const base = worldToCell(wx, wy);
    let best = null;
    let bestDepth = -Infinity;

    // Tall blocks painted in front of the base cell can cover the pointer.
    for (let dgx = 0; dgx <= 3; dgx++) {
      for (let dgy = 0; dgy <= 3; dgy++) {
        const gx = base.x + dgx;
        const gy = base.y + dgy;
        if (!inBounds(gx, gy)) continue;
        const tileId = getTile(this.floor, gx, gy);
        const def = TILE_DEFS[tileId];
        if (!def || !def.lift || def.lift <= 0) continue;
        const center = cellCenter(gx, gy);
        const relY = wy - center.y;
        if (Math.abs(wx - center.x) <= HALF_W && relY >= -def.lift - HALF_H && relY <= HALF_H) {
          const depth = gx + gy;
          if (depth > bestDepth) {
            bestDepth = depth;
            best = { x: gx, y: gy };
          }
        }
      }
    }

    // Custom blocks placed on cells in front cover the pointer the same way.
    for (const prop of this.floor.props || []) {
      const gx = prop.x;
      const gy = prop.y;
      if (gx < base.x || gy < base.y || gx > base.x + 3 || gy > base.y + 3) continue;
      if (!inBounds(gx, gy)) continue;
      const sprite = findSprite(this.library, prop.spriteId);
      if (!sprite || sprite.kind !== 'block') continue;
      const center = cellCenter(gx, gy);
      if (Math.abs(wx - center.x) > HALF_W) continue;
      const relY = wy - center.y;
      if (relY >= -58 && relY <= HALF_H + 14) {
        const depth = gx + gy;
        if (depth > bestDepth) {
          bestDepth = depth;
          best = { x: gx, y: gy };
        }
      }
    }

    if (inBounds(base.x, base.y)) {
      if (base.x + base.y >= bestDepth) return base;
    }
    return best;
  }

  pointerInWorld(pointer) {
    if (pointer.y <= this.barH) return false;
    if (this.controlsRect && pointInRect(pointer.x, pointer.y, this.controlsRect)) return false;
    if (this.paletteRect && pointer.y >= this.paletteRect.y - 4) return false;
    if (pointer.y >= this.dragBottom && this.dragBottom > this.barH) return false;
    return true;
  }

  worldCell(pointer) {
    if (!this.pointerInWorld(pointer)) return null;
    const cam = this.cameras.main;
    const wp = cam.getWorldPoint(pointer.x, pointer.y);
    const cell = this.pickCell(wp.x, wp.y);
    if (!cell || !inBounds(cell.x, cell.y)) return null;
    return cell;
  }

  clampedWorldCell(pointer) {
    const cam = this.cameras.main;
    const wp = cam.getWorldPoint(pointer.x, pointer.y);
    const cell = worldToCell(wp.x, wp.y);
    return {
      x: Phaser.Math.Clamp(cell.x, 0, GRID - 1),
      y: Phaser.Math.Clamp(cell.y, 0, GRID - 1)
    };
  }

  onPointerDown(pointer, currentlyOver) {
    if (this.leaving) return;
    if (currentlyOver && currentlyOver.length > 0) return;

    // The minimap: tapping or dragging it moves the camera there.
    if (this.minimapRect && pointInRect(pointer.x, pointer.y, this.minimapRect)) {
      if (this.minimapPointerId !== -1) return;
      this.minimapPointerId = pointer.id;
      this.panFromMinimap(pointer);
      return;
    }

    if (!this.pointerInWorld(pointer)) return;

    this.worldPointers.set(pointer.id, { x: pointer.x, y: pointer.y });

    // A second finger turns any gesture into pinch zoom + two-finger pan.
    if (this.worldPointers.size >= 2) {
      this.painting = false;
      this.paintPointerId = -1;
      this.panning = false;
      this.panPointerId = -1;
      this.rectPointerId = -1;
      this.rectStart = null;
      this.rectCurrent = null;
      this.clearRectPreview();
      this.lastPaintCell = null;
      this.beginPinch();
      return;
    }

    const panRequested = this.tool === 'pan' || pointer.rightButtonDown() || pointer.middleButtonDown();

    if (panRequested) {
      if (this.panning || this.painting || this.rectPointerId !== -1) return;
      this.panning = true;
      this.panPointerId = pointer.id;
      this.lastPanX = pointer.x;
      this.lastPanY = pointer.y;
      return;
    }

    if (this.painting || this.panning || this.rectPointerId !== -1 || this.pinch) return;

    if (this.tool === 'rect') {
      const cell = this.worldCell(pointer);
      if (!cell) return;
      this.rectPointerId = pointer.id;
      this.rectStart = cell;
      this.rectCurrent = cell;
      this.drawRectPreview();
      return;
    }

    if (this.tool === 'fill') {
      const cell = this.worldCell(pointer);
      if (!cell) return;
      this.applyFloodFill(cell.x, cell.y);
      return;
    }

    if (this.tool === 'lift') {
      const cell = this.worldCell(pointer);
      if (!cell) return;
      this.handleLiftTap(cell.x, cell.y);
      return;
    }

    if (this.tool === 'hero') {
      const cell = this.worldCell(pointer);
      if (!cell) return;
      this.placeHeroAt(cell.x, cell.y);
      return;
    }

    if (
      typeof this.tool !== 'number' &&
      this.tool !== 'erase' &&
      this.tool !== 'enemy' &&
      !isSpriteTool(this.tool)
    ) {
      return;
    }
    this.painting = true;
    this.paintPointerId = pointer.id;
    this.lastPaintCell = null;
    this.strokeTicked = false;
    this.strokeHistoryPushed = false;
    this.applyPaint(pointer);
  }

  onPointerMove(pointer) {
    if (this.minimapPointerId === pointer.id) {
      if (!pointer.isDown) {
        this.minimapPointerId = -1;
        return;
      }
      this.panFromMinimap(pointer);
      return;
    }

    if (this.worldPointers.has(pointer.id)) {
      this.worldPointers.set(pointer.id, { x: pointer.x, y: pointer.y });
    }

    if (this.pinch) {
      if (pointer.id === this.pinch.a || pointer.id === this.pinch.b) {
        if (!pointer.isDown) {
          this.worldPointers.delete(pointer.id);
          this.endPinch();
          return;
        }
        this.updatePinch();
      }
      return;
    }

    if (this.panning && pointer.id === this.panPointerId) {
      if (!pointer.isDown) {
        this.panning = false;
        this.panPointerId = -1;
        return;
      }
      const cam = this.cameras.main;
      const dx = pointer.x - this.lastPanX;
      const dy = pointer.y - this.lastPanY;
      this.lastPanX = pointer.x;
      this.lastPanY = pointer.y;
      this.panTarget.x -= dx / cam.zoom;
      this.panTarget.y -= dy / cam.zoom;
      this.clampPanTarget();
      return;
    }

    if (this.rectPointerId === pointer.id) {
      if (!pointer.isDown) {
        this.applyRect();
        return;
      }
      const cell = this.clampedWorldCell(pointer);
      if (!this.rectCurrent || cell.x !== this.rectCurrent.x || cell.y !== this.rectCurrent.y) {
        this.rectCurrent = cell;
        this.drawRectPreview();
      }
      return;
    }

    if (this.painting && pointer.id === this.paintPointerId) {
      if (!pointer.isDown) {
        this.painting = false;
        this.paintPointerId = -1;
        this.refreshMinimap();
        return;
      }
      this.applyPaint(pointer);
    }
  }

  onPointerUp(pointer) {
    if (pointer.id === this.minimapPointerId) this.minimapPointerId = -1;
    this.worldPointers.delete(pointer.id);

    if (this.pinch && (pointer.id === this.pinch.a || pointer.id === this.pinch.b)) {
      this.endPinch();
    }

    if (pointer.id === this.panPointerId) {
      this.panning = false;
      this.panPointerId = -1;
    }
    if (pointer.id === this.rectPointerId) {
      this.applyRect();
    }
    if (pointer.id === this.paintPointerId) {
      this.painting = false;
      this.paintPointerId = -1;
      this.lastPaintCell = null;
      this.refreshMinimap();
    }
  }

  panFromMinimap(pointer) {
    const r = this.minimapRect;
    if (!r) return;
    const fx = Phaser.Math.Clamp((pointer.x - r.x) / r.w, 0, 1);
    const fy = Phaser.Math.Clamp((pointer.y - r.y) / r.h, 0, 1);
    const gx = Math.min(GRID - 1, Math.floor(fx * GRID));
    const gy = Math.min(GRID - 1, Math.floor(fy * GRID));
    const center = cellCenter(gx, gy);
    const cam = this.cameras.main;
    this.panTarget.x = center.x - cam.width * cam.originX;
    this.panTarget.y = center.y - cam.height * cam.originY;
    this.clampPanTarget();
  }

  beginPinch() {
    const ids = [...this.worldPointers.keys()];
    if (ids.length < 2) return;
    const a = ids[0];
    const b = ids[1];
    const pa = this.worldPointers.get(a);
    const pb = this.worldPointers.get(b);
    this.pinch = {
      a,
      b,
      startDist: Math.max(1, Math.hypot(pa.x - pb.x, pa.y - pb.y)),
      startZoom: this.zoomTarget,
      lastMidX: (pa.x + pb.x) / 2,
      lastMidY: (pa.y + pb.y) / 2
    };
  }

  updatePinch() {
    const pinch = this.pinch;
    if (!pinch) return;
    const pa = this.worldPointers.get(pinch.a);
    const pb = this.worldPointers.get(pinch.b);
    if (!pa || !pb) return;
    const dist = Math.hypot(pa.x - pb.x, pa.y - pb.y);
    const midX = (pa.x + pb.x) / 2;
    const midY = (pa.y + pb.y) / 2;
    this.setZoom(pinch.startZoom * (dist / pinch.startDist));
    const cam = this.cameras.main;
    this.panTarget.x -= (midX - pinch.lastMidX) / cam.zoom;
    this.panTarget.y -= (midY - pinch.lastMidY) / cam.zoom;
    this.clampPanTarget();
    pinch.lastMidX = midX;
    pinch.lastMidY = midY;
  }

  endPinch() {
    this.pinch = null;
    // Three fingers down, one lifted: keep pinching with the remaining pair.
    if (this.worldPointers.size >= 2) this.beginPinch();
  }

  applyPaint(pointer) {
    if (this.tool === 'pan' || this.tool === 'lift') return;
    if (!this.pointerInWorld(pointer)) return;
    const cam = this.cameras.main;
    const wp = cam.getWorldPoint(pointer.x, pointer.y);
    const cell = this.pickCell(wp.x, wp.y);
    if (!cell || !inBounds(cell.x, cell.y)) return;
    if (this.lastPaintCell && this.lastPaintCell.x === cell.x && this.lastPaintCell.y === cell.y) return;
    this.lastPaintCell = cell;

    const customId = spriteIdOf(this.tool);

    if (this.tool === 'enemy') {
      const existing = getEnemyAt(this.floor, cell.x, cell.y);
      if (existing && existing.type === this.enemyType) return;
      if (!this.strokeHistoryPushed) {
        this.pushHistory();
        this.strokeHistoryPushed = true;
      }
      if (getTile(this.floor, cell.x, cell.y) === TILE.VOID) {
        this.writeTile(cell.x, cell.y, TILE.STONE);
      }
      const isBoss = !!ENEMY_BY_ID[this.enemyType]?.boss;
      if (isBoss) {
        // A boss is the floor's guardian: placing a new one replaces the old.
        this.floor.enemies = (this.floor.enemies || []).filter(
          (e) => !(e.guardian && !(e.x === cell.x && e.y === cell.y))
        );
      }
      const placed = setEnemyAt(this.floor, cell.x, cell.y, this.enemyType);
      if (placed) {
        if (isBoss) placed.guardian = true;
        else delete placed.guardian;
      }
      this.afterPaint();
      return;
    }

    if (this.tool === 'erase') {
      // Erasing clears whatever stands on the cell, topmost first: an enemy,
      // then a placed sprite, then the floor tile itself.
      if (getEnemyAt(this.floor, cell.x, cell.y)) {
        if (!this.strokeHistoryPushed) {
          this.pushHistory();
          this.strokeHistoryPushed = true;
        }
        removeEnemyAt(this.floor, cell.x, cell.y);
        this.afterPaint();
        return;
      }
      if (getPropAt(this.floor, cell.x, cell.y)) {
        if (!this.strokeHistoryPushed) {
          this.pushHistory();
          this.strokeHistoryPushed = true;
        }
        removePropAt(this.floor, cell.x, cell.y);
        this.setPropVisual(cell.x, cell.y);
        this.afterPaint();
        return;
      }
      if (getTile(this.floor, cell.x, cell.y) === TILE.VOID) return;
      if (!this.strokeHistoryPushed) {
        this.pushHistory();
        this.strokeHistoryPushed = true;
      }
      this.writeTile(cell.x, cell.y, TILE.VOID);
      this.afterPaint();
      return;
    }

    if (customId) {
      const existing = getPropAt(this.floor, cell.x, cell.y);
      if (existing && existing.spriteId === customId) return;
      if (!this.strokeHistoryPushed) {
        this.pushHistory();
        this.strokeHistoryPushed = true;
      }
      if (getTile(this.floor, cell.x, cell.y) === TILE.VOID) {
        this.writeTile(cell.x, cell.y, TILE.STONE);
      }
      setPropAt(this.floor, cell.x, cell.y, customId);
      this.setPropVisual(cell.x, cell.y);
      this.afterPaint();
      return;
    }

    if (typeof this.tool !== 'number') return;
    const tileId = this.tool;
    if (getTile(this.floor, cell.x, cell.y) === tileId) return;

    if (!this.strokeHistoryPushed) {
      this.pushHistory();
      this.strokeHistoryPushed = true;
    }
    this.writeTile(cell.x, cell.y, tileId);
    this.afterPaint();
  }

  afterPaint() {
    this.updateMarkers();
    if (!this.strokeTicked) {
      this.strokeTicked = true;
      haptic('tick');
    }
    this.scheduleSave();
  }

  // --- Hero start placement ---------------------------------------------------

  /// The Place Hero tool: drops the run's starting marker on the ground floor.
  /// Empty cells are floored with stone first, just like stamping an enemy; any
  /// blocked, hazard or exit tile asks for a safe walkable cell instead.
  placeHeroAt(x, y) {
    if (!inBounds(x, y)) return;
    if (this.floorIndex !== 0) {
      this.flashHint('Hero starts on floor 1 — open the floor 1 tab to place the hero');
      haptic('tick');
      return;
    }
    const tileId = getTile(this.floor, x, y);
    const empty = tileId === TILE.VOID;
    if (!empty && !(isWalkable(tileId) && !isHazard(tileId) && !isExit(tileId))) {
      this.flashHint('Place the hero on a walkable floor tile');
      haptic('tick');
      return;
    }
    const moved = this.level.start.x !== x || this.level.start.y !== y;
    if (!moved && !empty) return;
    this.pushHistory();
    if (empty) this.writeTile(x, y, TILE.STONE);
    this.level.start = { x, y };
    this.afterBulkEdit();
    haptic('impact');
    this.flashHint(`Hero placed at ${x}, ${y}`);
  }

  // --- Lifts and floor edits --------------------------------------------------

  /// Paints a tile on the current floor, dropping any lift shaft it overwrites.
  writeTile(x, y, tileId) {
    if (!inBounds(x, y)) return;
    if (getTile(this.floor, x, y) === TILE.LIFT) this.clearLiftAt(x, y);
    setTile(this.floor, x, y, tileId);
    this.tileView.setCell(x, y, tileId);
  }

  clearLiftAt(x, y) {
    removeLift(this.level, this.floorIndex, x, y);
    if (
      this.pendingLift &&
      this.pendingLift.floor === this.floorIndex &&
      this.pendingLift.x === x &&
      this.pendingLift.y === y
    ) {
      this.pendingLift = null;
    }
  }

  /// The lift tool: arms a shaft, pairs it with a shaft on another floor, or
  /// removes the shaft under the cursor.
  handleLiftTap(x, y) {
    if (!inBounds(x, y)) return;
    const pending = this.pendingLift;
    if (pending && pending.floor !== this.floorIndex) {
      this.pushHistory();
      if (pairLifts(this.level, pending.floor, pending.x, pending.y, this.floorIndex, x, y)) {
        this.pendingLift = null;
        this.refreshBoard();
        this.afterBulkEdit();
        this.refreshFloorTabs();
        this.updateHint();
        haptic('impact');
        this.flashHint(`Lift paired: floor ${pending.floor + 1} ↔ floor ${this.floorIndex + 1}`);
        return;
      }
      this.history.undo.pop();
      this.refreshHistoryButtons();
    }
    if (pending && pending.floor === this.floorIndex && pending.x === x && pending.y === y) {
      this.pendingLift = null;
      this.updateHint();
      return;
    }
    if (getTile(this.floor, x, y) === TILE.LIFT || getLiftAt(this.floor, x, y)) {
      this.pushHistory();
      removeLift(this.level, this.floorIndex, x, y);
      setTile(this.floor, x, y, TILE.STONE);
      this.tileView.setCell(x, y, TILE.STONE);
      if (pending && pending.floor === this.floorIndex) this.pendingLift = null;
      this.afterBulkEdit();
      haptic('tick');
      this.flashHint('Lift removed');
      return;
    }
    this.pushHistory();
    placeLift(this.level, this.floorIndex, x, y);
    this.tileView.setCell(x, y, TILE.LIFT);
    this.pendingLift = { floor: this.floorIndex, x, y };
    this.afterBulkEdit();
    haptic('tick');
    this.updateHint();
  }

  /// World-space rings that show paired shafts and the shaft waiting to pair.
  drawLiftHighlights(time) {
    const g = this.liftG;
    if (!g) return;
    g.clear();
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.006);
    const ring = (x, y, color, alpha, scale) => {
      const c = cellCenter(x, y);
      const hw = HALF_W * scale;
      const hh = HALF_H * scale;
      const outline = (sx, sy, width, a) => {
        g.lineStyle(width, color, a);
        g.beginPath();
        g.moveTo(c.x, c.y - sy);
        g.lineTo(c.x + sx, c.y);
        g.lineTo(c.x, c.y + sy);
        g.lineTo(c.x - sx, c.y);
        g.closePath();
        g.strokePath();
      };
      outline(hw, hh, 2.4, alpha);
      outline(hw * 0.82, hh * 0.82, 1.2, alpha * 0.55);
    };
    for (const lift of this.floor.lifts || []) {
      const paired = Number.isInteger(lift.toFloor);
      ring(lift.x, lift.y, paired ? 0x49d6ff : 0x8fa3c8, paired ? 0.65 + 0.35 * pulse : 0.5, 1.08);
    }
    if (this.pendingLift && this.pendingLift.floor === this.floorIndex) {
      ring(this.pendingLift.x, this.pendingLift.y, 0xffd257, 0.7 + 0.3 * pulse, 1.24);
    }
  }

  // --- Frame loop & resize ---------------------------------------------------

  update(time, delta) {
    tickMusic();
    this.markerTime += delta;

    const kf = Math.floor(this.markerTime / 140) % 4;
    if (kf !== this.markerKnightFrame) {
      this.markerKnightFrame = kf;
      this.startMarker.setTexture(this.heroKeys[kf]);
    }
    for (const marker of this.enemyMarkers) {
      let frame;
      if (marker.def.id === 'mimic') {
        frame = [0, 1, 0, 1][Math.floor(this.markerTime / 240) % 4];
      } else {
        const ms = 1000 / (marker.def.fps || 8);
        frame = Math.floor(this.markerTime / ms) % 4;
      }
      if (frame !== marker.frame) {
        marker.frame = frame;
        marker.sprite.setTexture(marker.keys[frame]);
      }
    }

    // Smooth camera: the zoom eases toward its target and panning glides to
    // rest instead of snapping under the finger.
    const cam = this.cameras.main;
    const k = 1 - Math.pow(0.82, Phaser.Math.Clamp(delta, 1, 50) / 16.67);
    if (Math.abs(this.zoomTarget - cam.zoom) > 0.0005) {
      cam.zoom += (this.zoomTarget - cam.zoom) * k;
    } else if (cam.zoom !== this.zoomTarget) {
      cam.zoom = this.zoomTarget;
    }
    const dx = this.panTarget.x - cam.scrollX;
    const dy = this.panTarget.y - cam.scrollY;
    if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) {
      cam.scrollX += dx * k;
      cam.scrollY += dy * k;
    }

    this.tileView.refresh(cam);
    this.tileView.setFrame(Math.floor(this.markerTime / 220) % 4);
    this.refreshMinimapOverlay();
    this.drawLiftHighlights(time);
  }

  onResize(gameSize) {
    this.cancelGestures();
    this.lastPaintCell = null;
    this.cameras.resize(gameSize.width, gameSize.height);
    if (this.uiCam) this.uiCam.setViewport(0, 0, gameSize.width, gameSize.height);
    this.buildUi(gameSize);
    this.tileView.refresh(this.cameras.main, true);
  }
}
