// Save and Load screen: six slots (an automatic save plus five manual slots)
// with hero, floor, playtime, gold and timestamp summaries. Opened from the
// title screen (load) or the pause menu (save or load). Save files live in the
// Windows user application data folder in the exported executable.

import { UI } from '../sprites/palette.js';
import { makeButton, drawRoundPanel, bodyStyle, displayStyle } from '../core/ui.js';
import { haptic } from '../haptics.js';
import { finishedMeta } from '../core/finished.js';
import {
  AUTO_SLOT,
  MANUAL_SLOT_COUNT,
  deleteGameSlot,
  formatPlayTime,
  formatSaveDate,
  getSaveIndex,
  getSlotInfo,
  listSlots,
  loadGameSlot,
  saveGameSlot,
  slotLabel
} from '../core/saves.js';
import { tickMusic } from '../core/music.js';
import { getSettings } from '../core/settings.js';

export class SaveLoadScene extends Phaser.Scene {
  constructor() {
    super('SaveLoad');
  }

  init(data) {
    this.from = data?.from === 'Title' ? 'Title' : 'Pause';
    this.mode = data?.mode === 'save' ? 'save' : 'load';
    this.focusSlot = 1;
    this.leaving = false;
    this.busy = false;
    this.padPrev = null;
    this.lastTapSlot = -1;
    this.lastTapTime = 0;
    this.toastMessage = '';
    this.toastOk = true;
  }

  create() {
    this.leaving = false;
    this.busy = false;
    this.padPrev = null;
    this.focusSlot = this.mode === 'save' ? (this.focusSlot >= 1 ? this.focusSlot : 1) : 1;
    this.cameras.main.setBackgroundColor(0x05040c);
    this.bgDim = this.add.rectangle(0, 0, 100, 100, 0x05040c, 0.9).setOrigin(0, 0).setDepth(0);
    this.inputBlocker = this.add.rectangle(0, 0, 10, 10, 0x000000, 0.001).setOrigin(0, 0).setDepth(1).setInteractive();
    this.inputBlocker.on('pointerdown', (pointer, x, y, event) => {
      if (event && event.stopPropagation) event.stopPropagation();
    });
    this.panelG = this.add.graphics().setDepth(2);
    this.uiObjects = [];
    this.rowViews = [];
    this.headerTitle = this.add
      .text(0, 0, this.mode === 'save' ? 'SAVE GAME' : 'LOAD GAME', {
        ...displayStyle(32, '#ffe08a'),
        stroke: '#24132f',
        strokeThickness: 5
      })
      .setOrigin(0.5)
      .setDepth(20);
    this.headerSub = this.add
      .text(0, 0, finishedMeta().gameName, bodyStyle(11, '#a7a1c0'))
      .setOrigin(0.5)
      .setDepth(20);
    this.toastText = this.add
      .text(0, 0, '', bodyStyle(12, '#8dffc0'))
      .setOrigin(0.5)
      .setDepth(40)
      .setVisible(false);

    this.input.keyboard.on('keydown', this.onKeyDown, this);
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard.off('keydown', this.onKeyDown, this);
    });

    this.rebuild();
    this.cameras.main.fadeIn(160, 0, 0, 0);
  }

  track(obj) {
    this.uiObjects.push(obj);
    return obj;
  }

  clearUi() {
    for (const obj of this.uiObjects) {
      if (obj && obj.destroy) obj.destroy();
    }
    this.uiObjects = [];
    this.rowViews = [];
    this.panelG.clear();
  }

  rebuild() {
    this.clearUi();
    this.buildLayout(this.scale.gameSize);
  }

  slotSummary(slot, info) {
    if (!info) return 'Empty';
    const m = info.meta || {};
    const floor = `Floor ${(m.floorIndex || 0) + 1}/${m.floorCount || 1}`;
    const parts = [
      m.heroName || 'Hero',
      floor,
      `HP ${m.health ?? 0}/${m.maxHealth ?? 0}`
    ];
    if (m.gold) parts.push(`${m.gold} Ember${m.gold === 1 ? '' : 's'}`);
    if (m.relics) parts.push(`${m.relics} Relic${m.relics === 1 ? '' : 's'}`);
    const line1 = parts.join('  ·  ');
    const time = formatPlayTime(m.elapsed || 0);
    const date = formatSaveDate(info.savedAt);
    const line2 = slot === AUTO_SLOT ? `Automatic save  ·  ${time}  ·  ${date}` : `${time}  ·  ${date}`;
    return `${line1}\n${line2}`;
  }

  buildLayout(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;
    this.bgDim.setSize(w, h);
    if (this.inputBlocker) this.inputBlocker.setSize(w, h);
    const compact = h < 600 || w < 460;
    const margin = compact ? 8 : 18;
    const panelW = Math.min(w - margin * 2, 640);
    const panelH = h - margin * 2;
    const px = Math.round(w / 2 - panelW / 2);
    const py = margin;
    const innerX = px + (compact ? 12 : 22);
    const innerW = panelW - (compact ? 24 : 44);

    drawRoundPanel(this.panelG, px, py, panelW, panelH, {
      fill: 0x110d22,
      alpha: 0.97,
      border: UI.border,
      radius: 18,
      lineWidth: 1.6
    });
    this.panelG.lineStyle(1, 0xffe08a, 0.18);
    this.panelG.strokeRoundedRect(px + 5, py + 5, panelW - 10, panelH - 10, 14);

    this.headerTitle.setPosition(w / 2, py + (compact ? 26 : 34)).setFontSize(compact ? 23 : 32);
    this.headerSub
      .setPosition(w / 2, py + (compact ? 50 : 62))
      .setFontSize(compact ? 10 : 11)
      .setText(finishedMeta().gameName);

    const listTop = py + (compact ? 64 : 82);
    const footerH = compact ? 44 : 54;
    const listBottom = py + panelH - footerH - 4;
    const listH = Math.max(120, listBottom - listTop);
    const slots = listSlots();
    const rowGap = compact ? 4 : 7;
    const rowH = Math.min(compact ? 54 : 66, (listH - rowGap * (slots.length - 1)) / slots.length);
    const totalH = slots.length * rowH + rowGap * (slots.length - 1);
    let y = listTop + Math.max(0, (listH - totalH) / 2);

    this.rowViews = [];
    this.focusableSlots = [];
    for (const entry of slots) {
      const slot = entry.slot;
      const info = getSlotInfo(slot);
      const selected = slot === this.focusSlot;
      const row = { slot, info, y, h: rowH };

      const g = this.track(this.add.graphics().setDepth(6));
      const fill = selected ? 0x221b40 : 0x15112a;
      g.fillStyle(fill, 0.92);
      g.fillRoundedRect(innerX, y, innerW, rowH, 11);
      g.lineStyle(selected ? 1.8 : 1.1, selected ? UI.gold : UI.border, selected ? 0.95 : 0.6);
      g.strokeRoundedRect(innerX, y, innerW, rowH, 11);

      const slotText = this.track(
        this.add
          .text(innerX + 14, y + rowH / 2, slotLabel(slot), bodyStyle(compact ? 11.5 : 13, selected ? '#ffe08a' : '#e6e0f4', { fontStyle: '700' }))
          .setOrigin(0, 0.5)
          .setDepth(8)
      );
      const summaryX = innerX + (compact ? 84 : 104);
      const actionW = compact ? 76 : 96;
      const deleteW = compact ? 30 : 34;
      const summaryW = innerW - (compact ? 84 : 104) - actionW - (info && slot !== AUTO_SLOT ? deleteW + 6 : 0) - 26;
      const summary = this.track(
        this.add
          .text(summaryX, y + rowH / 2, this.slotSummary(slot, info), {
            ...bodyStyle(compact ? 9.5 : 11, info ? '#cfc8e2' : '#7a7494', { lineSpacing: compact ? 2 : 4 }),
            wordWrap: { width: Math.max(60, summaryW) }
          })
          .setOrigin(0, 0.5)
          .setDepth(8)
      );
      void slotText;

      const canAct = this.mode === 'load' ? !!info : slot !== AUTO_SLOT;
      let actionLabel = this.mode === 'save' ? 'SAVE' : 'LOAD';
      if (this.mode === 'save' && slot === AUTO_SLOT) actionLabel = 'AUTO';
      if (this.mode === 'load' && !info) actionLabel = 'EMPTY';
      const actionBtn = this.track(
        makeButton(this, {
          x: innerX + innerW - 10 - actionW / 2 - (info && slot !== AUTO_SLOT && this.mode === 'load' ? deleteW + 6 : 0),
          y: y + rowH / 2,
          w: actionW,
          h: Math.min(34, rowH - 14),
          label: actionLabel,
          variant: canAct ? (this.mode === 'save' ? 'primary' : 'secondary') : 'ghost',
          fontSize: compact ? 10.5 : 12,
          depth: 12,
          onClick: () => {
            if (!canAct) return;
            this.setFocus(slot);
            this.activateSlot(slot);
          }
        })
      );
      actionBtn.setEnabled(canAct);

      let deleteBtn = null;
      if (this.mode === 'load' && info && slot !== AUTO_SLOT) {
        deleteBtn = this.track(
          makeButton(this, {
            x: innerX + innerW - 10 - deleteW / 2,
            y: y + rowH / 2,
            w: deleteW,
            h: Math.min(34, rowH - 14),
            icon: 'trash-2',
            iconSize: 15,
            variant: 'danger',
            depth: 12,
            onClick: () => this.deleteSlot(slot)
          })
        );
      }

      const hit = this.track(
        this.add
          .rectangle(innerX + innerW / 2, y + rowH / 2, innerW, rowH, 0xffffff, 0.001)
          .setDepth(5)
          .setInteractive()
      );
      hit.on('pointerdown', () => {
        if (this.busy) return;
        const now = Date.now();
        const doubleTap = this.lastTapSlot === slot && now - this.lastTapTime < 380;
        this.lastTapSlot = slot;
        this.lastTapTime = now;
        this.setFocus(slot);
        if (doubleTap) {
          const can = this.mode === 'load' ? !!getSlotInfo(slot) : slot !== AUTO_SLOT;
          if (can) this.activateSlot(slot);
        }
      });

      this.rowViews.push(row);
      if (slot > 0) this.focusableSlots.push(slot);
      y += rowH + rowGap;
    }

    // Footer: back button.
    const footerY = py + panelH - footerH / 2 - 4;
    const backW = Math.min(compact ? 150 : 190, innerW);
    this.track(
      makeButton(this, {
        x: w / 2,
        y: footerY,
        w: backW,
        h: compact ? 34 : 40,
        label: 'BACK',
        icon: 'arrow-left',
        iconSize: 17,
        variant: 'ghost',
        fontSize: compact ? 12 : 14,
        depth: 30,
        onClick: () => this.goBack()
      })
    );
    this.hintText = this.track(
      this.add
        .text(w / 2, py + panelH - 4, this.mode === 'save' ? 'Choose a slot to save your progress' : 'Choose a saved game to continue', bodyStyle(9.5, '#a7a1c0'))
        .setOrigin(0.5, 1)
        .setDepth(20)
        .setVisible(!compact)
    );
    this.toastText.setPosition(w / 2, py + 4).setFontSize(compact ? 10 : 11);
    if (this.toastMessage) {
      this.toastText.setText(this.toastMessage).setColor(this.toastOk ? '#8dffc0' : '#ff9aab').setVisible(true);
    }
  }

  setFocus(slot) {
    if (slot === this.focusSlot) return;
    this.focusSlot = slot;
    this.rebuild();
  }

  showToast(message, ok = true) {
    this.toastMessage = message;
    this.toastOk = ok;
    this.toastText.setText(message).setColor(ok ? '#8dffc0' : '#ff9aab').setVisible(true);
    if (this.toastTimer) this.toastTimer.remove();
    this.toastTimer = this.time.delayedCall(2600, () => {
      this.toastMessage = '';
      this.toastText.setVisible(false);
    });
  }

  async activateSlot(slot) {
    if (this.busy || this.leaving) return;
    if (this.mode === 'save') {
      if (slot === AUTO_SLOT) {
        this.showToast('Auto Save is written automatically during play.', false);
        return;
      }
      const play = this.scene.get('Play');
      if (!play || typeof play.getSaveState !== 'function') {
        this.showToast('No game in progress to save.', false);
        return;
      }
      this.busy = true;
      try {
        const state = play.getSaveState();
        const info = typeof play.getSaveMeta === 'function' ? play.getSaveMeta() : {};
        await saveGameSlot(slot, state, info);
        this.focusSlot = slot;
        this.toastMessage = `Game saved to ${slotLabel(slot)}.`;
        this.toastOk = true;
        haptic('impact');
        this.rebuild();
        this.showToast(`Game saved to ${slotLabel(slot)}.`, true);
      } catch (err) {
        this.showToast(`Save failed: ${err && err.message ? err.message : err}`, false);
      }
      this.busy = false;
      return;
    }

    // Load mode.
    if (!getSlotInfo(slot)) {
      this.showToast('That slot is empty.', false);
      return;
    }
    this.busy = true;
    this.showToast('Loading…', true);
    const record = await loadGameSlot(slot);
    if (!record || !record.state) {
      this.busy = false;
      this.showToast('That save could not be read.', false);
      return;
    }
    haptic('impact');
    this.leaving = true;
    this.cameras.main.fadeOut(160, 0, 0, 0);
    this.time.delayedCall(170, () => {
      if (this.scene.isActive('Pause') || this.scene.isPaused('Pause')) this.scene.stop('Pause');
      if (this.scene.isActive('Hud') || this.scene.isPaused('Hud')) this.scene.stop('Hud');
      if (this.scene.isActive('Title') || this.scene.isPaused('Title')) this.scene.stop('Title');
      if (this.scene.isActive('Options')) this.scene.stop('Options');
      if (this.scene.isActive('Play') || this.scene.isPaused('Play')) this.scene.stop('Play');
      this.scene.start('Play', {
        saveData: record.state,
        heroId: record.state.heroId || 'knight',
        continueFromSlot: slot
      });
    });
  }

  async deleteSlot(slot) {
    if (this.busy || this.leaving || slot === AUTO_SLOT) return;
    this.busy = true;
    try {
      await deleteGameSlot(slot);
      haptic('tick');
      this.toastMessage = `${slotLabel(slot)} deleted.`;
      this.toastOk = true;
      this.rebuild();
      this.showToast(`${slotLabel(slot)} deleted.`, true);
    } catch (err) {
      this.showToast('Could not delete that save.', false);
    }
    this.busy = false;
  }

  goBack() {
    if (this.leaving) return;
    this.leaving = true;
    const from = this.from;
    this.scene.stop();
    if (from === 'Title') {
      if (this.scene.isPaused('Title')) this.scene.resume('Title');
    } else if (from === 'Pause') {
      if (this.scene.isPaused('Pause')) this.scene.resume('Pause');
    }
  }

  focusableList() {
    if (this.mode === 'save') return [];
    return listSlots().filter((e) => e.slot > 0 || e.info).map((e) => e.slot);
  }

  onKeyDown(event) {
    if (this.leaving) return;
    if (event.code === 'Escape' || event.code === 'Backspace') {
      if (event.preventDefault) event.preventDefault();
      this.goBack();
      return;
    }
    const slots = this.focusableList();
    if (!slots.length) return;
    let index = slots.indexOf(this.focusSlot);
    if (event.code === 'ArrowUp' || event.code === 'KeyW') {
      if (event.preventDefault) event.preventDefault();
      index = index <= 0 ? slots.length - 1 : index - 1;
      this.setFocus(slots[index]);
    } else if (event.code === 'ArrowDown' || event.code === 'KeyS') {
      if (event.preventDefault) event.preventDefault();
      index = index < 0 || index >= slots.length - 1 ? 0 : index + 1;
      this.setFocus(slots[index]);
    } else if (event.code === 'Enter' || event.code === 'Space') {
      if (event.preventDefault) event.preventDefault();
      if (this.focusSlot > 0) this.activateSlot(this.focusSlot);
    } else if (event.code === 'Delete') {
      if (this.mode === 'load' && this.focusSlot > 0) this.deleteSlot(this.focusSlot);
    }
  }

  pollGamepad() {
    if (this.leaving || this.busy) return;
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
      const b = pad.buttons?.[i];
      return !!(b && (b.pressed || b.value > 0.5));
    };
    const axisY = pad.axes?.[1] || 0;
    const now = [down(0), down(1), down(12) || axisY < -0.5, down(13) || axisY > 0.5];
    if (!this.padPrev) {
      this.padPrev = now;
      return;
    }
    const pressed = (i) => now[i] && !this.padPrev[i];
    this.padPrev = now;
    if (pressed(1)) this.goBack();
    else if (pressed(0)) {
      if (this.focusSlot > 0) this.activateSlot(this.focusSlot);
    } else {
      const slots = this.focusableList();
      let index = slots.indexOf(this.focusSlot);
      if (pressed(2) && slots.length) this.setFocus(slots[index <= 0 ? slots.length - 1 : index - 1]);
      else if (pressed(3) && slots.length) this.setFocus(slots[index < 0 || index >= slots.length - 1 ? 0 : index + 1]);
    }
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    this.rebuild();
  }

  update() {
    tickMusic();
    this.pollGamepad();
    void getSaveIndex;
    void MANUAL_SLOT_COUNT;
  }
}
