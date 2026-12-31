// Seven seats and two guards, seen from the host's browser (against `wrangler dev`).
import { chromium } from 'playwright-core';
const base = process.argv[2] ?? 'http://127.0.0.1:8787', ok = (w, v) => console.log(v ? 'ok  ' : 'FAIL', w);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1100, height: 620 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.message)); await p.addInitScript(() => setInterval(() => window.__game?.frame(performance.now(), false), 60)); // ?manual: no pictures, but name plates still need placing
await p.goto(`${base}/?manual&menu=create`); await p.fill('#name', 'Hùng'); await p.click('#priv'); await p.waitForSelector('#start');
for (let i = 0; i < 6; i++) { await p.click('#bot'); await p.waitForTimeout(150); }
ok('seven seats fit on the screen', await p.evaluate(() => document.querySelectorAll('.seats li:not(.free)').length === 7 && document.querySelector('.room .note').getBoundingClientRect().bottom <= innerHeight));
await p.screenshot({ path: 'shots/room-7.png' }); await p.click('#start'); await p.waitForSelector('.lots .win', { timeout: 9000 }); await p.screenshot({ path: 'shots/draw-7.png' });
ok('two names win the draw', await p.locator('.lots .win').count() === 2); await p.waitForSelector('.you'); await p.waitForTimeout(400); await p.screenshot({ path: 'shots/you-7.png' });
const s = await p.evaluate(() => ({ guards: __game.state.players.filter((x) => x.guard).length, rounds: __game.state.rounds })); ok('two guards, four rounds', s.guards === 2 && s.rounds === 4);
await b.close(); process.exit(0);
