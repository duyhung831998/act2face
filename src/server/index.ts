import { Sim, cleanName } from '../shared/sim.ts';
import type { ClientMsg } from '../shared/protocol.ts';

interface Env { ROOM: DurableObjectNamespace; ASSETS: Fetcher }

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const m = new URL(req.url).pathname.match(/^\/ws\/([A-Z0-9]{4,8})$/);
    if (!m) return env.ASSETS.fetch(req);
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(req);
  },
};

/** One room = one object. The timer only runs while somebody is connected. */
export class RoomDO implements DurableObject {
  conns = new Map<number, WebSocket>();
  timer: ReturnType<typeof setInterval> | null = null;
  next = 0;
  sim = this.fresh();

  fresh() {
    return new Sim({
      json: (pid, m) => this.send(pid, JSON.stringify(m)),
      bin: (pid, b) => this.send(pid, b),
    });
  }
  send(pid: number, data: string | ArrayBuffer) {
    try { this.conns.get(pid)?.send(data); } catch { /* the close event will follow */ }
  }
  async fetch(): Promise<Response> {
    const { 0: client, 1: ws } = new WebSocketPair();
    ws.accept();
    ws.binaryType = 'arraybuffer';
    let pid = 0;
    ws.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string') { if (pid) this.sim.binary(pid, ev.data as ArrayBuffer); return; }
      if (ev.data.length > 500) return;
      let m: ClientMsg;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (m?.t === 'hello') { if (!pid) pid = this.hello(ws, m.name, m.token); } else if (pid) this.sim.message(pid, m);
    });
    const bye = () => {
      if (!pid || this.conns.get(pid) !== ws) return;
      this.conns.delete(pid); this.sim.leave(pid);
      if (!this.conns.size) this.stop();
    };
    ws.addEventListener('close', bye);
    ws.addEventListener('error', bye);
    return new Response(null, { status: 101, webSocket: client });
  }
  hello(ws: WebSocket, name: unknown, token: unknown): number {
    const tok = typeof token === 'string' ? token : undefined;
    const old = tok ? this.sim.players.find((p) => p.token === tok) : undefined;
    // Register the socket first: join() already sends messages to it.
    const guess = old && !old.bot ? old.pid : this.sim.nextPid;
    const prev = this.conns.get(guess);
    this.conns.set(guess, ws);
    if (prev && prev !== ws) try { prev.close(4000, 'Đã mở ở tab khác'); } catch { /* already gone */ }
    if (this.sim.join(cleanName(name), tok) < 0) {
      this.conns.delete(guess);
      ws.send(JSON.stringify({ t: 'error', text: 'Phòng đã đủ 5 người.' })); ws.close(4001, 'full');
      return 0;
    }
    if (!this.timer) { this.next = Date.now(); this.timer = setInterval(() => this.loop(), 1000 / 60); }
    return guess;
  }
  loop() {
    // Fixed 30 Hz steps no matter how unevenly the timer fires.
    const now = Date.now();
    if (now - this.next > 500) this.next = now;
    while (this.next <= now) { this.sim.tick(); this.next += 1000 / 30; }
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null; this.sim = this.fresh();
  }
}
