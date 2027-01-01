// First scene to run: builds every texture procedurally, registers the UI icons
// and hands over to the title screen. There are no image files to load.
// Finished games also initialize persistent storage (AppData files in the
// Windows executable, localStorage in the browser), load saved options and the
// save-slot index before the title screen appears.

import { buildArt } from '../core/art.js';
import { buildHeroArt } from '../sprites/heroes.js';
import { registerIcons } from '../icons.js';
import { UI } from '../sprites/palette.js';
import { applyExportData } from '../core/exportdata.js';
import { isFinishedGame } from '../core/finished.js';
import { initRuntimeStorage } from '../core/storage.js';
import { initSettings } from '../core/settings.js';
import { initSaves } from '../core/saves.js';

const ICONS = [
  'play', 'hammer', 'house', 'rotate-ccw', 'heart', 'skull', 'trophy',
  'swords', 'eraser', 'hand', 'arrow-left', 'sparkles', 'shield',
  'paintbrush', 'pencil', 'paint-bucket', 'pipette', 'copy', 'clipboard-paste',
  'trash-2', 'flip-horizontal', 'layers', 'save', 'plus', 'chevron-left',
  'chevron-right', 'box', 'undo-2', 'redo-2', 'minus', 'square',
  'flame', 'chevrons-right', 'wind', 'chevrons-up-down', 'arrow-up-down',
  'music', 'volume-2', 'link', 'download', 'monitor', 'file-text', 'check-circle',
  // Runtime menus and exporter controls.
  'settings', 'log-out', 'x', 'check', 'keyboard', 'gamepad-2', 'folder-open',
  'menu', 'image', 'upload', 'folder', 'save-all', 'circle-play', 'palette',
  'type', 'mouse-pointer', 'maximize', 'minimize', 'files', 'clock'
];

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create() {
    this.cameras.main.setBackgroundColor(UI.bg);
    // Exported standalone builds carry their content in window.DUNGEON_FORGE_EXPORT;
    // seed local storage before any scene reads levels, sprites, music or effects
    // (finished builds read the payload directly instead).
    applyExportData();
    buildArt(this);
    buildHeroArt(this);
    registerIcons(this, ICONS, 24, '#ffffff');

    if (!isFinishedGame()) {
      this.scene.start('Menu');
      return;
    }

    let started = false;
    const start = () => {
      if (started || !this.sys.isActive()) return;
      started = true;
      this.scene.start('Title');
    };
    (async () => {
      try {
        await initRuntimeStorage();
        await initSettings();
        await initSaves();
      } catch (err) {
        // A broken storage backend must not stop the game from starting.
      }
      start();
    })();
    // Safety net: never hang on a stuck storage probe.
    this.time.delayedCall(2500, start);
  }
}
