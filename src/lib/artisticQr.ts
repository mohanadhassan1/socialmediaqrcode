import QRCode from "qrcode";
import jsQR from "jsqr";

/**
 * Artistic QR renderer.
 *
 * Scanners only sample the *center* of each module, so we can let an image
 * show through everywhere else. Each data module gets a small dot at its
 * center whose color is pushed dark (bit = 1) or light (bit = 0) far enough
 * for the decoder to threshold it correctly. Finder + alignment patterns are
 * always drawn solid, and error correction is forced to H.
 */

export type DotShape = "square" | "rounded" | "circle" | "diamond" | "sparkle";
export type EyeShape = "square" | "rounded" | "circle" | "leaf";
export type ImageFit = "cover" | "contain";

export interface ArtisticOptions {
  text: string;
  size: number;
  margin: number;
  image: HTMLImageElement | null;
  imageFit: ImageFit;
  /** 0.3 – 1: how much of the module area the image occupies */
  imageScale: number;
  /** Lighten the whole image so only dark dots carry data ("mosaic" look) */
  washImage: boolean;
  /** Draw dots for light modules too (needed when the image is visible) */
  drawLightDots: boolean;
  /** Take dot colors from the image instead of flat dark/light colors */
  useImageColors: boolean;
  dotShape: DotShape;
  /** Fraction of a module covered by the dot, 0.3 – 1 */
  dotSize: number;
  /** 0 – 1: how hard colors are pushed toward dark/light */
  contrast: number;
  darkColor: string;
  lightColor: string;
  background: string;
  eyeShape: EyeShape;
  eyeOuterColor: string;
  eyeInnerColor: string;
  frame: { enabled: boolean; color: string; caption: string };
}

type RGB = [number, number, number];

// ---------- color helpers ----------

export function hexToRgb(hex: string): RGB {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const v = parseInt(h, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function rgbToHex([r, g, b]: RGB): string {
  return (
    "#" +
    [r, g, b]
      .map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0"))
      .join("")
  );
}

const rgbCss = ([r, g, b]: RGB) => `rgb(${r | 0},${g | 0},${b | 0})`;

function luminance([r, g, b]: RGB): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function saturation([r, g, b]: RGB): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function thresholds(contrast: number) {
  return {
    darkMax: 0.42 - 0.14 * contrast, // 0.42 … 0.28
    lightMin: 0.7 + 0.14 * contrast, // 0.70 … 0.84
  };
}

/** Scale a color toward black until its luminance is at most `max`. */
function toDark(c: RGB, max: number): RGB {
  const l = luminance(c);
  if (l <= max) return c;
  const k = max / l;
  return [c[0] * k, c[1] * k, c[2] * k];
}

/** Blend a color toward white until its luminance is at least `min`. */
function toLight(c: RGB, min: number): RGB {
  const l = luminance(c);
  if (l >= min) return c;
  const k = (min - l) / (1 - l);
  return [c[0] + (255 - c[0]) * k, c[1] + (255 - c[1]) * k, c[2] + (255 - c[2]) * k];
}

/**
 * Suggest a dark and an accent color from an image: the average of its
 * strongly saturated pixels, pushed dark enough to scan.
 */
export function suggestColors(img: HTMLImageElement): { dark: string; accent: string } {
  const s = 48;
  const cv = document.createElement("canvas");
  cv.width = s;
  cv.height = s;
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, s, s);
  const { data } = ctx.getImageData(0, 0, s, s);

  let r = 0, g = 0, b = 0, w = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const c: RGB = [data[i], data[i + 1], data[i + 2]];
    const l = luminance(c);
    if (l > 0.9) continue; // skip near-white background
    const weight = saturation(c) * 2 + (1 - l);
    r += c[0] * weight;
    g += c[1] * weight;
    b += c[2] * weight;
    w += weight;
  }
  const accent: RGB = w ? [r / w, g / w, b / w] : [0, 0, 0];
  return { accent: rgbToHex(accent), dark: rgbToHex(toDark(accent, 0.22)) };
}

// ---------- geometry helpers ----------

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number | [number, number, number, number],
) {
  const [tl, tr, br, bl] = (Array.isArray(r) ? r : [r, r, r, r]).map((v) =>
    Math.min(v, w / 2, h / 2),
  );
  ctx.moveTo(x + tl, y);
  ctx.arcTo(x + w, y, x + w, y + h, tr);
  ctx.arcTo(x + w, y + h, x, y + h, br);
  ctx.arcTo(x, y + h, x, y, bl);
  ctx.arcTo(x, y, x + w, y, tl);
  ctx.closePath();
}

function dotPath(
  ctx: CanvasRenderingContext2D,
  shape: DotShape,
  cx: number,
  cy: number,
  d: number,
) {
  const h = d / 2;
  switch (shape) {
    case "square":
      ctx.rect(cx - h, cy - h, d, d);
      break;
    case "rounded":
      roundRectPath(ctx, cx - h, cy - h, d, d, d * 0.3);
      break;
    case "circle":
      ctx.moveTo(cx + h, cy);
      ctx.arc(cx, cy, h, 0, Math.PI * 2);
      break;
    case "diamond": {
      const r = h * 1.3;
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      break;
    }
    case "sparkle": {
      const r = h * 1.45;
      const k = r * 0.28; // pull of the curves toward center → arm thickness
      ctx.moveTo(cx, cy - r);
      ctx.quadraticCurveTo(cx + k, cy - k, cx + r, cy);
      ctx.quadraticCurveTo(cx + k, cy + k, cx, cy + r);
      ctx.quadraticCurveTo(cx - k, cy + k, cx - r, cy);
      ctx.quadraticCurveTo(cx - k, cy - k, cx, cy - r);
      ctx.closePath();
      break;
    }
  }
}

function eyePath(
  ctx: CanvasRenderingContext2D,
  shape: EyeShape,
  x: number,
  y: number,
  s: number,
  corner: "tl" | "tr" | "bl",
) {
  switch (shape) {
    case "square":
      ctx.rect(x, y, s, s);
      break;
    case "rounded":
      roundRectPath(ctx, x, y, s, s, s * 0.28);
      break;
    case "circle":
      ctx.moveTo(x + s, y + s / 2);
      ctx.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2);
      break;
    case "leaf": {
      // Outer corner fully rounded, corner facing the code's center sharp.
      // Radii order: [top-left, top-right, bottom-right, bottom-left]
      const big = s * 0.45;
      const small = s * 0.07;
      const radii: Record<typeof corner, [number, number, number, number]> = {
        tl: [big, small, 0, small],
        tr: [small, big, small, 0],
        bl: [small, 0, small, big],
      };
      roundRectPath(ctx, x, y, s, s, radii[corner]);
      break;
    }
  }
}

/** Alignment-pattern centers for a QR version (ISO/IEC 18004 Annex E). */
function alignmentCenters(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const size = version * 4 + 17;
  const step = size === 145 ? 26 : Math.ceil((size - 13) / (2 * count - 2)) * 2;
  const pos = [size - 7];
  for (let i = 1; i < count - 1; i++) pos[i] = pos[i - 1] - step;
  pos.push(6);
  return pos.reverse();
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image"));
    img.src = src;
  });
}

// ---------- renderer ----------

export function frameGeometry(size: number, frame: ArtisticOptions["frame"]) {
  if (!frame.enabled) return { pad: 0, caption: 0, width: size, height: size };
  const pad = Math.round(size * 0.09);
  const caption = frame.caption.trim() ? Math.round(size * 0.13) : 0;
  return { pad, caption, width: size + pad * 2, height: size + pad * 2 + caption };
}

export async function renderArtisticQr(canvas: HTMLCanvasElement, o: ArtisticOptions) {
  const qr = QRCode.create(o.text, { errorCorrectionLevel: "H" });
  const n = qr.modules.size;
  const total = n + o.margin * 2;
  const cell = o.size / total;
  const geo = frameGeometry(o.size, o.frame);

  canvas.width = geo.width;
  canvas.height = geo.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  const { darkMax, lightMin } = thresholds(o.contrast);
  const bgRgb = toLight(hexToRgb(o.background), lightMin);
  const lightRgb = toLight(hexToRgb(o.lightColor), lightMin);
  const darkRgb = toDark(hexToRgb(o.darkColor), darkMax);

  // ---- 1. Build the QR-sized "art" layer (background + image) ----
  const art = document.createElement("canvas");
  art.width = Math.ceil(o.size);
  art.height = Math.ceil(o.size);
  const actx = art.getContext("2d", { willReadFrequently: true })!;
  actx.fillStyle = rgbCss(bgRgb);
  actx.fillRect(0, 0, art.width, art.height);

  const areaStart = o.margin * cell;
  const areaSize = n * cell;

  if (o.image) {
    const box = areaSize * o.imageScale;
    const bx = areaStart + (areaSize - box) / 2;
    const iw = o.image.naturalWidth || o.image.width;
    const ih = o.image.naturalHeight || o.image.height;
    const scale = o.imageFit === "cover" ? Math.max(box / iw, box / ih) : Math.min(box / iw, box / ih);
    const w = iw * scale;
    const h = ih * scale;
    actx.save();
    actx.beginPath();
    actx.rect(bx, bx, box, box);
    actx.clip();
    actx.imageSmoothingQuality = "high";
    actx.drawImage(o.image, bx + (box - w) / 2, bx + (box - h) / 2, w, h);
    actx.restore();
  }

  // Sample the average color under each module (before any washing).
  const sampler = document.createElement("canvas");
  sampler.width = n;
  sampler.height = n;
  const sctx = sampler.getContext("2d", { willReadFrequently: true })!;
  sctx.imageSmoothingQuality = "high";
  sctx.drawImage(art, areaStart, areaStart, areaSize, areaSize, 0, 0, n, n);
  const samples = sctx.getImageData(0, 0, n, n).data;
  const sampleAt = (r: number, c: number): RGB => {
    const i = (r * n + c) * 4;
    return [samples[i], samples[i + 1], samples[i + 2]];
  };

  // Optionally lighten the whole picture so it can act as the light layer.
  if (o.washImage && o.image) {
    const img = actx.getImageData(0, 0, art.width, art.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const c = toLight([d[i], d[i + 1], d[i + 2]], lightMin + 0.04);
      d[i] = c[0];
      d[i + 1] = c[1];
      d[i + 2] = c[2];
    }
    actx.putImageData(img, 0, 0);
  }

  // ---- 2. Compose onto the output canvas ----
  ctx.save();
  ctx.fillStyle = o.frame.enabled ? "#ffffff" : rgbCss(bgRgb);
  ctx.fillRect(0, 0, geo.width, geo.height);
  ctx.translate(geo.pad, geo.pad);
  ctx.drawImage(art, 0, 0);

  // Quiet zone must stay clean & light.
  ctx.fillStyle = rgbCss(bgRgb);
  ctx.beginPath();
  ctx.rect(0, 0, o.size, o.size);
  ctx.rect(areaStart, areaStart, areaSize, areaSize);
  ctx.fill("evenodd");

  const inFinder = (r: number, c: number) =>
    (r < 8 && c < 8) || (r < 8 && c >= n - 8) || (r >= n - 8 && c < 8);

  const align = new Set<number>();
  const centers = alignmentCenters(qr.version);
  for (const ar of centers)
    for (const ac of centers) {
      if ((ar === 6 && ac === 6) || (ar === 6 && ac === n - 7) || (ar === n - 7 && ac === 6)) continue;
      for (let dr = -2; dr <= 2; dr++)
        for (let dc = -2; dc <= 2; dc++) align.add((ar + dr) * n + (ac + dc));
    }

  const pickDark = (r: number, c: number): RGB => {
    if (!o.useImageColors || !o.image) return darkRgb;
    const s = sampleAt(r, c);
    // Near-white / grey areas would turn into muddy grey — use the brand dark.
    if (luminance(s) > 0.65 && saturation(s) < 0.18) return darkRgb;
    return toDark(s, darkMax);
  };
  const pickLight = (r: number, c: number): RGB => {
    if (!o.useImageColors || !o.image) return lightRgb;
    return toLight(sampleAt(r, c), lightMin);
  };

  const d = cell * Math.max(0.3, Math.min(1, o.dotSize));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (inFinder(r, c) || align.has(r * n + c)) continue;
      const dark = qr.modules.get(r, c) === 1;
      if (!dark && !o.drawLightDots) continue;
      const cx = (c + o.margin + 0.5) * cell;
      const cy = (r + o.margin + 0.5) * cell;
      ctx.fillStyle = rgbCss(dark ? pickDark(r, c) : pickLight(r, c));
      ctx.beginPath();
      dotPath(ctx, o.dotShape, cx, cy, d);
      ctx.fill();
    }
  }

  // Alignment patterns: solid 5×5 blocks with a tidy look.
  for (const ar of centers)
    for (const ac of centers) {
      if ((ar === 6 && ac === 6) || (ar === 6 && ac === n - 7) || (ar === n - 7 && ac === 6)) continue;
      const x = (ac - 2 + o.margin) * cell;
      const y = (ar - 2 + o.margin) * cell;
      ctx.fillStyle = rgbCss(bgRgb);
      ctx.beginPath();
      roundRectPath(ctx, x - cell * 0.3, y - cell * 0.3, cell * 5.6, cell * 5.6, cell * 1.2);
      ctx.fill();
      ctx.fillStyle = rgbCss(toDark(hexToRgb(o.eyeOuterColor), darkMax));
      ctx.beginPath();
      eyePath(ctx, o.eyeShape === "leaf" ? "rounded" : o.eyeShape, x, y, cell * 5, "tl");
      eyePath(ctx, o.eyeShape === "leaf" ? "rounded" : o.eyeShape, x + cell, y + cell, cell * 3, "tl");
      ctx.fill("evenodd");
      ctx.fillStyle = rgbCss(toDark(hexToRgb(o.eyeInnerColor), darkMax));
      ctx.beginPath();
      dotPath(ctx, "rounded", x + cell * 2.5, y + cell * 2.5, cell);
      ctx.fill();
    }

  // Finder patterns ("eyes") on a clean light tab.
  const drawEye = (r0: number, c0: number, corner: "tl" | "tr" | "bl") => {
    const x = (c0 + o.margin) * cell;
    const y = (r0 + o.margin) * cell;
    ctx.fillStyle = rgbCss(bgRgb);
    ctx.beginPath();
    roundRectPath(ctx, x - cell, y - cell, cell * 9, cell * 9, cell * 1.6);
    ctx.fill();

    ctx.fillStyle = rgbCss(toDark(hexToRgb(o.eyeOuterColor), darkMax));
    ctx.beginPath();
    eyePath(ctx, o.eyeShape, x, y, cell * 7, corner);
    eyePath(ctx, o.eyeShape, x + cell, y + cell, cell * 5, corner);
    ctx.fill("evenodd");

    ctx.fillStyle = rgbCss(toDark(hexToRgb(o.eyeInnerColor), darkMax));
    ctx.beginPath();
    eyePath(ctx, o.eyeShape, x + cell * 2, y + cell * 2, cell * 3, corner);
    ctx.fill();
  };
  drawEye(0, 0, "tl");
  drawEye(0, n - 7, "tr");
  drawEye(n - 7, 0, "bl");
  ctx.restore();

  // ---- 3. Optional frame: scanner brackets + caption ----
  if (o.frame.enabled) {
    const { pad, caption } = geo;
    const fc = o.frame.color;
    const lw = Math.max(3, o.size * 0.012);
    const len = o.size * 0.14;
    const inset = pad * 0.4;
    const x0 = inset;
    const y0 = inset;
    const x1 = o.size + pad * 2 - inset;
    const y1 = o.size + pad * 2 - inset;
    const rad = pad * 0.45;
    ctx.strokeStyle = fc;
    ctx.lineWidth = lw;
    ctx.lineCap = "round";
    const corner = (ax: number, ay: number, sx: number, sy: number) => {
      ctx.beginPath();
      ctx.moveTo(ax, ay + sy * len);
      ctx.lineTo(ax, ay + sy * rad);
      ctx.quadraticCurveTo(ax, ay, ax + sx * rad, ay);
      ctx.lineTo(ax + sx * len, ay);
      ctx.stroke();
    };
    corner(x0, y0, 1, 1);
    corner(x1, y0, -1, 1);
    corner(x0, y1, 1, -1);
    corner(x1, y1, -1, -1);

    if (caption) {
      ctx.fillStyle = fc;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      let fontSize = caption * 0.55;
      const maxW = geo.width * 0.9;
      ctx.font = `800 ${fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      const text = o.frame.caption.trim().toUpperCase();
      const w = ctx.measureText(text).width;
      if (w > maxW) {
        fontSize *= maxW / w;
        ctx.font = `800 ${fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      }
      ctx.fillText(text, geo.width / 2, o.size + pad * 2 + caption * 0.4);
    }
  }
}

/**
 * Decode the rendered canvas at a reduced size (roughly what a phone sees)
 * and report whether it reads back the expected text.
 */
export function verifyScannable(canvas: HTMLCanvasElement, expected: string): boolean {
  const test = (target: number) => {
    const scale = target / Math.max(canvas.width, canvas.height);
    const w = Math.round(canvas.width * scale);
    const h = Math.round(canvas.height * scale);
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(canvas, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    const res = jsQR(data, w, h, { inversionAttempts: "dontInvert" });
    return res?.data === expected;
  };
  // Must decode both large and small to count as reliable.
  return test(720) && test(400);
}
