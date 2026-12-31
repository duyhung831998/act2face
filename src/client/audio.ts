// Real recordings (sources and licences: sounds/CREDITS.md). Each sound has a few takes, and no two plays are quite alike.
const FILES = import.meta.glob<string>('./sounds/*.mp3', { eager: true, query: '?url', import: 'default' });
let ac: AudioContext | null = null, sfxBus: GainNode, musicBus: GainNode;
export const volume = { sfx: 0.8, music: 0.5 };
export function setVolume() { if (!ac) return; sfxBus.gain.setTargetAtTime(volume.sfx * 0.5, ac.currentTime, 0.03); musicBus.gain.setTargetAtTime(volume.music * 0.24, ac.currentTime, 0.1); }
export function unlock() {
  if (ac) { void ac.resume(); return; }
  try {
    ac = new AudioContext(); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -12; lim.ratio.value = 8; lim.connect(ac.destination);
    sfxBus = ac.createGain(); musicBus = ac.createGain();
    sfxBus.gain.value = musicBus.gain.value = 0; sfxBus.connect(lim); musicBus.connect(lim);
    setVolume(); void load(); void reel();
  } catch { ac = null; }
}

// ---------- where a sound comes from ----------
const ear = { x: 0, z: 0, yaw: 0 };
export function listen(x: number, z: number, yaw: number) { ear.x = x; ear.z = z; ear.yaw = yaw; }
interface Out { node: AudioNode; v: number }
/** Left/right follows the direction, far sounds are quieter and duller. */
function at(x: number, z: number, reach = 20): Out | null {
  if (!ac) return null; const dx = x - ear.x, dz = z - ear.z, d = Math.hypot(dx, dz), v = Math.max(0, 1 - d / reach) ** 1.4; if (v < 0.015) return null;
  const side = d < 0.5 ? 0 : -Math.sin(Math.atan2(dx, dz) - ear.yaw) * Math.min(1, d / 2.5) * 0.85, pan = ac.createStereoPanner(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900 + 15000 * v; pan.pan.value = side; lp.connect(pan).connect(sfxBus);
  return { node: lp, v };
}
const here = (): Out | null => (ac ? { node: sfxBus, v: 1 } : null);

const takes = new Map<string, AudioBuffer[]>(), last = new Map<string, number>();
async function fetchClip(url: string): Promise<AudioBuffer> {
  if (url.startsWith('data:')) { const b = atob(url.slice(url.indexOf(',') + 1)), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return ac!.decodeAudioData(a.buffer); }
  return ac!.decodeAudioData(await (await fetch(url)).arrayBuffer());
}
async function load() {
  await Promise.all(Object.entries(FILES).map(async ([path, url]) => {
    const m = /\/([a-z]+)_\d+\.mp3$/.exec(path); if (!m) return;
    try { const b = await fetchClip(url); (takes.get(m[1]) ?? takes.set(m[1], []).get(m[1])!).push(b); } catch { /* one sound less */ }
  }));
  murmur();
}
interface Take { when?: number; rate?: number; vary?: number; start?: number; len?: number }
/** One take of a sound, never the same twice in a row, each time at a slightly different speed. Returns how long it lasts. */
function hit(o: Out | null, name: string, vol = 1, { when = 0, rate = 1, vary = 0.06, start = 0, len = 0 }: Take = {}): number {
  const l = takes.get(name); if (!ac || !o || !l?.length) return 0;
  let i = Math.floor(Math.random() * l.length); if (l.length > 1 && i === last.get(name)) i = (i + 1) % l.length; last.set(name, i);
  const t = ac.currentTime + when, s = ac.createBufferSource(), g = ac.createGain(), r = rate * (1 + (Math.random() * 2 - 1) * vary), d = (len || l[i].duration - start) / r;
  s.buffer = l[i]; s.playbackRate.value = r; g.gain.setValueAtTime(vol * o.v, t); if (len) { g.gain.setValueAtTime(vol * o.v, t + d * 0.7); g.gain.linearRampToValueAtTime(0, t + d); }
  s.connect(g).connect(o.node); s.start(t, start); if (len) s.stop(t + d + 0.02); return d;
}
/** The shop's own hum of voices, heard under everything while people are about. */
let hum: GainNode | null = null;
function murmur() { const b = takes.get('crowd')?.[0]; if (!ac || !b || hum) return; const s = ac.createBufferSource(); hum = ac.createGain(); hum.gain.value = 0; s.buffer = b; s.loop = true; s.connect(hum).connect(sfxBus); s.start(); chatter(busy); }
let busy = false;
export function chatter(on: boolean) { busy = on; if (ac && hum) hum.gain.setTargetAtTime(on ? 0.16 : 0, ac.currentTime, 0.6); }

/** People do not speak, they squeak: a question or a pop at the pitch of whoever it is. */
function chirp(o: Out | null, pitch: number, when = 0, asks = false) { hit(o, asks ? 'ask' : 'pop', 0.5, { when, rate: 0.8 + pitch / 900 }); }
const TING = 0.5;
export const sfx = {
  whistle(x: number, z: number) { hit(at(x, z, 40), 'whistle', 0.8, { when: 0.1 }); },
  push(x: number, z: number, landed: boolean) { const o = at(x, z); hit(o, 'swing', 0.8, { when: 0.06, rate: 0.8 }); if (landed) { hit(o, 'slap', 1, { when: 0.16 }); hit(o, 'gasp', 0.7, { when: 0.2, rate: 1.25, vary: 0.15 }); hit(o, 'thud', 1, { when: 0.46 }); } },
  thud(x: number, z: number, when = 0) { hit(at(x, z), 'thud', 1, { when, vary: 0.12 }); },
  /** Tins and jars hitting the tiles. */
  clack(x: number, z: number, hard = 0.6) { hit(at(x, z), 'clack', 0.1 + 0.3 * hard, { vary: 0.25 }); },
  crash(x: number, z: number) { const o = at(x, z, 26); hit(o, 'thud', 1.1); hit(o, 'crash', 0.55, { when: 0.05, vary: 0.12 }); for (let i = 0; i < 6; i++) hit(o, 'tin', 0.4, { when: 0.12 + Math.random() * 0.7, vary: 0.25 }); },
  slip(x: number, z: number) { const o = at(x, z); hit(o, 'slide', 0.85, { rate: 1.3 }); hit(o, 'boing', 0.6, { when: 0.25 }); hit(o, 'thud', 1.1, { when: 0.42 }); },
  pick(x: number, z: number) { const o = at(x, z, 14); hit(o, 'pop', 0.8); hit(o, 'pop', 0.5, { when: 0.09, rate: 1.4 }); },
  sip(x: number, z: number) { const o = at(x, z, 14); const d = hit(o, 'gulp', 1, { rate: 1.15 }); hit(o, 'burp', 0.7, { when: d + 0.1, rate: 1.1, vary: 0.12 }); },
  hic(x: number, z: number, p = 380) { hit(at(x, z, 16), 'hic', 1.2, { rate: p / 330 }); },
  box(x: number, z: number, on: boolean) { const o = at(x, z, 14); hit(o, 'rustle', 0.6, { when: on ? 0 : 0.05 }); hit(o, 'carton', 1.1, { when: on ? 0.2 : 0, rate: 0.75 }); },
  lamp(x: number, z: number) { const o = at(x, z, 22); hit(o, 'flick', 1); hit(o, 'hum', 0.35, { when: 0.05, rate: 1.3 }); },
  done() { hit(here(), 'done', 0.7, { vary: 0 }); },
  mission() { hit(here(), 'mission', 0.75, { vary: 0 }); },
  caught() { const o = here(); hit(o, 'sad', 0.8, { when: 0.15, vary: 0 }); },
  scold(x: number, z: number) { const o = at(x, z, 26); hit(o, 'gasp', 0.8, { rate: 0.95 }); chirp(o, 160, 0.45, true); hit(here(), 'fall', 0.6, { when: 0.1, vary: 0 }); hit(here(), 'laugh', 0.5, { when: 0.9, vary: 0.03 }); },
  bell() { const o = here(); hit(o, 'bell', 0.75, { vary: 0 }); },
  /** Somebody walked into the room: two soft tings, heard from another tab as well, so nothing here may wait for a drawn frame. */
  ting() { void ac?.resume(); const o = here(); hit(o, 'ding', TING, { vary: 0 }); hit(o, 'ding', TING * 0.85, { when: 0.17, rate: 1.26, vary: 0 }); },
  chime() { hit(here(), 'chime', 0.75, { vary: 0 }); },
  alarm() { const o = here(), d = hit(o, 'alarm', 0.5, { vary: 0 }); hit(o, 'alarm', 0.5, { when: d, vary: 0 }); },
  ask(x: number, z: number, p = 170) { chirp(at(x, z), p, 0.08, true); },
  reply(x: number, z: number, ok: boolean, p = 300) { const o = at(x, z); chirp(o, p, 0.05, !ok); if (!ok) hit(o, 'boing', 0.7, { when: 0.3 }); },
  pass(x: number, z: number) { const o = at(x, z); hit(o, 'swing', 0.8, { when: 0.14, rate: 0.7 }); hit(o, 'cluck', 0.7, { when: 0.26, rate: 1.25, len: 0.7 }); },
  door(x: number, z: number) { const o = at(x, z, 15); hit(o, 'door', 0.9); hit(o, 'creak', 0.4, { when: 0.35 }); },
  curtain(x: number, z: number) { const o = at(x, z, 14); hit(o, 'curtain', 1); hit(o, 'curtain', 1, { when: 1.3 }); },
  escape() { hit(here(), 'escape', 0.75, { vary: 0 }); },
  lights(on: boolean) { const o = here(); hit(o, 'flick', 0.9); hit(o, 'power', 0.7, { when: 0.05, rate: on ? 1.2 : 0.7, vary: 0 }); },
  beep(ok = true) { hit(here(), ok ? 'click' : 'nope', 0.8, { vary: 0.03 }); },
  prompt() { hit(here(), 'ask', 0.8, { vary: 0 }); },
  step(x: number, z: number, run: boolean, wet: boolean) { const o = at(x, z, 9), v = run ? 0.42 : 0.2; hit(o, 'step', v, { vary: 0.14, rate: run ? 1.08 : 0.95 }); if (wet) hit(o, 'wet', v * 0.8, { vary: 0.2 }); },
  /** One noise per kind of mischief, heard from where it happens. */
  mischief(i: number, x: number, z: number) {
    const o = at(x, z, i === 6 ? 60 : 26), many = (name: string, n: number, over: number, vol: number, power = 1) => { for (let k = 0; k < n; k++) { const t = Math.random() ** power * over; hit(o, name, vol * (1 - 0.6 * t / over), { when: t, vary: 0.25 }); } };
    if (i === 0) { hit(o, 'rustle', 0.8); hit(o, 'cluck', 1, { when: 0.12, rate: 1.1 }); }
    if (i === 1) { hit(o, 'splash', 1); many('claw', 14, 1.5, 0.6); hit(o, 'splash', 0.7, { when: 0.5 }); }
    if (i === 2) { hit(o, 'type', 1); hit(o, 'ding', 0.8, { when: 0.5 }); }
    if (i === 3) { hit(o, 'munch', 1); hit(o, 'burp', 1, { when: 0.55, rate: 0.85 }); }
    if (i === 4) { hit(o, 'thud', 1); hit(o, 'ding', 0.8, { when: 0.2 }); }
    if (i === 5) { hit(o, 'flick', 1); hit(o, 'trumpet', 0.9, { when: 0.1, vary: 0 }); }
    if (i === 6) { hit(o, 'crash', 1); hit(o, 'crash', 0.7, { when: 0.3 }); many('tin', 26, 2.4, 0.7, 1.6); hit(here(), 'laugh', 0.35, { when: 1.5, len: 2 }); }
    if (i === 7) hit(o, 'honk', 1);
  },
  work(i: number, x: number, z: number) { const o = at(x, z, 9); hit(o, i === 1 ? 'claw' : i === 2 ? 'type' : i === 3 ? 'munch' : i === 6 ? 'clack' : i === 5 ? 'flick' : 'rustle', 0.45, { vary: 0.15, len: i === 2 || i === 3 ? 0.32 : 0 }); },
};

/** Real loudspeaker voice when the computer has a Vietnamese one. */
export function announce(text: string) {
  sfx.chime();
  try {
    const v = speechSynthesis.getVoices().find((q) => q.lang.toLowerCase().startsWith('vi')); if (!v || volume.sfx < 0.05) return;
    const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.volume = Math.min(1, volume.sfx); u.rate = 1.05; setTimeout(() => speechSynthesis.speak(u), 750);
  } catch { /* no speech here */ }
}

// ---------- music: the shop's lift music, a waddle for the waiting room, polkas once somebody hijacks the speakers ----------
export type Tune = 'off' | 'lobby' | 'shop' | 'party' | 'chase';
let tune: Tune = 'off', track: { t: Tune; s: AudioBufferSourceNode; g: GainNode } | null = null;
const reels = new Map<Tune, AudioBuffer | null>();
export function play(t: Tune) { if (t === tune) return; tune = t; void reel(); }
/** Each tune is fetched the first time it is wanted and goes round without a seam. */
async function reel() {
  if (!ac || track?.t === tune) return;
  if (track) { const o = track; track = null; o.g.gain.setTargetAtTime(0, ac.currentTime, 0.18); o.s.stop(ac.currentTime + 1.2); }
  const t = tune, url = FILES[`./sounds/music-${t}.mp3`]; if (!url) return;
  if (!reels.has(t)) { reels.set(t, null); try { reels.set(t, await fetchClip(url)); } catch { reels.delete(t); return; } }
  const b = reels.get(t); if (!b || tune !== t || track) return;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.loop = true; g.gain.setValueAtTime(0, ac.currentTime); g.gain.linearRampToValueAtTime(t === 'party' || t === 'chase' ? 1.9 : 1.3, ac.currentTime + 0.5); s.connect(g).connect(musicBus); s.start(); track = { t, s, g };
}
