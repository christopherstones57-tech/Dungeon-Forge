// Sound effects: named event hooks, a small Web Audio synthesiser and the local
// effect library behind the SFX maker. Gameplay fires events through playSfx()
// and each event plays the effect assigned to it. Every sound is generated in
// code — an oscillator with a pitch sweep and optional vibrato, layered with
// filtered noise through an ADSR volume envelope — and the library lives in
// localStorage under SFX_KEY so an exported game can embed it as-is.

import { isFinishedGame, finishedField } from './finished.js';

export const SFX_KEY = 'dungeon-forge-sfx-v1';
export const EFFECT_NAME_MAX = 20;

export const SFX_EVENTS = [
  'sword-swing',
  'staff-swing',
  'blade-swing',
  'dagger-swing',
  'wizard-cast',
  'fireball-burst',
  'elf-volley',
  'assassin-dash',
  'assassin-strike',
  'hit',
  'hurt',
  'game-over',
  'portal',
  'pickup',
  'enemy-attack',
  'enemy-shoot',
  'enemy-defeat',
  'enemy-charge',
  'enemy-summon',
  'enemy-explode',
  'enemy-web',
  'enemy-awaken',
  'lift-ride',
  'boss-roar'
];

export const SFX_EVENT_LABELS = {
  'sword-swing': 'Sword Swing',
  'staff-swing': 'Staff Swing',
  'blade-swing': 'Blade Swing',
  'dagger-swing': 'Dagger Swing',
  'wizard-cast': 'Power Cast',
  'fireball-burst': 'Fireball Burst',
  'elf-volley': 'Arrow Volley',
  'assassin-dash': 'Shadow Dash',
  'assassin-strike': 'Shadow Strike',
  hit: 'Hit',
  hurt: 'Hurt',
  'game-over': 'Game Over',
  portal: 'Portal',
  pickup: 'Pickup',
  'enemy-attack': 'Enemy Attack',
  'enemy-shoot': 'Enemy Shot',
  'enemy-defeat': 'Enemy Defeat',
  'enemy-charge': 'Enemy Charge',
  'enemy-summon': 'Enemy Summon',
  'enemy-explode': 'Explosion',
  'enemy-web': 'Web Shot',
  'enemy-awaken': 'Enemy Awaken',
  'lift-ride': 'Lift Ride',
  'boss-roar': 'Boss Roar'
};

export const WAVEFORMS = [
  { id: 'sine', label: 'Sine' },
  { id: 'triangle', label: 'Tri' },
  { id: 'square', label: 'Square' },
  { id: 'sawtooth', label: 'Saw' },
  { id: 'pulse', label: 'Pulse' }
];

// Ranges shared by the synthesiser and the maker's sliders. Pitch sliders are
// logarithmic so low notes get as much travel as high ones.
export const EFFECT_LIMITS = {
  startPitch: { min: 60, max: 1600, step: 10, log: true },
  endPitch: { min: 40, max: 2000, step: 10, log: true },
  duration: { min: 0.06, max: 1.6, step: 0.01 },
  vibratoDepth: { min: 0, max: 1, step: 0.02 },
  vibratoRate: { min: 0, max: 20, step: 0.5 },
  noiseMix: { min: 0, max: 1, step: 0.02 },
  attack: { min: 0, max: 0.5, step: 0.005 },
  decay: { min: 0, max: 0.8, step: 0.01 },
  sustain: { min: 0, max: 1, step: 0.02 },
  release: { min: 0, max: 1, step: 0.01 }
};

export function clampEffectValue(key, value) {
  const def = EFFECT_LIMITS[key];
  if (!def) return value;
  const n = Number(value);
  const v = Number.isFinite(n) ? n : def.min;
  return Math.max(def.min, Math.min(def.max, v));
}

/// Clamps a value to its range and snaps it to the control's step.
export function snapEffectValue(key, value) {
  const def = EFFECT_LIMITS[key];
  if (!def) return value;
  const v = clampEffectValue(key, value);
  const snapped = Math.round(v / def.step) * def.step;
  return Number(clampEffectValue(key, snapped).toFixed(3));
}

export function clampEffectName(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, EFFECT_NAME_MAX);
}

// --- Effects and the local library ------------------------------------------

export function makeEffectId() {
  return `fx${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export function defaultEffect(name = 'New Effect') {
  return {
    id: makeEffectId(),
    name: clampEffectName(name) || 'New Effect',
    wave: 'square',
    startPitch: 520,
    endPitch: 220,
    duration: 0.25,
    vibratoDepth: 0,
    vibratoRate: 6,
    noiseMix: 0.15,
    attack: 0.005,
    decay: 0.06,
    sustain: 0.45,
    release: 0.1
  };
}

export function decodeEffect(data) {
  const fx = defaultEffect();
  if (!data || typeof data !== 'object') return fx;
  if (typeof data.id === 'string' && data.id) fx.id = data.id;
  if (typeof data.name === 'string') {
    const name = clampEffectName(data.name);
    if (name) fx.name = name;
  }
  if (WAVEFORMS.some((w) => w.id === data.wave)) fx.wave = data.wave;
  for (const key of Object.keys(EFFECT_LIMITS)) {
    const raw = data[key];
    if (raw !== undefined && raw !== null && Number.isFinite(Number(raw))) {
      fx[key] = snapEffectValue(key, Number(raw));
    }
  }
  return fx;
}

function builtinEffect(id, name, params) {
  const fx = { ...defaultEffect(name), id };
  for (const [key, value] of Object.entries(params)) {
    if (key === 'wave') {
      if (WAVEFORMS.some((w) => w.id === value)) fx.wave = value;
    } else if (EFFECT_LIMITS[key]) {
      fx[key] = snapEffectValue(key, value);
    }
  }
  return fx;
}

// Starter effects: one sensible sound for each kind of game event, so the game
// makes noise from the first run and the maker opens with something to edit.
const STARTER_EFFECTS = [
  ['fx-sword-slash', 'Sword Slash', { wave: 'sawtooth', startPitch: 820, endPitch: 230, duration: 0.2, noiseMix: 0.4, attack: 0.003, decay: 0.06, sustain: 0.35, release: 0.1 }],
  ['fx-staff-swish', 'Staff Swish', { wave: 'sine', startPitch: 320, endPitch: 80, duration: 0.24, vibratoDepth: 0.1, vibratoRate: 8, noiseMix: 0.35, attack: 0.008, decay: 0.07, sustain: 0.3, release: 0.12 }],
  ['fx-dagger-flick', 'Dagger Flick', { wave: 'square', startPitch: 1600, endPitch: 650, duration: 0.11, noiseMix: 0.25, attack: 0.001, decay: 0.03, sustain: 0.25, release: 0.07 }],
  ['fx-magic-cast', 'Magic Cast', { wave: 'sine', startPitch: 260, endPitch: 900, duration: 0.34, vibratoDepth: 0.25, vibratoRate: 9, noiseMix: 0.08, attack: 0.01, decay: 0.08, sustain: 0.6, release: 0.16 }],
  ['fx-fire-burst', 'Fire Burst', { wave: 'sawtooth', startPitch: 240, endPitch: 50, duration: 0.4, noiseMix: 0.7, attack: 0.002, decay: 0.12, sustain: 0.25, release: 0.2 }],
  ['fx-arrow-volley', 'Arrow Volley', { wave: 'triangle', startPitch: 1500, endPitch: 700, duration: 0.14, noiseMix: 0.3, attack: 0.001, decay: 0.04, sustain: 0.2, release: 0.07 }],
  ['fx-shadow-dash', 'Shadow Dash', { wave: 'sine', startPitch: 170, endPitch: 460, duration: 0.24, noiseMix: 0.55, attack: 0.02, decay: 0.06, sustain: 0.4, release: 0.1 }],
  ['fx-impact', 'Impact', { wave: 'square', startPitch: 180, endPitch: 70, duration: 0.14, noiseMix: 0.6, attack: 0.001, decay: 0.05, sustain: 0.2, release: 0.06 }],
  ['fx-ouch', 'Ouch', { wave: 'sawtooth', startPitch: 360, endPitch: 120, duration: 0.3, vibratoDepth: 0.2, vibratoRate: 11, noiseMix: 0.2, attack: 0.004, decay: 0.08, sustain: 0.45, release: 0.12 }],
  ['fx-enemy-defeat', 'Enemy Defeat', { wave: 'triangle', startPitch: 430, endPitch: 90, duration: 0.36, noiseMix: 0.4, attack: 0.004, decay: 0.1, sustain: 0.3, release: 0.16 }],
  ['fx-monster-growl', 'Monster Growl', { wave: 'sawtooth', startPitch: 150, endPitch: 85, duration: 0.38, vibratoDepth: 0.3, vibratoRate: 13, noiseMix: 0.45, attack: 0.015, decay: 0.1, sustain: 0.5, release: 0.14 }],
  ['fx-enemy-shot', 'Enemy Shot', { wave: 'square', startPitch: 900, endPitch: 350, duration: 0.16, noiseMix: 0.15, attack: 0.002, decay: 0.05, sustain: 0.3, release: 0.07 }],
  ['fx-enemy-charge', 'Enemy Charge', { wave: 'sawtooth', startPitch: 110, endPitch: 250, duration: 0.44, noiseMix: 0.35, attack: 0.02, decay: 0.1, sustain: 0.6, release: 0.12 }],
  ['fx-explosion', 'Explosion', { wave: 'sawtooth', startPitch: 160, endPitch: 40, duration: 0.56, noiseMix: 0.85, attack: 0.002, decay: 0.18, sustain: 0.2, release: 0.3 }],
  ['fx-web-shot', 'Web Shot', { wave: 'triangle', startPitch: 640, endPitch: 300, duration: 0.22, vibratoDepth: 0.15, vibratoRate: 16, noiseMix: 0.35, attack: 0.005, decay: 0.06, sustain: 0.35, release: 0.1 }],
  ['fx-lift-ride', 'Lift Ride', { wave: 'triangle', startPitch: 130, endPitch: 270, duration: 0.8, vibratoDepth: 0.1, vibratoRate: 4, noiseMix: 0.12, attack: 0.05, decay: 0.2, sustain: 0.7, release: 0.25 }],
  ['fx-pickup', 'Pickup', { wave: 'sine', startPitch: 660, endPitch: 1320, duration: 0.22, noiseMix: 0, attack: 0.002, decay: 0.06, sustain: 0.5, release: 0.1 }],
  ['fx-portal', 'Portal', { wave: 'sine', startPitch: 220, endPitch: 990, duration: 0.75, vibratoDepth: 0.3, vibratoRate: 7, noiseMix: 0.15, attack: 0.03, decay: 0.15, sustain: 0.65, release: 0.3 }],
  ['fx-boss-roar', 'Boss Roar', { wave: 'sawtooth', startPitch: 95, endPitch: 60, duration: 1.1, vibratoDepth: 0.45, vibratoRate: 16, noiseMix: 0.55, attack: 0.05, decay: 0.25, sustain: 0.6, release: 0.4 }],
  ['fx-game-over', 'Game Over', { wave: 'sawtooth', startPitch: 330, endPitch: 82, duration: 1.0, vibratoDepth: 0.2, vibratoRate: 5, noiseMix: 0.05, attack: 0.02, decay: 0.25, sustain: 0.5, release: 0.4 }]
];

const DEFAULT_ASSIGNMENTS = {
  'sword-swing': 'fx-sword-slash',
  'staff-swing': 'fx-staff-swish',
  'blade-swing': 'fx-sword-slash',
  'dagger-swing': 'fx-dagger-flick',
  'wizard-cast': 'fx-magic-cast',
  'fireball-burst': 'fx-fire-burst',
  'elf-volley': 'fx-arrow-volley',
  'assassin-dash': 'fx-shadow-dash',
  'assassin-strike': 'fx-impact',
  hit: 'fx-impact',
  hurt: 'fx-ouch',
  'game-over': 'fx-game-over',
  portal: 'fx-portal',
  pickup: 'fx-pickup',
  'enemy-attack': 'fx-monster-growl',
  'enemy-shoot': 'fx-enemy-shot',
  'enemy-defeat': 'fx-enemy-defeat',
  'enemy-charge': 'fx-enemy-charge',
  'enemy-summon': 'fx-monster-growl',
  'enemy-explode': 'fx-explosion',
  'enemy-web': 'fx-web-shot',
  'enemy-awaken': 'fx-monster-growl',
  'lift-ride': 'fx-lift-ride',
  'boss-roar': 'fx-boss-roar'
};

export function starterSfxLibrary() {
  return {
    version: 1,
    effects: STARTER_EFFECTS.map(([id, name, params]) => builtinEffect(id, name, params)),
    assignments: { ...DEFAULT_ASSIGNMENTS }
  };
}

export function nextEffectName(library) {
  const used = new Set((library?.effects || []).map((fx) => fx.name));
  let n = 1;
  while (used.has(`Effect ${n}`)) n++;
  return `Effect ${n}`;
}

let cachedLibrary = null;

function libraryFromData(data) {
  const effects = [];
  const seen = new Set();
  if (Array.isArray(data?.effects)) {
    for (const entry of data.effects) {
      const fx = decodeEffect(entry);
      if (seen.has(fx.id)) fx.id = makeEffectId();
      seen.add(fx.id);
      effects.push(fx);
    }
  }
  if (!effects.length) return null;
  const assignments = {};
  for (const event of SFX_EVENTS) {
    const id = data?.assignments?.[event];
    assignments[event] = typeof id === 'string' && seen.has(id) ? id : null;
  }
  return { version: 1, effects, assignments };
}

export function loadSfxLibrary() {
  if (cachedLibrary) return cachedLibrary;
  // A finished game reads its baked effects, never an editable local save.
  if (isFinishedGame()) {
    try {
      const lib = libraryFromData(finishedField('sfx'));
      if (lib) {
        cachedLibrary = lib;
        return cachedLibrary;
      }
    } catch (err) {
      // Fall through to the starter set.
    }
    cachedLibrary = starterSfxLibrary();
    return cachedLibrary;
  }
  try {
    const raw = localStorage.getItem(SFX_KEY);
    if (raw) {
      const lib = libraryFromData(JSON.parse(raw));
      if (lib) {
        cachedLibrary = lib;
        return cachedLibrary;
      }
    }
  } catch (err) {
    // Private browsing or a corrupt save: fall back to the built-in starter set.
  }
  cachedLibrary = starterSfxLibrary();
  return cachedLibrary;
}

/// The plain JSON form of the SFX library, ready to store or embed in an
/// exported game.
export function sfxLibraryData(lib) {
  return {
    version: 1,
    effects: (lib?.effects || []).map((fx) => ({
      id: fx.id,
      name: fx.name,
      wave: fx.wave,
      startPitch: fx.startPitch,
      endPitch: fx.endPitch,
      duration: fx.duration,
      vibratoDepth: fx.vibratoDepth,
      vibratoRate: fx.vibratoRate,
      noiseMix: fx.noiseMix,
      attack: fx.attack,
      decay: fx.decay,
      sustain: fx.sustain,
      release: fx.release
    })),
    assignments: Object.fromEntries(SFX_EVENTS.map((event) => [event, lib?.assignments?.[event] || null]))
  };
}

export function saveSfxLibrary(lib) {
  cachedLibrary = lib;
  try {
    localStorage.setItem(SFX_KEY, JSON.stringify(sfxLibraryData(lib)));
    return true;
  } catch (err) {
    return false;
  }
}

/// Everything stored about sound effects, for the export panel to bake into a
/// build.
export function exportSfxData() {
  return sfxLibraryData(loadSfxLibrary());
}

// --- Gameplay hooks ----------------------------------------------------------

const listeners = new Map();

/// Subscribes to a sound hook. Returns a function that removes the listener.
export function onSfx(event, handler) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(handler);
  return () => {
    const set = listeners.get(event);
    if (set) set.delete(handler);
  };
}

/// Fires the sound hook for a game event: listeners hear it and the effect
/// assigned to the event in the SFX maker plays.
export function playSfx(event, detail) {
  const set = listeners.get(event);
  if (set) {
    for (const handler of set) {
      try {
        handler(detail);
      } catch (err) {
        // A broken listener must never interrupt gameplay.
      }
    }
  }
  if (typeof window === 'undefined') return;
  const lib = loadSfxLibrary();
  const effectId = lib.assignments ? lib.assignments[event] : null;
  if (!effectId) return;
  const effect = lib.effects.find((fx) => fx.id === effectId);
  if (!effect) return;
  const c = ensureContext();
  if (!c) return;
  scheduleEffect(c, effect);
}

// --- Web Audio synthesiser ---------------------------------------------------

let ctx = null;
let masterGain = null;
let pulseWave = null;
let noiseBuffer = null;
let unlockInstalled = false;
// Effective sound-effect volume (master × sfx × mute), set by the options menu.
let sfxOutput = 1;

/// Sets the effective sound-effect volume from the settings module (0–1).
export function setSfxVolume(value) {
  const v = Number.isFinite(Number(value)) ? Math.max(0, Math.min(1, Number(value))) : 1;
  sfxOutput = v;
  if (masterGain && ctx) {
    try {
      masterGain.gain.setTargetAtTime(0.8 * sfxOutput, ctx.currentTime, 0.02);
    } catch (err) {
      masterGain.gain.value = 0.8 * sfxOutput;
    }
  }
}

function makePulseWave(context, duty) {
  const harmonics = 24;
  const real = new Float32Array(harmonics + 1);
  const imag = new Float32Array(harmonics + 1);
  for (let i = 1; i <= harmonics; i++) {
    imag[i] = (2 / (i * Math.PI)) * Math.sin(Math.PI * i * duty);
  }
  return context.createPeriodicWave(real, imag, { disableNormalization: false });
}

function makeNoiseBuffer(context) {
  const length = Math.floor(context.sampleRate * 1);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function installUnlock() {
  if (unlockInstalled || typeof window === 'undefined') return;
  unlockInstalled = true;
  const unlock = () => {
    if (!ctx) ensureContext();
    else if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  };
  for (const evt of ['pointerdown', 'mousedown', 'touchstart', 'keydown']) {
    window.addEventListener(evt, unlock, { passive: true });
  }
}

function ensureContext() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
  if (!AC) return null;
  try {
    ctx = new AC();
  } catch (err) {
    ctx = null;
    return null;
  }
  masterGain = ctx.createGain();
  masterGain.gain.value = 0.8 * sfxOutput;
  masterGain.connect(ctx.destination);
  pulseWave = makePulseWave(ctx, 0.25);
  noiseBuffer = makeNoiseBuffer(ctx);
  installUnlock();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function clampNum(value, min, max, fallback) {
  const n = Number(value);
  const v = Number.isFinite(n) ? n : fallback;
  return Math.max(min, Math.min(max, v));
}

/// Schedules one effect on the shared context: oscillator sweep + vibrato and
/// filtered noise combined under the ADSR envelope.
function scheduleEffect(c, effect) {
  const dur = clampNum(effect.duration, 0.03, 4, 0.25);
  const startPitch = clampNum(effect.startPitch, 20, 4000, 440);
  const endPitch = clampNum(effect.endPitch, 20, 4000, startPitch);
  const noiseMix = clampNum(effect.noiseMix, 0, 1, 0);
  const sustain = clampNum(effect.sustain, 0, 1, 0.5);
  let attack = clampNum(effect.attack, 0, 1, 0.005);
  let decay = clampNum(effect.decay, 0, 2, 0.05);
  let release = Math.max(0.01, clampNum(effect.release, 0, 2, 0.08));
  const total = attack + decay + release;
  if (total > dur) {
    const k = dur / total;
    attack *= k;
    decay *= k;
    release *= k;
  }

  const t0 = c.currentTime + 0.015;
  const out = c.createGain();
  out.gain.value = 1;
  out.connect(masterGain);

  const env = c.createGain();
  env.connect(out);
  const peak = 0.55;
  const susLevel = Math.max(0.0001, peak * Math.max(0.0001, sustain));
  const attackEnd = t0 + Math.max(0.0015, attack);
  const decayEnd = attackEnd + Math.max(0.001, decay);
  const releaseStart = Math.max(decayEnd, t0 + dur - release);
  const endTime = releaseStart + release;
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(peak, attackEnd);
  env.gain.linearRampToValueAtTime(susLevel, decayEnd);
  env.gain.setValueAtTime(susLevel, releaseStart);
  env.gain.exponentialRampToValueAtTime(0.0001, endTime);

  const oscGainValue = 0.7 * (1 - noiseMix);
  if (oscGainValue > 0.001) {
    const osc = c.createOscillator();
    if (effect.wave === 'pulse') {
      osc.setPeriodicWave(pulseWave);
    } else if (WAVEFORMS.some((w) => w.id === effect.wave)) {
      osc.type = effect.wave;
    } else {
      osc.type = 'square';
    }
    osc.frequency.setValueAtTime(startPitch, t0);
    osc.frequency.exponentialRampToValueAtTime(endPitch, t0 + dur);

    const vibDepth = clampNum(effect.vibratoDepth, 0, 1, 0);
    const vibRate = clampNum(effect.vibratoRate, 0, 30, 0);
    if (vibDepth > 0.005 && vibRate > 0.05) {
      const lfo = c.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = vibRate;
      const lfoGain = c.createGain();
      lfoGain.gain.value = vibDepth * 500;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.detune);
      lfo.start(t0);
      lfo.stop(endTime + 0.03);
    }

    const oscGain = c.createGain();
    oscGain.gain.value = oscGainValue;
    osc.connect(oscGain);
    oscGain.connect(env);
    osc.start(t0);
    osc.stop(endTime + 0.03);
  }

  const noiseGainValue = 0.55 * noiseMix;
  if (noiseGainValue > 0.001) {
    const noise = c.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(Math.max(200, Math.min(12000, startPitch * 4)), t0);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(200, Math.min(12000, endPitch * 4)),
      t0 + dur
    );
    const noiseGain = c.createGain();
    noiseGain.gain.value = noiseGainValue;
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(env);
    noise.start(t0, Math.random() * 0.4);
    noise.stop(endTime + 0.03);
  }

  const cleanupMs = Math.max(200, (endTime - c.currentTime) * 1000 + 250);
  setTimeout(() => {
    try {
      env.disconnect();
      out.disconnect();
    } catch (err) {
      // already gone
    }
  }, cleanupMs);
}

/// Plays one effect right now, used by the SFX maker's preview button and when
/// choosing an assignment.
export function previewEffect(effect) {
  if (!effect) return false;
  const c = ensureContext();
  if (!c) return false;
  scheduleEffect(c, effect);
  return true;
}

// Set up the gesture listeners right away so the audio context is awake by the
// time the first in-game sound fires.
installUnlock();
