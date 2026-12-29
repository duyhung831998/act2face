// All sounds and music are synthesised, so there is nothing to download.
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
    setVolume(); setInterval(schedule, 60);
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

function tone(o: Out | null, f0: number, f1: number, when: number, len: number, vol: number, type: OscillatorType = 'sine', attack = 0.01) {
  if (!ac || !o) return; const t = ac.currentTime + when, s = ac.createOscillator(), g = ac.createGain();
  s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * o.v), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(g).connect(o.node); s.start(t); s.stop(t + len + 0.02);
}
function noise(o: Out | null, when: number, len: number, vol: number, freq: number, q = 1, type: BiquadFilterType = 'bandpass', end = freq) {
  if (!ac || !o) return; const t = ac.currentTime + when, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(end, t + len); f.Q.value = q;
  g.gain.setValueAtTime(vol * o.v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f).connect(g).connect(o.node); s.start(t, Math.random()); s.stop(t + len + 0.02);
}
/** Cartoon gibberish: a pitched buzz through a moving vowel. */
function babble(o: Out | null, pitch: number, syllables: number, vol: number, when = 0, up = false) {
  if (!ac || !o) return;
  for (let i = 0; i < syllables; i++) {
    const t = ac.currentTime + when + i * 0.12, s = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter(), p = pitch * (0.9 + Math.random() * 0.25) * (up ? 1 + i * 0.09 : 1);
    s.type = 'sawtooth'; s.frequency.setValueAtTime(p, t); s.frequency.linearRampToValueAtTime(p * (Math.random() < 0.5 ? 0.88 : 1.12), t + 0.1); f.type = 'bandpass'; f.Q.value = 4; f.frequency.setValueAtTime(500 + Math.random() * 600, t); f.frequency.linearRampToValueAtTime(700 + Math.random() * 1100, t + 0.09);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * o.v, t + 0.02); g.gain.linearRampToValueAtTime(0.0001, t + 0.11); s.connect(f).connect(g).connect(o.node); s.start(t); s.stop(t + 0.13);
  }
}
export const sfx = {
  whistle(x: number, z: number) { const o = at(x, z, 40); for (let i = 0; i < 9; i++) tone(o, 2300 + (i % 2) * 260, 2380 + (i % 2) * 200, 0.12 + i * 0.045, 0.06, 0.4, 'square'); noise(o, 0.12, 0.42, 0.5, 2600, 3); },
  push(x: number, z: number, hit: boolean) { const o = at(x, z); noise(o, 0.1, 0.16, 0.7, 700); if (hit) { tone(o, 260, 90, 0.17, 0.16, 0.8); this.thud(x, z, 0.46); babble(o, 330, 2, 0.9, 0.14, true); } },
  thud(x: number, z: number, when = 0) { const o = at(x, z); tone(o, 120, 48, when, 0.22, 1); noise(o, when, 0.1, 0.6, 260, 0.7, 'lowpass'); },
  /** Tins and jars hitting the tiles. */
  clack(x: number, z: number) { const o = at(x, z); tone(o, 700 + Math.random() * 900, 420, 0, 0.05, 0.12, 'triangle'); noise(o, 0, 0.05, 0.16, 1800 + Math.random() * 1500); },
  slip(x: number, z: number) { const o = at(x, z); tone(o, 500, 1700, 0, 0.24, 0.3, 'triangle'); this.thud(x, z, 0.3); babble(o, 380, 3, 0.8, 0.05, true); },
  pick(x: number, z: number) { const o = at(x, z, 14); tone(o, 520, 880, 0, 0.09, 0.4, 'triangle'); tone(o, 880, 1320, 0.08, 0.13, 0.35, 'triangle'); },
  sip(x: number, z: number) { const o = at(x, z, 13); noise(o, 0, 0.05, 0.7, 4200, 1.5); for (let i = 0; i < 3; i++) tone(o, 210 + i * 25, 120, 0.2 + i * 0.13, 0.09, 0.5); },
  hic(x: number, z: number, p = 380) { const o = at(x, z, 16); tone(o, p, p * 2.1, 0, 0.09, 0.75, 'sawtooth', 0.005); tone(o, p * 1.6, p * 0.8, 0.1, 0.05, 0.3, 'triangle'); },
  box(x: number, z: number, on: boolean) { const o = at(x, z, 14); noise(o, on ? 0.22 : 0, 0.13, 0.9, 210, 0.8, 'lowpass'); tone(o, 150, 80, on ? 0.22 : 0, 0.1, 0.6); noise(o, on ? 0.02 : 0.05, 0.16, 0.25, 1900, 0.8); },
  lamp(x: number, z: number) { const o = at(x, z, 22); noise(o, 0, 0.03, 0.8, 2600, 2); tone(o, 180, 540, 0.03, 0.5, 0.25, 'sawtooth'); tone(o, 542, 536, 0.3, 0.7, 0.12); },
  done() { const o = here(); [523, 659, 784, 1047].forEach((f, i) => tone(o, f, f, i * 0.08, 0.24, 0.35, 'triangle')); },
  mission() { const o = here(); [659, 784, 988, 1319, 1568].forEach((f, i) => tone(o, f, f, i * 0.07, 0.3, 0.3, 'square')); },
  caught() { const o = here(); [392, 370, 349, 262].forEach((f, i) => tone(o, f, f * 0.97, i * 0.17, i === 3 ? 0.6 : 0.18, 0.4, 'sawtooth')); },
  scold(x: number, z: number) { babble(at(x, z, 26), 250, 11, 1.1); },
  bell() { const o = here(); tone(o, 784, 780, 0, 0.8, 0.45); tone(o, 988, 984, 0.004, 0.6, 0.12); tone(o, 587, 584, 0.4, 1.1, 0.45); },
  chime() { const o = here(); [659, 523, 587, 392].forEach((f, i) => { tone(o, f, f, i * 0.2, 0.7, 0.3); tone(o, f * 2, f * 2, i * 0.2, 0.3, 0.06); }); },
  alarm() { const o = here(); for (let i = 0; i < 4; i++) tone(o, i % 2 ? 740 : 988, i % 2 ? 735 : 980, i * 0.16, 0.15, 0.32, 'square'); },
  ask(x: number, z: number, p = 210) { babble(at(x, z), p, 4, 1, 0.08, true); },
  reply(x: number, z: number, ok: boolean, p = 300) { const o = at(x, z); babble(o, p, ok ? 2 : 4, 0.9, 0.05, !ok); if (!ok) tone(o, 520, 180, 0.3, 0.4, 0.25, 'triangle'); },
  pass(x: number, z: number) { const o = at(x, z); noise(o, 0.16, 0.18, 0.6, 500, 1, 'bandpass', 1900); tone(o, 300, 620, 0.32, 0.12, 0.5, 'triangle'); },
  door(x: number, z: number) { const o = at(x, z, 15); noise(o, 0.05, 0.25, 0.5, 320, 0.8); for (let i = 0; i < 4; i++) noise(o, 0.35 + i * 0.22, 0.08, 0.25 / (i + 1), 260, 0.8); },
  curtain(x: number, z: number) { const o = at(x, z, 14); noise(o, 0, 0.3, 0.5, 2400, 0.8, 'bandpass', 5200); noise(o, 1.3, 0.3, 0.5, 5000, 0.8, 'bandpass', 2400); },
  escape() { const o = here(); [523, 784, 1047].forEach((f, i) => tone(o, f, f * 1.01, i * 0.09, 0.3, 0.35, 'triangle')); },
  lights(on: boolean) { const o = here(); tone(o, on ? 90 : 420, on ? 500 : 40, 0, 0.5, 0.35, 'sawtooth'); noise(o, 0, 0.08, 0.5, 1800); },
  beep(ok = true) { tone(here(), ok ? 880 : 200, ok ? 1100 : 140, 0, 0.12, 0.25, ok ? 'triangle' : 'sawtooth'); },
  prompt() { const o = here(); tone(o, 1175, 1175, 0, 0.08, 0.35, 'square'); tone(o, 1568, 1568, 0.09, 0.12, 0.35, 'square'); },
  step(x: number, z: number, run: boolean, wet: boolean) { const o = at(x, z, 9), v = run ? 0.32 : 0.15; noise(o, 0, 0.05, v, wet ? 1500 : 380 + Math.random() * 90, 0.8); if (wet) noise(o, 0.02, 0.09, v * 0.7, 3200, 1.2); },
  /** One noise per kind of mischief, heard from where it happens. */
  mischief(i: number, x: number, z: number) {
    const o = at(x, z, i === 6 ? 60 : 26);
    if (i === 0) { noise(o, 0, 0.2, 0.7, 240, 0.7); tone(o, 700, 950, 0.1, 0.1, 0.3, 'square'); tone(o, 900, 600, 0.22, 0.16, 0.3, 'square'); }
    if (i === 1) for (let k = 0; k < 16; k++) noise(o, k * 0.055 + Math.random() * 0.03, 0.03, 0.6, 2600 + Math.random() * 1800, 5);
    if (i === 2) for (let k = 0; k < 5; k++) { noise(o, k * 0.11, 0.03, 0.8, 3000, 2); tone(o, 1400, 900, k * 0.11, 0.04, 0.3, 'square'); }
    if (i === 3) { tone(o, 130, 62, 0, 0.55, 0.9, 'sawtooth'); tone(o, 96, 54, 0.05, 0.5, 0.6, 'square'); }
    if (i === 4) { this.thud(x, z); tone(o, 1320, 1320, 0.2, 0.3, 0.3); }
    if (i === 5) { tone(o, 180, 1400, 0, 0.35, 0.35, 'sawtooth'); noise(o, 0.1, 0.3, 0.5, 900, 1, 'bandpass', 4000); }
    if (i === 6) for (let k = 0; k < 46; k++) { const t = 0.1 + Math.random() ** 1.6 * 2.4, f = 900 + Math.random() * 2100; tone(o, f, f * 0.93, t, 0.1 + Math.random() * 0.1, 0.32 * (1 - t / 3), 'triangle', 0.002); noise(o, t, 0.04, 0.45 * (1 - t / 3), f * 1.6, 3); }
  },
  work(i: number, x: number, z: number) { const o = at(x, z, 9); if (i === 2) { noise(o, 0, 0.03, 0.5, 3000, 2); tone(o, 1500, 900, 0, 0.04, 0.2, 'square'); } else if (i === 3) noise(o, 0, 0.08, 0.5, 900 + Math.random() * 500, 1.5); else if (i === 6) { tone(o, 240 + Math.random() * 60, 420, 0, 0.12, 0.2, 'sawtooth'); noise(o, 0, 0.06, 0.3, 2200, 3); } else if (i === 1) noise(o, 0, 0.12, 0.4, 700, 1, 'bandpass', 1800); else if (i === 5) tone(o, 400 + Math.random() * 500, 700, 0, 0.09, 0.2, 'sawtooth'); else noise(o, 0, 0.07, 0.25, 500, 1); },
  mumble(x: number, z: number, seed: number) { babble(at(x, z, 7), 160 + (seed * 47) % 190, 2 + Math.floor(Math.random() * 4), 0.32); },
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
export type Tune = 'off' | 'shop' | 'party' | 'chase';
let tune: Tune = 'off', nextBeat = 0, step = 0;
export function play(t: Tune) { if (t === tune) return; tune = t; step = 0; if (ac) { nextBeat = ac.currentTime + 0.08; musicTone.frequency.setTargetAtTime(t === 'shop' ? 2600 : 9000, ac.currentTime, 0.2); } }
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
  if (!ac || tune === 'off' || ac.state !== 'running') return;
  if (nextBeat < ac.currentTime - 0.3) nextBeat = ac.currentTime + 0.05;
  while (nextBeat < ac.currentTime + 0.2) {
    const t = nextBeat, s = step % 64, bar = Math.floor(s / 16), b = s % 16;
    if (tune === 'shop') {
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
