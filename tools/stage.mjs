// Stages scenes in practice mode and photographs them.
// usage: node tools/stage.mjs <guard|actor> <scene,scene,...>   (scenes are defined in tools/scenes.mjs)
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { scenes } from './scenes.mjs';
const [role, names, w = '1100', h = '620'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('pageerror', (e) => console.log('PAGEERR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('ERR', m.text().slice(0, 400)));
await p.goto(pathToFileURL(''+(process.env.DIST||'dist-solo')+'/index.html').href + '?manual&menu=home'); await p.waitForSelector('#sa');
await p.click(role === 'guard' ? '#sg' : '#sa');
// step both the rules and the picture by hand, so seconds of play cost milliseconds
const run = (sec, draw = true) => p.evaluate(([sec, draw]) => { const g = window.__game; let t = (window.__t ??= performance.now()); const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { t += 1000 / 60; g.frame(t, draw && i === n - 1); } window.__t = t; }, [sec, draw]);
await p.evaluate(() => { const real = performance.now.bind(performance); window.__t = real(); performance.now = () => window.__t; });
await p.waitForTimeout(200);
const wait = async (sec) => { for (let i = 0; i < sec * 10; i++) { await run(0.1, false); await p.waitForTimeout(9); } await run(1 / 60); };
await wait(+(process.env.WARM||11.6));
for (const n of names.split(',')) { const s = scenes[n]; if (!s) { console.log('no scene', n); continue; } await p.evaluate(s.set); await wait(s.t ?? 0.8); if (s.after) { console.log(n, await p.evaluate(s.after)); await run(1 / 60); } await p.screenshot({ path: `shots/${n}.jpg`, type: 'jpeg', quality: 85 }); }
console.log(await p.evaluate(() => ({ calls: __game.renderer.info.render.calls, tris: __game.renderer.info.render.triangles, phase: __game.state.phase })));
await b.close();
