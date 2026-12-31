// Draws the whole crowd with one instanced mesh per body part, so 35 people
// cost about as many draw calls as one.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Look } from '../shared/protocol.ts';
import { Animator, P } from './pose.ts';
import { LENS, LENS_PARS, lens } from './light.ts';
import { BODY, CAST, FACE, type Raw } from './bodies.ts';
import { SPECIES, speciesOf } from './species.ts';
import { BONES, BUILDS, rest } from './builds.ts';
import { buildOf, Rig } from './rig.ts';
import { HELD } from './items.ts';
import type { CRATES } from '../shared/map.ts';

const SHOE = ['#fbf7ee', '#e8483f', '#33445e', '#ffc93c', '#8a5a3c'];
/** The only five colours shoppers wear: one each, top to bottom. Blue belongs to the guard. */
export const OUTFIT = ['#ef4a3f', '#ffc52e', '#35b45d', '#9a62e0', '#f7f2e6'];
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
const bytes = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
/** Unpacks a shape made by tools/bake.ts. */
function unpack(r: Raw) {
  const g = new THREE.BufferGeometry(), p = new Int16Array(bytes(r.p).buffer), n = new Int8Array(bytes(r.n).buffer);
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(p, (q) => q / 16000), 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(n, (q) => q / 127), 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(r.i).buffer), 1));
  if (r.b) { g.setAttribute('aBone', new THREE.BufferAttribute(bytes(r.b), 4)); g.setAttribute('aWeight', new THREE.BufferAttribute(bytes(r.w!), 4, true)); g.setAttribute('aArm', new THREE.BufferAttribute(Float32Array.from(bytes(r.a!), (q) => q / 400), 1)); }
  return g;
}

/** Several baked shapes, each in its own colour, as one mesh. */
function painted(rs: Raw[]) {
  return mergeGeometries(rs.map((r) => { const g = unpack(r), n = g.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(r.c); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }))!;
}

/** Everyone's skin and clothes: one seamless mesh per body type, bent by bones kept in a texture.
 *  Clothes are drawn on by position, so hems and stripes stay sharp at any distance. */
const COLS = BONES * 3 + 8;
class Bodies {
  data = new Float32Array(COLS * MAX * 4); tex = new THREE.DataTexture(this.data, COLS, MAX, THREE.RGBAFormat, THREE.FloatType);
  sets: { g: THREE.InstancedBufferGeometry; row: THREE.InstancedBufferAttribute; n: number; mesh: THREE.Mesh }[] = []; n = 0;
  constructor(scene: THREE.Object3D) {
    const BM = 'mat4 bm = bone(aBone.x) * aWeight.x + bone(aBone.y) * aWeight.y + bone(aBone.z) * aWeight.z + bone(aBone.w) * aWeight.w; bm /= max(bm[3][3], 1e-3);\n';
    const skin = (s: { uniforms: Record<string, unknown>; vertexShader: string }, solid: boolean) => {
      s.uniforms.uBones = { value: this.tex };
      s.vertexShader = `uniform highp sampler2D uBones; attribute vec4 aBone; attribute vec4 aWeight; attribute float aArm; attribute float aRow;
        flat varying vec3 vC0, vC1, vC2, vC3, vC4; flat varying vec4 vP0, vP1; varying vec4 vRest;
        vec4 tx(int c) { return texelFetch(uBones, ivec2(c, int(aRow + 0.5)), 0); }
        mat4 bone(float b) { int c = int(b + 0.5) * 3; vec4 x = tx(c), y = tx(c + 1), z = tx(c + 2); return mat4(x.x, y.x, z.x, 0.0, x.y, y.y, z.y, 0.0, x.z, y.z, z.z, 0.0, x.w, y.w, z.w, 1.0); }
` + s.vertexShader
        .replace('#include <beginnormal_vertex>', `${solid ? BM : ''} vec3 objectNormal = ${solid ? 'normalize(mat3(bm) * normal)' : 'normal'};`)
        .replace('#include <begin_vertex>', `${solid ? '' : BM} vec3 transformed = (bm * vec4(position, 1.0)).xyz; vRest = vec4(position, aArm);
          vC0 = tx(${BONES * 3}).rgb; vC1 = tx(${BONES * 3 + 1}).rgb; vC2 = tx(${BONES * 3 + 2}).rgb; vC3 = tx(${BONES * 3 + 3}).rgb; vC4 = tx(${BONES * 3 + 4}).rgb; vP0 = tx(${BONES * 3 + 5}); vP1 = tx(${BONES * 3 + 6});`);
    };
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    mat.onBeforeCompile = (s) => {
      skin(s as never, true); s.uniforms.uLens = lens.uLens;
      s.fragmentShader = LENS_PARS + `flat varying vec3 vC0, vC1, vC2, vC3, vC4; flat varying vec4 vP0, vP1; varying vec4 vRest; float gRough;
        float over(float edge, float x) { float w = max(fwidth(x), 1e-4); return smoothstep(edge - w, edge + w, x); }
        float band(float a, float b, float x) { return over(a, x) * (1.0 - over(b, x)); }
        // P0: pattern, sleeve length, trouser end, guard.  P1: hem height, chest origin, body length, body width
        vec3 dress() {
          vec3 r = vRest.xyz; float arm = vRest.w, isArm = step(0.02, arm), y = r.y, cy = vP1.y, ty = vP1.z, h = (y - cy) / ty, ax = abs(r.x) / vP1.w, front = step(0.0, r.z); int pat = int(vP0.x + 0.5); bool guard = vP0.w > 0.5; float collar = band(0.392, 0.46, h) * (1.0 - over(0.142, length(r.xz)));
          gRough = 0.86; vec3 c = vC1;
          if (guard) { // shirt, tie, pocket, shoulder straps
            c = mix(c, vC2, (1.0 - isArm) * collar); c = mix(c, vC2, front * (1.0 - isArm) * band(0.05, 0.37, h) * (1.0 - over(0.016 + 0.045 * (0.42 - h) * step(0.1, h), abs(r.x))));
            float pk = front * (1.0 - isArm) * band(0.17, 0.27, h) * band(0.055, 0.13, ax); c = mix(c, c * 0.8, pk * (1.0 - band(0.18, 0.245, h) * band(0.065, 0.12, ax)));
            c = mix(c, vC2, isArm * band(0.02, 0.05, arm)); c = mix(c, vec3(1.0, 0.72, 0.12), isArm * band(0.12, 0.15, arm));
          } else {
            if (pat == 1) c = mix(c, vC2, step(0.5, isArm) > 0.5 ? band(0.4, 0.8, fract(arm * 13.0 + 0.3)) : band(0.42, 0.82, fract(h * 9.5)));
            if (pat == 3) { c = mix(c, c * 0.84, front * (1.0 - isArm) * band(0.008, 0.014, abs(r.x - 0.012)) * step(h, 0.39)); vec2 q = vec2(r.x, (fract(h * 9.0) - 0.5) / 9.0 * ty); c = mix(c, vec3(0.95), front * (1.0 - isArm) * step(h, 0.38) * (1.0 - over(0.0115, length(q)))); c = mix(c, vec3(0.95), (1.0 - isArm) * collar); }
            if (pat == 4) { vec2 q = isArm > 0.5 ? vec2(arm, 0.6 * abs(r.x) + 0.8 * y) : abs(r.x) / vP1.w > 0.185 ? vec2(r.z, y) : r.xy; q = q * 15.0; q.x += 0.5 * mod(floor(q.y), 2.0); c = mix(c, vC2, 1.0 - over(0.24, length(fract(q) - 0.5))); }
            if (pat == 2) { float bib = (1.0 - isArm) * max((1.0 - over(0.09, h)), max(front * (1.0 - over(0.25, h)) * (1.0 - over(0.125, ax)), band(0.07, 0.115, ax) * (1.0 - over(0.43, h)))); c = mix(c, vC3, bib); float b = front * (1.0 - over(0.019, length(vec2(ax - 0.092, h - 0.235)))); c = mix(c, vec3(1.0, 0.75, 0.2), b); c = mix(c, c * 0.8, front * band(0.1, 0.106, h) * (1.0 - over(0.07, ax))); }
          }
          c = mix(c, c * 0.72, isArm * band(vP0.y - 0.012, vP0.y, arm)); // sleeve hem
          float bare = isArm * over(vP0.y, arm); c = mix(c, vC0, bare); gRough = mix(gRough, 0.55, bare);
          float neck = (1.0 - isArm) * over(0.442, h); c = mix(c, vC0, neck); gRough = mix(gRough, 0.55, neck); c = mix(c, c * vec3(0.62, 0.5, 0.48), neck * (1.0 - smoothstep(0.44, 0.56, h))); // chin shade
          float low = (1.0 - isArm) * (1.0 - over(vP1.x + 0.002, y));
          if (low > 0.0) {
            vec3 p = vC3;
            if (guard) { float belt = over(vP1.x - 0.045, y); p = mix(p, vec3(0.02, 0.017, 0.015), belt); p = mix(p, vec3(1.0, 0.7, 0.15), belt * front * (1.0 - over(0.032, abs(r.x))) * band(vP1.x - 0.04, vP1.x - 0.004, y)); }
            p = mix(p, p * 0.8, band(0.0, 0.004, abs(abs(r.x) - 0.115 * vP1.w - 0.088)) * 0.0);
            float leg = 1.0 - over(vP0.z, y); vec3 l = mix(vC0, vec3(0.93, 0.9, 0.85), 1.0 - over(0.155, y)); p = mix(p, l, leg * step(0.13, vP0.z)); p = mix(p, p * 0.75, band(vP0.z, vP0.z + 0.012, y));
            p = mix(p, vec3(0.93, 0.9, 0.85), 1.0 - over(0.122, y)); // sock
            float shoe = 1.0 - over(0.105, y); p = mix(p, vC4, shoe); p = mix(p, vec3(0.95, 0.93, 0.9), (1.0 - over(0.03, y)) * (guard ? 0.0 : 1.0)); p = mix(p, vec3(0.95), (guard ? 0.0 : 1.0) * shoe * step(0.05, r.z) * step(0.065, y) * band(0.35, 0.65, fract(r.z * 34.0)) * step(abs(abs(r.x) - 0.115 * vP1.w), 0.03));
            gRough = mix(gRough, 0.4, shoe); c = mix(c, p, low);
          }
          return c;
        }
` + s.fragmentShader
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + LENS)
        .replace('#include <color_fragment>', 'diffuseColor.rgb = dress();')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
        .replace('#include <opaque_fragment>', RIM + '#include <opaque_fragment>');
    };
    const depth = new THREE.MeshDepthMaterial(); depth.onBeforeCompile = (s) => skin(s as never, false);
    for (const r of BODY) {
      const g = new THREE.InstancedBufferGeometry(); const s = unpack(r); g.index = s.index; for (const k in s.attributes) g.setAttribute(k, s.attributes[k]);
      const row = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1); row.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aRow', row); g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, mat); mesh.customDepthMaterial = depth; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh); this.sets.push({ g, row, n: 0, mesh });
    }
  }
  add(kind: number, bones: Float32Array, cols: string[], p0: number[], p1: number[]) {
    if (this.n >= MAX) return; const s = this.sets[kind], d = this.data, k = this.n * COLS * 4; d.set(bones, k);
    cols.forEach((c, i) => { color.set(c); d[k + (BONES * 3 + i) * 4] = color.r; d[k + (BONES * 3 + i) * 4 + 1] = color.g; d[k + (BONES * 3 + i) * 4 + 2] = color.b; });
    d.set(p0, k + (BONES * 3 + 5) * 4); d.set(p1, k + (BONES * 3 + 6) * 4); s.row.setX(s.n++, this.n++);
  }
  flush() { for (const s of this.sets) { s.g.instanceCount = s.n; s.mesh.visible = s.n > 0; s.row.needsUpdate = true; s.n = 0; } this.n = 0; this.tex.needsUpdate = true; }
}
// A soft bright edge keeps characters readable against busy shelves.
const RIM = 'float rim = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0);\noutgoingLight += diffuseColor.rgb * rim * 0.5;\n';

export const crabGeo = () => merge([sph(0.1, 0, 0.05, 0, 1.25, 0.6, 0.95, 12, 8), sph(0.05, 0.17, 0.08, 0.08, 1, 0.8, 1.3), sph(0.05, -0.17, 0.08, 0.08, 1, 0.8, 1.3), sph(0.018, 0.04, 0.13, 0.07), sph(0.018, -0.04, 0.13, 0.07),
  ...[-0.05, 0, 0.05].flatMap((z) => [1, -1].map((s) => new THREE.CylinderGeometry(0.012, 0.008, 0.14, 5).rotateZ(s * 0.95).translate(s * 0.15, 0.035, z - 0.02)))]);

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _m = new THREE.Matrix4();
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

/** Crayon faces for the paper bags of the waiting room, one per seat, with the seat's colour. */
export const SACKS = ['#e3262e', '#1f6fd0', '#1a8a4b', '#8a3fc9', '#e07800', '#0d8f97', '#d42a86'];
function sackTex(n: number) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d')!, ink = SACKS[n];
  g.fillStyle = '#c99a63'; g.fillRect(0, 0, 512, 512);
  let q = 7 + n * 31; const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) { g.strokeStyle = r() < 0.5 ? 'rgba(255,225,180,.16)' : 'rgba(110,65,25,.12)'; g.lineWidth = 1 + r() * 2; const x = r() * 512, y = r() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 70, y + (r() - 0.5) * 46); g.stroke(); }
  g.lineCap = g.lineJoin = 'round';
  const hole = (x: number, y: number, a = 34, b = 40) => { g.fillStyle = '#23160f'; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x + 2, y + 6, a * 0.62, b * 0.62, 0, 0, 7); g.fill(); g.fillStyle = '#23160f'; g.beginPath(); g.arc(x + 5, y + 8, a * 0.34, 0, 7); g.fill(); };
  const pen = (w: number, f: () => void, fill = false) => { g.strokeStyle = g.fillStyle = ink; g.lineWidth = w; g.beginPath(); f(); if (fill) g.fill(); else g.stroke(); };
  hole(178, 210); hole(334, 210);
  if (n === 0) { pen(18, () => { g.moveTo(130, 130); g.lineTo(222, 158); g.moveTo(382, 130); g.lineTo(290, 158); }); pen(18, () => { g.moveTo(170, 350); for (let i = 0; i < 6; i++) g.lineTo(170 + i * 34 + 17, i % 2 ? 350 : 392); g.lineTo(374, 350); }); }
  if (n === 1) { pen(20, () => g.arc(256, 300, 92, 0.3, 2.84)); pen(12, () => { g.rect(118, 158, 116, 104); g.rect(276, 158, 116, 104); g.moveTo(234, 200); g.lineTo(276, 200); }); }
  if (n === 2) { pen(16, () => { for (const s of [-1, 1]) { g.moveTo(256, 318); g.quadraticCurveTo(256 + s * 60, 280, 256 + s * 126, 330); g.quadraticCurveTo(256 + s * 62, 372, 256, 318); } }, true); pen(16, () => { g.moveTo(222, 392); g.quadraticCurveTo(256, 410, 292, 392); }); }
  if (n === 3) { pen(16, () => g.ellipse(256, 366, 40, 50, 0, 0, 7), true); pen(16, () => { g.arc(178, 128, 46, 3.6, 5.8); }); pen(16, () => { g.arc(334, 128, 46, 3.6, 5.8); }); for (const x of [104, 408]) pen(13, () => { for (let a = 0; a < 13; a += 0.3) g.lineTo(x + Math.cos(a) * a * 2.3, 300 + Math.sin(a) * a * 2.3); }); }
  if (n === 4) { pen(18, () => { g.moveTo(150, 336); g.quadraticCurveTo(256, 440, 362, 336); g.closePath(); }); pen(12, () => { for (const x of [206, 256, 306]) { g.moveTo(x, 338); g.lineTo(x, 380); } }); pen(18, () => { g.moveTo(112, 92); g.lineTo(150, 40); g.lineTo(196, 88); g.lineTo(256, 28); g.lineTo(316, 88); g.lineTo(362, 40); g.lineTo(400, 92); }); }
  if (n === 5) { pen(18, () => { g.moveTo(176, 366); g.bezierCurveTo(214, 320, 252, 412, 292, 366); g.bezierCurveTo(312, 344, 330, 352, 342, 366); }); pen(14, () => { g.moveTo(178, 262); g.bezierCurveTo(150, 306, 206, 306, 178, 262); }, true); pen(16, () => { g.moveTo(136, 150); g.lineTo(214, 128); g.moveTo(376, 150); g.lineTo(298, 128); }); }
  if (n === 6) { pen(14, () => { for (const s of [-1, 1]) { const x = 256 + s * 128, y = 306; g.moveTo(x, y + 30); g.bezierCurveTo(x - 60, y - 14, x - 22, y - 46, x, y - 14); g.bezierCurveTo(x + 22, y - 46, x + 60, y - 14, x, y + 30); } }, true); pen(18, () => { g.moveTo(206, 356); g.quadraticCurveTo(230, 392, 256, 360); g.quadraticCurveTo(282, 392, 306, 356); }); pen(10, () => { for (const s of [-1, 1]) for (const k of [0, 1, 2]) { g.moveTo(256 + s * (100 + k * 14), 176 - k * 4); g.lineTo(256 + s * (118 + k * 20), 146 + k * 14); } }); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** A paper bag upside down: folds in the sides, a dented top, a torn hem. Only the front shows the drawing. */
function sackGeo() {
  const g = new THREE.BoxGeometry(0.7, 0.72, 0.62, 10, 10, 8), p = g.attributes.position, uv = g.attributes.uv, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const front = i >= 11 * 9 * 2 + 11 * 9 * 2 && i < 11 * 9 * 4 + 11 * 11, h = v.y / 0.72 + 0.5; // side, side, top, bottom, front, back
    if (!front) uv.setXY(i, 0.02 + (uv.getX(i) * 0.1), 0.02 + uv.getY(i) * 0.1);
    const pinch = Math.abs(v.x) > 0.34 ? (1 - Math.abs(v.z) / 0.31) * 0.05 * (0.3 + h) : 0; v.x -= Math.sign(v.x) * pinch;
    const w = 1.04 - 0.1 * h; v.x *= w; v.z *= w; v.y += Math.sin(v.x * 23 + v.z * 9) * 0.008 + (h > 0.99 ? -0.03 * Math.cos(v.x * 5) * Math.cos(v.z * 5) + 0.02 : 0) + (h < 0.01 ? Math.sin(v.x * 37 + v.z * 31) * 0.018 : 0);
    v.z += Math.sin(v.y * 19 + v.x * 13) * 0.006; p.setXYZ(i, v.x, v.y + 0.045, v.z);
  }
  const keep: number[] = [], ix = g.index!; for (const q of g.groups) if (q.materialIndex !== 3) for (let i = q.start; i < q.start + q.count; i++) keep.push(ix.getX(i)); g.setIndex(keep); g.clearGroups(); g.computeVertexNormals(); return g;
}

export interface Actor { lit?: boolean; /** what they pass for while under a carton */ crate?: (typeof CRATES)[number]; x: number; z: number; yaw: number; look: Look; guard: boolean; anim: Animator; paper?: boolean; y?: number; rig?: Rig; /** Waiting-room disguise: which paper bag is over the head. */ bag?: number }

export class Crowd {
  parts: Record<string, Part> = {};
  bodies: Bodies;
  constructor(scene: THREE.Object3D, sacks = false) {
    const soft = (rough: number) => {
      const m = new THREE.MeshStandardMaterial({ roughness: rough, metalness: 0 });
      m.onBeforeCompile = (s) => { s.uniforms.uLens = lens.uLens; s.fragmentShader = LENS_PARS + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + LENS).replace('#include <opaque_fragment>', RIM + '#include <opaque_fragment>'); };
      return m;
    };
    const cloth = soft(0.8), skin = soft(0.55), gloss = soft(0.18);
    const add = (k: string, g: Geo, m: THREE.Material, per = 1, shadow = true) => (this.parts[k] = new Part(scene, g, m, per, shadow));
    add('cheek', sph(0.06, 0, 0, 0, 1.1, 0.75, 0.5), skin, 2, false);
    add('ball', sph(1, 0, 0, 0, 1, 1, 1, 18, 12), gloss, 4, false);
    add('brow', new THREE.CapsuleGeometry(0.014, 0.07, 2, 6).rotateZ(Math.PI / 2), cloth, 2, false);
    add('mouth', sph(0.05, 0, 0, 0, 1, 1, 0.35), gloss, 1, false);
    { const m = new THREE.MeshBasicMaterial(); m.onBeforeCompile = (s) => { s.uniforms.uLens = lens.uLens; s.fragmentShader = LENS_PARS + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + LENS); }; add('glint', sph(0.0165), m, 2, false); }
    add('phone', new THREE.BoxGeometry(0.09, 0.16, 0.018), gloss, 1, false);
    add('glasses', merge([new THREE.TorusGeometry(0.083, 0.013, 5, 16).translate(0.1, 0, 0), new THREE.TorusGeometry(0.083, 0.013, 5, 16).translate(-0.1, 0, 0), new THREE.CylinderGeometry(0.01, 0.01, 0.05).rotateZ(Math.PI / 2)]), gloss);
    add('bag', merge([sph(0.17, 0, 0.18, -0.25, 1.05, 1.25, 0.65), sph(0.1, 0, 0.1, -0.34, 1.1, 0.8, 0.6)]), cloth);
    add('conical', new THREE.ConeGeometry(0.4, 0.25, 30, 1).translate(0, 0.345, -0.01), cloth);
    add('cap', merge([dome(HEAD_R * 1.1, 1.3, 0, 0.035, -0.012, -0.12), sph(0.33, 0, 0.27, -0.02, 1.06, 0.34, 1.04, 28, 14)]), cloth);
    add('peak', merge([new THREE.CylinderGeometry(0.312, 0.315, 0.055, 28, 1, true).translate(0, 0.155, -0.012), sph(0.2, 0, 0.12, 0.235, 1.2, 0.14, 0.95)]), gloss);
    add('badge', sph(0.045, 0, 0, 0, 1, 1, 0.4), gloss, 2, false);
    // clothes on top
    add('scarf', merge([new THREE.TorusGeometry(0.125, 0.05, 8, 18).rotateX(Math.PI / 2).translate(0, 0.42, 0), sph(0.05, 0.07, 0.31, 0.19, 0.9, 2.1, 0.5)]), cloth, 1, false);
    add('skirt', lathe([[0.17, 0.08], [0.25, 0.02], [0.3, -0.08], [0.345, -0.19], [0.33, -0.2]]).scale(1, 1, 0.92), new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }));
    add('shine2', sph(1), gloss, 2);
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
    const tinted = soft(0.45); tinted.vertexColors = true; for (const k in HELD) add(k, HELD[k](), tinted);
    add('glow', sph(0.125), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false }), 2, false); add('shine', sph(0.062), new THREE.MeshBasicMaterial(), 2, false);
    const fur = soft(0.62); fur.vertexColors = true;
    for (const c of CAST) { add('head:' + c.id, painted(c.head), fur); if (c.tail.length) add('tail:' + c.id, painted(c.tail), fur); }
    if (sacks) SACKS.forEach((_, i) => { const m = new THREE.MeshStandardMaterial({ map: sackTex(i), roughness: 0.92, side: THREE.DoubleSide }); this.parts['sack' + i] = new Part(scene, sackGeo(), m); });
    this.bodies = new Bodies(scene);
  }

  private at(k: string, base: THREE.Matrix4, x: number, y: number, z: number, c: string, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)).premultiply(base);
    this.parts[k].add(_m, c);
  }
  private H = new THREE.Matrix4(); private T = new THREE.Matrix4(); private K = new THREE.Matrix4();

  draw(ac: Actor) {
    if (!ac.rig) { ac.rig = new Rig(); ac.rig.update(ac, 0); }
    const bx = ac.anim.box;
    if (bx > 0) { // drops over the head, squashes a little on landing, rocks along when it creeps
      const k = Math.min(1, bx * 1.25), hop = (1 - k) * (1 - k), land = Math.sin(Math.PI * Math.max(0, bx - 0.8) * 5) * 0.07, w = 2 * Math.PI * ac.anim.phase, go = Math.min(1, ac.anim.speed / 0.6) * (bx >= 1 ? 1 : 0);
      _m.compose(_p.set(ac.x, 1.7 * hop + 0.05 * go * (1 + Math.sin(2 * w)), ac.z), _q2.setFromEuler(_e.set(0, ac.yaw + 0.5 * hop, 0.05 * Math.sin(w) * go, 'YXZ')), _s.set(1 + land, 1 - land, 1 + land).multiplyScalar(Math.min(1, 0.15 + k * 1.1))); _e.order = 'XYZ'; this.parts[ac.crate ?? 'carton'].add(_m, '#ffffff');
      if (bx > 0.78) {
        for (const s of [1, -1]) if (go > 0.05) { const u = Math.sin(w + (s > 0 ? 0 : Math.PI)), f = 0.16 * u * go, c = Math.cos(ac.yaw), n = Math.sin(ac.yaw); this.parts.shine2.add(_m.compose(_p.set(ac.x + c * s * 0.14 + n * f, 0.05 + 0.03 * Math.max(0, Math.cos(w + (s > 0 ? 0 : Math.PI))) * go, ac.z - n * s * 0.14 + c * f), _q2.setFromEuler(_e.set(0, ac.yaw, 0)), _s.set(0.075, 0.05, 0.13)), SHOE[2]); }
        return;
      }
    }
    const rig = ac.rig, o = ac.anim.pose, L = ac.look, g = ac.guard, kind = buildOf(ac), b = BUILDS[kind], cy = b.hip + 0.05, hy = rest(b).head[1] - cy;
    const id = speciesOf(ac), S = SPECIES[id], face = FACE[id], skin = S.fur, shirt = g ? GUARD_SHIRT : OUTFIT[L.shirt % 5], pants = g ? GUARD_PANTS : shirt, pat = L.pattern ?? 0, second = g ? '#1d2c4a' : shirt;
    const skirt = !g && L.skirt, shorts = !g && !skirt && ((L.kind ?? 0) + L.shirt) % 3 === 0, long = !g && (L.shirt * 3 + pat + (L.kind ?? 0)) % 4 === 0, seg = 0.2 * b.arm;
    this.bodies.add(kind, rig.bones, [skin, shirt, second, pants, g ? '#1a1c26' : SHOE[2]], [pat, long ? seg * 1.78 : seg * 0.98, skirt ? b.hip - 0.03 : shorts ? 0.09 + (b.hip - 0.15) * 0.42 : 0.115, g ? 1 : 0], [b.hip, cy, b.ty, b.tx]);
    const H = this.H.copy(rig.head).scale(_s.setScalar(b.head)), T = this.T.copy(rig.chest).scale(_s.set(b.tx, b.ty, b.tz)), hands = this.K.copy(rig.chest).scale(_s.set(1, b.ty, 0.8 + 0.2 * b.arm)), rawT = rig.chest, sway = ac.anim;
    const low = rig.low.y; if (!(ac.y ?? 0)) { const lie = Math.max(0, Math.min(1, (b.hip - low) / 0.2)) * rig.limp; _m.compose(_p.set(rig.low.x, 0.012, rig.low.z), _q2.setFromEuler(_e.set(0, ac.yaw, 0, 'YXZ')), _s.set((0.95 + lie * 0.5) * (0.6 + 0.4 * b.tx), 1, (0.95 + lie * 0.5) * (0.6 + 0.4 * b.tx))); this.parts.blob.add(_m, '#4a2c1e'); } _e.order = 'XYZ';
    if (skirt) { _m.copy(rig.hips).multiply(this.K2.compose(_p.set(0, 0.0, 0), _q.setFromEuler(_e.set(-sway.lean * 1.2 - sway.flowZ * 0.5, 0, sway.flowX * 0.5)), _s.set(b.tx * 1.02, 1 + (b.hip - 0.42) * 0.8, b.tz * 1.06 + b.belly * 0.5))); this.parts.skirt.add(_m, pants); }
    if (!g && L.extra === 3 && !S.hat) this.at('scarf', T, 0, 0, 0, second);
    const be = ac.anim.belly; if (be > 0.03) this.at('belly', T, 0, 0.1, 0.13 + b.belly * 0.4, shirt, 0, 0, 0, 0.6 + 0.4 * be, 0.6 + 0.4 * be, Math.min(1.25, be));
    if (ac.paper) this.at('paper', T, 0.01, 0.24, -0.232, '#ffffff', 0.18 + 0.05 * Math.sin(ac.anim.t * 6), Math.PI, 0.07);
    const [gl, gr] = rig.give, both = Math.abs(o[P.toolX]) < 0.07, G = both ? { x: 0, y: (gl.y + gr.y) / 2, z: Math.max(gl.z, gr.z) } : o[P.toolX] > 0 ? gl : gr;
    const tk = o[P.tool], deep = b.tz > 1 ? (b.tz - 1) * 0.3 + b.belly * 0.2 : 0;
    if (tk > 0.03 && ac.anim.tool && rig.limp < 0.5) this.at(g && ac.anim.tool === 'can' ? 'cup' : ac.anim.tool, hands, o[P.toolX] + G.x, o[P.toolY] + G.y, o[P.toolZ] + deep * 0.5 + G.z, ({ chicken: '#c96f28', crab: '#ff5f3c', gun: '#ffc93c', sausage: '#cf4a3a' } as Record<string, string>)[ac.anim.tool] ?? '#ffffff', 0, 0, 0, tk, tk, tk);
    if (ac.lit) for (const h of rig.hand) for (const [k, c] of [['shine', '#d6fffb'], ['glow', '#12e6e0']] as const) this.parts[k].add(_m.makeTranslation(h.elements[12], h.elements[13], h.elements[14]), c);
    if (ac.anim.lamp > 0.05 && rig.limp < 0.5) this.at('lamp', hands, o[P.hRx] + gr.x, o[P.hRy] + 0.04 + gr.y, o[P.hRz] + 0.1 + gr.z, '#ffffff', 0, 0, 0, ac.anim.lamp, ac.anim.lamp, ac.anim.lamp);
    if (g) this.at('badge', T, 0.1, 0.25, 0.165, '#ffd447', -0.3); else if (L.extra === 2) this.at('bag', T, 0, 0, 0.03, shirt, -sway.lean * 0.8 - sway.flowZ * 0.25, 0, sway.flowX * 0.25);
    if (o[P.handR] > 0.05) this.at('sausage', rawT, o[P.hRx] + gr.x, o[P.hRy] * b.ty + 0.1 * o[P.handR] + gr.y, o[P.hRz] + 0.01 + gr.z, skin, -1.2, 0, 0, 0.75, 0.75, 0.8 * o[P.handR]);
    if (o[P.phone] > 0.05) this.at('phone', rawT, o[P.hRx] + 0.02 + gr.x, o[P.hRy] * b.ty + 0.05 + gr.y, o[P.hRz] + 0.06 + gr.z, '#22283a', -0.7, 0, 0, o[P.phone], o[P.phone], o[P.phone]);
    if (ac.bag !== undefined) { this.at('sack' + ac.bag, H, 0, 0, 0, '#ffffff', -sway.flowZ * 0.12, 0, sway.flowX * 0.1); return; }
    // the head itself, then a face that can blink, look round and pull faces
    this.parts['head:' + id].add(H, '#ffffff');
    if (this.parts['tail:' + id]) { const wag = Math.sin(sway.t * (g ? 9 : 4.2) + sway.seed * 7) * (0.1 + 0.16 * Math.min(1, sway.speed)); this.parts['tail:' + id].add(_m.copy(rig.hips).multiply(this.K2.compose(_p.set(0, 0.045, -0.17 * b.tz), _q.setFromEuler(_e.set(-sway.flowZ * 0.5, wag - sway.flowX * 0.6, 0)), _s.setScalar(1))), '#ffffff'); }
    const eye = Math.max(0.06, o[P.eye]), gx = o[P.gazeX] * S.r * 0.34, gy = o[P.gazeY] * S.r * 0.3, [ex, ey] = S.eye, R = S.r, dark = '#1d1a24';
    for (const s of [1, -1]) {
      const yaw = s * Math.min(0.5, ex * 2.2);
      if (S.white) {
        this.at('ball', H, s * ex, ey, face.e - R * 0.12, S.white, 0, yaw, 0, R, R * 1.12 * eye, R * 0.5);
        this.at('ball', H, s * ex * 0.97 + gx, ey + gy * eye, face.e + R * 0.24, dark, 0, yaw, 0, R * 0.56, R * 0.64 * Math.min(1.1, eye), R * 0.24);
      } else this.at('ball', H, s * ex + gx * 0.5, ey + gy * 0.5 * eye, face.e - R * 0.14, dark, 0, yaw, 0, R * 0.86, R * 1.14 * eye, R * 0.46);
      if (eye > 0.4) { const z = face.e + R * (S.white ? 0.43 : 0.28), k = S.white ? 1 : 0.5; this.at('glint', H, s * ex * (S.white ? 0.97 : 1) + gx * k + R * 0.2, ey + gy * k + R * 0.34 * eye, z, '#ffffff', 0, 0, 0, R * 17, R * 17, R * 9); if (!S.white) this.at('glint', H, s * ex + gx * k - R * 0.22, ey + gy * k - R * 0.42 * eye, z - R * 0.02, '#ffffff', 0, 0, 0, R * 9, R * 9, R * 6); }
      this.at('brow', H, s * ex, ey + R * (S.brow ?? 1.6) + o[P.browY] * 0.026, face.b + 0.004, g ? '#5a3420' : '#3a3040', 0, yaw, s * -o[P.browT] * 0.45, 0.85, 0.95, 0.9);
      const ch = o[P.cheek], [cx, cy2] = S.cheek; this.at('cheek', H, s * cx, cy2, face.c - 0.012 + ch * 0.02, ch > 0.4 && !g ? skin : S.blush, 0, s * Math.min(0.75, cx * 3.6), 0, 0.72 + ch * 1.0, 0.62 + ch * 1.6, 0.5 + ch * 2);
    }
    const mo = o[P.mouth], [my, mw] = S.mouth;
    if (mw) this.at('mouth', H, 0, my - mo * 0.008, face.m - 0.002, '#6b2433', 0.25, 0, 0, (0.95 - 0.2 * mo) * mw, 0.17 + mo * 0.95, 0.8);
    if (g) { this.at('cap', H, 0, 0.03, 0, '#2c4f8f'); this.at('peak', H, 0, 0.03, 0, '#141d33'); }
    else if (L.extra === 3 && S.hat) this.at('conical', H, 0, 0, 0, '#f3dca6', -sway.flowZ * 0.12, 0, sway.flowX * 0.12);
    if (!g && L.extra === 1) this.at('glasses', H, 0, ey, face.e + R * 0.55 + 0.012, '#2b2f3f', 0, 0, 0, ex / 0.1, Math.max(1, R / 0.055), 1);
  }
  private K2 = new THREE.Matrix4();
  flush() { this.bodies.flush(); for (const k in this.parts) this.parts[k].flush(); }
}
