// A tumble must never teleport a limb: no body part may jump further in one frame than a fast fall allows,
// and handing over between the walk, the tumble and getting up must not show as a snap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Vector3 } from 'three';
import { Animator } from '../src/client/pose.ts';
import { Rig } from '../src/client/rig.ts';
import { LEN, MODE } from '../src/shared/motion.ts';

const H = 1 / 60, at = (m: Matrix4) => new Vector3().setFromMatrixPosition(m);
function fall(seed: number, size: number, dir: number, run: number, slip: boolean) {
  const a = { x: -19.5, z: 9, yaw: 0, guard: size === 4, look: { kind: [2, 0, 1, 4, 0, 7][size] }, anim: new Animator(seed), rig: new Rig() };
  let vx = 0, vz = run, last: Vector3[] | null = null, worst = 0, when = 0, part = 0;
  const frame = (mode: number, t: number) => {
    a.x += vx * H; a.z += vz * H; a.anim.update(H, mode, vx * H, vz * H, a.yaw); a.rig.update(a, H, vx * H, vz * H, slip);
    const now = [a.rig.hips, a.rig.chest, a.rig.head, ...a.rig.hand].map(at);
    assert.ok(now.every((p) => Number.isFinite(p.x + p.y + p.z)));
    if (last) now.forEach((p, i) => { const d = p.distanceTo(last![i]); if (d > worst) { worst = d; when = t; part = i; } });
    last = now;
  };
  for (let i = 0; i < 40; i++) frame(MODE.FREE, -1);
  vx = Math.sin(dir) * 4.6; vz = Math.cos(dir) * 4.6;
  for (let t = 0; t < LEN[MODE.FALL] / 30; t += H) { frame(MODE.FALL, t); const k = Math.exp(-H * 4); vx *= k; vz *= k; }
  vx = vz = 0; for (let i = 0; i < 40; i++) frame(MODE.FREE, 9);
  return { worst, when, part };
}
test('falling and getting up never makes a limb jump', () => {
  let bad = { worst: 0, when: 0, part: 0, how: '' };
  for (let size = 0; size < 6; size++) for (let d = 0; d < 4; d++) for (let s = 0; s < 6; s++) { const r = fall(0.13 + s * 0.71, size, (d * Math.PI) / 2, s % 2 ? 4.3 : 0, s === 5); if (r.worst > bad.worst) bad = { ...r, how: `build ${size} dir ${d} seed ${s}` }; }
  // 0.22 m in a sixtieth of a second is 13 m/s: about as fast as a flailing hand gets
  assert.ok(bad.worst < 0.22, `${bad.worst.toFixed(3)} m in one frame at ${bad.when.toFixed(2)} s, part ${bad.part}, ${bad.how}`); console.log('largest step', bad);
});
