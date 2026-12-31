// Pictures of the title, menu pages and waiting room. node tools/front.mjs <url> <out> <w>x<h> <seconds> [press] [selector to click...]
import { chromium } from 'playwright-core';
const [url, out, size, secs, ...clicks] = process.argv.slice(2), [w, h] = size.split('x').map(Number);
const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', (e) => console.log('PAGEERR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('ERR', m.text().slice(0, 600)));
await p.goto(url + (url.includes('?') ? '&' : '?') + 'manual'); await p.waitForFunction(() => window.__game);
const run = (s) => p.evaluate((s) => { window.__c ??= performance.now(); for (let i = 0; i < s * 30; i++) window.__game.frame((window.__c += 33.3), i >= s * 30 - 1); }, s);
let n = 0; const snap = async () => { await p.screenshot({ path: `shots/${out}${n++}.jpg`, type: 'jpeg', quality: 88 }); };
const [first, ...rest] = secs.split(',').map(Number); await run(first); await snap();
for (const s of rest) { await run(s); await snap(); }
for (const c of clicks) { const [sel, t] = c.split('@'); if (sel === 'press') await p.keyboard.press('Enter'); else await p.click(sel); await p.waitForTimeout(650); await run(Number(t) || 1.5); await snap(); }
await b.close();
