// Things to pick up, peels on the floor, cartons and the guard's stain lamp.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BOXES, CARTON, crateAt, CRATES } from '../shared/map.ts';
import { forGuard, ITEM } from '../shared/motion.ts';
import { BLUE, rimGeometry, rimMaterial, triangles } from './outline.ts';
import type { Thing } from '../shared/protocol.ts';

export const ITEMS: Record<number, { name: string; tip: string; icon: string }> = {
  [ITEM.BANANA]: { name: 'Vỏ chuối', tip: 'thả sau lưng, ai giẫm cũng ngã', icon: '<path d="M7 5c1 12 9 21 24 20 2 0 3-3 1-4C22 19 15 13 12 4c-1-2-5-2-5 1z" fill="#ffd23c" stroke="#8a5a1c" stroke-width="2" stroke-linejoin="round"/>' },
  [ITEM.BOX]: { name: 'Thùng hóa trang', tip: 'trùm lên là hóa thành kiện hàng của khu đang đứng', icon: '<path d="M4 12h28v18H4z" fill="#d39a5b" stroke="#7a4e24" stroke-width="2" stroke-linejoin="round"/><path d="M4 12l5-7h18l5 7M18 5v14" fill="none" stroke="#7a4e24" stroke-width="2" stroke-linejoin="round"/>' },
  [ITEM.SODA]: { name: 'Nước tăng lực', tip: 'đi bộ nhanh hơn trong 6 giây, rồi nấc cụt', icon: '<rect x="9" y="4" width="18" height="28" rx="4" fill="#37c56b" stroke="#17653a" stroke-width="2"/><path d="M20 9l-7 10h5l-2 9 8-12h-5z" fill="#fff36b"/>' },
  [ITEM.COFFEE]: { name: 'Cà phê', tip: 'chạy nhanh hơn trong 6 giây', icon: '<path d="M8 10h20l-3 22H11z" fill="#fff6e3" stroke="#5a3a22" stroke-width="2" stroke-linejoin="round"/><path d="M9.5 17h17l-1 8h-15z" fill="#8a5a3c"/><rect x="6" y="6" width="24" height="5" rx="2" fill="#5a3a22"/>' },
  [ITEM.LAMP]: { name: 'Đèn soi', tip: 'tay người vừa phá đồ sẽ phát sáng', icon: '<path d="M4 14h17v8H4zM21 14l5-4v16l-5-4z" fill="#4a3f8f" stroke="#2a2352" stroke-width="2" stroke-linejoin="round"/><path d="M29 12l5-3M29 18h6M29 24l5 3" stroke="#a56bff" stroke-width="3" stroke-linecap="round"/>' },
};
export const icon = (k: number) => `<svg viewBox="0 0 36 36" width="34" height="34">${ITEMS[k].icon}</svg>`;

type Geo = THREE.BufferGeometry;
const C = new THREE.Color();
const tint = (g: Geo, c: string) => { const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, a = new Float32Array(n * 3); q.deleteAttribute('uv'); C.set(c); for (let i = 0; i < n; i++) a.set([C.r, C.g, C.b], i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q; };
const join = (g: Geo[]) => mergeGeometries(g)!;

/** Four limp flaps round a stub, lying on the floor (or held up by the stub). */
const peelGeo = () => {
  const parts: Geo[] = [tint(new THREE.CylinderGeometry(0.022, 0.04, 0.1, 8).translate(0, 0.17, 0), '#8a6a20')];
  for (let i = 0; i < 4; i++) {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.14, 0), new THREE.Vector3(0.12, 0.16, 0), new THREE.Vector3(0.27 + (i % 2) * 0.03, 0.02, 0.03));
    const g = new THREE.TubeGeometry(curve, 8, 0.045, 7).scale(1, 1, 1.25), p = g.attributes.position; for (let k = 0; k < p.count; k++) if (p.getX(k) > 0.2) p.setZ(k, p.getZ(k) * 0.55);
    g.computeVertexNormals(); parts.push(tint(g.rotateY((i * Math.PI) / 2 + 0.3), i % 2 ? '#ffd23c' : '#ffdf62'));
  }
  return join(parts);
};
/** A closed parcel, standing on the floor. */
const cartonGeo = () => {
  const s = CARTON, h = s, card = '#c98f52';
  return join([
    tint(new RoundedBoxGeometry(s, h, s, 2, 0.025).translate(0, h / 2, 0), card), tint(new THREE.BoxGeometry(s + 0.006, 0.01, 0.12).translate(0, h, 0), '#ead2a0'),
    ...[1, -1].map((k) => tint(new THREE.BoxGeometry(0.006, 0.2, 0.12).translate(k * (s / 2 + 0.002), h - 0.1, 0), '#ead2a0')),
    ...[1, -1].map((k) => tint(new RoundedBoxGeometry(0.2, 0.055, 0.01, 1, 0.004).translate(0, h * 0.68, k * (s / 2 + 0.001)), '#4b2f18')), // grip holes, handy for peeping
    ...[1, -1].flatMap((k) => [tint(new THREE.BoxGeometry(0.02, 0.15, 0.006).translate(0.25, 0.2, k * (s / 2 + 0.002)), '#8b5526'), tint(new THREE.ConeGeometry(0.045, 0.07, 3).scale(1, 1, 0.08).translate(0.25, 0.3, k * (s / 2 + 0.002)), '#8b5526'), tint(new THREE.BoxGeometry(0.02, 0.15, 0.006).translate(0.34, 0.2, k * (s / 2 + 0.002)), '#8b5526'), tint(new THREE.ConeGeometry(0.045, 0.07, 3).scale(1, 1, 0.08).translate(0.34, 0.3, k * (s / 2 + 0.002)), '#8b5526')]),
    tint(new THREE.BoxGeometry(0.3, 0.19, 0.006).translate(-0.2, 0.24, s / 2 + 0.002), '#fff6e3'), tint(new THREE.BoxGeometry(0.22, 0.028, 0.008).translate(-0.2, 0.28, s / 2 + 0.003), '#e8483f'), tint(new THREE.BoxGeometry(0.18, 0.018, 0.008).translate(-0.22, 0.225, s / 2 + 0.003), '#6b5b50'),
  ]);
};
const C2 = CARTON / 2, rb = (w: number, h: number, d: number, x: number, y: number, z: number, c: string, r = 0.02) => tint(new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w * 0.4, h * 0.4, d * 0.4)).translate(x, y + h / 2, z), c);
const sides = (f: (x: number, z: number, ry: number) => Geo[]) => [0, 1, 2, 3].flatMap((i) => f(0, C2, 0).map((g) => g.rotateY((i * Math.PI) / 2)));
const orb = (x: number, y: number, z: number, r: number, c: string, sx = 1, sy = 1, sz = 1) => tint(new THREE.SphereGeometry(r, 12, 8).scale(sx, sy, sz).translate(x, y, z), c);
const grid = (n: number, step: number, f: (x: number, z: number, i: number) => Geo[]) => Array.from({ length: n * n }, (_, i) => f(((i % n) - (n - 1) / 2) * step, (Math.floor(i / n) - (n - 1) / 2) * step, i)).flat();
/** Stock of every corner of the shop, all with the same footprint. Whoever hides wears the local one. */
const CRATE_GEO: Record<(typeof CRATES)[number], () => Geo> = {
  carton: () => cartonGeo(),
  foam: () => join([rb(0.82, 0.68, 0.82, 0, 0, 0, '#f4f7fa', 0.05), rb(CARTON, 0.15, CARTON, 0, 0.7, 0, '#ffffff', 0.05), ...sides((x, z) => [rb(0.826, 0.1, 0.01, x, 0.46, z - 0.018, '#e0455a'), rb(0.3, 0.2, 0.01, x, 0.2, z - 0.018, '#e0455a'), orb(-0.03, 0.3, z - 0.01, 0.06, '#ffffff', 1.3, 0.9, 0.12), rb(0.1, 0.03, 0.012, 0.07, 0.285, z - 0.016, '#ffffff')])]),
  ice: () => join([rb(0.8, 0.6, 0.8, 0, 0, 0, '#2f7fd0', 0.03), rb(CARTON, 0.1, CARTON, 0, 0.58, 0, '#4a9ae6', 0.03), ...sides((x, z) => [-0.27, -0.09, 0.09, 0.27].map((u) => rb(0.07, 0.4, 0.02, u, 0.1, z - 0.025, '#1f5fa8'))), rb(0.76, 0.14, 0.76, 0, 0.6, 0, '#eaf8ff', 0.06), ...grid(4, 0.18, (x, z, i) => [orb(x + 0.03 * Math.sin(i * 5), 0.74, z, 0.08, i % 3 ? '#ffffff' : '#d5f0ff', 1, 0.7, 1)]), ...[-0.2, 0.02, 0.22].flatMap((x, i) => [orb(x, 0.8, 0.02 * i, 0.1, ['#ff8f7a', '#8fb7d8', '#ff8f7a'][i], 0.6, 0.6, 2.2), tint(new THREE.ConeGeometry(0.09, 0.13, 4).scale(1, 1, 0.3).rotateX(Math.PI / 2).translate(x, 0.8, -0.27 + 0.02 * i), ['#e8705c', '#6f9cc2', '#e8705c'][i]), orb(x + 0.05, 0.83, 0.15 + 0.02 * i, 0.014, '#1d1a24')])]),
  soda: () => join([rb(CARTON, 0.6, CARTON, 0, 0, 0, '#d8332f', 0.03), ...sides((x, z) => [rb(0.5, 0.2, 0.012, 0, 0.2, z, '#fff6e3'), rb(0.36, 0.05, 0.014, 0, 0.28, z, '#d8332f'), rb(0.2, 0.06, 0.02, 0, 0.47, z, '#8e1f1d')]), ...grid(4, 0.2, (x, z) => [tint(new THREE.CylinderGeometry(0.035, 0.08, 0.2, 10).translate(x, 0.69, z), '#5b2d18'), tint(new THREE.CylinderGeometry(0.042, 0.042, 0.04, 10).translate(x, 0.8, z), '#ffd23c')])]),
  amp: () => join([rb(CARTON, 0.88, CARTON, 0, 0, 0, '#262b3a', 0.04), ...sides((x, z) => [tint(new THREE.CylinderGeometry(0.29, 0.29, 0.02, 28).rotateX(Math.PI / 2).translate(0, 0.34, z), '#8b93a8'), tint(new THREE.CylinderGeometry(0.25, 0.25, 0.026, 28).rotateX(Math.PI / 2).translate(0, 0.34, z), '#11141d'), orb(0, 0.34, z, 0.1, '#ffc93c', 1, 1, 0.35), tint(new THREE.CylinderGeometry(0.1, 0.1, 0.022, 20).rotateX(Math.PI / 2).translate(-0.18, 0.74, z), '#8b93a8'), orb(-0.18, 0.74, z, 0.06, '#11141d', 1, 1, 0.4), rb(0.24, 0.1, 0.02, 0.18, 0.69, z, '#e8433f')])]),
  wardrobe: () => join([rb(CARTON, 0.62, CARTON, 0, 0, 0, '#b79be6', 0.04), ...sides((x, z) => [rb(0.24, 0.07, 0.02, 0, 0.44, z, '#6b4fb5', 0.03), rb(0.862, 0.05, 0.012, 0, 0.06, z, '#8f73d1')]), ...['#e8433f', '#ffd23c', '#3fae5a', '#fff1d8', '#8a55c8'].map((c, i) => rb(0.72 - (i % 2) * 0.06, 0.06, 0.66 - ((i + 1) % 2) * 0.05, 0.02 * (i % 3) - 0.02, 0.6 + i * 0.052, 0, c, 0.028))]),
  tele: () => join([rb(CARTON, 0.88, CARTON, 0, 0, 0, '#2c5fc0', 0.025), rb(CARTON + 0.006, 0.012, 0.13, 0, 0.872, 0, '#dfe8f7'), ...sides((x, z) => [rb(0.62, 0.42, 0.012, 0, 0.3, z, '#161a26', 0.02), rb(0.54, 0.34, 0.016, 0, 0.34, z, '#6fd3f7', 0.01), orb(0.14, 0.56, z, 0.055, '#ffe14d', 1, 1, 0.22), rb(0.54, 0.1, 0.02, 0, 0.34, z, '#4fb25a', 0.01), rb(0.26, 0.05, 0.012, 0, 0.23, z, '#161a26'), rb(0.3, 0.06, 0.012, -0.2, 0.1, z, '#ffffff'), rb(0.12, 0.06, 0.012, 0.25, 0.1, z, '#ffd23c')])]),
  gift: () => join([rb(0.82, 0.66, 0.82, 0, 0, 0, '#ffd23c', 0.04), rb(CARTON, 0.16, CARTON, 0, 0.64, 0, '#ffdf6b', 0.04), ...sides((x, z) => [rb(0.14, 0.66, 0.012, 0, 0, z - 0.02, '#e8433f'), rb(0.15, 0.165, 0.012, 0, 0.64, z, '#e8433f'), ...[[-0.26, 0.16], [0.26, 0.42], [-0.24, 0.5], [0.27, 0.14]].map(([u, y]) => orb(u, y, z - 0.018, 0.045, '#ff8a3c', 1, 1, 0.15))]), rb(0.15, 0.012, 0.87, 0, 0.796, 0, '#e8433f'), rb(0.87, 0.013, 0.15, 0, 0.796, 0, '#e8433f'), ...[1, -1].map((k) => tint(new THREE.TorusGeometry(0.1, 0.035, 8, 16).scale(1.2, 0.8, 1).rotateZ(k * 0.45).translate(k * 0.12, 0.88, 0), '#e8433f')), orb(0, 0.85, 0, 0.055, '#c22f2c')]),
  oranges: () => join([rb(0.8, 0.6, 0.8, 0, 0, 0, '#a8713f', 0.02), ...sides((x, z) => [0.02, 0.22, 0.42].map((y) => rb(CARTON, 0.15, 0.03, 0, y, z - 0.015, y === 0.22 ? '#dba568' : '#cf9455', 0.01)).concat([rb(0.09, 0.62, 0.09, 0.385, 0, z - 0.045, '#8a5a32', 0.01)])), ...grid(4, 0.185, (x, z, i) => [orb(x, 0.63, z, 0.105, i % 5 === 2 ? '#ffa73c' : '#ff8a2e')]), ...grid(3, 0.185, (x, z, i) => [orb(x, 0.77, z, 0.105, i % 4 ? '#ff8a2e' : '#ffa73c'), ...(i % 3 ? [] : [orb(x + 0.03, 0.875, z, 0.04, '#4fae4a', 1.4, 0.25, 0.7)])])]),
};
const canGeo = () => join([tint(new THREE.CylinderGeometry(0.052, 0.052, 0.17, 16), '#2fbf62'), tint(new THREE.CylinderGeometry(0.042, 0.052, 0.02, 16).translate(0, 0.095, 0), '#e4ecf2'), tint(new THREE.CylinderGeometry(0.052, 0.042, 0.02, 16).translate(0, -0.095, 0), '#e4ecf2'), tint(new THREE.CylinderGeometry(0.0535, 0.0535, 0.05, 16), '#ffe14d')]);
const cupGeo = () => join([tint(new THREE.CylinderGeometry(0.062, 0.045, 0.16, 16), '#fff6e3'), tint(new THREE.CylinderGeometry(0.06, 0.052, 0.07, 16), '#8a5a3c'), tint(new THREE.CylinderGeometry(0.058, 0.067, 0.03, 16).translate(0, 0.09, 0), '#4a2f1d')]);
const lampGeo = () => join([tint(new THREE.CylinderGeometry(0.032, 0.032, 0.2, 14).rotateX(Math.PI / 2), '#4a3f8f'), tint(new THREE.CylinderGeometry(0.06, 0.034, 0.08, 16).rotateX(Math.PI / 2).translate(0, 0, 0.13), '#2a2352'), tint(new THREE.CylinderGeometry(0.052, 0.052, 0.01, 16).rotateX(Math.PI / 2).translate(0, 0, 0.172), '#c79bff')]);
/** Shapes that also turn up in people's hands. */
export const HELD: Record<string, () => Geo> = { peel: peelGeo, can: canGeo, cup: cupGeo, lamp: lampGeo, ...CRATE_GEO };

const { sin, cos, min, max, PI } = Math;
const pop = (x: number) => { x = min(1, max(0, x)); return 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2; };
interface Shown { t: Thing; at: number; gone: number }
export class Things {
  private set: Record<number, THREE.InstancedMesh> = {}; private stand: THREE.InstancedMesh; private halo: THREE.InstancedMesh; private floor: THREE.InstancedMesh; private beam: THREE.Group;
  private rim: Record<number, { mesh: THREE.InstancedMesh; fat: THREE.InstancedBufferAttribute }> = {}; private rimK = new Map<number, number>();
  private things = new Map<number, Shown>(); private peels = new Map<number, Shown>(); private flying: { x: number; z: number; t: number; a: number }[] = []; private glow = 0;
  private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(); private V = new THREE.Vector3(); private S = new THREE.Vector3();
  constructor(scene: THREE.Object3D, porthole: <T extends THREE.Material>(m: T) => T) {
    const mat = porthole(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })), inst = (g: Geo, m: THREE.Material, n: number, shadow = true) => { const i = new THREE.InstancedMesh(g, m, n); i.count = 0; i.frustumCulled = false; i.castShadow = i.receiveShadow = shadow; scene.add(i); return i; };
    this.set[ITEM.BANANA] = inst(peelGeo().translate(0, -0.1, 0).scale(1.25, 1.25, 1.25), mat, 8); this.set[ITEM.BOX] = inst(cartonGeo().translate(0, -CARTON / 2, 0).scale(0.5, 0.5, 0.5), mat, 8); this.set[ITEM.SODA] = inst(canGeo().scale(2, 2, 2), mat, 8);
    this.set[ITEM.COFFEE] = inst(cupGeo().scale(2.2, 2.2, 2.2), mat, 4); this.set[ITEM.LAMP] = inst(lampGeo().scale(1.7, 1.7, 1.7), mat, 4); this.floor = inst(peelGeo().scale(1.15, 1, 1.15), mat, 24);
    this.stand = inst(new THREE.CylinderGeometry(0.25, 0.29, 0.1, 28).translate(0, 0.05, 0), porthole(new THREE.MeshStandardMaterial({ roughness: 0.45 })), 16);
    this.halo = inst(new THREE.RingGeometry(0.31, 0.37, 36).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false }), 16, false);
    CRATES.forEach((name, k) => { const still = BOXES.filter((b) => b.kind === 'carton' && crateAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) === k), m = inst(CRATE_GEO[name](), mat, still.length); still.forEach((b, i) => m.setMatrixAt(i, this.M.compose(this.V.set((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2), this.Q.setFromEuler(this.E.set(0, (i % 4) * (PI / 2), 0)), this.S.setScalar(1)))); m.count = still.length; });
    for (const k of Object.keys(this.set).map(Number)) { const g = rimGeometry(triangles([new THREE.Mesh(this.set[k].geometry)])), fat = new THREE.InstancedBufferAttribute(new Float32Array(8), 1).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aFat', fat); this.rim[k] = { mesh: inst(g, rimMaterial(BLUE, true).m, 8, false), fat }; }
    this.beam = new THREE.Group(); this.beam.visible = false; scene.add(this.beam);
    const light = (o: number) => new THREE.MeshBasicMaterial({ color: '#8a45ff', transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide });
    this.beam.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 1.5, 5, 28, 1, true).translate(0, -2.5, 0).rotateX(-PI / 2), light(0.13)), new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.8, 5, 24, 1, true).translate(0, -2.5, 0).rotateX(-PI / 2), light(0.13)));
  }
  reset() { this.things.clear(); this.peels.clear(); this.flying.length = 0; this.rimK.clear(); this.glow = 0; }
  sync(things: Thing[], peels: Thing[], now: number) {
    const put = (m: Map<number, Shown>, l: Thing[]) => { for (const t of l) if (!m.has(t.id)) m.set(t.id, { t, at: now, gone: 0 }); for (const [id, s] of m) if (!s.gone && !l.some((t) => t.id === id)) s.gone = now; };
    put(this.things, things); put(this.peels, peels);
  }
  /** Somebody trod on this one: away it spins. */
  slip(id: number, x: number, z: number) { this.peels.delete(id); this.flying.push({ x, z, t: 0, a: Math.random() * 6.28 }); }
  /** The nearest thing this side may take. */
  near(x: number, z: number, guard: boolean, range: number): Thing | null { let b: Thing | null = null, bd = range; for (const s of this.things.values()) { const d = Math.hypot(s.t.x - x, s.t.z - z); if (!s.gone && forGuard(s.t.k) === guard && d < bd) { bd = d; b = s.t; } } return b; }
  update(dt: number, now: number, guardView: boolean, lamp: { hand: THREE.Matrix4; yaw: number } | null, close: Thing | null = null, eye: { x: number; z: number } = { x: 0, z: 0 }) {
    const { M, Q, E, V, S } = this; for (const k in this.set) this.set[k].count = 0; let n = 0, f = 0;
    for (const k in this.rim) this.rim[k].mesh.count = 0;
    for (const [id, s] of this.things) {
      const out = s.gone ? (now - s.gone) / 0.22 : 0; if (out >= 1) { this.things.delete(id); this.rimK.delete(id); continue; }
      const m = this.set[s.t.k], mine = forGuard(s.t.k) === guardView, k = pop((now - s.at) / 0.45) * (1 - out * out), b = now * 1.6 + id * 1.7, y = 0.46 + 0.05 * sin(b * 1.4) + out * 0.5;
      m.setMatrixAt(m.count++, M.compose(V.set(s.t.x, y, s.t.z), Q.setFromEuler(E.set(s.t.k === ITEM.LAMP ? -0.35 : 0.18, b, 0)), S.setScalar(max(0.001, k))));
      if (mine) { // always rimmed for the side that may take it, thicker from afar so it still reads, thickest in reach
        const r = this.rim[s.t.k], h = (this.rimK.get(id) ?? 0) + ((close?.id === id ? 1 : 0) - (this.rimK.get(id) ?? 0)) * (1 - Math.exp(-dt * 13)); this.rimK.set(id, h);
        r.fat.setX(r.mesh.count, min(0.075, 0.02 + 0.0042 * Math.hypot(s.t.x - eye.x, s.t.z - eye.z)) * (1 - h) + h * (0.044 + 0.008 * sin(now * 5.5))); r.mesh.setMatrixAt(r.mesh.count++, M);
      }
      this.stand.setMatrixAt(n, M.compose(V.set(s.t.x, 0, s.t.z), Q.identity(), S.setScalar(max(0.001, pop((now - s.at) / 0.4) * (1 - out))))); this.stand.setColorAt(n, C.set(forGuard(s.t.k) ? '#3f78c9' : '#ffc93c'));
      this.halo.setMatrixAt(n, M.compose(V.set(s.t.x, 0.015, s.t.z), Q.identity(), S.setScalar(max(0.001, (mine ? 1 + 0.12 * sin(now * 4 + id) : 0.001) * (1 - out))))); this.halo.setColorAt(n++, C.set(BLUE));
    }
    for (const [id, s] of this.peels) { const out = s.gone ? (now - s.gone) / 0.3 : 0; if (out >= 1) { this.peels.delete(id); continue; } if (f >= 24) break; const a = (now - s.at) / 0.22, d = max(0, 1 - a); this.floor.setMatrixAt(f++, M.compose(V.set(s.t.x, 0.3 * d * d, s.t.z), Q.setFromEuler(E.set(d * 2, id * 2.1 + d * 3, 0)), S.set(1 - out, (1 - out) * (1 - 0.25 * sin(PI * min(1, max(0, a - 1) * 1.4))), 1 - out))); }
    this.flying = this.flying.filter((p) => (p.t += dt) < 0.9);
    for (const p of this.flying) if (f < 24) this.floor.setMatrixAt(f++, M.compose(V.set(p.x + cos(p.a) * p.t * 1.9, max(0.02, 3.4 * p.t - 5 * p.t * p.t), p.z + sin(p.a) * p.t * 1.9), Q.setFromEuler(E.set(p.t * 13, p.a, p.t * 9)), S.setScalar(p.t > 0.7 ? (0.9 - p.t) / 0.2 : 1)));
    this.floor.count = f; this.stand.count = this.halo.count = n;
    for (const r of Object.values(this.rim)) { r.fat.needsUpdate = true; }
    for (const m of [...Object.values(this.set), ...Object.values(this.rim).map((r) => r.mesh), this.floor, this.stand, this.halo]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    this.glow += ((lamp ? 1 : 0) - this.glow) * (1 - Math.exp(-dt * 10)); this.beam.visible = this.glow > 0.02;
    if (lamp) { const e = lamp.hand.elements; this.beam.position.set(e[12] + sin(lamp.yaw) * 0.2, e[13] + 0.03, e[14] + cos(lamp.yaw) * 0.2); this.beam.rotation.set(0.13, lamp.yaw, 0, 'YXZ'); }
    this.beam.scale.set(this.glow, this.glow, this.glow);
  }
}
