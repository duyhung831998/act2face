// Little clouds, stars and flashes. Solid shapes that swell and shrink, so nothing needs sorting.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

interface Bit { k: 0 | 1 | 2; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; len: number; s: number; r: number }
const MAX = 220;
export class Fx {
  private bits: Bit[] = []; private set: THREE.InstancedMesh[]; private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(); private V = new THREE.Vector3(); private S = new THREE.Vector3(); private D = new THREE.Vector3(); private UP = new THREE.Vector3(0, 1, 0);
  /** Camera shake left to play, 0-1. */
  shake = 0; private dizzy: { x: number; y: number; z: number; t: number; k: number }[] = [];
  constructor(scene: THREE.Object3D) {
    const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.5 : 1; if (i) star.lineTo(Math.cos(a) * r, Math.sin(a) * r); else star.moveTo(Math.cos(a) * r, Math.sin(a) * r); } star.closePath();
    const sph = (x: number, y: number, z: number, r: number) => new THREE.SphereGeometry(r, 10, 8).translate(x, y, z), puff = mergeGeometries([sph(0, 0, 0, 0.8), sph(0.6, -0.1, 0.1, 0.55), sph(-0.55, -0.15, -0.15, 0.6), sph(0.05, 0.45, -0.1, 0.55), sph(0, -0.1, 0.55, 0.5)])!;
    const geo = [puff, new THREE.ExtrudeGeometry(star, { depth: 0.3, bevelEnabled: true, bevelSize: 0.14, bevelThickness: 0.12, bevelSegments: 2 }).translate(0, 0, -0.15), new THREE.ConeGeometry(0.16, 1, 6).translate(0, 0.5, 0)];
    const mat = [new THREE.MeshStandardMaterial({ color: '#fff6e6', roughness: 1, emissive: '#8a7a68', emissiveIntensity: 0.5 }), new THREE.MeshStandardMaterial({ color: '#ffd02e', roughness: 0.35, emissive: '#ff9d00', emissiveIntensity: 0.45 }), new THREE.MeshBasicMaterial({ color: '#fff3b0', toneMapped: false })];
    this.set = geo.map((g, i) => { const m = new THREE.InstancedMesh(g, mat[i], MAX); m.frustumCulled = false; m.count = 0; m.castShadow = i === 1; scene.add(m); return m; });
  }
  private bit(b: Partial<Bit> & { x: number; y: number; z: number }) { if (this.bits.length < MAX) this.bits.push({ k: 0, vx: 0, vy: 0, vz: 0, t: 0, len: 0.5, s: 0.1, r: Math.random() * 6.28, ...b }); }
  /** A body lands: a ring of dust. */
  thud(x: number, z: number, p: number) { const n = Math.round(7 + 9 * p); for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + Math.random() * 0.5, v = (1.2 + Math.random() * 1.3) * (0.6 + p * 0.6); this.bit({ x: x + Math.cos(a) * 0.3, y: 0.07, z: z + Math.sin(a) * 0.3, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: 0.3 + Math.random() * 0.6, len: 0.45 + Math.random() * 0.35, s: 0.07 + Math.random() * 0.07 * (0.6 + p) }); } }
  /** A hard knock: a burst of spikes and a few flying stars. */
  smack(x: number, y: number, z: number, p: number) { for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + 0.2, e = (Math.random() - 0.3) * 1.2; this.bit({ k: 2, x, y, z, vx: Math.cos(a), vy: e, vz: Math.sin(a), len: 0.17 + Math.random() * 0.05, s: 0.2 + 0.22 * p }); } for (let i = 0; i < 4; i++) { const a = Math.random() * 6.283; this.bit({ k: 1, x, y, z, vx: Math.cos(a) * 1.7, vy: 2.2 + Math.random(), vz: Math.sin(a) * 1.7, len: 0.7, s: 0.06 }); } }
  /** Dust from a running foot. */
  step(x: number, z: number, vx: number, vz: number) { for (let i = 0; i < 2; i++) this.bit({ x: x + (Math.random() - 0.5) * 0.12, y: 0.05, z: z + (Math.random() - 0.5) * 0.12, vx: -vx * 0.1 + (Math.random() - 0.5) * 0.4, vz: -vz * 0.1 + (Math.random() - 0.5) * 0.4, vy: 0.35, len: 0.34 + Math.random() * 0.12, s: 0.04 + Math.random() * 0.025 }); }
  /** Stars circling a dizzy head this frame. k fades them in and out. */
  stars(x: number, y: number, z: number, t: number, k: number) { if (k > 0.01) this.dizzy.push({ x, y, z, t, k }); }
  update(dt: number, eye: THREE.Vector3) {
    const { M, Q, E, V, S, D } = this, n = [0, 0, 0]; this.shake = Math.max(0, this.shake - dt * 3.2);
    this.bits = this.bits.filter((b) => (b.t += dt) < b.len);
    for (const b of this.bits) {
      const u = b.t / b.len, m = this.set[b.k];
      if (b.k === 2) { const g = 0.12 + (1 - (1 - u) ** 3) * b.s * 1.6, l = b.s * Math.sin(Math.PI * Math.min(1, u * 1.05)); D.set(b.vx, b.vy, b.vz).normalize(); m.setMatrixAt(n[2]++, M.compose(V.set(b.x, b.y, b.z).addScaledVector(D, g), Q.setFromUnitVectors(this.UP, D), S.set(0.28, Math.max(0.01, l * 1.2), 0.28))); continue; }
      const drag = Math.exp(-dt * (b.k ? 0.6 : 5)); b.vx *= drag; b.vz *= drag; b.vy += b.k ? -9 * dt : -b.vy * 4 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const s = b.k ? b.s * (1 - u * u) : b.s * Math.min(1, u * 7) * (1 + u * 0.9) * (1 - u ** 3); m.setMatrixAt(n[b.k]++, M.compose(V.set(b.x, b.y, b.z), Q.setFromEuler(E.set(b.r + b.t * (b.k ? 9 : 1), b.r * 2, 0)), S.setScalar(Math.max(0.001, s))));
    }
    for (const d of this.dizzy) for (let i = 0; i < 5 && n[1] < MAX; i++) { const a = d.t * 5.2 + (i / 5) * 6.283, x = d.x + Math.cos(a) * 0.36, z = d.z + Math.sin(a) * 0.36; this.set[1].setMatrixAt(n[1]++, M.compose(V.set(x, d.y + 0.05 * Math.sin(a * 2 + d.t), z), Q.setFromEuler(E.set(0, Math.atan2(eye.x - x, eye.z - z) + Math.sin(d.t * 6 + i) * 0.5, d.t * 2)), S.setScalar(0.062 * d.k))); }
    this.dizzy.length = 0; this.set.forEach((m, i) => { m.count = n[i]; m.visible = n[i] > 0; m.instanceMatrix.needsUpdate = true; });
  }
}
