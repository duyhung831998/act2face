// A bright rim round whatever you can use, growing in as you come near. Yellow: mischief. Blue: everything else.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CHICKEN_DROP, DESK, DOORS, FITTING, ST, STATIONS } from '../shared/map.ts';

export const GOLD = '#ffd21f', BLUE = '#28b4ff';
/** The shape again, inside out and a little fatter: only its rim shows round the real thing. */
export function rimMaterial(color: string, each = false) { // each: instanced, every copy with its own fatness
  const u = { uFat: { value: 0 } }, m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, toneMapped: false, fog: false });
  m.onBeforeCompile = (s) => { s.uniforms.uFat = u.uFat; s.vertexShader = (each ? 'attribute float aFat;\n#define uFat aFat\n' : 'uniform float uFat;\n') + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * uFat;'); };
  return { m, fat: u.uFat };
}
/** Welds corners together so the fat shape has no gaps at hard edges. */
export function rimGeometry(p: number[]) {
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g = mergeVertices(g, 0.004); g.computeVertexNormals(); return g;
}
type Cut = [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number];
const V = new THREE.Vector3(), M = new THREE.Matrix4();
/** All triangles of these objects, in the space of `to` (or the world), if their middle is inside the cut. */
export function triangles(from: THREE.Object3D[], cut?: Cut, to?: THREE.Object3D): number[] {
  const out: number[] = [], back = to ? to.matrixWorld.clone().invert() : null;
  const take = (g: THREE.BufferGeometry, w: THREE.Matrix4) => {
    const p = g.attributes.position, ix = g.index, n = ix ? ix.count : p.count, t = new Array<number>(9);
    for (let i = 0; i < n; i += 3) {
      let x = 0, y = 0, z = 0;
      for (let k = 0; k < 3; k++) { V.fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(w); t[k * 3] = V.x; t[k * 3 + 1] = V.y; t[k * 3 + 2] = V.z; x += V.x / 3; y += V.y / 3; z += V.z / 3; }
      if (!cut || (x > cut[0] && x < cut[1] && y > cut[2] && y < cut[3] && z > cut[4] && z < cut[5])) out.push(...t);
    }
  };
  for (const r of from) r.updateWorldMatrix(true, true), r.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o instanceof THREE.InstancedMesh) { for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); if (back) M.premultiply(back); take(o.geometry, M.clone()); } } else take(o.geometry, back ? back.clone().multiply(o.matrixWorld) : o.matrixWorld);
  });
  return out;
}

export interface Rims { near: number[]; use: number }
/** Every fixed thing with a use: the stations 0-6, then the locker, doors, fitting room and the guard's desk. */
export const RIM = { DROP: 7, DOOR: 8, FITTING: 11, DESK: 12 };
export const RIM_AT = [...STATIONS.slice(0, 7), CHICKEN_DROP, ...DOORS, FITTING, DESK];
export class Outlines {
  private rims: { mesh: THREE.Mesh; fat: { value: number }; k: number }[] = [];
  constructor(scene: THREE.Scene, own: { bird: THREE.Object3D; doll: THREE.Object3D; legs: THREE.Object3D; flaps: THREE.Object3D[]; tray: THREE.Object3D[] }) {
    scene.updateMatrixWorld(true);
    const block = (...l: number[][]) => triangles(l.map(([x, y, z, w, h, d]) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(x, y, z)))); // for things too fiddly to trace
    // the welded still scenery: opaque, not instanced, lit by vertex colours
    const still = scene.children.filter((o) => o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && !(o.material as THREE.Material).transparent && (o.material as THREE.MeshStandardMaterial).vertexColors);
    const add = (i: number, p: number[], to: THREE.Object3D = scene) => { const { m, fat } = rimMaterial(i <= RIM.DROP ? GOLD : BLUE), mesh = new THREE.Mesh(rimGeometry(p), m); mesh.visible = false; mesh.frustumCulled = to === scene; to.add(mesh); this.rims[i] = { mesh, fat, k: 0 }; };
    add(ST.CHICKEN, triangles([own.bird]));
    add(ST.CRABS, block([-4, 0.49, -16, 8.04, 0.98, 1.26]));
    add(ST.TAGS, triangles(still, [17.4, 20.2, 0, 2, -5.6, -4]));
    add(ST.SAUSAGE, triangles(own.tray));
    add(ST.MANNEQUIN, triangles([own.doll], undefined, own.doll), own.doll);
    add(ST.MUSIC, triangles(still, [22.3, 23.5, 0, 2, -14, -11.2]));
    add(ST.CANS, block(...[0, 1, 2, 3, 4].map((l) => [2.2, 0.26 + l * 0.275, 4.8, (5 - l) * 0.245, 0.29, (5 - l) * 0.245])));
    add(RIM.DROP, triangles([own.legs], undefined, own.legs), own.legs);
    DOORS.forEach((_, i) => add(RIM.DOOR + i, triangles(own.flaps.slice(i * 2, i * 2 + 2))));
    add(RIM.FITTING, block([-22.02, 1.3, 2, 0.16, 2.32, 1.36]));
    add(RIM.DESK, triangles(still, [22, 23.2, 0, 1.2, 11, 14.2]));
  }
  /** near: things in sight of your hands; use: the one your key works on right now (-1: none). */
  update(dt: number, now: number, r: Rims) {
    this.rims.forEach((q, i) => {
      const want = i === r.use ? 1 : r.near.includes(i) ? 0.55 : 0; q.k += (want - q.k) * (1 - Math.exp(-dt * 11));
      q.mesh.visible = q.k > 0.02; q.fat.value = q.k * (0.05 + 0.012 * Math.sin(now * 5.5) * (i === r.use ? 1 : 0.4));
    });
  }
}
