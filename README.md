# Dungeon Forge

Version 0.5.0

A self-contained isometric dungeon builder and action game. Paint up to 128×128-tile floors and stack up to ten of them into one level, drop in ten kinds of enemies and three giant bosses, pick one of four heroes, and play the dungeon right away — on a phone, in the browser or in the Windows desktop app.

Everything runs client-side with no build step and no server. Levels, custom sprites, songs, sound effects and settings are saved locally in `localStorage`.

## The game maker and finished exports

The app itself — the source, the FreeMilk preview, and both release downloads (Windows exe and browser build) — is the complete **game maker**: menu, Level Builder, Sprites, Music, SFX, Play and Export.

Only the ZIP produced by **Export** is a **finished game** — the locked product you turn into the standalone Windows exe:

- It opens on a start screen showing the game's name and version, a **Choose Your Hero** picker with all four heroes' sprites and powers, and **PRESS START TO PLAY** (any key, tap, click or gamepad button outside the picker starts; 1–4, arrow keys or the D-pad choose a hero).
- The starter hero baked into `export-data.js` is selected by default. Picking another hero changes the diorama and every run in that session — the choice is kept in memory and never written to storage, so the content stays locked.
- Only Boot, Start, Play, HUD and Result are registered; the Level Builder, Sprite Studio, Music, SFX and Export screens are gone, and the in-game top-right button returns to the title screen.
- The level, sprites, songs, sound effects and starter hero are baked into `export-data.js` and read directly, never loaded from or written to `localStorage`, so the content cannot be edited.
- The app version is shown on the title/start screen, the Export panel and the window's release metadata.
- `scripts/stage-finished.mjs <folder>` can stage this finished mode locally for previewing or testing.

## Playing and building

1. Open `index.html` (or use the Run button in FreeMilk, or launch the Windows desktop app).
2. Pick a hero on the title screen — the **Knight**, the **Wizard** (fireball), the **Elf** (piercing arrow volley) or the **Assassin** (shadow dash). Tap **Edit** to repaint any hero's four-frame sprite in the Sprite Studio.
3. **Play** — run the current level. Movement is WASD or the arrow keys, **Space** attacks, **E** or **Shift** casts the hero's power, and **F** rides a lift or interacts. Touch players drag to move and tap to attack.
4. **Level Builder** — paint, erase, rectangle-fill and flood-fill blocks, place the hero's starting tile with the **Place Hero** tool, stamp enemies, lifts and bosses, and switch between floors 1–10. Includes pan, zoom, a minimap and undo/redo.
5. **Sprites** — a 24×24 pixel sprite studio with four animation frames, onion skin, palette tools and custom sprite libraries used by the editor and play mode.
6. **Music** — a 16-step (four-page) chiptune tracker with pulse lead, triangle bass, harmony and noise drums. Save songs and pick a menu theme and a theme for each level.
7. **SFX** — a sound-effect synth with waveform, pitch sweep, vibrato, noise mix, envelope and event assignments.
8. **Export** — builds a Windows standalone app ZIP in the browser with your level, sprites, music, effects and starter hero baked in, plus an Electron launcher and `.bat` scripts that package a single portable `Dungeon Forge.exe`. The exported ZIP is a finished game: it boots to the start screen with the game's name, version, hero picker and PRESS START TO PLAY, with no builder or studios.

### Dungeons, enemies and bosses

- Tiles: fourteen background floors (stone, cave, grass, dirt, sand, snow, ice, wood, brick, marble, carpet, crystal, fungus and bone), water pools, molten lava, walls, doorways, spikes, braziers, crates, animated lift shafts and the exit portal. Play mode adds a dynamic torchlit lighting layer, drifting embers and dust, hit flashes, floating damage numbers and smooth floor transitions.
- Enemies (24×24, four-frame): slime, skeleton, bat, goblin archer, ghost, giant spider, orc brute, necromancer, mimic and fire imp — each with its own attack and behaviour.
- Bosses (48×48, two phases): the Bone Colossus, the Lich Sovereign and the Cinder Dragon. Defeating a level's guardian opens the exit.

## Windows desktop app and browser build

The game ships two ways, both keeping the full game maker:

- **Browser game (Game Jolt HTML5 build):** a zip of `index.html`, `game.json`, `game-files.json`, `src/`, `styles/`, `vendor/` and `assets/` with `index.html` at the root. GitHub Actions (`.github/workflows/windows-exe.yml`) checks syntax, packages it as `Dungeon-Forge-HTML5.zip` and publishes it to the `dist` branch and a GitHub release.
- **Windows `.exe`:** a small Tauri (WebView2) wrapper in `desktop/` holding the same full app. The workflow builds a standalone `Dungeon-Forge-Windows.exe` and publishes it alongside the browser zip on the `dist` branch and the GitHub release.

To build the Windows exe locally, copy `index.html`, `game.json`, `game-files.json`, `src/`, `styles/`, `vendor/` and `assets/` into `desktop/app/`, run `npx tauri icon ../assets/icon.png` from `desktop/`, then `npm install` and `npm run build`; the exe lands in `desktop/src-tauri/target/release/`.

## Project layout

```
index.html              App shell (Phaser is a classic script from vendor/)
game.json               Game metadata
game-files.json         Runtime files copied into exports and releases
styles/main.css         Page styling
src/main.js             Phaser game configuration (full maker app, or play-only scenes in a finished export)
src/core/               Tiles, isometric projection, levels, minimaps, enemy and boss AI, pixel renderer, music and SFX engines, UI helpers and finished-mode helpers
src/sprites/            Procedural pixel art: heroes, enemies, bosses, palettes and the sprite library
src/scenes/             Menu, Start, Builder, Play, Hud, Result, Sprite Studio, Music, SFX and Export scenes
scripts/                Finished-game staging and syntax-check scripts
vendor/                 Phaser 4 runtime and icon symbols (with their licenses)
assets/icon.png         App icon
desktop/                Tauri Windows wrapper (src-tauri: Rust shell and config)
.github/workflows/      GitHub Actions build that produces the Windows .exe, browser HTML5 zip and GitHub release
```
