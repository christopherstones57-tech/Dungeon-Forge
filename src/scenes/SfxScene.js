// The SFX Maker: a built-in sound-effect synthesiser. One effect at a time can
// be tuned — waveform, start and end pitch, duration, vibrato, noise mix and a
// volume envelope — previewed at once, saved and renamed in the local effect
// library, and bound to any game sound event. The library is stored in
// localStorage and exports the same way as the music library.

import { UI } from '../sprites/palette.js';
import {
  makeButton,
  drawRoundPanel,
  bodyStyle,
  displayStyle,
  isTouchDevice
} from '../core/ui.js';
import {
  SFX_EVENTS,
  SFX_EVENT_LABELS,
  WAVEFORMS,
  EFFECT_LIMITS,
  EFFECT_NAME_MAX,
  defaultEffect,
  makeEffectId,
  nextEffectName,
  clampEffectName,
  snapEffectValue,
  loadSfxLibrary,
  saveSfxLibrary,
  previewEffect
} from '../core/sfx.js';
import { stopMusic } from '../core/music.js';
import { haptic } from '../haptics.js';

const KEY_ROWS = ['ABCDEFGHI', 'JKLMNOPQR', 'STUVWXYZ0', '123456789'];

const PARAMS = [
  { key: 'startPitch', label: 'Start pitch', fmt: (v) => `${Math.round(v)} Hz` },
  { key: 'endPitch', label: 'End pitch', fmt: (v) => `${Math.round(v)} Hz` },
  { key: 'duration', label: 'Duration', fmt: (v) => `${v.toFixed(2)} s` },
  { key: 'vibratoDepth', label: 'Vibrato', fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'vibratoRate', label: 'Vib rate', fmt: (v) => `${v.toFixed(1)} Hz` },
  { key: 'noiseMix', label: 'Noise mix', fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'attack', label: 'Attack', fmt: (v) => `${Math.round(v * 1000)} ms` },
  { key: 'decay', label: 'Decay', fmt: (v) => `${Math.round(v * 1000)} ms` },
  { key: 'sustain', label: 'Sustain', fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'release', label: 'Release', fmt: (v) => `${Math.round(v * 1000)} ms` }
].map((p) => ({ ...p, ...EFFECT_LIMITS[p.key] }));

function valueToNorm(def, value) {
  const n = Number(value);
  const v = Math.max(def.min, Math.min(def.max, Number.isFinite(n) ? n : def.min));
  if (def.log) return Math.log(v / def.min) / Math.log(def.max / def.min);
  return (v - def.min) / (def.max - def.min);
}

function normToValue(def, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const v = def.log
    ? def.min * Math.pow(def.max / def.min, clamped)
    : def.min + (def.max - def.min) * clamped;
  return snapEffectValue(def.key, v);
}

function fitLabel(text, maxPx, fontSize) {
  const maxChars = Math.max(4, Math.floor(maxPx / (fontSize * 0.62)));
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1)}…`;
}

export class SfxScene extends Phaser.Scene {
  constructor() {
    super('Sfx');
  }

  create() {
    this.cameras.main.setBackgroundColor(UI.bg);
    this.leaving = false;
    this.touch = isTouchDevice();

    this.library = loadSfxLibrary();
    this.effectIndex = 0;
    this.effect = this.library.effects[0];
    this.eventIndex = 0;
    this.selectedRow = 1;

    this.uiObjects = [];
    this.overlayObjects = [];
    this.nameEditor = null;
    this.nameValueText = null;
    this.params = [];
    this.paramsG = null;
    this.waveButtons = [];
    this.waveRowBg = null;
    this.eventLabel = null;
    this.assignLabel = null;
    this.eventNameW = 0;
    this.assignNameW = 0;
    this.eventPrevButton = null;
    this.eventNextButton = null;
    this.eventPlayButton = null;
    this.assignPrevButton = null;
    this.assignNextButton = null;
    this.bindButton = null;
    this.effectPrevButton = null;
    this.effectNextButton = null;
    this.newEffectButton = null;
    this.effectNameButton = null;
    this.deleteEffectButton = null;
    this.previewButton = null;
    this.hintText = null;
    this.titleText = null;
    this.backButton = null;
    this.saveButton = null;

    this.draggingParam = -1;
    this.dragPointerId = -1;
    this.deleteArmed = false;
    this.deleteTimer = null;
    this.saveTimer = null;
    this.flashMessage = null;
    this.flashTimer = null;
    this.saveState = 'Saved';

    stopMusic();

    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);
    this.input.keyboard.on('keydown', this.onKeyDown, this);
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      if (this.deleteTimer) this.deleteTimer.remove();
      if (this.flashTimer) this.flashTimer.remove();
      if (this.saveTimer) this.saveTimer.remove();
      this.saveNow();
    });

    this.buildUi(this.scale.gameSize);
    this.cameras.main.fadeIn(220, 0, 0, 0);
  }

  // --- UI scaffolding --------------------------------------------------------

  track(obj) {
    this.uiObjects.push(obj);
    return obj;
  }

  destroyUi() {
    for (const obj of this.uiObjects) {
      if (obj && obj.destroy) obj.destroy();
    }
    this.uiObjects = [];
    this.params = [];
    this.paramsG = null;
    this.waveButtons = [];
    this.waveRowBg = null;
    this.eventLabel = null;
    this.assignLabel = null;
    this.eventPrevButton = null;
    this.eventNextButton = null;
    this.eventPlayButton = null;
    this.assignPrevButton = null;
    this.assignNextButton = null;
    this.bindButton = null;
    this.effectPrevButton = null;
    this.effectNextButton = null;
    this.newEffectButton = null;
    this.effectNameButton = null;
    this.deleteEffectButton = null;
    this.previewButton = null;
    this.hintText = null;
    this.titleText = null;
    this.backButton = null;
    this.saveButton = null;
    this.draggingParam = -1;
    this.dragPointerId = -1;
  }

  buildUi(gameSize) {
    this.destroyUi();
    const w = gameSize.width;
    const h = gameSize.height;
    const landscape = w >= h * 1.15 || w >= 720;
    if (landscape) this.buildLandscape(w, h);
    else this.buildPortrait(w, h);
    if (this.nameEditor) this.buildNameOverlay();
    this.refreshAll();
  }

  buildPortrait(w, h) {
    const margin = w < 360 ? 8 : 10;
    const innerW = w - margin * 2;
    const topH = 44;
    this.buildTopBar(w, topH, margin);

    const gap = 5;
    let y = topH + 6;
    const effectH = 36;
    this.buildEffectRow(margin, y, innerW, effectH);
    y += effectH + gap;
    const waveH = 32;
    this.buildWaveRow(margin, y, innerW, waveH);
    y += waveH + gap;
    const previewH = 40;
    this.buildPreviewRow(margin, y, innerW, previewH);
    y += previewH + gap;
    const eventH = 32;
    this.buildEventRow(margin, y, innerW, eventH);
    y += eventH + 4;
    this.buildAssignRow(margin, y, innerW, eventH);
    y += eventH + gap;

    const hintH = 22;
    const hintY = h - hintH - 6;
    this.buildHint(w / 2, hintY + hintH / 2, innerW);

    const paramsH = Math.max(100, hintY - 6 - y);
    this.buildParams(margin, y, innerW, paramsH, true);
  }

  buildLandscape(w, h) {
    const margin = 10;
    const topH = 42;
    this.buildTopBar(w, topH, margin);

    const gap = 10;
    const hintH = 22;
    const hintY = h - hintH - 6;
    const contentTop = topH + 8;
    const contentH = Math.max(100, hintY - 6 - contentTop);
    const minRight = 230;
    const totalW = w - margin * 2 - gap;
    const leftW = Math.max(240, Math.min(Math.floor(totalW * 0.52), totalW - minRight));
    this.buildParams(margin, contentTop, leftW, contentH);

    const rx = margin + leftW + gap;
    const rw = Math.max(180, w - margin - rx);
    let y = contentTop;
    const effectH = 36;
    this.buildEffectRow(rx, y, rw, effectH);
    y += effectH + 8;
    const waveH = 34;
    this.buildWaveRow(rx, y, rw, waveH);
    y += waveH + 8;
    const previewH = 42;
    this.buildPreviewRow(rx, y, rw, previewH);
    y += previewH + 10;
    const eventH = 34;
    this.buildEventRow(rx, y, rw, eventH);
    y += eventH + 6;
    this.buildAssignRow(rx, y, rw, eventH);
    this.buildHint(rx + rw / 2, hintY + hintH / 2, rw);
  }

  /// Small tinted pad button: used for the waveform chips, the keys of the
  /// name editor and the slider rows' selection.
  makePad(opts) {
    const {
      x = 0,
      y = 0,
      w = 40,
      h = 34,
      label = '',
      fontSize = 12,
      active = false,
      color = UI.gold,
      depth = 300030,
      onClick = null
    } = opts;
    const container = this.add.container(x, y).setDepth(depth);
    const shadow = this.add.rectangle(0, 3, w, h, 0x04030c, 0.34);
    container.add(shadow);
    const bg = this.add.rectangle(0, 0, w, h, 0x1a1530, 0.94);
    bg.setStrokeStyle(1.2, 0x3a3260, 0.9);
    container.add(bg);
    const sheen = this.add.rectangle(0, -h / 2 + 2, Math.max(2, w - 6), 1, 0xffffff, 0.1);
    container.add(sheen);
    const text = this.add.text(0, 0, label, bodyStyle(fontSize, '#cfc8e2')).setOrigin(0.5);
    container.add(text);
    container.setSize(w, h);
    container.setScrollFactor(0, 0, true);
    container.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, w, h),
      Phaser.Geom.Rectangle.Contains
    );

    const state = { active: !!active, color, hover: false, pressed: false };
    const paint = () => {
      const fill = state.active ? 0x2c234c : state.pressed ? 0x110e22 : state.hover ? 0x231c40 : 0x1a1530;
      bg.setFillStyle(fill, state.active ? 1 : 0.94);
      bg.setStrokeStyle(
        state.active ? 2 : 1.2,
        state.active ? state.color : 0x3a3260,
        state.active ? 1 : 0.9
      );
      shadow.setAlpha(state.pressed ? 0.16 : 0.34);
      bg.setY(state.pressed ? 1 : 0);
      sheen.setY((state.pressed ? 1 : 0) - h / 2 + 2);
      text.setColor(state.active ? `#${state.color.toString(16).padStart(6, '0')}` : '#cfc8e2');
      text.setY(state.pressed ? 1 : 0);
    };
    container.on('pointerover', () => {
      state.hover = true;
      paint();
    });
    container.on('pointerout', () => {
      state.hover = false;
      state.pressed = false;
      paint();
    });
    container.on('pointerdown', (pointer, localX, localY, event) => {
      if (!container.visible) return;
      if (event && event.stopPropagation) event.stopPropagation();
      state.pressed = true;
      paint();
      haptic('tick');
      if (onClick) onClick(pointer, event);
    });
    container.on('pointerup', () => {
      state.pressed = false;
      paint();
    });
    paint();

    const api = {
      container,
      bg,
      text,
      setActive(value, nextColor) {
        state.active = !!value;
        if (nextColor !== undefined) state.color = nextColor;
        paint();
        return api;
      },
      setLabel(value) {
        text.setText(value);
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
    const titleStr = w < 430 ? 'SFX' : 'SFX MAKER';
    const titleSize = w < 430 ? 17 : w < 700 ? 20 : 22;
    this.titleText = this.track(
      this.add
        .text(margin + 50, cy, titleStr, {
          ...displayStyle(titleSize, '#ffe08a'),
          stroke: '#24132f',
          strokeThickness: 3
        })
        .setOrigin(0, 0.5)
        .setDepth(300020)
    );
    const saveW = w < 360 ? 84 : 96;
    this.saveButton = this.track(
      makeButton(this, {
        x: w - margin - saveW / 2,
        y: cy,
        w: saveW,
        h: 38,
        label: 'Save',
        icon: 'save',
        iconSize: 17,
        variant: 'primary',
        fontSize: 14,
        onClick: () => this.saveNow(true)
      })
    );
  }

  buildEffectRow(x, y, w, h) {
    const gap = 4;
    const arrowW = Math.min(32, Math.floor(w * 0.09));
    const actW = Math.min(34, Math.floor(w * 0.1));
    const nameW = Math.max(60, w - arrowW * 2 - actW * 2 - gap * 4);
    const cy = y + h / 2;
    let bx = x;
    this.effectPrevButton = this.track(
      makeButton(this, {
        x: bx + arrowW / 2,
        y: cy,
        w: arrowW,
        h,
        icon: 'chevron-left',
        iconSize: 18,
        variant: 'ghost',
        onClick: () => this.selectEffect(this.effectIndex - 1)
      })
    );
    bx += arrowW + gap;
    this.effectNameButton = this.track(
      makeButton(this, {
        x: bx + nameW / 2,
        y: cy,
        w: nameW,
        h,
        label: this.effect.name,
        icon: 'pencil',
        iconSize: 14,
        variant: 'secondary',
        fontSize: w < 340 ? 12 : 13,
        onClick: () => this.openNameEditor()
      })
    );
    bx += nameW + gap;
    this.effectNextButton = this.track(
      makeButton(this, {
        x: bx + arrowW / 2,
        y: cy,
        w: arrowW,
        h,
        icon: 'chevron-right',
        iconSize: 18,
        variant: 'ghost',
        onClick: () => this.selectEffect(this.effectIndex + 1)
      })
    );
    bx += arrowW + gap;
    this.newEffectButton = this.track(
      makeButton(this, {
        x: bx + actW / 2,
        y: cy,
        w: actW,
        h,
        icon: 'plus',
        iconSize: 18,
        variant: 'ghost',
        onClick: () => this.newEffect()
      })
    );
    bx += actW + gap;
    this.deleteEffectButton = this.track(
      makeButton(this, {
        x: bx + actW / 2,
        y: cy,
        w: actW,
        h,
        icon: 'trash-2',
        iconSize: 16,
        variant: this.deleteArmed ? 'danger' : 'ghost',
        onClick: () => this.handleDelete()
      })
    );
  }

  buildWaveRow(x, y, w, h) {
    this.waveRowBg = this.track(
      this.add.rectangle(x + w / 2, y + h / 2, w, h, 0x2c234c, 0).setDepth(300005)
    );
    const gap = 4;
    const bw = (w - gap * (WAVEFORMS.length - 1)) / WAVEFORMS.length;
    this.waveButtons = [];
    for (let i = 0; i < WAVEFORMS.length; i++) {
      const wf = WAVEFORMS[i];
      const pad = this.makePad({
        x: x + i * (bw + gap) + bw / 2,
        y: y + h / 2,
        w: bw,
        h: h - 2,
        label: wf.label,
        fontSize: bw < 44 ? 9 : bw < 62 ? 10 : 12,
        active: wf.id === this.effect.wave,
        color: UI.gold,
        onClick: () => this.setWave(wf.id)
      });
      this.track(pad.container);
      this.waveButtons.push({ id: wf.id, pad });
    }
  }

  buildPreviewRow(x, y, w, h) {
    this.previewButton = this.track(
      makeButton(this, {
        x: x + w / 2,
        y: y + h / 2,
        w,
        h: h - 2,
        label: 'Preview',
        icon: 'play',
        iconSize: 18,
        variant: 'primary',
        fontSize: 15,
        onClick: () => this.previewCurrent()
      })
    );
  }

  buildEventRow(x, y, w, h) {
    const cy = y + h / 2;
    const arrowW = Math.min(32, Math.floor(w * 0.09));
    const playW = Math.min(36, Math.floor(w * 0.11));
    const gap = 4;
    const nameW = Math.max(50, w - arrowW * 2 - playW - gap * 3);
    this.eventNameW = nameW;
    let bx = x;
    this.eventPrevButton = this.track(
      makeButton(this, {
        x: bx + arrowW / 2,
        y: cy,
        w: arrowW,
        h,
        icon: 'chevron-left',
        iconSize: 18,
        variant: 'ghost',
        onClick: () => this.cycleEvent(-1)
      })
    );
    bx += arrowW + gap;
    this.eventLabel = this.track(
      this.add
        .text(bx + nameW / 2, cy, '', bodyStyle(w < 340 ? 11 : 13, '#ffe08a'))
        .setOrigin(0.5)
        .setDepth(300020)
    );
    bx += nameW + gap;
    this.eventNextButton = this.track(
      makeButton(this, {
        x: bx + arrowW / 2,
        y: cy,
        w: arrowW,
        h,
        icon: 'chevron-right',
        iconSize: 18,
        variant: 'ghost',
        onClick: () => this.cycleEvent(1)
      })
    );
    bx += arrowW + gap;
    this.eventPlayButton = this.track(
      makeButton(this, {
        x: bx + playW / 2,
        y: cy,
        w: playW,
        h,
        icon: 'volume-2',
        iconSize: 17,
        variant: 'ghost',
        onClick: () => this.previewAssigned()
      })
    );
  }

  buildAssignRow(x, y, w, h) {
    const cy = y + h / 2;
    const arrowW = Math.min(32, Math.floor(w * 0.09));
    const bindW = Math.min(68, Math.floor(w * 0.22));
    const gap = 4;
    const nameW = Math.max(40, w - arrowW * 2 - bindW - gap * 3);
    this.assignNameW = nameW;
    let bx = x;
    this.assignPrevButton = this.track(
      makeButton(this, {
        x: bx + arrowW / 2,
        y: cy,
        w: arrowW,
        h,
        icon: 'chevron-left',
        iconSize: 18,
        variant: 'ghost',
        onClick: () => this.cycleAssignment(-1)
      })
    );
    bx += arrowW + gap;
    this.assignLabel = this.track(
      this.add
        .text(bx + nameW / 2, cy, '', bodyStyle(w < 340 ? 11 : 12, '#f4f1ff'))
        .setOrigin(0.5)
        .setDepth(300020)
    );
    bx += nameW + gap;
    this.assignNextButton = this.track(
      makeButton(this, {
        x: bx + arrowW / 2,
        y: cy,
        w: arrowW,
        h,
        icon: 'chevron-right',
        iconSize: 18,
        variant: 'ghost',
        onClick: () => this.cycleAssignment(1)
      })
    );
    bx += arrowW + gap;
    this.bindButton = this.track(
      makeButton(this, {
        x: bx + bindW / 2,
        y: cy,
        w: bindW,
        h,
        label: 'Bind',
        icon: 'link',
        iconSize: 13,
        variant: 'secondary',
        fontSize: 11,
        onClick: () => this.bindCurrent()
      })
    );
  }

  buildParams(x, y, w, availH, center = false) {
    const rowH = Math.max(16, Math.min(44, Math.floor(availH / PARAMS.length)));
    const blockH = rowH * PARAMS.length;
    const top = center ? y + Math.max(0, Math.floor((availH - blockH) / 2)) : y;
    const labelW = Math.min(96, Math.max(64, Math.round(w * 0.24)));
    const valueW = Math.min(80, Math.max(58, Math.round(w * 0.19)));
    const trackX = x + labelW + 4;
    const trackW = Math.max(40, w - labelW - valueW - 8);
    const fontSize = rowH < 26 ? 10 : rowH < 32 ? 11 : rowH < 40 ? 12 : 14;
    const knobR = rowH < 26 ? 5.5 : rowH < 40 ? 7 : 8;

    this.paramsG = this.track(this.add.graphics().setDepth(300011));
    this.params = [];
    for (let i = 0; i < PARAMS.length; i++) {
      const def = PARAMS[i];
      const cy = Math.round(top + i * rowH + rowH / 2);
      const bg = this.track(
        this.add.rectangle(x + w / 2, cy, w, rowH - 2, 0x2c234c, 0).setDepth(300005)
      );
      const label = this.track(
        this.add
          .text(x + 4, cy, def.label, bodyStyle(fontSize, '#cfc8e2'))
          .setOrigin(0, 0.5)
          .setDepth(300020)
      );
      const value = this.track(
        this.add
          .text(x + w - 2, cy, '', bodyStyle(fontSize, '#ffe08a'))
          .setOrigin(1, 0.5)
          .setDepth(300020)
      );
      const hitW = trackW + 16;
      const hit = this.track(
        this.add
          .rectangle(trackX + trackW / 2, cy, hitW, rowH, 0xffffff, 0.001)
          .setDepth(300013)
          .setInteractive(
            new Phaser.Geom.Rectangle(0, 0, hitW, rowH),
            Phaser.Geom.Rectangle.Contains
          )
      );
      hit.on('pointerdown', (pointer, localX, localY, event) => {
        if (event && event.stopPropagation) event.stopPropagation();
        this.selectedRow = i + 1;
        this.draggingParam = i;
        this.dragPointerId = pointer.id;
        this.setParamFromPointer(i, pointer.x);
        this.refreshSelection();
        haptic('tick');
      });
      this.params.push({
        def,
        index: i + 1,
        bg,
        label,
        value,
        hit,
        trackX,
        trackW,
        cy,
        radius: knobR
      });
    }
    this.refreshSelection();
    this.refreshParams();
  }

  buildHint(cx, cy, wrapW) {
    this.hintText = this.track(
      this.add
        .text(
          cx,
          cy,
          '',
          bodyStyle(11, '#b4adce', { align: 'center', wordWrap: { width: Math.max(120, wrapW) } })
        )
        .setOrigin(0.5)
        .setDepth(300020)
    );
    this.updateHint();
  }

  // --- Refreshing the interface ----------------------------------------------

  refreshAll() {
    this.refreshEffectRow();
    this.refreshWaveButtons();
    this.refreshParams();
    this.refreshEventRow();
    this.refreshSelection();
    this.updateHint();
  }

  refreshEffectRow() {
    if (this.effectNameButton) this.effectNameButton.setLabel(this.effect.name);
    if (this.deleteEffectButton) {
      this.deleteEffectButton.setVariant(this.deleteArmed ? 'danger' : 'ghost');
    }
  }

  refreshWaveButtons() {
    for (const entry of this.waveButtons) {
      entry.pad.setActive(entry.id === this.effect.wave, UI.gold);
    }
  }

  refreshParams() {
    const g = this.paramsG;
    if (!g) return;
    g.clear();
    for (const p of this.params) {
      const raw = Number(this.effect[p.def.key]);
      const value = Number.isFinite(raw) ? raw : p.def.min;
      const norm = valueToNorm(p.def, value);
      g.fillStyle(0x241d44, 1);
      g.fillRoundedRect(p.trackX, p.cy - 4, p.trackW, 8, 4);
      g.lineStyle(1, 0x3a3260, 0.85);
      g.strokeRoundedRect(p.trackX, p.cy - 4, p.trackW, 8, 4);
      const fillW = norm * p.trackW;
      if (fillW > 1) {
        g.fillStyle(UI.gold, 0.9);
        g.fillRoundedRect(p.trackX, p.cy - 4, fillW, 8, 4);
      }
      const kx = p.trackX + fillW;
      g.fillStyle(0xffe08a, 1);
      g.fillCircle(kx, p.cy, p.radius);
      g.lineStyle(1.5, 0x24132f, 0.9);
      g.strokeCircle(kx, p.cy, p.radius);
      p.value.setText(p.def.fmt(value));
    }
  }

  refreshEventRow() {
    const eventId = SFX_EVENTS[this.eventIndex] || SFX_EVENTS[0];
    const label = SFX_EVENT_LABELS[eventId] || eventId;
    const narrow = this.scale.gameSize.width < 340;
    if (this.eventLabel) {
      const size = narrow ? 11 : 13;
      this.eventLabel
        .setFontSize(size)
        .setText(fitLabel(`Event · ${label}`, this.eventNameW || 200, size));
    }
    const assigned = this.assignedEffect();
    if (this.assignLabel) {
      const size = narrow ? 11 : 12;
      this.assignLabel
        .setFontSize(size)
        .setColor(assigned ? '#f4f1ff' : '#8f88aa')
        .setText(fitLabel(`Sound · ${assigned ? assigned.name : 'None'}`, this.assignNameW || 180, size));
    }
  }

  refreshSelection() {
    const count = PARAMS.length + 1;
    this.selectedRow = ((this.selectedRow % count) + count) % count;
    if (this.waveRowBg) {
      const active = this.selectedRow === 0;
      this.waveRowBg.setFillStyle(0x2c234c, active ? 0.3 : 0);
      this.waveRowBg.setStrokeStyle(active ? 1.2 : 1, UI.gold, active ? 0.5 : 0);
    }
    for (let i = 0; i < this.params.length; i++) {
      const p = this.params[i];
      const active = this.selectedRow === i + 1;
      p.bg.setFillStyle(0x2c234c, active ? 0.6 : 0);
      p.bg.setStrokeStyle(active ? 1.2 : 1, UI.gold, active ? 0.55 : 0);
    }
  }

  updateHint() {
    if (!this.hintText || !this.hintText.active) return;
    let base;
    if (this.flashMessage) base = this.flashMessage;
    else if (this.nameEditor) base = 'Type a name, then tap Done';
    else if (this.touch) base = 'Drag sliders · tap Preview · bind to events';
    else base = '↑↓ pick · ←→ tune · Space preview · Esc back';
    this.hintText.setText(`${base}  ·  ${this.saveState}`);
  }

  flash(text) {
    this.flashMessage = text;
    if (this.flashTimer) this.flashTimer.remove();
    this.flashTimer = this.time.delayedCall(1800, () => {
      this.flashTimer = null;
      this.flashMessage = null;
      this.updateHint();
    });
    this.updateHint();
  }

  scheduleSave() {
    this.saveState = 'Saving…';
    if (this.saveTimer) this.saveTimer.remove();
    this.saveTimer = this.time.delayedCall(320, () => {
      this.saveTimer = null;
      this.saveNow();
    });
    this.updateHint();
  }

  saveNow(announce) {
    if (this.saveTimer) {
      this.saveTimer.remove();
      this.saveTimer = null;
    }
    const ok = saveSfxLibrary(this.library);
    this.saveState = ok ? 'Saved' : 'Storage off';
    this.updateHint();
    if (announce) this.flash(ok ? 'Sound saved' : 'Storage unavailable');
    return ok;
  }

  // --- Param editing ---------------------------------------------------------

  setParamFromPointer(index, px) {
    const p = this.params[index];
    if (!p || !this.effect) return;
    const t = (px - p.trackX) / p.trackW;
    const value = normToValue(p.def, t);
    if (this.effect[p.def.key] === value) return;
    this.effect[p.def.key] = value;
    this.refreshParams();
    this.scheduleSave();
  }

  onPointerMove(pointer) {
    if (this.nameEditor || this.draggingParam < 0 || pointer.id !== this.dragPointerId) return;
    this.setParamFromPointer(this.draggingParam, pointer.x);
  }

  onPointerUp(pointer) {
    if (pointer.id !== this.dragPointerId) return;
    this.draggingParam = -1;
    this.dragPointerId = -1;
  }

  moveSelection(delta) {
    const count = PARAMS.length + 1;
    this.selectedRow = (((this.selectedRow + delta) % count) + count) % count;
    this.refreshSelection();
    haptic('tick');
  }

  adjustSelected(dir) {
    if (this.selectedRow === 0) {
      const index = Math.max(0, WAVEFORMS.findIndex((w) => w.id === this.effect.wave));
      const next = WAVEFORMS[(index + dir + WAVEFORMS.length) % WAVEFORMS.length].id;
      this.setWave(next);
      return;
    }
    const p = this.params[this.selectedRow - 1];
    if (!p) return;
    const cur = Number(this.effect[p.def.key]);
    const value = Number.isFinite(cur) ? cur : p.def.min;
    const raw = p.def.log ? value * Math.pow(1.06, dir) : value + p.def.step * dir;
    const next = snapEffectValue(p.def.key, raw);
    if (next === value) return;
    this.effect[p.def.key] = next;
    this.refreshParams();
    this.scheduleSave();
    haptic('tick');
  }

  setWave(id) {
    if (this.effect.wave === id) return;
    this.effect.wave = id;
    this.refreshWaveButtons();
    this.scheduleSave();
    haptic('tick');
  }

  previewCurrent() {
    previewEffect(this.effect);
    haptic('tick');
  }

  // --- Effects, events and assignments ---------------------------------------

  selectEffect(index) {
    const n = this.library.effects.length;
    if (!n) return;
    const next = ((index % n) + n) % n;
    if (next === this.effectIndex) return;
    this.saveNow();
    this.effectIndex = next;
    this.effect = this.library.effects[next];
    this.refreshAll();
    haptic('tick');
  }

  newEffect() {
    this.saveNow();
    const fx = {
      ...this.effect,
      id: makeEffectId(),
      name: nextEffectName(this.library)
    };
    this.library.effects.push(fx);
    this.effectIndex = this.library.effects.length - 1;
    this.effect = fx;
    saveSfxLibrary(this.library);
    this.refreshAll();
    haptic('tick');
    this.flash('New sound — tap its name to rename');
  }

  handleDelete() {
    if (!this.deleteArmed) {
      this.deleteArmed = true;
      if (this.deleteEffectButton) this.deleteEffectButton.setVariant('danger');
      this.flash('Tap delete again to remove this sound');
      if (this.deleteTimer) this.deleteTimer.remove();
      this.deleteTimer = this.time.delayedCall(2600, () => {
        this.deleteTimer = null;
        this.deleteArmed = false;
        this.refreshEffectRow();
        this.updateHint();
      });
      return;
    }
    this.deleteArmed = false;
    if (this.deleteTimer) {
      this.deleteTimer.remove();
      this.deleteTimer = null;
    }
    this.deleteCurrentEffect();
  }

  deleteCurrentEffect() {
    const removed = this.effect;
    const effects = this.library.effects;
    if (effects.length <= 1) {
      const fresh = defaultEffect('Effect 1');
      effects.length = 0;
      effects.push(fresh);
      this.effectIndex = 0;
      this.effect = fresh;
    } else {
      effects.splice(this.effectIndex, 1);
      this.effectIndex = Math.min(this.effectIndex, effects.length - 1);
      this.effect = effects[this.effectIndex];
    }
    for (const event of SFX_EVENTS) {
      if (this.library.assignments[event] === removed.id) this.library.assignments[event] = null;
    }
    saveSfxLibrary(this.library);
    this.refreshAll();
    haptic('impact');
    this.flash(`Removed "${removed.name}"`);
  }

  assignedEffect() {
    const eventId = SFX_EVENTS[this.eventIndex];
    const id = this.library.assignments ? this.library.assignments[eventId] : null;
    if (!id) return null;
    return this.library.effects.find((fx) => fx.id === id) || null;
  }

  cycleEvent(dir) {
    const n = SFX_EVENTS.length;
    this.eventIndex = ((this.eventIndex + dir) % n + n) % n;
    this.refreshEventRow();
    haptic('tick');
  }

  cycleAssignment(dir) {
    const eventId = SFX_EVENTS[this.eventIndex];
    if (!eventId) return;
    const effects = this.library.effects;
    const ids = [null, ...effects.map((fx) => fx.id)];
    const current = this.library.assignments[eventId] || null;
    let at = ids.indexOf(current);
    if (at < 0) at = 0;
    const nextId = ids[(at + dir + ids.length) % ids.length];
    this.library.assignments[eventId] = nextId || null;
    this.scheduleSave();
    this.refreshEventRow();
    haptic('tick');
    const fx = nextId ? effects.find((e) => e.id === nextId) : null;
    if (fx) previewEffect(fx);
  }

  bindCurrent() {
    const eventId = SFX_EVENTS[this.eventIndex];
    if (!eventId) return;
    this.library.assignments[eventId] = this.effect.id;
    this.scheduleSave();
    this.refreshEventRow();
    haptic('tick');
    previewEffect(this.effect);
    const label = SFX_EVENT_LABELS[eventId] || eventId;
    this.flash(`${label} → ${this.effect.name}`);
  }

  previewAssigned() {
    const fx = this.assignedEffect();
    if (!fx) {
      this.flash('No sound assigned to this event');
      return;
    }
    previewEffect(fx);
    haptic('tick');
  }

  // --- Naming an effect ------------------------------------------------------

  openNameEditor() {
    if (this.nameEditor) return;
    this.nameEditor = { value: this.effect.name };
    this.buildNameOverlay();
    this.updateHint();
  }

  closeNameEditor(apply) {
    if (!this.nameEditor) return;
    if (apply) {
      const name = clampEffectName(this.nameEditor.value);
      if (name) this.effect.name = name;
      this.scheduleSave();
      this.refreshEffectRow();
      this.refreshEventRow();
      this.flash(`Named "${this.effect.name}"`);
    }
    this.nameEditor = null;
    this.nameValueText = null;
    for (const obj of this.overlayObjects) {
      if (obj && obj.destroy) obj.destroy();
    }
    this.overlayObjects = [];
    this.updateHint();
  }

  buildNameOverlay() {
    for (const obj of this.overlayObjects) {
      if (obj && obj.destroy) obj.destroy();
    }
    this.overlayObjects = [];
    this.nameValueText = null;
    if (!this.nameEditor) return;
    const w = this.scale.gameSize.width;
    const h = this.scale.gameSize.height;
    const add = (obj) => {
      this.overlayObjects.push(obj);
      return obj;
    };

    const dim = add(this.add.rectangle(w / 2, h / 2, w, h, 0x05040c, 0.68).setDepth(600000));
    dim.setInteractive(new Phaser.Geom.Rectangle(0, 0, w, h), Phaser.Geom.Rectangle.Contains);
    dim.on('pointerdown', (pointer, lx, ly, event) => {
      if (event && event.stopPropagation) event.stopPropagation();
    });

    const panelW = Math.min(w - 20, 400);
    const keyGap = 4;
    const keyW = Math.floor((panelW - 20 - keyGap * 8) / 9);
    const keyH = h < 430 ? 28 : 32;
    const rows = KEY_ROWS.length;
    const padTop = 10;
    const titleH = 22;
    const valueH = 28;
    const bottomH = h < 430 ? 32 : 36;
    const panelH = padTop + titleH + valueH + rows * (keyH + keyGap) + bottomH + padTop;
    const panelX = Math.round((w - panelW) / 2);
    const panelY = Math.round((h - panelH) / 2);

    const g = add(this.add.graphics().setDepth(600010));
    drawRoundPanel(g, panelX, panelY, panelW, panelH, {
      fill: 0x151127,
      alpha: 0.97,
      border: UI.border,
      radius: 16
    });
    add(
      this.add
        .text(w / 2, panelY + padTop + titleH / 2, 'NAME SOUND', {
          ...displayStyle(Math.min(16, keyW + 4), '#ffe08a')
        })
        .setOrigin(0.5)
        .setDepth(600020)
    );
    this.nameValueText = add(
      this.add
        .text(w / 2, panelY + padTop + titleH + valueH / 2, '', bodyStyle(16, '#f4f1ff'))
        .setOrigin(0.5)
        .setDepth(600020)
    );

    const gridW = keyW * 9 + keyGap * 8;
    const gridX = panelX + Math.round((panelW - gridW) / 2);
    const gridY = panelY + padTop + titleH + valueH;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 9; c++) {
        const ch = KEY_ROWS[r][c];
        const cx = gridX + c * (keyW + keyGap) + keyW / 2;
        const cy = gridY + r * (keyH + keyGap) + keyH / 2;
        const pad = this.makePad({
          x: cx,
          y: cy,
          w: keyW,
          h: keyH,
          label: ch,
          fontSize: Math.max(10, Math.min(14, keyW - 16)),
          depth: 600030,
          onClick: () => this.appendNameChar(ch)
        });
        add(pad.container);
      }
    }
    const by = gridY + rows * (keyH + keyGap);
    const smallW = Math.floor((panelW - 20 - keyGap * 2) * 0.26);
    const spaceW = panelW - 20 - smallW * 2 - keyGap * 2;
    const x0 = panelX + 10;
    const cy = by + bottomH / 2;
    const spacePad = this.makePad({
      x: x0 + spaceW / 2,
      y: cy,
      w: spaceW,
      h: bottomH - 4,
      label: 'Space',
      fontSize: 12,
      depth: 600030,
      onClick: () => this.appendNameChar(' ')
    });
    const delPad = this.makePad({
      x: x0 + spaceW + keyGap + smallW / 2,
      y: cy,
      w: smallW,
      h: bottomH - 4,
      label: 'DEL',
      fontSize: 11,
      depth: 600030,
      onClick: () => this.backspaceName()
    });
    const donePad = this.makePad({
      x: x0 + spaceW + smallW + keyGap * 2 + smallW / 2,
      y: cy,
      w: smallW,
      h: bottomH - 4,
      label: 'Done',
      fontSize: 12,
      active: true,
      color: UI.gold,
      depth: 600030,
      onClick: () => this.closeNameEditor(true)
    });
    add(spacePad.container);
    add(delPad.container);
    add(donePad.container);
    this.refreshNameOverlay();
  }

  refreshNameOverlay() {
    if (!this.nameValueText || !this.nameEditor) return;
    const value = this.nameEditor.value;
    this.nameValueText.setText(value ? `${value}_` : '_');
  }

  appendNameChar(ch) {
    if (!this.nameEditor) return;
    if (this.nameEditor.value.length >= EFFECT_NAME_MAX) return;
    this.nameEditor.value = `${this.nameEditor.value}${ch}`.replace(/\s+/g, ' ').replace(/^ /, '');
    this.refreshNameOverlay();
    haptic('tick');
  }

  backspaceName() {
    if (!this.nameEditor) return;
    this.nameEditor.value = this.nameEditor.value.slice(0, -1);
    this.refreshNameOverlay();
    haptic('tick');
  }

  // --- Keyboard, resize and lifecycle ----------------------------------------

  onKeyDown(event) {
    if (this.leaving) return;
    if (this.nameEditor) {
      if (event.key === 'Escape') {
        this.closeNameEditor(false);
        return;
      }
      if (event.key === 'Enter') {
        this.closeNameEditor(true);
        return;
      }
      if (event.key === 'Backspace') {
        if (event.preventDefault) event.preventDefault();
        this.backspaceName();
        return;
      }
      if (event.key === ' ') {
        if (event.preventDefault) event.preventDefault();
        this.appendNameChar(' ');
        return;
      }
      if (/^[a-zA-Z0-9]$/.test(event.key)) this.appendNameChar(event.key.toUpperCase());
      return;
    }
    const code = event.code;
    if (code === 'Escape') {
      this.goBack();
      return;
    }
    if (code === 'Space' || code === 'Enter') {
      if (event.preventDefault) event.preventDefault();
      if (!event.repeat) this.previewCurrent();
      return;
    }
    if (code === 'ArrowUp' || code === 'KeyW') {
      if (event.preventDefault) event.preventDefault();
      this.moveSelection(-1);
      return;
    }
    if (code === 'ArrowDown' || code === 'KeyS') {
      if (event.preventDefault) event.preventDefault();
      this.moveSelection(1);
      return;
    }
    if (code === 'ArrowLeft' || code === 'KeyA') {
      if (event.preventDefault) event.preventDefault();
      this.adjustSelected(-1);
      return;
    }
    if (code === 'ArrowRight' || code === 'KeyD') {
      if (event.preventDefault) event.preventDefault();
      this.adjustSelected(1);
      return;
    }
    if (event.repeat) return;
    if (code === 'BracketLeft') this.cycleEvent(-1);
    else if (code === 'BracketRight') this.cycleEvent(1);
    else if (code === 'Minus') this.cycleAssignment(-1);
    else if (code === 'Equal') this.cycleAssignment(1);
    else if (code === 'KeyB') this.bindCurrent();
  }

  goBack() {
    if (this.leaving) return;
    this.leaving = true;
    this.closeNameEditor(false);
    this.saveNow();
    this.scene.start('Menu');
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    this.buildUi(gameSize);
  }
}
