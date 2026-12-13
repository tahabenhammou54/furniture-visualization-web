import * as THREE from 'three';

/** Procedurally drawn floor textures (canvas) — no image assets needed. 1 texture repeat = `tileM` metres. */
export interface FloorMaterialDef {
  id: string;
  nameKey: string;
  swatch: string;
  tileM: number;
  roughness: number;
  draw: (ctx: CanvasRenderingContext2D, size: number) => void;
}

function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function planks(base: [number, number, number], vary: number, plankRows: number) {
  return (ctx: CanvasRenderingContext2D, size: number) => {
    const r = rand(7);
    const rowH = size / plankRows;
    for (let row = 0; row < plankRows; row++) {
      let x = -r() * size * 0.5;
      while (x < size) {
        const len = size * (0.35 + r() * 0.45);
        const k = 1 + (r() - 0.5) * vary;
        ctx.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`;
        ctx.fillRect(x, row * rowH, len, rowH);
        // grain
        ctx.globalAlpha = 0.08;
        for (let gi = 0; gi < 6; gi++) {
          ctx.fillStyle = r() > 0.5 ? '#000' : '#fff';
          ctx.fillRect(x, row * rowH + r() * rowH, len, 1 + r() * 2);
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(x, row * rowH, 2, rowH);
        x += len;
      }
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(0, row * rowH, size, 2);
    }
  };
}

function tiles(base: string, grout: string, n: number, vein = false) {
  return (ctx: CanvasRenderingContext2D, size: number) => {
    const r = rand(3);
    const t = size / n;
    ctx.fillStyle = grout;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        ctx.fillStyle = base;
        ctx.fillRect(i * t + 2, j * t + 2, t - 4, t - 4);
        ctx.globalAlpha = 0.06 + r() * 0.06;
        ctx.fillStyle = r() > 0.5 ? '#000' : '#fff';
        ctx.fillRect(i * t + 2, j * t + 2, t - 4, t - 4);
        ctx.globalAlpha = 1;
      }
    }
    if (vein) {
      ctx.strokeStyle = 'rgba(120,120,130,0.25)';
      for (let v = 0; v < 14; v++) {
        ctx.lineWidth = 1 + r() * 2;
        ctx.beginPath();
        let x = r() * size, y = r() * size;
        ctx.moveTo(x, y);
        for (let s = 0; s < 8; s++) {
          x += (r() - 0.3) * size * 0.15;
          y += (r() - 0.5) * size * 0.15;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
  };
}

function noise(base: [number, number, number], amount: number) {
  return (ctx: CanvasRenderingContext2D, size: number) => {
    const img = ctx.createImageData(size, size);
    const r = rand(11);
    for (let i = 0; i < size * size; i++) {
      const k = 1 + (r() - 0.5) * amount;
      img.data[i * 4] = base[0] * k;
      img.data[i * 4 + 1] = base[1] * k;
      img.data[i * 4 + 2] = base[2] * k;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  };
}

export const FLOOR_MATERIALS: FloorMaterialDef[] = [
  { id: 'oak', nameKey: 'scan.floor.oak', swatch: '#c49a6c', tileM: 2.0, roughness: 0.5, draw: planks([196, 154, 108], 0.18, 10) },
  { id: 'walnut', nameKey: 'scan.floor.walnut', swatch: '#6e4a30', tileM: 2.0, roughness: 0.45, draw: planks([110, 74, 48], 0.22, 10) },
  { id: 'light-wood', nameKey: 'scan.floor.light_wood', swatch: '#e3cfae', tileM: 2.0, roughness: 0.55, draw: planks([227, 207, 174], 0.12, 12) },
  { id: 'marble', nameKey: 'scan.floor.marble', swatch: '#ecebe8', tileM: 1.8, roughness: 0.16, draw: tiles('#efeeeb', '#c9c6c0', 3, true) },
  { id: 'terracotta', nameKey: 'scan.floor.terracotta', swatch: '#b8653f', tileM: 1.2, roughness: 0.7, draw: tiles('#b8653f', '#d7c2a8', 4) },
  { id: 'grey-tile', nameKey: 'scan.floor.grey_tile', swatch: '#8f9193', tileM: 1.8, roughness: 0.35, draw: tiles('#8f9193', '#6d6f71', 3) },
  { id: 'concrete', nameKey: 'scan.floor.concrete', swatch: '#a7a49e', tileM: 3.0, roughness: 0.85, draw: noise([167, 164, 158], 0.12) },
  { id: 'carpet', nameKey: 'scan.floor.carpet', swatch: '#b9b0a2', tileM: 1.0, roughness: 1.0, draw: noise([185, 176, 162], 0.25) },
];

const cache = new Map<string, THREE.CanvasTexture>();

export function floorTexture(id: string): { texture: THREE.CanvasTexture; tileM: number; roughness: number } | null {
  const def = FLOOR_MATERIALS.find((m) => m.id === id);
  if (!def) return null;
  let tex = cache.get(id);
  if (!tex) {
    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    def.draw(ctx, size);
    tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    cache.set(id, tex);
  }
  return { texture: tex, tileM: def.tileM, roughness: def.roughness };
}

export const WALL_COLORS: { hex: string; nameKey: string }[] = [
  { hex: '#f4f1ea', nameKey: 'scan.paint.warm_white' },
  { hex: '#e8dcc8', nameKey: 'scan.paint.sand' },
  { hex: '#c9d4c1', nameKey: 'scan.paint.sage' },
  { hex: '#a9c0cc', nameKey: 'scan.paint.sky' },
  { hex: '#d9b7a6', nameKey: 'scan.paint.blush' },
  { hex: '#7d8f7a', nameKey: 'scan.paint.olive' },
  { hex: '#4f6272', nameKey: 'scan.paint.navy' },
  { hex: '#c56b4a', nameKey: 'scan.paint.terracotta' },
  { hex: '#3b3b3b', nameKey: 'scan.paint.charcoal' },
];
