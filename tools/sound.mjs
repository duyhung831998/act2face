// Plays a practice round and lists which recordings were heard. usage: node tools/sound.mjs
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 400, height: 240 } }); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.addInitScript(() => {
  window.__ok = 0; window.__bad = 0; window.__n = 0; window.__peak = 0; const d = AudioContext.prototype.decodeAudioData, s = AudioBufferSourceNode.prototype.start, C = AudioContext.prototype.createDynamicsCompressor;
  AudioContext.prototype.decodeAudioData = async function (x) { try { const r = await d.call(this, x); window.__ok++; return r; } catch (e) { window.__bad++; throw e; } };
  AudioBufferSourceNode.prototype.start = function (...a) { window.__n++; return s.apply(this, a); };
  AudioContext.prototype.createDynamicsCompressor = function () { const c = C.call(this), an = this.createAnalyser(); c.connect(an); const f = new Float32Array(2048); setInterval(() => { an.getFloatTimeDomainData(f); for (const v of f) window.__peak = Math.max(window.__peak, Math.abs(v)); }, 40); return c; };
});
await p.goto(pathToFileURL('dist-solo/index.html').href + '?menu=home'); await p.click('#sa'); await p.waitForTimeout(4000); const heard = [];
for (const set of [() => 0, () => { __sim.time = 0; }, () => { __sim.nextEvent = 99; const e = __sim.players[0].ent; for (let i = 0; i < 8; i++) __sim.all({ t: 'fx', kind: 'done', n: i, x: e.x, z: e.z, b: 0 }); }, () => { const e = __sim.players[0].ent; for (const kind of ['whistle', 'push', 'bell', 'noise', 'alarm', 'caught', 'scold', 'ask', 'reply', 'pass', 'pick', 'sip', 'hic', 'box', 'unbox', 'drop', 'lamp', 'slip', 'door', 'dress', 'escape']) __sim.all({ t: 'fx', kind, n: 1, x: e.x, z: e.z, a: e.id, b: e.id, text: 'Tí' }); }]) {
  await p.evaluate(set); await p.waitForTimeout(3500); heard.push(await p.evaluate(() => { const r = [window.__n, +window.__peak.toFixed(2)]; window.__peak = 0; return r; }));
}
console.log(await p.evaluate(() => ({ decoded: window.__ok, failed: window.__bad })), 'plays and loudest sample after each part', JSON.stringify(heard)); await b.close();
