// Title screen: the forge gate. A small animated diorama shows the chosen
// hero, a slime and the portal block; the four heroes can be picked and their
// sprites edited here, and clear doors lead into Play, Builder and the Studio.

import { UI } from '../sprites/palette.js';
import {
  addBackdrop,
  addGlow,
  makeButton,
  displayStyle,
  bodyStyle,
  isTouchDevice
} from '../core/ui.js';
import { HERO_DEFS, HERO_BY_ID, loadSelectedHero, saveSelectedHero, resolveHeroKeys } from '../sprites/heroes.js';
import { loadLibrary, ensureLibraryTextures } from '../sprites/library.js';
import { haptic } from '../haptics.js';
import { loadMusicLibrary, playTheme, tickMusic } from '../core/music.js';
import { getHeroHp, loadLevel } from '../core/level.js';
import { GAME_VERSION } from '../core/finished.js';
import { mountFileMenu } from '../core/filemenu.js';

const DIORAMA_CENTER_Y = -20;
const CARD_W = 60;
const CARD_H = 58;
const EDIT_W = 40;
const CARD_GAP = 5;

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create() {
    this.leaving = false;
    this.touch = isTouchDevice();
    this.animTime = 0;
    this.heroFrame = -1;
    this.slimeFrame = -1;
    this.library = loadLibrary();
    ensureLibraryTextures(this, this.library);
    this.heroId = loadSelectedHero();
    this.heroKeys = resolveHeroKeys(this.library, this.heroId, null);
    playTheme(loadMusicLibrary().menuThemeId);

    this.cameras.main.setBackgroundColor(UI.bg);

    this.bg = addBackdrop(this);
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
    this.buildHeroPicker();

    this.title = this.add
      .text(0, 0, 'DUNGEON FORGE', {
        ...displayStyle(64, '#ffe08a'),
        stroke: '#24132f',
        strokeThickness: 7,
        align: 'center',
        lineSpacing: -10,
        shadow: { offsetX: 0, offsetY: 6, color: '#000000', blur: 12, fill: true }
      })
      .setOrigin(0.5)
      .setDepth(20);

    this.subtitle = this.add
      .text(0, 0, 'BUILD YOUR DUNGEON  ·  BRAVE ITS DEPTHS', {
        ...bodyStyle(13, '#cfc6e6'),
        letterSpacing: 1.1,
        align: 'center'
      })
      .setOrigin(0.5)
      .setDepth(20);

    this.versionText = this.add
      .text(0, 0, `v${GAME_VERSION}`, {
        ...bodyStyle(11, '#cfc6e6', {
          fontStyle: '700',
          letterSpacing: 0.6,
          stroke: '#090813',
          strokeThickness: 3
        })
      })
      .setOrigin(1, 0)
      .setDepth(20);

    this.heroStats = this.add
      .text(0, 0, '', bodyStyle(11, '#cfc6e6', { align: 'center', lineSpacing: 3 }))
      .setOrigin(0.5, 0)
      .setDepth(20);

    this.playButton = makeButton(this, {
      x: 0,
      y: 0,
      w: 272,
      h: 56,
      label: 'Play',
      icon: 'play',
      iconSize: 22,
      variant: 'primary',
      fontSize: 20,
      onClick: () => this.startPlay()
    });

    this.buildButton = makeButton(this, {
      x: 0,
      y: 0,
      w: 272,
      h: 52,
      label: 'Level Builder',
      icon: 'hammer',
      iconSize: 22,
      variant: 'secondary',
      fontSize: 18,
      onClick: () => this.openBuilder()
    });

    this.studioButton = makeButton(this, {
      x: 0,
      y: 0,
      w: 66,
      h: 46,
      label: 'Sprites',
      icon: 'paintbrush',
      iconSize: 15,
      variant: 'secondary',
      fontSize: 11,
      onClick: () => this.openStudio()
    });

    this.musicButton = makeButton(this, {
      x: 0,
      y: 0,
      w: 66,
      h: 46,
      label: 'Music',
      icon: 'music',
      iconSize: 15,
      variant: 'secondary',
      fontSize: 11,
      onClick: () => this.openMusic()
    });

    this.sfxButton = makeButton(this, {
      x: 0,
      y: 0,
      w: 66,
      h: 46,
      label: 'SFX',
      icon: 'volume-2',
      iconSize: 15,
      variant: 'secondary',
      fontSize: 11,
      onClick: () => this.openSfx()
    });

    this.exportButton = makeButton(this, {
      x: 0,
      y: 0,
      w: 66,
      h: 46,
      label: 'Export',
      icon: 'download',
      iconSize: 15,
      variant: 'secondary',
      fontSize: 11,
      onClick: () => this.openExport()
    });

    this.hint = this.add
      .text(0, 0, '', bodyStyle(13, UI.textDim))
      .setOrigin(0.5)
      .setDepth(20);

    this.input.keyboard.on('keydown', this.onKeyDown, this);
    this.scale.on('resize', this.onResize, this);
    this.fileMenuCleanup = mountFileMenu(this, {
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
    });

    this.refreshHeroSelection();
    this.layout(this.scale.gameSize);
    this.cameras.main.fadeIn(260, 0, 0, 0);
  }

  buildHeroPicker() {
    this.heroCards = [];
    for (const def of HERO_DEFS) {
      const container = this.add.container(0, 0).setDepth(30);
      const bg = this.add.rectangle(0, 0, CARD_W, CARD_H, 0x171329, 0.95).setStrokeStyle(1.4, UI.border, 0.9);
      container.add(bg);
      const img = this.add.image(0, -8, def.keys[0]).setDisplaySize(34, 34);
      container.add(img);
      const label = this.add.text(0, 17, def.name, bodyStyle(9, '#cfc8e2')).setOrigin(0.5);
      container.add(label);
      container.setSize(CARD_W, CARD_H);
      container.setInteractive(
        new Phaser.Geom.Rectangle(0, 0, CARD_W, CARD_H),
        Phaser.Geom.Rectangle.Contains
      );
      container.on('pointerdown', (pointer, localX, localY, event) => {
        if (event && event.stopPropagation) event.stopPropagation();
        haptic('tick');
        this.selectHero(def.id);
      });
      this.heroCards.push({ id: def.id, container, bg, img, label });
    }

    // Opens the Sprite Studio with the selected hero's sprite loaded to edit.
    this.editHeroButton = this.add.container(0, 0).setDepth(30);
    const editBg = this.add
      .rectangle(0, 0, EDIT_W, CARD_H, 0x171329, 0.95)
      .setStrokeStyle(1.4, UI.border, 0.9);
    this.editHeroButton.add(editBg);
    this.editHeroButton.add(
      this.add.image(0, -8, 'icon-paintbrush').setDisplaySize(18, 18).setTint(0xffe08a)
    );
    this.editHeroButton.add(
      this.add.text(0, 17, 'Edit', bodyStyle(9, '#cfc8e2')).setOrigin(0.5)
    );
    this.editHeroButton.setSize(EDIT_W, CARD_H);
    this.editHeroButton.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, EDIT_W, CARD_H),
      Phaser.Geom.Rectangle.Contains
    );
    this.editHeroButton.on('pointerdown', (pointer, localX, localY, event) => {
      if (event && event.stopPropagation) event.stopPropagation();
      haptic('tick');
      this.openHeroEditor();
    });
  }

  refreshHeroSelection() {
    const def = HERO_BY_ID[this.heroId] || HERO_DEFS[0];
    for (const card of this.heroCards) {
      const selected = card.id === def.id;
      card.bg.setFillStyle(selected ? 0x2c234c : 0x171329, selected ? 1 : 0.95);
      card.bg.setStrokeStyle(selected ? 2.2 : 1.4, selected ? UI.gold : UI.border, selected ? 1 : 0.9);
      card.label.setColor(selected ? '#ffe08a' : '#cfc8e2');
      const keys = resolveHeroKeys(this.library, card.id, null);
      if (this.textures.exists(keys[0])) {
        card.img.setTexture(keys[0]);
        card.img.setDisplaySize(34, 34);
      }
    }
    this.heroKeys = resolveHeroKeys(this.library, def.id, null);
    this.heroFrame = -1;
    if (this.heroSprite) {
      this.heroSprite.setTexture(this.heroKeys[0]);
    }
    if (this.heroStats) {
      const hp = getHeroHp(loadLevel(), def.id, def.hp);
      this.heroStats.setText(
        `${def.name} — ${def.blurb}\nHP ${hp}  ·  Speed ${def.speed}  ·  Power: ${def.power.name}`
      );
    }
  }

  selectHero(id) {
    if (!HERO_BY_ID[id] || id === this.heroId) return;
    this.heroId = id;
    saveSelectedHero(id);
    this.refreshHeroSelection();
  }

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

    // Portal aura sits on top of the floor so the emerald light spills out.
    const portalGlow = this.add
      .image(0, -2, 'fx-glow')
      .setDisplaySize(170, 120)
      .setTint(0x35e08f)
      .setAlpha(0.35)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.diorama.add(portalGlow);

    // Built pieces, in the same back-to-front order.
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

    // Slime peeking in from the right-front tile — doubled to match the
    // in-game size against the 64×32 tiles.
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

    // The selected hero in front.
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

  onKeyDown(event) {
    if (this.leaving) return;
    if (event.code === 'Enter' || event.code === 'Space') {
      if (event.preventDefault) event.preventDefault();
      this.startPlay();
    } else if (event.code === 'KeyB') {
      this.openBuilder();
    } else if (event.code === 'KeyS') {
      this.openStudio();
    } else if (event.code === 'KeyM') {
      this.openMusic();
    } else if (event.code === 'KeyX') {
      this.openSfx();
    } else if (event.code === 'KeyE') {
      this.openHeroEditor();
    } else if (event.code.startsWith('Digit')) {
      const index = Number(event.code.slice(5)) - 1;
      if (index >= 0 && index < HERO_DEFS.length) this.selectHero(HERO_DEFS[index].id);
    }
  }

  startPlay() {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start('Play');
  }

  openBuilder() {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start('Builder');
  }

  openStudio() {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start('Studio', { from: 'Menu' });
  }

  openHeroEditor() {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start('Studio', { from: 'Menu', heroId: this.heroId });
  }

  openMusic() {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start('Music');
  }

  openSfx() {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start('Sfx');
  }

  openExport() {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start('Export', { from: 'Menu' });
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    this.layout(gameSize);
  }

  layout(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;

    this.bg.setPosition(0, 0).setDisplaySize(w, h);
    this.versionText.setPosition(w - 10, 8).setFontSize(w < 560 ? 10 : 11);

    const landscape = w >= h * 1.15;
    const rowW = 4 * CARD_W + 3 * CARD_GAP + 6 + EDIT_W;

    if (landscape) {
      const leftX = w * 0.28;
      const rightX = w * 0.7;
      const titleSize = Phaser.Math.Clamp(h * 0.1, 26, 66);
      const titleY = Phaser.Math.Clamp(h * 0.15, 30, 140);

      this.title.setText('DUNGEON FORGE').setFontSize(titleSize).setPosition(leftX, titleY);
      const subY = this.title.y + this.title.height / 2 + Math.max(8, h * 0.014);
      this.subtitle
        .setFontSize(Phaser.Math.Clamp(h * 0.023, 9, 14))
        .setPosition(leftX, subY);

      const artY = h * 0.66;
      const artScale = Phaser.Math.Clamp(Math.min((w * 0.3) / 192, (h * 0.42) / 140), 0.75, 2.1);
      this.placeDiorama(leftX, artY, artScale);

      // Hero row and its stats sit in the right column above the buttons.
      const rowCenterY = Math.max(52, h * 0.2);
      this.placeHeroRow(rightX - rowW / 2, rowCenterY);
      const statsY = rowCenterY + CARD_H / 2 + 10;
      this.heroStats.setFontSize(11).setPosition(rightX, statsY);

      const stackTop = statsY + this.heroStats.height + 12;
      const btnGap = 6;
      const playH = this.playButton.buttonHeight;
      const buildH = this.buildButton.buttonHeight;
      const studioRowH = this.studioButton.buttonHeight;
      this.playButton.setPosition(rightX, stackTop + playH / 2);
      const buildY = stackTop + playH + btnGap;
      this.buildButton.setPosition(rightX, buildY + buildH / 2);
      const studioRowY = buildY + buildH + btnGap;
      const studioRowCenter = studioRowY + studioRowH / 2;
      this.studioButton.setPosition(rightX - 108, studioRowCenter);
      this.musicButton.setPosition(rightX - 36, studioRowCenter);
      this.sfxButton.setPosition(rightX + 36, studioRowCenter);
      this.exportButton.setPosition(rightX + 108, studioRowCenter);
      this.hint.setFontSize(12).setPosition(rightX, h - Math.max(16, h * 0.05));
    } else {
      const compact = h < 640;
      const titleSize = Phaser.Math.Clamp(w * 0.12, 28, 64);
      const titleY = Phaser.Math.Clamp(h * 0.08, titleSize + 20, 110);
      this.title.setText(['DUNGEON', 'FORGE']).setFontSize(titleSize).setPosition(w / 2, titleY);
      const subY = this.title.y + this.title.height / 2 + 8;
      this.subtitle
        .setFontSize(Phaser.Math.Clamp(w * 0.028, 9, 13))
        .setPosition(w / 2, subY);

      const topArea = subY + 8;
      const bottomArea = h - 44;
      const playH = this.playButton.buttonHeight;
      const buildH = this.buildButton.buttonHeight;
      const studioH = this.studioButton.buttonHeight;
      const btnGap = compact ? 7 : 9;
      const rowBlock = CARD_H + 8;
      const statsBlock = this.heroStats.height + 10;
      const buttonsBlock = playH + buildH + studioH + 2 * btnGap + 10;
      const dioramaSpace = Math.max(70, bottomArea - topArea - rowBlock - statsBlock - buttonsBlock);
      const artScale = Phaser.Math.Clamp(dioramaSpace / 150, 0.7, 1.25);
      const artBlock = Math.min(dioramaSpace, 150 * artScale);
      const artY = topArea + artBlock / 2;
      this.placeDiorama(w / 2, artY, artScale);

      let y = artY + artBlock / 2;
      const rowCenterY = y + 2 + CARD_H / 2;
      this.placeHeroRow((w - rowW) / 2, rowCenterY);
      y = rowCenterY + CARD_H / 2 + 8;
      this.heroStats.setFontSize(compact ? 10 : 11).setPosition(w / 2, y);
      y += this.heroStats.height + 10;

      this.playButton.setPosition(w / 2, y + playH / 2);
      y += playH + btnGap;
      this.buildButton.setPosition(w / 2, y + buildH / 2);
      y += buildH + btnGap;
      const rowY = y + studioH / 2;
      this.studioButton.setPosition(w / 2 - 108, rowY);
      this.musicButton.setPosition(w / 2 - 36, rowY);
      this.sfxButton.setPosition(w / 2 + 36, rowY);
      this.exportButton.setPosition(w / 2 + 108, rowY);
      this.hint.setFontSize(compact ? 11 : 12).setPosition(w / 2, h - Math.max(20, h * 0.034));
    }

    this.hint.setText(
      this.touch
        ? 'Pick a hero, then tap Play or a button'
        : 'Enter Play  ·  1–4 Hero  ·  E Edit  ·  B Builder  ·  S Sprites  ·  M Music  ·  X SFX'
    );
  }

  /// Lays the four hero cards and the edit-sprite button out in a single row
  /// whose left edge is `x`.
  placeHeroRow(x, cy) {
    for (let i = 0; i < this.heroCards.length; i++) {
      this.heroCards[i].container.setPosition(x + CARD_W / 2 + i * (CARD_W + CARD_GAP), cy);
    }
    const editX = x + 4 * CARD_W + 3 * CARD_GAP + 6 + EDIT_W / 2;
    this.editHeroButton.setPosition(editX, cy);
  }

  placeDiorama(cx, cy, scale) {
    const cyContainer = cy - DIORAMA_CENTER_Y * scale;
    this.diorama.setScale(scale).setPosition(cx, cyContainer);
    this.glowA.setPosition(cx, cy).setDisplaySize(560 * scale * 0.55, 420 * scale * 0.55);
    this.glowB.setPosition(cx + 14 * scale, cy + 18 * scale).setDisplaySize(380 * scale * 0.55, 300 * scale * 0.55);
  }

  update(time, delta) {
    tickMusic();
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
