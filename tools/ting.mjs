// "Ting ting" check against `wrangler dev`: the host waits in another tab while people come and go. Needs a real window: xvfb-run -a node tools/ting.mjs [address] [seconds in the background first] [music volume 0-100]
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as join0 } from 'node:path';
const base = process.argv[2] ?? 'http://127.0.0.1:8787', ok = (w, v, x = '') => console.log(v ? 'ok  ' : 'FAIL', w, x), wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Driven over the bare debugging protocol: Playwright makes every tab believe it is in front, which is the very thing to test.
const chrome = spawn('/usr/bin/google-chrome', ['--no-sandbox', '--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--remote-debugging-port=9333', `--user-data-dir=${mkdtempSync(join0(tmpdir(), 'ting-'))}`, 'about:blank'], { stdio: 'ignore' });
const cdp = async (path, method) => { for (let i = 0; ; i++) try { return await (await fetch('http://127.0.0.1:9333/json/' + path, { method })).json(); } catch (e) { if (i > 40) throw e; await wait(250); } };
const tab = (await cdp('list')).find((t) => t.type === 'page'), dev = new WebSocket(tab.webSocketDebuggerUrl), calls = new Map(); let nr = 0; await new Promise((r) => dev.on('open', r));
dev.on('message', (d) => { const m = JSON.parse(String(d)); if (m.method === 'Runtime.exceptionThrown') console.log('PAGEERR', m.params.exceptionDetails.exception?.description); calls.get(m.id)?.(m.result); });
const cmd = (method, params = {}) => new Promise((r) => { calls.set(++nr, r); dev.send(JSON.stringify({ id: nr, method, params })); });
const run = async (f, arg) => (await cmd('Runtime.evaluate', { expression: `(${f})(${JSON.stringify(arg) ?? ''})`, returnByValue: true, awaitPromise: true, userGesture: true })).result?.value;
const p = { evaluate: run, click: (q) => run((q) => document.querySelector(q).click(), q), waitForSelector: async (q) => { for (let i = 0; i < 60 && !(await run((q) => !!document.querySelector(q), q)); i++) await wait(250); } };
await cmd('Runtime.enable'); await cmd('Page.enable');
// The second ting is the only sound played at exactly this speed. What reaches the speakers is recorded by an audio worklet, which goes on when the page is hidden.
const probe = (music) => { if (music !== undefined) localStorage.setItem('caidat', JSON.stringify({ music }));
  window.__loud = []; window.__frames = 0; const raf = requestAnimationFrame; (function f() { window.__frames++; raf(f); })();
  const starts = window.__starts = [], st = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (w, ...r) { starts.push({ at: performance.now(), len: this.buffer.duration, rate: this.playbackRate.value, loop: this.loop, state: this.context.state }); return st.call(this, w, ...r); };
  const con = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...r) { if (to instanceof AudioDestinationNode) { const ac = this.context, me = this, url = URL.createObjectURL(new Blob([`registerProcessor('m',class extends AudioWorkletProcessor{process(i){let p=0;for(const c of i[0])for(const v of c)p=Math.max(p,Math.abs(v));this.m=Math.max(this.m||0,p);this.n=(this.n||0)+1;if(this.n%8===0){this.port.postMessage(this.m);this.m=0}return true}})`], { type: 'text/javascript' })); ac.audioWorklet.addModule(url).then(() => { const n = new AudioWorkletNode(ac, 'm'); n.port.onmessage = (e) => window.__loud.push([performance.now(), e.data]); con.call(me, n); }); } return con.call(this, to, ...r); };
};
await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `(${probe})(${process.argv[4] ?? ''})` }); await cmd('Page.navigate', { url: `${base}/?menu=create` }); await wait(1500); await p.waitForSelector('#pub'); await p.click('#pub'); await p.waitForSelector('#start'); const room = await p.evaluate(() => new URLSearchParams(location.search).get('room')); await wait(2500);
const tings = () => p.evaluate(() => window.__starts.filter((s) => Math.abs(s.rate - 1.26) < 1e-6).map((s) => ({ state: s.state, at: s.at })));
const peak = (from) => p.evaluate((f) => Math.max(0, ...window.__loud.filter((l) => l[0] > f).map((l) => l[1])), from), clock = () => p.evaluate(() => performance.now());
const join = (name, token) => new Promise((r) => { const ws = new WebSocket(`${base.replace('http', 'ws')}/ws/${room}`), o = { ws }; ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', name, token }))); ws.on('message', (d, bin) => { if (!bin) { const m = JSON.parse(String(d)); if (m.t === 'you') { o.token = m.token; r(o); } } }); });
ok('silent when you open the room yourself', !(await tings()).length);
await p.click('#bot'); await wait(400); ok('silent for a computer player', !(await tings()).length);
await cdp('new?about:blank', 'PUT'); await wait(1500);
const f0 = await p.evaluate(() => window.__frames); await wait(1500); ok('the game tab is hidden and draws nothing', await p.evaluate(() => document.hidden) && (await p.evaluate(() => window.__frames)) - f0 < 3);
await wait(Number(process.argv[3] ?? 0) * 1000);
const quiet = await clock(); await wait(1500); const before = await peak(quiet);
const t0 = await clock(), a = await join('Tèo'); await wait(1200); let l = await tings();
ok('rings while hidden, sound running', l.length === 1 && l.every((x) => x.state === 'running'), `${Math.round((l[0]?.at ?? 0) - t0)} ms, peak ${before.toFixed(3)} -> ${(await peak(t0)).toFixed(3)}`);
a.ws.close(); await wait(600); const a2 = await join('Tèo', a.token); await wait(700); ok('a blink of the connection does not ring', (await tings()).length === 1);
a2.ws.close(); await wait(700); ok('leaving does not ring', (await tings()).length === 1);
await wait(4500); await join('Tèo', a.token); await wait(700); ok('coming back later rings again', (await tings()).length === 2);
chrome.kill(); process.exit(0);
