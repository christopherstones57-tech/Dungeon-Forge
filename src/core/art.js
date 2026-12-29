// Every texture in the game is drawn here in code: the knight and slime pixel
// sprites frame by frame, the ready-made dungeon blocks and background floors,
// and the small effect textures the scenes share.

import { PixelBuffer, renderPixelBuffer } from './PixelRenderer.js';
import { KNIGHT_PALETTE, SLIME_PALETTE, TILE_PALETTE } from '../sprites/palette.js';
import { buildEnemyArt } from '../sprites/enemies.js';
import { TILE } from './tiles.js';

const TAU = Math.PI * 2;

// --- Texture helper ---------------------------------------------------------

function addTex(scene, key, w, h, draw) {
  if (scene.textures.exists(key)) return;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  scene.textures.addCanvas(key, canvas);
}

function hex(n) {
  return `#${n.toString(16).padStart(6, '0')}`;
}

function diamondPath(ctx, cx, cy, hw = 31.5, hh = 15.5) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx - hw, cy);
  ctx.closePath();
}

function polyPath(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}

function fillPoly(ctx, pts, fill) {
  polyPath(ctx, pts);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokePoly(ctx, pts, stroke, width = 1.5) {
  polyPath(ctx, pts);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.stroke();
}

function mixColor(a, b, t) {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `rgb(${r},${g},${bl})`;
}

function rgba(n, a) {
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function star4(ctx, x, y, size, color, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size * 0.28, y - size * 0.28);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x + size * 0.28, y + size * 0.28);
  ctx.lineTo(x, y + size);
  ctx.lineTo(x - size * 0.28, y + size * 0.28);
  ctx.lineTo(x - size, y);
  ctx.lineTo(x - size * 0.28, y - size * 0.28);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// --- Knight (24×24, four walk frames) --------------------------------------

function drawKnightFrame(frame) {
  const C = {
    outline: 1, steelD: 2, steel: 3, steelL: 4, steelH: 5,
    blueD: 6, blue: 7, blueL: 8, goldD: 9, gold: 10, goldL: 11,
    leather: 12, boot: 13, white: 15, visor: 16
  };
  const b = new PixelBuffer(24, 24);
  const capeShift = [0, 1, 0, -1][frame];
  const plumeShift = [0, 1, 0, -1][frame];

  // Flowing blue cape behind the left side.
  b.rect(6 + capeShift, 11, 4, 8, C.blueD);
  b.rect(6 + capeShift, 11, 2, 7, C.blue);
  b.rect(7 + capeShift, 12, 2, 6, C.blue);
  b.px(5 + capeShift, 12, C.blueD);
  b.px(5 + capeShift, 13, C.blueD);
  b.px(6 + capeShift, 19, C.blueD);
  b.px(7 + capeShift, 19, C.blue);
  b.px(8 + capeShift, 20, C.blueD);
  b.px(7 + capeShift, 11, C.blueL);
  b.px(9 + capeShift, 14, C.blueL);

  // Legs and boots — the four frames shift feet through a full walk cycle.
  const legs = [
    { l: { x: 7, lift: 0 }, r: { x: 13, lift: 0 } },
    { l: { x: 8, lift: 1 }, r: { x: 12, lift: 0 } },
    { l: { x: 8, lift: 0 }, r: { x: 14, lift: 0 } },
    { l: { x: 8, lift: 0 }, r: { x: 12, lift: 1 } }
  ][frame];

  for (const [side, leg] of [['left', legs.l], ['right', legs.r]]) {
    const x = leg.x;
    b.rect(x, 17, 3, 2, C.steelD);
    b.rect(x, 19, 3, 2, C.steel);
    b.px(x + 1, 18, C.steelL);
    const bootX = side === 'left' ? x - 1 : x;
    const bootY = 21 - leg.lift;
    b.rect(bootX, bootY, 4, 2, C.boot);
    b.px(side === 'left' ? bootX : bootX + 3, bootY, C.leather);
    b.px(side === 'left' ? bootX + 3 : bootX, bootY + 1, C.steelD);
  }

  // Torso and gold emblem.
  b.rect(8, 12, 8, 6, C.steelD);
  b.rect(8, 12, 7, 5, C.steel);
  b.rect(9, 12, 2, 4, C.steelL);
  b.px(9, 12, C.steelH);
  b.px(10, 12, C.steelL);
  b.rect(13, 13, 2, 4, C.steelD);
  b.px(12, 13, C.gold);
  b.px(11, 14, C.gold);
  b.px(12, 14, C.goldL);
  b.px(13, 14, C.gold);
  b.px(12, 15, C.gold);
  b.rect(8, 17, 8, 2, C.leather);
  b.rect(11, 17, 2, 2, C.gold);
  b.px(11, 17, C.goldL);
  b.px(9, 18, C.goldD);
  b.px(14, 18, C.goldD);

  // Left arm and gauntlet.
  b.rect(5, 14, 3, 3, C.steelD);
  b.rect(6, 14, 2, 2, C.steel);
  b.rect(5, 17, 3, 2, C.leather);
  b.px(5, 17, C.goldD);
  b.px(7, 18, C.boot);

  // Sword — drawn before the right arm so the hand closes over its grip.
  b.rect(19, 5, 2, 8, C.steelL);
  b.px(19, 5, C.steelH);
  b.px(20, 4, C.steelH);
  b.px(20, 9, C.steel);
  b.px(20, 10, C.steel);
  b.rect(17, 13, 6, 2, C.gold);
  b.rect(17, 13, 6, 1, C.goldL);
  b.px(17, 14, C.goldD);
  b.px(22, 14, C.goldD);
  b.rect(19, 15, 2, 2, C.leather);
  b.px(19, 15, C.goldD);
  b.rect(19, 17, 2, 1, C.gold);
  b.px(20, 17, C.goldD);

  // Right arm holding the sword.
  b.rect(16, 13, 3, 3, C.steelD);
  b.rect(16, 13, 2, 2, C.steel);
  b.px(16, 13, C.steelL);
  b.rect(18, 15, 2, 2, C.leather);
  b.px(18, 15, C.steelL);

  // Pauldrons.
  b.rect(5, 11, 4, 3, C.steelD);
  b.rect(5, 11, 3, 2, C.steelL);
  b.px(6, 11, C.steelH);
  b.px(5, 13, C.gold);
  b.rect(15, 11, 4, 3, C.steelD);
  b.rect(16, 11, 3, 2, C.steel);
  b.px(17, 11, C.steelL);
  b.px(18, 13, C.gold);

  // Helmet dome, cheek guards, visor and gold brow band.
  b.ellipse(12, 8, 5, 4.4, C.steel);
  b.rect(8, 8, 9, 3, C.steel);
  b.rect(7, 8, 2, 3, C.steelD);
  b.rect(15, 8, 2, 3, C.steelD);
  b.ellipse(10.5, 6.3, 2.2, 1.9, C.steelL);
  b.px(10, 5, C.steelH);
  b.px(11, 5, C.steelH);
  b.px(9, 6, C.steelH);
  b.rect(9, 8, 7, 2, C.visor);
  b.px(10, 8, C.white);
  b.px(14, 8, C.white);
  b.rect(12, 7, 1, 4, C.steelL);
  b.px(12, 7, C.steelH);
  b.rect(9, 6, 6, 1, C.gold);
  b.px(12, 6, C.goldL);
  b.px(8, 10, C.steelD);
  b.px(16, 10, C.steelD);

  // Blue horsehair plume curling behind the helmet.
  b.rect(11, 2, 3, 2, C.blue);
  b.px(12, 2, C.blueL);
  b.px(10, 3, C.blueL);
  b.px(9, 3, C.blue);
  b.rect(9, 4, 2, 2, C.blue);
  b.px(8 + plumeShift, 4, C.blueL);
  b.px(8 + plumeShift, 5, C.blue);
  b.px(7 + plumeShift, 5, C.blueD);
  b.px(7 + plumeShift, 6, C.blueD);
  b.px(8 + plumeShift, 6, C.blueD);

  b.outline(C.outline);
  return b;
}

// --- Knight, seen from behind (walking away from the camera) ----------------

function drawKnightBackFrame(frame) {
  const C = {
    outline: 1, steelD: 2, steel: 3, steelL: 4, steelH: 5,
    blueD: 6, blue: 7, blueL: 8, goldD: 9, gold: 10, goldL: 11,
    leather: 12, boot: 13, white: 15, visor: 16
  };
  const b = new PixelBuffer(24, 24);
  const capeShift = [0, 1, 0, -1][frame];
  const plumeShift = [0, 1, 0, -1][frame];

  // Legs and boots follow the same walk cycle as the front view.
  const legs = [
    { l: { x: 7, lift: 0 }, r: { x: 13, lift: 0 } },
    { l: { x: 8, lift: 1 }, r: { x: 12, lift: 0 } },
    { l: { x: 8, lift: 0 }, r: { x: 14, lift: 0 } },
    { l: { x: 8, lift: 0 }, r: { x: 12, lift: 1 } }
  ][frame];

  for (const [side, leg] of [['left', legs.l], ['right', legs.r]]) {
    const x = leg.x;
    b.rect(x, 17, 3, 2, C.steelD);
    b.rect(x, 19, 3, 2, C.steel);
    b.px(x + 1, 18, C.steelL);
    const bootX = side === 'left' ? x - 1 : x;
    const bootY = 21 - leg.lift;
    b.rect(bootX, bootY, 4, 2, C.boot);
    b.px(side === 'left' ? bootX : bootX + 3, bootY, C.leather);
    b.px(side === 'left' ? bootX + 3 : bootX, bootY + 1, C.steelD);
  }

  // Left arm and gauntlet.
  b.rect(5, 14, 3, 3, C.steelD);
  b.rect(6, 14, 2, 2, C.steel);
  b.rect(5, 17, 3, 2, C.leather);
  b.px(5, 17, C.goldD);
  b.px(7, 18, C.boot);

  // Sword at the right side, seen from behind.
  b.rect(19, 5, 2, 8, C.steelL);
  b.px(19, 5, C.steelH);
  b.px(20, 4, C.steelH);
  b.px(20, 9, C.steel);
  b.px(20, 10, C.steel);
  b.rect(17, 13, 6, 2, C.gold);
  b.rect(17, 13, 6, 1, C.goldL);
  b.px(17, 14, C.goldD);
  b.px(22, 14, C.goldD);
  b.rect(19, 15, 2, 2, C.leather);
  b.px(19, 15, C.goldD);
  b.rect(19, 17, 2, 1, C.gold);
  b.px(20, 17, C.goldD);

  // Right arm holding the sword.
  b.rect(16, 13, 3, 3, C.steelD);
  b.rect(16, 13, 2, 2, C.steel);
  b.px(16, 13, C.steelL);
  b.rect(18, 15, 2, 2, C.leather);
  b.px(18, 15, C.steelL);

  // Pauldrons frame the cape.
  b.rect(5, 11, 4, 3, C.steelD);
  b.rect(5, 11, 3, 2, C.steelL);
  b.px(6, 11, C.steelH);
  b.px(5, 13, C.gold);
  b.rect(15, 11, 4, 3, C.steelD);
  b.rect(16, 11, 3, 2, C.steel);
  b.px(17, 11, C.steelL);
  b.px(18, 13, C.gold);

  // Flowing blue cape covers the whole back, its hem shifting mid-stride.
  b.rect(8, 11, 8, 9, C.blueD);
  b.rect(9, 12, 6, 8, C.blue);
  b.rect(10, 12, 2, 6, C.blueL);
  b.px(14, 15, C.blueL);
  b.px(9 + capeShift, 20, C.blueD);
  b.px(11 + capeShift, 20, C.blue);
  b.px(14 + capeShift, 20, C.blueD);
  b.px(8 + capeShift, 13, C.blueD);
  // Gold collar clasp across the shoulders.
  b.rect(9, 11, 6, 1, C.gold);
  b.px(12, 11, C.goldL);
  b.px(11, 11, C.goldD);
  b.px(13, 11, C.goldD);

  // Back of the helmet: dome, ridge and neck guard.
  b.ellipse(12, 8, 5, 4.4, C.steel);
  b.rect(8, 8, 9, 3, C.steel);
  b.rect(7, 8, 2, 3, C.steelD);
  b.rect(15, 8, 2, 3, C.steelD);
  b.ellipse(10.5, 6.2, 2.1, 1.8, C.steelL);
  b.px(10, 5, C.steelH);
  b.px(11, 5, C.steelH);
  b.px(9, 6, C.steelH);
  b.rect(12, 5, 1, 6, C.steelL);
  b.px(12, 5, C.steelH);
  b.rect(9, 10, 6, 2, C.steelD);
  b.px(12, 10, C.steel);
  b.rect(9, 6, 6, 1, C.gold);
  b.px(12, 6, C.goldL);
  b.px(8, 10, C.steelD);
  b.px(16, 10, C.steelD);

  // Blue horsehair plume trailing down the back.
  b.rect(11, 2, 3, 2, C.blue);
  b.px(12, 2, C.blueL);
  b.px(10, 3, C.blueL);
  b.px(9, 3, C.blue);
  b.rect(9, 4, 2, 2, C.blue);
  b.px(8 + plumeShift, 4, C.blueL);
  b.px(8 + plumeShift, 5, C.blue);
  b.px(7 + plumeShift, 5, C.blueD);
  b.px(7 + plumeShift, 6, C.blueD);
  b.px(8 + plumeShift, 6, C.blueD);

  b.outline(C.outline);
  return b;
}

// --- Slime (24×24, four squash-and-stretch patrol frames) -------------------

function drawSlimeFrame(frame) {
  const C = { outline: 1, dark: 2, mid: 3, light: 4, hi: 5, white: 6, pupil: 7, mouth: 8 };
  const b = new PixelBuffer(24, 24);
  const specs = [
    { rx: 9, ry: 5.4, cy: 16.6 },
    { rx: 8, ry: 6.8, cy: 15.2 },
    { rx: 6.4, ry: 8.2, cy: 13.9 },
    { rx: 8.4, ry: 6.1, cy: 16.0 }
  ][frame];
  const cx = 12;

  b.ellipse(cx, specs.cy, specs.rx, specs.ry, C.mid);
  b.ellipse(cx + 0.8, specs.cy + specs.ry * 0.58, specs.rx * 0.72, specs.ry * 0.3, C.dark);
  b.ellipse(cx - specs.rx * 0.36, specs.cy - specs.ry * 0.42, specs.rx * 0.38, specs.ry * 0.27, C.light);
  b.px(cx - specs.rx * 0.46, specs.cy - specs.ry * 0.54, C.hi);

  // A little crown of goo that rises when the slime stretches upward.
  if (frame === 2) {
    b.px(12, specs.cy - specs.ry - 2, C.light);
    b.px(12, specs.cy - specs.ry - 1, C.light);
    b.px(12, specs.cy - specs.ry, C.mid);
    b.px(13, specs.cy - specs.ry - 1, C.hi);
  } else {
    b.px(12, specs.cy - specs.ry, C.mid);
  }

  const eyeY = Math.round(specs.cy - 1.6);
  const eyeDx = Math.max(3, Math.round(specs.rx * 0.44));
  const leftX = cx - eyeDx;
  const rightX = cx + eyeDx - 1;
  b.rect(leftX, eyeY, 2, 3, C.white);
  b.rect(rightX, eyeY, 2, 3, C.white);
  b.px(leftX + 1, eyeY + 1, C.pupil);
  b.px(leftX + 1, eyeY + 2, C.pupil);
  b.px(rightX, eyeY + 1, C.pupil);
  b.px(rightX, eyeY + 2, C.pupil);
  b.rect(cx - 1, eyeY + 4, 2, 1, C.pupil);
  b.px(cx - 2, eyeY + 4, C.mouth);

  // Side shine and tiny drips give the blob a wet, jelly-like read.
  b.px(cx - specs.rx * 0.62, specs.cy + specs.ry * 0.2, C.light);
  if (frame === 0) {
    b.px(3, 21, C.mid);
    b.px(20, 20, C.mid);
  }
  if (frame === 3) {
    b.px(4, 20, C.mid);
    b.px(20, 21, C.mid);
    b.px(20, 22, C.dark);
  }
  b.outline(C.outline);
  return b;
}

// --- Floor tiles (64×32) ----------------------------------------------------

function drawStoneFloor(ctx, variant) {
  const cx = 32;
  const cy = 16;
  diamondPath(ctx, cx, cy);
  const g = ctx.createLinearGradient(6, 2, 58, 30);
  g.addColorStop(0, '#7b84a6');
  g.addColorStop(0.45, '#586083');
  g.addColorStop(1, '#3b4160');
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  diamondPath(ctx, cx, cy);
  ctx.clip();

  // Worn top-left sheen.
  ctx.strokeStyle = 'rgba(215,228,255,0.30)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(3, 15);
  ctx.lineTo(31, 1.8);
  ctx.stroke();

  // A soft inset bevel.
  diamondPath(ctx, cx, cy, 25, 12.2);
  ctx.strokeStyle = 'rgba(24,27,46,0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const cracks = [
    [[[22, 11], [27, 14], [25, 17], [31, 20]], [[38, 20], [41, 17]]],
    [[[20, 16], [24, 18], [28, 15], [34, 18]], [[38, 11], [42, 14]]],
    [[[26, 9], [28, 13], [33, 12], [36, 16]], [[30, 22], [35, 20]]]
  ][variant % 3];
  for (const path of cracks) {
    ctx.strokeStyle = 'rgba(19,22,39,0.62)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    path.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
    ctx.strokeStyle = 'rgba(205,220,255,0.16)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    path.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x + 0.6, y + 1) : ctx.lineTo(x + 0.6, y + 1)));
    ctx.stroke();
  }

  const specks = [
    [24, 20], [35, 12], [40, 18], [20, 13], [29, 23], [44, 15], [17, 17]
  ];
  for (let i = 0; i < specks.length; i++) {
    const [x, y] = specks[(i + variant * 2) % specks.length];
    ctx.fillStyle = i % 2 ? 'rgba(218,230,255,0.20)' : 'rgba(18,21,36,0.32)';
    ctx.fillRect(x, y, i % 3 === 0 ? 2 : 1, 1);
  }
  ctx.restore();

  // Outer bevel edge.
  diamondPath(ctx, cx, cy);
  ctx.strokeStyle = 'rgba(21,24,40,0.95)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function drawCaveFloor(ctx, variant) {
  const cx = 32;
  const cy = 16;
  diamondPath(ctx, cx, cy);
  const g = ctx.createLinearGradient(5, 2, 58, 30);
  g.addColorStop(0, '#77615a');
  g.addColorStop(0.5, '#52413f');
  g.addColorStop(1, '#312730');
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  diamondPath(ctx, cx, cy);
  ctx.clip();

  // Earthy patches and damp moss.
  const patches = [
    [25, 14, 8, 3.2, 'rgba(42,31,36,0.55)'],
    [39, 18, 8, 3.4, 'rgba(86,68,62,0.55)'],
    [31, 22, 7, 2.4, 'rgba(38,29,34,0.45)'],
    [37, 11, 6, 2.2, 'rgba(98,78,68,0.45)']
  ];
  patches.forEach(([x, y, rx, ry, color], i) => {
    if (i % 3 === variant % 3) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fill();
  });

  const mosses = [
    [22, 17, 4.2, 1.8], [41, 13, 3.5, 1.6], [33, 24, 4.5, 1.7], [36, 17, 2.8, 1.2]
  ];
  for (let i = 0; i < 3; i++) {
    const [x, y, rx, ry] = mosses[(i + variant) % mosses.length];
    ctx.fillStyle = 'rgba(63,125,102,0.58)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(116,180,148,0.38)';
    ctx.fillRect(Math.round(x - 1), Math.round(y - 1), 2, 1);
  }

  // Little embedded stones.
  const stones = [
    [26, 12, 3.5], [38, 21, 3], [18, 16, 2.6], [43, 16, 2.5], [30, 17, 2.4]
  ];
  for (let i = 0; i < 3; i++) {
    const [x, y, s] = stones[(i * 2 + variant) % stones.length];
    ctx.fillStyle = 'rgba(24,18,24,0.65)';
    ctx.beginPath();
    ctx.ellipse(x, y + 1, s, s * 0.5, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(150,126,116,0.85)';
    ctx.beginPath();
    ctx.ellipse(x, y, s * 0.86, s * 0.4, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(224,200,184,0.5)';
    ctx.fillRect(Math.round(x - 1), Math.round(y - 1), 1, 1);
  }

  ctx.strokeStyle = 'rgba(234,214,196,0.16)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(3, 15);
  ctx.lineTo(31, 1.8);
  ctx.stroke();
  ctx.restore();

  diamondPath(ctx, cx, cy);
  ctx.strokeStyle = 'rgba(19,14,23,0.95)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

// --- Extra background floor tiles (64×32) -----------------------------------

/// Paints a clipped isometric floor diamond in a shared light-to-dark gradient
/// so every background floor catches the same light, then runs `draw` inside
/// the clipped diamond.
function paintFloorDiamond(ctx, stops, draw) {
  const cx = 32;
  const cy = 16;
  diamondPath(ctx, cx, cy);
  const g = ctx.createLinearGradient(6, 2, 58, 30);
  g.addColorStop(0, stops[0]);
  g.addColorStop(0.5, stops[1]);
  g.addColorStop(1, stops[2]);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  diamondPath(ctx, cx, cy);
  ctx.clip();
  draw();
  ctx.restore();
}

function strokeFloorEdge(ctx, color) {
  diamondPath(ctx, 32, 16);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function drawGrassFloor(ctx, variant) {
  paintFloorDiamond(ctx, ['#69a85a', '#3f7f49', '#224d30'], () => {
    // Sunlit patches and damp dark moss.
    const patches = [
      [25, 12, 9, 3.4, 'rgba(150,205,110,0.5)'],
      [40, 19, 9, 3.6, 'rgba(34,78,48,0.55)'],
      [31, 23, 8, 2.6, 'rgba(28,66,44,0.45)'],
      [37, 11, 6, 2.2, 'rgba(136,190,104,0.4)']
    ];
    patches.forEach(([x, y, rx, ry, color], i) => {
      if (i % 3 === variant % 3) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.fill();
    });
    // Tufts of grass blades.
    const tufts = [
      [22, 16], [30, 11], [38, 14], [43, 20], [28, 22], [36, 22], [19, 18], [46, 15]
    ];
    for (let i = 0; i < 5; i++) {
      const [x, y] = tufts[(i * 2 + variant) % tufts.length];
      ctx.strokeStyle = i % 2 ? 'rgba(168,224,120,0.85)' : 'rgba(42,96,56,0.85)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x - 1.6, y);
      ctx.lineTo(x - 2.4, y - 3);
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - 3.6);
      ctx.moveTo(x + 1.6, y);
      ctx.lineTo(x + 2.4, y - 3);
      ctx.stroke();
    }
    // A tiny wildflower head.
    const flowers = [[26, 19, '#ffe28a'], [41, 13, '#f2b6ff'], [34, 25, '#ffffff']];
    const [fx, fy, fc] = flowers[variant % flowers.length];
    ctx.fillStyle = fc;
    ctx.fillRect(fx - 1, fy, 1, 1);
    ctx.fillRect(fx + 1, fy, 1, 1);
    ctx.fillRect(fx, fy - 1, 1, 1);
    ctx.fillRect(fx, fy + 1, 1, 1);
    ctx.fillStyle = '#ffd257';
    ctx.fillRect(fx, fy, 1, 1);
  });
  strokeFloorEdge(ctx, '#102a1b');
}

function drawDirtFloor(ctx, variant) {
  paintFloorDiamond(ctx, ['#8d6a48', '#64452b', '#3a281a'], () => {
    // Packed earth patches and shallow ruts.
    const clods = [
      [24, 13, 7, 2.6], [41, 18, 8, 2.8], [31, 23, 6.4, 2.4], [38, 10, 5, 2], [20, 19, 4.6, 1.8]
    ];
    for (let i = 0; i < 4; i++) {
      const [x, y, rx, ry] = clods[(i + variant) % clods.length];
      ctx.fillStyle = i % 2 ? 'rgba(46,30,18,0.55)' : 'rgba(120,92,64,0.5)';
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.fill();
    }
    // Pebbles with a top highlight.
    const pebbles = [
      [27, 11, 3], [40, 21, 2.7], [34, 17, 2.6], [21, 17, 2.2], [45, 15, 2.4], [30, 24, 2.2]
    ];
    for (let i = 0; i < 3; i++) {
      const [x, y, s] = pebbles[(i * 2 + variant) % pebbles.length];
      ctx.fillStyle = 'rgba(26,16,10,0.55)';
      ctx.beginPath();
      ctx.ellipse(x, y + 1, s, s * 0.55, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(160,132,100,0.9)';
      ctx.beginPath();
      ctx.ellipse(x, y, s * 0.85, s * 0.45, 0, 0, TAU);
      ctx.fill();
    }
    // A dry crack across the packed earth.
    ctx.strokeStyle = 'rgba(34,21,12,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(18, 17);
    ctx.lineTo(25, 15);
    ctx.lineTo(30, 18);
    ctx.lineTo(37, 17);
    ctx.stroke();
    ctx.fillStyle = 'rgba(210,180,140,0.28)';
    for (const [x, y] of [[23, 20], [36, 13], [44, 17]]) ctx.fillRect(x, y, 2, 1);
  });
  strokeFloorEdge(ctx, '#1e130b');
}

function drawSandFloor(ctx, variant) {
  paintFloorDiamond(ctx, ['#ecd08e', '#c8a160', '#93703f'], () => {
    // Wind-blown ripple lines.
    const phases = variant * 0.9;
    for (let i = 0; i < 4; i++) {
      const yBase = 9 + i * 5.2;
      ctx.strokeStyle = i % 2 ? 'rgba(255,238,190,0.5)' : 'rgba(120,88,46,0.42)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let x = 6; x <= 58; x += 3) {
        const y = yBase + Math.sin(x * 0.17 + phases + i) * 1.5;
        if (x === 6) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // A little shell and scattered grit.
    const shells = [[25, 19], [40, 13], [33, 23]];
    const [sx, sy] = shells[variant % shells.length];
    ctx.strokeStyle = 'rgba(255,244,220,0.85)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sx, sy, 2.6, Math.PI * 0.15, Math.PI * 1.1);
    ctx.stroke();
    ctx.fillStyle = 'rgba(96,70,36,0.5)';
    for (const [x, y] of [[20, 16], [36, 17], [44, 20], [29, 12], [47, 13]]) {
      ctx.fillRect(x, y, 1, 1);
    }
  });
  strokeFloorEdge(ctx, '#4a3417');
}

function drawSnowFloor(ctx, variant) {
  paintFloorDiamond(ctx, ['#f7fbff', '#d6e3f7', '#a2b6dd'], () => {
    // Soft snow drifts catching blue shadow.
    const drifts = [
      [25, 13, 11, 3.6], [39, 20, 12, 3.8], [31, 23, 9, 2.8], [41, 11, 7, 2.4]
    ];
    for (let i = 0; i < 3; i++) {
      const [x, y, rx, ry] = drifts[(i + variant) % drifts.length];
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.85)' : 'rgba(146,170,220,0.5)';
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.fill();
    }
    // A single blue footprint and crisp white glints.
    const prints = [[22, 18], [34, 12], [42, 17]];
    const [sx, sy] = prints[variant % prints.length];
    ctx.fillStyle = 'rgba(120,146,206,0.55)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, 2.4, 1.2, 0.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    for (const [x, y] of [[27, 10], [38, 16], [31, 21], [45, 19]]) {
      ctx.fillRect(x, y, 2, 1);
      ctx.fillRect(x, y - 1, 1, 3);
    }
  });
  strokeFloorEdge(ctx, '#31456f');
}

function drawIceFloor(ctx, variant) {
  paintFloorDiamond(ctx, ['#c2f1ff', '#74bfe6', '#2f709f'], () => {
    // Frosted facets embedded in the ice.
    const shards = [
      [[12, 16], [24, 9], [33, 15], [24, 17]],
      [[31, 19], [43, 12], [53, 17], [42, 21]],
      [[22, 22], [32, 17], [40, 23], [31, 26]]
    ];
    ctx.fillStyle = 'rgba(226,248,255,0.42)';
    polyPath(ctx, shards[variant % shards.length]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,252,255,0.6)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    // Cracks running across the ice.
    const cracks = [
      [[16, 18], [26, 14], [31, 17], [42, 12]],
      [[20, 13], [28, 19], [37, 16], [46, 20]],
      [[24, 22], [33, 17], [39, 22], [47, 17]]
    ][variant % 3];
    ctx.strokeStyle = 'rgba(236,253,255,0.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    cracks.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
    ctx.strokeStyle = 'rgba(18,66,104,0.55)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    cracks.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x + 0.6, y + 1) : ctx.lineTo(x + 0.6, y + 1)));
    ctx.stroke();
    // Bright glints.
    star4(ctx, 26, 14, 2.6, '#ffffff', 0.9);
    star4(ctx, 41, 18, 2, '#e6fbff', 0.75);
  });
  strokeFloorEdge(ctx, '#0e2e4f');
}

function drawWoodFloor(ctx, variant) {
  paintFloorDiamond(ctx, ['#b47d46', '#7f532a', '#4d3018'], () => {
    // Plank seams running along the isometric grain.
    ctx.strokeStyle = 'rgba(40,22,9,0.72)';
    ctx.lineWidth = 1.3;
    for (const o of [-12, -4, 4, 12]) {
      ctx.beginPath();
      ctx.moveTo(2, 16 + o - 15);
      ctx.lineTo(62, 16 + o + 15);
      ctx.stroke();
    }
    // Staggered plank ends with tiny nails.
    const seams = [[22, 10], [39, 13], [28, 21], [44, 23]];
    for (let i = 0; i < 2; i++) {
      const [x, y] = seams[(i * 2 + variant) % seams.length];
      ctx.beginPath();
      ctx.moveTo(x, y - 4);
      ctx.lineTo(x + 2.5, y + 4);
      ctx.stroke();
      ctx.fillStyle = 'rgba(226,196,140,0.6)';
      ctx.fillRect(x + 1, y - 3, 1, 1);
      ctx.fillRect(x + 1, y + 2, 1, 1);
    }
    // Wood grain strokes.
    ctx.strokeStyle = 'rgba(58,34,14,0.4)';
    ctx.lineWidth = 0.9;
    for (let i = 0; i < 3; i++) {
      const y = 11 + ((i * 6 + variant * 2) % 12);
      ctx.beginPath();
      ctx.moveTo(18 + i * 6, y);
      ctx.quadraticCurveTo(28 + i * 5, y + 3, 42 + i * 4, y + 1);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,222,170,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(5, 15);
    ctx.lineTo(31, 2.5);
    ctx.stroke();
  });
  strokeFloorEdge(ctx, '#26150a');
}

function drawBrickFloor(ctx, variant) {
  paintFloorDiamond(ctx, ['#b4674d', '#854034', '#52241f'], () => {
    // Brick courses laid along both isometric axes.
    ctx.strokeStyle = 'rgba(40,14,12,0.6)';
    ctx.lineWidth = 1.2;
    for (let o = -12; o <= 12; o += 8) {
      ctx.beginPath();
      ctx.moveTo(2, 17 + o - 15);
      ctx.lineTo(62, 17 + o + 15);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(2, 30 - o);
      ctx.lineTo(62, -o);
      ctx.stroke();
    }
    // Staggered mortar joints and lit top edges.
    const joints = [[22, 12], [30, 16], [38, 11], [42, 20], [27, 21], [35, 24], [46, 15]];
    ctx.fillStyle = 'rgba(40,14,12,0.65)';
    for (let i = 0; i < 4; i++) {
      const [x, y] = joints[(i * 2 + variant) % joints.length];
      ctx.fillRect(x, y, 1, 3);
    }
    ctx.fillStyle = 'rgba(255,206,170,0.22)';
    for (let i = 0; i < 3; i++) {
      const [x, y] = joints[(i * 3 + variant) % joints.length];
      ctx.fillRect(x - 2, y - 1, 4, 1);
    }
    ctx.strokeStyle = 'rgba(255,214,180,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(4, 15);
    ctx.lineTo(31, 2.2);
    ctx.stroke();
  });
  strokeFloorEdge(ctx, '#2a100d');
}

function drawMarbleFloor(ctx, variant) {
  paintFloorDiamond(ctx, ['#f1ebda', '#cfc4ad', '#968b75'], () => {
    // Checkerboard marble flags: the top and bottom quarters shade darker.
    polyPath(ctx, [[32, 1], [48, 8.5], [32, 16], [16, 8.5]]);
    ctx.fillStyle = 'rgba(92,82,68,0.34)';
    ctx.fill();
    polyPath(ctx, [[32, 31], [48, 23.5], [32, 16], [16, 23.5]]);
    ctx.fillStyle = 'rgba(92,82,68,0.34)';
    ctx.fill();
    // Gold inlay around the diamond.
    ctx.strokeStyle = 'rgba(201,163,84,0.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(3, 16);
    ctx.lineTo(32, 1.5);
    ctx.lineTo(61, 16);
    ctx.lineTo(32, 30.5);
    ctx.closePath();
    ctx.stroke();
    // Delicate veins.
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(22, 10);
    ctx.quadraticCurveTo(30, 8, 36, 12);
    ctx.moveTo(28, 22);
    ctx.quadraticCurveTo(36, 19, 43, 22);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(86,76,62,0.32)';
    ctx.beginPath();
    ctx.moveTo(20, 20);
    ctx.quadraticCurveTo(26, 17, 33, 19);
    ctx.stroke();
    // Gold studs.
    ctx.fillStyle = 'rgba(232,196,112,0.9)';
    for (const [x, y] of [[32, 8.5], [32, 23.5]]) {
      ctx.beginPath();
      ctx.arc(x, y, 1.2, 0, TAU);
      ctx.fill();
    }
    if (variant === 1) star4(ctx, 22, 16, 3, 'rgba(255,255,255,0.7)', 1);
    else if (variant === 2) star4(ctx, 42, 16, 3, 'rgba(255,255,255,0.7)', 1);
  });
  strokeFloorEdge(ctx, '#3c362b');
}

function drawCarpetFloor(ctx, variant) {
  paintFloorDiamond(ctx, ['#b93149', '#83203a', '#4d1024'], () => {
    // Woven crosshatch texture.
    ctx.strokeStyle = 'rgba(40,8,18,0.22)';
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 12; i++) {
      const d = 8 + i * 4;
      ctx.beginPath();
      ctx.moveTo(d, 0);
      ctx.lineTo(d + 20, 32);
      ctx.stroke();
    }
    // Gold border bands.
    diamondPath(ctx, 32, 16, 26, 13);
    ctx.strokeStyle = '#e8b84f';
    ctx.lineWidth = 2;
    ctx.stroke();
    diamondPath(ctx, 32, 16, 22.5, 11.2);
    ctx.strokeStyle = 'rgba(255,226,150,0.55)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    // Central medallion.
    diamondPath(ctx, 32, 16, 12, 6);
    ctx.fillStyle = 'rgba(232,184,79,0.9)';
    ctx.fill();
    diamondPath(ctx, 32, 16, 7, 3.5);
    ctx.fillStyle = '#6f1630';
    ctx.fill();
    star4(ctx, 32, 16, 3.6, '#ffe7a6', 1);
    // Corner knots, varied by variant.
    ctx.fillStyle = '#f2c66a';
    const knots = [[16, 16], [48, 16], [32, 6], [32, 26]];
    for (let i = 0; i < 2; i++) {
      const [x, y] = knots[(i * 2 + (variant % 2)) % knots.length];
      ctx.beginPath();
      ctx.arc(x, y, 1.4, 0, TAU);
      ctx.fill();
    }
  });
  strokeFloorEdge(ctx, '#2a0713');
}

function drawCrystalFloor(ctx, variant) {
  paintFloorDiamond(ctx, ['#5c4fb8', '#352a80', '#1a1346'], () => {
    // Inner glowing crystal plate.
    diamondPath(ctx, 32, 16, 23, 11.5);
    const inner = ctx.createRadialGradient(32, 16, 2, 32, 16, 24);
    inner.addColorStop(0, 'rgba(180,236,255,0.85)');
    inner.addColorStop(0.45, 'rgba(124,110,255,0.55)');
    inner.addColorStop(1, 'rgba(44,30,110,0.2)');
    ctx.fillStyle = inner;
    ctx.fill();
    ctx.strokeStyle = 'rgba(186,230,255,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Faceted shards fanning out from the centre.
    const facets = [
      [[32, 16], [18, 12], [25, 7]],
      [[32, 16], [46, 12], [39, 7]],
      [[32, 16], [18, 20], [25, 25]],
      [[32, 16], [46, 20], [39, 25]]
    ];
    const tints = [
      'rgba(140,246,255,0.5)',
      'rgba(200,160,255,0.5)',
      'rgba(120,200,255,0.42)',
      'rgba(255,150,230,0.36)'
    ];
    facets.forEach((pts, i) => {
      if ((i + variant) % 4 === 0) return;
      ctx.fillStyle = tints[(i + variant) % tints.length];
      polyPath(ctx, pts);
      ctx.fill();
    });
    // Rune glints.
    star4(ctx, 32, 16, 5, '#e8fbff', 0.95);
    star4(ctx, 22, 11 + variant * 2, 2.4, '#bfe8ff', 0.8);
    star4(ctx, 43, 21 - variant * 2, 2.2, '#e4c4ff', 0.75);
  });
  strokeFloorEdge(ctx, '#0c0924');
}

function drawFungusFloor(ctx, variant) {
  paintFloorDiamond(ctx, ['#46624e', '#2c423a', '#172a29'], () => {
    // Damp mycelium mats.
    const mats = [[24, 14, 9, 3], [40, 19, 10, 3.2], [31, 24, 8, 2.4]];
    mats.forEach(([x, y, rx, ry], i) => {
      if (i === variant % 3) return;
      ctx.fillStyle = 'rgba(20,38,34,0.55)';
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.fill();
    });
    // Threadlike mycelium veins.
    ctx.strokeStyle = 'rgba(126,200,170,0.35)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(16, 18);
    ctx.quadraticCurveTo(26, 12, 36, 17);
    ctx.quadraticCurveTo(44, 20, 50, 15);
    ctx.stroke();
    // Glowing mushroom caps.
    const caps = [
      [25, 15, 4.4, 2.4, '#63e6c0'],
      [39, 18, 5, 2.7, '#8ff2d2'],
      [32, 22, 3.6, 2, '#57d8c8']
    ];
    for (let i = 0; i < 2; i++) {
      const [x, y, rx, ry, c] = caps[(i + variant) % caps.length];
      ctx.fillStyle = 'rgba(210,255,240,0.33)';
      ctx.beginPath();
      ctx.ellipse(x, y, rx + 3, ry + 2, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(198,232,214,0.9)';
      ctx.fillRect(x - 1, y + 1, 2, 4);
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(240,255,250,0.85)';
      ctx.fillRect(x - rx * 0.4, y - ry * 0.5, 1.6, 1);
      ctx.fillRect(x + rx * 0.2, y + ry * 0.1, 1.2, 1);
    }
    // Drifting spores.
    ctx.fillStyle = 'rgba(160,255,216,0.7)';
    for (const [x, y] of [[20, 21], [44, 12], [34, 10]]) ctx.fillRect(x, y, 1, 1);
  });
  strokeFloorEdge(ctx, '#091a18');
}

function drawBoneFloor(ctx, variant) {
  paintFloorDiamond(ctx, ['#9a917d', '#6f6755', '#413c33'], () => {
    // Loose earth patches.
    const dirt = [[25, 13, 8, 2.8], [41, 20, 8, 3], [31, 24, 7, 2.4]];
    ctx.fillStyle = 'rgba(36,31,25,0.45)';
    for (let i = 0; i < 2; i++) {
      const [x, y, rx, ry] = dirt[(i + variant) % dirt.length];
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.fill();
    }
    // Scattered bones: a short shaft with knobbly ends.
    const bone = (x, y, angle, len) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = 'rgba(24,20,16,0.5)';
      ctx.fillRect(-len / 2, 0.8, len, 2.2);
      ctx.fillStyle = '#efe9d8';
      ctx.fillRect(-len / 2, -1, len, 2);
      ctx.beginPath();
      ctx.arc(-len / 2, -1, 1.3, 0, TAU);
      ctx.arc(-len / 2, 1, 1.3, 0, TAU);
      ctx.arc(len / 2, -1, 1.3, 0, TAU);
      ctx.arc(len / 2, 1, 1.3, 0, TAU);
      ctx.fill();
      ctx.restore();
    };
    const spots = [
      [26, 14, 0.4], [40, 18, -0.5], [31, 22, 0.15], [23, 21, -0.2], [43, 12, 0.8]
    ];
    for (let i = 0; i < 2; i++) {
      const [x, y, a] = spots[(i * 2 + variant) % spots.length];
      bone(x, y, a, i === 0 ? 6 : 4.4);
    }
    // A half-buried skull.
    const [hx, hy] = [[36, 11], [24, 19], [42, 22]][variant % 3];
    ctx.fillStyle = '#efe9d8';
    ctx.beginPath();
    ctx.arc(hx, hy, 3.2, 0, TAU);
    ctx.fill();
    ctx.fillRect(hx - 2, hy + 1.6, 4, 1.8);
    ctx.fillStyle = '#201c16';
    ctx.fillRect(hx - 2, hy - 0.6, 1.4, 1.4);
    ctx.fillRect(hx + 0.6, hy - 0.6, 1.4, 1.4);
    // Cracks.
    ctx.strokeStyle = 'rgba(28,24,18,0.55)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(17, 17);
    ctx.lineTo(23, 19);
    ctx.lineTo(28, 16);
    ctx.stroke();
  });
  strokeFloorEdge(ctx, '#211c15');
}

const EXTRA_FLOORS = {
  grass: drawGrassFloor,
  dirt: drawDirtFloor,
  sand: drawSandFloor,
  snow: drawSnowFloor,
  ice: drawIceFloor,
  wood: drawWoodFloor,
  brick: drawBrickFloor,
  marble: drawMarbleFloor,
  carpet: drawCarpetFloor,
  crystal: drawCrystalFloor,
  fungus: drawFungusFloor,
  bone: drawBoneFloor
};

// --- Ready-made blocks ------------------------------------------------------

function drawWall(ctx) {
  const cx = 32, topCy = 18, baseCy = 58, hw = 31.5, hh = 15.5;
  const top = [[cx, topCy - hh], [cx + hw, topCy], [cx, topCy + hh], [cx - hw, topCy]];
  const left = [[cx - hw, baseCy], [cx, baseCy + hh], [cx, topCy + hh], [cx - hw, topCy]];
  const right = [[cx, baseCy + hh], [cx + hw, baseCy], [cx + hw, topCy], [cx, topCy + hh]];

  // Left face.
  let g = ctx.createLinearGradient(0, 28, 10, 74);
  g.addColorStop(0, '#3e4668');
  g.addColorStop(1, '#20253f');
  fillPoly(ctx, left, g);

  // Right face.
  g = ctx.createLinearGradient(32, 34, 62, 74);
  g.addColorStop(0, '#566188');
  g.addColorStop(1, '#323a59');
  fillPoly(ctx, right, g);

  // Brick courses on the left face.
  ctx.save();
  polyPath(ctx, left);
  ctx.clip();
  ctx.strokeStyle = 'rgba(10,12,24,0.55)';
  ctx.lineWidth = 1.5;
  for (const t of [0.34, 0.68]) {
    ctx.beginPath();
    ctx.moveTo(cx - hw, topCy + (baseCy - topCy) * t);
    ctx.lineTo(cx, topCy + hh + (baseCy - topCy) * t);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(13, 24.2); ctx.lineTo(13, 39.0);
  ctx.moveTo(23, 45.2); ctx.lineTo(23, 61.8);
  ctx.moveTo(11, 59.6); ctx.lineTo(11, 68.0);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160,178,226,0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(1, 18.5); ctx.lineTo(31, 33.2);
  ctx.stroke();
  ctx.restore();

  // Brick courses on the right face.
  ctx.save();
  polyPath(ctx, right);
  ctx.clip();
  ctx.strokeStyle = 'rgba(10,12,24,0.5)';
  ctx.lineWidth = 1.5;
  for (const t of [0.34, 0.68]) {
    ctx.beginPath();
    ctx.moveTo(cx, topCy + hh + (baseCy - topCy) * t);
    ctx.lineTo(cx + hw, topCy + (baseCy - topCy) * t);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(52, 24.2); ctx.lineTo(52, 39.0);
  ctx.moveTo(42, 45.2); ctx.lineTo(42, 61.8);
  ctx.moveTo(53, 59.6); ctx.lineTo(53, 68.0);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(190,206,250,0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(33, 33.2); ctx.lineTo(63, 18.5);
  ctx.stroke();
  ctx.restore();

  // Top face.
  g = ctx.createLinearGradient(8, 3, 56, 33);
  g.addColorStop(0, '#929cc2');
  g.addColorStop(1, '#5d6789');
  fillPoly(ctx, top, g);
  ctx.save();
  polyPath(ctx, top);
  ctx.clip();
  ctx.strokeStyle = 'rgba(24,27,48,0.35)';
  ctx.lineWidth = 1;
  diamondPath(ctx, cx, topCy, 24, 11.6);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(235,242,255,0.5)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(2.5, topCy);
  ctx.lineTo(31.5, topCy - hh + 0.7);
  ctx.stroke();
  ctx.fillStyle = 'rgba(20,23,42,0.35)';
  ctx.fillRect(24, 14, 2, 1);
  ctx.fillRect(39, 21, 1, 1);
  ctx.fillStyle = 'rgba(225,235,255,0.25)';
  ctx.fillRect(37, 11, 2, 1);
  ctx.restore();

  // Hanging moss on the left corner.
  ctx.fillStyle = 'rgba(61,115,89,0.9)';
  ctx.beginPath();
  ctx.ellipse(5, 27, 4.2, 2.2, -0.3, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(104,164,126,0.85)';
  ctx.fillRect(3, 26, 3, 1);
  ctx.fillRect(6, 29, 1, 3);
  ctx.fillStyle = 'rgba(43,86,67,0.85)';
  ctx.fillRect(4, 30, 1, 2);

  // Crisp outline around the block silhouette.
  ctx.strokeStyle = '#0b0c1a';
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - hw, topCy);
  ctx.lineTo(cx, topCy - hh);
  ctx.lineTo(cx + hw, topCy);
  ctx.lineTo(cx + hw, baseCy);
  ctx.lineTo(cx, baseCy + hh);
  ctx.lineTo(cx - hw, baseCy);
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(8,9,20,0.7)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(cx - hw, topCy);
  ctx.lineTo(cx, topCy + hh);
  ctx.lineTo(cx + hw, topCy);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, topCy + hh);
  ctx.lineTo(cx, baseCy + hh);
  ctx.stroke();
}

function drawCrate(ctx) {
  const cx = 32, topCy = 24, baseCy = 46, hw = 31.5, hh = 15.5;
  const top = [[cx, topCy - hh], [cx + hw, topCy], [cx, topCy + hh], [cx - hw, topCy]];
  const left = [[cx - hw, baseCy], [cx, baseCy + hh], [cx, topCy + hh], [cx - hw, topCy]];
  const right = [[cx, baseCy + hh], [cx + hw, baseCy], [cx + hw, topCy], [cx, topCy + hh]];

  let g = ctx.createLinearGradient(0, 30, 8, 62);
  g.addColorStop(0, '#6f452a');
  g.addColorStop(1, '#3c2418');
  fillPoly(ctx, left, g);
  g = ctx.createLinearGradient(32, 38, 62, 62);
  g.addColorStop(0, '#8d5a34');
  g.addColorStop(1, '#5b3822');
  fillPoly(ctx, right, g);

  // Diagonal braces on both faces.
  ctx.lineCap = 'round';
  for (const [face, a, b, c, d] of [
    [left, 3, 47, 30, 42.5],
    [left, 3, 27, 30, 58.5],
    [right, 34, 42.5, 61, 47],
    [right, 34, 58.5, 61, 27]
  ]) {
    ctx.save();
    polyPath(ctx, face);
    ctx.clip();
    ctx.strokeStyle = '#2b180f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(a, b);
    ctx.lineTo(c, d);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(225,172,109,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(a + 0.6, b - 0.8);
    ctx.lineTo(c + 0.6, d - 0.8);
    ctx.stroke();
    ctx.restore();
  }

  // Iron corner brackets and rivets.
  ctx.fillStyle = 'rgba(40,28,30,0.9)';
  ctx.fillRect(1, 46, 4, 11);
  ctx.fillRect(58, 46, 4, 11);
  ctx.fillRect(29, 58, 6, 4);
  ctx.fillStyle = '#d5a14a';
  for (const [x, y] of [[2, 48], [2, 55], [61, 48], [61, 55], [31, 60]]) {
    ctx.beginPath();
    ctx.arc(x, y, 1.1, 0, TAU);
    ctx.fill();
  }

  // Top face.
  g = ctx.createLinearGradient(8, 9, 56, 40);
  g.addColorStop(0, '#c28b53');
  g.addColorStop(1, '#82542e');
  fillPoly(ctx, top, g);
  ctx.save();
  polyPath(ctx, top);
  ctx.clip();
  ctx.strokeStyle = 'rgba(56,31,17,0.6)';
  ctx.lineWidth = 1.3;
  for (const off of [-9, 9]) {
    ctx.beginPath();
    ctx.moveTo(cx - 21, topCy + off);
    ctx.lineTo(cx + 21, topCy + off);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,225,170,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(4, topCy);
  ctx.lineTo(31, topCy - hh + 1.4);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = '#1b0f0a';
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - hw, topCy);
  ctx.lineTo(cx, topCy - hh);
  ctx.lineTo(cx + hw, topCy);
  ctx.lineTo(cx + hw, baseCy);
  ctx.lineTo(cx, baseCy + hh);
  ctx.lineTo(cx - hw, baseCy);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - hw, topCy);
  ctx.lineTo(cx, topCy + hh);
  ctx.lineTo(cx + hw, topCy);
  ctx.moveTo(cx, topCy + hh);
  ctx.lineTo(cx, baseCy + hh);
  ctx.stroke();
}

function drawBrazier(ctx) {
  const cx = 32;
  const anchor = 62;

  // Ground contact glow/shadow.
  const shadow = ctx.createRadialGradient(cx, anchor + 2, 2, cx, anchor + 2, 28);
  shadow.addColorStop(0, 'rgba(0,0,0,0.5)');
  shadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.translate(cx, anchor + 2);
  ctx.scale(1, 0.46);
  ctx.translate(-cx, -(anchor + 2));
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.arc(cx, anchor + 2, 28, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Squat stone plinth.
  const hw = 17, hh = 8.5, topCy = 52, baseCy = 62;
  const top = [[cx, topCy - hh], [cx + hw, topCy], [cx, topCy + hh], [cx - hw, topCy]];
  const left = [[cx - hw, baseCy], [cx, baseCy + hh], [cx, topCy + hh], [cx - hw, topCy]];
  const right = [[cx, baseCy + hh], [cx + hw, baseCy], [cx + hw, topCy], [cx, topCy + hh]];
  fillPoly(ctx, left, '#242944');
  fillPoly(ctx, right, '#38405f');
  fillPoly(ctx, top, '#656f92');
  ctx.strokeStyle = '#0e1020';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - hw, topCy);
  ctx.lineTo(cx, topCy - hh);
  ctx.lineTo(cx + hw, topCy);
  ctx.lineTo(cx + hw, baseCy);
  ctx.lineTo(cx, baseCy + hh);
  ctx.lineTo(cx - hw, baseCy);
  ctx.closePath();
  ctx.stroke();

  // Warm halo behind the flame.
  const halo = ctx.createRadialGradient(cx, 30, 2, cx, 30, 30);
  halo.addColorStop(0, 'rgba(255,170,70,0.36)');
  halo.addColorStop(1, 'rgba(255,150,50,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, 30, 30, 0, TAU);
  ctx.fill();

  // Brass bowl.
  const bowl = ctx.createLinearGradient(16, 40, 48, 58);
  bowl.addColorStop(0, '#f6bf58');
  bowl.addColorStop(0.45, '#b7782b');
  bowl.addColorStop(1, '#5f3a1d');
  ctx.fillStyle = bowl;
  ctx.beginPath();
  ctx.moveTo(17, 44);
  ctx.quadraticCurveTo(20, 57, 32, 58);
  ctx.quadraticCurveTo(44, 57, 47, 44);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2a170e';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#2b1920';
  ctx.beginPath();
  ctx.ellipse(32, 43.5, 15.5, 5.4, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#e3a43a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(32, 43.5, 15.5, 5.4, 0, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,225,160,0.55)';
  ctx.fillRect(21, 48, 3, 1.5);
  ctx.fillStyle = '#8b5a24';
  ctx.fillRect(29, 53, 6, 2);

  // Stylised layered flame.
  const flame = ctx.createLinearGradient(32, 6, 32, 44);
  flame.addColorStop(0, '#ff7a28');
  flame.addColorStop(0.6, '#ff9f2e');
  flame.addColorStop(1, '#ffd76a');
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.moveTo(32, 7);
  ctx.bezierCurveTo(40, 17, 44, 29, 39, 38);
  ctx.bezierCurveTo(37, 43, 35, 44, 32, 44);
  ctx.bezierCurveTo(28, 44, 24, 41, 23, 36);
  ctx.bezierCurveTo(21, 28, 26, 22, 29, 16);
  ctx.bezierCurveTo(30, 12, 31, 9, 32, 7);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffad36';
  ctx.beginPath();
  ctx.moveTo(43, 18);
  ctx.bezierCurveTo(48, 25, 47, 35, 43, 39);
  ctx.bezierCurveTo(41, 41, 39, 40, 39, 36);
  ctx.bezierCurveTo(39, 30, 41, 24, 43, 18);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ff8b2c';
  ctx.beginPath();
  ctx.moveTo(21, 22);
  ctx.bezierCurveTo(16, 28, 18, 37, 22, 40);
  ctx.bezierCurveTo(24, 41, 25, 39, 25, 35);
  ctx.bezierCurveTo(25, 30, 23, 26, 21, 22);
  ctx.closePath();
  ctx.fill();

  const core = ctx.createLinearGradient(32, 22, 32, 44);
  core.addColorStop(0, '#fff6a8');
  core.addColorStop(1, '#ffd257');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.moveTo(32, 21);
  ctx.bezierCurveTo(38, 29, 39, 37, 35, 41);
  ctx.bezierCurveTo(33, 43, 30, 43, 28, 41);
  ctx.bezierCurveTo(25, 36, 27, 28, 32, 21);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fffbe0';
  ctx.beginPath();
  ctx.ellipse(32, 39, 3, 4.2, 0, 0, TAU);
  ctx.fill();

  // Embers.
  ctx.fillStyle = 'rgba(255,196,96,0.9)';
  for (const [x, y, r] of [[25, 11, 1.2], [40, 9, 1.1], [36, 16, 0.9], [22, 18, 0.8]]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
}

function drawDoorway(ctx) {
  const cx = 32, baseCy = 68, hw = 31.5, hh = 15.5;

  // Stone threshold.
  diamondPath(ctx, cx, baseCy);
  const tg = ctx.createLinearGradient(6, 54, 58, 82);
  tg.addColorStop(0, '#687191');
  tg.addColorStop(1, '#363c58');
  ctx.fillStyle = tg;
  ctx.fill();
  ctx.strokeStyle = '#11121f';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  diamondPath(ctx, cx, baseCy, 24, 11.8);
  ctx.strokeStyle = 'rgba(244,185,66,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Dark open archway.
  const opening = ctx.createLinearGradient(0, 30, 0, 72);
  opening.addColorStop(0, '#0b0a17');
  opening.addColorStop(1, '#191630');
  ctx.fillStyle = opening;
  ctx.beginPath();
  ctx.moveTo(19, 68);
  ctx.lineTo(19, 37);
  ctx.arc(32, 37, 13, Math.PI, 0, false);
  ctx.lineTo(45, 68);
  ctx.closePath();
  ctx.fill();
  const innerGlow = ctx.createLinearGradient(32, 36, 32, 66);
  innerGlow.addColorStop(0, 'rgba(53,224,143,0)');
  innerGlow.addColorStop(1, 'rgba(53,224,143,0.22)');
  ctx.fillStyle = innerGlow;
  ctx.fill();

  // Pillars.
  for (const side of [-1, 1]) {
    const x = side === -1 ? 10.5 : 44.5;
    const w = 9;
    const pg = ctx.createLinearGradient(x, 0, x + w, 0);
    pg.addColorStop(0, side === -1 ? '#8791b5' : '#6f799d');
    pg.addColorStop(0.5, '#5e688b');
    pg.addColorStop(1, '#343b5c');
    ctx.fillStyle = pg;
    ctx.fillRect(x, 34, w, 35);
    ctx.strokeStyle = '#11121f';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x, 34, w, 35);
    ctx.strokeStyle = 'rgba(18,20,36,0.6)';
    ctx.lineWidth = 1;
    for (const y of [45, 56, 64]) {
      ctx.beginPath();
      ctx.moveTo(x + 1, y);
      ctx.lineTo(x + w - 1, y);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(215,228,255,0.25)';
    ctx.fillRect(x + 1, 35, 1.4, 32);
    // Pillar cap and base.
    ctx.fillStyle = '#d9a441';
    ctx.fillRect(x - 1.5, 33, w + 3, 3);
    ctx.fillStyle = '#8a5a24';
    ctx.fillRect(x - 1.5, 35.5, w + 3, 1.2);
    ctx.fillStyle = '#4a5375';
    ctx.fillRect(x - 1.5, 66, w + 3, 3.5);
    ctx.strokeStyle = '#11121f';
    ctx.strokeRect(x - 1.5, 66, w + 3, 3.5);
  }

  // Rounded arch.
  ctx.strokeStyle = '#11121f';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(32, 37, 20.5, Math.PI, 0, false);
  ctx.stroke();
  ctx.strokeStyle = '#6d779b';
  ctx.lineWidth = 8.5;
  ctx.beginPath();
  ctx.arc(32, 37, 20.5, Math.PI, 0, false);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(214,228,255,0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(32, 37, 24.1, Math.PI * 1.08, Math.PI * 1.42, false);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(23,26,46,0.7)';
  ctx.lineWidth = 1.2;
  for (const a of [Math.PI * 1.25, Math.PI * 1.5, Math.PI * 1.75]) {
    ctx.beginPath();
    ctx.moveTo(32 + Math.cos(a) * 16.2, 37 + Math.sin(a) * 16.2);
    ctx.lineTo(32 + Math.cos(a) * 24.6, 37 + Math.sin(a) * 24.6);
    ctx.stroke();
  }

  // Gold keystone with a green gem.
  polyPath(ctx, [[32, 7], [40, 15.5], [32, 24], [24, 15.5]]);
  ctx.fillStyle = '#d9a441';
  ctx.fill();
  ctx.strokeStyle = '#11121f';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  polyPath(ctx, [[32, 10.5], [36.5, 15.5], [32, 20.5], [27.5, 15.5]]);
  ctx.fillStyle = '#35e08f';
  ctx.fill();
  ctx.fillStyle = 'rgba(210,255,232,0.8)';
  ctx.fillRect(30.5, 12.5, 1.5, 3);
}

function drawSpikes(ctx) {
  const cx = 32, cy = 29;
  diamondPath(ctx, cx, cy);
  const g = ctx.createLinearGradient(6, 15, 58, 44);
  g.addColorStop(0, '#4b506c');
  g.addColorStop(1, '#282b41');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  diamondPath(ctx, cx, cy);
  ctx.clip();
  ctx.strokeStyle = 'rgba(228,87,87,0.35)';
  ctx.lineWidth = 1.2;
  diamondPath(ctx, cx, cy, 25, 12);
  ctx.stroke();
  for (const [x, y] of [[19, 25], [44, 25], [22, 34], [42, 34]]) {
    ctx.fillStyle = 'rgba(15,17,30,0.55)';
    ctx.fillRect(x, y, 3, 2);
  }
  ctx.restore();
  ctx.strokeStyle = '#11121f';
  ctx.lineWidth = 1.4;
  diamondPath(ctx, cx, cy);
  ctx.stroke();

  const spikes = [
    { x: 25, y: 27, h: 12 },
    { x: 39, y: 27, h: 12 },
    { x: 32, y: 33, h: 15 },
    { x: 24, y: 36, h: 11 },
    { x: 40, y: 36, h: 11 }
  ];
  for (const s of spikes) {
    // Ground shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(s.x, s.y + 1, 5.4, 2.3, 0, 0, TAU);
    ctx.fill();
    // Left lit face.
    fillPoly(ctx, [[s.x, s.y - s.h], [s.x - 4.2, s.y], [s.x, s.y + 2]], '#e1e9fb');
    // Right shaded face.
    fillPoly(ctx, [[s.x, s.y - s.h], [s.x, s.y + 2], [s.x + 4.2, s.y]], '#7c88ad');
    ctx.strokeStyle = '#131624';
    ctx.lineWidth = 1;
    ctx.lineJoin = 'round';
    polyPath(ctx, [[s.x, s.y - s.h], [s.x + 4.2, s.y], [s.x, s.y + 2], [s.x - 4.2, s.y]]);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(s.x - 0.5, s.y - s.h + 3);
    ctx.lineTo(s.x - 2.2, s.y - 2);
    ctx.stroke();
    ctx.fillStyle = '#ffe08a';
    ctx.fillRect(s.x - 0.6, s.y - s.h, 1.3, 1.3);
  }
}

// --- Animated water and lava tiles (64×32, four frames) ---------------------

function drawWaterFrame(ctx, frame) {
  const cx = 32, cy = 16;
  diamondPath(ctx, cx, cy);
  const g = ctx.createLinearGradient(6, 2, 58, 30);
  g.addColorStop(0, '#3f95d8');
  g.addColorStop(0.5, '#1c5c9c');
  g.addColorStop(1, '#0c3266');
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  diamondPath(ctx, cx, cy);
  ctx.clip();

  // Deep water shadow toward the middle of the pool.
  const deep = ctx.createRadialGradient(cx, cy, 3, cx, cy, 26);
  deep.addColorStop(0, 'rgba(6,26,58,0.5)');
  deep.addColorStop(1, 'rgba(6,26,58,0)');
  ctx.fillStyle = deep;
  ctx.fillRect(0, 0, 64, 32);

  // Rolling ripple bands shifted by the frame.
  const phase = (frame / 4) * TAU;
  for (let i = 0; i < 3; i++) {
    const yBase = 11 + i * 6.4;
    ctx.strokeStyle = i === 1 ? 'rgba(170,230,255,0.62)' : 'rgba(126,200,240,0.4)';
    ctx.lineWidth = i === 1 ? 1.4 : 1.1;
    ctx.beginPath();
    for (let x = 4; x <= 60; x += 2) {
      const y = yBase + Math.sin(x * 0.2 + phase + i * 1.6) * 1.7;
      if (x === 4) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Shimmering glints that rotate through the pool each frame.
  const glints = [[22, 12], [40, 16], [30, 21], [47, 11], [17, 19], [36, 23]];
  for (let i = 0; i < 3; i++) {
    const [x, y] = glints[(i + frame) % glints.length];
    const a = 0.45 + 0.35 * Math.sin(phase + i * 2.1);
    ctx.fillStyle = `rgba(224,248,255,${a.toFixed(3)})`;
    ctx.fillRect(x, y, 3, 1);
  }
  ctx.restore();

  // Inner rim light and crisp border.
  diamondPath(ctx, cx, cy, 27.5, 13.6);
  ctx.strokeStyle = 'rgba(140,214,250,0.4)';
  ctx.lineWidth = 1;
  ctx.stroke();
  diamondPath(ctx, cx, cy);
  ctx.strokeStyle = '#081a34';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function drawLavaFrame(ctx, frame) {
  const cx = 32, cy = 16;
  diamondPath(ctx, cx, cy);
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 27);
  g.addColorStop(0, '#ffcf5e');
  g.addColorStop(0.45, '#ff8a2a');
  g.addColorStop(0.85, '#c93c16');
  g.addColorStop(1, '#7c1f10');
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  diamondPath(ctx, cx, cy);
  ctx.clip();

  const phase = (frame / 4) * TAU;

  // Dark cooling crust plates that drift slightly between frames.
  const crusts = [
    [18, 13, 7, 2.6],
    [43, 18, 8, 2.8],
    [31, 23, 6, 2.2],
    [46, 11, 5, 2],
    [22, 21, 5, 2]
  ];
  for (let i = 0; i < crusts.length; i++) {
    const [x, y, rx, ry] = crusts[i];
    const wob = Math.sin(phase + i * 1.3) * 0.8;
    ctx.fillStyle = 'rgba(74,20,12,0.78)';
    ctx.beginPath();
    ctx.ellipse(x + wob, y, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(122,38,18,0.85)';
    ctx.beginPath();
    ctx.ellipse(x + wob - 1, y - 0.6, rx * 0.6, ry * 0.5, 0, 0, TAU);
    ctx.fill();
  }

  // Molten veins pulsing with the frame.
  ctx.strokeStyle = `rgba(255,236,150,${(0.55 + 0.35 * Math.sin(phase)).toFixed(3)})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(10, 18);
  ctx.quadraticCurveTo(20, 13 + Math.sin(phase) * 1.5, 30, 17);
  ctx.quadraticCurveTo(40, 21 - Math.sin(phase) * 1.5, 55, 14);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,178,70,0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(14, 11);
  ctx.quadraticCurveTo(28, 22, 44, 20);
  ctx.stroke();

  // Bubbles swell and pop across the four frames.
  const bubbles = [
    { x: 24, y: 17, phase: 0 },
    { x: 42, y: 15, phase: 2 },
    { x: 34, y: 10, phase: 3 }
  ];
  for (const b of bubbles) {
    const k = ((frame + b.phase) % 4) / 4;
    if (k <= 0.01) continue;
    const r = 1 + k * 2.6;
    ctx.fillStyle = `rgba(255,226,120,${(0.85 * (1 - k * 0.5)).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = `rgba(255,252,214,${(0.9 * (1 - k)).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(b.x - r * 0.25, b.y - r * 0.25, r * 0.4, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Glowing rim and dark basalt outline.
  diamondPath(ctx, cx, cy, 27.5, 13.6);
  ctx.strokeStyle = 'rgba(255,196,90,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  diamondPath(ctx, cx, cy);
  ctx.strokeStyle = '#2a0d08';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function drawExitFrame(ctx, frame) {
  const cx = 32, cy = 34;
  diamondPath(ctx, cx, cy);
  const g = ctx.createLinearGradient(6, 20, 58, 48);
  g.addColorStop(0, '#6a7498');
  g.addColorStop(1, '#363d5b');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#11121f';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Inner emerald pool.
  const inner = ctx.createRadialGradient(cx, cy, 2, cx, cy, 26);
  inner.addColorStop(0, '#b7ffe0');
  inner.addColorStop(0.35, '#3fe39a');
  inner.addColorStop(0.8, '#178c63');
  inner.addColorStop(1, '#0b4d3c');
  ctx.save();
  diamondPath(ctx, cx, cy, 26, 12.8);
  ctx.fillStyle = inner;
  ctx.fill();
  ctx.clip();

  // Rotating swirl (drawn squashed to lie flat on the floor).
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, 0.5);
  const base = frame * (TAU / 4);
  for (let i = 0; i < 3; i++) {
    const radius = 7 + i * 5.2;
    const a0 = base + i * 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, radius, a0, a0 + Math.PI * 1.15);
    ctx.strokeStyle = i === 0 ? 'rgba(240,255,248,0.95)' : i === 1 ? 'rgba(130,255,198,0.8)' : 'rgba(20,120,88,0.75)';
    ctx.lineWidth = i === 0 ? 2 : 1.6;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 3.4, 0, TAU);
  ctx.fillStyle = 'rgba(225,255,242,0.95)';
  ctx.fill();
  ctx.restore();
  ctx.restore();

  // Golden rune studs.
  ctx.fillStyle = '#f4b942';
  for (const [x, y] of [[32, 22.5], [44.5, 34], [32, 45.5], [19.5, 34]]) {
    ctx.beginPath();
    ctx.arc(x, y, 1.4, 0, TAU);
    ctx.fill();
  }
  diamondPath(ctx, cx, cy, 26, 12.8);
  ctx.strokeStyle = 'rgba(9,40,31,0.8)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Sparkles drifting above the portal.
  const sparkles = [
    [32, 8, 4.5], [22, 15, 2.8], [43, 13, 3.2], [37, 4, 2.2]
  ];
  for (let i = 0; i < sparkles.length; i++) {
    const [x, y, size] = sparkles[(i + frame) % sparkles.length];
    const pulse = 0.55 + 0.45 * Math.sin(((frame + i) / 4) * TAU);
    star4(ctx, x, y, size * (0.75 + pulse * 0.35), '#c8ffe6', 0.55 + pulse * 0.4);
  }
}

// --- Shared effects ---------------------------------------------------------

function drawLiftFrame(ctx, frame) {
  const cx = 32;
  const cy = 16;
  const phase = (frame / 4) * TAU;
  const pulse = 0.55 + 0.45 * Math.sin(phase);

  // Steel platform.
  diamondPath(ctx, cx, cy);
  const g = ctx.createLinearGradient(8, 4, 56, 28);
  g.addColorStop(0, '#8ea4cd');
  g.addColorStop(0.5, '#5c6f96');
  g.addColorStop(1, '#2c3752');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#10121f';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Cyan rim glow that breathes across the four frames.
  diamondPath(ctx, cx, cy, 29.5, 14.2);
  ctx.strokeStyle = `rgba(73,214,255,${(0.3 + 0.55 * pulse).toFixed(3)})`;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Recessed deck plate.
  diamondPath(ctx, cx, cy, 22, 11);
  ctx.fillStyle = 'rgba(20,30,52,0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(130,168,220,0.7)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Lift chevrons: gold rises, cyan sinks, trading brightness each frame.
  const shift = [-1.3, 0, 1.3, 0][frame];
  const upAlpha = 0.55 + 0.45 * Math.cos(phase);
  const downAlpha = 0.55 - 0.45 * Math.cos(phase);
  const chevron = (y, dir, color, alpha) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = Math.max(0.15, Math.min(1, alpha));
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 4.6, y + dir * 1.6);
    ctx.lineTo(cx, y - dir * 1.6);
    ctx.lineTo(cx + 4.6, y + dir * 1.6);
    ctx.stroke();
    ctx.restore();
  };
  chevron(10.5 + shift, 1, '#f4b942', upAlpha);
  chevron(21.5 - shift, -1, '#49d6ff', downAlpha);

  // Corner bolts.
  for (const [bx, by] of [[32, 3.6], [58, 16], [32, 28.4], [6, 16]]) {
    ctx.beginPath();
    ctx.arc(bx, by, 1.5, 0, TAU);
    ctx.fillStyle = '#d6e2f5';
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = '#1a2238';
    ctx.stroke();
  }
}

function drawMenuBackground(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#1c1639');
  g.addColorStop(0.55, '#0e0b1e');
  g.addColorStop(1, '#06050d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  let aura = ctx.createRadialGradient(120, 110, 10, 120, 110, 300);
  aura.addColorStop(0, 'rgba(110,80,225,0.36)');
  aura.addColorStop(0.55, 'rgba(65,45,150,0.14)');
  aura.addColorStop(1, 'rgba(20,15,50,0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, w, h);

  aura = ctx.createRadialGradient(410, 420, 10, 410, 420, 300);
  aura.addColorStop(0, 'rgba(30,160,125,0.22)');
  aura.addColorStop(1, 'rgba(10,60,50,0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, w, h);

  aura = ctx.createRadialGradient(410, 90, 5, 410, 90, 220);
  aura.addColorStop(0, 'rgba(244,165,60,0.14)');
  aura.addColorStop(1, 'rgba(120,70,20,0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, w, h);

  // Faint isometric floor pattern in the lower half.
  ctx.save();
  ctx.globalAlpha = 0.05;
  ctx.strokeStyle = '#9aa8e6';
  ctx.lineWidth = 1;
  for (let i = -8; i < 30; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 32 - 200, 512);
    ctx.lineTo(i * 32 + 310, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i * 32 + 200, 512);
    ctx.lineTo(i * 32 - 310, 0);
    ctx.stroke();
  }
  ctx.restore();

  // Dust motes.
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 90; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = rand() * 1.3 + 0.25;
    ctx.fillStyle = `rgba(220,225,255,${rand() * 0.35 + 0.05})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  // Vignette.
  const v = ctx.createRadialGradient(w / 2, h / 2, 130, w / 2, h / 2, 370);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.58)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
}

// --- Public entry point -----------------------------------------------------

/// Generates every texture once, on first boot.
export function buildArt(scene) {
  // Invisible 1×1 pixel used by physics bodies.
  addTex(scene, 'blank', 1, 1, () => {});

  // Knight: 24×24 textures, one per walk frame.
  for (let f = 0; f < 4; f++) {
    renderPixelBuffer(scene, drawKnightFrame(f), KNIGHT_PALETTE, `knight-${f}`);
  }

  // Slime: 24×24 textures, one per bounce/patrol frame.
  for (let f = 0; f < 4; f++) {
    renderPixelBuffer(scene, drawSlimeFrame(f), SLIME_PALETTE, `slime-${f}`);
  }

  // Floors — three deterministic variants each.
  for (let v = 0; v < 3; v++) {
    addTex(scene, `tile-stone-${v}`, 64, 32, (ctx) => drawStoneFloor(ctx, v));
    addTex(scene, `tile-cave-${v}`, 64, 32, (ctx) => drawCaveFloor(ctx, v));
    for (const [name, draw] of Object.entries(EXTRA_FLOORS)) {
      addTex(scene, `tile-${name}-${v}`, 64, 32, (ctx) => draw(ctx, v));
    }
  }

  addTex(scene, 'tile-wall', 64, 76, drawWall);
  addTex(scene, 'tile-crate', 64, 64, drawCrate);
  addTex(scene, 'tile-brazier', 64, 80, drawBrazier);
  addTex(scene, 'tile-door', 64, 88, drawDoorway);
  addTex(scene, 'tile-spikes', 64, 46, drawSpikes);
  for (let f = 0; f < 4; f++) {
    addTex(scene, `tile-exit-${f}`, 64, 50, (ctx) => drawExitFrame(ctx, f));
  }
  for (let f = 0; f < 4; f++) {
    addTex(scene, `tile-lift-${f}`, 64, 32, (ctx) => drawLiftFrame(ctx, f));
  }
  for (let f = 0; f < 4; f++) {
    addTex(scene, `tile-water-${f}`, 64, 32, (ctx) => drawWaterFrame(ctx, f));
    addTex(scene, `tile-lava-${f}`, 64, 32, (ctx) => drawLavaFrame(ctx, f));
  }

  // Effects.
  addTex(scene, 'fx-white', 8, 8, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  });

  addTex(scene, 'fx-ember', 8, 8, (ctx) => {
    const g = ctx.createRadialGradient(4, 4, 0.5, 4, 4, 4);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, 8);
  });

  addTex(scene, 'fx-dust', 6, 6, (ctx) => {
    const g = ctx.createRadialGradient(3, 3, 0.4, 3, 3, 3);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 6, 6);
  });

  addTex(scene, 'fx-vignette', 256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.26, w / 2, h / 2, w * 0.72);
    g.addColorStop(0, 'rgba(4,3,14,0)');
    g.addColorStop(0.5, 'rgba(4,3,14,0.1)');
    g.addColorStop(0.72, 'rgba(4,3,14,0.34)');
    g.addColorStop(0.88, 'rgba(4,3,14,0.56)');
    g.addColorStop(1, 'rgba(4,3,14,0.74)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  addTex(scene, 'fx-glow', 256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

  addTex(scene, 'fx-shadow', 64, 32, (ctx) => {
    ctx.save();
    ctx.translate(32, 16);
    ctx.scale(1, 0.5);
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 28);
    g.addColorStop(0, 'rgba(0,0,0,0.88)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.62)');
    g.addColorStop(0.82, 'rgba(0,0,0,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, TAU);
    ctx.fill();
    ctx.restore();
  });

  addTex(scene, 'fx-slash', 72, 72, (ctx) => {
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.arc(36, 36, 25, -0.95, 0.95);
    ctx.stroke();
    const g = ctx.createLinearGradient(36, 10, 62, 62);
    g.addColorStop(0, 'rgba(255,255,255,0.35)');
    g.addColorStop(0.55, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0.5)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(36, 36, 25, -0.95, 0.95);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(36, 36, 29, -0.72, 0.72);
    ctx.stroke();
  });

  addTex(scene, 'fx-spark', 24, 24, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(12, 1);
    ctx.lineTo(14.2, 9.8);
    ctx.lineTo(23, 12);
    ctx.lineTo(14.2, 14.2);
    ctx.lineTo(12, 23);
    ctx.lineTo(9.8, 14.2);
    ctx.lineTo(1, 12);
    ctx.lineTo(9.8, 9.8);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(12, 12, 3.5, 0, TAU);
    ctx.fill();
  });

  // --- Enemy attacks and hazards ---------------------------------------------

  // Goblin arrow: a short shaft with a bright head and fletching.
  addTex(scene, 'fx-arrow', 18, 6, (ctx) => {
    ctx.fillStyle = '#c79a5b';
    ctx.fillRect(2, 2, 12, 1);
    ctx.fillStyle = '#f2efdc';
    ctx.fillRect(13, 1, 4, 3);
    ctx.fillRect(15, 1, 2, 1);
    ctx.fillRect(15, 3, 2, 1);
    ctx.fillStyle = '#e45757';
    ctx.fillRect(0, 1, 3, 1);
    ctx.fillRect(0, 3, 3, 1);
  });

  // Necromancer bolt: a hooded purple orb with a pale core.
  addTex(scene, 'fx-bolt', 14, 14, (ctx) => {
    const g = ctx.createRadialGradient(7, 7, 1, 7, 7, 7);
    g.addColorStop(0, 'rgba(240,230,255,1)');
    g.addColorStop(0.35, 'rgba(160,90,255,0.95)');
    g.addColorStop(0.75, 'rgba(90,40,160,0.75)');
    g.addColorStop(1, 'rgba(60,20,110,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(7, 7, 7, 0, TAU);
    ctx.fill();
  });

  // Spider web shot: a tangled pale knot.
  addTex(scene, 'fx-web-shot', 14, 14, (ctx) => {
    ctx.strokeStyle = 'rgba(238,244,255,0.95)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(7, 7, 4.6, 0, TAU);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      ctx.beginPath();
      ctx.moveTo(7 + Math.cos(a) * 1.6, 7 + Math.sin(a) * 1.6);
      ctx.lineTo(7 + Math.cos(a) * 6.6, 7 + Math.sin(a) * 6.6);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(238,244,255,0.9)';
    ctx.beginPath();
    ctx.arc(7, 7, 1.8, 0, TAU);
    ctx.fill();
  });

  // Fire imp bomb: a dark iron bomb with a burning fuse.
  addTex(scene, 'fx-bomb', 14, 14, (ctx) => {
    ctx.fillStyle = '#2a2030';
    ctx.beginPath();
    ctx.arc(7, 8, 5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#4a3a52';
    ctx.beginPath();
    ctx.arc(5.5, 6.5, 1.6, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#8a6a44';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(8, 3.5);
    ctx.quadraticCurveTo(10.5, 1.5, 12, 3);
    ctx.stroke();
    ctx.fillStyle = '#ffd257';
    ctx.beginPath();
    ctx.arc(12.2, 2.8, 1.7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ff8a3a';
    ctx.beginPath();
    ctx.arc(12.2, 2.8, 0.9, 0, TAU);
    ctx.fill();
  });

  // Burning tile flame.
  addTex(scene, 'fx-burn', 22, 26, (ctx) => {
    const flame = ctx.createLinearGradient(11, 2, 11, 24);
    flame.addColorStop(0, 'rgba(255,122,40,0.95)');
    flame.addColorStop(0.55, 'rgba(255,175,60,0.95)');
    flame.addColorStop(1, 'rgba(255,220,110,0.9)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(11, 2);
    ctx.bezierCurveTo(17, 9, 19, 16, 16, 21);
    ctx.bezierCurveTo(15, 24, 13, 24, 11, 24);
    ctx.bezierCurveTo(8, 24, 5, 22, 5, 17);
    ctx.bezierCurveTo(5, 12, 9, 8, 11, 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,246,168,0.95)';
    ctx.beginPath();
    ctx.ellipse(11, 18.5, 2.6, 3.6, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,150,60,0.8)';
    ctx.beginPath();
    ctx.arc(16, 10, 1.3, 0, TAU);
    ctx.fill();
  });

  // Slime ooze puddle.
  addTex(scene, 'fx-ooze', 34, 18, (ctx) => {
    ctx.save();
    ctx.translate(17, 9);
    ctx.scale(1, 0.5);
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
    g.addColorStop(0, 'rgba(90,230,150,0.85)');
    g.addColorStop(0.65, 'rgba(40,160,100,0.7)');
    g.addColorStop(1, 'rgba(20,90,66,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(180,255,214,0.85)';
    ctx.fillRect(11, 6, 4, 1);
    ctx.fillRect(20, 10, 3, 1);
  });

  // Web laid over the hero while rooted.
  addTex(scene, 'fx-web', 44, 44, (ctx) => {
    ctx.strokeStyle = 'rgba(236,244,255,0.9)';
    ctx.lineWidth = 1.3;
    const cx = 22;
    const cy = 22;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20);
      ctx.stroke();
    }
    for (const r of [7, 13, 19]) {
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * TAU + 0.12;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(236,244,255,0.85)';
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, TAU);
    ctx.fill();
  });

  // Wizard fireball: a bright core wrapped in orange flame.
  addTex(scene, 'fx-fireball', 20, 20, (ctx) => {
    const g = ctx.createRadialGradient(10, 10, 1, 10, 10, 10);
    g.addColorStop(0, 'rgba(255,250,214,1)');
    g.addColorStop(0.35, 'rgba(255,205,90,0.98)');
    g.addColorStop(0.7, 'rgba(255,120,40,0.9)');
    g.addColorStop(1, 'rgba(220,70,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(10, 10, 10, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,236,0.95)';
    ctx.beginPath();
    ctx.arc(9, 9, 2.4, 0, TAU);
    ctx.fill();
  });

  // Lich bone bolt: a pale bone shard with a violet soul spark.
  addTex(scene, 'fx-bone-bolt', 16, 16, (ctx) => {
    ctx.save();
    ctx.translate(8, 8);
    ctx.rotate(0.35);
    ctx.fillStyle = 'rgba(240,236,220,0.96)';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(4.5, -2.5);
    ctx.lineTo(2.5, 6.5);
    ctx.lineTo(-2.5, 6.5);
    ctx.lineTo(-4.5, -2.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(150,144,124,0.95)';
    ctx.fillRect(-1, -1, 2, 5);
    ctx.fillStyle = 'rgba(200,150,255,0.92)';
    ctx.beginPath();
    ctx.arc(0, -3.5, 2.2, 0, TAU);
    ctx.fill();
    ctx.restore();
  });

  // Cinder Dragon flame cone: a bright wedge widening from the maw.
  addTex(scene, 'fx-cone', 128, 96, (ctx, w, h) => {
    const cy = h / 2;
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,246,200,0.98)');
    g.addColorStop(0.35, 'rgba(255,180,70,0.9)');
    g.addColorStop(0.75, 'rgba(255,110,40,0.72)');
    g.addColorStop(1, 'rgba(200,50,20,0.05)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(3, cy);
    ctx.lineTo(w - 2, 4);
    ctx.lineTo(w - 2, h - 4);
    ctx.closePath();
    ctx.fill();
    const core = ctx.createLinearGradient(0, 0, w, 0);
    core.addColorStop(0, 'rgba(255,255,235,0.95)');
    core.addColorStop(0.6, 'rgba(255,225,120,0.55)');
    core.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.moveTo(3, cy);
    ctx.lineTo(w - 12, cy - 20);
    ctx.lineTo(w - 12, cy + 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,235,170,0.9)';
    for (const [x, y, r] of [[44, 40, 2.2], [72, 60, 2.6], [96, 30, 2], [108, 66, 1.8], [58, 70, 1.6]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
  });

  // The nine additional enemy sprites.
  buildEnemyArt(scene);

  // Full-screen backdrop shared by the title and result screens.
  addTex(scene, 'menu-bg', 512, 512, drawMenuBackground);
}

/// The knight's raw pixel buffer for one frame, so the Sprite Studio can load
/// his built-in sprite for editing.
export function drawKnightBuffer(frame) {
  return drawKnightFrame(frame);
}

/// The knight's back view for one frame, drawn to `knight-back-<frame>`.
export function drawKnightBackBuffer(frame) {
  return drawKnightBackFrame(frame);
}

export { TILE_PALETTE, TILE };
