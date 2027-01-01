// Shared export specification: title-screen customization options, color
// themes, fonts, button styles and background presets. Used by the export
// window to build the payload and by the exported game's title screen to draw
// itself, so both sides always agree on valid values.

export const EXPORT_FONTS = [
  { id: 'serif', label: 'Classic Serif', family: 'Georgia, "Times New Roman", serif' },
  {
    id: 'sans',
    label: 'Modern Sans',
    family: '"Avenir Next", "Segoe UI", system-ui, -apple-system, sans-serif'
  },
  { id: 'fantasy', label: 'Fantasy Display', family: '"Trebuchet MS", "Segoe UI", sans-serif' },
  { id: 'mono', label: 'Adventure Mono', family: '"Courier New", Courier, monospace' },
  { id: 'heavy', label: 'Bold Impact', family: 'Impact, "Arial Black", sans-serif' }
];

export const COLOR_PRESETS = [
  {
    id: 'gold',
    label: 'Gold & Ember',
    colors: { primary: '#ffe08a', accent: '#f4b942', bg: '#090813', panel: '#171329', text: '#f3efe6' }
  },
  {
    id: 'emerald',
    label: 'Emerald Vault',
    colors: { primary: '#8bffc2', accent: '#35e08f', bg: '#04120c', panel: '#10251a', text: '#e9fff3' }
  },
  {
    id: 'arcane',
    label: 'Arcane Violet',
    colors: { primary: '#d7b8ff', accent: '#a06bff', bg: '#0b0718', panel: '#1d1236', text: '#f1e9ff' }
  },
  {
    id: 'crimson',
    label: 'Crimson Oath',
    colors: { primary: '#ffc2c9', accent: '#e45757', bg: '#160709', panel: '#2a1219', text: '#ffecef' }
  },
  {
    id: 'ice',
    label: 'Frostbound',
    colors: { primary: '#c6efff', accent: '#49d6ff', bg: '#06101a', panel: '#102336', text: '#e9f8ff' }
  },
  {
    id: 'royal',
    label: 'Royal Banner',
    colors: { primary: '#ffe9a8', accent: '#e0a030', bg: '#0b0b24', panel: '#191a3d', text: '#f6f2e8' }
  }
];

export const BUTTON_STYLES = [
  { id: 'rounded', label: 'Rounded' },
  { id: 'ornate', label: 'Ornate' },
  { id: 'pill', label: 'Pill' },
  { id: 'square', label: 'Square' },
  { id: 'outline', label: 'Outline' }
];

export const BACKGROUND_PRESETS = [
  { id: 'dungeon', label: 'Dungeon Gate (built-in)', colors: ['#090813', '#22143f', '#090813'] },
  { id: 'ember', label: 'Ember Forge', colors: ['#1c0705', '#5a1a0c', '#0b0504'] },
  { id: 'emerald', label: 'Emerald Depths', colors: ['#04120c', '#0f3b2a', '#04101c'] },
  { id: 'arcane', label: 'Arcane Night', colors: ['#0b0718', '#2a1560', '#080516'] },
  { id: 'midnight', label: 'Midnight Hall', colors: ['#060b17', '#14223f', '#04070f'] },
  { id: 'none', label: 'Solid Dark', colors: ['#090813', '#090813', '#090813'] }
];

export const DEFAULT_TITLE_SCREEN = {
  background: { type: 'preset', value: 'dungeon' },
  logo: { type: 'text', value: null },
  menuFont: 'serif',
  colors: { primary: '#ffe08a', accent: '#f4b942', bg: '#090813', panel: '#171329', text: '#f3efe6' },
  colorPreset: 'gold',
  music: 'default',
  buttonStyle: 'rounded',
  icon: null
};

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function cleanHex(value, fallback) {
  return typeof value === 'string' && HEX_RE.test(value) ? value.toLowerCase() : fallback;
}

function cleanDataUrl(value, fallback = null) {
  return typeof value === 'string' && value.startsWith('data:image/') && value.length < 4_500_000
    ? value
    : fallback;
}

function cleanImageChoice(choice, fallback) {
  if (!choice || typeof choice !== 'object') return { ...fallback };
  if (choice.type === 'image') {
    const url = cleanDataUrl(choice.value);
    if (url) return { type: 'image', value: url };
    return { ...fallback };
  }
  const value = typeof choice.value === 'string' ? choice.value : fallback.value;
  return { type: 'preset', value };
}

/// Cleans title-screen options, filling anything missing with defaults.
export function sanitizeTitleScreen(raw) {
  const base = JSON.parse(JSON.stringify(DEFAULT_TITLE_SCREEN));
  if (!raw || typeof raw !== 'object') return base;

  const bg = cleanImageChoice(raw.background, base.background);
  if (bg.type === 'preset' && !BACKGROUND_PRESETS.some((p) => p.id === bg.value)) {
    bg.value = base.background.value;
  }
  base.background = bg;

  if (raw.logo && raw.logo.type === 'image') {
    const logoUrl = cleanDataUrl(raw.logo.value);
    base.logo = logoUrl ? { type: 'image', value: logoUrl } : { type: 'text', value: null };
  } else {
    base.logo = { type: 'text', value: null };
  }

  if (EXPORT_FONTS.some((f) => f.id === raw.menuFont)) base.menuFont = raw.menuFont;

  const c = raw.colors && typeof raw.colors === 'object' ? raw.colors : {};
  base.colors = {
    primary: cleanHex(c.primary, base.colors.primary),
    accent: cleanHex(c.accent, base.colors.accent),
    bg: cleanHex(c.bg, base.colors.bg),
    panel: cleanHex(c.panel, base.colors.panel),
    text: cleanHex(c.text, base.colors.text)
  };

  if (COLOR_PRESETS.some((p) => p.id === raw.colorPreset)) base.colorPreset = raw.colorPreset;
  if (BUTTON_STYLES.some((b) => b.id === raw.buttonStyle)) base.buttonStyle = raw.buttonStyle;
  if (typeof raw.music === 'string' && raw.music.length <= 64) base.music = raw.music;
  base.icon = cleanDataUrl(raw.icon, null);
  return base;
}

export function fontFamilyFor(id) {
  const def = EXPORT_FONTS.find((f) => f.id === id) || EXPORT_FONTS[0];
  return def.family;
}

export function backgroundPresetFor(id) {
  return BACKGROUND_PRESETS.find((p) => p.id === id) || BACKGROUND_PRESETS[0];
}

export function hexToNumber(hex, fallback = 0xffffff) {
  if (typeof hex !== 'string' || !HEX_RE.test(hex)) return fallback;
  return parseInt(hex.slice(1), 16);
}

/// A filesystem- and URL-friendly identifier for a game title.
export function slugify(name) {
  const slug = String(name ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .toLowerCase();
  return slug || 'dungeon-game';
}

/// A Windows-safe EXE file name built from the game title.
export function defaultExeFilename(title) {
  const cleaned = String(title ?? '')
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  const base = cleaned || 'Dungeon Game';
  return base.endsWith('.exe') || base.endsWith('.EXE') ? base : `${base}.exe`;
}

export function sanitizeExeFilename(value) {
  let name = String(value ?? '')
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/[\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 80);
  name = name.replace(/\.exe$/i, '');
  name = name.replace(/[. ]+$/g, '');
  if (!name) name = 'Dungeon Game';
  return `${name}.exe`;
}
