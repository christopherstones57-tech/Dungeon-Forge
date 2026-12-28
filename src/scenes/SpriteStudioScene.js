// Sprite Studio: draw a 24×24 pixel sprite across four animation frames with a
// zoomed editing grid, pencil, eraser, fill and eyedropper, a dungeon palette
// plus a custom colour mixer, onion skin, copy/paste, clear and horizontal
// flip, and a live four-frame preview walking on an isometric tile. Sprites are
// saved to the local library, where the level editor picks them up.

import { UI } from '../sprites/palette.js';
import {
  SPRITE_SIZE,
  FRAME_COUNT,
  PIXELS,
  KINDS,
  DUNGEON_COLORS,
  loadLibrary,
  saveLibrary,
  createFrameSet,
  makeId,
  nextSpriteName,
  findSprite,
  ensureSpriteTextures,
  ensureLibraryTextures,
  placementFor,
  drawFrame
} from '../sprites/library.js';
import { haptic } from '../haptics.js';
import { makeButton, drawRoundPanel, bodyStyle, displayStyle } from '../core/ui.js';
import { HERO_BY_ID, heroFrames, findHeroSprite } from '../sprites/heroes.js';
import { stopMusic } from '../core/music.js';

const TOOLS = [
  { id: 'pencil', icon: 'pencil', label: 'Pencil' },
  { id: 'eraser', icon: 'eraser', label: 'Erase' },
  { id: 'fill', icon: 'paint-bucket', label: 'Fill' },
  { id: 'pick', icon: 'pipette', label: 'Pick' }
];

const OPS = [
  { id: 'onion', icon: 'layers', label: 'Onion' },
  { id: 'copy', icon: 'copy', label: 'Copy' },
  { id: 'paste', icon: 'clipboard-paste', label: 'Paste' },
  { id: 'clear', icon: 'trash-2', label: 'Clear' },
  { id: 'flip', icon: 'flip-horizontal', label: 'Flip' }
];

const TOOL_IDS = ['pencil', 'eraser', 'fill', 'pick'];
const MAX_CUSTOM = 4;
const PREVIEW_MS = 135;

// --- Colour helpers ---------------------------------------------------------

function hsvToRgb(h, s, v) {
  const hh = ((((h % 1) + 1) % 1) * 6);
  const i = Math.floor(hh) % 6;
  const f = hh - Math.floor(hh);
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  let r, g, b;
  switch (i) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    default: r = v; g = p; b = q;
  }
  return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
}

function rgbToHsv(color) {
  const r = ((color >> 16) & 255) / 255;
  const g = ((color >> 8) & 255) / 255;
  const b = (color & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

function lerpColor(a, b, t) {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  return (
    (Math.round(ar + (br - ar) * t) << 16) |
    (Math.round(ag + (bg - ag) * t) << 8) |
    Math.round(ab + (bb - ab) * t)
  );
}

/// The shade strip: black through the pure hue to white.
function shadeColor(base, t) {
  if (t < 0.5) return lerpColor(0x000000, base, t * 2);
  return lerpColor(base, 0xffffff, (t - 0.5) * 2);
}

function pointInRect(x, y, r) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

// --- Live frame textures ----------------------------------------------------
// The studio keeps four 24×24 canvas textures that mirror the frames being
// edited, so the preview and the frame thumbnails follow every stroke.

const studioTextures = [];

function ensureStudioTexture(scene, f) {
  const key = `studio-tex-${f}`;
  let entry = studioTextures[f];
  if (entry && scene.textures.exists(key)) return entry;
  const canvas = document.createElement('canvas');
  canvas.width = SPRITE_SIZE;
  canvas.height = SPRITE_SIZE;
  const tex = scene.textures.addCanvas(key, canvas);
  entry = { canvas, ctx: canvas.getContext('2d'), tex };
  studioTextures[f] = entry;
  return entry;
}

export class SpriteStudioScene extends Phaser.Scene {
  constructor() {
    super('Studio');
  }

  init(data) {
    this.from = data?.from === 'Builder' ? 'Builder' : 'Menu';
    this.library = loadLibrary();
    this.frames = createFrameSet();
    this.kind = 'hero';
    this.activeFrame = 0;
    this.tool = 'pencil';
    this.color = DUNGEON_COLORS[7];
    const hsv = rgbToHsv(this.color);
    this.mixHue = hsv.h;
    this.mixShade = hsv.v < 1 ? hsv.v * 0.5 : 0.5 + (1 - hsv.s) * 0.5;
    this.onion = false;
    this.clipboard = null;
    this.customColors = this.library.custom.slice();
    this.spriteId = null;
    this.spriteName = null;
    this.libraryPage = 0;
    this.leaving = false;
    this.drawing = false;
    this.drawPointerId = -1;
    this.lastCell = null;
    this.mixerDrag = null;
    this.previewClock = 0;
    this.previewFrame = -1;
    this.previewTileScale = 1;
    this.previewCenter = null;
    this.cellSize = 0;
    this.editorRect = null;
    this.uiObjects = [];
    this.trackScope = null;
    this.statusTimer = null;
    this.heroId = null;
    this.clearUiRefs();

    if (data?.spriteId) {
      const sprite = findSprite(this.library, data.spriteId);
      if (sprite) {
        this.spriteId = sprite.id;
        this.spriteName = sprite.name;
        this.kind = sprite.kind;
        this.frames = sprite.frames.map((f) => Int32Array.from(f));
      }
    }

    // Opened from a hero card on the title screen: load that hero's own studio
    // sprite, or his built-in frames, and keep the sprite tagged to him.
    if (data?.heroId && HERO_BY_ID[data.heroId]) {
      this.heroId = data.heroId;
      this.kind = 'hero';
      const existing = findHeroSprite(this.library, this.heroId);
      if (existing) {
        this.spriteId = existing.id;
        this.spriteName = existing.name;
        this.frames = existing.frames.map((f) => Int32Array.from(f));
      } else {
        this.spriteId = null;
        this.spriteName = null;
        this.frames = heroFrames(this.heroId);
      }
    }
  }

  clearUiRefs() {
    this.libObjects = null;
    this.libRect = null;
    this.libG = null;
    this.frameG = null;
    this.paletteG = null;
    this.mixG = null;
    this.editorG = null;
    this.topG = null;
    this.previewImage = null;
    this.previewTile = null;
    this.previewShadow = null;
    this.previewPanelG = null;
    this.previewCenter = null;
    this.titleText = null;
    this.statusText = null;
    this.backButton = null;
    this.saveButton = null;
    this.newButton = null;
    this.prevButton = null;
    this.nextButton = null;
    this.emptyLibText = null;
    this.frameThumbs = [];
    this.frameLabels = [];
    this.frameRects = [];
    this.toolButtons = null;
    this.kindButtons = null;
    this.swatchTargets = [];
    this.customTargets = null;
    this.libraryRects = [];
    this.hueRect = null;
    this.shadeRect = null;
  }

  create() {
    this.cameras.main.setBackgroundColor(UI.bg);
    stopMusic();
    ensureLibraryTextures(this, this.library);
    for (let f = 0; f < FRAME_COUNT; f++) ensureStudioTexture(this, f);

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);
    this.input.keyboard.on('keydown-ESC', () => this.goBack());
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
    });

    this.buildUi(this.scale.gameSize);
    this.cameras.main.fadeIn(220, 0, 0, 0);
  }

  // --- UI scaffolding --------------------------------------------------------

  track(obj) {
    this.uiObjects.push(obj);
    if (this.trackScope) this.trackScope.push(obj);
    return obj;
  }

  destroyUi() {
    if (this.statusTimer) {
      this.statusTimer.remove();
      this.statusTimer = null;
    }
    for (const obj of this.uiObjects) {
      if (obj && obj.destroy) obj.destroy();
    }
    this.uiObjects = [];
    this.trackScope = null;
    this.clearUiRefs();
  }

  buildUi(gameSize) {
    this.destroyUi();
    const w = gameSize.width;
    const h = gameSize.height;
    const landscape = w >= h * 1.15 || w >= 720;
    if (landscape) this.buildLandscape(w, h);
    else this.buildPortrait(w, h);

    this.refreshAllFrames();
    this.redrawFrames();
    this.refreshToolButtons();
    this.refreshKindButtons();
    this.refreshPalette();
    this.drawMixer();
    this.updatePreviewPlacement();
    this.setDefaultStatus();
  }

  buildPortrait(w, h) {
    const margin = w < 340 ? 8 : 10;
    const usableW = w - margin * 2;
    const compact = h < 660 || w < 340;
    const gap = compact ? 4 : 6;
    const topH = 44;
    const previewSize = compact ? 74 : 90;
    const frameRowH = Math.max(compact ? 59 : 65, previewSize);
    const toolsH = compact ? 38 : 42;
    const swatchH = compact ? 20 : 24;
    const mixH = compact ? 20 : 24;
    const kindH = 28;
    const libH = compact ? 40 : 44;
    const fixed =
      topH + frameRowH + toolsH + swatchH + mixH + kindH + libH + gap * 6 + 3 + 8;

    const availH = h - fixed;
    const cell = Phaser.Math.Clamp(
      Math.floor(Math.min(usableW, Math.max(180, availH)) / SPRITE_SIZE),
      8,
      18
    );
    const canvasSize = cell * SPRITE_SIZE;
    let y = Math.max(4, Math.round((h - (fixed + canvasSize)) / 2));

    this.buildTopBar(w, topH, margin);
    y += topH + gap;
    this.buildFrameRow(margin, y, usableW, frameRowH);
    y += frameRowH + gap;
    this.placeEditor(Math.round((w - canvasSize) / 2), y, cell);
    y += canvasSize + gap;
    this.buildToolsRow(margin, y, usableW, toolsH);
    y += toolsH + gap;
    this.buildSwatchRow(margin, y, usableW, swatchH);
    y += swatchH + 3;
    this.buildMixerRow(margin, y, usableW, mixH);
    y += mixH + gap;
    this.buildKindRow(margin, y, usableW, kindH);
    y += kindH + gap;
    this.buildLibraryRow(margin, y, usableW, libH);
  }

  buildLandscape(w, h) {
    const margin = 10;
    const gap = 6;
    const topH = 44;
    const availH = h - topH - 12;
    const cell = Phaser.Math.Clamp(
      Math.floor(Math.min(availH, Math.max(232, w * 0.44)) / SPRITE_SIZE),
      8,
      18
    );
    const canvasSize = cell * SPRITE_SIZE;
    this.buildTopBar(w, topH, margin);

    const editorX = margin;
    const editorY = topH + Math.max(6, Math.round((h - topH - canvasSize) / 2));
    this.placeEditor(editorX, editorY, cell);

    const colX = editorX + canvasSize + 12;
    const colW = w - colX - margin;
    const previewSize = 86;
    const frameRowH = Math.max(70, previewSize);
    const toolsH = 42;
    const swatchH = 24;
    const mixH = 24;
    const kindH = 28;
    const libH = 44;
    const colH = frameRowH + toolsH + swatchH + mixH + kindH + libH + gap * 5 + 3;
    let y = topH + Math.max(6, Math.round((availH - colH) / 2));

    this.buildFrameRow(colX, y, colW, frameRowH);
    y += frameRowH + gap;
    this.buildToolsRow(colX, y, colW, toolsH);
    y += toolsH + gap;
    this.buildSwatchRow(colX, y, colW, swatchH);
    y += swatchH + 3;
    this.buildMixerRow(colX, y, colW, mixH);
    y += mixH + gap;
    this.buildKindRow(colX, y, colW, kindH);
    y += kindH + gap;
    this.buildLibraryRow(colX, y, colW, libH);
  }

  placeEditor(x, y, cell) {
    const size = cell * SPRITE_SIZE;
    this.editorRect = { x, y, w: size, h: size };
    this.cellSize = cell;
    this.editorG = this.track(this.add.graphics().setDepth(1000));
    this.redrawEditor();
  }

  /// Small tap-friendly button with an icon above (or beside) a tiny label.
  makeStudioButton(opts) {
    const {
      x,
      y,
      w,
      h,
      icon = null,
      iconSize = 16,
      label = '',
      fontSize = 9,
      labelBelow = false,
      active = false,
      enabled = true,
      onClick = null
    } = opts;

    const container = this.add.container(x, y).setDepth(400000);
    const shadow = this.add.rectangle(0, 3, w, h, 0x04030c, 0.32);
    container.add(shadow);
    const bg = this.add.rectangle(0, 0, w, h, 0x1a1530, 0.92);
    bg.setStrokeStyle(1.2, 0x3a3260, 0.9);
    container.add(bg);
    const sheen = this.add.rectangle(0, -h / 2 + 2, Math.max(2, w - 6), 1, 0xffffff, 0.09);
    container.add(sheen);

    let iconImage = null;
    let text = null;
    if (icon && label) {
      iconImage = this.add.image(0, 0, `icon-${icon}`).setDisplaySize(iconSize, iconSize);
      text = this.add.text(0, 0, label, bodyStyle(fontSize, '#cfc8e2')).setOrigin(0.5);
      container.add(iconImage);
      container.add(text);
      if (labelBelow) {
        iconImage.setPosition(0, -Math.round(h * 0.18));
        text.setPosition(0, Math.round(h * 0.26));
      } else {
        const gap = 4;
        const total = iconSize + gap + text.width;
        iconImage.setPosition(-total / 2 + iconSize / 2, 0);
        text.setOrigin(0, 0.5).setPosition(-total / 2 + iconSize + gap, 0);
      }
    } else if (icon) {
      iconImage = this.add.image(0, 0, `icon-${icon}`).setDisplaySize(iconSize, iconSize);
      container.add(iconImage);
    } else if (label) {
      text = this.add.text(0, 0, label, bodyStyle(fontSize, '#cfc8e2')).setOrigin(0.5);
      container.add(text);
    }

    container.setSize(w, h);
    container.setScrollFactor(0, 0, true);
    // Hit areas are measured from the container's top-left (see makeButton).
    container.setInteractive(new Phaser.Geom.Rectangle(0, 0, w, h), Phaser.Geom.Rectangle.Contains);

    const state = { active: !!active, enabled: !!enabled };
    let pressed = false;
    let hover = false;

    const paint = () => {
      const fill = !state.enabled
        ? 0x120f23
        : state.active
          ? 0x2f2554
          : pressed
            ? 0x110e22
            : hover
              ? 0x231c40
              : 0x1a1530;
      const border = !state.enabled ? 0x2a2540 : state.active ? UI.gold : 0x3a3260;
      bg.setFillStyle(fill, state.enabled ? 0.95 : 0.6);
      bg.setStrokeStyle(state.active ? 1.8 : 1.2, border, state.enabled ? 0.95 : 0.5);
      const sink = pressed && state.enabled ? 1 : 0;
      bg.setY(sink);
      shadow.setAlpha(pressed && state.enabled ? 0.14 : 0.32);
      sheen.setY(sink - h / 2 + 2);
      const tint = !state.enabled ? 0x69638a : state.active ? 0xffe08a : 0xd7d1e8;
      if (iconImage) {
        iconImage.setTint(tint);
        iconImage.setY((iconImage.baseY ?? (iconImage.baseY = iconImage.y)) + sink);
      }
      if (text) {
        text.setColor(state.enabled ? (state.active ? '#ffe08a' : '#cfc8e2') : '#69638a');
        text.setY((text.baseY ?? (text.baseY = text.y)) + sink);
      }
    };

    container.on('pointerover', () => {
      hover = true;
      paint();
    });
    container.on('pointerout', () => {
      hover = false;
      pressed = false;
      paint();
    });
    container.on('pointerdown', (pointer, localX, localY, event) => {
      if (!state.enabled) return;
      if (event && event.stopPropagation) event.stopPropagation();
      pressed = true;
      paint();
      haptic('tick');
      if (onClick) onClick(pointer, event);
    });
    container.on('pointerup', () => {
      pressed = false;
      paint();
    });
    paint();
    this.track(container);

    const api = {
      container,
      bg,
      iconImage,
      text,
      setActive(value) {
        state.active = !!value;
        paint();
        return api;
      },
      setEnabled(value) {
        state.enabled = !!value;
        paint();
        return api;
      },
      setLabel(value) {
        if (text) text.setText(value);
        return api;
      }
    };
    return api;
  }

  // --- Rows ------------------------------------------------------------------

  buildTopBar(w, topH, margin) {
    const g = this.track(this.add.graphics().setDepth(300000));
    g.fillStyle(0x0d0a1c, 0.96);
    g.fillRect(0, 0, w, topH);
    g.lineStyle(1, UI.border, 0.85);
    g.lineBetween(0, topH, w, topH);
    this.topG = g;

    const cy = topH / 2;
    this.backButton = this.track(
      makeButton(this, {
        x: margin + 21,
        y: cy,
        w: 42,
        h: 38,
        icon: 'arrow-left',
        iconSize: 20,
        variant: 'ghost',
        onClick: () => this.goBack()
      })
    );

    let x = margin + 42 + 8;
    const titleStr = w < 420 ? 'STUDIO' : 'SPRITE STUDIO';
    const titleSize = w < 420 ? 16 : w < 700 ? 20 : 22;
    this.titleText = this.track(
      this.add
        .text(x, cy, titleStr, {
          ...displayStyle(titleSize, '#ffe08a'),
          stroke: '#24132f',
          strokeThickness: 3
        })
        .setOrigin(0, 0.5)
        .setDepth(300020)
    );
    x += this.titleText.width + 10;

    const saveW = w < 360 ? 86 : 98;
    const saveX = w - margin - saveW / 2;
    this.saveButton = this.track(
      makeButton(this, {
        x: saveX,
        y: cy,
        w: saveW,
        h: 38,
        label: 'Save',
        icon: 'save',
        iconSize: 17,
        variant: 'primary',
        fontSize: 14,
        onClick: () => this.saveCurrent()
      })
    );

    const statusRight = saveX - saveW / 2 - 8;
    const statusW = statusRight - x;
    this.statusText = this.track(
      this.add
        .text(x + Math.max(0, statusW), cy, '', bodyStyle(12, '#bdb6d6', { align: 'right' }))
        .setOrigin(1, 0.5)
        .setDepth(300020)
    );
    if (statusW < 34) this.statusText.setVisible(false);
  }

  buildFrameRow(x, y, width, rowH) {
    const gap = 6;
    const previewSize = Math.min(rowH, Math.max(70, rowH - 4));
    const thumbsAvail = width - previewSize - 10;
    const thumb = Phaser.Math.Clamp(
      Math.min(Math.floor((thumbsAvail - gap * 3) / 4), rowH - 22),
      20,
      56
    );
    const blockH = thumb + 22;
    const frameStartY = y + Math.max(0, (rowH - blockH) / 2);

    this.frameG = this.track(this.add.graphics().setDepth(500));
    this.frameThumbs = [];
    this.frameLabels = [];
    this.frameRects = [];
    for (let f = 0; f < FRAME_COUNT; f++) {
      const cx = x + f * (thumb + gap) + thumb / 2;
      const cy = frameStartY + thumb / 2;
      const img = this.track(
        this.add
          .image(cx, cy, `studio-tex-${f}`)
          .setDisplaySize(thumb, thumb)
          .setDepth(510)
      );
      this.frameThumbs.push(img);
      this.frameRects.push({ x: cx - thumb / 2, y: cy - thumb / 2, w: thumb, h: thumb });
      this.frameLabels.push(
        this.track(
          this.add
            .text(cx, frameStartY + thumb + 13, `Frame ${f + 1}`, bodyStyle(10, '#b9b2d2'))
            .setOrigin(0.5)
            .setDepth(510)
        )
      );
    }

    // Preview panel on the right of the row: the four-frame cycle on a tile.
    const px = x + width - previewSize;
    const py = y + (rowH - previewSize) / 2;
    this.previewPanelG = this.track(this.add.graphics().setDepth(500));
    drawRoundPanel(this.previewPanelG, px, py, previewSize, previewSize, {
      fill: 0x110d22,
      alpha: 0.95,
      border: UI.border,
      radius: 12
    });
    const pcx = px + previewSize / 2;
    const pcy = py + previewSize * 0.66;
    const tileScale = (previewSize * 0.84) / 64;
    this.previewTileScale = tileScale;
    this.previewCenter = { x: pcx, y: pcy };
    this.previewTile = this.track(
      this.add
        .image(pcx, pcy, 'tile-stone-0')
        .setDisplaySize(64 * tileScale, 32 * tileScale)
        .setDepth(505)
    );
    this.previewShadow = this.track(
      this.add.image(pcx, pcy + 3 * tileScale, 'fx-shadow').setDepth(506).setAlpha(0.5)
    );
    const startFrame = Math.max(0, this.previewFrame);
    this.previewImage = this.track(
      this.add
        .image(pcx, pcy, `studio-tex-${startFrame}`)
        .setOrigin(0.5, 1)
        .setDepth(510)
    );
  }

  buildToolsRow(x, y, width, height) {
    const entries = [...TOOLS, ...OPS];
    const gap = 4;
    const bw = Math.floor((width - gap * (entries.length - 1)) / entries.length);
    this.toolButtons = new Map();
    let bx = x;
    for (const entry of entries) {
      const api = this.makeStudioButton({
        x: bx + bw / 2,
        y: y + height / 2,
        w: bw,
        h: height,
        icon: entry.icon,
        iconSize: height >= 42 ? 17 : 15,
        label: entry.label,
        fontSize: 9,
        labelBelow: true,
        onClick: () => this.onToolButton(entry.id)
      });
      this.toolButtons.set(entry.id, api);
      bx += bw + gap;
    }
  }

  buildSwatchRow(x, y, width, height) {
    this.paletteG = this.track(this.add.graphics().setDepth(500));
    this.swatchTargets = [];
    const n = DUNGEON_COLORS.length;
    const gap = 3;
    const size = Math.min(height, Math.floor((width - gap * (n - 1)) / n));
    const total = n * size + gap * (n - 1);
    const startX = x + Math.round((width - total) / 2);
    const top = y + (height - size) / 2;
    for (let i = 0; i < n; i++) {
      this.swatchTargets.push({
        x: startX + i * (size + gap),
        y: top,
        w: size,
        h: size,
        color: DUNGEON_COLORS[i]
      });
    }
    this.refreshPalette();
  }

  buildMixerRow(x, y, width, height) {
    this.mixG = this.track(this.add.graphics().setDepth(500));
    const slot = height;
    const gap = 4;
    const slotW = MAX_CUSTOM * slot + (MAX_CUSTOM - 1) * gap;
    const stripGap = 6;
    const stripsW = Math.max(120, width - slotW - 10 - stripGap);
    const hueW = Math.floor((stripsW - stripGap) / 2);
    const shadeW = stripsW - hueW - stripGap;

    this.customTargets = [];
    for (let i = 0; i < MAX_CUSTOM; i++) {
      this.customTargets.push({
        x: x + i * (slot + gap),
        y: y + (height - slot) / 2,
        w: slot,
        h: slot,
        index: i
      });
    }

    const hx = x + slotW + 10;
    const sy = y + (height - slot) / 2;
    this.hueRect = { x: hx, y: sy, w: hueW, h: slot };
    this.shadeRect = { x: hx + hueW + stripGap, y: sy, w: shadeW, h: slot };

    this.drawMixer();
    this.refreshPalette();
  }

  buildKindRow(x, y, width, height) {
    // Editing a hero's own sprite locks the kind to Hero and says so instead
    // of offering the other kinds.
    if (this.heroId) {
      const def = HERO_BY_ID[this.heroId];
      this.track(
        this.add
          .text(x + width / 2, y + height / 2, `Editing ${def.name} — hero sprite`, bodyStyle(12, '#ffe08a'))
          .setOrigin(0.5)
          .setDepth(400000)
      );
      this.kindButtons = new Map();
      return;
    }
    const gap = 6;
    const bw = Math.floor((width - gap * (KINDS.length - 1)) / KINDS.length);
    this.kindButtons = new Map();
    for (let i = 0; i < KINDS.length; i++) {
      const kind = KINDS[i];
      const api = this.makeStudioButton({
        x: x + i * (bw + gap) + bw / 2,
        y: y + height / 2,
        w: bw,
        h: height,
        icon: kind.icon,
        iconSize: 14,
        label: kind.label,
        fontSize: 11,
        labelBelow: false,
        onClick: () => this.setKind(kind.id)
      });
      this.kindButtons.set(kind.id, api);
    }
  }

  buildLibraryRow(x, y, width, height) {
    this.libRect = { x, y, width, height };
    this.renderLibraryRow();
  }

  renderLibraryRow() {
    if (!this.libRect) return;
    const { x, y, width, height } = this.libRect;
    this.libObjects = [];
    this.trackScope = this.libObjects;

    this.libG = this.track(this.add.graphics().setDepth(500));
    const newW = 48;
    const thumb = Math.min(height, 40);
    const arrowW = 26;
    const arrowH = Math.min(height, 40);
    const itemGap = 6;
    const navReserve = newW + 6 + arrowW + 6 + arrowW * 2 + 6 + 12;
    const perPage = Math.max(1, Math.floor((width - navReserve) / (thumb + itemGap)));
    const total = this.library.sprites.length;
    const pages = Math.max(1, Math.ceil(total / perPage));
    this.libraryPage = Phaser.Math.Clamp(this.libraryPage, 0, pages - 1);

    this.newButton = this.makeStudioButton({
      x: x + newW / 2,
      y: y + height / 2,
      w: newW,
      h: arrowH,
      icon: 'plus',
      iconSize: 15,
      label: 'New',
      fontSize: 9,
      labelBelow: true,
      onClick: () => this.startNew()
    });

    const itemsX = x + newW + 6 + arrowW + 6;
    const itemsY = y + (height - thumb) / 2;
    const start = this.libraryPage * perPage;
    const visible = this.library.sprites.slice(start, start + perPage);
    this.libraryRects = [];
    for (let i = 0; i < visible.length; i++) {
      const sprite = visible[i];
      const ix = itemsX + i * (thumb + itemGap);
      const selected = sprite.id === this.spriteId;
      this.libG.fillStyle(0x1a1530, 0.95);
      this.libG.fillRoundedRect(ix, itemsY, thumb, thumb, 8);
      this.libG.lineStyle(selected ? 2.2 : 1.2, selected ? UI.gold : 0x3a3260, 1);
      this.libG.strokeRoundedRect(ix, itemsY, thumb, thumb, 8);
      this.libG.fillStyle(kindAccent(sprite.kind), 0.9);
      this.libG.fillRect(ix + 7, itemsY + thumb - 5, thumb - 14, 2);
      const inner = thumb - 12;
      this.track(
        this.add
          .image(ix + thumb / 2, itemsY + thumb / 2 - 1, `custom-${sprite.id}-0`)
          .setDisplaySize(inner, inner)
          .setDepth(510)
      );
      this.libraryRects.push({ x: ix, y: itemsY, w: thumb, h: thumb, id: sprite.id });
    }
    if (total === 0) {
      this.emptyLibText = this.track(
        this.add
          .text(itemsX + 4, y + height / 2, 'Saved sprites appear here', bodyStyle(11, '#8f88ab'))
          .setOrigin(0, 0.5)
          .setDepth(510)
      );
    }

    const navX = x + width - arrowW * 2 - 6;
    this.prevButton = this.makeStudioButton({
      x: navX + arrowW / 2,
      y: y + height / 2,
      w: arrowW,
      h: arrowH,
      icon: 'chevron-left',
      iconSize: 16,
      onClick: () => this.turnLibraryPage(-1)
    });
    this.nextButton = this.makeStudioButton({
      x: navX + arrowW + 6 + arrowW / 2,
      y: y + height / 2,
      w: arrowW,
      h: arrowH,
      icon: 'chevron-right',
      iconSize: 16,
      onClick: () => this.turnLibraryPage(1)
    });
    this.prevButton.setEnabled(pages > 1 && this.libraryPage > 0);
    this.nextButton.setEnabled(pages > 1 && this.libraryPage < pages - 1);

    this.trackScope = null;
  }

  refreshLibraryRow() {
    if (!this.libRect) return;
    if (this.libObjects) {
      for (const obj of this.libObjects) {
        const idx = this.uiObjects.indexOf(obj);
        if (idx >= 0) this.uiObjects.splice(idx, 1);
        if (obj && obj.destroy) obj.destroy();
      }
    }
    this.libObjects = null;
    this.renderLibraryRow();
  }

  // --- Drawing surfaces ------------------------------------------------------

  redrawEditor() {
    const g = this.editorG;
    const er = this.editorRect;
    if (!g || !er) return;
    const cs = this.cellSize;
    const size = er.w;
    g.clear();
    g.fillStyle(0x110d22, 1);
    g.fillRect(er.x, er.y, size, size);

    // Checkerboard so transparent pixels read as empty.
    g.fillStyle(0x191430, 1);
    for (let y = 0; y < SPRITE_SIZE; y++) {
      for (let x = 0; x < SPRITE_SIZE; x++) {
        if ((x + y) % 2 === 0) g.fillRect(er.x + x * cs, er.y + y * cs, cs, cs);
      }
    }

    // Onion skin: the previous frame ghosted underneath.
    if (this.onion) {
      const ghost = this.frames[(this.activeFrame + FRAME_COUNT - 1) % FRAME_COUNT];
      for (let y = 0; y < SPRITE_SIZE; y++) {
        for (let x = 0; x < SPRITE_SIZE; x++) {
          const c = ghost[y * SPRITE_SIZE + x];
          if (c < 0) continue;
          g.fillStyle(c, 0.28);
          g.fillRect(er.x + x * cs, er.y + y * cs, cs, cs);
        }
      }
    }

    // The frame being edited.
    const frame = this.frames[this.activeFrame];
    for (let y = 0; y < SPRITE_SIZE; y++) {
      for (let x = 0; x < SPRITE_SIZE; x++) {
        const c = frame[y * SPRITE_SIZE + x];
        if (c < 0) continue;
        g.fillStyle(c, 1);
        g.fillRect(er.x + x * cs, er.y + y * cs, cs, cs);
      }
    }

    // Grid lines and frame.
    g.lineStyle(1, 0xffffff, 0.065);
    for (let i = 1; i < SPRITE_SIZE; i++) {
      g.lineBetween(er.x + i * cs, er.y, er.x + i * cs, er.y + size);
      g.lineBetween(er.x, er.y + i * cs, er.x + size, er.y + i * cs);
    }
    g.lineStyle(2, UI.borderBright, 0.9);
    g.strokeRect(er.x - 1, er.y - 1, size + 2, size + 2);
  }

  redrawFrames() {
    const g = this.frameG;
    if (!g || !this.frameRects) return;
    g.clear();
    for (let f = 0; f < this.frameRects.length; f++) {
      const r = this.frameRects[f];
      const selected = f === this.activeFrame;
      g.fillStyle(0x14101f, 0.95);
      g.fillRoundedRect(r.x - 4, r.y - 4, r.w + 8, r.h + 8, 10);
      g.lineStyle(selected ? 2.2 : 1.2, selected ? UI.gold : 0x3a3260, 1);
      g.strokeRoundedRect(r.x - 4, r.y - 4, r.w + 8, r.h + 8, 10);
      if (this.frameLabels[f]) {
        this.frameLabels[f].setColor(selected ? '#ffe08a' : '#b9b2d2');
      }
    }
  }

  refreshFrameTexture(f) {
    const entry = ensureStudioTexture(this, f);
    entry.ctx.clearRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
    drawFrame(entry.ctx, this.frames[f]);
    entry.tex.refresh();
  }

  refreshAllFrames() {
    for (let f = 0; f < FRAME_COUNT; f++) this.refreshFrameTexture(f);
    this.redrawEditor();
  }

  refreshPalette() {
    const g = this.paletteG;
    if (!g) return;
    g.clear();
    for (const t of this.swatchTargets) {
      g.fillStyle(t.color, 1);
      g.fillRect(t.x, t.y, t.w, t.h);
      const selected = this.color === t.color;
      g.lineStyle(selected ? 2.4 : 1.2, selected ? UI.goldLight : 0x3a3260, 1);
      g.strokeRect(t.x, t.y, t.w, t.h);
    }
    if (!this.customTargets) return;
    for (const t of this.customTargets) {
      const c = this.customColors[t.index];
      if (c === undefined) {
        g.fillStyle(0x14101f, 1);
        g.fillRect(t.x, t.y, t.w, t.h);
        g.lineStyle(1.2, 0x2c2744, 0.9);
        g.strokeRect(t.x, t.y, t.w, t.h);
        continue;
      }
      g.fillStyle(c, 1);
      g.fillRect(t.x, t.y, t.w, t.h);
      const selected = this.color === c;
      g.lineStyle(selected ? 2.4 : 1.2, selected ? UI.goldLight : 0x3a3260, 1);
      g.strokeRect(t.x, t.y, t.w, t.h);
    }
  }

  drawMixer() {
    const g = this.mixG;
    if (!g || !this.hueRect || !this.shadeRect) return;
    g.clear();

    const hSegs = Math.max(24, Math.round(this.hueRect.w / 4));
    for (let i = 0; i < hSegs; i++) {
      const t = i / (hSegs - 1);
      g.fillStyle(hsvToRgb(t, 1, 1), 1);
      g.fillRect(
        this.hueRect.x + (i * this.hueRect.w) / hSegs,
        this.hueRect.y,
        this.hueRect.w / hSegs + 0.6,
        this.hueRect.h
      );
    }
    g.lineStyle(1.2, 0x3a3260, 0.9);
    g.strokeRect(this.hueRect.x, this.hueRect.y, this.hueRect.w, this.hueRect.h);

    const base = hsvToRgb(this.mixHue, 1, 1);
    const sSegs = Math.max(24, Math.round(this.shadeRect.w / 4));
    for (let i = 0; i < sSegs; i++) {
      const t = i / (sSegs - 1);
      g.fillStyle(shadeColor(base, t), 1);
      g.fillRect(
        this.shadeRect.x + (i * this.shadeRect.w) / sSegs,
        this.shadeRect.y,
        this.shadeRect.w / sSegs + 0.6,
        this.shadeRect.h
      );
    }
    g.lineStyle(1.2, 0x3a3260, 0.9);
    g.strokeRect(this.shadeRect.x, this.shadeRect.y, this.shadeRect.w, this.shadeRect.h);

    // Markers showing the current hue and shade.
    g.lineStyle(2, 0xffffff, 0.95);
    const mx = this.hueRect.x + this.mixHue * this.hueRect.w;
    g.lineBetween(mx, this.hueRect.y - 1, mx, this.hueRect.y + this.hueRect.h + 1);
    const sx = this.shadeRect.x + this.mixShade * this.shadeRect.w;
    g.lineBetween(sx, this.shadeRect.y - 1, sx, this.shadeRect.y + this.shadeRect.h + 1);
  }

  updatePreviewPlacement() {
    if (!this.previewImage || !this.previewCenter) return;
    const place = placementFor(this.kind);
    const s = this.previewTileScale;
    this.previewImage.setScale(place.scale * s);
    this.previewImage.setPosition(
      this.previewCenter.x,
      this.previewCenter.y + place.offsetY * s
    );
    if (this.previewShadow) {
      this.previewShadow.setPosition(this.previewCenter.x, this.previewCenter.y + 3 * s);
      this.previewShadow.setDisplaySize(18 * place.scale * s, 7 * place.scale * s);
    }
  }

  refreshToolButtons() {
    if (!this.toolButtons) return;
    for (const [id, api] of this.toolButtons) {
      if (TOOL_IDS.includes(id)) api.setActive(this.tool === id);
      else if (id === 'onion') api.setActive(this.onion);
      else if (id === 'paste') api.setEnabled(!!this.clipboard);
    }
  }

  refreshKindButtons() {
    if (!this.kindButtons) return;
    for (const [id, api] of this.kindButtons) api.setActive(this.kind === id);
  }

  setStatus(text) {
    if (this.statusText && this.statusText.active) this.statusText.setText(text);
  }

  setDefaultStatus() {
    if (this.spriteName) {
      this.setStatus(this.spriteName);
    } else if (this.heroId && HERO_BY_ID[this.heroId]) {
      this.setStatus(HERO_BY_ID[this.heroId].name);
    } else {
      this.setStatus('New sprite');
    }
  }

  flashStatus(text) {
    if (this.statusTimer) {
      this.statusTimer.remove();
      this.statusTimer = null;
    }
    this.setStatus(text);
    this.statusTimer = this.time.delayedCall(1500, () => {
      this.statusTimer = null;
      this.setDefaultStatus();
    });
  }

  // --- Tools and frame operations --------------------------------------------

  onToolButton(id) {
    if (TOOL_IDS.includes(id)) {
      this.setTool(id);
      return;
    }
    if (id === 'onion') {
      this.onion = !this.onion;
      this.redrawEditor();
      this.refreshToolButtons();
      return;
    }
    if (id === 'copy') this.copyFrame();
    else if (id === 'paste') this.pasteFrame();
    else if (id === 'clear') this.clearFrame();
    else if (id === 'flip') this.flipFrame();
  }

  setTool(id) {
    if (this.tool === id) return;
    this.tool = id;
    this.refreshToolButtons();
  }

  copyFrame() {
    this.clipboard = Int32Array.from(this.frames[this.activeFrame]);
    this.refreshToolButtons();
    this.flashStatus('Frame copied');
  }

  pasteFrame() {
    if (!this.clipboard) return;
    this.frames[this.activeFrame] = Int32Array.from(this.clipboard);
    this.refreshFrameTexture(this.activeFrame);
    this.redrawEditor();
    this.flashStatus('Frame pasted');
  }

  clearFrame() {
    this.frames[this.activeFrame].fill(-1);
    this.refreshFrameTexture(this.activeFrame);
    this.redrawEditor();
    this.flashStatus('Frame cleared');
  }

  flipFrame() {
    const frame = this.frames[this.activeFrame];
    for (let y = 0; y < SPRITE_SIZE; y++) {
      for (let x = 0; x < Math.floor(SPRITE_SIZE / 2); x++) {
        const a = y * SPRITE_SIZE + x;
        const b = y * SPRITE_SIZE + (SPRITE_SIZE - 1 - x);
        const tmp = frame[a];
        frame[a] = frame[b];
        frame[b] = tmp;
      }
    }
    this.refreshFrameTexture(this.activeFrame);
    this.redrawEditor();
    this.flashStatus('Flipped');
  }

  setKind(kind) {
    if (this.heroId) return;
    if (this.kind === kind) return;
    this.kind = kind;
    this.refreshKindButtons();
    this.updatePreviewPlacement();
  }

  setActiveFrame(f) {
    if (f === this.activeFrame) return;
    this.activeFrame = f;
    this.redrawEditor();
    this.redrawFrames();
  }

  selectColor(color) {
    this.color = color;
    if (!DUNGEON_COLORS.includes(color)) {
      const hsv = rgbToHsv(color);
      this.mixHue = hsv.h;
      this.mixShade = hsv.v < 1 ? hsv.v * 0.5 : 0.5 + (1 - hsv.s) * 0.5;
      this.drawMixer();
    }
    this.refreshPalette();
  }

  // --- Library ---------------------------------------------------------------

  saveCurrent() {
    let sprite = findSprite(this.library, this.spriteId);
    if (!sprite) {
      let name = nextSpriteName(this.library, this.kind);
      if (this.heroId && HERO_BY_ID[this.heroId]) {
        const heroDef = HERO_BY_ID[this.heroId];
        const used = new Set(this.library.sprites.map((s) => s.name));
        let candidate = heroDef.name;
        let n = 2;
        while (used.has(candidate)) candidate = `${heroDef.name} ${n++}`;
        name = candidate;
      }
      sprite = {
        id: makeId(),
        name,
        kind: this.kind,
        hero: this.heroId || null,
        frames: []
      };
      this.library.sprites.push(sprite);
      this.spriteId = sprite.id;
      this.spriteName = sprite.name;
    }
    sprite.kind = this.kind;
    if (this.heroId) {
      // One sprite per hero: a newly saved one takes over the tag.
      for (const other of this.library.sprites) {
        if (other !== sprite && other.hero === this.heroId) other.hero = null;
      }
      sprite.hero = this.heroId;
    }
    sprite.frames = this.frames.map((f) => Int32Array.from(f));
    ensureSpriteTextures(this, sprite);
    this.library.custom = this.customColors.slice();
    const ok = saveLibrary(this.library);
    this.refreshLibraryRow();
    haptic('impact');
    if (ok) {
      this.flashStatus('Saved');
    } else {
      this.setStatus('Storage off');
    }
  }

  startNew() {
    this.spriteId = null;
    this.spriteName = null;
    if (this.heroId) this.kind = 'hero';
    this.frames = createFrameSet();
    this.activeFrame = 0;
    this.refreshAllFrames();
    this.redrawFrames();
    this.refreshLibraryRow();
    this.setStatus('New sprite');
    haptic('tick');
  }

  loadSprite(id) {
    const sprite = findSprite(this.library, id);
    if (!sprite) return;
    const leaveHeroMode = this.heroId && sprite.hero !== this.heroId;
    this.spriteId = sprite.id;
    this.spriteName = sprite.name;
    this.kind = this.heroId && sprite.hero === this.heroId ? 'hero' : sprite.kind;
    this.frames = sprite.frames.map((f) => Int32Array.from(f));
    this.activeFrame = 0;
    if (leaveHeroMode) {
      this.heroId = null;
      this.buildUi(this.scale.gameSize);
    } else {
      this.refreshAllFrames();
      this.redrawFrames();
      this.refreshKindButtons();
      this.updatePreviewPlacement();
      this.refreshLibraryRow();
      this.setDefaultStatus();
    }
    haptic('tick');
  }

  turnLibraryPage(dir) {
    this.libraryPage += dir;
    this.refreshLibraryRow();
  }

  goBack() {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start(this.from === 'Builder' ? 'Builder' : 'Menu');
  }

  // --- Painting --------------------------------------------------------------

  cellAt(px, py, strict) {
    const er = this.editorRect;
    if (!er || !this.cellSize) return null;
    const cs = this.cellSize;
    let cx = Math.floor((px - er.x) / cs);
    let cy = Math.floor((py - er.y) / cs);
    if (strict) {
      if (cx < 0 || cy < 0 || cx >= SPRITE_SIZE || cy >= SPRITE_SIZE) return null;
    } else {
      cx = Phaser.Math.Clamp(cx, 0, SPRITE_SIZE - 1);
      cy = Phaser.Math.Clamp(cy, 0, SPRITE_SIZE - 1);
    }
    return { x: cx, y: cy };
  }

  setPixel(x, y, value) {
    const frame = this.frames[this.activeFrame];
    const i = y * SPRITE_SIZE + x;
    if (frame[i] === value) return false;
    frame[i] = value;
    return true;
  }

  floodFill(x, y, color) {
    const frame = this.frames[this.activeFrame];
    const target = frame[y * SPRITE_SIZE + x];
    if (target === color) return false;
    const seen = new Uint8Array(PIXELS);
    const stack = [[x, y]];
    let changed = false;
    while (stack.length) {
      const [cx, cy] = stack.pop();
      if (cx < 0 || cy < 0 || cx >= SPRITE_SIZE || cy >= SPRITE_SIZE) continue;
      const i = cy * SPRITE_SIZE + cx;
      if (seen[i]) continue;
      seen[i] = 1;
      if (frame[i] !== target) continue;
      frame[i] = color;
      changed = true;
      stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
    }
    return changed;
  }

  applyToolAt(x, y, first) {
    if (this.tool === 'pencil') return this.setPixel(x, y, this.color);
    if (this.tool === 'eraser') return this.setPixel(x, y, -1);
    if (this.tool === 'fill') {
      if (!first) return false;
      return this.floodFill(x, y, this.color);
    }
    if (this.tool === 'pick') {
      const c = this.frames[this.activeFrame][y * SPRITE_SIZE + x];
      if (c >= 0 && c !== this.color) this.selectColor(c);
      return false;
    }
    return false;
  }

  strokeCells(from, to) {
    let x0 = from.x;
    let y0 = from.y;
    const x1 = to.x;
    const y1 = to.y;
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let guard = 0;
    let changed = false;
    while (guard++ < 64) {
      changed = this.applyToolAt(x0, y0, false) || changed;
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
    return changed;
  }

  commitFrameEdits() {
    this.refreshFrameTexture(this.activeFrame);
    this.redrawEditor();
  }

  // --- Pointer handling ------------------------------------------------------

  onPointerDown(pointer, currentlyOver) {
    if (this.leaving) return;
    if (currentlyOver && currentlyOver.length > 0) return;
    if (this.mixerDrag || this.drawing) return;

    if (this.hueRect && pointInRect(pointer.x, pointer.y, this.hueRect)) {
      this.beginMixerDrag(pointer, 'hue');
      return;
    }
    if (this.shadeRect && pointInRect(pointer.x, pointer.y, this.shadeRect)) {
      this.beginMixerDrag(pointer, 'shade');
      return;
    }
    for (const t of this.swatchTargets) {
      if (pointInRect(pointer.x, pointer.y, t)) {
        this.selectColor(t.color);
        haptic('tick');
        return;
      }
    }
    if (this.customTargets) {
      for (const t of this.customTargets) {
        if (pointInRect(pointer.x, pointer.y, t)) {
          const c = this.customColors[t.index];
          if (c !== undefined) {
            this.selectColor(c);
            haptic('tick');
          }
          return;
        }
      }
    }
    for (let f = 0; f < this.frameRects.length; f++) {
      if (pointInRect(pointer.x, pointer.y, this.frameRects[f])) {
        this.setActiveFrame(f);
        haptic('tick');
        return;
      }
    }
    for (const r of this.libraryRects) {
      if (pointInRect(pointer.x, pointer.y, r)) {
        this.loadSprite(r.id);
        return;
      }
    }

    const cell = this.cellAt(pointer.x, pointer.y, true);
    if (!cell) return;
    this.drawing = true;
    this.drawPointerId = pointer.id;
    this.lastCell = cell;
    const changed = this.applyToolAt(cell.x, cell.y, true);
    if (changed) this.commitFrameEdits();
  }

  onPointerMove(pointer) {
    if (this.leaving) return;
    if (this.mixerDrag && pointer.id === this.mixerDrag.id) {
      if (!pointer.isDown) {
        this.endMixerDrag();
        return;
      }
      this.updateMixerDrag(pointer);
      return;
    }
    if (this.drawing && pointer.id === this.drawPointerId) {
      if (!pointer.isDown) {
        this.endDrawing();
        return;
      }
      const cell = this.cellAt(pointer.x, pointer.y, false);
      if (!cell) return;
      if (this.lastCell && cell.x === this.lastCell.x && cell.y === this.lastCell.y) return;
      if (this.tool === 'pick') {
        this.lastCell = cell;
        this.applyToolAt(cell.x, cell.y, true);
        return;
      }
      const from = this.lastCell || cell;
      const changed = this.strokeCells(from, cell);
      this.lastCell = cell;
      if (changed) this.commitFrameEdits();
    }
  }

  onPointerUp(pointer) {
    if (this.mixerDrag && pointer.id === this.mixerDrag.id) this.endMixerDrag();
    if (this.drawing && pointer.id === this.drawPointerId) this.endDrawing();
  }

  beginMixerDrag(pointer, part) {
    this.mixerDrag = { id: pointer.id, part };
    this.updateMixerDrag(pointer);
  }

  updateMixerDrag(pointer) {
    if (!this.mixerDrag) return;
    const part = this.mixerDrag.part;
    const rect = part === 'hue' ? this.hueRect : this.shadeRect;
    if (!rect) return;
    const t = Phaser.Math.Clamp((pointer.x - rect.x) / rect.w, 0, 1);
    if (part === 'hue') this.mixHue = t;
    else this.mixShade = t;
    this.color = shadeColor(hsvToRgb(this.mixHue, 1, 1), this.mixShade);
    this.drawMixer();
    this.refreshPalette();
  }

  endMixerDrag() {
    this.mixerDrag = null;
    if (!DUNGEON_COLORS.includes(this.color)) {
      this.customColors = [this.color, ...this.customColors.filter((c) => c !== this.color)].slice(
        0,
        MAX_CUSTOM
      );
      this.library.custom = this.customColors.slice();
      saveLibrary(this.library);
      this.refreshPalette();
    }
  }

  endDrawing() {
    this.drawing = false;
    this.drawPointerId = -1;
    this.lastCell = null;
  }

  // --- Frame loop & resize ---------------------------------------------------

  update(time, delta) {
    if (this.leaving) return;
    this.previewClock += delta;
    const f = Math.floor(this.previewClock / PREVIEW_MS) % FRAME_COUNT;
    if (f !== this.previewFrame) {
      this.previewFrame = f;
      if (this.previewImage && this.previewImage.active) {
        this.previewImage.setTexture(`studio-tex-${f}`);
      }
    }
  }

  onResize(gameSize) {
    this.drawing = false;
    this.drawPointerId = -1;
    this.lastCell = null;
    this.mixerDrag = null;
    this.cameras.resize(gameSize.width, gameSize.height);
    this.buildUi(gameSize);
  }
}

function kindAccent(kind) {
  if (kind === 'hero') return 0x2f45b8;
  if (kind === 'enemy') return 0xe45757;
  if (kind === 'prop') return 0x35e08f;
  return 0xf0b23f;
}
