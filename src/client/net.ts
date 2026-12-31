import { Sim } from '../shared/sim.ts';
import { decodeSnap, type ClientMsg, type ServerMsg, type Snap } from '../shared/protocol.ts';

export interface Link { json(m: ClientMsg): void; bin(b: ArrayBuffer): void; close(): void }
export interface Handlers { msg(m: ServerMsg): void; snap(s: Snap): void; status(text: string): void }

/** Adds delay and jitter to test bad connections (?lag=150&jitter=80). Order is kept, as on a real socket. */
function delayed(lag: number, jitter: number) {
  let last = 0;
  return (fn: () => void) => {
    if (!lag && !jitter) return fn();
    last = Math.max(last + 2, performance.now() + lag + Math.random() * jitter);
    setTimeout(fn, last - performance.now());
  };
}
/** pub is set by whoever opens the room; taken() is called if that code is already in use. */
export function online(room: string, name: () => string, h: Handlers, lag: number, jitter: number, pub?: boolean, taken?: () => void): Link {
  const inn = delayed(lag / 2, jitter), out = delayed(lag / 2, jitter), key = 'ke-pha-hoai:' + room, last = 'ke-pha-hoai:phong';
  // This tab knows its seat; the browser also remembers the last room, for people who closed the tab.
  const seat = () => { try { const t = sessionStorage.getItem(key); if (t) return { token: t }; const [r, k] = (localStorage.getItem(last) ?? '').split(' '); if (r === room && k) return { token: k, kept: true }; } catch { /* storage may be blocked */ } return {}; };
  let ws: WebSocket, dead = false, tries = 0, inside = false;
  const open = () => {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/${room}`);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => { tries = 0; h.status(''); ws.send(JSON.stringify({ t: 'hello', name: name(), ...seat(), pub, make: pub !== undefined && !inside })); };
    ws.onmessage = (e) => inn(() => {
      if (typeof e.data !== 'string') return h.snap(decodeSnap(e.data));
      const m = JSON.parse(e.data) as ServerMsg;
      if (m.t === 'you') { inside = true; try { sessionStorage.setItem(key, m.token); localStorage.setItem(last, `${room} ${m.token}`); } catch { /* storage may be blocked */ } }
      if (m.t === 'state') pub = m.pub; // if the server restarts, whoever reconnects first opens the room again
      h.msg(m);
    });
    ws.onclose = (e) => {
      if (e.code === 4002 && !dead) { dead = true; taken?.(); return; }
      if (dead || e.code === 4000 || e.code === 4001) { dead = true; if (e.code === 4000) h.status('Phòng này đang mở ở tab khác.'); return; }
      h.status('Mất kết nối, đang vào lại…'); setTimeout(open, Math.min(5000, 500 * 2 ** tries++));
    };
  };
  open();
  const send = (d: string | ArrayBuffer) => out(() => { if (ws.readyState === 1) ws.send(d); });
  return { json: (m) => send(JSON.stringify(m)), bin: send, close: () => { dead = true; ws.close(); } };
}

/** Practice mode: the same rules, running in this tab with bots. */
export function solo(name: string, asGuard: boolean, h: Handlers, lag: number, jitter: number): Link {
  const inn = delayed(lag / 2, jitter), out = delayed(lag / 2, jitter);
  const sim: Sim = new Sim({ json: (_p, m) => { const c = structuredClone(m); inn(() => h.msg(c)); }, bin: (_p, b) => inn(() => h.snap(decodeSnap(b))) });
  let pid = 0; (window as unknown as { __sim: Sim }).__sim = sim; // practice only: lets automated checks set up a scene
  queueMicrotask(() => {
    pid = sim.join(name);
    for (let i = 0; i < 4; i++) sim.message(pid, { t: 'bot' });
    sim.firstGuard = asGuard ? pid : sim.players[1].pid;
    sim.message(pid, { t: 'start' });
  });
  let next = performance.now();
  const timer = setInterval(() => {
    const now = performance.now(); if (now - next > 400) next = now;
    while (next <= now) { sim.tick(); next += 1000 / 30; }
  }, 8);
  return { json: (m) => out(() => sim.message(pid, m)), bin: (b) => out(() => sim.binary(pid, b)), close: () => clearInterval(timer) };
}
