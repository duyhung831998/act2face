// Leaving mid-game and coming back, against `wrangler dev`: every seat taken, then each way of returning.
import { chromium } from 'playwright-core';
const base = process.argv[2] ?? 'http://127.0.0.1:8787', ok = (w, v) => console.log(v ? 'ok  ' : 'FAIL', w);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const home = await b.newContext({ viewport: { width: 700, height: 460 } }), other = await b.newContext({ viewport: { width: 700, height: 460 } });
const open = async (c, url) => { const p = await c.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message)); await p.addInitScript(() => setInterval(() => window.__game?.frame(performance.now(), false), 60)); await p.goto(url); return p; };
const seat = (p) => p.evaluate(async () => { for (let i = 0; i < 40; i++) { if (window.__game.state) break; await new Promise((r) => setTimeout(r, 100)); } const s = window.__game.state; return s ? { phase: s.phase, n: s.players.length, me: window.__game.me, here: s.players.filter((x) => x.online && !x.bot).map((x) => x.name) } : { none: document.body.innerText.match(/Phòng đã đủ[^\n]*/)?.[0] ?? 'no state' }; });
let p = await open(home, `${base}/?manual&menu=create`); await p.fill('#name', 'Hùng'); await p.click('#priv'); await p.waitForSelector('#start');
const code = await p.evaluate(() => new URLSearchParams(location.search).get('room')), link = `${base}/?room=${code}&manual`;
for (let i = 0; i < 6; i++) { await p.click('#bot'); await p.waitForTimeout(150); } await p.click('#start'); await p.waitForTimeout(400);
const first = await seat(p); console.log(first);
await p.reload(); await p.fill('#name', 'Hùng'); await p.click('#go'); let s = await seat(p); ok('refresh', s.n === 7 && s.here?.length === 1);
await p.close(); p = await open(home, link); await p.fill('#name', 'Tên khác'); await p.click('#go'); s = await seat(p); ok('closed the tab, opened the link again', s.here?.length === 1); 
const two = await open(home, link); await two.fill('#name', 'Tab hai'); await two.click('#go'); s = await seat(two); ok('a second tab cannot push out the first', !!s.none && (await seat(p)).here?.length === 1); await two.close();
await p.close(); p = await open(other, link); await p.fill('#name', 'Hùng'); await p.click('#go'); s = await seat(p); ok('another browser, same name', s.here?.[0] === 'Hùng' && s.n === 7); console.log(s);
await b.close(); process.exit(0);
