// Turns a pose (or a tumbling body) into bones. One set of joints drives the seamless skin.
import * as THREE from 'three';
import { BOXES, HALF_D, HALF_W } from '../shared/map.ts';
import { MODE } from '../shared/motion.ts';
import { B, BONES, BUILDS, POLE, rest, SEG, type Build } from './builds.ts';
import { P, type Animator } from './pose.ts';
import { SPECIES, speciesOf, type Species } from './species.ts';

type V3 = THREE.Vector3; type Qt = THREE.Quaternion;
const v = () => new THREE.Vector3(), q4 = () => new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);
const X = v(), Y = v(), Z = v(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), e1 = new THREE.Euler(), t1 = v(), t2 = v(), t3 = v(), qa = q4(), qb = q4();
/** Axes with y along dir and z as near to pole as possible. */
function basis(dir: V3, pole: V3, out: Qt) { Y.copy(dir).normalize(); Z.copy(pole).addScaledVector(Y, -pole.dot(Y)); if (Z.lengthSq() < 1e-6) Z.set(Y.y, -Y.x, 0.01); Z.normalize(); X.crossVectors(Y, Z); return out.setFromRotationMatrix(m1.makeBasis(X, Y, Z)); }

interface Frame { p: V3; q: Qt; s: V3 }
const frame = (): Frame => ({ p: v(), q: q4(), s: v().set(1, 1, 1) });
interface Pose3 { hips: Frame; chest: Frame; head: Frame; foot: Frame[]; hand: V3[]; el: V3[]; kn: V3[]; sh: V3[]; hp: V3[] }
const pose3 = (): Pose3 => ({ hips: frame(), chest: frame(), head: frame(), foot: [frame(), frame()], hand: [v(), v()], el: [v(), v()], kn: [v(), v()], sh: [v(), v()], hp: [v(), v()] });

const REST = BUILDS.map((b) => {
  const J = rest(b), inv: THREE.Matrix4[] = [], T = (p: number[]) => new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]);
  const L = (a: number[], c: number[], pole: V3) => { const q = basis(v().fromArray(c).sub(v().fromArray(a)), pole, q4()); return new THREE.Matrix4().compose(v().fromArray(a), q, ONE).invert(); };
  inv[B.hips] = T([0, b.hip, 0]); inv[B.spine] = T([0, b.hip + 0.025, 0]); inv[B.chest] = T(J.chest); inv[B.head] = T(J.head);
  [J.L, J.R].forEach((q, i) => { const s = i ? -1 : 1, pole = v().fromArray(POLE(s)), a = i ? B.armR : B.armL, t = i ? B.thighR : B.thighL, f = v().set(0, 0, 1);
    inv[a] = L(q.sh, q.el, pole); inv[a + 1] = L(q.el, q.hand, pole); inv[a + 2] = L(q.hand, [2 * q.hand[0] - q.el[0], 2 * q.hand[1] - q.el[1], 0], pole);
    inv[t] = L(q.hip, q.knee, f); inv[t + 1] = L(q.knee, q.ankle, f); inv[t + 2] = T([q.ankle[0], 0, 0]); });
  return { J, inv };
});

const SOLID = BOXES.filter((b) => b.h > 0.4);
// particles: hips, shoulders, head, elbows, hands, knees, feet
const N = 13, HIP = 0, SH = 2, HEAD = 4, EL = 5, HA = 7, KN = 9, FT = 11;
const RAD = [0.17, 0.17, 0.165, 0.165, 0.265, 0.07, 0.07, 0.06, 0.06, 0.085, 0.085, 0.07, 0.07], MASS = [1.5, 1.5, 1.4, 1.4, 1.1, 0.4, 0.4, 0.35, 0.35, 0.6, 0.6, 0.5, 0.5];
const STEP = 1 / 120;
/** A soft dummy: starts from whatever the body was doing, then gravity decides. No two tumbles match. */
class Tumble {
  x = new Float64Array(N * 3); o = new Float64Array(N * 3); r = new Float64Array(N * 3); acc = 0; t = 0; links: [number, number, number, number][] = []; apart: [number, number, number][] = [];
  thud = 0; bump = 0; hitX = 0; hitZ = 0; private down = false; owner: object | null = null; private b: Build; private dir = v(); private slip = false;
  constructor(b: Build) { this.b = b; }
  start(p: Pose3, dir: V3, speed: number, slip: boolean, seed: number, facing: V3) {
    const put = (i: number, a: V3) => { this.x[i * 3] = a.x; this.x[i * 3 + 1] = a.y; this.x[i * 3 + 2] = a.z; }; this.dir.copy(dir); this.slip = slip; this.t = this.acc = 0; this.down = false; this.thud = this.bump = 0;
    for (const s of [0, 1]) { put(HIP + s, p.hp[s]); put(SH + s, p.sh[s]); put(EL + s, p.el[s]); put(HA + s, p.hand[s]); put(KN + s, p.kn[s]); put(FT + s, t1.set(0, 0.09, 0).applyQuaternion(p.foot[s].q).add(p.foot[s].p)); } put(HEAD, p.head.p);
    const b = this.b, D = (i: number, j: number) => Math.hypot(this.x[i * 3] - this.x[j * 3], this.x[i * 3 + 1] - this.x[j * 3 + 1], this.x[i * 3 + 2] - this.x[j * 3 + 2]), J = rest(b), len = (a: number[], c: number[]) => Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), leg = len(J.L.hip, J.L.knee); void D;
    this.links = [[0, 1, len(J.L.hip, J.R.hip), 1], [2, 3, len(J.L.sh, J.R.sh), 1], [0, 2, len(J.L.hip, J.L.sh), 0.9], [1, 3, len(J.L.hip, J.L.sh), 0.9], [0, 3, len(J.L.hip, J.R.sh), 0.7], [1, 2, len(J.L.hip, J.R.sh), 0.7],
      [2, 4, len(J.L.sh, J.head), 0.9], [3, 4, len(J.L.sh, J.head), 0.9], [0, 4, len(J.L.hip, J.head), 0.3], [1, 4, len(J.L.hip, J.head), 0.3],
      [2, 5, SEG * b.arm, 1], [3, 6, SEG * b.arm, 1], [5, 7, SEG * b.arm, 1], [6, 8, SEG * b.arm, 1], [0, 9, leg, 1], [1, 10, leg, 1], [9, 11, leg, 1], [10, 12, leg, 1]];
    this.apart = [[2, 7, SEG * b.arm], [3, 8, SEG * b.arm], [0, 11, leg * 1.25], [1, 12, leg * 1.25], [9, 10, 0.17], [11, 12, 0.18], [4, 7, 0.3], [4, 8, 0.3], [7, 8, 0.14]];
    const back = dir.x * facing.x + dir.z * facing.z < -0.25, rnd = (k: number) => { const s = Math.sin(seed * 91.7 + k * 37.3) * 43758.5; return (s - Math.floor(s)) * 2 - 1; }, side = rnd(1) * 1.1, spin = rnd(2) * 1.5;
    // Everybody has their own way of going down: head first, twirling, onto the backside, or over the side.
    const heavy = b.tx > 1.1, die = (rnd(3) + 1) / 2, way = slip ? (die < 0.4 ? 'spin' : 'slip') : back ? (die < 0.6 ? 'sit' : 'spin') : heavy ? (die < 0.45 ? 'roll' : die < 0.75 ? 'spin' : 'dive') : die < 0.45 ? 'dive' : die < 0.75 ? 'spin' : 'roll', w = way === 'spin' ? (rnd(4) > 0 ? 1 : -1) * (6.5 + 2.5 * Math.abs(rnd(5))) : 0, hx = (this.x[0] + this.x[3]) / 2, hz = (this.x[2] + this.x[5]) / 2;
    for (let i = 0; i < N; i++) { const low = i >= KN, top = i === HEAD || i === SH || i === SH + 1, sgn = i % 2 ? -1 : 1, q = i * 3;
      const [k, vy] = way === 'slip' ? (low ? [1.5, 2.6] : top ? [-0.15, 1.5] : [0.7, 1.5]) : way === 'dive' ? (low ? [1.0, 2.5] : top ? [1.5, 0.95] : [1.25, 1.8]) : way === 'sit' ? (low ? [1.15, 1.5 + 0.5 * rnd(i)] : top ? [0.75, 0.1] : [1.25, 0.2]) : way === 'spin' ? (low ? [0.55, 1.3] : top ? [1.15, 1.5] : [0.95, 1.7]) : (low ? [0.35, 0.9 + 0.5 * rnd(i)] : [top ? 1.45 : 0.95, 1.25]);
      const lay = way === 'roll' || way === 'slip' ? 1 : 0.35, vx = dir.x * speed * k + dir.z * (top ? side * lay : 0) + dir.x * spin * lay * sgn * (i < 4 ? 0.5 : 0) + w * (this.x[q + 2] - hz), vz = dir.z * speed * k - dir.x * (top ? side * lay : 0) + dir.z * spin * lay * sgn * (i < 4 ? 0.5 : 0) - w * (this.x[q] - hx);
      this.o[q] = this.x[q] - vx * STEP; this.o[q + 1] = this.x[q + 1] - vy * STEP; this.o[q + 2] = this.x[q + 2] - vz * STEP; }
    this.r.set(this.x);
  }
  private sub(cx: number, cz: number) {
    const { x, o } = this; this.t += STEP; const mx = (x[0] + x[3]) / 2, mz = (x[2] + x[5]) / 2, px = cx - mx, pz = cz - mz, d = this.dir, reach = this.t < 0.42 ? 1 : 0;
    // chest facing, for knees and elbows that bend the right way
    t1.set(x[6] - x[9], x[7] - x[10], x[8] - x[11]).normalize(); t2.set(x[6] + x[9] - x[0] - x[3], x[7] + x[10] - x[1] - x[4], x[8] + x[11] - x[2] - x[5]).normalize(); t3.crossVectors(t1, t2);
    for (let i = 0; i < N; i++) { const k = i * 3; let ax = px * 26, ay = -15.5, az = pz * 26; if (i === KN || i === KN + 1) { ax += t3.x * 11; ay += t3.y * 11; az += t3.z * 11; } if (i === EL || i === EL + 1) { ax -= t3.x * 7; ay -= t3.y * 7; az -= t3.z * 7; }
      if (reach && (i === HA || i === HA + 1)) { const s = this.slip ? -1 : 1; ax += d.x * 26 * s + Math.sin(this.t * 34 + i * 2) * 14; az += d.z * 26 * s + Math.cos(this.t * 31 + i * 3) * 14; ay += 11; }
      if (this.t > 0.45 && this.t < 1 && (i === FT || i === FT + 1)) ay += 16 * Math.max(0, Math.sin(this.t * 15 + i * 2.6)); // stunned little kicks
      if (i >= EL && i < KN) { const l = Math.hypot(x[k] - o[k], x[k + 1] - o[k + 1], x[k + 2] - o[k + 2]), most = 7.5 * STEP; if (l > most) for (let a = 0; a < 3; a++) o[k + a] = x[k + a] - (x[k + a] - o[k + a]) * (most / l); } // arms flail, they do not whip
      for (let a = 0; a < 3; a++) { const p = x[k + a], vel = (p - o[k + a]) * 0.9965; o[k + a] = p; x[k + a] = p + vel + (a === 0 ? ax : a === 1 ? ay : az) * STEP * STEP; } }
    for (let it = 0; it < 5; it++) {
      for (const [a, b, l, s] of this.links) this.pull(a, b, l, s);
      for (const [a, b, l] of this.apart) { const i = a * 3, j = b * 3; if (Math.hypot(x[i] - x[j], x[i + 1] - x[j + 1], x[i + 2] - x[j + 2]) < l) this.pull(a, b, l, 0.35); }
      for (let i = 0; i < N; i++) { const k = i * 3, r = RAD[i];
        if (x[k + 1] < r) { const vy = (o[k + 1] - x[k + 1]) / STEP; if (i <= HEAD && !this.down && vy > 1) { this.down = true; this.thud = Math.min(1, vy / 4); } x[k + 1] = r; if (vy > 0) o[k + 1] = r - vy * STEP * 0.22; const f = i <= HEAD ? 0.045 : 0.09; o[k] += (x[k] - o[k]) * f; o[k + 2] += (x[k + 2] - o[k + 2]) * f; }
        for (const q of around) { if (q.id === this.owner || x[k + 1] > 1.25) continue; const dx = x[k] - q.x, dz = x[k + 2] - q.z, dd = Math.hypot(dx, dz), m = q.r + r * 0.7; if (dd < m && dd > 1e-5) { const f = ((m - dd) / dd) * 0.25; x[k] += dx * f; x[k + 2] += dz * f; } }
        if (!ground.open) for (const b of SOLID) { if (x[k + 1] > b.h + r) continue; const nx = Math.max(b.x0, Math.min(b.x1, x[k])), nz = Math.max(b.z0, Math.min(b.z1, x[k + 2])); let dx = x[k] - nx, dz = x[k + 2] - nz; const dd = Math.hypot(dx, dz); if (dd > r) continue;
          if (dd < 1e-6) { const l = x[k] - b.x0, rr = b.x1 - x[k], u = x[k + 2] - b.z0, w = b.z1 - x[k + 2], mn = Math.min(l, rr, u, w); if (mn === l) x[k] = b.x0 - r; else if (mn === rr) x[k] = b.x1 + r; else if (mn === u) x[k + 2] = b.z0 - r; else x[k + 2] = b.z1 + r; continue; }
          dx /= dd; dz /= dd; const into = -((x[k] - o[k]) * dx + (x[k + 2] - o[k + 2]) * dz) / STEP; if (into > 1.3 && i <= HA + 1 && into > this.bump * 5) { this.bump = Math.min(1, into / 5); this.hitX = nx; this.hitZ = nz; } x[k] = nx + dx * r; x[k + 2] = nz + dz * r; if (into > 0) { o[k] -= dx * into * STEP * -0.3; o[k + 2] -= dz * into * STEP * -0.3; } }
        if (!ground.open) x[k] = Math.max(-HALF_W + r, Math.min(HALF_W - r, x[k])); if (!ground.open) x[k + 2] = Math.max(-HALF_D + r, Math.min(HALF_D - r, x[k + 2])); }
    }
  }
  private pull(a: number, b: number, l: number, s: number) { const x = this.x, i = a * 3, j = b * 3, dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], d = Math.hypot(dx, dy, dz) || 1e-6, wa = 1 / MASS[a], wb = 1 / MASS[b], f = (((d - l) / d) * s) / (wa + wb); x[i] += dx * f * wa; x[i + 1] += dy * f * wa; x[i + 2] += dz * f * wa; x[j] -= dx * f * wb; x[j + 1] -= dy * f * wb; x[j + 2] -= dz * f * wb; }
  step(dt: number, cx: number, cz: number) { this.acc = Math.min(this.acc + dt, 0.12); while (this.acc >= STEP) { this.sub(cx, cz); this.acc -= STEP; } const u = this.acc / STEP; for (let i = 0; i < N * 3; i++) this.r[i] = this.o[i] + (this.x[i] - this.o[i]) * u; }
  read(p: Pose3) {
    const g = (i: number, o: V3) => o.set(this.r[i * 3], this.r[i * 3 + 1], this.r[i * 3 + 2]), b = this.b;
    for (const s of [0, 1]) { g(HIP + s, p.hp[s]); g(SH + s, p.sh[s]); g(EL + s, p.el[s]); g(HA + s, p.hand[s]); g(KN + s, p.kn[s]); }
    const ms = t1.addVectors(p.sh[0], p.sh[1]).multiplyScalar(0.5), mh = t2.addVectors(p.hp[0], p.hp[1]).multiplyScalar(0.5), up = t3.subVectors(ms, mh).normalize();
    const turn = (side: V3, u: V3, out: Qt) => { Y.copy(u).normalize(); X.copy(side).addScaledVector(Y, -side.dot(Y)).normalize(); Z.crossVectors(X, Y); return out.setFromRotationMatrix(m1.makeBasis(X, Y, Z)); };
    const sx = v().subVectors(p.sh[0], p.sh[1]), hx = v().subVectors(p.hp[0], p.hp[1]);
    turn(sx, up, p.chest.q); p.chest.p.copy(ms).addScaledVector(up, -0.335 * b.ty); turn(hx, up, p.hips.q); p.hips.p.copy(mh).addScaledVector(up, 0.06);
    g(HEAD, p.head.p); const hu = v().subVectors(p.head.p, ms).normalize().add(up).normalize(); turn(sx, hu, p.head.q);
    const fw = v().set(0, 0, 1).applyQuaternion(p.hips.q);
    for (const s of [0, 1]) { const a = g(FT + s, v()), u = v().subVectors(p.kn[s], a).normalize(); Y.copy(u); Z.copy(fw).addScaledVector(Y, -fw.dot(Y)); if (Z.lengthSq() < 0.01) Z.copy(up).addScaledVector(Y, -up.dot(Y)); Z.normalize(); X.crossVectors(Y, Z); p.foot[s].q.setFromRotationMatrix(m1.makeBasis(X, Y, Z)); p.foot[s].p.copy(a).addScaledVector(u, -0.09); }
  }
}

/** People standing about, refreshed every frame: arms, faces and tumbling bodies stay out of them. */
export const around: { x: number; z: number; r: number; id: object }[] = [];
/** Out in the street there are no shelves to bump into. */
export const ground = { open: false };
const TALLER = 0.03;
/** Shortest way out of any shelf for a ball of radius r at height y. */
function clear(x: number, y: number, z: number, r: number, out: { x: number; z: number }) {
  if (ground.open) return;
  for (const b of SOLID) {
    if (y > b.h + r - TALLER || x < b.x0 - r || x > b.x1 + r || z < b.z0 - r || z > b.z1 + r) continue;
    const l = x - (b.x0 - r), k = b.x1 + r - x, u = z - (b.z0 - r), d = b.z1 + r - z, m = Math.min(l, k, u, d);
    if (m === l) out.x -= m; else if (m === k) out.x += m; else if (m === u) out.z -= m; else out.z += m;
  }
}
export interface Rigged { x: number; z: number; yaw: number; y?: number; guard: boolean; look: { kind?: number }; anim: Animator }
export const buildOf = (a: { guard: boolean; look: { kind?: number } }) => SPECIES[speciesOf(a)].build;
const A3 = pose3(), T3 = pose3();
const each = (a: Pose3, b: Pose3, f: (x: V3, y: V3) => void) => { for (const k of ['hips', 'chest', 'head'] as const) f(a[k].p, b[k].p); for (const s of [0, 1]) { f(a.foot[s].p, b.foot[s].p); for (const k of ['hand', 'el', 'kn', 'sh', 'hp'] as const) f(a[k][s], b[k][s]); } };
const copy = (a: Pose3, b: Pose3) => { each(a, b, (x, y) => x.copy(y)); for (const k of ['hips', 'chest', 'head'] as const) { a[k].q.copy(b[k].q); a[k].s.copy(b[k].s); } for (const s of [0, 1]) a.foot[s].q.copy(b.foot[s].q); };
/** Which way an elbow points: back on a hanging arm, down when the hand works in front, out when it goes over the head. */
function elbow(s: number, y: number, z: number, out: V3) {
  const f = Math.max(0, Math.min(1, z / 0.26)), u = Math.max(0, Math.min(1, (y - 0.42) / 0.36)), h = u * u * (3 - 2 * u), m = (a: number, b: number, c: number) => (a + (b - a) * f) * (1 - h) + c * h;
  return out.set(s * m(0.4, 0.42, 1), m(-0.15, -0.9, -0.25), m(-0.9, -0.3, -0.15));
}
export class Rig {
  /** The whole figure stands this far off its true spot, to keep a snout out of a shelf. */ private off = { x: 0, z: 0 }; /** How far each hand had to give way, in chest space: whatever it holds follows. */ give = [v(), v()];
  bones = new Float32Array(BONES * 12); chest = new THREE.Matrix4(); head = new THREE.Matrix4(); hips = new THREE.Matrix4(); hand = [new THREE.Matrix4(), new THREE.Matrix4()];
  limp = 0; low = v(); private tum: Tumble | null = null; private kind = -1; private was = -1; private falls = 0; /** The pose last shown: a tumble starts from exactly that. */ private prev = pose3(); private held = pose3(); private calm = 0;
  /** What just happened, for dust, stars and noise: strength of a landing or a knock, once each. */
  event = { thud: 0, bump: 0, x: 0, z: 0 }; private squash = 0; private squashV = 0;
  /** dx, dz: how far the character moved since the last frame. */
  update(a: Rigged, dt: number, dx = 0, dz = 0, slip = false) {
    const kind = buildOf(a), b = BUILDS[kind], o = a.anim.pose, mode = a.anim.mode; if (kind !== this.kind) { this.kind = kind; this.tum = null; this.limp = 0; }
    this.event.thud = this.event.bump = 0; this.step(a, b, dt); this.shape(a, b, A3);
    if (mode === MODE.FALL && this.was !== MODE.FALL && dt > 0) { this.tum ??= new Tumble(b); this.tum.owner = a; const l = Math.hypot(dx, dz); if (l / dt > 0.35) t1.set(dx / l, 0, dz / l); else t1.set(Math.sin(a.yaw), 0, Math.cos(a.yaw)); copy(this.held, this.prev); each(this.held, this.held, (x) => { x.x += dx; x.z += dz; }); this.tum.start(this.held, t1.clone(), Math.max(2.5, Math.min(3.9, l / dt)), slip, a.anim.seed + ++this.falls, new THREE.Vector3(Math.sin(a.yaw), 0, Math.cos(a.yaw))); this.limp = 1; this.calm = 0; }
    this.was = mode; const tu = this.tum;
    if (tu && this.limp > 0) {
      tu.step(dt, a.x, a.z); if (tu.thud) { this.calm = 0.12; this.event.thud = tu.thud; this.event.x = tu.x[HEAD * 3]; this.event.z = tu.x[HEAD * 3 + 2]; this.squashV -= 5.5 * tu.thud; tu.thud = 0; } this.calm -= dt; if (tu.bump && this.event.thud === 0 && this.calm <= 0) { this.calm = 9; this.event.bump = tu.bump; this.event.x = tu.hitX; this.event.z = tu.hitZ; tu.bump = 0; }
      if (!(mode === MODE.FALL && a.anim.tm[MODE.FALL] < 1.02)) this.limp = Math.max(0, this.limp - dt / (mode === MODE.FALL ? 0.5 : 0.25));
      // the dummy takes over across a few frames, so nothing snaps
      const go = Math.min(1, tu.t / 0.13), w = this.limp * this.limp * (3 - 2 * this.limp); tu.read(T3); if (go < 1) { each(this.held, this.held, (x) => { x.x += dx; x.z += dz; }); this.mix(T3, this.held, 1 - go * go * (3 - 2 * go)); } this.mix(A3, T3, w);
    }
    copy(this.prev, A3); const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { this.squashV += (-this.squash * 320 - this.squashV * 15) * h; this.squash += this.squashV * h; }
    if (this.limp > 0) { const s = 1 + this.squash; A3.chest.s.set(A3.chest.s.x * (1 - this.squash * 0.7), A3.chest.s.y * (1 - this.squash * 0.35), A3.chest.s.z * s); A3.head.s.y *= 1 + this.squash * 0.5; A3.head.s.x *= 1 - this.squash * 0.4; }
    void o; this.write(A3, kind);
  }
  private mix(a: Pose3, t: Pose3, w: number) { const f = (x: Frame, y: Frame) => { x.p.lerp(y.p, w); x.q.slerp(y.q, w); }; f(a.hips, t.hips); f(a.chest, t.chest); f(a.head, t.head); for (const s of [0, 1]) { f(a.foot[s], t.foot[s]); for (const k of ['hand', 'el', 'kn', 'sh', 'hp'] as const) a[k][s].lerp(t[k][s], w); a.foot[s].p.y = Math.max(0, a.foot[s].p.y); } }
  /** Lean away from whatever the face, ears or shoulders would sink into. */
  private step(a: Rigged, b: Build, dt: number) {
    const S = SPECIES[speciesOf(a)], n = S.nose ?? [-0.05, 0.2, 0.1], s = Math.sin(a.yaw), c = Math.cos(a.yaw), out = { x: 0, z: 0 }, lean = a.anim.pose[P.lean], up = (b.hip + 0.05 + rest(b).head[1] - b.hip - 0.05) * Math.max(0.6, a.anim.pose[P.squash]), y = up + n[0], w = (S.wide ?? 0.3) * b.head, own = a.anim.pose[P.fwd];
    if (own < 0.05 && this.limp === 0 && a.anim.box === 0) {
      const f = n[1] * b.head + Math.sin(lean) * 0.62 * b.ty; clear(a.x + s * f, y - Math.max(0, lean) * 0.12, a.z + c * f, n[2] * 0.8, out);
      for (const k of [1, -1]) clear(a.x + c * k * (w - 0.08) + s * f * 0.3, up, a.z - s * k * (w - 0.08) + c * f * 0.3, 0.08, out);
      for (const q of around) { if (q.id === a) continue; const dx = a.x - q.x, dz = a.z - q.z, d = Math.hypot(dx, dz), m = 0.36 * b.tx + q.r + 0.09; if (d < m && d > 1e-4) { const k = ((m - d) / d) * 0.5; out.x += dx * k; out.z += dz * k; } }
    }
    const l = Math.hypot(out.x, out.z), k = l > 0.24 ? 0.24 / l : 1, e = 1 - Math.exp(-dt * 11); this.off.x += (out.x * k - this.off.x) * e; this.off.z += (out.z * k - this.off.z) * e;
  }
  /** Hands and elbows slide over the clothes and the face instead of through them. */
  private skirt(p: V3, C: THREE.Matrix4, b: Build, S: Species, hy: number, r: number, belly: number, give?: V3) {
    t2.copy(p).applyMatrix4(m2.copy(C).invert()); const from = give ? give.copy(t2) : null;
    const push = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) => { const x = t2.x - cx, y = t2.y - cy, z = t2.z - cz, d = Math.hypot(x / rx, y / ry, z / rz); if (d >= 1) return; const k = 1 / Math.max(d, 0.05); t2.set(cx + x * k, cy + y * k, cz + z * k); };
    const f = b.belly * 0.5 + 0.13 * Math.min(1.2, belly); push(0, 0.09 * b.ty, f * 0.5, 0.235 * b.tx + r, 0.3 * b.ty + r * 0.6, 0.2 * b.tz + f * 0.55 + r);
    const h = b.head; push(0, hy, 0, 0.292 * h + r, 0.275 * h + r, 0.272 * h + r); if (S.nose) { const [ny, nz, nr] = S.nose; push(0, hy + ny * h, nz * h * 0.55, (nr + 0.03) * h + r, nr * h + r, nz * h * 0.55 + r); }
    if (from) give!.subVectors(t2, from); return p.copy(t2).applyMatrix4(C);
  }
  /** The animated pose, in world space. */
  private shape(a: Rigged, b: Build, r: Pose3) {
    const S = SPECIES[speciesOf(a)], o = a.anim.pose, sq = Math.max(0.6, o[P.squash]), wide = 1 / Math.sqrt(sq), fwd = o[P.fwd], root = this.hips.compose(t1.set(a.x + this.off.x + Math.sin(a.yaw) * fwd, a.y ?? 0, a.z + this.off.z + Math.cos(a.yaw) * fwd), qa.setFromEuler(e1.set(0, a.yaw, o[P.rootR], 'YXZ')), ONE), rq = q4().copy(qa);
    const hop = o[P.rootY], crouch = (1 - Math.min(1, sq)) * 0.35, hipY = b.hip * (sq + (1 - sq) * 0.25) - crouch * 0.2 + hop, air = Math.max(0, hop - 0.05);
    r.hips.p.set(0, hipY, 0).applyMatrix4(root); r.hips.q.copy(rq).multiply(qa.setFromEuler(e1.set(o[P.lean] * 0.25, o[P.twist] * -0.4, o[P.sway] * -0.7, 'XYZ'))); r.hips.s.set(wide, sq, wide);
    r.chest.p.set(0, hipY + 0.05 * sq, 0).applyMatrix4(root); r.chest.q.copy(rq).multiply(qa.setFromEuler(e1.set(o[P.lean], o[P.twist], o[P.sway], 'XYZ'))); r.chest.s.set(wide, sq, wide);
    const C = this.chest.compose(r.chest.p, r.chest.q, r.chest.s), hy = rest(b).head[1] - b.hip - 0.05;
    r.head.p.set(0, hy, 0.015).applyMatrix4(C); r.head.q.copy(r.chest.q).multiply(qa.setFromEuler(e1.set(o[P.headP], o[P.headY], o[P.headR], 'XYZ'))); r.head.s.set(1, 1, 1);
    const deep = b.tz > 1 ? (b.tz - 1) * 0.3 + b.belly * 0.2 : 0;
    for (const i of [0, 1]) {
      const s = i ? -1 : 1, h = i ? P.hRx : P.hLx, f = i ? P.fRx : P.fLx, fp = o[i ? P.fRp : P.fLp];
      r.sh[i].set(s * b.shoulder, 0.335 * b.ty, 0).applyMatrix4(C);
      const hx = o[h], hyy = o[h + 1], hz = o[h + 2], low = Math.max(0, 1 - Math.max(0, hyy) / 0.35), front = Math.max(0, Math.min(1, hz / 0.25)), wd = 1 + (b.tx * (1 + b.belly) - 1) * low; // a wide body needs its arms further out
      r.hand[i].set(hx * wd + s * Math.max(0, b.tx - 1) * 0.06 * low, hyy * b.ty, hz * (0.8 + 0.2 * b.arm) + deep * front * low).applyMatrix4(C);
      { // short arms stay short: a hand that is asked too far stops within reach, so sleeves and shirt are not dragged along
        const up = Math.max(0, Math.min(1, (hyy - 0.45) / 0.35)), most = 2 * SEG * b.arm * (1.36 - 0.2 * up + a.anim.haul * 0.6); t2.subVectors(r.hand[i], r.sh[i]); const l = t2.length(); if (l > most) r.hand[i].copy(r.sh[i]).addScaledVector(t2, most / l);
      }
      this.skirt(r.hand[i], C, b, S, hy, 0.062, a.anim.belly, this.give[i]);
      { // strolling hands keep off the neighbours and the shelves
        const w = a.anim.w[MODE.FREE] * (1 - a.anim.haul), q = r.hand[i], out = { x: 0, z: 0 }; if (w > 0.05) { clear(q.x, q.y, q.z, 0.07, out); for (const u of around) { if (u.id === a) continue; const dx = q.x - u.x, dz = q.z - u.z, d = Math.hypot(dx, dz), m = u.r + 0.05; if (d < m && d > 1e-4) { out.x += (dx / d) * (m - d); out.z += (dz / d) * (m - d); } } const l = Math.hypot(out.x, out.z), c = l > 0.2 ? 0.2 / l : 1; q.x += out.x * c * w; q.z += out.z * c * w; if (l > 1e-3) this.skirt(q, C, b, S, hy, 0.05, a.anim.belly); }
      }
      t2.subVectors(r.hand[i], r.sh[i]); const len = t2.length(), seg = SEG * b.arm, half = Math.min(len / 2, seg), bend = Math.sqrt(Math.max(1e-4, seg * seg - half * half));
      elbow(s, hyy, hz, t3).applyQuaternion(r.chest.q); t2.divideScalar(len || 1); t3.addScaledVector(t2, -t3.dot(t2)).normalize(); r.el[i].addVectors(r.sh[i], r.hand[i]).multiplyScalar(0.5).addScaledVector(t3, bend); this.skirt(r.el[i], C, b, S, hy, 0.05, 0);
      r.hp[i].set(s * 0.115 * b.tx, -0.06, 0).applyQuaternion(r.hips.q).add(r.hips.p);
      // a foot never comes up so high that the leg folds away to nothing: that is where knees would pop
      const F = r.foot[i], k = b.hip / 0.42, top = r.hp[i].y - (a.y ?? 0) - 0.09 - (b.hip - 0.15) * 0.42, up = o[f + 1] * (0.6 + 0.4 * k) + air + Math.max(0, fp) * 0.07, over = up - top;
      F.p.set(o[f] * b.tx, Math.max(0, over > -0.05 ? top - 0.05 * Math.exp(-(over + 0.05) / 0.05) : up), o[f + 2]).applyMatrix4(root); F.q.copy(rq).multiply(qa.setFromEuler(e1.set(fp, s * 0.12, 0, 'XYZ')));
      t1.set(0, 0.09, 0).applyQuaternion(F.q).add(F.p); t2.subVectors(t1, r.hp[i]); const ll = t2.length(), sg = (b.hip - 0.15) / 2, hf = Math.min(ll / 2, sg), bd = Math.sqrt(Math.max(1e-5, sg * sg - hf * hf)); t2.divideScalar(ll || 1); t3.set(-1, 0, 0).applyQuaternion(r.hips.q).cross(t2).addScaledVector(X.set(s, 0, 0).applyQuaternion(r.hips.q), 0.14); /* a hinge, so the knee never pops to the side when the foot swings past it */ t3.addScaledVector(t2, -t3.dot(t2)).normalize(); r.kn[i].addVectors(t1, r.hp[i]).multiplyScalar(0.5).addScaledVector(t3, bd);
    }
  }
  private write(r: Pose3, kind: number) {
    const { inv } = REST[kind], b = BUILDS[kind], out = this.bones, put = (i: number, m: THREE.Matrix4) => { const e = m.multiply(inv[i]).elements, k = i * 12; for (let row = 0; row < 3; row++) for (let c = 0; c < 4; c++) out[k + row * 4 + c] = e[c * 4 + row]; }, m = new THREE.Matrix4();
    const limb = (i: number, a: V3, c: V3, pole: V3, l: number, M?: THREE.Matrix4) => { t1.subVectors(c, a); const k = t1.length() / l, w = Math.min(1.12, Math.max(0.86, 1 / Math.sqrt(k || 1))); basis(t1, pole, qb); m.compose(a, qb, X.set(w, k, w)); M?.copy(m); put(i, m); };
    this.hips.compose(r.hips.p, r.hips.q, r.hips.s); this.chest.compose(r.chest.p, r.chest.q, r.chest.s); this.head.compose(r.head.p, r.head.q, t1.copy(r.head.s).multiplyScalar(1)); this.low.copy(r.hips.p);
    put(B.hips, m.copy(this.hips)); put(B.chest, m.copy(this.chest)); put(B.head, m.copy(this.head));
    put(B.spine, m.compose(t1.lerpVectors(r.hips.p, r.chest.p, 0.5), qa.copy(r.hips.q).slerp(r.chest.q, 0.5), t2.lerpVectors(r.hips.s, r.chest.s, 0.5)));
    for (const i of [0, 1]) {
      const s = i ? -1 : 1, a = i ? B.armR : B.armL, t = i ? B.thighR : B.thighL, seg = SEG * b.arm, sg = (b.hip - 0.15) / 2, pole = v().fromArray(POLE(s)).applyQuaternion(r.chest.q);
      { t2.subVectors(r.hand[i], r.sh[i]).normalize(); t3.subVectors(r.el[i], r.sh[i]); t3.addScaledVector(t2, -t3.dot(t2)); const k = Math.min(1, t3.length() / 0.05); pole.normalize().multiplyScalar(1 - k * 0.8).addScaledVector(t3.normalize(), k); }
      limb(a, r.sh[i], r.el[i], pole, seg); limb(a + 1, r.el[i], r.hand[i], pole, seg); t2.subVectors(r.hand[i], r.el[i]).normalize().multiplyScalar(seg).add(r.hand[i]); limb(a + 2, r.hand[i], t2, pole, seg, this.hand[i]);
      const side = v().set(-1, 0, 0).applyQuaternion(r.hips.q), hinge = (a: V3, c: V3) => v().crossVectors(side, v().subVectors(c, a)); t3.set(0, 0.09, 0).applyQuaternion(r.foot[i].q).add(r.foot[i].p); const ank = t3.clone(); limb(t, r.hp[i], r.kn[i], hinge(r.hp[i], r.kn[i]), sg); limb(t + 1, r.kn[i], ank, hinge(r.kn[i], ank), sg); // about the hip axis: a shin kicked up behind must not spin round
      put(t + 2, m.compose(r.foot[i].p, r.foot[i].q, ONE));
    }
  }
}
