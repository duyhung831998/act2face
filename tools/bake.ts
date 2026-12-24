// Models the characters. Bodies and hair are soft shapes melted into one skin (signed distance
// fields), turned into a mesh, thinned out and saved as src/client/bodies.ts.
// usage: node tools/bake.ts
import { writeFileSync } from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';
import { B, BUILDS, HEAD_R, rest, SEG, type Build } from '../src/client/builds.ts';

type V = [number, number, number]; type F = (x: number, y: number, z: number) => number;
const { hypot, min, max, abs, sqrt, sin, cos, atan2, PI } = Math;
const clamp = (x: number, a = 0, b = 1) => min(b, max(a, x)), smooth = (a: number, b: number, x: number) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const smin = (a: number, b: number, k: number) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
const ell = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): F => (x, y, z) => { x -= cx; y -= cy; z -= cz; const a = hypot(x / rx, y / ry, z / rz), b = hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz)); return b < 1e-6 ? -min(rx, ry, rz) : (a * (a - 1)) / b; };
/** Tapered limb from a to b. */
const limb = (a: V, b: V, ra: number, rb: number): F => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2; return (x, y, z) => { const t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / l2); return hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t) - (ra + (rb - ra) * t); }; };
const add = (a: V, d: V, l: number): V => [a[0] + d[0] * l, a[1] + d[1] * l, a[2] + d[2] * l];

interface Out { pos: number[]; nor: number[]; idx: Uint32Array }
/** Naive surface nets: smooth, evenly spaced skin. */
function mesh(f: F, lo: V, hi: V, h: number, tris: number, err = 0.003): Out {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1), [nx, ny, nz] = n, g = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const C = 6; // skip empty blocks
  for (let k = 0; k < nz; k += C) for (let j = 0; j < ny; j += C) for (let i = 0; i < nx; i += C) {
    const m = (C * h) / 2, d = f(lo[0] + i * h + m, lo[1] + j * h + m, lo[2] + k * h + m), far = abs(d) > m * 2.6;
    for (let c = k; c < min(nz, k + C); c++) for (let b = j; b < min(ny, j + C); b++) for (let a = i; a < min(nx, i + C); a++) g[at(a, b, c)] = far ? d : f(lo[0] + a * h, lo[1] + b * h, lo[2] + c * h);
  }
  const id = new Int32Array(g.length).fill(-1), pos: number[] = [], idx: number[] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0;
    for (let e = 0; e < 12; e++) { const ax = e >> 2, u = e & 1, v = (e >> 1) & 1, p = [0, 0, 0]; p[(ax + 1) % 3] = u; p[(ax + 2) % 3] = v; const q = [...p]; q[ax] = 1; const a = g[at(i + p[0], j + p[1], k + p[2])], b = g[at(i + q[0], j + q[1], k + q[2])]; if (a < 0 === b < 0) continue; const t = a / (a - b); p[ax] = t; sx += p[0]; sy += p[1]; sz += p[2]; c++; }
    if (c) { id[at(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + sx / c) * h, lo[1] + (j + sy / c) * h, lo[2] + (k + sz / c) * h); }
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) for (let ax = 0; ax < 3; ax++) {
    const s = [0, 0, 0]; s[ax] = 1; const a = g[at(i, j, k)] < 0, b = g[at(i + s[0], j + s[1], k + s[2])] < 0; if (a === b) continue;
    const u = [0, 0, 0], v = [0, 0, 0]; u[(ax + 1) % 3] = 1; v[(ax + 2) % 3] = 1; const q = (p: number, r: number) => id[at(i - u[0] * p - v[0] * r, j - u[1] * p - v[1] * r, k - u[2] * p - v[2] * r)], [A, Bb, Cc, D] = [q(0, 0), q(1, 0), q(1, 1), q(0, 1)];
    if (a) idx.push(A, Bb, Cc, A, Cc, D); else idx.push(A, Cc, Bb, A, D, Cc);
  }
  const P = new Float32Array(pos), [ix] = MeshoptSimplifier.simplify(new Uint32Array(idx), P, 3, tris * 3, err, ['ErrorAbsolute'] as never);
  const map = new Map<number, number>(), op: number[] = [], on: number[] = [], out = new Uint32Array(ix.length), e = 0.002;
  ix.forEach((v, i) => { let m = map.get(v); if (m === undefined) { map.set(v, (m = op.length / 3)); let [x, y, z] = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
    let nx2 = f(x + e, y, z) - f(x - e, y, z), ny2 = f(x, y + e, z) - f(x, y - e, z), nz2 = f(x, y, z + e) - f(x, y, z - e); const l = hypot(nx2, ny2, nz2) || 1; nx2 /= l; ny2 /= l; nz2 /= l; const d = clamp(f(x, y, z), -h, h); x -= nx2 * d; y -= ny2 * d; z -= nz2 * d; op.push(x, y, z); on.push(nx2, ny2, nz2); } out[i] = m; });
  // face the right way round
  let vol = 0; for (let i = 0; i < out.length; i += 3) { const [a, b, c] = [out[i] * 3, out[i + 1] * 3, out[i + 2] * 3]; vol += op[a] * (op[b + 1] * op[c + 2] - op[b + 2] * op[c + 1]) + op[a + 1] * (op[b + 2] * op[c] - op[b] * op[c + 2]) + op[a + 2] * (op[b] * op[c + 1] - op[b + 1] * op[c]); }
  if (vol < 0) for (let i = 0; i < out.length; i += 3) { const t = out[i + 1]; out[i + 1] = out[i + 2]; out[i + 2] = t; }
  return { pos: op, nor: on, idx: out };
}

export const HEM = (b: Build) => b.hip + 0.0, CUFF = 0.12;
function body(b: Build): F {
  const J = rest(b), cy = J.chest[1], T = b.ty, X = b.tx, Z = b.tz, R = HEAD_R * b.head, [hx, hy, hz] = J.head;
  const belly = ell(0, cy + 0.07 * T, 0.012 + b.belly * 0.55, 0.245 * X, 0.2 * T, 0.215 * Z + b.belly * 0.5), chest = ell(0, cy + 0.235 * T, 0, 0.205 * X * b.chest, 0.185 * T, 0.175 * Z * b.chest), pelvis = ell(0, b.hip - 0.01, 0, 0.225 * X, 0.135, 0.195 * Z + b.belly * 0.3);
  const yoke = limb([-J.L.sh[0] * 0.72, J.L.sh[1] + 0.005, -0.005], [J.L.sh[0] * 0.72, J.L.sh[1] + 0.005, -0.005], 0.082 * b.chest, 0.082 * b.chest);
  const neck = limb([0, cy + 0.36 * T, 0], [0, hy - R * 0.6, 0.004], 0.085, 0.092), collar = ell(0, cy + 0.415 * T, 0.004, 0.128, 0.03, 0.122);
  const skull = ell(hx, hy, hz, R, R * 0.965, R * 0.955), jaw = ell(hx, hy - R * 0.32, hz + R * 0.1, R * 0.86, R * 0.62, R * 0.84), nose = ell(hx, hy - 0.02 * b.head, hz + R * 0.965, 0.046, 0.04, 0.04), ears = [1, -1].map((s) => { const o = ell(s * R * 0.985, hy - 0.015, hz - 0.01, 0.036, 0.062, 0.047), i = ell(s * R * 1.09, hy - 0.012, hz + 0.022, 0.02, 0.034, 0.028); return ((x, y, z) => smax(o(x, y, z), -i(x, y, z), 0.014)) as F; });
  const arms = [1, -1].map((s) => {
    const q = s > 0 ? J.L : J.R, d: V = [s * 0.8, -0.6, 0], l = SEG * b.arm, w = 0.9 + 0.1 * X * b.chest, fwd: V = [0, 0, 1], up: V = [s * 0.6, 0.8, 0]; // fwd: thumb side
    const sleeve = limb(add(q.sh, d, -0.03), add(q.sh, d, l * 1.02), 0.083 * w, 0.074 * w), cut = (x: number, y: number, z: number) => (x - q.sh[0]) * d[0] + (y - q.sh[1]) * d[1] - l * 0.98;
    const fore = limb(add(q.sh, d, l * 0.75), add(q.sh, d, l * 1.93), 0.055 * w, 0.044 * w), H = q.hand, palm = ell(H[0] + d[0] * 0.016, H[1] + d[1] * 0.016, 0.0, 0.058, 0.058, 0.056);
    const fing = [-1, 0, 1].map((k) => { const a: V = [H[0] + d[0] * 0.035, H[1] + d[1] * 0.035, k * 0.03], e: V = [H[0] + d[0] * (0.09 - abs(k) * 0.01) - up[0] * 0.012, H[1] + d[1] * (0.09 - abs(k) * 0.01) - up[1] * 0.012, k * 0.036]; return limb(a, e, 0.024, 0.021); }), th = limb(add([H[0], H[1], 0.03], d, 0.0), [H[0] + d[0] * 0.05, H[1] + d[1] * 0.05, 0.078], 0.024, 0.021); void fwd;
    return { sleeve: ((x, y, z) => smax(sleeve(x, y, z), cut(x, y, z), 0.016)) as F, skin: ((x, y, z) => { let v = smin(fore(x, y, z), palm(x, y, z), 0.035), g = min(fing[0](x, y, z), fing[1](x, y, z), fing[2](x, y, z)); v = smin(v, g, 0.014); return smin(v, th(x, y, z), 0.022); }) as F };
  });
  const legs = [1, -1].map((s) => { const q = s > 0 ? J.L : J.R, w = b.leg; const leg = limb([q.hip[0], q.hip[1] + 0.02, 0], [q.ankle[0], 0.1, -0.003], 0.108 * w, 0.074 * w), ank = limb([q.ankle[0], 0.17, 0], [q.ankle[0], 0.06, 0], 0.05, 0.05), toe = ell(q.ankle[0] + s * 0.004, 0.052, 0.062, 0.078, 0.056, 0.115), heel = ell(q.ankle[0], 0.066, -0.02, 0.07, 0.07, 0.078), sole = ell(q.ankle[0] + s * 0.004, 0.02, 0.035, 0.088, 0.03, 0.142);
    return { leg: ((x, y, z) => smax(leg(x, y, z), CUFF - 0.008 - y, 0.014)) as F, shoe: ((x, y, z) => { let v = smin(toe(x, y, z), heel(x, y, z), 0.05); v = smin(v, smax(sole(x, y, z), -0.0 - y, 0.01), 0.008); return smin(smax(v, -y, 0.012), ank(x, y, z), 0.02); }) as F }; });
  return (x, y, z) => {
    let shirt = smin(smin(belly(x, y, z), chest(x, y, z), 0.09), yoke(x, y, z), 0.1);
    shirt = smin(shirt, smin(arms[0].sleeve(x, y, z), arms[1].sleeve(x, y, z), 0.01), 0.05) - 0.004; shirt = smin(smax(shirt, HEM(b) - y, 0.018), collar(x, y, z), 0.02);
    const pants = smin(pelvis(x, y, z), smin(legs[0].leg(x, y, z), legs[1].leg(x, y, z), 0.03), 0.06);
    let head = smin(skull(x, y, z), jaw(x, y, z), 0.05); head = smin(head, nose(x, y, z), 0.022); head = smin(head, min(ears[0](x, y, z), ears[1](x, y, z)), 0.02); head = smin(head, neck(x, y, z), 0.05);
    let v = smin(shirt, pants, 0.012); v = smin(v, head, 0.012); v = smin(v, arms[0].skin(x, y, z), 0.01); v = smin(v, arms[1].skin(x, y, z), 0.01); return smin(v, min(legs[0].shoe(x, y, z), legs[1].shoe(x, y, z)), 0.01);
  };
}
/** Which bones move this point, and how far down the arm it lies (0 = not an arm). */
function bind(b: Build, x: number, y: number, z: number) {
  const J = rest(b), w = new Float32Array(16), s = x > 0 ? 1 : -1, q = s > 0 ? J.L : J.R, o = s > 0 ? 0 : 1, l = SEG * b.arm, d: V = [s * 0.8, -0.6, 0];
  const t = (x - q.sh[0]) * d[0] + (y - q.sh[1]) * d[1], off = hypot(x - q.sh[0] - d[0] * t, y - q.sh[1] - d[1] * t, z);
  const armK = y < q.sh[1] + 0.12 && off < 0.125 ? smooth(-0.035, 0.085, t) * (1 - smooth(0.1, 0.125, off) * (t < l * 0.8 ? 1 : 0)) : 0; let arm = 0;
  if (armK > 0) { arm = armK > 0.02 ? max(0.001, t) : 0; const e = smooth(l - 0.045, l + 0.045, t), h = smooth(2 * l - 0.05, 2 * l + 0.01, t), A = o ? B.armR : B.armL; w[A] = armK * (1 - e); w[A + 1] = armK * e * (1 - h); w[A + 2] = armK * h; }
  const rem = 1 - armK, cy = J.chest[1], up = (y - (cy - 0.05)) / (0.3 * b.ty);
  const neck = smooth(cy + 0.4 * b.ty, cy + 0.47 * b.ty, y), legK = 1 - smooth(b.hip - 0.15, b.hip - 0.01, y);
  if (y > cy + 0.2) { const c = smooth(0.4, 1, up); w[B.spine] += rem * (1 - neck) * (1 - c); w[B.chest] += rem * (1 - neck) * c; w[B.head] += rem * neck; }
  else if (y > b.hip) { const a = smooth(-0.1, 0.45, up), c = smooth(0.4, 1, up); w[B.hips] += rem * (1 - a); w[B.spine] += rem * a * (1 - c); w[B.chest] += rem * a * c; }
  else { const k = rem * legK, side = smooth(-0.035, 0.035, x), mid = J.L.knee[1], kn = 1 - smooth(mid - 0.045, mid + 0.045, y), ft = 1 - smooth(0.095, 0.13, y); w[B.hips] += rem - k; for (const [B0, m] of [[B.thighL, side], [B.thighR, 1 - side]]) { w[B0] += k * m * (1 - kn); w[B0 + 1] += k * m * kn * (1 - ft); w[B0 + 2] += k * m * kn * ft; } }
  const top = [...w].map((v, i) => [v, i]).sort((p, r) => r[0] - p[0]).slice(0, 4), sum = top.reduce((p, r) => p + r[0], 0);
  return { bone: top.map((p) => p[1]), weight: top.map((p) => p[0] / sum), arm };
}

/** Hair, in head space: a scalp cap with combed grooves, plus whatever the style adds. */
function hair(style: number): F {
  const R = HEAD_R, cap = ell(0, 0.012, -0.012, R * 1.085, R * 1.075, R * 1.075), inner = ell(0, 0, 0, R * 0.94, R * 0.92, R * 0.92);
  /** Above/behind this line there is hair. n points to the hairy side. */
  const cut = (pitch: number, off: number) => (x: number, y: number, z: number) => -(y * cos(pitch) - z * sin(pitch) - off - 0.05 * (abs(x) / R) ** 2 * -1);
  const comb = (x: number, y: number, z: number, n: number, a: number, cx = 0.05) => { const t = atan2(x - cx, z + 0.06); return a * (1 - abs(sin(t * n * 0.5))) * smooth(0.02, 0.12, hypot(x - cx, z + 0.05)) * (1 - 0.0 * y); };
  const shell = (c: F, line: F, k = 0.02): F => (x, y, z) => smax(smax(c(x, y, z), line(x, y, z), k), -inner(x, y, z), 0.01);
  const lock = (a: V, m: V, e: V, r0: number, r1: number): F => { const p = limb(a, m, r0, (r0 + r1) * 0.55), q = limb(m, e, (r0 + r1) * 0.55, r1); return (x, y, z) => smin(p(x, y, z), q(x, y, z), 0.02); };
  const uni = (k: number, ...fs: F[]): F => (x, y, z) => { let v = fs[0](x, y, z); for (let i = 1; i < fs.length; i++) v = smin(v, fs[i](x, y, z), k); return v; };
  if (style === 0) { // side parting, swept fringe
    const base = shell((x, y, z) => cap(x, y, z) + comb(x, y, z, 11, 0.016, 0.1), cut(0.72, -0.02)), fr = [0, 1, 2, 3].map((i) => lock([0.1, 0.27, 0.12], [0.06 - i * 0.055, 0.235 - i * 0.012, 0.225 - i * 0.012], [0.02 - i * 0.078, 0.16 - i * 0.014, 0.262 - i * 0.03], 0.05, 0.022));
    return uni(0.03, base, uni(0.012, ...fr), lock([0.13, 0.26, 0.1], [0.19, 0.2, 0.17], [0.235, 0.11, 0.165], 0.04, 0.02));
  }
  if (style === 1) { // tidy hair pulled into a bun
    const base = shell((x, y, z) => cap(x, y, z) + 0.012 * (1 - abs(sin(atan2(x, y - 0.34) * 9))), cut(0.75, 0.0)); const bun: F = (x, y, z) => { const a = atan2(z + 0.075, x); return hypot(x, (y - 0.355) * 1.12, z + 0.075) - 0.112 + 0.012 * (1 - abs(sin(a * 2 + (y - 0.35) * 26))); };
    const tie: F = (x, y, z) => { const r = hypot(x, z + 0.06) - 0.075; return hypot(r, y - 0.278) - 0.022; }; return uni(0.02, base, bun, tie, lock([0.2, 0.17, 0.13], [0.255, 0.05, 0.13], [0.262, -0.06, 0.1], 0.024, 0.01), lock([-0.2, 0.17, 0.13], [-0.255, 0.05, 0.13], [-0.262, -0.06, 0.1], 0.024, 0.01));
  }
  if (style === 2) { // big quiff
    const base = shell((x, y, z) => cap(x, y, z) + comb(x, y, z, 12, 0.012, 0), cut(0.62, 0.02)), q = [-2, -1, 0, 1, 2].map((i) => lock([i * 0.055, 0.22, 0.13], [i * 0.062, 0.325 - abs(i) * 0.012, 0.2], [i * 0.058 + 0.02, 0.375 - abs(i) * 0.018, 0.09], 0.066, 0.04)); return uni(0.035, base, uni(0.014, ...q));
  }
  if (style === 3) { // messy spikes
    const base = shell((x, y, z) => cap(x, y, z) + comb(x, y, z, 9, 0.014, 0), cut(0.72, -0.01)), sp: F[] = []; for (let i = 0; i < 15; i++) { const a = i * 2.4, r = 0.055 + 0.175 * sqrt(i / 15), y = sqrt(max(0, 0.088 - r * r)); const p: V = [cos(a) * r, y - 0.02, sin(a) * r - 0.05], k = 1.32 + (i % 3) * 0.07; sp.push(limb(p, [p[0] * k + 0.02, p[1] * k + 0.02, p[2] * k + 0.03], 0.055, 0.008)); } const fr = [-1.6, -0.6, 0.4, 1.4].map((i) => limb([i * 0.075, 0.22, 0.17], [i * 0.09 + 0.02, 0.14 + 0.02 * abs(i), 0.262 - 0.015 * i * i], 0.045, 0.01)); return uni(0.022, base, ...sp, ...fr);
  }
  if (style === 4) { // bob with a straight fringe
    const c = ell(0, 0.0, -0.018, R * 1.13, R * 1.1, R * 1.12), base = shell((x, y, z) => c(x, y, z) + comb(x, y, z, 14, 0.012, 0), cut(0.95, -0.02)), back: F = (x, y, z) => { const r = hypot(x * 0.98, z + 0.02) - (0.292 + 0.03 * smooth(0, -0.2, y)); const wall = abs(r) - 0.034 + 0.01 * (1 - abs(sin(atan2(x, z + 0.02) * 9))); return smax(smax(wall, abs(y + 0.075) - 0.165, 0.045), z - 0.085 - 0.05 * smooth(0.02, 0.1, y), 0.03); };
    const fr: F = (x, y, z) => { const r = hypot(x, z) - 0.285; return smax(smax(abs(r) - 0.026 + 0.009 * (1 - abs(sin(atan2(x, z) * 10))), abs(y - 0.185) - 0.06, 0.02), 0.13 - z, 0.03); }; return uni(0.03, base, back, fr);
  }
  // 5: nearly bald grandpa: tufts at the sides and one proud strand
  const tuft = (s: number) => uni(0.02, ...[0, 1, 2, 3, 4].map((i) => ell(s * (0.268 - i * i * 0.006), 0.05 - i * 0.012, 0.03 - i * 0.055, 0.045, 0.062 + 0.008 * i, 0.05)), ell(s * 0.13, -0.02, -0.235, 0.13, 0.085, 0.05), ell(s * 0.2, 0.0, -0.17, 0.07, 0.085, 0.07), ell(0, -0.03, -0.262, 0.1, 0.075, 0.04)); return uni(0.012, tuft(1), tuft(-1), lock([0, 0.265, 0.0], [0.03, 0.34, 0.02], [0.09, 0.335, 0.05], 0.012, 0.006), lock([-0.02, 0.262, -0.03], [-0.02, 0.33, -0.02], [0.03, 0.345, 0.0], 0.011, 0.005));
}

await MeshoptSimplifier.ready;
const items: string[] = [], b64 = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
const pack = (m: Out, extra = '') => { const p = new Int16Array(m.pos.map((v) => Math.round(v * 16000))), n = new Int8Array(m.nor.map((v) => Math.round(v * 127))), i = new Uint16Array(m.idx); return `{p:'${b64(p)}',n:'${b64(n)}',i:'${b64(i)}'${extra}}`; };
const bodies = BUILDS.map((b, i) => { const f = body(b), y1 = rest(b).head[1] + 0.31, m = mesh(f, [-0.72, -0.03, -0.42], [0.72, y1, 0.5], 0.0105, 6200, 0.0016), k = m.pos.length / 3, bone = new Uint8Array(k * 4), w = new Uint8Array(k * 4), arm = new Uint8Array(k);
  for (let v = 0; v < k; v++) { const q = bind(b, m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]); q.bone.forEach((x, j) => (bone[v * 4 + j] = x)); q.weight.forEach((x, j) => (w[v * 4 + j] = Math.round(x * 255))); arm[v] = q.arm ? Math.max(1, Math.round(q.arm * 400)) : 0; }
  console.log('body', i, k, 'verts', m.idx.length / 3, 'tris'); return pack(m, `,b:'${b64(bone)}',w:'${b64(w)}',a:'${b64(arm)}'`); });
const hairs = [0, 1, 2, 3, 4, 5].map((s) => { const m = mesh(hair(s), [-0.42, -0.36, -0.42], [0.42, 0.52, 0.42], 0.0095, 2400, 0.0022); console.log('hair', s, m.pos.length / 3, 'verts', m.idx.length / 3, 'tris'); return pack(m); }); void items;
writeFileSync(new URL('../src/client/bodies.ts', import.meta.url), `// Made by tools/bake.ts. Do not edit by hand.\nexport interface Raw { p: string; n: string; i: string; b?: string; w?: string; a?: string }\nexport const BODY: Raw[] = [\n${bodies.join(',\n')}\n];\nexport const HAIR_MESH: Raw[] = [\n${hairs.join(',\n')}\n];\n`);
