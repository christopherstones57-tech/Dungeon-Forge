// Finished-game mode. A product exported for Windows, or staged for a release
// (Windows exe / browser build), carries its content in
// window.DUNGEON_FORGE_EXPORT with finished: true. In that mode the game boots
// to the title screen, runs only the play scenes and reads every piece of
// content straight from the baked payload, so nothing can be edited or lost.

export const FINISHED_GAME_NAME = 'Dungeon Forge';
export const GAME_VERSION = '0.7.0';

/// The baked export payload on window, or null when this is the editor app.
export function exportPayload() {
  if (typeof window === 'undefined') return null;
  const data = window.DUNGEON_FORGE_EXPORT;
  return data && typeof data === 'object' ? data : null;
}

/// True when this build is a locked, finished game rather than the editor.
export function isFinishedGame() {
  const data = exportPayload();
  return !!(data && data.finished === true);
}

/// A field of the baked payload in finished mode; undefined in the editor.
export function finishedField(name) {
  if (!isFinishedGame()) return undefined;
  return exportPayload()[name];
}

/// The name shown on the finished game's start screen.
export function finishedGameName() {
  const data = exportPayload();
  const name = data && typeof data.gameName === 'string' ? data.gameName.trim() : '';
  return name || FINISHED_GAME_NAME;
}

/// The version shown on the app's title and start screens. Finished games use
/// the version baked into their export, falling back to the runtime version.
export function finishedVersion() {
  const data = exportPayload();
  const version = data && typeof data.version === 'string' ? data.version.trim() : '';
  return version || GAME_VERSION;
}

/// Optional descriptive metadata baked into an exported game.
export function finishedMeta() {
  const data = exportPayload() || {};
  const pick = (name, max) => {
    const value = typeof data[name] === 'string' ? data[name].trim() : '';
    return value.slice(0, max);
  };
  return {
    gameName: finishedGameName(),
    version: finishedVersion(),
    developer: pick('developer', 80),
    description: pick('description', 600),
    slug: pick('slug', 64)
  };
}
