// Small rigid bodies for goods on the loose: boxes, cylinders and balls that
// fall, bounce, topple, roll and get kicked. Pictures only, never game rules.
import { BOXES, HALF_D, HALF_W } from '../shared/map.ts';

export type Form = 'box' | 'round' | 'ball';
/** Somebody walking about: a post that shoves whatever it meets. */
export interface Post { x: number; z: number; vx: number; vz: number; down?: boolean }
const G = 11, STEP = 1 / 120, MU = 0.42, POST = 0.27, WALLS = BOXES.filter((b) => b.h > 0.3);

export class Thing {
  vx = 0; vy = 0; vz = 0; wx = 0; wy = 0; wz = 0;
  /** rotation, quaternion */ qx = 0; qy = 0; qz = 0; qw = 1;
  asleep = false; still = 0; age = 0; kicked = -9;
  /** Not yet clear of the shelf it stood on. */ inside = true;
  /** Hardest knock since it was last read. */ hit = 0;
  form: Form; hx: number; hy: number; hz: number; x: number; y: number; z: number;
  private ix: number; private iy: number; private iz: number;
  /** rotation matrix, columns are the body's own axes */ m = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  constructor(form: Form, w: number, h: number, d: number, x: number, y: number, z: number, ry: number) {
    this.form = form; this.x = x; this.y = y; this.z = z; this.hx = w / 2; this.hy = h / 2; this.hz = d / 2; this.qy = Math.sin(ry / 2); this.qw = Math.cos(ry / 2);
    const { hx, hy, hz } = this;
    if (form === 'ball') this.ix = this.iy = this.iz = 1 / (0.4 * hx * hx);
    else if (form === 'round') { this.iy = 2 / (hx * hx); this.ix = this.iz = 1 / ((3 * hx * hx + 4 * hy * hy) / 12); }
    else { this.ix = 3 / (hy * hy + hz * hz); this.iy = 3 / (hx * hx + hz * hz); this.iz = 3 / (hx * hx + hy * hy); }
    this.turn();
  }
  turn() {
    const l = 1 / Math.hypot(this.qx, this.qy, this.qz, this.qw), x = (this.qx *= l), y = (this.qy *= l), z = (this.qz *= l), w = (this.qw *= l), m = this.m;
    m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y + z * w); m[2] = 2 * (x * z - y * w);
    m[3] = 2 * (x * y - z * w); m[4] = 1 - 2 * (x * x + z * z); m[5] = 2 * (y * z + x * w);
    m[6] = 2 * (x * z + y * w); m[7] = 2 * (y * z - x * w); m[8] = 1 - 2 * (x * x + y * y);
  }
  /** How far it reaches from its middle along a direction. */
  reach(x: number, y: number, z: number) {
    const m = this.m, a = Math.abs(m[0] * x + m[1] * y + m[2] * z), b = Math.abs(m[3] * x + m[4] * y + m[5] * z), c = Math.abs(m[6] * x + m[7] * y + m[8] * z);
    return this.form === 'ball' ? this.hx : this.form === 'round' ? b * this.hy + this.hx * Math.sqrt(Math.max(0, 1 - b * b)) : a * this.hx + b * this.hy + c * this.hz;
  }
  /** What one unit of push at arm r does to the speed there, along n. */
  private give(rx: number, ry: number, rz: number, nx: number, ny: number, nz: number) {
    const cx = ry * nz - rz * ny, cy = rz * nx - rx * nz, cz = rx * ny - ry * nx, m = this.m, a = m[0] * cx + m[1] * cy + m[2] * cz, b = m[3] * cx + m[4] * cy + m[5] * cz, c = m[6] * cx + m[7] * cy + m[8] * cz;
    return 1 + a * a * this.ix + b * b * this.iy + c * c * this.iz;
  }
  private kick(rx: number, ry: number, rz: number, x: number, y: number, z: number) {
    this.vx += x; this.vy += y; this.vz += z;
    const cx = ry * z - rz * y, cy = rz * x - rx * z, cz = rx * y - ry * x, m = this.m, a = (m[0] * cx + m[1] * cy + m[2] * cz) * this.ix, b = (m[3] * cx + m[4] * cy + m[5] * cz) * this.iy, c = (m[6] * cx + m[7] * cy + m[8] * cz) * this.iz;
    this.wx += m[0] * a + m[3] * b + m[6] * c; this.wy += m[1] * a + m[4] * b + m[7] * c; this.wz += m[2] * a + m[5] * b + m[8] * c;
  }
  /** Touching something at arm r, which pushes along n and moves at u. */
  touch(rx: number, ry: number, rz: number, nx: number, ny: number, nz: number, ux: number, uz: number, bounce: number, mu: number) {
    let vx = this.vx + this.wy * rz - this.wz * ry - ux, vy = this.vy + this.wz * rx - this.wx * rz, vz = this.vz + this.wx * ry - this.wy * rx - uz; const vn = vx * nx + vy * ny + vz * nz; if (vn >= 0) return 0;
    const j = (-vn * (1 + (vn < -0.7 ? bounce : 0))) / this.give(rx, ry, rz, nx, ny, nz); this.kick(rx, ry, rz, nx * j, ny * j, nz * j); if (-vn > this.hit) this.hit = -vn;
    vx = this.vx + this.wy * rz - this.wz * ry - ux; vy = this.vy + this.wz * rx - this.wx * rz; vz = this.vz + this.wx * ry - this.wy * rx - uz;
    const n2 = vx * nx + vy * ny + vz * nz, tx = vx - nx * n2, ty = vy - ny * n2, tz = vz - nz * n2, t = Math.hypot(tx, ty, tz); if (t < 1e-5) return j;
    const f = Math.min(mu * j, t / this.give(rx, ry, rz, tx / t, ty / t, tz / t)) / t; this.kick(rx, ry, rz, -tx * f, -ty * f, -tz * f); return j;
  }
  wake() { this.asleep = false; this.still = 0; }
}

/** The lowest points of a body: what it can stand or roll on. */
const P = new Float64Array(24);
function feet(t: Thing) {
  const m = t.m; let n = 0; const add = (x: number, y: number, z: number) => { P[n++] = x; P[n++] = y; P[n++] = z; };
  if (t.form === 'ball') add(0, -t.hx, 0);
  else if (t.form === 'box') for (let i = 0; i < 8; i++) { const a = i & 1 ? t.hx : -t.hx, b = i & 2 ? t.hy : -t.hy, c = i & 4 ? t.hz : -t.hz; add(m[0] * a + m[3] * b + m[6] * c, m[1] * a + m[4] * b + m[7] * c, m[2] * a + m[5] * b + m[8] * c); }
  else for (const s of [-1, 1]) {
    const cx = m[3] * t.hy * s, cy = m[4] * t.hy * s, cz = m[5] * t.hy * s, dx = m[4] * m[3], dy = m[4] * m[4] - 1, dz = m[4] * m[5], l = Math.hypot(dx, dy, dz);
    if (l > 0.12) add(cx + (dx / l) * t.hx, cy + (dy / l) * t.hx, cz + (dz / l) * t.hx);
    else if (cy < 0) for (let k = 0; k < 4; k++) { const a = Math.cos(k * 1.571) * t.hx, c = Math.sin(k * 1.571) * t.hx; add(cx + m[0] * a + m[6] * c, cy + m[1] * a + m[7] * c, cz + m[2] * a + m[8] * c); } // upright: stands on its rim
  }
  return n;
}

export class Tumbler {
  things = new Set<Thing>(); private left = 0;
  add(t: Thing) { this.things.add(t); return t; }
  step(dt: number, who: Post[]) {
    this.left = Math.min(this.left + dt, 0.05);
    for (; this.left >= STEP; this.left -= STEP) { for (const t of this.things) this.one(t, who); this.pairs(); }
  }
  private one(t: Thing, who: Post[]) {
    t.age += STEP; if (t.age < 0) return;
    // feet first, so that something at rest wakes up when it is kicked
    for (const a of who) {
      let dx = t.x - a.x, dz = t.z - a.z; const d2 = dx * dx + dz * dz; if (d2 > 0.5) continue;
      const d = Math.sqrt(d2) || 1e-3; dx /= d; dz /= d; const r = t.reach(dx, 0, dz), deep = POST + r - d; if (deep < 0 || t.y > (a.down ? 0.5 : 1.5)) continue;
      const sp = Math.hypot(a.vx, a.vz); if (t.asleep && sp < 0.15) continue; t.wake();
      if (sp > 1 && t.y < 0.5 && t.age - t.kicked > 0.35 && a.vx * dx + a.vz * dz > 0.3 * sp) { // a foot gets under it: walking scoots it along, running sends it flying
        const k = Math.max(0, sp - 1.8), side = Math.random() - 0.5; t.kicked = t.age; t.hit = Math.max(t.hit, sp * 0.6);
        t.vx = a.vx * (0.95 + k * 0.12) + dx * 0.6 - a.vz * side * 0.4; t.vz = a.vz * (0.95 + k * 0.12) + dz * 0.6 + a.vx * side * 0.4; t.vy = Math.max(t.vy, 0.3 + k * (0.75 + Math.random() * 0.45));
        const w = k * 2.4 / Math.max(0.12, t.hy); t.wx += a.vz / sp * w; t.wz -= a.vx / sp * w; t.wy += side * k * 5;
      }
      t.touch(-dx * r, -t.y * 0.15, -dz * r, dx, 0, dz, a.vx, a.vz, 0.3, 0.2); const e = Math.min(deep, 0.03); t.x += dx * e; t.z += dz * e;
    }
    if (t.asleep) return;
    t.vy -= G * STEP; t.x += t.vx * STEP; t.y += t.vy * STEP; t.z += t.vz * STEP;
    { const h = STEP / 2, { qx: x, qy: y, qz: z, qw: w, wx: a, wy: b, wz: c } = t; t.qx += h * (a * w + b * z - c * y); t.qy += h * (b * w + c * x - a * z); t.qz += h * (c * w + a * y - b * x); t.qw -= h * (a * x + b * y + c * z); t.turn(); }
    // the sides of the furniture, and its top
    let top = 0; const big = t.reach(0, 1, 0);
    if (t.y < 3.2) { let inn = false; for (const b of WALLS) {
      const ex = t.reach(1, 0, 0), ez = t.reach(0, 0, 1); if (t.x < b.x0 - ex || t.x > b.x1 + ex || t.z < b.z0 - ez || t.z > b.z1 + ez || t.y - big > b.h + 0.02) continue;
      const over = t.x > b.x0 && t.x < b.x1 && t.z > b.z0 && t.z < b.z1; if (over && t.y > b.h - 0.02) { top = b.h; continue; }
      if (!over && t.y > b.h) continue; // hanging over the edge: gravity will have it
      const l = t.x - b.x0 + ex, r = b.x1 + ex - t.x, u = t.z - b.z0 + ez, w = b.z1 + ez - t.z, mn = Math.min(l, r, u, w), nx = mn === l ? -1 : mn === r ? 1 : 0, nz = nx ? 0 : mn === u ? -1 : 1; if (mn <= 0) continue;
      inn = true; const e = Math.min(mn, t.inside ? 2.4 * STEP : 0.04); t.x += nx * e; t.z += nz * e; if (!t.inside) t.touch(-nx * ex, 0, -nz * ez, nx, 0, nz, 0, 0, 0.42, 0.25);
    } if (!inn) t.inside = false; }
    { const ex = t.reach(1, 0, 0), ez = t.reach(0, 0, 1); if (Math.abs(t.x) > HALF_W - ex) { const s = Math.sign(t.x); t.x = s * (HALF_W - ex); t.touch(s * ex, 0, 0, -s, 0, 0, 0, 0, 0.4, 0.25); } if (Math.abs(t.z) > HALF_D - ez) { const s = Math.sign(t.z); t.z = s * (HALF_D - ez); t.touch(0, 0, s * ez, 0, 0, -s, 0, 0, 0.4, 0.25); } }
    // the floor
    if (t.y - big < top + 0.004) {
      const n = feet(t); let deep = 0; for (let k = 0; k < 2; k++) for (let i = 0; i < n; i += 3) { const y = t.y + P[i + 1] - top; if (y < 0.003) { t.touch(P[i], P[i + 1], P[i + 2], 0, 1, 0, 0, 0, k ? 0 : t.form === 'box' ? 0.22 : 0.36, MU); if (-y > deep) deep = -y; } }
      if (deep > 0.001) t.y += (deep - 0.001) * 0.35;
      // rolling costs a little; a box has nothing to roll on
      const v = Math.hypot(t.vx, t.vz), slow = Math.max(0, 1 - ((t.form === 'box' ? 0.5 : 0.62) * STEP) / Math.max(v, 0.05)); t.vx *= slow; t.vz *= slow; const s = t.form === 'box' ? 1 - 2.5 * STEP : 1 - 0.5 * STEP; t.wx *= s * (t.form === 'box' ? 1 : slow); t.wz *= s * (t.form === 'box' ? 1 : slow); t.wy *= 1 - 3 * STEP;
      if (v + (Math.abs(t.wx) + Math.abs(t.wy) + Math.abs(t.wz)) * 0.08 < 0.13 && Math.abs(t.vy) < 0.2) { if ((t.still += STEP) > 0.3) { t.asleep = true; t.vx = t.vy = t.vz = t.wx = t.wy = t.wz = 0; } } else t.still = 0;
    }
  }
  /** Things knock into each other as if each were a ball or two. */
  private pairs() {
    const L = [...this.things]; for (let i = 0; i < L.length; i++) { const a = L[i]; if (a.age < 0.15) continue; for (let j = i + 1; j < L.length; j++) {
      const b = L[j]; if (a.asleep && b.asleep || b.age < 0.15) continue; let x = b.x - a.x, y = b.y - a.y, z = b.z - a.z; const d2 = x * x + y * y + z * z; if (d2 > 0.3 || d2 < 1e-6) continue;
      const d = Math.sqrt(d2); x /= d; y /= d; z /= d; const ra = Math.min(a.reach(x, y, z), (a.hx + a.hz) * 0.9), rb = Math.min(b.reach(x, y, z), (b.hx + b.hz) * 0.9), deep = ra + rb - d; if (deep <= 0) continue;
      const vn = (b.vx - a.vx) * x + (b.vy - a.vy) * y + (b.vz - a.vz) * z; if (vn < -0.12 || deep > 0.02) { a.wake(); b.wake(); } if (a.asleep || b.asleep) continue;
      const e = Math.min(deep, 0.02) * 0.3; a.x -= x * e; a.z -= z * e; b.x += x * e; b.z += z * e; if (vn >= 0) continue;
      const m = vn * 0.62; a.vx += x * m; a.vy += y * m; a.vz += z * m; b.vx -= x * m; b.vy -= y * m; b.vz -= z * m; const h = -vn; if (h > a.hit) a.hit = h; if (h > b.hit) b.hit = h;
    } }
  }
}
