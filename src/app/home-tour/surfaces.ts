import * as THREE from 'three';

/**
 * Photographed surfaces shared by everything in the 3D home: wood, cloth, leather, plaster, concrete. Each is a
 * neutral picture (its average is `MEAN` in linear light) multiplied by the colour of the piece, with the fine
 * relief and the gloss that were photographed along with it. CC0, Poly Haven (assets/home-tour/tex/LICENSE.txt).
 *
 * The pictures load beside the page. Until one is there its texture is a single neutral dot, so a material looks
 * plain for a moment but never black, and nothing has to be compiled again when the picture arrives.
 */
export type SurfaceName = 'wood' | 'walnut' | 'linen' | 'weave' | 'boucle' | 'velvet' | 'leather' | 'plaster' | 'concrete';

/** Average of every colour picture, in linear light. */
const MEAN = 0.62;
/** Metres covered by one repeat, and the average of the gloss picture (none: the material's own roughness counts). */
const INFO: Record<SurfaceName, { tile: number; rough?: number }> = {
  wood: { tile: 1.83, rough: 0.53 }, walnut: { tile: 1.8, rough: 0.58 },
  linen: { tile: 0.271 }, weave: { tile: 0.27 }, boucle: { tile: 0.336 }, velvet: { tile: 0.284 },
  leather: { tile: 0.3, rough: 0.62 }, plaster: { tile: 2, rough: 0.92 }, concrete: { tile: 2.5, rough: 0.78 },
};
export const tileOf = (name: SurfaceName): number => INFO[name].tile;

type Part = 'color' | 'normal' | 'rough';
const FILE: Record<Part, string> = { color: '', normal: '-n', rough: '-r' };
/** What stands in for a picture that is not there yet: average grey, flat relief, average gloss. */
function dot(name: SurfaceName, part: Part): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const g = c.getContext('2d')!;
  const v = Math.round((part === 'color' ? 0.8088 : INFO[name].rough ?? 1) * 255); // 0.8088: MEAN as the screen's curve writes it
  g.fillStyle = part === 'normal' ? 'rgb(128,128,255)' : `rgb(${v},${v},${v})`;
  g.fillRect(0, 0, 1, 1);
  return c;
}

const textures = new Map<string, THREE.Texture>();
const listeners = new Set<() => void>();
/** Called whenever a picture has arrived (a view that only draws on change has to draw again). */
export function onSurfaceLoaded(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** One picture of a surface; `repeat` for geometry whose texture coordinates do not count in the surface's own tiles. */
export function surfaceTexture(name: SurfaceName, part: Part, repeat = 1): THREE.Texture {
  const key = `${name}${FILE[part]}:${repeat.toFixed(4)}`;
  let t = textures.get(key);
  if (t) return t;
  t = new THREE.Texture(dot(name, part));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.setScalar(repeat);
  t.anisotropy = 8;
  if (part === 'color') t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  textures.set(key, t);
  // fetched when it is first drawn (or asked for by loadSurfaces), not when it is made: a view that leaves the pictures out never downloads them
  const tex = t;
  let asked: Promise<void> | null = null;
  tex.userData['load'] = () => (asked ??= (() => {
    tex.onUpdate = null;
    const img = new Image();
    img.decoding = 'async';
    img.src = `assets/home-tour/tex/mat/${name}${FILE[part]}.webp`;
    return img.decode().then(() => {
      tex.dispose(); // the dot had another size: the picture gets a texture of its own
      tex.image = img;
      tex.needsUpdate = true;
      for (const fn of listeners) fn();
    }).catch(() => undefined);
  })());
  tex.onUpdate = () => void (tex.userData['load'] as () => Promise<void>)();
  return t;
}

/** Fetches every surface the things under `root` use; done when the last one has arrived. */
export async function loadSurfaces(root: THREE.Object3D): Promise<THREE.Texture[]> {
  const found = new Set<THREE.Texture>();
  root.traverse((o) => {
    const mats = (o as THREE.Mesh).material;
    for (const m of (Array.isArray(mats) ? mats : mats ? [mats] : []) as THREE.MeshStandardMaterial[]) {
      for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t?.userData['load']) found.add(t);
    }
  });
  await Promise.all([...found].map((t) => (t.userData['load'] as () => Promise<void>)()));
  return [...found];
}

/** The same material in plain colour and even gloss, for a view that is too far off for its pictures. */
export function withoutPictures<M extends THREE.Material>(mat: M): M {
  const m = mat as unknown as THREE.MeshStandardMaterial;
  if (!m.userData['tile']) return mat;
  if (m.map) m.color.multiplyScalar((m.userData['mean'] as number | undefined) ?? MEAN);
  if (m.roughnessMap) m.roughness *= m.userData['gloss'] ?? 1;
  m.map = m.normalMap = m.roughnessMap = null;
  return mat;
}

interface SurfaceOptions {
  /** Strength of the relief (1 = as photographed). */
  relief?: number;
  /** Average roughness; the photographed gloss varies around it. */
  roughness?: number;
  /** Only relief and gloss, no picture: paint over wood, for one. */
  plain?: boolean;
  repeat?: number;
}

/** Gives a material a photographed surface in `color`. The mesh needs texture coordinates in metres: see `metreUVs`. */
export function surfaced<M extends THREE.MeshStandardMaterial>(mat: M, name: SurfaceName, color: THREE.ColorRepresentation, o: SurfaceOptions = {}): M {
  const info = INFO[name], k = o.repeat ?? 1;
  mat.color.set(color);
  if (!o.plain) {
    mat.map = surfaceTexture(name, 'color', k);
    mat.color.multiplyScalar(1 / MEAN);
  }
  mat.normalMap = surfaceTexture(name, 'normal', k);
  mat.normalScale.setScalar(o.relief ?? 1);
  mat.bumpMap = null;
  if (o.roughness !== undefined) mat.roughness = o.roughness;
  if (info.rough) {
    mat.roughnessMap = surfaceTexture(name, 'rough', k);
    mat.roughness /= info.rough;
  }
  mat.userData['tile'] = info.tile;
  mat.userData['gloss'] = info.rough ?? 1;
  return mat;
}

/** Real wood in this colour: a dark one gets the straighter, finer figure of walnut. */
export function woodMaterial(color: THREE.ColorRepresentation, roughness = 0.5): THREE.MeshStandardMaterial {
  const c = new THREE.Color(color), dark = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 0.1;
  return surfaced(new THREE.MeshStandardMaterial(), dark ? 'walnut' : 'wood', color, { roughness, relief: 0.35 });
}

/** Painted or lacquered wood: smooth, but the light still finds the board under the paint. */
export function paintedMaterial(color: THREE.ColorRepresentation, roughness = 0.42): THREE.MeshStandardMaterial {
  return surfaced(new THREE.MeshStandardMaterial(), 'wood', color, { plain: true, relief: 0.16, roughness });
}

export function clothMaterial(color: THREE.ColorRepresentation, name: 'linen' | 'weave' | 'boucle' | 'velvet' = 'linen'): THREE.MeshPhysicalMaterial {
  const c = new THREE.Color(color);
  return surfaced(new THREE.MeshPhysicalMaterial({
    sheen: name === 'velvet' ? 1 : 0.55, sheenRoughness: name === 'velvet' ? 0.32 : 0.65, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), name === 'velvet' ? 0.5 : 0.3),
  }), name, color, { roughness: 0.95, relief: name === 'boucle' ? 1.3 : 1 });
}

/**
 * Painted plaster: a freshly kept wall, not a bare one. The picture only tints the paint a little, and is laid over
 * the wall twice, the second time large and turned, so that no two metres look the same; the lowest hand's breadth is
 * a touch more worn, as it is wherever people live. Texture coordinates count in tiles of the plaster from the floor up.
 */
export function plasterMaterial(color: THREE.ColorRepresentation, o: { ceiling?: boolean } = {}): THREE.MeshStandardMaterial {
  const mat = surfaced(new THREE.MeshStandardMaterial(), 'plaster', color, { roughness: 0.9, relief: o.ceiling ? 0.2 : 0.42 });
  mat.color.set(color); // the shading below evens the picture out itself
  mat.userData['world'] = true;
  const [near, wide] = o.ceiling ? ['0.07', '0.08'] : ['0.17', '0.2'];
  const worn = o.ceiling ? '' : `
      float wallY = vMapUv.y * ${INFO.plaster.tile.toFixed(2)};
      diffuseColor.rgb *= 1.0 - 0.07 * smoothstep( 0.55, 0.1, wallY ) * smoothstep( 0.8, 1.15, broad.g );`;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `{
      vec3 fine = texture2D( map, vMapUv ).rgb / ${MEAN.toFixed(2)};
      vec3 broad = texture2D( map, mat2( 0.29, 0.07, -0.07, 0.29 ) * vMapUv + vec2( 0.37, 0.11 ) ).rgb / ${MEAN.toFixed(2)};
      diffuseColor.rgb *= mix( vec3( 1.0 ), fine, ${near} ) * mix( vec3( 1.0 ), broad, ${wide} );${worn}
    }`);
  };
  mat.customProgramCacheKey = () => (o.ceiling ? 'plaster-ceiling' : 'plaster-wall');
  return mat;
}

/**
 * Texture coordinates in tiles of `tile` metres, laid on from the side each triangle faces most. The grain of
 * wood (up and down in the picture) runs along the axis `along`. The geometry must not be indexed.
 */
export function boxUV(geo: THREE.BufferGeometry, tile: number, along: number, offset: number, m?: THREE.Matrix4, across = 0): void {
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  const nor = geo.attributes['normal'] as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  const n = new THREE.Vector3(), sum = new THREE.Vector3(), p = new THREE.Vector3();
  const nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null;
  for (let i = 0; i + 2 < pos.count; i += 3) {
    sum.set(0, 0, 0);
    for (let k = 0; k < 3; k++) {
      n.fromBufferAttribute(nor, i + k);
      if (nm) n.applyMatrix3(nm).normalize();
      sum.x += Math.abs(n.x); sum.y += Math.abs(n.y); sum.z += Math.abs(n.z);
    }
    const drop = sum.x >= sum.y && sum.x >= sum.z ? 0 : sum.y >= sum.z ? 1 : 2;
    let [a, b] = drop === 0 ? [2, 1] : drop === 1 ? [0, 2] : [0, 1];
    if (a === along) [a, b] = [b, a];
    for (let k = 0; k < 3; k++) {
      p.fromBufferAttribute(pos, i + k);
      if (m) p.applyMatrix4(m);
      uv[(i + k) * 2] = p.getComponent(a) / tile + offset * 1.7 + across;
      uv[(i + k) * 2 + 1] = p.getComponent(b) / tile + offset;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/**
 * Lays the photographed surfaces of an object on at their real size: whatever its parts were made of (a stretched
 * box, a turned leg), a centimetre of weave stays a centimetre. Parts whose material has no such surface are left
 * as they are. `shift` moves plaster sideways, so that two walls do not carry the same marks. Every part's own geometry is replaced, so the object must not share it with another one.
 */
export function metreUVs(g: THREE.Object3D, shift = 0): void {
  g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), rel = new THREE.Matrix4(), size = new THREE.Vector3();
  let index = 0;
  g.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const own = mats.find((m) => m?.userData?.['tile']);
    if (!own) return;
    index++;
    if (mesh.geometry.index) {
      const loose = mesh.geometry.toNonIndexed();
      mesh.geometry.dispose();
      mesh.geometry = loose;
    }
    rel.multiplyMatrices(inv, mesh.matrixWorld);
    const world = !!own.userData['world']; // plaster runs on from one stretch of wall to the next
    const box = new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes['position'] as THREE.BufferAttribute).applyMatrix4(rel).getSize(size);
    const along = world ? 1 : box.x >= box.y && box.x >= box.z ? 0 : box.y >= box.z ? 1 : 2;
    boxUV(mesh.geometry, own.userData['tile'] as number, along, world ? 0 : (index * 0.37) % 1, rel, world ? shift : 0);
  });
}
