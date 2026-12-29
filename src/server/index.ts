import { RULES, Sim, cleanName } from '../shared/sim.ts';
import { PHASE, type ClientMsg, type RoomInfo } from '../shared/protocol.ts';

interface Env { ROOM: DurableObjectNamespace; LOBBY: DurableObjectNamespace; ASSETS: Fetcher }
const lobby = (env: Env) => env.LOBBY.get(env.LOBBY.idFromName('main'));

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const path = new URL(req.url).pathname;
    if (path === '/api/rooms') return req.method === 'GET' ? lobby(env).fetch('https://lobby/list') : new Response(null, { status: 405 });
    const m = path.match(/^\/ws\/([A-Z0-9]{4,8})$/);
    if (!m) return env.ASSETS.fetch(req);
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(req);
  },
};

const FRESH_MS = 75_000, REPORT_MS = 25_000, EMPTY_MS = 60_000;

/** The notice board: public rooms report here, and drop off by themselves if they stop reporting. */
export class LobbyDO implements DurableObject {
  store: DurableObjectStorage;
  constructor(ctx: DurableObjectState) { this.store = ctx.storage; }
  async fetch(req: Request): Promise<Response> {
    if (req.method === 'PUT') {
      const r = await req.json<RoomInfo & { gone?: boolean }>();
      if (r.gone) await this.store.delete(r.code); else await this.store.put(r.code, { ...r, at: Date.now() });
      return new Response(null, { status: 204 });
    }
    const all = await this.store.list<RoomInfo & { at: number }>(), now = Date.now(), rooms: RoomInfo[] = [], old: string[] = [];
    for (const [code, { at, ...r }] of all) if (now - at > FRESH_MS) old.push(code); else rooms.push(r);
    if (old.length) await this.store.delete(old.slice(0, 128));
    // rooms you can walk straight into come first
    rooms.sort((a, b) => +a.playing - +b.playing || +(a.players >= a.max) - +(b.players >= b.max) || b.players - a.players);
    return Response.json(rooms.slice(0, 30), { headers: { 'Cache-Control': 'no-store' } });
  }
}

/** One room = one object. The timer only runs while somebody is connected, plus a minute in case they come back. */
export class RoomDO implements DurableObject {
  conns = new Map<number, WebSocket>();
  timer: ReturnType<typeof setInterval> | null = null;
  next = 0;
  code = '';
  open = false;
  emptyAt = 0;
  listed = ''; reportAt = 0; checkAt = 0;
  sim = this.fresh();
  ctx: DurableObjectState; env: Env;
  constructor(ctx: DurableObjectState, env: Env) { this.ctx = ctx; this.env = env; }

  fresh() {
    return new Sim({
      json: (pid, m) => this.send(pid, JSON.stringify(m)),
      bin: (pid, b) => this.send(pid, b),
    });
  }
  send(pid: number, data: string | ArrayBuffer) {
    try { this.conns.get(pid)?.send(data); } catch { /* the close event will follow */ }
  }
  async fetch(req: Request): Promise<Response> {
    this.code = new URL(req.url).pathname.slice(4);
    const { 0: client, 1: ws } = new WebSocketPair();
    ws.accept();
    ws.binaryType = 'arraybuffer';
    let pid = 0;
    ws.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string') { if (pid) this.sim.binary(pid, ev.data as ArrayBuffer); return; }
      if (ev.data.length > 500) return;
      let m: ClientMsg;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (m?.t === 'hello') { if (!pid) pid = this.hello(ws, m); } else if (pid) this.sim.message(pid, m);
    });
    const bye = () => {
      if (!pid || this.conns.get(pid) !== ws) return;
      this.conns.delete(pid); this.sim.leave(pid);
      if (!this.conns.size) this.emptyAt = Date.now();
    };
    ws.addEventListener('close', bye);
    ws.addEventListener('error', bye);
    return new Response(null, { status: 101, webSocket: client });
  }
  hello(ws: WebSocket, m: Extract<ClientMsg, { t: 'hello' }>): number {
    const refuse = (code: number, text: string) => { ws.send(JSON.stringify({ t: 'error', text })); ws.close(code, 'refused'); return 0; };
    if (this.open && m.make) { ws.close(4002, 'taken'); return 0; } // two people drew the same code: the client draws again
    if (!this.open) {
      if (m.pub === undefined) return refuse(4001, 'Không có phòng này. Kiểm tra lại mã phòng.');
      this.open = true; this.sim.pub = m.pub === true;
    }
    const tok = typeof m.token === 'string' ? m.token : undefined;
    const kept = m.kept === true, name = cleanName(m.name), old = this.sim.seatFor(name, tok, kept);
    // Register the socket first: join() already sends messages to it.
    const guess = old ? old.pid : this.sim.nextPid;
    const prev = this.conns.get(guess);
    this.conns.set(guess, ws);
    if (prev && prev !== ws) try { prev.close(4000, 'Đã mở ở tab khác'); } catch { /* already gone */ }
    if (this.sim.join(name, tok, kept) < 0) { this.conns.delete(guess); return refuse(4001, `Phòng đã đủ ${RULES.maxPlayers} người.`); }
    if (!this.timer) { this.next = Date.now(); this.timer = setInterval(() => this.loop(), 1000 / 60); }
    return guess;
  }
  loop() {
    // Fixed 30 Hz steps no matter how unevenly the timer fires.
    const now = Date.now();
    if (now - this.next > 500) this.next = now;
    while (this.next <= now) { this.sim.tick(); this.next += 1000 / 30; }
    if (now >= this.checkAt) { this.checkAt = now + 500; this.report(now); }
    if (!this.conns.size && now - this.emptyAt > EMPTY_MS) this.stop();
  }
  /** Keeps the public list up to date: at once when something changes, otherwise now and then. */
  report(now: number) {
    const s = this.sim, on = s.pub && this.conns.size > 0;
    if (!on) { if (this.listed) { this.listed = ''; this.tell({ code: this.code, gone: true }); } return; }
    const lobbyPhase = s.phase === PHASE.LOBBY;
    const info: RoomInfo = { code: this.code, host: s.host?.name ?? '', players: s.players.filter((p) => p.bot ? !lobbyPhase : p.online).length, max: RULES.maxPlayers, playing: !lobbyPhase }, key = JSON.stringify(info);
    if (key === this.listed && now - this.reportAt < REPORT_MS) return;
    this.listed = key; this.reportAt = now; this.tell(info);
  }
  tell(body: object) { this.ctx.waitUntil(lobby(this.env).fetch('https://lobby/', { method: 'PUT', body: JSON.stringify(body) }).then(() => { /* told */ }, () => { this.reportAt = 0; })); }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null; this.open = false; this.sim = this.fresh();
  }
}
