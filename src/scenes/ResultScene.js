// End-of-run screen: victory or game over, with run stats and two clear exits
// (try again or return to the title screen).

import { UI } from '../sprites/palette.js';
import {
  addBackdrop,
  addGlow,
  makeButton,
  displayStyle,
  bodyStyle,
  drawRoundPanel,
  isTouchDevice
} from '../core/ui.js';
import { loadMusicLibrary, playTheme, tickMusic } from '../core/music.js';
import { isFinishedGame } from '../core/finished.js';

function formatTime(ms) {
  const total = Math.max(0, ms || 0) / 1000;
  if (total < 60) return `${total.toFixed(1)}s`;
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export class ResultScene extends Phaser.Scene {
  constructor() {
    super('Result');
  }

  init(data) {
    this.won = !!data?.won;
    this.health = data?.health ?? 0;
    this.maxHealth = data?.maxHealth ?? 5;
    this.timeMs = data?.timeMs ?? 0;
    this.enemiesDefeated = data?.enemiesDefeated ?? 0;
    this.enemyTotal = data?.enemyTotal ?? 0;
  }

  create() {
    this.leaving = false;
    this.touch = isTouchDevice();
    this.cameras.main.setBackgroundColor(UI.bg);
    this.cameras.main.resetFX();
    playTheme(loadMusicLibrary().menuThemeId);

    this.bg = addBackdrop(this);
    this.glow = addGlow(this, 0, 0, this.won ? 0xf4b942 : 0xd24b62, 520, 0.2).setDepth(-950);
    this.glow.setAlpha(0.14);
    this.tweens.add({
      targets: this.glow,
      alpha: 0.28,
      duration: 2600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });

    this.panelG = this.add.graphics().setDepth(0);
    this.badgeG = this.add.graphics().setDepth(2);
    this.badgeGlow = this.add
      .image(0, 0, 'fx-glow')
      .setDisplaySize(160, 160)
      .setTint(this.won ? 0xf4b942 : 0xd24b62)
      .setAlpha(0.28)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(1);

    this.icon = this.add
      .image(0, 0, this.won ? 'icon-trophy' : 'icon-skull')
      .setTint(this.won ? 0xffe08a : 0xffb2be)
      .setDepth(3);

    this.titleText = this.add
      .text(0, 0, this.won ? 'Dungeon Cleared!' : 'Game Over', {
        ...displayStyle(42, this.won ? '#ffe08a' : '#ffb7c1'),
        stroke: '#24132f',
        strokeThickness: 5,
        align: 'center',
        shadow: { offsetX: 0, offsetY: 4, color: '#000000', blur: 8, fill: true }
      })
      .setOrigin(0.5)
      .setDepth(5);

    this.subtitleText = this.add
      .text(
        0,
        0,
        this.won
          ? 'The emerald portal carries you home.'
          : 'The dungeon claims another knight.',
        bodyStyle(14, '#cfc6e6', { align: 'center' })
      )
      .setOrigin(0.5)
      .setDepth(5);

    const timeStr = formatTime(this.timeMs);
    const enemyStr = `${this.enemiesDefeated}/${this.enemyTotal}`;
    const stats = this.won
      ? `Time  ${timeStr}\nHearts left  ${Math.max(0, this.health)}/${this.maxHealth}   ·   Enemies  ${enemyStr}`
      : `Enemies defeated  ${enemyStr}\nTime survived  ${timeStr}`;
    this.statsText = this.add
      .text(0, 0, stats, bodyStyle(14, '#d8d2ea', { align: 'center', lineSpacing: 7 }))
      .setOrigin(0.5)
      .setDepth(5);

    this.retryButton = makeButton(this, {
      x: 0,
      y: 0,
      w: 240,
      h: 50,
      label: this.won ? 'Play Again' : 'Retry',
      icon: 'rotate-ccw',
      iconSize: 20,
      variant: 'primary',
      fontSize: 18,
      onClick: () => this.retry()
    });

    this.titleButton = makeButton(this, {
      x: 0,
      y: 0,
      w: 240,
      h: 46,
      label: 'Title',
      icon: 'house',
      iconSize: 20,
      variant: 'secondary',
      fontSize: 16,
      onClick: () => this.toTitle()
    });

    this.hint = this.add
      .text(0, 0, '', bodyStyle(12, UI.textDim, { align: 'center' }))
      .setOrigin(0.5)
      .setDepth(5);

    this.input.keyboard.on('keydown', this.onKeyDown, this);
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
    });

    this.layout(this.scale.gameSize);
    this.cameras.main.fadeIn(280, 0, 0, 0);
  }

  onKeyDown(event) {
    if (this.leaving) return;
    if (event.code === 'Enter' || event.code === 'Space' || event.code === 'KeyR') {
      if (event.preventDefault) event.preventDefault();
      this.retry();
    } else if (event.code === 'Escape') {
      this.toTitle();
    }
  }

  retry() {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start('Play', isFinishedGame() ? { newGame: true } : undefined);
  }

  toTitle() {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start(isFinishedGame() ? 'Title' : 'Menu');
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    this.layout(gameSize);
  }

  layout(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;
    const compact = h < 620;

    this.bg.setPosition(0, 0).setDisplaySize(w, h);
    this.glow.setPosition(w / 2, h / 2).setDisplaySize(Math.min(w * 0.75, 640), Math.min(h * 0.8, 560));

    const k = compact ? Phaser.Math.Clamp((h - 16) / 370, 0.72, 1) : 1;
    const padX = compact ? 18 : 34;
    const padTop = (compact ? 12 : 26) * k;
    const padBottom = (compact ? 12 : 22) * k;
    const badgeD = (compact ? 54 : 76) * k;
    const gapBadge = (compact ? 12 : 20) * k;
    const gapTitle = (compact ? 8 : 12) * k;
    const gapSub = (compact ? 10 : 18) * k;
    const gapStats = (compact ? 12 : 24) * k;
    const gapButtons = (compact ? 8 : 10) * k;
    const gapHint = (compact ? 8 : 14) * k;

    const titleSize = compact
      ? Phaser.Math.Clamp(w * 0.082, 22, 34)
      : Phaser.Math.Clamp(w * 0.06, 26, 42);
    const subtitleSize = compact ? 13 : 15;
    const statsSize = compact ? 12 : 14;
    const hintSize = compact ? 11 : 12;

    this.titleText.setFontSize(titleSize);
    this.subtitleText.setFontSize(subtitleSize);
    this.statsText.setFontSize(statsSize);
    this.statsText.setLineSpacing(compact ? 4 : 7);
    this.hint.setFontSize(hintSize);
    this.hint.setText(
      this.touch
        ? 'Tap a button to continue'
        : `${this.won ? 'Enter / R  Play again' : 'Enter / R  Retry'}   ·   Esc  Title`
    );

    const contentW = Math.min(compact ? 420 : 500, w - 20);
    const innerW = contentW - padX * 2;

    // Wrap long subtitles on narrow phones.
    this.subtitleText.setWordWrapWidth(innerW);
    this.statsText.setWordWrapWidth(innerW);

    // Measure the content first, then place the panel around it.
    let cursor = padTop;
    cursor += badgeD + gapBadge;
    cursor += this.titleText.height + gapTitle;
    cursor += this.subtitleText.height + gapSub;
    cursor += this.statsText.height + gapStats;
    cursor += 50 + gapButtons; // Retry button
    cursor += 46 + gapButtons; // Title button
    cursor += gapHint + this.hint.height + padBottom;
    const panelH = Math.ceil(cursor);
    const panelW = contentW;
    const panelX = Math.round(w / 2 - panelW / 2);
    const panelY = Math.round(h / 2 - panelH / 2);

    // Panel.
    this.panelG.clear();
    drawRoundPanel(this.panelG, panelX, panelY, panelW, panelH, {
      fill: 0x151127,
      alpha: 0.95,
      border: this.won ? 0x7a6330 : 0x5b3850,
      radius: 22,
      lineWidth: 1.6
    });
    // Thin inner highlight for a tactile frame.
    this.panelG.lineStyle(1, this.won ? 0xffe08a : 0xff9aab, 0.22);
    this.panelG.strokeRoundedRect(panelX + 5, panelY + 5, panelW - 10, panelH - 10, 18);

    let cy = panelY + padTop;

    // Badge.
    const badgeCy = cy + badgeD / 2;
    const badgeR = badgeD / 2;
    this.badgeG.clear();
    this.badgeG.fillStyle(0x1d1736, 1);
    this.badgeG.fillCircle(w / 2, badgeCy, badgeR);
    this.badgeG.lineStyle(2, this.won ? UI.gold : UI.crimson, 0.9);
    this.badgeG.strokeCircle(w / 2, badgeCy, badgeR);
    this.badgeGlow.setPosition(w / 2, badgeCy).setDisplaySize(badgeD * 2.3, badgeD * 2.3);
    const iconSize = Math.round(badgeD * 0.56 / 6) * 6;
    this.icon.setPosition(w / 2, badgeCy);
    this.icon.setDisplaySize(iconSize, iconSize);
    cy += badgeD + gapBadge;

    // Title, subtitle, stats.
    this.titleText.setPosition(w / 2, cy + this.titleText.height / 2);
    cy += this.titleText.height + gapTitle;
    this.subtitleText.setPosition(w / 2, cy + this.subtitleText.height / 2);
    cy += this.subtitleText.height + gapSub;
    this.statsText.setPosition(w / 2, cy + this.statsText.height / 2);
    cy += this.statsText.height + gapStats;

    // Buttons and hint.
    const btnW = Math.min(240, innerW);
    this.retryButton.setPosition(w / 2, cy + 25);
    cy += 50 + gapButtons;
    this.titleButton.setPosition(w / 2, cy + 23);
    cy += 46 + gapHint;
    this.hint.setPosition(w / 2, cy + this.hint.height / 2);
    this.hint.setVisible(this.hint.width < innerW + 20);
  }

  update() {
    tickMusic();
  }
}
