// Options menu for the standalone game runtime. Four tabs — DISPLAY, AUDIO,
// CONTROLS and GAMEPLAY — expose window mode, resolution, VSync, volume
// sliders and mute, customizable key bindings, sensitivity, controller
// support, difficulty, auto-save and visual preferences. Every change is
// saved automatically; APPLY commits and applies display settings, RESET TO
// DEFAULT restores every option, BACK returns to the title or pause menu.

import { UI } from '../sprites/palette.js';
import { makeButton, drawRoundPanel, bodyStyle, displayStyle } from '../core/ui.js';
import { haptic } from '../haptics.js';
import { finishedMeta } from '../core/finished.js';
import {
  DIFFICULTIES,
  DISPLAY_MODES,
  KEY_ACTIONS,
  RESOLUTIONS,
  applyAudioSettings,
  commitSettings,
  defaultSettings,
  difficultyLabel,
  getSettings,
  keyLabel,
  sanitizeSettings
} from '../core/settings.js';
import { currentMusic, loadMusicLibrary, playTheme, tickMusic } from '../core/music.js';

const TABS = [
  { id: 'display', label: 'DISPLAY', icon: 'monitor' },
  { id: 'audio', label: 'AUDIO', icon: 'volume-2' },
  { id: 'controls', label: 'CONTROLS', icon: 'keyboard' },
  { id: 'gameplay', label: 'GAMEPLAY', icon: 'gamepad-2' }
];

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function pct(value) {
  return `${Math.round(value * 100)}%`;
}

export class OptionsScene extends Phaser.Scene {
  constructor() {
    super('Options');
  }

  init(data) {
    this.from = data?.from === 'Pause' ? 'Pause' : 'Title';
    this.tabIndex = 0;
    this.focusIndex = 0;
    this.capturing = null;
    this.dragSlider = null;
    this.leaving = false;
    this.statusMessage = '';
    this.statusOk = false;
  }

  create() {
    this.working = deepClone(getSettings());
    this.leaving = false;
    this.focusIndex = 0;
    this.capturing = null;
    this.dragSlider = null;
    this.statusMessage = '';
    this.statusOk = false;
    // If no theme is playing (for example a title with music turned off), start
    // the menu theme so volume sliders have something to preview.
    if (!currentMusic()) {
      const lib = loadMusicLibrary();
      if (lib.menuThemeId) playTheme(lib.menuThemeId);
    }

    this.cameras.main.setBackgroundColor(0x05040c);
    this.bgDim = this.add.rectangle(0, 0, 100, 100, 0x05040c, 0.9).setOrigin(0, 0).setDepth(0);
    this.inputBlocker = this.add.rectangle(0, 0, 10, 10, 0x000000, 0.001).setOrigin(0, 0).setDepth(1).setInteractive();
    this.inputBlocker.on('pointerdown', (pointer, x, y, event) => {
      if (event && event.stopPropagation) event.stopPropagation();
    });
    this.panelG = this.add.graphics().setDepth(2);
    this.contentG = this.add.graphics().setDepth(4);
    this.uiObjects = [];
    this.tabButtons = [];
    this.rowViews = [];
    this.footerButtons = [];
    this.statusText = null;
    this.titleText = null;
    this.subtitleText = null;

    this.headerTitle = this.add
      .text(0, 0, 'OPTIONS', {
        ...displayStyle(34, '#ffe08a'),
        stroke: '#24132f',
        strokeThickness: 5
      })
      .setOrigin(0.5)
      .setDepth(20);

    this.headerSub = this.add
      .text(0, 0, finishedMeta().gameName, bodyStyle(11, '#a7a1c0'))
      .setOrigin(0.5)
      .setDepth(20);

    this.input.keyboard.on('keydown', this.onKeyDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.off('pointermove', this.onPointerMove, this);
      this.input.off('pointerup', this.onPointerUp, this);
      this.input.off('pointerupoutside', this.onPointerUp, this);
      this.input.keyboard.off('keydown', this.onKeyDown, this);
    });

    this.rebuild();
    this.cameras.main.fadeIn(180, 0, 0, 0);
  }

  // --- Tab + row definitions ---------------------------------------------------

  tabRows() {
    const w = this.working;
    if (this.tabIndex === 0) {
      return [
        {
          type: 'select',
          id: 'mode',
          label: 'Window Mode',
          hint: 'Windowed, Fullscreen or Borderless fullscreen',
          options: DISPLAY_MODES,
          get: () => w.display.mode,
          set: (v) => {
            w.display.mode = v;
          }
        },
        {
          type: 'select',
          id: 'resolution',
          label: 'Resolution',
          hint: 'Windowed size in pixels',
          options: RESOLUTIONS.map((r) => ({ id: r, label: r.replace('x', ' × ') })),
          get: () => w.display.resolution,
          set: (v) => {
            w.display.resolution = v;
          }
        },
        {
          type: 'toggle',
          id: 'vsync',
          label: 'VSync',
          hint: 'Sync frames to the display where supported',
          get: () => w.display.vsync,
          set: (v) => {
            w.display.vsync = v;
          }
        }
      ];
    }
    if (this.tabIndex === 1) {
      return [
        {
          type: 'slider',
          id: 'master',
          label: 'Master Volume',
          min: 0,
          max: 1,
          step: 0.05,
          get: () => w.audio.master,
          set: (v) => {
            w.audio.master = v;
          },
          format: pct
        },
        {
          type: 'slider',
          id: 'music',
          label: 'Music Volume',
          min: 0,
          max: 1,
          step: 0.05,
          get: () => w.audio.music,
          set: (v) => {
            w.audio.music = v;
          },
          format: pct
        },
        {
          type: 'slider',
          id: 'sfx',
          label: 'Sound Effects Volume',
          min: 0,
          max: 1,
          step: 0.05,
          get: () => w.audio.sfx,
          set: (v) => {
            w.audio.sfx = v;
          },
          format: pct
        },
        {
          type: 'toggle',
          id: 'mute',
          label: 'Mute Audio',
          hint: 'Silence music and sound effects',
          get: () => w.audio.mute,
          set: (v) => {
            w.audio.mute = v;
          }
        }
      ];
    }
    if (this.tabIndex === 2) {
      const rows = KEY_ACTIONS.map((action) => ({
        type: 'key',
        id: action.id,
        action: action.id,
        label: action.label,
        hint: 'Select and press a key to rebind'
      }));
      rows.push({
        type: 'slider',
        id: 'sensitivity',
        label: 'Mouse / Touch Sensitivity',
        min: 0.3,
        max: 2.5,
        step: 0.1,
        get: () => w.controls.mouseSensitivity,
        set: (v) => {
          w.controls.mouseSensitivity = v;
        },
        format: (v) => `${Number(v).toFixed(1)}×`
      });
      rows.push({
        type: 'toggle',
        id: 'controller',
        label: 'Controller Support',
        hint: 'Gamepad navigation and gameplay',
        get: () => w.controls.controller,
        set: (v) => {
          w.controls.controller = v;
        }
      });
      return rows;
    }
    return [
      {
        type: 'select',
        id: 'difficulty',
        label: 'Difficulty',
        hint: 'Easy starts with extra hearts; Hard enemies hit harder',
        options: DIFFICULTIES,
        get: () => w.gameplay.difficulty,
        set: (v) => {
          w.gameplay.difficulty = v;
        }
      },
      {
        type: 'toggle',
        id: 'autosave',
        label: 'Auto Save',
        hint: 'Save automatically when changing floors and finding treasure',
        get: () => w.gameplay.autosave,
        set: (v) => {
          w.gameplay.autosave = v;
        }
      },
      {
        type: 'toggle',
        id: 'shake',
        label: 'Screen Shake',
        hint: 'Camera shake on hits and explosions',
        get: () => w.gameplay.screenShake,
        set: (v) => {
          w.gameplay.screenShake = v;
        }
      },
      {
        type: 'toggle',
        id: 'damage',
        label: 'Damage Numbers',
        hint: 'Floating numbers above damage',
        get: () => w.gameplay.damageNumbers,
        set: (v) => {
          w.gameplay.damageNumbers = v;
        }
      }
    ];
  }

  // --- Building the UI ---------------------------------------------------------

  track(obj) {
    this.uiObjects.push(obj);
    return obj;
  }

  clearUi() {
    for (const obj of this.uiObjects) {
      if (obj && obj.destroy) obj.destroy();
    }
    this.uiObjects = [];
    this.tabButtons = [];
    this.rowViews = [];
    this.footerButtons = [];
    this.panelG.clear();
    this.contentG.clear();
  }

  rebuild() {
    this.clearUi();
    this.buildLayout(this.scale.gameSize);
  }

  buildLayout(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;
    this.bgDim.setSize(w, h);
    if (this.inputBlocker) this.inputBlocker.setSize(w, h);
    const compact = h < 560 || w < 440;
    const margin = compact ? 8 : 18;
    const panelW = Math.min(w - margin * 2, compact ? 560 : 640);
    const panelH = h - margin * 2;
    const px = Math.round(w / 2 - panelW / 2);
    const py = margin;
    const innerX = px + (compact ? 14 : 22);
    const innerW = panelW - (compact ? 28 : 44);

    drawRoundPanel(this.panelG, px, py, panelW, panelH, {
      fill: 0x110d22,
      alpha: 0.97,
      border: UI.border,
      radius: 18,
      lineWidth: 1.6
    });
    this.panelG.lineStyle(1, 0xffe08a, 0.18);
    this.panelG.strokeRoundedRect(px + 5, py + 5, panelW - 10, panelH - 10, 14);

    const titleY = py + (compact ? 26 : 34);
    this.headerTitle.setPosition(w / 2, titleY).setFontSize(compact ? 24 : 34);
    this.headerSub
      .setPosition(w / 2, titleY + (compact ? 24 : 32))
      .setFontSize(compact ? 10 : 11);

    // Tab bar.
    const tabY = py + (compact ? 54 : 70);
    const tabW = Math.floor((innerW - (TABS.length - 1) * 6) / TABS.length);
    const tabH = compact ? 32 : 38;
    this.tabButtons = [];
    for (let i = 0; i < TABS.length; i++) {
      const tab = TABS[i];
      const cx = innerX + tabW / 2 + i * (tabW + 6);
      const container = this.track(this.add.container(cx, tabY + tabH / 2).setDepth(10));
      const bg = this.add.graphics();
      container.add(bg);
      const label = this.add
        .text(0, 0, tab.label, bodyStyle(compact ? 10 : 12, '#f3efe6', { letterSpacing: 0.6 }))
        .setOrigin(0.5);
      container.add(label);
      container.setSize(tabW, tabH);
      container.setInteractive(new Phaser.Geom.Rectangle(0, 0, tabW, tabH), Phaser.Geom.Rectangle.Contains);
      container.on('pointerdown', (pointer, lx, ly, event) => {
        if (event && event.stopPropagation) event.stopPropagation();
        if (this.capturing) return;
        this.setTab(i);
      });
      this.tabButtons.push({ container, bg, label, w: tabW, h: tabH });
    }
    this.paintTabs();

    // Content rows.
    const rows = this.tabRows();
    this.rows = rows;
    this.focusIndex = Math.max(0, Math.min(this.focusIndex, rows.length - 1));
    const footerH = compact ? 46 : 58;
    const contentTop = tabY + tabH + (compact ? 8 : 14);
    const contentBottom = py + panelH - footerH - 8;
    const contentH = Math.max(80, contentBottom - contentTop);
    const rowH = Math.min(compact ? 42 : 50, Math.max(30, contentH / rows.length));
    const rowGap = rows.length > 6 ? 3 : compact ? 5 : 8;
    const effectiveRowH = Math.min(rowH - rowGap, compact ? 36 : 42);
    const totalH = rows.length * effectiveRowH + (rows.length - 1) * rowGap;
    let rowY = contentTop + Math.max(0, (contentH - totalH) / 2);

    this.rowViews = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const view = this.buildRow(row, i, innerX, rowY, innerW, effectiveRowH, compact);
      this.rowViews.push(view);
      rowY += effectiveRowH + rowGap;
    }
    this.updateFocusVisual();

    // Footer buttons.
    const footerY = py + panelH - footerH / 2 - 4;
    const btnGap = 6;
    const btnW = Math.min(compact ? 116 : 150, Math.floor((innerW - btnGap * 2) / 3));
    const btnH = compact ? 36 : 42;
    const totalBtnW = btnW * 3 + btnGap * 2;
    const startX = w / 2 - totalBtnW / 2 + btnW / 2;
    const applyBtn = this.track(
      makeButton(this, {
        x: startX,
        y: footerY,
        w: btnW,
        h: btnH,
        label: 'APPLY',
        icon: 'check',
        iconSize: 17,
        variant: 'primary',
        fontSize: compact ? 12 : 14,
        depth: 30,
        onClick: () => this.applySettings()
      })
    );
    const resetBtn = this.track(
      makeButton(this, {
        x: startX + btnW + btnGap,
        y: footerY,
        w: btnW,
        h: btnH,
        label: compact ? 'DEFAULTS' : 'RESET TO DEFAULT',
        icon: 'rotate-ccw',
        iconSize: 16,
        variant: 'secondary',
        fontSize: compact ? 10.5 : 12.5,
        depth: 30,
        onClick: () => this.resetDefaults()
      })
    );
    const backBtn = this.track(
      makeButton(this, {
        x: startX + (btnW + btnGap) * 2,
        y: footerY,
        w: btnW,
        h: btnH,
        label: 'BACK',
        icon: 'arrow-left',
        iconSize: 17,
        variant: 'ghost',
        fontSize: compact ? 12 : 14,
        depth: 30,
        onClick: () => this.goBack()
      })
    );
    this.footerButtons = [applyBtn, resetBtn, backBtn];

    this.statusText = this.track(
      this.add
        .text(w / 2, contentTop - 1, this.statusMessage, {
          ...bodyStyle(10.5, this.statusOk ? '#8dffc0' : '#a7a1c0'),
          align: 'center'
        })
        .setOrigin(0.5, 1)
        .setDepth(35)
        .setVisible(!!this.statusMessage)
    );
    this.elapsedFlash = null;
  }

  paintTabs() {
    for (let i = 0; i < this.tabButtons.length; i++) {
      const { bg, label, w, h } = this.tabButtons[i];
      const active = i === this.tabIndex;
      bg.clear();
      bg.fillStyle(active ? 0x2c234c : 0x171329, active ? 1 : 0.8);
      bg.fillRoundedRect(-w / 2, -h / 2, w, h, 10);
      bg.lineStyle(active ? 2 : 1.2, active ? UI.gold : UI.border, active ? 1 : 0.7);
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 10);
      label.setColor(active ? '#ffe08a' : '#b9b3cf');
    }
  }

  setTab(index) {
    if (this.leaving) return;
    const next = ((index % TABS.length) + TABS.length) % TABS.length;
    if (next === this.tabIndex) return;
    this.tabIndex = next;
    this.focusIndex = 0;
    this.capturing = null;
    haptic('tick');
    this.statusMessage = '';
    this.statusText = null;
    this.rebuild();
  }

  // --- Row builders ------------------------------------------------------------

  buildRow(row, index, x, y, width, height, compact) {
    const container = this.add.container(x, y).setDepth(8);
    this.track(container);
    const bg = this.add.graphics();
    container.add(bg);
    const label = this.add
      .text(14, height / 2, row.label, bodyStyle(compact ? 11.5 : 13.5, '#e9e4f5', { fontStyle: '600' }))
      .setOrigin(0, 0.5);
    container.add(label);
    const view = { row, index, container, bg, label, w: width, h: height, controls: [] };

    bg.clear();
    bg.fillStyle(0x15112a, 0.85);
    bg.fillRoundedRect(0, 0, width, height, 10);
    bg.lineStyle(1.2, UI.border, 0.65);
    bg.strokeRoundedRect(0, 0, width, height, 10);

    const rightW = Math.min(compact ? 190 : 250, Math.max(120, width * 0.5));
    const rightX = width - rightW - 8;
    if (row.type === 'select') {
      const option = row.options.find((o) => o.id === row.get()) || row.options[0];
      const prev = this.track(
        makeButton(this, {
          x: x + rightX + 18,
          y: y + height / 2,
          w: 30,
          h: Math.min(30, height - 8),
          icon: 'chevron-left',
          iconSize: 15,
          variant: 'ghost',
          depth: 12,
          onClick: () => this.cycleSelect(view, -1)
        })
      );
      const next = this.track(
        makeButton(this, {
          x: x + rightX + rightW - 18,
          y: y + height / 2,
          w: 30,
          h: Math.min(30, height - 8),
          icon: 'chevron-right',
          iconSize: 15,
          variant: 'ghost',
          depth: 12,
          onClick: () => this.cycleSelect(view, 1)
        })
      );
      const value = this.add
        .text(rightX + rightW / 2, height / 2, option ? option.label : '', bodyStyle(compact ? 11 : 12.5, '#ffe08a'))
        .setOrigin(0.5);
      container.add(value);
      view.valueText = value;
      view.controls = [prev, next];
    } else if (row.type === 'toggle') {
      const value = row.get();
      const btnW = Math.min(96, rightW - 16);
      const btn = this.track(
        makeButton(this, {
          x: x + rightX + rightW - btnW / 2,
          y: y + height / 2,
          w: btnW,
          h: Math.min(30, height - 8),
          label: value ? 'ON' : 'OFF',
          icon: value ? 'check' : 'x',
          iconSize: 14,
          variant: value ? 'primary' : 'ghost',
          fontSize: compact ? 11 : 12.5,
          depth: 12,
          onClick: () => this.toggleRow(view)
        })
      );
      view.toggleButton = btn;
      view.controls = [btn];
    } else if (row.type === 'slider') {
      const trackW = Math.min(compact ? 140 : 170, rightW - 54);
      const trackH = 10;
      const trackX = rightX + rightW - trackW - 46;
      const trackY = height / 2;
      const trackBg = this.add.graphics();
      container.add(trackBg);
      const valueText = this.add
        .text(rightX + rightW, height / 2, row.format(row.get()), bodyStyle(compact ? 11 : 12, '#ffe08a'))
        .setOrigin(1, 0.5);
      container.add(valueText);
      const zone = this.add
        .rectangle(x + trackX + trackW / 2, y + trackY, trackW + 20, Math.max(28, height - 8), 0xffffff, 0.001)
        .setDepth(14)
        .setInteractive();
      this.track(zone);
      const paint = () => {
        const frac = (row.get() - row.min) / (row.max - row.min);
        trackBg.clear();
        trackBg.fillStyle(0x070611, 0.95);
        trackBg.fillRoundedRect(trackX, trackY - trackH / 2, trackW, trackH, 5);
        const fillW = Math.max(0, trackW * frac);
        if (fillW > 1) {
          trackBg.fillStyle(UI.gold, 1);
          trackBg.fillRoundedRect(trackX, trackY - trackH / 2, Math.max(3, fillW), trackH, 5);
        }
        trackBg.fillStyle(0xfff4d0, 1);
        trackBg.fillCircle(trackX + fillW, trackY, 7);
        trackBg.lineStyle(1.5, 0x241a33, 0.9);
        trackBg.strokeCircle(trackX + fillW, trackY, 7);
        valueText.setText(row.format(row.get()));
      };
      const setFromPointer = (pointer) => {
        const local = pointer.x - x;
        const frac = Phaser.Math.Clamp((local - trackX) / trackW, 0, 1);
        const raw = row.min + frac * (row.max - row.min);
        const snapped = Math.round(raw / row.step) * row.step;
        const value = Math.round(Math.max(row.min, Math.min(row.max, snapped)) * 1000) / 1000;
        if (value !== row.get()) {
          row.set(value);
          this.changed();
          paint();
        }
      };
      zone.on('pointerdown', (pointer, lx, ly, event) => {
        if (event && event.stopPropagation) event.stopPropagation();
        if (this.capturing) return;
        this.dragSlider = { view, trackX, trackW };
        this.setFocus(index);
        setFromPointer(pointer);
      });
      view.paintSlider = paint;
      view.sliderMeta = { trackX, trackW };
      view.controls = [zone];
      paint();
    } else if (row.type === 'key') {
      const btnW = Math.min(150, rightW);
      const btn = this.track(
        makeButton(this, {
          x: x + rightX + rightW - btnW / 2,
          y: y + height / 2,
          w: btnW,
          h: Math.min(30, height - 8),
          label: this.capturing === row.action ? 'Press a key…' : keyLabel(this.working.controls.bindings[row.action]),
          icon: 'keyboard',
          iconSize: 15,
          variant: this.capturing === row.action ? 'primary' : 'secondary',
          fontSize: compact ? 11 : 12.5,
          depth: 12,
          onClick: () => this.startCapture(row.action)
        })
      );
      view.keyButton = btn;
      view.controls = [btn];
    }
    return view;
  }

  cycleSelect(view, dir) {
    if (this.capturing) return;
    const row = view.row;
    const current = row.get();
    let index = row.options.findIndex((o) => o.id === current);
    if (index < 0) index = 0;
    const next = row.options[(index + dir + row.options.length) % row.options.length];
    if (!next) return;
    row.set(next.id);
    view.valueText.setText(next.label);
    this.changed();
    haptic('tick');
  }

  toggleRow(view) {
    if (this.capturing) return;
    const row = view.row;
    const value = !row.get();
    row.set(value);
    if (view.toggleButton) {
      view.toggleButton.setLabel(value ? 'ON' : 'OFF');
      view.toggleButton.setVariant(value ? 'primary' : 'ghost');
      if (view.toggleButton && view.toggleButton.iconImage) {
        const key = value ? 'icon-check' : 'icon-x';
        if (this.textures.exists(key)) {
          view.toggleButton.iconImage.setTexture(key).setDisplaySize(14, 14);
        }
      }
    }
    this.changed();
    haptic('tick');
  }

  startCapture(action) {
    if (this.leaving) return;
    this.capturing = action;
    this.capturingPrior = this.working.controls.bindings[action];
    this.rebuild();
  }

  cancelCapture() {
    if (!this.capturing) return;
    this.capturing = null;
    this.rebuild();
  }

  changed() {
    this.working = sanitizeSettings(this.working);
    // Auto-save every change and apply audio/VSync preferences live.
    commitSettings(this.working).catch(() => {});
    applyAudioSettings();
  }

  // --- Keyboard & pointer ------------------------------------------------------

  onKeyDown(event) {
    if (this.leaving) return;
    if (this.capturing) {
      if (event.preventDefault) event.preventDefault();
      if (event.code === 'Escape') {
        this.cancelCapture();
        return;
      }
      if (event.repeat) return;
      this.working.controls.bindings[this.capturing] = event.code;
      this.capturing = null;
      this.changed();
      this.rebuild();
      haptic('tick');
      return;
    }
    if (event.code === 'Escape' || event.code === 'Backspace') {
      if (event.preventDefault) event.preventDefault();
      this.goBack();
      return;
    }
    if (event.code === 'Tab' || event.code === 'KeyQ' || event.code === 'KeyE') {
      if (event.preventDefault) event.preventDefault();
      const dir = event.code === 'KeyQ' ? -1 : 1;
      this.setTab(this.tabIndex + dir);
      return;
    }
    if (event.code === 'ArrowUp' || event.code === 'KeyW') {
      if (event.preventDefault) event.preventDefault();
      this.setFocus(this.focusIndex - 1);
    } else if (event.code === 'ArrowDown' || event.code === 'KeyS') {
      if (event.preventDefault) event.preventDefault();
      this.setFocus(this.focusIndex + 1);
    } else if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
      if (event.preventDefault) event.preventDefault();
      this.adjustFocused(-1);
    } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
      if (event.preventDefault) event.preventDefault();
      this.adjustFocused(1);
    } else if (event.code === 'Enter' || event.code === 'Space') {
      if (event.preventDefault) event.preventDefault();
      this.activateFocused();
    }
  }

  setFocus(index) {
    if (!this.rows || !this.rows.length) return;
    const count = this.rows.length;
    this.focusIndex = ((index % count) + count) % count;
    this.updateFocusVisual();
  }

  updateFocusVisual() {
    for (let i = 0; i < this.rowViews.length; i++) {
      const view = this.rowViews[i];
      const focused = i === this.focusIndex;
      view.bg.clear();
      view.bg.fillStyle(focused ? 0x1e1838 : 0x15112a, 0.9);
      view.bg.fillRoundedRect(0, 0, view.w, view.h, 10);
      view.bg.lineStyle(focused ? 1.8 : 1.2, focused ? UI.gold : UI.border, focused ? 0.95 : 0.65);
      view.bg.strokeRoundedRect(0, 0, view.w, view.h, 10);
    }
  }

  adjustFocused(dir) {
    const view = this.rowViews[this.focusIndex];
    if (!view) return;
    const row = view.row;
    if (row.type === 'select') this.cycleSelect(view, dir);
    else if (row.type === 'toggle') {
      if (dir > 0) this.toggleRow(view);
    } else if (row.type === 'slider') {
      const step = row.step * (dir > 0 ? 1 : -1);
      const value = Math.round(Math.max(row.min, Math.min(row.max, row.get() + step)) * 1000) / 1000;
      row.set(value);
      this.changed();
      if (view.paintSlider) view.paintSlider();
      haptic('tick');
    } else if (row.type === 'key') {
      this.startCapture(row.action);
    }
  }

  activateFocused() {
    const view = this.rowViews[this.focusIndex];
    if (!view) return;
    const row = view.row;
    if (row.type === 'select') this.cycleSelect(view, 1);
    else if (row.type === 'toggle') this.toggleRow(view);
    else if (row.type === 'key') this.startCapture(row.action);
  }

  onPointerMove(pointer) {
    if (!this.dragSlider || !pointer.isDown) return;
    const { view } = this.dragSlider;
    const row = view.row;
    // Recompute from the row's current on-screen x (width changes on resize).
    const local = pointer.x - view.container.x;
    const { trackX, trackW } = this.dragSlider;
    const frac = Phaser.Math.Clamp((local - trackX) / trackW, 0, 1);
    const raw = row.min + frac * (row.max - row.min);
    const snapped = Math.round(raw / row.step) * row.step;
    const value = Math.round(Math.max(row.min, Math.min(row.max, snapped)) * 1000) / 1000;
    if (value !== row.get()) {
      row.set(value);
      this.changed();
      if (view.paintSlider) view.paintSlider();
    }
  }

  onPointerUp() {
    this.dragSlider = null;
  }

  // --- Footer actions ----------------------------------------------------------

  applySettings() {
    if (this.leaving) return;
    this.working = sanitizeSettings(this.working);
    commitSettings(this.working, { applyDisplay: true, userGesture: true }).catch(() => {});
    this.statusMessage = 'Settings applied and saved.';
    this.statusOk = true;
    if (this.statusText) {
      this.statusText.setText(this.statusMessage).setColor('#8dffc0').setVisible(true);
    }
    haptic('impact');
    // Rebuild once so config-dependent labels settle, keeping the message.
    this.time.delayedCall(1100, () => {
      if (!this.leaving && this.statusText && this.statusMessage.startsWith('Settings applied')) {
        this.statusMessage = '';
        this.statusText.setVisible(false);
      }
    });
  }

  async resetDefaults() {
    if (this.leaving) return;
    this.working = defaultSettings();
    this.capturing = null;
    commitSettings(this.working, { applyDisplay: true, userGesture: true }).catch(() => {});
    applyAudioSettings();
    this.focusIndex = 0;
    this.statusMessage = 'All options reset to their defaults.';
    this.statusOk = true;
    this.rebuild();
    if (this.statusText) {
      this.statusText.setText(this.statusMessage).setColor('#8dffc0').setVisible(true);
    }
    haptic('impact');
  }

  async goBack() {
    if (this.leaving) return;
    this.leaving = true;
    this.capturing = null;
    this.working = sanitizeSettings(this.working);
    try {
      await commitSettings(this.working, { applyDisplay: true, userGesture: true });
    } catch (err) {
      // Even if persisting fails the in-memory options stay applied.
    }
    const from = this.from;
    this.scene.stop();
    if (from === 'Pause') {
      if (this.scene.isPaused('Pause')) this.scene.resume('Pause');
      else if (!this.scene.isActive('Pause')) this.scene.launch('Pause', { playKey: 'Play', fromOptions: true });
    } else if (from === 'Title') {
      if (this.scene.isPaused('Title')) this.scene.resume('Title');
    }
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    if (this.statusMessage) this.statusOk = true;
    this.rebuild();
  }

  update() {
    tickMusic();
    void difficultyLabel;
  }
}
