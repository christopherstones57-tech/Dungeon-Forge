// Seeds localStorage from the export-data.js file baked into an exported game.
// Runs once on boot; when the app is opened normally (no export global) it does
// nothing, and when a freshly exported build has a new seed it replaces the
// stored level, sprites, music, effects and hero with the exported content.

export const EXPORT_SEED_KEY = 'dungeon-forge-export-seed-v1';

const KEYS = {
  level: 'dungeon-forge-level-v1',
  sprites: 'dungeon-forge-sprites-v1',
  music: 'dungeon-forge-music-v1',
  sfx: 'dungeon-forge-sfx-v1',
  hero: 'dungeon-forge-hero-v1'
};

export function applyExportData() {
  try {
    const data = typeof window !== 'undefined' ? window.DUNGEON_FORGE_EXPORT : null;
    if (!data || typeof data !== 'object') return false;
    const seed = String(data.seed || '');
    if (!seed) return false;
    if (localStorage.getItem(EXPORT_SEED_KEY) === seed) return false;
    for (const [field, key] of Object.entries(KEYS)) {
      if (data[field] === undefined || data[field] === null) continue;
      localStorage.setItem(key, typeof data[field] === 'string' ? data[field] : JSON.stringify(data[field]));
    }
    localStorage.setItem(EXPORT_SEED_KEY, seed);
    return true;
  } catch (err) {
    return false;
  }
}
