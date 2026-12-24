// Turns 15 updates a second into motion at the screen's own frame rate.
import { DT, IDLE_INPUT, stepBody, type Body, type Input } from '../shared/motion.ts';
import type { Snap, SnapEnt } from '../shared/protocol.ts';

interface Frame { t: number; at: number; ents: Map<number, SnapEnt> }
const wrapPi = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/** Other characters: drawn slightly in the past, on a smooth curve through known positions. */
export class Timeline {
  frames: Frame[] = [];
  late: { at: number; v: number }[] = [];
  clock = 0; delay = 0.12; ready = false;
  reset() { this.frames = []; this.ready = false; this.late = []; }
  push(s: Snap, now: number) {
    const t = s.tick * DT;
    if (this.frames.length && t <= this.frames.at(-1)!.t) { if (this.frames.at(-1)!.t - t > 1) this.reset(); else return; }
    this.frames.push({ t, at: now, ents: new Map(s.ents.map((e) => [e.id, e])) });
    if (this.frames.length > 60) this.frames.shift();
    this.late.push({ at: now, v: t - now });
    while (this.late.length && now - this.late[0].at > 4) this.late.shift();
  }
  advance(now: number, dt: number) {
    if (this.frames.length < 3) return;
    // The best arrival in the last seconds is the true clock; the rest is jitter to buffer for.
    const best = Math.max(...this.late.map((l) => l.v)), sorted = this.late.map((l) => best - l.v).sort((a, b) => a - b);
    const want = Math.min(0.5, sorted[Math.floor((sorted.length - 1) * 0.97)] + 0.085);
    this.delay += (want - this.delay) * Math.min(1, dt * (want > this.delay ? 3 : 0.4));
    const target = now + best - this.delay;
    if (!this.ready || Math.abs(target - this.clock) > 0.7) { this.clock = target; this.ready = true; return; }
    // Never jump: run up to 8% fast or slow until back in step.
    this.clock += dt * (1 + Math.max(-0.08, Math.min(0.08, (target - this.clock) * 1.2)));
  }
  sample(id: number, out: { x: number; z: number; yaw: number; mode: number }): boolean {
    const F = this.frames, t = this.clock;
    if (!F.length) return false;
    let i = F.length - 1;
    while (i > 0 && F[i].t > t) i--;
    const b = F[i].ents.get(id), c = F[i + 1]?.ents.get(id);
    if (!b && !c) return false;
    if (!b || !c) { const e = (b ?? c)!; out.x = e.x; out.z = e.z; out.yaw = e.yaw; out.mode = e.mode; return true; }
    // through a staff door: be here, then be there, never streak across the shop
    if (Math.hypot(c.x - b.x, c.z - b.z) > 2) { const e = t - F[i].t < (F[i + 1].t - F[i].t) / 2 ? b : c; out.x = e.x; out.z = e.z; out.yaw = e.yaw; out.mode = e.mode; return true; }
    const h = F[i + 1].t - F[i].t, u = Math.max(0, Math.min(1, (t - F[i].t) / h)), u2 = u * u, u3 = u2 * u;
    // Positions and speeds match at both ends, so consecutive pieces join without a kink.
    const curve = (p0: number, m0: number, p1: number, m1: number) =>
      (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 * h + (3 * u2 - 2 * u3) * p1 + (u3 - u2) * m1 * h;
    out.x = curve(b.x, b.vx, c.x, c.vx); out.z = curve(b.z, b.vz, c.z, c.vz);
    const a = F[i - 1]?.ents.get(id), turn = wrapPi(c.yaw - b.yaw), before = a ? wrapPi(b.yaw - a.yaw) / (F[i].t - F[i - 1].t) : 0;
    out.yaw = curve(b.yaw, before, b.yaw + turn, turn / h);
    out.mode = u < 0.5 ? b.mode : c.mode;
    return true;
  }
}

/** Your own character: moves the instant you press a key, then quietly agrees with the server. */
export class Predictor {
  body: Body | null = null; prev = { x: 0, z: 0, yaw: 0 };
  pending: { seq: number; inp: Input }[] = [];
  seq = 0; acc = 0; ex = 0; ez = 0; evx = 0; evz = 0; guard = false; corrections = 0;
  reset() { this.body = null; this.pending = []; this.ex = this.ez = this.evx = this.evz = 0; this.acc = 0; }
  server(s: Snap) {
    if (!s.self) { this.body = null; this.pending = []; return; }
    this.pending = this.pending.filter((p) => p.seq > s.ack);
    const n: Body = { ...s.self };
    for (const p of this.pending) stepBody(n, p.inp, this.guard);
    if (!this.body) { this.body = n; this.prev = { x: n.x, z: n.z, yaw: n.yaw }; return; }
    const dx = this.body.x - n.x, dz = this.body.z - n.z, d = Math.hypot(dx, dz);
    if (d > 2.5) { this.ex = this.ez = this.evx = this.evz = 0; this.prev = { x: n.x, z: n.z, yaw: n.yaw }; }
    else { this.ex += dx; this.ez += dz; this.prev.x -= dx; this.prev.z -= dz; this.corrections = Math.max(this.corrections, d); }
    this.body = n;
  }
  /** Runs whole 30 Hz ticks; returns inputs to send. */
  step(dt: number, read: () => Input): { first: number; inputs: Input[] } | null {
    this.acc = Math.min(this.acc + dt, DT * 10);
    let out: Input[] | null = null;
    while (this.acc >= DT) {
      this.acc -= DT;
      const inp = this.body ? read() : IDLE_INPUT;
      this.seq++; (out ??= []).push(inp);
      if (this.body) { this.pending.push({ seq: this.seq, inp }); this.prev = { x: this.body.x, z: this.body.z, yaw: this.body.yaw }; stepBody(this.body, inp, this.guard); }
    }
    // The leftover error melts away on a critically damped spring: no sudden change of speed when a correction lands.
    const w = 13, k = Math.exp(-w * dt), jx = this.evx + w * this.ex, jz = this.evz + w * this.ez;
    this.ex = (this.ex + jx * dt) * k; this.ez = (this.ez + jz * dt) * k;
    this.evx = (this.evx - w * jx * dt) * k; this.evz = (this.evz - w * jz * dt) * k;
    if (this.pending.length > 90) this.pending.splice(0, this.pending.length - 90);
    return out ? { first: this.seq - out.length + 1, inputs: out } : null;
  }
  view(out: { x: number; z: number; yaw: number; mode: number }) {
    const b = this.body!, u = this.acc / DT;
    out.x = this.prev.x + (b.x - this.prev.x) * u + this.ex; out.z = this.prev.z + (b.z - this.prev.z) * u + this.ez;
    out.yaw = this.prev.yaw + wrapPi(b.yaw - this.prev.yaw) * u; out.mode = b.mode;
  }
}
