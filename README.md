# Dungeon Forge

Version 0.7.0

A self-contained isometric dungeon builder, game maker and Windows EXE exporter. Paint up to 128×128-tile floors and stack up to ten of them into one level, drop in ten kinds of enemies and three giant bosses, pick one of four heroes, draw custom sprites, compose chiptune music and sound effects, and export a complete standalone Windows game that plays offline with its own title screen, options menu, save system and pause menu.

Everything in the editor runs client-side with no build step and no server. Levels, custom sprites, songs, sound effects, export settings and settings are saved locally in `localStorage`.

## The built-in Windows EXE Game Exporter

Open **FILE > EXPORT GAME > WINDOWS EXE** (from the title screen or the Level Builder), or use the **Export** button on the title screen.

The export window accepts:

- **Game title, version, developer name, description**
- **Game icon** selector (built-in Dungeon Forge icon or an uploaded PNG/JPEG/WebP)
- **Output folder** selector (uses the browser/desktop File System Access API; otherwise saves to Downloads)
- **Windows EXE filename**
- **Title screen customization**: background image (presets or uploaded image), custom logo image or title text, menu font, menu colour theme with custom colour pickers, menu music (any saved song, default or none) and button style (rounded, ornate, pill, square or outline)

Clicking **BUILD WINDOWS GAME** automatically validates the project, collects all assets (maps, levels, sprites, animations, enemies, bosses, music, sound effects, runtime scripts and settings), packs them into a payload archive, appends it to the native Windows launcher stub, generates a real `.exe`, verifies every packaged file, runs the exported game runtime in a hidden iframe (title screen, New Game, dungeon loading, controls, options, save/load, pause menu) and only reports success when every check passes. A progress bar, status log, error reporting and completion notification are shown.

### How the exported game works

The exported file is a genuine Windows PE executable: the native launcher (`native/launcher/launcher.c`, built by GitHub Actions into `assets/windows/DungeonForgeLauncher.png` — a PE binary stored with a web-safe extension so previews can host it) with a store-only ZIP payload and a checksummed trailer appended. When double-clicked it:

- Reads its own payload, starts a loopback-only HTTP server and opens the game in an app window using the Microsoft Edge (or Chrome) already installed on Windows 10/11.
- Runs the bundled Phaser runtime completely offline, with no editor, no Dungeon Forge files and no internet connection.
- Includes multiple dungeon floors, enemy AI, bosses, combat, collisions, player movement, inventory (embers and boss relics), sound effects, music, progression and multi-slot save/load.
- Shows a professional title screen: **NEW GAME, CONTINUE GAME, OPTIONS, CREDITS, QUIT GAME**, plus the four-hero picker, mouse/keyboard/gamepad navigation, custom background/logo/font/colours/music/button style and animated selection effects.
- Includes a full options menu: display (windowed, fullscreen, borderless, resolution, VSync), audio (master/music/SFX volume, mute), controls (custom key bindings, sensitivity, controller support) and gameplay (difficulty, auto-save, screen shake, damage numbers), with **APPLY, RESET TO DEFAULT, BACK**. Settings save automatically.
- Saves progress (floor, position, health, inventory, collected embers, defeated enemies, boss state, objectives) in **five manual slots plus an automatic save slot**. In the exported EXE these files live under `%LOCALAPPDATA%\DungeonForgeGames\<Game Name>\data`, requiring no administrator rights.
- Pauses with **ESC** (or the HUD Menu button) and offers **RESUME GAME, SAVE GAME, LOAD GAME, OPTIONS, RETURN TO TITLE, QUIT GAME**.

### Build dependencies

- **Player side (exported game):** no extra runtime is bundled or required — Windows 10/11 with Microsoft Edge (preinstalled) or Chrome is enough. No Node.js, Electron, administrator access or internet connection is needed.
- **Developer side (building the launcher stub):** the stub is compiled once by GitHub Actions with the MSVC C compiler (`cl`) on `windows-latest` and committed to `assets/windows/DungeonForgeLauncher.png` (the PE binary behind a web-safe extension). The exporter fetches that stub and assembles the EXE entirely in the browser. No Electron or Node.js is required on the phone or on the player's PC.
- **CI tests:** GitHub Actions additionally stages a finished build and runs it in headless Chromium via Playwright (`scripts/test-runtime.mjs`), and runs the native launcher's own HTTP/save-API self-test (`scripts/test-launcher.mjs`).

## Playing and building the editor

1. Open `index.html` (or use the Run button in FreeMilk, or launch the Windows desktop app).
2. Pick a hero on the title screen — the **Knight**, the **Wizard** (fireball), the **Elf** (piercing arrow volley) or the **Assassin** (shadow dash). Tap **Edit** to repaint any hero's four-frame sprite in the Sprite Studio.
3. **Play** — run the current level. Movement is WASD or the arrow keys, **Space** attacks, **E** or **Shift** casts the hero's power, and **F** rides a lift or interacts. Touch players drag to move and tap to attack.
4. **Level Builder** — paint, erase, rectangle-fill and flood-fill blocks, place the hero's starting tile with the **Place Hero** tool, stamp enemies, lifts and bosses, and switch between floors 1–10. Set the hit points of every enemy type in the Enemy tool's roster and the life points of every hero type in the Place Hero tool's roster; both are saved with the level. Includes pan, zoom, a minimap and undo/redo.
5. **Sprites** — a 24×24 pixel sprite studio with four animation frames, onion skin, palette tools and custom sprite libraries used by the editor and play mode.
6. **Music** — a 16-step (four-page) chiptune tracker with pulse lead, triangle bass, harmony and noise drums. Save songs and pick a menu theme and a theme for each level.
7. **SFX** — a sound-effect synth with waveform, pitch sweep, vibrato, noise mix, envelope and event assignments.
8. **Export** or **FILE > EXPORT GAME > WINDOWS EXE** — build the standalone Windows game as described above.

### Dungeons, enemies and bosses

- Tiles: fourteen background floors (stone, cave, grass, dirt, sand, snow, ice, wood, brick, marble, carpet, crystal, fungus and bone), water pools, molten lava, walls, doorways, spikes, braziers, crates, animated lift shafts and the exit portal. Play mode adds a dynamic torchlit lighting layer, drifting embers and dust, hit flashes, floating damage numbers and smooth floor transitions.
- Enemies (24×24, four-frame): slime, skeleton, bat, goblin archer, ghost, giant spider, orc brute, necromancer, mimic and fire imp — each with its own attack and behaviour.
- Bosses (48×48, two phases): the Bone Colossus, the Lich Sovereign and the Cinder Dragon. Defeating a level's guardian opens the exit.

## Windows desktop app and browser build

The game maker ships two ways, both keeping the full editor:

- **Browser game (Game Jolt HTML5 build):** a zip of `index.html`, `game.json`, `game-files.json`, `src/`, `styles/`, `vendor/` and `assets/` with `index.html` at the root. GitHub Actions (`.github/workflows/windows-exe.yml`) checks syntax, tests the runtime, packages it as `Dungeon-Forge-HTML5.zip` and publishes it to the `dist` branch and a GitHub release.
- **Windows `.exe`:** a small Tauri (WebView2) wrapper in `desktop/` holding the same full app. The workflow builds a standalone `Dungeon-Forge-Windows.exe` and publishes it alongside the browser zip on the `dist` branch and the GitHub release.

## Project layout

```
index.html              App shell (Phaser is a classic script from vendor/)
game.json               Game metadata
game-files.json         Runtime files copied into exports and releases
styles/main.css         Page and exporter window styling
src/main.js             Phaser game configuration (full maker app, or play-only runtime in a finished export)
src/core/               Tiles, isometric projection, levels, minimaps, enemy and boss AI, pixel renderer, music and SFX engines, UI helpers, runtime settings/saves/storage/native bridge, exporter, EXE assembly and verification, runtime self-test
src/sprites/            Procedural pixel art: heroes, enemies, bosses, palettes and the sprite library
src/scenes/             Menu, Title, Builder, Play, Hud, Result, Options, Pause, SaveLoad, Sprite Studio, Music, SFX and Export scenes
scripts/                Syntax check, finished-game staging, runtime and launcher tests
native/launcher/        C source of the native Windows game launcher stub
assets/windows/         Compiled launcher stub (built by GitHub Actions)
vendor/                 Phaser 4 runtime and icon symbols (with their licenses)
assets/icon.png         App icon
desktop/                Tauri Windows wrapper (src-tauri: Rust shell and config)
.github/workflows/      GitHub Actions build and tests for Windows .exe, launcher stub, browser zip and release
```
