// Every animation is a function that fills a pose (a flat list of numbers).
// Poses blend by weighted average, so any action can melt into any other.
import { MODE } from '../shared/motion.ts';

export const P = {
  rootY: 0, rootP: 1, rootR: 2, lean: 3, sway: 4, twist: 5, headP: 6, headY: 7, headR: 8, squash: 9,
  hLx: 10, hLy: 11, hLz: 12, hRx: 13, hRy: 14, hRz: 15, fLx: 16, fLy: 17, fLz: 18, fRx: 19, fRy: 20, fRz: 21,
  fLp: 22, fRp: 23, eye: 24, mouth: 25, browY: 26, browT: 27, phone: 28, gazeX: 29, gazeY: 30, cheek: 31,
  tool: 32, toolX: 33, toolY: 34, toolZ: 35, fwd: 36, handR: 37, sit: 38,
} as const;
export const PN = 39;
export type Pose = Float32Array;

const REST = new Float32Array(PN);
REST[P.squash] = 1; REST[P.eye] = 1;
/** Where a hand hangs when nobody thinks about it: beside the hip, on a nearly straight arm. */
const HX = 0.28, HY = -0.035, HZ = 0.035, FX = 0.125;
REST[P.hLx] = HX; REST[P.hLy] = HY; REST[P.hLz] = HZ;
REST[P.hRx] = -HX; REST[P.hRy] = HY; REST[P.hRz] = HZ;
REST[P.fLx] = FX; REST[P.fRx] = -FX; REST[P.fLz] = REST[P.fRz] = 0.02;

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
const hands = (o: Pose, lx: number, ly: number, lz: number, rx: number, ry: number, rz: number) => { o[P.hLx] = lx; o[P.hLy] = ly; o[P.hLz] = lz; o[P.hRx] = rx; o[P.hRy] = ry; o[P.hRz] = rz; };
const loco: Clip = (o, c) => {
  const a = smooth(c.speed / 1.3), r = smooth((c.speed - 2.4) / 1.4), ph = c.phase, w = TAU * ph;
  const stance = mix(0.58, 0.4, r), A = (cycleLength(c.speed) * stance) / 2;
  foot(o, P.fLx, P.fLy, P.fLz, P.fLp, ph, stance, A, mix(0.1, 0.21, r), a);
  foot(o, P.fRx, P.fRy, P.fRz, P.fRp, ph + 0.5, stance, A, mix(0.1, 0.21, r), a);
  const br = sin(c.t * 2.5 + c.seed) * (1 - a);
  o[P.rootY] = a * (mix(0.026, 0.055, r) * -cos(2 * w - 0.5) - 0.012);
  o[P.squash] = 1 + 0.012 * br + a * mix(0.02, 0.045, r) * -cos(2 * w - 1.1);
  o[P.sway] = a * mix(0.085, 0.05, r) * -sin(w + 0.35);
  o[P.twist] = a * mix(0.16, 0.26, r) * -cos(w);
  o[P.lean] = a * mix(0.05, 0.3, r) + 0.01 * br;
  o[P.headR] = a * 0.075 * sin(w - 0.25); o[P.headY] = -o[P.twist] * 0.7;
  o[P.headP] = -a * mix(0.02, 0.2, r) + a * 0.04 * cos(2 * w - 1.6) + 0.02 * br;
  // arms swing like pendulums on a stroll and pump at bent elbows on a run
  const sw = cos(w - 0.2), k = a * mix(0.19, 0.27, r), up = a * 0.07 * sw * sw * (1 - r);
  o[P.hLz] += -sw * k + a * 0.02 + r * 0.08; o[P.hRz] += sw * k + a * 0.02 + r * 0.08;
  o[P.hLy] += up + r * (0.25 - 0.11 * sw) + 0.008 * br; o[P.hRy] += up + r * (0.25 + 0.11 * sw) + 0.008 * br;
  o[P.hLx] -= r * 0.02 * (1 - sw); o[P.hRx] += r * 0.02 * (1 + sw);
  // standing: the weight goes from one leg to the other, the free foot rests, now and then the hands meet in front
  const st = 1 - a, W = Math.tanh(2.4 * sin(c.t * 0.45 + c.seed * 5)), L = max(0, W) * st, R = max(0, -W) * st, cl = smooth(sin(c.t * 0.23 + c.seed * 9) * 3 - 1.7) * st;
  o[P.sway] += 0.05 * W * st; o[P.headR] -= 0.045 * W * st; o[P.twist] += 0.06 * W * st;
  o[P.fLz] += 0.055 * L; o[P.fLx] += 0.02 * L; o[P.fRz] += 0.055 * R; o[P.fRx] -= 0.02 * R;
  o[P.hLx] = mix(o[P.hLx], 0.045, cl); o[P.hLy] = mix(o[P.hLy], 0.03, cl); o[P.hLz] = mix(o[P.hLz], 0.3, cl); o[P.hRx] = mix(o[P.hRx], -0.045, cl); o[P.hRy] = mix(o[P.hRy], 0.045, cl); o[P.hRz] = mix(o[P.hRz], 0.3, cl);
  o[P.gazeX] = (1 - a) * 0.8 * sin(c.t * 0.6 + c.seed * 3) ** 3;
  o[P.headY] += (1 - a) * 0.22 * sin(c.t * 0.6 + c.seed * 3 - 0.3) ** 3;
  o[P.mouth] = r * 0.5; o[P.browY] = r * 0.4;
};
const look: Clip = (o, c) => { // hand on the chin, the other arm under its elbow
  const pan = sin(c.tm * 1.3 + c.seed), s = smooth(c.tm / 0.35);
  o[P.lean] = 0.12 + 0.02 * sin(c.tm * 1.9); o[P.headP] = 0.08; o[P.headY] = 0.3 * pan; o[P.gazeX] = pan;
  o[P.headR] = 0.09 + 0.05 * sin(c.tm * 0.8 + c.seed);
  o[P.hRx] = -0.06; o[P.hRy] = 0.36 + 0.01 * sin(c.tm * 7) * s; o[P.hRz] = 0.3;
  o[P.hLx] = -0.07; o[P.hLy] = 0.12; o[P.hLz] = 0.27; o[P.fLz] = 0.07; o[P.sway] = 0.04;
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
const daze: Clip = (o, c) => { // arms gone limp, head on one side, slowly tipping
  const s = sin(c.tm * 1.25 + c.seed), q = sin(c.tm * 1.25 + c.seed - 0.7);
  o[P.sway] = 0.085 * s; o[P.lean] = 0.06; o[P.headR] = 0.2 + 0.08 * q; o[P.headP] = -0.06; o[P.eye] = 0.5; o[P.mouth] = 0.4; o[P.squash] = 0.975;
  o[P.hLz] = 0.08 + 0.04 * q; o[P.hRz] = 0.08 - 0.04 * q; o[P.gazeY] = 0.5; o[P.fLz] = 0.06;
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
  o[P.hRx] = mix(-HX, -0.05, up); o[P.hRy] = mix(HY, 0.62, up); o[P.hRz] = mix(HZ, 0.33, up);
  o[P.hLx] = mix(HX, 0.13, blow); o[P.hLy] = mix(HY, 0.44, blow); o[P.hLz] = mix(HZ, 0.62, blow);
  o[P.lean] = -0.12 * (1 - blow) + 0.16 * blow; o[P.cheek] = blow * (1 + 0.15 * tr); o[P.squash] = 1 + 0.05 * blow + 0.01 * tr;
  o[P.browT] = -0.7; o[P.eye] = 1 - 0.45 * blow; o[P.headP] = -0.08 * blow; o[P.fLz] = 0.16 * blow; o[P.fRz] = -0.1 * blow;
};
/** The tumble itself is physics (rig.ts). This is the face, and getting back up: knees first, a push off the floor, a dizzy wobble. */
const fall: Clip = (o, c) => {
  const t = c.tm, up = smooth((t - 1.18) / 0.5), low = smooth((t - 0.2) / 0.5) * (1 - up), dizzy = smooth((t - 0.55) / 0.2) * (1 - smooth((t - 1.65) / 0.4));
  o[P.squash] = 1 - 0.36 * low; o[P.lean] = 0.85 * low * (1 - 0.3 * up); o[P.headP] = -0.45 * low + 0.1 * dizzy;
  hands(o, mix(HX, 0.2, low), mix(HY, 0.0, low), mix(HZ, 0.4, low), mix(-HX, -0.2, low), mix(HY, 0.0, low), mix(HZ, 0.4, low));
  o[P.fLz] = 0.02 + 0.13 * low; o[P.fRz] = 0.02 - 0.16 * low; o[P.fRp] = 0.7 * low; o[P.fLx] = FX + 0.05 * low; o[P.fRx] = -FX - 0.05 * low;
  o[P.headR] = 0.2 * sin(t * 9) * dizzy; o[P.sway] = 0.07 * sin(t * 9 - 0.8) * dizzy;
  o[P.eye] = t < 0.4 ? 1.35 : mix(0.35, 1, smooth((t - 1.2) / 0.3)); o[P.mouth] = t < 0.4 ? 1 : 0.55 * (1 - smooth((t - 1.3) / 0.4)); o[P.browY] = t < 0.45 ? 1 : 0.3; o[P.browT] = 0.8 * (1 - smooth((t - 1.5) / 0.3)); o[P.gazeX] = 0.8 * sin(t * 11) * dizzy; o[P.gazeY] = 0.8 * cos(t * 11) * dizzy;
};
const caught: Clip = (o, c) => {
  const j = outCubic(span(c.tm, 0, 0.14)), hop = sin(PI * span(c.tm, 0, 0.34)), tr = sin(c.tm * 38) * 0.012;
  o[P.rootY] = 0.16 * hop; o[P.squash] = 1 + 0.12 * hop - 0.08 * sin(PI * span(c.tm, 0.34, 0.55));
  o[P.hLx] = 0.4 + tr; o[P.hRx] = -0.4 + tr; o[P.hLy] = o[P.hRy] = mix(HY, 0.98, j) + tr; o[P.hLz] = o[P.hRz] = 0.06;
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

// ---- mischief and manners ----
/** Smooth path through key values at given times. */
const keys = (t: number, k: [number, number][]) => { let i = 0; while (i < k.length - 1 && t > k[i + 1][0]) i++; if (i >= k.length - 1) return k[k.length - 1][1]; return mix(k[i][1], k[i + 1][1], smooth(span(t, k[i][0], k[i + 1][0]))); };
/** Guilty glance: head whips to one side, holds, whips to the other. */
const sneak = (o: Pose, t: number, amt = 0.75) => { const s = Math.tanh(sin(t * 2.4) * 5); o[P.headY] = s * amt; o[P.gazeX] = s; o[P.browY] = 0.6; o[P.browT] = 0.4; };
const tool = (o: Pose, k: number, x: number, y: number, z: number) => { o[P.tool] = k; o[P.toolX] = x; o[P.toolY] = y; o[P.toolZ] = z; };

const grab: Clip = (o, c) => {
  const t = c.tm % 1.7, reach = keys(t, [[0, 0], [0.38, 1], [0.6, 1], [0.95, 0]]), have = smooth((t - 0.45) / 0.08), stuff = smooth((t - 0.95) / 0.45), pat = smooth((t - 1.35) / 0.1) * abs(sin((t - 1.35) * 22));
  const z = mix(mix(0.2, 0.52, reach), 0.27, stuff), y = mix(mix(0.2, 0.36, reach), 0.1, stuff) + 0.16 * sin(PI * span(t, 0.55, 1));
  hands(o, 0.13, y - 0.02 + 0.03 * pat, z, -0.13, y - 0.02 - 0.03 * pat, z);
  tool(o, have * (1 - smooth((t - 1.18) / 0.14)), 0, y + 0.03, z + 0.05);
  o[P.lean] = 0.1 + 0.3 * reach - 0.12 * stuff; o[P.squash] = 1 + 0.05 * reach - 0.07 * stuff + 0.02 * pat; o[P.twist] = 0.12 * sin(c.tm * 4);
  o[P.fLp] = 0.3 * reach; o[P.fRp] = 0.3 * reach; o[P.rootY] = 0.04 * reach; sneak(o, c.tm, 0.7); o[P.headP] = 0.12 * stuff; o[P.mouth] = 0.25 * stuff;
};
const stash: Clip = (o, c) => {
  const t = c.tm, out = smooth(t / 0.35), push = smooth((t - 0.5) / 0.25), wig = sin(t * 30) * push * (1 - smooth((t - 1.05) / 0.12));
  const z = mix(0.26, 0.56, push), y = mix(0.08, 0.36, out) + 0.1 * push;
  hands(o, 0.13, y + 0.02 * wig, z, -0.13, y - 0.02 * wig, z); tool(o, out * (1 - smooth((t - 1.0) / 0.12)), 0.02 * wig, y + 0.04, z + 0.05);
  o[P.lean] = 0.06 + 0.34 * push; o[P.fLz] = 0.02 - 0.2 * push; o[P.fRz] = 0.02 + 0.14 * push; o[P.squash] = 1 - 0.05 * push + 0.015 * wig; o[P.browT] = -0.5 * push; o[P.mouth] = 0.3 * push; o[P.headP] = -0.1 * push; o[P.headY] = 0.3 * sin(t * 5) * (1 - push);
};
const crabs: Clip = (o, c) => {
  const T = 1.3, t = (c.tm / T) % 1, dip = keys(t, [[0, 0], [0.22, 1], [0.42, 1], [0.6, 0], [1, 0]]), toss = keys(t, [[0, 0], [0.42, 0], [0.62, 1], [0.78, 0.9], [1, 0]]), wrig = sin(c.tm * 34) * (1 - toss) * dip;
  o[P.hRx] = -0.12 - 0.16 * toss + 0.015 * wrig; o[P.hRy] = mix(mix(0.32, 0.1, dip), 0.92, toss); o[P.hRz] = mix(mix(0.3, 0.55, dip), -0.22, toss);
  o[P.hLx] = 0.2; o[P.hLy] = 0.3; o[P.hLz] = 0.4;
  tool(o, smooth((t - 0.3) / 0.06) * (1 - smooth((t - 0.6) / 0.05)), o[P.hRx], o[P.hRy] + 0.1, o[P.hRz] + 0.03);
  o[P.lean] = 0.12 + 0.36 * dip - 0.16 * toss; o[P.twist] = 0.25 * dip - 0.5 * toss; o[P.fLp] = 0.5 * dip; o[P.fRp] = 0.5 * dip; o[P.rootY] = 0.05 * dip; o[P.squash] = 1 + 0.05 * toss - 0.03 * dip;
  o[P.headP] = 0.2 * dip; o[P.headY] = -0.55 * toss; o[P.gazeX] = -toss; o[P.browY] = 0.6; o[P.mouth] = 0.2 + 0.4 * toss; o[P.eye] = 1 + 0.12 * dip;
};
const tags: Clip = (o, c) => {
  const T = 0.62, n = Math.floor(c.tm / T), t = (c.tm / T) % 1, hit = keys(t, [[0, 0], [0.35, -0.35], [0.5, 1], [0.66, 0.9], [1, 0]]), hx = ((n % 3) - 1) * 0.16, px = (((n + 2) % 3) - 1) * 0.16, mv = smooth(t / 0.4), x = mix(px, hx, mv);
  o[P.hRx] = -0.08 + x; o[P.hRy] = 0.42 + ((n % 2) * 0.16 - 0.05) * mv; o[P.hRz] = 0.34 + 0.2 * hit; o[P.hLx] = 0.2 + x * 0.6; o[P.hLy] = 0.36; o[P.hLz] = 0.42;
  tool(o, 1, o[P.hRx], o[P.hRy] + 0.03, o[P.hRz] + 0.07);
  o[P.lean] = 0.14 + 0.06 * hit; o[P.twist] = x * 1.2; o[P.sway] = -x * 0.4; o[P.squash] = 1 - 0.025 * max(0, hit); o[P.browT] = -0.3; o[P.headP] = 0.02;
  const pk = smooth(sin(c.tm * 1.9) * 5 - 3); o[P.headY] = pk * 0.9 + x; o[P.gazeX] = pk; o[P.mouth] = 0.1 + 0.2 * pk; o[P.browY] = 0.5 * pk;
};
const eat: Clip = (o, c) => {
  const w = c.tm * TAU * 1.7, L = 0.5 + 0.5 * sin(w), R = 1 - L, chew = sin(c.tm * 23);
  hands(o, mix(0.2, 0.05, L), mix(0.24, 0.62, smooth(L)), mix(0.5, 0.34, L), mix(-0.2, -0.05, R), mix(0.24, 0.62, smooth(R)), mix(0.5, 0.34, R));
  tool(o, 1, L > R ? o[P.hLx] : o[P.hRx], (L > R ? o[P.hLy] : o[P.hRy]) + 0.03, (L > R ? o[P.hLz] : o[P.hRz]) + 0.05);
  o[P.lean] = 0.24 + 0.04 * chew; o[P.headP] = 0.14 + 0.07 * chew; o[P.headY] = 0.13 * sin(w); o[P.sway] = 0.05 * sin(w); o[P.mouth] = 0.35 + 0.35 * chew; o[P.squash] = 0.98 + 0.012 * chew; o[P.eye] = 0.72; o[P.browY] = 0.3;
  const pk = smooth(sin(c.tm * 1.5) * 6 - 4.6); o[P.headY] += pk * 0.8; o[P.eye] += 0.5 * pk;
};
const lift: Clip = (o, c) => {
  const heave = max(0, sin(c.tm * 3.1)), sh = sin(c.tm * 40) * heave * 0.012, call = smooth(sin(c.tm * 1.03) * 6 - 4.4);
  hands(o, 0.16, 0.12 + 0.12 * heave + sh, 0.4, mix(-0.16, -0.34, call), mix(0.12 + 0.12 * heave - sh, 0.95 + 0.05 * sin(c.tm * 14), call), mix(0.4, 0.12, call));
  o[P.lean] = 0.34 - 0.18 * heave - 0.12 * call; o[P.squash] = 0.9 + 0.09 * heave; o[P.fLx] = 0.17; o[P.fRx] = -0.17; o[P.cheek] = 0.6 * heave * (1 - call); o[P.browT] = -0.8 * heave; o[P.mouth] = 0.15 + 0.6 * call; o[P.headP] = -0.12; o[P.headY] = 0.6 * call; o[P.eye] = 1 - 0.4 * heave * (1 - call); o[P.rootR] = sh;
};
const dial: Clip = (o, c) => {
  const b = c.tm * TAU * 1.1, tw = sin(b * 2), bob = abs(cos(b));
  hands(o, 0.17 + 0.03 * cos(b * 2), 0.33 + 0.035 * tw, 0.46, -0.17 + 0.03 * cos(b * 2 + 1), 0.33 - 0.035 * tw, 0.46);
  o[P.lean] = 0.2 - 0.04 * bob; o[P.headP] = 0.24 * bob - 0.05; o[P.headR] = 0.09 * sin(b); o[P.squash] = 1 - 0.035 * bob; o[P.sway] = 0.05 * sin(b); o[P.twist] = 0.1 * sin(b / 2); o[P.fRy] = 0.04 * bob; o[P.fRp] = -0.4 * bob; o[P.eye] = 0.7; o[P.mouth] = 0.3; o[P.browY] = 0.4;
};
const pull: Clip = (o, c) => {
  const e = smooth(c.tm / 2.3), tug = max(0, sin(c.tm * 7.5)) ** 0.7 * (0.35 + 0.65 * e), sh = sin(c.tm * 44) * 0.01 * tug;
  hands(o, 0.09, 0.0 + 0.03 * tug, 0.52 - 0.1 * tug, -0.09, 0.0 + 0.03 * tug + sh, 0.52 - 0.1 * tug);
  o[P.lean] = 0.52 - 0.5 * tug; o[P.squash] = 0.78 + 0.08 * tug; o[P.fLz] = 0.22; o[P.fRz] = -0.18; o[P.fLx] = 0.16; o[P.fRx] = -0.16; o[P.fLp] = -0.25 * tug;
  o[P.headP] = -0.22; o[P.browT] = -0.9 * tug; o[P.eye] = 1 - 0.55 * tug; o[P.cheek] = 0.5 * tug; o[P.mouth] = 0.3 * tug; o[P.rootR] = sh; o[P.headR] = 0.1 * sin(c.tm * 3.7);
};
const stick: Clip = (o, c) => {
  const t = c.tm, up = smooth(t / 0.3), go = smooth((t - 0.55) / 0.25), pat = smooth((t - 0.8) / 0.05) * abs(sin((t - 0.8) * 20)), w = sin(t * 9) * 0.03 * (1 - go);
  hands(o, 0.1 + w, mix(0.2, 0.44, up), mix(0.3, 0.52, go) + 0.04 * pat, -0.1 + w, mix(0.2, 0.44, up), mix(0.3, 0.52, go) + 0.04 * pat);
  tool(o, up * (1 - smooth((t - 0.95) / 0.1)), w, o[P.hLy] + 0.06, o[P.hLz] + 0.06);
  o[P.rootY] = 0.05 * up; o[P.fLp] = o[P.fRp] = 0.5 * up; o[P.lean] = 0.05 + 0.18 * go; o[P.squash] = 1 + 0.07 * up; o[P.sway] = w * 1.5; o[P.headR] = w * 3; o[P.browY] = 0.8; o[P.mouth] = 0.12 + 0.3 * pat; o[P.eye] = 1.15; o[P.headP] = -0.06;
};
const doorClip: Clip = (o, c) => {
  const g = smooth((c.tm - 0.12) / 0.42), w = c.tm * 17;
  o[P.fwd] = 1.35 * g; o[P.lean] = 0.36; o[P.squash] = 0.88; o[P.headP] = -0.15; o[P.headY] = 0.8 * (1 - g); o[P.gazeX] = 1 - g;
  hands(o, 0.12, 0.35, 0.3 + 0.12 * g, -0.12, 0.35, 0.3 + 0.12 * g); o[P.fLz] = 0.02 + 0.2 * sin(w); o[P.fRz] = 0.02 - 0.2 * sin(w); o[P.fLy] = 0.1 * max(0, cos(w)); o[P.fRy] = 0.1 * max(0, -cos(w));
};
const ask: Clip = (o, c) => {
  const j = outBack(span(c.tm, 0, 0.22)), k = 1 - smooth((c.tm - 0.85) / 0.25), w = sin(c.tm * 9) * 0.03;
  o[P.hRx] = mix(-HX, -0.16, j * k); o[P.hRy] = mix(HY, 0.5, j * k) + w; o[P.hRz] = mix(HZ, 0.56, j * k); o[P.hLx] = mix(HX, 0.25, j); o[P.hLy] = 0.02; o[P.hLz] = -0.06 * j;
  o[P.lean] = 0.2 * j * k; o[P.headR] = 0.14 * j; o[P.browT] = -0.3; o[P.browY] = 0.5 * j; o[P.mouth] = 0.2 + 0.45 * abs(sin(c.tm * 11)) * k; o[P.fLz] = 0.02 + 0.14 * j * k; o[P.eye] = 0.85;
};
const asked: Clip = (o, c) => {
  const hop = sin(PI * span(c.tm, 0, 0.26)), f = sin(c.tm * 15) * 0.012;
  o[P.rootY] = 0.09 * hop; o[P.squash] = 1 + 0.1 * hop - 0.03; hands(o, 0.1 + f, 0.2 + f, 0.29, -0.1 + f, 0.2 - f, 0.29);
  o[P.eye] = 1.2; o[P.browY] = 0.9; o[P.browT] = 0.7; o[P.lean] = -0.07; o[P.mouth] = 0.14; o[P.gazeX] = 0.9 * sin(c.tm * 6); o[P.sway] = 0.03 * sin(c.tm * 5);
};
const waveC: Clip = (o, c) => {
  const k = smooth(c.tm / 0.16) * (1 - smooth((c.tm - 1) / 0.24)), w = sin(c.tm * 15);
  o[P.hRx] = mix(-HX, -0.42 + 0.12 * w, k); o[P.hRy] = mix(HY, 0.88, k); o[P.hRz] = mix(HZ, 0.14, k); o[P.sway] = 0.05 * w * k; o[P.headR] = -0.12 * k; o[P.mouth] = 0.55 * k; o[P.browY] = 0.7 * k; o[P.squash] = 1 + 0.03 * k; o[P.rootY] = 0.02 * abs(w) * k;
};
const bow: Clip = (o, c) => {
  const k = keys(c.tm, [[0, 0], [0.12, -0.12], [0.45, 1], [0.8, 1], [1.2, 0]]);
  o[P.lean] = 0.85 * k; o[P.headP] = 0.35 * k; hands(o, mix(HX, 0.1, max(0, k)), 0.02, mix(HZ, 0.28, max(0, k)), mix(-HX, -0.1, max(0, k)), 0.02, mix(HZ, 0.28, max(0, k))); o[P.squash] = 1 - 0.03 * k; o[P.eye] = 1 - 0.7 * max(0, k); o[P.fLz] = o[P.fRz] = 0.02 + 0.03 * k;
};
const thumb: Clip = (o, c) => {
  const j = outBack(span(c.tm, 0.02, 0.26)), k = 1 - smooth((c.tm - 1) / 0.24), p = sin(c.tm * 10) * 0.015;
  o[P.hRx] = mix(-HX, -0.17, j * k); o[P.hRy] = mix(HY, 0.47, j * k) + p; o[P.hRz] = mix(HZ, 0.5, j * k); o[P.handR] = j * k; o[P.lean] = -0.06 * j * k; o[P.headR] = 0.13 * j * k; o[P.mouth] = 0.4 * k; o[P.browY] = 0.7 * k; o[P.squash] = 1 + 0.04 * j * k; o[P.twist] = 0.14 * j * k; o[P.eye] = 1 - 0.25 * k;
};
const shrug: Clip = (o, c) => {
  const k = keys(c.tm, [[0, 0], [0.24, 1.12], [0.36, 1], [0.92, 1], [1.24, 0]]);
  hands(o, mix(HX, 0.44, k), mix(HY, 0.4, k), mix(HZ, 0.2, k), mix(-HX, -0.44, k), mix(HY, 0.4, k), mix(HZ, 0.2, k)); o[P.squash] = 1 + 0.05 * k; o[P.headR] = 0.22 * k; o[P.headP] = -0.06 * k; o[P.browY] = 0.95 * k; o[P.browT] = 0.5 * k; o[P.mouth] = 0.12 * k; o[P.gazeY] = 0.5 * k;
};
const flub: Clip = (o, c) => {
  const a = smooth(c.tm / 0.14) * (1 - smooth((c.tm - 0.34) / 0.1)), b = smooth((c.tm - 0.42) / 0.12) * (1 - smooth((c.tm - 0.66) / 0.1)), g = smooth((c.tm - 0.78) / 0.12), f = sin(c.tm * 36) * 0.012 * g;
  hands(o, 0.33 + 0.08 * b, 0.04 + 0.4 * b, 0.05 + 0.15 * b, mix(-HX + 0.02 * a, -0.16, g), mix(HY + 0.7 * a + 0.4 * b, 0.94, g) + f, mix(0.05 + 0.1 * a + 0.15 * b, 0.02, g)); // starts one gesture, tries another, gives up and scratches
  o[P.lean] = 0.35 * a - 0.1 * b; o[P.headR] = 0.18 * g - 0.15 * a; o[P.sway] = 0.12 * a - 0.12 * b; o[P.eye] = 1.25; o[P.browY] = 0.8; o[P.browT] = 0.9; o[P.mouth] = 0.35 * g + 0.4 * b; o[P.gazeX] = sin(c.tm * 13); o[P.squash] = 1 - 0.05 * b;
};
// dance steps: up, bow-hips, clap, spin arms
const st = (f: (o: Pose, k: number, b: number, t: number) => void): Clip => (o, c) => { const k = smooth(c.tm / 0.12) * (1 - smooth((c.tm - 1.1) / 0.22)), b = abs(sin(c.tm * TAU * 1.25)); f(o, k, b, c.tm); o[P.mouth] = 0.5 * k; o[P.browY] = 0.6 * k; };
const step1 = st((o, k, b) => { hands(o, mix(HX, 0.24, k), mix(HY, 0.82 + 0.16 * b, k), 0.1, mix(-HX, -0.24, k), mix(HY, 0.82 + 0.16 * b, k), 0.1); o[P.rootY] = 0.13 * b * k; o[P.squash] = 1 + (0.09 * b - 0.05) * k; o[P.fLy] = o[P.fRy] = 0.03 * b * k; o[P.headP] = -0.12 * k; });
const step2 = st((o, k, b, t) => { const s = sin(t * TAU * 1.25); hands(o, 0.27, mix(HY, 0.12, k), 0.14 * k, -0.27, mix(HY, 0.12, k), 0.14 * k); o[P.sway] = 0.24 * s * k; o[P.twist] = -0.3 * s * k; o[P.headR] = -0.24 * s * k; o[P.squash] = 1 - 0.09 * b * k; o[P.fLx] = FX + 0.07 * k; o[P.fRx] = -FX - 0.07 * k; o[P.fLp] = 0.3 * max(0, -s) * k; o[P.fRp] = 0.3 * max(0, s) * k; });
const step3 = st((o, k, b) => { const op = mix(0.34, 0.03, b); hands(o, mix(HX, op, k), mix(HY, 0.5, k), mix(HZ, 0.34, k), mix(-HX, -op, k), mix(HY, 0.5, k), mix(HZ, 0.34, k)); o[P.fLy] = 0.13 * b * k; o[P.fLz] = 0.02 + 0.1 * b * k; o[P.squash] = 1 + (0.05 - 0.09 * b) * k; o[P.lean] = 0.08 * b * k; o[P.headP] = 0.12 * b * k; });
const step4 = st((o, k, b, t) => { const a = t * TAU * 1.7; hands(o, 0.12, mix(HY, 0.4 + 0.13 * sin(a), k), mix(0.05, 0.32 + 0.1 * cos(a), k), -0.12, mix(HY, 0.4 - 0.13 * sin(a), k), mix(HZ, 0.32 - 0.1 * cos(a), k)); o[P.twist] = 0.4 * sin(t * TAU * 0.62) * k; o[P.lean] = (0.15 - 0.1 * b) * k; o[P.squash] = 1 - 0.06 * b * k; o[P.headR] = 0.12 * sin(t * TAU * 1.25) * k; });
const statue: Clip = (o, c) => {
  const v = Math.floor(c.seed * 7.7) % 3, w = sin(c.tm * 4.4 + c.seed * 9) * 0.02 * smooth((c.tm - 0.4) / 1);
  if (v === 0) { hands(o, 0.32, 0.12, 0.24, -0.32, 0.1, -0.2); o[P.fLy] = 0.13; o[P.fLz] = 0.2; o[P.fLp] = -0.2; o[P.lean] = 0.08; }
  else if (v === 1) { hands(o, 0.36, 0.55, 0.12, -0.22, 0.1, 0.24); o[P.twist] = 0.3; o[P.headY] = -0.4; o[P.fRz] = -0.16; o[P.fRp] = 0.5; }
  else { hands(o, 0.12, 0.45, 0.4, -0.12, 0.45, 0.4); o[P.lean] = 0.18; o[P.headP] = -0.1; o[P.mouth] = 0.5; }
  o[P.sway] = w; o[P.rootR] = w * 0.8; o[P.headR] = -w; o[P.eye] = 1.25; o[P.browY] = 0.6;
};
const photo: Clip = (o, c) => {
  const b = abs(sin(c.tm * 5.5 + c.seed * 4)), sn = smooth(sin(c.tm * 2.3 + c.seed * 5) * 6 - 4.5);
  hands(o, 0.12, 0.7, 0.32, -0.08, 0.72 + 0.01 * b, 0.34); o[P.phone] = 1; o[P.rootY] = 0.05 * b; o[P.squash] = 1 + 0.04 * b; o[P.fLp] = o[P.fRp] = 0.3 * b; o[P.headR] = 0.14 * sin(c.tm * 1.7 + c.seed); o[P.mouth] = 0.4 + 0.4 * sn; o[P.eye] = 1 - 0.5 * sn; o[P.browY] = 0.8; o[P.lean] = -0.04;
};
const give: Clip = (o, c) => {
  const t = c.tm, out = smooth(t / 0.16), th = smooth((t - 0.18) / 0.14), y = mix(0.1, 0.32, out), z = mix(0.26, 0.54, th);
  hands(o, 0.12, y, z, -0.12, y, z); tool(o, out * (1 - smooth((t - 0.32) / 0.06)), 0, y + 0.05, z + 0.06); o[P.lean] = 0.05 + 0.26 * th; o[P.squash] = 1 - 0.04 * out + 0.05 * th; o[P.headY] = 0.5 * sin(t * 8) * (1 - th); o[P.fLz] = 0.02 + 0.13 * th; o[P.browY] = 0.5; o[P.mouth] = 0.2; o[P.headP] = -0.08 * th;
};
const take: Clip = (o, c) => {
  const t = c.tm, r = smooth(t / 0.18), hug = smooth((t - 0.42) / 0.2), y = mix(0.3, 0.12, hug), z = mix(0.2, 0.52, r) - 0.26 * hug;
  hands(o, 0.14, y, z, -0.14, y, z); tool(o, smooth((t - 0.3) / 0.05) * (1 - smooth((t - 0.6) / 0.12)), 0, y + 0.05, z + 0.05); o[P.lean] = 0.2 * r * (1 - hug) - 0.12 * hug; o[P.squash] = 1 - 0.1 * sin(PI * span(t, 0.32, 0.55)); o[P.eye] = 1.2; o[P.browY] = 0.8; o[P.mouth] = 0.35 * (1 - hug); o[P.headP] = 0.15 * hug;
};
/** Down you go, hands on your head, before the carton lands. */
const boxed: Clip = (o, c) => { loco(o, c); const k = smooth(c.tm / 0.14); o[P.squash] = mix(o[P.squash], 0.6, k); o[P.lean] = mix(o[P.lean], 0.18, k); hands(o, mix(HX, 0.13, k), mix(HY, 0.72, k), mix(HZ, 0.1, k), mix(-HX, -0.13, k), mix(HY, 0.72, k), mix(HZ, 0.1, k)); o[P.headP] = 0.2 * k; o[P.browY] = 0.8 * k; };
const drink: Clip = (o, c) => {
  const t = c.tm, up = keys(t, [[0, 0], [0.17, 1], [0.52, 1], [0.7, 0]]), gulp = abs(sin(t * 19)) * up;
  o[P.hRx] = mix(-HX, -0.05, up); o[P.hRy] = mix(0.12, 0.52, up); o[P.hRz] = mix(0.2, 0.36, up); o[P.hLx] = mix(HX, 0.28, up); o[P.hLy] = 0.06; o[P.hLz] = -0.04 * up;
  tool(o, smooth(t / 0.08) * (1 - smooth((t - 0.6) / 0.1)), o[P.hRx] + 0.01, o[P.hRy] + 0.06, o[P.hRz] + 0.05);
  o[P.headP] = -0.42 * up + 0.05 * gulp; o[P.lean] = -0.16 * up; o[P.squash] = 1 + 0.05 * up - 0.03 * gulp; o[P.eye] = 1 - 0.75 * up; o[P.cheek] = 0.5 * gulp; o[P.mouth] = 0.3 * up; o[P.browY] = 0.6 * up;
};
const pickUp: Clip = (o, c) => {
  const k = keys(c.tm, [[0, 0], [0.14, 1], [0.24, 1], [0.43, 0]]), have = smooth((c.tm - 0.16) / 0.05) * (1 - smooth((c.tm - 0.34) / 0.08));
  hands(o, mix(0.3, 0.12, k), mix(0.06, 0.02, k), mix(0.06, 0.46, k), mix(-0.3, -0.12, k), mix(0.06, 0.02, k), mix(0.06, 0.46, k)); void have;
  o[P.lean] = 0.62 * k; o[P.squash] = 1 - 0.18 * k; o[P.headP] = -0.2 * k; o[P.fLz] = 0.02 + 0.14 * k; o[P.fRz] = 0.02 - 0.14 * k; o[P.fRp] = 0.45 * k; o[P.browY] = 0.7; o[P.mouth] = 0.25 * k;
};
const lay: Clip = (o, c) => {
  const k = keys(c.tm, [[0, 0], [0.12, 0.5], [0.26, 1], [0.53, 0]]), peek = smooth(c.tm / 0.1) * (1 - smooth((c.tm - 0.36) / 0.16));
  o[P.hRx] = mix(-HX, -0.22, k); o[P.hRy] = mix(0.12, -0.02, k); o[P.hRz] = mix(0.12, -0.36, k); o[P.hLx] = 0.26; o[P.hLy] = 0.1 + 0.1 * k; o[P.hLz] = 0.2 * k; // slyly, behind the back
  tool(o, smooth(c.tm / 0.06) * (1 - smooth((c.tm - 0.25) / 0.05)) * 0.8, o[P.hRx], o[P.hRy] - 0.08, o[P.hRz]);
  o[P.twist] = -0.35 * k; o[P.headY] = 0.55 * peek; o[P.gazeX] = peek; o[P.browY] = 0.7; o[P.mouth] = 0.25; o[P.lean] = 0.1 * k; o[P.squash] = 1 - 0.05 * k;
};
const watch: Clip = (o, c) => {
  hands(o, 0.24, 0.12, 0.42, -0.2, 0.14 + 0.02 * max(0, sin(c.tm * 8)), 0.44); o[P.lean] = 0.3; o[P.headP] = -0.1; o[P.headY] = 0.35 * Math.tanh(sin(c.tm * 0.9) * 3); o[P.gazeX] = 0.6 * sin(c.tm * 2.1); o[P.browT] = -0.4; o[P.eye] = 0.75; o[P.fRz] = -0.12;
};

const CLIPS: Record<number, Clip> = {
  [MODE.FREE]: loco, [MODE.LOOK]: look, [MODE.SCRATCH]: scratch, [MODE.PHONE]: phone, [MODE.DAZE]: daze, [MODE.WORK]: work,
  [MODE.FALL]: fall, [MODE.PUSH]: push, [MODE.WHISTLE]: whistle, [MODE.SCOLDED]: scolded, [MODE.CAUGHT]: caught, [MODE.ANGRY]: angry, [MODE.DANCE]: dance,
  [MODE.ASK]: ask, [MODE.ASKED]: asked, [MODE.WAVE]: waveC, [MODE.BOW]: bow, [MODE.THUMB]: thumb, [MODE.SHRUG]: shrug, [MODE.FLUB]: flub,
  [MODE.STEP1]: step1, [MODE.STEP2]: step2, [MODE.STEP3]: step3, [MODE.STEP4]: step4, [MODE.STATUE]: statue, [MODE.PHOTO]: photo, [MODE.GIVE]: give, [MODE.TAKE]: take, [MODE.WATCH]: watch,
  [MODE.GRAB]: grab, [MODE.CRABS]: crabs, [MODE.TAGS]: tags, [MODE.EAT]: eat, [MODE.LIFT]: lift, [MODE.DIAL]: dial, [MODE.PULL]: pull, [MODE.STICK]: stick, [MODE.STASH]: stash, [MODE.DOOR]: doorClip, [MODE.BOX]: boxed, [MODE.DRINK]: drink, [MODE.PICK]: pickUp, [MODE.LAY]: lay,
};
const N_CLIPS = 45;
/** What is in the hands during a clip. */
export const TOOL: Record<number, string> = { [MODE.GRAB]: 'chicken', [MODE.STASH]: 'chicken', [MODE.GIVE]: 'chicken', [MODE.TAKE]: 'chicken', [MODE.CRABS]: 'crab', [MODE.TAGS]: 'gun', [MODE.EAT]: 'sausage', [MODE.STICK]: 'paper', [MODE.DRINK]: 'can', [MODE.LAY]: 'peel' };
/** Seconds for a new action to take over. Hits are quick, attitudes are lazy. */
const FADE: Record<number, number> = { [MODE.FALL]: 0.1, [MODE.PUSH]: 0.035, [MODE.WHISTLE]: 0.035, [MODE.CAUGHT]: 0.03, [MODE.STATUE]: 0.045, [MODE.ASKED]: 0.05, [MODE.GIVE]: 0.05, [MODE.TAKE]: 0.05 };
const tmp = new Float32Array(PN);

/** Per-character animation state: clip weights plus springs for the loose parts. */
/** Ways of walking. Everyone in the shop draws theirs from their looks, players and machine shoppers alike, so a walk never gives anybody away. */
const GAIT = [ // bounce, sway, twist, lean, head, arm swing, arms out, arms up
  [0, 0, 0, 0, 0, 1, 0, 0], [0.018, 0.01, 0.03, 0.02, 0.05, 1.3, 0.01, 0.03], [0, 0.075, 0.1, -0.05, 0, 1.15, 0.06, 0.02], [-0.006, 0.02, -0.04, 0.06, -0.04, 0.75, -0.01, 0.01], [0.006, -0.03, -0.06, -0.035, 0.02, 0.8, 0.01, 0.03], [0.004, 0.03, 0.05, -0.05, 0, 1.1, 0.04, 0.02],
];
export const gaitOf = (a: { guard: boolean; look: { gait?: number } }) => a.guard ? 5 : (a.look.gait ?? 0) % 5;
export class Animator {
  gait = 0;
  pose = new Float32Array(REST);
  w = new Float32Array(N_CLIPS);
  tm = new Float32Array(N_CLIPS);
  mode = 0;
  phase: number; seed: number;
  speed = 0; vx = 0; vz = 0; t = 0; blink = 2;
  lean = 0; leanV = 0; sway = 0; swayV = 0; headLag = 0; headLagV = 0; /** Hair, skirts and hats: how far they trail, sideways and forwards. */ flowX = 0; flowXV = 0; flowZ = 0; flowZV = 0; sq = 0; sqV = 0; yawPrev = 0;
  /** Springy belly with a chicken in it (0-1), and how much a mannequin is being carried. */
  belly = 0; bellyV = 0; haul = 0; pit = 0; cheeks = 0; tool = ''; haulX = 0; haulZ = 1;
  /** 0-1: carton on its way down over the head; lamp held up. hicT: seconds since the last hiccup. */ box = 0; lamp = 0; hicT = 9;
  constructor(seed: number) { this.seed = seed; this.phase = seed % 1; this.w[0] = 1; }

  /** dx, dz: how far the character moved on screen this frame. */
  update(dt: number, mode: number, dx: number, dz: number, yaw: number, extra: { belly?: boolean; haul?: boolean; pit?: boolean; cheeks?: number; lamp?: boolean } = {}): Pose {
    dt = min(dt, 0.1);
    if (dt <= 0) return this.pose;
    this.t += dt;
    const vx = dx / dt, vz = dz / dt, k = 1 - exp(-dt * 16);
    const ox = this.vx, oz = this.vz;
    this.vx += (vx - this.vx) * k; this.vz += (vz - this.vz) * k;
    this.speed = Math.hypot(this.vx, this.vz);
    this.phase += Math.hypot(dx, dz) / cycleLength(this.speed);
    if (mode !== this.mode) { this.mode = mode; this.tm[mode] = 0; if (TOOL[mode]) this.tool = TOOL[mode]; }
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
    // Carrying things changes how you walk, whatever else you are doing.
    const ease = 1 - exp(-dt * 7);
    this.haul += ((extra.haul ? 1 : 0) - this.haul) * ease; this.pit += ((extra.pit ? 1 : 0) - this.pit) * ease; this.cheeks += ((extra.cheeks ?? 0) - this.cheeks) * ease * 0.6;
    const free = this.w[0] / sum, wd = TAU * this.phase, go = smooth(this.speed / 1.3);
    { const g = GAIT[this.gait], a = go * free * (1 - 0.65 * smooth((this.speed - 2.4) / 1.4)) * (1 - this.haul); // running, everybody looks alike
      o[P.rootY] += g[0] * a * -cos(2 * wd - 0.5); o[P.sway] -= g[1] * a * sin(wd + 0.35); o[P.twist] -= g[2] * a * cos(wd); o[P.headY] += g[2] * a * 0.7 * cos(wd); o[P.headR] += g[1] * a * 0.8 * sin(wd - 0.1); o[P.lean] += g[3] * a; o[P.headP] += g[4] * a * cos(2 * wd - 1.4) - g[3] * a * 0.6;
      const m = 1 + (g[5] - 1) * a; o[P.hLz] = HZ + (o[P.hLz] - HZ) * m + g[7] * 0.7 * a; o[P.hRz] = HZ + (o[P.hRz] - HZ) * m + g[7] * 0.7 * a; o[P.hLx] += g[6] * a; o[P.hRx] -= g[6] * a; o[P.hLy] += g[7] * a; o[P.hRy] += g[7] * a; }
    if (this.belly > 0.02) { // waddle, cradling the bump
      const b = clamp(this.belly) * free;
      o[P.sway] += -sin(wd + 0.35) * 0.13 * b * go; o[P.lean] -= 0.12 * b; o[P.fLx] += 0.05 * b; o[P.fRx] -= 0.05 * b; o[P.headR] += sin(wd - 0.2) * 0.08 * b * go;
      const h = b * 0.85, y = 0.05 + 0.02 * sin(2 * wd) * go;
      o[P.hLx] = mix(o[P.hLx], 0.17, h); o[P.hLy] = mix(o[P.hLy], y, h); o[P.hLz] = mix(o[P.hLz], 0.31, h); o[P.hRx] = mix(o[P.hRx], -0.17, h); o[P.hRy] = mix(o[P.hRy], y + 0.02, h); o[P.hRz] = mix(o[P.hRz], 0.31, h);
    }
    if (this.haul > 0.01) {
      const h = this.haul * free, bx = this.haulX * 0.1, bz = this.haulZ * 0.1, y = 0.98 + 0.015 * sin(2 * wd) * go;
      o[P.hLx] = mix(o[P.hLx], bx + 0.27, h); o[P.hLz] = mix(o[P.hLz], bz + 0.06, h); o[P.hLy] = mix(o[P.hLy], y, h);
      o[P.hRx] = mix(o[P.hRx], bx - 0.27, h); o[P.hRz] = mix(o[P.hRz], bz + 0.06, h); o[P.hRy] = mix(o[P.hRy], y, h);
      o[P.sway] += sin(wd) * 0.06 * h * go; o[P.squash] -= (0.05 + 0.02 * sin(2 * wd) * go) * h; o[P.eye] += 0.15 * h; o[P.browT] -= 0.5 * h; o[P.headY] += Math.atan2(this.haulX, this.haulZ) * 0.25 * h;
    }
    if (this.pit > 0.01) { // wading: arms up, slow roll
      const h = this.pit * free * 0.8; o[P.hLy] = mix(o[P.hLy], 0.5 + 0.06 * sin(wd), h); o[P.hRy] = mix(o[P.hRy], 0.5 - 0.06 * sin(wd), h); o[P.hLx] = mix(o[P.hLx], 0.42, h); o[P.hRx] = mix(o[P.hRx], -0.42, h); o[P.sway] += 0.1 * sin(wd) * h * go; o[P.twist] += 0.15 * cos(wd) * h * go;
    }
    this.box = mode === MODE.BOX ? min(1, this.box + dt / 0.36) : max(0, this.box - dt / 0.3);
    this.lamp += ((extra.lamp ? 1 : 0) - this.lamp) * ease;
    if (this.lamp > 0.01) { const h = this.lamp * free; o[P.hRx] = mix(o[P.hRx], -0.2, h); o[P.hRy] = mix(o[P.hRy], 0.4 + 0.015 * sin(2 * wd) * go, h); o[P.hRz] = mix(o[P.hRz], 0.44, h); }
    if ((this.hicT += dt) < 0.34) { const h = sin(PI * this.hicT / 0.34) ** 2; o[P.rootY] += 0.08 * h; o[P.squash] += 0.09 * h; o[P.headP] -= 0.28 * h; o[P.mouth] = max(o[P.mouth], 0.8 * h); o[P.eye] += 0.3 * h; o[P.browY] += 0.6 * h; o[P.hLx] += 0.06 * h; o[P.hRx] -= 0.06 * h; }
    o[P.cheek] = max(o[P.cheek], this.cheeks * (1 + 0.08 * sin(this.t * 12)));
    // Loose parts: the body tips against acceleration and the head trails behind.
    const c = cos(yaw), s = sin(yaw), ax = (this.vx - ox) / dt, az = (this.vz - oz) / dt;
    const fwd = clamp(ax * s + az * c, -14, 14), side = clamp(ax * c - az * s, -14, 14);
    let turn = yaw - this.yawPrev; turn -= TAU * Math.round(turn / TAU); this.yawPrev = yaw;
    const n = Math.ceil(dt / 0.008), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.leanV += ((fwd * 0.017 - this.lean) * 170 - this.leanV * 13) * h; this.lean += this.leanV * h;
      this.swayV += ((-side * 0.013 - this.sway) * 170 - this.swayV * 13) * h; this.sway += this.swayV * h;
      this.headLagV += ((-clamp(turn / dt, -8, 8) * 0.045 - this.headLag) * 130 - this.headLagV * 14) * h; this.headLag += this.headLagV * h;
      this.flowXV += ((clamp(side * 0.05 + (turn / dt) * 0.07, -0.9, 0.9) - this.flowX) * 120 - this.flowXV * 7.5) * h; this.flowX += this.flowXV * h;
      this.flowZV += ((clamp(fwd * 0.05 + o[P.rootY] * 1.4, -0.9, 0.9) - this.flowZ) * 120 - this.flowZV * 7.5) * h; this.flowZ += this.flowZV * h;
      this.sqV += ((-abs(fwd) * 0.0045 - this.sq) * 260 - this.sqV * 15) * h; this.sq += this.sqV * h;
      this.bellyV += (((extra.belly ? 1 : 0) - this.belly) * 210 - this.bellyV * 11 + clamp(o[P.rootY], -0.1, 0.1) * 60 * this.belly) * h; this.belly = max(0, this.belly + this.bellyV * h);
    }
    o[P.lean] += this.lean; o[P.sway] += this.sway; o[P.headY] += this.headLag; o[P.headP] -= this.lean * 0.7; o[P.headR] -= this.sway * 0.6;
    o[P.squash] += this.sq;
    this.blink -= dt;
    if (this.blink < 0) this.blink = 2 + ((this.t * 7.13 + this.seed * 5) % 3);
    if (this.blink < 0.13) o[P.eye] *= abs(this.blink - 0.065) / 0.065;
    return o;
  }
}
