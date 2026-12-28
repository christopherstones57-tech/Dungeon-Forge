// First scene to run: builds every texture procedurally, registers the UI icons
// and hands over to the title screen. There are no image files to load.

import { buildArt } from '../core/art.js';
import { buildHeroArt } from '../sprites/heroes.js';
import { registerIcons } from '../icons.js';
import { UI } from '../sprites/palette.js';

const ICONS = [
  'play', 'hammer', 'house', 'rotate-ccw', 'heart', 'skull', 'trophy',
  'swords', 'eraser', 'hand', 'arrow-left', 'sparkles', 'shield',
  'paintbrush', 'pencil', 'paint-bucket', 'pipette', 'copy', 'clipboard-paste',
  'trash-2', 'flip-horizontal', 'layers', 'save', 'plus', 'chevron-left',
  'chevron-right', 'box', 'undo-2', 'redo-2', 'minus', 'square',
  'flame', 'chevrons-right', 'wind', 'chevrons-up-down', 'arrow-up-down',
  'music', 'volume-2', 'link'
];

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create() {
    this.cameras.main.setBackgroundColor(UI.bg);
    buildArt(this);
    buildHeroArt(this);
    registerIcons(this, ICONS, 24, '#ffffff');
    this.scene.start('Menu');
  }
}
