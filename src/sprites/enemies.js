// The ten enemy types — plus the three giant bosses from sprites/bosses.js —
// as 24×24 four-frame pixel sprites drawn in code, and the roster the level
// editor, Play mode and the HUD all read from. The slime's art already lives
// in core/art.js (`slime-0`…`slime-3`); the other nine are rendered here as
// `foe-<id>-<frame>` textures.

import { PixelBuffer, renderPixelBuffer } from '../core/PixelRenderer.js';
import { BOSS_DEFS, buildBossArt } from './bosses.js';

// --- Palettes ---------------------------------------------------------------

const SKELETON_PALETTE = [
  null,
  0x0a0a12, // 1 outline
  0x8f8b7c, // 2 bone shadow
  0xd8d3c2, // 3 bone
  0xf7f4e8, // 4 bone light
  0x1a1622, // 5 socket
  0xff5a5a, // 6 eye glow
  0x6b3a2e, // 7 rust
  0x9aa7c4, // 8 steel
  0xe6eefc, // 9 steel light
  0x4d2f1e, // 10 cloth
  0x4a3358  // 11 tatters
];

const BAT_PALETTE = [
  null,
  0x0b0814, // 1 outline
  0x2a1a40, // 2 dark
  0x46306e, // 3 mid
  0x6a4c9c, // 4 light
  0x3a2a58, // 5 wing
  0xff4d5e, // 6 eye
  0xf2ecff  // 7 fang
];

const GOBLIN_PALETTE = [
  null,
  0x0a0f0a, // 1 outline
  0x2c4a2a, // 2 dark green
  0x4f8a3c, // 3 green
  0x86c45e, // 4 light green
  0x5a3a22, // 5 leather
  0x8a5c34, // 6 leather light
  0x6e4a26, // 7 wood
  0xc79a5b, // 8 bow
  0xffd447, // 9 eye
  0xf2efdc, // 10 string / tooth
  0xa83c3c, // 11 quiver
  0x3a2a1a  // 12 dark trim
];

const GHOST_PALETTE = [
  null,
  0x0c1828, // 1 outline
  0x2f5f8a, // 2 dark
  0x5ea3cc, // 3 mid
  0xa8e0f5, // 4 light
  0xe8f8ff, // 5 white
  0x0e1b2e, // 6 eye
  0x1c3550  // 7 mouth
];

const SPIDER_PALETTE = [
  null,
  0x0c0812, // 1 outline
  0x241a32, // 2 dark
  0x3d3054, // 3 mid
  0x63507f, // 4 light
  0xff3b4e, // 5 eye
  0xff9aa4, // 6 eye glow
  0xe8e0f2, // 7 fang
  0x9a7fd0  // 8 mark
];

const ORC_PALETTE = [
  null,
  0x0c0d0c, // 1 outline
  0x2a4d2f, // 2 dark green
  0x437a44, // 3 green
  0x6cab5e, // 4 light green
  0x4a3324, // 5 leather
  0x7a563a, // 6 leather light
  0x6a7388, // 7 iron
  0xaeb8cf, // 8 iron light
  0xf2eedc, // 9 tusk
  0xffd34d, // 10 eye
  0x8e2f3a  // 11 cloth
];

const NECRO_PALETTE = [
  null,
  0x0b0814, // 1 outline
  0x221535, // 2 robe dark
  0x3b2458, // 3 robe
  0x5a3a84, // 4 robe light
  0xc9a23f, // 5 gold
  0xd9d5c4, // 6 bone
  0x5cff9e, // 7 orb
  0xd6ffe8, // 8 orb light
  0x4e3826, // 9 staff wood
  0x9dff7a, // 10 eye
  0x7a5a2a  // 11 gold dark
];

const MIMIC_PALETTE = [
  null,
  0x120c0a, // 1 outline
  0x4a2c18, // 2 wood dark
  0x7a4a26, // 3 wood
  0xa8703c, // 4 wood light
  0x3a3a46, // 5 iron dark
  0x7d8598, // 6 iron
  0xd9a441, // 7 gold
  0xffe08a, // 8 gold light
  0x1a0f14, // 9 maw
  0xd95c6a, // 10 tongue
  0xf4f0e0, // 11 teeth
  0xffe066  // 12 eye
];

const IMP_PALETTE = [
  null,
  0x140808, // 1 outline
  0x8e2418, // 2 red dark
  0xd8452a, // 3 red
  0xff7a2b, // 4 orange
  0xffd257, // 5 yellow
  0xfff3a6, // 6 pale
  0xfff06a, // 7 eye
  0x3a2a34, // 8 horn
  0xff9f2e, // 9 tail flame
  0x2a1410  // 10 dark
];

// --- Skeleton ---------------------------------------------------------------

function drawSkeletonFrame(frame) {
  const C = {
    out: 1, boneD: 2, bone: 3, boneL: 4, socket: 5, eye: 6, rust: 7,
    steel: 8, steelL: 9, cloth: 10, tatter: 11
  };
  const b = new PixelBuffer(24, 24);
  const swordY = [0, -1, 0, 1][frame];
  const legs = [
    { l: 10, r: 12, liftL: 0, liftR: 0 },
    { l: 9, r: 13, liftL: 1, liftR: 0 },
    { l: 10, r: 13, liftL: 0, liftR: 0 },
    { l: 10, r: 11, liftL: 0, liftR: 1 }
  ][frame];

  // Bony legs and feet stepping through the walk cycle.
  b.rect(legs.l, 18, 2, 3, C.bone);
  b.px(legs.l, 19, C.boneD);
  b.rect(legs.r, 18, 2, 3, C.bone);
  b.px(legs.r + 1, 19, C.boneD);
  b.rect(legs.l - 1, 21 - legs.liftL, 3, 2, C.cloth);
  b.rect(legs.r, 21 - legs.liftR, 3, 2, C.cloth);

  // Pelvis, spine and ribs.
  b.rect(9, 16, 6, 2, C.boneD);
  b.rect(10, 16, 4, 1, C.bone);
  b.rect(11, 10, 2, 7, C.boneD);
  b.px(11, 11, C.bone);
  b.rect(8, 11, 8, 1, C.bone);
  b.rect(8, 13, 8, 1, C.bone);
  b.rect(9, 15, 6, 1, C.bone);
  b.px(8, 11, C.boneL);
  b.px(15, 11, C.boneD);
  b.px(15, 13, C.boneD);
  b.px(14, 15, C.boneD);

  // Shoulders and the free bony arm.
  b.rect(7, 10, 3, 2, C.bone);
  b.rect(14, 10, 3, 2, C.bone);
  b.rect(5, 12, 2, 4, C.boneD);
  b.rect(5, 16, 2, 2, C.bone);
  b.px(6, 17, C.boneD);

  // Tattered waist cloth.
  b.rect(9, 17, 6, 2, C.tatter);
  b.px(9, 19, C.tatter);
  b.px(14, 19, C.tatter);

  // Sword arm and the rusty blade it carries.
  b.rect(19, 5 + swordY, 2, 8, C.steel);
  b.px(19, 5 + swordY, C.steelL);
  b.px(20, 5 + swordY, C.steelL);
  b.px(20, 8 + swordY, C.steel);
  b.px(19, 10 + swordY, C.rust);
  b.rect(17, 12 + swordY, 6, 1, C.rust);
  b.rect(19, 13 + swordY, 2, 2, C.cloth);
  b.px(20, 14 + swordY, C.rust);
  b.rect(17, 11, 2, 3, C.bone);
  b.px(17, 13 + swordY, C.boneL);

  // Skull.
  b.ellipse(12, 6.5, 3.4, 3, C.bone);
  b.rect(9, 7, 7, 2, C.bone);
  b.ellipse(11, 5.4, 1.6, 1.3, C.boneL);
  b.rect(10, 7, 2, 2, C.socket);
  b.rect(13, 7, 2, 2, C.socket);
  b.px(11, 7, C.eye);
  b.px(14, 7, C.eye);
  b.rect(10, 9, 5, 1, C.boneD);
  b.px(11, 9, C.socket);
  b.px(13, 9, C.socket);

  b.outline(C.out);
  return b;
}

// --- Bat --------------------------------------------------------------------

function drawBatFrame(frame) {
  const C = { out: 1, dark: 2, mid: 3, light: 4, wing: 5, eye: 6, fang: 7 };
  const b = new PixelBuffer(24, 24);
  const wingRows = [
    [[3, 5, 3], [4, 6, 4], [6, 7, 3], [8, 8, 2]],
    [[2, 8, 4], [3, 9, 5], [5, 10, 4], [7, 11, 2]],
    [[3, 12, 3], [4, 13, 4], [6, 14, 3], [8, 15, 2]],
    [[2, 9, 4], [3, 10, 5], [5, 11, 3], [7, 12, 2]]
  ][frame];

  for (const [x, y, w] of wingRows) {
    b.rect(x, y, w, 1, C.wing);
    b.rect(23 - x - w + 1, y, w, 1, C.wing);
    // membrane ribs
    b.px(x + w - 1, y + 1, C.mid);
    b.px(23 - x - w + 2, y + 1, C.mid);
  }

  // Small furry body and round head with pointed ears.
  b.ellipse(12, 12.5, 2.4, 3.2, C.mid);
  b.ellipse(11, 11.5, 1.2, 1.6, C.light);
  b.ellipse(12, 9.8, 2.8, 2.4, C.mid);
  b.px(10, 7, C.dark);
  b.px(10, 6, C.dark);
  b.px(13, 7, C.dark);
  b.px(13, 6, C.dark);

  // Red eyes and tiny fangs.
  b.px(10, 9, C.eye);
  b.px(13, 9, C.eye);
  b.px(11, 11, C.fang);
  b.px(12, 11, C.fang);

  b.outline(C.out);
  return b;
}

// --- Goblin archer ----------------------------------------------------------

function drawGoblinFrame(frame) {
  const C = {
    out: 1, dark: 2, skin: 3, light: 4, leather: 5, leatherL: 6, wood: 7,
    bow: 8, eye: 9, white: 10, quiver: 11, trim: 12
  };
  const b = new PixelBuffer(24, 24);
  const pull = [0, 1, 2, 1][frame];
  const step = [0, 1, 0, -1][frame];

  // Legs.
  b.rect(9, 16, 2, 4 + step, C.skin);
  b.rect(13, 16, 2, 4 - step, C.skin);
  b.rect(8, 20 + step, 3, 2, C.leather);
  b.rect(13, 20 - step, 3, 2, C.leather);

  // Leather tunic, belt and the quiver on the back.
  b.rect(9, 11, 6, 5, C.leather);
  b.rect(10, 12, 2, 2, C.leatherL);
  b.rect(9, 14, 6, 1, C.trim);
  b.px(12, 14, C.white);
  b.rect(15, 11, 2, 4, C.quiver);
  b.px(15, 10, C.wood);
  b.px(16, 10, C.wood);

  // Head with pointy ears, yellow eyes and a tooth.
  b.ellipse(11, 7.5, 3.4, 3, C.skin);
  b.ellipse(10, 6.4, 1.6, 1.3, C.light);
  b.px(7, 6, C.skin);
  b.px(7, 7, C.skin);
  b.px(10, 8, C.eye);
  b.px(13, 8, C.eye);
  b.px(11, 9, C.dark);
  b.px(12, 9, C.dark);
  b.px(11, 10, C.white);

  // Bow arm, bow and string pulled back as it draws.
  b.rect(14, 12, 3, 2, C.skin);
  b.px(17, 12, C.leather);
  b.px(20, 7, C.bow);
  b.px(21, 8, C.bow);
  b.px(21, 9, C.bow);
  b.px(22, 10, C.bow);
  b.px(22, 11, C.bow);
  b.px(22, 12, C.bow);
  b.px(22, 13, C.bow);
  b.px(21, 14, C.bow);
  b.px(21, 15, C.bow);
  b.px(20, 16, C.bow);
  const strX = 18 - pull;
  b.line(20, 7, strX, 11, C.white, 1);
  b.line(20, 16, strX, 11, C.white, 1);
  if (frame !== 3) {
    b.line(strX, 11, 23, 11, C.wood, 1);
    b.px(23, 11, C.white);
  }

  b.outline(C.out);
  return b;
}

// --- Ghost ------------------------------------------------------------------

function drawGhostFrame(frame) {
  const C = { out: 1, dark: 2, mid: 3, light: 4, white: 5, eye: 6, mouth: 7 };
  const b = new PixelBuffer(24, 24);
  const bob = [0, -1, 0, 1][frame];
  const wave = [0, 1, 2, 1][frame];

  // Rounded sheet with a bright highlight on the dome.
  b.ellipse(12, 8 + bob, 5, 4.6, C.light);
  b.ellipse(10.4, 6.4 + bob, 2, 1.5, C.white);
  b.rect(7, 8 + bob, 10, 7, C.mid);
  b.rect(8, 9 + bob, 3, 5, C.light);

  // Wispy arms.
  b.px(5, 11 + bob, C.mid);
  b.px(6, 11 + bob, C.light);
  b.px(5, 12 + bob, C.mid);
  b.px(18, 11 + bob, C.mid);
  b.px(17, 11 + bob, C.light);
  b.px(18, 12 + bob, C.mid);

  // Wavy hem drifting side to side.
  const hemY = 15 + bob;
  for (let x = 7; x <= 16; x++) {
    const off = [0, 1, 2, 1][(x + wave) % 4];
    b.px(x, hemY + off, C.mid);
    if ((x + wave) % 4 === 1) b.px(x, hemY + off + 1, C.dark);
  }
  b.px(11, hemY + 4, C.mid);
  b.px(12, hemY + 4, C.dark);
  b.px(12, hemY + 5, C.dark);

  // Hollow eyes and mouth.
  b.ellipse(10, 8 + bob, 1.2, 1.6, C.eye);
  b.ellipse(14, 8 + bob, 1.2, 1.6, C.eye);
  b.rect(11, 11 + bob, 2, 1, C.mouth);

  b.outline(C.out);
  return b;
}

// --- Giant spider -----------------------------------------------------------

function drawSpiderFrame(frame) {
  const C = { out: 1, dark: 2, mid: 3, light: 4, eye: 5, eyeL: 6, fang: 7, mark: 8 };
  const b = new PixelBuffer(24, 24);
  const phase = frame % 2;
  const bob = frame < 2 ? 0 : 1;

  // Abdomen with markings and a smaller head.
  b.ellipse(12, 14.5 + bob, 4.8, 4, C.dark);
  b.ellipse(11, 13 + bob, 2, 1.6, C.mid);
  b.px(12, 12 + bob, C.mark);
  b.px(11, 14 + bob, C.mark);
  b.px(13, 14 + bob, C.mark);
  b.ellipse(12, 9.5 + bob, 3.2, 2.6, C.mid);

  // Cluster of red eyes and fangs.
  b.px(10, 9 + bob, C.eye);
  b.px(13, 9 + bob, C.eye);
  b.px(11, 8 + bob, C.eyeL);
  b.px(12, 8 + bob, C.eyeL);
  b.px(11, 12 + bob, C.fang);
  b.px(12, 12 + bob, C.fang);

  // Four legs per side, alternating which ones are lifted.
  const legs = [
    [8, 11, 3, 7],
    [8, 12, 2, 11],
    [8, 13, 3, 16],
    [9, 14, 4, 19]
  ];
  for (let i = 0; i < legs.length; i++) {
    const [x0, y0, x1, y1] = legs[i];
    const lifted = i % 2 === phase ? 1 : 0;
    b.line(x0, y0 + bob, x1, y1 - lifted, C.dark, 1);
    b.line(23 - x0, y0 + bob, 23 - x1, y1 - lifted, C.dark, 1);
  }

  b.outline(C.out);
  return b;
}

// --- Orc brute --------------------------------------------------------------

function drawOrcFrame(frame) {
  const C = {
    out: 1, dark: 2, skin: 3, light: 4, leather: 5, leatherL: 6, iron: 7,
    ironL: 8, tusk: 9, eye: 10, cloth: 11
  };
  const b = new PixelBuffer(24, 24);
  const stomp = [0, 1, 0, -1][frame];

  // Stomping legs and boots.
  b.rect(8, 17, 3, 4 + stomp, C.skin);
  b.rect(13, 17, 3, 4 - stomp, C.skin);
  b.rect(7, 21 + stomp, 4, 2, C.leather);
  b.rect(13, 21 - stomp, 4, 2, C.leather);

  // Belt, loincloth, belly.
  b.rect(7, 15, 10, 2, C.leather);
  b.rect(11, 16, 3, 3, C.cloth);
  b.px(12, 15, C.ironL);
  b.rect(7, 10, 10, 6, C.skin);
  b.rect(9, 11, 3, 3, C.light);
  b.rect(13, 11, 2, 4, C.dark);

  // Heavy shoulders and swinging fists.
  b.rect(4, 9, 4, 4, C.skin);
  b.rect(16, 9, 4, 4, C.skin);
  b.rect(5, 9, 2, 2, C.light);
  b.rect(17, 9, 2, 2, C.dark);
  b.rect(4, 13, 3, 4 + stomp, C.skin);
  b.rect(17, 13, 3, 4 - stomp, C.skin);
  b.rect(3, 17 + stomp, 4, 3, C.light);
  b.rect(17, 17 - stomp, 4, 3, C.light);

  // Head with a heavy jaw and two tusks.
  b.ellipse(12, 7, 4, 3.2, C.skin);
  b.rect(9, 8, 6, 2, C.dark);
  b.ellipse(11, 6, 1.8, 1.2, C.light);
  b.px(10, 7, C.eye);
  b.px(14, 7, C.eye);
  b.px(9, 7, C.dark);
  b.px(15, 7, C.dark);
  b.px(10, 9, C.tusk);
  b.px(10, 8, C.tusk);
  b.px(14, 9, C.tusk);
  b.px(14, 8, C.tusk);

  b.outline(C.out);
  return b;
}

// --- Necromancer ------------------------------------------------------------

function drawNecroFrame(frame) {
  const C = {
    out: 1, robeD: 2, robe: 3, robeL: 4, gold: 5, bone: 6, orb: 7, orbL: 8,
    wood: 9, eye: 10, goldD: 11
  };
  const b = new PixelBuffer(24, 24);
  const sway = [0, 1, 0, -1][frame];
  const orbGlow = [0, 1, 2, 1][frame];

  // Staff with a pulsing orb.
  b.rect(5, 8, 1, 13, C.wood);
  b.ellipse(5, 6, 2, 2, C.orb);
  if (orbGlow === 1) b.px(5, 6, C.orbL);
  if (orbGlow === 2) {
    b.px(5, 5, C.orbL);
    b.px(4, 6, C.orbL);
    b.px(6, 6, C.orbL);
    b.px(5, 7, C.orbL);
  }
  b.px(5, 8, C.gold);

  // Hooded robe widening to a gold-trimmed hem.
  b.ellipse(12, 7, 3.8, 3.4, C.robe);
  b.rect(9, 9, 6, 3, C.robe);
  b.rect(8, 12, 8, 3, C.robe);
  b.rect(7, 15, 10, 3, C.robe);
  b.rect(6, 18, 12, 2, C.robeD);
  b.rect(6, 20, 12, 1, C.gold);
  b.rect(9, 10, 2, 6, C.robeL);
  b.px(8, 19, C.gold);
  b.px(11, 19, C.goldD);
  b.px(14, 19, C.goldD);
  b.px(16, 19, C.gold);
  b.px(7 + sway, 21, C.robeD);
  b.px(11, 21, C.robe);
  b.px(16 - sway, 21, C.robeD);

  // Shadowed face with glowing green eyes.
  b.rect(10, 7, 4, 3, C.robeD);
  b.px(11, 8, C.eye);
  b.px(13, 8, C.eye);

  // Sleeve and bony hand gripping the staff.
  b.rect(7, 11, 2, 4, C.robe);
  b.px(6, 12, C.bone);
  b.px(6, 13, C.bone);

  b.outline(C.out);
  return b;
}

// --- Mimic ------------------------------------------------------------------

function drawMimicFrame(frame) {
  const C = {
    out: 1, woodD: 2, wood: 3, woodL: 4, ironD: 5, iron: 6, gold: 7, goldL: 8,
    maw: 9, tongue: 10, teeth: 11, eye: 12
  };
  const b = new PixelBuffer(24, 24);

  if (frame <= 1) {
    // Closed chest (frame 1 is the lid cracking open).
    const lift = frame === 1 ? 1 : 0;
    b.rect(4, 11, 16, 9, C.wood);
    b.rect(4, 15, 16, 1, C.woodD);
    b.rect(5, 9 - lift, 14, 2, C.woodL);
    b.rect(6, 8 - lift, 12, 1, C.woodL);
    if (frame === 1) b.rect(5, 11, 14, 1, C.maw);
    b.rect(6, 8 - lift, 2, 12 + lift, C.iron);
    b.rect(16, 8 - lift, 2, 12 + lift, C.iron);
    b.px(6, 9 - lift, C.ironD);
    b.px(17, 9 - lift, C.ironD);
    b.rect(11, 12, 2, 3, C.gold);
    b.px(11, 12, C.goldL);
    b.px(11, 14, C.goldL);
    b.rect(4, 20, 16, 1, C.woodD);
  } else if (frame === 2) {
    // Lid thrown back, maw opening.
    b.rect(5, 6, 14, 3, C.woodL);
    b.rect(5, 9, 14, 2, C.maw);
    for (let x = 6; x < 18; x += 2) b.px(x, 9, C.teeth);
    b.rect(4, 13, 16, 7, C.wood);
    b.rect(4, 18, 16, 1, C.woodD);
    b.rect(6, 12, 2, 8, C.iron);
    b.rect(16, 12, 2, 8, C.iron);
    b.rect(5, 11, 14, 2, C.maw);
    for (let x = 6; x < 18; x += 2) b.px(x, 13, C.teeth);
    b.rect(10, 14, 4, 2, C.tongue);
    b.px(9, 11, C.eye);
    b.px(14, 11, C.eye);
  } else {
    // Wide open, lunging.
    b.rect(4, 4, 16, 3, C.woodL);
    b.rect(5, 7, 14, 4, C.maw);
    for (let x = 5; x < 19; x += 2) b.px(x, 8, C.teeth);
    b.rect(3, 14, 18, 7, C.wood);
    b.rect(3, 20, 18, 1, C.woodD);
    b.rect(5, 13, 2, 8, C.iron);
    b.rect(17, 13, 2, 8, C.iron);
    b.rect(4, 11, 16, 3, C.maw);
    for (let x = 5; x < 19; x += 2) b.px(x, 13, C.teeth);
    b.rect(8, 14, 8, 2, C.tongue);
    b.px(8, 11, C.eye);
    b.px(15, 11, C.eye);
  }

  b.outline(C.out);
  return b;
}

// --- Fire imp ---------------------------------------------------------------

function drawImpFrame(frame) {
  const C = {
    out: 1, redD: 2, red: 3, orange: 4, yellow: 5, pale: 6, eye: 7, horn: 8,
    flame: 9, dark: 10
  };
  const b = new PixelBuffer(24, 24);
  const bob = [0, 1, 0, -1][frame];
  const flick = frame % 2;

  // Curling tail with a flickering flame.
  b.line(15, 15 + bob, 19, 12 + bob, C.redD, 1);
  b.line(19, 12 + bob, 20, 9 + bob, C.flame, 1);
  b.px(20, 8 + bob, C.yellow);
  if (flick === 0) {
    b.px(21, 7 + bob, C.orange);
    b.px(19, 7 + bob, C.orange);
  } else {
    b.px(20, 6 + bob, C.orange);
    b.px(21, 9 + bob, C.yellow);
  }

  // Legs.
  b.rect(10, 17 + bob, 2, 4, C.redD);
  b.rect(13, 17 - bob, 2, 4, C.redD);
  b.px(9, 21 + bob, C.red);
  b.px(14, 21 - bob, C.red);

  // Body and waving arms.
  b.ellipse(12, 14.5 + bob, 3.6, 3.4, C.red);
  b.ellipse(11, 13.5 + bob, 1.6, 1.4, C.orange);
  b.px(12, 15 + bob, C.orange);
  b.px(8, 13 + bob, C.red);
  b.px(8, 14 + bob, C.orange);
  b.px(16, 13 - bob, C.red);
  b.px(16, 14 - bob, C.orange);

  // Head, horns, glowing eyes and a toothy grin.
  b.ellipse(12, 9.5 + bob, 3.2, 2.8, C.orange);
  b.ellipse(11, 8.4 + bob, 1.4, 1.1, C.yellow);
  b.px(9, 7 + bob, C.horn);
  b.px(9, 6 + bob, C.horn);
  b.px(14, 7 + bob, C.horn);
  b.px(14, 6 + bob, C.horn);
  b.px(10, 9 + bob, C.eye);
  b.px(13, 9 + bob, C.eye);
  b.px(10, 11 + bob, C.pale);
  b.px(11, 11 + bob, C.dark);
  b.px(12, 11 + bob, C.dark);
  b.px(13, 11 + bob, C.pale);

  // Small flame crowning the head.
  b.px(12, 5 + bob, C.yellow);
  b.px(13, 4 + bob, C.orange);
  if (flick === 0) b.px(11, 4 + bob, C.yellow);
  else b.px(12, 3 + bob, C.pale);

  b.outline(C.out);
  return b;
}

// --- Roster -----------------------------------------------------------------

const BOSS_IDS = new Set(BOSS_DEFS.map((def) => def.id));

function keysFor(id) {
  if (id === 'slime') return ['slime-0', 'slime-1', 'slime-2', 'slime-3'];
  if (BOSS_IDS.has(id)) return [0, 1, 2, 3].map((f) => `boss-${id}-${f}`);
  return [0, 1, 2, 3].map((f) => `foe-${id}-${f}`);
}

/// All thirteen enemy entries, in the order the editor's roster lists them:
/// the ten regular foes followed by the three giant bosses.
export const ENEMY_DEFS = [
  {
    id: 'slime',
    name: 'Slime',
    title: 'Slime',
    hp: 3,
    damage: 1,
    speed: 44,
    fps: 8,
    tint: 0x5ff2a4,
    blurb: 'Hops in bursts and leaves slowing ooze'
  },
  {
    id: 'skeleton',
    name: 'Skeleton',
    title: 'Skeleton',
    hp: 3,
    damage: 1,
    speed: 46,
    fps: 8,
    tint: 0xf7f4e8,
    blurb: 'Patrols and sword-chases'
  },
  {
    id: 'bat',
    name: 'Bat',
    title: 'Bat',
    hp: 2,
    damage: 1,
    speed: 72,
    fps: 10,
    phantom: true,
    flying: true,
    tint: 0x8a5fd0,
    blurb: 'Flies over pits and swoops erratically'
  },
  {
    id: 'goblin',
    name: 'Goblin',
    title: 'Goblin archer',
    hp: 2,
    damage: 1,
    speed: 46,
    fps: 7,
    tint: 0x86e05a,
    blurb: 'Keeps its distance and fires arrows'
  },
  {
    id: 'ghost',
    name: 'Ghost',
    title: 'Ghost',
    hp: 2,
    damage: 1,
    speed: 36,
    fps: 6,
    phantom: true,
    flying: true,
    alpha: 0.82,
    tint: 0xa8e0f5,
    blurb: 'Passes through walls'
  },
  {
    id: 'spider',
    name: 'Spider',
    title: 'Giant spider',
    hp: 4,
    damage: 1,
    speed: 30,
    fps: 8,
    tint: 0x9a7fd0,
    blurb: 'Shoots rooting webs'
  },
  {
    id: 'orc',
    name: 'Orc',
    title: 'Orc brute',
    hp: 6,
    damage: 2,
    speed: 34,
    fps: 6,
    tint: 0x9ad46a,
    blurb: 'Charges in a straight line and is stunned by walls'
  },
  {
    id: 'necromancer',
    name: 'Necromancer',
    title: 'Necromancer',
    hp: 3,
    damage: 1,
    speed: 26,
    fps: 5,
    tint: 0x9dff7a,
    blurb: 'Fires bolts and raises up to two skeletons'
  },
  {
    id: 'mimic',
    name: 'Mimic',
    title: 'Mimic',
    hp: 4,
    damage: 2,
    speed: 50,
    fps: 8,
    tint: 0xffd257,
    blurb: 'Hides as a chest and ambushes'
  },
  {
    id: 'imp',
    name: 'Imp',
    title: 'Fire imp',
    hp: 2,
    damage: 1,
    speed: 44,
    fps: 8,
    tint: 0xff8a3a,
    blurb: 'Lobs fire bombs that leave burning tiles'
  },
  ...BOSS_DEFS
];

for (const def of ENEMY_DEFS) {
  if (!def.keys) def.keys = keysFor(def.id);
}

export const ENEMY_BY_ID = {};
for (const def of ENEMY_DEFS) {
  ENEMY_BY_ID[def.id] = def;
}

/// Renders the nine new enemy sprites (the slime's art ships in core/art.js).
export function buildEnemyArt(scene) {
  const draws = [
    ['skeleton', drawSkeletonFrame, SKELETON_PALETTE],
    ['bat', drawBatFrame, BAT_PALETTE],
    ['goblin', drawGoblinFrame, GOBLIN_PALETTE],
    ['ghost', drawGhostFrame, GHOST_PALETTE],
    ['spider', drawSpiderFrame, SPIDER_PALETTE],
    ['orc', drawOrcFrame, ORC_PALETTE],
    ['necromancer', drawNecroFrame, NECRO_PALETTE],
    ['mimic', drawMimicFrame, MIMIC_PALETTE],
    ['imp', drawImpFrame, IMP_PALETTE]
  ];
  for (const [id, draw, palette] of draws) {
    for (let f = 0; f < 4; f++) {
      renderPixelBuffer(scene, draw(f), palette, `foe-${id}-${f}`);
    }
  }
  buildBossArt(scene);
}
