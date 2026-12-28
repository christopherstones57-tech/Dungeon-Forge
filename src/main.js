// Entry point: the Phaser game configuration and nothing else. Gameplay lives
// in scenes under src/scenes/.

import { BootScene } from './scenes/BootScene.js';
import { StartScene } from './scenes/StartScene.js';
import { MenuScene } from './scenes/MenuScene.js';
import { BuilderScene } from './scenes/BuilderScene.js';
import { PlayScene } from './scenes/PlayScene.js';
import { HudScene } from './scenes/HudScene.js';
import { ResultScene } from './scenes/ResultScene.js';
import { SpriteStudioScene } from './scenes/SpriteStudioScene.js';
import { MusicScene } from './scenes/MusicScene.js';
import { SfxScene } from './scenes/SfxScene.js';
import { ExportScene } from './scenes/ExportScene.js';
import { isFinishedGame } from './core/finished.js';

// A finished build (exported Windows game or staged release) only registers the
// play scenes: Boot → Start → Play → Result. The builder, studios, music maker,
// SFX maker and export panel do not exist there, so the game cannot be edited.
const finished = isFinishedGame();
const scenes = finished
  ? [BootScene, StartScene, PlayScene, HudScene, ResultScene]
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
