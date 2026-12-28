// Code-only pixel art: small indexed-colour buffers turned into canvas textures.
// Nothing here needs an image file; every pixel of every character is authored in
// the sprite modules and rendered at runtime.

export class PixelBuffer {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height);
  }

  get(x, y) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return 0;
    return this.data[y * this.width + x];
  }

  px(x, y, color) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.data[y * this.width + x] = color;
  }

  rect(x, y, w, h, color) {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) this.px(xx, yy, color);
    }
  }

  ellipse(cx, cy, rx, ry, color) {
    const top = Math.floor(cy - ry);
    const bottom = Math.ceil(cy + ry);
    const left = Math.floor(cx - rx);
    const right = Math.ceil(cx + rx);
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1.05) this.px(x, y, color);
      }
    }
  }

  line(x0, y0, x1, y1, color, thickness = 1) {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let guard = 0;
    const r = Math.floor((thickness - 1) / 2);
    while (guard++ < 500) {
      for (let oy = -r; oy <= r; oy++) {
        for (let ox = -r; ox <= r; ox++) this.px(x0 + ox, y0 + oy, color);
      }
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  /// Adds a 1px border around every non-transparent shape.
  outline(color) {
    const copy = this.data.slice();
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (copy[y * this.width + x] !== 0) continue;
        let touches = false;
        for (let oy = -1; oy <= 1 && !touches; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            if (ox === 0 && oy === 0) continue;
            const nx = x + ox;
            const ny = y + oy;
            if (nx < 0 || ny < 0 || nx >= this.width || ny >= this.height) continue;
            if (copy[ny * this.width + nx] !== 0) {
              touches = true;
              break;
            }
          }
        }
        if (touches) this.data[y * this.width + x] = color;
      }
    }
  }

  toCanvas(palette) {
    const canvas = document.createElement('canvas');
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext('2d');
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const idx = this.data[y * this.width + x];
        const color = palette[idx];
        if (!idx || color == null) continue;
        ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return canvas;
  }
}

/// Turns a buffer into a texture named `key`.
export function renderPixelBuffer(scene, buffer, palette, key) {
  if (scene.textures.exists(key)) return;
  scene.textures.addCanvas(key, buffer.toCanvas(palette));
}

/// Renders a classic 2D matrix of palette indexes as a texture.
export function renderPixelArt(scene, pixels, palette, key, scale = 1) {
  if (scene.textures.exists(key)) return;
  const buffer = new PixelBuffer(pixels[0].length, pixels.length);
  for (let y = 0; y < pixels.length; y++) {
    for (let x = 0; x < pixels[y].length; x++) buffer.px(x, y, pixels[y][x]);
  }
  if (scale === 1) {
    scene.textures.addCanvas(key, buffer.toCanvas(palette));
    return;
  }
  const source = buffer.toCanvas(palette);
  const canvas = document.createElement('canvas');
  canvas.width = buffer.width * scale;
  canvas.height = buffer.height * scale;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  scene.textures.addCanvas(key, canvas);
}
