// Every animation is a function that fills a pose (a flat list of numbers).
// Poses blend by weighted average, so any action can melt into any other.
import { MODE } from '../shared/motion.ts';

export const P = {
  rootY: 0, rootP: 1, rootR: 2, lean: 3, sway: 4, twist: 5, headP: 6, headY: 7, headR: 8, squash: 9,
  hLx: 10, hLy: 11, hLz: 12, hRx: 13, hRy: 14, hRz: 15, fLx: 16, fLy: 17, fLz: 18, fRx: 19, fRy: 20, fRz: 21,
  fLp: 22, fRp: 23, eye: 24, mouth: 25, browY: 26, browT: 27, phone: 28, gazeX: 29, gazeY: 30, cheek: 31,
} as const;
export const PN = 32;
export type Pose = Float32Array;

const REST = new Float32Array(PN);
REST[P.squash] = 1; REST[P.eye] = 1;
REST[P.hLx] = 0.33; REST[P.hLy] = 0.04; REST[P.hLz] = 0.05;
REST[P.hRx] = -0.33; REST[P.hRy] = 0.04; REST[P.hRz] = 0.05;
REST[P.fLx] = 0.115; REST[P.fRx] = -0.115; REST[P.fLz] = REST[P.fRz] = 0.02;

const { sin, cos, PI, abs, min, max, exp } = Math;
const TAU = PI * 2;
const clamp = (x: number, a = 0, b = 1) => min(b, max(a, x));
const smooth = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x); };
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const outBack = (x: number) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;
const outCubic = (x: number) => 1 - (1 - x) ** 3;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Distance covered by one full left+right cycle. Phase advances by distance, so feet never skate. */
export const cycleLength = (speed: number) => mix(1.0, 1.75, smooth((speed - 2.2) / 1.7));

interface Ctx { t: number; tm: number; phase: number; speed: number; seed: number }
type Clip = (o: Pose, c: Ctx) => void;

function foot(o: Pose, x: number, y: number, z: number, p: number, u: number, stance: number, A: number, lift: number, a: number) {
  u -= Math.floor(u);
  if (u < stance) {
    const k = u / stance;
    o[z] = 0.02 + A * (1 - 2 * k) * a; o[y] = 0;
    o[p] = a * (mix(-0.35, 0, smooth(k / 0.2)) + 0.55 * smooth((k - 0.75) / 0.25)); // heel strike, roll, toe-off
  } else {
    const v = (u - stance) / (1 - stance);
    o[z] = 0.02 + A * (-1 + 2 * smooth(v)) * a;
    o[y] = lift * sin(PI * v) ** 0.9 * a;
    o[p] = a * mix(0.7, -0.35, smooth(v));
  }
  o[x] *= 1 - 0.25 * a;
}
const loco: Clip = (o, c) => {
  const a = smooth(c.speed / 1.3), r = smooth((c.speed - 2.4) / 1.4), ph = c.phase, w = TAU * ph;
  const stance = mix(0.58, 0.4, r), A = (cycleLength(c.speed) * stance) / 2;
  foot(o, P.fLx, P.fLy, P.fLz, P.fLp, ph, stance, A, mix(0.1, 0.24, r), a);
  foot(o, P.fRx, P.fRy, P.fRz, P.fRp, ph + 0.5, stance, A, mix(0.1, 0.24, r), a);
  const br = sin(c.t * 2.5 + c.seed) * (1 - a);
  o[P.rootY] = a * (mix(0.026, 0.055, r) * -cos(2 * w - 0.5) - 0.012);
  o[P.squash] = 1 + 0.012 * br + a * mix(0.02, 0.045, r) * -cos(2 * w - 1.1);
  o[P.sway] = a * mix(0.085, 0.05, r) * -sin(w + 0.35);
  o[P.twist] = a * mix(0.16, 0.26, r) * -cos(w);
  o[P.lean] = a * mix(0.05, 0.3, r) + 0.01 * br;
  o[P.headR] = a * 0.075 * sin(w - 0.25); o[P.headY] = -o[P.twist] * 0.7;
  o[P.headP] = -a * mix(0.02, 0.2, r) + a * 0.04 * cos(2 * w - 1.6) + 0.02 * br;
  const sw = cos(w - 0.2), k = a * mix(0.2, 0.3, r);
  o[P.hLz] += -sw * k + r * 0.06; o[P.hRz] += sw * k + r * 0.06;
  o[P.hLy] += a * (0.05 * sw * sw) + r * 0.2 + 0.008 * br; o[P.hRy] += a * (0.05 * sw * sw) + r * 0.2 + 0.008 * br;
  o[P.hLx] += r * 0.06; o[P.hRx] -= r * 0.06;
  o[P.gazeX] = (1 - a) * 0.8 * sin(c.t * 0.6 + c.seed * 3) ** 3;
  o[P.headY] += (1 - a) * 0.22 * sin(c.t * 0.6 + c.seed * 3 - 0.3) ** 3;
  o[P.mouth] = r * 0.5; o[P.browY] = r * 0.4;
};
const look: Clip = (o, c) => {
  const pan = sin(c.tm * 1.3 + c.seed), s = smooth(c.tm / 0.35);
  o[P.lean] = 0.2 + 0.03 * sin(c.tm * 1.9); o[P.headP] = 0.1; o[P.headY] = 0.32 * pan; o[P.gazeX] = pan;
  o[P.headR] = 0.1 * sin(c.tm * 0.8 + c.seed);
  o[P.hRx] = -0.05; o[P.hRy] = 0.44 + 0.012 * sin(c.tm * 9) * s; o[P.hRz] = 0.27;
  o[P.hLx] = 0.12; o[P.hLy] = 0.2; o[P.hLz] = 0.26;
  o[P.browY] = 0.5; o[P.browT] = -0.2;
};
const scratch: Clip = (o, c) => {
  const f = sin(c.tm * 21) * smooth(sin(c.tm * 1.7) * 2 + 1);
  o[P.hRx] = -0.23 + 0.02 * f; o[P.hRy] = 0.95 + 0.035 * f; o[P.hRz] = 0.02;
  o[P.headR] = 0.2 + 0.025 * f; o[P.headP] = 0.05; o[P.sway] = 0.05; o[P.gazeY] = 0.8; o[P.gazeX] = -0.4;
  o[P.squash] = 1 + 0.008 * f; o[P.browT] = 0.3; o[P.mouth] = 0.12; o[P.twist] = 0.08 * sin(c.tm * 0.9);
};
const phone: Clip = (o, c) => {
  const nod = sin(c.tm * 1.1 + c.seed), tap = max(0, sin(c.tm * 11)) * smooth(sin(c.tm * 1.4) * 3);
  o[P.hRx] = -0.07; o[P.hRy] = 0.36; o[P.hRz] = 0.34; o[P.hLx] = 0.05; o[P.hLy] = 0.33 + 0.02 * tap; o[P.hLz] = 0.31;
  o[P.headP] = 0.42 + 0.03 * nod; o[P.lean] = 0.07; o[P.phone] = 1; o[P.gazeY] = -0.6; o[P.eye] = 0.75;
  o[P.sway] = 0.03 * nod; o[P.mouth] = 0.3 * smooth(sin(c.tm * 0.7 + c.seed) * 4 - 2.5);
};
const daze: Clip = (o, c) => {
  const s = sin(c.tm * 1.25 + c.seed), q = sin(c.tm * 1.25 + c.seed - 0.7);
  o[P.sway] = 0.13 * s; o[P.lean] = -0.05; o[P.headR] = 0.2 * q; o[P.headP] = -0.12; o[P.eye] = 0.5; o[P.mouth] = 0.45;
  o[P.hLz] = 0.12 + 0.05 * q; o[P.hRz] = 0.12 - 0.05 * q; o[P.hLx] = 0.3 + 0.05 * s; o[P.hRx] = -0.3 + 0.05 * s; o[P.gazeY] = 0.5;
  o[P.rootR] = 0.03 * s;
};
const work: Clip = (o, c) => {
  const f = sin(c.tm * 16), peek = sin(c.tm * 2.6), snap = peek > 0.35 ? 1 : peek < -0.35 ? -1 : 0;
  o[P.lean] = 0.34; o[P.squash] = 0.95 + 0.015 * f;
  o[P.hLx] = 0.13; o[P.hRx] = -0.13; o[P.hLy] = 0.3 + 0.07 * f; o[P.hRy] = 0.3 - 0.07 * f; o[P.hLz] = 0.42 + 0.04 * f; o[P.hRz] = 0.42 - 0.04 * f;
  o[P.headY] = snap * 0.75; o[P.gazeX] = snap; o[P.headP] = -0.12; o[P.browY] = 0.7; o[P.browT] = 0.35; o[P.sway] = 0.02 * f;
};
const push: Clip = (o, c) => {
  const wind = smooth(c.tm / 0.13) * (1 - smooth((c.tm - 0.13) / 0.06)), hit = smooth((c.tm - 0.13) / 0.07) * (1 - smooth((c.tm - 0.34) / 0.36));
  o[P.lean] = -0.24 * wind + 0.42 * hit; o[P.squash] = 1 - 0.1 * wind + 0.08 * hit;
  o[P.hLx] = 0.33 - 0.17 * (wind + hit); o[P.hRx] = -0.33 + 0.17 * (wind + hit);
  o[P.hLy] = o[P.hRy] = 0.04 + 0.32 * (wind + hit); o[P.hLz] = o[P.hRz] = 0.05 + 0.08 * wind + 0.5 * hit;
  o[P.fLz] = 0.02 + 0.2 * hit; o[P.fRz] = 0.02 - 0.16 * hit; o[P.fRp] = 0.4 * hit;
  o[P.headP] = 0.1 * wind - 0.22 * hit; o[P.browT] = -0.8; o[P.mouth] = 0.5 * hit; o[P.browY] = -0.3;
};
const whistle: Clip = (o, c) => {
  const up = outBack(span(c.tm, 0, 0.16)), blow = smooth((c.tm - 0.12) / 0.08), tr = sin(c.tm * 48) * blow;
  o[P.hRx] = mix(-0.33, -0.05, up); o[P.hRy] = mix(0.04, 0.62, up); o[P.hRz] = mix(0.05, 0.33, up);
  o[P.hLx] = mix(0.33, 0.13, blow); o[P.hLy] = mix(0.04, 0.44, blow); o[P.hLz] = mix(0.05, 0.62, blow);
  o[P.lean] = -0.12 * (1 - blow) + 0.16 * blow; o[P.cheek] = blow * (1 + 0.15 * tr); o[P.squash] = 1 + 0.05 * blow + 0.01 * tr;
  o[P.browT] = -0.7; o[P.eye] = 1 - 0.45 * blow; o[P.headP] = -0.08 * blow; o[P.fLz] = 0.16 * blow; o[P.fRz] = -0.1 * blow;
};
const fall: Clip = (o, c) => {
  const t = c.tm, tip = span(t, 0, 0.3) ** 2, up = smooth((t - 1.18) / 0.42), down = tip * (1 - up);
  const b = t > 0.3 && t < 0.75 ? abs(sin(((t - 0.3) / 0.45) * TAU)) * exp(-(t - 0.3) * 7) : 0; // two small bounces
  o[P.rootP] = 1.5 * down; o[P.rootY] = 0.17 * down + 0.17 * b + 0.12 * sin(PI * span(t, 0, 0.3));
  o[P.squash] = 1 - 0.12 * smooth((t - 1.05) / 0.15) * (1 - smooth((t - 1.35) / 0.25)) + 0.05 * b;
  const fl = sin(t * 26) * (1 - smooth((t - 0.2) / 0.2)), kick = sin(t * 13) * smooth((t - 0.4) / 0.1) * (1 - smooth((t - 1) / 0.15));
  o[P.hLx] = 0.33 + 0.05 * down; o[P.hRx] = -o[P.hLx]; o[P.hLy] = mix(0.04, 0.8, down) + 0.1 * fl; o[P.hRy] = mix(0.04, 0.8, down) - 0.1 * fl;
  o[P.hLz] = mix(0.05, 0.12, down); o[P.hRz] = o[P.hLz];
  o[P.fLz] = 0.02 - down * (0.1 + 0.13 * max(0, kick)); o[P.fRz] = 0.02 - down * (0.1 + 0.13 * max(0, -kick));
  o[P.fLp] = 0.9 * down; o[P.fRp] = 0.9 * down; o[P.headP] = -0.75 * down * smooth((t - 0.3) / 0.2); o[P.headR] = 0.1 * kick;
  o[P.eye] = t < 0.5 ? 1.25 : 0.5 + 0.5 * up; o[P.mouth] = 0.9 * (1 - smooth((t - 0.5) / 0.4)); o[P.browY] = 0.8 * (1 - up); o[P.browT] = 0.6;
};
const caught: Clip = (o, c) => {
  const j = outCubic(span(c.tm, 0, 0.14)), hop = sin(PI * span(c.tm, 0, 0.34)), tr = sin(c.tm * 38) * 0.012;
  o[P.rootY] = 0.16 * hop; o[P.squash] = 1 + 0.12 * hop - 0.08 * sin(PI * span(c.tm, 0.34, 0.55));
  o[P.hLx] = 0.33 + tr; o[P.hRx] = -0.33 + tr; o[P.hLy] = o[P.hRy] = mix(0.04, 0.98, j) + tr; o[P.hLz] = o[P.hRz] = 0.06;
  o[P.eye] = 1.35; o[P.mouth] = 0.8; o[P.browY] = 1; o[P.browT] = 0.6; o[P.lean] = -0.1; o[P.sway] = tr; o[P.headP] = -0.05;
  o[P.fLy] = 0.03 * hop; o[P.fRy] = 0.03 * hop;
};
const scolded: Clip = (o, c) => {
  const n = max(0, sin(c.tm * 3.4)) ** 3;
  o[P.lean] = 0.2 + 0.08 * n; o[P.headP] = 0.45 + 0.15 * n; o[P.squash] = 0.92; o[P.browT] = 0.9; o[P.browY] = 0.4; o[P.eye] = 0.7; o[P.gazeY] = -0.7;
  o[P.hLx] = 0.05; o[P.hRx] = -0.05; o[P.hLy] = o[P.hRy] = 0.0; o[P.hLz] = o[P.hRz] = 0.28; o[P.sway] = 0.03 * sin(c.tm * 1.7);
};
const angry: Clip = (o, c) => {
  const s = sin(c.tm * 12), st = max(0, sin(c.tm * 6));
  o[P.lean] = 0.15 + 0.05 * s; o[P.hRx] = -0.3; o[P.hRy] = 0.82 + 0.1 * s; o[P.hRz] = 0.22 + 0.06 * s; o[P.hLx] = 0.3; o[P.hLy] = 0.12; o[P.hLz] = 0.0;
  o[P.fLy] = 0.09 * st; o[P.fLp] = -0.3 * st; o[P.squash] = 1 - 0.02 * s; o[P.browT] = -1; o[P.browY] = -0.4;
  o[P.mouth] = 0.35 + 0.35 * abs(sin(c.tm * 9.5)); o[P.headR] = 0.09 * sin(c.tm * 7); o[P.headP] = -0.05; o[P.cheek] = 0.25;
};
const dance: Clip = (o, c) => {
  const b = c.tm * TAU, s = sin(b), beat = abs(cos(b)), bar = sin(b / 2);
  o[P.rootY] = 0.07 * (1 - beat); o[P.squash] = 1 + 0.07 * (1 - beat) - 0.05 * beat;
  o[P.sway] = 0.16 * s; o[P.twist] = 0.35 * bar; o[P.headR] = -0.16 * s; o[P.headY] = -0.2 * bar;
  o[P.hLx] = 0.34; o[P.hRx] = -0.34; o[P.hLy] = 0.55 + 0.38 * s; o[P.hRy] = 0.55 - 0.38 * s; o[P.hLz] = o[P.hRz] = 0.14;
  o[P.fLy] = 0.09 * max(0, s); o[P.fRy] = 0.09 * max(0, -s); o[P.mouth] = 0.55; o[P.browY] = 0.6;
};

const CLIPS: Record<number, Clip> = {
  [MODE.FREE]: loco, [MODE.LOOK]: look, [MODE.SCRATCH]: scratch, [MODE.PHONE]: phone, [MODE.DAZE]: daze, [MODE.WORK]: work,
  [MODE.FALL]: fall, [MODE.PUSH]: push, [MODE.WHISTLE]: whistle, [MODE.SCOLDED]: scolded, [MODE.CAUGHT]: caught, [MODE.ANGRY]: angry, [MODE.DANCE]: dance,
};
const N_CLIPS = 13;
/** Seconds for a new action to take over. Hits are quick, attitudes are lazy. */
const FADE: Record<number, number> = { [MODE.FALL]: 0.03, [MODE.PUSH]: 0.035, [MODE.WHISTLE]: 0.035, [MODE.CAUGHT]: 0.03 };
const tmp = new Float32Array(PN);

/** Per-character animation state: clip weights plus springs for the loose parts. */
export class Animator {
  pose = new Float32Array(REST);
  w = new Float32Array(N_CLIPS);
  tm = new Float32Array(N_CLIPS);
  mode = 0;
  phase: number; seed: number;
  speed = 0; vx = 0; vz = 0; t = 0; blink = 2;
  lean = 0; leanV = 0; sway = 0; swayV = 0; headLag = 0; headLagV = 0; sq = 0; sqV = 0; yawPrev = 0;
  constructor(seed: number) { this.seed = seed; this.phase = seed % 1; this.w[0] = 1; }

  /** dx, dz: how far the character moved on screen this frame. */
  update(dt: number, mode: number, dx: number, dz: number, yaw: number): Pose {
    dt = min(dt, 0.1);
    if (dt <= 0) return this.pose;
    this.t += dt;
    const vx = dx / dt, vz = dz / dt, k = 1 - exp(-dt * 16);
    const ox = this.vx, oz = this.vz;
    this.vx += (vx - this.vx) * k; this.vz += (vz - this.vz) * k;
    this.speed = Math.hypot(this.vx, this.vz);
    this.phase += Math.hypot(dx, dz) / cycleLength(this.speed);
    if (mode !== this.mode) { this.mode = mode; this.tm[mode] = 0; }
    const f = 1 - exp(-dt / (FADE[mode] ?? 0.075));
    let sum = 0;
    for (let i = 0; i < N_CLIPS; i++) {
      this.w[i] += ((i === mode ? 1 : 0) - this.w[i]) * f;
      if (this.w[i] < 0.002 && i !== mode) this.w[i] = 0;
      this.tm[i] += dt; sum += this.w[i];
    }
    const o = this.pose; o.fill(0);
    for (let i = 0; i < N_CLIPS; i++) {
      if (!this.w[i]) continue;
      tmp.set(REST);
      CLIPS[i](tmp, { t: this.t, tm: this.tm[i], phase: this.phase, speed: this.speed, seed: this.seed });
      const w = this.w[i] / sum;
      for (let j = 0; j < PN; j++) o[j] += tmp[j] * w;
    }
    // Loose parts: the body tips against acceleration and the head trails behind.
    const c = cos(yaw), s = sin(yaw), ax = (this.vx - ox) / dt, az = (this.vz - oz) / dt;
    const fwd = clamp(ax * s + az * c, -14, 14), side = clamp(ax * c - az * s, -14, 14);
    let turn = yaw - this.yawPrev; turn -= TAU * Math.round(turn / TAU); this.yawPrev = yaw;
    const n = Math.ceil(dt / 0.008), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.leanV += ((fwd * 0.017 - this.lean) * 170 - this.leanV * 13) * h; this.lean += this.leanV * h;
      this.swayV += ((-side * 0.013 - this.sway) * 170 - this.swayV * 13) * h; this.sway += this.swayV * h;
      this.headLagV += ((-clamp(turn / dt, -8, 8) * 0.045 - this.headLag) * 130 - this.headLagV * 14) * h; this.headLag += this.headLagV * h;
      this.sqV += ((-abs(fwd) * 0.0045 - this.sq) * 260 - this.sqV * 15) * h; this.sq += this.sqV * h;
    }
    o[P.lean] += this.lean; o[P.sway] += this.sway; o[P.headY] += this.headLag; o[P.headP] -= this.lean * 0.7; o[P.headR] -= this.sway * 0.6;
    o[P.squash] += this.sq;
    this.blink -= dt;
    if (this.blink < 0) this.blink = 2 + ((this.t * 7.13 + this.seed * 5) % 3);
    if (this.blink < 0.13) o[P.eye] *= abs(this.blink - 0.065) / 0.065;
    return o;
  }
}
