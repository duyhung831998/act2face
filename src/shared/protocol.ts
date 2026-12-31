import type { Input } from './motion.ts';

export const PHASE = { LOBBY: 0, PREP: 1, PLAY: 2, REVEAL: 3, FINAL: 4, ESCAPE: 5 } as const;
export const isLive = (p: number) => p === PHASE.PLAY || p === PHASE.ESCAPE;
export const EV = { NONE: 0, DANCE: 1, FREEZE: 2, QUEUE: 3, SALE: 4, DARK: 5, STAR: 6 } as const;
export const EVENTS: Record<number, { name: string; call: string; actor: string; seconds: number }> = {
  1: { name: 'Tất cả nhảy!', call: 'Tất cả nhảy!', actor: 'Bấm đúng phím hiện ra để nhảy theo', seconds: 6.4 },
  2: { name: 'Đứng hình', call: 'Đứng hình!', actor: 'Buông hết phím ra, đừng nhúc nhích!', seconds: 4 },
  3: { name: 'Xếp hàng ngay', call: 'Mời quý khách xếp hàng!', actor: 'Ra chỗ quầy thu ngân, đứng vào hàng', seconds: 13 },
  4: { name: 'Giảm giá sốc', call: 'Giảm giá sốc!', actor: 'Đi bộ theo đám đông, hoặc tranh thủ chỗ vắng', seconds: 18 },
  5: { name: 'Mất điện', call: 'Ơ, mất điện rồi!', actor: 'Tối rồi, tranh thủ đi! Nhớ đứng yên trước khi có điện', seconds: 9 },
  6: { name: 'Người nổi tiếng', call: 'Có người nổi tiếng kìa!', actor: 'Bu lại chụp ảnh như mọi người', seconds: 17 },
};
export const EV_WARN = 3;
export const MSG_INPUT = 1, MSG_SNAP = 2;
/** What E would do right now (snapshot.target), for actors. Guards get the id of the shopper in front of them. */
export const PROMPT = { STATION: 200, DROP: 210, DOOR: 211, PARTNER: 212, DESK: 213, DRESS: 214 } as const;

/** kind: which of CAST_IDS this is. */
export interface Look { kind: number; shirt: number; extra: number; pattern: number; skirt: boolean; gait: number }
export interface EntInfo { id: number; look: Look; guard: boolean }
export interface PlayerInfo { pid: number; name: string; score: number; ent: number; guard: boolean; caught: boolean; escaped: boolean; late: boolean; bot: boolean; host: boolean; online: boolean }
/** to: which of DROPS it must reach (-1: not your business, guard). */
export interface MannequinState { to: number; s: 'home' | 'carry' | 'down' | 'done'; a: number; b: number; x: number; z: number }
/** Something to pick up (k is an ITEM), or a peel waiting on the floor. */
export interface Thing { id: number; k: number; x: number; z: number }
export interface Award { name: string; title: string; detail: string }

/** Control messages, server to client (JSON). Movement goes in binary snapshots. */
export type ServerMsg =
  | { t: 'you'; pid: number; token: string }
  | { t: 'state'; phase: number; round: number; rounds: number; players: PlayerInfo[]; quota: number; pub: boolean }
  | { t: 'ents'; ents: EntInfo[]; self: number }
  | { t: 'world'; chicken: number; mannequin: MannequinState; things: Thing[]; peels: Thing[] }
  | { t: 'mission'; text: string; done: boolean }
  | { t: 'pick'; options: number[]; chosen: number }
  | { t: 'event'; id: number; at: number; x: number; z: number }
  | { t: 'fx'; kind: 'whistle' | 'push' | 'done' | 'scold' | 'caught' | 'bell' | 'ask' | 'reply' | 'pass' | 'alarm' | 'escape' | 'open' | 'door' | 'noise' | 'dress' | 'pick' | 'sip' | 'hic' | 'box' | 'unbox' | 'drop' | 'lamp' | 'slip' | 'crash' | 'bump'; x: number; z: number; text?: string; a?: number; b?: number; n?: number }
  | { t: 'result'; winner: 'actors' | 'guard'; reason: string; awards: Award[] }
  | { t: 'error'; text: string };
export type ClientMsg =
  | { t: 'hello'; name: string; token?: string; kept?: boolean; pub?: boolean; make?: boolean }
  | { t: 'start' } | { t: 'bot' } | { t: 'nobot' } | { t: 'lobby' } | { t: 'pick'; n: number } | { t: 'pub'; on: boolean } | { t: 'name'; name: string };
/** A line on the list of public rooms. */
export interface RoomInfo { code: string; host: string; players: number; max: number; playing: boolean }

/** What the guard may ask for. The keys that do it never change, so regulars know them by heart; each starts with a different one. */
export const ASKS: { name: string; keys: [number, number, number] }[] = [
  { name: '', keys: [0, 0, 0] }, { name: 'Vẫy tay', keys: [1, 3, 4] }, { name: 'Cúi chào', keys: [3, 2, 4] }, { name: 'Giơ ngón cái', keys: [2, 4, 1] }, { name: 'Nhún vai', keys: [4, 1, 2] },
];
/** flags: 1 chicken bulge, 2 paper on back, 4 spotlight, 8 carrying mannequin, 16.. cheeks (0-7), 128 stained hands shining under the lamp, 256 lamp switched on */
export interface SnapEnt { id: number; x: number; z: number; yaw: number; mode: number; vx: number; vz: number; flags: number }
export interface Snap {
  tick: number; phase: number; time: number; done: number; whistles: number; calm: number; progress: number; target: number;
  ev: number; evWarn: boolean; evT: number; key: number; keyT: number; /** which of the ASKS you have to answer (0 none), and how many of its keys are done */ asked: number; step: number; ask: number; pass: number; watched: boolean;
  /** seconds until something new can be picked up, and whether the fitting room has been used this round */ wait: number; dressed: boolean;
  ack: number; self: { x: number; z: number; vx: number; vz: number; yaw: number; mode: number; modeT: number; load: number; item: number; zip: number } | null;
  ents: SnapEnt[];
}
const HEAD = 27, SELF = 26, ENT = 12, VEL = 20; // velocity in 1/20 m/s

const clamp8 = (n: number) => Math.max(-127, Math.min(127, Math.round(n)));
const u8 = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
export function encodeSnap(s: Snap): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(HEAD + (s.self ? SELF : 0) + 1 + s.ents.length * ENT));
  v.setUint8(0, MSG_SNAP); v.setUint32(1, s.tick); v.setUint8(5, s.phase); v.setUint16(6, Math.max(0, Math.round(s.time * 10)));
  v.setUint8(8, s.done); v.setUint8(9, s.whistles); v.setUint8(10, u8(s.progress * 255)); v.setUint8(11, s.target);
  v.setUint32(12, s.ack); v.setUint8(16, s.self ? 1 : 0); v.setUint8(17, Math.ceil(s.calm));
  v.setUint8(18, s.ev | (s.evWarn ? 16 : 0)); v.setUint8(19, u8(s.evT * 10)); v.setUint8(20, s.key | s.asked << 3 | s.step << 6); v.setUint8(21, u8(s.keyT * 255));
  v.setUint8(22, u8(Math.ceil(s.ask))); v.setUint8(23, s.pass); v.setUint8(24, s.watched ? 1 : 0); v.setUint8(25, u8(Math.ceil(s.wait))); v.setUint8(26, s.dressed ? 1 : 0);
  let o = HEAD;
  if (s.self) {
    const b = s.self;
    for (const f of [b.x, b.z, b.vx, b.vz, b.yaw]) { v.setFloat32(o, f); o += 4; }
    v.setUint8(o, b.mode); v.setUint16(o + 1, b.modeT); v.setUint8(o + 3, b.load); v.setUint8(o + 4, b.item); v.setUint8(o + 5, b.zip); o += 6;
  }
  v.setUint8(o++, s.ents.length);
  for (const e of s.ents) {
    v.setUint8(o, e.id); v.setInt16(o + 1, Math.round(e.x * 1000)); v.setInt16(o + 3, Math.round(e.z * 1000));
    v.setInt16(o + 5, Math.round((e.yaw / Math.PI) * 32767)); v.setUint8(o + 7, e.mode);
    v.setInt8(o + 8, clamp8(e.vx * VEL)); v.setInt8(o + 9, clamp8(e.vz * VEL)); v.setUint16(o + 10, e.flags); o += ENT;
  }
  return v.buffer as ArrayBuffer;
}
export function decodeSnap(buf: ArrayBuffer): Snap {
  const v = new DataView(buf);
  let o = HEAD, self: Snap['self'] = null;
  if (v.getUint8(16)) {
    const f = () => { const r = v.getFloat32(o); o += 4; return r; };
    self = { x: f(), z: f(), vx: f(), vz: f(), yaw: f(), mode: v.getUint8(o), modeT: v.getUint16(o + 1), load: v.getUint8(o + 3), item: v.getUint8(o + 4), zip: v.getUint8(o + 5) };
    o += 6;
  }
  const n = v.getUint8(o++), ents: SnapEnt[] = [];
  for (let i = 0; i < n; i++, o += ENT) ents.push({
    id: v.getUint8(o), x: v.getInt16(o + 1) / 1000, z: v.getInt16(o + 3) / 1000,
    yaw: (v.getInt16(o + 5) / 32767) * Math.PI, mode: v.getUint8(o + 7), vx: v.getInt8(o + 8) / VEL, vz: v.getInt8(o + 9) / VEL, flags: v.getUint16(o + 10),
  });
  return { tick: v.getUint32(1), phase: v.getUint8(5), time: v.getUint16(6) / 10, done: v.getUint8(8), whistles: v.getUint8(9), calm: v.getUint8(17),
    progress: v.getUint8(10) / 255, target: v.getUint8(11), ack: v.getUint32(12), ev: v.getUint8(18) & 15, evWarn: (v.getUint8(18) & 16) > 0, evT: v.getUint8(19) / 10,
    key: v.getUint8(20) & 7, asked: v.getUint8(20) >> 3 & 7, step: v.getUint8(20) >> 6, keyT: v.getUint8(21) / 255, ask: v.getUint8(22), pass: v.getUint8(23), watched: v.getUint8(24) > 0, wait: v.getUint8(25), dressed: v.getUint8(26) > 0, self, ents };
}

export function encodeInputs(firstSeq: number, inputs: Input[]): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(6 + inputs.length * 4));
  v.setUint8(0, MSG_INPUT); v.setUint32(1, firstSeq); v.setUint8(5, inputs.length);
  inputs.forEach((i, k) => { const o = 6 + k * 4; v.setInt8(o, i.mx); v.setInt8(o + 1, i.mz); v.setUint8(o + 2, i.btn); v.setUint8(o + 3, i.act); });
  return v.buffer as ArrayBuffer;
}
export function decodeInputs(buf: ArrayBuffer): { firstSeq: number; inputs: Input[] } | null {
  const v = new DataView(buf);
  if (buf.byteLength < 6 || v.getUint8(0) !== MSG_INPUT) return null;
  const n = v.getUint8(5);
  if (buf.byteLength !== 6 + n * 4 || n > 30) return null;
  return { firstSeq: v.getUint32(1), inputs: Array.from({ length: n }, (_, k) => {
    const o = 6 + k * 4; return { mx: v.getInt8(o), mz: v.getInt8(o + 1), btn: v.getUint8(o + 2), act: v.getUint8(o + 3) };
  }) };
}
