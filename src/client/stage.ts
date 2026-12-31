// The two pictures outside a round. Title: the shopfront by day, its big roof letters under attack.
// Waiting room: a police line-up of paper bags, one per seat. Neither says anything about the looks
// people get in the round.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { Crowd, SACKS, type Actor } from './characters.ts';
import { GLYPHS } from './glyphs.ts';
import { Fx as Dust } from './fx.ts';
import { lens } from './light.ts';
import { Animator, gaitOf } from './pose.ts';
import { around, ground, Rig } from './rig.ts';
import { Batch, canvasTex, rnd } from './scene.ts';
import { sfx } from './audio.ts';
import { CAST_IDS } from '../shared/cast.ts';
import { MODE } from '../shared/motion.ts';

type G = THREE.BufferGeometry;
export const DISPLAY = '"Sigmar One", "Baloo 2", system-ui, sans-serif';
const ease = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const back = (t: number) => { t = Math.max(0, Math.min(1, t)) - 1; return 1 + 2.4 * t * t * t + 1.4 * t * t; };
const at = (g: G, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));

interface Letter { g: THREE.Group; x: number; y: number; at: number; hit: boolean; i: number }
interface Role { a: Actor; x: number; z: number; mode: number; belly: boolean; haul: boolean; down: boolean }
export interface Seat { pid: number; me: boolean }
const kindOf = (id: (typeof CAST_IDS)[number]) => CAST_IDS.indexOf(id);
const LINE = 40, STEP = 1.0; // the line-up stands well away from the shop

export class Stage {
  scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(30, 1, 0.1, 120);
  private street = new THREE.Group(); private wall = new THREE.Group(); private crowd: Crowd; private dust: Dust;
  private sun = new THREE.DirectionalLight('#fff1d2', 3); private hemi = new THREE.HemisphereLight('#dff3ff', '#b79a78', 1.5);
  private letters: Letter[] = []; private clouds: THREE.Mesh[] = []; private chalk: THREE.Mesh[] = []; private riser: THREE.Mesh; private peel = new THREE.Group();
  private cast: Record<string, Role> = {}; private suspects = new Map<number, Role & { seat: number; born: number; kind: number }>();
  private t = 0; private zoom = 0; private flash = 0; private kick = 0; private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** 0: title card, 1: menu, with the picture moved aside to make room. */ open = 0;

  constructor(env: THREE.Texture | null) {
    const s = this.scene; s.environment = env; s.environmentIntensity = 0.55; s.fog = new THREE.Fog('#bfe8fb', 30, 75);
    const sun = this.sun; sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3; Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -7, near: 1, far: 40 });
    s.add(sun, sun.target, this.hemi, this.street, this.wall);
    this.crowd = new Crowd(s, true); this.dust = new Dust(s); this.buildStreet(); this.riser = this.buildWall();
    this.wear();
    const role = (key: string, kind: (typeof CAST_IDS)[number], shirt: number, x: number, z: number, yaw: number, y = 0, guard = false, gait = 0) => { this.cast[key] = this.role(kindOf(kind), shirt, x, z, yaw, y, guard, gait); };
    role('guard', 'cat', 0, -4, 2.5, 1.57, 0, true); role('thief', 'frog', 1, -5.2, 2.5, 1.57, 0, false, 1); role('cat', 'cat', 1, 3.62, 0.1, -1.57, 3.06);
    role('dance1', 'rabbit', 0, -3.55, 4.0, 0.35); role('dance2', 'pineapple', 3, -4.55, 3.5, 0.45); role('duck', 'duck', 2, 6, 4.1, -1.57); role('box', 'panda', 1, 4.6, 1.35, -1.57);
    role('eat', 'pig', 2, 3.5, 3.35, -0.45); role('wave', 'elephant', 0, 4.65, 2.7, -0.35);
  }
  /** Materials made here must not sample the shop's painted light. */
  private wear() { this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; for (const q of [m].flat()) if (q && !q.defines?.STAGE) { q.defines = { ...q.defines, STAGE: '' }; q.needsUpdate = true; } }); }
  private role(kind: number, shirt: number, x: number, z: number, yaw: number, y = 0, guard = false, gait = 0): Role {
    const a: Actor = { x, z, yaw, y, guard, look: { kind, shirt, extra: 0, pattern: 0, skirt: false, gait } as unknown as Actor['look'], anim: new Animator(x * 0.37 + kind * 0.618 + 3), rig: new Rig() }; a.anim.yawPrev = yaw;
    return { a, x, z, mode: 0, belly: false, haul: false, down: false };
  }

  // ---------- the street ----------
  private letter(ch: string, size: number): THREE.Group {
    const g = new THREE.Group(), shapes = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${GLYPHS[ch][1]}"/></svg>`).paths.flatMap((p) => p.toShapes());
    const make = (depth: number, bevel: number, thick: number) => new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: thick, bevelSegments: 3, curveSegments: 5 }).translate(-GLYPHS[ch][0] / 2, 0, 0).scale(size, size, size);
    const face = new THREE.MeshStandardMaterial({ color: '#ffdc1a', roughness: 0.4, emissive: '#ffc400', emissiveIntensity: 0.22 }), side = new THREE.MeshStandardMaterial({ color: '#e3262e', roughness: 0.4 }), ink = new THREE.MeshStandardMaterial({ color: '#1b2a4a', roughness: 0.6 });
    const fg = make(0.1, 0.012, 0.02), a = new THREE.Mesh(fg, [face, side]); a.position.z = 0.17 * size;
    const mid = new THREE.Mesh(make(0.14, 0.03, 0.02), side), b = new THREE.Mesh(make(0.06, 0.062, 0.02), ink); mid.position.z = 0.02 * size; b.position.z = -0.05 * size;
    g.add(a, mid, b); for (const m of [a, mid, b]) m.castShadow = m.receiveShadow = true;
    return g;
  }
  private buildStreet() {
    const root = this.street, bt = new Batch(), r = rnd(5);
    const B = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, rad = 0.05, ry = 0, rz = 0, look: 'matte' | 'gloss' | 'glow' = 'matte') => bt.add(at(new RoundedBoxGeometry(w, h, d, 2, Math.min(rad, w / 2.02, h / 2.02, d / 2.02)), x, y + h / 2, z, 0, ry, rz), c, look);
    const S = (x: number, y: number, z: number, q: number, c: string, sx = 1, sy = 1, sz = 1, look: 'matte' | 'gloss' = 'matte') => bt.add(at(new THREE.SphereGeometry(q, 18, 12).scale(sx, sy, sz), x, y, z), c, look);
    const C = (x: number, y: number, z: number, top: number, bot: number, h: number, c: string, n = 18, rx = 0, rz = 0, look: 'matte' | 'gloss' = 'matte') => bt.add(at(new THREE.CylinderGeometry(top, bot, h, n), x, y + h / 2, z, rx, 0, rz), c, look);
    const flat = (t: THREE.Texture, w: number, h: number, x: number, y: number, z: number, rz = 0, clear = true) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, transparent: clear, roughness: 0.7 })); m.position.set(x, y, z); m.rotation.z = rz; m.receiveShadow = true; root.add(m); return m; };
    // ground: pavement, kerb, road with a crossing
    const pave = canvasTex(256, 256, (g) => { g.fillStyle = '#e9d9c0'; g.fillRect(0, 0, 256, 256); g.strokeStyle = 'rgba(120,80,50,.28)'; g.lineWidth = 5; for (const k of [0, 128]) { g.strokeRect(k - 0, 0, 128, 128); g.strokeRect(k - 64, 128, 128, 128); g.strokeRect(k + 64, 128, 128, 128); } }); pave.wrapS = pave.wrapT = THREE.RepeatWrapping; pave.repeat.set(22, 4);
    const floor = (t: THREE.Texture | null, c: string, w: number, d: number, y: number, z: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, color: c, roughness: 0.9 })); m.position.set(0, y, z); m.receiveShadow = true; root.add(m); };
    floor(pave, '#ffffff', 44, 8, 0, 1.4); floor(null, '#5b6478', 60, 14, -0.12, 12.3); floor(null, '#8fcf6a', 90, 40, -0.02, -23);
    B(0, -0.14, 5.45, 44, 0.16, 0.22, '#f6f0e4', 0.03); for (let i = -9; i < 10; i++) B(i * 1.15 + 0.3, -0.125, 7.2, 0.62, 0.02, 2.6, '#f4f4f4', 0.01);
    // the shop
    B(0, 0, -2, 9.6, 3.0, 4, '#1fa35b', 0.08); B(0, 2.94, -1.95, 9.9, 0.16, 4.3, '#fdfdfd', 0.05); B(0, 0, 0.02, 9.7, 0.34, 0.14, '#14683c', 0.03);
    for (const s of [-1, 1]) { B(s * 4.75, 0, 0.05, 0.34, 2.98, 0.3, '#fdfdfd', 0.05); B(s * 2.9, 0.42, 0.03, 3.0, 1.4, 0.14, '#fdfdfd', 0.06); }
    const glass = (seed: number) => canvasTex(512, 256, (g) => { const q = rnd(seed), l = g.createLinearGradient(0, 0, 0, 256); l.addColorStop(0, '#fff2bd'); l.addColorStop(1, '#ffd98a'); g.fillStyle = l; g.fillRect(0, 0, 512, 256); const pal = ['#e3262e', '#5cc8f2', '#1fa35b', '#ff8a2a', '#ffffff', '#8a3fc9']; for (const y of [104, 190, 256]) { g.fillStyle = '#b98a55'; g.fillRect(0, y - 8, 512, 8); for (let x = 6; x < 500;) { const w = 14 + q() * 20, h = 26 + q() * 38; g.fillStyle = pal[Math.floor(q() * 6)]; g.beginPath(); g.roundRect(x, y - 8 - h, w, h, 5); g.fill(); x += w + 3 + q() * 7; } } g.fillStyle = 'rgba(255,255,255,.28)'; g.beginPath(); g.moveTo(60, 0); g.lineTo(150, 0); g.lineTo(40, 256); g.lineTo(-50, 256); g.fill(); g.beginPath(); g.moveTo(330, 0); g.lineTo(366, 0); g.lineTo(256, 256); g.lineTo(220, 256); g.fill(); });
    for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.78, 1.2), new THREE.MeshStandardMaterial({ map: glass(s + 4), roughness: 0.15, emissive: '#ffe2a0', emissiveIntensity: 0.12 })); m.position.set(s * 2.9, 1.12, 0.105); root.add(m); }
    B(0, 0.02, 0.02, 2.2, 1.98, 0.16, '#fdfdfd', 0.05); for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 1.8), new THREE.MeshStandardMaterial({ color: '#ffe9ad', roughness: 0.12, emissive: '#ffd98a', emissiveIntensity: 0.25 })); m.position.set(s * 0.5, 0.95, 0.11); root.add(m); B(s * 0.12, 0.75, 0.12, 0.05, 0.42, 0.05, '#1b2a4a', 0.02); }
    const poster = (a: string, b: string, bg: string, fg: string) => canvasTex(256, 320, (g) => { g.fillStyle = bg; g.fillRect(0, 0, 256, 320); g.fillStyle = fg; g.textAlign = 'center'; g.font = `92px ${DISPLAY}`; g.fillText(a, 128, 146, 230); g.font = `44px ${DISPLAY}`; g.fillText(b, 128, 236, 226); });
    flat(poster('-50%', 'HÔM QUA', '#e3262e', '#fff'), 0.62, 0.78, -3.75, 1.05, 0.13, 0.06, false); flat(poster('CẤM', 'NHẢY MÚA', '#ffd21f', '#1b2a4a'), 0.6, 0.74, 3.75, 1.1, 0.13, -0.05, false);
    // awning, each stripe with its own rounded flap
    for (let i = 0; i < 20; i++) { const x = -4.75 + 0.25 + i * 0.5, c = i % 2 ? '#ffffff' : '#e3262e'; bt.add(at(new THREE.BoxGeometry(0.5, 0.05, 1.05), x, 2.2, 0.55, 0.42), c); bt.add(at(new THREE.CylinderGeometry(0.25, 0.25, 0.045, 18, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2), x, 1.995, 1.03), c); }
    flat(canvasTex(1024, 128, (g) => { g.fillStyle = '#1b2a4a'; g.beginPath(); g.roundRect(0, 0, 1024, 128, 40); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `74px ${DISPLAY}`; g.fillText('Siêu thị Hên Xui', 512, 70); }), 3.9, 0.49, 0, 2.68, 0.06);
    // the letters on the roof
    const row = (word: string, size: number, y: number, x0: number, gap: number) => { let x = x0; for (const ch of word) { if (ch === ' ') { x += size * 0.28; continue; } const w = GLYPHS[ch][0] * size, g = this.letter(ch, size); g.position.set(x + w / 2, y, -0.25); root.add(g); this.letters.push({ g, x: x + w / 2, y, at: 0, hit: false, i: this.letters.length }); x += w * gap; } return x; };
    row('KẺ PHÁ', 1.34, 4.7, -3.0, 0.98); row('HOẠI', 1.9, 3.42, -2.98, 0.985);
    for (const x of [-2.7, -1, 0.8, 2.6]) { C(x, 3.05, -0.75, 0.05, 0.05, 2.7, '#1b2a4a', 8); C(x, 3.0, -1.2, 0.04, 0.04, 2.5, '#1b2a4a', 8, -0.4); } B(0, 4.6, -0.62, 6.4, 0.09, 0.09, '#1b2a4a', 0.03);
    // the block behind, trees, lamp, things on the pavement
    for (const [x, w, h, c, d] of [[-9.2, 5.4, 4.4, '#ff9e6d', -4], [-14.6, 5, 6, '#f7c948', -5], [9.4, 5.6, 3.9, '#6f8df0', -4], [14.8, 5, 5.6, '#ff8fab', -5], [-5.4, 5, 7.4, '#8fd0ea', -11], [5.6, 6, 8.2, '#a6dcf1', -12], [0.4, 5, 6.2, '#b9e5f5', -14], [-12, 6, 8, '#a6dcf1', -13], [12.5, 6, 7, '#8fd0ea', -13]] as [number, number, number, string, number][]) { B(x, 0, d, w, h, 4, c, 0.12); if (d > -9) { B(x, h, d, w + 0.24, 0.2, 4.24, '#fff', 0.05); for (let i = 0; i < 3; i++) for (let j = 0; j < Math.floor(h / 1.5); j++) B(x + (i - 1) * w * 0.29, 0.75 + j * 1.45, d + 2, 0.8, 0.85, 0.08, j === 0 && i === 1 ? '#1b2a4a' : '#fff6d8', 0.04); } }
    for (const [x, z, k] of [[-6.6, 1.3, 1], [6.9, 0.9, 1.15], [-11, 1.6, 1.1], [11.6, 1.6, 0.95]]) { C(x, 0, z, 0.1 * k, 0.15 * k, 1.5 * k, '#8a5a36', 10); S(x, 2.1 * k, z, 0.85 * k, '#44b35c'); S(x + 0.5 * k, 1.75 * k, z + 0.25, 0.55 * k, '#57c46b'); S(x - 0.5 * k, 1.8 * k, z + 0.1, 0.6 * k, '#3aa652'); B(x, 0, z, 0.8, 0.22, 0.8, '#d9643a', 0.05); }
    const crate = (x: number, y: number, z: number, ry: number, c: string, fruit: string, q: number, sy = 1) => { const cs = Math.cos(ry), sn = Math.sin(ry), P = (dx: number, dz: number) => [x + dx * cs + dz * sn, z - dx * sn + dz * cs] as const; for (const [dx, dz, w, d] of [[0, 0.26, 0.8, 0.05], [0, -0.26, 0.8, 0.05], [0.39, 0, 0.05, 0.56], [-0.39, 0, 0.05, 0.56]]) for (const h of [0.02, 0.2]) { const [a, b] = P(dx, dz); B(a, y + h, b, w, 0.14, d, c, 0.02, ry); } B(x, y + 0.02, z, 0.76, 0.2, 0.5, '#8a5a36', 0.02, ry); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const [a, b] = P(-0.27 + i * 0.18 + r() * 0.02, -0.16 + j * 0.16); S(a, y + 0.3 + r() * 0.05, b, q, fruit, 1, sy, 1, 'gloss'); } };
    crate(-5.6, 0, 2.55, 0.25, '#d99a55', '#ff8a1e', 0.105); crate(-5.75, 0.36, 2.5, 0.12, '#c98744', '#e3262e', 0.1); crate(5.7, 0, 3.35, -0.35, '#d99a55', '#5fbf3a', 0.12, 0.9);
    B(-2.15, 0, 0.75, 0.55, 0.5, 0.5, '#d6a263', 0.03, 0.2); B(-2.2, 0.5, 0.75, 0.42, 0.36, 0.4, '#c98f50', 0.03, -0.15); B(1.75, 0, 0.72, 0.5, 0.42, 0.46, '#d6a263', 0.03, -0.25);
    { // a trolley that has given up
      const tx = 5.25, tz = 4.35, W = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, q = 0.017, c = '#aebccb') => { const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), d = b.clone().sub(a), g = new THREE.CylinderGeometry(q, q, d.length(), 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); bt.add(g.translate((x0 + x1) / 2 + tx, (y0 + y1) / 2, (z0 + z1) / 2 + tz), c, 'gloss'); };
      for (let i = 0; i <= 6; i++) { const x = -0.45 + i * 0.15; W(x, 0.42, 0.26, x, 0.86, 0.3); W(x, 0.42, -0.26, x, 0.86, -0.3); W(x, 0.42, -0.26, x, 0.42, 0.26); } for (let j = 0; j <= 3; j++) { const y = 0.42 + j * 0.147, k = 0.26 + j * 0.013; W(-0.45, y, k, 0.45, y, k); W(-0.45, y, -k, 0.45, y, -k); W(-0.45, y, -k, -0.45, y, k); W(0.45, y, -k, 0.45, y, k); }
      W(0.45, 0.86, -0.3, 0.62, 1.0, -0.3, 0.024, '#e3262e'); W(0.45, 0.86, 0.3, 0.62, 1.0, 0.3, 0.024, '#e3262e'); W(0.62, 1.0, -0.32, 0.62, 1.0, 0.32, 0.03, '#e3262e'); for (const x of [-0.35, 0.35]) for (const z of [-0.22, 0.22]) { W(x, 0.12, z, x * 1.1, 0.42, z, 0.02); C(tx + x, 0.0, tz + z, 0.07, 0.07, 0.05, '#1b2a4a', 14, Math.PI / 2); }
      S(tx - 0.1, 0.62, tz, 0.24, '#2e9b4b', 1.25, 0.95, 1, 'gloss'); B(tx + 0.24, 0.45, tz + 0.05, 0.2, 0.42, 0.2, '#f7f7ff', 0.02, 0.3); B(tx + 0.24, 0.55, tz + 0.05, 0.205, 0.14, 0.205, '#5cc8f2', 0.02, 0.3);
    }
    C(-7.9, 0, 4.4, 0.06, 0.09, 4.2, '#1b2a4a', 10); S(-7.9, 4.3, 4.4, 0.24, '#fff3c0');
    bt.build(root);
    { const g = mergeGeometries([0, 1, 2, 3].map((i) => at(new THREE.SphereGeometry(0.075, 10, 8).scale(0.5, 0.22, 1.7), Math.sin(i * 1.571) * 0.11, 0.03, Math.cos(i * 1.571) * 0.11, 0, i * 1.571)).concat([at(new THREE.SphereGeometry(0.05, 10, 8), 0, 0.055, 0)]))!, m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#ffe14a', roughness: 0.5 })); m.castShadow = true; m.scale.setScalar(1.35); this.peel.add(m); this.peel.position.set(0.9, 0, 4.1); root.add(this.peel); }
    // sky
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(150, 60), new THREE.MeshBasicMaterial({ map: canvasTex(16, 256, (g) => { const l = g.createLinearGradient(0, 0, 0, 256); l.addColorStop(0, '#2fa9ea'); l.addColorStop(0.62, '#86d6f8'); l.addColorStop(0.86, '#d8f4ff'); g.fillStyle = l; g.fillRect(0, 0, 16, 256); }), fog: false, toneMapped: false })); sky.position.set(0, 14, -38); root.add(sky);
    const puff = new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false, toneMapped: false });
    for (const [x, y, k] of [[-13, 9, 1.2], [-3, 12.4, 0.9], [9, 10.6, 1.35], [18, 7.6, 1]]) { const m = new THREE.Mesh(mergeGeometries([[0, 0, 1], [1.1, -0.15, 0.75], [-1.1, -0.2, 0.7], [0.4, 0.5, 0.75], [2, -0.35, 0.45], [-1.9, -0.35, 0.45]].map(([a, b, c]) => at(new THREE.SphereGeometry(c, 16, 10).scale(1, 0.8, 0.5), a, b, 0)))!, puff); m.position.set(x, y, -24); m.scale.setScalar(k); this.clouds.push(m); root.add(m); }
  }

  // ---------- the line-up ----------
  private buildWall() {
    const root = this.wall, bt = new Batch(); root.position.x = LINE;
    const B = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, rad = 0.05, look: 'matte' | 'gloss' | 'glow' = 'matte') => bt.add(at(new RoundedBoxGeometry(w, h, d, 2, Math.min(rad, w / 2.02, h / 2.02, d / 2.02)), x, y + h / 2, z), c, look);
    const tex = canvasTex(2048, 1024, (g) => { // 12 m by 6 m
      g.fillStyle = '#cfeaf8'; g.fillRect(0, 0, 2048, 1024); const m = 2048 / 12, y = (h: number) => 1024 - h * m;
      g.fillStyle = '#b5ddf2'; for (let h = 0.4; h < 6; h += 0.8) g.fillRect(0, y(h + 0.4), 2048, 0.4 * m);
      for (let h = 1; h <= 20; h++) { const big = h % 2 === 0; g.fillStyle = big ? '#1b2a4a' : '#8fb0c6'; g.fillRect(0, y(h * 0.2) - (big ? 3 : 1.5), 2048, big ? 6 : 3); if (big && h < 13) { g.font = `44px ${DISPLAY}`; g.textBaseline = 'bottom'; for (const x of [420, 1628]) { g.textAlign = x < 1000 ? 'right' : 'left'; g.fillText(String(h * 20), x, y(h * 0.2) + 2); } } }
      g.fillStyle = 'rgba(27,42,74,.10)'; for (const [x, h, k] of [[520, 2.7, 30], [1500, 2.9, 24], [980, 3.1, 16]]) { g.beginPath(); g.ellipse(x, y(h), k * 1.4, k, 0.4, 0, 7); g.fill(); }
    });
    const w = new THREE.Mesh(new THREE.PlaneGeometry(12, 6), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 })); w.position.set(0, 3, -0.75); w.receiveShadow = true; root.add(w);
    for (const s of [-1, 1]) { B(s * 11, 0, -0.9, 10, 7, 0.5, '#1f4f8f', 0.02); B(s * 6.02, 0, -0.66, 0.16, 6, 0.16, '#1b2a4a', 0.03); }
    const tiles = canvasTex(256, 256, (g) => { for (let i = 0; i < 4; i++) { g.fillStyle = (i % 2) ^ (i >> 1) ? '#31466f' : '#3b5383'; g.fillRect((i % 2) * 128, (i >> 1) * 128, 128, 128); } }); tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping; tiles.repeat.set(20, 10);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(40, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.55 })); f.position.set(0, -0.2, 8); f.receiveShadow = true; root.add(f);
    B(0, -0.2, 0.05, 11.8, 0.2, 1.7, '#ffd21f', 0.05);
    for (const x of [-3.3, 0, 3.3]) { B(x, 4.55, 1.3, 1.7, 0.16, 0.4, '#1b2a4a', 0.05); B(x, 4.5, 1.3, 1.5, 0.06, 0.28, '#fffbe6', 0.02, 'glow'); }
    bt.build(root);
    const riser = new THREE.Mesh(new RoundedBoxGeometry(5, 1.9, 0.8, 2, 0.05), new THREE.MeshStandardMaterial({ color: '#e3262e', roughness: 0.7 })); riser.position.set(0, 0.95, -0.35); riser.castShadow = riser.receiveShadow = true; root.add(riser);
    const chalk = canvasTex(256, 384, (g) => { g.strokeStyle = '#1b2a4a'; g.lineWidth = 9; g.lineCap = 'round'; g.setLineDash([22, 17]); g.beginPath(); g.roundRect(52, 26, 152, 146, 24); g.stroke(); g.beginPath(); g.moveTo(92, 180); g.bezierCurveTo(30, 200, 28, 270, 40, 300); g.moveTo(164, 180); g.bezierCurveTo(226, 200, 228, 270, 216, 300); g.moveTo(80, 230); g.lineTo(84, 368); g.lineTo(172, 368); g.lineTo(176, 230); g.stroke(); g.fillStyle = '#1b2a4a'; g.font = `96px ${DISPLAY}`; g.textAlign = 'center'; g.fillText('?', 128, 134); });
    for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.5), new THREE.MeshBasicMaterial({ map: chalk, transparent: true, opacity: 0.42, depthWrite: false })); this.chalk.push(m); root.add(m); }
    return riser;
  }

  // ---------- acting ----------
  private step(q: Role, dt: number, x: number, z: number, yaw: number, mode: number, turn = 9) {
    const a = q.a; let d = yaw - a.yaw; d -= Math.PI * 2 * Math.round(d / (Math.PI * 2)); const dx = x - a.x, dz = z - a.z, far = Math.hypot(dx, dz) > 1.5;
    a.yaw += d * (1 - Math.exp(-dt * turn)); a.x = x; a.z = z; a.anim.gait = gaitOf(a);
    a.anim.update(dt, mode, far ? 0 : dx, far ? 0 : dz, a.yaw, { belly: q.belly, haul: q.haul }); a.rig!.update(a, dt, far ? 0 : dx, far ? 0 : dz, true);
    const e = a.rig!.event; if (e.thud) { this.dust.thud(e.x, e.z, e.thud); this.dust.smack(e.x, 0.4, e.z, e.thud); } this.crowd.draw(a);
  }
  private show(dt: number) { // the title scene: loops that never meet
    const t = this.t, c = this.cast, P = MODE;
    // the guard walks his round with a chicken thief on his heels, and looks back a moment too late
    const T = 26, u = t % T, leg = (k: number) => Math.max(0, Math.min(1, k)), half = u < T / 2 ? 0 : 1, v = u - half * T / 2, dir = half ? -1 : 1, go = 3.1 * (leg(v / 4.2) + leg((v - 7.2) / 4.2)), gx = dir * (-3.1 + go), look = v > 4.35 && v < 6.9;
    this.step(c.guard, dt, gx, 2.45, look ? -dir * 1.57 : v > 11.6 ? -dir * 1.2 : dir * 1.57, v > 5.6 && v < 6.9 ? P.SHRUG : v > 11.9 && v < 12.9 ? P.WHISTLE : 0, 11);
    const w = v - 0.45, tx = dir * (-4.5 + 3.1 * (leg(w / 4.2) + leg((w - 7.2) / 4.2))) , cross = v < 0.45 ? 0 : 0; c.thief.belly = true;
    this.step(c.thief, dt, tx + cross, half ? 2.95 - 0.0 : 2.95, look ? 0.1 : dir * 1.57, look ? P.DAZE : v > 12.2 ? P.LOOK : 0, look ? 16 : 9);
    // up on the roof somebody works a letter loose
    const y = t % 4.6; this.step(c.cat, dt, 3.5, 0.02, -1.45, y < 3.3 ? P.PULL : y < 4.2 ? P.SCRATCH : 0); if (y < 3.3 && t > 3) this.kick = Math.max(this.kick, 0.4 + 0.3 * Math.sin(t * 9));
    const beat = P.STEP1 + (Math.floor(t / 1.35) % 4); this.step(c.dance1, dt, -3.55, 4.0, 0.35, beat); this.step(c.dance2, dt, -4.6, 3.55, 0.45, beat);
    // running for the bus, straight onto the peel
    const s = (t + 5) % 11, x = 7.5 - 3.6 * Math.min(s, 1.8), fall = s > 1.8 && s < 3.7, away = s > 4.6 ? (s - 4.6) * 2.4 : 0;
    this.step(c.duck, dt, s < 1.8 ? x : 1.02 - Math.min(0.55, (s - 1.8) * 1.4) - away, 4.35, -1.57, fall ? P.FALL : 0);
    this.peel.position.x = s < 1.75 || s > 9 ? 0.95 : 0.95 + Math.min(1, (s - 1.75) * 3) * 0.9; this.peel.position.y = s > 1.75 && s < 2.1 ? Math.sin(((s - 1.75) / 0.35) * Math.PI) * 0.8 : 0; this.peel.rotation.y = s * 0.5;
    if (s >= 1.8 && s < 1.8 + dt) { if (this.open < 1) sfx.slip(0, 0); c.duck.down = true; }
    // the carton that is definitely only a carton
    const b = (t * 0.32) % 6.8, stop = Math.floor(t / 2.6) % 3 === 2; void stop; this.step(c.box, dt, 4.4 - (b < 3.4 ? b : 6.8 - b) * 1.05, 1.32, b < 3.4 ? -1.57 : 1.57, P.BOX);
    this.step(c.eat, dt, 3.35, 3.55, -0.5, t % 7 < 5.2 ? P.EAT : P.THUMB); this.step(c.wave, dt, 4.5, 2.75, -0.35, t % 5 < 2 ? P.WAVE : 0);
    for (const q of Object.values(c)) if (!q.a.rig!.limp && !q.a.y) around.push({ x: q.a.x, z: q.a.z, r: 0.25, id: q.a });
  }
  private spot(i: number, two: boolean) { return two ? (i < 4 ? { x: (i - 1.5) * 1.2, y: 0, z: 0.35 } : { x: (i - 5) * 1.2, y: 1.9, z: -0.35 }) : { x: (i - 3) * STEP, y: 0, z: 0 }; }
  private two = false;
  /** Where a seat's name plate goes on the page. */
  plate(i: number) { const p = this.spot(i, this.two), v = new THREE.Vector3(LINE + p.x, p.y - 0.06, p.z + 0.35).project(this.camera), w = new THREE.Vector3(LINE + p.x + (this.two ? 1.2 : STEP), p.y - 0.06, p.z + 0.35).project(this.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, w: (w.x - v.x) / 2 * innerWidth }; }
  private lineup(dt: number, seats: Seat[]) {
    const now = this.t, seen = new Set<number>(), P = MODE, acts = [P.FREE, P.WAVE, P.SCRATCH, P.FREE, P.SHRUG, P.DAZE, P.THUMB, P.FREE, P.STEP1, P.STEP3, P.BOW, P.PHONE];
    seats.slice(0, 7).forEach((s, i) => {
      seen.add(s.pid); let q = this.suspects.get(s.pid);
      if (!q) { const n = (s.pid * 7919 + Math.floor(Math.random() * 1e6)) >>> 0, p = this.spot(i, this.two); q = Object.assign(this.role(n % CAST_IDS.length, (n >> 4) % 5, LINE + p.x, p.z, 0, 0, false, n % 5), { seat: i, born: now, kind: n }); q.a.look.extra = 0; this.suspects.set(s.pid, q); if (now > 0.6) { this.flash = 1; } }
      const p = this.spot(i, this.two), k = 1 - Math.exp(-dt * 6), age = now - q.born, x = q.a.x + (LINE + p.x - q.a.x) * (q.seat === i ? 1 : k), z = q.a.z + (p.z - q.a.z) * (q.seat === i ? 1 : k); if (q.seat !== i && Math.abs(LINE + p.x - x) < 0.01) q.seat = i;
      const drop = Math.max(0, 1 - age / 0.42); q.a.y = p.y + drop * drop * 3.2; q.a.bag = i; if (age - dt < 0.42 && age >= 0.42) { this.dust.smack(q.a.x, p.y + 0.1, q.a.z + 0.2, 0.8); sfx.thud(0, 0); q.a.anim.sqV = -3.2; }
      // everybody shows a profile when told to, otherwise fidgets
      const m = now % 13, side = m > 9 && m < 10.4 ? 1.35 : m >= 10.4 && m < 11.8 ? -1.35 : 0, turn = Math.floor((now + q.kind % 5) / 2.6), act = side || age < 0.7 ? P.FREE : acts[(turn * 7 + q.kind) % acts.length];
      this.step(q, dt, x, z, side + (q.seat !== i ? Math.sign(LINE + p.x - x) : 0) - p.x * 0.05, act, 8);
    });
    for (const id of this.suspects.keys()) if (!seen.has(id)) this.suspects.delete(id);
    this.chalk.forEach((m, i) => { const p = this.spot(i, this.two); m.visible = i >= seats.length; m.position.set(p.x, p.y + 0.76, this.two && i < 4 ? 0.12 : -0.7); }); this.riser.visible = this.two;
  }
  /** Draws whichever picture is on. seats: who is in the waiting room, or null for the title. */
  frame(dt: number, seats: Seat[] | null) {
    const lobby = !!seats; if (lobby === this.street.visible) { this.street.visible = !lobby; this.wall.visible = lobby; if (!lobby) this.suspects.clear(); if (lobby) this.t = 0; else this.t = Math.max(this.t, 4); }
    this.wall.visible = lobby; this.street.visible = !lobby; dt = Math.min(dt, 0.1); this.t += dt; around.length = 0; ground.open = true; const keep = lens.uLens.value; lens.uLens.value = 0;
    const cam = this.camera, aspect = innerWidth / innerHeight, t = this.t, dx = LINE;
    this.two = aspect < 1.2; this.kick *= Math.exp(-dt * 5); this.flash *= Math.exp(-dt * 6);
    if (seats) {
      for (const q of this.suspects.values()) around.push({ x: q.a.x, z: q.a.z, r: 0.25, id: q.a });
      this.lineup(dt, seats); const wide = this.two ? 5.3 : 7.5, high = this.two ? 6.9 : 4.2, tan = Math.tan(THREE.MathUtils.degToRad(13)), d = Math.max(wide / 2 / (tan * aspect), high / 2 / tan), my = this.two ? 1.62 : 0.8, sway = this.calm ? 0 : Math.sin(t * 0.35) * 0.18;
      cam.fov = 26; cam.position.set(dx + sway, my + 0.75, d + 0.3); cam.lookAt(dx, my, 0); cam.clearViewOffset();
      this.sun.position.set(dx - 2.4, 8, 9); this.sun.target.position.set(dx, 0.5, 0); this.sun.intensity = 2.3 + this.flash * 9; this.hemi.intensity = 1.2; this.sun.color.set('#ffffff'); this.scene.background = null;
    } else {
      this.show(dt); this.zoom += (this.open - this.zoom) * (1 - Math.exp(-dt * 4.2)); const z = ease(this.zoom), tall = aspect < 1.05, sway = this.calm ? 0 : 1;
      for (const l of this.letters) { // each lands with a bounce, then the last one never quite sits still
        const k = this.calm ? 1 : (t - 0.35 - l.i * 0.13) / 0.5, y = l.y + (k < 1 ? (1 - back(k)) * 5.5 : 0); l.g.visible = k > 0; l.g.position.y = y; const land = Math.max(0, k - 0.7), sq = k > 0.7 && !this.calm ? 0.2 * Math.exp(-land * 5) * Math.cos(land * 14) : 0; l.g.scale.set(1 + sq * 0.5, 1 - sq, 1); if (!l.hit && k > 0.75) { l.hit = true; if (t < 5) sfx.thud(0, 0); }
        if (l.i === this.letters.length - 1) { const w = 0.1 + 0.05 * Math.sin(t * 1.7) + this.kick * 0.07 * Math.sin(t * 13); l.g.rotation.z = k > 1.4 || this.calm ? -w * Math.min(1, Math.max(0, k - 1.4)) : 0; } else l.g.rotation.z = 0;
      }
      for (const m of this.clouds) { m.position.x += dt * 0.16; if (m.position.x > 26) m.position.x = -26; }
      const wide = tall ? 8.2 : 11.4 - z * 2.1, high = 7.0 - z * 0.7, tan = Math.tan(THREE.MathUtils.degToRad(15)), room = tall ? 1 : 1 - 0.36 * z, d = Math.max(wide / 2 / (tan * aspect * room), high / 2 / (tan * (tall ? 1 - 0.46 * z : 1)));
      cam.fov = 30; cam.position.set((1 - z) * 0.4 + Math.sin(t * 0.21) * 0.35 * sway + z * 0.9, 1.75 + Math.sin(t * 0.17) * 0.08 * sway, d + 2.6); cam.lookAt(0, 2.72 + z * 0.32, 0.6);
      const W = innerWidth, H = innerHeight; cam.setViewOffset(W, H, tall ? 0 : -W * (aspect < 1.5 ? 0.21 : 0.18) * z, tall ? H * 0.23 * z : 0, W, H);
      this.sun.position.set(-6, 11, 11); this.sun.target.position.set(0, 1.5, 1); this.sun.intensity = 3.1; this.sun.color.set('#fff1d2'); this.hemi.intensity = 1.45;
    }
    cam.aspect = aspect; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); this.sun.target.updateMatrixWorld(); this.crowd.flush(); this.dust.update(dt, cam.position); this.live = keep;
  }
  private live = 1;
  render(r: THREE.WebGLRenderer) { r.render(this.scene, this.camera); lens.uLens.value = this.live; ground.open = false; }
  /** What a seat's colour is, for its name plate. */
  static ink = (i: number) => SACKS[i % SACKS.length];
}
