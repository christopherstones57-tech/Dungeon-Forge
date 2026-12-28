// The three giant bosses: 48×48 pixel sprites — exactly twice the 24×24 size
// of the ten regular enemies — drawn in code with four frames each. Their
// roster entries carry the stats and flags (boss, guardian, flying, phantom)
// that the editor, Play mode and the boss AI read. The behaviours live in
// core/bossai.js.

import { PixelBuffer, renderPixelBuffer } from '../core/PixelRenderer.js';

// --- Palettes ---------------------------------------------------------------

const BONE_COLOSSUS_PALETTE = [
  null,
  0x0a0a12, // 1 outline
  0x7d7868, // 2 bone shadow
  0xc9c2ad, // 3 bone
  0xf3eeda, // 4 bone light
  0x1a1622, // 5 socket
  0xff5a5a, // 6 eye glow
  0x6b3a2e, // 7 rust
  0x3d2a4a, // 8 tattered cloth
  0x262b3d, // 9 dark iron
  0x9aa7c4, // 10 iron light
  0x5c4a2a  // 11 carved bone trim
];

const LICH_SOVEREIGN_PALETTE = [
  null,
  0x0b0814, // 1 outline
  0x1c1230, // 2 robe dark
  0x33205a, // 3 robe
  0x5a3a94, // 4 robe light
  0xc9a23f, // 5 gold
  0xffe08a, // 6 gold light
  0xd9d5c4, // 7 bone
  0x8f8b7c, // 8 bone shadow
  0x140f22, // 9 socket
  0x6dffb0, // 10 eye glow
  0x9d5cff, // 11 orb
  0xf0e2ff, // 12 orb light
  0x4a2e78  // 13 tatter
];

const CINDER_DRAGON_PALETTE = [
  null,
  0x160a0a, // 1 outline
  0x7a2418, // 2 scale dark
  0xc63a1e, // 3 red
  0xff6a26, // 4 orange
  0xffb347, // 5 yellow
  0xfff0a8, // 6 pale
  0xffe066, // 7 eye
  0x5a1a14, // 8 wing bone / membrane dark
  0x9c2f1c, // 9 wing membrane
  0x2e1a1c, // 10 horn / char
  0xff8a3a, // 11 flame
  0x3a2a30  // 12 claw / smoke
];

// --- Small polygon helper ---------------------------------------------------

/// Fills a polygon into a pixel buffer using an even-odd scanline test, so the
/// wings and cloaks of the bosses can be authored as outlines.
function fillPoly(b, pts, color) {
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  minY = Math.max(0, Math.floor(minY));
  maxY = Math.min(b.height - 1, Math.ceil(maxY));
  minX = Math.max(0, Math.floor(minX));
  maxX = Math.min(b.width - 1, Math.ceil(maxX));
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % pts.length];
      if (y0 === y1) continue;
      if ((y0 <= py && y1 > py) || (y1 <= py && y0 > py)) {
        xs.push(x0 + ((py - y0) / (y1 - y0)) * (x1 - x0));
      }
    }
    xs.sort((a, c) => a - c);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const from = Math.max(minX, Math.round(xs[i]));
      const to = Math.min(maxX, Math.round(xs[i + 1]));
      for (let x = from; x <= to; x++) b.px(x, y, color);
    }
  }
}

// --- Bone Colossus (48×48, four stomping frames) ----------------------------

function drawBoneColossusFrame(frame) {
  const C = {
    out: 1, boneD: 2, bone: 3, boneL: 4, socket: 5, eye: 6, rust: 7,
    cloth: 8, ironD: 9, ironL: 10, trim: 11
  };
  const b = new PixelBuffer(48, 48);
  const leftLift = [0, 2, 0, 0][frame];
  const rightLift = [0, 0, 0, 2][frame];
  const clubSwing = [0, -2, 1, 0][frame];
  const armSway = [0, -1, 1, 0][frame];
  const jawDrop = [0, 1, 0, 1][frame];
  const eyeFlare = frame === 2;
  const tatterSway = [0, 1, 0, -1][frame];

  // Massive shoulders behind the ribcage.
  b.rect(6, 13, 11, 7, C.boneD);
  b.rect(7, 13, 8, 5, C.bone);
  b.rect(8, 14, 4, 2, C.boneL);
  b.px(8, 11, C.boneL);
  b.px(9, 12, C.bone);
  b.px(13, 12, C.bone);
  b.rect(31, 13, 11, 7, C.boneD);
  b.rect(33, 13, 8, 5, C.bone);
  b.rect(34, 14, 4, 2, C.boneL);
  b.px(39, 11, C.boneL);
  b.px(39, 12, C.bone);
  b.px(35, 12, C.bone);

  // Spine and heavy ribs.
  b.rect(22, 14, 4, 17, C.boneD);
  b.rect(23, 14, 2, 17, C.bone);
  for (const y of [17, 21, 25]) {
    b.rect(13, y, 9, 2, C.bone);
    b.rect(26, y, 9, 2, C.bone);
    b.px(12, y + 1, C.boneD);
    b.px(35, y + 1, C.boneD);
    b.rect(14, y, 5, 1, C.boneL);
    b.rect(29, y, 5, 1, C.boneL);
  }
  b.rect(15, 29, 18, 2, C.boneD);
  b.rect(16, 29, 16, 1, C.bone);

  // Dark hollow in the chest with a smouldering ember heart.
  b.rect(21, 18, 6, 6, C.socket);
  b.px(23, 20, eyeFlare ? C.eye : C.rust);
  b.px(24, 21, eyeFlare ? C.eye : C.rust);
  b.px(24, 20, eyeFlare ? C.boneL : C.boneD);

  // Pelvis and tattered war-cloth.
  b.rect(17, 31, 14, 4, C.boneD);
  b.rect(18, 31, 12, 3, C.bone);
  b.rect(22, 33, 4, 4, C.boneD);
  b.rect(18, 35, 12, 3, C.cloth);
  b.px(19 + tatterSway, 38, C.cloth);
  b.px(23, 38, C.cloth);
  b.px(27 - tatterSway, 38, C.cloth);
  b.px(29, 39, C.cloth);

  // Legs and feet: frames 1 and 3 lift a foot to stomp.
  b.rect(15, 37, 6, 5, C.bone);
  b.rect(13, 41 - leftLift, 8, 4, C.boneD);
  b.rect(14, 41 - leftLift, 6, 2, C.bone);
  b.rect(12, 44 - leftLift, 10, 3, C.bone);
  b.px(12, 45 - leftLift, C.boneD);
  b.px(21, 45 - leftLift, C.boneD);
  b.rect(27, 37, 6, 5, C.bone);
  b.rect(27, 41 - rightLift, 8, 4, C.boneD);
  b.rect(28, 41 - rightLift, 6, 2, C.bone);
  b.rect(26, 44 - rightLift, 10, 3, C.bone);
  b.px(26, 45 - rightLift, C.boneD);
  b.px(35, 45 - rightLift, C.boneD);

  // Left arm ending in a boulder fist.
  b.rect(3, 18 + armSway, 7, 5, C.boneD);
  b.rect(4, 18 + armSway, 5, 3, C.bone);
  b.rect(2, 23 + armSway, 7, 9, C.bone);
  b.rect(3, 23 + armSway, 3, 6, C.boneL);
  b.rect(2, 31 + armSway, 7, 2, C.boneD);
  b.ellipse(5, 35 + armSway, 5, 4.2, C.boneD);
  b.ellipse(4.5, 34 + armSway, 3.3, 2.6, C.bone);
  b.px(2, 34 + armSway, C.boneL);
  b.px(6, 37 + armSway, C.boneD);

  // Right arm hoisting a knotted bone club.
  b.rect(38, 18 - armSway, 7, 5, C.boneD);
  b.rect(39, 18 - armSway, 5, 3, C.bone);
  b.rect(40, 23 - armSway, 7, 9, C.bone);
  b.rect(41, 23 - armSway, 3, 6, C.boneL);
  b.rect(40, 31 - armSway, 7, 2, C.boneD);
  b.ellipse(43, 35 - armSway, 5, 4.2, C.boneD);
  b.ellipse(43.5, 34 - armSway, 3.3, 2.6, C.bone);
  // Club: broad at the top, wrapped in rusted bands.
  const cy = clubSwing - armSway;
  b.rect(40, 4 + cy, 6, 22, C.bone);
  b.rect(40, 4 + cy, 2, 20, C.boneL);
  b.ellipse(43, 5 + cy, 5, 3.6, C.boneL);
  b.rect(38, 8 + cy, 10, 2, C.boneD);
  b.rect(39, 15 + cy, 8, 2, C.boneD);
  b.px(37, 7 + cy, C.bone);
  b.px(48 - 1, 9 + cy, C.bone);
  b.rect(41, 17 + cy, 4, 2, C.rust);
  b.rect(41, 24 + cy, 4, 2, C.cloth);
  b.rect(41, 28 + cy, 4, 4, C.ironD);
  b.px(42, 29 + cy, C.ironL);

  // Skull with a jagged horned crest.
  b.ellipse(24, 9, 7.6, 6.2, C.bone);
  b.ellipse(21, 6.4, 3.4, 2.4, C.boneL);
  b.rect(16, 4, 4, 3, C.boneD);
  b.rect(14, 2, 3, 3, C.bone);
  b.px(13, 1, C.boneL);
  b.rect(28, 4, 4, 3, C.boneD);
  b.rect(31, 2, 3, 3, C.bone);
  b.px(34, 1, C.boneL);
  b.rect(16, 8, 4, 4, C.socket);
  b.rect(28, 8, 4, 4, C.socket);
  b.rect(17, 9, 2, 2, C.eye);
  b.rect(29, 9, 2, 2, C.eye);
  if (eyeFlare) {
    b.px(17, 8, C.boneL);
    b.px(29, 8, C.boneL);
  }
  b.rect(23, 11, 2, 2, C.socket);
  b.rect(18, 15 + jawDrop, 13, 3, C.boneD);
  b.rect(19, 15 + jawDrop, 11, 2, C.bone);
  for (const x of [20, 22, 24, 26, 28]) b.px(x, 16 + jawDrop, C.socket);
  b.rect(23, 13, 2, 2, C.boneD);
  b.px(24, 13, C.trim);

  b.outline(C.out);
  return b;
}

// --- Lich Sovereign (48×48, four drifting frames) ---------------------------

function drawLichSovereignFrame(frame) {
  const C = {
    out: 1, robeD: 2, robe: 3, robeL: 4, gold: 5, goldL: 6, bone: 7, boneD: 8,
    socket: 9, eye: 10, orb: 11, orbL: 12, tatter: 13
  };
  const b = new PixelBuffer(48, 48);
  const bob = [0, -1, 0, 1][frame];
  const sway = [0, 1, 0, -1][frame];
  const glow = [0, 1, 2, 1][frame];
  const handLift = [0, -1, -2, -1][frame];

  // Staff held upright in the right hand, topped with a pulsing orb.
  b.rect(41, 12 + bob, 2, 27, C.robeD);
  b.rect(41, 12 + bob, 1, 27, C.robeL);
  b.rect(39, 10 + bob, 6, 3, C.gold);
  b.rect(39, 10 + bob, 6, 1, C.goldL);
  b.ellipse(42, 7 + bob, 4, 4, C.orb);
  b.ellipse(41, 6 + bob, 2, 1.8, C.orbL);
  if (glow === 2) {
    b.px(42, 2 + bob, C.orbL);
    b.px(38, 7 + bob, C.orbL);
    b.px(46, 7 + bob, C.orbL);
    b.px(42, 12 + bob, C.orbL);
  } else if (glow === 1) {
    b.px(42, 3 + bob, C.orb);
    b.px(42, 11 + bob, C.orb);
  }

  // Wide tattered robe that flares at the hem.
  b.ellipse(24, 18 + bob, 9, 7, C.robe);
  b.rect(18, 22 + bob, 12, 7, C.robe);
  b.rect(15, 28 + bob, 18, 4, C.robe);
  b.rect(12, 31 + bob, 24, 4, C.robe);
  b.rect(10, 34 + bob, 28, 4, C.robeD);
  b.rect(12, 33 + bob, 5, 4, C.robeL);
  b.rect(19, 25 + bob, 3, 10, C.robeL);
  b.px(20, 23 + bob, C.robeL);
  // Tattered, drifting hem with gold edging.
  b.rect(11, 37 + bob, 26, 2, C.gold);
  b.rect(11, 36 + bob, 26, 1, C.goldL);
  for (let x = 12; x <= 36; x += 3) {
    const drop = [0, 2, 1, 3][(x + frame) % 4];
    b.rect(x + sway, 39 + bob, 2, 2 + drop, x % 2 ? C.tatter : C.robeD);
    if (drop >= 2) b.px(x + sway, 41 + bob + drop, C.robeL);
  }
  // Ghostly wisps trailing below the hem.
  b.px(15 + sway, 45 + bob, C.orb);
  b.px(24 - sway, 46 + bob, C.orbL);
  b.px(32 + sway, 45 + bob, C.orb);
  b.px(20, 44 + bob, C.tatter);
  b.px(28, 44 + bob, C.tatter);

  // Left sleeve and raised bony hand gathering a bolt of magic.
  b.rect(6, 23 + bob, 7, 5, C.robe);
  b.rect(5, 24 + bob, 4, 4, C.robeL);
  b.ellipse(7, 30 + bob + handLift, 2.8, 2.6, C.bone);
  b.px(5, 31 + bob + handLift, C.bone);
  b.px(6, 32 + bob + handLift, C.boneD);
  b.px(6, 25 + bob + handLift, C.orb);
  if (glow >= 1) {
    b.px(4, 24 + bob + handLift, C.orbL);
    b.px(8, 24 + bob + handLift, C.orb);
    b.px(6, 22 + bob + handLift, C.orbL);
  }
  // Right sleeve reaching to the staff.
  b.rect(35, 23 + bob, 7, 5, C.robe);
  b.rect(39, 24 + bob, 4, 4, C.robeL);
  b.ellipse(41, 29 + bob, 2.6, 2.5, C.bone);
  b.px(40, 30 + bob, C.boneD);

  // Gold trim running down the front of the robe.
  b.rect(23, 23 + bob, 2, 14, C.gold);
  b.px(24, 24 + bob, C.goldL);
  b.px(24, 28 + bob, C.goldL);
  b.px(24, 32 + bob, C.goldL);
  b.px(23, 26 + bob, C.gold);
  b.px(25, 30 + bob, C.gold);

  // Hood opening and skull face.
  b.ellipse(24, 17 + bob, 6.5, 5.5, C.robeD);
  b.ellipse(24, 17 + bob, 4.8, 4.4, C.bone);
  b.ellipse(22, 15 + bob, 2.2, 1.6, C.boneL);
  b.rect(20, 16 + bob, 3, 3, C.socket);
  b.rect(25, 16 + bob, 3, 3, C.socket);
  b.px(21, 17 + bob, C.eye);
  b.px(26, 17 + bob, C.eye);
  if (glow === 2) {
    b.px(21, 16 + bob, C.orbL);
    b.px(26, 16 + bob, C.orbL);
  }
  b.px(24, 19 + bob, C.socket);
  b.rect(22, 21 + bob, 5, 2, C.boneD);
  b.px(23, 21 + bob, C.socket);
  b.px(25, 21 + bob, C.socket);

  // Tall jagged crown set with a glowing gem.
  b.rect(17, 8 + bob, 14, 4, C.gold);
  b.rect(17, 8 + bob, 14, 1, C.goldL);
  b.rect(17, 5 + bob, 2, 4, C.gold);
  b.rect(21, 2 + bob, 2, 7, C.gold);
  b.rect(25, 3 + bob, 2, 6, C.gold);
  b.rect(29, 5 + bob, 2, 4, C.gold);
  b.px(18, 4 + bob, C.goldL);
  b.px(22, 1 + bob, C.goldL);
  b.px(26, 2 + bob, C.goldL);
  b.px(30, 4 + bob, C.goldL);
  b.px(24, 9 + bob, glow >= 1 ? C.orbL : C.orb);
  b.px(20, 10 + bob, C.orb);
  b.px(28, 10 + bob, C.orb);

  b.outline(C.out);
  return b;
}

// --- Cinder Dragon (48×48, four wing-beat frames) ---------------------------

function drawCinderDragonFrame(frame) {
  const C = {
    out: 1, scaleD: 2, red: 3, orange: 4, yellow: 5, pale: 6, eye: 7,
    wingD: 8, wing: 9, horn: 10, flame: 11, claw: 12
  };
  const b = new PixelBuffer(48, 48);
  const bob = [0, -1, 0, 1][frame];
  const lift = [0, 5, 11, 6][frame];
  const sweep = [0, -1, 0, 1][frame];
  const tailSway = [0, 1, 0, -1][frame];
  const flameFlick = [0, 1, 2, 1][frame];

  // Wings: membranes first, then dark bones and clawed tips.
  const wingPts = (side) => {
    const m = (x) => (side === 1 ? 48 - x : x);
    return [
      [m(21), 19 + bob],
      [m(16), 10 + bob + Math.round(lift * 0.35)],
      [m(5 + sweep), 2 + bob + lift],
      [m(8 + sweep), 11 + bob + Math.round(lift * 0.7)],
      [m(3), 16 + bob + lift],
      [m(10), 19 + bob + Math.round(lift * 0.5)],
      [m(8), 27 + bob],
      [m(20), 26 + bob]
    ];
  };
  // The inner membrane is a darker shade, between the arm and body.
  const innerPts = (side) => {
    const m = (x) => (side === 1 ? 48 - x : x);
    return [
      [m(21), 20 + bob],
      [m(12 + sweep), 13 + bob + Math.round(lift * 0.6)],
      [m(11), 22 + bob + Math.round(lift * 0.35)],
      [m(17), 27 + bob]
    ];
  };
  fillPoly(b, wingPts(1), C.wing);
  fillPoly(b, wingPts(-1), C.wing);
  fillPoly(b, innerPts(1), C.wingD);
  fillPoly(b, innerPts(-1), C.wingD);

  // Wing bones stretch from the shoulders to the finger tips.
  for (const side of [1, -1]) {
    const m = (x) => (side === 1 ? 48 - x : x);
    b.line(m(20), 20 + bob, m(16), 10 + bob + Math.round(lift * 0.35), C.wingD, 1);
    b.line(m(20), 20 + bob, m(5 + sweep), 2 + bob + lift, C.claw, 1);
    b.line(m(15), 15 + bob + Math.round(lift * 0.5), m(3), 16 + bob + lift, C.wingD, 1);
    b.px(m(4 + sweep), 1 + bob + lift, C.pale);
    b.px(m(2), 15 + bob + lift, C.pale);
  }

  // Curling tail with a burning tip.
  b.line(18, 27 + bob, 12, 31 + bob + tailSway, C.red, 2);
  b.line(12, 31 + bob + tailSway, 7, 33 + bob, C.scaleD, 2);
  b.ellipse(5, 34 + bob, 2.4, 1.8, C.red);
  b.px(3, 33 + bob, flameFlick === 1 ? C.pale : C.yellow);
  b.px(2, 32 + bob - (flameFlick === 2 ? 1 : 0), C.flame);
  b.px(4, 31 + bob - flameFlick, C.orange);

  // Tucked legs with pale talons.
  b.rect(16, 30 + bob, 4, 4, C.scaleD);
  b.rect(27, 30 + bob, 4, 4, C.scaleD);
  b.px(15, 34 + bob, C.pale);
  b.px(17, 35 + bob, C.pale);
  b.px(28, 35 + bob, C.pale);
  b.px(30, 34 + bob, C.pale);

  // Scaled body and banded belly.
  b.ellipse(23, 25 + bob, 8, 6.5, C.red);
  b.ellipse(21, 22 + bob, 5, 3.4, C.orange);
  b.ellipse(20, 21 + bob, 2.6, 1.6, C.yellow);
  b.rect(20, 27 + bob, 7, 1, C.orange);
  b.rect(20, 29 + bob, 6, 1, C.yellow);
  b.rect(21, 31 + bob, 4, 1, C.orange);
  // Spine ridges along the back.
  b.px(16, 20 + bob, C.horn);
  b.px(19, 18 + bob, C.horn);
  b.px(23, 17 + bob, C.horn);
  b.px(27, 18 + bob, C.horn);
  b.px(30, 20 + bob, C.horn);

  // Neck rising to a horned, fanged head.
  b.ellipse(31, 18 + bob, 4.5, 4, C.red);
  b.ellipse(32, 17 + bob, 3, 2, C.orange);
  b.ellipse(36, 14 + bob, 6, 4.4, C.red);
  b.ellipse(35, 12 + bob, 3, 1.8, C.orange);
  b.rect(39, 13 + bob, 6, 4, C.red);
  b.rect(40, 14 + bob, 5, 2, C.orange);
  b.rect(41, 16 + bob, 4, 1, C.scaleD);
  // Horns sweeping back.
  b.line(33, 10 + bob, 29, 5 + bob, C.horn, 2);
  b.px(28, 4 + bob, C.horn);
  b.line(35, 10 + bob, 34, 6 + bob, C.horn, 1);
  // Frill spikes.
  b.px(31, 13 + bob, C.orange);
  b.px(30, 15 + bob, C.orange);
  b.px(31, 16 + bob, C.yellow);
  // Fierce glowing eye, nostril and fangs.
  b.px(37, 12 + bob, C.eye);
  b.px(38, 12 + bob, C.pale);
  b.px(44, 13 + bob, C.horn);
  b.px(41, 17 + bob, C.pale);
  b.px(43, 17 + bob, C.pale);

  // Embers flaring from the maw between breaths.
  if (flameFlick === 1) {
    b.px(46, 15 + bob, C.yellow);
    b.px(47, 14 + bob, C.flame);
  } else if (flameFlick === 2) {
    b.px(46, 16 + bob, C.orange);
    b.px(47, 17 + bob, C.yellow);
    b.px(46, 13 + bob, C.flame);
  }

  b.outline(C.out);
  return b;
}

// --- Roster -----------------------------------------------------------------

/// The three bosses, listed after the ten regular enemies. Each is 48×48 and
/// carries the flags the rest of the game checks (boss, guardian, flying).
export const BOSS_DEFS = [
  {
    id: 'bonecolossus',
    name: 'Colossus',
    title: 'Bone Colossus',
    hp: 30,
    damage: 2,
    speed: 30,
    fps: 6,
    boss: true,
    guardian: true,
    size: 48,
    tint: 0xe8e2ce,
    rageTint: 0xff5a5a,
    blurb: 'Stomps shockwave rings and summons two skeletons at half health'
  },
  {
    id: 'lichsovereign',
    name: 'Lich',
    title: 'Lich Sovereign',
    hp: 26,
    damage: 1,
    speed: 26,
    fps: 6,
    boss: true,
    guardian: true,
    flying: true,
    size: 48,
    tint: 0xb98cff,
    rageTint: 0xff4d7a,
    blurb: 'Teleports, fires rings of bone bolts and raises ghosts'
  },
  {
    id: 'cinderdragon',
    name: 'Dragon',
    title: 'Cinder Dragon',
    hp: 28,
    damage: 2,
    speed: 46,
    fps: 8,
    boss: true,
    guardian: true,
    phantom: true,
    flying: true,
    size: 48,
    tint: 0xff8a3a,
    rageTint: 0xff4d2e,
    blurb: 'Flies over gaps, strafes fireballs and breathes a cone of flame'
  }
];

for (const def of BOSS_DEFS) {
  def.keys = [0, 1, 2, 3].map((f) => `boss-${def.id}-${f}`);
}

export const BOSS_BY_ID = {};
for (const def of BOSS_DEFS) {
  BOSS_BY_ID[def.id] = def;
}

/// Renders the twelve boss textures: three 48×48 sprites with four frames each.
export function buildBossArt(scene) {
  const draws = [
    ['bonecolossus', drawBoneColossusFrame, BONE_COLOSSUS_PALETTE],
    ['lichsovereign', drawLichSovereignFrame, LICH_SOVEREIGN_PALETTE],
    ['cinderdragon', drawCinderDragonFrame, CINDER_DRAGON_PALETTE]
  ];
  for (const [id, draw, palette] of draws) {
    for (let f = 0; f < 4; f++) {
      renderPixelBuffer(scene, draw(f), palette, `boss-${id}-${f}`);
    }
  }
}
