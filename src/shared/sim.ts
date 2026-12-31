// The whole game rule set. Runs inside the Cloudflare room, and also inside the
// browser for practice mode. No timers and no I/O in here: call tick() at 30 Hz.
import { CHICKEN_DROP, collide, DESK, DOORS, EXIT, FITTING, free, GUARD_SPAWN, inPit, inWet, lineClear, DROPS, MANNEQUIN_HOME, QUEUE, RADIUS, SALES, SPOTS, ST, STATIONS, STATION_RANGE, tally, type Spot } from './map.ts';
import { ACT, BTN_RUN, BTN_WORK, DT, forGuard, IDLE_INPUT, isFast, isAsk, isFrozen, isWork, ITEM, MODE, RUN, setMode, stepBody, WALK, wrap, ZIP, type Body, type Input } from './motion.ts';
import { CAST_IDS, CLASH } from './cast.ts';
import { aim, Brain, pick, pose, shopper, type Rng } from './brain.ts';
import { ASKS, decodeInputs, encodeSnap, EV, EV_WARN, EVENTS, isLive, PHASE, PROMPT, type Award, type ClientMsg, type EntInfo, type Look, type MannequinState, type ServerMsg, type Thing } from './protocol.ts';

export const RULES = {
  crowd: 46, maxPlayers: 7, twoGuards: 7, dollPoints: 3, holdSeat: 20 * 30, prep: 11, play: 270, escape: 45, reveal: 16, calm: 18, alarmDelay: 4,
  quota: (actors: number) => [0, 3, 4, 5, 6][Math.min(4, actors)],
  whistles: (actors: number) => actors + 2,
  whistleRange: 2.4, pushRange: 1.35, askRange: 2.6, passRange: 1.7, askCool: 15, askTime: 3.6, poseTime: 1.7, npcFlub: 0.12, doorCool: 20, itemCool: 30,
  firstEvent: 30, eventGap: 38,
  pickRange: 1.15, lampRange: 7, lamp: 240, ink: 450, peelLife: 45 * 30, peels: 8,
};
/** What lies about in the shop: how many at once, and seconds until a taken one is replaced. */
const STOCK: { k: number; n: number; again: number; first: number }[] = [
  { k: ITEM.BANANA, n: 2, again: 35, first: 0 }, { k: ITEM.BOX, n: 1, again: 40, first: 0 }, { k: ITEM.SODA, n: 1, again: 40, first: 0 }, { k: ITEM.COFFEE, n: 1, again: 60, first: 20 }, { k: ITEM.LAMP, n: 1, again: 90, first: 45 },
];
/** Which animation goes with which piece of mischief. */
const WORK_MODE = [MODE.GRAB, MODE.CRABS, MODE.TAGS, MODE.EAT, MODE.LIFT, MODE.DIAL, MODE.PULL, MODE.STICK];

interface Prompt { /** the one key wanted now */ key: number; /** an ASKS entry and how far into its keys */ ask: number; step: number; t: number; len: number; kind: 'ask' | 'dance' | 'star'; reply: number }
interface Ent extends Body {
  id: number; look: Look; guard: boolean; pid: number; brain: Brain; sx: number; sz: number; tx: number; tz: number;
  chicken: boolean; cheeks: number; prompt: Prompt | null; sticker: boolean; star: boolean; goneT: number; dress: boolean;
  /** One change of clothes a round, for shoppers too, so changing twice gives nobody away. */ dressed: boolean; /** No new thing in the pocket before this tick. */ pocket: number;
  /** Not knocked over again before this tick. */ steady: number;
  /** ticks of stain left on the hands, ticks of lamp left, and whether a lamp shows the stain right now */ ink: number; lamp: number; lit: boolean;
}
interface Player {
  pid: number; token: string; goneAt: number; name: string; score: number; bot: boolean; online: boolean; caught: boolean; escaped: boolean; late: boolean; guard: boolean;
  ent: Ent | null; queue: { seq: number; inp: Input }[]; last: Input; ack: number; primed: boolean; working: boolean; hands: boolean; askCool: number; doorAt: number;
  mission: number; missionAt: number; chase: Ent | null; react: number; helps: boolean;
  secret: Secret | null; stats: Stats; heat: number;
}
interface Secret { kind: number; text: string; other: number; n: number; done: boolean }
interface Stats { tasks: number; pushes: number; flubs: number; near: number; wrong: number; asked: number; ran: number; slips: number }
export interface Out { json(pid: number, m: ServerMsg): void; bin(pid: number, b: ArrayBuffer): void }

const BOT_NAMES = ['Máy Tèo', 'Máy Tí', 'Máy Sửu', 'Máy Dần', 'Máy Mão', 'Máy Thìn', 'Máy Tỵ'];
const PRIME = 4, MAX_QUEUE = 14;
const newStats = (): Stats => ({ tasks: 0, pushes: 0, flubs: 0, near: 0, wrong: 0, asked: 0, ran: 0, slips: 0 });
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export class Sim {
  players: Player[] = [];
  ents: Ent[] = [];
  phase: number = PHASE.LOBBY;
  tickNo = 0;
  time = 0;
  round = 0;
  order: number[] = [];
  pub = false; // listed for strangers to join?
  firstGuard = 0; // practice mode lets you choose your role
  done = 0;
  quota = 0;
  whistles = 0;
  calm = 0; // seconds until the next piece of mischief can start
  work = new Array(STATIONS.length).fill(0);
  chicken = 0; // 0 on the counter, 1 up somebody's shirt, 2 delivered
  mannequin: MannequinState = { to: 0, s: 'home', a: 0, b: 0, ...MANNEQUIN_HOME };
  pending: { target: Ent; by: Ent; t: number }[] = [];
  turn = 0; // how far down the order guard duty has got
  alarms: { station: number; at: number; x: number; z: number }[] = [];
  things: Thing[] = []; peels: (Thing & { by: number; until: number })[] = []; restock: number[] = []; nextThing = 1; errand = 0;
  event = { id: 0, warn: false, t: 0, x: 0, z: 0, step: -1, sale: 0, star: null as Ent | null, serial: 0, key: 0, told: new Set<number>() };
  nextEvent = 0;
  bag: number[] = [];
  options: number[] = [];
  chosen = -1;
  taken = new Set<number>();
  nextPid = 1;
  nextId = 1;
  out: Out; rng: Rng;
  constructor(out: Out, rng: Rng = Math.random) { this.out = out; this.rng = rng; }

  // ---- people coming and going ----
  /** The seat this person walks back into, if any. `kept`: the token was remembered by the browser, not by this very tab. */
  seatFor(name: string, token?: string, kept = false): Player | undefined {
    const mine = token ? this.players.find((p) => p.token === token && !p.bot && !(kept && p.online)) : undefined;
    if (mine) return mine;
    // Closed the tab, or came back on another device: known by name. A full house also gives away seats left empty for a while.
    const left = this.players.filter((p) => !p.online && !p.bot).sort((a, b) => a.goneAt - b.goneAt), full = this.players.length >= RULES.maxPlayers;
    return left.find((p) => p.name === name && (full || !name.startsWith('Khách'))) ?? (full ? left.find((p) => this.tickNo - p.goneAt > RULES.holdSeat) : undefined);
  }
  join(name: string, token?: string, kept = false): number {
    name = cleanName(name);
    const old = this.seatFor(name, token, kept);
    if (old) {
      if (old.token !== token) { // the seat changes hands: the old key no longer fits
        old.token = this.newToken();
        if (name && old.name !== name) { old.name = name; old.score = 0; old.stats = newStats(); }
      }
      old.online = true; old.queue = []; old.primed = false; old.ack = 0; old.last = IDLE_INPUT; old.mission = -1; old.helps = false;
      this.out.json(old.pid, { t: 'you', pid: old.pid, token: old.token });
      this.sendEnts(old); this.sendState(); this.sendWorld(old); this.sendSecret(old); this.sendPick(old);
      return old.pid;
    }
    if (this.players.length >= RULES.maxPlayers) {
      const bot = this.players.findIndex((p) => p.bot);
      if (bot < 0 || this.phase !== PHASE.LOBBY) return -1;
      this.drop(this.players[bot]);
    }
    const p = this.addPlayer(name || `Khách ${this.nextPid}`, false);
    this.out.json(p.pid, { t: 'you', pid: p.pid, token: p.token });
    // The waiting room is only a screen: nobody has a character until the round starts.
    if (this.phase !== PHASE.LOBBY) { p.late = p.caught = true; if (this.phase !== PHASE.FINAL) this.order.push(p.pid); } // watches this round, plays from the next one and gets a turn as the guard
    this.sendEnts(); this.sendState(); this.sendWorld(p);
    return p.pid;
  }
  private newToken() { return Array.from({ length: 4 }, () => Math.floor(this.rng() * 1e9).toString(36)).join(''); }
  private addPlayer(name: string, bot: boolean): Player {
    const p: Player = { pid: this.nextPid++, token: this.newToken(), goneAt: 0, name, score: 0, bot, online: !bot,
      caught: false, escaped: false, late: false, guard: false, ent: null, queue: [], last: IDLE_INPUT, ack: 0, primed: false, working: false, hands: false, askCool: 0, doorAt: 0,
      mission: -1, missionAt: 0, chase: null, react: 0, helps: false, secret: null, stats: newStats(), heat: 0 };
    this.players.push(p);
    return p;
  }
  leave(pid: number) {
    const p = this.players.find((q) => q.pid === pid);
    if (!p) return;
    p.online = false; p.goneAt = this.tickNo; p.queue = []; p.last = IDLE_INPUT;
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
  get guard() { return this.players.find((p) => p.guard); }
  get guards() { return this.players.filter((p) => p.guard); }
  /** The guard nearest to this spot: with seven people there are two of them. */
  private guardBy(at: { x: number; z: number }): Player | undefined {
    let best: Player | undefined, bd = 1e9;
    for (const p of this.players) if (p.guard && p.ent) { const d = dist(p.ent, at); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  get live() { return isLive(this.phase); }
  owner(e: Ent | null | undefined) { return e?.pid ? this.players.find((p) => p.pid === e.pid) : undefined; }

  message(pid: number, m: ClientMsg) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'pick') {
      const p = this.players.find((q) => q.pid === pid);
      if (p?.caught && !p.late && this.phase === PHASE.PLAY && this.chosen < 0 && (m.n === 0 || m.n === 1) && this.options.length === 2) { this.chosen = m.n; this.sendPick(); }
      return;
    }
    if (m.t === 'name') { // your own name, and only in the waiting room
      const p = this.players.find((q) => q.pid === pid), name = cleanName(m.name);
      if (p && name && name !== p.name && this.phase === PHASE.LOBBY) { p.name = name; this.sendState(); }
      return;
    }
    if (this.host?.pid !== pid) return;
    if (m.t === 'pub') { if (this.pub !== (m.on === true)) { this.pub = m.on === true; this.sendState(); } }
    else if (m.t === 'bot' && this.phase === PHASE.LOBBY && this.players.length < RULES.maxPlayers) {
      const name = BOT_NAMES.find((n) => !this.players.some((p) => p.name === n))!;
      this.addPlayer(name, true); this.sendEnts(); this.sendState();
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
  /** One colour from collar to ankle, five colours in the whole shop, so "the frog in red" means something. */
  private newLook(i = Math.floor(this.rng() * 60)): Look {
    const r = this.rng, kind = i % CAST_IDS.length; let shirt = (i + Math.floor(i / CAST_IDS.length) * 2) % 5; if (CLASH[CAST_IDS[kind]] === shirt) shirt = (shirt + 1 + Math.floor(r() * 4)) % 5;
    return { kind, shirt, extra: Math.floor(r() * 5), pattern: 0, skirt: r() < 0.22, gait: Math.floor(r() * 5) };
  }
  private spawn(at: { x: number; z: number; yaw: number }, look: Look, guard = false, pid = 0): Ent {
    const e: Ent = { id: this.nextId++, x: at.x, z: at.z, yaw: at.yaw, vx: 0, vz: 0, mode: 0, modeT: 0, load: 0, item: 0, zip: 0, ink: 0, steady: 0, dressed: false, pocket: 0, lamp: 0, lit: false, look, guard, pid, sx: 0, sz: 0, tx: 0, tz: 0,
      chicken: false, cheeks: 0, prompt: null, sticker: false, star: false, goneT: 0, dress: false, brain: new Brain(Math.floor(this.rng() * 150)) };
    this.ents.push(e);
    return e;
  }
  private resetWorld() {
    this.ents = []; this.taken.clear(); this.pending = []; this.done = 0; this.work.fill(0); this.chicken = 0; this.alarms = [];
    this.mannequin = { to: Math.floor(this.rng() * DROPS.length), s: 'home', a: 0, b: 0, ...MANNEQUIN_HOME }; this.calm = 5;
    this.event = { id: 0, warn: false, t: 0, x: 0, z: 0, step: -1, sale: 0, star: null, serial: this.event.serial + 1, key: 0, told: new Set() };
    this.options = []; this.chosen = -1; this.nextEvent = RULES.firstEvent;
    this.things = []; this.peels = []; this.restock = STOCK.map((s) => this.tickNo + (RULES.prep + s.first) * 30); this.errand = this.tickNo + (RULES.prep + 6) * 30;
  }
  private toLobby() {
    this.phase = PHASE.LOBBY; this.nextId = 1; this.resetWorld();
    this.players = this.players.filter((p) => p.bot || p.online);
    for (const p of this.players) { p.score = 0; p.ent = null; p.queue = []; p.caught = p.escaped = p.late = p.guard = false; p.secret = null; }
    this.sendEnts(); this.sendState(); this.sendWorld();
  }
  private startGame() {
    this.order = this.players.map((p) => p.pid);
    for (let i = this.order.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [this.order[i], this.order[j]] = [this.order[j], this.order[i]]; }
    if (this.firstGuard) this.order.sort((a, b) => +(b === this.firstGuard) - +(a === this.firstGuard));
    this.round = this.turn = 0;
    for (const p of this.players) p.score = 0;
    this.startRound();
  }
  startRound() {
    const duty = [this.order[this.turn++]];
    if (this.players.length >= RULES.twoGuards) { // a pair: the next in line, or somebody drawn again if the line has run out
      this.skipGone();
      const next = this.order[this.turn++] ?? pick(this.players.filter((p) => p.pid !== duty[0]), this.rng).pid;
      duty.push(next);
    }
    this.round++;
    this.resetWorld();
    const actors = this.players.filter((p) => !duty.includes(p.pid));
    this.quota = RULES.quota(actors.length); this.whistles = RULES.whistles(actors.length);
    // A dozen or so outfits shared by everyone, so a shirt never identifies anybody.
    const from = Math.floor(this.rng() * 60), looks = Array.from({ length: 15 }, (_, i) => this.newLook(from + i));
    const total = RULES.crowd + this.players.length;
    const ids = Array.from({ length: total }, (_, i) => i + 1).sort(() => this.rng() - 0.5);
    const spots = SPOTS.map((_, i) => i).sort(() => this.rng() - 0.5);
    const place = () => { const s = SPOTS[spots.pop()!]; return { x: s.x + (this.rng() - 0.5) * 0.4, z: s.z, yaw: s.yaw + (this.rng() - 0.5) * 0.5 }; };
    let k = 0, posts = 0;
    const add = (pid: number, guard: boolean) => { this.nextId = ids.pop()!; return this.spawn(guard ? { ...GUARD_SPAWN, z: GUARD_SPAWN.z - 1.3 * posts++ } : place(), looks[k++ % looks.length], guard, pid); };
    for (const p of this.players) {
      p.guard = duty.includes(p.pid); p.askCool = 0; p.caught = p.escaped = p.late = false; p.queue = []; p.primed = false; p.chase = null; p.mission = -1; p.helps = false; p.working = false; p.doorAt = 0;
      p.missionAt = this.tickNo + 30 * (16 + this.rng() * 40); p.stats = newStats(); p.heat = 0;
      p.ent = add(p.pid, p.guard);
    }
    for (let i = 0; i < RULES.crowd; i++) add(0, false);
    for (const p of actors) p.secret = this.deal(p, actors);
    for (const p of this.players) if (p.guard) p.secret = null;
    this.phase = PHASE.PREP; this.time = RULES.prep;
    this.sendEnts(); this.sendState(); this.sendWorld();
    for (const p of actors) this.sendSecret(p);
  }
  private deal(p: Player, actors: Player[]): Secret {
    const others = actors.filter((q) => q !== p), other = others.length ? pick(others, this.rng) : null;
    const kinds = other ? [0, 1, 2, 3, 4] : [2, 4], kind = pick(kinds, this.rng);
    const text = [`Dụ bảo vệ hỏi thăm ${other?.name}`, `Xô ngã ${Math.min(2, others.length + 1)} lần người cùng phe`, 'Đứng sát bảo vệ đủ 10 giây', 'Nhét gà quay cho một vị khách không liên quan', 'Có mặt ngay cạnh lúc bảo vệ bắt nhầm'][kind];
    return { kind, text, other: other?.pid ?? 0, n: 0, done: false };
  }
  private advance(p: Player | undefined, kind: number, by: number, need: number) {
    const s = p?.secret;
    if (!p || !s || s.done || s.kind !== kind || !this.live) return;
    s.n += by;
    if (s.n >= need) { s.done = true; p.score += 2; this.sendSecret(p); this.sendState(); }
  }
  private endRound(winner: 'actors' | 'guard', reason: string) {
    if (!this.live) return;
    for (const p of this.players) {
      if (winner === 'guard' && p.guard) p.score += 2;
      // running the guard out of whistles counts as walking free
      if (winner === 'actors' && !p.guard && !p.caught && !p.escaped) p.score += 2;
      if (p.ent) { p.ent.prompt = null; if (p.guard === (winner === 'guard')) setMode(p.ent, MODE.DANCE); else if (p.guard) setMode(p.ent, MODE.SCOLDED); }
    }
    this.phase = PHASE.REVEAL; this.time = RULES.reveal; this.pending = []; this.event.id = 0; this.alarms = [];
    this.sendState(); this.sendWorld();
    this.all({ t: 'result', winner, reason, awards: this.awards() });
  }
  private awards(): Award[] {
    const out: Award[] = [], A = this.players.filter((p) => !p.guard), g = this.guards.sort((a, b) => b.stats.wrong - a.stats.wrong)[0];
    const best = (f: (s: Stats) => number, min: number, title: string, detail: (n: number) => string) => {
      const p = [...A].sort((a, b) => f(b.stats) - f(a.stats))[0];
      if (p && f(p.stats) >= min && !out.some((o) => o.name === p.name)) out.push({ name: p.name, title, detail: detail(f(p.stats)) });
    };
    if (g && g.stats.wrong) out.push({ name: g.name, title: 'Bắt oan nhiều nhất', detail: `${g.stats.wrong} vị khách vô tội` });
    best((s) => s.flubs, 1, 'Diễn viên gỗ', (n) => `diễn hỏng ${n} lần`);
    best((s) => s.near, 8, 'Mặt dày nhất', (n) => `${Math.round(n)} giây ngay sát bảo vệ`);
    best((s) => s.slips, 2, 'Nghiện vỏ chuối', (n) => `trượt ngã ${n} lần`);
    best((s) => s.pushes, 2, 'Đô vật siêu thị', (n) => `xô ngã ${n} người`);
    best((s) => s.tasks, 2, 'Trùm phá phách', (n) => `${n} việc xấu`);
    best((s) => s.ran, 12, 'Vội đi đâu thế', (n) => `chạy ${Math.round(n)} giây`);
    return out.slice(0, 3);
  }
  private startEscape() {
    this.phase = PHASE.ESCAPE; this.time = RULES.escape; this.event.id = 0; this.clearPrompts();
    // Plenty of ordinary shoppers head home at the same time.
    for (const e of this.ents) if (!e.pid && this.rng() < 0.62) { e.brain.leaving = true; e.brain.stop(Math.floor(this.rng() * 30 * 26)); }
    for (const p of this.players) p.mission = -1;
    this.sendState(); this.all({ t: 'fx', kind: 'open', x: EXIT.x, z: EXIT.z });
  }

  // ---- one step of the world ----
  tick() {
    this.tickNo++;
    if (this.phase !== PHASE.LOBBY && this.phase !== PHASE.FINAL) this.clock();
    for (const e of [...this.ents]) {
      if (e.goneT > 0) { if (--e.goneT === 0) this.leaveDoor(e); continue; }
      const p = this.owner(e);
      let n = 1;
      if (p?.online) {
        if (!p.primed && p.queue.length >= PRIME) p.primed = true;
        if (p.queue.length > MAX_QUEUE) n = 2; // catch up gently after a network hiccup
      }
      for (; n > 0; n--) this.stepEnt(e, this.nextInput(e, p), p);
    }
    if (this.phase !== PHASE.LOBBY) this.crashes();
    this.separate();
    if (this.live) { this.haul(); this.exits(); this.runThings(); }
    for (const w of [...this.pending]) if (--w.t <= 0 && this.pending.includes(w)) this.resolveWhistle(w);
    if (this.tickNo % 2 === 0) for (const p of this.players) if (p.online) this.out.bin(p.pid, this.snapshot(p));
  }
  private clock() {
    this.time -= DT;
    if (this.live) {
      this.calm = Math.max(0, this.calm - DT); for (const p of this.players) p.askCool = Math.max(0, p.askCool - DT);
      while (this.alarms.length && this.alarms[0].at <= this.tickNo) {
        const a = this.alarms.shift()!, g = this.guardBy(a);
        for (const q of this.guards) if (q.online) this.out.json(q.pid, { t: 'fx', kind: 'alarm', x: a.x, z: a.z, n: a.station });
        if (g) g.missionAt = a.station; // the nearest guard, if a bot, goes to look
        if (g?.ent && (g.bot || !g.online) && !g.chase) { const s = a.station === ST.CHICKEN ? STATIONS[0] : a; g.ent.brain.go(g.ent, { x: s.x + (this.rng() - 0.5) * 3, z: s.z + 1.2, yaw: this.rng() * 6 }, true); }
      }
      for (const p of this.players) if (p.ent && !p.guard) {
        const g = this.guardBy(p.ent)?.ent; if (!g) break;
        p.heat = Math.max(0, p.heat - DT / 28);
        if (dist(p.ent, g) < 2.2) { p.stats.near += DT; this.advance(p, 2, DT, 10); }
        if (Math.hypot(p.ent.vx, p.ent.vz) > 3.2) p.stats.ran += DT;
      }
    }
    if (this.phase === PHASE.PLAY) this.runEvents();
    if (this.time > 0) return;
    if (this.phase === PHASE.PREP) {
      this.phase = PHASE.PLAY; this.time = RULES.play; this.dealOptions();
      this.sendEnts(); this.sendState(); this.all({ t: 'fx', kind: 'bell', x: 0, z: 0 });
    } else if (this.phase === PHASE.PLAY) this.endRound('guard', 'Hết giờ mà phe Phá Hoại chưa phá đủ');
    else if (this.phase === PHASE.ESCAPE) this.finishEscape();
    else if (this.phase === PHASE.REVEAL) {
      this.skipGone();
      if (this.turn < this.order.length) this.startRound(); else { this.phase = PHASE.FINAL; this.sendState(); }
    }
  }
  private skipGone() { while (this.turn < this.order.length && !this.players.some((p) => p.pid === this.order[this.turn])) this.turn++; }
  private finishEscape() {
    const n = this.players.filter((p) => p.escaped).length;
    if (n) {
      for (const p of this.players) if (!p.guard && !p.escaped) p.caught = true; // locked in: no bonus
      this.endRound('actors', n === 1 ? '1 người đã lọt ra ngoài' : `${n} người đã lọt ra ngoài`);
    } else this.endRound('guard', 'Cửa đóng lại mà không ai kịp thoát');
  }
  private nextInput(e: Ent, p?: Player): Input {
    if (this.phase === PHASE.REVEAL && (!p || p.caught || e.guard)) return IDLE_INPUT;
    if (!p) { const i = this.fiddle(e) ?? this.npc(e); return this.dodge(e, { ...i, btn: i.btn & ~BTN_RUN }); } // ordinary shoppers never run: whoever does is a person
    if (!p.online) return this.dodge(e, this.hurry(e, (p.guard ? null : this.fiddle(e, p)) ?? this.bot(p, e)));
    if (!p.primed) return IDLE_INPUT;
    const q = p.queue.shift();
    if (q) { p.ack = q.seq; p.last = q.inp; } else return { ...p.last, act: 0 }; // starved: keep going the same way
    if (this.phase === PHASE.PREP && p.guard) return IDLE_INPUT;
    // dance-on-demand belongs to the lobby and the victory lap; asking has a cooldown
    if (q.inp.act === ACT.DANCE && this.live) return { ...q.inp, act: 0 };
    if (isAsk(q.inp.act) && ((p?.askCool ?? 0) > 0 || this.phase !== PHASE.PLAY && this.phase !== PHASE.ESCAPE)) return { ...q.inp, act: 0 };
    return q.inp;
  }
  private stepEnt(e: Ent, inp: Input, p?: Player) {
    const before = e.mode, had = e.item;
    const hit = stepBody(e, inp, e.guard);
    if (hit && this.tickNo >= e.steady) { // into the shelves: goods come down, and so does whoever ran, unless it is the guard
      e.steady = this.tickNo + (e.guard ? 24 : 90); if (e.mode === MODE.FALL) e.prompt = null;
      this.all({ t: 'fx', kind: 'crash', x: hit.x, z: hit.z, b: e.id, n: Math.hypot(e.vx, e.vz) > 5 ? 1 : 0.8 });
    }
    this.gadgets(e, inp, before, had);
    if (e.cheeks > 0) e.cheeks = Math.max(0, e.cheeks - DT / 9);
    if (e.mode === MODE.PUSH && e.modeT === 19) this.push(e, p); // the shove lands after a short wind-up
    if (e.mode === MODE.WHISTLE && before !== MODE.WHISTLE) this.whistle(e);
    if (e.mode === MODE.ASK && before !== MODE.ASK) this.ask(e, inp.act - ACT.ASK);
    if (e.mode === MODE.ASKED) { const g = this.guardBy(e)?.ent; if (g) e.yaw = wrap(e.yaw + wrap(Math.atan2(g.x - e.x, g.z - e.z) - e.yaw) * 0.2); }
    if (e.prompt) this.prompt(e, inp, p);
    if (e.guard && inp.act === ACT.WATCH && !isFrozen(e.mode) && dist(e, DESK) < 1.5) { setMode(e, MODE.WATCH); e.yaw = DESK.yaw; }
    // holding still during "freeze" is what everybody else does
    if (p && this.event.id === EV.FREEZE && !this.event.warn && e.mode === MODE.FREE && !inp.mx && !inp.mz && !e.guard) e.mode = MODE.STATUE;
    else if (e.mode === MODE.STATUE && (this.event.id !== EV.FREEZE || this.event.warn)) e.mode = MODE.FREE;
    if (p && !p.guard && this.live) this.mischief(p, e, inp);
  }

  // ---- mischief ----
  get doneCount() { return tally(this.done); }
  private isDone(i: number) { return ((this.done >> i) & 1) === 1; }
  /** What E does here and now: a station index, or one of the PROMPT codes. */
  private option(p: Player, e: Ent): number {
    if (e.load === 2) return -1;
    if (e.chicken) { if (dist(e, CHICKEN_DROP) < STATION_RANGE + 0.3) return PROMPT.DROP; }
    if (this.phase === PHASE.PLAY) {
      const g = this.guardBy(e)?.ent;
      if (g && !this.isDone(ST.STICKER) && dist(e, g) < 1.3 && Math.abs(wrap(Math.atan2(e.x - g.x, e.z - g.z) - g.yaw)) > 1.9) return ST.STICKER;
      const m = this.mannequin;
      if (!this.isDone(ST.MANNEQUIN) && m.s !== 'carry' && dist(e, m) < 1.5) return ST.MANNEQUIN;
      for (let i = 0; i < 7; i++) {
        if (i === ST.MANNEQUIN || this.isDone(i) || (i === ST.CHICKEN && this.chicken)) continue;
        if (dist(e, STATIONS[i]) < STATION_RANGE) return i;
      }
    }
    if (this.tickNo >= p.doorAt && !e.chicken && DOORS.some((d) => dist(e, d) < 1.0)) return PROMPT.DOOR;
    if (!e.dressed && dist(e, FITTING) < 1.0) return PROMPT.DRESS;
    return -1;
  }
  private mischief(p: Player, e: Ent, inp: Input) {
    if (e.mode === MODE.BOX) { p.working = true; return; }
    const press = (inp.btn & BTN_WORK) !== 0, edge = press && !p.working;
    p.working = press;
    if (!press) p.hands = false;
    if (e.load === 2 && edge && !isFrozen(e.mode)) { p.hands = true; return this.letGo(); } // set it down here; E does nothing more until released
    if (p.hands) return;
    if (inp.act === ACT.PASS && !isFrozen(e.mode)) this.pass(p, e);
    const still = !isFrozen(e.mode) && Math.hypot(e.vx, e.vz) < 0.35;
    const o = press && still ? this.option(p, e) : -1;
    if (o === PROMPT.DOOR) { if (edge) this.enterDoor(p, e); return; }
    if (o === PROMPT.DRESS) { if (edge) this.changeClothes(e); return; }
    if (o === PROMPT.DROP) {
      e.mode = MODE.STASH; this.work[0] += DT / 1.2;
      if (this.work[0] >= 1) { e.chicken = false; e.load = 0; this.chicken = 2; this.finish(ST.CHICKEN, p, e); this.sendWorld(); }
      return;
    }
    const need = o >= 0 && o < 8 ? o : -1;
    if (need < 0 || (this.calm > 0 && need !== ST.MANNEQUIN)) {
      if (isWork(e.mode)) e.mode = MODE.FREE;
      if (e.chicken || this.chicken === 0) { if (!this.someoneAt(ST.CHICKEN)) this.work[0] = 0; }
      return;
    }
    e.mode = WORK_MODE[need];
    if (need === ST.MANNEQUIN) { this.tryLift(); return; }
    this.work[need] += DT / STATIONS[need].seconds;
    if (need === ST.SAUSAGE) e.cheeks = Math.min(1, e.cheeks + DT / 2.6);
    if (this.work[need] < 1) return;
    e.mode = MODE.FREE;
    if (need === ST.CHICKEN) { this.work[0] = 0; this.chicken = 1; e.chicken = true; e.load = 1; e.ink = RULES.ink; this.sendWorld(); return; }
    if (need === ST.STICKER) { const g = this.guardBy(e)?.ent; if (g) g.sticker = true; }
    if (need === ST.CRABS) for (const n of this.ents) if (!n.pid && dist(n, STATIONS[1]) < 7) this.scare(n, STATIONS[1]);
    if (need === ST.CANS) for (const n of this.ents) if (!n.pid && dist(n, STATIONS[6]) < 5) this.scare(n, STATIONS[6]);
    this.finish(need, p, e);
  }
  private someoneAt(i: number) { return this.ents.some((n) => n.mode === WORK_MODE[i] || n.mode === MODE.STASH); }
  private scare(n: Ent, from: { x: number; z: number }) {
    const far = SPOTS.filter((s) => { const d = dist(s, from); return d > 7 && d < 16; });
    this.taken.delete(n.brain.spot); n.brain.go(n, pick(far, this.rng), true);
  }
  private finish(i: number, p: Player, e: Ent) {
    this.done |= 1 << i; p.score++; p.stats.tasks++; p.heat = 1; e.ink = RULES.ink; this.calm = RULES.calm;
    for (const q of this.players) if (q.online && !q.guard) this.out.json(q.pid, { t: 'fx', kind: 'done', x: e.x, z: e.z, n: i });
    if (i !== ST.STICKER) {
      // the noise carries straight away; the full report reaches the guard a little later
      for (const g of this.guards) if (g.online) this.out.json(g.pid, { t: 'fx', kind: 'noise', x: e.x, z: e.z, n: i });
      this.alarms.push({ station: i, at: this.tickNo + Math.round(RULES.alarmDelay * 30), x: i === ST.CHICKEN ? STATIONS[0].x : e.x, z: i === ST.CHICKEN ? STATIONS[0].z : e.z });
    }
    this.sendState();
    if (this.doneCount >= this.quota) this.startEscape();
  }
  private pass(p: Player, e: Ent) {
    if (e.load === 2) return;
    const o = this.inFront(e, RULES.passRange, (q) => !q.guard && !isFrozen(q.mode) && q.load !== 2 && (e.chicken ? !q.chicken : q.chicken));
    if (!o) return;
    const from = e.chicken ? e : o, to = e.chicken ? o : e;
    from.chicken = false; from.load = 0; to.chicken = true; to.load = 1; this.work[0] = 0;
    from.ink = to.ink = Math.max(from.ink, to.ink);
    setMode(from, MODE.GIVE); setMode(to, MODE.TAKE);
    from.yaw = Math.atan2(to.x - from.x, to.z - from.z); to.yaw = wrap(from.yaw + Math.PI);
    if (!to.pid) this.advance(p, 3, 1, 1);
    this.all({ t: 'fx', kind: 'pass', x: from.x, z: from.z, a: from.id, b: to.id });
  }
  private dropChicken(e: Ent) { if (e.chicken) { e.chicken = false; e.load = 0; this.chicken = 0; this.work[0] = 0; this.sendWorld(); } }
  private enterDoor(p: Player, e: Ent) {
    p.doorAt = this.tickNo + RULES.doorCool * 30;
    const d = DOORS.reduce((a, b) => (dist(b, e) < dist(a, e) ? b : a));
    e.yaw = d.yaw; e.vx = e.vz = 0; setMode(e, MODE.DOOR); e.goneT = 44;
    this.all({ t: 'fx', kind: 'door', x: d.x, z: d.z });
  }
  /** Fitting room: in with one outfit, out with another. Ordinary shoppers do it too. */
  private changeClothes(e: Ent) {
    e.yaw = FITTING.yaw; e.vx = e.vz = 0; setMode(e, MODE.DOOR); e.goneT = 44; e.dress = e.dressed = true;
    this.all({ t: 'fx', kind: 'dress', x: FITTING.x, z: FITTING.z });
  }
  private leaveDoor(e: Ent) {
    if (e.dress) {
      e.dress = false; e.yaw = wrap(FITTING.yaw + Math.PI); e.mode = MODE.FREE; e.modeT = 0;
      const looks = this.ents.filter((n) => n.look !== e.look), next = looks.length ? pick(looks, this.rng).look : e.look;
      e.look = { ...next }; const p = this.owner(e); if (p) p.heat = 0;
      this.sendEnts(); return;
    }
    const i = DOORS.reduce((a, d, k) => (dist(d, e) < dist(DOORS[a], e) ? k : a), 0), d = DOORS[(i + 1 + Math.floor(this.rng() * (DOORS.length - 1))) % DOORS.length];
    e.x = d.x - Math.sin(d.yaw) * 0.2; e.z = d.z; e.yaw = wrap(d.yaw + Math.PI); e.mode = MODE.FREE; e.modeT = 0; e.vx = e.vz = 0;
    this.all({ t: 'fx', kind: 'door', x: d.x, z: d.z });
  }

  // ---- things to pick up. Ordinary shoppers take and use them too, so a gadget in use proves nothing ----
  private gadgets(e: Ent, inp: Input, before: number, had: number) {
    const fx = (kind: 'sip' | 'hic' | 'box' | 'unbox' | 'lamp') => this.all({ t: 'fx', kind, x: e.x, z: e.z, b: e.id });
    if (e.ink > 0) e.ink--;
    if (e.lamp > 0) e.lamp--;
    if (had && !e.item) e.pocket = this.tickNo + RULES.itemCool * 30; // used it: a while before the next one
    if (had === ITEM.LAMP && !e.item) { e.lamp = RULES.lamp; fx('lamp'); }
    if (e.mode !== before) { if (e.mode === MODE.DRINK) fx('sip'); if (e.mode === MODE.BOX) fx('box'); if (before === MODE.BOX) fx('unbox'); }
    if (!e.guard && e.zip > 0 && e.zip <= ZIP.HIC && e.zip % 38 === 0 && !e.goneT) fx('hic');
    if (e.mode === MODE.LAY && e.modeT === 7) { // the peel lands just behind the heels
      const at = { x: e.x - Math.sin(e.yaw) * 0.5, z: e.z - Math.cos(e.yaw) * 0.5 }; collide(at, 0.2);
      this.peels.push({ id: this.nextThing++, k: ITEM.BANANA, ...at, by: e.id, until: this.tickNo + RULES.peelLife });
      if (this.peels.length > RULES.peels) this.peels.shift();
      this.sendWorld();
    }
    if (this.live && inp.act === ACT.USE && !had && before !== MODE.BOX && !isFrozen(before) && e.load !== 2) {
      const t = this.inReach(e);
      if (!t) return;
      this.things = this.things.filter((q) => q !== t); e.item = t.k; setMode(e, MODE.PICK);
      const i = STOCK.findIndex((s) => s.k === t.k); this.restock[i] = Math.max(this.restock[i], this.tickNo + STOCK[i].again * 30);
      this.all({ t: 'fx', kind: 'pick', x: t.x, z: t.z, b: e.id, n: t.k }); this.sendWorld();
    }
  }
  private inReach(e: Ent) {
    if (this.tickNo < e.pocket) return null;
    let best: Thing | null = null, bd = RULES.pickRange;
    for (const t of this.things) { const d = dist(t, e); if (d < bd && forGuard(t.k) === e.guard) { bd = d; best = t; } }
    return best;
  }
  private runThings() {
    let changed = false;
    STOCK.forEach((s, i) => {
      if (this.tickNo < this.restock[i] || this.things.filter((t) => t.k === s.k).length >= s.n) return;
      for (let n = 0; n < 40; n++) { // beside a shelf, clear of the wet floor, spread over the shop
        const q = pick(SPOTS, this.rng), side = this.rng() < 0.5 ? 1 : -1, x = q.x + Math.cos(q.yaw) * 0.85 * side, z = q.z - Math.sin(q.yaw) * 0.85 * side;
        if (!free(x, z, 0.3) || inWet({ x, z }) || inPit({ x, z }) || !lineClear(q.x, q.z, x, z) || this.things.some((t) => dist(t, { x, z }) < 5) || [...STATIONS, ...DOORS, DESK, EXIT].some((t) => dist(t, { x, z }) < 1.5)) continue;
        this.things.push({ id: this.nextThing++, k: s.k, x, z }); changed = true;
        if (this.things.filter((t) => t.k === s.k).length >= s.n) this.restock[i] = 0; break;
      }
    });
    const kept = this.peels.length;
    this.peels = this.peels.filter((q) => this.tickNo < q.until);
    if (this.peels.length !== kept) changed = true;
    for (const q of [...this.peels]) for (const e of this.ents) {
      const d = dist(q, e);
      if (q.by === e.id) { if (d > 0.9) q.by = 0; continue; } // you have to get clear of your own peel first
      const v = Math.hypot(e.vx, e.vz);
      if (d > 0.36 || v < 0.7 || e.goneT || e.mode === MODE.FALL || e.mode === MODE.CAUGHT) continue;
      e.prompt = null; setMode(e, MODE.FALL); e.yaw = Math.atan2(e.vx, e.vz); e.vx *= 3.6 / v; e.vz *= 3.6 / v;
      const p = this.owner(e); if (p) p.stats.slips++;
      this.peels = this.peels.filter((o) => o !== q); changed = true;
      this.all({ t: 'fx', kind: 'slip', x: q.x, z: q.z, b: e.id, n: q.id }); break;
    }
    const lamps = this.guards.flatMap((p) => (p.ent && p.ent.lamp > 0 ? [p.ent] : []));
    for (const e of this.ents) e.lit = e.ink > 0 && !e.guard && lamps.some((g) => dist(e, g) < RULES.lampRange && lineClear(e.x, e.z, g.x, g.z, 0.02));
    if (this.tickNo >= this.errand && !this.event.id && this.phase === PHASE.PLAY) { // now and then a shopper (or a bot) fancies something
      this.errand = this.tickNo + 30 * (7 + this.rng() * 7);
      const t = this.things.filter((q) => !forGuard(q.k));
      if (t.length) {
        const to = pick(t, this.rng), who = this.ents.filter((e) => { const p = this.owner(e); return !e.guard && !e.item && this.tickNo >= e.pocket && !e.goneT && !isFrozen(e.mode) && e.mode !== MODE.BOX && !e.load && dist(e, to) < 13 && (!p || (!p.online && p.mission < 0 && !p.helps)); });
        if (who.length) { const e = pick(who, this.rng); this.taken.delete(e.brain.spot); e.brain.spot = -1; e.brain.go(e, { x: to.x, z: to.z, yaw: e.yaw }); }
      }
    }
    if (changed) this.sendWorld();
  }
  /** What a computer-run shopper does with things. Null: nothing, carry on. */
  private fiddle(e: Ent, p?: Player): Input | null {
    if (!this.live || isFrozen(e.mode) || (this.event.id && !p)) return null; // when the loudspeaker calls, every shopper drops what they are doing
    const r = this.rng, g = this.guardBy(e), gd = g?.ent ? dist(g.ent, e) : 99;
    if (e.mode === MODE.BOX) return this.phase === PHASE.ESCAPE || r() < 1 / 420 ? pose(ACT.USE) : IDLE_INPUT;
    if (e.load === 2 || e.prompt || isWork(e.mode) || p?.helps) return null;
    const still = Math.hypot(e.vx, e.vz) < 0.4;
    if (!e.item) return (still || dist(e, e.brain.goal ?? e) < 0.7) && r() < 0.04 && this.inReach(e) ? pose(ACT.USE) : null;
    if (this.event.id) return null;
    if (p && e.item === ITEM.BANANA) return gd < 7 && r() < 0.03 ? pose(ACT.USE) : null;
    if (p && e.item === ITEM.SODA) return g?.chase === e && gd < 6 && r() < 0.1 ? pose(ACT.USE) : null;
    if (e.item === ITEM.BOX && (!still || (p && (p.mission >= 0 || e.chicken || gd > 9)))) return null;
    return r() < 1 / 260 ? pose(ACT.USE) : null;
  }
  /** Fizzy legs run, whoever they belong to. */
  private hurry(e: Ent, i: Input): Input { return isFast(e, e.guard) && (i.mx || i.mz) && !inWet(e) && !e.guard ? { ...i, btn: i.btn | BTN_RUN } : i; }

  // ---- the mannequin: two people, one stiff "customer" ----
  private tryLift() {
    const m = this.mannequin, hands = this.ents.filter((n) => n.mode === MODE.LIFT && n.pid && !n.chicken);
    if (hands.length < 2 || this.calm > 0) return;
    const [a, b] = hands;
    m.s = 'carry'; m.a = a.id; m.b = b.id;
    for (const h of [a, b]) { h.load = 2; h.mode = MODE.FREE; }
    this.sendWorld();
  }
  private letGo() {
    const m = this.mannequin;
    for (const n of this.ents) if (n.load === 2) n.load = 0;
    m.s = 'down'; m.a = m.b = 0; collide(m, 0.45); this.sendWorld();
    this.all({ t: 'fx', kind: 'drop', x: m.x, z: m.z });
  }
  private haul() {
    const m = this.mannequin;
    if (m.s !== 'carry') return;
    const a = this.ents.find((n) => n.id === m.a), b = this.ents.find((n) => n.id === m.b);
    const ok = (n?: Ent) => n && n.goneT === 0 && ![MODE.FALL, MODE.CAUGHT, MODE.ASKED, MODE.DOOR].includes(n.mode as never);
    if (!a || !b || !ok(a) || !ok(b) || dist(a, b) > 3.0) return this.letGo();
    m.x = (a.x + b.x) / 2; m.z = (a.z + b.z) / 2;
    // a stretchy grip keeps the pair together
    const d = dist(a, b), pull = d > 1.5 ? (d - 1.5) * 1.6 : d < 1.0 ? (d - 1.0) * 2 : 0;
    if (pull && d > 0.01) { const ux = (b.x - a.x) / d, uz = (b.z - a.z) / d; a.sx += ux * pull * 0.22; a.sz += uz * pull * 0.22; b.sx -= ux * pull * 0.22; b.sz -= uz * pull * 0.22; }
    const drop = DROPS[m.to];
    if (dist(m, drop) < drop.r) {
      const pa = this.owner(a), pb = this.owner(b);
      a.load = b.load = 0; m.s = 'done'; m.x = drop.x; m.z = drop.z; m.a = m.b = 0; this.sendWorld();
      b.ink = RULES.ink; if (pb) { pb.score += RULES.dollPoints; pb.stats.tasks++; }
      if (pa) pa.score += RULES.dollPoints - 1; // finish() adds the usual one
      if (pa) this.finish(ST.MANNEQUIN, pa, a);
    }
  }
  /** Shoppers and actors walking out while the doors are open. */
  private exits() {
    if (this.phase !== PHASE.ESCAPE) return;
    for (const e of [...this.ents]) {
      if (e.guard || e.z < EXIT.z || e.x < EXIT.x0 || e.x > EXIT.x1 || isFrozen(e.mode)) continue;
      const p = this.owner(e);
      if (!p && !e.brain.leaving) continue;
      this.ents = this.ents.filter((n) => n !== e);
      if (!p) continue;
      p.escaped = true; p.ent = null; p.score += 2; e.pid = 0;
      this.all({ t: 'fx', kind: 'escape', x: e.x, z: e.z, text: p.name }); this.sendEnts(); this.sendState();
      if (this.players.every((q) => q.guard || q.caught || q.escaped)) return this.finishEscape();
    }
  }

  // ---- people in each other's faces ----
  private inFront(e: Ent, range: number, ok: (o: Ent) => boolean): Ent | null {
    let best: Ent | null = null, bs = 1e9;
    for (const o of this.ents) {
      if (o === e || o.goneT > 0 || !ok(o)) continue;
      const dx = o.x - e.x, dz = o.z - e.z, d = Math.hypot(dx, dz);
      if (d > range) continue;
      const off = Math.abs(wrap(Math.atan2(dx, dz) - e.yaw));
      if (off > (d < 0.9 ? 1.4 : 0.8)) continue;
      const score = d + off * 1.5;
      if (score < bs && lineClear(e.x, e.z, o.x, o.z, 0.02)) { bs = score; best = o; }
    }
    return best;
  }
  private push(e: Ent, p?: Player) {
    const o = this.inFront(e, RULES.pushRange, (o) => (!o.guard || o.sticker) && o.mode !== MODE.FALL && o.mode !== MODE.CAUGHT);
    this.all({ t: 'fx', kind: 'push', x: e.x, z: e.z, n: o ? 1 : 0 });
    if (!o) return;
    const a = Math.atan2(o.x - e.x, o.z - e.z);
    o.prompt = null; setMode(o, MODE.FALL); o.ink = Math.max(o.ink, e.ink); // dirty hands leave a mark on whoever they shove
    o.vx = Math.sin(a) * 4.6; o.vz = Math.cos(a) * 4.6; // keeps facing where it faced, so a push from the side tumbles sideways
    if (p && this.live) { p.stats.pushes++; if (o.pid) this.advance(p, 1, 1, Math.min(2, this.players.length - 1)); }
  }
  private ask(g: Ent, n: number) {
    const o = this.inFront(g, RULES.askRange, (o) => !o.guard && !isFrozen(o.mode));
    if (!o || !this.live) return;
    const by = this.owner(g); if (by) by.askCool = RULES.askCool;
    const p = this.owner(o);
    setMode(o, MODE.ASKED);
    o.prompt = { key: ASKS[n].keys[0], ask: n, step: 0, t: RULES.askTime, len: RULES.askTime, kind: 'ask', reply: p?.online ? -1 : RULES.askTime - 1.1 - this.rng() * 1.5 }; // shoppers take about as long as three keys take a person
    if (p) { p.stats.asked++; for (const q of this.players) if (q.secret?.other === p.pid) this.advance(q, 0, 1, 1); }
    this.all({ t: 'fx', kind: 'ask', x: g.x, z: g.z, a: g.id, b: o.id, n });
  }
  /** When a computer-run character will answer, as time left on the prompt. People answer for themselves. */
  private replyAt(p?: Player) { return p?.online ? -1 : 0.25 + this.rng() * 0.95; }
  private prompt(e: Ent, inp: Input, p?: Player) {
    const q = e.prompt!, n = inp.act - ACT.REPLY;
    q.t -= DT;
    let answer = 0;
    if (q.reply >= 0) { if (q.t <= q.reply) answer = (p || q.kind === 'ask') && this.rng() < RULES.npcFlub ? -1 : q.ask || q.key; } // at events shoppers never slip up
    else if (n >= 1 && n <= 4) {
      if (n !== q.key) answer = -1;
      else if (q.ask && ++q.step < 3) q.key = ASKS[q.ask].keys[q.step];
      else answer = q.ask || q.key;
    }
    if (!answer && q.t <= 0) answer = q.kind === 'dance' ? 9 : -1; // sitting a step out is only suspicious
    if (!answer) return;
    e.prompt = null;
    if (answer === 9) { if (p) p.stats.flubs++; return; }
    if (e.mode !== MODE.ASKED && isFrozen(e.mode) && q.kind === 'ask') return;
    if (answer < 0 && p) p.stats.flubs++;
    setMode(e, answer < 0 ? MODE.FLUB : q.kind === 'dance' ? MODE.STEP1 + answer - 1 : MODE.WAVE + answer - 1);
    if (q.kind === 'ask') this.all({ t: 'fx', kind: 'reply', x: e.x, z: e.z, b: e.id, n: answer < 0 ? 0 : answer });
  }
  private clearPrompts() { for (const e of this.ents) { if (e.mode === MODE.ASKED) { e.mode = MODE.FREE; e.modeT = 0; } e.prompt = null; e.star = false; } }
  private suspect(g: Ent) { return this.inFront(g, RULES.whistleRange, (o) => !o.guard && o.mode !== MODE.CAUGHT); }
  private whistle(g: Ent) {
    this.all({ t: 'fx', kind: 'whistle', x: g.x, z: g.z });
    if (!this.live || this.pending.some((w) => w.by === g) || this.whistles <= 0) return;
    const o = this.suspect(g);
    if (!o) return; // blowing at thin air costs nothing
    this.whistles--;
    o.prompt = null; setMode(o, MODE.CAUGHT);
    this.pending.push({ target: o, by: g, t: 26 });
  }
  private resolveWhistle(w: Sim['pending'][number]) {
    const { target: o, by } = w;
    this.pending = this.pending.filter((q) => q !== w);
    const gp = this.owner(by), p = this.owner(o);
    if (p && !p.guard) {
      p.caught = true; p.ent = null; if (gp) gp.score += 2;
      this.dropChicken(o); o.pid = 0;
      this.ents = this.ents.filter((e) => e !== o);
      this.all({ t: 'fx', kind: 'caught', x: o.x, z: o.z, text: p.name });
      this.sendEnts(); this.sendState(); this.sendPick(p);
      if (this.players.every((q) => q.guard || q.caught || q.escaped)) return this.players.some((q) => q.escaped) ? this.finishEscape() : this.endRound('guard', 'Cả phe Phá Hoại đã bị tóm');
    } else {
      setMode(o, MODE.ANGRY); o.brain.stop(100);
      if (gp) gp.stats.wrong++;
      for (const q of this.players) if (q.ent && !q.guard && dist(q.ent, o) < 4) this.advance(q, 4, 1, 1);
      if (gp?.ent) { setMode(gp.ent, MODE.SCOLDED); o.yaw = Math.atan2(gp.ent.x - o.x, gp.ent.z - o.z); }
      this.all({ t: 'fx', kind: 'scold', x: o.x, z: o.z, b: o.id });
    }
    if (this.whistles <= 0 && !this.pending.length) this.endRound('actors', 'Bảo vệ hết còi, bị đuổi việc');
  }
  /** People squeeze past each other: a gentle sideways push that fades in and out. */
  private separate() {
    const E = this.ents, min = RADIUS * 2.06;
    for (const e of E) { e.tx = 0; e.tz = 0; }
    for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
      const a = E[i], b = E[j], dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
      if (d2 >= min * min || d2 < 1e-6 || a.goneT || b.goneT) continue;
      const d = Math.sqrt(d2), deep = (min - d) / min, k = (min * deep * (3.2 + 34 * deep)) / d; // a light touch is a nudge, but nobody walks through anybody
      a.tx -= dx * k; a.tz -= dz * k; b.tx += dx * k; b.tz += dz * k;
    }
    for (const e of E) {
      e.sx += (e.tx - e.sx) * 0.22; e.sz += (e.tz - e.sz) * 0.22;
      if (Math.abs(e.sx) + Math.abs(e.sz) < 0.002) continue;
      const x = e.x, z = e.z; e.x += e.sx * DT; e.z += e.sz * DT; collide(e);
      e.sx = (e.x - x) / DT; e.sz = (e.z - z) / DT; // what a shelf stopped must not build up
    }
  }
  /** Whoever the computer moves looks where they are going and steps round people, everybody to the same hand. */
  private dodge(e: Ent, inp: Input): Input {
    if (!inp.mx && !inp.mz) return inp;
    const l = Math.hypot(inp.mx, inp.mz), ux = inp.mx / l, uz = inp.mz / l, run = (inp.btn & BTN_RUN) !== 0, far = run ? 1.9 : 1.25, goal = e.brain.path.at(-1); let turn = 0;
    for (const o of this.ents) {
      if (o === e || o.goneT || o.load === 2 && e.load === 2) continue;
      const dx = o.x - e.x, dz = o.z - e.z, f = dx * ux + dz * uz; if (f <= 0.05 || f > far) continue;
      const s = dx * uz - dz * ux; if (Math.abs(s) > 0.7) continue; // s: how far to the left of my way they are
      if (goal && Math.hypot(goal.x - e.x, goal.z - e.z) < f) continue;
      turn += (s > -0.12 ? 1 : -1) * (1 - f / far) * (1 - Math.abs(s) / 0.7);
    }
    if (Math.abs(turn) < 0.02) return inp;
    turn = Math.max(-1, Math.min(1, turn * 1.7)); const c = Math.cos(turn), n = Math.sin(turn); // turn to the right of someone on my left
    return { ...inp, mx: Math.round((ux * c - uz * n) * l), mz: Math.round((uz * c + ux * n) * l) };
  }
  /** Running into somebody knocks you both over. The guard is built for it and only breaks his stride. */
  private crashes() {
    for (const e of this.ents) {
      const v = Math.hypot(e.vx, e.vz); if (v < 3.5 || e.goneT || isFrozen(e.mode) || e.mode === MODE.BOX || this.tickNo < e.steady) continue;
      for (const o of this.ents) {
        if (o === e || o.goneT || o.mode === MODE.FALL || o.mode === MODE.CAUGHT || o.mode === MODE.DOOR || this.tickNo < o.steady) continue;
        const dx = o.x - e.x, dz = o.z - e.z, d = Math.hypot(dx, dz); if (d > 0.8 || d < 1e-4) continue;
        const ux = dx / d, uz = dz / d; if ((e.vx * ux + e.vz * uz) / v < 0.72 || (e.vx - o.vx) * ux + (e.vz - o.vz) * uz < 2.6) continue;
        const down = (q: Ent, vx: number, vz: number) => { q.prompt = null; q.steady = this.tickNo + 95; setMode(q, MODE.FALL); q.vx = vx; q.vz = vz; };
        if (e.guard) { if (o.guard) continue; e.steady = this.tickNo + 12; down(o, ux * 4.4, uz * 4.4); e.vx *= 0.45; e.vz *= 0.45; }
        else { down(e, e.vx * 0.7 - uz * 0.8, e.vz * 0.7 + ux * 0.8); if (!o.guard) down(o, ux * 3.4, uz * 3.4); }
        this.all({ t: 'fx', kind: 'bump', x: (e.x + o.x) / 2, z: (e.z + o.z) / 2, a: e.id, b: o.id }); break;
      }
    }
  }

  // ---- loudspeaker events ----
  private draw(): number {
    if (!this.bag.length) this.bag = [1, 2, 3, 4, 5, 6].sort(() => this.rng() - 0.5);
    return this.bag.pop()!;
  }
  private dealOptions() {
    const a = this.draw(); let b = this.draw();
    if (b === a) b = this.draw();
    this.options = [a, b === a ? (a % 6) + 1 : b]; this.chosen = -1; this.sendPick();
  }
  private runEvents() {
    const ev = this.event;
    if (!ev.id) {
      this.nextEvent -= DT;
      if (this.nextEvent <= 0 && this.time > 18) {
        const i = this.chosen >= 0 ? this.chosen : 0;
        const rest = this.options[1 - i]; if (rest) this.bag.unshift(rest);
        this.beginEvent(this.options[i] ?? this.draw()); this.dealOptions();
      }
      return;
    }
    ev.t -= DT;
    this.rouse();
    if (ev.warn) { if (ev.t <= 0) { ev.warn = false; ev.t = EVENTS[ev.id].seconds; ev.step = -1; } return; }
    if (ev.id === EV.DANCE) {
      const s = Math.floor((EVENTS[1].seconds - ev.t) / 1.6);
      if (s !== ev.step && s < 4) { ev.step = s; ev.key = 1 + Math.floor(this.rng() * 4); ev.told.clear(); }
      const left = Math.min(1.15, (ev.step + 1) * 1.6 - (EVENTS[1].seconds - ev.t) - 0.1);
      for (const e of this.ents) if (!e.guard && !ev.told.has(e.id) && left > 0.3 && !isFrozen(e.mode) && e.mode !== MODE.BOX && !e.goneT) { ev.told.add(e.id); const p = this.owner(e); e.prompt = { key: ev.key, ask: 0, step: 0, t: left, len: 1.15, kind: 'dance', reply: p?.online ? -1 : left * (0.2 + this.rng() * 0.6) }; } // whoever was still getting up joins in late
    } else if (ev.id === EV.STAR) {
      const el = EVENTS[6].seconds - ev.t, s = Math.floor((el - 6) / 3), star = ev.star;
      if (star && this.ents.includes(star)) {
        ev.x = star.x; ev.z = star.z;
        if (s >= 0 && s < 3 && s !== ev.step) { ev.step = s; if (!isFrozen(star.mode)) star.prompt = { key: 1 + Math.floor(this.rng() * 4), ask: 0, step: 0, t: RULES.poseTime, len: RULES.poseTime, kind: 'star', reply: this.replyAt(this.owner(star)) }; }
      }
    }
    if (ev.t <= 0) {
      ev.id = 0; this.nextEvent = RULES.eventGap - 14 + this.rng() * 8; this.clearPrompts();
      for (const e of this.ents) if (e.brain.duty) { e.brain.stop(Math.floor(this.rng() * 80)); }
    }
  }
  beginEvent(id: number) {
    const ev = this.event, r = this.rng;
    Object.assign(ev, { id, warn: true, t: EV_WARN, step: -1, star: null, x: 0, z: 0 }); ev.serial++;
    if (id === EV.SALE) { ev.sale = Math.floor(r() * SALES.length); ev.x = SALES[ev.sale].x; ev.z = SALES[ev.sale].z; }
    if (id === EV.STAR) {
      const humans = this.players.filter((p) => p.ent && !p.guard).map((p) => p.ent!), crowd = this.ents.filter((e) => !e.pid && !isFrozen(e.mode));
      ev.star = r() < 0.45 && humans.length ? pick(humans, r) : pick(crowd, r);
      ev.star.star = true; ev.x = ev.star.x; ev.z = ev.star.z;
    }
    this.all({ t: 'event', id, at: ev.sale, x: ev.x, z: ev.z });
  }
  /** Shoppers leave off whatever would keep them out of an event, such as sitting in a carton. */
  private rouse() {
    const held = [MODE.FALL, MODE.CAUGHT, MODE.ASKED, MODE.ANGRY, MODE.SCOLDED, MODE.PUSH, MODE.DOOR] as number[], again = (m: number) => m >= MODE.WAVE && m <= MODE.FLUB;
    for (const e of this.ents) if (!e.pid && (e.mode === MODE.BOX || (isFrozen(e.mode) && !held.includes(e.mode) && !again(e.mode)))) {
      if (e.mode === MODE.BOX) this.all({ t: 'fx', kind: 'unbox', x: e.x, z: e.z, b: e.id }); setMode(e, MODE.FREE);
    }
  }
  /** What an ordinary shopper does, loudspeaker included. */
  private npc(e: Ent): Input {
    const ev = this.event, r = this.rng, br = e.brain;
    if (isFrozen(e.mode)) return IDLE_INPUT;
    const g = this.guards.find((p) => p.ent?.sticker && dist(e, p.ent) < 1.15)?.ent;
    if (g?.sticker && this.live && !ev.id && g.mode !== MODE.FALL && dist(e, g) < 1.15 && r() < 0.035) { // well, the sign says so
      const a = Math.atan2(g.x - e.x, g.z - e.z);
      return Math.abs(wrap(a - e.yaw)) < 0.7 ? aim(0, 0, 0, ACT.PUSH) : aim(Math.sin(a), Math.cos(a), 0);
    }
    if (this.phase === PHASE.ESCAPE && br.leaving) {
      if (br.wait > 0) { br.wait--; return IDLE_INPUT; }
      if (!br.goal || br.arrived) br.go(e, { x: EXIT.x0 + 0.6 + r() * (EXIT.x1 - EXIT.x0 - 1.2), z: 16.4, yaw: 0 });
      return br.follow(e);
    }
    if (!this.event.id && !e.dressed && br.arrived && br.wait === 45 && dist(e, FITTING) < 0.7 && r() < 0.6 && !this.ents.some((n) => n.dress)) { this.changeClothes(e); return IDLE_INPUT; }
    if (!ev.id || this.phase !== PHASE.PLAY) return shopper(br, e, this.taken, r);
    // everybody does as the loudspeaker says, so whoever does not is a person
    const go = (to: Spot) => { br.go(e, to); br.duty = ev.serial; br.leaving = false; };
    const lost = br.duty !== ev.serial || (br.arrived && (!br.goal || dist(e, br.goal) > 0.6)); // no plan yet, wedged on the way, or jostled out of place
    if (ev.id === EV.QUEUE) {
      if (lost) {
        const used = new Set(this.ents.filter((n) => n !== e && n.brain.duty === ev.serial && n.brain.goal).map((n) => n.brain.spot));
        let best = 0, bd = 1e9;
        QUEUE.forEach((q, i) => { const d = dist(q, e) + i * 0.02; if (!used.has(1000 + i) && d < bd) { bd = d; best = i; } });
        this.taken.delete(br.spot); br.spot = 1000 + best; go(QUEUE[best]);
      } else if (br.stuck > 10 && br.goal) { // somebody is standing in the way: they move up to my place and I take theirs
        const to = br.goal, d = dist(e, to), o = this.ents.find((n) => n !== e && !n.pid && n.brain.duty === ev.serial && n.brain.goal && dist(n, e) < 0.95 && dist(n, to) < d);
        if (o) { const b = o.brain, spot = br.spot, at = b.goal!; br.spot = b.spot; b.spot = spot; b.go(o, to, false); b.duty = ev.serial; go(at); }
      }
      const i = br.follow(e); return br.arrived ? IDLE_INPUT : i;
    }
    if (ev.id === EV.SALE) {
      if (lost) go({ ...pick(SALES[ev.sale].spots, r) });
      const i = br.follow(e); return br.arrived ? (r() < 0.01 ? pose(1) : IDLE_INPUT) : i;
    }
    if (ev.id === EV.STAR && ev.star && e !== ev.star) {
      const star = ev.star;
      if (br.duty !== ev.serial || (br.arrived && dist(e, star) > (ev.t < 3 ? 6 : 5))) { // round the star, wherever they have wandered off to
        let to = { x: star.x, z: star.z, yaw: 0 };
        for (let n = 0; n < 14; n++) {
          const a = r() * 6.283, d = 1.7 + r() * 2.6; to = { x: star.x + Math.sin(a) * d, z: star.z + Math.cos(a) * d, yaw: wrap(a + Math.PI) };
          if (free(to.x, to.z) && lineClear(to.x, to.z, star.x, star.z, 0.02) && !this.ents.some((o) => o !== e && o.brain.duty === ev.serial && o.brain.goal && dist(o.brain.goal, to) < 0.6)) break;
        }
        collide(to); go(to);
      }
      if (!br.arrived && !ev.warn && dist(e, star) < (ev.t < 3 ? 6 : ev.t < 5 ? 3.4 : 0)) { br.path = []; br.goal = null; br.arrived = true; } // near enough: phones out
      const i = br.follow(e); if (!br.arrived) return i;
      if (e.mode !== MODE.PHOTO) { e.yaw = wrap(e.yaw + wrap(Math.atan2(star.x - e.x, star.z - e.z) - e.yaw) * 0.2); if (r() < 0.08 || ev.t < 2) e.mode = MODE.PHOTO; }
      return IDLE_INPUT;
    }
    if (ev.id === EV.STAR && e === ev.star) return IDLE_INPUT; // basking in it
    if (ev.warn) return shopper(br, e, this.taken, r);
    // dance, freeze, blackout, or being the star: stand where you are
    if (ev.id === EV.FREEZE && e.mode !== MODE.STATUE && EVENTS[2].seconds - ev.t > 0.12 + (e.id % 5) * 0.06) {
      e.mode = MODE.STATUE;
    }
    if (ev.id === EV.DARK && r() < 1 / 60) return pose(r() < 0.5 ? 3 : 4);
    return IDLE_INPUT;
  }

  // ---- bots: practice partners and stand-ins for people who dropped out ----
  private bot(p: Player, e: Ent): Input {
    const r = this.rng, br = e.brain;
    if (this.phase === PHASE.PREP && p.guard) return IDLE_INPUT;
    if (!this.live) return this.phase === PHASE.REVEAL ? IDLE_INPUT : shopper(br, e, this.taken, r);
    if (p.guard) return this.botGuard(p, e);
    if (isFrozen(e.mode)) return IDLE_INPUT;
    const g = this.guardBy(e)?.ent, gd = g ? dist(g, e) : 99, m = this.mannequin;
    if (this.phase === PHASE.ESCAPE) {
      if (e.load === 2) this.letGo();
      if (p.mission !== 99) { p.mission = 99; br.stop(Math.floor(r() * 30 * 14)); }
      if (br.wait > 0) { br.wait--; return shopper(br, e, this.taken, r); }
      if (!br.goal || br.arrived || br.goal.z < 16) br.go(e, { x: EXIT.x0 + 0.8 + r() * 2.8, z: 16.4, yaw: 0 });
      return br.follow(e);
    }
    const ev = this.event;
    if (e.load === 2) {
      const o = this.ents.find((n) => n.id === (m.a === e.id ? m.b : m.a)), other = this.owner(o);
      if (o && other?.online) { // a person leads, the bot keeps the other end up
        const d = dist(o, e); return d > 1.35 ? aim((o.x - e.x) / d, (o.z - e.z) / d, 0) : aim(0, 0, 0);
      }
      if (m.b === e.id && o) { const d = dist(o, e); return d > 1.35 ? aim((o.x - e.x) / d, (o.z - e.z) / d, 0) : aim(0, 0, 0); }
      const to = DROPS[m.to]; if (!br.goal || br.arrived || Math.abs(br.goal.z - to.z) > 0.1) br.go(e, { x: to.x, z: to.z, yaw: 0 });
      return br.follow(e);
    }
    // somebody is standing at the mannequin waiting for a second pair of hands
    if (!this.isDone(ST.MANNEQUIN) && m.s !== 'carry' && this.calm < 3 && !e.chicken) {
      const waiting = this.ents.find((n) => n !== e && n.mode === MODE.LIFT);
      if (waiting && !p.helps && !this.players.some((q) => q.helps && q !== p)) { p.helps = true; br.go(e, { x: m.x + (e.x > m.x ? 0.9 : -0.9), z: m.z + 0.7, yaw: 0 }, gd > 8); }
      if (p.helps) {
        if (!waiting) { p.helps = false; br.stop(20); }
        else if (!br.arrived) { const i = br.follow(e); if (!br.arrived) return i; }
        return aim(0, 0, BTN_WORK);
      }
    } else p.helps = false;
    if (ev.id && !(ev.id === EV.SALE && p.mission >= 0) && !(ev.id === EV.DARK) && !(ev.warn && p.mission >= 0)) {
      if (p.mission >= 0) { p.mission = -1; p.missionAt = this.tickNo + 60; br.stop(); }
      return this.npc(e);
    }
    if (e.chicken) {
      if (br.goal?.z !== CHICKEN_DROP.z) br.go(e, CHICKEN_DROP);
      if (!br.arrived) { const i = br.follow(e); if (!br.arrived) return i; }
      if (dist(e, CHICKEN_DROP) > 1.3) br.goal = null;
      return gd > 3 ? aim(0, 0, BTN_WORK) : pose(1);
    }
    if (p.mission >= 0) {
      const i = p.mission, open = !this.isDone(i) && !(i === ST.CHICKEN && this.chicken);
      if (open && !br.arrived) { const q = br.follow(e); if (!br.arrived) return q; }
      if (open && gd > 4.5 && this.calm <= 0 && dist(e, i === ST.MANNEQUIN ? m : STATIONS[i]) < 1.5 && this.tickNo < p.missionAt) return aim(0, 0, BTN_WORK);
      if (open && this.calm > 0 && this.calm < 6 && gd > 4.5) return IDLE_INPUT;
      p.mission = -1; p.missionAt = this.tickNo + 30 * (22 + r() * 45); br.stop(30 + Math.floor(r() * 60));
      return pose(1 + Math.floor(r() * 4));
    }
    if (this.tickNo > p.missionAt) {
      const left = STATIONS.map((_, i) => i).filter((i) => i !== ST.STICKER && !this.isDone(i) && !(i === ST.CHICKEN && this.chicken) && !this.players.some((q) => q !== p && q.mission === i)
        && (i !== ST.MANNEQUIN || (m.s !== 'carry' && this.players.filter((q) => q.ent && !q.guard && !q.online).length > 1)));
      p.missionAt = this.tickNo + 30 * 40;
      if (left.length) { p.mission = pick(left, r); br.go(e, p.mission === ST.MANNEQUIN ? { x: m.x + 0.9, z: m.z + 0.7, yaw: Math.PI } : STATIONS[p.mission]); }
    }
    return shopper(br, e, this.taken, r);
  }
  private botGuard(p: Player, e: Ent): Input {
    const r = this.rng, br = e.brain;
    if (isFrozen(e.mode)) return IDLE_INPUT;
    const dark = this.event.id === EV.DARK && !this.event.warn;
    const sees = (o: Ent, d: number) => !o.goneT && dist(o, e) < (dark ? d * 0.5 : d) && Math.abs(wrap(Math.atan2(o.x - e.x, o.z - e.z) - e.yaw)) < 1.0 && lineClear(e.x, e.z, o.x, o.z, 0.02);
    if (!p.chase) {
      const freeze = this.event.id === EV.FREEZE && !this.event.warn && this.event.t < 3;
      for (const o of this.ents) {
        if (o.guard || this.players.some((q) => q !== p && q.guard && q.chase === o)) continue; // the other one is on to them
        const v = Math.hypot(o.vx, o.vz);
        const odd = o.lit ? 0.35 : o.mode === MODE.BOX ? (v > 0.2 ? 0.05 : 0.0006) : isWork(o.mode) ? 0.2 : o.load === 2 ? 0.2 : o.mode === MODE.PUSH || o.mode === MODE.DOOR ? 0.08 : o.chicken ? 0.05 : o.mode === MODE.FLUB ? 0.012
          : freeze && v > 0.5 ? 0.05 : v > (RUN + WALK) / 2 ? 0.004 : 0.00004 + (this.owner(o)?.heat ?? 0) * (this.phase === PHASE.ESCAPE ? 0.03 : 0.014); // somebody saw who was hanging around there
        if (r() < odd && sees(o, 10.5)) { p.chase = o; p.react = 14; br.stop(); break; }
      }
    }
    if (p.chase) {
      const o = p.chase, dx = o.x - e.x, dz = o.z - e.z, d = Math.hypot(dx, dz);
      if (p.react-- > 0) return IDLE_INPUT;
      if (!this.ents.includes(o) || o.goneT || p.react < -210) { p.chase = null; br.stop(); return IDLE_INPUT; }
      if (this.suspect(e) === o && d < 2.0) {
        // a hunch gets a question first; caught red-handed gets the whistle
        const sure = o.lit || isWork(o.mode) || o.load > 0 || o.mode === MODE.FLUB || p.react < -60;
        if (!sure && p.askCool <= 0) { p.react = -61; return aim(0, 0, 0, ACT.ASK + 1 + Math.floor(r() * 4)); }
        if (!sure && (this.owner(o)?.heat ?? 0) < 0.3) { p.chase = null; br.stop(20); return IDLE_INPUT; } // no question to spare: let it go rather than guess
        if (o.mode === MODE.ASKED) return IDLE_INPUT;
        if (o.mode >= MODE.WAVE && o.mode <= MODE.SHRUG && !o.load && (this.owner(o)?.heat ?? 0) < 0.45) { p.chase = null; br.stop(20); return IDLE_INPUT; } // good answer, off you go
        p.chase = null; return aim(0, 0, 0, ACT.WHISTLE);
      }
      if (d > 4 && e.item === ITEM.COFFEE) return pose(ACT.USE);
      if (d < 2.4 && lineClear(e.x, e.z, o.x, o.z)) return aim(dx / d, dz / d, 0);
      if (this.tickNo % 12 === 0 || !br.path.length) br.go(e, { x: o.x, z: o.z, yaw: Math.atan2(dx, dz) }, d > 3.5);
      return br.follow(e);
    }
    if (e.item === ITEM.LAMP && this.ents.some((o) => o.ink > 60 && dist(o, e) < RULES.lampRange && lineClear(e.x, e.z, o.x, o.z, 0.02))) return pose(ACT.USE);
    if (!e.item && this.phase === PHASE.PLAY) { // worth a small detour
      const t = this.things.find((q) => forGuard(q.k) && dist(q, e) < 8);
      if (t && dist(t, e) < RULES.pickRange - 0.2) return pose(ACT.USE);
      if (t && r() < 0.03) br.go(e, { x: t.x, z: t.z, yaw: e.yaw });
    }
    if (br.wait > 0) { br.wait--; return IDLE_INPUT; }
    if (this.phase === PHASE.ESCAPE && (!br.goal || br.arrived)) { br.go(e, { x: EXIT.x + (r() - 0.5) * 4, z: 13.4, yaw: Math.PI + (r() - 0.5) * 2 }, dist(e, EXIT) > 8); br.duty = 1; }
    if (!br.goal || br.arrived) {
      if (br.arrived) { br.stop(20 + Math.floor(r() * 50)); return IDLE_INPUT; }
      const left = STATIONS.filter((_, i) => i < 7 && !this.isDone(i));
      if (left.length && r() < 0.6) { const s = pick(left, r); br.go(e, { x: s.x + (r() - 0.5) * 4, z: s.z + (s.z < -12 ? 1.4 : (r() - 0.5) * 3), yaw: s.yaw }); }
      else br.go(e, pick(SPOTS, r));
    }
    return br.follow(e);
  }

  // ---- talking to clients ----
  private all(m: ServerMsg) { for (const p of this.players) if (p.online) this.out.json(p.pid, m); }
  private sendEnts(only?: Player) {
    for (const p of only ? [only] : this.players) {
      if (!p.online) continue;
      const blind = p.guard && this.phase === PHASE.PREP;
      const ents: EntInfo[] = this.ents.filter((e) => !blind || e.guard).map((e) => ({ id: e.id, look: e.look, guard: e.guard }));
      this.out.json(p.pid, { t: 'ents', ents, self: p.ent?.id ?? 0 });
    }
  }
  private sendSecret(p: Player) { if (p.online && p.secret) this.out.json(p.pid, { t: 'mission', text: p.secret.text, done: p.secret.done }); }
  private sendPick(only?: Player) { for (const p of only ? [only] : this.players) if (p.online && p.caught && !p.late && this.phase === PHASE.PLAY) this.out.json(p.pid, { t: 'pick', options: this.options, chosen: this.chosen }); }
  private sendWorld(only?: Player) {
    for (const p of only ? [only] : this.players) if (p.online)
      this.out.json(p.pid, { t: 'world', chicken: p.guard && this.chicken === 1 ? 0 : this.chicken, mannequin: { ...this.mannequin, to: p.guard ? -1 : this.mannequin.to },
        things: this.things, peels: this.peels.map(({ id, k, x, z }) => ({ id, k, x, z })) });
  }
  sendState() {
    const host = this.host;
    const secret = this.phase === PHASE.PREP || this.live;
    for (const to of this.players) {
      if (!to.online) continue;
      this.out.json(to.pid, { t: 'state', phase: this.phase, round: this.round, rounds: this.round + Math.ceil((this.order.length - this.turn) / (this.players.length >= RULES.twoGuards ? 2 : 1)), quota: this.quota, pub: this.pub,
        players: this.players.map((p) => ({ pid: p.pid, name: p.name, score: p.score, guard: p.guard, caught: p.caught, escaped: p.escaped, late: p.late, bot: p.bot, online: p.online || p.bot, host: p === host,
          // teammates know each other; never tell the guard which character belongs to whom
          ent: secret && to.guard && p !== to && !p.guard ? 0 : p.ent?.id ?? 0 })) });
    }
  }
  snapshot(p: Player): ArrayBuffer {
    const blind = p.guard && this.phase === PHASE.PREP, e = p.ent, ev = this.event;
    let target = 0, progress = 0, pass = 0;
    if (e && this.live && !isFrozen(e.mode) && e.mode !== MODE.BOX) {
      if (p.guard) target = dist(e, DESK) < 1.3 && !this.suspect(e) ? PROMPT.DESK : this.suspect(e)?.id ?? 0;
      else {
        const o = this.option(p, e);
        if (o >= 0) { target = o < 8 ? PROMPT.STATION + o : o; progress = o < 8 ? this.work[o] : o === PROMPT.DROP ? this.work[0] : 0; }
        if (o === ST.MANNEQUIN && e.mode === MODE.LIFT) target = PROMPT.PARTNER;
        if (e.load !== 2) pass = e.chicken ? (this.inFront(e, RULES.passRange, (q) => !q.guard && !q.chicken && !isFrozen(q.mode)) ? 1 : 0) : this.inFront(e, RULES.passRange, (q) => q.chicken) ? 2 : 0;
      }
    }
    return encodeSnap({ tick: this.tickNo, phase: this.phase, time: this.time, done: p.guard && this.live ? this.done & ~(1 << ST.STICKER) : this.done, whistles: this.whistles, calm: this.calm,
      progress: Math.min(1, progress), target, ack: p.ack, ev: ev.id, evWarn: ev.warn, evT: ev.t, key: e?.prompt?.key ?? 0, asked: e?.prompt?.ask ?? 0, step: e?.prompt?.step ?? 0, keyT: e?.prompt ? e.prompt.t / e.prompt.len : 0,
      ask: p.askCool, pass, watched: this.guards.some((q) => q.ent?.mode === MODE.WATCH), wait: p.ent ? Math.max(0, (p.ent.pocket - this.tickNo) / 30) : 0, dressed: !!p.ent?.dressed,
      self: e ? { x: e.x, z: e.z, vx: e.vx, vz: e.vz, yaw: e.yaw, mode: e.mode, modeT: e.modeT, load: e.load, item: e.item, zip: e.zip } : null,
      ents: this.ents.filter((o) => (!blind || o.guard) && !(o.goneT > 0 && o.goneT < 30 && o !== e)).map((o) => ({ id: o.id, x: o.x, z: o.z, yaw: o.yaw, mode: o.mode, vx: o.vx + o.sx, vz: o.vz + o.sz,
        flags: (o.chicken ? 1 : 0) | (o.sticker && !(o === e && this.live) ? 2 : 0) | (o.star ? 4 : 0) | (o.load === 2 ? 8 : 0) | (Math.min(7, Math.round(o.cheeks * 7)) << 4) | (o.lit ? 128 : 0) | (o.lamp > 0 ? 256 : 0) })) });
  }
}
export const cleanName = (s: unknown) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16);
export { BTN_RUN };
