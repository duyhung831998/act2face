// What makes each department its own place: wall tiles, menu boards, glass over the counters, wall
// shelves with real goods, neon. Everything here hangs on a wall, a counter or the ceiling, never on
// the floor, so nothing looks solid that people can walk through.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BOXES, CEILING, HALF_D, HALF_W } from '../shared/map.ts';
import { EXTRA, type Goods, type Product } from './goods.ts';

type Look = 'matte' | 'gloss' | 'metal' | 'glow' | 'glass' | 'air';
export interface Kit {
  scene: THREE.Scene; wares: Goods; r: () => number; font: string;
  tex: (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => THREE.CanvasTexture;
  B: (x: number, y: number, z: number, w: number, h: number, d: number, c: string, look?: Look, rad?: number, ry?: number, rz?: number) => void;
  S: (x: number, y: number, z: number, rad: number, c: string, sx?: number, sy?: number, sz?: number, look?: Look) => void;
  C: (x: number, y: number, z: number, top: number, bot: number, h: number, c: string, look?: Look, n?: number, rx?: number, rz?: number) => void;
  geo: (g: THREE.BufferGeometry, x: number, y: number, z: number, rx: number, ry: number, rz: number, c: string, look?: Look, shade?: (x: number, y: number, z: number) => number) => void;
  plane: (t: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry?: number, basic?: boolean, side?: THREE.Side) => THREE.Mesh;
}
type Side = 'N' | 'S' | 'W' | 'E';

export function decorate(k: Kit) {
  const { B, S, C, geo, plane, tex, wares, r, scene, font } = k;
  /** A spot on a wall: u runs along it, out is how far it stands off. */
  const on = (s: Side, u: number, out: number): [number, number, number] => s === 'N' ? [u, -HALF_D + out, 0] : s === 'S' ? [u, HALF_D - out, Math.PI] : s === 'W' ? [-HALF_W + out, u, Math.PI / 2] : [HALF_W - out, u, -Math.PI / 2];
  const wide = (s: Side) => s === 'N' || s === 'S';
  /** Bar along a wall. */
  const bar = (s: Side, u: number, y: number, len: number, h: number, d: number, c: string, look: Look = 'matte', out = d / 2, rad = 0.03) => { const [x, z] = on(s, u, out); wide(s) ? B(x, y, z, len, h, d, c, look, rad) : B(x, y, z, d, h, len, c, look, rad); };
  /** Covering from the floor (or y0) up, with a moulding along the top and posts at the ends. */
  const cover = (s: Side, a: number, b: number, y0: number, y1: number, size: number, rough: number, trim: string, draw: (g: CanvasRenderingContext2D) => void, px = 256) => {
    const t = tex(px, px, draw); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set((b - a) / size, (y1 - y0) / size);
    const [x, z, ry] = on(s, (a + b) / 2, 0.012), m = new THREE.Mesh(new THREE.PlaneGeometry(b - a, y1 - y0), new THREE.MeshStandardMaterial({ map: t, roughness: rough })); m.position.set(x, (y0 + y1) / 2, z); m.rotation.y = ry; m.receiveShadow = true; scene.add(m);
    bar(s, (a + b) / 2, y1 - 0.03, b - a, 0.1, 0.09, trim); if (y0 === 0) bar(s, (a + b) / 2, 0, b - a, 0.14, 0.07, trim);
    for (const e of [a, b]) bar(s, e, 0, 0.16, y1 + 0.1, 0.12, trim);
  };
  const framed = (s: Side, u: number, y: number, w: number, h: number, frame: string, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void, glow = false) => { const W = Math.round(w * 220), H = Math.round(h * 220), t = tex(W, H, (g) => draw(g, W, H)), [x, z, ry] = on(s, u, 0.115); bar(s, u, y - h / 2 - 0.06, w + 0.12, h + 0.12, 0.07, frame, 'matte', 0.07); plane(t, w, h, x, y, z, ry, glow); };
  const say = (g: CanvasRenderingContext2D, t: string, x: number, y: number, s: number, max: number, c: string, align: CanvasTextAlign = 'center') => { g.fillStyle = c; g.textAlign = align; g.textBaseline = 'middle'; do g.font = `800 ${s}px ${font}`; while (g.measureText(t).width > max && (s -= 2) > 8); g.fillText(t, x, y); };
  /** Chalk menu: a title, then goods and prices. */
  const menu = (s: Side, u: number, y: number, w: number, title: string, rows: [string, string][], tint: string) => framed(s, u, y, w, 1.1, '#8a5a36', (g, W, H) => { g.fillStyle = '#2f3b38'; g.fillRect(0, 0, W, H); g.globalAlpha = 0.07; g.fillStyle = '#fff'; for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(r() * W, r() * H, 60, 12, r(), 0, 7); g.fill(); } g.globalAlpha = 1; say(g, title, W / 2, H * 0.17, H * 0.2, W * 0.86, tint); g.fillStyle = tint; g.fillRect(W * 0.08, H * 0.3, W * 0.84, 3); rows.forEach(([a, b], i) => { const yy = H * (0.44 + (i * 0.52) / rows.length); say(g, a, W * 0.08, yy, H * 0.12, W * 0.55, '#fdf6e6', 'left'); say(g, b, W * 0.92, yy, H * 0.12, W * 0.3, '#ffd447', 'right'); }); });
  const poster = (s: Side, u: number, y: number, bg: string, ink: string, big: string, small: string, w = 1.0, h = 1.35) => framed(s, u, y, w, h, '#fff6e0', (g, W, H) => { g.fillStyle = bg; g.fillRect(0, 0, W, H); g.save(); g.translate(W / 2, H * 0.42); g.fillStyle = ink; g.globalAlpha = 0.16; for (let i = 0; i < 12; i++) { g.rotate(Math.PI / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(-W * 0.14, -H); g.lineTo(W * 0.14, -H); g.fill(); } g.restore(); const l = big.split('|'); l.forEach((t, i) => say(g, t, W / 2, H * (0.42 + (i - (l.length - 1) / 2) * 0.23), H * 0.25, W * 0.88, ink)); g.fillStyle = ink; g.fillRect(0, H * 0.82, W, H * 0.18); say(g, small, W / 2, H * 0.915, H * 0.09, W * 0.9, bg); });
  /** Plank on the wall with goods on it. */
  const ledge = (s: Side, a: number, b: number, y: number, wood: string, line: Product[], gap = 0.03) => {
    bar(s, (a + b) / 2, y - 0.06, b - a, 0.06, 0.4, wood, 'matte', 0.2, 0.02); for (const e of [a + 0.25, b - 0.25]) bar(s, e, y - 0.24, 0.05, 0.2, 0.3, wood, 'matte', 0.15, 0.02);
    let u = a + 0.1, n = 0; while (u < b - 0.3) { const p = line[n++ % line.length], c = 2 + Math.floor(r() * 3), u0 = u; for (let i = 0; i < c && u + p.w < b - 0.06; i++, u += p.w + 0.02) { const [x, z, ry] = on(s, u + p.w / 2, 0.1 + p.d / 2 + 0.06); wares.add(p, x, y, z, ry + (r() - 0.5) * 0.12); } const [x, z, ry] = on(s, (u0 + u) / 2, 0.412); wares.price(x, y - 0.075, z, ry); u += 0.1 + gap; }
  };
  const E = EXTRA, at = (kind: string) => BOXES.filter((b) => b.kind === kind);
  /** Curved-looking sneeze guard on steel posts, on the customer's side; from a to b along a counter. */
  const hood = (a: number, b: number, y: number, z: number, d: number, trim: string) => { const w = b - a, x = (a + b) / 2; if (w < 0.5) return; geo(new THREE.BoxGeometry(w, 0.5, 0.02), x, y + 0.25, z + d / 2 - 0.1, -0.28, 0, 0, '#cfeefa', 'glass'); geo(new THREE.BoxGeometry(w, 0.02, d * 0.62), x, y + 0.5, z + d / 2 - 0.17 - d * 0.31, 0, 0, 0, '#cfeefa', 'glass'); B(x, y + 0.485, z + d / 2 - 0.17, w, 0.04, 0.05, trim, 'metal', 0.015); B(x, y + 0.44, z - 0.05, w - 0.1, 0.03, 0.08, '#fff6dc', 'glow', 0.01); for (const e of [a + 0.03, b - 0.03]) B(e, y, z - 0.05, 0.05, 0.5, 0.05, trim, 'metal', 0.015); };
  const tiles = (a: string, line: string, n: number, m: number, odd: string) => (g: CanvasRenderingContext2D) => { g.fillStyle = line; g.fillRect(0, 0, 256, 256); const w = 256 / n, h = 256 / m; for (let j = 0; j < m; j++) for (let i = -1; i < n; i++) { g.fillStyle = (i * 7 + j * 5 + 70) % 11 === 0 ? odd : a; g.beginPath(); g.roundRect((i + (j % 2) / 2) * w + 2, j * h + 2, w - 4, h - 4, 5); g.fill(); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect((i + (j % 2) / 2) * w + 7, j * h + 5, w - 14, 3); } };

  // ---------- butcher ----------
  cover('N', -23.9, -11, 0, 2.3, 1.6, 0.22, '#a8323a', tiles('#fbf1ec', '#dcc3bb', 4, 8, '#f3c9c4')); cover('W', -16.9, -10.3, 0, 2.3, 1.6, 0.22, '#a8323a', tiles('#fbf1ec', '#dcc3bb', 4, 8, '#f3c9c4'));
  menu('N', -21.6, 1.72, 1.7, 'HÔM NAY CÓ', [['Ba chỉ', '99K'], ['Sườn non', '120K'], ['Giò heo', '3 cái 10K']], '#ff9d8a'); menu('N', -14.2, 1.72, 1.7, 'THỊT TƯƠI', [['Bò Mỹ', '0,5 tỷ'], ['Gà ta', '150K'], ['Xúc xích', '9.900đ']], '#ffd447');
  poster('W', -14.9, 1.55, '#c9444b', '#fff3dc', 'THỊT|NGON', 'KHÔNG TIN THÌ THÔI'); ledge('W', -13.4, -10.7, 1.5, '#b9824f', [E.HAM, E.PATE]);
  for (const b of at('meat')) { const w = b.x1 - b.x0, x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2; if (w > 3) { hood(b.x0 + 0.1, x - 0.75, b.h, z, 1.2, '#d9dfe6'); hood(x + 0.75, b.x1 - 0.1, b.h, z, 1.2, '#d9dfe6'); for (let i = 0; i < 4; i++) wares.price(b.x0 + 1 + i * 2.15, b.h - 0.02, z + 0.65, 0); } }
  for (const b of at('freezer')) { const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2; for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const p = [E.BEEF, E.PORK, E.RIB][(i + (s > 0 ? 1 : 0)) % 3]; wares.add(p, x - 1.48 + i * 0.37, b.h - 0.06, z + s * 0.29, s > 0 ? 0 : Math.PI, 1); } }

  // ---------- fish ----------
  const scales = (g: CanvasRenderingContext2D) => { g.fillStyle = '#4fb3d9'; g.fillRect(0, 0, 256, 256); for (let j = 8; j >= -1; j--) for (let i = -1; i < 5; i++) { const x = (i + (j & 1) / 2) * 64 + 32, y = j * 32; g.fillStyle = ['#5fc0e2', '#7fd3ee', '#48a8cf', '#a5e2f3'][(i * 3 + j * 5 + 40) % 4]; g.beginPath(); g.arc(x, y, 33, 0, 7); g.fill(); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3; g.stroke(); } };
  cover('N', -10.4, 2.4, 0, 2.3, 1.7, 0.18, '#2f6fa8', scales); menu('N', -7.4, 1.72, 1.7, 'VỪA CẬP BẾN', [['Cá thu', '85K'], ['Mực ống', '120K'], ['Cua (dữ)', '99K']], '#7fd3ee');
  poster('N', -0.9, 1.6, '#2f7fc9', '#fff6e0', 'TÔM|TƯƠI', 'BIẾT NHẢY', 1.05, 1.25);
  for (const b of at('seafood')) { const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2; hood(b.x0 + 0.1, x - 1, b.h, z, 1.2, '#d9dfe6'); hood(x + 1, b.x1 - 0.1, b.h, z, 1.2, '#d9dfe6'); for (let i = 0; i < 70; i++) { const q = b.x0 + 0.3 + r() * (b.x1 - b.x0 - 0.6); if (Math.abs(q - x) > 0.9) S(q, b.h + 0.04, z + (r() - 0.5) * 0.8, 0.045 + r() * 0.03, '#f4fcff', 1.2, 0.8, 1); } for (let i = 0; i < 4; i++) wares.price(b.x0 + 1 + i * 2, b.h - 0.02, z + 0.65, 0); }
  for (const b of at('ice')) for (let i = 0; i < 60; i++) S(b.x0 + 0.2 + r() * (b.x1 - b.x0 - 0.4), b.h - 0.02, b.z0 + 0.2 + r() * (b.z1 - b.z0 - 0.4), 0.05 + r() * 0.04, '#f4fcff', 1.2, 0.9, 1);
  // a net of floats across the corner of the ceiling
  for (let i = 0; i < 11; i++) { const u = i / 10, x = -9.4 + u * 10.8, y = 4.05 - Math.sin(u * Math.PI * 2 % Math.PI) * 0.45; S(x, y, -14.6, 0.12, i % 2 ? '#ff6b5e' : '#fff6e0', 1, 1, 1, 'air'); if (i < 10) { const x2 = x + 1.08, y2 = 4.05 - Math.sin(((i + 1) / 10) * Math.PI * 2 % Math.PI) * 0.45, l = Math.hypot(1.08, y2 - y); geo(new THREE.CylinderGeometry(0.018, 0.018, l, 5), (x + x2) / 2, (y + y2) / 2, -14.6, 0, 0, Math.PI / 2 + Math.atan2(y2 - y, 1.08), '#d8b483', 'air'); } }

  // ---------- tasting corner ----------
  cover('N', 2.8, 16.3, 0, 2.3, 1.2, 0.4, '#a83a66', (g) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#ffe9ef' : '#f5a9c2'; g.fillRect(i * 64, j * 64, 64, 64); } g.fillStyle = 'rgba(255,255,255,.25)'; for (let i = 0; i < 8; i++) g.fillRect(i * 32, 0, 2, 256); });
  menu('N', 5.9, 1.72, 1.7, 'ĂN THỬ', [['Xúc xích', '0đ'], ['Phô mai', '0đ'], ['Mua thật', 'Mời']], '#ff9ec4'); menu('N', 12.4, 1.72, 1.7, 'NỘI QUY', [['Ăn một miếng', 'Được'], ['Ăn cả đĩa', 'Không'], ['Gói mang về', 'KHÔNG']], '#ffd447');
  for (const b of at('sample')) { const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2; for (const s of [-1, 1]) { const c = x + s * 2.35; hood(c - 0.95, c + 0.95, b.h, z, 1.2, '#ffd447'); }
    // striped awning on the wall above the counter
    for (let i = 0; i < 14; i++) { const q = b.x0 + 0.25 + i * 0.5, c = i % 2 ? '#fff6e0' : '#e0567f'; geo(new THREE.BoxGeometry(0.5, 0.04, 0.95), q, 2.72, -16.55, 0.42, 0, 0, c); geo(new THREE.CylinderGeometry(0.25, 0.25, 0.04, 14, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2), q, 2.53, -16.12, 0, 0, 0, c); } }

  // ---------- sound room ----------
  const foam = (g: CanvasRenderingContext2D) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const q = (i + j) % 2, G = q ? g.createLinearGradient(i * 64, 0, i * 64 + 64, 0) : g.createLinearGradient(0, j * 64, 0, j * 64 + 64); for (let s = 0; s < 4; s++) { G.addColorStop(s / 4, '#6f63b8'); G.addColorStop(s / 4 + 0.125, '#4a3f8c'); G.addColorStop(s / 4 + 0.249, '#352c6b'); } g.fillStyle = G; g.fillRect(i * 64, j * 64, 64, 64); } };
  cover('N', 16.75, 23.9, 0, 3.4, 2.4, 0.95, '#22283a', foam); cover('E', -16.9, -8.35, 0, 3.4, 2.4, 0.95, '#22283a', foam);
  bar('N', 20.3, 3.5, 7, 0.06, 0.06, '#ff5fa8', 'glow'); bar('E', -12.6, 3.5, 8.3, 0.06, 0.06, '#5fd3ff', 'glow'); bar('N', 20.3, 0.16, 7, 0.05, 0.05, '#8f7bff', 'glow');
  framed('N', 19.7, 2.1, 1.5, 0.5, '#22283a', (g, W, H) => { g.fillStyle = '#2a0d14'; g.fillRect(0, 0, W, H); say(g, 'ĐANG PHÁT', W / 2, H * 0.55, H * 0.6, W * 0.88, '#ff5f6b'); }, true);
  [-15.4, -14.2, -10.6].forEach((z, i) => { geo(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 30).rotateZ(Math.PI / 2), HALF_W - 0.06, 2.35, z, 0, 0, 0, ['#ffc93c', '#cfd9e0', '#22283a'][i], 'gloss'); geo(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 20).rotateZ(Math.PI / 2), HALF_W - 0.07, 2.35, z, 0, 0, 0, ['#e8483f', '#5a8dee', '#ff9ec4'][i], 'gloss'); });
  for (const [x, z] of [[18.2, -13.4], [21.2, -13.4], [18.2, -10.2], [21.2, -10.2]]) { C(x, CEILING - 0.34, z, 0.13, 0.17, 0.3, '#22283a', 'matte', 14); C(x, CEILING - 0.37, z, 0.13, 0.13, 0.03, x < 20 ? '#ff5fa8' : '#5fd3ff', 'glow', 14); }

  // ---------- clothes ----------
  cover('W', -7.5, 5, 0, 3.0, 1.5, 0.85, '#6b4fb5', (g) => { g.fillStyle = '#d9c8f2'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#ccb8ec'; for (let i = 0; i < 4; i++) g.fillRect(i * 64, 0, 32, 256); g.fillStyle = '#f3eaff'; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const x = i * 64 + 48 - (j % 2) * 32, y = j * 64 + 32; for (let q = 0; q < 5; q++) { g.beginPath(); g.arc(x + Math.cos(q * 1.257) * 6, y + Math.sin(q * 1.257) * 6, 4.6, 0, 7); g.fill(); } } });
  for (const z of [-6.4, -3.1]) { const [x, zz, ry] = on('W', z, 0.09); bar('W', z, 0.35, 0.95, 2.0, 0.07, '#ffd447', 'gloss', 0.05, 0.03); plane(tex(128, 256, (g) => { const q = g.createLinearGradient(0, 0, 128, 256); q.addColorStop(0, '#e6f4ff'); q.addColorStop(0.45, '#a9c9e6'); q.addColorStop(0.5, '#dff0ff'); q.addColorStop(1, '#8fb0d0'); g.fillStyle = q; g.fillRect(0, 0, 128, 256); }), 0.82, 1.86, x, 1.35, zz, ry); }
  poster('W', -4.75, 1.7, '#7c5cc4', '#ffe9a8', 'MỐT|MỚI', 'MẶC VÀO LÀ KHÁC', 1.15, 1.5);

  // ---------- toys ----------
  cover('W', 5.5, 13.3, 0, 3.3, 3.3, 0.8, '#ff9a4d', (g) => { const q = g.createLinearGradient(0, 0, 0, 512); q.addColorStop(0, '#6cc4f0'); q.addColorStop(0.75, '#cdeffc'); g.fillStyle = q; g.fillRect(0, 0, 512, 512); ['#ff6b5e', '#ff9a4d', '#ffd447', '#8ed16f', '#5a8dee', '#a07be0'].forEach((c, i) => { g.strokeStyle = c; g.lineWidth = 19; g.beginPath(); g.arc(256, 430, 215 - i * 18, Math.PI, 0); g.stroke(); }); g.fillStyle = '#fff'; for (const [x, y, s] of [[70, 110, 1], [430, 70, 0.8], [256, 190, 0.6], [50, 380, 1.2], [462, 385, 1.2]]) for (const [a, b, c] of [[-34, 6, 24], [0, -8, 34], [34, 6, 26]]) { g.beginPath(); g.arc(x + a * s, y + b * s, c * s, 0, 7); g.fill(); } g.fillStyle = '#7ecb62'; g.beginPath(); g.moveTo(0, 440); g.quadraticCurveTo(128, 400, 256, 440); g.quadraticCurveTo(384, 480, 512, 440); g.lineTo(512, 512); g.lineTo(0, 512); g.fill(); }, 512);
  for (const [x, y, z, c, a] of [[-20, 3.9, 9.2, '#ff6b5e', 0.4], [-16.4, 4.0, 7.2, '#ffd447', 2.2], [-15.2, 3.8, 11.8, '#5a8dee', 4]] as [number, number, number, string, number][]) { // toy planes on strings
    const dx = Math.sin(a), dz = Math.cos(a); geo(new THREE.CapsuleGeometry(0.13, 0.5, 4, 12).rotateX(Math.PI / 2), x, y, z, 0, a, 0, c, 'gloss'); geo(new RoundedBoxGeometry(1.15, 0.04, 0.24, 1, 0.02), x + dx * 0.06, y + 0.02, z + dz * 0.06, 0, a, 0, '#fff6e0'); geo(new RoundedBoxGeometry(0.44, 0.035, 0.14, 1, 0.015), x - dx * 0.34, y + 0.05, z - dz * 0.34, 0, a, 0, '#fff6e0'); geo(new RoundedBoxGeometry(0.035, 0.24, 0.16, 1, 0.015), x - dx * 0.34, y + 0.16, z - dz * 0.34, 0, a, 0, c); C(x, y + 0.1, z, 0.006, 0.006, CEILING - y - 0.1, '#fff', 'matte', 4); }
  for (const b of at('toys')) { const x = (b.x0 + b.x1) / 2, L = b.z1 - b.z0; for (let t = 0; t < 3; t++) for (const s of [-1, 1]) { let u = b.z0 + 0.14; for (let n = t * 2 + (s > 0 ? 1 : 0); u < b.z1 - 0.4; n++) { const p = [E.CAR, E.DOLL, E.BLOCKS, E.DINO][n % 4], c = 1 + Math.floor(r() * 2); for (let i = 0; i < c && u + p.w < b.z1 - 0.1; i++, u += p.w + 0.03) wares.add(p, x + s * 0.27, t * 0.6 + 0.08, u + p.w / 2, s * Math.PI / 2 + (r() - 0.5) * 0.15); wares.price(x + s * 0.512, t * 0.6 - 0.002, Math.min(b.z1 - 0.2, u - p.w / 2), s * Math.PI / 2); u += 0.07; } } void L; }

  // ---------- electronics ----------
  cover('E', -7.3, 4.7, 0, 3.4, 2, 0.35, '#1c2a4a', (g) => { g.fillStyle = '#22335c'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#3a559a'; g.lineWidth = 3; for (let i = 0; i < 4; i++) { g.strokeRect(i * 64, 0, 64, 256); } g.strokeStyle = '#5a8dee'; g.lineWidth = 4; for (const p of [[[32, 0], [32, 90], [96, 150], [96, 256]], [[224, 0], [224, 60], [160, 120], [160, 256]]]) { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); } g.fillStyle = '#7fd3ee'; for (const [x, y] of [[32, 90], [96, 150], [224, 60], [160, 120]]) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); } });
  bar('E', -1.3, 3.5, 12, 0.06, 0.06, '#7fd3ee', 'glow'); bar('E', -1.3, 0.2, 12, 0.05, 0.05, '#5a8dee', 'glow');
  for (const b of at('gadget')) { const w = b.x1 - b.x0, d = b.z1 - b.z0, x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, zz = d > w, L = zz ? d : w; for (const s of [-1, 1]) for (let i = 0; i < Math.floor(L / 0.62); i++) { const u = -L / 2 + 0.4 + i * 0.62; wares.price(zz ? x + s * (w / 2 + 0.012) : x + u, 0.805, zz ? z + u : z + s * (d / 2 + 0.012), zz ? (s * Math.PI) / 2 : s > 0 ? 0 : Math.PI); } }
  for (const b of at('washer')) { const z = (b.z0 + b.z1) / 2; for (let i = 0; i < 9; i++) wares.add([E.PHONE, E.SPEAKER, E.EAR][Math.floor(i / 3)], b.x0 + 0.42 + i * 0.52, b.h, z + 0.1, 0); }
  // rings of light over the display tables
  for (const [x, z, q] of [[18.8, -4.8, 1.1], [19.4, 0.6, 1.1], [13.2, 1.4, 1.1], [14.2, -3.2, 1.5]]) { geo(new THREE.TorusGeometry(q, 0.045, 8, 40).rotateX(Math.PI / 2), x, 3.75, z, 0, 0, 0, '#cfeaff', 'glow'); geo(new THREE.TorusGeometry(q, 0.07, 8, 40).rotateX(Math.PI / 2), x, 3.83, z, 0, 0, 0, '#39466b', 'air'); for (let i = 0; i < 3; i++) C(x + Math.cos(i * 2.09) * q, 3.85, z + Math.sin(i * 2.09) * q, 0.01, 0.01, CEILING - 3.85, '#39466b', 'matte', 4); }

  // ---------- fruit market ----------
  for (const b of at('stall')) { const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, w = b.x1 - b.x0, d = b.z1 - b.z0, zz = d > w, L = zz ? d : w; for (const s of [-1, 1]) { const o = (zz ? w : d) / 2; for (let i = 0; i < 3; i++) { const u = -L / 2 + ((i + 0.5) * L) / 3, px = zz ? x + s * (o - 0.02) : x + u, pz = zz ? z + u : z + s * (o - 0.02); for (let q = 0; q < 2; q++) zz ? B(px, 0.1 + q * 0.24, pz, 0.05, 0.17, L / 3 - 0.08, q ? '#d9a066' : '#c98d57', 'matte', 0.02) : B(px, 0.1 + q * 0.24, pz, L / 3 - 0.08, 0.17, 0.05, q ? '#d9a066' : '#c98d57', 'matte', 0.02);
      const sx = zz ? x + s * (o - 0.1) : x + u, sz = zz ? z + u : z + s * (o - 0.1), ry = zz ? (s * Math.PI) / 2 : s > 0 ? 0 : Math.PI; C(sx, 0.75, sz, 0.012, 0.012, 0.5, '#8a5a36', 'matte', 5); fruitTag(sx, 1.25, sz, ry, i + (s > 0 ? 0 : 3)); } } }
  function fruitTag(x: number, y: number, z: number, ry: number, i: number) { const [t, p] = [['CAM', '5K'], ['TÁO', '19K'], ['ỔI', '9K'], ['XOÀI', '25K'], ['NHO', '99K'], ['ĐÀO', '12K']][i % 6]; void t; const m = (tags[i % 6] ??= tex(200, 120, (g) => { g.fillStyle = '#33453b'; g.beginPath(); g.roundRect(3, 3, 194, 114, 16); g.fill(); g.strokeStyle = '#d9a066'; g.lineWidth = 7; g.stroke(); say(g, 'CHỈ', 100, 32, 30, 170, '#fdf6e6'); say(g, p, 100, 78, 62, 170, '#ffd447'); })); plane(m, 0.34, 0.2, x + Math.sin(ry) * 0.02, y, z + Math.cos(ry) * 0.02, ry, false, THREE.DoubleSide); }
  // melons round the foot of the pile, inside its own footprint
  for (const b of at('pile')) { const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2; for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; geo(new THREE.SphereGeometry(0.21, 20, 14).scale(1.18, 0.95, 0.95), x + Math.cos(a) * 0.86, 0.58, z + Math.sin(a) * 0.86, 0, -a + Math.PI / 2, 0, '#4fa84a', 'gloss', (px, py, pz) => (Math.sin(Math.atan2(py - 0.58, (pz - z - Math.sin(a) * 0.86) * Math.cos(a) - (px - x - Math.cos(a) * 0.86) * -Math.sin(a) + 1e-4) * 6) > 0.1 ? 0.45 : 1.05)); } }
  // vines along the ropes over the market
  for (const z of [4.1, 10.8]) for (let i = 0; i < 40; i++) { const u = i / 39, x = 7 + u * 12.2, y = 3.95 - Math.abs(Math.sin(u * Math.PI * 3)) * 0.38; geo(new THREE.SphereGeometry(0.13, 7, 5).scale(1.25, 0.35, 0.7), x, y, z + (r() - 0.5) * 0.14, r() * 0.9, r() * 6, r() * 0.8 - 0.4, i % 3 ? '#5fae4a' : '#8ed16f', 'air'); if (i % 8 === 4) S(x, y - 0.14, z, 0.09, i % 16 === 4 ? '#ff8a3c' : '#ffd447', 1, 1, 1, 'air'); }

  // ---------- tills, lockers, front wall ----------
  for (const b of at('cashier')) { const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2; for (let i = 0; i < 4; i++) wares.add([E.GUM, E.CHOC][i % 2], x - 0.33 + i * 0.22, b.h, b.z0 + 0.16, Math.PI); B(x - b.x1 + b.x0 + (b.x1 - b.x0) / 2 + 0.01, 0.12, z, 0.03, 0.1, 2.3, '#e8483f', 'gloss', 0.01); }
  poster('S', -20.8, 1.7, '#2b978b', '#fff6e0', 'VUI|LÒNG', 'ĐỪNG XÔ NHAU'); poster('S', -7.4, 1.95, '#e8483f', '#ffe14d', 'SALE|99%', 'CHỈ TRONG MƠ', 1.2, 1.5); poster('S', -1.4, 1.95, '#5a8dee', '#fff6e0', 'MẤT ĐỒ?', 'HỎI BẢO VỆ', 1.3, 1.1); poster('S', 7.4, 1.8, '#ff9a4d', '#fff6e0', 'GIỎ|ĐÂY!', 'LẤY RỒI NHỚ TRẢ');
}
const tags: THREE.Texture[] = [];
