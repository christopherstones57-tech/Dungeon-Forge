// Multi-slot save system for the standalone game runtime. Five manual slots
// plus an automatic save slot are stored through storage.js: JSON files in the
// Windows user application data folder in the exported executable, or
// localStorage in the browser build.

import { storageGet, storageRemove, storageSet } from './storage.js';

export const AUTO_SLOT = 0;
export const MANUAL_SLOT_COUNT = 5;
export const SAVE_VERSION = 1;
const INDEX_KEY = 'saves-index';

let index = { version: 1, slots: {} };

function slotStorageKey(slot) {
  return `save-slot-${slot}`;
}

export function slotLabel(slot) {
  if (slot === AUTO_SLOT) return 'Auto Save';
  return `Slot ${slot}`;
}

export async function initSaves() {
  let raw = null;
  try {
    raw = JSON.parse((await storageGet(INDEX_KEY)) || 'null');
  } catch (err) {
    raw = null;
  }
  index = { version: 1, slots: {} };
  if (raw && typeof raw === 'object' && raw.slots && typeof raw.slots === 'object') {
    for (const [key, entry] of Object.entries(raw.slots)) {
      const slot = Number(key);
      if (!Number.isInteger(slot) || slot < 0 || slot > MANUAL_SLOT_COUNT) continue;
      if (!entry || typeof entry !== 'object') continue;
      index.slots[String(slot)] = entry;
    }
  }
  return index;
}

export function getSaveIndex() {
  return index;
}

export function getSlotInfo(slot) {
  const entry = index.slots[String(slot)];
  return entry || null;
}

export function listSlots() {
  const out = [];
  for (let slot = 0; slot <= MANUAL_SLOT_COUNT; slot++) {
    out.push({ slot, info: getSlotInfo(slot) });
  }
  return out;
}

export function hasAnySave() {
  return Object.keys(index.slots).length > 0;
}

/// The most recently written save, for the title screen's Continue Game.
export function getLatestSaveEntry() {
  let best = null;
  for (const entry of Object.values(index.slots)) {
    if (!entry || typeof entry !== 'object') continue;
    if (!best || (entry.savedAt || 0) > (best.savedAt || 0)) best = entry;
  }
  return best;
}

function makeMeta(info) {
  return {
    gameName: info?.gameName || '',
    heroId: info?.heroId || 'knight',
    heroName: info?.heroName || 'Hero',
    floorIndex: info?.floorIndex || 0,
    floorCount: info?.floorCount || 1,
    health: info?.health ?? 0,
    maxHealth: info?.maxHealth ?? 0,
    gold: info?.gold ?? 0,
    relics: info?.relics ?? 0,
    defeated: info?.defeated ?? 0,
    elapsed: info?.elapsed ?? 0,
    difficulty: info?.difficulty || 'normal'
  };
}

export async function saveGameSlot(slot, state, info = {}) {
  if (!Number.isInteger(slot) || slot < 0 || slot > MANUAL_SLOT_COUNT) {
    throw new Error('Invalid save slot');
  }
  const savedAt = Date.now();
  const meta = makeMeta({ ...info, elapsed: state?.elapsed ?? info.elapsed ?? 0 });
  const record = {
    version: SAVE_VERSION,
    savedAt,
    meta,
    state: {
      ...state,
      savedAt
    }
  };
  const ok = await storageSet(slotStorageKey(slot), JSON.stringify(record));
  if (!ok) throw new Error('Could not write the save file');
  index.slots[String(slot)] = { slot, savedAt, meta };
  await storageSet(INDEX_KEY, JSON.stringify(index));
  return record;
}

export async function loadGameSlot(slot) {
  try {
    const raw = await storageGet(slotStorageKey(slot));
    if (!raw) return null;
    const record = JSON.parse(raw);
    if (!record || typeof record !== 'object' || !record.state) return null;
    return record;
  } catch (err) {
    return null;
  }
}

export async function deleteGameSlot(slot) {
  await storageRemove(slotStorageKey(slot));
  delete index.slots[String(slot)];
  await storageSet(INDEX_KEY, JSON.stringify(index));
  return true;
}

export async function autoSave(state, info) {
  try {
    return await saveGameSlot(AUTO_SLOT, state, info);
  } catch (err) {
    return null;
  }
}

export function formatPlayTime(ms) {
  const total = Math.max(0, Math.floor((ms || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatSaveDate(timestamp) {
  if (!timestamp) return '';
  try {
    const d = new Date(timestamp);
    const y = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${y}-${mo}-${da} ${hh}:${mm}`;
  } catch (err) {
    return '';
  }
}
