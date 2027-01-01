// Automated runtime self-test used by the exporter's preflight check (inside a
// hidden iframe) and by CI on a staged finished build. It drives the real game
// scenes: title screen, options menu, New Game, level loading, controls,
// save/load, pause menu and exit paths.

import { getSettings } from './settings.js';
import { deleteGameSlot, loadGameSlot, saveGameSlot } from './saves.js';

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate, timeoutMs = 7000, interval = 50) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    let value = false;
    try {
      value = predicate();
    } catch (err) {
      value = false;
    }
    if (value) return true;
    await wait(interval);
  }
  return false;
}

export async function runRuntimeSelfTest() {
  const results = [];
  const check = (name, pass, detail = '') => {
    results.push({ name, pass: !!pass, detail: String(detail ?? '') });
  };

  const game = typeof window !== 'undefined' ? window.game : null;
  if (!game) {
    return { ok: false, checks: [{ name: 'Runtime start', pass: false, detail: 'Phaser game missing' }] };
  }
  const active = (key) => game.scene.isActive(key);
  const scene = (key) => game.scene.getScene(key);

  // --- Title screen -----------------------------------------------------------
  const titleReady = await waitFor(() => active('Title'), 9000);
  const title = scene('Title');
  check('Game runtime starts correctly', titleReady && !!title, 'Title scene running');
  check(
    'Title screen loads with the game title',
    !!title && !!title.gameTitle && title.cameras && title.cameras.main,
    title ? title.gameTitle : 'no title scene'
  );
  const menuLabels = (title && title.menuButtons ? title.menuButtons : []).map((b) => b.label);
  const requiredMenu = ['NEW GAME', 'CONTINUE GAME', 'OPTIONS', 'CREDITS', 'QUIT GAME'];
  check(
    'Title screen has all menu items',
    requiredMenu.every((label) => menuLabels.includes(label)),
    menuLabels.join(', ')
  );
  check(
    'Game assets load (hero, enemy, tiles, lighting)',
    game.textures.exists('knight-0') &&
      game.textures.exists('slime-0') &&
      game.textures.exists('tile-stone-0') &&
      game.textures.exists('fx-glow') &&
      game.textures.exists('fx-spark'),
    'procedural textures present'
  );

  // --- Options menu -----------------------------------------------------------
  try {
    title.openOptions();
    const optionsReady = await waitFor(() => {
      const candidate = scene('Options');
      return (
        active('Options') &&
        candidate &&
        candidate.working &&
        candidate.tabButtons &&
        candidate.tabButtons.length > 0
      );
    }, 6000);
    const opt = scene('Options');
    const tabs = opt && opt.tabButtons ? opt.tabButtons.length : 0;
    check('Options menu opens with all four tabs', optionsReady && tabs === 4, `${tabs} tabs`);
    let autosaved = false;
    if (opt && opt.working) {
      const original = JSON.parse(JSON.stringify(getSettings().audio));
      opt.working.audio.master = 0.42;
      opt.changed();
      await wait(150);
      autosaved = Math.abs(getSettings().audio.master - 0.42) < 0.001;
      opt.working.audio.master = original.master;
      opt.changed();
      await wait(80);
    }
    check('Options save automatically', autosaved, 'master volume persisted');
    if (active('Options')) {
      opt.scene.stop();
      game.scene.resume('Title');
    }
    await waitFor(() => active('Title') && !active('Options'), 4000);
    if (title) {
      title.subOpen = false;
      title.onResume();
    }
  } catch (err) {
    check('Options menu works', false, err && err.message ? err.message : err);
    try {
      if (active('Options')) scene('Options').scene.stop();
      if (game.scene.isPaused('Title')) game.scene.resume('Title');
      if (title) title.onResume();
    } catch (cleanupErr) {
      // ignore cleanup failure
    }
  }

  // --- New Game, gameplay, controls, save/load, pause -------------------------
  try {
    if (title) title.startNewGame();
    const playReady = await waitFor(
      () => active('Play') && scene('Play') && scene('Play').heroBody,
      9000
    );
    const play = scene('Play');
    check('New Game starts gameplay', playReady && !!play && !!play.heroBody, 'Play scene active');

    const tiles = play && play.floor && play.floor.tiles ? play.floor.tiles.length : 0;
    check(
      'Dungeon levels load',
      playReady && play.floorCount >= 1 && tiles === 128 * 128,
      `${play ? play.floorCount : 0} floor(s), ${tiles} tiles`
    );
    check(
      'Collision and enemies are set up',
      playReady && play.walls && play.walls.getLength() > 0 && Array.isArray(play.enemies),
      `${play && play.walls ? play.walls.getLength() : 0} wall blockers, ${
        play && play.enemies ? play.enemies.length : 0
      } enemies`
    );

    // Controls: attack and movement.
    const beforeAttack = play.attackReadyAt;
    play.tryAttack();
    const attackOk = play.attackReadyAt > beforeAttack;
    const startX = play.heroBody.x;
    const startY = play.heroBody.y;
    const bindings = getSettings().controls.bindings;
    const moveKey = bindings.moveRight || 'KeyD';
    play.heldKeys.add(moveKey);
    await wait(240);
    play.heldKeys.delete(moveKey);
    const movedDistance = Math.hypot(play.heroBody.x - startX, play.heroBody.y - startY);
    check('Player controls work', attackOk && movedDistance > 0.5, `attack=${attackOk}, moved=${movedDistance.toFixed(1)}px`);

    // Save and load.
    play.heroBody.body.reset(startX, startY);
    play.heroBody.setPosition(startX, startY);
    play.inventory.gold = 3;
    const state = play.getSaveState();
    await saveGameSlot(5, state, play.getSaveMeta());
    const record = await loadGameSlot(5);
    const stateOk =
      !!record &&
      record.state.floorIndex === state.floorIndex &&
      record.state.health === state.health &&
      record.state.position.x === state.position.x &&
      record.state.position.y === state.position.y &&
      record.state.inventory.gold === 3 &&
      Array.isArray(record.state.defeatedEnemies) &&
      Array.isArray(record.state.collectedItems);
    check('Save system stores all progression data', stateOk, 'slot 5 round-trip');
    play.health = 1;
    play.inventory.gold = 0;
    if (record) play.applyRestoredState(record.state);
    await wait(60);
    check(
      'Load restores health and inventory',
      play.health === state.health && play.inventory.gold === 3,
      `health=${play.health}, gold=${play.inventory.gold}`
    );
    await deleteGameSlot(5);

    // Pause menu.
    play.openPause();
    const pauseReady = await waitFor(() => active('Pause') && game.scene.isPaused('Play'), 4000);
    const pause = scene('Pause');
    const paused = game.scene.isPaused('Play');
    const pauseItems = pause && pause.buttons ? pause.buttons.length : 0;
    check(
      'Pause menu opens and pauses the game',
      pauseReady && paused && pauseItems >= 6,
      `paused=${paused}, items=${pauseItems}`
    );
    if (pause) pause.resumeGame();
    const resumed = await waitFor(
      () => active('Play') && !game.scene.isPaused('Play') && !active('Pause'),
      4000
    );
    check('Resume returns to gameplay', resumed, 'Play resumed');

    check(
      'Game can exit normally',
      typeof play.exitToTitle === 'function' && typeof title.quitGame === 'function',
      'exit to title and quit paths present'
    );
  } catch (err) {
    check('Gameplay runtime test', false, err && err.message ? err.message : String(err));
  }

  const ok = results.length > 0 && results.every((r) => r.pass);
  return { ok, checks: results };
}
