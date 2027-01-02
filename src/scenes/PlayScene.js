// The playable dungeon. Movement and collisions run in the plain top-down
// logical grid with Arcade Physics; every frame renders those positions through
// the isometric projection. The selected hero — knight, wizard, elf or assassin
// — walks with WASD/arrows, swings with Space, casts its signature power with
// E/Shift or the HUD button, fights the enemies and giant bosses the level
// places, loses hearts to them and to spikes, and wins by stepping into the
// emerald portal once the level's guardian is defeated. Touch players drag to
// move and tap to attack.

import { UI } from '../sprites/palette.js';
import {
  GRID,
  TILE as ISO_TILE,
  cellCenter,
  tileLogical,
  actorScreen,
  cellFromLogical,
  tileDepth,
  floorDepth,
  actorDepth,
  cameraBounds,
  playZoom
} from '../core/iso.js';
import { TILE, TILE_DEFS, isHazard, isExit } from '../core/tiles.js';
import {
  loadLevel,
  resolveWalkable,
  getTile,
  inBounds,
  getLiftDestination,
  getEnemyHp,
  getHeroHp
} from '../core/level.js';
import { TileView } from '../core/tileview.js';
import { ENEMY_BY_ID } from '../sprites/enemies.js';
import { HERO_DEFS, HERO_BY_ID, loadSelectedHero, resolveHeroKeys, resolveHeroBackKeys } from '../sprites/heroes.js';
import { updateEnemyBehaviour } from '../core/enemyai.js';
import { playSfx } from '../core/sfx.js';
import {
  loadLibrary,
  ensureLibraryTextures,
  ensureSpriteTextures,
  findSprite,
  frameKeysFor,
  placementFor
} from '../sprites/library.js';
import { haptic } from '../haptics.js';
import { playTheme, tickMusic } from '../core/music.js';
import { LightingLayer, FX_TOP } from '../core/lighting.js';
import { isFinishedGame, finishedGameName } from '../core/finished.js';
import { getSettings } from '../core/settings.js';
import { autoSave } from '../core/saves.js';

const INVULN_MS = 1000;
const ROOT_MS = 1300;
const OOZE_SLOW = 0.55;
const DASH_MS = 170;
const DASH_SPEED = 560;
// Heroes and enemies are drawn at double size so they stand out against the
// 64×32 isometric tiles; their custom sprite skins use the same scale.
const ACTOR_SCALE = 2;
const DEFAULT_ENEMY_KEYS = ['slime-0', 'slime-1', 'slime-2', 'slime-3'];
// Ranged enemy shots: texture, speed, lifetime, hit radius and what they do.
const PROJECTILES = {
  arrow: { texture: 'fx-arrow', tint: 0xffe1a8, rotate: true, speed: 275, ttl: 2200, radius: 13, effect: 'damage', amount: 1 },
  bolt: { texture: 'fx-bolt', tint: 0xb98cff, rotate: false, speed: 185, ttl: 3400, radius: 14, effect: 'damage', amount: 1 },
  web: { texture: 'fx-web-shot', tint: 0xffffff, rotate: false, speed: 212, ttl: 2000, radius: 15, effect: 'root' },
  bone: { texture: 'fx-bone-bolt', tint: 0xffffff, rotate: true, speed: 172, ttl: 3200, radius: 13, effect: 'damage', amount: 1 },
  dragonfire: { texture: 'fx-fireball', tint: 0xffffff, rotate: false, speed: 205, ttl: 2800, radius: 15, effect: 'damage', amount: 1 }
};
// Colour of the light pool each enemy shot casts on the darkness layer.
const PROJECTILE_GLOW = {
  arrow: 0xffd08a,
  bolt: 0xb98cff,
  web: 0xdfe8ff,
  bone: 0xcfc8ff,
  dragonfire: 0xff8a3a
};
// Hero shots: the wizard's fireball and the elf's piercing arrows.
const HERO_SHOTS = {
  fireball: { texture: 'fx-fireball', tint: 0xffffff, rotate: false, ttl: 1500, radius: 17 },
  arrow: { texture: 'fx-arrow', tint: 0xb8ffc0, rotate: true, ttl: 950, radius: 14 }
};
const SLASH_TINTS = { knight: 0xffe9a8, wizard: 0x9fd8ff, elf: 0xa8ffb0, assassin: 0xffb0d0 };
// Gamepad left-stick tilt below this is treated as centred (standard mapping).
const GAMEPAD_DEADZONE = 0.24;

export class PlayScene extends Phaser.Scene {
  constructor() {
    super('Play');
  }

  init(data) {
    this.leaving = false;
    this.ended = false;
    this.launchData = data || {};
    this.saveData = this.launchData.saveData || null;
    this.heroIdOverride = this.launchData.heroId || null;
    this.inventory = { gold: 0, relics: [] };
    this.collectedItems = new Set();
    this.defeatedEnemies = new Set();
    this.enemyStates = new Map();
    this.pickups = [];
    this.heldKeys = new Set();
    this.justKeys = new Set();
    this.pausedByMenu = false;
    this.restoring = false;
    this.controls = null;
    this.heroId = HERO_DEFS[0].id;
    this.heroDef = HERO_DEFS[0];
    this.health = 5;
    this.maxHealth = 5;
    this.enemyTotal = 0;
    this.enemiesAlive = 0;
    this.elapsed = 0;
    this.attackReadyAt = 0;
    this.powerReadyAt = 0;
    this.invulnUntil = 0;
    this.knockbackUntil = 0;
    this.rootUntil = 0;
    this.dashUntil = 0;
    this.dashDir = { x: 1, y: 0 };
    this.dashDamaged = new Set();
    this.nextTrailAt = 0;
    this.heroFrame = -1;
    this.useBack = false;
    this.walkClock = 0;
    this.exitFrame = 0;
    this.facing = { x: 1, y: 0 };
    this.lastLogicalDir = { x: Math.SQRT1_2, y: -Math.SQRT1_2 };
    this.flipX = false;
    this.pointers = new Map();
    this.padPrev = [];
    this.heroTinted = false;
    this.enemies = [];
    this.projectiles = [];
    this.heroShots = [];
    this.burnTiles = [];
    this.oozeTiles = [];
    this.floorIndex = 0;
    this.floorCount = 1;
    this.floor = null;
    this.riding = null;
    this.activeBoss = null;
    this.bossIntroSeq = 0;
    this.shockwaves = [];
    this.exitSealedNoticeAt = 0;
    this.heroVel = { x: 0, y: 0 };
  }

  create() {
    this.heroId = this.heroIdOverride || (this.saveData && this.saveData.heroId) || loadSelectedHero();
    this.heroDef = HERO_BY_ID[this.heroId] || HERO_DEFS[0];
    const settings = getSettings();
    this.controls = settings.controls;
    this.level = loadLevel();
    this.floorCount = this.level.floors.length;
    this.floorIndex = 0;
    this.floor = this.level.floors[0];
    const difficulty = settings.gameplay.difficulty;
    let baseHealth = getHeroHp(this.level, this.heroDef.id, this.heroDef.hp);
    if (difficulty === 'easy') baseHealth += 2;
    else if (difficulty === 'hard') baseHealth = Math.max(1, baseHealth - 1);
    this.health = baseHealth;
    this.maxHealth = baseHealth;
    this.inventory = { gold: 0, relics: [] };
    this.collectedItems = new Set();
    this.defeatedEnemies = new Set();
    this.enemyStates = new Map();
    this.pickups = [];
    const sd = this.saveData;
    if (sd && typeof sd === 'object') {
      if (Array.isArray(sd.collectedItems)) this.collectedItems = new Set(sd.collectedItems.filter((v) => typeof v === 'string'));
      if (Array.isArray(sd.defeatedEnemies)) this.defeatedEnemies = new Set(sd.defeatedEnemies.filter((v) => typeof v === 'string'));
      if (sd.enemyStates && typeof sd.enemyStates === 'object') {
        for (const [key, value] of Object.entries(sd.enemyStates)) {
          if (key && value && typeof value === 'object') this.enemyStates.set(key, value);
        }
      }
      if (sd.inventory && typeof sd.inventory === 'object') {
        this.inventory = {
          gold: Number.isFinite(Number(sd.inventory.gold)) ? Math.max(0, Math.floor(Number(sd.inventory.gold))) : 0,
          relics: Array.isArray(sd.inventory.relics) ? sd.inventory.relics.filter((v) => typeof v === 'string') : []
        };
      }
    }
    playTheme(this.level.musicId || null);
    this.riding = null;
    this.library = loadLibrary();
    ensureLibraryTextures(this, this.library);
    this.heroKeys = resolveHeroKeys(this.library, this.heroId, this.level.heroSprite);
    this.heroBackKeys = resolveHeroBackKeys(this.library, this.heroId, this.level.heroSprite);
    this.enemyKeys = frameKeysFor(this.library, this.level.enemySprite, DEFAULT_ENEMY_KEYS);
    this.propSprites = [];
    this.enemies = [];
    this.projectiles = [];
    this.heroShots = [];
    this.burnTiles = [];
    this.oozeTiles = [];
    this.enemyTotal = 0;
    this.enemiesAlive = 0;
    this.activeBoss = null;
    this.bossIntroSeq = 0;
    this.shockwaves = [];
    this.exitSealedNoticeAt = 0;
    this.touch = window.matchMedia('(any-pointer: coarse)').matches;
    // Only the tiles inside the camera's view own a sprite, so a 128×128 map
    // scrolls without ever creating thousands of images.
    this.tileView = new TileView(this, this.floor, { margin: 4, frame: 0 });

    const cam = this.cameras.main;
    cam.resetFX();
    cam.setBackgroundColor('#070611');
    const bounds = cameraBounds();
    cam.setBounds(bounds.x, bounds.y, bounds.width, bounds.height);
    this.zoom = playZoom(this.scale.gameSize.width, this.scale.gameSize.height);
    cam.setZoom(this.zoom);

    this.physics.world.setBounds(0, 0, GRID * ISO_TILE, GRID * ISO_TILE);
    this.physics.world.resume();

    this.buildWorld();
    if (this.saveData) this.applyRestoredState(this.saveData);
    // World camera follows the hero's drawn sprite. Snap to the hero first so
    // the run opens on the hero rather than lerping in from the map corner.
    cam.startFollow(this.heroSprite, false, 0.14, 0.14);
    cam.centerOn(this.heroSprite.x, this.heroSprite.y);
    this.tileView.refresh(cam, true);
    this.cameraShakeOriginal = cam.shake.bind(cam);
    this.applyCameraPreferences();

    // Keyboard: track key codes so the options menu's custom bindings work
    // for any key. Arrow keys and Shift remain fallback controls alongside the
    // player's chosen WASD / action bindings.
    this.heldKeys = new Set();
    this.justKeys = new Set();
    this.input.keyboard.addCapture('SPACE,UP,DOWN,LEFT,RIGHT');
    this.onGameKeyDown = (event) => {
      if (this.pausedByMenu || this.leaving || this.ended) return;
      if (event.code === 'Escape') {
        if (event.preventDefault) event.preventDefault();
        if (isFinishedGame()) this.openPause();
        else this.leaveRun();
        return;
      }
      this.heldKeys.add(event.code);
      if (!event.repeat) this.justKeys.add(event.code);
    };
    this.onGameKeyUp = (event) => {
      this.heldKeys.delete(event.code);
    };
    this.input.keyboard.on('keydown', this.onGameKeyDown);
    this.input.keyboard.on('keyup', this.onGameKeyUp);
    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);

    // HUD lives in a parallel scene so camera zoom never touches it.
    this.scene.launch('Hud', { playKey: 'Play' });

    // Dynamic torchlit lighting and ambient particles sit above the world.
    this.heroVel = { x: 0, y: 0 };
    this.lighting = new LightingLayer(this);

    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      if (this.input && this.input.keyboard) {
        if (this.onGameKeyDown) this.input.keyboard.off('keydown', this.onGameKeyDown);
        if (this.onGameKeyUp) this.input.keyboard.off('keyup', this.onGameKeyUp);
      }
      if (this.lighting) {
        this.lighting.destroy();
        this.lighting = null;
      }
      if (this.scene.isActive('Hud')) this.scene.stop('Hud');
    });

    if (!this.saveData) this.elapsed = 0;
    cam.fadeIn(280, 0, 0, 0);
  }

  // --- World construction ---------------------------------------------------

  buildWorld() {
    this.walls = this.physics.add.staticGroup();
    this.tileView.refresh(this.cameras.main, true);
    this.createCollision();

    // Portal frames shimmer.
    this.time.addEvent({
      delay: 190,
      loop: true,
      callback: () => {
        this.exitFrame = (this.exitFrame + 1) % 4;
        this.tileView.setFrame(this.exitFrame);
      }
    });

    this.createHero();
    this.buildProps();
    this.spawnEnemies();
    this.rebuildPickups();

    this.physics.add.collider(this.heroBody, this.walls);
  }

  /// Spawns every enemy the level placed in the editor, on every floor. The
  /// ones standing on other floors wait dormant until the hero rides up to them.
  spawnEnemies() {
    this.enemies = [];
    this.enemyTotal = 0;
    this.enemiesAlive = 0;
    for (let fi = 0; fi < this.level.floors.length; fi++) {
      const floor = this.level.floors[fi];
      const spawns = floor.enemies || [];
      for (let i = 0; i < spawns.length; i++) {
        const spawn = spawns[i];
        const spawnId = `e:${fi}:${spawn.type}:${spawn.x}:${spawn.y}:${i}`;
        if (this.defeatedEnemies.has(spawnId)) continue;
        this.spawnEnemy(spawn.type, spawn.x, spawn.y, {
          floorIndex: fi,
          guardian: !!spawn.guardian,
          spawnId
        });
      }
    }
    this.recountEnemies();
  }

  /// Counts the living and total enemies of the floor the hero is on; the HUD
  /// counter follows these numbers.
  recountEnemies() {
    let total = 0;
    let alive = 0;
    for (const enemy of this.enemies) {
      if (enemy.floorIndex !== this.floorIndex) continue;
      total += 1;
      if (enemy.alive) alive += 1;
    }
    this.enemyTotal = total;
    this.enemiesAlive = alive;
  }

  /// Sleeps or wakes an enemy whose floor is not the active one: no body, no
  /// sprite, no behaviour until the hero arrives.
  setEnemyDormant(enemy, dormant) {
    if (enemy.dormant === dormant) return;
    enemy.dormant = dormant;
    if (enemy.go.body) enemy.go.body.enable = !dormant;
    if (dormant) enemy.go.setVelocity(0, 0);
    enemy.sprite.setVisible(!dormant);
    enemy.shadow.setVisible(!dormant);
    if (enemy.aura) enemy.aura.setVisible(!dormant && !!enemy.phase2);
    if (!dormant && enemy.alive) {
      const now = this.time.now;
      enemy.shootAt = now + 600 + Math.random() * 700;
      enemy.chargeReadyAt = now + 900 + Math.random() * 700;
      enemy.raiseAt = now + 1800 + Math.random() * 900;
      if (enemy.def.boss) {
        enemy.actionAt = now + 900;
        enemy.teleportAt = now + 1700;
        enemy.attackAt = now + 1200;
        enemy.breathAt = now + 1900;
        enemy.shootAt = now + 900;
        enemy.raiseAt = now + 2200;
      }
      enemy.target = null;
    }
  }

  applyFloorState(floorIndex) {
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      this.setEnemyDormant(enemy, enemy.floorIndex !== floorIndex);
    }
    this.recountEnemies();
  }

  /// Moves the hero to another floor, landing on the paired lift shaft. The
  /// new floor's collision, props, enemies and minimap take over.
  switchFloor(floorIndex, cellX, cellY) {
    if (floorIndex < 0 || floorIndex >= this.level.floors.length) return;
    this.floorIndex = floorIndex;
    this.floor = this.level.floors[floorIndex];
    this.tileView.floor = this.floor;

    this.clearTransientEffects();
    this.walls.clear(true, true);
    this.createCollision();
    this.buildProps();

    const lp = tileLogical(cellX, cellY);
    this.heroBody.setVelocity(0, 0);
    if (this.heroBody.body && typeof this.heroBody.body.reset === 'function') {
      this.heroBody.body.reset(lp.x, lp.y);
    }
    this.heroBody.setPosition(lp.x, lp.y);
    this.heroBody.setVelocity(0, 0);
    this.heroVel.x = 0;
    this.heroVel.y = 0;
    this.rootUntil = 0;
    this.rootOverlay.setVisible(false);
    this.applyFloorState(floorIndex);
    this.syncHeroVisual();
    const cam = this.cameras.main;
    cam.centerOn(this.heroSprite.x, this.heroSprite.y);
    this.tileView.refresh(cam, true);
    if (this.lighting) {
      this.lighting.resetTiles();
      this.lighting.flash(cellX, cellY, 0x9de8ff, 220, 460, 0.45);
    }
    // A short zoom settle gives the floor change a smooth landing.
    if (this.zoom) {
      cam.setZoom(this.zoom * 1.06);
      this.tweens.add({ targets: cam, zoom: this.zoom, duration: 320, ease: 'Sine.easeOut' });
    }
    this.rebuildPickups();
    this.maybeAutosave('floor');
  }

  // --- Save / load -------------------------------------------------------------

  /// Restores a saved run at startup: floor, hero position, health, inventory,
  /// collected embers and damaged boss state. Defeated enemies were already
  /// skipped while spawning.
  applyRestoredState(state) {
    if (!state || typeof state !== 'object') return;
    this.restoring = true;
    try {
      const fi = Number.isInteger(state.floorIndex)
        ? Math.max(0, Math.min(this.level.floors.length - 1, state.floorIndex))
        : 0;
      this.floorIndex = fi;
      this.floor = this.level.floors[fi] || this.level.floors[0];
      this.floorCount = this.level.floors.length;
      this.tileView.floor = this.floor;
      this.clearTransientEffects();
      this.walls.clear(true, true);
      this.createCollision();
      this.buildProps();

      const maxWorld = GRID * ISO_TILE;
      const pos = state.position;
      let lx;
      let ly;
      if (pos && Number.isFinite(Number(pos.x)) && Number.isFinite(Number(pos.y))) {
        lx = Math.max(8, Math.min(maxWorld - 8, Number(pos.x)));
        ly = Math.max(8, Math.min(maxWorld - 8, Number(pos.y)));
      } else {
        const start = resolveWalkable(this.floor, this.level.start, { preferSafe: true });
        const lp = tileLogical(start.x, start.y);
        lx = lp.x;
        ly = lp.y;
      }
      this.heroBody.setVelocity(0, 0);
      if (this.heroBody.body && typeof this.heroBody.body.reset === 'function') {
        this.heroBody.body.reset(lx, ly);
      }
      this.heroBody.setPosition(lx, ly);
      this.heroBody.setVelocity(0, 0);
      this.heroVel.x = 0;
      this.heroVel.y = 0;
      this.rootUntil = 0;
      if (this.rootOverlay) this.rootOverlay.setVisible(false);

      if (Number.isFinite(Number(state.maxHealth))) {
        this.maxHealth = Math.max(1, Math.floor(Number(state.maxHealth)));
      }
      if (Number.isFinite(Number(state.health))) {
        this.health = Math.max(1, Math.min(this.maxHealth, Math.floor(Number(state.health))));
      }
      if (Number.isFinite(Number(state.elapsed))) this.elapsed = Math.max(0, Number(state.elapsed));
      if (state.inventory && typeof state.inventory === 'object') {
        this.inventory = {
          gold: Number.isFinite(Number(state.inventory.gold)) ? Math.max(0, Math.floor(Number(state.inventory.gold))) : 0,
          relics: Array.isArray(state.inventory.relics) ? state.inventory.relics.filter((v) => typeof v === 'string') : []
        };
      }
      if (Array.isArray(state.collectedItems)) {
        this.collectedItems = new Set(state.collectedItems.filter((v) => typeof v === 'string'));
      }

      // Restore living bosses' health and phase.
      if (state.enemyStates && typeof state.enemyStates === 'object') {
        for (const enemy of this.enemies) {
          if (!enemy.alive || !enemy.spawnId) continue;
          const saved = state.enemyStates[enemy.spawnId];
          if (!saved || typeof saved !== 'object') continue;
          if (Number.isFinite(Number(saved.hp))) {
            enemy.hp = Math.max(1, Math.min(enemy.maxHp, Number(saved.hp)));
          }
          if (saved.phase2) {
            enemy.phase2 = true;
            if (enemy.aura) enemy.aura.setVisible(true).setTint(enemy.def.rageTint || 0xff5a5a);
          }
          if (saved.awake) {
            enemy.awake = true;
            if (enemy.state === 'idle') enemy.state = 'active';
            if (enemy.floorIndex === this.floorIndex) this.activeBoss = enemy;
          }
        }
      }

      this.applyFloorState(fi);
      this.rebuildPickups();
      this.syncHeroVisual();
      const cam = this.cameras.main;
      cam.centerOn(this.heroSprite.x, this.heroSprite.y);
      this.tileView.refresh(cam, true);
      if (this.lighting) {
        this.lighting.resetTiles();
      }
    } finally {
      this.restoring = false;
    }
  }

  /// Everything needed to resume this run later: dungeon floor, hero
  /// position, health, inventory, collected embers, defeated enemies, boss
  /// state, objectives and progression.
  getSaveState() {
    const cell = this.heroBody
      ? cellFromLogical(this.heroBody.x, this.heroBody.y)
      : { x: 0, y: 0 };
    const enemyStates = {};
    for (const enemy of this.enemies) {
      if (!enemy.alive || !enemy.spawnId) continue;
      if (!enemy.def || !enemy.def.boss) continue;
      enemyStates[enemy.spawnId] = {
        hp: enemy.hp,
        maxHp: enemy.maxHp,
        phase2: !!enemy.phase2,
        awake: !!enemy.awake
      };
    }
    return {
      version: 1,
      gameName: finishedGameName(),
      heroId: this.heroId,
      levelIndex: 0,
      floorIndex: this.floorIndex,
      floorCount: this.floorCount,
      position: {
        x: this.heroBody ? Math.round(this.heroBody.x) : 0,
        y: this.heroBody ? Math.round(this.heroBody.y) : 0,
        cellX: cell.x,
        cellY: cell.y
      },
      health: this.health,
      maxHealth: this.maxHealth,
      elapsed: Math.round(this.elapsed || 0),
      inventory: { gold: this.inventory.gold || 0, relics: [...(this.inventory.relics || [])] },
      collectedItems: [...this.collectedItems],
      defeatedEnemies: [...this.defeatedEnemies],
      enemyStates,
      exitOpened: !this.guardianAlive(),
      objective: this.guardianAlive() ? 'Defeat the guardians and reach the portal' : 'Reach the exit portal',
      difficulty: getSettings().gameplay.difficulty,
      savedAt: Date.now()
    };
  }

  getSaveMeta() {
    const defeated = this.enemies.filter((e) => !e.alive).length;
    return {
      gameName: finishedGameName(),
      heroId: this.heroId,
      heroName: this.heroDef ? this.heroDef.name : 'Hero',
      floorIndex: this.floorIndex,
      floorCount: this.floorCount,
      health: this.health,
      maxHealth: this.maxHealth,
      gold: this.inventory.gold || 0,
      relics: (this.inventory.relics || []).length,
      defeated,
      elapsed: this.elapsed || 0,
      difficulty: getSettings().gameplay.difficulty
    };
  }

  /// Writes the automatic save slot when the player has auto-save enabled.
  maybeAutosave(reason) {
    if (!isFinishedGame() || this.restoring) return;
    if (!getSettings().gameplay.autosave) return;
    if (!this.heroBody) return;
    try {
      autoSave(this.getSaveState(), this.getSaveMeta()).catch(() => {});
    } catch (err) {
      // Saving must never interrupt play.
    }
    void reason;
  }

  // --- Pickups -----------------------------------------------------------------

  /// Deterministic ember pickups for the current floor. Collected ones stay
  /// collected across saves. Walking onto a pickup adds gold to the inventory.
  rebuildPickups() {
    for (const p of this.pickups) {
      if (p.sprite) p.sprite.destroy();
      if (p.glow) p.glow.destroy();
    }
    this.pickups = [];
    if (!this.floor) return;
    const propCells = new Set((this.floor.props || []).map((p) => `${p.x},${p.y}`));
    const candidates = [];
    for (let gy = 0; gy < GRID; gy++) {
      for (let gx = 0; gx < GRID; gx++) {
        const tileId = getTile(this.floor, gx, gy);
        const def = TILE_DEFS[tileId];
        if (!def || !def.walkable || def.hazard || def.exit || tileId === TILE.LIFT) continue;
        if (propCells.has(`${gx},${gy}`)) continue;
        candidates.push({ x: gx, y: gy });
      }
    }
    if (!candidates.length) return;
    const wanted = Math.min(3, candidates.length);
    for (let i = 0; i < wanted; i++) {
      const pick = candidates[Math.floor(((i + 0.5) / wanted) * candidates.length)];
      if (!pick) continue;
      const id = `p:${this.floorIndex}:${pick.x}:${pick.y}`;
      if (this.collectedItems.has(id)) continue;
      const c = cellCenter(pick.x, pick.y);
      const glow = this.add
        .image(c.x, c.y - 9, 'fx-glow')
        .setDisplaySize(46, 38)
        .setTint(0xffd257)
        .setAlpha(0.4)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(FX_TOP - 6);
      const sprite = this.add
        .image(c.x, c.y - 10, 'fx-spark')
        .setTint(0xffe08a)
        .setScale(0.9)
        .setDepth(FX_TOP - 5);
      this.pickups.push({ id, x: pick.x, y: pick.y, baseY: c.y - 10, sprite, glow, phase: (pick.x * 1.7 + pick.y * 0.9) % 6.28 });
    }
  }

  updatePickups(time) {
    if (!this.pickups.length || this.ended || this.leaving) return;
    const cell = cellFromLogical(this.heroBody.x, this.heroBody.y);
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (!p.sprite) continue;
      const bob = Math.sin(time * 0.004 + p.phase) * 2.5;
      p.sprite.setPosition(p.sprite.x, p.baseY + bob).setRotation(time * 0.0015 + p.phase);
      if (p.glow) p.glow.setAlpha(0.3 + 0.14 * Math.sin(time * 0.006 + p.phase));
      if (p.x === cell.x && p.y === cell.y) {
        p.sprite.destroy();
        if (p.glow) p.glow.destroy();
        this.pickups.splice(i, 1);
        this.collectedItems.add(p.id);
        this.inventory.gold = (this.inventory.gold || 0) + 1;
        playSfx('pickup');
        haptic('tick');
        this.showWorldText(this.heroBody.x, this.heroBody.y - 8, '+1 Ember', '#ffe08a');
        this.maybeAutosave('pickup');
      }
    }
  }

  // --- Pause & exit ------------------------------------------------------------

  openPause() {
    if (!isFinishedGame() || this.ended || this.leaving || this.pausedByMenu) return;
    if (!this.heroBody) return;
    this.pausedByMenu = true;
    this.heldKeys.clear();
    this.justKeys.clear();
    this.heroVel.x = 0;
    this.heroVel.y = 0;
    this.heroBody.setVelocity(0, 0);
    for (const enemy of this.enemies) {
      if (enemy.go && enemy.go.body) enemy.go.setVelocity(0, 0);
    }
    this.scene.launch('Pause', { playKey: 'Play' });
    this.scene.pause('Play');
  }

  /// Called by the pause menu's Resume button.
  resumeFromPause() {
    this.pausedByMenu = false;
    this.heldKeys.clear();
    this.justKeys.clear();
    this.applyCameraPreferences();
    this.applyRuntimePreferences();
    if (this.scene.isPaused('Play')) this.scene.resume('Play');
  }

  applyCameraPreferences() {
    const cam = this.cameras.main;
    if (!cam || !this.cameraShakeOriginal) return;
    if (getSettings().gameplay.screenShake) cam.shake = this.cameraShakeOriginal;
    else cam.shake = () => cam;
  }

  applyRuntimePreferences() {
    const settings = getSettings();
    this.controls = settings.controls;
    this.applyCameraPreferences();
    void settings;
  }

  /// Pause menu Return to Title.
  exitToTitle() {
    if (this.leaving) return;
    this.leaving = true;
    this.ended = true;
    if (this.heroBody && this.heroBody.body) this.heroBody.setVelocity(0, 0);
    if (this.scene.isActive('Hud') || this.scene.isPaused('Hud')) this.scene.stop('Hud');
    this.scene.start('Title');
  }

  /// Drops every projectile, shot, burn, ooze and boss hazard left over from
  /// the floor the hero just left.
  clearTransientEffects() {
    for (const p of this.projectiles) {
      if (p.img) p.img.destroy();
      if (p.shadow) p.shadow.destroy();
      if (p.glow) p.glow.destroy();
    }
    this.projectiles = [];
    for (const s of this.heroShots) {
      if (s.img) s.img.destroy();
      if (s.glow) s.glow.destroy();
    }
    this.heroShots = [];
    for (const b of this.burnTiles) {
      if (b.sprite) b.sprite.destroy();
    }
    this.burnTiles = [];
    for (const o of this.oozeTiles) {
      if (o.sprite) o.sprite.destroy();
    }
    this.oozeTiles = [];
    for (const s of this.shockwaves) {
      if (s.g) s.g.destroy();
    }
    this.shockwaves = [];
    for (const enemy of this.enemies) {
      this.endBreathCone(enemy);
      if (enemy.teleportTween) {
        enemy.teleportTween.stop();
        enemy.teleportTween = null;
      }
      if (enemy.sprite && enemy.alive) enemy.sprite.setAlpha(enemy.def.alpha || 1);
    }
    this.activeBoss = null;
    this.dashUntil = 0;
  }

  /// Creates one enemy of `type` at a tile. Returns the enemy or null when the
  /// type is unknown. Necromancers pass `raisedBy` for the skeletons they raise.
  spawnEnemy(type, tx, ty, extra = {}) {
    const def = ENEMY_BY_ID[type];
    if (!def) return null;
    const fi = Number.isInteger(extra.floorIndex) ? extra.floorIndex : this.floorIndex;
    const floor = this.level.floors[fi] || this.floor;
    const spawn = resolveWalkable(floor, { x: tx, y: ty }, { preferSafe: false });
    const lp = tileLogical(spawn.x, spawn.y);

    const go = this.physics.add.image(lp.x, lp.y, 'blank').setVisible(false);
    const bodySize = def.boss ? 24 : def.damage > 1 ? 18 : 15;
    go.body.setSize(bodySize, bodySize, true);
    go.setCollideWorldBounds(true);

    // The slime honours the custom enemy skin picked in the editor.
    const keys = type === 'slime' ? this.enemyKeys : def.keys;
    const shadowW = def.boss ? (def.flying ? 64 : 92) : def.flying ? 34 : 46;
    const shadowH = def.boss ? (def.flying ? 24 : 34) : def.flying ? 14 : 18;
    const shadow = this.add
      .image(0, 0, 'fx-shadow')
      .setDisplaySize(shadowW, shadowH)
      .setAlpha(def.flying ? 0.32 : 0.46);
    const sprite = this.add.sprite(0, 0, keys[0]).setOrigin(0.5, 0.95).setScale(ACTOR_SCALE);
    if (def.alpha) sprite.setAlpha(def.alpha);
    // A smouldering aura that ignites when a boss enters its enraged phase.
    const aura = def.boss
      ? this.add
          .image(0, 0, 'fx-glow')
          .setDisplaySize(def.flying ? 152 : 172, def.flying ? 122 : 144)
          .setTint(def.rageTint || 0xff5a5a)
          .setAlpha(0.42)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setVisible(false)
      : null;

    const bossState = def.boss
      ? 'idle'
      : type === 'mimic'
        ? 'hidden'
        : type === 'slime' || type === 'skeleton'
          ? 'idle'
          : 'active';
    const hp = getEnemyHp(this.level, type, def.hp);
    const enemy = {
      type,
      def,
      keys,
      spawnId: extra.spawnId || null,
      go,
      sprite,
      shadow,
      aura,
      floorIndex: fi,
      dormant: false,
      alive: true,
      guardian: !!extra.guardian || !!def.boss,
      hp,
      maxHp: hp,
      state: bossState,
      timer: type === 'slime' ? 700 : type === 'skeleton' ? 500 : type === 'bat' ? 700 : 0,
      target: null,
      knockUntil: 0,
      flashUntil: 0,
      frame: -1,
      spawn: { x: spawn.x, y: spawn.y },
      phase: Math.random() * Math.PI * 2,
      oozeAt: 0,
      shootAt: this.time.now + 900 + Math.random() * 900,
      swingReadyAt: 0,
      chargeReadyAt: this.time.now + 1200 + Math.random() * 600,
      chargeDir: { x: 1, y: 0 },
      raiseAt: this.time.now + 2400 + Math.random() * 900,
      raisedBy: extra.raisedBy || null,
      raisedAlive: 0,
      // Boss fight state.
      awake: false,
      phase2: false,
      introSeq: 0,
      actionAt: this.time.now + 900,
      teleportAt: this.time.now + 2400,
      attackAt: this.time.now + 1300,
      secondRingAt: 0,
      breathAt: this.time.now + 2600,
      breathDir: { x: 1, y: 0 },
      breathHit: false,
      breathFx: null,
      breath: null,
      summonAt: 0,
      summonDone: false,
      orbitDir: Math.random() < 0.5 ? 1 : -1,
      flipAt: this.time.now + 2500,
      teleportTween: null
    };
    this.enemies.push(enemy);

    if (!def.phantom) this.physics.add.collider(go, this.walls);
    this.physics.add.overlap(this.heroBody, go, () => this.onEnemyTouch(enemy), null, this);
    this.syncEnemyVisual(enemy);
    this.setEnemyDormant(enemy, fi !== this.floorIndex);
    this.recountEnemies();
    return enemy;
  }

  /// Static blockers for every solid or void cell that touches a walkable one.
  /// On a 128×128 map only the edges of the rooms need a physics body, which
  /// keeps collisions identical while leaving thousands of cells body-free.
  createCollision() {
    for (let gy = 0; gy < GRID; gy++) {
      for (let gx = 0; gx < GRID; gx++) {
        const def = TILE_DEFS[getTile(this.floor, gx, gy)];
        if (def && def.walkable) continue;
        if (!this.bordersWalkable(gx, gy)) continue;
        const lc = tileLogical(gx, gy);
        const blocker = this.walls.create(lc.x, lc.y, 'blank');
        blocker.setVisible(false);
        blocker.setScale(ISO_TILE, ISO_TILE).refreshBody();
      }
    }
  }

  bordersWalkable(gx, gy) {
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (ox === 0 && oy === 0) continue;
        const nx = gx + ox;
        const ny = gy + oy;
        if (!inBounds(nx, ny)) continue;
        const def = TILE_DEFS[getTile(this.floor, nx, ny)];
        if (def && def.walkable) return true;
      }
    }
    return false;
  }

  /// Custom props and block tiles placed in the builder. Blocks are solid and
  /// drawn twice as tall as props; every custom sprite cycles its four frames.
  buildProps() {
    this.propSprites = [];
    for (const prop of this.floor.props || []) {
      const sprite = findSprite(this.library, prop.spriteId);
      if (!sprite) continue;
      const place = placementFor(sprite.kind);
      const keys = ensureSpriteTextures(this, sprite);
      const center = cellCenter(prop.x, prop.y);
      const img = this.add.sprite(center.x, center.y + place.offsetY, keys[0]);
      img.setOrigin(0.5, 1);
      img.setScale(place.scale);
      // Walkable floor props share the ground layer; solid blocks sort like
      // walls so the hero can pass behind them.
      img.setDepth(place.solid ? tileDepth(prop.x, prop.y) : floorDepth(prop.x, prop.y) + 0.2);
      this.propSprites.push({ img, keys, frame: 0 });
      if (place.solid) {
        const lc = tileLogical(prop.x, prop.y);
        const blocker = this.walls.create(lc.x, lc.y, 'blank');
        blocker.setVisible(false);
        blocker.setScale(ISO_TILE, ISO_TILE).refreshBody();
      }
    }
  }

  createHero() {
    const start = resolveWalkable(this.level.floors[0], this.level.start);
    this.spawnTile = start;
    const lp = tileLogical(start.x, start.y);

    this.heroBody = this.physics.add.image(lp.x, lp.y, 'blank').setVisible(false);
    this.heroBody.body.setSize(18, 18, true);
    this.heroBody.setCollideWorldBounds(true);

    this.heroShadow = this.add
      .image(0, 0, 'fx-shadow')
      .setDisplaySize(58, 23)
      .setAlpha(0.5);
    this.heroSprite = this.add
      .sprite(0, 0, this.heroKeys[0])
      .setOrigin(0.5, 1)
      .setScale(ACTOR_SCALE);
    // Web splat laid over the knight while a spider has them rooted.
    this.rootOverlay = this.add
      .image(0, 0, 'fx-web')
      .setDisplaySize(54, 54)
      .setAlpha(0.9)
      .setVisible(false);

    this.syncHeroVisual();
  }

  // --- Visual sync -----------------------------------------------------------

  syncHeroVisual() {
    if (!this.heroBody || !this.heroBody.body) return;
    const lx = this.heroBody.x;
    const ly = this.heroBody.y;
    const pos = actorScreen(lx, ly);
    const depth = actorDepth(lx, ly) + 0.04;
    // While riding a lift the sprite rises or sinks through the shaft.
    const rideY = this.riding ? this.riding.offset : 0;
    this.heroSprite.setPosition(pos.x, pos.y + rideY).setDepth(depth);
    this.heroShadow.setPosition(pos.x, pos.y - 2).setDepth(actorDepth(lx, ly) - 0.02);
    if (this.rootOverlay && this.rootOverlay.visible) {
      this.rootOverlay.setPosition(pos.x, pos.y - 26 + rideY).setDepth(depth + 0.05);
    }
  }

  syncEnemyVisual(e) {
    const lx = e.go.x;
    const ly = e.go.y;
    const pos = actorScreen(lx, ly);
    const depth = actorDepth(lx, ly) + 0.02;
    const lift = e.def.flying ? (e.def.boss ? -20 : -9) : e.def.boss ? -4 : 0;
    e.sprite.setPosition(pos.x, pos.y + 1 + lift).setDepth(depth);
    e.shadow.setPosition(pos.x, pos.y - 2).setDepth(actorDepth(lx, ly) - 0.01);
    if (e.aura) e.aura.setPosition(pos.x, pos.y - 30 + lift).setDepth(FX_TOP - 3);
  }

  /// Cycles each enemy through its four frames: mimics stay a closed chest
  /// until they wake, slimes rest between hops, and every other enemy keeps
  /// its sprite moving at the pace its roster entry sets.
  animateEnemy(e, time) {
    let frame;
    if (e.type === 'mimic') {
      frame = e.state === 'hidden' ? 0 : [1, 2, 3, 2][Math.floor(time / 130) % 4];
    } else if (e.type === 'slime') {
      frame = e.state === 'move' || time < e.knockUntil ? Math.floor(time / 115) % 4 : 0;
    } else {
      const ms = 1000 / (e.def.fps || 8);
      frame = Math.floor(time / ms + e.phase) % 4;
    }
    if (frame !== e.frame) {
      e.frame = frame;
      e.sprite.setTexture(e.keys[frame]);
    }
  }

  // --- Input -----------------------------------------------------------------

  onPointerDown(pointer) {
    if (this.ended || this.leaving) return;
    // The HUD sits above the playfield in the top strip.
    if (pointer.y < 60) return;
    this.pointers.set(pointer.id, {
      startX: pointer.x,
      startY: pointer.y,
      x: pointer.x,
      y: pointer.y,
      t0: this.time.now,
      moved: false
    });
  }

  onPointerMove(pointer) {
    const g = this.pointers.get(pointer.id);
    if (!g) return;
    g.x = pointer.x;
    g.y = pointer.y;
    if (!g.moved && Math.hypot(g.x - g.startX, g.y - g.startY) > 14) g.moved = true;
  }

  onPointerUp(pointer) {
    const g = this.pointers.get(pointer.id);
    if (!g) return;
    this.pointers.delete(pointer.id);
    if (this.ended || this.leaving) return;
    const held = this.time.now - g.t0;
    if (!g.moved && held < 380) this.tryAttack();
  }

  keyboardVector() {
    const bindings = (this.controls || getSettings().controls).bindings;
    const held = this.heldKeys;
    const left = held.has(bindings.moveLeft) || held.has('ArrowLeft');
    const right = held.has(bindings.moveRight) || held.has('ArrowRight');
    const up = held.has(bindings.moveUp) || held.has('ArrowUp');
    const down = held.has(bindings.moveDown) || held.has('ArrowDown');
    const x = (right ? 1 : 0) - (left ? 1 : 0);
    const y = (down ? 1 : 0) - (up ? 1 : 0);
    if (x === 0 && y === 0) return null;
    const len = Math.hypot(x, y);
    return { x: x / len, y: y / len };
  }

  /// Reads the first connected gamepad using the standard Gamepad mapping:
  /// left stick or D-pad to move, A attack, X power, Y lift and Start to leave
  /// the run. Buttons report presses made since the previous frame so holding
  /// one does not retrigger. Returns null when no pad is connected.
  readGamepad() {
    if (!getSettings().controls.controller) return null;
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return null;
    }
    let pad = null;
    for (const candidate of navigator.getGamepads()) {
      if (candidate && candidate.connected) {
        pad = candidate;
        break;
      }
    }
    if (!pad) {
      this.padPrev = [];
      return null;
    }

    const buttons = pad.buttons || [];
    const down = (i) => {
      const b = buttons[i];
      return !!b && (b.pressed || b.value > 0.5);
    };
    const prev = this.padPrev || [];
    const now = [];
    for (let i = 0; i < buttons.length; i++) now.push(down(i));
    this.padPrev = now;
    const just = (i) => !!now[i] && !prev[i];

    const axes = pad.axes || [];
    let x = Math.abs(axes[0] || 0) > GAMEPAD_DEADZONE ? axes[0] : 0;
    let y = Math.abs(axes[1] || 0) > GAMEPAD_DEADZONE ? axes[1] : 0;
    const dpadX = (down(15) ? 1 : 0) - (down(14) ? 1 : 0);
    const dpadY = (down(13) ? 1 : 0) - (down(12) ? 1 : 0);
    if (dpadX !== 0 || dpadY !== 0) {
      x = dpadX;
      y = dpadY;
    }
    const mag = Math.hypot(x, y);
    return {
      move: mag > 0 ? { x: x / mag, y: y / mag } : null,
      attack: just(0),
      power: just(2) || just(5),
      interact: just(3),
      exit: just(9)
    };
  }

  gestureVector() {
    let best = null;
    let bestMag = 0;
    const sensitivity = getSettings().controls.mouseSensitivity || 1;
    for (const g of this.pointers.values()) {
      if (!g.moved) continue;
      const dx = g.x - g.startX;
      const dy = g.y - g.startY;
      const mag = Math.hypot(dx, dy) * sensitivity;
      if (mag > 18 && mag > bestMag) {
        bestMag = mag;
        best = { x: dx / Math.hypot(dx, dy), y: dy / Math.hypot(dx, dy) };
      }
    }
    return best;
  }

  // --- Attack & signature powers --------------------------------------------

  tryAttack() {
    if (this.ended || this.leaving || this.riding || !this.heroBody) return;
    const now = this.time.now;
    if (now < this.attackReadyAt) return;
    this.attackReadyAt = now + this.heroDef.attackCooldown;

    const lx = this.heroBody.x;
    const ly = this.heroBody.y;
    const pos = actorScreen(lx, ly);
    const angle = Math.atan2(this.facing.y, this.facing.x);

    const slash = this.add
      .image(pos.x + Math.cos(angle) * 30, pos.y - 22 + Math.sin(angle) * 16, 'fx-slash')
      .setTint(SLASH_TINTS[this.heroId] || 0xffe9a8)
      .setDepth(FX_TOP - 1)
      .setRotation(angle)
      .setAlpha(0.95)
      .setScale(1.05);
    this.tweens.add({
      targets: slash,
      alpha: 0,
      scale: 1.5,
      duration: 175,
      ease: 'Cubic.easeOut',
      onComplete: () => slash.destroy()
    });

    haptic('tick');
    playSfx(this.heroDef.swing);

    // The swing sweeps a wide cone: every living enemy inside it is struck.
    const damage = this.heroDef.damage;
    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.dormant) continue;
      const dx = enemy.go.x - lx;
      const dy = enemy.go.y - ly;
      const logicalDist = Math.hypot(dx, dy);
      if (logicalDist > 62 + (enemy.def.boss ? 22 : 0)) continue;
      // Compare in screen space so the swing cone matches what the player sees.
      const sdx = dx - dy;
      const sdy = (dx + dy) * 0.5;
      const slen = Math.hypot(sdx, sdy) || 1;
      const dot = (sdx / slen) * this.facing.x + (sdy / slen) * this.facing.y;
      if (dot > -0.2 || logicalDist < 22) this.damageEnemy(enemy, damage);
    }
  }

  /// Fires the hero's signature power (the knight's is his sword slash). Called
  /// by the power keys and by the HUD power button.
  usePower() {
    if (this.ended || this.leaving || this.riding || !this.heroBody) return false;
    const now = this.time.now;
    const power = this.heroDef.power;

    if (power.id === 'slash') {
      if (now < this.attackReadyAt) return false;
      this.tryAttack();
      return true;
    }
    if (now < this.powerReadyAt) return false;
    this.powerReadyAt = now + power.cooldown;
    const dir = this.lastLogicalDir;

    if (power.id === 'fireball') {
      // Wizard: a fireball that bursts on impact.
      this.spawnHeroShot('fireball', this.heroBody.x, this.heroBody.y, dir.x * 235, dir.y * 235);
      this.lighting?.flash(this.heroBody.x, this.heroBody.y, 0xff9a3a, 150, 280, 0.55);
      playSfx('wizard-cast');
      haptic('tick');
    } else if (power.id === 'volley') {
      // Elf: a fast volley of three piercing arrows.
      const base = Math.atan2(dir.y, dir.x);
      for (const off of [-0.17, 0, 0.17]) {
        const a = base + off;
        this.spawnHeroShot('arrow', this.heroBody.x, this.heroBody.y, Math.cos(a) * 430, Math.sin(a) * 430);
      }
      this.lighting?.flash(this.heroBody.x, this.heroBody.y, 0xa8ffb0, 130, 240, 0.42);
      playSfx('elf-volley');
      haptic('tick');
    } else if (power.id === 'dash') {
      // Assassin: a shadow dash that cuts through foes while briefly untouchable.
      this.dashDir = { x: dir.x, y: dir.y };
      this.dashUntil = now + DASH_MS;
      this.dashDamaged = new Set();
      this.nextTrailAt = now;
      this.invulnUntil = Math.max(this.invulnUntil, now + 560);
      this.lighting?.flash(this.heroBody.x, this.heroBody.y, 0x8a6bff, 170, 300, 0.55);
      playSfx('assassin-dash');
      haptic('tick');
    }
    return true;
  }

  /// Remaining cooldown of the hero's power, for the HUD ring.
  powerState() {
    const power = this.heroDef.power;
    const readyAt = power.id === 'slash' ? this.attackReadyAt : this.powerReadyAt;
    const remaining = Math.max(0, readyAt - this.time.now);
    return { remaining, total: power.cooldown, ready: remaining <= 0 };
  }

  // --- Lift travel ------------------------------------------------------------

  /// The pairing the hero's feet are on, or null when there is nothing to ride.
  canRideLift() {
    if (this.ended || this.leaving || this.riding || !this.heroBody) return null;
    const cell = cellFromLogical(this.heroBody.x, this.heroBody.y);
    if (!inBounds(cell.x, cell.y)) return null;
    return getLiftDestination(this.level, this.floorIndex, cell.x, cell.y);
  }

  /// Rides the paired lift shaft: the hero glides into the floor, the screen
  /// dips to black and the destination floor fades in around the partner shaft.
  useLift() {
    if (this.ended || this.leaving || this.riding || !this.heroBody) return false;
    const dest = this.canRideLift();
    if (!dest) return false;
    const goingUp = dest.floor > this.floorIndex;
    const ride = { dest, offset: 0 };
    this.riding = ride;
    this.heroBody.setVelocity(0, 0);
    this.invulnUntil = Math.max(this.invulnUntil, this.time.now + 950);
    this.lighting?.flash(this.heroBody.x, this.heroBody.y, 0x9de8ff, 200, 420, 0.45);
    playSfx('lift-ride');
    haptic('charge');
    this.tweens.add({
      targets: ride,
      offset: goingUp ? -16 : 16,
      duration: 190,
      ease: 'Sine.easeIn'
    });
    const cam = this.cameras.main;
    cam.fadeOut(200, 0, 0, 0);
    this.time.delayedCall(210, () => {
      if (this.ended || this.leaving) return;
      this.switchFloor(dest.floor, dest.x, dest.y);
      this.riding = null;
      cam.fadeIn(240, 0, 0, 0);
    });
    return true;
  }

  // --- Hero shots (fireball, arrows) ------------------------------------------

  spawnHeroShot(kind, lx, ly, vx, vy) {
    const meta = HERO_SHOTS[kind];
    const img = this.add.image(0, 0, meta.texture).setDepth(FX_TOP);
    if (meta.tint) img.setTint(meta.tint);
    const glow = this.add
      .image(0, 0, 'fx-glow')
      .setDisplaySize(kind === 'fireball' ? 84 : 44, kind === 'fireball' ? 70 : 34)
      .setTint(kind === 'fireball' ? 0xff8a3a : 0xb8ffc0)
      .setAlpha(kind === 'fireball' ? 0.6 : 0.35)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(FX_TOP - 1);
    const shot = { kind, lx, ly, vx, vy, until: this.time.now + meta.ttl, img, glow, hit: new Set() };
    this.heroShots.push(shot);
    this.positionHeroShot(shot);
  }

  positionHeroShot(s) {
    const meta = HERO_SHOTS[s.kind];
    const pos = actorScreen(s.lx, s.ly);
    s.img.setPosition(pos.x, pos.y - 14).setDepth(FX_TOP);
    if (s.glow) s.glow.setPosition(pos.x, pos.y - 14).setDepth(FX_TOP - 1);
    if (meta.rotate) s.img.setRotation(Math.atan2(s.vy, s.vx));
  }

  updateHeroShots(time, delta) {
    const dt = Math.min(delta, 50) / 1000;
    for (let i = this.heroShots.length - 1; i >= 0; i--) {
      const s = this.heroShots[i];
      s.lx += s.vx * dt;
      s.ly += s.vy * dt;
      const meta = HERO_SHOTS[s.kind];
      let done = false;

      const cell = cellFromLogical(s.lx, s.ly);
      if (!inBounds(cell.x, cell.y)) {
        done = true;
      } else {
        const def = TILE_DEFS[getTile(this.floor, cell.x, cell.y)];
        if (!def || !def.walkable) {
          if (s.kind === 'fireball') this.explodeFireball(s.lx, s.ly);
          else this.shotImpact(s.lx, s.ly);
          done = true;
        }
      }

      if (!done) {
        for (const enemy of [...this.enemies]) {
          if (!enemy.alive || enemy.dormant || s.hit.has(enemy)) continue;
          const radius = meta.radius + (enemy.def.boss ? 22 : 0);
          if (Math.hypot(enemy.go.x - s.lx, enemy.go.y - s.ly) > radius) continue;
          if (s.kind === 'fireball') {
            this.explodeFireball(s.lx, s.ly);
            done = true;
            break;
          }
          // Arrows pierce: each enemy is struck once, then the arrow flies on.
          s.hit.add(enemy);
          this.damageEnemy(enemy, 1);
        }
      }

      if (!done && time >= s.until) {
        if (s.kind === 'fireball') this.explodeFireball(s.lx, s.ly);
        else this.shotImpact(s.lx, s.ly);
        done = true;
      }

      if (done) {
        s.img.destroy();
        if (s.glow) s.glow.destroy();
        this.heroShots.splice(i, 1);
        continue;
      }
      this.positionHeroShot(s);
    }
  }

  /// The fireball's burst: a fiery flash that wounds everything nearby.
  explodeFireball(lx, ly) {
    if (this.ended) return;
    const pos = actorScreen(lx, ly);
    const glow = this.add
      .image(pos.x, pos.y - 12, 'fx-glow')
      .setDisplaySize(112, 86)
      .setTint(0xff8a3a)
      .setAlpha(0.9)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(FX_TOP);
    this.tweens.add({
      targets: glow,
      alpha: 0,
      scale: 1.5,
      duration: 300,
      ease: 'Cubic.easeOut',
      onComplete: () => glow.destroy()
    });
    const burst = this.add
      .image(pos.x, pos.y - 12, 'fx-spark')
      .setTint(0xffd257)
      .setScale(1.6)
      .setDepth(FX_TOP + 0.1);
    this.tweens.add({
      targets: burst,
      alpha: 0,
      scale: 2.8,
      angle: 90,
      duration: 280,
      onComplete: () => burst.destroy()
    });
    this.lighting?.flash(lx, ly, 0xff8a3a, 260, 340, 0.7);
    this.cameras.main.shake(110, 0.006);
    playSfx('fireball-burst');
    haptic('impact');
    for (const enemy of [...this.enemies]) {
      if (!enemy.alive || enemy.dormant) continue;
      if (Math.hypot(enemy.go.x - lx, enemy.go.y - ly) <= 46 + (enemy.def.boss ? 18 : 0)) {
        this.damageEnemy(enemy, 2);
      }
    }
  }

  shotImpact(lx, ly) {
    const pos = actorScreen(lx, ly);
    const spark = this.add
      .image(pos.x, pos.y - 12, 'fx-spark')
      .setTint(0xb8ffc0)
      .setScale(0.5)
      .setDepth(FX_TOP);
    this.tweens.add({
      targets: spark,
      alpha: 0,
      scale: 1.2,
      duration: 140,
      onComplete: () => spark.destroy()
    });
  }

  spawnDashTrail() {
    const pos = actorScreen(this.heroBody.x, this.heroBody.y);
    const ghost = this.add
      .image(pos.x, pos.y, this.heroSprite.texture.key)
      .setOrigin(0.5, 1)
      .setScale(ACTOR_SCALE)
      .setFlipX(this.flipX)
      .setTint(0x7a5fd6)
      .setAlpha(0.6)
      .setDepth(actorDepth(this.heroBody.x, this.heroBody.y) + 0.03);
    this.tweens.add({
      targets: ghost,
      alpha: 0,
      duration: 230,
      ease: 'Cubic.easeOut',
      onComplete: () => ghost.destroy()
    });
  }

  damageEnemy(enemy, amount) {
    if (!enemy.alive || enemy.dormant) return;
    const now = this.time.now;
    const wasHidden = enemy.type === 'mimic' && enemy.state === 'hidden';
    enemy.hp -= amount;
    enemy.flashUntil = now + 130;
    enemy.sprite.setTint(0xffb3b3);

    if (wasHidden) {
      enemy.state = 'chase';
      enemy.timer = 360;
      this.enemyAwaken(enemy);
      playSfx('enemy-awaken');
    }

    if (enemy.def.boss) {
      if (!enemy.awake) this.engageBoss(enemy);
      if (enemy.hp > 0 && !enemy.phase2 && enemy.hp <= enemy.maxHp / 2) {
        this.enterBossPhase2(enemy);
      }
    }

    const dx = enemy.go.x - this.heroBody.x;
    const dy = enemy.go.y - this.heroBody.y;
    const len = Math.hypot(dx, dy) || 1;
    const knock = enemy.def.boss ? 45 : enemy.def.phantom ? 150 : 190;
    enemy.go.setVelocity((dx / len) * knock, (dy / len) * knock);
    enemy.knockUntil = now + (enemy.def.boss ? 70 : 150);

    if (enemy.type === 'slime' || enemy.type === 'skeleton') {
      enemy.state = 'idle';
      enemy.timer = 460;
      enemy.target = null;
    } else if (enemy.type === 'orc') {
      enemy.state = 'walk';
    } else if (enemy.type === 'bat') {
      enemy.state = 'dart';
      enemy.timer = 800;
    }

    const pos = actorScreen(enemy.go.x, enemy.go.y);
    const spark = this.add
      .image(pos.x, pos.y - (enemy.def.boss ? 44 : 22), 'fx-spark')
      .setTint(enemy.def.tint || 0x8dffc0)
      .setDepth(FX_TOP)
      .setScale(enemy.def.boss ? 1.4 : 1);
    this.tweens.add({
      targets: spark,
      alpha: 0,
      scale: 2,
      angle: 90,
      duration: 210,
      ease: 'Cubic.easeOut',
      onComplete: () => spark.destroy()
    });
    // Hit flash plus a floating damage number so every blow reads at a glance.
    this.lighting?.flash(enemy.go.x, enemy.go.y, enemy.def.tint || 0xffd27a, 130, 210, 0.55);
    this.spawnDamageNumber(
      enemy.go.x,
      enemy.go.y,
      amount,
      enemy.def.boss ? '#ffd257' : '#ffffff',
      enemy.def.boss ? 20 : 15
    );

    this.cameras.main.shake(70, 0.004);
    haptic('impact');
    playSfx('hit');

    if (enemy.hp <= 0) this.killEnemy(enemy);
  }

  killEnemy(enemy) {
    if (!enemy.alive) return;
    enemy.alive = false;
    if (enemy.spawnId) this.defeatedEnemies.add(enemy.spawnId);
    if (enemy.def.boss) {
      const relicId = `relic:${enemy.spawnId || enemy.type}`;
      if (!this.inventory.relics.includes(relicId)) this.inventory.relics.push(relicId);
      this.maybeAutosave('boss');
    }
    enemy.go.setVelocity(0, 0);
    if (enemy.go.body) enemy.go.body.enable = false;
    this.recountEnemies();
    if (enemy.raisedBy) {
      enemy.raisedBy.raisedAlive = Math.max(0, enemy.raisedBy.raisedAlive - 1);
    }

    // Bosses leave the stage with their own death sequence and, as the level's
    // guardian, unlock the exit once the last one falls.
    if (enemy.def.boss) {
      this.endBreathCone(enemy);
      if (enemy.teleportTween) {
        enemy.teleportTween.stop();
        enemy.teleportTween = null;
      }
      if (enemy.aura) {
        enemy.aura.destroy();
        enemy.aura = null;
      }
      if (this.activeBoss === enemy) this.activeBoss = null;
      this.playBossDeath(enemy);
      if (!this.guardianAlive()) this.openExitForGuardian();
      return;
    }

    const tint = enemy.def.tint || 0xffd27a;
    const pos = actorScreen(enemy.go.x, enemy.go.y);
    const burst = this.add
      .image(pos.x, pos.y - 20, 'fx-spark')
      .setTint(tint)
      .setDepth(FX_TOP)
      .setScale(1.4);
    this.tweens.add({
      targets: burst,
      alpha: 0,
      scale: 2.6,
      angle: 120,
      duration: 280,
      ease: 'Cubic.easeOut',
      onComplete: () => burst.destroy()
    });
    const puff = this.add
      .image(pos.x, pos.y - 16, 'fx-glow')
      .setDisplaySize(56, 56)
      .setTint(tint)
      .setAlpha(0.55)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(FX_TOP - 0.1);
    this.tweens.add({
      targets: puff,
      alpha: 0,
      scale: 1.6,
      duration: 300,
      ease: 'Cubic.easeOut',
      onComplete: () => puff.destroy()
    });
    this.lighting?.flash(enemy.go.x, enemy.go.y, tint, 170, 300, 0.55);
    this.cameras.main.shake(90, 0.005);
    playSfx('enemy-defeat');

    this.tweens.add({
      targets: [enemy.sprite, enemy.shadow],
      alpha: 0,
      duration: 260,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        enemy.sprite.destroy();
        enemy.shadow.destroy();
      }
    });
    this.tweens.add({
      targets: enemy.sprite,
      scaleY: 0.35,
      scaleX: 1.25,
      y: enemy.sprite.y + 5,
      duration: 260,
      ease: 'Cubic.easeIn'
    });
  }

  // --- Damage & hazards ------------------------------------------------------

  onEnemyTouch(enemy) {
    if (!enemy || !enemy.alive || enemy.dormant || this.ended) return;
    // A disguised mimic is harmless furniture until it wakes.
    if (enemy.type === 'mimic' && enemy.state === 'hidden') return;
    if (enemy.def.boss && !enemy.awake) this.engageBoss(enemy);
    this.hurtHero(enemy.def.damage, { x: enemy.go.x, y: enemy.go.y });
  }

  hurtHero(amount, source) {
    const now = this.time.now;
    if (this.ended || now < this.invulnUntil) return;
    const difficulty = getSettings().gameplay.difficulty;
    let damage = Math.max(1, Math.floor(Number(amount) || 1));
    if (difficulty === 'hard') damage += 1;
    else if (difficulty === 'easy') damage = 1;
    amount = damage;
    this.health = Math.max(0, this.health - amount);
    this.invulnUntil = now + INVULN_MS;

    // Knock the knight away from whatever hurt them.
    let dx = this.heroBody.x - (source ? source.x : this.heroBody.x);
    let dy = this.heroBody.y - (source ? source.y : this.heroBody.y);
    let len = Math.hypot(dx, dy);
    if (len < 0.01) {
      dx = -this.lastLogicalDir.x;
      dy = -this.lastLogicalDir.y;
      len = 1;
    }
    const push = 145;
    this.heroBody.setVelocity((dx / len) * push, (dy / len) * push);
    this.knockbackUntil = now + 190;
    this.heroSprite.setTint(0xff6f6f);
    this.heroTinted = true;

    this.lighting?.hurtFlash();
    this.lighting?.flash(this.heroBody.x, this.heroBody.y, 0xff4a5a, 190, 300, 0.55);
    this.spawnDamageNumber(this.heroBody.x, this.heroBody.y, amount, '#ff7b88', 16);
    this.cameras.main.shake(150, 0.006);
    this.cameras.main.flash(110, 190, 35, 45);
    haptic('impact');
    playSfx('hurt');

    if (this.health <= 0) {
      playSfx('game-over');
      this.endGame(false);
    }
  }

  checkTileUnderHero() {
    const cell = cellFromLogical(this.heroBody.x, this.heroBody.y);
    if (!inBounds(cell.x, cell.y)) return;
    const tileId = getTile(this.floor, cell.x, cell.y);
    if (isHazard(tileId) && this.time.now >= this.invulnUntil) {
      this.hurtHero(1, tileLogical(cell.x, cell.y));
      return;
    }
    if (isExit(tileId)) {
      if (this.guardianAlive()) {
        if (this.time.now >= this.exitSealedNoticeAt) {
          this.exitSealedNoticeAt = this.time.now + 2200;
          this.showWorldText(this.heroBody.x, this.heroBody.y, 'Sealed by the guardian', '#ffd27a');
          playSfx('hit');
        }
        return;
      }
      this.endGame(true);
      return;
    }
    // Fire bombs leave tiles burning for a while.
    if (this.time.now >= this.invulnUntil) {
      for (const b of this.burnTiles) {
        if (b.x === cell.x && b.y === cell.y) {
          this.hurtHero(1, tileLogical(cell.x, cell.y));
          break;
        }
      }
    }
  }

  // --- Enemies ---------------------------------------------------------------

  updateEnemies(time, delta) {
    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.dormant) continue;
      if (enemy.flashUntil && time >= enemy.flashUntil) {
        enemy.flashUntil = 0;
        enemy.sprite.clearTint();
      }
      if (enemy.aura && enemy.phase2) {
        enemy.aura.setAlpha(0.34 + 0.16 * Math.sin(time * 0.01 + enemy.phase));
      }
      // A boss that was already fought re-engages when the hero returns to its floor.
      if (
        enemy.def.boss &&
        enemy.awake &&
        enemy.floorIndex === this.floorIndex &&
        !this.activeBoss
      ) {
        this.activeBoss = enemy;
      }
      if (time < enemy.knockUntil) {
        this.animateEnemy(enemy, time);
        this.syncEnemyVisual(enemy);
        continue;
      }
      updateEnemyBehaviour(this, enemy, time, delta);
      this.animateEnemy(enemy, time);
      this.syncEnemyVisual(enemy);
    }
  }

  cellOf(lx, ly) {
    return cellFromLogical(lx, ly);
  }

  enemyBlocked(enemy) {
    const b = enemy.go.body;
    if (!b) return false;
    return !!(b.blocked.left || b.blocked.right || b.blocked.up || b.blocked.down);
  }

  sfx(event, detail) {
    playSfx(event, detail);
  }

  /// A random walkable neighbour within `radius` tiles of the enemy's spawn.
  pickWanderTarget(enemy, radius) {
    const cell = cellFromLogical(enemy.go.x, enemy.go.y);
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];
    for (let i = dirs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [dirs[i], dirs[j]] = [dirs[j], dirs[i]];
    }
    for (const [dx, dy] of dirs) {
      const nx = cell.x + dx;
      const ny = cell.y + dy;
      if (!inBounds(nx, ny)) continue;
      const def = TILE_DEFS[getTile(this.floor, nx, ny)];
      if (!def || !def.walkable || def.hazard || def.exit) continue;
      if (Math.abs(nx - enemy.spawn.x) + Math.abs(ny - enemy.spawn.y) > radius) continue;
      return tileLogical(nx, ny);
    }
    return null;
  }

  /// True when nothing solid lies between two logical points.
  hasLineOfSight(x0, y0, x1, y1) {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(2, Math.ceil(dist / 10));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const cell = cellFromLogical(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
      if (!inBounds(cell.x, cell.y)) return false;
      const def = TILE_DEFS[getTile(this.floor, cell.x, cell.y)];
      if (!def || !def.walkable) return false;
    }
    return true;
  }

  /// A short sword flash in the skeleton's attack direction.
  enemySlash(enemy) {
    const pos = actorScreen(enemy.go.x, enemy.go.y);
    const ang = Math.atan2(this.heroBody.y - enemy.go.y, this.heroBody.x - enemy.go.x);
    const slash = this.add
      .image(pos.x + Math.cos(ang) * 22, pos.y - 20 + Math.sin(ang) * 12, 'fx-slash')
      .setTint(0xffc7c7)
      .setDepth(FX_TOP - 1)
      .setRotation(ang)
      .setAlpha(0.9)
      .setScale(0.85);
    this.tweens.add({
      targets: slash,
      alpha: 0,
      scale: 1.25,
      duration: 180,
      ease: 'Cubic.easeOut',
      onComplete: () => slash.destroy()
    });
  }

  /// The orc's charge kicks up a dust flash as it launches.
  enemyCharge(enemy) {
    const pos = actorScreen(enemy.go.x, enemy.go.y);
    const dust = this.add
      .image(pos.x, pos.y - 6, 'fx-glow')
      .setDisplaySize(46, 30)
      .setTint(0xd9b98a)
      .setAlpha(0.5)
      .setDepth(actorDepth(enemy.go.x, enemy.go.y) - 0.02);
    this.tweens.add({
      targets: dust,
      alpha: 0,
      scale: 1.5,
      duration: 260,
      onComplete: () => dust.destroy()
    });
  }

  /// The orc ran into a wall: a stun burst and a little camera shake.
  enemyStunned(enemy) {
    const pos = actorScreen(enemy.go.x, enemy.go.y);
    const burst = this.add
      .image(pos.x, pos.y - 22, 'fx-spark')
      .setTint(0xffe08a)
      .setDepth(FX_TOP)
      .setScale(0.9);
    this.tweens.add({
      targets: burst,
      alpha: 0,
      scale: 1.8,
      angle: 120,
      duration: 240,
      onComplete: () => burst.destroy()
    });
    this.cameras.main.shake(90, 0.005);
    haptic('impact');
  }

  /// The mimic snaps awake when the hero steps too close.
  enemyAwaken(enemy) {
    const pos = actorScreen(enemy.go.x, enemy.go.y);
    const flash = this.add
      .image(pos.x, pos.y - 18, 'fx-glow')
      .setDisplaySize(64, 56)
      .setTint(enemy.def.tint || 0xffd257)
      .setAlpha(0.7)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(FX_TOP - 1);
    this.tweens.add({
      targets: flash,
      alpha: 0,
      scale: 1.5,
      duration: 280,
      onComplete: () => flash.destroy()
    });
    this.lighting?.flash(enemy.go.x, enemy.go.y, enemy.def.tint || 0xffd257, 170, 280, 0.55);
    this.cameras.main.shake(70, 0.004);
  }

  /// Raises a skeleton on a free tile near a necromancer (at most two alive).
  raiseSkeleton(necro) {
    if (necro.raisedAlive >= 2) return false;
    const cell = cellFromLogical(necro.go.x, necro.go.y);
    for (let r = 1; r <= 2; r++) {
      for (let oy = -r; oy <= r; oy++) {
        for (let ox = -r; ox <= r; ox++) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
          const nx = cell.x + ox;
          const ny = cell.y + oy;
          if (!inBounds(nx, ny)) continue;
          const def = TILE_DEFS[getTile(this.floor, nx, ny)];
          if (!def || !def.walkable || def.hazard || def.exit) continue;
          const occupied = this.enemies.some((other) => {
            if (!other.alive || other.floorIndex !== this.floorIndex) return false;
            const c = cellFromLogical(other.go.x, other.go.y);
            return c.x === nx && c.y === ny;
          });
          if (occupied) continue;
          const spawned = this.spawnEnemy('skeleton', nx, ny, {
            raisedBy: necro,
            floorIndex: this.floorIndex
          });
          if (!spawned) continue;
          necro.raisedAlive += 1;
          spawned.state = 'idle';
          spawned.timer = 380;
          const c = cellCenter(nx, ny);
          const fx = this.add
            .image(c.x, c.y - 14, 'fx-glow')
            .setDisplaySize(70, 56)
            .setTint(0x9dff7a)
            .setAlpha(0.85)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setDepth(FX_TOP - 1);
          this.tweens.add({
            targets: fx,
            alpha: 0,
            scale: 1.4,
            duration: 320,
            onComplete: () => fx.destroy()
          });
          return true;
        }
      }
    }
    return false;
  }

  // --- Ooze and burning tiles ------------------------------------------------

  dropOoze(cx, cy) {
    if (!inBounds(cx, cy)) return;
    const def = TILE_DEFS[getTile(this.floor, cx, cy)];
    if (!def || !def.walkable || def.hazard || def.exit) return;
    const existing = this.oozeTiles.find((o) => o.x === cx && o.y === cy);
    if (existing) {
      existing.until = this.time.now + 4200;
      return;
    }
    if (this.oozeTiles.length >= 30) {
      const old = this.oozeTiles.shift();
      if (old.sprite) old.sprite.destroy();
    }
    const c = cellCenter(cx, cy);
    const sprite = this.add
      .image(c.x, c.y + 3, 'fx-ooze')
      .setDepth(floorDepth(cx, cy) + 0.25)
      .setAlpha(0.85);
    this.oozeTiles.push({ x: cx, y: cy, until: this.time.now + 4200, sprite });
  }

  addBurnTile(cx, cy, until) {
    if (!inBounds(cx, cy)) return;
    const existing = this.burnTiles.find((b) => b.x === cx && b.y === cy);
    if (existing) {
      existing.until = Math.max(existing.until, until);
      return;
    }
    if (this.burnTiles.length >= 24) {
      const old = this.burnTiles.shift();
      if (old.sprite) old.sprite.destroy();
    }
    const c = cellCenter(cx, cy);
    const sprite = this.add
      .image(c.x, c.y - 4, 'fx-burn')
      .setDepth(FX_TOP - 5)
      .setScale(1.1);
    this.burnTiles.push({ x: cx, y: cy, until, sprite });
  }

  updateTileHazards(time) {
    for (let i = this.burnTiles.length - 1; i >= 0; i--) {
      const b = this.burnTiles[i];
      if (time >= b.until) {
        if (b.sprite) b.sprite.destroy();
        this.burnTiles.splice(i, 1);
        continue;
      }
      if (b.sprite) b.sprite.setAlpha(0.75 + Math.sin(time * 0.02 + b.x) * 0.2);
    }
    for (let i = this.oozeTiles.length - 1; i >= 0; i--) {
      const o = this.oozeTiles[i];
      if (time >= o.until) {
        if (o.sprite) o.sprite.destroy();
        this.oozeTiles.splice(i, 1);
      }
    }
  }

  // --- Enemy projectiles ------------------------------------------------------

  spawnArrow(lx, ly, tx, ty) {
    this.spawnProjectile('arrow', lx, ly, tx, ty);
  }

  spawnBolt(lx, ly, tx, ty) {
    this.spawnProjectile('bolt', lx, ly, tx, ty);
  }

  spawnWeb(lx, ly, tx, ty) {
    this.spawnProjectile('web', lx, ly, tx, ty);
  }

  spawnProjectile(kind, lx, ly, tx, ty, speedScale = 1) {
    const meta = PROJECTILES[kind];
    if (!meta) return;
    const dx = tx - lx;
    const dy = ty - ly;
    const len = Math.hypot(dx, dy) || 1;
    this.addProjectile(
      kind,
      lx,
      ly,
      (dx / len) * meta.speed * speedScale,
      (dy / len) * meta.speed * speedScale
    );
  }

  /// Fires a projectile along an explicit angle — used by the lich's rings of
  /// bone bolts and the dragon's fan of fireballs.
  spawnProjectileAngle(kind, lx, ly, angle, speedScale = 1) {
    const meta = PROJECTILES[kind];
    if (!meta) return;
    const speed = meta.speed * speedScale;
    this.addProjectile(kind, lx, ly, Math.cos(angle) * speed, Math.sin(angle) * speed);
  }

  addProjectile(kind, lx, ly, vx, vy) {
    if (this.projectiles.length >= 64) return;
    const meta = PROJECTILES[kind];
    if (!meta) return;
    const img = this.add.image(0, 0, meta.texture).setTint(meta.tint).setDepth(FX_TOP);
    const glow = this.add
      .image(0, 0, 'fx-glow')
      .setDisplaySize(54, 44)
      .setTint(PROJECTILE_GLOW[kind] || 0xffd27a)
      .setAlpha(0.42)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(FX_TOP - 1);
    const proj = {
      kind,
      lx,
      ly,
      vx,
      vy,
      until: this.time.now + meta.ttl,
      img,
      glow
    };
    this.projectiles.push(proj);
    this.positionProjectile(proj);
  }

  positionProjectile(p) {
    const meta = PROJECTILES[p.kind];
    const pos = actorScreen(p.lx, p.ly);
    p.img.setPosition(pos.x, pos.y - 12).setDepth(FX_TOP);
    if (p.glow) p.glow.setPosition(pos.x, pos.y - 12).setDepth(FX_TOP - 1);
    if (meta.rotate && (p.vx || p.vy)) p.img.setRotation(Math.atan2(p.vy, p.vx));
  }

  projectileImpact(p, onHero) {
    const pos = actorScreen(p.lx, p.ly);
    const tint =
      p.kind === 'web'
        ? 0xe8f0ff
        : p.kind === 'bolt'
          ? 0xb98cff
          : p.kind === 'bone'
            ? 0xe8e2ce
            : p.kind === 'dragonfire'
              ? 0xff9a4a
              : 0xffe1a8;
    const spark = this.add
      .image(pos.x, pos.y - 10, 'fx-spark')
      .setTint(tint)
      .setScale(0.6)
      .setDepth(FX_TOP);
    this.tweens.add({
      targets: spark,
      alpha: 0,
      scale: 1.3,
      duration: 160,
      onComplete: () => spark.destroy()
    });
    this.lighting?.flash(p.lx, p.ly, tint, 90, 190, 0.4);
    if (onHero && p.kind === 'web') {
      const web = this.add
        .image(pos.x, pos.y - 20, 'fx-web')
        .setDisplaySize(46, 46)
        .setAlpha(0.9)
        .setDepth(FX_TOP - 0.5);
      this.tweens.add({
        targets: web,
        alpha: 0,
        duration: 380,
        onComplete: () => web.destroy()
      });
    }
  }

  updateProjectiles(time, delta) {
    const dt = Math.min(delta, 50) / 1000;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.kind === 'bomb') {
        this.updateBomb(p, time, delta);
        if (p.dead) this.projectiles.splice(i, 1);
        continue;
      }
      p.lx += p.vx * dt;
      p.ly += p.vy * dt;
      const meta = PROJECTILES[p.kind];
      let dead = false;
      const cell = cellFromLogical(p.lx, p.ly);
      if (!inBounds(cell.x, cell.y)) {
        dead = true;
      } else {
        const def = TILE_DEFS[getTile(this.floor, cell.x, cell.y)];
        if (!def || !def.walkable) {
          dead = true;
          this.projectileImpact(p, false);
        }
      }
      if (!dead && time >= p.until) {
        dead = true;
        this.projectileImpact(p, false);
      }
      if (!dead) {
        const distH = Math.hypot(this.heroBody.x - p.lx, this.heroBody.y - p.ly);
        if (distH <= meta.radius) {
          dead = true;
          if (meta.effect === 'damage') this.hurtHero(meta.amount, { x: p.lx, y: p.ly });
          else if (meta.effect === 'root') this.rootHero(time);
          this.projectileImpact(p, true);
        }
      }
      if (dead) {
        p.img.destroy();
        if (p.glow) p.glow.destroy();
        this.projectiles.splice(i, 1);
        continue;
      }
      this.positionProjectile(p);
    }
  }

  rootHero(time) {
    this.rootUntil = Math.max(this.rootUntil, time + ROOT_MS);
    playSfx('enemy-web');
  }

  lobBomb(lx, ly, tx, ty) {
    if (this.projectiles.length >= 40) return;
    const shadow = this.add.image(0, 0, 'fx-shadow').setDisplaySize(26, 11).setAlpha(0.4).setDepth(8990);
    const glow = this.add
      .image(0, 0, 'fx-glow')
      .setDisplaySize(64, 52)
      .setTint(0xffa040)
      .setAlpha(0.45)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(FX_TOP - 1);
    const img = this.add.image(0, 0, 'fx-bomb').setDepth(FX_TOP);
    this.projectiles.push({
      kind: 'bomb',
      sx: lx,
      sy: ly,
      tx,
      ty,
      lx,
      ly,
      t: 0,
      dur: 760,
      img,
      shadow,
      glow
    });
  }

  updateBomb(p, time, delta) {
    p.t += delta;
    const k = Math.min(1, p.t / p.dur);
    p.lx = p.sx + (p.tx - p.sx) * k;
    p.ly = p.sy + (p.ty - p.sy) * k;
    const pos = actorScreen(p.lx, p.ly);
    const arc = Math.sin(k * Math.PI) * 46;
    p.img.setPosition(pos.x, pos.y - 10 - arc).setDepth(FX_TOP).setRotation(k * 7);
    if (p.glow) p.glow.setPosition(pos.x, pos.y - 10 - arc).setDepth(FX_TOP - 1);
    p.shadow.setPosition(pos.x, pos.y - 2).setDepth(actorDepth(p.lx, p.ly) - 0.02);
    if (k >= 1) {
      p.dead = true;
      p.img.destroy();
      p.shadow.destroy();
      if (p.glow) p.glow.destroy();
      this.explodeBomb(p.tx, p.ty, time);
    }
  }

  explodeBomb(tx, ty, time) {
    const pos = actorScreen(tx, ty);
    const glow = this.add
      .image(pos.x, pos.y - 10, 'fx-glow')
      .setDisplaySize(96, 74)
      .setTint(0xff8a3a)
      .setAlpha(0.85)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(FX_TOP);
    this.tweens.add({
      targets: glow,
      alpha: 0,
      scale: 1.5,
      duration: 300,
      ease: 'Cubic.easeOut',
      onComplete: () => glow.destroy()
    });
    const burst = this.add
      .image(pos.x, pos.y - 12, 'fx-spark')
      .setTint(0xffd257)
      .setScale(1.2)
      .setDepth(FX_TOP + 0.1);
    this.tweens.add({
      targets: burst,
      alpha: 0,
      scale: 2.4,
      angle: 90,
      duration: 260,
      onComplete: () => burst.destroy()
    });
    this.lighting?.flash(tx, ty, 0xff8a3a, 230, 320, 0.65);
    this.cameras.main.shake(120, 0.006);
    playSfx('enemy-explode');

    if (Math.hypot(this.heroBody.x - tx, this.heroBody.y - ty) < 44) {
      this.hurtHero(2, { x: tx, y: ty });
    }
    // The blast leaves its landing tile and the four around it burning.
    const cell = cellFromLogical(tx, ty);
    const cells = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [ox, oy] of cells) {
      const cx = cell.x + ox;
      const cy = cell.y + oy;
      if (!inBounds(cx, cy)) continue;
      const def = TILE_DEFS[getTile(this.floor, cx, cy)];
      if (!def || !def.walkable || def.exit) continue;
      this.addBurnTile(cx, cy, time + 3600);
    }
  }

  // --- Boss fights ------------------------------------------------------------
  // The three giant bosses share one flow: idle until the hero comes close or
  // strikes, a name intro with a roar, two phases (the second enraged at half
  // health), and a unique death sequence. A living boss seals the exit; when
  // the last guardian falls the exit opens in a burst of emerald light.

  /// True while any boss guardian is still alive anywhere in the level.
  guardianAlive() {
    for (const enemy of this.enemies) {
      if (enemy.alive && enemy.def && enemy.def.boss) return true;
    }
    return false;
  }

  /// Wakes a boss and hands the HUD its health bar and name intro.
  engageBoss(enemy) {
    if (!enemy || !enemy.alive || enemy.dormant) return;
    if (this.activeBoss === enemy) return;
    const now = this.time.now;
    const first = !enemy.awake;
    this.activeBoss = enemy;
    enemy.awake = true;
    if (enemy.state === 'idle') enemy.state = 'active';
    if (first) {
      enemy.introSeq = ++this.bossIntroSeq;
      enemy.actionAt = now + 1100;
      enemy.teleportAt = now + 2600;
      enemy.attackAt = now + 1300;
      enemy.breathAt = now + 2800;
      enemy.shootAt = now + 1000;
      enemy.raiseAt = now + 3200;
      playSfx('boss-roar');
      haptic('impact');
      this.cameras.main.shake(240, 0.008);
      this.bossBurst(enemy.go.x, enemy.go.y, enemy.def.tint || 0xffe08a, 1.6, 420);
    }
  }

  /// Switches a wounded boss into its enraged second phase.
  enterBossPhase2(enemy) {
    if (enemy.phase2) return;
    enemy.phase2 = true;
    const now = this.time.now;
    this.endBreathCone(enemy);
    if (enemy.teleportTween) {
      enemy.teleportTween.stop();
      enemy.teleportTween = null;
      enemy.sprite.setAlpha(1);
      enemy.shadow.setAlpha(enemy.def.flying ? 0.32 : 0.46);
    }
    enemy.state = 'active';
    enemy.actionAt = now + 480;
    enemy.teleportAt = now + 900;
    enemy.attackAt = now + 650;
    enemy.secondRingAt = 0;
    enemy.breathAt = now + 850;
    enemy.shootAt = now + 500;
    enemy.raiseAt = now + 1100;
    if (enemy.type === 'bonecolossus' && !enemy.summonDone) {
      // At half health the Bone Colossus calls two skeletons to its side.
      enemy.summonDone = true;
      enemy.summonAt = now + 560;
    }
    if (enemy.aura) enemy.aura.setVisible(true).setTint(enemy.def.rageTint || 0xff5a5a);
    enemy.flashUntil = now + 220;
    enemy.sprite.setTint(0xffb3b3);
    playSfx('boss-roar');
    haptic('impact');
    this.cameras.main.shake(320, 0.011);
    this.cameras.main.flash(180, 255, 110, 70);
    this.bossBurst(enemy.go.x, enemy.go.y, enemy.def.rageTint || 0xff5a5a, 2, 440);
    this.showWorldText(enemy.go.x, enemy.go.y, 'Enraged!', '#ff9a6a');
  }

  /// A soft additive burst used for roars, teleports and phase changes.
  bossBurst(lx, ly, tint, scale, duration) {
    const pos = actorScreen(lx, ly);
    const glow = this.add
      .image(pos.x, pos.y - 30, 'fx-glow')
      .setDisplaySize(120, 100)
      .setTint(tint)
      .setAlpha(0.75)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(FX_TOP - 0.5);
    this.tweens.add({
      targets: glow,
      alpha: 0,
      scale: 1.6,
      duration,
      ease: 'Cubic.easeOut',
      onComplete: () => glow.destroy()
    });
    const spark = this.add
      .image(pos.x, pos.y - 30, 'fx-spark')
      .setTint(tint)
      .setScale(scale)
      .setDepth(FX_TOP);
    this.tweens.add({
      targets: spark,
      alpha: 0,
      scale: scale * 2,
      angle: 120,
      duration: duration * 0.8,
      ease: 'Cubic.easeOut',
      onComplete: () => spark.destroy()
    });
    this.lighting?.flash(lx, ly, tint, 210, Math.min(duration, 420), 0.6);
  }

  /// Floating world-space message above a logical point.
  showWorldText(lx, ly, text, color = '#ffe08a') {
    const pos = actorScreen(lx, ly);
    const label = this.add
      .text(pos.x, pos.y - 58, text, {
        fontFamily: '"Avenir Next", "Segoe UI", system-ui, sans-serif',
        fontSize: '13px',
        fontStyle: '600',
        color,
        stroke: '#0b0a18',
        strokeThickness: 4
      })
      .setOrigin(0.5)
      .setDepth(FX_TOP + 40);
    this.tweens.add({
      targets: label,
      y: label.y - 26,
      alpha: 0,
      duration: 1500,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy()
    });
  }

  /// A bright floating damage number that pops up and fades above the target.
  spawnDamageNumber(lx, ly, amount, color = '#ffffff', size = 15) {
    if (!getSettings().gameplay.damageNumbers) return;
    const pos = actorScreen(lx, ly);
    const label = this.add
      .text(pos.x + (Math.random() - 0.5) * 12, pos.y - 30, `-${amount}`, {
        fontFamily: '"Avenir Next", "Segoe UI", system-ui, sans-serif',
        fontSize: `${size}px`,
        fontStyle: 'bold',
        color,
        stroke: '#100a1e',
        strokeThickness: 4
      })
      .setOrigin(0.5)
      .setDepth(FX_TOP + 45)
      .setScale(0.6);
    this.tweens.add({
      targets: label,
      scale: 1.15,
      duration: 120,
      ease: 'Back.easeOut'
    });
    this.tweens.add({
      targets: label,
      y: label.y - 34,
      alpha: 0,
      duration: 680,
      delay: 110,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy()
    });
  }

  /// Summons up to `count` minions around a boss on free walkable cells.
  summonBossMinions(boss, type, count) {
    let spawned = 0;
    const cell = cellFromLogical(boss.go.x, boss.go.y);
    for (let r = 2; r <= 4 && spawned < count; r++) {
      const candidates = [];
      for (let oy = -r; oy <= r; oy++) {
        for (let ox = -r; ox <= r; ox++) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue;
          const nx = cell.x + ox;
          const ny = cell.y + oy;
          if (!inBounds(nx, ny)) continue;
          const def = TILE_DEFS[getTile(this.floor, nx, ny)];
          if (!def || !def.walkable || def.hazard || def.exit) continue;
          const occupied = this.enemies.some((other) => {
            if (!other.alive || other.floorIndex !== this.floorIndex) return false;
            const c = cellFromLogical(other.go.x, other.go.y);
            return c.x === nx && c.y === ny;
          });
          if (occupied) continue;
          candidates.push({ x: nx, y: ny });
        }
      }
      for (const c of candidates) {
        if (spawned >= count) break;
        const minion = this.spawnEnemy(type, c.x, c.y, {
          raisedBy: boss,
          floorIndex: this.floorIndex
        });
        if (!minion) continue;
        spawned += 1;
        boss.raisedAlive = (boss.raisedAlive || 0) + 1;
        const center = cellCenter(c.x, c.y);
        const fx = this.add
          .image(center.x, center.y - 16, 'fx-glow')
          .setDisplaySize(84, 68)
          .setTint(type === 'ghost' ? 0x8fd8ff : 0x9dff7a)
          .setAlpha(0.85)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(FX_TOP - 1);
        this.tweens.add({
          targets: fx,
          alpha: 0,
          scale: 1.4,
          duration: 360,
          onComplete: () => fx.destroy()
        });
      }
    }
    return spawned;
  }

  /// The Bone Colossus slams the ground: dust, shake and spreading shockwave
  /// rings that hurt as they pass (two rings once enraged).
  bossStomp(enemy) {
    const lx = enemy.go.x;
    const ly = enemy.go.y;
    const pos = actorScreen(lx, ly);
    const dust = this.add
      .image(pos.x, pos.y, 'fx-glow')
      .setDisplaySize(130, 58)
      .setTint(0xd9c8a8)
      .setAlpha(0.5)
      .setDepth(actorDepth(lx, ly) - 0.02);
    this.tweens.add({
      targets: dust,
      alpha: 0,
      scale: 1.7,
      duration: 380,
      onComplete: () => dust.destroy()
    });
    this.cameras.main.shake(180, 0.01);
    haptic('impact');
    playSfx('enemy-explode');
    if (enemy.phase2) {
      this.spawnShockwave(lx, ly, 150, 520, 0, 0xff8a6a);
      this.spawnShockwave(lx, ly, 200, 690, 300, 0xffd27a);
    } else {
      this.spawnShockwave(lx, ly, 132, 640, 0, 0xffe08a);
    }
  }

  spawnShockwave(lx, ly, maxR, dur, delay, color) {
    const g = this.add.graphics().setDepth(FX_TOP - 2);
    this.shockwaves.push({ x: lx, y: ly, maxR, dur, t: -delay, hit: false, g, color });
  }

  updateBossHazards(time, delta) {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.t += delta;
      if (s.t < 0) continue;
      const k = s.t / s.dur;
      if (k >= 1) {
        s.g.destroy();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const radius = 18 + (s.maxR - 18) * k;
      const pos = actorScreen(s.x, s.y);
      const alpha = Math.max(0, 0.95 * (1 - k * 0.85));
      s.g.clear();
      s.g.lineStyle(4 - 2 * k, s.color, alpha);
      s.g.strokeEllipse(pos.x, pos.y, radius * 2, radius);
      s.g.lineStyle(1.5, 0xffffff, alpha * 0.45);
      s.g.strokeEllipse(pos.x, pos.y, radius * 1.8, radius * 0.9);
      if (!s.hit && this.heroBody) {
        const d = Math.hypot(this.heroBody.x - s.x, this.heroBody.y - s.y);
        if (Math.abs(d - radius) <= 16) {
          s.hit = true;
          this.hurtHero(1, { x: s.x, y: s.y });
        }
      }
    }
  }

  /// The Lich Sovereign fades out before reappearing elsewhere.
  beginBossTeleport(enemy) {
    this.bossBurst(enemy.go.x, enemy.go.y, enemy.def.tint || 0xb98cff, 1.3, 300);
    this.sfx('enemy-awaken');
    if (enemy.teleportTween) enemy.teleportTween.stop();
    enemy.teleportTween = this.tweens.add({
      targets: [enemy.sprite, enemy.shadow],
      alpha: 0.08,
      duration: 180,
      ease: 'Sine.easeIn'
    });
  }

  finishBossTeleport(enemy) {
    if (enemy.teleportTween) {
      enemy.teleportTween.stop();
      enemy.teleportTween = null;
    }
    const spot = this.pickBossTeleportSpot(enemy, 110, 230);
    if (spot) {
      enemy.go.setVelocity(0, 0);
      if (enemy.go.body && typeof enemy.go.body.reset === 'function') {
        enemy.go.body.reset(spot.x, spot.y);
      }
      enemy.go.setPosition(spot.x, spot.y);
      this.bossBurst(spot.x, spot.y, 0xd9b8ff, 1.4, 340);
    }
    enemy.sprite.setAlpha(1);
    enemy.shadow.setAlpha(enemy.def.flying ? 0.32 : 0.46);
    enemy.attackAt = Math.min(enemy.attackAt, this.time.now + 520);
    this.syncEnemyVisual(enemy);
  }

  /// Picks a free walkable cell at a casting distance from the hero.
  pickBossTeleportSpot(enemy, minDist, maxDist) {
    const bossCell = cellFromLogical(enemy.go.x, enemy.go.y);
    for (let tries = 0; tries < 40; tries++) {
      const tx = bossCell.x + Math.floor((Math.random() - 0.5) * 12);
      const ty = bossCell.y + Math.floor((Math.random() - 0.5) * 12);
      if (!inBounds(tx, ty)) continue;
      const def = TILE_DEFS[getTile(this.floor, tx, ty)];
      if (!def || !def.walkable || def.hazard || def.exit) continue;
      const lp = tileLogical(tx, ty);
      const hd = Math.hypot(lp.x - this.heroBody.x, lp.y - this.heroBody.y);
      if (hd < minDist || hd > maxDist) continue;
      const occupied = this.enemies.some((other) => {
        if (!other.alive || other === enemy || other.floorIndex !== this.floorIndex) return false;
        const c = cellFromLogical(other.go.x, other.go.y);
        return c.x === tx && c.y === ty;
      });
      if (occupied) continue;
      return lp;
    }
    return null;
  }

  /// A full ring of bone bolts bursting outward from the Lich Sovereign.
  spawnBoltRing(enemy, count, offset, speedScale = 1) {
    const lx = enemy.go.x;
    const ly = enemy.go.y;
    for (let i = 0; i < count; i++) {
      const a = offset + (i / count) * Math.PI * 2;
      this.spawnProjectileAngle('bone', lx, ly, a, speedScale);
    }
    const pos = actorScreen(lx, ly);
    const flash = this.add
      .image(pos.x, pos.y - 28, 'fx-glow')
      .setDisplaySize(96, 82)
      .setTint(0xb98cff)
      .setAlpha(0.55)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(FX_TOP - 0.5);
    this.tweens.add({
      targets: flash,
      alpha: 0,
      scale: 1.4,
      duration: 260,
      onComplete: () => flash.destroy()
    });
    this.lighting?.flash(lx, ly, 0xb98cff, 190, 300, 0.5);
  }

  /// The Cinder Dragon strafes fireballs: one, or a three-way fan enraged.
  spawnBossFireballs(enemy, count, spread, speedScale = 1) {
    const base = Math.atan2(this.heroBody.y - enemy.go.y, this.heroBody.x - enemy.go.x);
    if (count <= 1) {
      this.spawnProjectileAngle('dragonfire', enemy.go.x, enemy.go.y, base, speedScale);
      return;
    }
    for (let i = 0; i < count; i++) {
      const a = base + (i - (count - 1) / 2) * spread;
      this.spawnProjectileAngle('dragonfire', enemy.go.x, enemy.go.y, a, speedScale);
    }
  }

  /// Starts the dragon's flame cone: a bright wedge rotated toward its target.
  startBreathCone(enemy, dir, phase2) {
    this.endBreathCone(enemy);
    const pos = actorScreen(enemy.go.x, enemy.go.y);
    const sx = dir.x - dir.y;
    const sy = (dir.x + dir.y) * 0.5;
    const angle = Math.atan2(sy, sx);
    const range = phase2 ? 185 : 150;
    const half = phase2 ? 0.62 : 0.5;
    const fx = this.add
      .image(pos.x, pos.y - 34, 'fx-cone')
      .setOrigin(0.03, 0.5)
      .setDisplaySize(range * 1.05, range * 0.86)
      .setRotation(angle)
      .setDepth(FX_TOP - 2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.92);
    enemy.breathFx = fx;
    enemy.breath = { range, half, dir: { x: dir.x, y: dir.y }, nextPuffAt: 0 };
    enemy.breathHit = false;
    this.lighting?.flash(enemy.go.x, enemy.go.y, 0xff9a3a, 190, 280, 0.55);
    this.cameras.main.shake(120, 0.004);
  }

  /// Updates the flame cone each frame: track the dragon, wound the hero once
  /// if they stand inside the wedge, and shed licking flames.
  breatheCone(enemy, time, delta) {
    const b = enemy.breath;
    if (!b || !enemy.breathFx) return;
    const pos = actorScreen(enemy.go.x, enemy.go.y);
    enemy.breathFx.setPosition(pos.x, pos.y - 34);
    enemy.breathFx.setAlpha(0.78 + 0.16 * Math.sin(time * 0.03));
    if (!enemy.breathHit && this.heroBody) {
      const dx = this.heroBody.x - enemy.go.x;
      const dy = this.heroBody.y - enemy.go.y;
      const len = Math.hypot(dx, dy) || 1;
      const inCone =
        len <= b.range &&
        (dx * b.dir.x + dy * b.dir.y) / len >= Math.cos(b.half) &&
        this.hasLineOfSight(enemy.go.x, enemy.go.y, this.heroBody.x, this.heroBody.y);
      if (inCone) {
        enemy.breathHit = true;
        this.hurtHero(1, { x: enemy.go.x, y: enemy.go.y });
      }
    }
    if (time >= b.nextPuffAt) {
      b.nextPuffAt = time + 70;
      const dist = 30 + Math.random() * (b.range - 30);
      const ang = (Math.random() * 2 - 1) * b.half * 0.8;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const ux = b.dir.x * cos - b.dir.y * sin;
      const uy = b.dir.x * sin + b.dir.y * cos;
      const puffLx = enemy.go.x + ux * dist;
      const puffLy = enemy.go.y + uy * dist;
      const ppos = actorScreen(puffLx, puffLy);
      const puff = this.add
        .image(ppos.x, ppos.y - 16, 'fx-spark')
        .setTint(Math.random() < 0.5 ? 0xffd257 : 0xff8a3a)
        .setScale(0.45 + Math.random() * 0.45)
        .setDepth(FX_TOP - 1);
      this.tweens.add({
        targets: puff,
        alpha: 0,
        scale: 1.2,
        duration: 260,
        onComplete: () => puff.destroy()
      });
    }
  }

  endBreathCone(enemy) {
    const fx = enemy.breathFx;
    enemy.breathFx = null;
    enemy.breath = null;
    if (fx) {
      this.tweens.add({
        targets: fx,
        alpha: 0,
        duration: 140,
        onComplete: () => fx.destroy()
      });
    }
  }

  /// Unique death sequence for each giant boss: the Bone Colossus crumbles,
  /// the Lich Sovereign implodes into its own orbs, and the Cinder Dragon
  /// tumbles out of the sky and detonates on the ground.
  playBossDeath(enemy) {
    const lx = enemy.go.x;
    const ly = enemy.go.y;
    const pos = actorScreen(lx, ly);
    const depth = FX_TOP;
    const sprite = enemy.sprite;
    const shadow = enemy.shadow;
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (sprite) sprite.destroy();
      if (shadow) shadow.destroy();
      if (enemy.go) enemy.go.destroy();
    };
    const burst = (x, y, tint, size, dur = 300) => {
      const spark = this.add
        .image(x, y, 'fx-spark')
        .setTint(tint)
        .setScale(size)
        .setDepth(depth + 0.1);
      this.tweens.add({
        targets: spark,
        alpha: 0,
        scale: size * 2.2,
        angle: 120,
        duration: dur,
        ease: 'Cubic.easeOut',
        onComplete: () => spark.destroy()
      });
      const glow = this.add
        .image(x, y, 'fx-glow')
        .setDisplaySize(size * 62, size * 62)
        .setTint(tint)
        .setAlpha(0.7)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(depth);
      this.tweens.add({
        targets: glow,
        alpha: 0,
        scale: 1.6,
        duration: dur + 60,
        ease: 'Cubic.easeOut',
        onComplete: () => glow.destroy()
      });
    };
    const at = (ms, fn) => {
      this.time.delayedCall(ms, () => {
        if (this.leaving) return;
        fn();
      });
    };

    if (enemy.type === 'bonecolossus') {
      // Crumble: bone bursts tear through the giant, then it collapses.
      this.cameras.main.shake(360, 0.011);
      this.lighting?.flash(lx, ly, 0xffe08a, 260, 500, 0.55);
      playSfx('boss-roar');
      sprite.setTint(0xd8d3c2);
      for (let i = 0; i < 7; i++) {
        at(90 * i, () => {
          const rx = pos.x + (Math.random() - 0.5) * 74;
          const ry = pos.y - 26 - Math.random() * 54;
          burst(rx, ry, 0xf3eeda, 0.8 + Math.random() * 0.5, 280);
          playSfx('hit');
          this.cameras.main.shake(60, 0.004);
        });
      }
      at(720, () => {
        burst(pos.x, pos.y - 40, 0xffe08a, 2.2, 420);
        this.cameras.main.shake(240, 0.012);
        playSfx('enemy-defeat');
        if (sprite) {
          this.tweens.add({
            targets: sprite,
            alpha: 0,
            scaleX: 1.25,
            scaleY: 0.2,
            y: sprite.y + 26,
            duration: 340,
            ease: 'Cubic.easeIn',
            onComplete: cleanup
          });
          if (shadow) this.tweens.add({ targets: shadow, alpha: 0, duration: 300 });
        } else {
          cleanup();
        }
      });
      return;
    }

    if (enemy.type === 'lichsovereign') {
      // Implosion: violet orbs close in as the lich collapses to a point, then bursts.
      this.cameras.main.flash(220, 90, 50, 160);
      this.lighting?.flash(lx, ly, 0xb98cff, 280, 640, 0.6);
      playSfx('enemy-awaken');
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const ox = pos.x + Math.cos(a) * 78;
        const oy = pos.y - 34 + Math.sin(a) * 52;
        const orb = this.add
          .image(ox, oy, 'fx-glow')
          .setDisplaySize(46, 46)
          .setTint(0xb98cff)
          .setAlpha(0.85)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(depth + 0.2);
        this.tweens.add({
          targets: orb,
          x: pos.x,
          y: pos.y - 34,
          scale: 0.2,
          alpha: 0.2,
          duration: 620,
          delay: i * 30,
          ease: 'Cubic.easeIn',
          onComplete: () => orb.destroy()
        });
      }
      if (sprite) {
        sprite.setTint(0xd9c4ff);
        this.tweens.add({
          targets: shadow ? [sprite, shadow] : [sprite],
          alpha: 0,
          duration: 640,
          ease: 'Cubic.easeIn'
        });
        this.tweens.add({
          targets: sprite,
          scaleX: 0.15,
          scaleY: 0.15,
          angle: 180,
          duration: 640,
          ease: 'Cubic.easeIn'
        });
      }
      at(660, () => {
        burst(pos.x, pos.y - 34, 0xd9b8ff, 2.4, 480);
        this.cameras.main.flash(240, 170, 110, 255);
        this.cameras.main.shake(260, 0.01);
        playSfx('enemy-defeat');
        cleanup();
      });
      return;
    }

    // Cinder Dragon: tumbles out of the sky trailing fire and detonates.
    sprite.setTint(0xffb36a);
    this.cameras.main.shake(220, 0.008);
    this.lighting?.flash(lx, ly, 0xff8a3a, 260, 640, 0.55);
    for (let i = 0; i < 5; i++) {
      at(110 * (i + 1), () => {
        burst(
          pos.x + (Math.random() - 0.5) * 52,
          pos.y - 70 + i * 16,
          0xff8a3a,
          1 + Math.random() * 0.6,
          280
        );
        playSfx('hit');
      });
    }
    this.tweens.add({
      targets: sprite,
      y: pos.y + 6,
      alpha: 0.35,
      scaleX: 1.15,
      scaleY: 0.55,
      angle: 12,
      duration: 620,
      ease: 'Cubic.easeIn'
    });
    if (shadow) this.tweens.add({ targets: shadow, alpha: 0, duration: 620 });
    at(640, () => {
      burst(pos.x, pos.y - 12, 0xffd257, 2.6, 520);
      this.cameras.main.shake(340, 0.014);
      this.cameras.main.flash(180, 255, 150, 60);
      playSfx('enemy-explode');
      playSfx('enemy-defeat');
      cleanup();
    });
  }

  /// The guardian is defeated: every exit portal flares and the sealed way out
  /// opens.
  openExitForGuardian() {
    playSfx('portal');
    for (let fi = 0; fi < this.level.floors.length; fi++) {
      const floor = this.level.floors[fi];
      for (let gy = 0; gy < GRID; gy++) {
        for (let gx = 0; gx < GRID; gx++) {
          if (getTile(floor, gx, gy) !== TILE.EXIT) continue;
          if (fi !== this.floorIndex) continue;
          const c = cellCenter(gx, gy);
          const glow = this.add
            .image(c.x, c.y - 10, 'fx-glow')
            .setDisplaySize(112, 86)
            .setTint(0x52ffb0)
            .setAlpha(0.9)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setDepth(FX_TOP - 1);
          this.tweens.add({
            targets: glow,
            alpha: 0,
            scale: 1.8,
            duration: 620,
            ease: 'Cubic.easeOut',
            onComplete: () => glow.destroy()
          });
          const spark = this.add
            .image(c.x, c.y - 14, 'fx-spark')
            .setTint(0xb8ffe0)
            .setScale(1.2)
            .setDepth(FX_TOP);
          this.tweens.add({
            targets: spark,
            alpha: 0,
            scale: 2.4,
            angle: 90,
            duration: 520,
            onComplete: () => spark.destroy()
          });
          this.lighting?.flash(gx, gy, 0x52ffb0, 240, 620, 0.6);
        }
      }
    }
    if (this.heroBody) {
      this.showWorldText(this.heroBody.x, this.heroBody.y - 1, 'The exit opens!', '#8dffc0');
    }
  }

  // --- Prop and block sprites ------------------------------------------------

  updatePropVisuals(time) {
    if (!this.propSprites.length) return;
    const frame = Math.floor(time / 180) % 4;
    for (const prop of this.propSprites) {
      if (prop.frame !== frame) {
        prop.frame = frame;
        prop.img.setTexture(prop.keys[frame]);
      }
    }
  }

  // --- Hero animation --------------------------------------------------------

  updateHeroVisual(time, delta) {
    const body = this.heroBody;
    const speed = Math.hypot(body.body.velocity.x, body.body.velocity.y);
    let frame = 0;
    if (speed > 6) {
      this.walkClock += delta;
      frame = Math.floor(this.walkClock / 105) % 4;
    } else {
      this.walkClock = 0;
      frame = 0;
    }

    // Walking away from the camera shows the hero's back; walking toward it
    // (or sideways) shows the front view, mirrored to face left or right.
    const facingAway = !!this.heroBackKeys && this.facing.y < -0.25;
    if (facingAway !== this.useBack) {
      this.useBack = facingAway;
      this.heroFrame = -1;
    }
    const keys = facingAway ? this.heroBackKeys : this.heroKeys;
    if (frame !== this.heroFrame) {
      this.heroFrame = frame;
      this.heroSprite.setTexture(keys[frame]);
    }

    if (this.facing.x > 0.2) this.flipX = false;
    else if (this.facing.x < -0.2) this.flipX = true;
    this.heroSprite.setFlipX(this.flipX);

    if (time < this.invulnUntil) {
      this.heroSprite.setAlpha(Math.floor(time / 75) % 2 === 0 ? 0.5 : 1);
    } else {
      this.heroSprite.setAlpha(1);
      if (this.heroTinted) {
        this.heroTinted = false;
        this.heroSprite.clearTint();
      }
    }
    this.syncHeroVisual();
  }

  // --- Main loop -------------------------------------------------------------

  update(time, delta) {
    tickMusic();
    // Snapshot the keys pressed since the last frame, then start a fresh set.
    const just = this.justKeys;
    this.justKeys = new Set();
    if (!this.heroBody || !this.heroBody.body) return;
    this.tileView.refresh(this.cameras.main);

    if (this.ended || this.leaving) {
      this.syncHeroVisual();
      this.lighting?.update(time, delta);
      return;
    }

    // A lift ride locks the controls for the short fade between floors.
    if (this.riding) {
      this.syncHeroVisual();
      this.lighting?.update(time, delta);
      return;
    }

    this.elapsed += delta;

    // Movement: keyboard first, then gamepad, otherwise the drag gesture.
    const key = this.keyboardVector();
    const pad = this.readGamepad();
    const padMove = pad ? pad.move : null;
    const drag = key || padMove ? null : this.gestureVector();
    const move = key || padMove || drag;

    const heroCell = cellFromLogical(this.heroBody.x, this.heroBody.y);
    const inOoze = this.oozeTiles.some((o) => o.x === heroCell.x && o.y === heroCell.y);
    const rooted = time < this.rootUntil;
    const step = Math.min(delta, 50);

    if (time < this.knockbackUntil) {
      // Knockback owns the velocity for a moment; keep the smoothed velocity in
      // step so control resumes softly when it ends.
      this.heroVel.x = this.heroBody.body.velocity.x;
      this.heroVel.y = this.heroBody.body.velocity.y;
    } else if (time < this.dashUntil) {
      // The assassin's shadow dash: a fast straight burst that cuts through foes.
      this.heroVel.x = this.dashDir.x * DASH_SPEED;
      this.heroVel.y = this.dashDir.y * DASH_SPEED;
      this.heroBody.setVelocity(this.heroVel.x, this.heroVel.y);
      for (const enemy of this.enemies) {
        if (!enemy.alive || enemy.dormant || this.dashDamaged.has(enemy)) continue;
        const dashReach = 32 + (enemy.def.boss ? 22 : 0);
        if (Math.hypot(enemy.go.x - this.heroBody.x, enemy.go.y - this.heroBody.y) < dashReach) {
          this.dashDamaged.add(enemy);
          this.damageEnemy(enemy, 2);
          playSfx('assassin-strike');
        }
      }
      if (time >= this.nextTrailAt) {
        this.nextTrailAt = time + 30;
        this.spawnDashTrail();
      }
    } else if (rooted) {
      this.heroVel.x = 0;
      this.heroVel.y = 0;
      this.heroBody.setVelocity(0, 0);
    } else if (move) {
      this.facing.x = move.x;
      this.facing.y = move.y;
      // Screen-right is logical (+x,-y); screen-down is logical (+x,+y).
      let lx = move.x + move.y;
      let ly = move.y - move.x;
      const len = Math.hypot(lx, ly) || 1;
      lx /= len;
      ly /= len;
      this.lastLogicalDir.x = lx;
      this.lastLogicalDir.y = ly;
      const speed = this.heroDef.speed * (inOoze ? OOZE_SLOW : 1);
      // Ease toward the target velocity so starts, turns and stops glide
      // instead of snapping, while staying responsive on a finger or key.
      const k = 1 - Math.exp(-step / 55);
      this.heroVel.x += (lx * speed - this.heroVel.x) * k;
      this.heroVel.y += (ly * speed - this.heroVel.y) * k;
      this.heroBody.setVelocity(this.heroVel.x, this.heroVel.y);
    } else {
      const k = 1 - Math.exp(-step / 42);
      this.heroVel.x -= this.heroVel.x * k;
      this.heroVel.y -= this.heroVel.y * k;
      if (Math.hypot(this.heroVel.x, this.heroVel.y) < 4) {
        this.heroVel.x = 0;
        this.heroVel.y = 0;
      }
      this.heroBody.setVelocity(this.heroVel.x, this.heroVel.y);
    }

    const bindings = (this.controls || getSettings().controls).bindings;
    const consume = (code) => {
      if (code && just.has(code)) {
        just.delete(code);
        return true;
      }
      return false;
    };
    if (consume(bindings.attack)) this.tryAttack();
    if (consume(bindings.power) || consume('ShiftLeft') || consume('ShiftRight')) {
      this.usePower();
    }
    if (consume(bindings.interact)) this.useLift();

    if (pad) {
      if (pad.attack) this.tryAttack();
      if (pad.power) this.usePower();
      if (pad.interact) this.useLift();
      if (pad.exit) {
        if (isFinishedGame()) this.openPause();
        else this.leaveRun();
        return;
      }
    }

    this.updatePropVisuals(time);
    this.updateEnemies(time, delta);
    this.updateBossHazards(time, delta);
    this.updateProjectiles(time, delta);
    this.updateHeroShots(time, delta);
    this.updateTileHazards(time);
    this.updatePickups(time);
    this.checkTileUnderHero();
    if (this.ended) return;

    this.rootOverlay.setVisible(rooted);
    this.updateHeroVisual(time, delta);
    this.tileView.refresh(this.cameras.main);
    // Lighting, flicker, embers and dust keep animating every frame.
    this.lighting?.update(time, delta);
  }

  // --- Leaving the run -------------------------------------------------------

  /// Esc or gamepad Start leaves the run: back to the level editor in the
  /// builder app, or to the title screen in a finished game.
  leaveRun() {
    if (this.leaving) return;
    this.leaving = true;
    this.ended = true;
    if (this.heroBody && this.heroBody.body) this.heroBody.setVelocity(0, 0);
    for (const enemy of this.enemies) {
      if (enemy.go && enemy.go.body) enemy.go.setVelocity(0, 0);
    }
    if (this.scene.isActive('Hud')) this.scene.stop('Hud');
    this.scene.start(isFinishedGame() ? 'Title' : 'Builder');
  }

  endGame(won) {
    if (this.ended) return;
    this.ended = true;
    this.heroBody.setVelocity(0, 0);
    for (const enemy of this.enemies) {
      if (enemy.alive && enemy.go.body) enemy.go.setVelocity(0, 0);
    }

    if (won) {
      this.cameras.main.flash(200, 70, 235, 165);
      this.lighting?.flash(this.heroBody.x, this.heroBody.y, 0x52ffb0, 280, 500, 0.6);
      playSfx('portal');
    } else {
      this.lighting?.flash(this.heroBody.x, this.heroBody.y, 0xff4a5a, 240, 420, 0.55);
    }

    let defeated = 0;
    for (const enemy of this.enemies) {
      if (!enemy.alive) defeated += 1;
    }
    const result = {
      won,
      health: this.health,
      maxHealth: this.maxHealth,
      timeMs: this.elapsed,
      enemiesDefeated: defeated,
      enemyTotal: this.enemies.length
    };

    this.cameras.main.fadeOut(240, 0, 0, 0);
    this.time.delayedCall(265, () => {
      if (this.leaving) return;
      this.leaving = true;
      if (this.scene.isActive('Hud')) this.scene.stop('Hud');
      this.scene.start('Result', result);
    });
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    this.zoom = playZoom(gameSize.width, gameSize.height);
    this.cameras.main.setZoom(this.zoom);
    this.tileView.refresh(this.cameras.main, true);
  }
}
