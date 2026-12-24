// Whole-stack check against `wrangler dev`: 1 real browser + 4 scripted players in one room.
import { chromium } from 'playwright-core';
import WebSocket from 'ws';
const base = process.argv[2] ?? 'http://127.0.0.1:8787', room = 'T' + Math.random().toString(36).slice(2, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'X');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1100, height: 620 } });
p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(`${base}/?room=${room}&manual`); await p.fill('#name', 'Hùng'); await p.click('#go');
const frames = async (ms) => { const e = Date.now() + ms; while (Date.now() < e) { await p.evaluate(() => window.__game.frame(performance.now(), false)); await p.waitForTimeout(15); } await p.evaluate(() => window.__game.frame(performance.now())); };
await frames(600);
const bots = [];
for (let i = 0; i < 4; i++) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws/${room}`); ws.binaryType = 'arraybuffer';
  const o = { ws, snaps: 0, bytes: 0, gaps: [], last: 0, seq: 1, msgs: [], a: i }; bots.push(o);
  ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', name: 'Bạn ' + (i + 1) })));
  ws.on('message', (d, bin) => { if (!bin) return o.msgs.push(JSON.parse(String(d))); o.snaps++; o.bytes += d.byteLength; const n = performance.now(); if (o.last) o.gaps.push(n - o.last); o.last = n; });
  setInterval(() => { if (ws.readyState !== 1) return; if (Math.random() < 0.06) o.a = Math.random() * 6.3; const v = new DataView(new ArrayBuffer(18)); v.setUint8(0, 1); v.setUint32(1, o.seq); v.setUint8(5, 3); for (let k = 0; k < 3; k++) { v.setInt8(6 + k * 4, Math.sin(o.a) * 127); v.setInt8(7 + k * 4, Math.cos(o.a) * 127); } o.seq += 3; ws.send(v.buffer); }, 100);
}
await frames(2500); await p.screenshot({ path: 'shots/lobby.jpg', type: 'jpeg' });
const sixth = new WebSocket(`${base.replace('http', 'ws')}/ws/${room}`); sixth.on('open', () => sixth.send(JSON.stringify({ t: 'hello', name: 'Thừa' }))); sixth.on('message', (d) => console.log('6th player:', String(d)));
await p.click('#start'); await frames(9000);
await p.screenshot({ path: 'shots/online.jpg', type: 'jpeg' });
const g = bots.flatMap((x) => x.gaps).sort((x, y) => x - y);
console.log(await p.evaluate(() => { const G = window.__game, t = performance.now(); for (let i = 0; i < 200; i++) G.frame(performance.now(), false); const cpu = (performance.now() - t) / 200; G.frame(performance.now()); return { phase: G.state.phase, players: G.state.players.length, ents: G.snap.ents.length, delayMs: Math.round(G.time.delay * 1000), jsMsPerFrame: +cpu.toFixed(2), calls: G.renderer.info.render.calls, tris: G.renderer.info.render.triangles }; }));
console.log({ snapsPerSec: +(1000 / (g.reduce((a, c) => a + c, 0) / g.length)).toFixed(1), gapP99: Math.round(g[Math.floor(g.length * 0.99)]), gapMax: Math.round(g.at(-1)), avgBytes: Math.round(bots[0].bytes / bots[0].snaps) });
// drop out and come back
const tok = bots[0].msgs.find((m) => m.t === 'you'); bots[0].ws.close(); await frames(700);
const back = new WebSocket(`${base.replace('http', 'ws')}/ws/${room}`); back.on('open', () => back.send(JSON.stringify({ t: 'hello', name: 'x', token: tok.token })));
const pid = await new Promise((r) => back.on('message', (d, bin) => { if (!bin) { const m = JSON.parse(String(d)); if (m.t === 'you') r(m.pid); } }));
console.log('reconnected to same seat:', pid === tok.pid);
await b.close(); process.exit(0);
