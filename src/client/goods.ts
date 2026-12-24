// Groceries with real shapes and labels. They sit on the shelves until somebody crashes into them.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BOXES, HALF_D, HALF_W } from '../shared/map.ts';
import { canvasTex, FONT, porthole, rnd } from './scene.ts';

type Shape = 'pack' | 'cup' | 'box' | 'gable' | 'bottle' | 'soda' | 'can' | 'jar' | 'rolls' | 'sack' | 'pump' | 'bag' | 'tray' | 'price';
/** Colours of one product: body, cap and label, and a picture for the label. */
export interface Product { shape: Shape; w: number; h: number; d: number; body: string; cap: string; ink: string; text: string; icon: string; round?: boolean }
const P = (shape: Shape, w: number, h: number, d: number, body: string, cap: string, ink: string, text: string, icon: string): Product => ({ shape, w, h, d, body, cap, ink, text, icon });
/** What each aisle sells, in the order of the signs. */
export const AISLES: Product[][] = [
  [P('pack', 0.25, 0.3, 0.13, '#e8483f', '#ffd447', '#fff3c4', 'MÌ CHUA CAY', 'bowl'), P('pack', 0.25, 0.3, 0.13, '#ffb92e', '#e8483f', '#fff8e0', 'MÌ GÀ', 'chick'), P('cup', 0.21, 0.24, 0.21, '#fff6e6', '#ffffff', '#e8483f', 'MÌ LY', 'bowl'), P('box', 0.42, 0.34, 0.3, '#d9a066', '#d9a066', '#b3392f', 'THÙNG MÌ', 'bowl')],
  [P('gable', 0.2, 0.38, 0.2, '#4b8fe8', '#ffffff', '#ffffff', 'SỮA TƯƠI', 'cow'), P('gable', 0.2, 0.38, 0.2, '#ff8fb5', '#ffffff', '#fff1f6', 'SỮA DÂU', 'berry'), P('can', 0.18, 0.2, 0.18, '#e9eef5', '#cfd6df', '#2f66c4', 'SỮA ĐẶC', 'cow'), P('soda', 0.16, 0.34, 0.16, '#fbf6ea', '#37b56b', '#37b56b', 'SỮA CHUA', 'leaf')],
  [P('box', 0.32, 0.28, 0.14, '#7c4bb0', '#7c4bb0', '#ffe9a8', 'BÁNH QUY', 'cookie'), P('bag', 0.29, 0.37, 0.17, '#ffc93c', '#e8483f', '#e8483f', 'KHOAI GIÒN', 'chip'), P('jar', 0.22, 0.28, 0.22, '#ff9ec4', '#e8483f', '#ffffff', 'KẸO DẺO', 'star'), P('bag', 0.27, 0.34, 0.16, '#37b5a6', '#ffd447', '#fff3c4', 'BIM BIM', 'star')],
  [P('rolls', 0.42, 0.36, 0.28, '#ffffff', '#8fc8ff', '#5a8dee', 'GIẤY ÊM', 'cloud'), P('box', 0.32, 0.16, 0.2, '#9fd8c9', '#ffffff', '#2b978b', 'KHĂN GIẤY', 'leaf'), P('rolls', 0.42, 0.36, 0.28, '#ffffff', '#ffb3cd', '#d8659a', 'GIẤY HOA', 'star')],
  [P('bottle', 0.15, 0.42, 0.15, '#a8461c', '#e8483f', '#ffe9a8', 'NƯỚC MẮM', 'fish'), P('bottle', 0.15, 0.4, 0.15, '#3a1d14', '#ffc93c', '#ffd447', 'XÌ DẦU', 'leaf'), P('bottle', 0.14, 0.36, 0.14, '#e03a2a', '#2f9e4f', '#fff8e0', 'TƯƠNG ỚT', 'chili'), P('jar', 0.2, 0.24, 0.2, '#b9562a', '#ffd447', '#fff1cc', 'MẮM TÔM', 'fish')],
  [P('can', 0.135, 0.24, 0.135, '#37b56b', '#cfd6df', '#ffe14d', 'CHANH', 'leaf'), P('can', 0.135, 0.24, 0.135, '#ff8a2e', '#cfd6df', '#fff3c4', 'CAM', 'star'), P('soda', 0.17, 0.43, 0.17, '#5c2a1c', '#e8483f', '#e8483f', 'XÁ XỊ', 'drop'), P('soda', 0.17, 0.43, 0.17, '#8fe0f0', '#5a8dee', '#5a8dee', 'NƯỚC SUỐI', 'drop')],
  [P('sack', 0.38, 0.44, 0.24, '#fff3d9', '#e8483f', '#4e9d3a', 'GẠO THƠM', 'rice'), P('sack', 0.36, 0.4, 0.23, '#f0dcb4', '#4e9d3a', '#c9444b', 'NẾP CÁI', 'rice'), P('jar', 0.21, 0.3, 0.21, '#7fae3c', '#fff3dc', '#fff3dc', 'ĐẬU XANH', 'leaf')],
  [P('pump', 0.17, 0.42, 0.13, '#3b2a5c', '#ffd447', '#ffe9a8', 'BỒ KẾT', 'leaf'), P('pump', 0.17, 0.42, 0.13, '#ffe07a', '#4e9d3a', '#4e9d3a', 'HOA BƯỞI', 'star'), P('pump', 0.17, 0.38, 0.13, '#ff9ec4', '#ffffff', '#ffffff', 'HOA SEN', 'drop'), P('box', 0.26, 0.15, 0.17, '#5fc4b4', '#ffffff', '#ffffff', 'XÀ BÔNG', 'drop')],
];
/** Goods for the other departments. */
export const EXTRA = {
  BEEF: P('tray', 0.32, 0.12, 0.24, '#c0303c', '#fdfdfd', '#fff6e0', 'BÒ MỸ', 'cow'), PORK: P('tray', 0.32, 0.12, 0.24, '#f08a8f', '#2b2f3a', '#ffd447', 'BA CHỈ', 'star'), RIB: P('tray', 0.32, 0.12, 0.24, '#d9535c', '#ffe9a8', '#ffffff', 'SƯỜN', 'star'),
  HAM: P('can', 0.2, 0.17, 0.2, '#d9483b', '#cfd6df', '#ffe9a8', 'THỊT HỘP', 'cow'), PATE: P('can', 0.18, 0.12, 0.18, '#4e9d3a', '#cfd6df', '#fff3c4', 'PA TÊ', 'chick'),
  CAR: P('box', 0.38, 0.3, 0.2, '#e8483f', '#e8483f', '#ffd447', 'XE ĐUA', 'car'), DOLL: P('box', 0.26, 0.42, 0.18, '#ff8fb5', '#ff8fb5', '#fff1f6', 'BÚP BÊ', 'star'), BLOCKS: P('box', 0.36, 0.34, 0.2, '#5a8dee', '#5a8dee', '#ffe14d', 'XẾP HÌNH', 'blocks'), DINO: P('box', 0.34, 0.36, 0.2, '#4e9d3a', '#4e9d3a', '#fff3c4', 'KHỦNG LONG', 'dino'),
  PHONE: P('box', 0.2, 0.3, 0.1, '#22283a', '#22283a', '#e6f1ff', 'DẾ XỊN', 'phone'), SPEAKER: P('box', 0.3, 0.28, 0.24, '#ff9a4d', '#ff9a4d', '#33241f', 'LOA TO', 'note'), EAR: P('box', 0.26, 0.28, 0.14, '#7c5cc4', '#7c5cc4', '#fff3dc', 'TAI NGHE', 'note'),
  GUM: P('box', 0.18, 0.11, 0.12, '#37b5a6', '#37b5a6', '#fff6e0', 'KẸO CAO SU', 'star'), CHOC: P('box', 0.18, 0.11, 0.12, '#6b3a22', '#6b3a22', '#ffd447', 'SÔ CÔ LA', 'cookie'),
};
const ALL = [...AISLES.flat(), ...Object.values(EXTRA)], COLS = 8, ROWS = 7, PRICES = ['9.900đ', '19K', '5K', '99K', '12.500đ', '0,5 TỶ', '3 CÁI 10K', 'GIẢM SỐC'];

function icon(g: CanvasRenderingContext2D, k: string, x: number, y: number, s: number, c: string, bg: string) {
  g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = c; g.strokeStyle = c; g.lineWidth = 0.14; g.lineCap = 'round'; const arc = (a: number, b: number, r: number, f = 0, t = 7) => { g.beginPath(); g.arc(a, b, r, f, t); g.fill(); }, el = (a: number, b: number, rx: number, ry: number, rot = 0) => { g.beginPath(); g.ellipse(a, b, rx, ry, rot, 0, 7); g.fill(); };
  if (k === 'bowl') { arc(0, 0.05, 0.85, 0, Math.PI); g.fillRect(-0.4, 0.75, 0.8, 0.2); for (const i of [-0.35, 0, 0.35]) { g.beginPath(); g.moveTo(i, -0.15); g.quadraticCurveTo(i + 0.2, -0.45, i, -0.7); g.stroke(); } }
  else if (k === 'fish') { el(-0.1, 0, 0.75, 0.42); g.beginPath(); g.moveTo(0.5, 0); g.lineTo(1, -0.45); g.lineTo(1, 0.45); g.fill(); g.fillStyle = bg; arc(-0.5, -0.08, 0.1); }
  else if (k === 'cow') { el(0, 0.05, 0.7, 0.62); el(-0.75, -0.35, 0.3, 0.17, 0.4); el(0.75, -0.35, 0.3, 0.17, -0.4); g.fillStyle = bg; el(0, 0.38, 0.42, 0.24); arc(-0.25, -0.12, 0.1); arc(0.25, -0.12, 0.1); g.fillStyle = c; arc(-0.15, 0.38, 0.07); arc(0.15, 0.38, 0.07); }
  else if (k === 'chick') { arc(0, 0.2, 0.62); arc(0.25, -0.42, 0.4); g.fillStyle = bg; arc(0.36, -0.48, 0.08); }
  else if (k === 'leaf') { g.beginPath(); g.moveTo(-0.7, 0.6); g.quadraticCurveTo(-0.7, -0.7, 0.8, -0.7); g.quadraticCurveTo(0.8, 0.6, -0.7, 0.6); g.fill(); g.strokeStyle = bg; g.beginPath(); g.moveTo(-0.6, 0.5); g.lineTo(0.4, -0.4); g.stroke(); }
  else if (k === 'star') { g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 0.42 : 0.92; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); }
  else if (k === 'cookie') { arc(0, 0, 0.8); g.fillStyle = bg; for (const [a, b] of [[-0.3, -0.3], [0.35, -0.2], [0, 0.3], [-0.45, 0.25], [0.4, 0.4]]) arc(a, b, 0.12); }
  else if (k === 'chip') { el(-0.2, 0, 0.7, 0.45, 0.4); g.fillStyle = bg; el(-0.2, 0, 0.45, 0.25, 0.4); g.fillStyle = c; el(0.4, 0.3, 0.45, 0.3, -0.5); }
  else if (k === 'berry') { g.beginPath(); g.moveTo(-0.65, -0.35); g.quadraticCurveTo(0, -0.8, 0.65, -0.35); g.quadraticCurveTo(0.6, 0.5, 0, 0.9); g.quadraticCurveTo(-0.6, 0.5, -0.65, -0.35); g.fill(); g.fillStyle = bg; for (const [a, b] of [[-0.25, -0.1], [0.25, -0.1], [0, 0.25]]) arc(a, b, 0.07); }
  else if (k === 'chili') { g.lineWidth = 0.38; g.beginPath(); g.moveTo(-0.5, -0.45); g.quadraticCurveTo(-0.2, 0.55, 0.7, 0.5); g.stroke(); }
  else if (k === 'cloud') { arc(-0.4, 0.15, 0.4); arc(0.1, -0.1, 0.52); arc(0.5, 0.2, 0.36); }
  else if (k === 'drop') { g.beginPath(); g.moveTo(0, -0.9); g.quadraticCurveTo(0.75, 0.05, 0.55, 0.45); g.arc(0, 0.35, 0.58, 0.2, Math.PI - 0.2); g.quadraticCurveTo(-0.75, 0.05, 0, -0.9); g.fill(); }
  else if (k === 'rice') for (const [a, b, q] of [[-0.45, 0.1, 0.5], [0, -0.35, 0], [0.45, 0.1, -0.5], [0, 0.45, 0]]) el(a, b, 0.17, 0.4, q);
  else if (k === 'car') { g.beginPath(); g.roundRect(-0.95, -0.1, 1.9, 0.5, 0.18); g.fill(); g.beginPath(); g.moveTo(-0.5, -0.1); g.lineTo(-0.25, -0.55); g.lineTo(0.35, -0.55); g.lineTo(0.6, -0.1); g.fill(); arc(-0.5, 0.42, 0.24); arc(0.5, 0.42, 0.24); g.fillStyle = bg; arc(-0.5, 0.42, 0.1); arc(0.5, 0.42, 0.1); }
  else if (k === 'blocks') { g.fillRect(-0.85, 0.05, 0.8, 0.8); g.fillRect(0.05, 0.05, 0.8, 0.8); g.fillRect(-0.4, -0.85, 0.8, 0.8); }
  else if (k === 'dino') { el(-0.05, 0.25, 0.6, 0.42); el(0.45, -0.45, 0.36, 0.24); g.fillRect(0.12, -0.5, 0.28, 0.7); g.fillRect(-0.4, 0.45, 0.2, 0.45); g.fillRect(0.12, 0.45, 0.2, 0.45); g.beginPath(); g.moveTo(-0.5, 0); g.lineTo(-1.05, 0.5); g.lineTo(-0.4, 0.55); g.fill(); g.fillStyle = bg; arc(0.52, -0.5, 0.06); }
  else if (k === 'phone') { g.beginPath(); g.roundRect(-0.45, -0.9, 0.9, 1.8, 0.16); g.fill(); g.fillStyle = bg; g.fillRect(-0.34, -0.7, 0.68, 1.25); arc(0, 0.72, 0.09); }
  else if (k === 'note') { el(-0.45, 0.55, 0.3, 0.22, -0.3); el(0.45, 0.4, 0.3, 0.22, -0.3); g.fillRect(-0.27, -0.75, 0.13, 1.3); g.fillRect(0.62, -0.9, 0.13, 1.3); g.beginPath(); g.moveTo(-0.27, -0.75); g.lineTo(0.75, -0.95); g.lineTo(0.75, -0.62); g.lineTo(-0.27, -0.42); g.fill(); }
  g.restore();
}
const lum = (h: string) => { const c = new THREE.Color(h).convertLinearToSRGB(); return c.r * 0.3 + c.g * 0.59 + c.b * 0.11; };
const atlas = () => canvasTex(COLS * 256, ROWS * 256, (g) => {
  ALL.forEach((p, i) => {
    const x = (i % COLS) * 256, y = Math.floor(i / COLS) * 256, dark = lum(p.ink) > 0.62 ? (lum(p.body) < 0.6 ? p.body : '#5a2a1c') : '#ffffff'; g.save(); g.beginPath(); g.rect(x, y, 256, 256); g.clip(); g.fillStyle = p.ink; g.fillRect(x, y, 256, 256);
    g.fillStyle = dark; g.globalAlpha = 0.16; g.beginPath(); g.moveTo(x, y + 150); g.quadraticCurveTo(x + 128, y + 90, x + 256, y + 150); g.lineTo(x + 256, y + 256); g.lineTo(x, y + 256); g.fill(); g.globalAlpha = 1; g.fillRect(x, y, 256, 10); g.fillRect(x, y + 246, 256, 10);
    icon(g, p.icon, x + 128, y + 82, 50, dark, p.ink); g.fillStyle = dark; g.textAlign = 'center'; g.textBaseline = 'middle'; const words = p.text.split(' '), lines = words.length > 1 && p.text.length > 6 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [p.text];
    lines.forEach((t, k) => { let s = lines.length > 1 ? 52 : 70; do g.font = `800 ${s}px ${FONT}`; while (g.measureText(t).width > 226 && (s -= 3) > 16); g.fillText(t, x + 128, y + 192 + (k - (lines.length - 1) / 2) * 46); }); g.restore();
  });
  PRICES.forEach((t, i) => { const x = i * 256, y = (ROWS - 1) * 256; g.fillStyle = i % 3 ? '#fffdf5' : '#ffd447'; g.fillRect(x, y, 256, 256); g.fillStyle = '#d8342a'; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = 110; do g.font = `800 ${s}px ${FONT}`; while (g.measureText(t).width > 226 && (s -= 4) > 20); g.save(); g.translate(x + 128, y + 134); g.scale(1, 1.7); g.fillText(t, 0, 0); g.restore(); });
});

// ---------- shapes: unit boxes, standing on y = 0; slot 0 body, 1 label, 2 cap, 3 white ----------
type G = THREE.BufferGeometry;
const part = (g: G, slot: number, uv = false): G => { const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count; if (!uv) q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); q.setAttribute('aSlot', new THREE.BufferAttribute(new Float32Array(n).fill(slot), 1)); return q; };
const lathe = (pts: [number, number][], slot: number, n = 12) => part(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n), slot);
/** Paper label wrapped round a tube, twice, so one always faces you. */
const wrap = (r: number, y0: number, y1: number, r1 = r) => { const g = new THREE.CylinderGeometry(r1, r, y1 - y0, 14, 1, true).translate(0, (y0 + y1) / 2, 0), u = g.attributes.uv; for (let i = 0; i < u.count; i++) { const a = u.getX(i) * 2 + 0.5; u.setX(i, a); } return part(g, 4, true); };
const face = (w: number, h: number, x: number, y: number, z: number, ry = 0) => part(new THREE.PlaneGeometry(w, h).rotateY(ry).translate(x, y, z), 1, true);
const rbox = (w: number, h: number, d: number, y: number, slot: number, r = 0.05, x = 0, z = 0) => part(new RoundedBoxGeometry(w, h, d, 1, r).translate(x, y + h / 2, z), slot);
/** A stuffed bag: fat in the middle, flat at the crimped ends. */
const pillow = (fat: number, crimp: number, wob: number) => { const g = new THREE.BoxGeometry(1, 1, 1, 6, 8, 2).translate(0, 0.5, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) * 2, y = p.getY(i) * 2 - 1, k = Math.max(0.05, (1 - Math.abs(y) ** 5) * (1 - 0.75 * Math.abs(x) ** 4)); p.setZ(i, Math.sign(p.getZ(i)) * k * fat * 0.5); p.setX(i, (x / 2) * (1 - 0.07 * (1 - y * y) + (Math.abs(y) > 0.95 ? 0 : 0) + wob * Math.sin(y * 9) * 0.02)); } g.computeVertexNormals(); void crimp; return g; };
const SHAPES: Record<Shape, () => G[]> = {
  pack: () => { const g = pillow(1, 0.1, 1), f = pillow(1.03, 0, 1).scale(0.76, 0.66, 1).translate(0, 0.17, 0), p = f.attributes.position, u = f.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 0.76 * Math.sign(p.getZ(i)) + 0.5, (p.getY(i) - 0.17) / 0.66); return [part(g, 0), part(f, 1, true), rbox(1.0, 0.07, 0.12, 0, 2, 0.02), rbox(1.0, 0.07, 0.12, 0.93, 2, 0.02)]; },
  bag: () => { const g = pillow(1, 0.1, 2), f = pillow(1.03, 0, 2).scale(0.8, 0.7, 1).translate(0, 0.13, 0), p = f.attributes.position, u = f.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 0.8 * Math.sign(p.getZ(i)) + 0.5, (p.getY(i) - 0.13) / 0.7); return [part(g, 0), part(f, 1, true), rbox(1.0, 0.08, 0.1, 0.92, 2, 0.02)]; },
  sack: () => { const g = pillow(1, 0, 3), f = pillow(1.02, 0, 3).scale(0.66, 0.6, 1).translate(0, 0.16, 0), p = f.attributes.position, u = f.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 0.66 * Math.sign(p.getZ(i)) + 0.5, (p.getY(i) - 0.16) / 0.6); return [part(g.scale(1, 0.94, 1), 0), part(f, 1, true), rbox(0.92, 0.05, 0.16, 0.9, 2, 0.02), rbox(0.92, 0.04, 0.5, 0.8, 2, 0.02).scale(1, 1, 0.8)]; },
  box: () => [rbox(1, 1, 1, 0, 0, 0.035), face(0.9, 0.9, 0, 0.5, 0.504), face(0.9, 0.9, 0, 0.5, -0.504, Math.PI), face(0.8, 0.8, 0.504, 0.5, 0, Math.PI / 2), face(0.8, 0.8, -0.504, 0.5, 0, -Math.PI / 2)],
  gable: () => { const roof = new THREE.CylinderGeometry(0.0, 0.707, 0.3, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 1).translate(0, 0.83, 0); const p = roof.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.9) p.setX(i, Math.sign(p.getX(i) || (i % 2 ? 1 : -1)) * 0.48); roof.computeVertexNormals(); return [rbox(1, 0.7, 1, 0, 0, 0.03), part(roof, 0), rbox(1, 0.1, 0.1, 0.9, 3, 0.02), part(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 12).rotateX(0.9).translate(0, 0.87, 0.3), 2), face(0.94, 0.62, 0, 0.36, 0.504), face(0.94, 0.62, 0, 0.36, -0.504, Math.PI), face(0.94, 0.62, 0.504, 0.36, 0, Math.PI / 2), face(0.94, 0.62, -0.504, 0.36, 0, -Math.PI / 2)]; },
  cup: () => [lathe([[0, 0], [0.34, 0], [0.36, 0.02], [0.47, 0.86], [0.5, 0.88], [0.5, 0.92], [0.47, 0.94]], 0, 14), lathe([[0.485, 0.925], [0.3, 0.96], [0, 0.965]], 2, 14), wrap(0.385, 0.18, 0.78, 0.466)],
  can: () => [lathe([[0, 0.02], [0.4, 0.0], [0.44, 0.02], [0.5, 0.08], [0.5, 0.9], [0.44, 0.97]], 0, 14), lathe([[0.45, 0.965], [0.45, 1], [0.41, 1], [0.4, 0.97], [0, 0.97]], 2, 14), wrap(0.506, 0.1, 0.88)],
  jar: () => [lathe([[0, 0], [0.44, 0.0], [0.5, 0.06], [0.5, 0.66], [0.42, 0.78], [0.4, 0.82]], 0, 14), lathe([[0.44, 0.8], [0.45, 0.82], [0.45, 0.97], [0.42, 1], [0, 1]], 2, 14), wrap(0.506, 0.14, 0.58)],
  bottle: () => [lathe([[0, 0], [0.46, 0.0], [0.5, 0.03], [0.5, 0.55], [0.44, 0.63], [0.23, 0.74], [0.19, 0.8], [0.19, 0.9]], 0, 12), lathe([[0.23, 0.88], [0.24, 0.89], [0.24, 0.99], [0.2, 1], [0, 1]], 2), wrap(0.507, 0.12, 0.5)],
  soda: () => [lathe([[0, 0.02], [0.3, 0.0], [0.46, 0.03], [0.5, 0.09], [0.47, 0.2], [0.47, 0.26], [0.5, 0.3], [0.5, 0.62], [0.42, 0.74], [0.2, 0.86], [0.18, 0.92]], 0, 12), lathe([[0.22, 0.9], [0.23, 0.99], [0.2, 1], [0, 1]], 2), wrap(0.507, 0.31, 0.61)],
  pump: () => [rbox(1, 0.68, 1, 0, 0, 0.16), lathe([[0.3, 0.66], [0.26, 0.74], [0.13, 0.76], [0.09, 0.78], [0.09, 0.9]], 2), rbox(0.36, 0.09, 0.42, 0.9, 2, 0.04), rbox(0.14, 0.07, 0.5, 0.915, 2, 0.03, 0, 0.36), face(0.76, 0.5, 0, 0.35, 0.505), face(0.76, 0.5, 0, 0.35, -0.505, Math.PI)],
  rolls: () => { const o: G[] = []; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) o.push(part(new THREE.CylinderGeometry(0.245, 0.245, 0.92, 14).rotateX(Math.PI / 2).translate(-0.25 + i * 0.5, 0.25 + j * 0.5, 0), 3), part(new THREE.CylinderGeometry(0.08, 0.08, 0.93, 10).rotateX(Math.PI / 2).translate(-0.25 + i * 0.5, 0.25 + j * 0.5, 0), 5)); o.push(rbox(1.0, 0.46, 0.94, 0.27, 2, 0.05), face(0.8, 0.44, 0, 0.5, 0.475), face(0.8, 0.44, 0, 0.5, -0.475, Math.PI)); return o; },
  tray: () => [rbox(1, 0.5, 1, 0, 2, 0.12), rbox(0.86, 0.55, 0.82, 0.35, 0, 0.16), rbox(0.2, 0.12, 0.78, 0.82, 3, 0.05, -0.16), rbox(0.1, 0.12, 0.7, 0.82, 3, 0.05, 0.02), part(new THREE.PlaneGeometry(0.36, 0.5).rotateX(-Math.PI / 2).translate(0.24, 0.955, 0.12), 1, true)],
  price: () => [part(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), 1, true)],
};

interface Item { m: THREE.InstancedMesh; i: number; x: number; y: number; z: number; ry: number; w: number; h: number; d: number; shape: Shape; loose: Loose | null; shake: number; shakeT: number }
interface Loose { p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; t: number; down: boolean; want: THREE.Quaternion; low: number }
const HINTS = BOXES.filter((b) => b.h > 0.5);
export class Goods {
  items: Item[] = []; private list: { p: Product; cell: number; x: number; y: number; z: number; ry: number; k: number }[] = []; private busy = new Set<Item>(); private r = rnd(5);
  private M = new THREE.Matrix4(); private S = new THREE.Vector3(); private V = new THREE.Vector3(); private Q = new THREE.Quaternion(); private UP = new THREE.Vector3(0, 1, 0);
  add(p: Product, x: number, y: number, z: number, ry: number, k = 1) { this.list.push({ p, cell: ALL.indexOf(p), x, y, z, ry, k }); }
  price(x: number, y: number, z: number, ry: number) { this.list.push({ p: P('price', 0.17, 0.085, 1, '#fff', '#fff', '#fff', '', ''), cell: COLS * (ROWS - 1) + Math.floor(this.r() * PRICES.length), x, y, z, ry, k: 1 }); }
  build(scene: THREE.Object3D) {
    const map = atlas(); map.generateMipmaps = true;
    const mat = porthole(new THREE.MeshStandardMaterial({ roughness: 0.5 })), hole = mat.onBeforeCompile;
    mat.onBeforeCompile = (s, r) => {
      hole(s, r); s.uniforms.uAtlas = { value: map };
      s.vertexShader = 'attribute float aSlot, aCell; attribute vec3 aCap; varying vec3 vCap; varying float vSlot, vShade; varying vec2 vCell; flat varying vec2 vOrg;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vCap = aCap; vSlot = aSlot; vCell = uv; vOrg = vec2(mod(aCell, ${COLS}.0), floor(aCell / ${COLS}.0)); vShade = mix(0.58, 1.0, smoothstep(0.0, 0.22, position.y)) * mix(0.72, 1.0, smoothstep(-0.5, 0.35, position.z));`);
      s.fragmentShader = 'uniform sampler2D uAtlas; varying vec3 vCap; varying float vSlot, vShade; varying vec2 vCell; flat varying vec2 vOrg;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        { int k = int(vSlot + 0.5); if (k == 1 || k == 4) { vec2 u = k == 4 ? vec2(fract(vCell.x), vCell.y) : vCell; vec2 g = vCell / vec2(${COLS}.0, ${ROWS}.0); u = clamp(u, 0.012, 0.988); diffuseColor.rgb = textureGrad(uAtlas, vec2((vOrg.x + u.x) / ${COLS}.0, 1.0 - (vOrg.y + 1.0 - u.y) / ${ROWS}.0), dFdx(g), dFdy(g)).rgb; }
          else if (k == 2) diffuseColor.rgb = vCap; else if (k == 3) diffuseColor.rgb = vec3(0.96, 0.95, 0.93); else if (k == 5) diffuseColor.rgb = vec3(0.35, 0.24, 0.16);
          diffuseColor.rgb *= vShade; }`);
    };
    const sets = new Map<string, typeof this.list>(); for (const q of this.list) { const k = `${q.p.shape}|${Math.floor(q.x / 8)}|${Math.floor(q.z / 8)}`; const l = sets.get(k); if (l) l.push(q); else sets.set(k, [q]); }
    const geo = new Map<Shape, G>(), c = new THREE.Color();
    for (const l of sets.values()) {
      const sh = l[0].p.shape; let g0 = geo.get(sh); if (!g0) geo.set(sh, (g0 = mergeGeometries(SHAPES[sh]())!)); const g = new THREE.BufferGeometry(); for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]);
      const cap = new Float32Array(l.length * 3), cell = new Float32Array(l.length), m = new THREE.InstancedMesh(g, mat, l.length);
      l.forEach((q, i) => { c.set(q.p.cap); cap.set([c.r, c.g, c.b], i * 3); cell[i] = q.cell; m.setColorAt(i, c.set(q.p.body)); m.setMatrixAt(i, this.M.compose(this.V.set(q.x, q.y, q.z), this.Q.setFromAxisAngle(this.UP, q.ry), this.S.set(q.p.w * q.k, q.p.h * q.k, q.p.d * q.k))); if (sh !== 'price') this.items.push({ m, i, x: q.x, y: q.y, z: q.z, ry: q.ry, w: q.p.w * q.k, h: q.p.h * q.k, d: q.p.d * q.k, shape: sh, loose: null, shake: 0, shakeT: 0 }); });
      g.setAttribute('aCap', new THREE.InstancedBufferAttribute(cap, 3)); g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 1)); m.receiveShadow = true; m.computeBoundingSphere(); m.boundingSphere!.radius += 1.5; scene.add(m);
    }
    this.list = [];
  }
  /** Something heavy hit the shelves at x, z while moving along dx, dz. */
  knock(x: number, z: number, power: number) {
    const near = this.items.filter((q) => !q.loose && Math.hypot(q.x - x, q.z - z) < 1.7); let left = power > 0.25 ? Math.round(3 + power * 9) : 0;
    for (const q of near) { q.shake = Math.max(q.shake, power * (1 - Math.hypot(q.x - x, q.z - z) / 1.8)); q.shakeT = 0; this.busy.add(q); }
    for (const q of near.filter((q) => Math.hypot(q.x - x, q.z - z) < 0.95).map((q) => [q, Math.random() + Math.abs(q.y - 1.1) * 0.35] as const).sort((a, b) => a[1] - b[1]).map((e) => e[0])) {
      if (left-- <= 0) break; const ox = Math.sin(q.ry), oz = Math.cos(q.ry), f = 1.5 + Math.random() * 1.9; // everything faces its aisle
      q.loose = { p: new THREE.Vector3(q.x, q.y + q.h / 2, q.z), v: new THREE.Vector3(ox * f + (Math.random() - 0.5) * 1.3, 0.6 + Math.random() * 1.6, oz * f + (Math.random() - 0.5) * 1.3), q: new THREE.Quaternion().setFromAxisAngle(this.UP, q.ry), s: new THREE.Vector3(oz * 6 + (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 6, -ox * 6 + (Math.random() - 0.5) * 7), t: -Math.random() * 0.14, down: false, want: new THREE.Quaternion(), low: 0 };
    }
  }
  /** Feet kick whatever lies in the way. Returns how many things just hit the floor. */
  update(dt: number, people: Iterable<{ x: number; z: number; anim: { vx: number; vz: number; speed: number } }>) {
    if (!this.busy.size) return 0; let hits = 0; const h = Math.min(dt, 0.04), M = this.M, S = this.S, V = this.V, Q = this.Q, dirty = new Set<THREE.InstancedMesh>(), who = [...people];
    for (const q of this.busy) {
      const L = q.loose; dirty.add(q.m);
      if (!L) { q.shakeT += dt; const a = q.shake * Math.exp(-q.shakeT * 6) * 0.13; if (a < 0.002) { this.busy.delete(q); q.shake = 0; } const w = a < 0.002 ? 0 : a * Math.sin(q.shakeT * 38 + q.x * 9); q.m.setMatrixAt(q.i, M.compose(V.set(q.x, q.y + Math.abs(w) * 0.12, q.z), Q.setFromAxisAngle(this.UP, q.ry).multiply(Q2.setFromAxisAngle(FWD, w)), S.set(q.w, q.h, q.d))); continue; }
      L.t += dt; if (L.t < 0) continue; let grow = 1;
      if (L.t > 16) { // a shop assistant nobody ever sees puts it back
        const u = L.t - 16; if (u < 0.3) grow = 1 - u / 0.3; else { const k = Math.min(1, (u - 0.3) / 0.35), s = 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2; q.m.setMatrixAt(q.i, M.compose(V.set(q.x, q.y, q.z), Q.setFromAxisAngle(this.UP, q.ry), S.set(q.w * s, q.h * s, q.d * s).max(TINY))); if (k >= 1) { q.loose = null; q.shake = 0; this.busy.delete(q); } continue; }
      }
      const flat = Math.min(q.w, q.d) / 2; for (const a of who) { const dx = L.p.x - a.x, dz = L.p.z - a.z, d = Math.hypot(dx, dz), r = 0.27 + flat; if (d < r && L.p.y < 0.6 && a.anim.speed > 0.25) { const f = 0.7 + a.anim.speed * 0.55; L.v.x = (dx / (d || 1)) * f * 0.6 + a.anim.vx * 0.75; L.v.z = (dz / (d || 1)) * f * 0.6 + a.anim.vz * 0.75; if (L.down && a.anim.speed > 3) { L.down = false; L.v.y = 1.4; L.s.set(L.v.z * 3, (Math.random() - 0.5) * 9, -L.v.x * 3); } } }
      if (!L.down) {
        L.v.y -= 13 * h; L.p.addScaledVector(L.v, h); const w = L.s.length(); if (w > 0.01) L.q.premultiply(Q.setFromAxisAngle(V.copy(L.s).divideScalar(w), w * h)); const up = V.set(0, 1, 0).applyQuaternion(L.q), low = Math.abs(up.y) * q.h / 2 + (1 - Math.abs(up.y)) * flat;
        if (L.p.y < low) { L.p.y = low; if (L.v.y < -1.6) { L.v.y *= -0.34; L.s.multiplyScalar(0.55); L.v.x *= 0.7; L.v.z *= 0.7; hits++; } else { L.down = true; L.v.y = 0; const stand = up.y > 0.8 && q.h < q.w * 1.6; L.low = stand ? q.h / 2 : flat; // settle on a side
          if (stand) L.want.setFromAxisAngle(this.UP, Math.random() * 6.28); else { const y = up.clone().setY(0).normalize(), zz = new THREE.Vector3(0, V.set(0, 0, 1).applyQuaternion(L.q).y < 0 ? -1 : 1, 0), x = new THREE.Vector3().crossVectors(y, zz); L.want.setFromRotationMatrix(M.makeBasis(x, y, zz)); } if (L.want.dot(L.q) < 0) L.want.set(-L.want.x, -L.want.y, -L.want.z, -L.want.w); } }
      } else {
        const sp = Math.hypot(L.v.x, L.v.z), roll = q.shape === 'can' || q.shape === 'bottle' || q.shape === 'soda' || q.shape === 'jar' || q.shape === 'cup'; if (sp > 0.01) { L.p.x += L.v.x * h; L.p.z += L.v.z * h; const k = Math.max(0, 1 - ((roll ? 0.9 : 4) * h) / Math.max(sp, 0.4)); L.v.x *= k; L.v.z *= k; if (roll && L.low < q.h / 2) { Q.setFromAxisAngle(V.set(L.v.z, 0, -L.v.x).normalize(), (sp * h) / flat); L.want.premultiply(Q); L.q.premultiply(Q); if (sp > 0.5) { const y = V.set(0, 1, 0).applyQuaternion(L.want), t = Math.atan2(y.x, y.z) - Math.atan2(L.v.z, -L.v.x); L.want.premultiply(Q.setFromAxisAngle(this.UP, -Math.sin(t) * Math.sign(Math.cos(t) || 1) * h * 5)); } } }
        L.q.slerp(L.want, 1 - Math.exp(-h * 16)); L.p.y += (L.low - L.p.y) * (1 - Math.exp(-h * 18));
      }
      if (L.p.y < 2.9 && L.t > 0.12) for (const b of HINTS) { const m = flat; if (L.p.x > b.x0 - m && L.p.x < b.x1 + m && L.p.z > b.z0 - m && L.p.z < b.z1 + m && L.p.y < b.h) { const l = L.p.x - b.x0 + m, rr = b.x1 + m - L.p.x, u = L.p.z - b.z0 + m, w = b.z1 + m - L.p.z, mn = Math.min(l, rr, u, w), e = Math.min(mn, h * 5); if (mn === l) { L.p.x -= e; L.v.x = -Math.abs(L.v.x) * 0.4; } else if (mn === rr) { L.p.x += e; L.v.x = Math.abs(L.v.x) * 0.4; } else if (mn === u) { L.p.z -= e; L.v.z = -Math.abs(L.v.z) * 0.4; } else { L.p.z += e; L.v.z = Math.abs(L.v.z) * 0.4; } } }
      L.p.x = Math.max(-HALF_W + 0.2, Math.min(HALF_W - 0.2, L.p.x)); L.p.z = Math.max(-HALF_D + 0.2, Math.min(HALF_D - 0.2, L.p.z));
      V.set(0, -q.h / 2, 0).applyQuaternion(L.q).multiplyScalar(grow).add(L.p); q.m.setMatrixAt(q.i, M.compose(V, L.q, S.set(q.w * grow, q.h * grow, q.d * grow).max(TINY)));
    }
    for (const m of dirty) m.instanceMatrix.needsUpdate = true; return hits;
  }
}
const Q2 = new THREE.Quaternion(), FWD = new THREE.Vector3(0, 0, 1), TINY = new THREE.Vector3(1e-3, 1e-3, 1e-3);
