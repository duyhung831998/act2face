// The sample corner: the dry-goods aisles with no clock, no whistles and plenty of people to bump into.
// Built with VITE_MAU=1; the real game never runs this.
import type { Sim } from '../shared/sim.ts';
import { free, lineClear, zoneAt } from '../shared/map.ts';
import { MODE, setMode } from '../shared/motion.ts';
import { PHASE } from '../shared/protocol.ts';

const FALLABLE = new Set<number>([MODE.FREE, MODE.LOOK, MODE.SCRATCH, MODE.PHONE, MODE.DAZE]);
export class Sample {
  private placed = false; private wait = 0; private turn = 0;
  update(dt: number, pid: number) {
    const s = (window as unknown as { __sim?: Sim }).__sim; if (!s) return;
    if (s.phase === PHASE.PREP) { s.time = Math.min(s.time, 0.05); return; }
    if (s.phase !== PHASE.PLAY) return;
    s.time = 200; s.whistles = 0; s.nextEvent = 999; s.done = 0;
    const me = s.players.find((p) => p.pid === pid)?.ent; if (!me) return;
    if (!this.placed) { this.placed = true; Object.assign(me, { x: -7.2, z: -0.6, yaw: Math.PI / 2, vx: 0, vz: 0 }); }
    if ((this.wait -= dt) > 0) return; this.wait = 0.25;
    // keep the aisles lively: anyone far away walks in from round a corner
    const near = s.ents.filter((e) => e !== me && zoneAt(e.x, e.z)?.id === 'dry').length; if (near >= 13) return;
    const e = s.ents.find((q) => q !== me && !q.guard && FALLABLE.has(q.mode) && zoneAt(q.x, q.z)?.id !== 'dry' && !lineClear(q.x, q.z, me.x, me.z, 0.02)); if (!e) return;
    for (let i = 0; i < 12; i++) { const x = -10.4 + Math.random() * 15, z = -7 + Math.random() * 12.6; if (free(x, z, 0.5) && Math.hypot(x - me.x, z - me.z) > 3 && !lineClear(x, z, me.x, me.z, 0.02) && s.ents.every((q) => Math.hypot(q.x - x, q.z - z) > 0.9)) { Object.assign(e, { x, z, vx: 0, vz: 0 }); e.brain.stop(20 + Math.floor(Math.random() * 90)); return; } }
  }
  /** An unseen elbow: you fall in a different direction every time. */
  trip(pid: number) {
    const s = (window as unknown as { __sim?: Sim }).__sim, me = s?.players.find((p) => p.pid === pid)?.ent; if (!me || !FALLABLE.has(me.mode)) return;
    const a = me.yaw + [0, Math.PI, Math.PI / 2, -Math.PI / 2][this.turn++ % 4]; setMode(me, MODE.FALL); me.vx = Math.sin(a) * 4.6; me.vz = Math.cos(a) * 4.6;
  }
}
