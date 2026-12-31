// Two real browsers against `wrangler dev`, one of them on a slow line: the guard picks a kind of question from the menu, and gets to see question and answer.
import { chromium } from 'playwright-core';
const base = process.argv[2] ?? 'http://127.0.0.1:8787', ok = (w, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', w, x);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const open = async (url) => { const p = await b.newPage({ viewport: { width: 640, height: 400 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.stack)); await p.addInitScript(() => setInterval(() => window.__game?.frame(performance.now(), false), 33)); await p.goto(url); return p; };
const A = await open(`${base}/?manual&menu=create&lag=160`); await A.fill('#name', 'Một'); await A.click('#priv'); await A.waitForSelector('#start'); const code = await A.evaluate(() => new URLSearchParams(location.search).get('room'));
const B = await open(`${base}/?room=${code}&manual&lag=160`); await B.fill('#name', 'Hai'); await B.click('#go'); await A.waitForFunction(() => document.querySelectorAll('.seats li:not(.free)').length === 2); await A.click('#start');
await A.waitForFunction(() => window.__game.state?.phase === 2, null, { timeout: 30000 });
const isG = await A.evaluate(() => window.__game.state.players.find((p) => p.name === 'Một').guard), [G, S] = isG ? [A, B] : [B, A];
// the guard walks up to the nearest person: whoever it is will do for the menu
const near = () => G.evaluate(() => window.__game.snap?.target ?? 0);
let asked = 0; for (let i = 0; i < 90 && !asked; i++) {
  if (await near()) { await G.keyboard.press('KeyE'); await G.waitForTimeout(150); await G.keyboard.press('Digit3'); await G.waitForTimeout(700); asked = await G.evaluate(() => window.__game.snap.ask); }
  else { await G.evaluate((i) => { const g = window.__game, me = g.pred.body, l = [...g.actors.values()].map((a) => [a.x - me.x, a.z - me.z]).filter(([x, z]) => Math.hypot(x, z) > 0.8).sort((p, q) => Math.hypot(...p) - Math.hypot(...q)); const [x, z] = l[(i >> 3) % Math.min(3, l.length)] ?? [0, 1]; g.cam(Math.atan2(x, z) + (i % 8 > 5 ? 1.3 : 0), 0.3); }, i); await G.keyboard.down('KeyW'); await G.waitForTimeout(250); await G.keyboard.up('KeyW'); }
}
ok('the menu asks and the wait starts', asked >= 20, asked); await G.keyboard.press('KeyE'); await G.waitForTimeout(200); ok('no menu while waiting', await G.evaluate(() => !document.querySelector('.asks')));
ok('the guard sees the question', await G.evaluate(() => document.querySelectorAll('#quiz.side .opts div').length === 4));
const mine = await S.evaluate(() => window.__game.snap.asked); if (mine) await S.keyboard.press('Digit1'); console.log(mine ? 'it was the other player' : 'it was a shopper');
ok('and then the right answer', await G.waitForSelector('#quiz .ok', { timeout: 14000 }).then(() => true, () => false), await G.evaluate(() => document.querySelector('#quiz p')?.textContent)); await G.waitForTimeout(300); ok('and waits 15 s from there', await G.evaluate(() => window.__game.snap.ask <= 15 && window.__game.snap.ask >= 13));
ok('the other browser is still in step', await S.evaluate(() => window.__game.snap.asked === 0 && window.__game.snap.phase === 2));
await b.close(); process.exit(0);
