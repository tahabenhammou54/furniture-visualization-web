import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const KEPT = ['position', 'normal', 'uv'];

/**
 * Makes each plain part of a built object a hair larger than the one before it. Parts that end on the very same
 * plane (a chair's back between its posts) otherwise show through each other in stripes that change with every step.
 */
export function partFaces(g: THREE.Object3D): void {
  let i = 0;
  const box = new THREE.Box3(), size = new THREE.Vector3(), mid = new THREE.Vector3(), was = new THREE.Vector3();
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (o.type !== 'Mesh' || !m.geometry.getAttribute('position') || Object.keys(o.userData).some((k) => k !== 'noShadow')) return;
    const hair = (i++ % 9) * 0.00025;
    box.setFromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute).getSize(size);
    box.getCenter(mid);
    was.copy(m.scale);
    for (const k of ['x', 'y', 'z'] as const) if (size[k] > 0.012) m.scale[k] *= 1 + hair / size[k];
    // it grows about its own middle, wherever in the piece that is: a thin bar far from the origin would be carried off
    m.position.add(was.sub(m.scale).multiply(mid).applyQuaternion(m.quaternion));
  });
}

interface FuseSet { material: THREE.Material; noShadow: boolean; cast: boolean; receive: boolean; geos: THREE.BufferGeometry[] }

/**
 * Fuses the parts of one built object that share a material into one mesh each.
 *
 * A sofa is some thirty boxes in three materials. Drawn as thirty meshes it costs thirty draw calls, and that
 * again for the shadows, for the contact shading and for every mirror that shows it: on a laptop the frame
 * went on sending draw calls, not on drawing. Fused it is three. A wall is worse: every stretch of it is a box
 * with a material a face, six draw calls each. Nothing looks different afterwards.
 *
 * Left alone: a part that carries a mark of its own (anything in userData but `noShadow`), that is hidden,
 * that is mirrored against the object, or that is not a plain mesh. Groups stay where they are, emptied, since
 * code that builds on a piece finds its place by them. With `deep` false only the object's own children are
 * fused, and what sits in a group inside it (a door leaf that is hidden by itself) is not touched.
 * The fused meshes are marked `fused` and own their geometry.
 */
export function fuseParts(g: THREE.Object3D, deep = true): void {
  g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  const sets = new Map<string, FuseSet>();
  const ids = new Map<THREE.Material, number>();
  const taken: THREE.Mesh[] = [];
  const consider = (o: THREE.Object3D) => {
    const m = o as THREE.Mesh;
    if (o.type !== 'Mesh' || o.children.length || o.renderOrder !== 0) return;
    if (Object.keys(o.userData).some((k) => k !== 'noShadow')) return;
    for (let p: THREE.Object3D | null = o; p && p !== g; p = p.parent) if (!p.visible) return;
    const src = m.geometry;
    if (!src.getAttribute('position') || !src.getAttribute('normal') || Object.keys(src.morphAttributes).length) return;
    const materials = Array.isArray(m.material) ? m.material : [m.material];
    if (materials.some((x) => !x || x.vertexColors)) return;
    if (Array.isArray(m.material) && !src.groups.length) return;
    const rel = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    if (rel.determinant() < 0) return;
    // one loose copy in the object's own frame, cut up by material where the part has several
    const whole = src.index ? src.toNonIndexed() : src.clone();
    for (const name of Object.keys(whole.attributes)) if (!KEPT.includes(name)) whole.deleteAttribute(name);
    whole.applyMatrix4(rel);
    const noShadow = !!o.userData['noShadow'];
    const put = (material: THREE.Material, geo: THREE.BufferGeometry) => {
      if (!ids.has(material)) ids.set(material, ids.size);
      const key = `${ids.get(material)}:${noShadow ? 1 : 0}:${m.castShadow ? 1 : 0}:${m.receiveShadow ? 1 : 0}:${geo.getAttribute('uv') ? 1 : 0}`;
      const set = sets.get(key) ?? { material, noShadow, cast: m.castShadow, receive: m.receiveShadow, geos: [] };
      set.geos.push(geo);
      sets.set(key, set);
    };
    if (Array.isArray(m.material)) {
      for (const grp of whole.groups) {
        const material = m.material[grp.materialIndex ?? 0];
        if (!material) continue;
        const part = new THREE.BufferGeometry();
        for (const name of Object.keys(whole.attributes)) {
          const a = whole.getAttribute(name) as THREE.BufferAttribute;
          const from = grp.start * a.itemSize, to = (grp.start + grp.count) * a.itemSize;
          part.setAttribute(name, new THREE.BufferAttribute((a.array as Float32Array).slice(from, to), a.itemSize, a.normalized));
        }
        put(material, part);
      }
      whole.dispose();
    } else {
      whole.clearGroups();
      put(m.material, whole);
    }
    taken.push(m);
  };
  if (deep) g.traverse((o) => { if (o !== g) consider(o); });
  else for (const o of [...g.children]) consider(o);
  if (taken.length < 2) { for (const set of sets.values()) set.geos.forEach((x) => x.dispose()); return; }

  const made: THREE.Mesh[] = [];
  for (const set of sets.values()) {
    let merged: THREE.BufferGeometry | null = null;
    try {
      merged = set.geos.length === 1 ? set.geos[0].clone() : mergeGeometries(set.geos, false);
    } catch {
      merged = null;
    }
    set.geos.forEach((x) => x.dispose());
    if (!merged) { made.forEach((x) => x.geometry.dispose()); return; } // parts that will not go together: leave the object as it was built
    const mesh = new THREE.Mesh(merged, set.material);
    mesh.userData['fused'] = true;
    if (set.noShadow) mesh.userData['noShadow'] = true;
    mesh.castShadow = set.cast;
    mesh.receiveShadow = set.receive;
    made.push(mesh);
  }
  const lent = !!g.userData['sharedGeometry']; // geometry other objects are built from as well
  for (const m of taken) { m.removeFromParent(); if (!lent) m.geometry.dispose(); }
  for (const mesh of made) g.add(mesh);
}

/** Frees what `fuseParts` made in `o` (its meshes own their geometry, whoever owns the rest). */
export function freeFused(o: THREE.Object3D): void {
  o.traverse((c) => { if (c.userData['fused']) (c as THREE.Mesh).geometry.dispose(); });
}
