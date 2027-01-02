// Professional title screen of an exported standalone game. It shows the
// game's title or custom logo over the chosen background (or an uploaded
// image), with NEW GAME, CONTINUE GAME, OPTIONS, CREDITS and QUIT GAME, the
// preserved four-hero picker, background music and animated selection effects.
// Every visual choice comes from the export payload created in Dungeon Forge.

import { UI } from '../sprites/palette.js';
import { addGlow, bodyStyle, displayStyle, isTouchDevice } from '../core/ui.js';
import { HERO_DEFS, HERO_BY_ID, loadSelectedHero, saveSelectedHero, resolveHeroKeys } from '../sprites/heroes.js';
import { loadLibrary, ensureLibraryTextures } from '../sprites/library.js';
import { haptic } from '../haptics.js';
import { loadMusicLibrary, playTheme, stopMusic, tickMusic } from '../core/music.js';
import { finishedField, finishedMeta } from '../core/finished.js';
import {
  EXPORT_FONTS,
  BUTTON_STYLES,
  backgroundPresetFor,
  fontFamilyFor,
  hexToNumber,
  sanitizeTitleScreen
} from '../core/exportspec.js';
import {
  AUTO_SLOT,
  deleteGameSlot,
  formatPlayTime,
  getLatestSaveEntry,
  hasAnySave,
  loadGameSlot
} from '../core/saves.js';
import { nativeQuit } from '../core/native.js';
import { armFullscreenOnGesture, getSettings } from '../core/settings.js';
import { getHeroHp, loadLevel } from '../core/level.js';

let textureCounter = 0;

function makeTextureKey(prefix) {
  textureCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${textureCounter}`;
}

/// Loads a data URL image and registers it as a Phaser texture. Calls back
/// only when the scene is still alive.
function loadImageTexture(scene, key, dataUrl, onReady) {
  if (typeof Image === 'undefined' || !dataUrl) return;
  const img = new Image();
  img.onload = () => {
    if (!scene || !scene.sys || !scene.sys.isActive()) return;
    try {
      if (scene.textures.exists(key)) scene.textures.remove(key);
      // Draw onto a canvas and register it as a canvas texture — the same
      // technique every procedurally drawn texture in the game uses.
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width || 32;
      canvas.height = img.naturalHeight || img.height || 32;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      scene.textures.addCanvas(key, canvas);
      if (onReady) onReady(key, img);
    } catch (err) {
      // Broken custom image: the title screen keeps its themed fallback.
    }
  };
  img.onerror = () => {};
  img.src = dataUrl;
}

function drawGradientTexture(scene, key, stops) {
  if (scene.textures.exists(key)) return;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, stops[0]);
  grad.addColorStop(0.55, stops[1]);
  grad.addColorStop(1, stops[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  // Soft radial highlight so the background has depth without an image.
  const glow = ctx.createRadialGradient(256, 190, 20, 256, 190, 300);
  glow.addColorStop(0, 'rgba(255,255,255,0.14)');
  glow.addColorStop(0.5, 'rgba(255,255,255,0.04)');
  glow.addColorStop(1, 'rgba(0,0,0,0.25)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 512, 512);
  scene.textures.addCanvas(key, canvas);
}

export class TitleScene extends Phaser.Scene {
  constructor() {
    super('Title');
  }

  create() {
    this.leaving = false;
    this.subOpen = false;
    this.creditsOpen = false;
    this.touch = isTouchDevice();
    this.animTime = 0;
    this.heroFrame = -1;
    this.menuIndex = 0;
    this.padPrev = null;
    this.selectedId = 'new';

    const meta = finishedMeta();
    this.gameTitle = meta.gameName;
    this.gameVersion = meta.version;
    this.developer = meta.developer || 'Independent Developer';
    this.description = meta.description || 'A handcrafted dungeon adventure.';
    this.config = sanitizeTitleScreen(finishedField('titleScreen'));
    this.colors = this.config.colors;
    this.fontFamily = fontFamilyFor(this.config.menuFont);
    this.bgColorNum = hexToNumber(this.colors.bg, 0x090813);
    this.primaryNum = hexToNumber(this.colors.primary, 0xffe08a);
    this.accentNum = hexToNumber(this.colors.accent, 0xf4b942);
    this.panelNum = hexToNumber(this.colors.panel, 0x171329);

    this.library = loadLibrary();
    ensureLibraryTextures(this, this.library);
    this.heroId = loadSelectedHero();
    this.heroKeys = resolveHeroKeys(this.library, this.heroId, null);
    this.heroCards = [];
    this.menuButtons = [];
    this.latestSave = getLatestSaveEntry();

    // Title music: the chosen menu theme, or the music library's menu theme.
    const musicLib = loadMusicLibrary();
    let titleSong = musicLib.menuThemeId;
    if (this.config.music === 'none') titleSong = null;
    else if (this.config.music && this.config.music !== 'default') {
      if (musicLib.songs.some((s) => s.id === this.config.music)) titleSong = this.config.music;
    }
    this.titleSong = titleSong;
    playTheme(titleSong);

    this.cameras.main.setBackgroundColor(this.bgColorNum);
    this.buildBackground();
    this.buildTitle();
    this.buildMenu();
    this.buildHeroPicker();
    this.buildFooter();
    this.buildCredits();

    this.input.keyboard.on('keydown', this.onKeyDown, this);
    this.scale.on('resize', this.onResize, this);
    this.events.on('resume', this.onResume, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.events.off('resume', this.onResume, this);
    });

    this.refreshHeroSelection();
    this.refreshSaveState();
    this.setMenuIndex(0, true);
    this.layout(this.scale.gameSize);
    this.cameras.main.fadeIn(320, 0, 0, 0);

    armFullscreenOnGesture();
  }

  // --- Background & title ----------------------------------------------------

  buildBackground() {
    this.bgBase = this.add.rectangle(0, 0, 1024, 768, this.bgColorNum, 1).setOrigin(0, 0).setDepth(-1000);
    this.bgImage = null;
    const bg = this.config.background || { type: 'preset', value: 'dungeon' };

    if (bg.type === 'image' && bg.value) {
      this.bgImageLoading = true;
      this.bgImage = this.add.image(0, 0, 'fx-white').setOrigin(0, 0).setDepth(-990).setAlpha(0);
      loadImageTexture(this, makeTextureKey('title-bg'), bg.value, (key) => {
        this.bgImage.setTexture(key).setAlpha(1);
        this.bgImageLoading = false;
        this.applyBackgroundLayout(this.scale.gameSize);
      });
    } else {
      const preset = backgroundPresetFor(bg.value);
      if (preset.id === 'dungeon') {
        this.bgImage = this.add.image(0, 0, 'menu-bg').setOrigin(0, 0).setDepth(-990);
      } else {
        const key = makeTextureKey('title-grad');
        drawGradientTexture(this, key, preset.colors);
        this.bgImage = this.add.image(0, 0, key).setOrigin(0, 0).setDepth(-990);
      }
    }

    this.bgShade = this.add.rectangle(0, 0, 10, 10, 0x03020a, 0.34).setOrigin(0, 0).setDepth(-980);
    this.bgVignette = this.add
      .image(0, 0, 'fx-vignette')
      .setDepth(-970)
      .setAlpha(0.75);
    this.glowA = addGlow(this, 0, 0, this.accentNum, 520, 0.22).setDepth(-960);
    this.glowB = addGlow(this, 0, 0, this.primaryNum, 360, 0.14).setDepth(-960);
    this.tweens.add({
      targets: this.glowA,
      alpha: 0.36,
      duration: 2800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
    this.tweens.add({
      targets: this.glowB,
      alpha: 0.26,
      duration: 3500,
      delay: 400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
  }

  buildTitle() {
    this.titleGlow = addGlow(this, 0, 0, this.accentNum, 480, 0.18).setDepth(4);
    this.titleText = this.add
      .text(0, 0, this.gameTitle.toUpperCase(), {
        ...displayStyle(64, this.colors.primary),
        fontFamily: this.fontFamily,
        stroke: '#100a1e',
        strokeThickness: 8,
        align: 'center',
        lineSpacing: -6,
        shadow: { offsetX: 0, offsetY: 6, color: '#000000', blur: 14, fill: true }
      })
      .setOrigin(0.5)
      .setDepth(10);

    this.logoImage = null;
    if (this.config.logo && this.config.logo.type === 'image' && this.config.logo.value) {
      this.logoImage = this.add
        .image(0, 0, 'fx-white')
        .setOrigin(0.5)
        .setDepth(11)
        .setAlpha(0);
      loadImageTexture(this, makeTextureKey('title-logo'), this.config.logo.value, (key) => {
        this.logoImage.setTexture(key).setAlpha(1);
        this.titleText.setVisible(false);
        this.titleGlow.setVisible(false);
        this.logoImageReady = true;
        this.layout(this.scale.gameSize);
      });
    }

    this.subtitleText = this.add
      .text(0, 0, `v${this.gameVersion}  ·  ${this.developer}`, {
        ...bodyStyle(12, this.colors.text, { fontFamily: this.fontFamily }),
        alpha: 0.78
      })
      .setOrigin(0.5)
      .setDepth(10);
  }

  // --- Menu -------------------------------------------------------------------

  menuDefs() {
    return [
      { id: 'new', label: 'NEW GAME', icon: 'play' },
      { id: 'continue', label: 'CONTINUE GAME', icon: 'save' },
      { id: 'options', label: 'OPTIONS', icon: 'settings' },
      { id: 'credits', label: 'CREDITS', icon: 'file-text' },
      { id: 'quit', label: 'QUIT GAME', icon: 'log-out' }
    ];
  }

  buildMenu() {
    this.menuButtons = [];
    for (const def of this.menuDefs()) {
      const container = this.add.container(0, 0).setDepth(30);
      const glow = addGlow(this, 0, 0, this.accentNum, 260, 0.3)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setVisible(false);
      container.add(glow);
      const bg = this.add.graphics();
      container.add(bg);
      const marker = this.add.graphics();
      container.add(marker);
      const label = this.add
        .text(0, 0, def.label, {
          ...bodyStyle(18, this.colors.text, { fontFamily: this.fontFamily }),
          fontStyle: '700',
          letterSpacing: 1.2
        })
        .setOrigin(0.5);
      container.add(label);
      const icon = this.add
        .image(0, 0, `icon-${def.icon}`)
        .setDisplaySize(18, 18)
        .setTint(this.accentNum)
        .setAlpha(0.9);
      container.add(icon);

      container.setSize(300, 46);
      container.setInteractive(new Phaser.Geom.Rectangle(0, 0, 300, 46), Phaser.Geom.Rectangle.Contains);
      container.on('pointerover', () => {
        if (this.creditsOpen || this.subOpen || this.leaving) return;
        const index = this.menuButtons.findIndex((b) => b.id === def.id);
        if (index >= 0 && index !== this.menuIndex) {
          haptic('tick');
          this.setMenuIndex(index);
        }
      });
      container.on('pointerdown', (pointer, localX, localY, event) => {
        if (event && event.stopPropagation) event.stopPropagation();
        if (this.creditsOpen || this.subOpen || this.leaving) return;
        const index = this.menuButtons.findIndex((b) => b.id === def.id);
        if (index >= 0) this.setMenuIndex(index);
        this.activateMenu(def.id);
      });

      const entry = { id: def.id, label: def.label, container, glow, bg, marker, labelText: label, icon };
      this.menuButtons.push(entry);
    }
  }

  setMenuIndex(index, silent = false) {
    const count = this.menuButtons.length;
    const next = ((index % count) + count) % count;
    this.menuIndex = next;
    this.selectedId = this.menuButtons[next]?.id || 'new';
    for (let i = 0; i < this.menuButtons.length; i++) {
      const entry = this.menuButtons[i];
      const selected = i === next;
      entry.selected = selected;
      this.paintMenuButton(entry, selected);
      if (selected && !silent) haptic('tick');
    }
    this.updateStatusLine();
  }

  paintMenuButton(entry, selected) {
    const style = this.config.buttonStyle;
    const w = entry.w || 300;
    const h = entry.h || 46;
    const x = -w / 2;
    const y = -h / 2;
    const radius =
      style === 'pill' ? h / 2 : style === 'square' ? 4 : style === 'rounded' ? 14 : 12;
    const g = entry.bg;
    g.clear();
    const fillAlpha = style === 'outline' ? (selected ? 0.92 : 0.22) : selected ? 1 : 0.86;
    const fillColor = style === 'outline' && selected ? this.accentNum : this.panelNum;

    if (selected) {
      g.fillStyle(0x000000, 0.35);
      g.fillRoundedRect(x, y + 4, w, h, radius);
    }
    g.fillStyle(fillColor, fillAlpha);
    g.fillRoundedRect(x, y, w, h, radius);
    if (style !== 'outline' && selected) {
      g.fillStyle(0xffffff, 0.1);
      g.fillRoundedRect(x + 3, y + 2, w - 6, Math.min(10, h * 0.26), Math.min(radius, 5));
    }
    const borderColor = selected ? this.accentNum : UI.border;
    const borderAlpha = selected ? 1 : 0.75;
    g.lineStyle(selected ? 2.4 : 1.4, borderColor, borderAlpha);
    g.strokeRoundedRect(x, y, w, h, radius);
    if (style === 'ornate') {
      g.lineStyle(1, selected ? this.colors.primary : this.accentNum, selected ? 0.85 : 0.35);
      g.strokeRoundedRect(x + 4, y + 4, w - 8, h - 8, Math.max(2, radius - 3));
      // Corner diamonds.
      const d = Math.max(3, Math.min(5, h * 0.11));
      g.fillStyle(selected ? this.accentNum : this.colors.panel, 0.9);
      for (const [cx, cy] of [
        [x + 2, -h / 2],
        [x + w - 2, -h / 2]
      ]) {
        g.fillTriangle(cx, cy - d, cx - d, cy, cx, cy + d);
        g.fillTriangle(cx, cy - d, cx + d, cy, cx, cy + d);
      }
    }

    // Selection marker: an animated accent bar on the left of the active item.
    const m = entry.marker;
    m.clear();
    if (selected) {
      m.fillStyle(this.colors.primary === this.colors.accent ? 0xffffff : this.accentNum, 0.95);
      const barW = Math.max(4, h * 0.16);
      const barH = h * 0.55;
      m.fillRoundedRect(x + 10, -barH / 2, barW, barH, barW / 2);
    }

    entry.glow
      .setVisible(selected)
      .setDisplaySize(w * 0.95, h * 2.6)
      .setAlpha(0.3);

    const textColor = selected
      ? style === 'outline'
        ? '#14101f'
        : this.colors.primary
      : this.colors.text;
    entry.labelText.setColor(textColor).setAlpha(selected ? 1 : 0.85);
    entry.labelText.setFontStyle(selected ? '800' : '600');
    entry.icon
      .setTint(selected ? (style === 'outline' ? 0x14101f : this.accentNum) : this.colors.text)
      .setAlpha(selected ? 1 : 0.55);
    entry.container.setAlpha(entry.disabled ? 0.62 : 1);
  }

  updateStatusLine() {
    if (!this.statusLine) return;
    if (!this.selectedId || this.selectedId !== 'continue') {
      this.statusLine.setText('');
      return;
    }
    if (!this.latestSave) {
      this.statusLine.setText('No saved game yet — start a New Game.');
      return;
    }
    const m = this.latestSave.meta || {};
    const floor = `Floor ${(m.floorIndex || 0) + 1}/${m.floorCount || 1}`;
    this.statusLine.setText(
      `Latest save — ${m.heroName || 'Hero'} · ${floor} · ${formatPlayTime(m.elapsed || 0)}`
    );
  }

  refreshSaveState() {
    this.latestSave = getLatestSaveEntry();
    const cont = this.menuButtons.find((b) => b.id === 'continue');
    if (cont) cont.disabled = !this.latestSave;
    this.updateStatusLine();
    if (cont) this.paintMenuButton(cont, cont.selected);
  }

  activateMenu(id) {
    if (id === 'new') this.startNewGame();
    else if (id === 'continue') this.continueGame();
    else if (id === 'options') this.openOptions();
    else if (id === 'credits') this.openCredits();
    else if (id === 'quit') this.quitGame();
  }

  // --- Hero picker ------------------------------------------------------------

  buildHeroPicker() {
    this.pickerLabel = this.add
      .text(0, 0, 'CHOOSE YOUR HERO', {
        ...bodyStyle(10, this.colors.primary, { fontFamily: this.fontFamily, letterSpacing: 1.4 }),
        fontStyle: '800',
        stroke: '#100a1e',
        strokeThickness: 3
      })
      .setOrigin(0.5)
      .setDepth(22);

    this.showSprite = this.add
      .sprite(0, 0, this.heroKeys[0])
      .setOrigin(0.5, 1)
      .setScale(3)
      .setDepth(22);
    this.showShadow = this.add
      .image(0, 0, 'fx-shadow')
      .setDisplaySize(104, 40)
      .setAlpha(0.5)
      .setDepth(21);
    this.showGlow = addGlow(this, 0, 0, this.accentNum, 150, 0.22).setDepth(20);

    this.heroPanelG = this.add.graphics().setDepth(20);
    for (const def of HERO_DEFS) {
      const container = this.add.container(0, 0).setDepth(26);
      const bg = this.add
        .rectangle(0, 0, 54, 50, this.panelNum, 0.95)
        .setStrokeStyle(1.4, UI.border, 0.9);
      container.add(bg);
      const img = this.add.image(0, -7, def.keys[0]).setDisplaySize(30, 30);
      container.add(img);
      const label = this.add.text(0, 16, def.name, bodyStyle(9, this.colors.text)).setOrigin(0.5);
      container.add(label);
      container.setSize(54, 50);
      container.setInteractive(new Phaser.Geom.Rectangle(0, 0, 54, 50), Phaser.Geom.Rectangle.Contains);
      container.on('pointerdown', (pointer, localX, localY, event) => {
        if (event && event.stopPropagation) event.stopPropagation();
        if (this.creditsOpen || this.subOpen || this.leaving) return;
        haptic('tick');
        this.selectHero(def.id);
      });
      this.heroCards.push({ id: def.id, container, bg, img, label });
    }

    this.heroInfo = this.add
      .text(0, 0, '', {
        ...bodyStyle(12, this.colors.text, { align: 'center', fontFamily: this.fontFamily }),
        stroke: '#0d0a1a',
        strokeThickness: 3
      })
      .setOrigin(0.5, 0)
      .setDepth(24);
  }

  refreshHeroSelection() {
    const def = HERO_BY_ID[this.heroId] || HERO_DEFS[0];
    for (const card of this.heroCards) {
      const selected = card.id === def.id;
      card.bg.setFillStyle(selected ? this.panelNum : 0x171329, selected ? 1 : 0.95);
      card.bg.setStrokeStyle(
        selected ? 2.2 : 1.4,
        selected ? this.accentNum : UI.border,
        selected ? 1 : 0.9
      );
      card.label.setColor(selected ? this.colors.primary : this.colors.text);
      const keys = resolveHeroKeys(this.library, card.id, null);
      if (this.textures.exists(keys[0])) {
        card.img.setTexture(keys[0]);
        const size = card.imgSize || { w: 30, h: 30 };
        card.img.setDisplaySize(size.w, size.h);
      }
    }
    this.heroKeys = resolveHeroKeys(this.library, def.id, null);
    this.heroFrame = -1;
    if (this.showSprite) this.showSprite.setTexture(this.heroKeys[0]);
    if (this.heroInfo) {
      const hp = getHeroHp(loadLevel(), def.id, def.hp);
      this.heroInfo.setText(
        `${def.name} — ${def.blurb}\nHP ${hp}  ·  Power: ${def.power.name}`
      );
    }
  }

  selectHero(id) {
    if (!HERO_BY_ID[id] || id === this.heroId) return;
    this.heroId = id;
    saveSelectedHero(id);
    this.refreshHeroSelection();
  }

  cycleHero(direction) {
    const index = HERO_DEFS.findIndex((def) => def.id === this.heroId);
    const count = HERO_DEFS.length;
    const next = HERO_DEFS[(index + direction + count) % count];
    if (!next) return;
    haptic('tick');
    this.selectHero(next.id);
  }

  // --- Footer, credits, toast ------------------------------------------------

  buildFooter() {
    this.statusLine = this.add
      .text(0, 0, '', bodyStyle(11, this.colors.text, { align: 'center', fontFamily: this.fontFamily }))
      .setOrigin(0.5)
      .setDepth(24)
      .setAlpha(0.85);
    this.hintText = this.add
      .text(0, 0, '', bodyStyle(11, this.colors.text, { align: 'center' }))
      .setOrigin(0.5)
      .setDepth(24)
      .setAlpha(0.62);
    this.toastText = this.add
      .text(0, 0, '', {
        ...bodyStyle(13, this.colors.primary, { align: 'center', fontFamily: this.fontFamily }),
        stroke: '#0b0817',
        strokeThickness: 4
      })
      .setOrigin(0.5)
      .setDepth(60)
      .setAlpha(0);
    this.toastTween = null;
  }

  toast(message, ms = 2200) {
    if (!this.toastText) return;
    this.toastText.setText(message).setAlpha(1);
    if (this.toastTween) this.toastTween.stop();
    this.toastTween = this.tweens.add({
      targets: this.toastText,
      alpha: 0,
      delay: ms,
      duration: 420
    });
  }

  buildCredits() {
    this.credits = this.add.container(0, 0).setDepth(80).setVisible(false);
    this.creditsDim = this.add.rectangle(0, 0, 10, 10, 0x03020a, 0.78).setOrigin(0, 0);
    this.creditsPanelG = this.add.graphics();
    this.creditsTitle = this.add
      .text(0, 0, 'CREDITS', {
        ...displayStyle(30, this.colors.primary),
        fontFamily: this.fontFamily
      })
      .setOrigin(0.5);
    this.creditsBody = this.add
      .text(0, 0, '', {
        ...bodyStyle(13, this.colors.text, { align: 'center', lineSpacing: 7, fontFamily: this.fontFamily, wordWrap: { width: 380 } })
      })
      .setOrigin(0.5, 0);
    this.creditsClose = this.add
      .text(0, 0, 'CLICK OR PRESS ENTER TO RETURN', bodyStyle(11, this.colors.primary, { letterSpacing: 1 }))
      .setOrigin(0.5);
    this.credits.add([
      this.creditsDim,
      this.creditsPanelG,
      this.creditsTitle,
      this.creditsBody,
      this.creditsClose
    ]);
    this.creditsDim.setInteractive();
    this.creditsDim.on('pointerdown', () => this.closeCredits());
    this.creditsBody.setText(
      [
        this.gameTitle,
        `Version ${this.gameVersion}`,
        '',
        `A game by ${this.developer}`,
        this.description,
        '',
        'Built with Dungeon Forge'
      ].join('\n')
    );
  }

  openCredits() {
    if (this.creditsOpen) return;
    this.creditsOpen = true;
    this.credits.setVisible(true);
    this.creditsBody.setText(
      [
        this.gameTitle,
        `Version ${this.gameVersion}`,
        '',
        `A game by ${this.developer}`,
        this.description,
        '',
        'Built with Dungeon Forge'
      ].join('\n')
    );
    this.layoutCredits(this.scale.gameSize);
  }

  closeCredits() {
    if (!this.creditsOpen) return;
    this.creditsOpen = false;
    this.credits.setVisible(false);
  }

  layoutCredits(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;
    const panelW = Math.min(w - 24, 460);
    const innerW = panelW - 40;
    this.creditsBody.setWordWrapWidth(innerW);
    this.creditsBody.setFontSize(w < 420 ? 12 : 13);
    const panelH = Math.min(
      h - 24,
      150 + this.creditsBody.height + 46
    );
    const px = w / 2 - panelW / 2;
    const py = h / 2 - panelH / 2;
    this.creditsDim.setPosition(0, 0).setDisplaySize(w, h);
    this.creditsPanelG.clear();
    this.creditsPanelG.fillStyle(this.panelNum, 0.96);
    this.creditsPanelG.fillRoundedRect(px, py, panelW, panelH, 20);
    this.creditsPanelG.lineStyle(1.8, this.accentNum, 0.9);
    this.creditsPanelG.strokeRoundedRect(px, py, panelW, panelH, 20);
    this.creditsPanelG.lineStyle(1, this.colors.primary, 0.22);
    this.creditsPanelG.strokeRoundedRect(px + 5, py + 5, panelW - 10, panelH - 10, 16);
    this.creditsTitle.setPosition(w / 2, py + 36);
    this.creditsBody.setPosition(w / 2, py + 68);
    this.creditsClose.setPosition(w / 2, py + panelH - 24);
  }

  // --- Actions ---------------------------------------------------------------

  startNewGame() {
    if (this.leaving || this.subOpen) return;
    this.leaving = true;
    haptic('impact');
    // A fresh run clears the automatic save so Continue doesn't restore the old run.
    deleteGameSlot(AUTO_SLOT).catch(() => {});
    playTheme(this.titleSong ? this.titleSong : null);
    this.cameras.main.fadeOut(180, 0, 0, 0);
    this.time.delayedCall(190, () => {
      this.scene.start('Play', { newGame: true, heroId: this.heroId });
    });
  }

  async continueGame() {
    if (this.leaving || this.subOpen) return;
    const entry = getLatestSaveEntry();
    if (!entry) {
      this.toast('No saved game yet — start a New Game.');
      haptic('tick');
      return;
    }
    this.leaving = true;
    this.toast('Loading saved game…', 1500);
    const record = await loadGameSlot(entry.slot);
    if (!record) {
      this.leaving = false;
      this.refreshSaveState();
      this.toast('That save could not be read.');
      return;
    }
    haptic('impact');
    this.scene.start('Play', {
      saveData: record.state,
      heroId: record.state.heroId || this.heroId,
      continueFromSlot: entry.slot
    });
  }

  openOptions() {
    if (this.subOpen || this.leaving) return;
    this.subOpen = true;
    haptic('tick');
    this.scene.launch('Options', { from: 'Title' });
    this.scene.pause('Title');
  }

  async quitGame() {
    if (this.leaving || this.subOpen) return;
    haptic('tick');
    stopMusic();
    const native = await nativeQuit();
    if (!native) {
      try {
        window.close();
      } catch (err) {
        // Not allowed to close a user-opened tab.
      }
      this.time.delayedCall(180, () => {
        this.openCredits();
        this.creditsBody.setText('Thanks for playing!\n\nYou can close this tab now.');
        this.layoutCredits(this.scale.gameSize);
      });
    }
  }

  onResume() {
    this.subOpen = false;
    this.refreshSaveState();
    this.refreshHeroSelection();
    this.setMenuIndex(this.menuIndex, true);
  }

  // --- Input & lifecycle -----------------------------------------------------

  onKeyDown(event) {
    if (this.leaving) return;
    if (this.creditsOpen) {
      if (event.code === 'Escape' || event.code === 'Enter' || event.code === 'Space') {
        if (event.preventDefault) event.preventDefault();
        this.closeCredits();
      }
      return;
    }
    if (this.subOpen) return;
    if (event.code.startsWith('Digit')) {
      const index = Number(event.code.slice(5)) - 1;
      if (index >= 0 && index < HERO_DEFS.length) {
        if (event.preventDefault) event.preventDefault();
        haptic('tick');
        this.selectHero(HERO_DEFS[index].id);
      }
      return;
    }
    if (event.code === 'ArrowUp' || event.code === 'KeyW') {
      if (event.preventDefault) event.preventDefault();
      this.setMenuIndex(this.menuIndex - 1);
    } else if (event.code === 'ArrowDown' || event.code === 'KeyS') {
      if (event.preventDefault) event.preventDefault();
      this.setMenuIndex(this.menuIndex + 1);
    } else if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
      if (event.preventDefault) event.preventDefault();
      this.cycleHero(-1);
    } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
      if (event.preventDefault) event.preventDefault();
      this.cycleHero(1);
    } else if (event.code === 'Enter' || event.code === 'Space') {
      if (event.preventDefault) event.preventDefault();
      this.activateMenu(this.selectedId);
    }
  }

  pollGamepad() {
    if (this.leaving || this.subOpen || this.creditsOpen) return;
    if (!getSettings().controls.controller) return;
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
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
    const axisX = pad.axes?.[0] || 0;
    const axisY = pad.axes?.[1] || 0;
    const now = [
      down(0) || down(9),
      down(12) || axisY < -0.5,
      down(13) || axisY > 0.5,
      down(14) || axisX < -0.5,
      down(15) || axisX > 0.5
    ];
    if (!this.padPrev) {
      this.padPrev = now;
      return;
    }
    const pressed = (i) => now[i] && !this.padPrev[i];
    const prev = this.padPrev;
    this.padPrev = now;
    if (pressed(0)) this.activateMenu(this.selectedId);
    else if (pressed(1)) this.setMenuIndex(this.menuIndex - 1);
    else if (pressed(2)) this.setMenuIndex(this.menuIndex + 1);
    else if (pressed(3)) this.cycleHero(-1);
    else if (pressed(4)) this.cycleHero(1);
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    this.layout(gameSize);
  }

  titleLines(name, w, wide) {
    if (wide || w >= 560) return [name];
    const words = name.split(/\s+/).filter(Boolean);
    if (words.length < 2) return [name];
    const mid = Math.ceil(words.length / 2);
    return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }

  applyBackgroundLayout(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;
    this.bgBase.setSize(w, h);
    if (this.bgImage && !this.bgImageLoading) {
      const source = this.bgImage.texture.getSourceImage ? this.bgImage.texture.getSourceImage() : null;
      const sw = source?.width || 512;
      const sh = source?.height || 512;
      const cover = Math.max(w / sw, h / sh);
      this.bgImage.setDisplaySize(sw * cover, sh * cover);
      this.bgImage.setPosition((w - sw * cover) / 2, (h - sh * cover) / 2);
    }
    this.bgShade.setSize(w, h);
    this.bgVignette.setPosition(w / 2, h / 2).setDisplaySize(w * 1.08, h * 1.08);
  }

  layout(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;
    this.applyBackgroundLayout(gameSize);
    this.glowA.setPosition(w * 0.28, h * 0.3).setDisplaySize(Math.min(w * 0.75, 680), Math.min(h * 0.6, 520));
    this.glowB.setPosition(w * 0.76, h * 0.75).setDisplaySize(Math.min(w * 0.6, 560), Math.min(h * 0.5, 440));

    const wide = w >= 760 && h >= 520 && w >= h * 1.15;
    const compact = h < 540 || w < 420;
    const titleLines = this.titleLines(this.gameTitle.toUpperCase(), w, wide);
    this.titleText.setText(titleLines);

    const menu = this.menuDefs();
    const btnGap = wide ? 10 : compact ? 5 : 8;
    const hintH = 16;

    if (wide) {
      // Landscape desktop/tablet layout: title and menu on the left, hero
      // showcase and picker on the right.
      const leftX = w * 0.3;
      const rightX = w * 0.72;
      const maxLen = Math.max(...titleLines.map((l) => l.length), 1);
      const titleSize = Phaser.Math.Clamp(Math.min(h * 0.12, (w * 0.47) / (maxLen * 0.62)), 30, 82);
      const titleY = Math.max(76, h * 0.2);
      this.titleText.setFontSize(titleSize).setPosition(leftX, titleY);
      if (this.logoImage && this.logoImageReady) {
        const scale = Math.min((w * 0.42) / this.logoImage.width, (h * 0.24) / this.logoImage.height, 1);
        this.logoImage.setDisplaySize(this.logoImage.width * scale, this.logoImage.height * scale);
        this.logoImage.setPosition(leftX, titleY);
      }
      this.titleGlow
        .setPosition(leftX, titleY)
        .setDisplaySize(
          Math.min(w * 0.44, this.titleText.width * 1.3 + 120),
          this.titleText.height * 1.35 + 50
        )
        .setAlpha(0.18);
      this.subtitleText.setPosition(leftX, titleY + this.titleText.height / 2 + 14);

      const btnW = Math.min(360, w * 0.38);
      const btnH = Phaser.Math.Clamp((h * 0.4 - btnGap * 4) / 5, 34, 52);
      const menuTop = Math.max(titleY + this.titleText.height / 2 + 44, h * 0.36);
      for (let i = 0; i < this.menuButtons.length; i++) {
        const entry = this.menuButtons[i];
        entry.w = btnW;
        entry.h = btnH;
        entry.container.setPosition(leftX, menuTop + btnH / 2 + i * (btnH + btnGap));
        entry.container.setSize(btnW, btnH);
        entry.container.input.hitArea.setTo(0, 0, btnW, btnH);
        entry.labelText.setFontSize(Math.min(19, Math.max(14, btnH * 0.38)));
        entry.icon.setDisplaySize(Math.min(20, btnH * 0.42), Math.min(20, btnH * 0.42));
        this.layoutMenuButtonContent(entry);
        this.paintMenuButton(entry, entry.selected);
      }
      this.statusLine.setPosition(leftX, menuTop + 5 * btnH + 4 * btnGap + 20);
      this.statusLine.setFontSize(11);

      // Hero showcase column.
      const pickerTop = Math.max(88, h * 0.17);
      this.pickerLabel.setPosition(rightX, pickerTop);
      const showcaseCy = pickerTop + Math.min(h * 0.34, 210);
      this.showGlow.setPosition(rightX, showcaseCy - 26).setDisplaySize(190, 190);
      this.showShadow.setPosition(rightX, showcaseCy + 2).setDisplaySize(110, 42);
      this.showSprite.setPosition(rightX, showcaseCy + 2).setScale(3.1).setVisible(true);
      this.showGlow.setVisible(true);
      this.showShadow.setVisible(true);

      const cardW = 58;
      const cardH = 54;
      const cardGap = 6;
      const rowW = 4 * cardW + 3 * cardGap;
      const cardsCy = Math.min(h - 140, showcaseCy + 128);
      for (let i = 0; i < this.heroCards.length; i++) {
        const card = this.heroCards[i];
        card.container.setPosition(rightX - rowW / 2 + cardW / 2 + i * (cardW + cardGap), cardsCy);
        card.container.setSize(cardW, cardH);
        card.container.input.hitArea.setTo(0, 0, cardW, cardH);
        card.bg.setSize(cardW, cardH);
        card.img.setPosition(0, -7).setDisplaySize(32, 32);
        card.imgSize = { w: 32, h: 32 };
        card.label.setPosition(0, 18).setFontSize(9.5);
      }
      this.heroInfo.setPosition(rightX, cardsCy + cardH / 2 + 10).setFontSize(12);
      this.hintText.setPosition(leftX, h - 18).setFontSize(11);
    } else {
      // Centered compact layout for portrait phones and short screens.
      const maxLen = Math.max(...titleLines.map((l) => l.length), 1);
      const titleSize = Phaser.Math.Clamp(
        Math.min(w * 0.14, (w - 28) / (maxLen * 0.68), h * 0.11),
        20,
        58
      );
      let titleY = compact ? Math.max(titleSize * (titleLines.length === 2 ? 0.85 : 0.7) + 10, h * 0.09) : Math.max(58, h * 0.12);
      this.titleText.setFontSize(titleSize).setLineSpacing(-Math.round(titleSize * 0.07)).setPosition(w / 2, titleY);
      if (this.logoImage && this.logoImageReady) {
        const scale = Math.min((w * 0.78) / this.logoImage.width, (h * 0.2) / this.logoImage.height, 1);
        this.logoImage.setDisplaySize(this.logoImage.width * scale, this.logoImage.height * scale);
        this.logoImage.setPosition(w / 2, titleY);
      }
      this.titleGlow
        .setPosition(w / 2, titleY)
        .setDisplaySize(Math.min(w * 0.84, this.titleText.width * 1.3 + 80), this.titleText.height * 1.4 + 28)
        .setAlpha(0.16);
      this.subtitleText.setPosition(w / 2, titleY + this.titleText.height / 2 + 10).setFontSize(compact ? 10 : 12);

      const btnW = Math.min(w - 32, compact ? 300 : 340);
      const heroRowH = compact ? 48 : 58;
      const heroInfoH = compact ? 30 : 36;
      const topAfterTitle = titleY + this.titleText.height / 2 + (compact ? 20 : 28);
      const bottomReserve = hintH + 16 + (compact ? 8 : 14) + heroRowH + heroInfoH + 6;
      const menuSpace = Math.max(140, h - topAfterTitle - bottomReserve);
      const btnH = Phaser.Math.Clamp((menuSpace - btnGap * 4) / 5, 26, 48);
      const menuTotal = 5 * btnH + 4 * btnGap;
      const menuTop = topAfterTitle + Math.max(0, (menuSpace - menuTotal) * 0.35);
      for (let i = 0; i < this.menuButtons.length; i++) {
        const entry = this.menuButtons[i];
        entry.w = btnW;
        entry.h = btnH;
        entry.container.setPosition(w / 2, menuTop + btnH / 2 + i * (btnH + btnGap));
        entry.container.setSize(btnW, btnH);
        entry.container.input.hitArea.setTo(0, 0, btnW, btnH);
        entry.labelText.setFontSize(Math.min(18, Math.max(12, btnH * 0.42)));
        entry.icon.setDisplaySize(Math.min(19, btnH * 0.42), Math.min(19, btnH * 0.42));
        this.layoutMenuButtonContent(entry);
        this.paintMenuButton(entry, entry.selected);
      }
      this.statusLine.setPosition(w / 2, menuTop + menuTotal + 11).setFontSize(compact ? 9.5 : 11);

      // Hero picker at the bottom.
      const hintY = h - 12;
      const infoY = hintY - hintH - 4 - heroInfoH + 4;
      const cardsCy = infoY - heroRowH / 2 - 2;
      this.pickerLabel.setPosition(w / 2, cardsCy - heroRowH / 2 - 10).setFontSize(9);
      this.showSprite.setVisible(false);
      this.showShadow.setVisible(false);
      this.showGlow.setVisible(false);
      const cardW = compact ? Math.min(52, (w - 36) / 4) : 58;
      const cardH = heroRowH;
      const cardGap = 5;
      const rowW = 4 * cardW + 3 * cardGap;
      for (let i = 0; i < this.heroCards.length; i++) {
        const card = this.heroCards[i];
        card.container.setPosition(w / 2 - rowW / 2 + cardW / 2 + i * (cardW + cardGap), cardsCy);
        card.container.setSize(cardW, cardH);
        card.container.input.hitArea.setTo(0, 0, cardW, cardH);
        card.bg.setSize(cardW, cardH);
        card.img.setPosition(0, compact ? -6 : -7).setDisplaySize(compact ? 26 : 30, compact ? 26 : 30);
        card.imgSize = { w: compact ? 26 : 30, h: compact ? 26 : 30 };
        card.label.setPosition(0, compact ? 14 : 17).setFontSize(compact ? 8.5 : 9.5);
      }
      this.heroInfo.setPosition(w / 2, infoY).setFontSize(compact ? 10 : 11.5).setOrigin(0.5, 0);
      this.hintText.setPosition(w / 2, hintY).setFontSize(compact ? 9.5 : 11);
    }

    this.hintText.setText(
      this.touch
        ? 'Tap a menu item  ·  Tap a hero to choose'
        : '↑ ↓  Menu   ·   Enter  Select   ·   ← →  Hero   ·   1–4  Pick hero'
    );
    this.statusLine.setVisible(!this.creditsOpen);
    if (this.creditsOpen) this.layoutCredits(gameSize);
    this.toastText.setPosition(w / 2, h - (compact ? 34 : 42));
    if (this.toastText && this.toastTween && this.toastText.alpha > 0) {
      // Keep a visible toast anchored after a resize.
      this.tweens.killTweensOf(this.toastText);
      this.toastText.setAlpha(0);
    }
  }

  layoutMenuButtonContent(entry) {
    const iconSize = entry.icon.displayWidth || 18;
    const gap = 8;
    const total = iconSize + gap + entry.labelText.width;
    const start = -total / 2;
    entry.icon.setPosition(start + iconSize / 2, 0);
    entry.labelText.setOrigin(0, 0.5).setPosition(start + iconSize + gap, 0);
    entry.glow.setPosition(0, 0);
  }

  update(time, delta) {
    tickMusic();
    this.pollGamepad();
    this.animTime += delta;
    const frame = Math.floor(this.animTime / 125) % 4;
    if (frame !== this.heroFrame) {
      this.heroFrame = frame;
      if (this.showSprite && this.heroKeys[frame]) this.showSprite.setTexture(this.heroKeys[frame]);
      for (const card of this.heroCards) {
        const keys = resolveHeroKeys(this.library, card.id, null);
        if (keys[frame] && this.textures.exists(keys[frame])) {
          card.img.setTexture(keys[frame]);
          const size = card.imgSize || { w: 30, h: 30 };
          card.img.setDisplaySize(size.w, size.h);
        }
      }
    }
    // Gentle breathing glow behind the selected menu entry.
    if (this.menuButtons.length) {
      const entry = this.menuButtons[this.menuIndex];
      if (entry && entry.selected) {
        entry.glow.setAlpha(0.24 + 0.1 * Math.sin(time * 0.006));
      }
    }
    if (this.showSprite && this.showSprite.visible) {
      this.showSprite.y += Math.sin(time * 0.004) * 0.05;
    }
  }
}
