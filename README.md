# Dungeon Forge

Version 0.2.1

A self-contained isometric dungeon builder and action game. Paint up to 128×128-tile floors and stack four of them into one level, drop in ten kinds of enemies and three giant bosses, pick one of four heroes, and play the dungeon right away — on a phone, in the browser or in the Windows desktop app.

Everything runs client-side with no build step and no server. Levels, custom sprites, songs, sound effects and settings are saved locally in `localStorage`.

## Playing and building

1. Open `index.html` (or use the Run button in FreeMilk, or launch the Windows desktop app).
2. Pick a hero on the title screen — the **Knight**, the **Wizard** (fireball), the **Elf** (piercing arrow volley) or the **Assassin** (shadow dash). Tap **Edit** to repaint any hero's four-frame sprite in the Sprite Studio.
3. **Play** — run the current level. Movement is WASD or the arrow keys, **Space** attacks, **E** or **Shift** casts the hero's power, and **F** rides a lift or interacts. Touch players drag to move and tap to attack.
4. **Level Builder** — paint, erase, rectangle-fill and flood-fill blocks, place enemies, lifts and bosses, and switch between floors 1–4. Includes pan, zoom, a minimap and undo/redo.
5. **Sprites** — a 24×24 pixel sprite studio with four animation frames, onion skin, palette tools and custom sprite libraries used by the editor and play mode.
6. **Music** — a 16-step (four-page) chiptune tracker with pulse lead, triangle bass, harmony and noise drums. Save songs and pick a menu theme and a theme for each level.
7. **SFX** — a sound-effect synth with waveform, pitch sweep, vibrato, noise mix, envelope and event assignments.
8. **Export** — builds a Windows standalone app ZIP in the browser with your level, sprites, music, effects and hero baked in, plus an Electron launcher and `.bat` scripts that package a single portable `Dungeon Forge.exe`.

### Dungeons, enemies and bosses

- Tiles: stone and cave floors, water pools, molten lava, walls, doorways, spikes, braziers, crates, animated lift shafts and the exit portal. Play mode adds a dynamic torchlit lighting layer, drifting embers and dust, hit flashes, floating damage numbers and smooth floor transitions.
- Enemies (24×24, four-frame): slime, skeleton, bat, goblin archer, ghost, giant spider, orc brute, necromancer, mimic and fire imp — each with its own attack and behaviour.
- Bosses (48×48, two phases): the Bone Colossus, the Lich Sovereign and the Cinder Dragon. Defeating a level's guardian opens the exit.

## Windows desktop app and browser build

The game ships two ways:

- **Browser game (Game Jolt HTML5 build):** a zip of `index.html`, `game.json`, `game-files.json`, `src/`, `styles/`, `vendor/` and `assets/` with `index.html` at the root. GitHub Actions (`.github/workflows/windows-exe.yml`) packages it as `Dungeon-Forge-HTML5.zip` and publishes it to the `dist` branch, where the Game Jolt HTML5 upload picks it up.
- **Windows `.exe`:** a small Tauri (WebView2) wrapper in `desktop/`. The same workflow builds a standalone `Dungeon-Forge-Windows.exe` and publishes it to the `dist` branch alongside the browser zip, where the Game Jolt desktop upload picks it up.

To build the Windows exe locally, copy `index.html`, `game.json`, `game-files.json`, `src/`, `styles/`, `vendor/` and `assets/` into `desktop/app/`, run `npx tauri icon ../assets/icon.png` from `desktop/`, then `npm install` and `npm run build`; the exe lands in `desktop/src-tauri/target/release/`.

## Project layout

```
index.html              App shell (Phaser is a classic script from vendor/)
game.json               Game metadata
styles/main.css         Page styling
src/main.js             Phaser game configuration
src/core/               Tiles, isometric projection, levels, minimaps, enemy and boss AI, pixel renderer, music and SFX engines, UI helpers
src/sprites/            Procedural pixel art: heroes, enemies, bosses, palettes and the sprite library
src/scenes/             Menu, Builder, Play, Hud, Result, Sprite Studio, Music and SFX scenes
vendor/                 Phaser 4 runtime and icon symbols (with their licenses)
assets/icon.png         App icon
desktop/                Tauri Windows wrapper (src-tauri: Rust shell and config)
.github/workflows/      GitHub Actions build that produces the Windows .exe and browser HTML5 zip
```
