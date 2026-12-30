import * as THREE from 'three';
import { ApartmentSpec } from '../models/apartment.model';
import { OpenAir, walkThrough } from './open-air';

/** How far (m) the soft darkening in the corners of a room reaches. */
const REACH = 0.6;
const CELL = 0.05;

/**
 * The soft darkening where walls meet each other, the floor and the ceiling. It is worked out once from the walls
 * of the home: a small map, seen from above, of how far every spot is from the nearest wall. Looking it up costs
 * next to nothing, and it depends on the spot alone: it is the same from everywhere, moving or standing still.
 * (Working it out from the picture itself, frame by frame, left a grain that crept over the materials.)
 */
export class RoomShade {
  private readonly map: THREE.DataTexture;
  private readonly areas: THREE.DataTexture;
  private readonly uniforms: Record<string, THREE.IUniform>;

  constructor(spec: ApartmentSpec, air = new OpenAir(spec)) {
    const [bx0, bz0, bx1, bz1] = spec.bounds;
    const x0 = bx0 - 0.5, z0 = bz0 - 0.5, w = Math.ceil((bx1 - bx0 + 1) / CELL), h = Math.ceil((bz1 - bz0 + 1) / CELL);
    // the standing stretches of every wall: up to its doorways, on past its windows
    const runs: [number, number, number, number, number][] = [];
    for (const wall of spec.walls) {
      if (!air.tall(wall)) continue; // no dark corner along a railing
      const len = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]) || 1;
      const dx = (wall.b[0] - wall.a[0]) / len, dz = (wall.b[1] - wall.a[1]) / len;
      const half = wall.exterior ? 0 : wall.thickness / 2; // outside walls grow outwards from this line
      let from = 0;
      const put = (to: number) => { if (to - from > 0.02) runs.push([wall.a[0] + dx * from, wall.a[1] + dz * from, wall.a[0] + dx * to, wall.a[1] + dz * to, half]); };
      for (const o of spec.openings.filter((q) => q.wall === wall.id && walkThrough(q)).sort((p, q) => p.t - q.t)) {
        put(o.t - o.width / 2);
        from = o.t + o.width / 2;
      }
      put(len);
    }
    const data = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = x0 + (i + 0.5) * CELL, z = z0 + (j + 0.5) * CELL;
      let d = REACH;
      for (const [ax, az, ex, ez, half] of runs) {
        const ux = ex - ax, uz = ez - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz)));
        d = Math.min(d, Math.max(0, Math.hypot(x - ax - ux * t, z - az - uz * t) - half));
      }
      data[j * w + i] = Math.round((d / REACH) * 255);
    }
    this.map = new THREE.DataTexture(data, w, h, THREE.RedFormat);
    this.map.minFilter = this.map.magFilter = THREE.LinearFilter;
    this.map.unpackAlignment = 1;
    this.map.needsUpdate = true;
    this.areas = new THREE.DataTexture(this.areaMap(spec, x0, z0, w, h), w, h, THREE.RedFormat);
    this.areas.unpackAlignment = 1;
    this.areas.needsUpdate = true;
    this.uniforms = {
      shadeAreas: { value: this.areas },
      shadeMap: { value: this.map },
      shadeBox: { value: new THREE.Vector4(x0, z0, 1 / (w * CELL), 1 / (h * CELL)) },
      shadeTop: { value: spec.wallHeight },
    };
  }

  /** Lets a material of a wall, floor or ceiling darken towards the corners. */
  on<M extends THREE.Material>(mat: M): M {
    const before = mat.onBeforeCompile, key = mat.customProgramCacheKey.bind(mat);
    mat.onBeforeCompile = (shader, renderer) => {
      before.call(mat, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vShadeP;\nvarying vec3 vShadeN;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvShadeP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\nvShadeN = mat3( modelMatrix ) * objectNormal;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vShadeP; varying vec3 vShadeN;
uniform sampler2D shadeMap; uniform vec4 shadeBox; uniform float shadeTop;
float shadeFrom( float d ) { d = 1.0 - clamp( d, 0.0, 1.0 ); return d * d; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 n = normalize( vShadeN );
  float flat_ = step( 0.5, abs( n.y ) );
  // a wall is no distance from itself: what counts there is how near the next one stands
  vec2 at = vShadeP.xz + n.xz * 0.36 * ( 1.0 - flat_ );
  float near = texture2D( shadeMap, ( at - shadeBox.xy ) * shadeBox.zw ).r;
  float side = mix( 0.24 * shadeFrom( near * ${(REACH / 0.36).toFixed(3)} ), 0.34 * shadeFrom( near ), flat_ );
  float ends = 0.2 * shadeFrom( min( vShadeP.y, shadeTop - vShadeP.y ) / 0.5 ) * ( 1.0 - flat_ );
  diffuseColor.rgb *= ( 1.0 - side ) * ( 1.0 - ends );
}`);
    };
    mat.customProgramCacheKey = () => key() + '|shade';
    return mat;
  }

  /** Which walled-in area every spot belongs to: rooms that are open to each other are one, a doorway keeps two apart. */
  private areaMap(spec: ApartmentSpec, x0: number, z0: number, w: number, h: number): Uint8Array<ArrayBuffer> {
    const WALL = 255, area = new Uint8Array(w * h);
    for (const { a, b } of spec.walls) {
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL / 2)) || 1;
      for (let i = 0; i <= n; i++) {
        const c = Math.floor((a[0] + ((b[0] - a[0]) * i) / n - x0) / CELL), r = Math.floor((a[1] + ((b[1] - a[1]) * i) / n - z0) / CELL);
        if (c >= 0 && r >= 0 && c < w && r < h) area[r * w + c] = WALL;
      }
    }
    let next = 0;
    for (let s = 0; s < area.length; s++) {
      if (area[s]) continue;
      const id = (next = (next % 254) + 1), todo = [s];
      area[s] = id;
      while (todo.length) {
        const k = todo.pop()!, c = k % w;
        for (const q of [c > 0 ? k - 1 : -1, c < w - 1 ? k + 1 : -1, k - w, k + w]) if (q >= 0 && q < area.length && !area[q]) { area[q] = id; todo.push(q); }
      }
    }
    return area;
  }

  /** Keeps the soft shadow under a piece of furniture on its own side of the walls: it would show at the foot of the wall next door. */
  under<M extends THREE.Material>(mat: M): M {
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D shadeAreas; uniform vec4 shadeBox;\nvarying vec2 vAreaAt; flat varying float vAreaOwn;')
        .replace('#include <project_vertex>', `#include <project_vertex>
vAreaAt = ( ( modelMatrix * vec4( transformed, 1.0 ) ).xz - shadeBox.xy ) * shadeBox.zw;
vAreaOwn = texture2D( shadeAreas, ( modelMatrix[ 3 ].xz - shadeBox.xy ) * shadeBox.zw ).r;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D shadeAreas;\nvarying vec2 vAreaAt; flat varying float vAreaOwn;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nif ( abs( texture2D( shadeAreas, vAreaAt ).r - vAreaOwn ) > 0.001 ) discard;');
    };
    mat.customProgramCacheKey = () => 'under';
    return mat;
  }

  dispose(): void { this.map.dispose(); this.areas.dispose(); }
}
