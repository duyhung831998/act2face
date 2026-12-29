// Everything in the shop that moves or changes: traces of mischief, doors, screens, lights.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BOXES, collide, DOORS, EXIT, HALF_D, HALF_W, MANNEQUIN_HOME, PIT, ST, STATIONS, ZONES } from '../shared/map.ts';
import { MODE } from '../shared/motion.ts';
import { Outlines, type Rims } from './outline.ts';
import { EV, type MannequinState } from '../shared/protocol.ts';
import { crabGeo, type Actor } from './characters.ts';
import { canvasTex, FONT, LIGHT, PAL, porthole, rnd, type Built } from './scene.ts';

const { sin, cos, PI, min, max, hypot } = Math;
const ease = (x: number) => { x = min(1, max(0, x)); return x * x * (3 - 2 * x); };
const pop = (x: number) => { x = min(1, max(0, x)); return 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2; };
export interface Ctx { dt: number; now: number; done: number; playing: boolean; escape: boolean; ev: number; evWarn: boolean; sale: { x: number; z: number } | null; star: Actor | null; guard: Actor | null; guards: Actor[]; actors: Map<number, Actor>; modes: Map<number, number>; watched: boolean; focus: { x: number; z: number }; overview: boolean }

export class World {
  chicken = 0;
  mannequin: MannequinState = { to: -1, s: 'home', a: 0, b: 0, ...MANNEQUIN_HOME };
  private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(); private S1 = new THREE.Vector3(1, 1, 1); private V = new THREE.Vector3();
  private since = new Array(8).fill(-1); // when each piece of mischief happened, by local clock
  private bird: THREE.Group; private legs: THREE.Group; private crabs: THREE.InstancedMesh; private crab: { x: number; z: number; a: number; v: number; t: number; p: number }[] = [];
  private cans: THREE.InstancedMesh; private can: { x: number; y: number; z: number; vx: number; vy: number; vz: number; q: THREE.Quaternion; w: THREE.Vector3; hx: number; hy: number; hz: number }[] = []; private canState = 0;
  private saus: THREE.InstancedMesh; private tags: THREE.Mesh[] = []; private doll: THREE.Group; private dollT = 0;
  private cones: THREE.Mesh[] = []; private disco: THREE.InstancedMesh; private ball: THREE.Mesh; private balls: THREE.InstancedMesh; private bp: { x: number; z: number; y: number; r: number; ox: number; oz: number }[] = [];
  private flaps: { m: THREE.Object3D; side: number; i: number }[] = []; private flapT = DOORS.map(() => -9); private curtains: THREE.Mesh[] = []; private curtainT = -9;
  private slide: THREE.Mesh[] = []; private open = 0; private arrows: THREE.InstancedMesh; private tv: THREE.CanvasTexture; private tvG: CanvasRenderingContext2D; private tvAt = 0; private tvBase: HTMLCanvasElement;
  private torch: THREE.SpotLight; private beam: THREE.Mesh; private spot: THREE.Mesh; private spotRing: THREE.Mesh; private saleSign: THREE.Group; private fog: THREE.Sprite[] = []; private notes: THREE.Sprite[] = []; private dark = 0; private camLed: THREE.MeshBasicMaterial;
  private built: Built; private sunUp = new THREE.Vector3(); private sunRight = new THREE.Vector3(); private sunDir = new THREE.Vector3(-0.36, 0.86, 0.4).normalize();
  constructor(built: Built) {
    this.built = built; const { scene, text } = built, r = rnd(77);
    const std = (c: string, rough = 0.5) => porthole(new THREE.MeshStandardMaterial({ color: c, roughness: rough }));
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number, shadow = true) => { const i = new THREE.InstancedMesh(g, m, n); i.frustumCulled = false; i.castShadow = i.receiveShadow = shadow; scene.add(i); return i; };
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D = scene) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; p.add(o); return o; };

    // the prize chicken on its cake stand
    this.bird = new THREE.Group(); { const s = STATIONS[ST.CHICKEN]; this.bird.position.set(s.x, 1.05, s.z - 1.05); scene.add(this.bird);
      const gold = std('#cf7426', 0.25); mesh(new THREE.SphereGeometry(0.19, 18, 14).scale(1.15, 0.85, 1.25), gold, this.bird).position.y = 0.3;
      for (const k of [-1, 1]) { mesh(new THREE.SphereGeometry(0.08, 12, 10).scale(0.9, 0.9, 1.5), gold, this.bird).position.set(k * 0.14, 0.32, 0.17); mesh(new THREE.SphereGeometry(0.035, 10, 8), std('#fff1e6'), this.bird).position.set(k * 0.14, 0.34, 0.31); }
      const st = new THREE.Group(); st.position.copy(this.bird.position); scene.add(st); const wht = std('#ffffff', 0.2); mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 28), wht, st).position.y = 0.14; mesh(new THREE.CylinderGeometry(0.05, 0.16, 0.14, 16), wht, st).position.y = 0.07; }
    // a locker that will not shut
    this.legs = new THREE.Group(); this.legs.position.set(-13, 0.7, 15.88); scene.add(this.legs);
    { const door = mesh(new RoundedBoxGeometry(0.94, 0.66, 0.05, 1, 0.03).translate(0.47, 0.33, 0), std('#ffc93c', 0.7), this.legs); door.position.x = -0.47; door.name = 'door'; const g = std('#cf7426', 0.3); for (const k of [-1, 1]) { const l = mesh(new THREE.CapsuleGeometry(0.06, 0.18, 4, 10).rotateX(1.3), g, this.legs); l.position.set(0.2 + k * 0.1, 0.3, -0.1); l.name = 'leg'; } }
    this.crabs = inst(crabGeo(), porthole(new THREE.MeshStandardMaterial({ roughness: 0.4 })), 16);
    for (let i = 0; i < 16; i++) { this.crabs.setColorAt(i, new THREE.Color(i % 4 ? '#ff5f3c' : '#ff9a4d')); this.crab.push({ x: 0, z: 0, a: r() * 6.28, v: 0, t: 0, p: r() * 9 }); }
    // can tower
    this.cans = inst(new THREE.CylinderGeometry(0.115, 0.115, 0.27, 14), porthole(new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.2 })), 55);
    { const s = BOXES.find((b) => b.kind === 'cans')!, x = (s.x0 + s.x1) / 2, z = (s.z0 + s.z1) / 2; let n = 0; for (let l = 0; l < 5; l++) for (let i = 0; i < 5 - l; i++) for (let j = 0; j < 5 - l; j++) { const hx = x + (i - (4 - l) / 2) * 0.245, hy = 0.26 + l * 0.275, hz = z + (j - (4 - l) / 2) * 0.245; this.cans.setColorAt(n++, new THREE.Color((l + i + j) % 2 ? '#e8483f' : '#ffd447')); this.can.push({ x: hx, y: hy, z: hz, vx: 0, vy: 0, vz: 0, q: new THREE.Quaternion(), w: new THREE.Vector3(), hx, hy, hz }); } }
    this.saus = inst(new THREE.CapsuleGeometry(0.04, 0.16, 4, 10).rotateZ(PI / 2), porthole(new THREE.MeshStandardMaterial({ color: '#cf4a3a', roughness: 0.25 })), 24);
    const tray = mesh(new RoundedBoxGeometry(1.3, 0.05, 0.62, 1, 0.02), std('#e8eef5', 0.2)); { const s = STATIONS[ST.SAUSAGE]; tray.position.set(s.x, 1.03, s.z - 1.0); }
    // absurd prices
    const words = ['0 Đ', '-999%', '9 TỶ', 'TRẢ BẰNG GÀ', 'MUA 1 TẶNG 99', 'GIÁ: TÙY TÂM', '3 CÂU ĐÙA', '1 CÁI ÔM'];
    [[18.2, 1.75, -4.2], [19.5, 1.9, -4.9], [14.2, 2.3, -2.2], [15.2, 1.7, -3.2], [19.4, 1.8, 0.6], [13.2, 1.75, 1.5], [22.6, 1.6, -2.4], [22.6, 2.4, -4.6]].forEach(([x, y, z], i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.42), new THREE.MeshStandardMaterial({ map: text(words[i], i % 2 ? '#e8483f' : '#ffd447', i % 2 ? '#fff' : '#33241f', 512, 196), transparent: true, side: THREE.DoubleSide, roughness: 0.7 })); m.position.set(x, y, z); m.rotation.y = i > 5 ? -PI / 2 : i === 3 ? PI / 2 : 0; m.visible = false; m.castShadow = true; scene.add(m); this.tags.push(m);
    });
    // the mannequin
    this.doll = new THREE.Group(); scene.add(this.doll); { const p = std('#f2dcc4', 0.3), red = std('#a07be0', 0.7), D = this.doll; const at = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rz = 0) => { const o = mesh(g, m, D); o.position.set(x, y, z); o.rotation.z = rz; };
      at(new THREE.SphereGeometry(0.2, 18, 14).scale(0.9, 1.15, 0.95), p, 0, 1.42, 0); at(new THREE.CylinderGeometry(0.15, 0.21, 0.5, 16), red, 0, 0.98, 0); at(new THREE.CylinderGeometry(0.2, 0.32, 0.34, 16), red, 0, 0.6, 0); for (const k of [-1, 1]) { at(new THREE.CapsuleGeometry(0.06, 0.38, 4, 10), p, k * 0.1, 0.26, 0); at(new THREE.CapsuleGeometry(0.045, 0.32, 4, 10), p, k * 0.3, 1.12 + (k > 0 ? 0.14 : -0.1), 0.04, k > 0 ? 2.3 : 0.5); } at(new THREE.SphereGeometry(0.22, 18, 10, 0, 7, 0, 1.3), std('#e8483f', 0.7), 0, 1.47, -0.01); at(new THREE.SphereGeometry(0.33, 20, 6).scale(1, 0.09, 1), std('#e8483f', 0.7), 0, 1.53, 0); }
    // sound room
    for (const b of BOXES) if (b.kind === 'speaker') for (const [y, q] of [[0.62, 0.42], [1.55, 0.3]]) { const m = mesh(new THREE.CylinderGeometry(q, q * 0.55, 0.12, 26).rotateX(PI / 2), std('#ffc93c')); m.position.set((b.x0 + b.x1) / 2, y, b.z1 + 0.02); this.cones.push(m); const c = mesh(new THREE.SphereGeometry(q * 0.4, 14, 10).scale(1, 1, 0.5), std('#e8483f')); c.position.set((b.x0 + b.x1) / 2, y, b.z1 + 0.08); this.cones.push(c); }
    const glow = canvasTex(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 2, 32, 32, 31); q.addColorStop(0, 'rgba(255,255,255,.95)'); q.addColorStop(0.6, 'rgba(255,255,255,.4)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); });
    this.disco = inst(new THREE.PlaneGeometry(1.7, 1.7).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false, opacity: 0.55 }), 48, false); this.disco.renderOrder = 1;
    for (let i = 0; i < 48; i++) this.disco.setColorAt(i, new THREE.Color(PAL[i % 8]));
    this.ball = mesh(new THREE.IcosahedronGeometry(0.55, 2), new THREE.MeshStandardMaterial({ color: '#dfe9f5', metalness: 0.6, roughness: 0.15, flatShading: true })); this.ball.position.set(-1.5, 3.9, 7.4);
    // ball pit: loose balls that get shoved about
    for (let i = 0; i < 640; i++) this.bp.push({ x: PIT.x0 + 0.2 + r() * (PIT.x1 - PIT.x0 - 0.4), z: PIT.z0 + 0.2 + r() * (PIT.z1 - PIT.z0 - 0.4), y: 0.14 + Math.sqrt(r()) * 0.42, r: 0.12 + r() * 0.03, ox: 0, oz: 0 });
    this.balls = inst(new THREE.SphereGeometry(1, 10, 7), new THREE.MeshStandardMaterial({ roughness: 0.3 }), this.bp.length, false); this.balls.receiveShadow = true;
    this.bp.forEach((_, i) => this.balls.setColorAt(i, new THREE.Color(PAL[i % 8])));
    // staff doors
    const rubber = std('#8fa3b8', 0.6), blackM = new THREE.MeshBasicMaterial({ color: '#1c2230' });
    DOORS.forEach((d, i) => { const s = Math.sign(d.x), x = s * (HALF_W - 0.1); const hole = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 2.1), blackM); hole.position.set(x, 1.05, d.z); hole.rotation.y = -s * PI / 2; scene.add(hole); for (const k of [-1, 1]) { const g = mesh(new THREE.BoxGeometry(0.03, 1.98, 0.61).translate(0, 1.0, -k * 0.305), rubber); g.position.set(x - s * 0.04, 0, d.z + k * 0.62); this.flaps.push({ m: g, side: k * s, i }); const w = mesh(new THREE.CircleGeometry(0.13, 18), new THREE.MeshBasicMaterial({ color: '#ffe9a8' }), g); w.position.set(-s * 0.02, 1.45, -k * 0.3); w.rotation.y = -s * PI / 2; } });
    // fitting-room curtains
    const cur = canvasTex(256, 64, (g) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#ffc93c' : '#ffb01f'; g.fillRect(i * 16, 0, 16, 64); } });
    for (let i = 0; i < 3; i++) { const g = new THREE.PlaneGeometry(1.34, 2.3, 24, 1).rotateY(PI / 2), p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setX(k, 0.05 * sin((p.getZ(k) / 1.34) * PI * 12)); g.computeVertexNormals(); const m = mesh(g, porthole(new THREE.MeshStandardMaterial({ map: cur, side: THREE.DoubleSide, roughness: 0.85 }))); m.position.set(-22.02, 1.3, 2 + (i - 1) * 1.47); this.curtains.push(m); }
    // way out
    const glass = new THREE.MeshStandardMaterial({ color: '#bfe9f5', roughness: 0.08, transparent: true, opacity: 0.42 }), rail = std('#3aa657');
    for (const k of [-1, 1]) { const w = (EXIT.x1 - EXIT.x0) / 2, m = mesh(new THREE.BoxGeometry(w, 2.66, 0.05), glass); m.castShadow = false; m.position.set(EXIT.x + (k * w) / 2, 1.33, HALF_D - 0.05); for (const e of [-1, 1]) { const f = mesh(new THREE.BoxGeometry(0.09, 2.66, 0.09), rail, m); f.position.x = (e * (w - 0.09)) / 2; } this.slide.push(m); }
    const arrow = new THREE.Shape(); arrow.moveTo(-0.35, 0); arrow.lineTo(0, 0.42); arrow.lineTo(0.35, 0); arrow.lineTo(0.35, -0.24); arrow.lineTo(0, 0.18); arrow.lineTo(-0.35, -0.24);
    this.arrows = inst(new THREE.ShapeGeometry(arrow).rotateX(PI / 2), new THREE.MeshBasicMaterial({ color: '#2fc25b', transparent: true, opacity: 0.85, side: THREE.DoubleSide }), 8, false);
    // screens: the TV wall shows exactly where the guard is
    const base = document.createElement('canvas'); base.width = 384; base.height = 272; this.tvBase = base; drawMap(base.getContext('2d')!, 384, 272);
    const live = document.createElement('canvas'); live.width = 384; live.height = 272; this.tvG = live.getContext('2d')!; this.tv = new THREE.CanvasTexture(live); this.tv.colorSpace = THREE.SRGBColorSpace;
    const screen = porthole(new THREE.MeshBasicMaterial({ map: this.tv, toneMapped: false })), bez = std('#161a26', 0.3);
    const tvAt = (x: number, y: number, z: number, w: number, ry: number) => { const h = (w * 272) / 384, a = mesh(new RoundedBoxGeometry(w + 0.1, h + 0.1, 0.08, 1, 0.03), bez); a.position.set(x, y, z); a.rotation.y = ry; const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), screen); s.position.z = 0.045; a.add(s); };
    tvAt(23.0, 1.9, -2.4, 2.9, -PI / 2); for (const [y, z] of [[2.35, -5.4], [1.3, -5.4], [2.35, 0.6], [1.3, 0.6]]) tvAt(23.05, y, z, 1.3, -PI / 2);
    for (let i = 0; i < 4; i++) { const a = (i * PI) / 2; tvAt(14.2 + sin(a) * 0.7, 2.35, -3.2 + cos(a) * 0.7, 1.3, a); tvAt(14.2 + sin(a) * 0.7, 1.2, -3.2 + cos(a) * 0.7, 1.3, a); }
    for (const o of [-1, 0, 1]) tvAt(22.68, 1.35, 12.6 + o * 0.9, 0.7, -PI / 2);
    // lights for the blackout and the spotlight
    this.torch = new THREE.SpotLight('#fff1c4', 0, 17, 0.44, 0.45, 1.1); scene.add(this.torch, this.torch.target);
    const coneM = (c: string, o: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 1.7, 6, 24, 1, true).translate(0, -3, 0).rotateX(-PI / 2), coneM('#fff1c4', 0.13)); scene.add(this.beam);
    this.spot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 1.35, 4.7, 28, 1, true).translate(0, 2.35, 0), coneM('#fff3b0', 0.24)); scene.add(this.spot);
    this.spotRing = new THREE.Mesh(new THREE.CircleGeometry(1.35, 30).rotateX(-PI / 2), coneM('#ffe98a', 0.5)); this.spotRing.position.y = 0.02; scene.add(this.spotRing);
    this.saleSign = new THREE.Group(); { const t = text('SALE!', '#e8483f', '#ffe14d', 512, 256); for (const s of [0, PI]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), new THREE.MeshBasicMaterial({ map: t, transparent: true })); m.rotation.y = s; this.saleSign.add(m); } } scene.add(this.saleSign);
    // cold mist over the butcher's
    const puff = canvasTex(128, 128, (g) => { const q = g.createRadialGradient(64, 64, 4, 64, 64, 62); q.addColorStop(0, 'rgba(240,250,255,.6)'); q.addColorStop(1, 'rgba(240,250,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); });
    const mz = ZONES[0]; for (let i = 0; i < 16; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0.5 })); s.scale.set(5.2, 2.3, 1); s.position.set(mz.x0 + 1.5 + r() * 10.5, 0.5 + r() * 0.8, mz.z0 + 2 + r() * 6); s.userData = { p: r() * 9, x: s.position.x }; scene.add(s); this.fog.push(s); }
    const nt = canvasTex(64, 64, (g) => { g.fillStyle = '#fff'; g.strokeStyle = 'rgba(59,42,32,.55)'; g.lineWidth = 5; g.font = `800 54px ${FONT}`; g.textAlign = 'center'; g.strokeText('♫', 32, 50); g.fillText('♫', 32, 50); });
    for (let i = 0; i < 14; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: nt, transparent: true, depthWrite: false, color: PAL[i % 8] })); s.scale.setScalar(0.45); s.userData = { x: -20 + r() * 40, z: -12 + r() * 24, p: r() }; scene.add(s); this.notes.push(s); }
    this.camLed = new THREE.MeshBasicMaterial({ color: '#5b1f1f' });
    for (const c of CCTV) { const g = new THREE.Group(); g.position.set(c.x, c.y + 0.25, c.z); mesh(new RoundedBoxGeometry(0.22, 0.2, 0.42, 1, 0.05), std('#f5f1e6'), g); const l = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), this.camLed); l.position.set(0, 0, 0.24); g.add(l); g.lookAt(c.tx, 0.5, c.tz); scene.add(g); }
    this.rims = null; this.trayMesh = tray;
    this.reset();
  }
  reset() {
    this.since.fill(-1); this.canState = 0; this.dollT = 0; this.chicken = 0; this.mannequin = { to: -1, s: 'home', a: 0, b: 0, ...MANNEQUIN_HOME };
    for (const c of this.can) { c.x = c.hx; c.y = c.hy; c.z = c.hz; c.q.identity(); c.vx = c.vy = c.vz = 0; c.w.set(0, 0, 0); }
    const s = STATIONS[ST.CRABS]; for (const c of this.crab) { c.x = s.x + (Math.random() - 0.5) * 2; c.z = s.z + 0.5; }
    this.doll.position.set(MANNEQUIN_HOME.x, 0.18, MANNEQUIN_HOME.z); this.doll.quaternion.identity();
  }
  door(x: number, z: number, now: number) { const i = DOORS.findIndex((d) => hypot(d.x - x, d.z - z) < 1); if (i >= 0) this.flapT[i] = now; }
  dress(now: number) { this.curtainT = now; }

  update(c: Ctx) {
    const { dt, now } = c, { M, Q, E, S1, V } = this;
    // shadows follow you, moving in whole shadow-map pixels so edges never crawl
    const L = this.sunDir, sun = this.built.sun, tex = 26 / sun.shadow.mapSize.x; this.sunRight.set(0, 1, 0).cross(L).normalize(); this.sunUp.copy(L).cross(this.sunRight);
    V.set(c.focus.x, 0, c.focus.z); const a = V.dot(this.sunRight), b = V.dot(this.sunUp); V.addScaledVector(this.sunRight, Math.round(a / tex) * tex - a).addScaledVector(this.sunUp, Math.round(b / tex) * tex - b);
    sun.target.position.copy(V); sun.position.copy(V).addScaledVector(L, 22);
    const age = (i: number) => (this.since[i] < 0 ? -1 : now - this.since[i]);
    for (let i = 0; i < 8; i++) { const d = ((c.done >> i) & 1) === 1; if (d && this.since[i] < 0) this.since[i] = now; else if (!d) this.since[i] = -1; }

    this.bird.visible = !this.chicken; this.bird.rotation.y = now * 0.5;
    const lg = age(ST.CHICKEN); for (const o of this.legs.children) if (o.name === 'leg') { o.visible = lg >= 0; o.rotation.x = 0.25 * sin(now * 9 + o.position.x * 20) * max(0.25, 1 - lg / 5); } else o.rotation.y = lg < 0 ? 0 : 0.5 + 0.16 * sin(now * 11) * max(0.2, 1 - lg / 6);

    const cr = age(ST.CRABS); this.crabs.visible = cr >= 0;
    if (cr >= 0) { this.crab.forEach((k, i) => {
      k.t -= dt; if (k.t < 0) { k.t = 0.4 + Math.random() * 1.6; k.a += (Math.random() - 0.5) * 2.6; k.v = Math.random() < 0.25 ? 0 : 0.5 + Math.random() * 0.9; }
      const sp = k.v * (cr < 4 ? 1.7 : 1); k.x += sin(k.a) * sp * dt; k.z += cos(k.a) * sp * dt; const p = { x: k.x, z: k.z }; collide(p, 0.17);
      if (hypot(p.x - k.x, p.z - k.z) > 1e-4 || hypot(p.x + 4, p.z + 11.5) > 8) k.a = Math.atan2(-4 - p.x, -11.5 - p.z) + (Math.random() - 0.5);
      k.x = p.x; k.z = p.z; k.p += sp * dt * 26; const drop = max(0, 0.95 - cr * 2.6 - i * 0.03);
      this.crabs.setMatrixAt(i, M.compose(V.set(k.x, max(0, drop) + 0.02 * Math.abs(sin(k.p)), k.z), Q.setFromEuler(E.set(0, k.a + PI / 2, 0.1 * sin(k.p))), S1)); // sideways, naturally
    }); this.crabs.instanceMatrix.needsUpdate = true; }

    // can tower: wobbles while somebody tugs, then goes everywhere
    let tug = 0; for (const [id, m] of c.modes) if (m === MODE.PULL) { const t = c.actors.get(id); if (t && hypot(t.x - 2.2, t.z - 6) < 2) tug = 1; }
    const fall = age(ST.CANS);
    if (fall >= 0 && this.canState === 0) { this.canState = 1; for (const k of this.can) { const l = (k.hy - 0.2) / 1.2; k.vx = (Math.random() - 0.5) * 3.2 + (k.hx - 2.2) * 2; k.vz = 0.6 + Math.random() * 2.6 * (0.4 + l) + (k.hz - 4.8) * 1.5; k.vy = Math.random() * 2.2 * l; k.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(16); } }
    if (fall < 0) this.can.forEach((k, i) => { const w = tug * k.hy * 0.05; this.cans.setMatrixAt(i, M.compose(V.set(k.hx + sin(now * 23 + k.hy * 3) * w, k.hy, k.hz + sin(now * 19) * w), Q.setFromEuler(E.set(sin(now * 19) * w, 0, sin(now * 23) * w)), S1)); });
    else if (this.canState === 1 && (fall < 7 || dt)) {
      const h = min(dt, 0.05); this.can.forEach((k, i) => {
        if (fall < 6.5) {
          k.vy -= 13 * h; k.x += k.vx * h; k.y += k.vy * h; k.z += k.vz * h;
          if (k.y < 0.115) { k.y = 0.115; k.vy = k.vy < -0.9 ? -k.vy * 0.42 : 0; k.vx *= 0.86; k.vz *= 0.86; const sp = hypot(k.vx, k.vz); // lie down and roll
            const want = this.lay(k.vx, k.vz); k.q.slerp(want, min(1, h * 12)); k.w.set(0, 0, 0); if (sp > 0.02) { this.Q.setFromAxisAngle(V.set(k.vz / sp, 0, -k.vx / sp), (sp * h) / 0.115); k.q.premultiply(this.Q); } const fr = max(0, 1 - h * 0.55); k.vx *= fr / 0.86 * 0.999; k.vz *= fr / 0.86 * 0.999; }
          else if (k.w.lengthSq() > 0.01) { const w = k.w.length(); this.Q.setFromAxisAngle(V.copy(k.w).divideScalar(w), w * h); k.q.premultiply(this.Q); }
          const p = { x: k.x, z: k.z }; if (k.y < 1) { collide(p, 0.12); if (Math.abs(p.x - k.x) > 1e-4) k.vx *= -0.5; if (Math.abs(p.z - k.z) > 1e-4) k.vz *= -0.5; k.x = p.x; k.z = p.z; }
        }
        this.cans.setMatrixAt(i, M.compose(V.set(k.x, k.y, k.z), k.q, S1));
      });
    }
    this.cans.instanceMatrix.needsUpdate = true;

    // sausages vanish one at a time while someone is stuffing their face
    let eating = 0; for (const [id, m] of c.modes) if (m === MODE.EAT) eating = max(eating, c.actors.get(id)?.anim.tm[MODE.EAT] ?? 0);
    const left = age(ST.SAUSAGE) >= 0 ? 0 : 24 - Math.floor(min(23, (eating / 5) * 24)); this.saus.count = left; this.saus.visible = left > 0; const s3 = STATIONS[ST.SAUSAGE];
    for (let i = 0; i < left; i++) this.saus.setMatrixAt(i, M.makeTranslation(s3.x - 0.45 + (i % 4) * 0.3, 1.1 + (i >= 16 ? 0.075 : 0), s3.z - 1.2 + (Math.floor(i / 4) % 4) * 0.13)); this.saus.instanceMatrix.needsUpdate = true;
    const tg = age(ST.TAGS); this.tags.forEach((m, i) => { m.visible = tg >= 0; if (tg >= 0) { m.scale.setScalar(max(0.001, pop((tg - i * 0.09) / 0.4))); m.rotation.z = 0.1 * sin(now * 2 + i) + 0.5 * sin(now * 14) * max(0, 0.6 - tg + i * 0.09); } });

    // the mannequin: stands, gets hauled about like a plank, then queues politely
    const mn = this.mannequin, D = this.doll, A = c.actors.get(mn.a), Bb = c.actors.get(mn.b); let k = 1 - Math.exp(-dt * 9);
    if (mn.s === 'carry' && A && Bb) { const dx = A.x - Bb.x, dz = A.z - Bb.z, bob = 0.03 * sin(now * 9); V.set(Bb.x + dx * 0.5 - 0, 1.62 + bob, Bb.z + dz * 0.5); const ang = Math.atan2(dx, dz); Q.setFromEuler(E.set(PI / 2, ang, 0, 'YXZ')); V.x -= sin(ang) * 0.75; V.z -= cos(ang) * 0.75; this.dollT = min(1, this.dollT + dt * 3); k = 1 - Math.exp(-dt * mixN(9, 26, this.dollT)); }
    else { this.dollT = 0; if (mn.s === 'down') { V.set(mn.x, 0.16, mn.z - 0.7); Q.setFromEuler(E.set(PI / 2, 0, 0)); } else { V.set(mn.x, mn.s === 'home' ? 0.18 : 0, mn.z); Q.setFromEuler(E.set(0, mn.s === 'home' ? 0.35 * sin(now * 0.4) : 0, 0)); } }
    E.order = 'XYZ'; D.position.lerp(V, k); D.quaternion.slerp(Q, k);
    for (const [id, o] of c.actors) { const isA = mn.s === 'carry' && id === mn.a, isB = mn.s === 'carry' && id === mn.b; if (isA || isB) { const t = isA ? Bb : A; if (t) { const wx = t.x - o.x, wz = t.z - o.z, d = max(0.01, hypot(wx, wz)), cy = cos(o.yaw), sy = sin(o.yaw); o.anim.haulX += ((wx * cy - wz * sy) / d - o.anim.haulX) * k; o.anim.haulZ += ((wx * sy + wz * cy) / d - o.anim.haulZ) * k; } } }

    const party = age(ST.MUSIC), pt = party < 0 ? 0 : min(1, party / 1.2), beat = Math.exp(-((now * 2.17) % 1) * 5);
    this.cones.forEach((m) => m.scale.setScalar(1 + beat * (0.03 + 0.14 * pt))); this.disco.visible = this.ball.visible = pt > 0; this.ball.rotation.y = now * 1.4; this.ball.position.y = 6 - 2.1 * ease(pt);
    if (pt > 0) { for (let i = 0; i < 48; i++) { const q = i * 2.4 + now * (i % 2 ? 0.45 : -0.36), rd = 2 + ((i * 7) % 48) * 0.42; this.disco.setMatrixAt(i, M.compose(V.set(-1 + sin(q) * rd * 1.3, 0.02 + i * 0.0002, cos(q) * rd * 0.85), Q.identity(), S1)); } this.disco.instanceMatrix.needsUpdate = true; (this.disco.material as THREE.MeshBasicMaterial).opacity = pt * (0.3 + 0.4 * beat); }
    this.notes.forEach((s) => { const u = (now * 0.22 + s.userData.p) % 1; s.visible = pt > 0; s.position.set(s.userData.x + sin(now * 2 + u * 9) * 0.3, 2.2 + u * 2.3, s.userData.z); s.material.opacity = pt * sin(u * PI); });

    // ball pit: people push the balls aside, and they roll back
    const inside: Actor[] = []; for (const q of c.actors.values()) if (q.x > PIT.x0 - 0.3 && q.x < PIT.x1 + 0.3 && q.z > PIT.z0 - 0.3 && q.z < PIT.z1 + 0.3) inside.push(q);
    if (inside.length || this.tvAt === 0 || this.pitBusy > 0) { this.pitBusy = inside.length ? 2 : this.pitBusy - dt; this.bp.forEach((q, i) => { let ox = 0, oz = 0, up = 0; for (const p of inside) { const dx = q.x - p.x, dz = q.z - p.z, d = hypot(dx, dz); if (d < 0.75) { const f = (0.75 - d) * 0.75; ox += (dx / max(0.05, d)) * f; oz += (dz / max(0.05, d)) * f; up += f * 0.35 * min(1, p.anim.speed); } } const e = 1 - Math.exp(-dt * 9); q.ox += (ox - q.ox) * e; q.oz += (oz - q.oz) * e; const lim = (v: number, lo: number, hi: number) => max(lo, min(hi, v)); this.balls.setMatrixAt(i, M.compose(V.set(lim(q.x + q.ox, PIT.x0 + 0.2, PIT.x1 - 0.2), q.y + up, lim(q.z + q.oz, PIT.z0 + 0.2, PIT.z1 - 0.2)), Q.identity(), this.S2.setScalar(q.r))); }); this.balls.instanceMatrix.needsUpdate = true; }

    for (const f of this.flaps) { const t = now - this.flapT[f.i]; f.m.rotation.y = t < 3 ? f.side * 1.5 * Math.exp(-t * 1.7) * cos(t * 7) * min(1, t * 9) : 0; }
    { const t = now - this.curtainT; this.curtains[1].scale.z = t < 2 ? 1 - 0.55 * sin(min(1, t / 0.55) * PI) - 0.3 * sin(min(1, max(0, t - 1.35) / 0.5) * PI) : 1; this.curtains[1].rotation.x = t < 2 ? 0.05 * sin(t * 22) : 0; }
    this.open += ((c.escape ? 1 : 0) - this.open) * (1 - Math.exp(-dt * 3)); this.slide.forEach((m, i) => { const w = (EXIT.x1 - EXIT.x0) / 2; m.position.x = EXIT.x + (i ? 1 : -1) * (w / 2 + this.open * w * 0.93); });
    this.arrows.visible = c.escape; if (c.escape) { for (let i = 0; i < 8; i++) { const u = (i / 8 + now * 0.16) % 1; this.arrows.setMatrixAt(i, M.compose(V.set(EXIT.x, 0.03, 9.5 + u * 7), Q.identity(), this.S2.setScalar(0.4 + 0.9 * sin(u * PI)))); } this.arrows.instanceMatrix.needsUpdate = true; }

    // blackout: light sinks and comes back rather than snapping
    this.dark += ((c.ev === EV.DARK && !c.evWarn ? 1 : 0) - this.dark) * (1 - Math.exp(-dt * 6)); const dk = this.dark, flick = c.ev === EV.DARK && c.evWarn ? (sin(now * 31) * sin(now * 13) > 0.25 ? 0.55 : 1) : 1;
    const { hemi, lampM } = this.built, tint = pt * 0.13; hemi.intensity = (LIGHT.sky * (1 - 0.8 * dk) - tint) * flick; this.built.scene.environmentIntensity = LIGHT.room * (1 - 0.85 * dk) * flick; this.built.shaftM.opacity = 0.5 * (1 - dk) * flick; hemi.color.set('#fff8ec').lerp(this.C.set('#6f86d8'), dk); sun.intensity = (LIGHT.sun * (1 - dk) - tint * 3) * flick; lampM.color.set('#fffbee').multiplyScalar((1 - 0.93 * dk) * flick);
    const G = c.guard; this.beam.visible = dk > 0.05 && !!G; this.torch.intensity = G ? dk * 75 : 0;
    if (G && dk > 0.02) { this.torch.position.set(G.x + sin(G.yaw) * 0.3, 1.25, G.z + cos(G.yaw) * 0.3); this.torch.target.position.set(G.x + sin(G.yaw) * 6, 0.35, G.z + cos(G.yaw) * 6); this.beam.position.copy(this.torch.position); this.beam.lookAt(this.torch.target.position); }
    const star = c.ev === EV.STAR ? c.star : null; this.spot.visible = this.spotRing.visible = !!star; if (star) { this.spot.position.set(star.x, 0, star.z); this.spotRing.position.set(star.x, 0.02, star.z); this.spotRing.scale.setScalar(1 + 0.05 * sin(now * 6)); }
    this.saleSign.visible = !!c.sale; if (c.sale) { this.saleSign.position.set(c.sale.x, 3.1 + 0.12 * sin(now * 3), c.sale.z); this.saleSign.rotation.y = now * 1.8; }
    for (const s of this.fog) { s.position.x = s.userData.x + sin(now * 0.17 + s.userData.p) * 1.1; s.material.opacity = (0.42 + 0.14 * sin(now * 0.4 + s.userData.p)) * (1 - 0.7 * dk); s.visible = !c.overview; }
    this.camLed.color.set(c.watched && sin(now * 7) > -0.3 ? '#ff2a2a' : '#5b1f1f');
    if (now - this.tvAt > 0.2) { this.tvAt = now; const g = this.tvG; g.drawImage(this.tvBase, 0, 0);
      if (c.playing) for (const G of c.guards) { const x = ((G.x + HALF_W) / (HALF_W * 2)) * 384, y = ((G.z + HALF_D) / (HALF_D * 2)) * 272; g.strokeStyle = '#ff3b30'; g.lineWidth = 5; g.globalAlpha = 1 - ((now * 1.4) % 1); g.beginPath(); g.arc(x, y, 12 + ((now * 1.4) % 1) * 30, 0, 7); g.stroke(); g.globalAlpha = 1; g.fillStyle = '#ff3b30'; g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = `800 26px ${FONT}`; g.textAlign = x > 300 ? 'right' : x < 84 ? 'left' : 'center'; g.fillText('BẢO VỆ', x, y > 40 ? y - 20 : y + 40); }
      g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(0, (now * 90) % 272, 384, 22); this.tv.needsUpdate = true; }
  }
  private rims: Outlines | null; private trayMesh: THREE.Mesh;
  /** Bright rims round what the viewer can use from here. */
  outline(dt: number, now: number, r: Rims) {
    this.rims ??= new Outlines(this.built.scene, { bird: this.bird, doll: this.doll, legs: this.legs, flaps: this.flaps.map((f) => f.m), tray: [this.trayMesh, this.saus] });
    this.rims.update(dt, now, r);
  }
  private pitBusy = 1; private S2 = new THREE.Vector3(1, 1, 1); private C = new THREE.Color(); private Q2 = new THREE.Quaternion();
  private lay(vx: number, vz: number) { return this.Q2.setFromUnitVectors(this.S2.set(0, 1, 0), this.V.set(vz, 0.0001, -vx).normalize()); }
}
const mixN = (a: number, b: number, k: number) => a + (b - a) * k;

/** Guard's cameras. */
export const CCTV: { name: string; x: number; y: number; z: number; tx: number; tz: number }[] = [
  { name: 'Quầy thịt', x: -11.6, y: 4.3, z: -8.4, tx: -18.5, tz: -14 }, { name: 'Hải sản', x: 1.8, y: 4.3, z: -8.6, tx: -4.6, tz: -14 }, { name: 'Ăn thử', x: 3.4, y: 4.3, z: -8.4, tx: 10, tz: -14.4 },
  { name: 'Quần áo', x: -12, y: 4.3, z: -7.2, tx: -18.4, tz: -0.6 }, { name: 'Hàng khô', x: -11.4, y: 4.4, z: 6, tx: -4, tz: 0 }, { name: 'Điện tử', x: 6.6, y: 4.3, z: 2.8, tx: 17, tz: -3 },
  { name: 'Đồ chơi', x: -11.4, y: 4.3, z: 13.6, tx: -18.6, tz: 8.6 }, { name: 'Thu ngân', x: 5.6, y: 4.3, z: 15.6, tx: -3, tz: 9.4 },
];
const SOLID: Record<string, string> = { shelf: '#c98d57', shelfz: '#c98d57', wall: '#4f6d8f', tank: '#2f7fc9', tvwall: '#39466b', tvtower: '#39466b' };
/** Floor plan, for the TVs and the corner map. */
export function drawMap(g: CanvasRenderingContext2D, w: number, h: number) {
  const sx = w / (HALF_W * 2), sz = h / (HALF_D * 2), X = (x: number) => (x + HALF_W) * sx, Z = (z: number) => (z + HALF_D) * sz;
  g.fillStyle = '#fbf0dc'; g.fillRect(0, 0, w, h);
  for (const q of ZONES) { g.fillStyle = q.floor; g.fillRect(X(q.x0), Z(q.z0), (q.x1 - q.x0) * sx, (q.z1 - q.z0) * sz); }
  for (const b of BOXES) if (b.kind !== 'carton') { g.fillStyle = SOLID[b.kind] ?? 'rgba(90,62,44,.5)'; g.fillRect(X(b.x0), Z(b.z0), (b.x1 - b.x0) * sx, (b.z1 - b.z0) * sz); }
  g.fillStyle = '#3aa657'; g.fillRect(X(EXIT.x0), h - 6, (EXIT.x1 - EXIT.x0) * sx, 6);
  g.fillStyle = '#5c6b80'; for (const d of DOORS) g.fillRect(d.x < 0 ? 0 : w - 5, Z(d.z) - 7, 5, 14);
}
