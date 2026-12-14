/**
 * Sketch mode — the user composes a layout by pasting furniture photos onto
 * a photo of their room. Everything here is framework-free so the page can
 * keep the state across wizard steps and compose it at generate time.
 *
 * Coordinates: x / w are % of the canvas width, y / h are % of the canvas
 * height. The canvas always has the background photo's aspect ratio, so the
 * percentages map 1:1 onto the real photo.
 */

export interface SketchBackground {
  file: File;
  url: string;   // object URL, owned by the page
  w: number;     // natural pixel size
  h: number;
}

export interface SketchAsset {
  id: string;
  name: string;
  file: File;    // what is sent to the AI (cut-out PNG after background removal)
  url: string;   // object URL of `file`
  natW: number;
  natH: number;
  cutout: boolean;
}

export interface SketchItem {
  id: string;
  assetId: string;
  name: string;
  x: number; y: number; w: number; h: number;      // visible frame (after crop)
  cropL: number; cropR: number; cropT: number; cropB: number; // 0..1 of the image
  rotation: number;  // degrees, in the picture plane
  rotY: number;      // degrees, turn around the vertical axis (-75..75)
  flipX: boolean;
  opacity: number;   // 0.2..1
  locked: boolean;
}

export interface SketchState {
  bg: SketchBackground | null;
  assets: SketchAsset[];
  items: SketchItem[];       // back → front
}

export const EMPTY_SKETCH: SketchState = { bg: null, assets: [], items: [] };

/** How strictly the AI must follow the composed layout. */
export type SketchFidelity = 'exact' | 'balanced' | 'creative';

export interface SketchLayoutEntry {
  index: number;            // 1-based, matches the order of the reference photos
  name: string;
  box: { x: number; y: number; w: number; h: number }; // % of the photo
  rotation: number;
  turn: number;
  mirrored: boolean;
  depth: 'background' | 'midground' | 'foreground';
  region: string;
}

export const DEFAULT_ASPECT = 4 / 3;

export const uid = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image load failed'));
    img.src = src;
  });
}

/** Full (uncropped) image size of an item, in canvas %. */
export function fullSize(it: SketchItem): { fw: number; fh: number } {
  return {
    fw: it.w / Math.max(0.05, 1 - it.cropL - it.cropR),
    fh: it.h / Math.max(0.05, 1 - it.cropT - it.cropB),
  };
}

/** Height (% of canvas height) that keeps an image's true aspect at width `w` (% of canvas width). */
export function heightFor(w: number, natW: number, natH: number, canvasAspect: number): number {
  return w * canvasAspect * (natH / Math.max(1, natW));
}

// ── Composition ───────────────────────────────────────────────────────────

/** Renders the layout at the background's native resolution (longest side capped). */
export async function composeSketch(state: SketchState, maxSide = 1600): Promise<File> {
  const aspect = state.bg ? state.bg.w / state.bg.h : DEFAULT_ASPECT;
  let W: number, H: number;
  if (state.bg) {
    const k = Math.min(1, maxSide / Math.max(state.bg.w, state.bg.h));
    W = Math.round(state.bg.w * k); H = Math.round(state.bg.h * k);
  } else {
    W = maxSide; H = Math.round(maxSide / aspect);
  }
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';

  if (state.bg) {
    const bg = await loadImage(state.bg.url);
    ctx.drawImage(bg, 0, 0, W, H);
  } else {
    ctx.fillStyle = '#e9e4dc';
    ctx.fillRect(0, 0, W, H);
  }

  const assets = new Map(state.assets.map((a) => [a.id, a]));
  for (const it of state.items) {
    const asset = assets.get(it.assetId);
    if (!asset) continue;
    let img: HTMLImageElement;
    try { img = await loadImage(asset.url); } catch { continue; }
    const fx = (it.x / 100) * W, fy = (it.y / 100) * H;
    const fw = (it.w / 100) * W, fh = (it.h / 100) * H;
    const { fw: fullW, fh: fullH } = fullSize(it);
    const iw = (fullW / 100) * W, ih = (fullH / 100) * H;
    const ox = -it.cropL * iw, oy = -it.cropT * ih;

    ctx.save();
    ctx.globalAlpha = it.opacity;
    ctx.translate(fx + fw / 2, fy + fh / 2);
    ctx.rotate((it.rotation * Math.PI) / 180);
    // A turn around the vertical axis foreshortens the width.
    ctx.scale(Math.max(0.15, Math.cos((it.rotY * Math.PI) / 180)) * (it.flipX ? -1 : 1), 1);
    ctx.beginPath();
    ctx.rect(-fw / 2, -fh / 2, fw, fh);
    ctx.clip();
    ctx.drawImage(img, ox - fw / 2, oy - fh / 2, iw, ih);
    ctx.restore();
  }

  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
  if (!blob) throw new Error('compose failed');
  return new File([blob], 'sketch-layout.jpg', { type: 'image/jpeg' });
}

/** Cropped/turned copy of an item's photo, so the AI sees exactly what was placed. */
export async function renderItemReference(state: SketchState, it: SketchItem, maxSide = 1024): Promise<File | null> {
  const asset = state.assets.find((a) => a.id === it.assetId);
  if (!asset) return null;
  const img = await loadImage(asset.url);
  const sx = it.cropL * img.naturalWidth, sy = it.cropT * img.naturalHeight;
  const sw = Math.max(1, (1 - it.cropL - it.cropR) * img.naturalWidth);
  const sh = Math.max(1, (1 - it.cropT - it.cropB) * img.naturalHeight);
  const k = Math.min(1, maxSide / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  const ctx = c.getContext('2d')!;
  if (!asset.cutout) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); }
  if (it.flipX) { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  const type = asset.cutout ? 'image/png' : 'image/jpeg';
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, type, 0.92));
  return blob ? new File([blob], `piece-${it.id}.${asset.cutout ? 'png' : 'jpg'}`, { type }) : null;
}

/** Plain-language placement for each piece, sent to the AI with the images. */
export function describeLayout(state: SketchState): SketchLayoutEntry[] {
  return state.items.map((it, i) => {
    const cx = it.x + it.w / 2;
    const bottom = it.y + it.h;
    const horiz = cx < 33 ? 'left' : cx > 67 ? 'right' : 'centre';
    const depth: SketchLayoutEntry['depth'] = bottom > 82 ? 'foreground' : bottom < 55 ? 'background' : 'midground';
    const vert = it.y + it.h / 2 < 35 ? 'upper' : it.y + it.h / 2 > 70 ? 'lower' : 'middle';
    return {
      index: i + 1,
      name: it.name.trim() || `item ${i + 1}`,
      box: { x: round1(it.x), y: round1(it.y), w: round1(it.w), h: round1(it.h) },
      rotation: Math.round(it.rotation),
      turn: Math.round(it.rotY),
      mirrored: it.flipX,
      depth,
      region: `${vert} ${horiz}`,
    };
  });
}

const round1 = (n: number) => Math.round(n * 10) / 10;

// ── Background removal (local, for plain studio backdrops) ───────────────

/**
 * Removes a plain backdrop by flood-filling from the image border with a
 * colour tolerance, then feathering the edge. Works for catalogue photos on
 * white/grey backgrounds; returns null when the border is not uniform enough.
 */
export async function removePlainBackground(file: File, tolerance = 34): Promise<File | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const k = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
    const W = Math.max(1, Math.round(img.naturalWidth * k)), H = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, W, H);
    const data = ctx.getImageData(0, 0, W, H);
    const px = data.data;

    // Reference colour = median-ish of the border; bail out if the border is busy.
    const border: number[][] = [];
    const sample = (x: number, y: number) => { const o = (y * W + x) * 4; border.push([px[o], px[o + 1], px[o + 2]]); };
    for (let x = 0; x < W; x += 3) { sample(x, 0); sample(x, H - 1); }
    for (let y = 0; y < H; y += 3) { sample(0, y); sample(W - 1, y); }
    const ref = [0, 1, 2].map((ch) => border.map((p) => p[ch]).sort((a, b) => a - b)[border.length >> 1]);
    const dist = (o: number) => Math.abs(px[o] - ref[0]) + Math.abs(px[o + 1] - ref[1]) + Math.abs(px[o + 2] - ref[2]);
    const uniform = border.filter((p) => Math.abs(p[0] - ref[0]) + Math.abs(p[1] - ref[1]) + Math.abs(p[2] - ref[2]) < tolerance).length / border.length;
    if (uniform < 0.7) return null;

    const bgMask = new Uint8Array(W * H);
    const stack: number[] = [];
    const push = (x: number, y: number) => {
      const i = y * W + x;
      if (bgMask[i] || dist(i * 4) >= tolerance) return;
      bgMask[i] = 1; stack.push(i);
    };
    for (let x = 0; x < W; x++) { push(x, 0); push(x, H - 1); }
    for (let y = 0; y < H; y++) { push(0, y); push(W - 1, y); }
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % W, y = (i / W) | 0;
      if (x > 0) push(x - 1, y);
      if (x < W - 1) push(x + 1, y);
      if (y > 0) push(x, y - 1);
      if (y < H - 1) push(x, y + 1);
    }
    let removed = 0;
    for (let i = 0; i < W * H; i++) {
      if (!bgMask[i]) continue;
      removed++;
      // Feather: pixels next to the object keep a little alpha.
      const x = i % W, y = (i / W) | 0;
      const nearObj = (x > 0 && !bgMask[i - 1]) || (x < W - 1 && !bgMask[i + 1]) || (y > 0 && !bgMask[i - W]) || (y < H - 1 && !bgMask[i + W]);
      px[i * 4 + 3] = nearObj ? 90 : 0;
    }
    if (removed < W * H * 0.08 || removed > W * H * 0.97) return null; // nothing or everything removed
    ctx.putImageData(data, 0, 0);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, '') + '-cutout.png', { type: 'image/png' }) : null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
