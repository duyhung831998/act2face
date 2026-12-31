// Is the motion on screen smooth, even on a bad connection? Runs the real server
// rules and the real client motion code against a simulated network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/shared/sim.ts';
import { decodeSnap, encodeInputs, PHASE } from '../src/shared/protocol.ts';
import { Predictor, Timeline } from '../src/client/motionview.ts';
import { free } from '../src/shared/map.ts';
import type { Input } from '../src/shared/motion.ts';

function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }
interface Peer { pid: number; tl: Timeline; pr: Predictor; buf: Input[]; first: number; inLast: number; outLast: number; dir: number; until: number }

function simulate(lagMs: number, jitterMs: number, seconds = 43) {
  const r = rng(5), events: { at: number; fn: () => void }[] = [];
  let now = 0;
  const later = (at: number, fn: () => void) => events.push({ at, fn });
  const peers = new Map<number, Peer>();
  const delay = () => (lagMs / 2 + r() * jitterMs) / 1000;
  const sim = new Sim({ json() {}, bin: (pid, b) => { const p = peers.get(pid); if (!p) return; p.inLast = Math.max(p.inLast, now + delay()); later(p.inLast, () => { const s = decodeSnap(b); p.tl.push(s, now); p.pr.server(s); }); } }, rng(12));
  for (let i = 0; i < 3; i++) { const pid = sim.join('P' + i); peers.set(pid, { pid, tl: new Timeline(), pr: new Predictor(), buf: [], first: 0, inLast: 0, outLast: 0, dir: 0, until: 0 }); }
  const viewer = [...peers.values()][0];
  sim.message(viewer.pid, { t: 'start' });
  let nextTick = 0;
  const prev = new Map<number, { x: number; z: number; v: number }>(), acc = { npc: [] as number[], human: [] as number[], own: [] as number[] }, bumps: number[] = []; // walking into a shelf is a real stop, not a network hiccup
  const probe = { x: 0, z: 0, yaw: 0, mode: 0 };
  const note = (key: number, bucket: number[], dt: number) => {
    const o = prev.get(key), v = o ? Math.hypot(probe.x - o.x, probe.z - o.z) / dt : NaN;
    if (o && !Number.isNaN(o.v)) bucket.push(Math.abs(v - o.v));
    prev.set(key, { x: probe.x, z: probe.z, v });
  };
  const dt = 1 / 60;
  let maxCorr = 0;
  for (; now < seconds; now += dt) {
    events.sort((a, b) => a.at - b.at);
    while (events.length && events[0].at <= now) events.shift()!.fn();
    while (nextTick <= now) { sim.tick(); nextTick += 1 / 30; }
    for (const p of peers.values()) {
      p.pr.guard = !!sim.players.find((q) => q.pid === p.pid)?.guard;
      const out = p.pr.step(dt, () => {
        if (now > p.until) { p.until = now + 0.6 + r() * 2.5; p.dir = r() < 0.25 ? NaN : r() * 6.283; }
        return Number.isNaN(p.dir) ? { mx: 0, mz: 0, btn: 0, act: 0 } : { mx: Math.round(Math.sin(p.dir) * 127), mz: Math.round(Math.cos(p.dir) * 127), btn: 0, act: 0 };
      });
      if (out) { if (!p.buf.length) p.first = out.first; p.buf.push(...out.inputs); }
      if (p.buf.length >= 3) { const b = encodeInputs(p.first, p.buf.splice(0)); p.outLast = Math.max(p.outLast, now + delay()); later(p.outLast, () => sim.binary(p.pid, b)); }
      p.tl.advance(now, dt);
    }
    if (sim.phase !== PHASE.PLAY || now < 13) { viewer.pr.corrections = 0; continue; }
    const own = sim.players.find((q) => q.pid === viewer.pid)!.ent;
    for (const e of sim.ents) {
      if (e === own) { if (viewer.pr.body) { viewer.pr.view(probe); note(-1, free(probe.x, probe.z, 0.8) ? acc.own : bumps, dt); } } else if (viewer.tl.sample(e.id, probe)) note(e.id, e.pid ? acc.human : acc.npc, dt);
    }
    maxCorr = Math.max(maxCorr, viewer.pr.corrections);
  }
  const pct = (a: number[], q: number) => +[...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * q)].toFixed(3);
  return Object.fromEntries((['npc', 'human', 'own'] as const).map((k) => [k, { p99: pct(acc[k], 0.99), p999: pct(acc[k], 0.999), max: pct(acc[k], 1) }]).concat([['delay' as never, viewer.tl.delay.toFixed(3) as never], ['corr' as never, maxCorr.toFixed(3) as never]])) as unknown as Record<'npc' | 'human' | 'own', { p99: number; p999: number; max: number }>;
}
// Numbers are the change in on-screen speed between two frames, m/s. Walking is 2.3 m/s;
// starting or stopping within the rules changes it by about 0.2 per frame.
for (const [name, lag, jitter] of [['good', 30, 5], ['typical', 80, 25], ['bad', 200, 90]] as const) {
  test(`motion stays smooth on a ${name} connection (${lag} ms, jitter ${jitter} ms)`, () => {
    const m = simulate(lag, jitter);
    console.log(name, JSON.stringify(m));
    assert.ok(m.npc.p999 < 0.45, 'crowd'); assert.ok(m.human.p999 < 0.45, 'other people'); assert.ok(m.own.p999 < 0.6, 'yourself');
    assert.ok(m.human.p99 < m.npc.p99 + 0.12, 'people must not look jerkier than NPCs');
  });
}
