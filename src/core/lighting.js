// Torchlit dynamic lighting and ambient particle layer for Play mode.
//
// A screen-space darkness wash (multiply) dims the whole dungeon, then additive
// light pools are laid over it: flickering torches, molten lava, emerald portals,
// a soft radial lantern around the hero, and transient flashes for powers and
// hits. Embers rise from visible fires while dust motes drift across the view.
// Everything here is pooled and viewport-culled so phones stay smooth.

import { actorScreen, cellCenter } from './iso.js';
import { TILE_DEFS } from './tiles.js';

const DEPTH_DARK = 10000;
const DEPTH_LIGHT = 10010;
const DEPTH_PARTICLE = 10030;
const DEPTH_FLASH = 10045;
const DEPTH_VIGNETTE = 10060;
// Effects the scenes want drawn above the darkness wash (damage numbers,
// projectiles, slashes, explosions) use this depth.
export const FX_TOP = 10100;

const MAX_TILE_LIGHTS = 64;
const MAX_EMBERS = 34;
const MAX_DUST = 20;
const DARKNESS_TINT = 0x646ea2;

export class LightingLayer {
  constructor(scene) {
    this.scene = scene;
    this.alive = true;
    this.tileLights = new Map();
    this.lastBounds = null;
    this.nextSync = 0;
    this.embers = [];
    this.dust = [];
    this.nextEmberAt = 0;
    this.nextDustAt = 0;

    // Multiply wash that turns the dungeon into a dark torchlit hall.
    this.darkness = scene.add
      .image(0, 0, 'fx-white')
      .setOrigin(0, 0)
      .setTint(DARKNESS_TINT)
      .setBlendMode(Phaser.BlendModes.MULTIPLY)
      .setDepth(DEPTH_DARK);

    // Soft framing vignette over everything else.
    this.vignette = scene.add
      .image(0, 0, 'fx-vignette')
      .setDepth(DEPTH_VIGNETTE)
      .setAlpha(0.8);

    // The hero's lantern: a wide warm pool plus a brighter core.
    this.heroLight = scene.add
      .image(0, 0, 'fx-glow')
      .setDisplaySize(310, 240)
      .setTint(0xffe2ac)
      .setAlpha(0.3)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(DEPTH_LIGHT + 4);
    this.heroCore = scene.add
      .image(0, 0, 'fx-glow')
      .setDisplaySize(132, 108)
      .setTint(0xfff2d2)
      .setAlpha(0.18)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(DEPTH_LIGHT + 5);

    this.buildPools();
    this.syncTiles();
  }

  // --- Pooled ambient particles ---------------------------------------------

  buildPools() {
    for (let i = 0; i < MAX_EMBERS; i++) {
      const img = this.scene.add
        .image(0, 0, 'fx-ember')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(DEPTH_PARTICLE + 2)
        .setVisible(false);
      this.embers.push({ img, active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, sway: 0, size: 1 });
    }
    for (let i = 0; i < MAX_DUST; i++) {
      const img = this.scene.add
        .image(0, 0, 'fx-dust')
        .setTint(0xc8d2ff)
        .setDepth(DEPTH_PARTICLE + 1)
        .setVisible(false);
      this.dust.push({ img, active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1 });
    }
  }

  // --- Tile light sources ----------------------------------------------------

  /// Drops every cached tile light, e.g. after changing floor.
  resetTiles() {
    for (const light of this.tileLights.values()) {
      light.img.destroy();
    }
    this.tileLights.clear();
    this.lastBounds = null;
  }

  /// Mirrors the visible tile entries into additive light pools, creating and
  /// destroying them as tiles scroll in and out of view.
  syncTiles() {
    const tv = this.scene.tileView;
    if (!tv || !tv.entries) return;
    const seen = new Set();
    for (const [key, entry] of tv.entries) {
      const def = TILE_DEFS[entry.tileId];
      const spec = def && def.light;
      if (!spec) continue;
      const existing = this.tileLights.get(key);
      if (existing && existing.tileId !== entry.tileId) {
        existing.img.destroy();
        this.tileLights.delete(key);
      }
      if (!this.tileLights.has(key)) {
        if (this.tileLights.size >= MAX_TILE_LIGHTS) continue;
        const c = cellCenter(entry.gx, entry.gy);
        const img = this.scene.add
          .image(c.x, c.y + (spec.offsetY || 0), 'fx-glow')
          .setDisplaySize(spec.width || 180, spec.height || 140)
          .setTint(spec.color || 0xffb060)
          .setAlpha(spec.alpha ?? 0.4)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(DEPTH_LIGHT);
        this.tileLights.set(key, {
          img,
          tileId: entry.tileId,
          kind: spec.kind || 'glow',
          gx: entry.gx,
          gy: entry.gy,
          baseAlpha: spec.alpha ?? 0.4,
          baseWidth: spec.width || 180,
          baseHeight: spec.height || 140,
          phase: Math.random() * Math.PI * 2
        });
      }
      seen.add(key);
    }
    for (const [key, light] of [...this.tileLights]) {
      if (!seen.has(key)) {
        light.img.destroy();
        this.tileLights.delete(key);
      }
    }
  }

  // --- Transient flashes and overlays ----------------------------------------

  /// A soft additive burst at a logical point, drawn above the darkness so
  /// powers, explosions and portals punch through the gloom.
  flash(lx, ly, color = 0xffd27a, width = 200, duration = 260, alpha = 0.6) {
    if (!this.alive) return;
    const pos = actorScreen(lx, ly);
    const img = this.scene.add
      .image(pos.x, pos.y - 12, 'fx-glow')
      .setDisplaySize(width, width * 0.76)
      .setTint(color)
      .setAlpha(alpha)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(DEPTH_FLASH);
    this.scene.tweens.add({
      targets: img,
      alpha: 0,
      scaleX: img.scaleX * 1.35,
      scaleY: img.scaleY * 1.35,
      duration,
      ease: 'Cubic.easeOut',
      onComplete: () => img.destroy()
    });
  }

  /// A brief crimson wash across the screen when the hero takes a hit.
  hurtFlash() {
    if (!this.alive) return;
    const cam = this.scene.cameras.main;
    if (!cam) return;
    const viewW = cam.width / (cam.zoom || 1);
    const viewH = cam.height / (cam.zoom || 1);
    const left = cam.scrollX + cam.width * (cam.originX ?? 0.5) - viewW / 2;
    const top = cam.scrollY + cam.height * (cam.originY ?? 0.5) - viewH / 2;
    const flash = this.scene.add
      .image(left + viewW / 2, top + viewH / 2, 'fx-white')
      .setDisplaySize(viewW * 1.06, viewH * 1.06)
      .setTint(0xff3048)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.18)
      .setDepth(DEPTH_VIGNETTE + 1);
    this.scene.tweens.add({
      targets: flash,
      alpha: 0,
      duration: 260,
      ease: 'Cubic.easeOut',
      onComplete: () => flash.destroy()
    });
  }

  // --- Per-frame update -------------------------------------------------------

  update(time, delta) {
    if (!this.alive) return;
    const scene = this.scene;
    const cam = scene.cameras.main;
    if (!cam) return;

    // Keep the darkness wash and vignette pinned to the visible world rect,
    // with generous padding so camera follow never exposes a bright edge.
    const zoom = cam.zoom || 1;
    const viewW = cam.width / zoom;
    const viewH = cam.height / zoom;
    const left = cam.scrollX + cam.width * (cam.originX ?? 0.5) - viewW / 2;
    const top = cam.scrollY + cam.height * (cam.originY ?? 0.5) - viewH / 2;
    const pad = 72;
    this.darkness
      .setPosition(left - pad, top - pad)
      .setDisplaySize(viewW + pad * 2, viewH + pad * 2);
    this.vignette
      .setPosition(left + viewW / 2, top + viewH / 2)
      .setDisplaySize(viewW * 1.06, viewH * 1.06);

    // Sync lights whenever the visible tile window changes.
    const tv = scene.tileView;
    if (tv) {
      if (tv.bounds !== this.lastBounds) {
        this.lastBounds = tv.bounds;
        this.syncTiles();
      } else if (time >= this.nextSync) {
        this.nextSync = time + 180;
        this.syncTiles();
      }
    }

    // Torches gutter, lava breathes, portals pulse.
    for (const light of this.tileLights.values()) {
      const img = light.img;
      if (light.kind === 'torch') {
        const s =
          Math.sin(time * 0.011 + light.phase) * 0.6 +
          Math.sin(time * 0.031 + light.phase * 1.7) * 0.4;
        img.setAlpha(light.baseAlpha * (0.84 + s * 0.16));
        img.setDisplaySize(
          light.baseWidth * (1 + s * 0.025),
          light.baseHeight * (1 + s * 0.025)
        );
      } else if (light.kind === 'lava') {
        const s = 0.5 + 0.5 * Math.sin(time * 0.006 + light.phase);
        img.setAlpha(light.baseAlpha * (0.76 + s * 0.24));
      } else if (light.kind === 'portal') {
        const s = 0.5 + 0.5 * Math.sin(time * 0.004 + light.phase);
        img.setAlpha(light.baseAlpha * (0.76 + s * 0.24));
      }
    }

    // Soft radial lantern around the hero. The hero sprite already carries any
    // lift-ride offset, so the light simply follows it.
    const hero = scene.heroSprite;
    if (hero && hero.active) {
      const breathe = 1 + Math.sin(time * 0.0035) * 0.04;
      this.heroLight
        .setPosition(hero.x, hero.y - 24)
        .setDisplaySize(310 * breathe, 240 * breathe)
        .setAlpha(0.3 + Math.sin(time * 0.004) * 0.02);
      this.heroCore.setPosition(hero.x, hero.y - 26).setAlpha(0.18);
    }

    this.updateParticles(time, delta, left, top, viewW, viewH);
  }

  updateParticles(time, delta, viewLeft, viewTop, viewWidth, viewHeight) {
    const dt = Math.min(delta, 60) / 1000;

    // Embers drift up from torches and lava in view.
    if (time >= this.nextEmberAt) {
      this.nextEmberAt = time + 130;
      const fires = [];
      for (const light of this.tileLights.values()) {
        if (light.kind === 'torch' || light.kind === 'lava') fires.push(light);
      }
      if (fires.length) {
        const ember = this.embers.find((e) => !e.active);
        if (ember) {
          const light = fires[Math.floor(Math.random() * fires.length)];
          const img = light.img;
          ember.active = true;
          ember.x = img.x + (Math.random() - 0.5) * (light.baseWidth * 0.34);
          ember.y = img.y + (Math.random() - 0.2) * 10;
          ember.vx = (Math.random() - 0.5) * 18;
          ember.vy = -14 - Math.random() * 26;
          ember.life = 0;
          ember.maxLife = 1100 + Math.random() * 1400;
          ember.sway = Math.random() * Math.PI * 2;
          ember.size = 0.55 + Math.random() * 0.75;
          ember.img
            .setVisible(true)
            .setTint(Math.random() < 0.5 ? 0xffb04a : 0xff7a30)
            .setPosition(ember.x, ember.y)
            .setScale(ember.size);
        }
      }
    }

    // Dust motes drift lazily inside the camera view.
    if (time >= this.nextDustAt) {
      this.nextDustAt = time + 280;
      const mote = this.dust.find((d) => !d.active);
      if (mote) {
        mote.active = true;
        mote.x = viewLeft + Math.random() * viewWidth;
        mote.y = viewTop + Math.random() * viewHeight;
        mote.vx = (Math.random() - 0.5) * 12;
        mote.vy = (Math.random() - 0.35) * 10;
        mote.life = 0;
        mote.maxLife = 4200 + Math.random() * 3600;
        mote.size = 0.7 + Math.random() * 1.1;
        mote.img
          .setVisible(true)
          .setPosition(mote.x, mote.y)
          .setScale(mote.size)
          .setAlpha(0);
      }
    }

    for (const e of this.embers) {
      if (!e.active) continue;
      e.life += delta;
      if (e.life >= e.maxLife) {
        e.active = false;
        e.img.setVisible(false);
        continue;
      }
      e.sway += dt * 4.2;
      e.x += (e.vx + Math.sin(e.sway) * 20) * dt;
      e.y += e.vy * dt;
      const k = e.life / e.maxLife;
      const alpha = k < 0.15 ? k / 0.15 : (1 - k) * 0.95;
      e.img
        .setPosition(e.x, e.y)
        .setAlpha(Math.max(0, Math.min(1, alpha)))
        .setScale(e.size * (1 - k * 0.4));
    }

    for (const d of this.dust) {
      if (!d.active) continue;
      d.life += delta;
      if (d.life >= d.maxLife) {
        d.active = false;
        d.img.setVisible(false);
        continue;
      }
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      const k = d.life / d.maxLife;
      const fade = Math.sin(k * Math.PI);
      d.img.setPosition(d.x, d.y).setAlpha(0.26 * fade);
    }
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    this.resetTiles();
    for (const e of this.embers) e.img.destroy();
    for (const d of this.dust) d.img.destroy();
    this.embers = [];
    this.dust = [];
    this.darkness.destroy();
    this.vignette.destroy();
    this.heroLight.destroy();
    this.heroCore.destroy();
  }
}
