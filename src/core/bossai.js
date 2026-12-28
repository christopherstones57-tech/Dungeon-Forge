// Behaviour for the three giant bosses. Like the ten standard enemies in
// enemyai.js, each routine is a compact state machine that reads the boss's own
// state and calls helpers on the Play scene for its attacks: shockwave rings,
// summons, teleporting, bolt rings, fireballs and the flame cone. Every boss
// fights in two phases — the second, enraged phase is driven by `e.phase2`.

function heroDx(scene, e) {
  return scene.heroBody.x - e.go.x;
}

function heroDy(scene, e) {
  return scene.heroBody.y - e.go.y;
}

function heroDist(scene, e) {
  return Math.hypot(heroDx(scene, e), heroDy(scene, e)) || 1;
}

// --- Bone Colossus: stomps shockwaves, summons skeletons at half health ------

function updateBoneColossus(scene, e, time, delta) {
  if (!e.awake) {
    e.go.setVelocity(0, 0);
    if (heroDist(scene, e) < 300) scene.engageBoss(e);
    return;
  }

  // At half health the colossus calls two skeletons to its side.
  if (e.summonAt && time >= e.summonAt) {
    e.summonAt = 0;
    if (scene.summonBossMinions(e, 'skeleton', 2) > 0) scene.sfx('enemy-summon');
  }

  if (e.state === 'stomp') {
    e.go.setVelocity(0, 0);
    e.timer -= delta;
    if (e.timer <= 0) {
      e.state = 'stompRecover';
      e.timer = e.phase2 ? 400 : 660;
      scene.bossStomp(e);
    }
    return;
  }

  if (e.state === 'stompRecover') {
    e.go.setVelocity(0, 0);
    e.timer -= delta;
    if (e.timer <= 0) {
      e.state = 'active';
      e.actionAt = time + (e.phase2 ? 1150 : 2000);
    }
    return;
  }

  const dist = heroDist(scene, e);
  if (time >= e.actionAt && dist < 210) {
    e.state = 'stomp';
    e.timer = e.phase2 ? 360 : 520;
    e.actionAt = time + 99999;
    e.go.setVelocity(0, 0);
    scene.sfx('enemy-charge');
    return;
  }

  if (dist > 40) {
    const speed = e.def.speed * (e.phase2 ? 1.4 : 1);
    const inv = 1 / dist;
    e.go.setVelocity(heroDx(scene, e) * inv * speed, heroDy(scene, e) * inv * speed);
  } else {
    e.go.setVelocity(0, 0);
  }
}

// --- Lich Sovereign: teleports, fires bone-bolt rings, raises ghosts ---------

function updateLichSovereign(scene, e, time, delta) {
  if (!e.awake) {
    e.go.setVelocity(0, 0);
    if (heroDist(scene, e) < 310) scene.engageBoss(e);
    return;
  }

  if (e.state === 'teleportOut') {
    e.go.setVelocity(0, 0);
    e.timer -= delta;
    if (e.timer <= 0) {
      scene.finishBossTeleport(e);
      e.state = 'active';
      e.teleportAt = time + (e.phase2 ? 2600 : 3900);
      e.attackAt = Math.min(e.attackAt, time + 420);
    }
    return;
  }

  const dx = heroDx(scene, e);
  const dy = heroDy(scene, e);
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dx / dist;
  const ny = dy / dist;

  // Drift to keep casting distance, strafing sideways when well placed.
  let vx = 0;
  let vy = 0;
  if (dist < 130) {
    vx = -nx * e.def.speed;
    vy = -ny * e.def.speed;
  } else if (dist > 250) {
    vx = nx * e.def.speed;
    vy = ny * e.def.speed;
  } else {
    vx = -ny * e.def.speed * 0.7;
    vy = nx * e.def.speed * 0.7;
  }
  if (scene.enemyBlocked(e)) {
    const t = vx;
    vx = -vy;
    vy = t;
  }
  e.go.setVelocity(vx, vy);

  // Teleport away from danger, then reappear with a fresh ring of bolts.
  if (time >= e.teleportAt) {
    e.teleportAt = time + (e.phase2 ? 2600 : 3900);
    e.state = 'teleportOut';
    e.timer = 190;
    e.go.setVelocity(0, 0);
    scene.beginBossTeleport(e);
    return;
  }

  // Rings of bone bolts burst outward in every direction.
  if (time >= e.attackAt) {
    e.attackAt = time + (e.phase2 ? 1900 : 3000);
    scene.spawnBoltRing(e, e.phase2 ? 12 : 8, Math.random() * Math.PI * 2, e.phase2 ? 1.15 : 1);
    scene.sfx('enemy-shoot');
    if (e.phase2) e.secondRingAt = time + 280;
  }
  if (e.secondRingAt && time >= e.secondRingAt) {
    e.secondRingAt = 0;
    scene.spawnBoltRing(e, 12, Math.random() * Math.PI * 2, 1.2);
    scene.sfx('enemy-shoot');
  }

  // Raise ghosts while the hero dodges the bolts (at most two at a time).
  if (time >= e.raiseAt) {
    e.raiseAt = time + (e.phase2 ? 4600 : 6800);
    const want = e.phase2 ? 2 : 1;
    for (let i = 0; i < want; i++) {
      if ((e.raisedAlive || 0) >= 2) break;
      if (scene.summonBossMinions(e, 'ghost', 1) > 0) scene.sfx('enemy-summon');
      else break;
    }
  }
}

// --- Cinder Dragon: strafes fireballs, flies over gaps, breathes flame --------

function updateCinderDragon(scene, e, time, delta) {
  if (!e.awake) {
    e.go.setVelocity(0, 0);
    if (heroDist(scene, e) < 330) scene.engageBoss(e);
    return;
  }

  if (e.state === 'breathWindup') {
    e.go.setVelocity(0, 0);
    e.timer -= delta;
    const dx = heroDx(scene, e);
    const dy = heroDy(scene, e);
    const len = Math.hypot(dx, dy) || 1;
    e.breathDir = { x: dx / len, y: dy / len };
    if (e.timer <= 0) {
      e.state = 'breath';
      e.timer = e.phase2 ? 1150 : 850;
      e.breathHit = false;
      scene.startBreathCone(e, e.breathDir, e.phase2);
      scene.sfx('enemy-charge');
    }
    return;
  }

  if (e.state === 'breath') {
    e.go.setVelocity(0, 0);
    e.timer -= delta;
    scene.breatheCone(e, time, delta);
    if (e.timer <= 0) {
      scene.endBreathCone(e);
      e.state = 'active';
      e.breathAt = time + (e.phase2 ? 3600 : 5400);
      e.shootAt = time + 700;
    }
    return;
  }

  // Strafing flight: orbit the hero at a middle distance, no wall checks so it
  // sails straight over pits and gaps.
  const dx = heroDx(scene, e);
  const dy = heroDy(scene, e);
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dx / dist;
  const ny = dy / dist;
  const speed = e.def.speed * (e.phase2 ? 1.35 : 1);
  const want = 170;
  let pull = 0;
  if (dist > want + 34) pull = 1;
  else if (dist < want - 34) pull = -1;
  let vx = nx * pull - ny * e.orbitDir * 0.9;
  let vy = ny * pull + nx * e.orbitDir * 0.9;
  const vlen = Math.hypot(vx, vy) || 1;
  e.go.setVelocity((vx / vlen) * speed, (vy / vlen) * speed);

  if (time >= e.flipAt) {
    e.flipAt = time + 2400 + Math.random() * 2200;
    e.orbitDir *= -1;
  }

  // Strafing fireballs: one (three in the enraged phase) at the hero.
  if (time >= e.shootAt) {
    e.shootAt = time + (e.phase2 ? 1150 : 1700);
    scene.spawnBossFireballs(e, e.phase2 ? 3 : 1, 0.28, e.phase2 ? 1.2 : 1);
    scene.sfx('enemy-shoot');
  }

  // Swoop in for a breath of flame.
  if (time >= e.breathAt) {
    e.state = 'breathWindup';
    e.timer = e.phase2 ? 400 : 540;
    e.go.setVelocity(0, 0);
    e.breathDir = { x: nx, y: ny };
    scene.sfx('enemy-charge');
  }
}

export const BOSS_BEHAVIOURS = {
  bonecolossus: updateBoneColossus,
  lichsovereign: updateLichSovereign,
  cinderdragon: updateCinderDragon
};
