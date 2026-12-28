// The Music Maker: a chiptune step tracker. Four instrument tracks — pulse
// lead, triangle bass, pulse harmony and noise drums — share a 16-step grid
// that can stretch to four pages, with tempo control, seamless looping preview
// playback, named songs saved in the local music library and theme assignment
// for the menu and the current level.

import { UI } from '../sprites/palette.js';
import { makeButton, drawRoundPanel, bodyStyle, displayStyle, isTouchDevice } from '../core/ui.js';
import {
  TRACKS,
  STEPS_PER_PAGE,
  MAX_PAGES,
  MAX_STEPS,
  NAME_MAX,
  emptySong,
  loadMusicLibrary,
  saveMusicLibrary,
  nextSongName,
  trackById,
  clampBpm,
  clampName,
  stepDuration,
  previewSong,
  stopMusic,
  playheadStep,
  isPreviewing,
  auditionNote,
  tickMusic
} from '../core/music.js';
import { loadLevel, saveLevel } from '../core/level.js';
import { haptic } from '../haptics.js';

const KEY_ROWS = ['ABCDEFGHI', 'JKLMNOPQR', 'STUVWXYZ0', '123456789'];

function cssColor(color) {
  return `#${color.toString(16).padStart(6, '0')}`;
}

export class MusicScene extends Phaser.Scene {
  constructor() {
    super('Music');
  }

  create() {
    this.cameras.main.setBackgroundColor(UI.bg);
    this.leaving = false;
    this.touch = isTouchDevice();

    this.library = loadMusicLibrary();
    this.songIndex = 0;
    this.song = this.library.songs[0];
    this.level = loadLevel();
    this.page = 0;
    this.trackId = 'lead';
    this.noteIndex = 1;

    this.uiObjects = [];
    this.overlayObjects = [];
    this.nameEditor = null;
    this.nameValueText = null;
    this.grid = null;
    this.gridG = null;
    this.playheadG = null;
    this.cellTexts = [];
    this.stepTexts = [];
    this.lastPhCol = -2;
    this.trackButtons = [];
    this.noteButtons = [];
    this.noteRow = null;
    this.pageButtons = [];
    this.playButton = null;
    this.transportPlaying = null;
    this.bpmText = null;
    this.statusText = null;
    this.songNameButton = null;
    this.deleteSongButton = null;
    this.menuThemeButton = null;
    this.levelThemeButton = null;
    this.hintText = null;
    this.titleText = null;
    this.loopText = null;

    this.painting = false;
    this.paintPointerId = -1;
    this.paintRow = -1;
    this.paintValue = 0;
    this.lastPaintCol = -1;

    this.deleteArmed = false;
    this.deleteTimer = null;
    this.saveTimer = null;
    this.flashMessage = null;
    this.flashTimer = null;
    this.saveState = 'Saved';

    stopMusic();

    this.input.on('pointerdown', this.onPointerDown, this);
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
      stopMusic();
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
    this.gridG = null;
    this.playheadG = null;
    this.cellTexts = [];
    this.stepTexts = [];
    this.trackButtons = [];
    this.noteButtons = [];
    this.noteRow = null;
    this.pageButtons = [];
    this.playButton = null;
    this.bpmText = null;
    this.statusText = null;
    this.songNameButton = null;
    this.prevSongButton = null;
    this.nextSongButton = null;
    this.newSongButton = null;
    this.deleteSongButton = null;
    this.menuThemeButton = null;
    this.levelThemeButton = null;
    this.hintText = null;
    this.titleText = null;
    this.loopText = null;
    this.backButton = null;
    this.saveButton = null;
    this.transportPlaying = null;
    this.grid = null;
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

    const rowGap = 5;
    let y = topH + 6;
    const songH = 36;
    this.buildSongRow(margin, y, innerW, songH);
    y += songH + rowGap;
    const transportH = 42;
    this.buildTransport(margin, y, innerW, transportH);
    y += transportH + rowGap;
    const pageH = 28;
    this.buildPageRow(margin, y, innerW, pageH);
    y += pageH + rowGap;

    const hintH = 22;
    const hintY = h - hintH - 6;
    this.buildHint(w / 2, hintY + hintH / 2, innerW);

    const themeH = 32;
    const themeGap = 4;
    const themesH = themeH * 2 + themeGap;
    const bottomY = hintY - 6 - themesH;
    const noteH = 36;
    const noteY = bottomY - rowGap - noteH;
    const trackH = 34;
    const trackY = noteY - rowGap - trackH;
    const gridAvailH = Math.max(110, trackY - rowGap - y);
    this.buildGrid(margin, y, innerW, gridAvailH);
    this.buildTrackRow(margin, trackY, innerW, trackH);
    this.buildNoteRow(margin, noteY, innerW, noteH);
    this.buildThemeRows(margin, bottomY, innerW, themeH, themeGap);
  }

  buildLandscape(w, h) {
    const margin = 10;
    const topH = 44;
    this.buildTopBar(w, topH, margin);

    const gap = 8;
    const hintH = 22;
    const pageH = 28;
    const themeH = 32;
    const themeGap = 4;

    // The right column needs room for the song, transport, instrument, note
    // and theme rows; the grid takes whatever width remains on the left.
    const minRight = Math.min(236, Math.floor(w * 0.36));
    const maxLeft = w - margin * 2 - gap - minRight;
    const leftW = Math.max(230, Math.min(Math.floor((w - margin * 2 - gap) * 0.58), maxLeft));
    const leftX = margin;
    const gridTop = topH + 12;
    const pageY = h - hintH - 10 - pageH;
    this.buildGrid(leftX, gridTop, leftW, Math.max(110, pageY - 8 - gridTop));
    this.buildPageRow(leftX, pageY, leftW, pageH);
    this.buildHint(leftX + leftW / 2, h - hintH / 2 - 4, leftW);

    const rx = leftX + leftW + gap;
    const rw = Math.max(150, w - margin - rx);
    let y = topH + 8;
    const songH = 36;
    this.buildSongRow(rx, y, rw, songH);
    y += songH + 6;
    const transportH = 42;
    this.buildTransport(rx, y, rw, transportH);
    y += transportH + 6;
    const trackH = 34;
    this.buildTrackRow(rx, y, rw, trackH);
    y += trackH + 6;
    const noteH = 36;
    this.buildNoteRow(rx, y, rw, noteH);
    y += noteH + 8;
    this.buildThemeRows(rx, y, rw, themeH, themeGap);
  }

  /// Small tinted pad button: used for the instrument chips, the note palette
  /// and the keys of the name editor.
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
      text.setColor(state.active ? cssColor(state.color) : '#cfc8e2');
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
    const titleStr = w < 430 ? 'MUSIC' : 'MUSIC MAKER';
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

  buildSongRow(x, y, w, h) {
    const gap = 4;
    const arrowW = Math.min(32, Math.floor(w * 0.09));
    const actW = Math.min(34, Math.floor(w * 0.1));
    const nameW = Math.max(60, w - arrowW * 2 - actW * 2 - gap * 4);
    const cy = y + h / 2;
    let bx = x;
    this.prevSongButton = this.track(
      makeButton(this, {
        x: bx + arrowW / 2,
        y: cy,
        w: arrowW,
        h,
        icon: 'chevron-left',
        iconSize: 18,
        variant: 'ghost',
        onClick: () => this.selectSong(this.songIndex - 1)
      })
    );
    bx += arrowW + gap;
    this.songNameButton = this.track(
      makeButton(this, {
        x: bx + nameW / 2,
        y: cy,
        w: nameW,
        h,
        label: this.song.name,
        icon: 'pencil',
        iconSize: 14,
        variant: 'secondary',
        fontSize: w < 340 ? 12 : 13,
        onClick: () => this.openNameEditor()
      })
    );
    bx += nameW + gap;
    this.nextSongButton = this.track(
      makeButton(this, {
        x: bx + arrowW / 2,
        y: cy,
        w: arrowW,
        h,
        icon: 'chevron-right',
        iconSize: 18,
        variant: 'ghost',
        onClick: () => this.selectSong(this.songIndex + 1)
      })
    );
    bx += arrowW + gap;
    this.newSongButton = this.track(
      makeButton(this, {
        x: bx + actW / 2,
        y: cy,
        w: actW,
        h,
        icon: 'plus',
        iconSize: 18,
        variant: 'ghost',
        onClick: () => this.newSong()
      })
    );
    bx += actW + gap;
    this.deleteSongButton = this.track(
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

  buildTransport(x, y, w, h) {
    const cy = y + h / 2;
    const playW = Math.max(64, Math.min(104, Math.floor(w * 0.3)));
    this.playButton = this.track(
      makeButton(this, {
        x: x + playW / 2,
        y: cy,
        w: playW,
        h: h - 2,
        label: 'Play',
        icon: 'play',
        iconSize: 18,
        variant: 'primary',
        fontSize: 15,
        onClick: () => this.togglePlay()
      })
    );
    this.transportPlaying = null;
    let bx = x + playW + 8;
    const stepW = 32;
    this.track(
      makeButton(this, {
        x: bx + stepW / 2,
        y: cy,
        w: stepW,
        h: h - 4,
        icon: 'minus',
        iconSize: 16,
        variant: 'ghost',
        onClick: () => this.changeBpm(-5)
      })
    );
    bx += stepW + 4;
    const bpmW = Math.max(44, Math.min(104, w - playW - 8 - (stepW + 4) * 2 - 8));
    this.bpmText = this.track(
      this.add
        .text(bx + bpmW / 2, cy, `${this.song.bpm} BPM`, bodyStyle(14, '#ffe08a'))
        .setOrigin(0.5)
        .setDepth(300020)
    );
    bx += bpmW + 4;
    this.track(
      makeButton(this, {
        x: bx + stepW / 2,
        y: cy,
        w: stepW,
        h: h - 4,
        icon: 'plus',
        iconSize: 16,
        variant: 'ghost',
        onClick: () => this.changeBpm(5)
      })
    );
    bx += stepW + 8;
    this.statusText = this.track(
      this.add
        .text(x + w, cy, this.saveState, bodyStyle(11, '#8f88aa'))
        .setOrigin(1, 0.5)
        .setDepth(300020)
    );
    if (x + w - bx < 42) this.statusText.setVisible(false);
  }

  buildPageRow(x, y, w, h) {
    const cy = y + h / 2;
    const caption = this.track(
      this.add.text(x, cy, 'Page', bodyStyle(11, '#8f88aa')).setOrigin(0, 0.5).setDepth(300020)
    );
    let bx = x + caption.width + 8;
    const gap = 4;
    const btnW = Math.min(38, Math.floor((w - caption.width - 8 - gap * 3 - 64) / 4));
    this.pageButtons = [];
    for (let i = 0; i < MAX_PAGES; i++) {
      const btn = this.track(
        makeButton(this, {
          x: bx + btnW / 2,
          y: cy,
          w: Math.max(24, btnW),
          h: h - 2,
          label: String(i + 1),
          fontSize: 13,
          variant: 'secondary',
          onClick: () => this.setPage(i)
        })
      );
      this.pageButtons.push(btn);
      bx += Math.max(24, btnW) + gap;
    }
    this.loopText = this.track(
      this.add.text(x + w, cy, '', bodyStyle(10, '#8f88aa')).setOrigin(1, 0.5).setDepth(300020)
    );
  }

  buildGrid(x, y, w, availH) {
    const headerH = 14;
    const rowCount = TRACKS.length;
    const rowH = Phaser.Math.Clamp(Math.floor((availH - headerH) / rowCount), 34, 64);
    const cellW = w / STEPS_PER_PAGE;
    const gridH = headerH + rowH * rowCount;
    const top = Math.round(y + Math.max(0, (availH - gridH) / 2));
    this.grid = { x, y: top, w, headerH, rowH, cellW };
    this.gridG = this.track(this.add.graphics().setDepth(100));
    this.playheadG = this.track(this.add.graphics().setDepth(120));
    this.lastPhCol = -2;

    this.stepTexts = [];
    for (let c = 0; c < STEPS_PER_PAGE; c++) {
      this.stepTexts.push(
        this.track(
          this.add
            .text(x + c * cellW + cellW / 2, top + headerH / 2, String(c + 1), bodyStyle(9, '#8f88aa'))
            .setOrigin(0.5)
            .setDepth(110)
        )
      );
    }
    this.cellTexts = [];
    for (let r = 0; r < rowCount; r++) {
      const row = [];
      for (let c = 0; c < STEPS_PER_PAGE; c++) {
        row.push(
          this.track(
            this.add
              .text(0, 0, '', bodyStyle(9, '#161226'))
              .setOrigin(0.5)
              .setDepth(112)
              .setVisible(false)
          )
        );
      }
      this.cellTexts.push(row);
    }
  }

  buildTrackRow(x, y, w, h) {
    const gap = 4;
    const bw = (w - gap * (TRACKS.length - 1)) / TRACKS.length;
    this.trackButtons = [];
    for (let i = 0; i < TRACKS.length; i++) {
      const track = TRACKS[i];
      const pad = this.makePad({
        x: x + i * (bw + gap) + bw / 2,
        y: y + h / 2,
        w: bw,
        h,
        label: track.name,
        fontSize: 12,
        color: track.color,
        active: track.id === this.trackId,
        onClick: () => this.selectTrack(track.id)
      });
      this.track(pad.container);
      this.trackButtons.push({ id: track.id, color: track.color, pad });
    }
  }

  buildNoteRow(x, y, w, h) {
    this.noteRow = { x, y, w, h };
    this.rebuildNoteButtons();
  }

  buildThemeRows(x, y, w, h, gap) {
    this.menuThemeButton = this.track(
      makeButton(this, {
        x: x + w / 2,
        y: y + h / 2,
        w,
        h,
        label: 'Menu theme: None',
        icon: 'music',
        iconSize: 16,
        variant: 'secondary',
        fontSize: 12,
        onClick: () => this.cycleMenuTheme()
      })
    );
    this.levelThemeButton = this.track(
      makeButton(this, {
        x: x + w / 2,
        y: y + h + gap + h / 2,
        w,
        h,
        label: 'Level theme: None',
        icon: 'volume-2',
        iconSize: 16,
        variant: 'secondary',
        fontSize: 12,
        onClick: () => this.cycleLevelTheme()
      })
    );
  }

  buildHint(cx, cy, wrapW) {
    this.hintText = this.track(
      this.add
        .text(cx, cy, '', bodyStyle(11, '#b4adce', { align: 'center', wordWrap: { width: Math.max(120, wrapW) } }))
        .setOrigin(0.5)
        .setDepth(300020)
    );
    this.updateHint();
  }

  // --- Refreshing the interface ----------------------------------------------

  refreshAll() {
    this.refreshSongRow();
    this.refreshTransport();
    this.refreshBpm();
    this.refreshPageButtons();
    this.refreshTrackButtons();
    this.rebuildNoteButtons();
    this.refreshThemeLabels();
    this.redrawGrid();
    this.updateHint();
  }

  refreshSongRow() {
    if (this.songNameButton) this.songNameButton.setLabel(this.song.name);
    if (this.deleteSongButton) this.deleteSongButton.setVariant(this.deleteArmed ? 'danger' : 'ghost');
  }

  refreshTransport() {
    if (!this.playButton) return;
    const playing = isPreviewing(this.song.id);
    if (this.transportPlaying === playing) return;
    this.transportPlaying = playing;
    this.playButton.setLabel(playing ? 'Stop' : 'Play');
    this.playButton.setVariant(playing ? 'danger' : 'primary');
    if (this.playButton.iconImage) {
      this.playButton.iconImage.setTexture(playing ? 'icon-square' : 'icon-play');
      this.playButton.iconImage.setDisplaySize(18, 18);
    }
  }

  refreshBpm() {
    if (this.bpmText) this.bpmText.setText(`${this.song.bpm} BPM`);
  }

  refreshPageButtons() {
    for (let i = 0; i < this.pageButtons.length; i++) {
      const active = i === this.page;
      const exists = i < this.song.pages;
      const btn = this.pageButtons[i];
      btn.setVariant(active ? 'primary' : exists ? 'secondary' : 'ghost');
      btn.setEnabled(true);
      btn.setAlpha(exists || active ? 1 : 0.72);
    }
    if (this.loopText) {
      const steps = this.song.pages * STEPS_PER_PAGE;
      const secs = steps * stepDuration(this.song.bpm);
      this.loopText.setText(`${steps} steps · ${secs.toFixed(1)}s`);
    }
  }

  refreshTrackButtons() {
    for (const entry of this.trackButtons) {
      entry.pad.setActive(entry.id === this.trackId, entry.color);
    }
  }

  rebuildNoteButtons() {
    for (const pad of this.noteButtons) {
      this.uiObjects = this.uiObjects.filter((o) => o !== pad.container);
      pad.container.destroy();
    }
    this.noteButtons = [];
    const row = this.noteRow;
    if (!row) return;
    const track = trackById(this.trackId);
    const count = track.notes.length + 1;
    const gap = 4;
    const w = (row.w - gap * (count - 1)) / count;
    for (let i = 0; i < count; i++) {
      const isRest = i === track.notes.length;
      const label = isRest ? 'Rest' : track.notes[i].label;
      const pad = this.makePad({
        x: row.x + i * (w + gap) + w / 2,
        y: row.y + row.h / 2,
        w,
        h: row.h,
        label,
        fontSize: w < 34 ? 9 : w < 48 ? 10 : 12,
        active: isRest ? this.noteIndex === 0 : this.noteIndex === i + 1,
        color: track.color,
        onClick: () => this.onNotePad(i)
      });
      this.track(pad.container);
      this.noteButtons.push(pad);
    }
  }

  refreshNoteButtons() {
    const track = trackById(this.trackId);
    for (let i = 0; i < this.noteButtons.length; i++) {
      const isRest = i === track.notes.length;
      this.noteButtons[i].setActive(isRest ? this.noteIndex === 0 : this.noteIndex === i + 1);
    }
  }

  refreshThemeLabels() {
    if (this.menuThemeButton) {
      this.menuThemeButton.setLabel(`Menu theme: ${this.themeName(this.library.menuThemeId)}`);
    }
    if (this.levelThemeButton) {
      this.levelThemeButton.setLabel(`Level theme: ${this.themeName(this.level.musicId)}`);
    }
  }

  themeName(songId) {
    if (!songId) return 'None';
    const song = this.library.songs.find((s) => s.id === songId);
    return song ? song.name : 'None';
  }

  updateHint() {
    if (!this.hintText || !this.hintText.active) return;
    let base;
    if (this.flashMessage) base = this.flashMessage;
    else if (this.nameEditor) base = 'Type a song name, then tap Done';
    else if (this.touch) base = 'Pick a track and note, then tap or drag steps';
    else base = 'Tap or drag steps  ·  Space plays  ·  Esc goes back';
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
    if (this.statusText && this.statusText.active) this.statusText.setText(this.saveState);
    this.updateHint();
  }

  saveNow(announce) {
    if (this.saveTimer) {
      this.saveTimer.remove();
      this.saveTimer = null;
    }
    const ok = saveMusicLibrary(this.library);
    this.saveState = ok ? 'Saved' : 'Storage off';
    if (this.statusText && this.statusText.active) this.statusText.setText(this.saveState);
    this.updateHint();
    if (announce) this.flash(ok ? 'Song saved' : 'Storage unavailable');
    return ok;
  }

  // --- Grid editing ----------------------------------------------------------

  cellAt(px, py) {
    const g = this.grid;
    if (!g) return null;
    const col = Math.floor((px - g.x) / g.cellW);
    const row = Math.floor((py - (g.y + g.headerH)) / g.rowH);
    if (col < 0 || col >= STEPS_PER_PAGE || row < 0 || row >= TRACKS.length) return null;
    return { row, col, step: this.page * STEPS_PER_PAGE + col, trackId: TRACKS[row].id };
  }

  onPointerDown(pointer) {
    if (this.leaving || this.nameEditor) return;
    const cell = this.cellAt(pointer.x, pointer.y);
    if (!cell) return;
    const track = TRACKS[cell.row];
    // Tapping a row also selects its instrument so the palette matches.
    if (this.trackId !== track.id) {
      this.trackId = track.id;
      this.clampNoteSelection();
      this.refreshTrackButtons();
      this.rebuildNoteButtons();
    }
    const value = this.noteIndex;
    const cur = this.song.tracks[track.id][cell.step];
    let next;
    if (value === 0) next = 0;
    else next = cur === value ? 0 : value;
    this.painting = true;
    this.paintPointerId = pointer.id;
    this.paintRow = cell.row;
    this.paintValue = next;
    this.lastPaintCol = cell.col;
    if (cur !== next) this.setStep(track.id, cell.step, next, false);
    haptic('tick');
  }

  onPointerMove(pointer) {
    if (!this.painting || pointer.id !== this.paintPointerId || this.nameEditor) return;
    const cell = this.cellAt(pointer.x, pointer.y);
    if (!cell || cell.row !== this.paintRow) return;
    if (cell.col === this.lastPaintCol) return;
    this.lastPaintCol = cell.col;
    this.setStep(TRACKS[this.paintRow].id, cell.step, this.paintValue, true);
  }

  onPointerUp(pointer) {
    if (pointer.id !== this.paintPointerId) return;
    this.painting = false;
    this.paintPointerId = -1;
    this.paintRow = -1;
    this.lastPaintCol = -1;
  }

  setStep(trackId, step, value, quiet) {
    if (step < 0 || step >= MAX_STEPS) return;
    const steps = this.song.tracks[trackId];
    if (!steps || steps[step] === value) return;
    steps[step] = value;
    this.redrawGrid();
    if (!quiet) haptic('tick');
    this.scheduleSave();
  }

  selectTrack(id) {
    if (this.trackId === id) return;
    this.trackId = id;
    this.clampNoteSelection();
    this.refreshTrackButtons();
    this.rebuildNoteButtons();
    this.redrawGrid();
  }

  clampNoteSelection() {
    const track = trackById(this.trackId);
    if (this.noteIndex > track.notes.length) this.noteIndex = track.notes.length;
  }

  onNotePad(index) {
    const track = trackById(this.trackId);
    if (index < track.notes.length) {
      this.noteIndex = index + 1;
      auditionNote(track.id, this.noteIndex);
    } else {
      this.noteIndex = 0;
    }
    this.refreshNoteButtons();
  }

  redrawGrid() {
    const g = this.gridG;
    const grid = this.grid;
    if (!g || !grid) return;
    g.clear();
    const total = this.song.pages * STEPS_PER_PAGE;
    for (let r = 0; r < TRACKS.length; r++) {
      const track = TRACKS[r];
      const rowY = grid.y + grid.headerH + r * grid.rowH;
      const selected = track.id === this.trackId;
      g.fillStyle(selected ? 0x1c1636 : 0x130f26, selected ? 0.95 : 0.8);
      g.fillRoundedRect(grid.x, rowY + 1, grid.w, grid.rowH - 2, 6);
      if (selected) {
        g.lineStyle(1.2, track.color, 0.5);
        g.strokeRoundedRect(grid.x, rowY + 1, grid.w, grid.rowH - 2, 6);
      }
      for (let c = 0; c < STEPS_PER_PAGE; c++) {
        const step = this.page * STEPS_PER_PAGE + c;
        const cx = grid.x + c * grid.cellW;
        const cellX = cx + 1.5;
        const cellY = rowY + 4;
        const cellW = grid.cellW - 3;
        const cellH = grid.rowH - 8;
        const within = step < total;
        const value = within ? this.song.tracks[track.id][step] : 0;
        const txt = this.cellTexts[r] && this.cellTexts[r][c];
        if (c % 4 === 0) {
          g.fillStyle(0xffffff, 0.045);
          g.fillRect(cx, rowY + 1, grid.cellW, grid.rowH - 2);
        }
        if (value) {
          const note = track.notes[value - 1];
          g.fillStyle(track.color, 0.9);
          g.fillRoundedRect(cellX, cellY, cellW, cellH, 4);
          g.lineStyle(1, 0x0d0a1c, 0.55);
          g.strokeRoundedRect(cellX, cellY, cellW, cellH, 4);
          if (txt) {
            txt.setVisible(true)
              .setText(track.code && note.code ? note.code : note.label)
              .setPosition(cellX + cellW / 2, cellY + cellH / 2)
              .setFontSize(cellW < 18 ? 7 : cellW < 24 ? 8 : 9);
          }
        } else {
          g.fillStyle(within ? 0x241d44 : 0x191430, within ? 0.85 : 0.45);
          g.fillRoundedRect(cellX, cellY, cellW, cellH, 4);
          g.lineStyle(1, 0x3a3260, within ? 0.5 : 0.22);
          g.strokeRoundedRect(cellX, cellY, cellW, cellH, 4);
          if (txt) txt.setVisible(false);
        }
      }
    }
    g.lineStyle(1, UI.border, 0.45);
    g.lineBetween(grid.x, grid.y + grid.headerH - 1, grid.x + grid.w, grid.y + grid.headerH - 1);
    this.drawPlayhead();
  }

  drawPlayhead() {
    const g = this.playheadG;
    const grid = this.grid;
    if (!g || !grid) return;
    const step = playheadStep();
    let col = -1;
    if (step >= 0 && Math.floor(step / STEPS_PER_PAGE) === this.page) {
      col = step % STEPS_PER_PAGE;
    }
    if (col === this.lastPhCol) return;
    this.lastPhCol = col;
    g.clear();
    for (let i = 0; i < this.stepTexts.length; i++) {
      this.stepTexts[i].setColor(i === col ? '#ffe08a' : '#8f88aa');
    }
    if (col < 0) return;
    const x = grid.x + col * grid.cellW;
    g.lineStyle(2, 0xfff3c4, 0.9);
    g.strokeRoundedRect(x + 0.5, grid.y + grid.headerH - 3, grid.cellW - 1, grid.rowH * TRACKS.length + 5, 5);
  }

  // --- Transport, pages, songs ------------------------------------------------

  togglePlay() {
    if (isPreviewing(this.song.id)) stopMusic();
    else previewSong(this.song);
    this.refreshTransport();
    haptic('tick');
  }

  changeBpm(delta) {
    this.song.bpm = clampBpm(this.song.bpm + delta);
    this.refreshBpm();
    this.refreshPageButtons();
    this.scheduleSave();
    haptic('tick');
  }

  setPage(index) {
    const i = Phaser.Math.Clamp(index, 0, MAX_PAGES - 1);
    if (i >= this.song.pages) {
      this.song.pages = i + 1;
      this.scheduleSave();
      this.flash(`Song extended to ${this.song.pages} pages`);
    }
    this.page = i;
    this.refreshPageButtons();
    this.redrawGrid();
    haptic('tick');
  }

  selectSong(index) {
    const n = this.library.songs.length;
    if (!n) return;
    const next = ((index % n) + n) % n;
    if (next === this.songIndex) return;
    const wasPreview = isPreviewing(this.song.id);
    this.saveNow();
    this.songIndex = next;
    this.song = this.library.songs[next];
    this.page = Math.min(this.page, this.song.pages - 1);
    this.clampNoteSelection();
    if (wasPreview) previewSong(this.song);
    this.refreshAll();
    haptic('tick');
  }

  newSong() {
    const wasPreview = isPreviewing(this.song.id);
    this.saveNow();
    const song = emptySong(nextSongName(this.library));
    this.library.songs.push(song);
    this.songIndex = this.library.songs.length - 1;
    this.song = song;
    this.page = 0;
    this.trackId = 'lead';
    this.noteIndex = 1;
    if (wasPreview) stopMusic();
    saveMusicLibrary(this.library);
    this.refreshAll();
    this.flash('New song — tap its name to rename it');
  }

  handleDelete() {
    if (!this.deleteArmed) {
      this.deleteArmed = true;
      if (this.deleteSongButton) this.deleteSongButton.setVariant('danger');
      this.flash('Tap delete again to remove this song');
      if (this.deleteTimer) this.deleteTimer.remove();
      this.deleteTimer = this.time.delayedCall(2600, () => {
        this.deleteTimer = null;
        this.deleteArmed = false;
        this.refreshSongRow();
        this.updateHint();
      });
      return;
    }
    this.deleteArmed = false;
    if (this.deleteTimer) {
      this.deleteTimer.remove();
      this.deleteTimer = null;
    }
    this.deleteCurrentSong();
  }

  deleteCurrentSong() {
    const removed = this.song;
    const songs = this.library.songs;
    if (isPreviewing(removed.id)) stopMusic();
    if (songs.length <= 1) {
      const fresh = emptySong('Song 1');
      songs.length = 0;
      songs.push(fresh);
      this.songIndex = 0;
      this.song = fresh;
    } else {
      songs.splice(this.songIndex, 1);
      this.songIndex = Math.min(this.songIndex, songs.length - 1);
      this.song = songs[this.songIndex];
    }
    this.page = Math.min(this.page, this.song.pages - 1);
    if (this.library.menuThemeId === removed.id) this.library.menuThemeId = null;
    if (this.level.musicId === removed.id) {
      this.level.musicId = null;
      saveLevel(this.level);
    }
    saveMusicLibrary(this.library);
    this.refreshAll();
    haptic('impact');
    this.flash(`Removed "${removed.name}"`);
  }

  cycleMenuTheme() {
    const ids = [null, ...this.library.songs.map((s) => s.id)];
    const current = this.library.menuThemeId || null;
    this.library.menuThemeId = ids[(ids.indexOf(current) + 1) % ids.length];
    saveMusicLibrary(this.library);
    this.refreshThemeLabels();
    haptic('tick');
    this.flash(
      this.library.menuThemeId
        ? `Menu theme set to ${this.themeName(this.library.menuThemeId)}`
        : 'Menu theme cleared'
    );
  }

  cycleLevelTheme() {
    const ids = [null, ...this.library.songs.map((s) => s.id)];
    const current = this.level.musicId || null;
    const next = ids[(ids.indexOf(current) + 1) % ids.length];
    this.level.musicId = next;
    saveLevel(this.level);
    this.refreshThemeLabels();
    haptic('tick');
    this.flash(next ? `Level theme set to ${this.themeName(next)}` : 'Level theme cleared');
  }

  // --- Naming a song ---------------------------------------------------------

  openNameEditor() {
    if (this.nameEditor) return;
    this.nameEditor = { value: this.song.name };
    this.buildNameOverlay();
    this.updateHint();
  }

  closeNameEditor(apply) {
    if (!this.nameEditor) return;
    if (apply) {
      const name = clampName(this.nameEditor.value);
      if (name) this.song.name = name;
      this.scheduleSave();
      this.refreshSongRow();
      this.refreshThemeLabels();
      this.flash(`Named "${this.song.name}"`);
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
        .text(w / 2, panelY + padTop + titleH / 2, 'NAME SONG', {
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
    if (this.nameEditor.value.length >= NAME_MAX) return;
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

  // --- Keyboard, resize and lifecycle -----------------------------------------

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
    if (event.repeat) return;
    if (event.code === 'Escape') {
      this.goBack();
    } else if (event.code === 'Space') {
      if (event.preventDefault) event.preventDefault();
      this.togglePlay();
    }
  }

  goBack() {
    if (this.leaving) return;
    this.leaving = true;
    this.closeNameEditor(false);
    this.saveNow();
    stopMusic();
    this.scene.start('Menu');
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    this.buildUi(gameSize);
  }

  update() {
    tickMusic();
    this.drawPlayhead();
    this.refreshTransport();
  }
}
