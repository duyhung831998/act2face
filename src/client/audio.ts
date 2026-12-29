// Real recordings (sources and licences: sounds/CREDITS.md). Each sound has a few takes, and no two plays are quite alike.
const FILES = import.meta.glob<string>('./sounds/*.mp3', { eager: true, query: '?url', import: 'default' });
let ac: AudioContext | null = null, sfxBus: GainNode, musicBus: GainNode, musicTone: BiquadFilterNode, noiseBuf: AudioBuffer;
export const volume = { sfx: 0.8, music: 0.5 };
export function setVolume() { if (!ac) return; sfxBus.gain.setTargetAtTime(volume.sfx * 0.5, ac.currentTime, 0.03); musicBus.gain.setTargetAtTime(volume.music * 0.24, ac.currentTime, 0.1); }
export function unlock() {
  if (ac) { void ac.resume(); return; }
  try {
    ac = new AudioContext(); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -12; lim.ratio.value = 8; lim.connect(ac.destination);
    sfxBus = ac.createGain(); musicBus = ac.createGain(); musicTone = ac.createBiquadFilter(); musicTone.type = 'lowpass'; musicTone.frequency.value = 3200;
    sfxBus.gain.value = musicBus.gain.value = 0; sfxBus.connect(lim); musicTone.connect(musicBus); musicBus.connect(lim);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    setVolume(); setInterval(schedule, 60); void load();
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

/** People muttering: recorded Vietnamese words, sped up into cartoon voices. */
function babble(o: Out | null, pitch: number, syllables: number, vol: number, when = 0, up = false) {
  if ((takes.get('word')?.length ?? 0) < 5) { hit(o, up ? 'ask' : 'pop', vol * 0.5, { when, rate: 0.8 + pitch / 900 }); return; } // too few words would only repeat themselves
  let t = when; for (let i = 0; i < Math.ceil(syllables / 2); i++) t += hit(o, 'word', vol * 0.75, { when: t, rate: (1.05 + (pitch - 150) / 320) * (up ? 1 + i * 0.08 : 1), vary: 0.05 }) * 0.86;
}
export const sfx = {
  whistle(x: number, z: number) { hit(at(x, z, 40), 'whistle', 0.8, { when: 0.1 }); },
  push(x: number, z: number, landed: boolean) { const o = at(x, z); hit(o, 'swing', 0.8, { when: 0.06, rate: 0.8 }); if (landed) { hit(o, 'slap', 1, { when: 0.16 }); hit(o, 'gasp', 0.7, { when: 0.2, rate: 1.25, vary: 0.15 }); hit(o, 'thud', 1, { when: 0.46 }); } },
  thud(x: number, z: number, when = 0) { hit(at(x, z), 'thud', 1, { when, vary: 0.12 }); },
  /** Tins and jars hitting the tiles. */
  clack(x: number, z: number) { hit(at(x, z), 'clack', 0.3, { vary: 0.2 }); },
  slip(x: number, z: number) { const o = at(x, z); hit(o, 'slide', 0.85, { rate: 1.3 }); hit(o, 'boing', 0.6, { when: 0.25 }); hit(o, 'thud', 1.1, { when: 0.42 }); },
  pick(x: number, z: number) { const o = at(x, z, 14); hit(o, 'pop', 0.8); hit(o, 'pop', 0.5, { when: 0.09, rate: 1.4 }); },
  sip(x: number, z: number) { const o = at(x, z, 14); const d = hit(o, 'gulp', 1, { rate: 1.15 }); hit(o, 'burp', 0.7, { when: d + 0.1, rate: 1.1, vary: 0.12 }); },
  hic(x: number, z: number, p = 380) { hit(at(x, z, 16), 'hic', 1.2, { rate: p / 330 }); },
  box(x: number, z: number, on: boolean) { const o = at(x, z, 14); hit(o, 'rustle', 0.6, { when: on ? 0 : 0.05 }); hit(o, 'carton', 1.1, { when: on ? 0.2 : 0, rate: 0.75 }); },
  lamp(x: number, z: number) { const o = at(x, z, 22); hit(o, 'flick', 1); hit(o, 'hum', 0.35, { when: 0.05, rate: 1.3 }); },
  done() { hit(here(), 'done', 0.7, { vary: 0 }); },
  mission() { hit(here(), 'mission', 0.75, { vary: 0 }); },
  caught() { const o = here(); hit(o, 'sad', 0.8, { when: 0.15, vary: 0 }); },
  scold(x: number, z: number) { const o = at(x, z, 26); hit(o, 'gasp', 0.8, { rate: 0.95 }); babble(o, 260, 10, 1, 0.45); hit(here(), 'fall', 0.6, { when: 0.1, vary: 0 }); hit(here(), 'laugh', 0.5, { when: 0.9, vary: 0.03 }); },
  bell() { const o = here(); hit(o, 'bell', 0.75, { vary: 0 }); },
  chime() { hit(here(), 'chime', 0.75, { vary: 0 }); },
  alarm() { const o = here(), d = hit(o, 'alarm', 0.5, { vary: 0 }); hit(o, 'alarm', 0.5, { when: d, vary: 0 }); },
  ask(x: number, z: number, p = 170) { const o = at(x, z); babble(o, p, 4, 1, 0.08, true); },
  reply(x: number, z: number, ok: boolean, p = 300) { const o = at(x, z); babble(o, p, ok ? 2 : 4, 0.95, 0.05, !ok); if (!ok) hit(o, 'boing', 0.7, { when: 0.3 }); },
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
  mumble(x: number, z: number, seed: number) { if (takes.has('word')) babble(at(x, z, 7), 160 + (seed * 47) % 190, 2 + Math.floor(Math.random() * 3), 0.5); },
};

/** Real loudspeaker voice when the computer has a Vietnamese one. */
export function announce(text: string) {
  sfx.chime();
  try {
    const v = speechSynthesis.getVoices().find((q) => q.lang.toLowerCase().startsWith('vi')); if (!v || volume.sfx < 0.05) return;
    const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.volume = Math.min(1, volume.sfx); u.rate = 1.05; setTimeout(() => speechSynthesis.speak(u), 750);
  } catch { /* no speech here */ }
}

// ---------- music: lift-music bossa, or a pounding remix once somebody hijacks the speakers ----------
export type Tune = 'off' | 'lobby' | 'shop' | 'party' | 'chase';
let tune: Tune = 'off', nextBeat = 0, step = 0;
let track: { t: Tune; s: AudioBufferSourceNode; g: GainNode } | null = null, reels = new Map<Tune, AudioBuffer | null>();
export function play(t: Tune) { if (t !== tune) { tune = t; step = 0; if (ac) { nextBeat = ac.currentTime + 0.08; musicTone.frequency.setTargetAtTime(t === 'shop' ? 2600 : 9000, ac.currentTime, 0.2); } } void reel(); }
/** Recorded music where there is some, fetched the first time it is wanted; the little band below plays until then. */
async function reel() {
  if (!ac || track?.t === tune) return;
  if (track) { const o = track; track = null; o.g.gain.setTargetAtTime(0, ac.currentTime, 0.18); o.s.stop(ac.currentTime + 1.2); }
  const t = tune, url = FILES[`./sounds/music-${t}.mp3`]; if (!url) return;
  if (!reels.has(t)) { reels.set(t, null); try { reels.set(t, await fetchClip(url)); } catch { return; } }
  const b = reels.get(t); if (!b || tune !== t || track) return;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.loop = true; g.gain.setValueAtTime(0, ac.currentTime); g.gain.linearRampToValueAtTime(t === 'party' || t === 'chase' ? 1.9 : 1.3, ac.currentTime + 0.5); s.connect(g).connect(musicBus); s.start(); track = { t, s, g };
}
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
function note(m: number, t: number, len: number, vol: number, type: OscillatorType, cut = 3000) {
  const s = ac!.createOscillator(), g = ac!.createGain(), f = ac!.createBiquadFilter(); s.type = type; s.frequency.value = hz(m); f.type = 'lowpass'; f.frequency.value = cut;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f).connect(g).connect(musicTone); s.start(t); s.stop(t + len + 0.02);
}
function drum(kind: 'k' | 'h' | 's' | 'r', t: number, vol: number) {
  const g = ac!.createGain(); g.connect(musicTone);
  if (kind === 'k') { const s = ac!.createOscillator(); s.frequency.setValueAtTime(150, t); s.frequency.exponentialRampToValueAtTime(42, t + 0.12); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24); s.connect(g); s.start(t); s.stop(t + 0.26); return; }
  const s = ac!.createBufferSource(), f = ac!.createBiquadFilter(), len = kind === 'h' ? 0.04 : kind === 'r' ? 0.03 : 0.16; s.buffer = noiseBuf; f.type = kind === 's' ? 'bandpass' : 'highpass'; f.frequency.value = kind === 's' ? 1700 : kind === 'r' ? 2600 : 7000; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f).connect(g); s.start(t, Math.random() * 0.8); s.stop(t + len + 0.02);
}
const CH = [[48, 64, 67, 71, 74], [45, 64, 67, 72, 76], [50, 65, 69, 72, 76], [43, 65, 69, 71, 77]];
const MEL = [76, 0, 0, 74, 71, 0, 67, 0, 72, 0, 0, 71, 69, 0, 64, 0, 77, 0, 0, 76, 74, 0, 69, 0, 74, 0, 71, 0, 67, 0, 0, 0];
const RIFF = [69, 69, 0, 72, 0, 69, 0, 76, 74, 0, 72, 0, 74, 72, 69, 0, 65, 65, 0, 69, 0, 65, 0, 72, 71, 0, 67, 0, 71, 74, 76, 0];
function schedule() {
  if (!ac || tune === 'off' || ac.state !== 'running' || FILES[`./sounds/music-${tune}.mp3`]) return;
  if (nextBeat < ac.currentTime - 0.3) nextBeat = ac.currentTime + 0.05;
  while (nextBeat < ac.currentTime + 0.2) {
    const t = nextBeat, s = step % 64, bar = Math.floor(s / 16), b = s % 16;
    if (tune === 'shop' || tune === 'lobby') {
      const c = CH[bar]; if (b === 0 || b === 6 || b === 8 || b === 14) note(c[0] - (b === 6 || b === 14 ? 5 : 0) + (b === 14 ? 5 : 0), t, 0.32, 0.5, 'triangle', 700);
      if ([0, 3, 6, 10, 12].includes(b)) for (const n of c.slice(1)) note(n, t, 0.2, 0.1, 'triangle', 1800);
      const m = MEL[(Math.floor(s / 2) + (step >= 128 && step % 256 >= 128 ? 16 : 0)) % 32]; if (b % 2 === 0 && m && step % 256 < 192) { note(m, t, 0.42, 0.2, 'sine'); note(m + 12, t, 0.2, 0.035, 'sine'); }
      if (b % 2 === 0) drum('h', t, 0.05); if ([0, 3, 6, 10, 12].includes(b)) drum('r', t, 0.14);
      nextBeat += 60 / 122 / 4 * 1.02;
    } else {
      const fast = tune === 'chase', root = [45, 41, 48, 43][bar];
      if (b % 4 === 0) drum('k', t, 1); if (b % 4 === 2) drum('h', t, 0.28); if (b === 4 || b === 12) drum('s', t, 0.45); if (b % 2) drum('h', t, 0.08);
      if (b % 4 !== 0) note(root - 12 + (b % 4 === 3 ? 12 : 0), t, 0.13, 0.42, 'sawtooth', 600);
      const m = RIFF[(s >> 0) % 32]; if (m) { note(m + (bar > 1 ? -2 + [0, 0, 2, 2][bar] : 0), t, 0.14, 0.17, 'square', 3400); note(m + 12, t, 0.09, 0.05, 'sawtooth', 5000); }
      nextBeat += 60 / (fast ? 146 : 132) / 4;
    }
    step++;
  }
}
