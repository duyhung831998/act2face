// Waiting-room check against `wrangler dev`: a host and a guest, both in real browsers.
import { chromium } from 'playwright-core';
const base = process.argv[2] ?? 'http://127.0.0.1:8787', ok = (w, v) => console.log(v ? 'ok  ' : 'FAIL', w);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const open = async (url, w, h) => { const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', (e) => console.log('PAGEERR', e.message)); await p.addInitScript(() => setInterval(() => window.__game?.frame(performance.now(), false), 60)); await p.goto(url); return p; };
const step = (p, draw = false) => p.evaluate((d) => window.__game.frame(performance.now(), d), draw);
const see = (p) => p.evaluate(() => ({ phase: window.__game.state?.phase, actors: window.__game.actors.size, hud: !document.getElementById('hud').hidden, labels: document.querySelectorAll('#labels span').length, seats: document.querySelectorAll('.seats li:not(.free)').length, overflow: [...document.querySelectorAll('.card')].some((c) => c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1), lock: !!document.pointerLockElement }));
const host = await open(`${base}/?manual&menu=create`, 1280, 720); await host.fill('#name', 'Hùng'); await host.click('#priv'); await host.waitForSelector('#start');
const code = await host.evaluate(() => new URLSearchParams(location.search).get('room'));
ok('Chơi is off when alone', await host.isDisabled('#start')); await step(host, true); await host.screenshot({ path: 'shots/room-alone.png' });
const guest = await open(`${base}/?manual&menu=create`, 760, 640); await guest.click('#back'); await guest.click('#find'); await guest.fill('#name', 'Tèo'); await guest.fill('#code', code.toLowerCase()); await guest.click('#byCode button'); await guest.waitForSelector('.wait');
await host.click('#bot'); await host.waitForSelector('#nobot'); await host.click('#bot'); await host.waitForTimeout(300); await host.click('#nobot'); await host.waitForTimeout(300);
for (const p of [host, guest]) { await p.mouse.click(5, 5); await p.keyboard.down('KeyW'); await step(p); await p.waitForTimeout(400); await step(p, true); await p.keyboard.up('KeyW'); }
const a = await see(host), g = await see(guest); console.log(a, g);
ok('nobody is in the shop, no HUD', [a, g].every((x) => x.phase === 0 && !x.actors && !x.hud && !x.labels && !x.lock)); ok('three seats, nothing cut off', [a, g].every((x) => x.seats === 3 && !x.overflow));
ok('guest cannot start or change the room', await guest.evaluate(() => !document.querySelector('#start, #bot, #nobot, #vis1')));
await guest.click('#rename'); await guest.fill('#newName', 'Tèo Ngố'); await host.click('#nobot'); await guest.waitForFunction(() => document.querySelectorAll('.seats li:not(.free)').length === 2);
ok('typing survives other people coming and going', await guest.inputValue('#newName') === 'Tèo Ngố'); await guest.screenshot({ path: 'shots/room-rename.png' }); await guest.keyboard.press('Enter');
await host.waitForFunction(() => document.querySelector('.seats').textContent.includes('Tèo Ngố'), null, { timeout: 3000 }); ok('host sees the new name at once', true);
await host.click('#rename'); await host.fill('#newName', 'Hùng Béo'); await host.click('#nameForm .main'); await guest.waitForFunction(() => document.querySelector('.seats').textContent.includes('Hùng Béo'), null, { timeout: 3000 }); ok('guest sees the host renamed', true);
const third = await open(`${base}/?room=${code}&manual`, 900, 640); await third.fill('#name', 'Tí'); await third.click('#go'); await third.click('#rename'); await third.fill('#newName', 'Tí Quậy'); await third.keyboard.press('Enter');
await host.waitForFunction(() => document.querySelector('.seats').textContent.includes('Tí Quậy'), null, { timeout: 3000 }); ok('someone from the invite link can rename too', true);
await third.click('#rename');
await host.click('#vis1'); await guest.waitForFunction(() => document.querySelector('.room').textContent.includes('Phòng công khai')); ok('guest sees it turn public', true); await host.waitForSelector('#vis1.on', { timeout: 3000 });
await host.screenshot({ path: 'shots/room-host.png' }); await guest.screenshot({ path: 'shots/room-guest.png' });
await host.click('#start'); for (let i = 0; i < 20; i++) { await step(host); await step(guest); await host.waitForTimeout(60); }
const s = await see(host), t = await see(guest); console.log(s, t); ok('the shop opens on Chơi', [s, t].every((x) => x.phase === 1 && x.hud && x.actors > 0 && !x.seats));
ok('an open rename box closes when the round starts', await third.evaluate(() => document.getElementById('over').hidden));
await b.close(); process.exit(0);
