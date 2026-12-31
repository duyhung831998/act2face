// One movement function for players, bots and NPCs, run on the server and
// (for your own character) predicted on the client. Sharing it is what makes a
// human and an NPC move identically.
import { collide, crashInto, cushion, inPit, inWet } from './map.ts';

export const TICK_HZ = 30;
export const DT = 1 / TICK_HZ;
export const WALK = 2.3, RUN = 4.3, GUARD_WALK = 2.7, GUARD_RUN = 5.8; // the guard outruns everybody and corners harder, so laps round a shelf never work

export const MODE = {
  FREE: 0, LOOK: 1, SCRATCH: 2, PHONE: 3, DAZE: 4,
  WORK: 5, FALL: 6, PUSH: 7, WHISTLE: 8, SCOLDED: 9, CAUGHT: 10, ANGRY: 11, DANCE: 12,
  ASK: 13, ASKED: 14, WAVE: 15, BOW: 16, THUMB: 17, SHRUG: 18, FLUB: 19,
  STEP1: 20, STEP2: 21, STEP3: 22, STEP4: 23, STATUE: 24, PHOTO: 25, GIVE: 26, TAKE: 27, WATCH: 28,
  // one per kind of mischief, in station order
  GRAB: 30, CRABS: 31, TAGS: 32, EAT: 33, LIFT: 34, DIAL: 35, PULL: 36, STICK: 37, STASH: 38, DOOR: 39, COLD: 40,
  // things you pick up: hiding under a carton, drinking, picking up, dropping a peel
  BOX: 41, DRINK: 42, PICK: 43, LAY: 44,
} as const;
/** 1-4 are the acting poses. */
export const ACT = { NONE: 0, PUSH: 5, WHISTLE: 6, DANCE: 7, PASS: 8, WATCH: 10, USE: 11, /** +1..4 the key pressed */ REPLY: 12, /** +1..4 which of the ASKS */ ASK: 20 } as const;
export const isAsk = (act: number) => act > ACT.ASK && act <= ACT.ASK + 4;
export const BTN_RUN = 1, BTN_WORK = 2;
export const isWork = (m: number) => m >= MODE.GRAB && m <= MODE.STASH;

/** One tick of input. mx/mz are ints -127..127 (world space) so both ends see the same numbers. */
export interface Input { mx: number; mz: number; btn: number; act: number }
export const IDLE_INPUT: Input = { mx: 0, mz: 0, btn: 0, act: 0 };
/** load: 0 empty-handed, 1 a roast chicken up the shirt, 2 one end of a mannequin. */
export interface Body { x: number; z: number; vx: number; vz: number; yaw: number; mode: number; modeT: number; load: number; /** what is in the pocket (ITEM) */ item: number; /** ticks of fast legs left, hiccups included */ zip: number }

export const ITEM = { NONE: 0, BANANA: 1, BOX: 2, SODA: 3, COFFEE: 4, LAMP: 5 } as const;
export const forGuard = (k: number) => k >= ITEM.COFFEE;
/** Soda: 3 s of speed, then 5 s of hiccups. Coffee: 6 s of speed. */
export const ZIP = { SODA: 240, HIC: 150, COFFEE: 180 } as const;
export const isFast = (b: { zip: number }, guard: boolean) => b.zip > (guard ? 0 : ZIP.HIC);

/** Timed modes run out after modeT ticks. */
export const LEN: Record<number, number> = {
  [MODE.FALL]: 54, [MODE.PUSH]: 24, [MODE.WHISTLE]: 20, [MODE.SCOLDED]: 90, [MODE.CAUGHT]: 75, [MODE.ANGRY]: 90,
  [MODE.ASK]: 34, [MODE.ASKED]: 130, [MODE.WAVE]: 38, [MODE.BOW]: 38, [MODE.THUMB]: 38, [MODE.SHRUG]: 38, [MODE.FLUB]: 46,
  [MODE.STEP1]: 40, [MODE.STEP2]: 40, [MODE.STEP3]: 40, [MODE.STEP4]: 40, [MODE.GIVE]: 18, [MODE.TAKE]: 22, [MODE.DOOR]: 44,
  [MODE.BOX]: 600, [MODE.DRINK]: 22, [MODE.PICK]: 13, [MODE.LAY]: 16,
};
const FROZEN = new Set<number>([MODE.FALL, MODE.PUSH, MODE.WHISTLE, MODE.SCOLDED, MODE.CAUGHT, MODE.ANGRY, MODE.ASK, MODE.ASKED,
  MODE.WAVE, MODE.BOW, MODE.THUMB, MODE.SHRUG, MODE.FLUB, MODE.GIVE, MODE.TAKE, MODE.DOOR, MODE.DRINK, MODE.PICK, MODE.LAY]);
export const isFrozen = (m: number) => FROZEN.has(m);

export const wrap = (a: number) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));

export function setMode(b: Body, mode: number) { b.mode = mode; b.modeT = LEN[mode] ?? 0; }

/** Running flat into a shelf: fast enough, and everybody but the guard goes down with it. */
export const CRASH = 3.6;
/** Returns where the furniture was hit, if this step ran into some. */
export function stepBody(b: Body, inp: Input, guard: boolean): { x: number; z: number } | null {
  if (b.zip > 0) b.zip--;
  if (b.modeT > 0 && --b.modeT === 0) { if (b.mode === MODE.DRINK) b.zip = guard ? ZIP.COFFEE : ZIP.SODA; b.mode = MODE.FREE; }
  const frozen = isFrozen(b.mode);
  let mx = inp.mx / 127, mz = inp.mz / 127;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  const moving = len > 0.1 && !frozen;
  if (!frozen) {
    if (b.mode === MODE.BOX) { if (inp.act === ACT.USE || inp.act === ACT.PUSH) { b.mode = MODE.FREE; b.modeT = 0; } } // shuffles about under the carton until it is thrown off
    else if (inp.act === ACT.USE && b.item && b.load !== 2) {
      if (b.item === ITEM.BANANA) setMode(b, MODE.LAY); else if (b.item === ITEM.BOX) setMode(b, MODE.BOX); else if (b.item !== ITEM.LAMP) setMode(b, MODE.DRINK);
      b.item = 0;
    } else if (inp.act === ACT.PUSH && !guard) setMode(b, MODE.PUSH);
    else if (inp.act === ACT.WHISTLE && guard) setMode(b, MODE.WHISTLE);
    else if (isAsk(inp.act) && guard) setMode(b, MODE.ASK);
    else if (moving) b.mode = MODE.FREE; // walking cancels any pose
    else if (inp.act >= 1 && inp.act <= 4) b.mode = inp.act;
    else if (inp.act === ACT.DANCE) b.mode = MODE.DANCE;
  }
  const run = (inp.btn & BTN_RUN) !== 0, pit = inPit(b), fast = isFast(b, guard);
  const top = pit ? WALK * 0.55 : b.load === 2 ? WALK * 0.78 : b.mode === MODE.BOX ? WALK * 0.42
    : guard ? (run ? (fast ? GUARD_RUN * 1.22 : GUARD_RUN) : GUARD_WALK) : run ? (fast ? RUN * 1.42 : RUN) * (b.load ? 0.85 : 1) : WALK;
  const tx = moving ? mx * top : 0, tz = moving ? mz * top : 0;
  const dvx = tx - b.vx, dvz = tz - b.vz, dv = Math.hypot(dvx, dvz);
  const max = (moving ? (run && (guard || fast) ? 20 : 11) : b.mode === MODE.FALL ? 5 : 13) * DT;
  if (dv <= max) { b.vx = tx; b.vz = tz; } else { b.vx += (dvx / dv) * max; b.vz += (dvz / dv) * max; }
  if (moving) {
    const diff = wrap(Math.atan2(mx, mz) - b.yaw);
    const step = Math.max(-9 * DT, Math.min(9 * DT, diff * 0.28));
    b.yaw = wrap(b.yaw + step);
  }
  // wet floor: running feet shoot out from under you
  if (moving && !isFrozen(b.mode) && b.mode !== MODE.BOX && inWet(b) && Math.hypot(b.vx, b.vz) > 3.4) { setMode(b, MODE.FALL); b.yaw = Math.atan2(b.vx, b.vz); }
  let hit: { x: number; z: number } | null = null;
  if (moving && !isFrozen(b.mode) && b.mode !== MODE.BOX && Math.hypot(b.vx, b.vz) > CRASH && (hit = crashInto(b)) && !guard) { setMode(b, MODE.FALL); b.yaw = Math.atan2(b.vx, b.vz); }
  cushion(b);
  b.x += b.vx * DT; b.z += b.vz * DT;
  collide(b);
  return hit;
}
