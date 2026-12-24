// The whole game rule set. Runs inside the Cloudflare room, and also inside the
// browser for practice mode. No timers and no I/O in here: call tick() at 30 Hz.
import { collide, GUARD_SPAWN, lineClear, RADIUS, SPOTS, STATIONS, STATION_RANGE } from './map.ts';
import { ACT, BTN_RUN, BTN_WORK, DT, IDLE_INPUT, isFrozen, MODE, RUN, setMode, stepBody, wrap, type Body, type Input } from './motion.ts';
import { aim, Brain, pick, shopper, type Rng } from './brain.ts';
import { decodeInputs, encodeSnap, PHASE, type ClientMsg, type EntInfo, type Look, type ServerMsg } from './protocol.ts';

export const RULES = {
  crowd: 30, maxPlayers: 5, prep: 6, play: 240, reveal: 9, workSeconds: 4, calm: 15,
  quota: (actors: number) => [0, 3, 4, 5, 6][Math.min(4, actors)],
  whistles: (actors: number) => actors + 2,
  whistleRange: 2.4, pushRange: 1.35,
};

interface Ent extends Body { id: number; look: Look; guard: boolean; pid: number; brain: Brain; sx: number; sz: number; tx: number; tz: number }
interface Player {
  pid: number; token: string; name: string; score: number; bot: boolean; online: boolean; caught: boolean; guard: boolean;
  ent: Ent | null; queue: { seq: number; inp: Input }[]; last: Input; ack: number; primed: boolean;
  mission: number; missionAt: number; chase: Ent | null; react: number;
}
export interface Out { json(pid: number, m: ServerMsg): void; bin(pid: number, b: ArrayBuffer): void }

const BOT_NAMES = ['Máy Tèo', 'Máy Tí', 'Máy Sửu', 'Máy Dần', 'Máy Mão'];
const PRIME = 4, MAX_QUEUE = 14;

export class Sim {
  players: Player[] = [];
  ents: Ent[] = [];
  phase: number = PHASE.LOBBY;
  tickNo = 0;
  time = 0;
  round = 0;
  order: number[] = [];
  firstGuard = 0; // practice mode lets you choose your role
  done = 0;
  quota = 0;
  whistles = 0;
  calm = 0; // seconds until the next piece of mischief can start
  work = new Array(STATIONS.length).fill(0);
  pending: { target: Ent; t: number } | null = null;
  taken = new Set<number>();
  nextPid = 1;
  nextId = 1;
  out: Out; rng: Rng;
  constructor(out: Out, rng: Rng = Math.random) { this.out = out; this.rng = rng; }

  // ---- people coming and going ----
  join(name: string, token?: string): number {
    const old = token ? this.players.find((p) => p.token === token && !p.bot) : undefined;
    if (old) {
      old.online = true; old.queue = []; old.primed = false; old.ack = 0; old.last = IDLE_INPUT;
      this.out.json(old.pid, { t: 'you', pid: old.pid, token: old.token });
      this.sendEnts(old); this.sendState();
      return old.pid;
    }
    if (this.players.length >= RULES.maxPlayers) {
      const bot = this.players.findIndex((p) => p.bot);
      if (bot < 0 || this.phase !== PHASE.LOBBY) return -1;
      this.drop(this.players[bot]);
    }
    const p = this.addPlayer(cleanName(name) || `Khách ${this.nextPid}`, false);
    this.out.json(p.pid, { t: 'you', pid: p.pid, token: p.token });
    if (this.phase === PHASE.LOBBY) this.spawnLobby(p);
    this.sendEnts(); this.sendState();
    return p.pid;
  }
  private addPlayer(name: string, bot: boolean): Player {
    const p: Player = { pid: this.nextPid++, token: Array.from({ length: 4 }, () => Math.floor(this.rng() * 1e9).toString(36)).join(''), name, score: 0, bot, online: !bot,
      caught: false, guard: false, ent: null, queue: [], last: IDLE_INPUT, ack: 0, primed: false, mission: -1, missionAt: 0, chase: null, react: 0 };
    this.players.push(p);
    return p;
  }
  leave(pid: number) {
    const p = this.players.find((q) => q.pid === pid);
    if (!p) return;
    p.online = false; p.queue = []; p.last = IDLE_INPUT;
    // Mid-game a bot drives the character until they come back.
    if (this.phase === PHASE.LOBBY || this.phase === PHASE.FINAL) this.drop(p);
    this.sendEnts(); this.sendState();
  }
  private drop(p: Player) {
    this.players = this.players.filter((q) => q !== p);
    if (p.ent) this.ents = this.ents.filter((e) => e !== p.ent);
  }
  get empty() { return !this.players.some((p) => p.online); }
  get host() { return this.players.find((p) => p.online && !p.bot); }

  message(pid: number, m: ClientMsg) {
    if (!m || typeof m !== 'object' || this.host?.pid !== pid) return;
    if (m.t === 'bot' && this.phase === PHASE.LOBBY && this.players.length < RULES.maxPlayers) {
      const name = BOT_NAMES.find((n) => !this.players.some((p) => p.name === n))!;
      this.spawnLobby(this.addPlayer(name, true)); this.sendEnts(); this.sendState();
    } else if (m.t === 'nobot' && this.phase === PHASE.LOBBY) {
      const b = this.players.filter((p) => p.bot).at(-1);
      if (b) { this.drop(b); this.sendEnts(); this.sendState(); }
    } else if (m.t === 'start' && this.phase === PHASE.LOBBY) {
      if (this.players.length < 2) this.out.json(pid, { t: 'error', text: 'Cần ít nhất 2 người. Bạn có thể thêm máy.' });
      else this.startGame();
    } else if (m.t === 'lobby' && this.phase === PHASE.FINAL) this.toLobby();
  }
  binary(pid: number, buf: ArrayBuffer) {
    const p = this.players.find((q) => q.pid === pid), d = decodeInputs(buf);
    if (!p || !d) return;
    d.inputs.forEach((inp, i) => {
      const seq = d.firstSeq + i;
      if (seq > p.ack && seq > (p.queue.at(-1)?.seq ?? 0)) p.queue.push({ seq, inp });
    });
    if (p.queue.length > 60) p.queue.splice(0, p.queue.length - 60);
  }

  // ---- rounds ----
  private newLook(): Look {
    const r = this.rng, n = (k: number) => Math.floor(r() * k);
    return { skin: n(5), shirt: n(10), pants: n(5), hair: n(6), hairColor: n(5), extra: n(4) };
  }
  private spawn(at: { x: number; z: number; yaw: number }, look: Look, guard = false, pid = 0): Ent {
    const e: Ent = { id: this.nextId++, x: at.x, z: at.z, yaw: at.yaw, vx: 0, vz: 0, mode: 0, modeT: 0, look, guard, pid, sx: 0, sz: 0, tx: 0, tz: 0, brain: new Brain(Math.floor(this.rng() * 150)) };
    this.ents.push(e);
    return e;
  }
  private spawnLobby(p: Player) {
    if (p.ent) this.ents = this.ents.filter((e) => e !== p.ent);
    p.ent = this.spawn({ x: 5 + this.rng() * 6, z: 7 + this.rng() * 2.5, yaw: Math.PI }, { ...this.newLook(), shirt: (p.pid * 3) % 10 }, false, p.pid);
    p.caught = false; p.guard = false;
  }
  private toLobby() {
    this.phase = PHASE.LOBBY; this.ents = []; this.nextId = 1; this.done = 0; this.taken.clear(); this.pending = null;
    this.players = this.players.filter((p) => p.bot || p.online);
    for (const p of this.players) { p.score = 0; p.ent = null; this.spawnLobby(p); }
    this.sendEnts(); this.sendState();
  }
  private startGame() {
    this.order = this.players.map((p) => p.pid);
    for (let i = this.order.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [this.order[i], this.order[j]] = [this.order[j], this.order[i]]; }
    if (this.firstGuard) this.order.sort((a, b) => +(b === this.firstGuard) - +(a === this.firstGuard));
    this.round = 0;
    for (const p of this.players) p.score = 0;
    this.startRound();
  }
  startRound() {
    const guardPid = this.order[this.round];
    this.round++;
    this.ents = []; this.taken.clear(); this.pending = null; this.done = 0; this.calm = 5; this.work.fill(0);
    const actors = this.players.filter((p) => p.pid !== guardPid);
    this.quota = RULES.quota(actors.length); this.whistles = RULES.whistles(actors.length);
    // A dozen outfits shared by everyone, so a shirt never identifies anybody.
    const looks = Array.from({ length: 12 }, () => this.newLook());
    const total = RULES.crowd + this.players.length;
    const ids = Array.from({ length: total }, (_, i) => i + 1).sort(() => this.rng() - 0.5);
    const spots = SPOTS.map((_, i) => i).sort(() => this.rng() - 0.5);
    const place = () => { const s = SPOTS[spots.pop()!]; return { x: s.x + (this.rng() - 0.5) * 0.4, z: s.z, yaw: s.yaw + (this.rng() - 0.5) * 0.5 }; };
    let k = 0;
    const add = (pid: number, guard: boolean) => { this.nextId = ids.pop()!; return this.spawn(guard ? GUARD_SPAWN : place(), looks[k++ % looks.length], guard, pid); };
    for (const p of this.players) {
      p.guard = p.pid === guardPid; p.caught = false; p.queue = []; p.primed = false; p.chase = null; p.mission = -1;
      p.missionAt = this.tickNo + 30 * (12 + this.rng() * 15);
      p.ent = add(p.pid, p.guard);
    }
    for (let i = 0; i < RULES.crowd; i++) add(0, false);
    this.phase = PHASE.PREP; this.time = RULES.prep;
    this.sendEnts(); this.sendState();
  }
  private endRound(winner: 'actors' | 'guard', reason: string) {
    if (this.phase !== PHASE.PLAY) return;
    for (const p of this.players) {
      if (winner === 'guard' && p.guard) p.score += 2;
      if (winner === 'actors' && !p.guard && !p.caught) p.score += 2;
      if (p.ent && !p.caught && p.guard === (winner === 'guard')) setMode(p.ent, MODE.DANCE);
    }
    this.phase = PHASE.REVEAL; this.time = RULES.reveal; this.pending = null;
    this.sendState();
    this.all({ t: 'result', winner, reason });
  }

  // ---- one step of the world ----
  tick() {
    this.tickNo++;
    if (this.phase !== PHASE.LOBBY && this.phase !== PHASE.FINAL) {
      this.time -= DT;
      if (this.phase === PHASE.PLAY) this.calm = Math.max(0, this.calm - DT);
      if (this.time <= 0) {
        if (this.phase === PHASE.PREP) { this.phase = PHASE.PLAY; this.time = RULES.play; this.sendEnts(); this.sendState(); this.all({ t: 'fx', kind: 'bell', x: 0, z: 0 }); }
        else if (this.phase === PHASE.PLAY) this.endRound('guard', 'Hết giờ mà phe Diễn chưa phá đủ');
        else if (this.phase === PHASE.REVEAL) {
          while (this.round < this.order.length && !this.players.some((p) => p.pid === this.order[this.round])) this.round++;
          if (this.round < this.order.length) this.startRound(); else { this.phase = PHASE.FINAL; this.sendState(); }
        }
      }
    }
    for (const e of [...this.ents]) {
      const p = e.pid ? this.players.find((q) => q.pid === e.pid) : undefined;
      let n = 1;
      if (p?.online) {
        if (!p.primed && p.queue.length >= PRIME) p.primed = true;
        if (p.queue.length > MAX_QUEUE) n = 2; // catch up gently after a network hiccup
      }
      for (; n > 0; n--) this.stepEnt(e, this.nextInput(e, p), p);
    }
    this.separate();
    if (this.pending && --this.pending.t <= 0) this.resolveWhistle();
    if (this.tickNo % 2 === 0) for (const p of this.players) if (p.online) this.out.bin(p.pid, this.snapshot(p));
  }
  private nextInput(e: Ent, p?: Player): Input {
    if (this.phase === PHASE.REVEAL && (!p || p.caught)) return IDLE_INPUT;
    if (!p) return shopper(e.brain, e, this.taken, this.rng);
    if (!p.online) return this.bot(p, e);
    if (!p.primed) return IDLE_INPUT;
    const q = p.queue.shift();
    if (q) { p.ack = q.seq; p.last = q.inp; } else return { ...p.last, act: 0 }; // starved: keep going the same way
    return this.phase === PHASE.PREP && p.guard ? IDLE_INPUT : q.inp;
  }
  private stepEnt(e: Ent, inp: Input, p?: Player) {
    const before = e.mode;
    stepBody(e, inp, e.guard);
    if (e.mode === MODE.PUSH && e.modeT === 19) this.push(e); // the shove lands after a short wind-up
    if (e.mode === MODE.WHISTLE && before !== MODE.WHISTLE) this.whistle(e);
    if (!p || p.guard || this.phase !== PHASE.PLAY) return;
    const s = (inp.btn & BTN_WORK) && !isFrozen(e.mode) && Math.hypot(e.vx, e.vz) < 0.3 && this.calm <= 0 ? this.stationNear(e) : -1;
    if (s >= 0) {
      e.mode = MODE.WORK;
      this.work[s] += DT / RULES.workSeconds;
      if (this.work[s] >= 1) {
        this.done |= 1 << s; p.score++; e.mode = MODE.FREE; this.calm = RULES.calm;
        this.all({ t: 'fx', kind: 'done', x: STATIONS[s].x, z: STATIONS[s].z, text: String(s) });
        this.sendState();
        if (this.doneCount >= this.quota) this.endRound('actors', 'Phe Diễn đã phá đủ chỉ tiêu');
      }
    } else if (e.mode === MODE.WORK) e.mode = MODE.FREE;
  }
  get doneCount() { let n = 0; for (let i = 0; i < STATIONS.length; i++) n += (this.done >> i) & 1; return n; }
  private stationNear(e: Body) {
    return STATIONS.findIndex((s, i) => !((this.done >> i) & 1) && Math.hypot(s.x - e.x, s.z - e.z) < STATION_RANGE);
  }
  private inFront(e: Ent, range: number, ok: (o: Ent) => boolean): Ent | null {
    let best: Ent | null = null, bs = 1e9;
    for (const o of this.ents) {
      if (o === e || !ok(o)) continue;
      const dx = o.x - e.x, dz = o.z - e.z, d = Math.hypot(dx, dz);
      if (d > range) continue;
      const off = Math.abs(wrap(Math.atan2(dx, dz) - e.yaw));
      if (off > (d < 0.9 ? 1.4 : 0.8)) continue;
      const score = d + off * 1.5;
      if (score < bs && lineClear(e.x, e.z, o.x, o.z, 0.02)) { bs = score; best = o; }
    }
    return best;
  }
  private push(e: Ent) {
    this.all({ t: 'fx', kind: 'push', x: e.x, z: e.z });
    const o = this.inFront(e, RULES.pushRange, (o) => !o.guard && o.mode !== MODE.FALL && o.mode !== MODE.CAUGHT);
    if (!o) return;
    const a = Math.atan2(o.x - e.x, o.z - e.z);
    setMode(o, MODE.FALL);
    o.vx = Math.sin(a) * 4.6; o.vz = Math.cos(a) * 4.6; o.yaw = a; // falls flat on the face, away from the pusher
  }
  private suspect(g: Ent) { return this.inFront(g, RULES.whistleRange, (o) => o.mode !== MODE.CAUGHT); }
  private whistle(g: Ent) {
    this.all({ t: 'fx', kind: 'whistle', x: g.x, z: g.z });
    if (this.phase !== PHASE.PLAY || this.pending || this.whistles <= 0) return;
    const o = this.suspect(g);
    if (!o) return; // blowing at thin air costs nothing
    this.whistles--;
    setMode(o, MODE.CAUGHT);
    this.pending = { target: o, t: 26 };
  }
  private resolveWhistle() {
    const { target: o } = this.pending!;
    this.pending = null;
    const gp = this.players.find((p) => p.guard), p = this.players.find((q) => q.pid === o.pid && o.pid > 0);
    if (p && !p.guard) {
      p.caught = true; p.ent = null; if (gp) gp.score += 2;
      o.pid = 0;
      this.ents = this.ents.filter((e) => e !== o);
      this.all({ t: 'fx', kind: 'caught', x: o.x, z: o.z, text: p.name });
      this.sendEnts(); this.sendState();
      if (this.players.every((q) => q.guard || q.caught)) return this.endRound('guard', 'Cả phe Diễn đã bị tóm');
    } else {
      setMode(o, MODE.ANGRY); o.brain.path = []; o.brain.wait = 100;
      if (gp?.ent) {
        setMode(gp.ent, MODE.SCOLDED);
        o.yaw = Math.atan2(gp.ent.x - o.x, gp.ent.z - o.z);
      }
      this.all({ t: 'fx', kind: 'scold', x: o.x, z: o.z });
    }
    if (this.whistles <= 0) this.endRound('actors', 'Bảo vệ hết còi, bị đuổi việc');
  }
  /** People squeeze past each other: a gentle sideways push that fades in and out. */
  private separate() {
    const E = this.ents, min = RADIUS * 1.75;
    for (const e of E) { e.tx = 0; e.tz = 0; }
    for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
      const a = E[i], b = E[j], dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
      if (d2 >= min * min || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), k = ((min - d) / d) * 3.2;
      a.tx -= dx * k; a.tz -= dz * k; b.tx += dx * k; b.tz += dz * k;
    }
    for (const e of E) {
      e.sx += (e.tx - e.sx) * 0.22; e.sz += (e.tz - e.sz) * 0.22;
      if (Math.abs(e.sx) + Math.abs(e.sz) < 0.002) continue;
      e.x += e.sx * DT; e.z += e.sz * DT; collide(e);
    }
  }

  // ---- bots: practice partners and stand-ins for people who dropped out ----
  private bot(p: Player, e: Ent): Input {
    const r = this.rng;
    if (this.phase === PHASE.PREP && p.guard) return IDLE_INPUT;
    if (this.phase !== PHASE.PLAY) return this.phase === PHASE.REVEAL ? IDLE_INPUT : shopper(e.brain, e, this.taken, r);
    if (p.guard) return this.botGuard(p, e);
    const g = this.players.find((q) => q.guard)?.ent, gd = g ? Math.hypot(g.x - e.x, g.z - e.z) : 99;
    if (p.mission >= 0) {
      const undone = !((this.done >> p.mission) & 1);
      if (undone && !e.brain.arrived) { const i = e.brain.follow(e); if (!e.brain.arrived) return i; }
      if (undone && gd > 4.5 && this.calm < 6 && this.stationNear(e) === p.mission) return aim(0, 0, BTN_WORK);
      p.mission = -1; p.missionAt = this.tickNo + 30 * (12 + r() * 25);
      e.brain.goal = null; e.brain.path = []; e.brain.wait = 30 + Math.floor(r() * 60);
      return aim(0, 0, 0, 1 + Math.floor(r() * 4));
    }
    if (this.tickNo > p.missionAt) {
      const left = STATIONS.map((_, i) => i).filter((i) => !((this.done >> i) & 1));
      if (left.length) { p.mission = pick(left, r); e.brain.go(e, STATIONS[p.mission]); }
    }
    return shopper(e.brain, e, this.taken, r);
  }
  private botGuard(p: Player, e: Ent): Input {
    const r = this.rng;
    if (isFrozen(e.mode)) return IDLE_INPUT;
    const sees = (o: Ent, d: number) => Math.hypot(o.x - e.x, o.z - e.z) < d && Math.abs(wrap(Math.atan2(o.x - e.x, o.z - e.z) - e.yaw)) < 1.1 && lineClear(e.x, e.z, o.x, o.z, 0.02);
    if (!p.chase) {
      for (const o of this.ents) {
        if (o.guard) continue;
        const odd = o.mode === MODE.WORK ? 0.05 : o.mode === MODE.PUSH ? 0.03 : Math.hypot(o.vx, o.vz) > (RUN + 2) / 2 ? 0.004 : 0.00004;
        if (r() < odd && sees(o, 7.5)) { p.chase = o; p.react = 15; e.brain.path = []; break; }
      }
    }
    if (p.chase) {
      const o = p.chase, dx = o.x - e.x, dz = o.z - e.z, d = Math.hypot(dx, dz);
      if (p.react-- > 0) return IDLE_INPUT;
      if (!this.ents.includes(o) || p.react < -240) { p.chase = null; return IDLE_INPUT; }
      if (this.suspect(e) === o && d < 1.9) { p.chase = null; return aim(0, 0, 0, ACT.WHISTLE); }
      if (d < 2.2 && lineClear(e.x, e.z, o.x, o.z)) return aim(dx / d, dz / d, 0);
      if (this.tickNo % 12 === 0 || !e.brain.path.length) e.brain.go(e, { x: o.x, z: o.z, yaw: Math.atan2(dx, dz) }, d > 3.5);
      return e.brain.follow(e);
    }
    if (e.brain.wait > 0) { e.brain.wait--; return IDLE_INPUT; }
    if (!e.brain.goal || e.brain.arrived) {
      if (e.brain.arrived) { e.brain.arrived = false; e.brain.goal = null; e.brain.wait = 20 + Math.floor(r() * 50); return IDLE_INPUT; }
      e.brain.go(e, pick(SPOTS, r));
    }
    return e.brain.follow(e);
  }

  // ---- talking to clients ----
  private all(m: ServerMsg) { for (const p of this.players) if (p.online) this.out.json(p.pid, m); }
  private sendEnts(only?: Player) {
    for (const p of only ? [only] : this.players) {
      if (!p.online) continue;
      const blind = p.guard && this.phase === PHASE.PREP;
      const ents: EntInfo[] = this.ents.filter((e) => !blind || e === p.ent).map((e) => ({ id: e.id, look: e.look, guard: e.guard }));
      this.out.json(p.pid, { t: 'ents', ents, self: p.ent?.id ?? 0 });
    }
  }
  sendState() {
    const host = this.host;
    const secret = this.phase === PHASE.PREP || this.phase === PHASE.PLAY;
    for (const to of this.players) {
      if (!to.online) continue;
      this.out.json(to.pid, { t: 'state', phase: this.phase, round: this.round, rounds: this.order.length, quota: this.quota,
        players: this.players.map((p) => ({ pid: p.pid, name: p.name, score: p.score, guard: p.guard, caught: p.caught, bot: p.bot, online: p.online || p.bot, host: p === host,
          // never tell the guard which character belongs to whom
          ent: secret && to.guard && p !== to && !p.guard ? 0 : p.ent?.id ?? 0 })) });
    }
  }
  snapshot(p: Player): ArrayBuffer {
    const blind = p.guard && this.phase === PHASE.PREP, e = p.ent;
    const s = e && !p.guard && this.phase === PHASE.PLAY ? this.stationNear(e) : -1;
    const sus = e && p.guard && this.phase === PHASE.PLAY && !isFrozen(e.mode) ? this.suspect(e) : null;
    return encodeSnap({ tick: this.tickNo, phase: this.phase, time: this.time, done: this.done, whistles: this.whistles, calm: this.calm,
      progress: s >= 0 ? Math.min(1, this.work[s]) : 0, target: sus ? sus.id : s >= 0 ? 200 + s : 0, ack: p.ack,
      self: e ? { x: e.x, z: e.z, vx: e.vx, vz: e.vz, yaw: e.yaw, mode: e.mode, modeT: e.modeT } : null,
      ents: this.ents.filter((o) => !blind || o === e).map((o) => ({ id: o.id, x: o.x, z: o.z, yaw: o.yaw, mode: o.mode, vx: o.vx + o.sx, vz: o.vz + o.sz })) });
  }
}
export const cleanName = (s: unknown) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
export { BTN_RUN };
