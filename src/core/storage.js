// Persistent key/value storage for the standalone game runtime. Inside the
// exported Windows executable every key becomes a JSON file in the user's
// application data folder (%LOCALAPPDATA%\DungeonForgeGames\<Game Name>\data)
// through the native launcher. In a browser build it falls back to
// localStorage, and the exporter's self-test uses an isolated in-memory map.

import { initNativeBridge, isNativeLauncher, nativeLoad, nativeRemove, nativeSet } from './native.js';

const BROWSER_PREFIX = 'dungeon-forge-runtime-v1:';

let mode = 'browser';
let memory = new Map();

/// Initializes the storage backend once, before the first scene starts.
export async function initRuntimeStorage() {
  if (typeof window !== 'undefined' && window.__DUNGEON_FORGE_TEST_MEMORY__ === true) {
    mode = 'memory';
    memory = new Map();
    return mode;
  }
  const native = await initNativeBridge();
  mode = native ? 'native' : 'browser';
  return mode;
}

export function storageMode() {
  return mode;
}

export function storageUsesNative() {
  return isNativeLauncher();
}

export async function storageGet(key) {
  if (mode === 'memory') {
    return memory.has(key) ? memory.get(key) : null;
  }
  if (mode === 'native') {
    return nativeLoad(key);
  }
  try {
    const raw = localStorage.getItem(BROWSER_PREFIX + key);
    return raw === null ? null : raw;
  } catch (err) {
    return null;
  }
}

export async function storageSet(key, value) {
  const text = String(value ?? '');
  if (mode === 'memory') {
    memory.set(key, text);
    return true;
  }
  if (mode === 'native') {
    return nativeSet(key, text);
  }
  try {
    localStorage.setItem(BROWSER_PREFIX + key, text);
    return true;
  } catch (err) {
    return false;
  }
}

export async function storageRemove(key) {
  if (mode === 'memory') {
    memory.delete(key);
    return true;
  }
  if (mode === 'native') {
    return nativeRemove(key);
  }
  try {
    localStorage.removeItem(BROWSER_PREFIX + key);
    return true;
  } catch (err) {
    return false;
  }
}
