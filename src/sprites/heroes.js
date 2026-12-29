// The four playable heroes: their 24×24 four-frame pixel sprites, their stats
// and signature powers, the saved hero selection, and the helper that resolves
// which sprite a hero should wear (built-in art, a studio skin, or the level's
// override from the editor).

import { PixelBuffer, renderPixelBuffer } from '../core/PixelRenderer.js';
import { KNIGHT_PALETTE } from './palette.js';
import { findSprite, spriteKeys } from './library.js';
import { drawKnightBuffer, drawKnightBackBuffer } from '../core/art.js';
import { isFinishedGame, finishedField } from '../core/finished.js';

export const HERO_STORAGE_KEY = 'dungeon-forge-hero-v1';
const FRAME_PIXELS = 24 * 24;

// --- Palettes ---------------------------------------------------------------

const WIZARD_PALETTE = [
  null,
  0x0b0816, // 1 outline
  0x2b1b52, // 2 robe dark
  0x46309a, // 3 robe
  0x6a55d0, // 4 robe light
  0x1f1440, // 5 hat
  0xf0b23f, // 6 gold
  0xffe08a, // 7 gold light
  0xe8b48c, // 8 skin
  0xf2f0ea, // 9 beard
  0x1a1424, // 10 eye
  0x6e4a26, // 11 wood
  0x7df2ff, // 12 orb
  0xe0ffff  // 13 orb light
];

const ELF_PALETTE = [
  null,
  0x0a120c, // 1 outline
  0x1f4a2c, // 2 dark green
  0x357a44, // 3 green
  0x6fbf73, // 4 light green
  0x4d2f1e, // 5 leather
  0x8a5c34, // 6 leather light
  0xf0c8a0, // 7 skin
  0xf2d76a, // 8 hair
  0x14321f, // 9 eye
  0xcfe0f2, // 10 steel
  0xf2f8ff, // 11 string
  0x2a3f6a, // 12 cloak
  0x6e4a26  // 13 wood
];

const ASSASSIN_PALETTE = [
  null,
  0x08080e, // 1 outline
  0x1a1a2e, // 2 cloak dark
  0x2b2b48, // 3 cloak
  0x45456e, // 4 cloak light
  0xc23a4a, // 5 scarf
  0xf05a68, // 6 scarf light
  0xd9a880, // 7 skin
  0xf2f2f2, // 8 eye
  0xb8c4dc, // 9 steel
  0xf0f6ff, // 10 steel light
  0x3a2a22  // 11 leather
];

// --- Wizard ----------------------------------------------------------------

function drawWizardFrame(frame) {
  const C = {
    out: 1, robeD: 2, robe: 3, robeL: 4, hat: 5, gold: 6, goldL: 7,
    skin: 8, beard: 9, eye: 10, wood: 11, orb: 12, orbL: 13
  };
  const b = new PixelBuffer(24, 24);
  const sway = [0, 1, 0, -1][frame];
  const glow = [0, 1, 2, 1][frame];
  const step = [0, 1, 0, -1][frame];

  // Boots under the hem.
  b.rect(8, 21 + step, 3, 2, C.robeD);
  b.rect(13, 21 - step, 3, 2, C.robeD);

  // Robe widening to a gold-trimmed hem.
  b.rect(9, 12, 6, 3, C.robe);
  b.rect(8, 15, 8, 3, C.robe);
  b.rect(7, 18, 10, 3, C.robeD);
  b.rect(7, 18, 10, 1, C.gold);
  b.px(9, 19, C.gold);
  b.px(11, 19, C.goldL);
  b.px(13, 19, C.goldL);
  b.px(15, 19, C.gold);
  b.rect(9, 13, 2, 4, C.robeL);
  b.px(8 + sway, 21, C.robeD);
  b.px(15 - sway, 20, C.robeD);
  b.px(12, 16, C.goldL);
  b.px(14, 17, C.gold);
  b.px(10, 17, C.goldL);

  // Sleeves: the left hangs free, the right grips the staff.
  b.rect(6, 13, 3, 3, C.robe);
  b.px(6, 16, C.skin);
  b.rect(15, 13, 3, 3, C.robe);
  b.px(17, 16, C.skin);

  // Staff with a pulsing orb.
  b.rect(19, 8, 1, 13, C.wood);
  b.ellipse(19, 6, 2, 2, C.orb);
  if (glow === 1) b.px(19, 6, C.orbL);
  if (glow === 2) {
    b.px(19, 5, C.orbL);
    b.px(18, 6, C.orbL);
    b.px(20, 6, C.orbL);
    b.px(19, 7, C.orbL);
  }
  b.px(19, 8, C.gold);

  // Face and long beard.
  b.rect(9, 9, 6, 3, C.skin);
  b.px(10, 10, C.eye);
  b.px(13, 10, C.eye);
  b.rect(9, 12, 6, 2, C.beard);
  b.px(10, 12, C.beard);
  b.px(13, 12, C.beard);
  b.px(10, 14, C.beard);
  b.px(12, 15, C.beard);
  b.px(14, 14, C.beard);

  // Tall pointed hat with a gold band.
  b.rect(5, 8, 14, 2, C.hat);
  b.rect(8, 6, 8, 2, C.hat);
  b.rect(10 - Math.round(sway / 2), 4, 5, 2, C.hat);
  b.px(12, 3, C.hat);
  b.px(13, 2, C.hat);
  b.rect(8, 8, 8, 1, C.gold);
  b.px(12, 8, C.goldL);

  b.outline(C.out);
  return b;
}

// --- Elf ---------------------------------------------------------------------

function drawElfFrame(frame) {
  const C = {
    out: 1, greenD: 2, green: 3, greenL: 4, leather: 5, leatherL: 6,
    skin: 7, hair: 8, eye: 9, steelL: 11, cloak: 12, wood: 13
  };
  const b = new PixelBuffer(24, 24);
  const step = [0, 1, 0, -1][frame];
  const cloakSway = [0, 1, 0, -1][frame];
  const draw = [0, 1, 2, 1][frame];

  // Legs and boots.
  b.rect(9, 16, 2, 4 + step, C.leather);
  b.rect(13, 16, 2, 4 - step, C.leather);
  b.rect(8, 20 + step, 3, 2, C.leatherL);
  b.rect(13, 20 - step, 3, 2, C.leatherL);

  // Cloak trailing behind the left shoulder.
  b.rect(6 + cloakSway, 11, 3, 9, C.cloak);
  b.px(6 + cloakSway, 20, C.cloak);

  // Green tunic, belt and shoulder strap.
  b.rect(9, 11, 6, 5, C.green);
  b.rect(9, 11, 2, 4, C.greenL);
  b.rect(9, 14, 6, 1, C.leather);
  b.px(12, 14, C.steelL);
  b.px(13, 12, C.greenD);
  b.px(13, 11, C.leather);
  b.px(14, 12, C.leather);

  // Bow arm and drawn bow.
  b.rect(15, 12, 2, 2, C.green);
  b.px(17, 12, C.skin);
  b.px(20, 7, C.wood);
  b.px(21, 8, C.wood);
  b.px(21, 9, C.wood);
  b.px(22, 10, C.wood);
  b.px(22, 11, C.wood);
  b.px(22, 12, C.wood);
  b.px(21, 13, C.wood);
  b.px(21, 14, C.wood);
  b.px(20, 15, C.wood);
  b.line(20, 7, 20 - draw, 11, C.steelL, 1);
  b.line(20, 15, 20 - draw, 11, C.steelL, 1);

  // Head, swept hair and pointed ear.
  b.ellipse(11, 7, 3.4, 3, C.skin);
  b.rect(8, 4, 7, 2, C.hair);
  b.px(8, 6, C.hair);
  b.px(14, 6, C.hair);
  b.px(6, 6, C.skin);
  b.px(6, 7, C.skin);
  b.px(10, 8, C.eye);
  b.px(13, 8, C.eye);

  b.outline(C.out);
  return b;
}

// --- Assassin ----------------------------------------------------------------

function drawAssassinFrame(frame) {
  const C = {
    out: 1, cloakD: 2, cloak: 3, cloakL: 4, scarf: 5, scarfL: 6,
    skin: 7, eye: 8, steel: 9, steelL: 10, leather: 11
  };
  const b = new PixelBuffer(24, 24);
  const step = [0, 1, 0, -1][frame];
  const scarf = [0, -1, 0, 1][frame];
  const glint = [0, 1, 2, 1][frame];

  // Legs and boots.
  b.rect(9, 18, 2, 3 + step, C.cloakD);
  b.rect(13, 18, 2, 3 - step, C.cloakD);
  b.rect(8, 21 + step, 3, 2, C.leather);
  b.rect(13, 21 - step, 3, 2, C.leather);

  // Cloaked body and belt.
  b.rect(8, 11, 8, 7, C.cloak);
  b.rect(9, 12, 2, 4, C.cloakL);
  b.rect(9, 15, 6, 1, C.leather);
  b.px(12, 16, C.cloakD);
  b.px(11, 17, C.cloakD);

  // Arms and twin daggers.
  b.rect(6, 12, 2, 4, C.cloak);
  b.px(6, 16, C.skin);
  b.line(5, 15, 3, 18, C.steel, 1);
  b.px(3, 19, C.steel);
  b.rect(16, 12, 2, 4, C.cloak);
  b.px(17, 16, C.skin);
  b.line(19, 15, 21, 18, C.steel, 1);
  b.px(21, 19, C.steel);
  if (glint === 2) {
    b.px(21, 17, C.steelL);
    b.px(3, 17, C.steelL);
  }

  // Hood with a shadowed face and two bright eyes.
  b.ellipse(12, 6.5, 3.8, 3.4, C.cloak);
  b.ellipse(10.5, 5.2, 1.6, 1.2, C.cloakL);
  b.rect(10, 6, 4, 3, C.cloakD);
  b.px(11, 7, C.eye);
  b.px(13, 7, C.eye);

  // Crimson scarf with its trailing tail.
  b.rect(9, 9, 6, 2, C.scarf);
  b.px(10, 9, C.scarfL);
  b.px(8, 10 + scarf, C.scarf);
  b.px(7, 11 + scarf, C.scarfL);
  b.px(6, 12 + scarf, C.scarf);

  b.outline(C.out);
  return b;
}

// --- Back views (walking away from the camera) ------------------------------

function drawWizardBackFrame(frame) {
  const C = {
    out: 1, robeD: 2, robe: 3, robeL: 4, hat: 5, gold: 6, goldL: 7,
    skin: 8, beard: 9, eye: 10, wood: 11, orb: 12, orbL: 13
  };
  const b = new PixelBuffer(24, 24);
  const sway = [0, 1, 0, -1][frame];
  const glow = [0, 1, 2, 1][frame];
  const step = [0, 1, 0, -1][frame];

  // Boots under the hem.
  b.rect(8, 21 + step, 3, 2, C.robeD);
  b.rect(13, 21 - step, 3, 2, C.robeD);

  // Robe widening to a gold-trimmed hem.
  b.rect(9, 12, 6, 3, C.robe);
  b.rect(8, 15, 8, 3, C.robe);
  b.rect(7, 18, 10, 3, C.robeD);
  b.rect(7, 18, 10, 1, C.gold);
  b.px(9, 19, C.gold);
  b.px(11, 19, C.goldL);
  b.px(13, 19, C.goldL);
  b.px(15, 19, C.gold);
  b.rect(9, 13, 2, 4, C.robeL);
  b.px(8 + sway, 21, C.robeD);
  b.px(15 - sway, 20, C.robeD);
  // Gold rune stitched down the back of the robe.
  b.px(12, 13, C.goldL);
  b.px(11, 14, C.gold);
  b.px(13, 14, C.gold);
  b.px(12, 15, C.goldL);
  b.px(12, 16, C.gold);

  // Sleeves: the left hangs free, the right grips the staff.
  b.rect(6, 13, 3, 3, C.robe);
  b.px(6, 16, C.skin);
  b.rect(15, 13, 3, 3, C.robe);
  b.px(17, 16, C.skin);

  // Staff with a pulsing orb.
  b.rect(19, 8, 1, 13, C.wood);
  b.ellipse(19, 6, 2, 2, C.orb);
  if (glow === 1) b.px(19, 6, C.orbL);
  if (glow === 2) {
    b.px(19, 5, C.orbL);
    b.px(18, 6, C.orbL);
    b.px(20, 6, C.orbL);
    b.px(19, 7, C.orbL);
  }
  b.px(19, 8, C.gold);

  // Back of the head under the pointed hat, no face showing.
  b.rect(9, 9, 6, 3, C.hat);
  b.px(12, 10, C.robeD);
  b.px(10, 10, C.hat);
  b.px(14, 10, C.hat);
  b.rect(5, 8, 14, 2, C.hat);
  b.rect(8, 6, 8, 2, C.hat);
  b.rect(10 - Math.round(sway / 2), 4, 5, 2, C.hat);
  b.px(12, 3, C.hat);
  b.px(13, 2, C.hat);
  b.rect(8, 8, 8, 1, C.gold);
  b.px(12, 8, C.goldL);

  b.outline(C.out);
  return b;
}

function drawElfBackFrame(frame) {
  const C = {
    out: 1, greenD: 2, green: 3, greenL: 4, leather: 5, leatherL: 6,
    skin: 7, hair: 8, eye: 9, steelL: 11, cloak: 12, wood: 13
  };
  const b = new PixelBuffer(24, 24);
  const step = [0, 1, 0, -1][frame];
  const cloakSway = [0, 1, 0, -1][frame];
  const draw = [0, 1, 2, 1][frame];

  // Legs and boots.
  b.rect(9, 16, 2, 4 + step, C.leather);
  b.rect(13, 16, 2, 4 - step, C.leather);
  b.rect(8, 20 + step, 3, 2, C.leatherL);
  b.rect(13, 20 - step, 3, 2, C.leatherL);

  // Cloak down the back, with a quiver of arrows strapped across it.
  b.rect(7 + cloakSway, 11, 10, 9, C.cloak);
  b.rect(9, 11, 2, 7, C.greenD);
  b.px(7 + cloakSway, 20, C.cloak);
  b.px(15 + cloakSway, 19, C.cloak);
  b.rect(13, 10, 3, 6, C.leather);
  b.rect(13, 10, 3, 1, C.leatherL);
  b.rect(13, 15, 3, 1, C.leatherL);
  b.px(14, 9, C.wood);
  b.px(14, 8, C.steelL);
  b.px(15, 9, C.wood);
  b.px(15, 8, C.steelL);
  b.line(8, 12, 14, 17, C.leather, 1);

  // Bow arm and drawn bow at the right.
  b.rect(15, 12, 2, 2, C.green);
  b.px(17, 12, C.skin);
  b.px(20, 7, C.wood);
  b.px(21, 8, C.wood);
  b.px(21, 9, C.wood);
  b.px(22, 10, C.wood);
  b.px(22, 11, C.wood);
  b.px(22, 12, C.wood);
  b.px(21, 13, C.wood);
  b.px(21, 14, C.wood);
  b.px(20, 15, C.wood);
  b.line(20, 7, 20 - draw, 11, C.steelL, 1);
  b.line(20, 15, 20 - draw, 11, C.steelL, 1);

  // Back of the head: swept hair and the pointed ear.
  b.ellipse(12, 7, 3.4, 3, C.hair);
  b.rect(9, 4, 7, 2, C.hair);
  b.px(9, 6, C.hair);
  b.px(15, 6, C.hair);
  b.px(11, 8, C.hair);
  b.px(14, 9, C.hair);
  b.px(7, 6, C.skin);
  b.px(7, 7, C.skin);
  b.px(12, 10, C.skin);

  b.outline(C.out);
  return b;
}

function drawAssassinBackFrame(frame) {
  const C = {
    out: 1, cloakD: 2, cloak: 3, cloakL: 4, scarf: 5, scarfL: 6,
    skin: 7, eye: 8, steel: 9, steelL: 10, leather: 11
  };
  const b = new PixelBuffer(24, 24);
  const step = [0, 1, 0, -1][frame];
  const scarf = [0, -1, 0, 1][frame];
  const glint = [0, 1, 2, 1][frame];

  // Legs and boots.
  b.rect(9, 18, 2, 3 + step, C.cloakD);
  b.rect(13, 18, 2, 3 - step, C.cloakD);
  b.rect(8, 21 + step, 3, 2, C.leather);
  b.rect(13, 21 - step, 3, 2, C.leather);

  // Cloaked back and belt.
  b.rect(8, 11, 8, 7, C.cloak);
  b.rect(9, 12, 2, 4, C.cloakL);
  b.rect(9, 15, 6, 1, C.leather);
  b.px(12, 12, C.cloakD);
  b.px(12, 13, C.cloakD);
  b.px(12, 14, C.cloakD);
  b.px(12, 16, C.cloakD);
  b.px(11, 17, C.cloakD);

  // Arms and twin daggers.
  b.rect(6, 12, 2, 4, C.cloak);
  b.px(6, 16, C.skin);
  b.line(5, 15, 3, 18, C.steel, 1);
  b.px(3, 19, C.steel);
  b.rect(16, 12, 2, 4, C.cloak);
  b.px(17, 16, C.skin);
  b.line(19, 15, 21, 18, C.steel, 1);
  b.px(21, 19, C.steel);
  if (glint === 2) {
    b.px(21, 17, C.steelL);
    b.px(3, 17, C.steelL);
  }

  // Hood from behind, no face showing.
  b.ellipse(12, 6.5, 3.8, 3.4, C.cloak);
  b.ellipse(10.5, 5.2, 1.6, 1.2, C.cloakL);
  b.px(12, 5, C.cloakD);
  b.px(12, 7, C.cloakD);
  b.px(12, 9, C.cloakD);
  b.px(9, 8, C.cloak);
  b.px(15, 8, C.cloak);

  // Crimson scarf wrapped around the neck, tail trailing behind.
  b.rect(9, 9, 6, 2, C.scarf);
  b.px(11, 9, C.scarfL);
  b.px(13, 10, C.scarf);
  b.px(8, 10 + scarf, C.scarf);
  b.px(7, 11 + scarf, C.scarfL);
  b.px(6, 12 + scarf, C.scarf);

  b.outline(C.out);
  return b;
}

// --- Roster ------------------------------------------------------------------

function keysFor(id) {
  if (id === 'knight') return ['knight-0', 'knight-1', 'knight-2', 'knight-3'];
  return [0, 1, 2, 3].map((f) => `hero-${id}-${f}`);
}

function backKeysFor(id) {
  if (id === 'knight') return [0, 1, 2, 3].map((f) => `knight-back-${f}`);
  return [0, 1, 2, 3].map((f) => `hero-${id}-back-${f}`);
}

export const HERO_DEFS = [
  {
    id: 'knight',
    name: 'Knight',
    blurb: 'Balanced sword fighter',
    hp: 5,
    speed: 108,
    damage: 1,
    attackCooldown: 360,
    swing: 'sword-swing',
    power: { id: 'slash', name: 'Slash', cooldown: 360, icon: 'swords' }
  },
  {
    id: 'wizard',
    name: 'Wizard',
    blurb: 'Ranged fireball bursts on impact',
    hp: 3,
    speed: 94,
    damage: 1,
    attackCooldown: 480,
    swing: 'staff-swing',
    power: { id: 'fireball', name: 'Fireball', cooldown: 1500, icon: 'flame' }
  },
  {
    id: 'elf',
    name: 'Elf',
    blurb: 'Fast piercing arrow volley',
    hp: 4,
    speed: 112,
    damage: 1,
    attackCooldown: 320,
    swing: 'blade-swing',
    power: { id: 'volley', name: 'Arrow volley', cooldown: 1200, icon: 'chevrons-right' }
  },
  {
    id: 'assassin',
    name: 'Assassin',
    blurb: 'Shadow dash through foes',
    hp: 4,
    speed: 118,
    damage: 1,
    attackCooldown: 280,
    swing: 'dagger-swing',
    power: { id: 'dash', name: 'Shadow dash', cooldown: 1700, icon: 'wind' }
  }
];

for (const def of HERO_DEFS) {
  def.keys = keysFor(def.id);
  def.backKeys = backKeysFor(def.id);
}

export const HERO_BY_ID = {};
for (const def of HERO_DEFS) {
  HERO_BY_ID[def.id] = def;
}

/// Renders the heroes' sprite textures: the knight's back view plus both
/// views of the wizard, elf and assassin (front sprites face the camera, back
/// sprites are shown when walking away).
export function buildHeroArt(scene) {
  for (let f = 0; f < 4; f++) {
    renderPixelBuffer(scene, drawKnightBackBuffer(f), KNIGHT_PALETTE, `knight-back-${f}`);
  }
  const draws = [
    ['wizard', drawWizardFrame, drawWizardBackFrame, WIZARD_PALETTE],
    ['elf', drawElfFrame, drawElfBackFrame, ELF_PALETTE],
    ['assassin', drawAssassinFrame, drawAssassinBackFrame, ASSASSIN_PALETTE]
  ];
  for (const [id, draw, drawBack, palette] of draws) {
    for (let f = 0; f < 4; f++) {
      renderPixelBuffer(scene, draw(f), palette, `hero-${id}-${f}`);
      renderPixelBuffer(scene, drawBack(f), palette, `hero-${id}-back-${f}`);
    }
  }
}

// --- Studio support ----------------------------------------------------------

function bufferToFrame(buffer, palette) {
  const frame = new Int32Array(FRAME_PIXELS).fill(-1);
  for (let i = 0; i < FRAME_PIXELS; i++) {
    const idx = buffer.data[i];
    if (!idx) continue;
    const color = palette[idx];
    if (color != null) frame[i] = color;
  }
  return frame;
}

/// The built-in sprite of a hero as four editable colour frames, ready to load
/// into the Sprite Studio.
export function heroFrames(heroId) {
  const frames = [];
  for (let f = 0; f < 4; f++) {
    if (heroId === 'knight') frames.push(bufferToFrame(drawKnightBuffer(f), KNIGHT_PALETTE));
    else if (heroId === 'wizard') frames.push(bufferToFrame(drawWizardFrame(f), WIZARD_PALETTE));
    else if (heroId === 'elf') frames.push(bufferToFrame(drawElfFrame(f), ELF_PALETTE));
    else if (heroId === 'assassin') frames.push(bufferToFrame(drawAssassinFrame(f), ASSASSIN_PALETTE));
    else frames.push(new Int32Array(FRAME_PIXELS).fill(-1));
  }
  return frames;
}

// --- Selection & sprite resolution -------------------------------------------

// A finished game keeps the player's start-screen hero choice in memory for
// the session, so every run uses it without writing to localStorage.
let finishedHeroChoice = null;

export function loadSelectedHero() {
  // A finished game starts with the hero baked into the export, then honours
  // whichever hero the player picked on the start screen.
  if (isFinishedGame()) {
    if (finishedHeroChoice && HERO_BY_ID[finishedHeroChoice]) return finishedHeroChoice;
    const baked = finishedField('hero');
    return typeof baked === 'string' && HERO_BY_ID[baked] ? baked : HERO_DEFS[0].id;
  }
  try {
    const id = localStorage.getItem(HERO_STORAGE_KEY);
    return HERO_BY_ID[id] ? id : HERO_DEFS[0].id;
  } catch (err) {
    return HERO_DEFS[0].id;
  }
}

export function saveSelectedHero(id) {
  if (!HERO_BY_ID[id]) return;
  if (isFinishedGame()) {
    finishedHeroChoice = id;
    return;
  }
  try {
    localStorage.setItem(HERO_STORAGE_KEY, id);
  } catch (err) {
    // Storage can be unavailable in private browsing; the choice still holds this session.
  }
}

/// The studio sprite painted for a hero, if the player saved one.
export function findHeroSprite(lib, heroId) {
  if (!heroId || !lib || !Array.isArray(lib.sprites)) return null;
  return lib.sprites.find((s) => s.hero === heroId) || null;
}

/// The four texture keys a hero should use: the level editor's override wins,
/// then the hero's own studio sprite, then the built-in art.
export function resolveHeroKeys(lib, heroId, overrideId) {
  const override = findSprite(lib, overrideId);
  if (override) return spriteKeys(override.id);
  const heroDef = HERO_BY_ID[heroId] || HERO_DEFS[0];
  const tagged = findHeroSprite(lib, heroDef.id);
  if (tagged) return spriteKeys(tagged.id);
  return heroDef.keys;
}

/// The four back-view keys for a built-in hero when walking away from the
/// camera, or null when a custom studio sprite is worn (custom sprites have no
/// separate back frames and are simply mirrored instead).
export function resolveHeroBackKeys(lib, heroId, overrideId) {
  const override = findSprite(lib, overrideId);
  if (override) return null;
  const heroDef = HERO_BY_ID[heroId] || HERO_DEFS[0];
  if (findHeroSprite(lib, heroDef.id)) return null;
  return heroDef.backKeys;
}
