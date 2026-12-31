// Body measurements shared by the bake tool (tools/bake.ts) and the rig.
// Lengths in metres. The body is modelled standing, arms held out and down.
export interface Build { hip: number; ty: number; tx: number; tz: number; head: number; arm: number; leg: number; shoulder: number; belly: number; chest: number }
export const BUILDS: Build[] = [
  { hip: 0.31, ty: 0.84, tx: 0.92, tz: 0.96, head: 1.0, arm: 0.86, leg: 0.95, shoulder: 0.158, belly: 0.03, chest: 0.94 }, // tiny
  { hip: 0.38, ty: 0.96, tx: 0.98, tz: 0.98, head: 1.0, arm: 0.98, leg: 1.0, shoulder: 0.178, belly: 0.02, chest: 1.0 }, // regular
  { hip: 0.52, ty: 1.14, tx: 0.86, tz: 0.9, head: 0.98, arm: 1.16, leg: 0.9, shoulder: 0.172, belly: 0, chest: 0.95 }, // lanky
  { hip: 0.35, ty: 1.0, tx: 1.22, tz: 1.24, head: 1.05, arm: 1.0, leg: 1.12, shoulder: 0.2, belly: 0.07, chest: 0.98 }, // round
  { hip: 0.46, ty: 1.14, tx: 1.18, tz: 1.1, head: 1.06, arm: 1.16, leg: 1.12, shoulder: 0.235, belly: 0.03, chest: 1.14 }, // the guard
  { hip: 0.42, ty: 1.1, tx: 1.14, tz: 1.08, head: 1.08, arm: 1.12, leg: 1.16, shoulder: 0.232, belly: 0.0, chest: 1.16 }, // broad
];
export const HEAD_R = 0.285, SEG = 0.2, HAND = 0.075;
export const BONES = 16;
export const B = { hips: 0, spine: 1, chest: 2, head: 3, armL: 4, foreL: 5, handL: 6, armR: 7, foreR: 8, handR: 9, thighL: 10, shinL: 11, footL: 12, thighR: 13, shinR: 14, footR: 15 } as const;
type V = [number, number, number];
/** Where every joint sits in the modelled body. */
export function rest(b: Build) {
  const chest: V = [0, b.hip + 0.05, 0], head: V = [0, chest[1] + 0.4 * b.ty + 0.28 * b.head, 0.015];
  const side = (s: number) => {
    const sh: V = [s * b.shoulder, chest[1] + 0.335 * b.ty, 0], l = SEG * b.arm, d: V = [s * 0.8, -0.6, 0];
    return { sh, el: [sh[0] + d[0] * l, sh[1] + d[1] * l, 0] as V, hand: [sh[0] + d[0] * 2 * l, sh[1] + d[1] * 2 * l, 0] as V,
      hip: [s * 0.115 * b.tx, b.hip - 0.06, 0] as V, knee: [s * 0.115 * b.tx, (b.hip - 0.06 + 0.09) / 2, 0] as V, ankle: [s * 0.115 * b.tx, 0.09, 0] as V };
  };
  return { chest, head, L: side(1), R: side(-1) };
}
/** Elbows point out and back, knees point forward. */
export const POLE = (s: number): V => [s * 0.75, -0.35, -0.55];
