// Shared UI helpers: tactile buttons, panels and text styles used by every
// scene so the title, editor, HUD and result screens feel like one game.

import { UI } from '../sprites/palette.js';
import { haptic } from '../haptics.js';

export const FONT = {
  body: '"Avenir Next", "Segoe UI", system-ui, -apple-system, sans-serif',
  display: 'Georgia, "Times New Roman", serif'
};

/// True on phones and tablets with a finger/stylus as the main pointer.
export function isTouchDevice() {
  return window.matchMedia('(any-pointer: coarse)').matches;
}

export function bodyStyle(fontSize = 15, color = UI.text, extra = {}) {
  return {
    fontFamily: FONT.body,
    fontSize: `${fontSize}px`,
    fontStyle: '600',
    color,
    ...extra
  };
}

export function displayStyle(fontSize = 64, color = UI.text, extra = {}) {
  return {
    fontFamily: FONT.display,
    fontSize: `${fontSize}px`,
    fontStyle: 'bold',
    color,
    ...extra
  };
}

/// Draws a rounded panel on an existing Graphics object (top-left x/y).
export function drawRoundPanel(g, x, y, w, h, opts = {}) {
  const {
    fill = UI.panel,
    alpha = 0.94,
    border = UI.border,
    borderAlpha = 1,
    radius = 16,
    lineWidth = 1.5
  } = opts;
  g.fillStyle(fill, alpha);
  g.fillRoundedRect(x, y, w, h, radius);
  if (borderAlpha > 0) {
    g.lineStyle(lineWidth, border, borderAlpha);
    g.strokeRoundedRect(x, y, w, h, radius);
  }
}

export function addPanel(scene, x, y, w, h, opts = {}) {
  const g = scene.add.graphics();
  drawRoundPanel(g, x, y, w, h, opts);
  return g;
}

/// Soft circular halo behind hero pieces and menu highlights.
export function addGlow(scene, x, y, color, size, alpha = 0.35) {
  return scene.add
    .image(x, y, 'fx-glow')
    .setDisplaySize(size, size)
    .setTint(color)
    .setAlpha(alpha)
    .setBlendMode(Phaser.BlendModes.ADD);
}

const VARIANTS = {
  primary: {
    fill: UI.gold,
    fillHover: 0xffd16b,
    fillDown: 0xd99f35,
    border: UI.goldLight,
    text: '#201526',
    iconTint: 0x201526
  },
  secondary: {
    fill: UI.panelRaised,
    fillHover: 0x2f274f,
    fillDown: 0x161128,
    border: UI.borderBright,
    text: UI.text,
    iconTint: 0xf3efe6
  },
  ghost: {
    fill: 0x171329,
    fillHover: 0x241d40,
    fillDown: 0x100c20,
    border: UI.border,
    text: UI.textDim,
    iconTint: 0xb9b3cf
  },
  danger: {
    fill: 0x3b2030,
    fillHover: 0x4e2a3e,
    fillDown: 0x2b1523,
    border: 0xa5526a,
    text: '#ffd6de',
    iconTint: 0xffc4d0
  }
};

/// A clickable, keyboard-friendly button drawn with Phaser primitives. It is a
/// Container with an explicit centred hit area so it behaves the same with a
/// finger, a mouse pointer and a trackpad.
export function makeButton(scene, opts = {}) {
  const {
    x = 0,
    y = 0,
    w = 170,
    h = 48,
    label = '',
    icon = null,
    iconSize = 22,
    variant = 'secondary',
    fontSize = 16,
    radius = 13,
    onClick = null,
    depth = 500000,
    scrollFactor = 0
  } = opts;

  let style = VARIANTS[variant] || VARIANTS.secondary;

  const container = scene.add.container(x, y);
  container.setSize(w, h);
  container.setDepth(depth);

  const bg = scene.add.rectangle(0, 0, w, h, style.fill, 1);
  bg.setStrokeStyle(1.6, style.border, 0.95);
  container.add(bg);

  const text = label
    ? scene.add
        .text(0, 0, label, bodyStyle(fontSize, style.text))
        .setOrigin(0.5)
    : null;
  if (text) container.add(text);

  const iconImage = icon
    ? scene.add.image(0, 0, `icon-${icon}`).setDisplaySize(iconSize, iconSize).setTint(style.iconTint)
    : null;
  if (iconImage) container.add(iconImage);

  // Container scroll factor is not inherited automatically: propagate it so
  // buttons pinned to the camera stay put while the world camera pans.
  container.setScrollFactor(scrollFactor, scrollFactor, true);

  let pressed = false;
  let bgHover = false;
  let enabled = true;
  let currentVariant = variant;

  const layoutContent = () => {
    if (iconImage && text) {
      const gap = 8;
      const total = iconSize + gap + text.width;
      iconImage.setPosition(-total / 2 + iconSize / 2, 0);
      text.setOrigin(0, 0.5);
      text.setPosition(-total / 2 + iconSize + gap, 0);
    } else if (iconImage) {
      iconImage.setPosition(0, 0);
    } else if (text) {
      text.setOrigin(0.5, 0.5);
      text.setPosition(0, 0);
    }
  };

  const paint = () => {
    const s = VARIANTS[currentVariant] || VARIANTS.secondary;
    const fill = !enabled ? 0x1a1730 : pressed ? s.fillDown : bgHover ? s.fillHover : s.fill;
    const border = !enabled ? 0x322d4c : s.border;
    bg.setFillStyle(fill, enabled ? 1 : 0.55);
    bg.setStrokeStyle(1.6, border, enabled ? 0.95 : 0.5);
    if (text) text.setColor(enabled ? s.text : '#6f6a88');
    if (iconImage) iconImage.setTint(enabled ? s.iconTint : 0x6f6a88);
    container.setAlpha(enabled ? 1 : 0.8);
  };

  layoutContent();
  paint();

  // Phaser normalises the pointer by the container's display origin before
  // testing the hit area, so the rectangle spans (0,0)–(w,h) in local space.
  // A rectangle centred on the origin would only match the bottom-right corner.
  container.setInteractive(new Phaser.Geom.Rectangle(0, 0, w, h), Phaser.Geom.Rectangle.Contains);

  container.on('pointerover', () => {
    bgHover = true;
    paint();
  });
  container.on('pointerout', () => {
    bgHover = false;
    pressed = false;
    paint();
  });
  container.on('pointerdown', (pointer, localX, localY, event) => {
    if (!enabled) return;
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

  container.setEnabled = (value) => {
    enabled = !!value;
    paint();
    return container;
  };
  container.setLabel = (newLabel) => {
    if (text) {
      text.setText(newLabel);
      layoutContent();
    }
    return container;
  };
  container.setVariant = (newVariant) => {
    currentVariant = newVariant;
    const s = VARIANTS[currentVariant] || VARIANTS.secondary;
    if (text) text.setColor(s.text);
    if (iconImage) iconImage.setTint(s.iconTint);
    paint();
    return container;
  };
  container.bg = bg;
  container.labelText = text;
  container.iconImage = iconImage;
  container.buttonWidth = w;
  container.buttonHeight = h;
  container.variantName = variant;

  return container;
}

/// Standard full-screen backdrop used by Menu and Result.
export function addBackdrop(scene) {
  return scene.add.image(0, 0, 'menu-bg').setOrigin(0, 0).setDepth(-1000);
}
