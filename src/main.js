// Entry point: the Phaser game configuration and nothing else. Gameplay lives
// in scenes under src/scenes/.

import { BootScene } from './scenes/BootScene.js';
import { StartScene } from './scenes/StartScene.js';
import { TitleScene } from './scenes/TitleScene.js';
import { MenuScene } from './scenes/MenuScene.js';
import { BuilderScene } from './scenes/BuilderScene.js';
import { PlayScene } from './scenes/PlayScene.js';
import { HudScene } from './scenes/HudScene.js';
import { ResultScene } from './scenes/ResultScene.js';
import { OptionsScene } from './scenes/OptionsScene.js';
import { PauseScene } from './scenes/PauseScene.js';
import { SaveLoadScene } from './scenes/SaveLoadScene.js';
import { SpriteStudioScene } from './scenes/SpriteStudioScene.js';
import { MusicScene } from './scenes/MusicScene.js';
import { SfxScene } from './scenes/SfxScene.js';
import { ExportScene } from './scenes/ExportScene.js';
import { isFinishedGame } from './core/finished.js';
import { runRuntimeSelfTest } from './core/selftest.js';

// The exporter's preflight boots this same runtime inside a hidden iframe with
// the export payload handed over by the parent window and isolated in-memory
// storage, so the checks never touch the editor's own data.
const runtimeTest =
  typeof window !== 'undefined' &&
  typeof location !== 'undefined' &&
  new URLSearchParams(location.search).get('runtimeTest') === '1';
if (runtimeTest && window.parent && window.parent !== window) {
  try {
    const payload = window.parent.__DUNGEON_FORGE_TEST_PAYLOAD__;
    if (payload && typeof payload === 'object') {
      window.DUNGEON_FORGE_EXPORT = payload;
      window.__DUNGEON_FORGE_TEST_MEMORY__ = true;
    }
  } catch (err) {
    // Cross-origin parent or no test payload: fall back to the page's own data.
  }
}

// A finished build (exported Windows game or staged release) registers the
// play runtime: Boot → Title → Play → Result, plus the Options, Pause and
// Save/Load menus. The builder, studios, music maker, SFX maker and export
// panel do not exist there, so the game cannot be edited.
const finished = isFinishedGame();
const scenes = finished
  ? [
      BootScene,
      TitleScene,
      PlayScene,
      HudScene,
      ResultScene,
      OptionsScene,
      PauseScene,
      SaveLoadScene
    ]
  : [
      BootScene,
      MenuScene,
      BuilderScene,
      PlayScene,
      HudScene,
      ResultScene,
      SpriteStudioScene,
      MusicScene,
      SfxScene,
      ExportScene
    ];
void StartScene;

// On window so the running game can be inspected from outside the module graph.
window.game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'stage',
  backgroundColor: '#090813',

  // Crisp pixel art everywhere: 24×24 heroes and monsters stay sharp when the
  // camera zooms in, and UI icons stay readable.
  pixelArt: true,
  roundPixels: true,
  disableContextMenu: true,

  scale: {
    // The panel can be any shape, a phone's or a wide window's, and can change
    // size, so the game fills whatever it is given rather than assuming a
    // fixed resolution. Scenes read this.scale.gameSize and relayout on resize.
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },

  physics: {
    default: 'arcade',
    arcade: {
      gravity: { y: 0 },
      debug: false
    }
  },

  input: {
    // Three pointers let a player hold a movement gesture while tapping attack.
    activePointers: 3
  },

  scene: scenes
});

// Exposes the automated runtime self-test for the exporter preflight and CI.
if (finished || runtimeTest) {
  window.__DF_SELFTEST__ = runRuntimeSelfTest;
}
