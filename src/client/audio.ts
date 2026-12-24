// All sounds are synthesised, so there is nothing to download.
let ac: AudioContext | null = null, master: GainNode;
export function unlock() {
  if (ac) { void ac.resume(); return; }
  try { ac = new AudioContext(); master = ac.createGain(); master.gain.value = 0.35; master.connect(ac.destination); } catch { ac = null; }
}
function tone(f0: number, f1: number, at: number, len: number, vol: number, type: OscillatorType = 'sine') {
  if (!ac) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.02);
}
function noise(at: number, len: number, vol: number, freq: number, q = 1) {
  if (!ac) return; const t = ac.currentTime + at, b = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol;
  s.connect(f).connect(g).connect(master); s.start(t);
}
export const sfx = {
  whistle(v: number) { for (let i = 0; i < 9; i++) tone(2300 + (i % 2) * 260, 2380 + (i % 2) * 200, 0.12 + i * 0.045, 0.06, 0.4 * v, 'square'); noise(0.12, 0.42, 0.5 * v, 2600, 3); },
  push(v: number) { noise(0.1, 0.16, 0.7 * v, 700); tone(260, 90, 0.17, 0.16, 0.8 * v); tone(120, 60, 0.46, 0.2, 0.7 * v); },
  done() { [523, 659, 784].forEach((f, i) => tone(f, f, i * 0.09, 0.22, 0.35, 'triangle')); },
  caught() { [392, 370, 349, 262].forEach((f, i) => tone(f, f * 0.97, i * 0.17, i === 3 ? 0.6 : 0.18, 0.4, 'sawtooth')); },
  scold() { for (let i = 0; i < 8; i++) tone(230 + Math.random() * 240, 180 + Math.random() * 160, i * 0.13, 0.12, 0.35, 'sawtooth'); },
  bell() { tone(784, 780, 0, 0.7, 0.5); tone(587, 584, 0.38, 1, 0.5); },
  step(v: number) { noise(0, 0.05, v, 420, 0.8); },
};
