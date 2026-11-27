/**
 * Canvas work for scripts/build-run-history-icons.mjs, run inside a Playwright
 * page: `page.evaluate(iconToolsInPage, { op, ...args })`. One self-contained
 * function (page.evaluate sends only its source), switching on `op`:
 *
 *   prep     icons -> one colour sheet + one transparency sheet for the upscaler
 *   cut      upscaled sheets -> per-icon colour / transparency masters
 *   build    master + game icon -> icon at `scale` x the game's size, pinned back
 *            to the game's pixels by back-projection
 *   measure  built icon vs game icon, both on the app's paper at the game's size
 *            -> mean difference per channel (0-255)
 */
export async function iconToolsInPage({ op, ...args }) {
  const CELL = 160;
  const COLS = 6;
  /** Pixels at least this opaque keep their own colour when colours are pushed past an edge. */
  const SOLID_ENOUGH = 16;
  const PAPER = [243, 230, 196];

  const load = async (url) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  };
  const canvas = (width, height = width) => {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    return c;
  };
  const pixels = (source, width = source.width, height = source.height) => {
    const c = canvas(width, height);
    const g = c.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingQuality = "high";
    g.drawImage(source, 0, 0, width, height);
    return g.getImageData(0, 0, width, height).data;
  };
  /** Clean shrink: halve while possible, then one last step. */
  const shrink = (source, size) => {
    let current = source;
    let width = source.width;
    while (width / 2 >= size) {
      width = Math.round(width / 2);
      const c = canvas(width);
      const g = c.getContext("2d");
      g.imageSmoothingQuality = "high";
      g.drawImage(current, 0, 0, width, width);
      current = c;
    }
    return pixels(current, size, size);
  };
  const toUrl = (data, width, height = width) => {
    const c = canvas(width, height);
    c.getContext("2d").putImageData(new ImageData(data, width, height), 0, 0);
    return c.toDataURL("image/png");
  };
  /**
   * Opaque colours everywhere: each see-through pixel takes the average of its
   * already-filled neighbours, ring by ring, so no background colour exists
   * for an upscaler (or a shrink) to bleed into the edge.
   * @param {Uint8ClampedArray} rgba  @param {Uint8Array} valid 1 = keep this pixel's colour
   */
  const pushColoursOut = (rgba, valid, width, height) => {
    for (let pass = 0; pass < width + height; pass++) {
      const add = [];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = y * width + x;
          if (valid[i]) continue;
          let r = 0, g = 0, b = 0, n = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx, yy = y + dy;
              if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
              const j = yy * width + xx;
              if (!valid[j]) continue;
              r += rgba[j * 4]; g += rgba[j * 4 + 1]; b += rgba[j * 4 + 2]; n++;
            }
          }
          if (n) add.push([i, r / n, g / n, b / n]);
        }
      }
      if (!add.length) break;
      for (const [i, r, g, b] of add) {
        valid[i] = 1;
        rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = b;
      }
    }
    for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
    return rgba;
  };
  /** A game icon's colours with its edges pushed out, in a `size` square (icon centred). */
  const pushedColours = (image, size = image.width) => {
    const off = (size - image.width) / 2;
    const c = canvas(size);
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(image, off, off);
    const rgba = g.getImageData(0, 0, size, size).data;
    const valid = new Uint8Array(size * size);
    for (let i = 0; i < size * size; i++) valid[i] = rgba[i * 4 + 3] >= SOLID_ENOUGH ? 1 : 0;
    return pushColoursOut(rgba, valid, size, size);
  };

  if (op === "prep") {
    const rows = Math.ceil(args.icons.length / COLS);
    const color = canvas(CELL * COLS, CELL * rows);
    const alpha = canvas(CELL * COLS, CELL * rows);
    const cg = color.getContext("2d");
    const ag = alpha.getContext("2d");
    ag.fillStyle = "#000";
    ag.fillRect(0, 0, alpha.width, alpha.height);
    const layout = [];
    for (const [index, icon] of args.icons.entries()) {
      const image = await load(icon.url);
      const cellX = (index % COLS) * CELL, cellY = Math.floor(index / COLS) * CELL, off = (CELL - icon.size) / 2;
      const cell = canvas(CELL);
      cell.getContext("2d").putImageData(new ImageData(pushedColours(image, CELL), CELL, CELL), 0, 0);
      cg.drawImage(cell, cellX, cellY);
      const own = pixels(image);
      const mask = new Uint8ClampedArray(own.length);
      for (let i = 0; i < own.length; i += 4) { mask[i] = mask[i + 1] = mask[i + 2] = own[i + 3]; mask[i + 3] = 255; }
      const m = canvas(icon.size);
      m.getContext("2d").putImageData(new ImageData(mask, icon.size, icon.size), 0, 0);
      ag.drawImage(m, cellX + off, cellY + off);
      layout.push({ name: icon.name, x: cellX + off, y: cellY + off, size: icon.size });
    }
    return { width: color.width, layout, color: color.toDataURL("image/png"), alpha: alpha.toDataURL("image/png") };
  }

  if (op === "cut") {
    const [color, alpha] = await Promise.all([load(args.color), load(args.alpha)]);
    const k = color.width / args.width;
    const cut = (image, item) => {
      const c = canvas(Math.round(item.size * k));
      c.getContext("2d").drawImage(image, item.x * k, item.y * k, item.size * k, item.size * k, 0, 0, c.width, c.width);
      return toUrl(shrink(c, item.out), item.out);
    };
    return args.layout.map((item) => ({ name: item.name, color: cut(color, item), alpha: cut(alpha, item) }));
  }

  if (op === "build") {
    const [color, alpha, game] = await Promise.all([load(args.color), load(args.alpha), load(args.game)]);
    const L = game.width, k = args.scale, H = L * k;
    const hc = shrink(color, H), ha = shrink(alpha, H);
    const gamePixels = pixels(game);
    const gameColours = pushedColours(game);
    const high = [0, 1, 2, 3].map((ch) => Float32Array.from({ length: H * H }, (_, i) => (ch < 3 ? hc[i * 4 + ch] : ha[i * 4])));
    const low = [0, 1, 2, 3].map((ch) => Float32Array.from({ length: L * L }, (_, i) => (ch < 3 ? gameColours[i * 4 + ch] : gamePixels[i * 4 + 3])));
    const down = (a) => {
      const out = new Float32Array(L * L);
      for (let y = 0; y < H; y++) for (let x = 0; x < H; x++) out[Math.floor(y / k) * L + Math.floor(x / k)] += a[y * H + x];
      for (let i = 0; i < L * L; i++) out[i] /= k * k;
      return out;
    };
    const sample = (a, x, y) => {
      x = Math.max(0, Math.min(L - 1, x));
      y = Math.max(0, Math.min(L - 1, y));
      const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(L - 1, x0 + 1), y1 = Math.min(L - 1, y0 + 1), fx = x - x0, fy = y - y0;
      return (a[y0 * L + x0] * (1 - fx) + a[y0 * L + x1] * fx) * (1 - fy) + (a[y1 * L + x0] * (1 - fx) + a[y1 * L + x1] * fx) * fy;
    };
    for (let pass = 0; pass < args.passes; pass++) {
      for (let ch = 0; ch < 4; ch++) {
        const diff = down(high[ch]);
        for (let i = 0; i < L * L; i++) diff[i] = low[ch][i] - diff[i];
        const h = high[ch];
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < H; x++) {
            const v = h[y * H + x] + sample(diff, (x + 0.5) / k - 0.5, (y + 0.5) / k - 0.5);
            h[y * H + x] = v < 0 ? 0 : v > 255 ? 255 : v;
          }
        }
      }
    }
    const out = new Uint8ClampedArray(H * H * 4);
    for (let i = 0; i < H * H; i++) {
      const a = high[3][i];
      out[i * 4] = high[0][i]; out[i * 4 + 1] = high[1][i]; out[i * 4 + 2] = high[2][i];
      out[i * 4 + 3] = a < 2 ? 0 : a > 253 ? 255 : a;
    }
    return { png: toUrl(out, H), size: H };
  }

  if (op === "measure") {
    const [built, game] = await Promise.all([load(args.built), load(args.game)]);
    const L = game.width, k = built.width / L;
    const b = pixels(built), g = pixels(game);
    const flat = new Float32Array(L * L * 3);
    for (let y = 0; y < built.height; y++) {
      for (let x = 0; x < built.width; x++) {
        const i = y * built.width + x, j = Math.floor(y / k) * L + Math.floor(x / k), a = b[i * 4 + 3] / 255;
        for (let c = 0; c < 3; c++) flat[j * 3 + c] += (b[i * 4 + c] * a + PAPER[c] * (1 - a)) / (k * k);
      }
    }
    let sum = 0;
    for (let j = 0; j < L * L; j++) {
      const a = g[j * 4 + 3] / 255;
      for (let c = 0; c < 3; c++) sum += Math.abs(flat[j * 3 + c] - (g[j * 4 + c] * a + PAPER[c] * (1 - a)));
    }
    return sum / (L * L * 3);
  }

  throw new Error(`unknown op ${op}`);
}
