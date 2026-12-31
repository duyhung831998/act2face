// Two real browsers against `wrangler dev`, one of them on a slow line: the guard picks a question from the menu, the other types the three keys.
import { chromium } from 'playwright-core';
const base = process.argv[2] ?? 'http://127.0.0.1:8787', ok = (w, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', w, x);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const open = async (url) => { const p = await b.newPage({ viewport: { width: 640, height: 400 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.message)); await p.addInitScript(() => setInterval(() => window.__game?.frame(performance.now(), false), 33)); await p.goto(url); return p; };
const A = await open(`${base}/?manual&menu=create&lag=160&jitter=40`); await A.fill('#name', 'Một'); await A.click('#priv'); await A.waitForSelector('#start'); const code = await A.evaluate(() => new URLSearchParams(location.search).get('room'));
const B = await open(`${base}/?room=${code}&manual&lag=160&jitter=40`); await B.fill('#name', 'Hai'); await B.click('#go'); await A.waitForFunction(() => document.querySelectorAll('.seats li:not(.free)').length === 2); await A.click('#start');
await A.waitForFunction(() => window.__game.state?.phase === 2, null, { timeout: 30000 });
const isG = await A.evaluate(() => window.__game.state.players.find((p) => p.name === 'Một').guard), [G, S] = isG ? [A, B] : [B, A];
// the guard walks up to the nearest person: whoever it is will do for the menu
const near = () => G.evaluate(() => window.__game.snap?.target ?? 0); const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
let asked = 0; for (let i = 0; i < 40 && !asked; i++) { if (await near()) { await G.keyboard.press('KeyE'); await G.waitForTimeout(120); if (await G.evaluate(() => !!document.querySelector('.asks'))) { await G.keyboard.press('Digit3'); await G.waitForTimeout(600); asked = await G.evaluate(() => window.__game.snap.ask); } } else { const k = keys[(i >> 2) % 4]; await G.keyboard.down(k); await G.waitForTimeout(350); await G.keyboard.up(k); } }
ok('the menu asks and the wait starts', asked >= 13, asked); await G.keyboard.press('KeyE'); await G.waitForTimeout(200); ok('no menu while waiting', await G.evaluate(() => !document.querySelector('.asks')));
ok('the other browser is still in step', await S.evaluate(() => window.__game.snap.asked === 0 && window.__game.snap.phase === 2));
await b.close(); process.exit(0);
