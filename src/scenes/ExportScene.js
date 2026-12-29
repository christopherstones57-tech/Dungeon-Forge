// Export panel: packages the player's dungeon, custom sprites, music, effects
// and chosen hero into a standalone Windows app ZIP. The archive is built
// entirely in the browser — the game's runtime files are fetched and zipped
// together with an Electron launcher and .bat scripts that build a single exe.

import { UI } from '../sprites/palette.js';
import {
  makeButton,
  drawRoundPanel,
  bodyStyle,
  displayStyle,
  isTouchDevice
} from '../core/ui.js';
import {
  collectExportData,
  summarizeExport,
  buildWindowsPackage,
  downloadBlob
} from '../core/exporter.js';
import { stopMusic } from '../core/music.js';
import { haptic } from '../haptics.js';
import { GAME_VERSION } from '../core/finished.js';

export class ExportScene extends Phaser.Scene {
  constructor() {
    super('Export');
  }

  create() {
    this.cameras.main.setBackgroundColor(UI.bg);
    this.leaving = false;
    this.busy = false;
    this.touch = isTouchDevice();
    this.uiObjects = [];
    this.panelsG = null;
    this.downloadButton = null;
    this.backButton = null;
    this.statusText = null;
    this.statusMessage = '';
    this.statusOk = false;

    this.payload = collectExportData();
    this.summary = summarizeExport(this.payload);
    stopMusic();

    this.input.keyboard.on('keydown', this.onKeyDown, this);
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard.off('keydown', this.onKeyDown, this);
    });

    this.buildUi(this.scale.gameSize);
    this.cameras.main.fadeIn(220, 0, 0, 0);
  }

  // --- UI ---------------------------------------------------------------------

  track(obj) {
    this.uiObjects.push(obj);
    return obj;
  }

  destroyUi() {
    for (const obj of this.uiObjects) {
      if (obj && obj.destroy) obj.destroy();
    }
    this.uiObjects = [];
    this.panelsG = null;
    this.downloadButton = null;
    this.backButton = null;
    this.statusText = null;
  }

  summaryLines() {
    const s = this.summary;
    return [
      `Level — ${s.floors} floor${s.floors === 1 ? '' : 's'}, ${s.tiles} tiles, ${s.enemies} enemies`,
      `Starter hero — ${s.heroName} (picker on start screen)`,
      `Custom sprites — ${s.sprites}`,
      `Music — ${s.songs} song${s.songs === 1 ? '' : 's'}`,
      `Sound effects — ${s.effects}`
    ];
  }

  stepLines() {
    return [
      '1  Tap Download and save the ZIP file.',
      '2  On a Windows PC, unzip it (right-click → Extract All).',
      '3  Install Node.js once from nodejs.org, then double-click build-exe.bat. The finished exe appears in the dist folder.',
      '4  Double-click "Dungeon Forge.exe" to play. It opens on a start screen with the game name, version, hero picker and PRESS START TO PLAY.',
      'The exported game is locked as a finished game: no Level Builder or studios, and no Node.js or internet needed once built.'
    ];
  }

  buildUi(gameSize) {
    this.destroyUi();
    const w = gameSize.width;
    const h = gameSize.height;
    const landscape = w >= h * 1.15 || w >= 720;
    const margin = w < 360 ? 8 : 10;
    const topH = 44;

    // Top bar with the back button and title.
    const topG = this.track(this.add.graphics().setDepth(300000));
    topG.fillStyle(0x0d0a1c, 0.96);
    topG.fillRect(0, 0, w, topH);
    topG.lineStyle(1, UI.border, 0.85);
    topG.lineBetween(0, topH, w, topH);
    topG.lineStyle(1, 0xffffff, 0.05);
    topG.lineBetween(0, topH - 1, w, topH - 1);

    this.backButton = this.track(
      makeButton(this, {
        x: margin + 20,
        y: topH / 2,
        w: 40,
        h: 34,
        icon: 'arrow-left',
        iconSize: 19,
        variant: 'ghost',
        onClick: () => this.goBack()
      })
    );
    this.track(
      this.add
        .text(margin + 48, topH / 2, 'EXPORT GAME', {
          ...displayStyle(w < 420 ? 16 : 20, '#ffe08a'),
          stroke: '#24132f',
          strokeThickness: 3
        })
        .setOrigin(0, 0.5)
        .setDepth(300020)
    );
    this.track(
      this.add
        .text(w - margin - 4, topH / 2, `v${GAME_VERSION}`, bodyStyle(11, '#cfc6e6', { fontStyle: '700' }))
        .setOrigin(1, 0.5)
        .setDepth(300020)
    );

    this.panelsG = this.track(this.add.graphics().setDepth(10));

    if (landscape) this.buildLandscape(w, h, topH, margin);
    else this.buildPortrait(w, h, topH, margin);

    this.refreshButtonState();
  }

  drawPanel(x, y, w, h, radius = 14) {
    drawRoundPanel(this.panelsG, x, y, w, h, {
      fill: 0x110d22,
      alpha: 0.92,
      border: UI.border,
      radius
    });
  }

  addHeading(x, y, text) {
    return this.track(
      this.add.text(x, y, text, {
        ...bodyStyle(12, '#ffe08a'),
        letterSpacing: 0.8
      }).setDepth(20)
    );
  }

  addWrapped(x, y, text, width, fontSize = 12, color = '#cfc8e2') {
    return this.track(
      this.add
        .text(x, y, text, bodyStyle(fontSize, color, { lineSpacing: 5, wordWrap: { width } }))
        .setDepth(20)
    );
  }

  buildPortrait(w, h, topH, margin) {
    const panelW = w - margin * 2;
    let y = topH + 10;

    // Summary panel.
    const lines = this.summaryLines();
    const summaryH = 66 + lines.length * 17;
    this.drawPanel(margin, y, panelW, summaryH);
    this.addHeading(margin + 14, y + 12, 'WINDOWS STANDALONE APP');
    this.addWrapped(
      margin + 14,
      y + 32,
      'A locked, finished game: your title screen, your dungeon, no editors.',
      panelW - 28,
      11,
      '#a7a1c0'
    );
    this.track(
      this.add
        .text(margin + 14, y + 64, lines.join('\n'), bodyStyle(12, '#e6e0f4', { lineSpacing: 5 }))
        .setDepth(20)
    );
    y += summaryH + 8;

    // Download button and status.
    const btnW = Math.min(panelW, 360);
    const btnH = 48;
    this.downloadButton = this.track(
      makeButton(this, {
        x: w / 2,
        y: y + btnH / 2,
        w: btnW,
        h: btnH,
        label: this.busy ? 'Packing…' : 'Download Windows App (.zip)',
        icon: 'download',
        iconSize: 20,
        variant: 'primary',
        fontSize: 15,
        onClick: () => this.onDownload()
      })
    );
    y += btnH + 6;
    this.statusText = this.track(
      this.add
        .text(w / 2, y, this.statusMessage, {
          ...bodyStyle(11, this.statusOk ? '#8dffc0' : '#a7a1c0'),
          align: 'center',
          wordWrap: { width: panelW }
        })
        .setOrigin(0.5, 0)
        .setDepth(20)
    );
    y += 46;

    // Steps panel fills the rest of the screen.
    const stepsH = Math.max(120, h - y - 10);
    this.drawPanel(margin, y, panelW, stepsH);
    this.addHeading(margin + 14, y + 12, 'HOW TO BUILD THE EXE');
    this.addWrapped(
      margin + 14,
      y + 34,
      this.stepLines().join('\n'),
      panelW - 28,
      11.5,
      '#d3cde6'
    );
  }

  buildLandscape(w, h, topH, margin) {
    const gap = 12;
    const top = topH + 12;
    const panelH = Math.max(200, h - top - 12);
    const leftW = Math.min(Math.max(260, Math.floor(w * 0.42)), w - margin * 2 - 260 - gap);
    const leftX = margin;
    const rightX = leftX + leftW + gap;
    const rightW = Math.max(180, w - margin - rightX);

    // Left: summary and download.
    this.drawPanel(leftX, top, leftW, panelH);
    this.addHeading(leftX + 16, top + 14, 'WINDOWS STANDALONE APP');
    this.addWrapped(
      leftX + 16,
      top + 36,
      'A locked, finished game: your title screen, your dungeon, no editors.',
      leftW - 32,
      12,
      '#a7a1c0'
    );
    this.track(
      this.add
        .text(leftX + 16, top + 84, this.summaryLines().join('\n'), bodyStyle(12.5, '#e6e0f4', { lineSpacing: 6 }))
        .setDepth(20)
    );

    const btnW = Math.min(leftW - 32, 380);
    const btnH = 50;
    const btnY = top + panelH - 92;
    this.downloadButton = this.track(
      makeButton(this, {
        x: leftX + leftW / 2,
        y: btnY,
        w: btnW,
        h: btnH,
        label: this.busy ? 'Packing…' : 'Download Windows App (.zip)',
        icon: 'download',
        iconSize: 21,
        variant: 'primary',
        fontSize: 16,
        onClick: () => this.onDownload()
      })
    );
    this.statusText = this.track(
      this.add
        .text(leftX + leftW / 2, top + panelH - 48, this.statusMessage, {
          ...bodyStyle(11, this.statusOk ? '#8dffc0' : '#a7a1c0'),
          align: 'center',
          wordWrap: { width: leftW - 28 }
        })
        .setOrigin(0.5, 0)
        .setDepth(20)
    );

    // Right: build instructions.
    this.drawPanel(rightX, top, rightW, panelH);
    this.addHeading(rightX + 16, top + 14, 'HOW TO BUILD THE EXE');
    this.addWrapped(
      rightX + 16,
      top + 38,
      this.stepLines().join('\n'),
      rightW - 32,
      12.5,
      '#d3cde6'
    );
  }

  refreshButtonState() {
    if (!this.downloadButton) return;
    this.downloadButton.setEnabled(!this.busy);
    this.downloadButton.setLabel(this.busy ? 'Packing…' : 'Download Windows App (.zip)');
  }

  setStatus(message, ok = false) {
    this.statusMessage = message;
    this.statusOk = ok;
    if (this.statusText) {
      this.statusText.setText(message);
      this.statusText.setColor(ok ? '#8dffc0' : '#a7a1c0');
    }
  }

  // --- Export -----------------------------------------------------------------

  onDownload() {
    if (this.busy || this.leaving) return;
    this.busy = true;
    this.refreshButtonState();
    this.setStatus('Collecting your game files…');
    haptic('tick');
    let lastStep = 0;

    buildWindowsPackage(this.payload, (info) => {
      if (this.leaving) return;
      if (info.phase === 'files') {
        if (info.done === info.total || info.done - lastStep >= 4) {
          lastStep = info.done;
          this.setStatus(`Packing game files… ${info.done}/${info.total}`);
        }
      } else {
        this.setStatus('Packing the ZIP…');
      }
    })
      .then((result) => {
        if (this.leaving) return;
        downloadBlob(result.blob, result.filename);
        this.setStatus(
          `Saved ${result.filename} — unzip on Windows and run build-exe.bat.`,
          true
        );
        this.busy = false;
        this.refreshButtonState();
        haptic('impact');
      })
      .catch((err) => {
        if (this.leaving) return;
        this.setStatus(`Export failed: ${err && err.message ? err.message : err}`);
        this.busy = false;
        this.refreshButtonState();
      });
  }

  // --- Navigation & lifecycle -------------------------------------------------

  onKeyDown(event) {
    if (this.leaving) return;
    if (event.code === 'Escape' || event.code === 'Backspace') {
      if (event.preventDefault) event.preventDefault();
      this.goBack();
    }
  }

  goBack() {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start('Menu');
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    this.buildUi(gameSize);
  }
}
