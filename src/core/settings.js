// Player options for the standalone game runtime: display, audio, controls and
// gameplay preferences. Settings are sanitized on load, saved automatically
// whenever they change, and applied live to the audio engines and renderer.

import { storageGet, storageSet } from './storage.js';
import { setMusicVolume } from './music.js';
import { setSfxVolume } from './sfx.js';

export const SETTINGS_KEY = 'settings';
export const RESOLUTIONS = ['1280x720', '1280x800', '1366x768', '1600x900', '1920x1080'];
export const DISPLAY_MODES = [
  { id: 'windowed', label: 'Windowed' },
  { id: 'fullscreen', label: 'Fullscreen' },
  { id: 'borderless', label: 'Borderless' }
];
export const DIFFICULTIES = [
  { id: 'easy', label: 'Easy' },
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Hard' }
];
export const KEY_ACTIONS = [
  { id: 'moveUp', label: 'Move Up' },
  { id: 'moveDown', label: 'Move Down' },
  { id: 'moveLeft', label: 'Move Left' },
  { id: 'moveRight', label: 'Move Right' },
  { id: 'attack', label: 'Attack' },
  { id: 'power', label: 'Power' },
  { id: 'interact', label: 'Interact' }
];

export function defaultBindings() {
  return {
    moveUp: 'KeyW',
    moveDown: 'KeyS',
    moveLeft: 'KeyA',
    moveRight: 'KeyD',
    attack: 'Space',
    power: 'KeyE',
    interact: 'KeyF'
  };
}

export function defaultSettings() {
  return {
    version: 1,
    display: { mode: 'windowed', resolution: '1280x800', vsync: true, borderless: false },
    audio: { master: 0.85, music: 0.7, sfx: 0.85, mute: false },
    controls: {
      bindings: defaultBindings(),
      mouseSensitivity: 1,
      controller: true
    },
    gameplay: {
      difficulty: 'normal',
      autosave: true,
      screenShake: true,
      damageNumbers: true
    }
  };
}

let current = defaultSettings();
let loaded = false;
const listeners = new Set();

function clamp(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function bool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

/// Cleans any loaded or imported settings object, filling gaps with defaults.
export function sanitizeSettings(raw) {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object') return base;

  const d = raw.display && typeof raw.display === 'object' ? raw.display : {};
  base.display.mode = DISPLAY_MODES.some((m) => m.id === d.mode) ? d.mode : base.display.mode;
  base.display.resolution = RESOLUTIONS.includes(d.resolution) ? d.resolution : base.display.resolution;
  base.display.vsync = bool(d.vsync, base.display.vsync);
  base.display.borderless = bool(d.borderless, base.display.borderless);

  const a = raw.audio && typeof raw.audio === 'object' ? raw.audio : {};
  base.audio.master = clamp(a.master, 0, 1, base.audio.master);
  base.audio.music = clamp(a.music, 0, 1, base.audio.music);
  base.audio.sfx = clamp(a.sfx, 0, 1, base.audio.sfx);
  base.audio.mute = bool(a.mute, base.audio.mute);

  const c = raw.controls && typeof raw.controls === 'object' ? raw.controls : {};
  const b = c.bindings && typeof c.bindings === 'object' ? c.bindings : {};
  for (const action of KEY_ACTIONS) {
    const code = b[action.id];
    base.controls.bindings[action.id] =
      typeof code === 'string' && code.length > 0 && code.length <= 32 ? code : base.controls.bindings[action.id];
  }
  base.controls.mouseSensitivity = clamp(c.mouseSensitivity, 0.3, 2.5, base.controls.mouseSensitivity);
  base.controls.controller = bool(c.controller, base.controls.controller);

  const g = raw.gameplay && typeof raw.gameplay === 'object' ? raw.gameplay : {};
  base.gameplay.difficulty = DIFFICULTIES.some((x) => x.id === g.difficulty)
    ? g.difficulty
    : base.gameplay.difficulty;
  base.gameplay.autosave = bool(g.autosave, base.gameplay.autosave);
  base.gameplay.screenShake = bool(g.screenShake, base.gameplay.screenShake);
  base.gameplay.damageNumbers = bool(g.damageNumbers, base.gameplay.damageNumbers);

  return base;
}

export async function initSettings() {
  let raw = null;
  try {
    const text = await storageGet(SETTINGS_KEY);
    if (text) raw = JSON.parse(text);
  } catch (err) {
    raw = null;
  }
  current = sanitizeSettings(raw);
  loaded = true;
  applyAudioSettings();
  applyRendererSettings();
  return current;
}

export function areSettingsLoaded() {
  return loaded;
}

export function getSettings() {
  return current;
}

export function onSettingsChange(handler) {
  listeners.add(handler);
  return () => listeners.delete(handler);
}

function notify() {
  for (const handler of [...listeners]) {
    try {
      handler(current);
    } catch (err) {
      // A listener must never break the options screen.
    }
  }
}

/// Persists the current settings. Called automatically whenever the options
/// menu changes a value, so preferences survive closing the game.
export async function persistSettings() {
  try {
    return await storageSet(SETTINGS_KEY, JSON.stringify(current));
  } catch (err) {
    return false;
  }
}

/// Replaces the live settings object (sanitized), saves it and applies audio
/// and renderer preferences. Returns the stored settings.
export async function commitSettings(next, { applyDisplay = false, userGesture = false } = {}) {
  current = sanitizeSettings(next);
  await persistSettings();
  applyAudioSettings();
  applyRendererSettings();
  if (applyDisplay) applyDisplaySettings({ userGesture });
  notify();
  return current;
}

export async function resetSettings(options = {}) {
  return commitSettings(defaultSettings(), { applyDisplay: true, userGesture: true, ...options });
}

// --- Live application --------------------------------------------------------

export function applyAudioSettings() {
  const a = current.audio;
  const master = a.mute ? 0 : a.master;
  setMusicVolume(master * a.music);
  setSfxVolume(master * a.sfx);
}

export function applyRendererSettings() {
  try {
    if (typeof window !== 'undefined' && window.game && window.game.loop) {
      // Turning VSync off forces Phaser's timed loop instead of requestAnimationFrame.
      window.game.loop.forceSetTimeOut = !current.display.vsync;
    }
  } catch (err) {
    // Renderer preference is best-effort across browsers.
  }
}

/// Applies window mode, resolution and VSync. Fullscreen requests need a user
/// gesture, so callers pass userGesture: true from a click or key press.
export function applyDisplaySettings({ userGesture = false } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const d = current.display;
  const wantFullscreen = d.mode === 'fullscreen' || d.mode === 'borderless';
  try {
    if (wantFullscreen) {
      if (!document.fullscreenElement && userGesture && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    } else if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  } catch (err) {
    // Fullscreen API can be missing in some in-app browsers.
  }
  if (d.mode === 'windowed') {
    const [w, h] = String(d.resolution).split('x').map((n) => parseInt(n, 10));
    if (Number.isFinite(w) && Number.isFinite(h)) {
      try {
        // Works in the exported app window and in tabs opened by a script.
        window.resizeTo(Math.max(640, w), Math.max(420, h));
      } catch (err) {
        // Browsers may ignore resizeTo for normal tabs; the canvas still fills the window.
      }
    }
  }
  applyRendererSettings();
}

/// Enters fullscreen on the player's first gesture when a fullscreen mode was
/// saved from a previous session (browsers require a user gesture).
export function armFullscreenOnGesture() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (current.display.mode !== 'fullscreen' && current.display.mode !== 'borderless') return;
  const trigger = () => {
    window.removeEventListener('pointerdown', trigger, true);
    window.removeEventListener('keydown', trigger, true);
    if (!document.fullscreenElement) applyDisplaySettings({ userGesture: true });
  };
  window.addEventListener('pointerdown', trigger, true);
  window.addEventListener('keydown', trigger, true);
}

// --- Labels and helpers ------------------------------------------------------

export function keyLabel(code) {
  if (!code) return '—';
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  if (code.startsWith('Numpad') && code.length === 7) return `Num ${code.slice(6)}`;
  const map = {
    Space: 'Space',
    Enter: 'Enter',
    NumpadEnter: 'Num Enter',
    Escape: 'Esc',
    Backspace: 'Backspace',
    Tab: 'Tab',
    ShiftLeft: 'L-Shift',
    ShiftRight: 'R-Shift',
    ControlLeft: 'L-Ctrl',
    ControlRight: 'R-Ctrl',
    AltLeft: 'L-Alt',
    AltRight: 'R-Alt',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Comma: ',',
    Period: '.',
    Slash: '/',
    Semicolon: ';',
    Quote: "'",
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Minus: '-',
    Equal: '=',
    Backquote: '`'
  };
  return map[code] || code;
}

export function difficultyLabel(id) {
  const def = DIFFICULTIES.find((d) => d.id === id);
  return def ? def.label : 'Normal';
}
