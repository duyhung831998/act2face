import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, RULES } from '../src/shared/sim.ts';
import { BOXES, CHICKEN_DROP, DOORS, EXIT, findPath, FITTING, free, inPit, inWet, lineClear, DROPS, QUEUE, RADIUS, SPOTS, ST, STATIONS } from '../src/shared/map.ts';
import { ACT, BTN_RUN, BTN_WORK, MODE, stepBody, type Body, type Input, ITEM, ZIP } from '../src/shared/motion.ts';
import { draw as quiz, FACTS, SHOP, TRICKS } from '../src/shared/quiz.ts';
import { decodeInputs, decodeSnap, encodeInputs, encodeSnap, EV, PHASE, PROMPT, type ServerMsg, type Snap } from '../src/shared/protocol.ts';

function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }
function room(seed = 1) {
  const msgs: { pid: number; m: ServerMsg }[] = [], snaps = new Map<number, Snap>();
  const sim = new Sim({ json: (pid, m) => msgs.push({ pid, m: structuredClone(m) }), bin: (pid, b) => snaps.set(pid, decodeSnap(b)) }, rng(seed));
  return { sim, msgs, snaps };
}
const run = (s: Sim, n: number) => { for (let i = 0; i < n; i++) s.tick(); };
type P = Sim['players'][number];
type E = Sim['ents'][number];
const ZERO: Input = { mx: 0, mz: 0, btn: 0, act: 0 };
/** Runs n ticks with these people holding these keys and everybody else standing still. */
function play(sim: Sim, n: number, who: [P, Partial<Input> | ((i: number) => Partial<Input>)][]) {
  for (const p of sim.players) p.last = ZERO;
  const f = who.map(([p, i]) => [p, typeof i === 'function' ? i : () => i] as const);
  for (let i = 0; i < n; i++) { for (const [p, g] of f) { p.primed = true; p.queue = [{ seq: p.ack + 1, inp: { ...ZERO, ...g(i) } }]; } sim.tick(); }
  for (const [p] of f) p.last = ZERO;
}
const put = (e: E, x: number, z: number, yaw = 0) => Object.assign(e, { x, z, yaw, vx: 0, vz: 0, sx: 0, sz: 0, mode: 0, modeT: 0 });
function started(humans = 5, seed = 1) {
  const r = room(seed);
  const pids = Array.from({ length: humans }, (_, i) => r.sim.join('P' + i));
  r.sim.message(pids[0], { t: 'start' });
  run(r.sim, RULES.prep * 30 + 2);
  assert.equal(r.sim.phase, PHASE.PLAY);
  const guard = r.sim.players.find((p) => p.guard)!, actors = r.sim.players.filter((p) => !p.guard);
  r.sim.nextEvent = 1e9; r.sim.calm = 0; // no surprises unless the test asks for them
  return { ...r, guard, actors };
}
/** An empty stage: the crowd waits in the far corner. */
function clear(sim: Sim, keep: E[] = []) { for (const e of sim.ents) if (!keep.includes(e)) { put(e, -20 + (e.id % 7) * 0.8, 12 + (e.id % 5) * 0.8); if (!e.pid) e.brain.stop(1e6); } }
const kinds = (msgs: { pid: number; m: ServerMsg }[], pid: number) => msgs.flatMap((x) => (x.pid === pid && x.m.t === 'fx' ? [x.m.kind] : []));

test('every place people go is walkable and reachable', () => {
  const all = [...SPOTS, ...QUEUE, ...DOORS, ...STATIONS.slice(0, 7), FITTING, CHICKEN_DROP, { x: EXIT.x, z: 16.4 }, ...DROPS];
  for (const s of all) {
    for (const b of BOXES) assert.ok(!(s.x > b.x0 && s.x < b.x1 && s.z > b.z0 && s.z < b.z1), `spot inside ${b.kind} ${s.x},${s.z}`);
    const end = findPath(16.5, 12, s.x, s.z).at(-1);
    assert.ok(end && Math.hypot(end.x - s.x, end.z - s.z) < 0.5, `no path to ${s.x},${s.z}`);
    const e: Body = { x: s.x, z: s.z, vx: 0, vz: 0, yaw: 0, mode: 0, modeT: 0, load: 0, item: 0, zip: 0 };
    stepBody(e, ZERO, false);
    assert.ok(Math.hypot(e.x - s.x, e.z - s.z) < 0.2, `spot too close to furniture ${s.x},${s.z}`);
  }
  assert.ok(QUEUE.length >= RULES.crowd + 4, 'room for everyone in the queue');
});

test('round starts with a full crowd and the guard is never told who is human', () => {
  const { sim, msgs, guard, snaps } = started();
  assert.equal(sim.ents.length, RULES.crowd + 5);
  assert.equal(new Set(sim.ents.map((e) => e.id)).size, sim.ents.length);
  const states = msgs.filter((x) => x.pid === guard.pid && x.m.t === 'state' && (x.m.phase === PHASE.PREP || x.m.phase === PHASE.PLAY));
  assert.ok(states.length);
  for (const { m } of states) if (m.t === 'state') for (const p of m.players) if (!p.guard) assert.equal(p.ent, 0);
  assert.ok(msgs.findLast((x) => x.pid === guard.pid && x.m.t === 'ents' && x.m.ents.length === 1), 'guard is blind while the others dress up');
  assert.ok(!msgs.some((x) => x.pid === guard.pid && x.m.t === 'mission'), 'secret missions stay secret');
  assert.ok(snaps.get(guard.pid)!.ents.length > 0);
});

test('catching a human scores, catching an NPC gets the guard scolded', () => {
  const { sim, guard, actors } = started();
  const g = guard.ent!, a = actors[0].ent!, n = sim.ents.find((e) => !e.pid)!, w = sim.whistles;
  clear(sim, [g, n]); put(g, 11, 12.5); put(n, 11, 13.7); n.brain.stop(1e6);
  play(sim, 40, [[guard, (i) => ({ act: i ? 0 : ACT.WHISTLE })]]);
  assert.equal(sim.whistles, w - 1); assert.equal(g.mode, MODE.SCOLDED); assert.equal(guard.score, 0);
  clear(sim, [g, a]); put(g, 11, 12.5); put(a, 11, 13.7);
  play(sim, 40, [[guard, (i) => ({ act: i ? 0 : ACT.WHISTLE })]]);
  assert.equal(actors[0].caught, true); assert.equal(guard.score, 2); assert.ok(!sim.ents.includes(a));
});

test('each simple job takes its time, leaves a mark and reaches the guard late', () => {
  for (const s of [ST.CRABS, ST.TAGS, ST.SAUSAGE, ST.MUSIC, ST.CANS]) {
    const { sim, actors, guard, msgs } = started(), a = actors[0], S = STATIONS[s], need = Math.ceil(S.seconds * 30);
    clear(sim); put(a.ent!, S.x, S.z, S.yaw);
    play(sim, need - 5, [[a, { btn: BTN_WORK }]]); assert.equal(sim.doneCount, 0, `${s} too quick`);
    play(sim, 10, [[a, { btn: BTN_WORK }]]); assert.equal(sim.done, 1 << s, `job ${s}`); assert.equal(a.score, 1);
    assert.ok(kinds(msgs, guard.pid).includes('noise')); assert.ok(!kinds(msgs, guard.pid).includes('alarm'));
    run(sim, RULES.alarmDelay * 30 + 5);
    const al = msgs.find((x) => x.pid === guard.pid && x.m.t === 'fx' && x.m.kind === 'alarm')!.m;
    assert.ok(al.t === 'fx' && al.n === s && Math.hypot(al.x - S.x, al.z - S.z) < 2);
    assert.ok(sim.calm > 0, 'a pause before the next one');
  }
});

test('the chicken is stolen, passed on and stuffed in a locker', () => {
  const { sim, actors, guard, msgs, snaps } = started(), [a, b] = actors, S = STATIONS[ST.CHICKEN];
  clear(sim); put(a.ent!, S.x, S.z, S.yaw);
  play(sim, S.seconds * 30 + 5, [[a, { btn: BTN_WORK }]]);
  assert.equal(a.ent!.chicken, true); assert.equal(sim.done, 0);
  assert.ok(msgs.every((x) => x.pid !== guard.pid || x.m.t !== 'world' || x.m.chicken !== 1), 'the guard is not told the chicken is walking about');
  put(a.ent!, 11, 12.5, 0); put(b.ent!, 11, 13.7, Math.PI);
  play(sim, 30, [[a, (i) => ({ act: i ? 0 : ACT.PASS })]]);
  assert.equal(a.ent!.chicken, false); assert.equal(b.ent!.chicken, true); assert.equal(b.ent!.load, 1);
  assert.ok(snaps.get(a.pid)!.ents.find((e) => e.id === b.ent!.id)!.flags & 1, 'the bulge shows');
  put(b.ent!, CHICKEN_DROP.x, CHICKEN_DROP.z, CHICKEN_DROP.yaw);
  play(sim, 45, [[b, { btn: BTN_WORK }]]);
  assert.equal(sim.done, 1 << ST.CHICKEN); assert.equal(b.ent!.load, 0); assert.equal(b.score, 1);
});

test('a chicken goes back on the counter when its carrier is caught', () => {
  const { sim, guard, actors } = started(), a = actors[0].ent!, g = guard.ent!;
  clear(sim); put(g, 11, 12.5); put(a, 11, 13.7); a.chicken = true; a.load = 1; sim.chicken = 1;
  play(sim, 40, [[guard, (i) => ({ act: i ? 0 : ACT.WHISTLE })]]);
  assert.equal(actors[0].caught, true); assert.equal(sim.chicken, 0);
});

test('the mannequin takes two people', () => {
  const { sim, actors } = started(), [a, b] = actors, m = sim.mannequin;
  clear(sim); put(a.ent!, m.x + 0.9, m.z + 0.7);
  play(sim, 60, [[a, { btn: BTN_WORK }]]); assert.equal(sim.mannequin.s, 'home');
  put(b.ent!, m.x - 0.9, m.z + 0.7);
  play(sim, 4, [[a, { btn: BTN_WORK }], [b, { btn: BTN_WORK }]]);
  assert.equal(sim.mannequin.s, 'carry'); assert.equal(a.ent!.load, 2);
  put(b.ent!, a.ent!.x + 6, a.ent!.z + 1); run(sim, 2); assert.equal(sim.mannequin.s, 'down', 'too far apart: they drop it');
  for (const [e, s] of [[a.ent!, 1], [b.ent!, -1]] as const) put(e, m.x + 0.9 * s, m.z + 0.7);
  play(sim, 4, [[a, { btn: BTN_WORK }], [b, { btn: BTN_WORK }]]); assert.equal(m.s, 'carry');
  play(sim, 5, [[a, { btn: BTN_WORK }]]); assert.equal(m.s, 'carry', 'the hold that lifted it does not drop it');
  play(sim, 2, [[a, {}]]); play(sim, 40, [[a, { btn: BTN_WORK }], [b, { btn: BTN_WORK }]]);
  assert.equal(m.s, 'down', 'a fresh press sets it down, and holding on does not lift it again'); assert.equal(a.ent!.load + b.ent!.load, 0);
  const D = DROPS[m.to], wrong = DROPS[(m.to + 1) % 4], both = (q: { x: number; z: number }) => { put(a.ent!, q.x + 0.6, q.z); put(b.ent!, q.x - 0.6, q.z); };
  both(wrong);
  a.ent!.load = b.ent!.load = 2; Object.assign(sim.mannequin, { s: 'carry', a: a.ent!.id, b: b.ent!.id }); run(sim, 2); assert.equal(sim.done, 0, 'not the place that was drawn');
  both(D); run(sim, 2);
  assert.equal(sim.done, 1 << ST.MANNEQUIN); assert.equal(a.score, 3); assert.equal(b.score, 3); assert.equal(sim.doneCount, 2); assert.equal(a.ent!.load, 0);
});

test('with a sign on the back, even the guard can be shoved over', () => {
  const { sim, guard, actors, snaps } = started(), a = actors[0], g = guard.ent!, S = STATIONS[ST.STICKER];
  clear(sim); put(g, 11, 12.5, 0); put(a.ent!, 11, 11.7, 0);
  play(sim, 10, [[a, (i) => ({ act: i ? 0 : ACT.PUSH })]]); assert.notEqual(g.mode, MODE.FALL);
  put(a.ent!, 11, 11.7, 0);
  play(sim, S.seconds * 30 + 5, [[a, { btn: BTN_WORK }]]); assert.equal(g.sticker, true);
  assert.equal(snaps.get(guard.pid)!.done, 0, 'the guard has no idea');
  put(g, 11, 12.5, 0); put(a.ent!, 11, 11.7, 0);
  play(sim, 12, [[a, (i) => ({ act: i ? 0 : ACT.PUSH })]]); assert.equal(g.mode, MODE.FALL);
});

test('the guard picks the kind of question, and one of four answers is right', () => {
  for (let ask = 1; ask <= 4; ask++) for (const good of [true, false]) {
    const { sim, guard, actors, snaps, msgs } = started(), a = actors[0], b = actors[1], g = guard.ent!;
    clear(sim); put(g, 11, 12.5, 0); put(a.ent!, 11, 13.9, Math.PI); msgs.length = 0;
    play(sim, 6, [[guard, (i) => ({ act: i ? 0 : ACT.ASK + ask })]]); assert.equal(a.ent!.mode, MODE.ASKED);
    assert.deepEqual([snaps.get(a.pid)!.asked, snaps.get(a.pid)!.key, snaps.get(guard.pid)!.asked], [ask, 0, 0], 'the right answer is not given away');
    const got = (p: P, t: string) => msgs.filter((m) => m.pid === p.pid && m.m.t === t).map((m) => m.m as any), right = a.ent!.prompt!.key;
    assert.equal(got(a, 'quiz').length, 1); assert.equal(got(a, 'quiz')[0].right, undefined); assert.equal(got(guard, 'quiz').length, 1); assert.equal(got(b, 'quiz').length, 0);
    const pick = good ? right : (right % 4) + 1; play(sim, 3, [[a, (i) => ({ act: i ? 0 : ACT.REPLY + pick })]]);
    assert.equal(a.ent!.mode, good ? MODE.THUMB : MODE.FLUB); assert.deepEqual(got(guard, 'quizend').map((m) => [m.pick, m.right]), [[pick, right]]);
    assert.ok(guard.askCool <= RULES.askCool && guard.askCool > RULES.askCool - 1, 'the wait runs from the answer');
  }
});
test('every question has four different answers, and none comes back before the rest have been asked', () => {
  for (const [bank, kind] of [[TRICKS, 2], [FACTS, 3], [SHOP, 4]] as const) for (const row of bank) { assert.equal(new Set(row.slice(1)).size, 4, row[0]); assert.ok(row[0].length < 62, `${kind} ${row[0]}`); }
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, used = new Set<string>(), seen = new Set<string>(), spots = [0, 0, 0, 0, 0];
  for (let i = 0; i < 2000; i++) { const z = quiz(1 + (i % 4), r, new Set()); assert.equal(new Set(z.a).size, 4); spots[z.right]++; const m = /^(\d+) (.) (\d+)(?: \+ (\d+))? = \?$/.exec(z.q); if (m) assert.equal(Number(z.a[z.right - 1]), (m[2] === '+' ? +m[1] + +m[3] : m[2] === '×' ? +m[1] * +m[3] : +m[1] - +m[3]) + +(m[4] ?? 0), z.q); else if (i % 4 === 0) assert.fail(z.q); }
  assert.ok(Math.min(...spots.slice(1)) > 400, 'right answers are spread over A to D');
  for (let i = 0; i < FACTS.length; i++) seen.add(quiz(3, r, used).q); assert.equal(seen.size, FACTS.length); assert.ok(quiz(3, r, used).q);
});
test('no answer is wrong too, and the guard has to wait before asking again', () => {
  const { sim, guard, actors } = started(), a = actors[0], g = guard.ent!, ask = () => play(sim, 3, [[guard, (i) => ({ act: i ? 0 : ACT.ASK + 2 })]]);
  clear(sim); put(g, 11, 12.5, 0); put(a.ent!, 11, 13.9, Math.PI); ask(); assert.equal(a.ent!.mode, MODE.ASKED);
  play(sim, Math.round(RULES.askTime * 30) - 6, []); assert.equal(a.ent!.mode, MODE.ASKED, 'held until time is up'); play(sim, 6, []); assert.equal(a.ent!.mode, MODE.FLUB);
  play(sim, 60, []); ask(); assert.notEqual(a.ent!.mode, MODE.ASKED); assert.ok(guard.askCool > 5);
  play(sim, RULES.askCool * 30, []); put(g, 11, 12.5, 0); put(a.ent!, 11, 13.9, Math.PI); ask(); assert.equal(a.ent!.mode, MODE.ASKED);
});
test('computer shoppers take their time over an answer and are wrong now and then', () => {
  const { sim, guard } = started(), g = guard.ent!, n = sim.ents.find((e) => !e.pid && !e.guard)!; let good = 0, bad = 0; const took: number[] = [];
  for (let i = 0; i < 80; i++) { clear(sim); sim.time = 200; guard.askCool = 0; put(g, 11, 12.5, 0); put(n, 11, 13.9, Math.PI); n.mode = MODE.FREE; g.mode = MODE.FREE; play(sim, 2, [[guard, (k) => ({ act: k ? 0 : ACT.ASK + 1 + (i % 4) })]]); assert.equal(n.mode, MODE.ASKED); let t = 0; while (n.mode === MODE.ASKED) { play(sim, 1, []); t++; } took.push(t / 30); if (n.mode === MODE.THUMB) good++; else { assert.equal(n.mode, MODE.FLUB); bad++; } }
  assert.ok(good > 52 && bad > 4, `${good} right, ${bad} wrong`); assert.ok(Math.min(...took) > 2.8 && Math.max(...took) < 9.2);
});
test('enough mischief opens the doors, and walking out wins', () => {
  const { sim, actors, guard } = started();
  const jobs = [ST.CRABS, ST.TAGS, ST.SAUSAGE, ST.MUSIC, ST.CANS], a = actors[0];
  clear(sim); put(guard.ent!, -20, 14); sim.done = 1 << ST.MANNEQUIN; // worth two
  for (const j of jobs.slice(0, sim.quota - 2)) { const T = STATIONS[j]; assert.equal(sim.phase, PHASE.PLAY); sim.calm = 0; put(a.ent!, T.x, T.z, T.yaw); play(sim, Math.ceil(T.seconds * 30) + 5, [[a, { btn: BTN_WORK }]]); }
  assert.equal(sim.phase, PHASE.ESCAPE);
  const before = a.score;
  put(a.ent!, EXIT.x, 15.2); play(sim, 40, [[a, { mz: 127 }]]);
  assert.equal(a.escaped, true); assert.equal(a.score, before + 2);
  sim.time = 0.05; run(sim, 4);
  assert.equal(sim.phase, PHASE.REVEAL); assert.equal(actors[1].caught, true, 'locked in');
});

test('nobody out in time means the guard wins, and so does running down the clock', () => {
  const r = started(); (r.sim as unknown as { startEscape(): void }).startEscape(); clear(r.sim); r.sim.time = 0.05; run(r.sim, 4);
  const end = r.msgs.findLast((x) => x.m.t === 'result')!.m; assert.ok(end.t === 'result' && end.winner === 'guard');
  const q = started(); q.sim.time = 0.05; run(q.sim, 4);
  const e2 = q.msgs.findLast((x) => x.m.t === 'result')!.m; assert.ok(e2.t === 'result' && e2.winner === 'guard');
});

test('only the guard can run, and running through a puddle still ends on your backside', () => {
  const S = STATIONS[ST.CRABS], go = (guard: boolean, btn: number, zip = 0) => {
    const e: Body = { x: S.x, z: S.z + 1, vx: 0, vz: 0, yaw: 0, mode: 0, modeT: 0, load: 0, item: 0, zip }; let wet = false, fell = false, top = 0;
    for (let i = 0; i < 40; i++) { stepBody(e, { ...ZERO, mz: i % 40 < 20 ? 127 : -127, btn }, guard); wet ||= inWet(e); fell ||= e.mode === MODE.FALL; if (!fell) top = Math.max(top, Math.hypot(e.vx, e.vz)); }
    assert.ok(wet); return { fell, top };
  };
  assert.equal(go(true, BTN_RUN).fell, true); assert.equal(go(true, 0).fell, false);
  for (const zip of [0, ZIP.SODA]) assert.equal(go(false, BTN_RUN, zip).fell, false);
  assert.equal(go(false, BTN_RUN).top, go(false, 0).top, 'Shift does nothing for a saboteur');
});

test('running in circles does not shake off the guard', () => {
  const { sim, guard, actors } = started(), g = guard.ent!, a = actors[0].ent!;
  // laps round one block of furniture, with one side of it as a head start
  const box = BOXES.filter((b) => b.x1 - b.x0 > 1.5 && b.z1 - b.z0 > 1.5 || b.x1 - b.x0 > 3).find((b) => { const m = 0.7; return [[b.x0 - m, b.z0 - m], [b.x1 + m, b.z0 - m], [b.x1 + m, b.z1 + m], [b.x0 - m, b.z1 + m]].every(([x, z]) => free(x, z) && !inWet({ x, z }) && !inPit({ x, z })); })!;
  const m = 0.7, lap = [[box.x0 - m, box.z0 - m], [box.x1 + m, box.z0 - m], [box.x1 + m, box.z1 + m], [box.x0 - m, box.z1 + m]];
  const L = lap.map(([x, z], i) => Math.hypot(lap[(i + 1) % 4][0] - x, lap[(i + 1) % 4][1] - z)), total = L.reduce((p, c) => p + c, 0);
  clear(sim); put(g, lap[0][0], lap[0][1]); put(a, lap[1][0], lap[1][1]);
  const chase = (e: E, k: { i: number }) => { const [x, z] = lap[k.i % 4], d = Math.hypot(x - e.x, z - e.z); if (d < 0.35) k.i++; return { mx: Math.round(((x - e.x) / d) * 127), mz: Math.round(((z - e.z) / d) * 127), btn: BTN_RUN }; };
  const kg = { i: 1 }, ka = { i: 2 }; let ticks = 0;
  while (ticks < 30 * 15 && !(Math.hypot(g.x - a.x, g.z - a.z) < 2.2 && lineClear(g.x, g.z, a.x, a.z, 0.02))) { play(sim, 1, [[guard, () => chase(g, kg)], [actors[0], () => chase(a, ka)]]); ticks++; }
  console.log('lap', total.toFixed(1), 'm, head start', L[0].toFixed(1), 'm, caught up after', (ticks / 30).toFixed(1), 's');
  assert.ok(ticks < 30 * 7);
});

test('the fitting room changes clothes and the staff door moves you elsewhere', () => {
  const { sim, actors } = started(), a = actors[0], look = a.ent!.look;
  clear(sim); put(a.ent!, FITTING.x, FITTING.z); play(sim, 50, [[a, { btn: BTN_WORK }]]);
  assert.notDeepEqual(a.ent!.look, look); assert.equal(a.ent!.mode, MODE.FREE);
  const d = DOORS[0]; put(a.ent!, d.x, d.z); play(sim, 2, [[a, {}]]); play(sim, 50, [[a, { btn: BTN_WORK }]]);
  assert.ok(Math.hypot(a.ent!.x - d.x, a.ent!.z - d.z) > 5); assert.ok(DOORS.some((q) => Math.hypot(q.x - a.ent!.x, q.z - a.ent!.z) < 1));
});

test('every loudspeaker event runs its course and hands the shop back', () => {
  for (const id of [EV.DANCE, EV.FREEZE, EV.QUEUE, EV.SALE, EV.DARK, EV.STAR]) {
    const { sim, msgs, actors } = started(5, id + 20); clear(sim, sim.ents.filter((e) => !e.pid)); for (const e of sim.ents) if (!e.pid) e.brain.stop(10);
    sim.beginEvent(id); assert.ok(msgs.some((x) => x.pid === actors[0].pid && x.m.t === 'event' && x.m.id === id));
    run(sim, 30 * 26); assert.equal(sim.event.id, 0, `event ${id} ended`);
    assert.ok(!sim.ents.some((e) => e.mode === MODE.STATUE || e.star || e.prompt));
  }
});

test('at every event each and every computer shopper joins in', () => {
  for (const seed of [3, 14, 25, 36, 47, 58, 69]) for (const id of [EV.DANCE, EV.FREEZE, EV.QUEUE, EV.SALE, EV.DARK, EV.STAR]) {
    const { sim } = started(5, seed * 10 + id); run(sim, 30 * 12); // let them scatter, pick things up and hide in cartons
    sim.players.forEach((p) => { if (p.ent) p.ent.goneT = 0; }); sim.nextEvent = 1e9; const npcs = sim.ents.filter((e) => !e.pid), say = (e: E) => `event ${id} seed ${seed}: shopper ${e.id} mode ${e.mode} at ${e.x.toFixed(1)},${e.z.toFixed(1)}`;
    sim.beginEvent(id); const total = { [EV.DANCE]: 6.4, [EV.FREEZE]: 4, [EV.QUEUE]: 13, [EV.SALE]: 18, [EV.DARK]: 9, [EV.STAR]: 20 }[id]!, danced = new Map(npcs.map((e) => [e, new Set<number>()])), fell = new Set<E>(); // flat on the floor when the music starts is an excuse anybody can see
    run(sim, 91); assert.equal(sim.event.warn, false);
    while (sim.event.id === id && sim.event.t > 0.2) {
      sim.tick(); for (const e of npcs) assert.ok(e.mode === MODE.FALL || Math.hypot(e.vx, e.vz) < 3.2, say(e) + ' is running'); const el = total - sim.event.t, star = sim.event.star;
      for (const e of npcs) {
        if (e.mode === MODE.FALL) fell.add(e);
        assert.notEqual(e.mode, MODE.FLUB, say(e)); assert.notEqual(e.mode, MODE.BOX, say(e));
        if (id === EV.DANCE && e.mode >= MODE.STEP1 && e.mode < MODE.STEP1 + 4) danced.get(e)!.add(sim.event.step);
        if (id === EV.FREEZE && el > 0.5) assert.ok(e.mode === MODE.STATUE && Math.hypot(e.vx, e.vz) < 0.2, say(e));
        if (id === EV.DARK && el > 0.6) assert.ok(Math.hypot(e.vx, e.vz) < 0.4, say(e));
        if (id === EV.QUEUE && el > 11) assert.ok(QUEUE.some((q) => Math.hypot(q.x - e.x, q.z - e.z) < 0.9), say(e));
        if (id === EV.SALE && el > 16) assert.ok(Math.hypot(sim.event.x - e.x, sim.event.z - e.z) < 6.5, say(e));
        if (id === EV.STAR && el > 18.5 && e !== star) assert.ok(e.mode === MODE.PHOTO && Math.hypot(star!.x - e.x, star!.z - e.z) < 6.5, say(e) + ` star ${star!.x.toFixed(1)},${star!.z.toFixed(1)}`);
      }
    }
    if (id === EV.DANCE) for (const [e, s] of danced) assert.ok(s.size === 4 || (fell.has(e) && s.size === 3), say(e) + ` danced ${[...s]}`);
  }
});

test('people already caught choose the next event', () => {
  const { sim, actors, snaps } = started(); const a = actors[0];
  a.caught = true; sim.nextEvent = 1; sim.message(actors[1].pid, { t: 'pick', n: 1 }); assert.equal(sim.chosen, -1);
  sim.message(a.pid, { t: 'pick', n: 1 }); const want = sim.options[1]; run(sim, 40);
  assert.equal(sim.event.id, want); assert.equal(snaps.get(a.pid)!.ev, want);
});

test('push knocks the person in front down', () => {
  const { sim, actors: [a, b] } = started(3), p = a.pid; clear(sim);
  put(a.ent!, 11, 12.5, 0); put(b.ent!, 11, 13.5);
  sim.binary(p, encodeInputs(1, Array.from({ length: 12 }, (_, i) => ({ ...ZERO, act: i ? 0 : ACT.PUSH }))));
  run(sim, 9);
  assert.equal(b.ent!.mode, MODE.FALL);
});

test('a full game of bots finishes, with nobody inside furniture', () => {
  const { sim } = room(7); const p = sim.join('Host');
  for (let i = 0; i < 4; i++) sim.message(p, { t: 'bot' });
  sim.message(p, { t: 'start' });
  sim.players[0].bot = true; sim.players[0].online = false; // hand the host over to a bot too
  let caught = 0, done = 0, bad = 0;
  const seen = new Set<number>();
  for (let i = 0; i < 30 * 60 * 32 && sim.phase !== PHASE.FINAL; i++) {
    sim.tick();
    if (sim.phase === PHASE.REVEAL && !seen.has(sim.round)) { caught += sim.players.filter((q) => q.caught).length; done += sim.doneCount; seen.add(sim.round); }
    if (i % 30 === 0) for (const e of sim.ents) for (const b of BOXES)
      if (e.x > b.x0 - RADIUS + 0.12 && e.x < b.x1 + RADIUS - 0.12 && e.z > b.z0 - RADIUS + 0.12 && e.z < b.z1 + RADIUS - 0.12) bad++;
  }
  assert.equal(sim.phase, PHASE.FINAL); assert.equal(seen.size, 5); assert.ok(done > 5); assert.ok(caught > 0); assert.equal(bad, 0);
});

test('the waiting room has no characters, also after a game', () => {
  const { sim, msgs } = room(3), a = sim.join('A'), b = sim.join('B'); sim.message(a, { t: 'bot' });
  sim.binary(a, encodeInputs(1, Array.from({ length: 12 }, () => ({ ...ZERO, mx: 127 })))); run(sim, 30);
  assert.equal(sim.ents.length, 0); assert.ok(sim.players.every((p) => !p.ent));
  sim.message(a, { t: 'start' }); assert.ok(sim.players.every((p) => p.ent)); run(sim, 5);
  sim.phase = PHASE.FINAL; sim.message(a, { t: 'lobby' }); run(sim, 5);
  assert.equal(sim.phase, PHASE.LOBBY); assert.equal(sim.ents.length, 0); assert.ok(sim.players.every((p) => !p.ent && !p.guard && !p.late));
  const last = msgs.findLast((x) => x.pid === b && x.m.t === 'ents')!.m; assert.ok(last.t === 'ents' && last.self === 0 && !last.ents.length);
  sim.message(a, { t: 'start' }); assert.equal(sim.phase, PHASE.PREP); assert.ok(sim.players.every((p) => p.ent));
});

test('everyone can rename themselves in the waiting room, not during a round', () => {
  const { sim, msgs } = room(), a = sim.join('A'), b = sim.join('B'), name = (pid: number) => sim.players.find((p) => p.pid === pid)!.name;
  sim.message(b, { t: 'name', name: '  <Tèo>  ' }); assert.equal(name(b), 'Tèo'); assert.equal(name(a), 'A');
  const st = msgs.findLast((x) => x.pid === a && x.m.t === 'state')!.m; assert.ok(st.t === 'state' && st.players.some((p) => p.name === 'Tèo'));
  sim.message(b, { t: 'name', name: '   ' }); assert.equal(name(b), 'Tèo');
  sim.message(a, { t: 'start' }); sim.message(b, { t: 'name', name: 'Khác' }); assert.equal(name(b), 'Tèo');
});

test('a peel floors the next one to step on it, guard included, but not whoever just dropped it', () => {
  const { sim, guard, actors: [a] } = started(3); clear(sim, [guard.ent!]); sim.things = []; sim.restock = sim.restock.map(() => 1e9);
  put(a.ent!, 11, 13, Math.PI); put(guard.ent!, 18, 13.2, -Math.PI / 2); a.ent!.item = ITEM.BANANA;
  play(sim, 20, [[a, (i) => ({ act: i ? 0 : ACT.USE })]]); assert.equal(sim.peels.length, 1); assert.equal(a.ent!.item, 0);
  const q = sim.peels[0]; assert.ok(Math.hypot(q.x - 11, q.z - 13.5) < 0.1);
  play(sim, 15, [[a, { mz: 127 }]]); assert.notEqual(a.ent!.mode, MODE.FALL);
  put(a.ent!, -20, 14); put(guard.ent!, 13, q.z, -Math.PI / 2); play(sim, 60, [[guard, { mx: -127, btn: BTN_RUN }]].slice(0, 1) as never);
  assert.equal(sim.peels.length, 0); assert.equal(guard.stats.slips, 1);
});

test('picking up: only your own side\'s things, one at a time, and it is replaced later', () => {
  const { sim, guard, actors: [a] } = started(3); clear(sim, [guard.ent!]);
  sim.restock = sim.restock.map(() => 1e9); sim.errand = 1e9; sim.things = [{ id: 900, k: ITEM.SODA, x: 11, z: 13 }, { id: 901, k: ITEM.LAMP, x: 11.3, z: 13 }];
  put(a.ent!, 11, 12.4); put(guard.ent!, 11.6, 13.6); const use = (i: number) => ({ act: i ? 0 : ACT.USE });
  play(sim, 20, [[guard, use]]); assert.equal(guard.ent!.item, ITEM.LAMP); assert.equal(sim.things.length, 1);
  play(sim, 20, [[a, use]]); assert.equal(a.ent!.item, ITEM.SODA); assert.equal(sim.things.length, 0); assert.ok(sim.restock[2] < 1e9 + 1);
});

test('soda makes for a brisk walk, slower than the guard at a run; coffee makes the guard faster still', () => {
  const top = (guard: boolean, zip: number) => { const e: Body = { x: -10, z: 14, vx: 0, vz: 0, yaw: 1.57, mode: 0, modeT: 0, load: 0, item: 0, zip }; let v = 0; for (let i = 0; i < 40; i++) { stepBody(e, { ...ZERO, mx: 127, btn: BTN_RUN }, guard); v = Math.max(v, Math.hypot(e.vx, e.vz)); } return v; };
  const walk = top(false, 0), soda = top(false, ZIP.SODA), hic = top(false, ZIP.HIC), run = top(true, 0), coffee = top(true, ZIP.COFFEE);
  assert.ok(soda > walk * 1.25 && soda < run * 0.8, `${walk} ${soda} ${run}`); assert.equal(hic, walk); assert.ok(coffee > run * 1.15);
});

test('under a carton you creep, cannot work, and come out again', () => {
  const { sim, actors: [a] } = started(3); clear(sim); put(a.ent!, 11, 13); a.ent!.item = ITEM.BOX;
  play(sim, 30, [[a, (i) => ({ mx: 127, act: i ? 0 : ACT.USE, btn: BTN_WORK | BTN_RUN })]]); assert.equal(a.ent!.mode, MODE.BOX); assert.ok(Math.hypot(a.ent!.vx, a.ent!.vz) < 1.2);
  play(sim, 3, [[a, (i) => ({ act: i ? 0 : ACT.USE })]]); assert.equal(a.ent!.mode, MODE.FREE);
});

test('the lamp shows fresh stains nearby, and a shove passes the stain on', () => {
  const { sim, guard, actors: [a, b], snaps } = started(3); clear(sim, [guard.ent!]); void snaps;
  put(guard.ent!, 11, 12.4); put(a.ent!, 13, 12.4, 0); put(b.ent!, 13, 13.4); a.ent!.ink = RULES.ink; guard.ent!.item = ITEM.LAMP;
  play(sim, 5, [[guard, (i) => ({ act: i ? 0 : ACT.USE })]]); assert.ok(a.ent!.lit); assert.ok(!b.ent!.lit);
  play(sim, 12, [[a, (i) => ({ act: i ? 0 : ACT.PUSH })]]); assert.ok(b.ent!.lit); play(sim, RULES.lamp, []); assert.ok(!a.ent!.lit);
});

test('who guards first is drawn at random, and everyone gets one turn', () => {
  const first = new Map<number, number>();
  for (let seed = 1; seed <= 200; seed++) {
    const { sim } = room(seed * 7919); const pids = Array.from({ length: 4 }, (_, i) => sim.join('P' + i));
    sim.message(pids[0], { t: 'start' }); assert.equal(new Set(sim.order).size, 4);
    const g = sim.guard!.pid; first.set(g, (first.get(g) ?? 0) + 1);
  }
  assert.equal(first.size, 4); for (const n of first.values()) assert.ok(n > 25, `lopsided draw ${[...first]}`);
});

test('someone who arrives mid-round watches, then plays', () => {
  const { sim, msgs, guard, actors } = started(3), pid = sim.join('Muộn'), p = sim.players.find((q) => q.pid === pid)!;
  assert.equal(p.ent, null); assert.equal(p.late, true); assert.ok(!sim.ents.some((e) => e.pid === pid));
  const st = msgs.findLast((x) => x.pid === pid && x.m.t === 'state')!.m; assert.ok(st.t === 'state' && st.players.find((q) => q.pid === pid)!.late);
  for (const a of actors) { clear(sim); put(guard.ent!, 11, 12.5); put(a.ent!, 11, 13.7); play(sim, 60, [[guard, (i) => ({ act: i ? 0 : ACT.WHISTLE })]]); }
  assert.equal(sim.phase, PHASE.REVEAL, 'the round does not wait for a spectator'); assert.equal(p.score, 0);
  run(sim, RULES.reveal * 30 + 5);
  assert.equal(sim.phase, PHASE.PREP); assert.equal(p.late, false); assert.ok(p.ent); assert.equal(sim.order.length, 4);
});

test('only the host opens the room to the public', () => {
  const { sim } = room(), a = sim.join('A'), b = sim.join('B');
  sim.message(b, { t: 'pub', on: true }); assert.equal(sim.pub, false);
  sim.message(a, { t: 'pub', on: true }); assert.equal(sim.pub, true);
});

test('someone who drops out can come back to the same character', () => {
  const { sim, actors } = started();
  const a = actors[1], id = a.ent!.id;
  sim.leave(a.pid); run(sim, 60);
  assert.equal(sim.join('x', a.token), a.pid);
  assert.equal(a.ent!.id, id); assert.equal(a.online, true);
});

test('people who lost their tab get their seat back, and a full room gives away seats left empty', () => {
  const { sim, actors } = started(7), [a, b, c] = actors, key = a.token;
  assert.equal(sim.join('Lạ'), -1); // seven people are really here
  assert.equal(sim.join('Lạ', key, true), -1); // a second tab cannot push the first one out
  sim.leave(a.pid); run(sim, 30);
  assert.equal(sim.join('Lạ'), -1); // just stepped out: the seat is held
  assert.equal(sim.join(a.name), a.pid); // new tab, no key, same name
  assert.notEqual(a.token, key); assert.equal(a.online, true); assert.equal(sim.players.length, 7);
  sim.leave(b.pid); assert.equal(sim.join('Tên mới', b.token, true), b.pid); // the browser remembered the key
  sim.leave(c.pid); run(sim, RULES.holdSeat + 5);
  assert.equal(sim.join('Lạ'), c.pid); assert.equal(c.name, 'Lạ'); assert.equal(sim.players.length, 7);
});

test('the mannequin goes to one of four places, drawn each round, and the guard is not told', () => {
  const seen = new Set<number>();
  for (let i = 1; i < 25; i++) { const { sim, msgs, guard, actors } = started(5, i); seen.add(sim.mannequin.to); const to = (pid: number) => { const w = msgs.findLast((x) => x.pid === pid && x.m.t === 'world')!.m; return w.t === 'world' ? w.mannequin.to : -9; }; assert.equal(to(guard.pid), -1); assert.equal(to(actors[0].pid), sim.mannequin.to); }
  assert.equal(seen.size, 4);
});

test('seven people play with two guards, who work side by side', () => {
  const { sim, msgs, snaps, actors } = started(7), [g1, g2] = sim.guards; assert.equal(sim.guards.length, 2); assert.equal(actors.length, 5);
  assert.equal(sim.join('Lạ'), -1);
  const st = msgs.findLast((x) => x.pid === g1.pid && x.m.t === 'state')!.m; assert.ok(st.t === 'state' && st.rounds === 4 && st.players.every((p) => p.pid === g1.pid || p.pid === g2.pid || p.ent === 0));
  const n = sim.ents.filter((e) => !e.pid), w = sim.whistles, a = actors[0]; clear(sim);
  // a guard cannot be caught by the other one, and both can blow the whistle at once
  put(g1.ent!, 10, 12.5, 0); put(g2.ent!, 10, 13.6, Math.PI); play(sim, 2, [[g1, { act: ACT.WHISTLE }]]); assert.equal(sim.whistles, w); assert.ok(!snaps.get(g1.pid)!.target);
  put(g1.ent!, 8, 12.5, 0); put(g2.ent!, 12, 12.5, 0); put(a.ent!, 8, 13.7); put(n[0], 12, 13.7);
  play(sim, 40, [[g1, (i) => ({ act: i ? 0 : ACT.WHISTLE })], [g2, (i) => ({ act: i ? 0 : ACT.WHISTLE })]]);
  assert.equal(a.caught, true); assert.equal(g1.score, 2); assert.equal(g2.score, 0); assert.equal(g2.stats.wrong, 1); assert.equal(sim.whistles, w - 2);
  // duty goes round in pairs; the last round fills up with somebody who has already been
  const been = new Set([g1.pid, g2.pid]); let rounds = 1;
  for (; rounds < 9; rounds++) { (sim as any).phase = PHASE.REVEAL; sim.time = 0.01; run(sim, 2); if (sim.phase === PHASE.FINAL) break; assert.equal(sim.guards.length, 2); sim.guards.forEach((p) => been.add(p.pid)); }
  assert.equal(rounds, 4); assert.equal(been.size, 7);
});

test('snapshots survive the trip and bad packets are ignored', () => {
  const s: Snap = { tick: 99, phase: 2, time: 123.4, done: 0b10100101, whistles: 3, calm: 7, progress: 0.2, target: PROMPT.DRESS, ev: 6, evWarn: true, evT: 3, key: 4, keyT: 1, asked: 3, ask: 9, pass: 2, watched: true, wait: 42, dressed: true, ack: 70000,
    self: { x: 1.5, z: -2.5, vx: 0.5, vz: 0, yaw: 1, mode: 39, modeT: 300, load: 2, item: 5, zip: 330 }, ents: [{ id: 51, x: -23.5, z: 16.5, yaw: 0, mode: 38, vx: 1, vz: -1, flags: 0x1ff }] };
  const d = decodeSnap(encodeSnap(s)); assert.ok(Math.abs(d.progress - 0.2) < 0.003); assert.deepEqual({ ...d, progress: 0.2 }, s);
  assert.equal(decodeInputs(new ArrayBuffer(3)), null);
  assert.equal(decodeInputs(new Uint8Array([1, 0, 0, 0, 1, 200, 0]).buffer), null);
  const i = [{ mx: -127, mz: 5, btn: 3, act: 16 }];
  assert.deepEqual(decodeInputs(encodeInputs(9, i)), { firstSeq: 9, inputs: i });
});

test('everybody wears one of five colours, and players share theirs with shoppers', () => {
  const { sim: s } = started(5, 5) as any;
  const by = new Map<number, number>(); for (const e of (s as any).ents) if (!e.guard) by.set(e.look.shirt, (by.get(e.look.shirt) ?? 0) + 1);
  assert.ok(by.size <= 5 && [...by.keys()].every((k) => k >= 0 && k < 5)); for (const n of by.values()) assert.ok(n >= 3, `only ${n} in one colour`);
});

test('the guard at a run bowls people over and keeps his feet, nobody else knocks anyone down', () => {
  const { sim, actors: [a, b], guard, msgs } = started(3), go = (p: P, btn: number, n = 22) => { let down = [false, false, false]; for (let i = 0; i < n; i++) { play(sim, 1, [[p, { mz: 127, btn }]]); down = [a, b, guard].map((q, k) => down[k] || q.ent!.mode === MODE.FALL); } return down; };
  const set = (p: P, q: P) => { clear(sim); for (const w of [a, b, guard]) { put(w.ent!, -20, 10); w.ent!.steady = 0; } put(p.ent!, -10.8, 6.9); put(q.ent!, -10.8, 9.2, 3); };
  set(a, b); assert.deepEqual(go(a, 0, 45), [false, false, false]);
  set(a, b); msgs.length = 0; assert.deepEqual(go(a, BTN_RUN), [false, false, false]);
  set(guard, a); assert.deepEqual(go(guard, BTN_RUN), [true, false, false]); assert.ok(kinds(msgs, a.pid).includes('bump'));
});
test('the guard running flat into a shelf brings goods down, walking up to it does not', () => {
  const { sim, actors: [a], guard, msgs } = started(3), s = BOXES.find((b) => b.kind === 'shelf')!, x = (s.x0 + s.x1) / 2; clear(sim);
  const go = (p: P, btn: number) => { let fell = false; put(p.ent!, x, s.z1 + 3); p.ent!.steady = 0; msgs.length = 0; for (let i = 0; i < 40; i++) { play(sim, 1, [[p, { mz: -127, btn }]]); fell ||= p.ent!.mode === MODE.FALL; assert.ok(p.ent!.z > s.z1 + 0.2, 'never into the shelf'); } return [fell, kinds(msgs, a.pid).filter((k) => k === 'crash').length > 0]; };
  assert.deepEqual(go(a, 0), [false, false]); assert.deepEqual(go(a, BTN_RUN), [false, false]);
  put(a.ent!, -20, 10); assert.deepEqual(go(guard, BTN_RUN), [false, true]);
});
test('nobody stands inside anybody else, however crowded it gets', () => {
  const { sim } = started(7, 4); let worst = 9; for (let k = 0; k < 30 * 60; k++) { sim.tick(); if (k % 5) continue; const E = sim.ents.filter((e) => e.mode !== MODE.FALL && !e.goneT); for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) worst = Math.min(worst, Math.hypot(E[i].x - E[j].x, E[i].z - E[j].z)); }
  assert.ok(worst > 0.3, `closest pair ${worst}`);
});

test('after using something you wait half a minute for the next, on either side', () => {
  const { sim, guard, actors: [a], snaps } = started(3); clear(sim, [guard.ent!]); sim.restock = sim.restock.map(() => 1e9); sim.errand = 1e9; const use = (i: number) => ({ act: i ? 0 : ACT.USE });
  for (const [p, k] of [[a, ITEM.SODA], [guard, ITEM.COFFEE]] as const) {
    put(p.ent!, 11, 12.4); p.ent!.item = k; play(sim, 40, [[p, use]]); assert.equal(p.ent!.item, 0); assert.ok(snaps.get(p.pid)!.wait > 25 && snaps.get(p.pid)!.wait <= 30);
    sim.things = [{ id: 900, k, x: 11, z: 13 }]; play(sim, 20, [[p, use]]); assert.equal(p.ent!.item, 0, 'too soon');
    sim.tickNo += 30 * 30; play(sim, 20, [[p, use]]); assert.equal(p.ent!.item, k); put(p.ent!, 5, 14);
  }
});
test('the fitting room works once a round for everybody, and again in the next round', () => {
  const { sim, actors: [a], snaps, msgs } = started(3); clear(sim); sim.ents.forEach((e) => { if (e !== a.ent) e.dressed = true; }); msgs.length = 0; const went = () => kinds(msgs, a.pid).filter((k) => k === 'dress').length;
  const visit = () => { put(a.ent!, FITTING.x, FITTING.z); a.working = false; play(sim, 60, [[a, (i) => ({ btn: i > 1 && i < 6 ? BTN_WORK : 0 })]]); };
  visit(); assert.equal(went(), 1); assert.equal(snaps.get(a.pid)!.dressed, true); visit(); assert.equal(went(), 1);
  sim.startRound(); assert.ok(sim.ents.every((e) => !e.dressed));
});
