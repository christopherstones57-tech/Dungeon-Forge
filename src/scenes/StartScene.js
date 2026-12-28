// Start screen of a finished game (exported Windows app or staged release):
// the game's name above the chosen hero's torchlit dungeon diorama, with
// PRESS START TO PLAY. There are no editor controls here — any key, tap, click
// or gamepad button begins the dungeon.

import { UI } from '../sprites/palette.js';
import { addBackdrop, addGlow, displayStyle, bodyStyle, isTouchDevice } from '../core/ui.js';
import { loadSelectedHero, resolveHeroKeys } from '../sprites/heroes.js';
import { loadLibrary, ensureLibraryTextures } from '../sprites/library.js';
import { haptic } from '../haptics.js';
import { loadMusicLibrary, playTheme, tickMusic } from '../core/music.js';
import { finishedGameName } from '../core/finished.js';

const DIORAMA_CENTER_Y = -20;

export class StartScene extends Phaser.Scene {
  constructor() {
    super('Start');
  }

  create() {
    this.leaving = false;
    this.touch = isTouchDevice();
    this.animTime = 0;
    this.heroFrame = -1;
    this.slimeFrame = -1;
    this.padPrev = null;

    this.library = loadLibrary();
    ensureLibraryTextures(this, this.library);
    this.heroId = loadSelectedHero();
    this.heroKeys = resolveHeroKeys(this.library, this.heroId, null);
    this.gameTitle = finishedGameName();
    playTheme(loadMusicLibrary().menuThemeId);

    this.cameras.main.setBackgroundColor(UI.bg);

    this.bg = addBackdrop(this);
    this.vignette = this.add.image(0, 0, 'fx-vignette').setDepth(10).setAlpha(0.7);
    this.glowA = addGlow(this, 0, 0, 0x5b3fd6, 480, 0.3).setDepth(-900);
    this.glowB = addGlow(this, 0, 0, 0x1fb58a, 380, 0.2).setDepth(-900);
    this.glowA.setAlpha(0.24);
    this.tweens.add({
      targets: this.glowA,
      alpha: 0.4,
      duration: 2600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
    this.glowB.setAlpha(0.13);
    this.tweens.add({
      targets: this.glowB,
      alpha: 0.28,
      duration: 3200,
      delay: 350,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });

    this.buildDiorama();

    this.titleGlow = addGlow(this, 0, 0, 0xf4b942, 480, 0.15).setDepth(15);
    this.title = this.add
      .text(0, 0, this.gameTitle.toUpperCase(), {
        ...displayStyle(64, '#ffe08a'),
        stroke: '#24132f',
        strokeThickness: 7,
        align: 'center',
        lineSpacing: -6,
        shadow: { offsetX: 0, offsetY: 6, color: '#000000', blur: 12, fill: true }
      })
      .setOrigin(0.5)
      .setDepth(20);

    this.promptGlow = addGlow(this, 0, 0, 0xf4b942, 320, 0.22).setDepth(19).setAlpha(0.55);
    this.prompt = this.add
      .text(0, 0, 'PRESS START TO PLAY', {
        ...bodyStyle(22, '#fff4cc', {
          fontStyle: '800',
          letterSpacing: 2.2,
          stroke: '#24132f',
          strokeThickness: 4,
          shadow: { offsetX: 0, offsetY: 3, color: '#000000', blur: 8, fill: true }
        }),
        align: 'center'
      })
      .setOrigin(0.5)
      .setDepth(22);
    this.tweens.add({
      targets: this.prompt,
      alpha: 0.32,
      duration: 920,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });

    this.hint = this.add
      .text(0, 0, '', bodyStyle(11, '#a7a1c0', { align: 'center' }))
      .setOrigin(0.5)
      .setDepth(20);

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.keyboard.on('keydown', this.onKeyDown, this);
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard.off('keydown', this.onKeyDown, this);
    });

    this.layout(this.scale.gameSize);
    this.cameras.main.fadeIn(320, 0, 0, 0);
  }

  // --- Diorama ---------------------------------------------------------------

  buildDiorama() {
    this.diorama = this.add.container(0, 0).setDepth(-100);

    // 3×3 stone floor, laid back-to-front.
    for (let sum = 0; sum <= 4; sum++) {
      for (let dx = 0; dx < 3; dx++) {
        for (let dy = 0; dy < 3; dy++) {
          if (dx + dy !== sum) continue;
          const x = (dx - dy) * 32;
          const y = (dx + dy - 2) * 16;
          const floor = this.add.image(x, y, `tile-stone-${(dx * 2 + dy) % 3}`).setOrigin(0.5, 0.5);
          this.diorama.add(floor);
        }
      }
    }

    const portalGlow = this.add
      .image(0, -2, 'fx-glow')
      .setDisplaySize(170, 120)
      .setTint(0x35e08f)
      .setAlpha(0.35)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.diorama.add(portalGlow);

    const addTile = (dx, dy, key, anchorY) => {
      const x = (dx - dy) * 32;
      const y = (dx + dy - 2) * 16;
      const img = this.add.image(x, y, key);
      img.setOrigin(0.5, anchorY / img.height);
      this.diorama.add(img);
      return img;
    };

    addTile(0, 0, 'tile-wall', 58);
    addTile(0, 1, 'tile-brazier', 62);
    addTile(1, 0, 'tile-brazier', 62);
    this.portalTile = addTile(1, 1, 'tile-exit-0', 34);

    const slimeShadow = this.add
      .image(32, 16 + 7, 'fx-shadow')
      .setDisplaySize(76, 30)
      .setAlpha(0.5);
    this.diorama.add(slimeShadow);
    this.slime = this.add
      .sprite(32, 16 + 7, 'slime-0')
      .setOrigin(0.5, 0.95)
      .setScale(2.2);
    this.diorama.add(this.slime);

    const heroShadow = this.add
      .image(0, 32 + 8, 'fx-shadow')
      .setDisplaySize(96, 38)
      .setAlpha(0.55);
    this.diorama.add(heroShadow);
    const heroGlow = this.add
      .image(0, 12, 'fx-glow')
      .setDisplaySize(126, 126)
      .setTint(0xffc861)
      .setAlpha(0.18)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.diorama.add(heroGlow);
    this.heroSprite = this.add
      .sprite(0, 32 + 8, this.heroKeys[0])
      .setOrigin(0.5, 1)
      .setScale(2.5);
    this.diorama.add(this.heroSprite);
  }

  // --- Starting --------------------------------------------------------------

  onPointerDown() {
    this.beginGame();
  }

  onKeyDown(event) {
    if (this.leaving || event.repeat) return;
    if (event.code === 'Escape') return;
    if (event.preventDefault) event.preventDefault();
    this.beginGame();
  }

  beginGame() {
    if (this.leaving) return;
    this.leaving = true;
    haptic('impact');
    this.cameras.main.fadeOut(180, 0, 0, 0);
    this.time.delayedCall(190, () => {
      this.scene.start('Play');
    });
  }

  // --- Layout & lifecycle -----------------------------------------------------

  titleLines(name, w, landscape) {
    if (landscape || w >= 620) return [name];
    const words = name.split(/\s+/).filter(Boolean);
    if (words.length < 2) return [name];
    const mid = Math.ceil(words.length / 2);
    return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    this.layout(gameSize);
  }

  layout(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;
    const landscape = w >= h * 1.15;

    this.bg.setPosition(0, 0).setDisplaySize(w, h);
    this.vignette.setPosition(w / 2, h / 2).setDisplaySize(w * 1.08, h * 1.08);

    const name = this.gameTitle.toUpperCase();
    const lines = this.titleLines(name, w, landscape);
    const maxLen = Math.max(...lines.map((line) => line.length));
    this.title.setText(lines);

    let titleY;
    let promptY;
    let hintY;
    if (landscape) {
      const compact = h < 480;
      const titleSize = Phaser.Math.Clamp(
        Math.min(h * 0.11, (w - 72) / (maxLen * 0.64)),
        20,
        76
      );
      this.title.setFontSize(titleSize).setLineSpacing(-Math.round(titleSize * 0.08));
      titleY = Math.max(compact ? 34 : 46, h * 0.16);
      promptY = h - (compact ? 54 : Math.max(66, h * 0.12));
      hintY = h - (compact ? 16 : Math.max(20, h * 0.04));
    } else {
      const compact = h < 600;
      const titleSize = Phaser.Math.Clamp(
        Math.min(w * 0.155, (w - 32) / (maxLen * 0.68), h * (compact ? 0.1 : 0.12)),
        20,
        64
      );
      this.title.setFontSize(titleSize).setLineSpacing(-Math.round(titleSize * 0.08));
      titleY = Math.max(compact ? 52 : 58, h * (compact ? 0.15 : 0.14));
      promptY = h - (compact ? 66 : Math.max(84, h * 0.13));
      hintY = h - (compact ? 18 : Math.max(22, h * 0.035));
    }

    const promptSize = Phaser.Math.Clamp(w * 0.043, 15, 24);
    this.prompt.setFontSize(promptSize);
    this.hint.setFontSize(w < 560 ? 10.5 : 11);
    this.hint.setText(
      this.touch
        ? 'Drag to move  ·  Tap to attack'
        : w < 560
          ? 'WASD Move  ·  Space Attack  ·  E Power  ·  F Lift'
          : 'WASD / Arrows  Move  ·  Space  Attack  ·  E  Power  ·  F  Lift'
    );

    this.title.setPosition(w / 2, titleY);
    this.titleGlow
      .setPosition(w / 2, titleY)
      .setDisplaySize(Math.min(w * 0.82, this.title.width * 1.35 + 120), this.title.height * 1.5 + 40)
      .setAlpha(0.16);
    this.prompt.setPosition(w / 2, promptY);
    this.promptGlow
      .setPosition(w / 2, promptY)
      .setDisplaySize(Math.min(w * 0.86, Math.max(230, this.prompt.width * 1.8)), 88)
      .setAlpha(0.26);
    this.hint.setPosition(w / 2, hintY);

    const artTop = titleY + this.title.height / 2 + (landscape ? 10 : 8);
    const artBottom = promptY - this.prompt.height / 2 - (landscape ? 14 : 16);
    const artSpace = Math.max(70, artBottom - artTop);
    const artCy = (artTop + artBottom) / 2;
    const artScale = Phaser.Math.Clamp(
      Math.min((w * (landscape ? 0.56 : 0.8)) / 210, artSpace / 140),
      0.65,
      landscape ? 2.25 : 1.85
    );
    this.placeDiorama(w / 2, artCy, artScale);
  }

  placeDiorama(cx, cy, scale) {
    const cyContainer = cy - DIORAMA_CENTER_Y * scale;
    this.diorama.setScale(scale).setPosition(cx, cyContainer);
    this.glowA.setPosition(cx, cy).setDisplaySize(560 * scale * 0.55, 420 * scale * 0.55);
    this.glowB
      .setPosition(cx + 14 * scale, cy + 18 * scale)
      .setDisplaySize(380 * scale * 0.55, 300 * scale * 0.55);
  }

  pollGamepad() {
    if (this.leaving || typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return;
    }
    let pad = null;
    for (const candidate of navigator.getGamepads()) {
      if (candidate && candidate.connected) {
        pad = candidate;
        break;
      }
    }
    if (!pad) {
      this.padPrev = null;
      return;
    }
    const down = (i) => {
      const button = pad.buttons?.[i];
      return !!(button && (button.pressed || button.value > 0.5));
    };
    const now = [down(0) || down(9)];
    if (!this.padPrev) {
      this.padPrev = now;
      return;
    }
    const pressed = now[0] && !this.padPrev[0];
    this.padPrev = now;
    if (pressed) this.beginGame();
  }

  update(time, delta) {
    tickMusic();
    this.pollGamepad();
    this.animTime += delta;
    const hf = Math.floor(this.animTime / 125) % 4;
    if (hf !== this.heroFrame) {
      this.heroFrame = hf;
      this.heroSprite.setTexture(this.heroKeys[hf]);
    }
    const sf = Math.floor(this.animTime / 150) % 4;
    if (sf !== this.slimeFrame) {
      this.slimeFrame = sf;
      this.slime.setTexture(`slime-${sf}`);
    }
    const pf = Math.floor(this.animTime / 190) % 4;
    if (this.portalTile.texture.key !== `tile-exit-${pf}`) {
      const x = this.portalTile.x;
      const y = this.portalTile.y;
      this.portalTile.setTexture(`tile-exit-${pf}`);
      this.portalTile.setOrigin(0.5, 34 / this.portalTile.height);
      this.portalTile.setPosition(x, y);
    }
  }
}
