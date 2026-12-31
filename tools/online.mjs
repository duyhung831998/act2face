// Whole-stack check against `wrangler dev`: 1 real browser + 4 scripted players in one room.
import { chromium } from 'playwright-core';
import WebSocket from 'ws';
const base = process.argv[2] ?? 'http://127.0.0.1:8787', rooms = async () => (await fetch(base + '/api/rooms')).json(); let room = '';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1100, height: 620 } });
p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(`${base}/?manual&menu=create`); await p.fill('#name', 'Hùng'); await p.click('#pub');
const frames = async (ms) => { const e = Date.now() + ms; while (Date.now() < e) { await p.evaluate(() => window.__game.frame(performance.now(), false)); await p.waitForTimeout(15); } await p.evaluate(() => window.__game.frame(performance.now())); };
await frames(1500); room = await p.evaluate(() => new URLSearchParams(location.search).get('room'));
console.log('public list:', await rooms());
const bots = [];
for (let i = 0; i < 6; i++) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws/${room}`); ws.binaryType = 'arraybuffer';
  const o = { ws, snaps: 0, bytes: 0, gaps: [], last: 0, seq: 1, msgs: [], a: i }; bots.push(o);
  ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', name: 'Bạn ' + (i + 1) })));
  ws.on('message', (d, bin) => { if (!bin) return o.msgs.push(JSON.parse(String(d))); o.snaps++; o.bytes += d.byteLength; const n = performance.now(); if (o.last) o.gaps.push(n - o.last); o.last = n; });
  setInterval(() => { if (ws.readyState !== 1) return; if (Math.random() < 0.06) o.a = Math.random() * 6.3; const v = new DataView(new ArrayBuffer(18)); v.setUint8(0, 1); v.setUint32(1, o.seq); v.setUint8(5, 3); for (let k = 0; k < 3; k++) { v.setInt8(6 + k * 4, Math.sin(o.a) * 127); v.setInt8(7 + k * 4, Math.cos(o.a) * 127); } o.seq += 3; ws.send(v.buffer); }, 100);
}
await frames(2500); await p.screenshot({ path: 'shots/lobby.jpg', type: 'jpeg' });
const sixth = new WebSocket(`${base.replace('http', 'ws')}/ws/${room}`); sixth.on('open', () => sixth.send(JSON.stringify({ t: 'hello', name: 'Thừa' }))); sixth.on('message', (d) => console.log('8th player:', String(d)));
await p.click('#start'); await frames(1500); await p.screenshot({ path: 'shots/draw1.jpg', type: 'jpeg' }); await frames(2200); await p.screenshot({ path: 'shots/draw2.jpg', type: 'jpeg' }); await frames(9000);
console.log('while playing:', await rooms());
await p.screenshot({ path: 'shots/online.jpg', type: 'jpeg' });
const g = bots.flatMap((x) => x.gaps).sort((x, y) => x - y);
console.log(await p.evaluate(() => { const G = window.__game, t = performance.now(); for (let i = 0; i < 200; i++) G.frame(performance.now(), false); const cpu = (performance.now() - t) / 200; G.frame(performance.now()); return { phase: G.state.phase, players: G.state.players.length, ents: G.snap.ents.length, delayMs: Math.round(G.time.delay * 1000), jsMsPerFrame: +cpu.toFixed(2), calls: G.renderer.info.render.calls, tris: G.renderer.info.render.triangles }; }));
console.log({ snapsPerSec: +(1000 / (g.reduce((a, c) => a + c, 0) / g.length)).toFixed(1), gapP99: Math.round(g[Math.floor(g.length * 0.99)]), gapMax: Math.round(g.at(-1)), avgBytes: Math.round(bots[0].bytes / bots[0].snaps) });
// drop out and come back
const tok = bots[0].msgs.find((m) => m.t === 'you'); bots[0].ws.close(); await frames(700);
const back = new WebSocket(`${base.replace('http', 'ws')}/ws/${room}`); back.on('open', () => back.send(JSON.stringify({ t: 'hello', name: 'x', token: tok.token })));
const pid = await new Promise((r) => back.on('message', (d, bin) => { if (!bin) { const m = JSON.parse(String(d)); if (m.t === 'you') r(m.pid); } }));
console.log('reconnected to same seat:', pid === tok.pid);
// a private room: not listed, wrong codes refused, latecomers watch, an emptied room stays for a minute
const join = (code, hello) => new Promise((r) => { const ws = new WebSocket(`${base.replace('http', 'ws')}/ws/${code}`), got = { ws, msgs: [], close: 0 }; ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', ...hello }))); ws.on('message', (d, bin) => { if (!bin) got.msgs.push(JSON.parse(String(d))); }); ws.on('close', (c) => { got.close = c; }); setTimeout(() => r(got), 700); });
const last = (c) => c.msgs.findLast((m) => m.t === 'state'), code = 'P' + room.slice(1, 4) + '9', check = (what, ok) => console.log(ok ? 'ok  ' : 'FAIL', what);
check('unknown code is refused', (await join('ZZZZZ', { name: 'x' })).close === 4001);
const h = await join(code, { name: 'Chủ', pub: false, make: true }); check('private room opens', last(h)?.pub === false);
check('same code cannot be made twice', (await join(code, { name: 'y', pub: true, make: true })).close === 4002);
check('private room is not listed', !(await rooms()).some((r) => r.code === code));
h.ws.send(JSON.stringify({ t: 'pub', on: true })); await new Promise((r) => setTimeout(r, 1200)); check('turned public: listed', (await rooms()).some((r) => r.code === code && r.players === 1 && !r.playing));
const f = await join(code, { name: 'Bạn' }); h.ws.send(JSON.stringify({ t: 'start' })); await new Promise((r) => setTimeout(r, 500));
check('one guard drawn', last(f).players.filter((x) => x.guard).length === 1);
const l = await join(code, { name: 'Muộn' }); check('latecomer watches', last(l).players.find((x) => x.name === 'Muộn')?.late === true);
for (const c of [h, f, l]) c.ws.close(); await new Promise((r) => setTimeout(r, 1200)); check('empty room leaves the list', !(await rooms()).some((r) => r.code === code));
check('and can still be walked back into', !!last(await join(code, { name: 'Chủ' })));
await b.close(); process.exit(0);
