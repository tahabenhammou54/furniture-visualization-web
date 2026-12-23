import * as THREE from 'three';
import { buildProcedural, isWoody } from './procedural-furniture';
import { buildDecor } from './decor-furniture';
import { FurnitureId } from '../models/apartment.model';
import { metreUVs, paintedMaterial, surfaced, woodMaterial } from './surfaces';

/**
 * Kitchen and bathroom fixtures for 3D Home Tour apartments, in the same style as
 * procedural-furniture.ts: primitives only, real sizes (metres), origin at the bottom centre,
 * front facing +Z. Everything else comes from that catalog.
 */
const FIXTURES = new Set<FurnitureId>(['kitchen-counter', 'kitchen-island', 'fridge', 'toilet', 'vanity', 'bathtub', 'shower', 'washer']);

const mats = new Map<string, THREE.Material>();
function mat(key: string, make: () => THREE.Material): THREE.Material {
  let m = mats.get(key);
  if (!m) { m = make(); mats.set(key, m); }
  return m;
}
const ceramic = () => mat('ceramic', () => new THREE.MeshPhysicalMaterial({ color: '#f5f5f2', roughness: 0.12, clearcoat: 0.6, clearcoatRoughness: 0.1 }));
const stone = () => mat('stone', () => surfaced(new THREE.MeshStandardMaterial(), 'concrete', '#e4e2dc', { roughness: 0.3, relief: 0.12 }));
const steel = () => mat('steel', () => new THREE.MeshStandardMaterial({ color: '#c9cbcc', metalness: 0.9, roughness: 0.28 }));
const black = () => mat('black', () => new THREE.MeshStandardMaterial({ color: '#1c1c1d', roughness: 0.3 }));
const gap = () => mat('gap', () => new THREE.MeshStandardMaterial({ color: '#2d2a27', roughness: 0.9 }));
const glass = () => mat('glass', () => new THREE.MeshStandardMaterial({ color: '#dfeef0', roughness: 0.05, transparent: true, opacity: 0.35 }));
const water = () => mat('water', () => new THREE.MeshStandardMaterial({ color: '#cfe1e6', roughness: 0.05, metalness: 0.1 }));
const cabinet = (color: string) => mat(`cab:${color}`, () => (isWoody(color) ? woodMaterial(color, 0.48) : paintedMaterial(color, 0.45)));

/** Fridges and washers are enamelled or steel, never wood. */
const shell = (color: string) => mat(`shell:${color}`, () => {
  const hsl = { h: 0, s: 0, l: 0 };
  new THREE.Color(color).getHSL(hsl);
  return hsl.s < 0.12 && hsl.l > 0.2 && hsl.l < 0.72
    ? new THREE.MeshStandardMaterial({ color, metalness: 0.8, roughness: 0.38 })
    : new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 0.3, clearcoatRoughness: 0.3 });
});

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
function cyl(r: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 28): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  return mesh;
}

/** A piece from the catalog, its surfaces laid on at their real size. */
export function buildFurniture(kind: FurnitureId, size: [number, number, number], color: string): THREE.Group {
  const g = buildPiece(kind, size, color);
  metreUVs(g);
  return g;
}

function buildPiece(kind: FurnitureId, size: [number, number, number], color: string): THREE.Group {
  const decor = buildDecor(kind, size, color);
  if (decor) return decor;
  if (!FIXTURES.has(kind)) return buildProcedural(kind, size, color);
  const [w, h, d] = size;
  const g = new THREE.Group();
  const add = (...o: THREE.Object3D[]) => o.forEach((x) => g.add(x));

  switch (kind) {
    case 'kitchen-counter':
    case 'kitchen-island': {
      const island = kind === 'kitchen-island';
      const top = 0.04, kick = 0.1;
      add(box(w - 0.02, kick, d - 0.1, gap(), 0, 0, island ? 0 : -0.04));
      add(box(w, h - top - kick, d - 0.03, cabinet(color), 0, kick, island ? 0 : -0.015));
      add(box(island ? w + 0.06 : w, top, island ? d + 0.2 : d, stone(), 0, h - top, island ? 0 : 0));
      // door / drawer fronts
      const n = Math.max(1, Math.round(w / 0.6));
      for (let i = 1; i < n; i++) add(box(0.006, h - top - kick - 0.02, 0.004, gap(), -w / 2 + (w / n) * i, kick + 0.01, d / 2 - 0.028));
      add(box(w - 0.02, 0.006, 0.004, gap(), 0, h - top - 0.16, d / 2 - 0.028));
      for (let i = 0; i < n; i++) add(box(0.14, 0.012, 0.02, steel(), -w / 2 + (w / n) * (i + 0.5), h - top - 0.1, d / 2 - 0.01));
      if (!island && w >= 1.2) {
        // sink + tap, hob
        add(box(0.5, 0.012, 0.38, steel(), -w / 2 + Math.min(0.9, w * 0.3), h - 0.006, 0.02));
        add(cyl(0.012, 0.28, steel(), -w / 2 + Math.min(0.9, w * 0.3), h, -d / 2 + 0.07, 12));
        if (w >= 1.8) add(box(0.6, 0.01, 0.5, black(), w / 2 - Math.min(0.75, w * 0.25), h - 0.002, 0));
      }
      break;
    }
    case 'fridge': {
      add(box(w, h, d, shell(color)));
      add(box(w - 0.01, 0.006, 0.004, gap(), 0, h * 0.62, d / 2 + 0.001));
      add(box(0.02, 0.5, 0.03, steel(), w / 2 - 0.06, h * 0.66, d / 2 + 0.015));
      add(box(0.02, 0.4, 0.03, steel(), w / 2 - 0.06, h * 0.12, d / 2 + 0.015));
      break;
    }
    case 'toilet': {
      // foot and bowl in one turned shape, drawn out to an oval, with the lid down
      const long = d - 0.17, mid = d / 2 - long / 2;
      const oval = (geo: THREE.BufferGeometry, y: number, k = 1) => {
        const m = new THREE.Mesh(geo, ceramic());
        m.scale.set(w * 0.94 * k, 1, long * k);
        m.position.set(0, y, mid);
        m.castShadow = m.receiveShadow = true;
        return m;
      };
      const side = [[0.31, 0], [0.31, 0.03], [0.27, 0.09], [0.28, 0.17], [0.36, 0.27], [0.45, 0.35], [0.485, 0.39], [0.485, 0.405], [0.44, 0.41]];
      add(oval(new THREE.LatheGeometry(side.map(([r, y]) => new THREE.Vector2(r, y)), 40), 0));
      const lid = [[0, 0], [0.49, 0], [0.5, 0.006], [0.5, 0.022], [0.485, 0.032], [0.3, 0.037], [0, 0.038]];
      add(oval(new THREE.LatheGeometry(lid.map(([r, y]) => new THREE.Vector2(r, y)), 40), 0.414));
      add(box(w * 0.5, 0.36, 0.14, ceramic(), 0, 0.02, -d / 2 + 0.1)); // the back of the foot, up to the tank
      add(box(w * 0.95, h - 0.4, 0.17, ceramic(), 0, 0.38, -d / 2 + 0.085));
      add(box(w * 0.99, 0.025, 0.185, ceramic(), 0, h - 0.02, -d / 2 + 0.0925));
      add(cyl(0.022, 0.006, steel(), 0, h + 0.005, -d / 2 + 0.09));
      break;
    }
    case 'vanity': {
      add(box(w, h - 0.05, d - 0.02, cabinet(color), 0, 0, -0.01));
      add(box(w, 0.05, d, stone(), 0, h - 0.05, 0));
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.12, 32), ceramic());
      basin.position.set(0, h + 0.06, 0.02);
      basin.castShadow = true;
      add(basin);
      add(cyl(0.012, 0.2, steel(), 0, h, -d / 2 + 0.06, 12));
      add(box(w - 0.02, 0.006, 0.004, gap(), 0, h * 0.5, d / 2 - 0.01));
      break;
    }
    case 'bathtub': {
      const t = 0.07;
      add(box(w, 0.06, d, ceramic()));
      add(box(w, h, t, ceramic(), 0, 0, d / 2 - t / 2), box(w, h, t, ceramic(), 0, 0, -d / 2 + t / 2));
      add(box(t, h, d, ceramic(), w / 2 - t / 2), box(t, h, d, ceramic(), -w / 2 + t / 2));
      add(box(w - 2 * t, 0.01, d - 2 * t, water(), 0, h * 0.55, 0));
      add(cyl(0.015, 0.16, steel(), -w / 2 + 0.12, h, -d / 2 + 0.08, 12));
      break;
    }
    case 'shower': {
      add(box(w, 0.05, d, ceramic()));
      const pane = 0.008;
      add(box(w, h - 0.05, pane, glass(), 0, 0.05, d / 2 - pane / 2));
      add(box(pane, h - 0.05, d, glass(), w / 2 - pane / 2, 0.05, 0));
      add(cyl(0.012, 1.2, steel(), -w / 2 + 0.1, 0.9, -d / 2 + 0.06, 12));
      add(cyl(0.1, 0.015, steel(), -w / 2 + 0.2, h - 0.12, -d / 2 + 0.2));
      break;
    }
    case 'washer': {
      add(box(w, h, d, shell(color)));
      const door = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 36), black());
      door.rotation.x = Math.PI / 2;
      door.position.set(0, h * 0.45, d / 2 + 0.01);
      add(door);
      add(box(w - 0.04, 0.1, 0.01, gap(), 0, h - 0.13, d / 2 + 0.003));
      break;
    }
  }
  return g;
}
