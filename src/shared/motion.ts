// One movement function for players, bots and NPCs, run on the server and
// (for your own character) predicted on the client. Sharing it is what makes a
// human and an NPC move identically.
import { collide, cushion } from './map.ts';

export const TICK_HZ = 30;
export const DT = 1 / TICK_HZ;
export const WALK = 2.1, RUN = 4.0, GUARD_WALK = 2.5, GUARD_RUN = 4.3;

export const MODE = {
  FREE: 0, LOOK: 1, SCRATCH: 2, PHONE: 3, DAZE: 4,
  WORK: 5, FALL: 6, PUSH: 7, WHISTLE: 8, SCOLDED: 9, CAUGHT: 10, ANGRY: 11, DANCE: 12,
} as const;
export const ACT = { NONE: 0, PUSH: 5, WHISTLE: 6, DANCE: 7 } as const; // 1-4 are the acting poses
export const BTN_RUN = 1, BTN_WORK = 2;

/** One tick of input. mx/mz are ints -127..127 (world space) so both ends see the same numbers. */
export interface Input { mx: number; mz: number; btn: number; act: number }
export const IDLE_INPUT: Input = { mx: 0, mz: 0, btn: 0, act: 0 };
export interface Body { x: number; z: number; vx: number; vz: number; yaw: number; mode: number; modeT: number }

/** Timed modes run out after modeT ticks. */
export const LEN: Record<number, number> = {
  [MODE.FALL]: 54, [MODE.PUSH]: 24, [MODE.WHISTLE]: 20, [MODE.SCOLDED]: 90, [MODE.CAUGHT]: 75, [MODE.ANGRY]: 90,
};
const FROZEN = new Set<number>([MODE.FALL, MODE.PUSH, MODE.WHISTLE, MODE.SCOLDED, MODE.CAUGHT, MODE.ANGRY]);
export const isFrozen = (m: number) => FROZEN.has(m);

export const wrap = (a: number) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));

export function setMode(b: Body, mode: number) { b.mode = mode; b.modeT = LEN[mode] ?? 0; }

export function stepBody(b: Body, inp: Input, guard: boolean) {
  if (b.modeT > 0 && --b.modeT === 0) b.mode = MODE.FREE;
  const frozen = isFrozen(b.mode);
  let mx = inp.mx / 127, mz = inp.mz / 127;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  const moving = len > 0.1 && !frozen;
  if (!frozen) {
    if (inp.act === ACT.PUSH && !guard) setMode(b, MODE.PUSH);
    else if (inp.act === ACT.WHISTLE && guard) setMode(b, MODE.WHISTLE);
    else if (moving) b.mode = MODE.FREE; // walking cancels any pose
    else if (inp.act >= 1 && inp.act <= 4) b.mode = inp.act;
    else if (inp.act === ACT.DANCE) b.mode = MODE.DANCE;
  }
  const run = (inp.btn & BTN_RUN) !== 0;
  const top = guard ? (run ? GUARD_RUN : GUARD_WALK) : run ? RUN : WALK;
  const tx = moving ? mx * top : 0, tz = moving ? mz * top : 0;
  const dvx = tx - b.vx, dvz = tz - b.vz, dv = Math.hypot(dvx, dvz);
  const max = (moving ? 11 : b.mode === MODE.FALL ? 5 : 13) * DT;
  if (dv <= max) { b.vx = tx; b.vz = tz; } else { b.vx += (dvx / dv) * max; b.vz += (dvz / dv) * max; }
  if (moving) {
    const diff = wrap(Math.atan2(mx, mz) - b.yaw);
    const step = Math.max(-9 * DT, Math.min(9 * DT, diff * 0.28));
    b.yaw = wrap(b.yaw + step);
  }
  cushion(b);
  b.x += b.vx * DT; b.z += b.vz * DT;
  collide(b);
}
