// Supermarket layout, shared by server (collision, NPC paths) and client (visuals).
// Units are metres. Yaw 0 looks along +z; forward = (sin yaw, cos yaw).
export interface Box { x0: number; x1: number; z0: number; z1: number; h: number; kind: string }
export interface Spot { x: number; z: number; yaw: number }

export const HALF_W = 24;
export const HALF_D = 17;
export const RADIUS = 0.34;
export const SHELF_H = 3.0;
export const CEILING = 4.8;

export const CARTON = 0.86;
const c = (kind: string, x: number, z: number, w: number, d: number, h: number): Box =>
  ({ kind, x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h });
const T = 1.1; // shelf thickness

// Every department has its own shape, its own look and one rule of its own.
export interface Zone { id: 'meat' | 'fish' | 'taste' | 'music' | 'clothes' | 'dry' | 'tech' | 'toys' | 'fruit' | 'front'; name: string; hint: string; x0: number; x1: number; z0: number; z1: number; floor: string }
export const ZONES: Zone[] = [
  { id: 'meat', name: 'Quầy thịt', hint: 'Hơi lạnh mù mịt, khó nhìn từ xa', x0: -24, x1: -11, z0: -17, z1: -8.6, floor: '#e9d3d0' },
  { id: 'fish', name: 'Quầy hải sản', hint: 'Sàn ướt: bảo vệ mà chạy là trượt ngã!', x0: -10, x1: 2, z0: -17, z1: -8.6, floor: '#bfe0ea' },
  { id: 'taste', name: 'Quầy ăn thử', hint: 'Bàn ghế chật chội, dễ kẹt đường', x0: 3, x1: 15.6, z0: -17, z1: -8.6, floor: '#f6d2dc' },
  { id: 'music', name: 'Phòng loa', hint: 'Chỉ có một lối ra vào', x0: 16.6, x1: 24, z0: -17, z1: -8.2, floor: '#8f9fc4' },
  { id: 'clothes', name: 'Quần áo', hint: 'Vào phòng thử để thay bộ khác', x0: -24, x1: -12, z0: -7.6, z1: 4.6, floor: '#d9cbee' },
  { id: 'dry', name: 'Hàng khô', hint: 'Mê cung kệ cao, khuất tầm nhìn', x0: -11, x1: 5, z0: -7.6, z1: 5.8, floor: '#f3e2c4' },
  { id: 'tech', name: 'Điện tử', hint: 'Tường TV chiếu chỗ bảo vệ đang đứng', x0: 6, x1: 24, z0: -7.4, z1: 3, floor: '#c5cfdf' },
  { id: 'toys', name: 'Đồ chơi', hint: 'Lội nhà bóng thì chậm, nhưng che nửa người', x0: -24, x1: -11.6, z0: 5.4, z1: 13.4, floor: '#ffe39a' },
  { id: 'fruit', name: 'Chợ hoa quả', hint: 'Thoáng và đông khách nhất', x0: 6.6, x1: 19.6, z0: 3.8, z1: 11, floor: '#cfe6b4' },
];
export const zoneAt = (x: number, z: number) => ZONES.find((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1);
/** What a carton looks like depends on where it is thrown on: it turns into whatever that corner sells. */
export const CRATES = ['carton', 'foam', 'ice', 'soda', 'amp', 'wardrobe', 'tele', 'gift', 'oranges'] as const;
const CRATE: Record<string, number> = { meat: 1, fish: 2, taste: 3, music: 4, clothes: 5, dry: 0, tech: 6, toys: 7, fruit: 8 };
export const crateAt = (x: number, z: number) => CRATE[zoneAt(x, z)?.id ?? ''] ?? 0;
/** Wet tiles: anybody running here goes flying, guard included. */
export const WET = { x0: -8, x1: 0, z0: -15.4, z1: -9.6 };
/** Ball pit: waist deep, slow going. */
export const PIT = { x0: -22.4, x1: -16.4, z0: 6.9, z1: 11.5 };
const inside = (p: { x: number; z: number }, r: { x0: number; x1: number; z0: number; z1: number }, m = 0) => p.x > r.x0 + m && p.x < r.x1 - m && p.z > r.z0 + m && p.z < r.z1 - m;
export const inWet = (p: { x: number; z: number }) => inside(p, WET, 0.4);
export const inPit = (p: { x: number; z: number }) => inside(p, PIT);

export const BOXES: Box[] = [
  // meat: an L-shaped counter, a chopping block and chest freezers
  c('meat', -18.4, -16, 8.4, 1.2, 1.05), c('meat', -12.2, -14.9, 1.2, 3.4, 1.05), c('block', -20.8, -11.6, 1.9, 1.3, 0.95), c('freezer', -16.2, -11.2, 3.6, 1.3, 0.95),
  // seafood: a horseshoe of tanks round an ice table
  c('seafood', -4, -16, 8, 1.2, 0.95), c('tank', -8.8, -13.2, 1.1, 4.6, 1.9), c('tank', 0.8, -13.2, 1.1, 4.6, 1.9), c('ice', -4, -11.9, 2.6, 1.5, 0.95),
  // tasting: counter and café tables
  c('sample', 9, -16, 7, 1.2, 1.0), c('table', 5.4, -12.4, 1.2, 1.2, 0.8), c('table', 8.6, -11.2, 1.2, 1.2, 0.8), c('table', 11.8, -12.8, 1.2, 1.2, 0.8), c('table', 13.8, -10.2, 1.2, 1.2, 0.8),
  // sound room
  c('wall', 16.6, -15.2, 0.25, 3.6, 3.0), c('wall', 16.6, -9.8, 0.25, 3.2, 3.0), c('wall', 20.3, -8.2, 7.6, 0.25, 3.0), c('console', 22.9, -12.6, 0.95, 2.6, 1.0), c('speaker', 18.2, -16.2, 1.2, 1.0, 2.2), c('speaker', 21.2, -16.2, 1.2, 1.0, 2.2),
  // clothes: round rails, a fitting room, a podium
  c('round', -21.4, -5.6, 1.5, 1.5, 1.6), c('round', -17.6, -6.0, 1.5, 1.5, 1.6), c('round', -20.4, -1.6, 1.5, 1.5, 1.6), c('round', -13.9, -5.0, 1.5, 1.5, 1.6),
  c('booth', -23, 2.0, 2, 4.4, 2.7), c('podium', -16.6, -1.8, 1.1, 1.1, 0.18), c('rail', -17.0, 3.2, 3.6, 0.8, 1.7), c('shoes', -13.0, 1.0, 0.9, 4.2, 2.0),
  // dry goods: a crooked little maze
  c('shelf', -7, -6.2, 6, T, SHELF_H), c('shelf', 0.6, -5.2, 5, T, SHELF_H), c('shelfz', -9.6, -1.6, T, 5.6, SHELF_H), c('shelf', -4.6, -2.6, 5, T, SHELF_H),
  c('shelfz', 0, 0.2, T, 6.4, SHELF_H), c('shelf', -5.2, 1.2, 4.4, T, SHELF_H), c('shelf', -6.4, 4.6, 7, T, SHELF_H), c('shelfz', 3.9, -1, T, 5, SHELF_H),
  c('cans', 2.2, 4.8, 1.5, 1.5, 1.9),
  // electronics: a TV wall, a tower of screens, gadget tables, washing machines
  c('tvwall', 23.5, -2.4, 0.9, 8.4, 3.0), c('tvtower', 14.2, -3.2, 1.8, 1.8, 3.2), c('gadget', 18.8, -4.8, 2.6, 1.4, 0.95), c('gadget', 19.4, 0.6, 1.5, 2.8, 0.95), c('washer', 9.4, -6.8, 5, 0.9, 1.1), c('hifi', 8.4, -1.6, 1.0, 3.6, 2.4), c('gadget', 13.2, 1.4, 3.0, 1.2, 0.95),
  // toys: ball pit, castle of blocks, a giant bear
  c('toys', -14.2, 7.6, 1.0, 3.6, 1.9), c('bear', -22.7, 5.4, 1.7, 1.3, 2.3), c('castle', -13.8, 11.8, 1.8, 1.8, 2.2),
  // fruit market: a ring of stalls round a big pile
  c('stall', 8.6, 7.2, 1.3, 3.4, 0.95), c('stall', 13.0, 4.7, 3.6, 1.3, 0.95), c('stall', 17.6, 7.0, 1.3, 3.4, 0.95), c('pile', 13.0, 8.2, 2.1, 2.1, 1.1),
  // front of house
  c('cashier', -8.4, 11.6, 1.0, 2.6, 0.95), c('cashier', -4.6, 12.1, 1.0, 2.6, 0.95), c('cashier', -0.8, 12.1, 1.0, 2.6, 0.95), c('cashier', 3.0, 11.6, 1.0, 2.6, 0.95),
  // ordinary cartons waiting to be unpacked: a player under one looks just the same
  c('carton', -9, 16.5, CARTON, CARTON, CARTON), c('carton', 0.8, 16.5, CARTON, CARTON, CARTON), c('carton', 8.6, 16.5, CARTON, CARTON, CARTON), c('carton', 18.5, 16.5, CARTON, CARTON, CARTON), c('carton', -23.5, -0.7, CARTON, CARTON, CARTON), c('carton', -10, -7.2, CARTON, CARTON, CARTON), c('carton', 6.4, -7.2, CARTON, CARTON, CARTON), c('carton', -12.4, 11, CARTON, CARTON, CARTON), c('carton', -14.3, 5.3, CARTON, CARTON, CARTON),
  // and stock that belongs to each corner of the shop, for hiding among (see CRATE)
  ...([[-23.3, -16.2], [-12.2, -12.6], [-8.8, -10.2], [0.8, -10.2], [15.1, -16.2], [3.7, -16.2], [23.3, -8.9], [19.7, -16.3], [-20, 1], [-23.5, -3.4], [-9.6, 1.8], [3.9, 2.1], [23.4, 2.35], [12.45, -6.8], [-14.2, 9.95], [8.6, 9.45], [17.6, 9.25], [10.7, 4.7]] as [number, number][]).map(([x, z]) => c('carton', x, z, CARTON, CARTON, CARTON)),
  c('locker', -13, 16.4, 7, 1.0, 2.1), c('desk', 22.6, 12.6, 1.1, 3.0, 0.95), c('gumball', 9.6, 16.2, 1.0, 1.0, 1.6), c('plant', 19.4, 16.2, 0.9, 0.9, 1.5), c('plant', -18.4, 16.2, 0.9, 0.9, 1.5), c('carts', 3.4, 16.1, 4.2, 1.1, 1.0), c('sofa', -4.4, 16.2, 3.0, 1.2, 0.9), c('fridge', 23.4, 9.0, 1.0, 1.8, 2.4),
];

const N = Math.PI, E = Math.PI / 2, W = -Math.PI / 2;
export interface Station extends Spot { area: string; doing: string; alarm: string; seconds: number }
/** Mischief. The last one has no fixed place: it happens on the guard's back. */
export const STATIONS: Station[] = [
  { area: 'Quầy thịt', doing: 'giấu gà quay vào áo', alarm: 'Mất gà quay!', seconds: 1.6, x: -18.4, z: -14.95, yaw: N },
  { area: 'Quầy hải sản', doing: 'thả cua', alarm: 'Cua sổng ra sàn!', seconds: 4, x: -4, z: -14.95, yaw: N },
  { area: 'Điện tử', doing: 'đổi nhãn giá', alarm: 'TV giá 0 đồng!', seconds: 4, x: 18.8, z: -3.65, yaw: N },
  { area: 'Quầy ăn thử', doing: 'ăn sạch xúc xích', alarm: 'Hết sạch xúc xích!', seconds: 5, x: 9, z: -14.95, yaw: N },
  { area: 'Quần áo', doing: 'khiêng ma-nơ-canh', alarm: 'Ma-nơ-canh đi xếp hàng!', seconds: 1, x: -16.6, z: -0.8, yaw: N },
  { area: 'Phòng loa', doing: 'đổi nhạc siêu thị', alarm: 'Ai mở nhạc quẩy vậy?', seconds: 4, x: 22, z: -12.6, yaw: E },
  { area: 'Tháp lon', doing: 'rút lon dưới đáy', alarm: 'Đổ tháp lon!', seconds: 2.6, x: 2.2, z: 6.0, yaw: N },
  { area: 'Lưng bảo vệ', doing: 'dán giấy “Đá tôi đi”', alarm: '', seconds: 1.1, x: 0, z: 0, yaw: 0 },
];
export const ST = { CHICKEN: 0, CRABS: 1, TAGS: 2, SAUSAGE: 3, MANNEQUIN: 4, MUSIC: 5, CANS: 6, STICKER: 7 } as const;
export const STATION_RANGE = 1.15;
export const CHICKEN_DROP: Spot = { x: -13, z: 15.45, yaw: 0 };
export const MANNEQUIN_HOME = { x: -16.6, z: -1.8 };
/** How much mischief a set of finished jobs is worth: the mannequin takes two people, so it counts twice. */
export const tally = (done: number) => { let n = 0; for (let i = 0; i < STATIONS.length; i++) n += ((done >> i) & 1) * (i === ST.MANNEQUIN ? 2 : 1); return n; };
/** Where the mannequin may have to go: one of these is drawn each round, and only the saboteurs are told. */
export const DROPS = [
  { name: 'Quầy thu ngân', x: -2.7, z: 9.8, r: 1.9 }, { name: 'Quầy hải sản', x: -3, z: -9.6, r: 1.9 }, { name: 'Phòng loa', x: 18.5, z: -10, r: 1.9 }, { name: 'Chợ hoa quả', x: 13, z: 11.6, r: 1.9 },
];
export const FITTING: Spot = { x: -21.6, z: 2.0, yaw: W };
/** Staff doors: in one, out another. */
export const DOORS: Spot[] = [{ x: -23.5, z: -9.4, yaw: W }, { x: 23.5, z: 5.6, yaw: E }, { x: -23.5, z: 14.6, yaw: W }];
export const DESK: Spot = { x: 21.6, z: 12.6, yaw: E };
export const EXIT = { x0: 12.2, x1: 16.8, z: 15.7, x: 14.5 };

export const free = (x: number, z: number, r = RADIUS + 0.04) => Math.abs(x) < HALF_W - r && Math.abs(z) < HALF_D - r && BOXES.every((b) => {
  const dx = x - Math.max(b.x0, Math.min(b.x1, x)), dz = z - Math.max(b.z0, Math.min(b.z1, z)); return dx * dx + dz * dz > r * r;
});
export const SALES: { name: string; x: number; z: number; spots: Spot[] }[] = [
  { name: 'Quầy thịt', x: -18, z: -14.2, face: { x: -18, z: -16 } }, { name: 'Điện tử', x: 16.5, z: -1.6, face: { x: 14.2, z: -3.2 } }, { name: 'Chợ hoa quả', x: 13, z: 7.4, face: { x: 13, z: 8.2 } },
].map((s) => ({ name: s.name, x: s.x, z: s.z, spots: Array.from({ length: 88 }, (_, i) => ({ x: s.x - 4 + (i % 11) * 0.8, z: s.z - 2.4 + Math.floor(i / 11) * 0.8 }))
  .filter((p) => free(p.x, p.z)).map((p) => ({ ...p, yaw: Math.atan2(s.face.x - p.x, s.face.z - p.z) })) }));
/** Places in line, three rows facing the tills. */
export const QUEUE: Spot[] = [9.4, 8.3, 7.2, 6.3].flatMap((z) => Array.from({ length: 15 }, (_, i) => ({ x: 5.6 - i * 1.1, z, yaw: 0 }))).filter((p) => free(p.x, p.z));

// Places where shoppers stop: along every face of everything worth looking at.
const DULL = new Set(['wall', 'plant', 'podium', 'desk', 'speaker', 'bear', 'castle', 'booth', 'console', 'carts', 'carton']);
export const SPOTS: Spot[] = [
  ...STATIONS.slice(0, 7).map(({ x, z, yaw }) => ({ x, z, yaw })), { ...FITTING },
  ...BOXES.filter((b) => !DULL.has(b.kind)).flatMap((b) => {
    const out: Spot[] = [], w = b.x1 - b.x0, d = b.z1 - b.z0, step = b.kind === 'stall' || b.kind === 'pile' ? 1.1 : 1.75;
    const nx = Math.max(1, Math.round(w / step)), nz = Math.max(1, Math.round(d / step));
    if (w > 1) for (let i = 0; i < nx; i++) { const x = b.x0 + ((i + 0.5) * w) / nx; out.push({ x, z: b.z0 - 0.45, yaw: 0 }, { x, z: b.z1 + 0.45, yaw: N }); }
    if (d > 1) for (let i = 0; i < nz; i++) { const z = b.z0 + ((i + 0.5) * d) / nz; out.push({ x: b.x0 - 0.45, z, yaw: E }, { x: b.x1 + 0.45, z, yaw: W }); }
    return out;
  }).filter((s) => free(s.x, s.z)),
  { x: -15.4, z: -1.8, yaw: W }, { x: -17.8, z: -1.8, yaw: E }, { x: -19.4, z: 8.2, yaw: 0 }, { x: -21, z: 10.4, yaw: N }, { x: -17.6, z: 10.2, yaw: W }, { x: -21.4, z: 6.3, yaw: N }, { x: -15.4, z: 12.6, yaw: E },
  { x: 14.5, z: 13.4, yaw: 0 }, { x: 19, z: 10.6, yaw: N }, { x: -11, z: 8, yaw: E }, { x: -10.8, z: 13.8, yaw: 0 }, { x: 19.2, z: -14.6, yaw: N }, { x: 15, z: -7.9, yaw: E }, { x: 6, z: 1.6, yaw: 0 },
];
export const GUARD_SPAWN: Spot = { x: 18.6, z: 13, yaw: -2.2 };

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

/** The furniture somebody at speed is about to run flat into, if any: where they hit it. */
export function crashInto(p: { x: number; z: number; vx: number; vz: number }, r = RADIUS): { x: number; z: number } | null {
  const v = Math.hypot(p.vx, p.vz); let best: { x: number; z: number } | null = null, bd = r + 0.34;
  for (const b of BOXES) {
    if (b.h < 0.4) continue;
    const x = Math.max(b.x0, Math.min(p.x, b.x1)), z = Math.max(b.z0, Math.min(p.z, b.z1)), dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    if (d < bd && d > 1e-5 && (p.vx * dx + p.vz * dz) / d > 0.87 * v) { bd = d; best = { x, z }; }
  }
  return best;
}

/** Slow down just before touching something, so walking into a shelf is a soft stop and not a dead one. */
const SOFT = 0.24, RATE = 9.5;
export function cushion(p: { x: number; z: number; vx: number; vz: number }, r = RADIUS) {
  const limit = (nx: number, nz: number, gap: number) => {
    if (gap >= 0.7) return;
    const into = -(p.vx * nx + p.vz * nz), max = Math.max(0, gap) * RATE;
    if (into > max && gap < Math.max(SOFT, into / RATE)) { p.vx += nx * (into - max); p.vz += nz * (into - max); }
  };
  for (const b of BOXES) {
    const dx = p.x - Math.max(b.x0, Math.min(p.x, b.x1)), dz = p.z - Math.max(b.z0, Math.min(p.z, b.z1)), d = Math.hypot(dx, dz);
    if (d > 1e-5 && d < r + 0.7) limit(dx / d, dz / d, d - r);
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
