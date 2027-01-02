// Compact in-play HUD rendered in its own scene above the action: the hero's
// portrait, health hearts and power cooldown button, the remaining enemy
// count, a minimap of the whole floor, a short controls hint and a top-right
// exit back to the level editor (builder app) or the start screen (finished game).

import { UI } from '../sprites/palette.js';
import { makeButton, drawRoundPanel, bodyStyle, displayStyle, isTouchDevice } from '../core/ui.js';
import { GRID, TILE as ISO_TILE } from '../core/iso.js';
import { renderMinimap } from '../core/minimap.js';
import { isFinishedGame } from '../core/finished.js';

export class HudScene extends Phaser.Scene {
  constructor() {
    super('Hud');
  }

  init(data) {
    this.playKey = data?.playKey || 'Play';
  }

  create() {
    this.play = this.scene.get(this.playKey);
    this.finishedGame = isFinishedGame();
    this.touch = isTouchDevice();
    this.lastHealth = -1;
    this.lastAlive = -1;
    this.lastTotal = -1;
    this.lastFloor = -1;
    this.powerCircle = null;
    this.liftCircle = null;

    this.hudG = this.add.graphics();

    // Hero portrait at the head of the health panel.
    const heroKeys = this.play.heroKeys || [];
    this.portrait = this.add
      .image(0, 0, heroKeys[0] || 'knight-0')
      .setDepth(10);

    this.hearts = [];
    this.healthText = null;
    this.heartsTotal = Math.max(1, Math.round(Number(this.play.maxHealth) || 5));
    // Up to ten hearts show as a row of hearts; bigger life totals switch to
    // a heart with a numeric current/max readout so the panel always fits.
    this.heartsNumeric = this.heartsTotal > 10;
    if (this.heartsNumeric) {
      const heart = this.add
        .image(0, 0, 'icon-heart')
        .setDisplaySize(20, 20)
        .setTint(0xff6678)
        .setDepth(10);
      this.hearts.push(heart);
      this.healthText = this.add
        .text(0, 0, `${this.play.health ?? this.heartsTotal}/${this.heartsTotal}`, bodyStyle(14, '#ffe0e4', { fontStyle: '700' }))
        .setOrigin(0, 0.5)
        .setDepth(10);
    } else {
      for (let i = 0; i < this.heartsTotal; i++) {
        const heart = this.add
          .image(0, 0, 'icon-heart')
          .setDisplaySize(20, 20)
          .setTint(0xff6678)
          .setDepth(10);
        this.hearts.push(heart);
      }
    }

    this.enemyIcon = this.add
      .image(0, 0, 'icon-skull')
      .setDisplaySize(18, 18)
      .setTint(0xffd27a)
      .setDepth(10);

    this.enemyText = this.add
      .text(0, 0, '0/0', bodyStyle(14, UI.text))
      .setOrigin(0, 0.5)
      .setDepth(10);

    this.exitButton = makeButton(this, {
      x: 0,
      y: 0,
      w: 98,
      h: 38,
      label: this.finishedGame ? 'Menu' : 'Editor',
      icon: this.finishedGame ? 'menu' : 'hammer',
      iconSize: 18,
      variant: 'secondary',
      fontSize: 14,
      onClick: () => this.leaveRun()
    }).setDepth(20);

    this.hintText = this.add
      .text(0, 0, '', bodyStyle(12, '#d6d0e8'))
      .setOrigin(0.5)
      .setDepth(10);

    // Minimap of the current floor: its tiles as a tiny texture with the hero
    // and enemies marked on top.
    this.minimapKey = 'minimap-play';
    this.minimapRect = null;
    renderMinimap(this, this.minimapKey, this.play.floor);
    this.minimapImage = this.add.image(0, 0, this.minimapKey).setOrigin(0, 0).setDepth(10);
    this.minimapMarkers = this.add.graphics().setDepth(12);
    this.floorText = this.add
      .text(0, 0, '', bodyStyle(10, '#d6d0e8'))
      .setOrigin(0.5, 0.5)
      .setDepth(12);

    // Power button with its cooldown ring, bottom-right above the hint.
    const heroDef = this.play.heroDef || { power: { name: 'Power', icon: 'swords' } };
    this.powerDef = heroDef.power;
    this.powerG = this.add.graphics().setDepth(14);
    this.powerIcon = this.add
      .image(0, 0, `icon-${this.powerDef.icon || 'swords'}`)
      .setDisplaySize(26, 26)
      .setTint(0xffe08a)
      .setDepth(15);
    this.powerCdText = this.add
      .text(0, 0, '', bodyStyle(11, '#dff3ff'))
      .setOrigin(0.5)
      .setDepth(16);
    this.powerLabel = this.add
      .text(0, 0, this.powerDef.name || 'Power', bodyStyle(9, '#cfc8e2'))
      .setOrigin(0.5)
      .setDepth(16);
    this.powerHit = this.add
      .rectangle(0, 0, 68, 82, 0xffffff, 0.001)
      .setDepth(17)
      .setInteractive(new Phaser.Geom.Rectangle(0, 0, 68, 82), Phaser.Geom.Rectangle.Contains);
    this.powerHit.on('pointerdown', (pointer, localX, localY, event) => {
      if (event && event.stopPropagation) event.stopPropagation();
      if (this.play && typeof this.play.usePower === 'function') this.play.usePower();
    });

    // Lift prompt, shown beside the power button while the hero stands on a
    // paired lift shaft.
    this.liftG = this.add.graphics().setDepth(14);
    this.liftIcon = this.add
      .image(0, 0, 'icon-arrow-up-down')
      .setDisplaySize(22, 22)
      .setTint(0x9de8ff)
      .setDepth(15)
      .setVisible(false);
    this.liftLabel = this.add
      .text(0, 0, 'Lift', bodyStyle(9, '#cfc8e2'))
      .setOrigin(0.5)
      .setDepth(16)
      .setVisible(false);
    this.liftHit = this.add
      .rectangle(0, 0, 64, 78, 0xffffff, 0.001)
      .setDepth(17)
      .setInteractive(new Phaser.Geom.Rectangle(0, 0, 64, 78), Phaser.Geom.Rectangle.Contains);
    this.liftHit.on('pointerdown', (pointer, localX, localY, event) => {
      if (!this.play || typeof this.play.canRideLift !== 'function') return;
      if (!this.play.canRideLift()) return;
      if (event && event.stopPropagation) event.stopPropagation();
      this.play.useLift();
    });

    // Boss health bar and the name intro banner shown when a guardian wakes.
    this.bossBarG = this.add.graphics().setDepth(22);
    this.bossName = this.add
      .text(0, 0, '', bodyStyle(13, '#ffe08a'))
      .setOrigin(0, 0.5)
      .setDepth(23)
      .setVisible(false);
    this.bossPhaseText = this.add
      .text(0, 0, 'ENRAGED', bodyStyle(10, '#ff9a8a'))
      .setOrigin(1, 0.5)
      .setDepth(23)
      .setVisible(false);
    this.bossIntro = this.add.container(0, 0).setDepth(40).setVisible(false);
    this.bossIntroBg = this.add
      .rectangle(0, 0, 320, 66, 0x110d22, 0.92)
      .setStrokeStyle(1.8, UI.gold, 0.9);
    this.bossIntroRule = this.add.rectangle(0, 23, 264, 2, UI.gold, 0.75);
    this.bossIntroTitle = this.add.text(0, -8, '', displayStyle(26, '#ffe08a')).setOrigin(0.5);
    this.bossIntroSub = this.add
      .text(0, 15, 'Guardian of the dungeon', bodyStyle(11, '#d6d0e8'))
      .setOrigin(0.5);
    this.bossIntro.add([this.bossIntroBg, this.bossIntroRule, this.bossIntroTitle, this.bossIntroSub]);
    this.bossIntroTween = null;
    this.bossIntroHide = null;
    this.bossKey = null;
    this.bossLastSeq = 0;
    this.bossBarRect = null;

    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.stopBossIntro();
    });

    this.layout(this.scale.gameSize);
  }

  leaveRun() {
    const play = this.play;
    if (!play) return;
    if (this.finishedGame && typeof play.openPause === 'function') play.openPause();
    else if (typeof play.leaveRun === 'function') play.leaveRun();
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    this.layout(gameSize);
  }

  layout(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;

    this.hudG.clear();

    // Health panel (top-left): portrait, hearts and a small crimson accent.
    const compact = w < 430;
    const heartSize = compact ? 17 : 20;
    const heartGap = compact ? 1 : 2;
    const hpPad = compact ? 9 : 12;
    const portrait = compact ? 26 : 30;
    const total = this.hearts.length;
    const hpH = 38;
    const hpX = 10;
    const hpY = 12;
    const heartsX = hpX + hpPad + 3 + portrait + 6;
    let hpW;
    if (this.heartsNumeric) {
      const textW = this.healthText ? Math.max(34, this.healthText.width) : 34;
      hpW = hpPad * 2 + 3 + portrait + 6 + heartSize + 6 + textW;
    } else {
      hpW = hpPad * 2 + 3 + portrait + 6 + total * (heartSize + heartGap) - heartGap;
    }

    drawRoundPanel(this.hudG, hpX, hpY, hpW, hpH, {
      fill: 0x110d22,
      alpha: 0.88,
      border: UI.border,
      radius: 12
    });
    this.hudG.fillStyle(UI.crimson, 0.85);
    this.hudG.fillRoundedRect(hpX + 4, hpY + 7, 3, hpH - 14, 2);

    this.portrait.setDisplaySize(portrait, portrait).setPosition(
      hpX + hpPad + 3 + portrait / 2,
      hpY + hpH / 2
    );
    if (this.heartsNumeric) {
      this.hearts[0].setDisplaySize(heartSize, heartSize);
      this.hearts[0].setPosition(heartsX + heartSize / 2, hpY + hpH / 2);
      if (this.healthText) this.healthText.setPosition(heartsX + heartSize + 6, hpY + hpH / 2);
    } else {
      for (let i = 0; i < total; i++) {
        this.hearts[i].setDisplaySize(heartSize, heartSize);
        this.hearts[i].setPosition(
          heartsX + i * (heartSize + heartGap) + heartSize / 2,
          hpY + hpH / 2
        );
      }
    }

    // Enemy counter: top-centre when there is room, otherwise tucked under the
    // health panel on very narrow phones.
    const enemyIconSize = compact ? 16 : 18;
    this.enemyIcon.setDisplaySize(enemyIconSize, enemyIconSize);
    const enemyW = 18 + enemyIconSize + 5 + Math.max(28, this.enemyText.width) + 8;
    const enemyH = 38;
    const leftLimit = hpX + hpW + 6;
    const rightLimit = w - 12 - 98 - 6;
    let enemyX;
    let enemyY = 12;
    if (w < 380) {
      enemyX = 10;
      enemyY = hpY + hpH + 6;
    } else {
      let center = w / 2;
      if (center - enemyW / 2 < leftLimit && rightLimit - leftLimit >= enemyW) {
        center = (leftLimit + rightLimit) / 2;
      } else if (center - enemyW / 2 < leftLimit) {
        center = leftLimit + enemyW / 2;
      }
      enemyX = Math.round(center - enemyW / 2);
    }
    drawRoundPanel(this.hudG, enemyX, enemyY, enemyW, enemyH, {
      fill: 0x110d22,
      alpha: 0.88,
      border: UI.border,
      radius: 12
    });
    this.enemyIcon.setPosition(enemyX + 14 + enemyIconSize / 2, enemyY + enemyH / 2);
    this.enemyText.setPosition(enemyX + 14 + enemyIconSize + 5, enemyY + enemyH / 2);

    // Exit button (top-right): Editor in the builder app, Title in a finished game.
    this.exitButton.setPosition(w - 12 - this.exitButton.buttonWidth / 2, 12 + 19);

    // Minimap tucked under the exit button in the top-right corner.
    const mapSize = compact ? 76 : 88;
    const mapX = w - 12 - mapSize;
    const mapY = 12 + 38 + 8;
    this.minimapRect = { x: mapX, y: mapY, w: mapSize, h: mapSize };
    drawRoundPanel(this.hudG, mapX - 4, mapY - 4, mapSize + 8, mapSize + 8, {
      fill: 0x110d22,
      alpha: 0.88,
      border: UI.border,
      radius: 12
    });
    this.minimapImage.setPosition(mapX, mapY).setDisplaySize(mapSize, mapSize);
    this.floorText.setPosition(mapX + mapSize / 2, mapY + mapSize + 16);

    // Power button above the hint on the right, lift prompt to its left.
    const hintH = 27;
    const hintY = h - hintH - 12;
    const radius = compact ? 28 : 31;
    const px = w - 16 - radius;
    const py = hintY - 14 - radius;
    this.powerCircle = { x: px, y: py, r: radius };
    this.powerIcon.setPosition(px, py - 2);
    this.powerCdText.setPosition(px, py + Math.round(radius * 0.45));
    this.powerLabel.setPosition(px, py + radius + 9);
    this.powerHit.setPosition(px, py + 4);

    const liftX = px - radius * 2 - 12;
    const liftR = radius - 4;
    this.liftCircle = { x: liftX, y: py, r: liftR };
    this.liftIcon.setPosition(liftX, py - 2);
    this.liftLabel.setPosition(liftX, py + liftR + 9);
    this.liftHit.setPosition(liftX, py + 4);

    // Controls hint (bottom-centre).
    if (this.touch) {
      this.hintText.setText('Drag to move  ·  Tap to attack');
    } else if (w < 640) {
      this.hintText.setText('WASD Move · Space Attack · E Power · F Lift');
    } else {
      this.hintText.setText(
        `WASD / Arrows  Move   ·   Space  Attack   ·   E / Shift  Power   ·   F  Lift   ·   Esc  ${this.finishedGame ? 'Pause' : 'Editor'}`
      );
    }
    const hintPadX = 14;
    const hintW = Math.min(w - 20, this.hintText.width + hintPadX * 2);
    const hintX = Math.round(w / 2 - hintW / 2);
    drawRoundPanel(this.hudG, hintX, hintY, hintW, hintH, {
      fill: 0x0d0a1c,
      alpha: 0.8,
      border: UI.border,
      radius: 11
    });
    this.hintText.setPosition(w / 2, hintY + hintH / 2);

    // Boss bar sits just above the hint strip, kept clear of the power
    // button on narrow screens, with the name intro banner floating over the
    // upper-middle of the playfield.
    let bossW = Math.min(w - 24, 430);
    const bossH = 46;
    const bossRightLimit = w - 16 - radius * 2 - 12;
    let bossX = Math.round((w - bossW) / 2);
    if (bossX + bossW > bossRightLimit) {
      bossW = Math.max(160, bossRightLimit - 12);
      bossX = 12;
    }
    const bossY = hintY - 10 - bossH;
    this.bossBarRect = { x: bossX, y: bossY, w: bossW, h: bossH };
    this.bossIntro.setPosition(w / 2, Math.round(h * 0.26));
    const introW = Math.min(w - 32, 340);
    this.bossIntroBg.setScale(introW / 320, 1);
    this.bossIntroRule.setScale((introW - 56) / 264, 1);
  }

  update(time) {
    if (!this.play) return;
    const health = typeof this.play.health === 'number' ? this.play.health : 0;
    if (health !== this.lastHealth) {
      this.lastHealth = health;
      if (this.heartsNumeric) {
        if (this.healthText) {
          this.healthText
            .setText(`${Math.max(0, Math.round(health))}/${this.heartsTotal}`)
            .setColor(health <= 1 ? '#ff8a8a' : '#ffe0e4');
        }
        if (this.hearts[0]) {
          this.hearts[0].setTint(health > 0 ? 0xff6678 : 0x3b3458);
          this.hearts[0].setAlpha(health > 0 ? 1 : 0.7);
        }
      } else {
        for (let i = 0; i < this.hearts.length; i++) {
          const alive = i < health;
          this.hearts[i].setTint(alive ? 0xff6678 : 0x3b3458);
          this.hearts[i].setAlpha(alive ? 1 : 0.7);
        }
      }
    }

    const floorIndex = typeof this.play.floorIndex === 'number' ? this.play.floorIndex : 0;
    if (floorIndex !== this.lastFloor) {
      this.lastFloor = floorIndex;
      if (this.play.floor) renderMinimap(this, this.minimapKey, this.play.floor);
      const floorCount = typeof this.play.floorCount === 'number' ? this.play.floorCount : 1;
      this.floorText.setText(floorCount > 1 ? `Floor ${floorIndex + 1}/${floorCount}` : '');
    }

    const alive = typeof this.play.enemiesAlive === 'number' ? this.play.enemiesAlive : 0;
    const total = typeof this.play.enemyTotal === 'number' ? this.play.enemyTotal : 0;
    const defeated = total - alive;
    if (defeated !== this.lastAlive || total !== this.lastTotal) {
      this.lastAlive = defeated;
      this.lastTotal = total;
      this.enemyText.setText(`${defeated}/${total}`);
    }
    this.drawMinimapMarkers();
    this.drawPowerButton(time);
    this.drawLiftButton(time);
    this.drawBossBar(time);
  }

  /// The boss health bar: the guardian's name, its remaining health and an
  /// ENRAGED tag once the second phase begins. The name intro banner plays
  /// once when the boss first wakes.
  drawBossBar(time) {
    const g = this.bossBarG;
    const r = this.bossBarRect;
    if (!g || !r) return;
    const boss = this.play ? this.play.activeBoss : null;
    const alive = boss && boss.alive && boss.def;
    if (!alive) {
      g.clear();
      this.bossName.setVisible(false);
      this.bossPhaseText.setVisible(false);
      this.bossKey = null;
      return;
    }
    if (boss !== this.bossKey) {
      this.bossKey = boss;
      this.bossName.setText(boss.def.title);
      if (boss.introSeq && boss.introSeq !== this.bossLastSeq) {
        this.bossLastSeq = boss.introSeq;
        this.playBossIntro(boss.def.title);
      }
    }
    const frac = Phaser.Math.Clamp(boss.hp / Math.max(1, boss.maxHp), 0, 1);
    const enraged = !!boss.phase2;
    g.clear();
    drawRoundPanel(g, r.x, r.y, r.w, r.h, {
      fill: 0x110d22,
      alpha: 0.9,
      border: enraged ? 0xd94a5a : UI.gold,
      radius: 13
    });
    const nameY = r.y + 15;
    this.bossName.setVisible(true).setPosition(r.x + 14, nameY);
    this.bossName.setColor(enraged ? '#ff9a8a' : '#ffe08a');
    this.bossPhaseText.setVisible(enraged).setPosition(r.x + r.w - 14, nameY);
    if (enraged) this.bossPhaseText.setAlpha(0.65 + 0.35 * Math.sin(time * 0.012));
    const bx = r.x + 12;
    const by = r.y + 26;
    const bw = r.w - 24;
    const bh = 12;
    g.fillStyle(0x070611, 0.92);
    g.fillRoundedRect(bx, by, bw, bh, 6);
    const fillW = Math.max(0, bw * frac);
    if (fillW > 1) {
      g.fillStyle(enraged ? 0xe04a52 : 0xd9a03a, 1);
      g.fillRoundedRect(bx, by, Math.max(2, fillW), bh, 6);
      g.fillStyle(enraged ? 0xff8a7a : 0xffe08a, 0.55);
      g.fillRoundedRect(bx + 2, by + 2, Math.max(1, fillW - 4), 3, 2);
    }
    g.lineStyle(1.4, enraged ? 0xff7a6a : UI.gold, 0.9);
    g.strokeRoundedRect(bx, by, bw, bh, 6);
  }

  /// Clears any running intro banner tween or its hold timer.
  stopBossIntro() {
    if (this.bossIntroTween) {
      this.bossIntroTween.stop();
      this.bossIntroTween = null;
    }
    if (this.bossIntroHide) {
      this.bossIntroHide.remove();
      this.bossIntroHide = null;
    }
  }

  /// The name intro: a gold-trimmed banner that snaps in, holds, and fades out.
  playBossIntro(title) {
    this.stopBossIntro();
    this.bossIntroTitle.setText(String(title).toUpperCase());
    const intro = this.bossIntro;
    intro.setVisible(true).setAlpha(0).setScale(0.86);
    this.bossIntroTween = this.tweens.add({
      targets: intro,
      alpha: 1,
      scale: 1,
      duration: 240,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.bossIntroTween = null;
        this.bossIntroHide = this.time.delayedCall(1500, () => {
          this.bossIntroHide = null;
          this.bossIntroTween = this.tweens.add({
            targets: intro,
            alpha: 0,
            duration: 380,
            ease: 'Cubic.easeIn',
            onComplete: () => {
              intro.setVisible(false);
              this.bossIntroTween = null;
            }
          });
        });
      }
    });
  }

  /// The lift prompt: a cyan-ringed button that pulses while the hero stands
  /// on a paired shaft, and disappears everywhere else.
  drawLiftButton(time) {
    const g = this.liftG;
    const c = this.liftCircle;
    const can =
      !!(this.play && typeof this.play.canRideLift === 'function' && this.play.canRideLift());
    if (g && c) {
      g.clear();
      if (can) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 0.006);
        g.fillStyle(0x04030c, 0.35);
        g.fillCircle(c.x, c.y + 3, c.r);
        g.fillStyle(0x110d22, 0.92);
        g.fillCircle(c.x, c.y, c.r);
        g.lineStyle(2.4, 0x49d6ff, 0.7 + 0.3 * pulse);
        g.strokeCircle(c.x, c.y, c.r);
        g.lineStyle(2, 0x9de8ff, 0.2 + 0.25 * pulse);
        g.strokeCircle(c.x, c.y, c.r - 5);
      }
    }
    this.liftIcon.setVisible(can);
    this.liftLabel.setVisible(can);
    if (this.liftHit.input) this.liftHit.input.enabled = can;
  }

  /// The power button: a gold ring when ready, a dark wedge and a recharge arc
  /// with the remaining seconds while cooling down.
  drawPowerButton(time) {
    const g = this.powerG;
    const c = this.powerCircle;
    if (!g || !c) return;
    const state =
      this.play && typeof this.play.powerState === 'function'
        ? this.play.powerState()
        : { remaining: 0, total: 1, ready: true };
    g.clear();
    g.fillStyle(0x04030c, 0.35);
    g.fillCircle(c.x, c.y + 3, c.r);
    g.fillStyle(0x110d22, 0.9);
    g.fillCircle(c.x, c.y, c.r);
    g.lineStyle(2.4, state.ready ? UI.gold : 0x3a3260, 0.95);
    g.strokeCircle(c.x, c.y, c.r);
    if (!state.ready) {
      const frac = Phaser.Math.Clamp(state.remaining / Math.max(1, state.total), 0, 1);
      g.fillStyle(0x070611, 0.6);
      g.fillCircle(c.x, c.y, c.r - 2);
      if (frac < 1) {
        g.lineStyle(4, 0x8fd3ff, 0.95);
        g.beginPath();
        g.arc(c.x, c.y, c.r - 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - frac), false);
        g.strokePath();
      }
    } else {
      g.lineStyle(2, 0xffe08a, 0.35 + 0.25 * Math.sin(time * 0.005));
      g.strokeCircle(c.x, c.y, c.r - 5);
    }
    this.powerIcon.setAlpha(state.ready ? 1 : 0.4);
    this.powerCdText.setText(state.ready ? '' : (state.remaining / 1000).toFixed(1));
  }

  drawMinimapMarkers() {
    const g = this.minimapMarkers;
    const r = this.minimapRect;
    if (!g || !r) return;
    g.clear();
    const span = GRID * ISO_TILE;
    const mark = (lx, ly, color, radius) => {
      const x = r.x + (lx / span) * r.w;
      const y = r.y + (ly / span) * r.h;
      g.fillStyle(color, 1);
      g.fillCircle(x, y, radius);
      g.lineStyle(1, 0x0b0a18, 0.9);
      g.strokeCircle(x, y, radius);
    };
    if (Array.isArray(this.play.enemies)) {
      for (const enemy of this.play.enemies) {
        if (!enemy.alive || !enemy.go) continue;
        if (enemy.floorIndex !== this.play.floorIndex) continue;
        mark(enemy.go.x, enemy.go.y, 0xe45757, 2.2);
      }
    }
    if (this.play.heroBody) mark(this.play.heroBody.x, this.play.heroBody.y, 0xf4b942, 2.6);
  }
}
