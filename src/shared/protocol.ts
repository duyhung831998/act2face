import type { Input } from './motion.ts';

export const PHASE = { LOBBY: 0, PREP: 1, PLAY: 2, REVEAL: 3, FINAL: 4 } as const;
export const MSG_INPUT = 1, MSG_SNAP = 2;

export interface Look { skin: number; shirt: number; pants: number; hair: number; hairColor: number; extra: number }
export interface EntInfo { id: number; look: Look; guard: boolean }
export interface PlayerInfo { pid: number; name: string; score: number; ent: number; guard: boolean; caught: boolean; bot: boolean; host: boolean; online: boolean }

/** Control messages, server to client (JSON). Movement goes in binary snapshots. */
export type ServerMsg =
  | { t: 'you'; pid: number; token: string }
  | { t: 'state'; phase: number; round: number; rounds: number; players: PlayerInfo[]; quota: number }
  | { t: 'ents'; ents: EntInfo[]; self: number }
  | { t: 'fx'; kind: 'whistle' | 'push' | 'done' | 'scold' | 'caught' | 'bell'; x: number; z: number; text?: string }
  | { t: 'result'; winner: 'actors' | 'guard'; reason: string }
  | { t: 'error'; text: string };
export type ClientMsg =
  | { t: 'hello'; name: string; token?: string }
  | { t: 'start' } | { t: 'bot' } | { t: 'nobot' } | { t: 'lobby' };

export interface SnapEnt { id: number; x: number; z: number; yaw: number; mode: number; vx: number; vz: number }
export interface Snap {
  tick: number; phase: number; time: number; done: number; whistles: number; calm: number; progress: number; target: number;
  ack: number; self: { x: number; z: number; vx: number; vz: number; yaw: number; mode: number; modeT: number } | null;
  ents: SnapEnt[];
}
const HEAD = 18, SELF = 23, ENT = 10, VEL = 20; // velocity in 1/20 m/s

const clamp8 = (n: number) => Math.max(-127, Math.min(127, Math.round(n)));
export function encodeSnap(s: Snap): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(HEAD + (s.self ? SELF : 0) + 1 + s.ents.length * ENT));
  v.setUint8(0, MSG_SNAP); v.setUint32(1, s.tick); v.setUint8(5, s.phase); v.setUint16(6, Math.max(0, Math.round(s.time * 10)));
  v.setUint8(8, s.done); v.setUint8(9, s.whistles); v.setUint8(10, Math.round(s.progress * 255)); v.setUint8(11, s.target);
  v.setUint32(12, s.ack); v.setUint8(16, s.self ? 1 : 0); v.setUint8(17, Math.ceil(s.calm));
  let o = HEAD;
  if (s.self) {
    const b = s.self;
    for (const f of [b.x, b.z, b.vx, b.vz, b.yaw]) { v.setFloat32(o, f); o += 4; }
    v.setUint8(o, b.mode); v.setUint16(o + 1, b.modeT); o += 3;
  }
  v.setUint8(o++, s.ents.length);
  for (const e of s.ents) {
    v.setUint8(o, e.id); v.setInt16(o + 1, Math.round(e.x * 1000)); v.setInt16(o + 3, Math.round(e.z * 1000));
    v.setInt16(o + 5, Math.round((e.yaw / Math.PI) * 32767)); v.setUint8(o + 7, e.mode);
    v.setInt8(o + 8, clamp8(e.vx * VEL)); v.setInt8(o + 9, clamp8(e.vz * VEL)); o += ENT;
  }
  return v.buffer as ArrayBuffer;
}
export function decodeSnap(buf: ArrayBuffer): Snap {
  const v = new DataView(buf);
  let o = HEAD, self: Snap['self'] = null;
  if (v.getUint8(16)) {
    const f = () => { const r = v.getFloat32(o); o += 4; return r; };
    self = { x: f(), z: f(), vx: f(), vz: f(), yaw: f(), mode: v.getUint8(o), modeT: v.getUint16(o + 1) };
    o += 3;
  }
  const n = v.getUint8(o++), ents: SnapEnt[] = [];
  for (let i = 0; i < n; i++, o += ENT) ents.push({
    id: v.getUint8(o), x: v.getInt16(o + 1) / 1000, z: v.getInt16(o + 3) / 1000,
    yaw: (v.getInt16(o + 5) / 32767) * Math.PI, mode: v.getUint8(o + 7), vx: v.getInt8(o + 8) / VEL, vz: v.getInt8(o + 9) / VEL,
  });
  return { tick: v.getUint32(1), phase: v.getUint8(5), time: v.getUint16(6) / 10, done: v.getUint8(8), whistles: v.getUint8(9), calm: v.getUint8(17),
    progress: v.getUint8(10) / 255, target: v.getUint8(11), ack: v.getUint32(12), self, ents };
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
