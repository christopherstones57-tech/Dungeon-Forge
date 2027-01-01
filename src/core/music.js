// Chiptune music engine: the pattern model, the local song library and a small
// Web Audio synthesiser. Every sound is generated in code — pulse lead,
// triangle bass, pulse harmony and noise drums — and scheduled with a short
// lookahead so loops run without a seam. Scenes start a theme or a preview and
// call tickMusic() every frame; the library lives in localStorage under
// MUSIC_KEY so an exported game can embed it as-is.

import { isFinishedGame, finishedField } from './finished.js';

export const MUSIC_KEY = 'dungeon-forge-music-v1';
export const STEPS_PER_PAGE = 16;
export const MAX_PAGES = 4;
export const MAX_STEPS = STEPS_PER_PAGE * MAX_PAGES;
export const MIN_BPM = 60;
export const MAX_BPM = 200;
export const NAME_MAX = 20;

// Every track stays in C minor pentatonic, so whatever a player enters fits
// together as a dungeon tune.
export const TRACKS = [
  {
    id: 'lead',
    name: 'Lead',
    title: 'Pulse Lead',
    wave: 'pulse25',
    gain: 0.17,
    color: 0xffe08a,
    notes: [
      { label: 'C4', midi: 60 },
      { label: 'Eb4', midi: 63 },
      { label: 'F4', midi: 65 },
      { label: 'G4', midi: 67 },
      { label: 'Bb4', midi: 70 },
      { label: 'C5', midi: 72 },
      { label: 'Eb5', midi: 75 },
      { label: 'F5', midi: 77 }
    ]
  },
  {
    id: 'bass',
    name: 'Bass',
    title: 'Triangle Bass',
    wave: 'triangle',
    gain: 0.24,
    color: 0x49d6ff,
    notes: [
      { label: 'C2', midi: 36 },
      { label: 'Eb2', midi: 39 },
      { label: 'F2', midi: 41 },
      { label: 'G2', midi: 43 },
      { label: 'Bb2', midi: 46 },
      { label: 'C3', midi: 48 },
      { label: 'Eb3', midi: 51 },
      { label: 'F3', midi: 53 }
    ]
  },
  {
    id: 'harmony',
    name: 'Harm',
    title: 'Pulse Harmony',
    wave: 'pulse12',
    gain: 0.12,
    color: 0xc39bff,
    notes: [
      { label: 'C3', midi: 48 },
      { label: 'Eb3', midi: 51 },
      { label: 'F3', midi: 53 },
      { label: 'G3', midi: 55 },
      { label: 'Bb3', midi: 58 },
      { label: 'C4', midi: 60 },
      { label: 'Eb4', midi: 63 },
      { label: 'F4', midi: 65 }
    ]
  },
  {
    id: 'drums',
    name: 'Drums',
    title: 'Noise Drums',
    wave: 'noise',
    gain: 0.3,
    color: 0xff8a6b,
    code: true,
    notes: [
      { label: 'Kick', code: 'K', drum: 'kick' },
      { label: 'Snare', code: 'S', drum: 'snare' },
      { label: 'Hat', code: 'H', drum: 'hat' },
      { label: 'Tom', code: 'T', drum: 'tom' }
    ]
  }
];

export function trackById(id) {
  return TRACKS.find((t) => t.id === id) || TRACKS[0];
}

export function clampBpm(value) {
  const v = Number.isFinite(value) ? value : 120;
  return Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(v / 5) * 5));
}

export function clampName(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX);
}

export function stepDuration(bpm) {
  return 60 / clampBpm(bpm) / 4;
}

// --- Songs and the local library --------------------------------------------

export function makeSongId() {
  return `m${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

function blankSteps() {
  const steps = [];
  for (let i = 0; i < MAX_STEPS; i++) steps.push(0);
  return steps;
}

export function emptySong(name = 'New Song') {
  const tracks = {};
  for (const track of TRACKS) tracks[track.id] = blankSteps();
  return {
    id: makeSongId(),
    name: clampName(name) || 'New Song',
    bpm: 120,
    pages: 1,
    tracks
  };
}

export function nextSongName(library) {
  const used = new Set((library?.songs || []).map((s) => s.name));
  let n = 1;
  while (used.has(`Song ${n}`)) n++;
  return `Song ${n}`;
}

export function decodeSong(data) {
  const song = emptySong('Song');
  if (!data || typeof data !== 'object') return song;
  if (typeof data.id === 'string' && data.id) song.id = data.id;
  if (typeof data.name === 'string') song.name = clampName(data.name) || 'Song';
  song.bpm = clampBpm(data.bpm);
  const pages = Number.isInteger(data.pages) ? data.pages : 1;
  song.pages = Math.max(1, Math.min(MAX_PAGES, pages));
  for (const track of TRACKS) {
    const src = Array.isArray(data.tracks?.[track.id]) ? data.tracks[track.id] : [];
    const steps = blankSteps();
    for (let i = 0; i < MAX_STEPS; i++) {
      const v = src[i];
      if (Number.isInteger(v) && v >= 0 && v <= track.notes.length) steps[i] = v;
    }
    song.tracks[track.id] = steps;
  }
  return song;
}

/// The starter tune: a short looping dungeon groove in C minor so the maker
/// opens with something to hear, play along with and edit.
function starterSong() {
  const song = emptySong('Dungeon Stomp');
  // A fixed id keeps the starter song recognisable across loads, so theme
  // assignments made before the first save still point at it.
  song.id = 'starter-dungeon-stomp';
  song.bpm = 110;
  const put = (trackId, entries) => {
    for (const [step, value] of entries) song.tracks[trackId][step] = value;
  };
  put('lead', [[0, 4], [2, 5], [4, 6], [6, 5], [8, 4], [10, 3], [12, 2], [14, 1]]);
  put('harmony', [[2, 6], [6, 4], [10, 6], [14, 4]]);
  put('bass', [[0, 1], [4, 1], [8, 3], [12, 4]]);
  put('drums', [[0, 1], [2, 3], [4, 2], [6, 3], [8, 1], [10, 3], [12, 2], [14, 3]]);
  return song;
}

function libraryFromData(data) {
  const songs = [];
  const seen = new Set();
  if (Array.isArray(data?.songs)) {
    for (const entry of data.songs) {
      const song = decodeSong(entry);
      if (seen.has(song.id)) song.id = makeSongId();
      seen.add(song.id);
      songs.push(song);
    }
  }
  if (!songs.length) return null;
  return {
    version: 1,
    songs,
    menuThemeId:
      typeof data.menuThemeId === 'string' && seen.has(data.menuThemeId) ? data.menuThemeId : null
  };
}

export function loadMusicLibrary() {
  // A finished game reads its baked songs, never an editable local save.
  if (isFinishedGame()) {
    try {
      const lib = libraryFromData(finishedField('music'));
      if (lib) return lib;
    } catch (err) {
      // Fall through to the starter song.
    }
  } else {
    try {
      const raw = localStorage.getItem(MUSIC_KEY);
      if (raw) {
        const lib = libraryFromData(JSON.parse(raw));
        if (lib) return lib;
      }
    } catch (err) {
      // Private browsing or a corrupt save: fall back to the starter song.
    }
  }
  const song = starterSong();
  return { version: 1, songs: [song], menuThemeId: song.id };
}

/// The plain JSON form of the music library, ready to store or embed in an
/// exported game.
export function musicLibraryData(lib) {
  return {
    version: 1,
    menuThemeId: lib?.menuThemeId || null,
    songs: (lib?.songs || []).map((song) => ({
      id: song.id,
      name: song.name,
      bpm: song.bpm,
      pages: song.pages,
      tracks: Object.fromEntries(TRACKS.map((track) => [track.id, Array.from(song.tracks[track.id])]))
    }))
  };
}

export function saveMusicLibrary(lib) {
  try {
    localStorage.setItem(MUSIC_KEY, JSON.stringify(musicLibraryData(lib)));
    return true;
  } catch (err) {
    return false;
  }
}

/// Everything stored about music, for the export panel to bake into a build.
export function exportMusicData() {
  return musicLibraryData(loadMusicLibrary());
}

// --- Web Audio synthesiser ---------------------------------------------------

let ctx = null;
let masterGain = null;
let pulse25 = null;
let pulse12 = null;
// Effective music volume (master × music × mute), set by the options menu.
let musicOutput = 1;

/// Sets the effective music volume from the settings module (0–1).
export function setMusicVolume(value) {
  const v = Number.isFinite(Number(value)) ? Math.max(0, Math.min(1, Number(value))) : 1;
  musicOutput = v;
  if (masterGain && ctx) {
    try {
      masterGain.gain.setTargetAtTime(0.85 * musicOutput, ctx.currentTime, 0.02);
    } catch (err) {
      masterGain.gain.value = 0.85 * musicOutput;
    }
  }
}
let noiseBuffer = null;
let unlockInstalled = false;
let player = null;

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
  const length = Math.floor(context.sampleRate * 0.8);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function installUnlock() {
  if (unlockInstalled || typeof window === 'undefined') return;
  unlockInstalled = true;
  const unlock = () => {
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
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
  masterGain.gain.value = 0.85 * musicOutput;
  masterGain.connect(ctx.destination);
  pulse25 = makePulseWave(ctx, 0.25);
  pulse12 = makePulseWave(ctx, 0.125);
  noiseBuffer = makeNoiseBuffer(ctx);
  installUnlock();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function noiseBurst(time, dur, filterType, freqHz, peak, out) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freqHz, time);
  filter.Q.value = 0.8;
  const g = ctx.createGain();
  g.gain.setValueAtTime(peak, time);
  g.gain.exponentialRampToValueAtTime(0.001, time + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(out);
  src.start(time, Math.random() * 0.5);
  src.stop(time + dur + 0.03);
}

function scheduleDrum(kind, time, out) {
  if (kind === 'kick') {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, time);
    osc.frequency.exponentialRampToValueAtTime(45, time + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.34, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
    osc.connect(g);
    g.connect(out);
    osc.start(time);
    osc.stop(time + 0.18);
    noiseBurst(time, 0.03, 'lowpass', 420, 0.16, out);
  } else if (kind === 'snare') {
    noiseBurst(time, 0.15, 'bandpass', 1900, 0.26, out);
    noiseBurst(time, 0.13, 'highpass', 900, 0.12, out);
  } else if (kind === 'hat') {
    noiseBurst(time, 0.045, 'highpass', 7500, 0.2, out);
  } else if (kind === 'tom') {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, time);
    osc.frequency.exponentialRampToValueAtTime(68, time + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.2);
    osc.connect(g);
    g.connect(out);
    osc.start(time);
    osc.stop(time + 0.22);
  }
}

function scheduleTone(track, note, time, stepDur, out) {
  const osc = ctx.createOscillator();
  if (track.wave === 'pulse25') osc.setPeriodicWave(pulse25);
  else if (track.wave === 'pulse12') osc.setPeriodicWave(pulse12);
  else osc.type = 'triangle';
  const freq = 440 * Math.pow(2, (note.midi - 69) / 12);
  osc.frequency.setValueAtTime(freq, time);
  const g = ctx.createGain();
  const dur = Math.max(0.06, stepDur * 0.92);
  const peak = track.gain;
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(peak, time + 0.006);
  g.gain.setValueAtTime(peak, time + dur * 0.5);
  g.gain.exponentialRampToValueAtTime(0.0008, time + dur);
  osc.connect(g);
  g.connect(out);
  osc.start(time);
  osc.stop(time + dur + 0.03);
}

function scheduleTrack(track, value, time, stepDur, out) {
  const note = track.notes[value - 1];
  if (!note) return;
  if (track.id === 'drums') scheduleDrum(note.drum, time, out);
  else scheduleTone(track, note, time, stepDur, out);
}

/// Plays one note once right now — used when picking a note in the editor.
export function auditionNote(trackId, noteNumber) {
  const c = ensureContext();
  if (!c) return;
  const track = trackById(trackId);
  const note = track.notes[noteNumber - 1];
  if (!note) return;
  const out = c.createGain();
  out.gain.value = 1;
  out.connect(masterGain);
  const time = c.currentTime + 0.02;
  const dur = track.id === 'drums' ? 0.2 : 0.24;
  if (track.id === 'drums') scheduleDrum(note.drum, time, out);
  else scheduleTone(track, note, time, dur, out);
  setTimeout(() => {
    try {
      out.disconnect();
    } catch (err) {
      // already gone
    }
  }, 600);
}

// --- Playback ----------------------------------------------------------------

function fadeOutPlayer(old) {
  if (!old || !old.out) return;
  const now = ctx ? ctx.currentTime : 0;
  try {
    old.out.gain.cancelScheduledValues(now);
    old.out.gain.setValueAtTime(old.out.gain.value, now);
    old.out.gain.linearRampToValueAtTime(0, now + 0.04);
  } catch (err) {
    // ignore
  }
  setTimeout(() => {
    try {
      old.out.disconnect();
    } catch (err) {
      // already gone
    }
  }, 220);
}

function startSong(song, mode, songId) {
  const c = ensureContext();
  if (!c || !song) return false;
  if (player) fadeOutPlayer(player);
  const out = c.createGain();
  out.gain.value = 1;
  out.connect(masterGain);
  const start = c.currentTime + 0.08;
  player = {
    song,
    songId: songId || song.id,
    mode,
    out,
    step: 0,
    nextTime: start,
    lastStep: 0,
    lastStepTime: start,
    scheduled: 0
  };
  return true;
}

/// Starts the looping theme for a saved song, or stops the music when the id
/// is null or unknown. Asking for the theme that is already playing lets it
/// keep running without a restart.
export function playTheme(songId) {
  if (!songId) {
    stopMusic();
    return;
  }
  if (player && player.mode === 'theme' && player.songId === songId) return;
  const lib = loadMusicLibrary();
  const song = lib.songs.find((s) => s.id === songId);
  if (!song) {
    if (player) stopMusic();
    return;
  }
  startSong(song, 'theme', song.id);
}

/// Plays the song being edited, looping seamlessly until stopMusic().
export function previewSong(song) {
  if (!song) return false;
  if (player && player.mode === 'preview' && player.songId === song.id) return true;
  return startSong(song, 'preview', song.id);
}

export function stopMusic() {
  if (player) {
    fadeOutPlayer(player);
    player = null;
  }
}

export function isPreviewing(songId) {
  return !!(player && player.mode === 'preview' && player.songId === songId);
}

export function currentMusic() {
  if (!player) return null;
  return { mode: player.mode, songId: player.songId };
}

/// Advances the lookahead scheduler. Scenes call this once per frame; it only
/// queues the next fraction of a second, so edits and tempo changes are heard
/// almost immediately and the loop never gaps at the end of the song.
export function tickMusic() {
  if (!player || !ctx) return;
  const now = ctx.currentTime;
  if (ctx.state !== 'running') {
    player.step = 0;
    player.nextTime = now + 0.08;
    player.lastStep = 0;
    player.lastStepTime = player.nextTime;
    return;
  }
  if (player.nextTime < now - 0.25) {
    // The frame loop stalled (tab in the background): carry on from here.
    player.nextTime = now + 0.05;
  }
  const song = player.song;
  const total = Math.max(1, Math.min(MAX_PAGES, song.pages || 1)) * STEPS_PER_PAGE;
  const dur = stepDuration(song.bpm);
  const out = player.out;
  let guard = 0;
  while (player.nextTime < now + 0.14 && guard < 32) {
    guard++;
    const step = player.step % total;
    for (const track of TRACKS) {
      const steps = song.tracks[track.id];
      const value = steps ? steps[step] : 0;
      if (value) scheduleTrack(track, value, player.nextTime, dur, out);
    }
    player.lastStep = step;
    player.lastStepTime = player.nextTime;
    player.step = (step + 1) % total;
    player.nextTime += dur;
    player.scheduled += 1;
  }
}

/// The step the listener is hearing right now (0..steps-1), or -1 when silent.
export function playheadStep() {
  if (!player || !ctx) return -1;
  const total = Math.max(1, Math.min(MAX_PAGES, player.song.pages || 1)) * STEPS_PER_PAGE;
  const dur = stepDuration(player.song.bpm);
  const since = Math.max(0, ctx.currentTime - player.lastStepTime);
  const steps = Math.floor(since / dur);
  return (player.lastStep + steps) % total;
}

/// A small snapshot for diagnostics and tests.
export function musicState() {
  return {
    context: ctx ? ctx.state : 'none',
    playing: !!player,
    mode: player ? player.mode : null,
    songId: player ? player.songId : null,
    step: player ? player.lastStep : -1,
    scheduled: player ? player.scheduled : 0,
    bpm: player ? player.song.bpm : null
  };
}
