// One shared palette family for every sprite and tile in the game.
// Index 0 is always transparent.

export const UI = {
  bg: 0x090813,
  bgLighter: 0x120e24,
  panel: 0x171329,
  panelRaised: 0x211b3a,
  border: 0x3d3560,
  borderBright: 0x5b5088,
  text: '#f3efe6',
  textDim: '#a7a1c0',
  gold: 0xf4b942,
  goldLight: 0xffe08a,
  goldDark: 0x96631f,
  emerald: 0x35e08f,
  emeraldLight: 0x8bffc2,
  crimson: 0xe45757,
  crimsonDark: 0x7c2538,
  ink: '#1a1324'
};

export const TILE_PALETTE = {
  void: 0x090813,
  stone: { light: 0x737b9c, mid: 0x525a7b, dark: 0x363b58, edge: 0x1c1f33 },
  cave: { light: 0x75605b, mid: 0x51403f, dark: 0x30262d, edge: 0x18131b, moss: 0x3f7d66 },
  wall: { topLight: 0x858eb2, topDark: 0x5c6688, leftLight: 0x3d4566, leftDark: 0x222741, rightLight: 0x525d84, rightDark: 0x343c5c, edge: 0x0c0d1b },
  gold: { dark: 0x84521c, mid: 0xe3a43a, light: 0xffe08a },
  portal: { dark: 0x0c5e46, mid: 0x24b97c, light: 0x7dffc0, white: 0xe3fff2 },
  flame: { outer: 0xff6a2b, mid: 0xffb23f, core: 0xfff3a6 }
};

// --- Heroes -----------------------------------------------------------------

export const KNIGHT_PALETTE = [
  null,
  0x090812, // 1 outline
  0x2c334a, // 2 dark steel
  0x586487, // 3 steel
  0x93a1c4, // 4 light steel
  0xe8eefc, // 5 steel highlight
  0x18225f, // 6 dark blue
  0x2f45b8, // 7 blue
  0x6079f2, // 8 blue highlight
  0x86551e, // 9 dark gold
  0xf0b23f, // 10 gold
  0xffe295, // 11 pale gold
  0x4d2f1e, // 12 leather
  0x2f3346, // 13 boot
  0xe86666, // 14 red
  0xffffff, // 15 white
  0x1c1420  // 16 visor black
];

// --- Monsters ---------------------------------------------------------------

export const SLIME_PALETTE = [
  null,
  0x08130f, // 1 outline
  0x145c44, // 2 dark green
  0x1f9b62, // 3 green
  0x3ddc85, // 4 light green
  0x8ef5b8, // 5 pale green highlight
  0xe9fff5, // 6 eye white
  0x09130f, // 7 pupil
  0xff8d8d  // 8 mouth
];
