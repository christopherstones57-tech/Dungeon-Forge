// Professional Windows EXE export window. It is opened from
// FILE > EXPORT GAME > WINDOWS EXE (and from the Express Export button) and
// mounts a responsive DOM form over the Phaser canvas: game details, icon and
// output folder selectors, title-screen customization (background, logo, font,
// colours, music and button style), a large BUILD WINDOWS GAME button, a live
// progress bar with status messages, verification checks, error reporting and
// a completion notification. The actual build runs in exporter.js.

import { UI } from '../sprites/palette.js';
import { isTouchDevice } from '../core/ui.js';
import { haptic } from '../haptics.js';
import { stopMusic, loadMusicLibrary } from '../core/music.js';
import { GAME_VERSION } from '../core/finished.js';
import {
  BUTTON_STYLES,
  BACKGROUND_PRESETS,
  COLOR_PRESETS,
  DEFAULT_TITLE_SCREEN,
  EXPORT_FONTS,
  defaultExeFilename,
  sanitizeExeFilename
} from '../core/exportspec.js';
import {
  MAX_ICON_BYTES,
  MAX_IMAGE_BYTES,
  buildGameExe,
  collectExportData,
  defaultExportForm,
  downloadBlob,
  formatBytes,
  loadExportForm,
  saveExportForm,
  summarizeExport,
  validateExportForm,
  writeExeToDirectory
} from '../core/exporter.js';

let lastDirectoryHandle = null;

function esc(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function readFileDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the image file'));
    reader.readAsDataURL(file);
  });
}

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That file is not a readable image'));
    img.src = dataUrl;
  });
}

/// Loads an uploaded image, resizes it with a canvas to a sensible maximum and
/// returns a compact data URL that fits in the export payload and localStorage.
async function processImageFile(file, kind) {
  if (!file) throw new Error('No file selected');
  if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type || '')) {
    throw new Error('Choose a PNG, JPEG, WebP or GIF image');
  }
  const limits = { icon: 600 * 1024, logo: 1.5 * 1024 * 1024, background: 4 * 1024 * 1024 };
  if (file.size > (limits[kind] || limits.logo)) {
    throw new Error(`That image is too large (max ${Math.round((limits[kind] || limits.logo) / 1024)} KB)`);
  }
  const raw = await readFileDataUrl(file);
  const img = await loadImage(raw);
  const maxDims = {
    icon: { w: 128, h: 128 },
    logo: { w: 900, h: 420 },
    background: { w: 1600, h: 1000 }
  };
  const max = maxDims[kind] || maxDims.logo;
  const scale = Math.min(1, max.w / (img.naturalWidth || img.width || 1), max.h / (img.naturalHeight || img.height || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || max.w) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || max.h) * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (kind === 'background') {
    ctx.fillStyle = '#090813';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.imageSmoothingEnabled = kind === 'icon' ? false : true;
  ctx.drawImage(img, 0, 0, w, h);
  let out;
  if (kind === 'background') out = canvas.toDataURL('image/jpeg', 0.82);
  else if (kind === 'icon') out = canvas.toDataURL('image/png');
  else out = file.type === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.88);
  return out;
}

export class ExportScene extends Phaser.Scene {
  constructor() {
    super('Export');
  }

  init(data) {
    this.from = data?.from === 'Builder' ? 'Builder' : 'Menu';
  }

  create() {
    this.cameras.main.setBackgroundColor(UI.bg);
    this.touch = isTouchDevice();
    this.form = loadExportForm();
    this.form.titleScreen = { ...JSON.parse(JSON.stringify(DEFAULT_TITLE_SCREEN)), ...(this.form.titleScreen || {}) };
    this.building = false;
    this.leaving = false;
    this.dirHandle = lastDirectoryHandle;
    this.exeTouched = sanitizeExeFilename(this.form.exeFilename) !== defaultExeFilename(this.form.gameTitle);
    this.logLines = 0;
    this.runtimeTimer = null;
    stopMusic();

    this.mountDom();
    this.refreshSummary();
    this.refreshFolderNote();

    this.keyHandler = (event) => {
      if (event.key === 'Escape' && !this.building) {
        const tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select') {
          event.target.blur();
          return;
        }
        event.preventDefault();
        this.goBack();
      }
    };
    window.addEventListener('keydown', this.keyHandler);
    this.events.once('shutdown', () => this.cleanup());
    this.cameras.main.fadeIn(150, 0, 0, 0);
  }

  cleanup() {
    if (this.runtimeTimer) {
      clearInterval(this.runtimeTimer);
      this.runtimeTimer = null;
    }
    if (this.keyHandler) window.removeEventListener('keydown', this.keyHandler);
    if (this.root && this.root.parentNode) this.root.parentNode.removeChild(this.root);
    this.root = null;
  }

  // --- DOM mounting ------------------------------------------------------------

  mountDom() {
    const existing = document.querySelector('.export-overlay');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    const backgroundOptions = BACKGROUND_PRESETS.map(
      (p) => `<option value="${p.id}">${esc(p.label)}</option>`
    ).join('');
    const fontOptions = EXPORT_FONTS.map((f) => `<option value="${f.id}">${esc(f.label)}</option>`).join('');
    const styleOptions = BUTTON_STYLES.map((b) => `<option value="${b.id}">${esc(b.label)}</option>`).join('');
    const presetOptions =
      COLOR_PRESETS.map((p) => `<option value="${p.id}">${esc(p.label)}</option>`).join('') +
      '<option value="custom">Custom colours</option>';
    const musicLib = loadMusicLibrary();
    const musicOptions = [
      '<option value="default">Default menu theme</option>',
      '<option value="none">No music</option>',
      ...(musicLib.songs || []).map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`)
    ].join('');

    const root = document.createElement('div');
    root.className = 'export-overlay';
    root.innerHTML = `
      <div class="export-shell">
        <header class="export-header">
          <button type="button" class="exp-btn ghost" data-ref="backBtn">← Back</button>
          <div class="export-crumbs">
            <span>FILE</span><i>▸</i><span>EXPORT GAME</span><i>▸</i><strong>WINDOWS EXE</strong>
          </div>
          <div class="export-version">Dungeon Forge v${esc(GAME_VERSION)}</div>
        </header>
        <div class="export-scroll" data-ref="scroll">
          <div class="export-summary" data-ref="summary"></div>
          <div class="export-grid">
            <section class="export-card">
              <h2>Game Details</h2>
              <div class="exp-field">
                <label for="exp-title">Game Title</label>
                <input id="exp-title" class="exp-input" data-field="gameTitle" maxlength="48" autocomplete="off" spellcheck="false">
              </div>
              <div class="exp-row">
                <div class="exp-field">
                  <label for="exp-version">Game Version</label>
                  <input id="exp-version" class="exp-input" data-field="version" maxlength="16" autocomplete="off" spellcheck="false">
                </div>
                <div class="exp-field">
                  <label for="exp-developer">Developer Name</label>
                  <input id="exp-developer" class="exp-input" data-field="developer" maxlength="60" autocomplete="off">
                </div>
              </div>
              <div class="exp-field">
                <label for="exp-description">Game Description</label>
                <textarea id="exp-description" class="exp-textarea" data-field="description" maxlength="400" placeholder="A short description shown on the Credits screen"></textarea>
              </div>
              <div class="exp-field">
                <span class="exp-label">Game Icon</span>
                <div class="exp-icon-row">
                  <img class="exp-icon-preview" data-ref="iconPreview" alt="Game icon preview">
                  <button type="button" class="exp-btn" data-ref="iconUpload">Choose Icon…</button>
                  <button type="button" class="exp-btn ghost" data-ref="iconReset">Built-in Icon</button>
                  <input type="file" accept="image/png,image/jpeg,image/webp" data-ref="iconFile" hidden>
                </div>
                <div class="exp-note" data-ref="iconNote"></div>
              </div>
              <div class="exp-row">
                <div class="exp-field">
                  <label for="exp-exe">Windows EXE Filename</label>
                  <input id="exp-exe" class="exp-input" data-field="exeFilename" maxlength="80" autocomplete="off" spellcheck="false">
                </div>
                <div class="exp-field">
                  <span class="exp-label">Output Folder</span>
                  <button type="button" class="exp-btn" data-ref="chooseFolder">Choose Folder…</button>
                </div>
              </div>
              <div class="exp-note" data-ref="folderNote"></div>
            </section>

            <section class="export-card">
              <h2>Title Screen</h2>
              <div class="exp-field">
                <label for="exp-bg">Background Image</label>
                <div class="exp-inline">
                  <select id="exp-bg" class="exp-select" data-title="backgroundPreset">${backgroundOptions}</select>
                  <button type="button" class="exp-btn" data-ref="bgUpload">Upload Image…</button>
                  <button type="button" class="exp-btn ghost" data-ref="bgRemove" hidden>Remove Image</button>
                  <input type="file" accept="image/png,image/jpeg,image/webp" data-ref="bgFile" hidden>
                </div>
                <img class="exp-bg-preview" data-ref="bgPreview" alt="Background preview">
                <div class="exp-note" data-ref="bgNote"></div>
              </div>
              <div class="exp-field">
                <label for="exp-logo">Game Logo</label>
                <div class="exp-inline">
                  <select id="exp-logo" class="exp-select" data-title="logoMode">
                    <option value="text">Game title text</option>
                    <option value="image">Custom logo image</option>
                  </select>
                  <button type="button" class="exp-btn" data-ref="logoUpload">Upload Logo…</button>
                  <button type="button" class="exp-btn ghost" data-ref="logoReset">Use Text</button>
                  <input type="file" accept="image/png,image/jpeg,image/webp" data-ref="logoFile" hidden>
                </div>
                <img class="exp-bg-preview" data-ref="logoPreview" alt="Logo preview" style="height:72px;object-fit:contain;background:#0b0818">
                <div class="exp-note" data-ref="logoNote"></div>
              </div>
              <div class="exp-row">
                <div class="exp-field">
                  <label for="exp-font">Menu Font</label>
                  <select id="exp-font" class="exp-select" data-title="menuFont">${fontOptions}</select>
                </div>
                <div class="exp-field">
                  <label for="exp-button-style">Button Style</label>
                  <select id="exp-button-style" class="exp-select" data-title="buttonStyle">${styleOptions}</select>
                </div>
              </div>
              <div class="exp-field">
                <label for="exp-colors">Menu Colours</label>
                <select id="exp-colors" class="exp-select" data-title="colorPreset">${presetOptions}</select>
                <div class="exp-color-grid">
                  <label class="exp-color-item"><input type="color" data-color="primary"><span>Primary text <b data-hex="primary"></b></span></label>
                  <label class="exp-color-item"><input type="color" data-color="accent"><span>Accent <b data-hex="accent"></b></span></label>
                  <label class="exp-color-item"><input type="color" data-color="bg"><span>Background <b data-hex="bg"></b></span></label>
                  <label class="exp-color-item"><input type="color" data-color="panel"><span>Panels <b data-hex="panel"></b></span></label>
                  <label class="exp-color-item"><input type="color" data-color="text"><span>Menu text <b data-hex="text"></b></span></label>
                </div>
              </div>
              <div class="exp-row">
                <div class="exp-field">
                  <label for="exp-music">Menu Music</label>
                  <select id="exp-music" class="exp-select" data-title="music">${musicOptions}</select>
                </div>
                <div class="exp-field">
                  <label for="exp-title-preview">Title Preview</label>
                  <div class="exp-note" data-ref="titlePreview" style="padding-top:8px"></div>
                </div>
              </div>
            </section>
          </div>

          <section class="export-card" data-ref="buildCard">
            <h2>Build</h2>
            <div class="exp-progress-head">
              <span data-ref="progressLabel">Ready to build</span>
              <span data-ref="progressPct">0%</span>
            </div>
            <div class="exp-progress" data-ref="progressBar"><div class="exp-progress-fill" data-ref="progressFill"></div></div>
            <div class="exp-status" data-ref="status">Enter your game information and click BUILD WINDOWS GAME.</div>
            <ul class="exp-log" data-ref="log"></ul>
            <div class="exp-box warning" data-ref="warningBox" hidden></div>
            <div class="exp-box error" data-ref="errorBox" hidden></div>
            <div class="exp-box success" data-ref="completionBox" hidden></div>
            <ul class="exp-checks" data-ref="checks"></ul>
          </section>
        </div>
        <footer class="export-footer">
          <button type="button" class="exp-build-btn" data-ref="buildBtn">BUILD WINDOWS GAME</button>
          <div class="export-footer-note" data-ref="footerNote">Builds a standalone Windows game: your dungeon, sprites, music, effects and title screen packaged as one EXE that runs offline.</div>
        </footer>
      </div>`;
    document.body.appendChild(root);
    this.root = root;

    const q = (sel) => root.querySelector(sel);
    const ref = (name) => root.querySelector(`[data-ref="${name}"]`);
    this.refs = {
      backBtn: ref('backBtn'),
      scroll: ref('scroll'),
      summary: ref('summary'),
      iconPreview: ref('iconPreview'),
      iconUpload: ref('iconUpload'),
      iconReset: ref('iconReset'),
      iconFile: ref('iconFile'),
      iconNote: ref('iconNote'),
      chooseFolder: ref('chooseFolder'),
      folderNote: ref('folderNote'),
      bgUpload: ref('bgUpload'),
      bgRemove: ref('bgRemove'),
      bgFile: ref('bgFile'),
      bgPreview: ref('bgPreview'),
      bgNote: ref('bgNote'),
      logoUpload: ref('logoUpload'),
      logoReset: ref('logoReset'),
      logoFile: ref('logoFile'),
      logoPreview: ref('logoPreview'),
      logoNote: ref('logoNote'),
      titlePreview: ref('titlePreview'),
      buildCard: ref('buildCard'),
      progressLabel: ref('progressLabel'),
      progressPct: ref('progressPct'),
      progressBar: ref('progressBar'),
      progressFill: ref('progressFill'),
      status: ref('status'),
      log: ref('log'),
      warningBox: ref('warningBox'),
      errorBox: ref('errorBox'),
      completionBox: ref('completionBox'),
      checks: ref('checks'),
      buildBtn: ref('buildBtn'),
      footerNote: ref('footerNote')
    };

    this.fields = {};
    for (const input of root.querySelectorAll('[data-field]')) {
      this.fields[input.dataset.field] = input;
    }
    this.fields.gameTitle.value = this.form.gameTitle;
    this.fields.version.value = this.form.version;
    this.fields.developer.value = this.form.developer;
    this.fields.description.value = this.form.description;
    this.fields.exeFilename.value = sanitizeExeFilename(this.form.exeFilename);

    // --- Game detail fields ---
    for (const [field, input] of Object.entries(this.fields)) {
      input.addEventListener('input', () => {
        this.form[field] = input.value;
        if (field === 'gameTitle' && !this.exeTouched) {
          const nextExe = defaultExeFilename(input.value || 'Dungeon Game');
          this.form.exeFilename = nextExe;
          this.fields.exeFilename.value = nextExe;
        }
        if (field === 'exeFilename') this.exeTouched = true;
        saveExportForm(this.form);
        this.refreshTitlePreview();
      });
      input.addEventListener('blur', () => {
        if (field === 'exeFilename') {
          const clean = sanitizeExeFilename(input.value);
          input.value = clean;
          this.form.exeFilename = clean;
          saveExportForm(this.form);
        }
      });
    }

    // --- Icon ---
    this.refs.iconUpload.addEventListener('click', () => this.refs.iconFile.click());
    this.refs.iconFile.addEventListener('change', async () => {
      const file = this.refs.iconFile.files && this.refs.iconFile.files[0];
      this.refs.iconFile.value = '';
      if (!file) return;
      try {
        const dataUrl = await processImageFile(file, 'icon');
        this.form.iconData = dataUrl;
        this.refs.iconNote.textContent = 'Custom icon selected.';
        this.refs.iconNote.className = 'exp-note ok';
        this.refreshIconPreview();
        saveExportForm(this.form);
      } catch (err) {
        this.refs.iconNote.textContent = err.message || String(err);
        this.refs.iconNote.className = 'exp-note error';
      }
    });
    this.refs.iconReset.addEventListener('click', () => {
      this.form.iconData = null;
      this.refs.iconNote.textContent = 'Using the built-in Dungeon Forge icon.';
      this.refs.iconNote.className = 'exp-note';
      this.refreshIconPreview();
      saveExportForm(this.form);
    });
    this.refreshIconPreview();

    // --- Output folder ---
    this.refs.chooseFolder.addEventListener('click', () => this.chooseFolder());

    // --- Title screen settings ---
    const backgroundSelect = q('[data-title="backgroundPreset"]');
    const bgUpload = this.refs.bgUpload;
    backgroundSelect.addEventListener('change', () => {
      this.form.titleScreen.background = { type: 'preset', value: backgroundSelect.value };
      this.refreshBackgroundUi();
      saveExportForm(this.form);
      this.refreshTitlePreview();
    });
    bgUpload.addEventListener('click', () => this.refs.bgFile.click());
    this.refs.bgFile.addEventListener('change', async () => {
      const file = this.refs.bgFile.files && this.refs.bgFile.files[0];
      this.refs.bgFile.value = '';
      if (!file) return;
      try {
        const dataUrl = await processImageFile(file, 'background');
        this.form.titleScreen.background = { type: 'image', value: dataUrl };
        this.refs.bgNote.textContent = 'Custom background image selected.';
        this.refs.bgNote.className = 'exp-note ok';
        this.refreshBackgroundUi();
        saveExportForm(this.form);
        this.refreshTitlePreview();
      } catch (err) {
        this.refs.bgNote.textContent = err.message || String(err);
        this.refs.bgNote.className = 'exp-note error';
      }
    });
    this.refs.bgRemove.addEventListener('click', () => {
      this.form.titleScreen.background = { type: 'preset', value: 'dungeon' };
      this.refs.bgNote.textContent = '';
      this.refs.bgNote.className = 'exp-note';
      this.refreshBackgroundUi();
      saveExportForm(this.form);
      this.refreshTitlePreview();
    });

    const logoMode = q('[data-title="logoMode"]');
    logoMode.addEventListener('change', () => {
      if (logoMode.value === 'text') {
        this.form.titleScreen.logo = { type: 'text', value: null };
        this.refs.logoNote.textContent = '';
        this.refs.logoNote.className = 'exp-note';
      }
      this.refreshLogoUi();
      saveExportForm(this.form);
      this.refreshTitlePreview();
    });
    this.refs.logoUpload.addEventListener('click', () => this.refs.logoFile.click());
    this.refs.logoFile.addEventListener('change', async () => {
      const file = this.refs.logoFile.files && this.refs.logoFile.files[0];
      this.refs.logoFile.value = '';
      if (!file) return;
      try {
        const dataUrl = await processImageFile(file, 'logo');
        this.form.titleScreen.logo = { type: 'image', value: dataUrl };
        this.refs.logoNote.textContent = 'Custom logo selected.';
        this.refs.logoNote.className = 'exp-note ok';
        this.refreshLogoUi();
        saveExportForm(this.form);
        this.refreshTitlePreview();
      } catch (err) {
        this.refs.logoNote.textContent = err.message || String(err);
        this.refs.logoNote.className = 'exp-note error';
      }
    });
    this.refs.logoReset.addEventListener('click', () => {
      this.form.titleScreen.logo = { type: 'text', value: null };
      this.refs.logoNote.textContent = '';
      this.refs.logoNote.className = 'exp-note';
      this.refreshLogoUi();
      saveExportForm(this.form);
      this.refreshTitlePreview();
    });

    const fontSelect = q('[data-title="menuFont"]');
    const styleSelect = q('[data-title="buttonStyle"]');
    const presetSelect = q('[data-title="colorPreset"]');
    const musicSelect = q('[data-title="music"]');
    fontSelect.addEventListener('change', () => {
      this.form.titleScreen.menuFont = fontSelect.value;
      saveExportForm(this.form);
      this.refreshTitlePreview();
    });
    styleSelect.addEventListener('change', () => {
      this.form.titleScreen.buttonStyle = styleSelect.value;
      saveExportForm(this.form);
      this.refreshTitlePreview();
    });
    musicSelect.addEventListener('change', () => {
      this.form.titleScreen.music = musicSelect.value;
      saveExportForm(this.form);
    });
    presetSelect.addEventListener('change', () => {
      const preset = COLOR_PRESETS.find((p) => p.id === presetSelect.value);
      if (preset) {
        this.form.titleScreen.colors = { ...preset.colors };
        this.form.titleScreen.colorPreset = preset.id;
        this.refreshColorUi();
        saveExportForm(this.form);
        this.refreshTitlePreview();
      }
    });
    for (const input of root.querySelectorAll('[data-color]')) {
      input.addEventListener('input', () => {
        const key = input.dataset.color;
        this.form.titleScreen.colors[key] = input.value;
        this.form.titleScreen.colorPreset = 'custom';
        presetSelect.value = 'custom';
        const hex = root.querySelector(`[data-hex="${key}"]`);
        if (hex) hex.textContent = input.value;
        saveExportForm(this.form);
        this.refreshTitlePreview();
      });
    }

    // Initial values for title-screen controls.
    backgroundSelect.value =
      this.form.titleScreen.background.type === 'preset' ? this.form.titleScreen.background.value : 'dungeon';
    logoMode.value = this.form.titleScreen.logo && this.form.titleScreen.logo.type === 'image' ? 'image' : 'text';
    fontSelect.value = this.form.titleScreen.menuFont || 'serif';
    styleSelect.value = this.form.titleScreen.buttonStyle || 'rounded';
    presetSelect.value = this.form.titleScreen.colorPreset || 'gold';
    musicSelect.value = this.form.titleScreen.music || 'default';
    if (!musicSelect.value) musicSelect.value = 'default';
    this.refreshBackgroundUi();
    this.refreshLogoUi();
    this.refreshColorUi();
    this.refreshTitlePreview();

    this.refs.buildBtn.addEventListener('click', () => this.onBuildClick());
    this.refs.backBtn.addEventListener('click', () => this.goBack());
  }

  setFormDisabled(disabled) {
    if (!this.root) return;
    for (const el of this.root.querySelectorAll('input, select, textarea, button')) {
      if (el.closest('[data-ref="completionBox"]')) continue;
      el.disabled = disabled;
    }
    if (this.refs.buildBtn) this.refs.buildBtn.disabled = disabled;
  }

  // --- Live UI state -----------------------------------------------------------

  refreshSummary() {
    const payload = collectExportData(this.form);
    this.summaryData = summarizeExport(payload);
    this.payloadPreview = payload;
    const s = this.summaryData;
    const chips = [
      ['Game', `${payload.gameName} v${payload.version}`],
      ['Floors', `${s.floors}`],
      ['Tiles', `${s.tiles}`],
      ['Enemies', `${s.enemies}`],
      ['Bosses', `${s.bosses}`],
      ['Hero', s.heroName],
      ['Sprites', `${s.sprites}`],
      ['Songs', `${s.songs}`],
      ['SFX', `${s.effects}`]
    ];
    this.refs.summary.innerHTML = chips
      .map(([k, v]) => `<span class="export-chip">${esc(k)} <b>${esc(v)}</b></span>`)
      .join('');
  }

  refreshIconPreview() {
    const custom = this.form.iconData;
    this.refs.iconPreview.src = custom || 'assets/icon.png';
    if (!this.refs.iconNote.textContent) {
      this.refs.iconNote.textContent = custom ? 'Custom icon selected.' : 'Using the built-in Dungeon Forge icon.';
      this.refs.iconNote.className = 'exp-note';
    }
  }

  refreshBackgroundUi() {
    const bg = this.form.titleScreen.background;
    const select = this.root.querySelector('[data-title="backgroundPreset"]');
    let customOption = select.querySelector('option[value="custom"]');
    if (bg.type === 'image' && bg.value) {
      if (!customOption) {
        customOption = document.createElement('option');
        customOption.value = 'custom';
        customOption.textContent = 'Custom image';
        select.appendChild(customOption);
      }
      select.value = 'custom';
      this.refs.bgPreview.src = bg.value;
      this.refs.bgPreview.classList.add('visible');
      this.refs.bgRemove.hidden = false;
    } else {
      if (customOption) customOption.remove();
      select.value = bg.type === 'preset' ? bg.value : 'dungeon';
      this.refs.bgPreview.classList.remove('visible');
      this.refs.bgPreview.removeAttribute('src');
      this.refs.bgRemove.hidden = true;
    }
  }

  refreshLogoUi() {
    const logo = this.form.titleScreen.logo;
    const mode = this.root.querySelector('[data-title="logoMode"]');
    const hasImage = logo && logo.type === 'image' && logo.value;
    mode.value = hasImage ? 'image' : 'text';
    if (hasImage) {
      this.refs.logoPreview.src = logo.value;
      this.refs.logoPreview.classList.add('visible');
    } else {
      this.refs.logoPreview.classList.remove('visible');
      this.refs.logoPreview.removeAttribute('src');
    }
  }

  refreshColorUi() {
    const colors = this.form.titleScreen.colors;
    for (const input of this.root.querySelectorAll('[data-color]')) {
      const key = input.dataset.color;
      if (colors[key]) input.value = colors[key];
      const hex = this.root.querySelector(`[data-hex="${key}"]`);
      if (hex) hex.textContent = colors[key] || '';
    }
    const preset = this.root.querySelector('[data-title="colorPreset"]');
    if (preset) {
      preset.value = COLOR_PRESETS.some((p) => p.id === this.form.titleScreen.colorPreset)
        ? this.form.titleScreen.colorPreset
        : 'custom';
    }
  }

  refreshTitlePreview() {
    if (!this.refs.titlePreview) return;
    const font = EXPORT_FONTS.find((f) => f.id === this.form.titleScreen.menuFont) || EXPORT_FONTS[0];
    const style = BUTTON_STYLES.find((b) => b.id === this.form.titleScreen.buttonStyle);
    const title = (this.form.gameTitle || 'Your Game').toUpperCase();
    this.refs.titlePreview.innerHTML =
      `<span style="font-family:${esc(font.family)};color:${esc(this.form.titleScreen.colors.primary)};font-weight:700">${esc(title)}</span>` +
      `<br><span style="color:${esc(this.form.titleScreen.colors.text)}">${esc(style ? style.label : '')} buttons</span>`;
  }

  chooseFolder() {
    if (this.building) return;
    if (typeof window.showDirectoryPicker !== 'function') {
      this.dirHandle = null;
      lastDirectoryHandle = null;
      this.refreshFolderNote();
      return;
    }
    window
      .showDirectoryPicker({ id: 'dungeon-forge-export', mode: 'readwrite' })
      .then((handle) => {
        this.dirHandle = handle;
        lastDirectoryHandle = handle;
        this.refreshFolderNote();
        haptic('tick');
      })
      .catch((err) => {
        if (err && err.name === 'AbortError') return;
        this.refs.folderNote.textContent = `Folder picker error: ${err && err.message ? err.message : err}. The EXE will be saved to Downloads.`;
        this.refs.folderNote.className = 'exp-note error';
      });
  }

  refreshFolderNote() {
    if (!this.refs.folderNote) return;
    if (this.dirHandle) {
      this.refs.folderNote.textContent = `Output folder: "${this.dirHandle.name}" — the finished EXE will be saved directly into this folder.`;
      this.refs.folderNote.className = 'exp-note ok';
      this.refs.chooseFolder.textContent = `Folder: ${this.dirHandle.name}`;
    } else {
      const supported = typeof window.showDirectoryPicker === 'function';
      this.refs.folderNote.textContent = supported
        ? 'No folder chosen yet — the finished EXE will download to your Downloads folder. Click Choose Folder to pick one.'
        : 'This browser has no folder picker — the finished EXE will be saved to your Downloads folder.';
      this.refs.folderNote.className = 'exp-note';
      this.refs.chooseFolder.textContent = 'Choose Folder…';
    }
  }

  // --- Build UI updates --------------------------------------------------------

  setProgress(percent) {
    const p = Math.max(0, Math.min(100, Math.round(percent)));
    this.refs.progressFill.style.width = `${p}%`;
    this.refs.progressPct.textContent = `${p}%`;
  }

  logLine(message, cls = '') {
    if (!this.refs.log) return;
    const li = document.createElement('li');
    if (cls) li.className = cls;
    const time = new Date();
    const stamp = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}:${String(time.getSeconds()).padStart(2, '0')}`;
    li.textContent = `[${stamp}] ${message}`;
    this.refs.log.appendChild(li);
    while (this.refs.log.children.length > 140) this.refs.log.removeChild(this.refs.log.firstChild);
    this.refs.log.scrollTop = this.refs.log.scrollHeight;
  }

  setStatus(message, cls = '') {
    if (!this.refs.status) return;
    this.refs.status.textContent = message;
    this.refs.status.className = `exp-status${cls ? ` ${cls}` : ''}`;
  }

  resetBuildUi() {
    this.refs.log.innerHTML = '';
    this.refs.checks.innerHTML = '';
    this.refs.errorBox.hidden = true;
    this.refs.errorBox.innerHTML = '';
    this.refs.warningBox.hidden = true;
    this.refs.warningBox.innerHTML = '';
    this.refs.completionBox.hidden = true;
    this.refs.completionBox.innerHTML = '';
    this.refs.progressBar.className = 'exp-progress';
    this.setProgress(0);
  }

  onBuildProgress(info) {
    if (!this.root || !info) return;
    const phase = info.phase;
    if (phase !== 'runtime' && this.runtimeTimer) {
      clearInterval(this.runtimeTimer);
      this.runtimeTimer = null;
    }
    switch (phase) {
      case 'validate':
        this.setProgress(5);
        this.refs.progressLabel.textContent = 'Validating project';
        break;
      case 'collect':
        this.setProgress(11);
        this.refs.progressLabel.textContent = 'Collecting assets';
        break;
      case 'files': {
        const ratio = info.total ? info.done / info.total : 0;
        this.setProgress(12 + ratio * 34);
        this.refs.progressLabel.textContent = `Packaging files ${info.done}/${info.total}`;
        break;
      }
      case 'packaging':
        this.setProgress(54);
        this.refs.progressLabel.textContent = 'Packing game archive';
        break;
      case 'exe':
        this.setProgress(64);
        this.refs.progressLabel.textContent = 'Generating Windows EXE';
        break;
      case 'verify':
        this.setProgress(76);
        this.refs.progressLabel.textContent = 'Verifying EXE';
        break;
      case 'runtime':
        this.setProgress(85);
        this.refs.progressLabel.textContent = 'Testing exported runtime';
        if (!this.runtimeTimer) {
          let creep = 85;
          this.runtimeTimer = setInterval(() => {
            creep = Math.min(95, creep + 0.7);
            this.setProgress(creep);
          }, 350);
        }
        break;
      case 'done':
        this.refs.progressLabel.textContent = info.ok ? 'Build complete' : 'Build failed verification';
        break;
      default:
        break;
    }
    if (info.message) {
      this.setStatus(info.message);
      const isFileLine = info.message.startsWith('Packaging runtime file');
      const shouldLog =
        !isFileLine ||
        !info.done ||
        info.done === info.total ||
        info.done % 8 === 0;
      if (shouldLog) this.logLine(info.message);
    }
  }

  renderChecks(checks) {
    this.refs.checks.innerHTML = '';
    for (const check of checks || []) {
      const li = document.createElement('li');
      const advisory = !!check.advisory;
      li.className = check.pass ? 'pass' : advisory ? 'warn' : 'fail';
      const mark = document.createElement('span');
      mark.className = 'mark';
      mark.textContent = check.pass ? '✓' : advisory ? '!' : '✗';
      const body = document.createElement('span');
      body.textContent = check.name || '';
      if (check.detail) {
        const detail = document.createElement('span');
        detail.className = 'detail';
        detail.textContent = ` — ${check.detail}`;
        body.appendChild(detail);
      }
      li.appendChild(mark);
      li.appendChild(body);
      this.refs.checks.appendChild(li);
    }
  }

  renderListBox(el, title, items, cls) {
    if (!items || !items.length) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    el.hidden = false;
    el.className = `exp-box ${cls}`;
    el.innerHTML = `<h3>${esc(title)}</h3><ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
  }

  onBuildFinished(result, savedTo) {
    if (!this.root) return;
    if (this.runtimeTimer) {
      clearInterval(this.runtimeTimer);
      this.runtimeTimer = null;
    }
    this.renderChecks(result.checks);
    this.renderListBox(this.refs.warningBox, 'Warnings', result.warnings, 'warning');
    this.renderListBox(this.refs.errorBox, 'Build errors', result.errors, 'error');

    if (result.ok) {
      this.refs.progressBar.className = 'exp-progress done';
      this.setProgress(100);
      this.refs.progressLabel.textContent = 'Build successful';
      this.setStatus(`${result.filename} built successfully and saved to ${savedTo}.`, 'ok');
      this.logLine(`SUCCESS: ${result.filename} (${formatBytes(result.exeBytes.length)}) saved to ${savedTo}.`, 'ok');
      for (const c of result.checks || []) {
        if (!c.pass && c.advisory) this.logLine(`Warning: ${c.name}${c.detail ? ` — ${c.detail}` : ''}`, 'warn');
      }
      const box = this.refs.completionBox;
      box.hidden = false;
      box.className = 'exp-box success';
      const s = result.summary || this.summaryData;
      box.innerHTML =
        `<h3>BUILD COMPLETE — ${esc(result.filename)}</h3>` +
        `<div>Saved to ${esc(savedTo)} · ${esc(formatBytes(result.exeBytes.length))} · ${result.fileCount} packaged files</div>` +
        `<div style="margin-top:6px;font-size:11px;opacity:.9">` +
        `${esc(s.floors)} floor(s) · ${esc(s.tiles)} tiles · ${esc(s.enemies)} enemies · ${esc(s.heroName)} · ` +
        `${esc(s.sprites)} custom sprites · ${esc(s.songs)} songs · ${esc(s.effects)} sound effects. ` +
        `Double-click the EXE on Windows to play — no editor, no internet needed.</div>`;
      const row = document.createElement('div');
      row.className = 'exp-inline';
      row.style.marginTop = '10px';
      const dl = document.createElement('button');
      dl.type = 'button';
      dl.className = 'exp-btn gold';
      dl.textContent = 'Download a Copy';
      dl.addEventListener('click', () => downloadBlob(result.blob, result.filename));
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'exp-btn ghost';
      again.textContent = 'Build Again';
      again.addEventListener('click', () => {
        this.refs.buildCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      row.appendChild(dl);
      row.appendChild(again);
      box.appendChild(row);
      this.refs.footerNote.textContent = `${result.filename} is ready in ${savedTo}. You can build again after changing any setting.`;
      haptic('impact');
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification('Dungeon Forge', { body: `${result.filename} built successfully!` });
        }
      } catch (err) {
        // Notifications are optional.
      }
    } else {
      this.refs.progressBar.className = 'exp-progress error';
      this.setProgress(Math.max(8, Math.min(99, this.lastProgress || 46)));
      this.refs.progressLabel.textContent = 'Build failed';
      this.setStatus(
        `Build failed — ${result.errors && result.errors.length ? result.errors[0] : 'see the errors below'}`,
        'error'
      );
      this.logLine('BUILD FAILED', 'error');
      for (const err of result.errors || []) this.logLine(err, 'error');
      const box = this.refs.completionBox;
      box.hidden = false;
      box.className = 'exp-box error';
      box.innerHTML = `<h3>BUILD FAILED</h3><div>No EXE was saved. Fix the errors listed above and try again.</div>`;
      this.refs.footerNote.textContent = 'The build did not pass validation or verification. See the error report above.';
      haptic('tick');
    }
  }

  async onBuildClick() {
    if (this.building || this.leaving) return;
    this.form.gameTitle = String(this.fields.gameTitle.value || '').trim();
    this.form.version = String(this.fields.version.value || '').trim();
    this.form.developer = String(this.fields.developer.value || '').trim();
    this.form.description = String(this.fields.description.value || '').trim();
    this.form.exeFilename = sanitizeExeFilename(this.fields.exeFilename.value || defaultExeFilename(this.form.gameTitle));
    this.fields.exeFilename.value = this.form.exeFilename;
    saveExportForm(this.form);

    this.resetBuildUi();
    const precheck = validateExportForm(this.form);
    if (!precheck.ok) {
      this.renderChecks(precheck.checks);
      this.renderListBox(this.refs.warningBox, 'Warnings', precheck.warnings, 'warning');
      this.renderListBox(this.refs.errorBox, 'Build errors', precheck.errors, 'error');
      this.onBuildFinished({ ok: false, errors: precheck.errors, warnings: precheck.warnings, checks: precheck.checks }, null);
      return;
    }

    this.building = true;
    this.setFormDisabled(true);
    this.refs.buildBtn.textContent = 'BUILDING WINDOWS GAME…';
    this.refs.buildCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    this.logLine(`Starting build for "${this.form.gameTitle}" v${this.form.version}`, '');
    this.logLine(`Target filename: ${this.form.exeFilename}`, '');

    try {
      const result = await buildGameExe(this.form, {
        onProgress: (info) => {
          if (!this.root) return;
          this.onBuildProgress(info);
          this.lastProgress = parseFloat(this.refs.progressPct.textContent) || 0;
        }
      });
      if (!this.root || this.leaving) return;
      if (!result.ok) {
        this.building = false;
        this.refs.buildBtn.textContent = 'BUILD WINDOWS GAME';
        this.setFormDisabled(false);
        this.onBuildFinished(result, null);
        return;
      }

      // Save the finished EXE to the chosen folder or the Downloads folder.
      let savedTo = null;
      if (this.dirHandle) {
        try {
          this.logLine(`Writing ${result.filename} to folder "${this.dirHandle.name}"…`);
          await writeExeToDirectory(this.dirHandle, result.filename, result.exeBytes);
          savedTo = `folder "${this.dirHandle.name}"`;
        } catch (err) {
          result.ok = false;
          result.errors = [
            ...(result.errors || []),
            `Could not save to the chosen folder: ${err && err.message ? err.message : err}`
          ];
          result.checks = [
            ...(result.checks || []),
            { name: 'EXE saved to the chosen folder', pass: false, detail: err && err.message ? err.message : String(err) }
          ];
        }
      } else {
        downloadBlob(result.blob, result.filename);
        savedTo = 'your Downloads folder';
        result.checks = [
          ...(result.checks || []),
          { name: 'EXE saved to the Downloads folder', pass: true, detail: result.filename }
        ];
      }
      if (!result.ok) {
        this.building = false;
        this.refs.buildBtn.textContent = 'BUILD WINDOWS GAME';
        this.setFormDisabled(false);
        this.onBuildFinished(result, null);
        return;
      }
      this.building = false;
      this.refs.buildBtn.textContent = 'BUILD WINDOWS GAME';
      this.setFormDisabled(false);
      this.onBuildFinished(result, savedTo);
    } catch (err) {
      if (!this.root || this.leaving) return;
      this.building = false;
      this.refs.buildBtn.textContent = 'BUILD WINDOWS GAME';
      this.setFormDisabled(false);
      const message = err && err.message ? err.message : String(err);
      this.onBuildFinished(
        {
          ok: false,
          errors: [message],
          warnings: [],
          checks: [{ name: 'Export completed', pass: false, detail: message }]
        },
        null
      );
    }
  }

  goBack() {
    if (this.leaving) return;
    this.leaving = true;
    saveExportForm(this.form);
    this.scene.start(this.from === 'Builder' ? 'Builder' : 'Menu');
  }

  update() {
    // The export window is entirely DOM-driven over the Phaser canvas.
  }
}
