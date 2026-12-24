// Still pictures of the practice build. usage: node tools/shot.mjs
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
const b = await chromium.launch({ channel: undefined, executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 300))); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(pathToFileURL('dist-solo/index.html').href + '?manual');
await p.waitForSelector('#sa');
const f = (n = 1, draw = true) => p.evaluate(([n, draw]) => { for (let i = 0; i < n; i++) window.__game.frame(performance.now(), draw && i === n - 1); }, [n, draw]);
await f(); await p.screenshot({ path: 'shots/menu.jpg', type: 'jpeg' });
await p.click('#sa');
const run = async (ms) => { const e = Date.now() + ms; while (Date.now() < e) { await f(1, false); await p.waitForTimeout(16); } await f(); };
await run(9000); await p.screenshot({ path: 'shots/play.jpg', type: 'jpeg' });
await p.evaluate(() => window.__game.cam(0.6, 0.9)); await p.evaluate(() => { const g = window.__game; g.camera.fov = 75; g.camera.updateProjectionMatrix(); }); await run(300);
await p.screenshot({ path: 'shots/wide.jpg', type: 'jpeg' });
await b.close();
