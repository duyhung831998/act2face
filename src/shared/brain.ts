// Steering for NPCs and bots. A brain only ever produces Input, exactly what a
// person's keyboard produces, so everything it does goes through stepBody.
import { findPath, SPOTS, type Spot } from './map.ts';
import { BTN_RUN, IDLE_INPUT, isFrozen, wrap, type Body, type Input } from './motion.ts';

export type Rng = () => number;
export const pick = <T>(a: readonly T[], r: Rng): T => a[Math.floor(r() * a.length)];
const ticks = (s: number) => Math.round(s * 30);

export class Brain {
  path: { x: number; z: number }[] = [];
  spot = -1;
  goal: Spot | null = null;
  wait = 0;
  settle = 0;
  run = false;
  stuck = 0;
  lastX = 0; lastZ = 0;
  arrived = false;
  constructor(wait: number) { this.wait = wait; }

  go(b: Body, to: Spot, run = false) {
    this.goal = to; this.path = findPath(b.x, b.z, to.x, to.z);
    this.run = run; this.settle = 0; this.stuck = 0; this.wait = 0; this.arrived = false;
  }

  /** Follow the current path, then turn to face the goal. */
  follow(b: Body): Input {
    if (isFrozen(b.mode)) return IDLE_INPUT;
    const btn = this.run ? BTN_RUN : 0;
    while (this.path.length) {
      const p = this.path[0], dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz);
      const last = this.path.length === 1;
      if (d < (last ? 0.16 : 0.3)) { this.path.shift(); continue; }
      const moved = Math.hypot(b.x - this.lastX, b.z - this.lastZ);
      this.lastX = b.x; this.lastZ = b.z;
      this.stuck = moved < 0.02 ? this.stuck + 1 : Math.max(0, this.stuck - 2);
      if (this.stuck > 40) { this.path = []; this.goal = null; this.arrived = true; return IDLE_INPUT; }
      return aim(dx / d, dz / d, btn);
    }
    if (this.goal && this.settle < 20 && Math.abs(wrap(this.goal.yaw - b.yaw)) > 0.35) {
      this.settle++;
      return aim(Math.sin(this.goal.yaw), Math.cos(this.goal.yaw), 0);
    }
    this.arrived = true;
    return IDLE_INPUT;
  }
}
export const aim = (x: number, z: number, btn: number, act = 0): Input =>
  ({ mx: Math.round(x * 127), mz: Math.round(z * 127), btn, act });

/** Ordinary shopper: wander between spots, act, sometimes do something silly. */
export function shopper(br: Brain, b: Body, taken: Set<number>, r: Rng): Input {
  if (isFrozen(b.mode)) return IDLE_INPUT;
  if (br.wait > 0) {
    br.wait--;
    // change pose now and then while standing
    if (br.wait > 20 && r() < 1 / 110) return { mx: 0, mz: 0, btn: 0, act: 1 + Math.floor(r() * 4) };
    if (br.wait > 0) return IDLE_INPUT;
  }
  if (br.path.length || (br.goal && !br.arrived)) {
    if (br.path.length && r() < 1 / 900) br.wait = ticks(0.5 + r() * 2); // stops mid-way for no reason
    const i = br.follow(b);
    if (!br.arrived) return i;
    br.wait = ticks(1.5 + r() * 7);
    return { mx: 0, mz: 0, btn: 0, act: r() < 0.75 ? 1 + Math.floor(r() * 4) : 0 };
  }
  taken.delete(br.spot);
  let n = 0;
  do br.spot = Math.floor(r() * SPOTS.length); while (taken.has(br.spot) && n++ < 30);
  taken.add(br.spot);
  const s = SPOTS[br.spot];
  br.go(b, { x: s.x + (r() - 0.5) * 0.5, z: s.z, yaw: s.yaw + (r() - 0.5) * 0.4 }, r() < 0.03);
  return IDLE_INPUT;
}
