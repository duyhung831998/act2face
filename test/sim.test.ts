import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, RULES } from '../src/shared/sim.ts';
import { BOXES, findPath, SPOTS, STATIONS, STATION_RANGE, RADIUS } from '../src/shared/map.ts';
import { stepBody, MODE, ACT, setMode, type Body } from '../src/shared/motion.ts';
import { decodeInputs, decodeSnap, encodeInputs, PHASE, type ServerMsg, type Snap } from '../src/shared/protocol.ts';

function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }
function room(seed = 1) {
  const msgs: { pid: number; m: ServerMsg }[] = [], snaps = new Map<number, Snap>();
  const sim = new Sim({ json: (pid, m) => msgs.push({ pid, m: structuredClone(m) }), bin: (pid, b) => snaps.set(pid, decodeSnap(b)) }, rng(seed));
  return { sim, msgs, snaps };
}
const run = (s: Sim, n: number) => { for (let i = 0; i < n; i++) s.tick(); };
function started(humans = 5, seed = 1) {
  const r = room(seed);
  const pids = Array.from({ length: humans }, (_, i) => r.sim.join('P' + i));
  r.sim.message(pids[0], { t: 'start' });
  run(r.sim, RULES.prep * 30 + 2);
  assert.equal(r.sim.phase, PHASE.PLAY);
  const guard = r.sim.players.find((p) => p.guard)!, actors = r.sim.players.filter((p) => !p.guard);
  return { ...r, guard, actors };
}

test('every spot is walkable and reachable', () => {
  for (const s of SPOTS) {
    for (const b of BOXES) assert.ok(!(s.x > b.x0 && s.x < b.x1 && s.z > b.z0 && s.z < b.z1), `spot inside ${b.kind} ${s.x},${s.z}`);
    const p = findPath(11, 9, s.x, s.z);
    assert.ok(p.length, `no path to ${s.x},${s.z}`);
    const e: Body = { x: s.x, z: s.z, vx: 0, vz: 0, yaw: 0, mode: 0, modeT: 0 };
    stepBody(e, { mx: 0, mz: 0, btn: 0, act: 0 }, false);
    assert.ok(Math.hypot(e.x - s.x, e.z - s.z) < 0.2, `spot too close to furniture ${s.x},${s.z}`);
  }
});

test('round starts with a full crowd and the guard is never told who is human', () => {
  const { sim, msgs, guard } = started();
  assert.equal(sim.ents.length, RULES.crowd + 5);
  assert.equal(new Set(sim.ents.map((e) => e.id)).size, sim.ents.length);
  const states = msgs.filter((x) => x.pid === guard.pid && x.m.t === 'state' && (x.m.phase === PHASE.PREP || x.m.phase === PHASE.PLAY));
  assert.ok(states.length);
  for (const { m } of states) if (m.t === 'state') for (const p of m.players) if (!p.guard) assert.equal(p.ent, 0);
  const prep = msgs.findLast((x) => x.pid === guard.pid && x.m.t === 'ents' && x.m.ents.length === 1);
  assert.ok(prep, 'guard is blind while the others dress up');
});

test('catching a human scores, catching an NPC gets the guard scolded', () => {
  const { sim, guard, actors } = started();
  const g = guard.ent!, a = actors[0].ent!, n = sim.ents.find((e) => !e.pid)!;
  const face = (o: Body) => { for (const e of sim.ents) if (e !== g && e !== o) { e.x = -13; e.z = 6; } g.x = 11; g.z = 7; g.yaw = 0; o.x = 11; o.z = 8.2; o.mode = 0; g.mode = 0; g.modeT = 0; };
  const blow = () => { guard.queue = Array.from({ length: 5 }, (_, i) => ({ seq: guard.ack + 1 + i, inp: { mx: 0, mz: 0, btn: 0, act: i ? 0 : ACT.WHISTLE } })); };
  const w = sim.whistles;
  face(n); blow(); run(sim, 40);
  assert.equal(sim.whistles, w - 1); assert.equal(g.mode, MODE.SCOLDED); assert.equal(guard.score, 0);
  run(sim, 100);
  face(a); blow(); run(sim, 40);
  assert.equal(actors[0].caught, true); assert.equal(guard.score, 2); assert.ok(!sim.ents.includes(a));
});

test('actors win by finishing the quota', () => {
  const { sim, actors } = started();
  const a = actors[0];
  for (let s = 0; s < sim.quota; s++) {
    a.ent!.x = STATIONS[s].x; a.ent!.z = STATIONS[s].z;
    a.primed = true;
    a.queue = Array.from({ length: 100 }, (_, i) => ({ seq: a.ack + 1 + i, inp: { mx: 0, mz: 0, btn: 2, act: 0 } }));
    sim.players.find((p) => p.guard)!.ent!.x = -14;
    sim.calm = 0;
    run(sim, 60); a.queue = Array.from({ length: 100 }, (_, i) => ({ seq: a.ack + 1 + i, inp: { mx: 0, mz: 0, btn: 2, act: 0 } })); run(sim, 65);
  }
  run(sim, 30);
  assert.equal(sim.phase, PHASE.REVEAL); assert.ok(a.score >= sim.quota);
});

test('push knocks the person in front down', () => {
  const { sim } = room(); const p = sim.join('A'), q = sim.join('B');
  const a = sim.players.find((x) => x.pid === p)!, b = sim.players.find((x) => x.pid === q)!;
  Object.assign(a.ent!, { x: 11, z: 7, yaw: 0 }); Object.assign(b.ent!, { x: 11, z: 8 });
  sim.binary(p, encodeInputs(1, Array.from({ length: 12 }, (_, i) => i).map((i) => ({ mx: 0, mz: 0, btn: 0, act: i ? 0 : ACT.PUSH }))));
  run(sim, 9);
  assert.equal(b.ent!.mode, MODE.FALL);
});

test('a full game of bots finishes, with nobody inside furniture', () => {
  const { sim } = room(7); const p = sim.join('Host');
  for (let i = 0; i < 4; i++) sim.message(p, { t: 'bot' });
  sim.message(p, { t: 'start' });
  sim.players[0].bot = true; sim.players[0].online = false; // hand the host over to a bot too
  let caught = 0, done = 0, bad = 0;
  const ends: string[] = [], seen = new Set<number>();
  for (let i = 0; i < 30 * 60 * 25 && sim.phase !== PHASE.FINAL; i++) {
    sim.tick();
    if (sim.phase === PHASE.REVEAL && !seen.has(sim.round)) { ends.push(`${sim.doneCount}/${sim.quota} còn ${sim.whistles} còi, bắt ${sim.players.filter((q) => q.caught).length}`); caught += sim.players.filter((q) => q.caught).length; done += sim.doneCount; seen.add(sim.round); }
    if (i % 30 === 0) for (const e of sim.ents) for (const b of BOXES)
      if (e.x > b.x0 - RADIUS + 0.12 && e.x < b.x1 + RADIUS - 0.12 && e.z > b.z0 - RADIUS + 0.12 && e.z < b.z1 + RADIUS - 0.12) bad++;
  }
  console.log({ ends, ticks: sim.tickNo, caught, done, bad });
  assert.equal(sim.phase, PHASE.FINAL); assert.equal(seen.size, 5); assert.ok(done > 5); assert.ok(caught > 0); assert.equal(bad, 0);
});

test('someone who drops out can come back to the same character', () => {
  const { sim, actors } = started();
  const a = actors[1], id = a.ent!.id;
  sim.leave(a.pid); run(sim, 60);
  assert.equal(sim.join('x', a.token), a.pid);
  assert.equal(a.ent!.id, id); assert.equal(a.online, true);
});

test('bad packets are ignored', () => {
  assert.equal(decodeInputs(new ArrayBuffer(3)), null);
  assert.equal(decodeInputs(new Uint8Array([1, 0, 0, 0, 1, 200, 0]).buffer), null);
  const i = [{ mx: -127, mz: 5, btn: 3, act: 6 }];
  assert.deepEqual(decodeInputs(encodeInputs(9, i)), { firstSeq: 9, inputs: i });
});
void setMode; void STATION_RANGE;
