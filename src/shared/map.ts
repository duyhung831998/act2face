// Supermarket layout, shared by server (collision, NPC paths) and client (visuals).
// Units are metres. Yaw 0 looks along +z; forward = (sin yaw, cos yaw).
export interface Box { x0: number; x1: number; z0: number; z1: number; h: number; kind: string }
export interface Spot { x: number; z: number; yaw: number }

export const HALF_W = 15;
export const HALF_D = 11;
export const RADIUS = 0.34;

const c = (kind: string, x: number, z: number, w: number, d: number, h: number): Box =>
  ({ kind, x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h });

export const SHELF_Z = [-5.5, -2.7, 0.1, 2.9];
export const BOXES: Box[] = [
  c('chicken', -10, -10, 8, 1.2, 1.05),
  c('seafood', 0, -10, 8, 1.2, 0.95),
  c('sample', 10, -10, 8, 1.2, 1.0),
  ...SHELF_Z.flatMap((z) => [c('shelf', -3.75, z, 5.5, 1.0, 1.55), c('shelf', 3.75, z, 5.5, 1.0, 1.55)]),
  c('rack', -11.75, -5.4, 2.8, 0.7, 1.35),
  c('rack', -11.75, -0.4, 2.8, 0.7, 1.35),
  c('mannequin', -9.6, -3, 0.9, 0.9, 1.5),
  c('wall', 9.6, -3.4, 0.2, 1.4, 1.25),
  c('wall', 9.6, 0.4, 0.2, 1.4, 1.25),
  c('wall', 12.3, -4.0, 5.6, 0.2, 1.25),
  c('wall', 12.3, 1.0, 5.6, 0.2, 1.25),
  c('console', 14.4, -1.5, 0.9, 2.2, 1.0),
  c('cans', 8.4, 4.2, 1.3, 1.3, 1.6),
  c('cashier', -4, 7.2, 1.0, 2.2, 0.95),
  c('cashier', -0.5, 7.2, 1.0, 2.2, 0.95),
  c('cashier', 3, 7.2, 1.0, 2.2, 0.95),
  c('locker', -11.5, 8.6, 5, 0.9, 1.5),
];

const N = Math.PI, E = Math.PI / 2, W = -Math.PI / 2;
export interface Station extends Spot { name: string; doing: string }
export const STATIONS: Station[] = [
  { name: 'Quầy gà', doing: 'Giấu gà quay', x: -10, z: -8.95, yaw: N },
  { name: 'Quầy hải sản', doing: 'Thả cua', x: 0, z: -8.95, yaw: N },
  { name: 'Kệ hàng', doing: 'Đổi nhãn giá', x: 3.7, z: -0.8, yaw: 0 },
  { name: 'Quầy ăn thử', doing: 'Ăn sạch xúc xích', x: 10, z: -8.95, yaw: N },
  { name: 'Quầy quần áo', doing: 'Bẻ dáng ma-nơ-canh', x: -9.6, z: -2.1, yaw: N },
  { name: 'Phòng loa', doing: 'Đổi nhạc siêu thị', x: 13.5, z: -1.5, yaw: E },
  { name: 'Tháp lon', doing: 'Rút lon dưới đáy', x: 8.4, z: 5.3, yaw: N },
];
export const STATION_RANGE = 1.1;

// Places where shoppers stop. Stations are included, so standing at one proves nothing.
export const SPOTS: Spot[] = [
  ...STATIONS.map(({ x, z, yaw }) => ({ x, z, yaw })),
  ...[-13, -11.5, -8.3, -7].map((x) => ({ x, z: -8.95, yaw: N })),
  ...[-3, -1.6, 1.7, 3.2].map((x) => ({ x, z: -8.95, yaw: N })),
  ...[7, 8.5, 11.6, 13].map((x) => ({ x, z: -8.95, yaw: N })),
  ...SHELF_Z.flatMap((z) => [-5.6, -3.8, -2, 2, 3.8, 5.6].flatMap((x) => [
    { x, z: z - 0.92, yaw: 0 }, { x, z: z + 0.92, yaw: N },
  ])),
  { x: -12.5, z: -4.6, yaw: N }, { x: -11, z: -4.6, yaw: N },
  { x: -12.5, z: -1.2, yaw: 0 }, { x: -11, z: -1.2, yaw: 0 },
  { x: -12.4, z: 0.4, yaw: N }, { x: -11, z: 7.7, yaw: 0 }, { x: -12.8, z: 7.7, yaw: 0 },
  { x: -3.1, z: 7, yaw: W }, { x: -3.1, z: 5.9, yaw: 0 }, { x: 0.4, z: 7, yaw: W },
  { x: 0.4, z: 5.9, yaw: 0 }, { x: 3.9, z: 7, yaw: W }, { x: 3.9, z: 5.9, yaw: 0 },
  { x: 7.3, z: 4.2, yaw: E }, { x: 9.5, z: 4.2, yaw: W }, { x: 11, z: 9.6, yaw: 0 },
  { x: 12.5, z: 5.5, yaw: N }, { x: -8.5, z: 4.8, yaw: E }, { x: 6.5, z: 9.6, yaw: 0 },
];
export const GUARD_SPAWN: Spot = { x: 11, z: 9, yaw: N };

/** Push a circle out of walls and furniture. Mutates p. */
export function collide(p: { x: number; z: number }, r = RADIUS) {
  for (const b of BOXES) {
    const nx = Math.max(b.x0, Math.min(p.x, b.x1)), nz = Math.max(b.z0, Math.min(p.z, b.z1));
    let dx = p.x - nx, dz = p.z - nz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-9) {
      const d = Math.sqrt(d2);
      p.x = nx + (dx / d) * r; p.z = nz + (dz / d) * r;
    } else {
      const l = p.x - b.x0, ri = b.x1 - p.x, t = p.z - b.z0, bo = b.z1 - p.z, m = Math.min(l, ri, t, bo);
      if (m === l) p.x = b.x0 - r; else if (m === ri) p.x = b.x1 + r;
      else if (m === t) p.z = b.z0 - r; else p.z = b.z1 + r;
    }
  }
  p.x = Math.max(-HALF_W + r, Math.min(HALF_W - r, p.x));
  p.z = Math.max(-HALF_D + r, Math.min(HALF_D - r, p.z));
}

/** Slow down just before touching something, so walking into a shelf is a soft stop and not a dead one. */
const SOFT = 0.24, RATE = 9.5;
export function cushion(p: { x: number; z: number; vx: number; vz: number }, r = RADIUS) {
  const limit = (nx: number, nz: number, gap: number) => {
    if (gap >= 0.45) return;
    const into = -(p.vx * nx + p.vz * nz), max = Math.max(0, gap) * RATE;
    if (into > max && gap < Math.max(SOFT, into / RATE)) { p.vx += nx * (into - max); p.vz += nz * (into - max); }
  };
  for (const b of BOXES) {
    const dx = p.x - Math.max(b.x0, Math.min(p.x, b.x1)), dz = p.z - Math.max(b.z0, Math.min(p.z, b.z1)), d = Math.hypot(dx, dz);
    if (d > 1e-5 && d < r + 0.45) limit(dx / d, dz / d, d - r);
  }
  limit(1, 0, p.x + HALF_W - r); limit(-1, 0, HALF_W - r - p.x); limit(0, 1, p.z + HALF_D - r); limit(0, -1, HALF_D - r - p.z);
}

// ---- path finding: A* on a 0.5 m grid, then straightened by line of sight ----
const CELL = 0.5, GW = (HALF_W * 2) / CELL, GD = (HALF_D * 2) / CELL;
const clearAt = (x: number, z: number, r: number) =>
  Math.abs(x) <= HALF_W - r && Math.abs(z) <= HALF_D - r &&
  !BOXES.some((b) => x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r);
const cx = (i: number) => -HALF_W + (i + 0.5) * CELL, cz = (j: number) => -HALF_D + (j + 0.5) * CELL;
const FREE = Array.from({ length: GW * GD }, (_, k) => clearAt(cx(k % GW), cz(Math.floor(k / GW)), RADIUS));

export function lineClear(ax: number, az: number, bx: number, bz: number, r = RADIUS) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.15);
  for (let i = 1; i < n; i++) if (!clearAt(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, r - 0.02)) return false;
  return true;
}
function nearestFree(x: number, z: number) {
  const ci = Math.floor((x + HALF_W) / CELL), cj = Math.floor((z + HALF_D) / CELL);
  let best = -1, bd = 1e9;
  for (let j = cj - 3; j <= cj + 3; j++) for (let i = ci - 3; i <= ci + 3; i++) {
    if (i < 0 || j < 0 || i >= GW || j >= GD || !FREE[j * GW + i]) continue;
    const d = Math.hypot(cx(i) - x, cz(j) - z);
    if (d < bd) { bd = d; best = j * GW + i; }
  }
  return best;
}
export function findPath(ax: number, az: number, bx: number, bz: number): { x: number; z: number }[] {
  if (lineClear(ax, az, bx, bz)) return [{ x: bx, z: bz }];
  const s = nearestFree(ax, az), g = nearestFree(bx, bz);
  if (s < 0 || g < 0) return [];
  const cost = new Float32Array(GW * GD).fill(1e9), from = new Int32Array(GW * GD).fill(-1);
  const open: [number, number][] = [[0, s]];
  cost[s] = 0;
  const gi = g % GW, gj = Math.floor(g / GW);
  while (open.length) {
    let m = 0;
    for (let i = 1; i < open.length; i++) if (open[i][0] < open[m][0]) m = i;
    const k = open[m][1];
    open[m] = open[open.length - 1]; open.pop();
    if (k === g) break;
    const i = k % GW, j = Math.floor(k / GW);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = i + di, nj = j + dj, q = nj * GW + ni;
      if (ni < 0 || nj < 0 || ni >= GW || nj >= GD || !FREE[q]) continue;
      if (di && dj && (!FREE[j * GW + ni] || !FREE[nj * GW + i])) continue;
      const nc = cost[k] + (di && dj ? 1.414 : 1);
      if (nc < cost[q] - 1e-4) { cost[q] = nc; from[q] = k; open.push([nc + Math.hypot(ni - gi, nj - gj), q]); }
    }
  }
  if (from[g] < 0 && g !== s) return [];
  const raw = [{ x: bx, z: bz }];
  for (let k = g; k !== s && k >= 0; k = from[k]) raw.push({ x: cx(k % GW), z: cz(Math.floor(k / GW)) });
  raw.reverse();
  const out: { x: number; z: number }[] = [];
  let px = ax, pz = az, i = 0;
  while (i < raw.length) {
    let j = raw.length - 1;
    while (j > i && !lineClear(px, pz, raw[j].x, raw[j].z)) j--;
    out.push(raw[j]); px = raw[j].x; pz = raw[j].z; i = j + 1;
  }
  return out;
}
