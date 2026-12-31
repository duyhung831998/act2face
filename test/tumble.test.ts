import test from 'node:test';
import assert from 'node:assert/strict';
import { Thing, Tumbler, type Post } from '../src/client/tumble.ts';
import { BOXES } from '../src/shared/map.ts';

const X = -10.8, Z = 8; // open floor
const run = (w: Tumbler, sec: number, who: (t: number) => Post[] = () => []) => { for (let t = 0; t < sec; t += 1 / 60) w.step(1 / 60, who(t)); };
const lying = (t: Thing) => { const h = Math.SQRT1_2; t.qx = 0; t.qy = 0; t.qz = h; t.qw = h; t.turn(); return t; };

test('a can on its side rolls, a box does not', () => {
  const w = new Tumbler(), can = w.add(lying(new Thing('round', 0.18, 0.2, 0.18, X, 0.09, Z, 0))), box = w.add(new Thing('box', 0.3, 0.12, 0.2, X + 2, 0.06, Z, 0));
  can.vz = box.vz = 1.5; run(w, 0.6); assert.ok(Math.abs(can.wx - can.vz / 0.09) < 1.5, `rolling without slipping: spin ${can.wx} speed ${can.vz}`);
  run(w, 6); const c = can.z - Z, b = box.z - Z; assert.ok(c > 0.7, `can ${c}`); assert.ok(b < 0.6, `box ${b}`); assert.ok(can.asleep && box.asleep, 'both come to rest');
});
test('things dropped from a shelf come to rest on the floor, not in it and not in the furniture', () => {
  for (const form of ['box', 'round', 'ball'] as const) for (let i = 0; i < 12; i++) {
    const w = new Tumbler(), s = BOXES.find((b) => b.kind === 'shelf')!, t = w.add(new Thing(form, 0.18, form === 'ball' ? 0.18 : 0.3, 0.18, s.x0 + 1 + i * 0.3, 1.5, s.z1 - 0.15, i));
    t.vz = 1.2 + i * 0.1; t.wx = i - 6; t.wz = 3 - i * 0.7; run(w, 9);
    assert.ok(t.asleep, `${form} ${i} still moving: ${Math.hypot(t.vx, t.vy, t.vz).toFixed(2)} spin ${Math.hypot(t.wx, t.wy, t.wz).toFixed(2)}`);
    const low = t.y - t.reach(0, 1, 0); assert.ok(Math.abs(low) < 0.015, `${form} ${i} rests at ${low}`); assert.ok(t.y < 0.16, `${form} ${i} balances on a corner`);
    for (const b of BOXES) assert.ok(!(t.x > b.x0 && t.x < b.x1 && t.z > b.z0 && t.z < b.z1), `${form} ${i} ended inside ${b.kind}`);
  }
});
test('walking nudges it, running sends it flying', () => {
  const far = (v: number) => { let top = 0; const w = new Tumbler(), t = w.add(new Thing('box', 0.3, 0.16, 0.2, X, 0.08, Z, 0)); run(w, 1); for (let i = 0; i < 240; i++) { w.step(1 / 60, [{ x: X, z: Z - 1 + Math.min(i / 60, 0.9 / v) * v, vx: 0, vz: i / 60 < 0.9 / v ? v : 0 }]); top = Math.max(top, t.y); } return [t.z - Z, top]; };
  const [w, wt] = far(2.3), [r, rt] = far(4.3); assert.ok(w > 0.05 && w < 1.5, `walk ${w}`); assert.ok(wt < 0.35, `walk height ${wt}`); assert.ok(r > 1.1 && r > w * 1.4, `run ${r}`); assert.ok(rt > 0.3, `run height ${rt}`);
});
test('a rolling can knocks another one on', () => {
  const w = new Tumbler(), a = w.add(new Thing('ball', 0.24, 0.24, 0.24, X, 0.12, Z, 0)), b = w.add(new Thing('ball', 0.24, 0.24, 0.24, X, 0.12, Z + 1, 0)); run(w, 1); a.wake(); a.vz = 3; run(w, 4); assert.ok(b.z - Z > 1.4, `${b.z - Z}`); assert.ok(b.z > a.z);
});
