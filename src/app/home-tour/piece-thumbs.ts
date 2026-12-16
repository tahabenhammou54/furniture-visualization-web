import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AptDetected, FurnitureModel } from '../models/apartment.model';
import { buildFurniture } from './apartment-fixtures';
import { buildModel } from './furniture-model';

/**
 * Small pictures (PNG data URLs, by AptDetected.id) of pieces found in the user's photos: each one built the
 * way the viewer builds it and rendered once, off screen, on a transparent background.
 */
export function renderThumbs(items: AptDetected[], models: Record<string, FurnitureModel>, px = 168): Record<string, string> {
  const out: Record<string, string> = {};
  if (!items.length) return out;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch {
    return out; // no spare WebGL context: the list shows colour swatches instead
  }
  renderer.setPixelRatio(1);
  renderer.setSize(px, px, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.6;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d2c8, 1.1));
  const sun = new THREE.DirectionalLight(0xfff4e6, 2.2);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const fov = 26;
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.05, 80);
  const from = new THREE.Vector3(0.62, 0.46, 1).normalize();
  for (const d of items) {
    const recipe = d.model ? models[d.model] : undefined;
    let piece: THREE.Object3D;
    try {
      piece = (recipe && buildModel(recipe, d.size, d.color)) || buildFurniture(d.kind, d.size, d.color);
    } catch {
      continue;
    }
    scene.add(piece);
    const box = new THREE.Box3().setFromObject(piece);
    const centre = box.getCenter(new THREE.Vector3());
    const radius = Math.max(0.05, box.getSize(new THREE.Vector3()).length() / 2);
    camera.position.copy(centre).addScaledVector(from, (radius / Math.sin(THREE.MathUtils.degToRad(fov / 2))) * 1.02);
    camera.lookAt(centre);
    renderer.render(scene, camera);
    out[d.id] = renderer.domElement.toDataURL('image/png');
    scene.remove(piece);
    if (!piece.userData['sharedGeometry']) piece.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
  env.dispose();
  pmrem.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}
