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

/// Draws a tactile rounded panel on an existing Graphics object (top-left x/y):
/// a soft drop shadow, the body, a top sheen and bottom shade line, then the
/// border. Every HUD, builder and studio panel shares this finish.
export function drawRoundPanel(g, x, y, w, h, opts = {}) {
  const {
    fill = UI.panel,
    alpha = 0.94,
    border = UI.border,
    borderAlpha = 1,
    radius = 16,
    lineWidth = 1.5
  } = opts;
  const r = Math.min(radius, w / 2, h / 2);
  // Drop shadow lifts the panel off the board.
  g.fillStyle(0x04030c, 0.32 * alpha);
  g.fillRoundedRect(x, y + 3, w, h, r);
  // Body.
  g.fillStyle(fill, alpha);
  g.fillRoundedRect(x, y, w, h, r);
  // Top sheen and bottom shade give the face a soft bevel.
  if (w > 12 && h > 12) {
    const sheenH = Math.min(12, h * 0.24);
    const sheenR = Math.min(Math.max(2, r - 3), sheenH / 2, (w - 6) / 2);
    g.fillStyle(0xffffff, 0.055);
    g.fillRoundedRect(x + 3, y + 2, w - 6, sheenH, sheenR);
    g.lineStyle(1, 0x000000, 0.24);
    g.beginPath();
    g.moveTo(x + r, y + h - 1.4);
    g.lineTo(x + w - r, y + h - 1.4);
    g.strokePath();
  }
  if (borderAlpha > 0) {
    g.lineStyle(lineWidth, border, borderAlpha);
    g.strokeRoundedRect(x, y, w, h, r);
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
  const cornerRadius = Math.min(radius, w / 2, h / 2);

  const container = scene.add.container(x, y);
  container.setSize(w, h);
  container.setDepth(depth);

  // The button face is drawn with Graphics so it gets real rounded corners,
  // a drop shadow, a soft top sheen and a crisp border.
  const bg = scene.add.graphics();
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
  let pressOffset = 0;

  const layoutContent = () => {
    if (iconImage && text) {
      const gap = 8;
      const total = iconSize + gap + text.width;
      iconImage.setPosition(-total / 2 + iconSize / 2, pressOffset);
      text.setOrigin(0, 0.5);
      text.setPosition(-total / 2 + iconSize + gap, pressOffset);
    } else if (iconImage) {
      iconImage.setPosition(0, pressOffset);
    } else if (text) {
      text.setOrigin(0.5, 0.5);
      text.setPosition(0, pressOffset);
    }
  };

  const paint = () => {
    const s = VARIANTS[currentVariant] || VARIANTS.secondary;
    const fill = !enabled ? 0x1a1730 : pressed ? s.fillDown : bgHover ? s.fillHover : s.fill;
    const border = !enabled ? 0x322d4c : s.border;
    const sink = pressed ? 2 : 0;

    bg.clear();
    // Drop shadow.
    bg.fillStyle(0x04030c, enabled ? 0.38 : 0.18);
    bg.fillRoundedRect(-w / 2, -h / 2 + 3 - sink, w, h, cornerRadius);
    // Body.
    bg.fillStyle(fill, enabled ? 1 : 0.55);
    bg.fillRoundedRect(-w / 2, -h / 2 + sink, w, h, cornerRadius);
    // Top sheen and bottom shade.
    if (!pressed) {
      const sheenH = Math.min(10, h * 0.26);
      const sheenR = Math.min(Math.max(2, cornerRadius - 3), sheenH / 2, (w - 6) / 2);
      bg.fillStyle(0xffffff, enabled ? 0.1 : 0.04);
      bg.fillRoundedRect(-w / 2 + 3, -h / 2 + 2, w - 6, sheenH, sheenR);
      bg.lineStyle(1, 0x000000, 0.22);
      bg.beginPath();
      bg.moveTo(-w / 2 + cornerRadius, h / 2 - 2);
      bg.lineTo(w / 2 - cornerRadius, h / 2 - 2);
      bg.strokePath();
    }
    bg.lineStyle(1.6, border, enabled ? 0.95 : 0.5);
    bg.strokeRoundedRect(-w / 2, -h / 2 + sink, w, h, cornerRadius);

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
    pressOffset = 0;
    layoutContent();
    paint();
  });
  container.on('pointerdown', (pointer, localX, localY, event) => {
    if (!enabled) return;
    if (event && event.stopPropagation) event.stopPropagation();
    pressed = true;
    pressOffset = 1.5;
    layoutContent();
    paint();
    haptic('tick');
    if (onClick) onClick(pointer, event);
  });
  container.on('pointerup', () => {
    pressed = false;
    pressOffset = 0;
    layoutContent();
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
