// Plays practice mode as the guard with real key and mouse input; checks the whole loop up to a whistle.
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1100, height: 620 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(pathToFileURL('dist-solo/index.html').href + '?manual&lag=100&jitter=40'); await p.click('#sg');
const run = async (ms) => { const e = Date.now() + ms; while (Date.now() < e) { await p.evaluate(() => window.__game.frame(performance.now(), false)); await p.waitForTimeout(14); } await p.evaluate(() => window.__game.frame(performance.now())); };
await run(1500); await p.screenshot({ path: 'shots/cover.jpg', type: 'jpeg' }); await run(6000);
const pos = () => p.evaluate(() => { const b = window.__game.pred.body; return { x: +b.x.toFixed(2), z: +b.z.toFixed(2), mode: b.mode, w: window.__game.snap.whistles, target: window.__game.snap.target }; });
console.log('start', await pos());
for (let i = 0; i < 60; i++) {
  const s = await p.evaluate(() => { const g = window.__game, me = g.pred.body; let best = null, d = 1e9; for (const a of g.actors.values()) { if (a.guard) continue; const q = Math.hypot(a.x - me.x, a.z - me.z); if (q < d) { d = q; best = a; } } g.cam(Math.atan2(best.x - me.x, best.z - me.z), 0.7); return g.snap.target; });
  if (s) break; await p.keyboard.down('w'); await run(120);
}
await p.keyboard.up('w'); await run(150); console.log('near', await pos()); await p.screenshot({ path: 'shots/target.jpg', type: 'jpeg' });
await p.keyboard.press('Space'); await run(450); await p.screenshot({ path: 'shots/whistle.jpg', type: 'jpeg' }); await run(1300); console.log('after', await pos()); await p.screenshot({ path: 'shots/after.jpg', type: 'jpeg' });
await b.close();
