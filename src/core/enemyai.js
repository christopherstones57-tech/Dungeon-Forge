// Behaviour for the ten enemy types. Each update reads the enemy's own state
// and talks to the Play scene through a small set of helpers (line of sight,
// projectiles, hazards, raising skeletons), so every enemy stays a compact,
// distinct routine instead of one big switch inside the scene.

import { BOSS_BEHAVIOURS } from './bossai.js';

function heroDx(scene, e) {
  return scene.heroBody.x - e.go.x;
}

function heroDy(scene, e) {
  return scene.heroBody.y - e.go.y;
}

function heroDist(scene, e) {
  return Math.hypot(heroDx(scene, e), heroDy(scene, e)) || 1;
}

function canSee(scene, e, range) {
  if (heroDist(scene, e) > range) return false;
  return scene.hasLineOfSight(e.go.x, e.go.y, scene.heroBody.x, scene.heroBody.y);
}

// --- 1. Slime: hops in bursts, leaving slowing ooze ---------------------------

function updateSlime(scene, e, time, delta) {
  const SPEED = 44;
  if (e.state === 'idle') {
    e.go.setVelocity(0, 0);
    e.timer -= delta;
    if (e.timer <= 0) {
      const target = scene.pickWanderTarget(e, 4);
      if (target) {
        e.target = target;
        e.state = 'move';
      } else {
        e.timer = 520;
      }
    }
    return;
  }
  if (e.state === 'move' && e.target) {
    const dx = e.target.x - e.go.x;
    const dy = e.target.y - e.go.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 3) {
      e.go.setVelocity(0, 0);
      e.state = 'idle';
      e.timer = 420 + Math.random() * 700;
      e.target = null;
      return;
    }
    e.go.setVelocity((dx / dist) * SPEED, (dy / dist) * SPEED);
    if (time >= e.oozeAt) {
      e.oozeAt = time + 280;
      const cell = scene.cellOf(e.go.x, e.go.y);
      scene.dropOoze(cell.x, cell.y);
    }
    if (scene.enemyBlocked(e)) {
      e.go.setVelocity(0, 0);
      e.state = 'idle';
      e.timer = 360;
      e.target = null;
    }
  }
}

// --- 2. Skeleton: patrols, then sword-chases ----------------------------------

function updateSkeleton(scene, e, time, delta) {
  const PATROL_SPEED = 42;
  const CHASE_SPEED = 62;

  if (e.state === 'swing') {
    e.go.setVelocity(0, 0);
    e.timer -= delta;
    if (e.timer <= 0) {
      if (heroDist(scene, e) < 48) {
        scene.hurtHero(e.def.damage, { x: e.go.x, y: e.go.y });
      }
      e.state = 'chase';
      e.swingReadyAt = time + 900;
    }
    return;
  }

  const dist = heroDist(scene, e);
  if (dist < 180 && scene.hasLineOfSight(e.go.x, e.go.y, scene.heroBody.x, scene.heroBody.y)) {
    e.state = 'chase';
    e.target = null;
    if (dist < 36 && time >= e.swingReadyAt) {
      e.state = 'swing';
      e.timer = 240;
      e.swingReadyAt = time + 900;
      e.go.setVelocity(0, 0);
      scene.enemySlash(e);
      scene.sfx('enemy-attack');
      return;
    }
    if (dist >= 32) {
      const inv = 1 / dist;
      e.go.setVelocity(heroDx(scene, e) * inv * CHASE_SPEED, heroDy(scene, e) * inv * CHASE_SPEED);
    } else {
      e.go.setVelocity(0, 0);
    }
    return;
  }

  if (e.state === 'chase') {
    e.state = 'idle';
    e.timer = 420;
    e.go.setVelocity(0, 0);
    return;
  }

  if (e.state === 'patrolMove' && e.target) {
    const dx = e.target.x - e.go.x;
    const dy = e.target.y - e.go.y;
    const d = Math.hypot(dx, dy);
    if (d < 3) {
      e.go.setVelocity(0, 0);
      e.state = 'idle';
      e.timer = 420 + Math.random() * 600;
      e.target = null;
      return;
    }
    e.go.setVelocity((dx / d) * PATROL_SPEED, (dy / d) * PATROL_SPEED);
    if (scene.enemyBlocked(e)) {
      e.go.setVelocity(0, 0);
      e.state = 'idle';
      e.timer = 360;
      e.target = null;
    }
    return;
  }

  e.go.setVelocity(0, 0);
  e.timer -= delta;
  if (e.timer <= 0) {
    const target = scene.pickWanderTarget(e, 5);
    if (target) {
      e.target = target;
      e.state = 'patrolMove';
    } else {
      e.timer = 600;
    }
  }
}

// --- 3. Bat: flies over pits, swooping erratically -----------------------------

function updateBat(scene, e, time, delta) {
  if (e.state === 'hover') {
    e.go.setVelocity(0, 0);
    e.timer -= delta;
    if (e.timer <= 0) {
      e.state = 'dart';
      e.timer = 900 + Math.random() * 700;
    }
    return;
  }
  e.timer -= delta;
  if (e.timer <= 0) {
    e.state = 'hover';
    e.timer = 340;
    e.go.setVelocity(0, 0);
    return;
  }
  const dx = heroDx(scene, e);
  const dy = heroDy(scene, e);
  const len = Math.hypot(dx, dy) || 1;
  const dirX = dx / len;
  const dirY = dy / len;
  // A sideways swoop that alternates as it chases.
  const swoop = Math.sin(time * 0.012 + e.phase) * 72;
  const speed = e.def.speed + e.def.speed * 0.45 * Math.sin(time * 0.006 + e.phase);
  e.go.setVelocity(dirX * speed - dirY * swoop, dirY * speed + dirX * swoop);
}

// --- 4. Goblin archer: keeps its distance, fires arrows ------------------------

function updateGoblin(scene, e, time, delta) {
  const dx = heroDx(scene, e);
  const dy = heroDy(scene, e);
  const dist = Math.hypot(dx, dy) || 1;
  const dirX = dx / dist;
  const dirY = dy / dist;
  const los = canSee(scene, e, 310);

  let vx = 0;
  let vy = 0;
  if (dist < 96) {
    vx = -dirX * e.def.speed;
    vy = -dirY * e.def.speed;
  } else if (dist > 224 || !los) {
    vx = dirX * e.def.speed;
    vy = dirY * e.def.speed;
  }
  if ((vx || vy) && scene.enemyBlocked(e)) {
    // Sidestep along the wall instead of pushing into it.
    const t = vx;
    vx = -vy;
    vy = t;
  }
  e.go.setVelocity(vx, vy);

  if (los && dist < 268 && time >= e.shootAt) {
    e.shootAt = time + 1700 + Math.random() * 500;
    scene.spawnArrow(e.go.x, e.go.y, scene.heroBody.x, scene.heroBody.y);
    scene.sfx('enemy-shoot');
  }
}

// --- 5. Ghost: drifts straight through walls -----------------------------------

function updateGhost(scene, e, time, delta) {
  const dx = heroDx(scene, e);
  const dy = heroDy(scene, e);
  const len = Math.hypot(dx, dy) || 1;
  const sway = Math.sin(time * 0.004 + e.phase) * 14;
  // No wall checks anywhere: the ghost phases through anything solid.
  e.go.setVelocity((dx / len) * e.def.speed - (dy / len) * sway, (dy / len) * e.def.speed + (dx / len) * sway);
}

// --- 6. Giant spider: stalks slowly and shoots rooting webs -------------------

function updateSpider(scene, e, time, delta) {
  const dist = heroDist(scene, e);
  const los = canSee(scene, e, 230);
  if (los && dist > 60) {
    const inv = 1 / dist;
    e.go.setVelocity(heroDx(scene, e) * inv * e.def.speed, heroDy(scene, e) * inv * e.def.speed);
  } else {
    e.go.setVelocity(0, 0);
  }
  if (los && time >= e.shootAt) {
    e.shootAt = time + 2300 + Math.random() * 500;
    scene.spawnWeb(e.go.x, e.go.y, scene.heroBody.x, scene.heroBody.y);
    scene.sfx('enemy-shoot');
  }
}

// --- 7. Orc brute: charges in a straight line, stunned by walls ----------------

function updateOrc(scene, e, time, delta) {
  if (e.state === 'stun') {
    e.go.setVelocity(0, 0);
    e.timer -= delta;
    if (e.timer <= 0) {
      e.state = 'walk';
      e.chargeReadyAt = time + 900;
    }
    return;
  }

  if (e.state === 'windup') {
    e.go.setVelocity(0, 0);
    e.timer -= delta;
    if (e.timer <= 0) {
      e.state = 'charge';
      e.timer = 1250;
      e.go.setVelocity(e.chargeDir.x * 232, e.chargeDir.y * 232);
      scene.enemyCharge(e);
      scene.sfx('enemy-charge');
    }
    return;
  }

  if (e.state === 'charge') {
    if (scene.enemyBlocked(e)) {
      e.go.setVelocity(0, 0);
      e.state = 'stun';
      e.timer = 1350;
      e.chargeReadyAt = time + 1600;
      scene.enemyStunned(e);
      return;
    }
    e.timer -= delta;
    if (e.timer <= 0) {
      e.state = 'walk';
      e.go.setVelocity(0, 0);
      e.chargeReadyAt = time + 1400;
      return;
    }
    e.go.setVelocity(e.chargeDir.x * 232, e.chargeDir.y * 232);
    return;
  }

  // Walking towards the hero; lines up a charge when it shares a row or column.
  const dx = heroDx(scene, e);
  const dy = heroDy(scene, e);
  const dist = Math.hypot(dx, dy) || 1;
  const alignedX = Math.abs(dy) < 16 && dist > 26 && dist < 250;
  const alignedY = Math.abs(dx) < 16 && dist > 26 && dist < 250;
  if ((alignedX || alignedY) && time >= e.chargeReadyAt) {
    e.state = 'windup';
    e.timer = 430;
    e.chargeDir = alignedX ? { x: dx >= 0 ? 1 : -1, y: 0 } : { x: 0, y: dy >= 0 ? 1 : -1 };
    e.go.setVelocity(0, 0);
    return;
  }
  let vx = (dx / dist) * e.def.speed;
  let vy = (dy / dist) * e.def.speed;
  if (scene.enemyBlocked(e)) {
    const t = vx;
    vx = -vy;
    vy = t;
  }
  e.go.setVelocity(vx, vy);
}

// --- 8. Necromancer: fires bolts, raises up to two skeletons -------------------

function updateNecromancer(scene, e, time, delta) {
  const dx = heroDx(scene, e);
  const dy = heroDy(scene, e);
  const dist = Math.hypot(dx, dy) || 1;
  const los = canSee(scene, e, 310);

  if (dist < 84) {
    e.go.setVelocity((-dx / dist) * e.def.speed, (-dy / dist) * e.def.speed);
  } else {
    e.go.setVelocity(0, 0);
  }

  if (los && dist < 300 && time >= e.shootAt) {
    e.shootAt = time + 1950 + Math.random() * 500;
    scene.spawnBolt(e.go.x, e.go.y, scene.heroBody.x, scene.heroBody.y);
    scene.sfx('enemy-shoot');
  }

  if (time >= e.raiseAt && dist < 340 && e.raisedAlive < 2) {
    e.raiseAt = time + 4300;
    if (scene.raiseSkeleton(e)) scene.sfx('enemy-summon');
  } else if (time >= e.raiseAt) {
    e.raiseAt = time + 1400;
  }
}

// --- 9. Mimic: hides as a chest, then ambushes ---------------------------------

function updateMimic(scene, e, time, delta) {
  if (e.state === 'hidden') {
    e.go.setVelocity(0, 0);
    if (heroDist(scene, e) < 72) {
      e.state = 'chase';
      e.timer = 380;
      scene.enemyAwaken(e);
      scene.sfx('enemy-awaken');
    }
    return;
  }

  if (e.state === 'hop') {
    const dx = heroDx(scene, e);
    const dy = heroDy(scene, e);
    const dist = Math.hypot(dx, dy) || 1;
    if (dist < 44) {
      e.go.setVelocity(0, 0);
      e.timer -= delta;
      if (e.timer <= 0) {
        e.state = 'chase';
        e.timer = 360;
      }
      return;
    }
    e.go.setVelocity((dx / dist) * e.def.speed * 1.7, (dy / dist) * e.def.speed * 1.7);
    if (scene.enemyBlocked(e)) {
      e.go.setVelocity(0, 0);
      e.state = 'chase';
      e.timer = 480;
    }
    return;
  }

  // Crouched between hops.
  e.go.setVelocity(0, 0);
  e.timer -= delta;
  if (e.timer <= 0) e.state = 'hop';
}

// --- 10. Fire imp: lobs fire bombs that leave burning tiles --------------------

function updateImp(scene, e, time, delta) {
  const dx = heroDx(scene, e);
  const dy = heroDy(scene, e);
  const dist = Math.hypot(dx, dy) || 1;
  const dirX = dx / dist;
  const dirY = dy / dist;
  const los = canSee(scene, e, 250);

  let vx = 0;
  let vy = 0;
  if (dist < 84) {
    vx = -dirX * e.def.speed;
    vy = -dirY * e.def.speed;
  } else if (dist > 192 || !los) {
    vx = dirX * e.def.speed;
    vy = dirY * e.def.speed;
  }
  if ((vx || vy) && scene.enemyBlocked(e)) {
    const t = vx;
    vx = -vy;
    vy = t;
  }
  e.go.setVelocity(vx, vy);

  if (los && dist < 236 && dist > 46 && time >= e.shootAt) {
    e.shootAt = time + 2350 + Math.random() * 600;
    scene.lobBomb(e.go.x, e.go.y, scene.heroBody.x, scene.heroBody.y);
    scene.sfx('enemy-shoot');
  }
}

const BEHAVIOURS = {
  slime: updateSlime,
  skeleton: updateSkeleton,
  bat: updateBat,
  goblin: updateGoblin,
  ghost: updateGhost,
  spider: updateSpider,
  orc: updateOrc,
  necromancer: updateNecromancer,
  mimic: updateMimic,
  imp: updateImp
};

/// Runs one enemy's behaviour for a frame.
export function updateEnemyBehaviour(scene, enemy, time, delta) {
  const fn = BEHAVIOURS[enemy.type] || BOSS_BEHAVIOURS[enemy.type];
  if (fn) fn(scene, enemy, time, delta);
}
