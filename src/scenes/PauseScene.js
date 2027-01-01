// In-game pause menu. Opened with ESC or the HUD menu button in an exported
// game: the play scene is paused while RESUME GAME, SAVE GAME, LOAD GAME,
// OPTIONS, RETURN TO TITLE and QUIT GAME are available.

import { UI } from '../sprites/palette.js';
import { makeButton, drawRoundPanel, bodyStyle, displayStyle } from '../core/ui.js';
import { haptic } from '../haptics.js';
import { finishedMeta } from '../core/finished.js';
import { nativeQuit } from '../core/native.js';
import { formatPlayTime } from '../core/saves.js';
import { getSettings } from '../core/settings.js';
import { tickMusic } from '../core/music.js';

const ITEMS = [
  { id: 'resume', label: 'RESUME GAME', icon: 'play' },
  { id: 'save', label: 'SAVE GAME', icon: 'save' },
  { id: 'load', label: 'LOAD GAME', icon: 'folder-open' },
  { id: 'options', label: 'OPTIONS', icon: 'settings' },
  { id: 'title', label: 'RETURN TO TITLE', icon: 'house' },
  { id: 'quit', label: 'QUIT GAME', icon: 'log-out' }
];

export class PauseScene extends Phaser.Scene {
  constructor() {
    super('Pause');
  }

  init(data) {
    this.playKey = data?.playKey || 'Play';
    this.menuIndex = 0;
    this.leaving = false;
    this.busy = false;
    this.subOpen = false;
    this.padPrev = null;
    this.toastMessage = '';
  }

  create() {
    this.scene.bringToTop();
    this.uiObjects = [];
    this.buttons = [];
    this.dim = this.add.rectangle(0, 0, 100, 100, 0x04030c, 0.74).setOrigin(0, 0).setDepth(0);
    this.dim.setInteractive();
    this.dim.on('pointerdown', (pointer, x, y, event) => {
      if (event && event.stopPropagation) event.stopPropagation();
    });
    this.panelG = this.add.graphics().setDepth(2);
    this.titleText = this.add
      .text(0, 0, 'PAUSED', {
        ...displayStyle(40, '#ffe08a'),
        stroke: '#24132f',
        strokeThickness: 6
      })
      .setOrigin(0.5)
      .setDepth(20);
    this.subTitle = this.add
      .text(0, 0, finishedMeta().gameName, bodyStyle(12, '#cfc6e6', { letterSpacing: 0.8 }))
      .setOrigin(0.5)
      .setDepth(20);
    this.statsText = this.add
      .text(0, 0, '', bodyStyle(12, '#d8d2ea', { align: 'center', lineSpacing: 4 }))
      .setOrigin(0.5)
      .setDepth(20);
    this.toastText = this.add
      .text(0, 0, '', {
        ...bodyStyle(13, '#ffe08a', { align: 'center' }),
        stroke: '#0b0817',
        strokeThickness: 4
      })
      .setOrigin(0.5)
      .setDepth(50)
      .setVisible(false);
    this.hintText = this.add
      .text(0, 0, '', bodyStyle(11, '#a7a1c0', { align: 'center' }))
      .setOrigin(0.5)
      .setDepth(20);

    this.input.keyboard.on('keydown', this.onKeyDown, this);
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard.off('keydown', this.onKeyDown, this);
    });

    // Make sure the play scene stays paused while the menu is up.
    const play = this.scene.get(this.playKey);
    if (play && this.scene.isActive(this.playKey) && !this.scene.isPaused(this.playKey)) {
      this.scene.pause(this.playKey);
    }

    this.rebuild();
    this.cameras.main.fadeIn(140, 0, 0, 0);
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
    this.buttons = [];
    this.panelG.clear();
  }

  rebuild() {
    this.clearUi();
    this.buildLayout(this.scale.gameSize);
    this.updateSelection();
    this.refreshStats();
  }

  playScene() {
    return this.scene.get(this.playKey);
  }

  refreshStats() {
    const play = this.playScene();
    if (!play) return;
    const lines = [];
    const floor = typeof play.floorIndex === 'number' ? play.floorIndex : 0;
    const floorCount = typeof play.floorCount === 'number' ? play.floorCount : 1;
    lines.push(`Floor ${floor + 1}/${floorCount}  ·  Hero ${play.heroDef?.name || 'Hero'}`);
    const inv = play.inventory || { gold: 0, relics: [] };
    const defeated = Array.isArray(play.enemies) ? play.enemies.filter((e) => !e.alive).length : 0;
    const total = typeof play.enemyTotal === 'number' ? play.enemyTotal : defeated;
    lines.push(
      `Gold ${inv.gold || 0}  ·  Relics ${(inv.relics || []).length}  ·  Enemies defeated ${defeated}/${total}`
    );
    lines.push(`Play time ${formatPlayTime(play.elapsed || 0)}`);
    this.statsText.setText(lines.join('\n'));
  }

  buildLayout(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;
    const compact = h < 620 || w < 460;
    this.dim.setSize(w, h);
    const panelW = Math.min(w - 20, compact ? 400 : 460);
    const panelH = Math.min(h - 20, compact ? 520 : 590);
    const px = Math.round(w / 2 - panelW / 2);
    const py = Math.round(h / 2 - panelH / 2);

    drawRoundPanel(this.panelG, px, py, panelW, panelH, {
      fill: 0x120e24,
      alpha: 0.97,
      border: UI.border,
      radius: 20,
      lineWidth: 1.7
    });
    this.panelG.lineStyle(1, 0xffe08a, 0.2);
    this.panelG.strokeRoundedRect(px + 5, py + 5, panelW - 10, panelH - 10, 16);

    this.titleText.setPosition(w / 2, py + (compact ? 38 : 48)).setFontSize(compact ? 30 : 40);
    this.subTitle.setPosition(w / 2, py + (compact ? 66 : 82)).setFontSize(compact ? 10.5 : 12);
    this.statsText.setPosition(w / 2, py + (compact ? 96 : 116)).setFontSize(compact ? 10 : 12);

    const top = py + (compact ? 126 : 150);
    const bottomPad = compact ? 58 : 70;
    const gap = compact ? 5 : 8;
    const btnW = Math.min(panelW - 44, compact ? 310 : 350);
    const btnH = Phaser.Math.Clamp((panelH - (top - py) - bottomPad - gap * (ITEMS.length - 1)) / ITEMS.length, 30, 46);
    for (let i = 0; i < ITEMS.length; i++) {
      const item = ITEMS[i];
      const btn = this.track(
        makeButton(this, {
          x: w / 2,
          y: top + btnH / 2 + i * (btnH + gap),
          w: btnW,
          h: btnH,
          label: item.label,
          icon: item.icon,
          iconSize: compact ? 15 : 18,
          variant: 'secondary',
          fontSize: compact ? 11.5 : 14,
          depth: 10,
          onClick: () => {
            if (this.subOpen) return;
            this.setMenuIndex(i);
            this.activate(item.id);
          }
        })
      );
      btn.on('pointerover', () => {
        if (this.subOpen || this.leaving) return;
        this.setMenuIndex(i);
      });
      this.buttons.push({ id: item.id, btn });
    }
    this.hintText.setPosition(w / 2, py + panelH - (compact ? 18 : 22)).setFontSize(compact ? 9.5 : 11);
    this.hintText.setText(
      w < 520 ? 'ESC Resume  ·  Enter Select' : '↑ ↓  Select   ·   Enter  Confirm   ·   Esc  Resume'
    );
    this.toastText.setPosition(w / 2, py + panelH - (compact ? 38 : 44));
    if (this.toastMessage) {
      this.toastText.setText(this.toastMessage).setVisible(true);
    }
  }

  setMenuIndex(index) {
    const count = this.buttons.length;
    const next = ((index % count) + count) % count;
    if (next === this.menuIndex) return;
    this.menuIndex = next;
    this.updateSelection();
    haptic('tick');
  }

  updateSelection() {
    for (let i = 0; i < this.buttons.length; i++) {
      const b = this.buttons[i];
      const selected = i === this.menuIndex;
      b.btn.setVariant(selected ? 'primary' : 'secondary');
    }
  }

  toast(message, ms = 2200) {
    this.toastMessage = message;
    this.toastText.setText(message).setVisible(true);
    if (this.toastTimer) this.toastTimer.remove();
    this.toastTimer = this.time.delayedCall(ms, () => {
      this.toastMessage = '';
      this.toastText.setVisible(false);
    });
  }

  async activate(id) {
    if (this.leaving || this.busy) return;
    haptic('tick');
    if (id === 'resume') {
      this.resumeGame();
      return;
    }
    if (id === 'save' || id === 'load') {
      this.subOpen = true;
      this.scene.launch('SaveLoad', { from: 'Pause', mode: id });
      if (this.scene.isPaused('Pause')) this.scene.resume('Pause');
      return;
    }
    if (id === 'options') {
      this.subOpen = true;
      this.scene.launch('Options', { from: 'Pause' });
      return;
    }
    if (id === 'title') {
      const play = this.playScene();
      if (play && typeof play.maybeAutosave === 'function') play.maybeAutosave('exit-to-title');
      this.leaving = true;
      this.scene.stop();
      if (play && typeof play.exitToTitle === 'function') play.exitToTitle();
      return;
    }
    if (id === 'quit') {
      this.busy = true;
      const play = this.playScene();
      if (play && typeof play.maybeAutosave === 'function') play.maybeAutosave('quit');
      const native = await nativeQuit();
      if (!native) {
        const nativeFallback = window.close?.bind(window);
        if (nativeFallback) {
          try {
            nativeFallback();
          } catch (err) {
            // ignore
          }
        }
        this.busy = false;
        this.toast('Close this window or tab to quit the game.', 3200);
      }
    }
  }

  resumeGame() {
    if (this.leaving) return;
    this.leaving = true;
    const play = this.playScene();
    this.scene.stop();
    if (play && typeof play.resumeFromPause === 'function') play.resumeFromPause();
    else if (this.scene.isPaused(this.playKey)) this.scene.resume(this.playKey);
  }

  onKeyDown(event) {
    if (this.leaving || this.subOpen) return;
    if (event.code === 'Escape') {
      if (event.preventDefault) event.preventDefault();
      this.resumeGame();
    } else if (event.code === 'ArrowUp' || event.code === 'KeyW') {
      if (event.preventDefault) event.preventDefault();
      this.setMenuIndex(this.menuIndex - 1);
    } else if (event.code === 'ArrowDown' || event.code === 'KeyS') {
      if (event.preventDefault) event.preventDefault();
      this.setMenuIndex(this.menuIndex + 1);
    } else if (event.code === 'Enter' || event.code === 'Space') {
      if (event.preventDefault) event.preventDefault();
      const item = ITEMS[this.menuIndex];
      if (item) this.activate(item.id);
    }
  }

  pollGamepad() {
    if (this.leaving || this.subOpen || this.busy) return;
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
    const now = [down(0), down(1) || down(9), down(12) || axisY < -0.5, down(13) || axisY > 0.5];
    if (!this.padPrev) {
      this.padPrev = now;
      return;
    }
    const pressed = (i) => now[i] && !this.padPrev[i];
    this.padPrev = now;
    if (pressed(0)) {
      const item = ITEMS[this.menuIndex];
      if (item) this.activate(item.id);
    } else if (pressed(1)) this.resumeGame();
    else if (pressed(2)) this.setMenuIndex(this.menuIndex - 1);
    else if (pressed(3)) this.setMenuIndex(this.menuIndex + 1);
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    this.rebuild();
  }

  update() {
    tickMusic();
    // Sub-scenes (Save/Load, Options) sit on top of this menu. When they close,
    // accept input again and refresh the run summary.
    if (this.subOpen) {
      const subActive =
        this.scene.isActive('SaveLoad') ||
        this.scene.isPaused('SaveLoad') ||
        this.scene.isActive('Options') ||
        this.scene.isPaused('Options');
      if (!subActive) {
        this.subOpen = false;
        this.refreshStats();
      }
      return;
    }
    this.pollGamepad();
  }
}
