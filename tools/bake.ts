// Models the characters. Bodies and hair are soft shapes melted into one skin (signed distance
// fields), turned into a mesh, thinned out and saved as src/client/bodies.ts.
// usage: node tools/bake.ts
import { writeFileSync } from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';
import { heads, type Piece } from './heads.ts';
import { SPECIES } from '../src/client/species.ts';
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
  const neck = limb([0, cy + 0.34 * T, 0], [0, hy - R * 0.45, 0.004], 0.1, 0.1), collar = ell(0, cy + 0.415 * T, 0.004, 0.138, 0.034, 0.13); void hx; void hz;
  const arms = [1, -1].map((s) => {
    const q = s > 0 ? J.L : J.R, d: V = [s * 0.8, -0.6, 0], l = SEG * b.arm, w = 0.9 + 0.1 * X * b.chest, fwd: V = [0, 0, 1], up: V = [s * 0.6, 0.8, 0]; // fwd: thumb side
    const sleeve = limb(add(q.sh, d, -0.03), add(q.sh, d, l * 1.02), 0.09 * w, 0.086 * w), cut = (x: number, y: number, z: number) => (x - q.sh[0]) * d[0] + (y - q.sh[1]) * d[1] - l * 0.98;
    const fore = limb(add(q.sh, d, l * 0.75), add(q.sh, d, l * 1.93), 0.062 * w, 0.054 * w), H = q.hand, palm = ell(H[0] + d[0] * 0.03, H[1] + d[1] * 0.03, 0.0, 0.074, 0.074, 0.07);
    const th = limb(add([H[0], H[1], 0.035], d, 0.0), [H[0] + d[0] * 0.045, H[1] + d[1] * 0.045, 0.092], 0.032, 0.029); void fwd; void up;
    return { sleeve: ((x, y, z) => smax(sleeve(x, y, z), cut(x, y, z), 0.016)) as F, skin: ((x, y, z) => { return smin(smin(fore(x, y, z), palm(x, y, z), 0.03), th(x, y, z), 0.02); }) as F };
  });
  const legs = [1, -1].map((s) => { const q = s > 0 ? J.L : J.R, w = b.leg; const leg = limb([q.hip[0], q.hip[1] + 0.02, 0], [q.ankle[0], 0.1, -0.003], 0.118 * w, 0.092 * w), ank = limb([q.ankle[0], 0.17, 0], [q.ankle[0], 0.06, 0], 0.062, 0.062), toe = ell(q.ankle[0] + s * 0.006, 0.06, 0.065, 0.092, 0.068, 0.112), heel = ell(q.ankle[0], 0.072, -0.02, 0.082, 0.078, 0.084), sole = ell(q.ankle[0] + s * 0.006, 0.022, 0.035, 0.1, 0.03, 0.142);
    return { leg: ((x, y, z) => smax(leg(x, y, z), CUFF - 0.008 - y, 0.014)) as F, shoe: ((x, y, z) => { let v = smin(toe(x, y, z), heel(x, y, z), 0.05); v = smin(v, smax(sole(x, y, z), -0.0 - y, 0.01), 0.008); return smin(smax(v, -y, 0.012), ank(x, y, z), 0.02); }) as F }; });
  return (x, y, z) => {
    let shirt = smin(smin(belly(x, y, z), chest(x, y, z), 0.09), yoke(x, y, z), 0.1);
    shirt = smin(shirt, smin(arms[0].sleeve(x, y, z), arms[1].sleeve(x, y, z), 0.01), 0.05) - 0.004; shirt = smin(shirt, collar(x, y, z), 0.02);
    const pants = smin(pelvis(x, y, z), smin(legs[0].leg(x, y, z), legs[1].leg(x, y, z), 0.03), 0.06);
    let v = smin(shirt, pants, 0.09); v = smin(v, neck(x, y, z), 0.012); v = smin(v, arms[0].skin(x, y, z), 0.01); v = smin(v, arms[1].skin(x, y, z), 0.01); return smin(v, min(legs[0].shoe(x, y, z), legs[1].shoe(x, y, z)), 0.01);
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

await MeshoptSimplifier.ready;
const b64 = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
const pack = (m: Out, extra = '') => { const p = new Int16Array(m.pos.map((v) => Math.round(v * 16000))), n = new Int8Array(m.nor.map((v) => Math.round(v * 127))), i = new Uint16Array(m.idx); return `{p:'${b64(p)}',n:'${b64(n)}',i:'${b64(i)}'${extra}}`; };
const bodies = BUILDS.map((b, i) => { const f = body(b), y1 = rest(b).head[1] + 0.05, m = mesh(f, [-0.76, -0.03, -0.42], [0.76, y1, 0.5], 0.0105, 3600, 0.0016), k = m.pos.length / 3, bone = new Uint8Array(k * 4), w = new Uint8Array(k * 4), arm = new Uint8Array(k);
  for (let v = 0; v < k; v++) { const q = bind(b, m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]); q.bone.forEach((x, j) => (bone[v * 4 + j] = x)); q.weight.forEach((x, j) => (w[v * 4 + j] = Math.round(x * 255))); arm[v] = q.arm ? Math.max(1, Math.round(q.arm * 400)) : 0; }
  console.log('body', i, k, 'verts', m.idx.length / 3, 'tris'); return pack(m, `,b:'${b64(bone)}',w:'${b64(w)}',a:'${b64(arm)}'`); });
const H = heads({ smin, ell, limb }), order = Object.keys(H), lo: V = [-0.56, -0.44, -0.46], hi: V = [0.56, 0.68, 0.64];
const piece = (id: string, [f, c, n]: Piece, a: V, b: V, err: number) => {
  // look where the shape is first, then use a grid as fine as its size asks for
  const l: V = [9, 9, 9], u: V = [-9, -9, -9], s = 0.025;
  for (let x = a[0]; x <= b[0]; x += s) for (let y = a[1]; y <= b[1]; y += s) for (let z = a[2]; z <= b[2]; z += s) if (f(x, y, z) < s) [x, y, z].forEach((q, i) => { l[i] = min(l[i], q - s); u[i] = max(u[i], q + s); });
  const size = max(u[0] - l[0], u[1] - l[1], u[2] - l[2]), h = clamp(size / 70, 0.0035, 0.0095), m = mesh(f, l, u, h, n, id === 'durian' ? 0.0042 : min(err, h * 0.4)); return { m, s: pack(m, `,c:'${c}'`), n: m.idx.length / 3 }; };
const cast = order.map((id) => {
  const h = H[id], ps = h.parts.map((q) => piece(id, q, lo, hi, 0.0022)), ts = (h.tail ?? []).map((q) => piece(id, q, [-0.2, -0.32, -0.62], [0.2, 0.46, 0.16], 0.002));
  console.log(id.padEnd(10), ps.map((q) => q.n).join(' '), ' tail', ts.map((q) => q.n).join(' '));
  return `{id:'${id}',head:[${ps.map((q) => q.s).join(',')}],tail:[${ts.map((q) => q.s).join(',')}]}`;
});
/** Where the face sits: the skin depth in front of each eye, brow, cheek and mouth. */
const depth = (id: string, x: number, y: number) => { const f = H[id].skull; let z = 0.7; for (let i = 0; i < 400 && z > -0.3; i++) { const d = f(x, y, z); if (d < 0.0005) break; z -= max(0.0008, d * 0.6); } return +z.toFixed(4); };
const faces = order.map((id) => { const q = SPECIES[id]; return `${id}:{e:${depth(id, q.eye[0], q.eye[1])},b:${depth(id, q.eye[0], q.eye[1] + q.r * (q.brow ?? 1.6))},c:${depth(id, q.cheek[0], q.cheek[1])},m:${depth(id, 0, q.mouth[0])}}`; });
writeFileSync(new URL('../src/client/bodies.ts', import.meta.url), `// Made by tools/bake.ts. Do not edit by hand.\nexport interface Raw { p: string; n: string; i: string; b?: string; w?: string; a?: string; c?: string }\nexport const BODY: Raw[] = [\n${bodies.join(',\n')}\n];\nexport const CAST: { id: string; head: Raw[]; tail: Raw[] }[] = [\n${cast.join(',\n')}\n];\n/** Skin depth at the eyes, brows, cheeks and mouth. */\nexport const FACE: Record<string, { e: number; b: number; c: number; m: number }> = {${faces.join(',')}};\n`);
