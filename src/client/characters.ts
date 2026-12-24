// Draws the whole crowd with one instanced mesh per body part, so 35 people
// cost about as many draw calls as one.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Look } from '../shared/protocol.ts';
import { Animator, P } from './pose.ts';

export const SKIN = ['#ffd3b0', '#f6bd92', '#e3a274', '#c98458', '#9c6240'];
export const SHIRT = ['#ff6b5e', '#ffc93c', '#37c5b4', '#5a8dee', '#ff9ec4', '#8ed16f', '#a07be0', '#ff9a4d', '#f5f1e6', '#4d6a8f'];
export const PANTS = ['#3f5573', '#7b5b48', '#57606e', '#c9a97c', '#38746f'];
export const HAIR = ['#33241f', '#5e3a26', '#8c5a34', '#1f2230', '#a9a39c'];
const GUARD_SHIRT = '#3f78c9', GUARD_PANTS = '#263a5c';
const MAX = 64;

type Geo = THREE.BufferGeometry;
const sph = (r: number, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, w = 12, h = 9): Geo =>
  new THREE.SphereGeometry(r, w, h).scale(sx, sy, sz).translate(x, y, z);
const dome = (r: number, th: number, x = 0, y = 0, z = 0, tilt = 0): Geo =>
  new THREE.SphereGeometry(r, 20, 8, 0, Math.PI * 2, 0, th).rotateX(tilt).translate(x, y, z);
const merge = (g: Geo[]) => mergeGeometries(g.map((q) => { const n = q.index ? q.toNonIndexed() : q; n.deleteAttribute('uv'); return n; }))!;
const lathe = (pts: [number, number][]) => new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(12), 20);

const HEAD_R = 0.285;
function hairGeos(): Geo[] {
  const R = HEAD_R * 1.05;
  const spikes = [[0, 0.3, 0.02, 0], [0.12, 0.25, 0.05, -0.45], [-0.12, 0.25, 0.05, 0.45], [0.05, 0.25, -0.13, -0.2], [-0.07, 0.24, 0.14, 0.25]]
    .map(([x, y, z, r]) => new THREE.ConeGeometry(0.085, 0.2, 10).rotateZ(r).translate(x, y, z));
  return [
    merge([dome(R, 1.45, 0, 0.012, -0.012, -0.42)]),
    merge([dome(R, 1.5, 0, 0.012, -0.012, -0.4), sph(0.12, 0, 0.35, -0.06)]),
    merge([dome(R * 1.02, 1.55, 0, 0.0, -0.008, -0.2), sph(0.2, 0, 0.185, 0.105, 1.12, 0.42, 0.9)]),
    merge([dome(R, 1.35, 0, 0.012, -0.012, -0.42), ...spikes]),
    merge([dome(R * 1.04, 1.5, 0, 0.005, -0.012, -0.45), sph(0.2, 0, -0.12, -0.14, 1.35, 1.25, 0.8), sph(0.09, 0.26, -0.08, -0.02, 0.6, 1.7, 1), sph(0.09, -0.26, -0.08, -0.02, 0.6, 1.7, 1)]),
    merge([sph(0.06, 0, 0.31, 0, 0.7, 1.3, 0.7), sph(0.05, 0.05, 0.3, 0.01), sph(0.07, 0.27, 0.0, -0.06, 0.5, 1.2, 1.2), sph(0.07, -0.27, 0.0, -0.06, 0.5, 1.2, 1.2)]),
  ];
}

export const crabGeo = () => merge([sph(0.1, 0, 0.05, 0, 1.25, 0.6, 0.95, 12, 8), sph(0.05, 0.17, 0.08, 0.08, 1, 0.8, 1.3), sph(0.05, -0.17, 0.08, 0.08, 1, 0.8, 1.3), sph(0.018, 0.04, 0.13, 0.07), sph(0.018, -0.04, 0.13, 0.07),
  ...[-0.05, 0, 0.05].flatMap((z) => [1, -1].map((s) => new THREE.CylinderGeometry(0.012, 0.008, 0.14, 5).rotateZ(s * 0.95).translate(s * 0.15, 0.035, z - 0.02)))]);

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
const color = new THREE.Color();

class Part {
  mesh: THREE.InstancedMesh; n = 0;
  constructor(scene: THREE.Object3D, geo: Geo, mat: THREE.Material, per = 1, shadow = true) {
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX * per);
    this.mesh.setColorAt(0, color.set('#fff'));
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; this.mesh.receiveShadow = shadow;
    scene.add(this.mesh);
  }
  add(m: THREE.Matrix4, c: string) { this.mesh.setMatrixAt(this.n, m); this.mesh.setColorAt(this.n++, color.set(c)); }
  flush() { this.mesh.count = this.n; this.mesh.visible = this.n > 0; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; this.n = 0; }
}

export interface Actor { x: number; z: number; yaw: number; look: Look; guard: boolean; anim: Animator; paper?: boolean; y?: number }
const HEIGHT = [0.94, 1, 1.05, 0.98], GIRTH = [1, 0.96, 1.0, 1.12];

export class Crowd {
  parts: Record<string, Part> = {};
  hair: Part[];
  constructor(scene: THREE.Object3D) {
    const soft = (rough: number) => {
      const m = new THREE.MeshStandardMaterial({ roughness: rough, metalness: 0 });
      // A soft bright edge keeps characters readable against busy shelves.
      m.onBeforeCompile = (s) => {
        s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>',
          'float rim = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0);\noutgoingLight += diffuseColor.rgb * rim * 0.55;\n#include <opaque_fragment>');
      };
      return m;
    };
    const cloth = soft(0.8), skin = soft(0.55), gloss = new THREE.MeshStandardMaterial({ roughness: 0.18 });
    const add = (k: string, g: Geo, m: THREE.Material, per = 1, shadow = true) => (this.parts[k] = new Part(scene, g, m, per, shadow));
    add('torso', lathe([[0.001, -0.07], [0.2, -0.055], [0.262, 0.03], [0.265, 0.14], [0.23, 0.29], [0.165, 0.41], [0.08, 0.475], [0.001, 0.49]]).scale(1, 1, 0.9), cloth);
    add('hips', lathe([[0.001, -0.17], [0.13, -0.155], [0.225, -0.08], [0.25, 0.0], [0.24, 0.05], [0.001, 0.07]]).scale(1, 1, 0.9), cloth);
    add('head', merge([sph(HEAD_R, 0, 0, 0, 1, 0.97, 0.96, 22, 16), sph(0.055, 0, -0.035, 0.275, 1, 0.85, 0.8), sph(0.06, 0.28, -0.02, -0.01, 0.55, 1, 0.8, 8, 6), sph(0.06, -0.28, -0.02, -0.01, 0.55, 1, 0.8, 8, 6)]), skin);
    add('cheek', sph(0.06, 0, 0, 0, 1.1, 0.75, 0.5), skin, 2, false);
    add('eye', sph(0.075, 0, 0, 0, 0.92, 1.12, 0.55), gloss, 2, false);
    add('pupil', sph(0.036, 0, 0, 0, 1, 1.15, 0.5), gloss, 2, false);
    add('brow', new THREE.CapsuleGeometry(0.014, 0.07, 2, 6).rotateZ(Math.PI / 2), cloth, 2, false);
    add('mouth', sph(0.05, 0, 0, 0, 1, 1, 0.35), gloss, 1, false);
    // limbs: unit-length tubes along +y, stretched between joints
    add('sleeve', new THREE.CylinderGeometry(0.062, 0.078, 1, 10, 1, true).translate(0, 0.5, 0), cloth, 2);
    add('fore', new THREE.CylinderGeometry(0.046, 0.055, 1, 9, 1, true).translate(0, 0.5, 0), skin, 2);
    add('elbow', sph(0.06), cloth, 2);
    add('hand', merge([sph(0.074, 0, 0, 0, 0.9, 1, 0.85), sph(0.032, 0, 0.03, 0.055)]), skin, 2);
    add('leg', new THREE.CylinderGeometry(0.09, 0.075, 1, 10, 1, true).translate(0, 0.5, 0), cloth, 2);
    add('shoe', merge([sph(0.095, 0, 0.055, 0.045, 0.9, 0.72, 1.45), sph(0.082, 0, 0.09, -0.02)]), soft(0.5), 2);
    add('phone', new THREE.BoxGeometry(0.09, 0.16, 0.018), gloss, 1, false);
    add('glasses', merge([new THREE.TorusGeometry(0.083, 0.013, 5, 16).translate(0.1, 0, 0), new THREE.TorusGeometry(0.083, 0.013, 5, 16).translate(-0.1, 0, 0), new THREE.CylinderGeometry(0.01, 0.01, 0.05).rotateZ(Math.PI / 2)]), gloss);
    add('bag', merge([sph(0.17, 0, 0.18, -0.25, 1.05, 1.25, 0.65), sph(0.1, 0, 0.1, -0.34, 1.1, 0.8, 0.6)]), cloth);
    add('conical', new THREE.ConeGeometry(0.47, 0.27, 30, 1).translate(0, 0.33, -0.01), cloth);
    add('cap', merge([dome(HEAD_R * 1.08, 1.4, 0, 0.03, -0.01, -0.15), new THREE.CylinderGeometry(0.33, 0.29, 0.1, 28).translate(0, 0.27, -0.01), sph(0.2, 0, 0.1, 0.24, 1.15, 0.16, 0.85)]), cloth);
    add('badge', sph(0.045, 0, 0, 0, 1, 1, 0.4), gloss, 2, false);
    // clothes on top: hoops, dungarees, scarf, shirt buttons, skirt
    const ringAt = (rad: number, y: number, h = 0.045) => new THREE.CylinderGeometry(rad * 0.985, rad, h, 20, 1, true).scale(1, 1, 0.9).translate(0, y, 0);
    add('hoops', merge([ringAt(0.274, 0.08), ringAt(0.262, 0.19), ringAt(0.222, 0.3)]), cloth, 1, false);
    add('bib', merge([ringAt(0.282, 0.03, 0.15), new THREE.SphereGeometry(0.282, 14, 8, Math.PI * 0.25, Math.PI * 0.5, 0.75, 0.85).scale(1, 1, 0.92).translate(0, 0.1, 0.0), sph(0.028, 0.09, 0.3, 0.185), sph(0.028, -0.09, 0.3, 0.185)]), cloth, 1, false);
    add('scarf', merge([new THREE.TorusGeometry(0.125, 0.05, 8, 18).rotateX(Math.PI / 2).translate(0, 0.42, 0), sph(0.05, 0.07, 0.31, 0.19, 0.9, 2.1, 0.5)]), cloth, 1, false);
    add('buttons', merge([sph(0.018, 0, 0.11, 0.252), sph(0.018, 0, 0.2, 0.24), sph(0.018, 0, 0.29, 0.21), sph(0.07, 0.06, 0.41, 0.1, 1, 0.35, 0.8), sph(0.07, -0.06, 0.41, 0.1, 1, 0.35, 0.8)]), gloss, 1, false);
    add('skirt', lathe([[0.17, 0.08], [0.25, 0.02], [0.3, -0.08], [0.345, -0.19], [0.33, -0.2]]).scale(1, 1, 0.92), new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }));
    add('belly', sph(0.21, 0, 0, 0, 1.05, 0.95, 1, 18, 14), cloth);
    // things in hands
    add('chicken', merge([sph(0.13, 0, 0, 0, 1.15, 0.85, 1.25, 14, 10), sph(0.055, 0.1, 0.02, 0.12, 0.9, 0.9, 1.5), sph(0.055, -0.1, 0.02, 0.12, 0.9, 0.9, 1.5), sph(0.026, 0.1, 0.035, 0.21), sph(0.026, -0.1, 0.035, 0.21), sph(0.05, 0.14, 0.01, -0.02, 0.6, 0.7, 1.4), sph(0.05, -0.14, 0.01, -0.02, 0.6, 0.7, 1.4)]), new THREE.MeshStandardMaterial({ roughness: 0.32 }));
    add('crab', crabGeo(), new THREE.MeshStandardMaterial({ roughness: 0.4 }));
    add('gun', merge([new THREE.BoxGeometry(0.05, 0.07, 0.17), new THREE.BoxGeometry(0.04, 0.1, 0.045).translate(0, -0.07, -0.05), new THREE.CylinderGeometry(0.045, 0.045, 0.04, 14).rotateZ(Math.PI / 2).translate(0, 0.055, -0.01)]), gloss);
    add('sausage', new THREE.CapsuleGeometry(0.034, 0.13, 4, 10).rotateX(1.2), gloss);
    const note = document.createElement('canvas'); note.width = 256; note.height = 300;
    { const g = note.getContext('2d')!; g.fillStyle = '#fffbe8'; g.fillRect(0, 0, 256, 300); g.fillStyle = '#e8483f'; g.fillRect(88, 0, 80, 26); g.fillStyle = '#b3261e'; g.textAlign = 'center'; g.font = '800 88px "Baloo 2", sans-serif'; g.fillText('ĐÁ', 128, 122); g.fillText('TÔI ĐI', 128, 196, 236); g.lineWidth = 9; g.strokeStyle = '#b3261e'; g.beginPath(); g.moveTo(128, 214); g.lineTo(128, 278); g.moveTo(104, 254); g.lineTo(128, 280); g.lineTo(152, 254); g.stroke(); }
    const nt = new THREE.CanvasTexture(note); nt.colorSpace = THREE.SRGBColorSpace;
    this.parts.paper = new Part(scene, new THREE.PlaneGeometry(0.27, 0.31), new THREE.MeshStandardMaterial({ map: nt, side: THREE.DoubleSide, roughness: 0.9 }));
    // soft contact shadow, so nobody floats
    const bl = document.createElement('canvas'); bl.width = bl.height = 64;
    { const g = bl.getContext('2d')!, q = g.createRadialGradient(32, 32, 2, 32, 32, 31); q.addColorStop(0, 'rgba(255,255,255,.62)'); q.addColorStop(0.5, 'rgba(255,255,255,.3)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }
    this.parts.blob = new Part(scene, new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bl), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 1, false);
    this.hair = hairGeos().map((g) => new Part(scene, g, cloth));
  }

  private root = new THREE.Matrix4(); private body = new THREE.Matrix4(); private headM = new THREE.Matrix4();
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3(); private d = new THREE.Vector3(); private pole = new THREE.Vector3();

  private at(k: string, base: THREE.Matrix4, x: number, y: number, z: number, c: string, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)).premultiply(base);
    this.parts[k].add(_m, c);
  }
  /** Stretch a tube from a to b (world space). */
  private tube(k: string, a: THREE.Vector3, b: THREE.Vector3, c: string) {
    this.d.subVectors(b, a); const len = Math.max(1e-3, this.d.length());
    _q2.setFromUnitVectors(UP, this.d.divideScalar(len));
    _m.compose(a, _q2, _s.set(1, len, 1)); this.parts[k].add(_m, c);
  }

  begin() { /* counters reset in flush */ }
  draw(ac: Actor) {
    const o = ac.anim.pose, L = ac.look, g = ac.guard;
    const skin = SKIN[L.skin], shirt = g ? GUARD_SHIRT : SHIRT[L.shirt], pants = g ? GUARD_PANTS : PANTS[L.pants], hair = HAIR[L.hairColor];
    const sq = Math.max(0.6, o[P.squash]), wide = 1 / Math.sqrt(sq);
    const tall = g ? 1.07 : HEIGHT[L.size ?? 1], fat = (g ? 1.1 : GIRTH[L.size ?? 1]) * tall, fwd = o[P.fwd];
    this.root.compose(_p.set(ac.x + Math.sin(ac.yaw) * fwd, (ac.y ?? 0) + Math.max(0, o[P.rootY]) * (o[P.rootP] > 0.3 ? 1 : 0), ac.z + Math.cos(ac.yaw) * fwd), _q.setFromEuler(_e.set(o[P.rootP], ac.yaw, o[P.rootR], 'YXZ')), _s.set(fat, tall, fat));
    const flat = Math.min(1, Math.max(0, o[P.rootP] / 1.5));
    if (!(ac.y ?? 0)) { _m.compose(_p.set(ac.x + Math.sin(ac.yaw) * (fwd + flat * 0.55), 0.012, ac.z + Math.cos(ac.yaw) * (fwd + flat * 0.55)), _q2.setFromEuler(_e.set(0, ac.yaw, 0, 'YXZ')), _s.set(0.95, 1, 0.95 + flat * 0.8)); this.parts.blob.add(_m, '#5a3a2a'); }
    _e.order = 'XYZ';
    const hop = o[P.rootP] > 0.3 ? 0 : o[P.rootY];
    const hipY = 0.4 * sq + hop;
    _m.compose(_p.set(0, hipY, 0), _q.setFromEuler(_e.set(0, o[P.twist] * -0.4, o[P.sway] * -0.7)), _s.set(wide, sq, wide));
    const hipM = this.body.multiplyMatrices(this.root, _m);
    this.parts.hips.add(hipM, pants);
    const skirt = !g && L.skirt; if (skirt) this.parts.skirt.add(hipM, pants);
    // legs go straight from hip to planted foot
    for (const s of [1, -1]) {
      const [fx, fy, fz, fp] = s > 0 ? [o[P.fLx], o[P.fLy], o[P.fLz], o[P.fLp]] : [o[P.fRx], o[P.fRy], o[P.fRz], o[P.fRp]];
      const air = Math.max(0, hop - 0.05); // feet leave the floor only on real hops
      this.a.set(s * 0.115, -0.06, 0).applyMatrix4(hipM);
      this.b.set(fx, fy + 0.09 + air, fz).applyMatrix4(this.root);
      this.tube('leg', this.b, this.a, skirt ? skin : pants);
      this.at('shoe', this.root, fx, fy + air + Math.max(0, fp) * 0.07, fz, g ? '#1d2230' : '#fbf7ee', fp, s * 0.12, 0);
    }
    _m.compose(_p.set(0, hipY + 0.05 * sq, 0), _q.setFromEuler(_e.set(o[P.lean], o[P.twist], o[P.sway])), _s.set(wide, sq, wide));
    const T = this.body.multiplyMatrices(this.root, _m);
    this.parts.torso.add(T, shirt);
    const second = SHIRT[(L.shirt + 1 + (L.pattern ?? 0) * 2) % 10];
    if (!g) { const pt = L.pattern; if (pt === 1) this.parts.hoops.add(T, second); else if (pt === 2) this.parts.bib.add(T, pants); else if (pt === 3) this.parts.buttons.add(T, '#fff8e8'); else if (pt === 4) this.parts.scarf.add(T, second); }
    const be = ac.anim.belly; if (be > 0.03) this.at('belly', T, 0, 0.1, 0.13, shirt, 0, 0, 0, 0.6 + 0.4 * be, 0.6 + 0.4 * be, Math.min(1.25, be));
    if (ac.paper) this.at('paper', T, 0.01, 0.24, -0.232, '#ffffff', 0.18 + 0.05 * Math.sin(ac.anim.t * 6), Math.PI, 0.07);
    const tk = o[P.tool];
    if (tk > 0.03 && ac.anim.tool) this.at(ac.anim.tool === 'paper' ? 'paper' : ac.anim.tool, T, o[P.toolX], o[P.toolY], o[P.toolZ], ({ chicken: '#c96f28', crab: '#ff5f3c', gun: '#ffc93c', sausage: '#cf4a3a', paper: '#ffffff' } as Record<string, string>)[ac.anim.tool], 0, 0, 0, tk, tk, tk);
    if (g) this.at('badge', T, 0.1, 0.26, 0.205, '#ffd447', -0.3);
    else if (L.extra === 2) this.at('bag', T, 0, 0, 0, SHIRT[(L.shirt + 3) % 10]);
    for (const s of [1, -1]) {
      const i = s > 0 ? P.hLx : P.hRx;
      this.a.set(s * 0.185, 0.335, 0).applyMatrix4(T);
      this.b.set(o[i], o[i + 1], o[i + 2]).applyMatrix4(T);
      // two-bone arm: elbow bends outwards and back
      this.d.subVectors(this.b, this.a); const len = this.d.length(), seg = 0.2, half = Math.min(len / 2, seg);
      const bend = Math.sqrt(Math.max(0.0004, seg * seg - half * half));
      this.pole.set(s * 0.75, -0.35, -0.55).transformDirection(T);
      this.d.normalize(); this.pole.addScaledVector(this.d, -this.pole.dot(this.d)).normalize();
      this.c.addVectors(this.a, this.b).multiplyScalar(0.5).addScaledVector(this.pole, bend);
      this.tube('sleeve', this.c, this.a, shirt); this.tube('fore', this.b, this.c, skin);
      _m.makeTranslation(this.c); this.parts.elbow.add(_m, shirt);
      _q.setFromRotationMatrix(T); _m.compose(this.b, _q, _s.set(1, 1, 1)); this.parts.hand.add(_m, skin);
      if (s < 0 && o[P.handR] > 0.05) this.at('sausage', T, o[i], o[i + 1] + 0.1 * o[P.handR], o[i + 2] + 0.01, skin, -1.2, 0, 0, 0.75, 0.75, 0.8 * o[P.handR]);
      if (s < 0 && o[P.phone] > 0.05) this.at('phone', T, o[i] + 0.02, o[i + 1] + 0.05, o[i + 2] + 0.045, '#22283a', -0.7, 0, 0, o[P.phone], o[P.phone], o[P.phone]);
    }
    // the head keeps its size when the body squashes
    _m.compose(_p.set(0, 0.68, 0.015), _q.setFromEuler(_e.set(o[P.headP], o[P.headY], o[P.headR])), _s.set(1 / wide, 1 / sq, 1 / wide));
    const H = this.headM.multiplyMatrices(T, _m);
    this.parts.head.add(H, skin);
    const eye = Math.max(0.06, o[P.eye]), gx = o[P.gazeX] * 0.022, gy = o[P.gazeY] * 0.02;
    for (const s of [1, -1]) {
      this.at('eye', H, s * 0.1, 0.045, 0.247, '#ffffff', 0, s * 0.3, 0, 1, eye, 1);
      this.at('pupil', H, s * 0.1 + gx + s * 0.004, 0.045 + gy * eye, 0.285, '#1d1a24', 0, s * 0.3, 0, 1, Math.min(1.1, eye), 1);
      this.at('brow', H, s * 0.105, 0.155 + o[P.browY] * 0.03, 0.245, g ? '#2a2220' : hair, 0, s * 0.35, s * -o[P.browT] * 0.45);
      const ch = o[P.cheek];
      this.at('cheek', H, s * 0.165, -0.065, 0.2, ch > 0.4 ? skin : '#ff9a8c', 0, s * 0.65, 0, 1 + ch * 0.9, 1 + ch * 1.4, 1 + ch * 1.8);
    }
    const mo = o[P.mouth];
    this.at('mouth', H, 0, -0.12, 0.25, '#7a2b32', 0.35, 0, 0, 0.85 - 0.2 * mo, 0.16 + mo * 1.05, 1);
    if (g) this.at('cap', H, 0, 0, 0, '#2c4f8f');
    else if (L.extra === 3) this.at('conical', H, 0, 0, 0, '#f3dca6');
    if (!g) { this.hair[L.hair].add(H, hair); if (L.extra === 1) this.at('glasses', H, 0, 0.045, 0.29, '#2b2f3f'); }
  }
  flush() { for (const k in this.parts) this.parts[k].flush(); for (const h of this.hair) h.flush(); }
}
