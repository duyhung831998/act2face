import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { decorate } from './decor.ts';
import { AISLES, Goods, fruit } from './goods.ts';
import { LAMPS } from './light.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BOXES, CEILING, DOORS, EXIT, HALF_D, HALF_W, PIT, SHELF_H, STATIONS, WET, ZONES, type Box } from '../shared/map.ts';

/** Screen-space porthole: things between the camera and you dissolve around your character. */
export const hole = { uHole: { value: new THREE.Vector4(0, 0, 0, 0) } }; // x, y, radius in pixels; w = distance to you
/** The shelf the camera is backed into (x0, z0, x1, z1): its near stretch goes completely, instead of filling the lens. */
export const inside = { uBox: { value: new THREE.Vector4(0, 0, 0, 0) }, uIn: { value: 0 } };
export function porthole<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (s) => {
    s.uniforms.uHole = hole.uHole; s.uniforms.uBox = inside.uBox; s.uniforms.uIn = inside.uIn;
    s.vertexShader = 'varying vec3 vPH;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 ph = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        ph = instanceMatrix * ph;
      #endif
      vPH = (modelMatrix * ph).xyz; }`);
    s.fragmentShader = 'uniform vec4 uHole, uBox; uniform float uIn; varying vec3 vPH;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (uHole.z > 0.0) { // things melt away, more so the nearer they are to the lens
        float open = (1.0 - smoothstep(0.72, 1.0, distance(gl_FragCoord.xy, uHole.xy) / uHole.z)) * (1.0 - smoothstep(uHole.w - 0.5, uHole.w - 0.2, 1.0 / gl_FragCoord.w));
        if (uIn > 0.0 && vPH.y > 0.005 && vPH.x > uBox.x && vPH.z > uBox.y && vPH.x < uBox.z && vPH.z < uBox.w) open = max(open, min(1.0, uIn * 1.05) * (1.0 - smoothstep(4.6, 5.6, distance(vPH.xz, cameraPosition.xz))));
        float grain = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
        if (open > grain) discard;
      }`);
  };
  return m;
}
export const FONT = '"Baloo 2", system-ui, sans-serif';
export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
export function rnd(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }
export const PAL = ['#ff6b5e', '#ffc93c', '#37c5b4', '#5a8dee', '#ff9ec4', '#8ed16f', '#a07be0', '#ff9a4d', '#fff6e0', '#d9483b'];

type Look = 'matte' | 'gloss' | 'metal' | 'glow' | 'glass' | 'air';
/** Collects still objects and welds them into a few big meshes, so a full shop stays cheap to draw. */
export class Batch {
  private sets = new Map<string, THREE.BufferGeometry[]>();
  private c = new THREE.Color();
  add(g: THREE.BufferGeometry, color: string, look: Look = 'matte', shade?: (x: number, y: number, z: number) => number) {
    const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv');
    const n = q.attributes.position.count, a = new Float32Array(n * 3); this.c.set(color);
    const p = q.attributes.position; for (let i = 0; i < n; i++) { const k = shade ? shade(p.getX(i), p.getY(i), p.getZ(i)) : 1; a[i * 3] = this.c.r * k; a[i * 3 + 1] = this.c.g * k; a[i * 3 + 2] = this.c.b * k; }
    q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.computeBoundingBox();
    const b = q.boundingBox!, k = `${look}|${Math.floor((b.min.x + b.max.x) / 2 / 12)}|${Math.floor((b.min.z + b.max.z) / 2 / 12)}`;
    const s = this.sets.get(k); if (s) s.push(q); else this.sets.set(k, [q]);
  }
  build(scene: THREE.Object3D) {
    const std = (o: THREE.MeshStandardMaterialParameters) => porthole(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
    const mats: Record<Look, THREE.Material> = { matte: std({ roughness: 0.78 }), air: std({ roughness: 0.78 }), gloss: std({ roughness: 0.28 }), metal: std({ roughness: 0.32, metalness: 0.35 }), glow: porthole(new THREE.MeshBasicMaterial({ vertexColors: true })), glass: std({ roughness: 0.08, transparent: true, opacity: 0.3, depthWrite: false }) };
    for (const [k, gs] of this.sets) {
      const look = k.split('|')[0] as Look, m = new THREE.Mesh(mergeGeometries(gs)!, mats[look]);
      m.castShadow = look !== 'glow' && look !== 'air' && look !== 'glass'; m.receiveShadow = look !== 'glow'; if (look === 'glass') m.renderOrder = 2;
      m.matrixAutoUpdate = false; scene.add(m);
    }
    this.sets.clear();
  }
}

export const LIGHT = { sky: 1.15, sun: 2.5, room: 0.45 };
export function buildScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#bfe4f2');
  const hemi = new THREE.HemisphereLight('#fff4e2', '#c08a6a', LIGHT.sky); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0d6', LIGHT.sun);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 2, far: 44 });
  scene.add(sun, sun.target);

  const batch = new Batch(), r = rnd(11);
  const eu = new THREE.Euler(), mx = new THREE.Matrix4(), qu = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  const place = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(mx.compose(new THREE.Vector3(x, y, z), qu.setFromEuler(eu.set(rx, ry, rz)), one));
  /** Box standing on y. */
  const B = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, look: Look = 'matte', rad = 0.05, ry = 0, rz = 0) =>
    batch.add(place(new RoundedBoxGeometry(w, h, d, 1, Math.min(rad, w / 2.02, h / 2.02, d / 2.02)), x, y + h / 2, z, 0, ry, rz), c, look);
  const S = (x: number, y: number, z: number, rad: number, c: string, sx = 1, sy = 1, sz = 1, look: Look = 'gloss') => batch.add(place(new THREE.SphereGeometry(rad, 14, 10).scale(sx, sy, sz), x, y, z), c, look);
  const C = (x: number, y: number, z: number, top: number, bot: number, h: number, c: string, look: Look = 'matte', n = 18, rx = 0, rz = 0) => batch.add(place(new THREE.CylinderGeometry(top, bot, h, n), x, y + h / 2, z, rx, 0, rz), c, look);
  const plane = (t: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry = 0, basic = false, side: THREE.Side = THREE.FrontSide) => {
    const o = { map: t, transparent: true, side };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), porthole(basic ? new THREE.MeshBasicMaterial(o) : new THREE.MeshStandardMaterial({ ...o, roughness: 0.7 })));
    m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m;
  };
  const text = (t: string, bg: string, fg = '#fff', w = 1024, h = 256, border = true) => canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, h * 0.22); g.fill();
    if (border) { g.lineWidth = h * 0.035; g.strokeStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.roundRect(20, 20, w - 40, h - 40, h * 0.17); g.stroke(); }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let s = h * 0.62; do g.font = `800 ${s}px ${FONT}`; while (g.measureText(t).width > w * 0.87 && (s -= 5) > 20);
    g.fillText(t, w / 2, h * 0.55);
  });
  /** Hanging board readable from both sides. */
  const hang = (t: string, x: number, z: number, w: number, bg: string, ry = 0, y = 3.55, fg = '#fff') => {
    const tx = text(t, bg, fg);
    for (const s of [0, Math.PI]) plane(tx, w, w / 4, x + Math.sin(ry + s) * 0.03, y, z + Math.cos(ry + s) * 0.03, ry + s);
    for (const s of [-1, 1]) C(x + Math.cos(ry) * s * w * 0.36, y + w / 8 - 0.02, z - Math.sin(ry) * s * w * 0.36, 0.012, 0.012, CEILING - y - w / 8, '#8b8f99', 'metal', 6);
  };

  // ---------- shell ----------
  const tileTex = (a: string, b: string, line: string) => { const t = canvasTex(256, 256, (g) => {
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? a : b; g.fillRect(i * 128, j * 128, 128, 128); }
    g.strokeStyle = line; g.lineWidth = 3; g.strokeRect(0, 0, 128, 128); g.strokeRect(128, 128, 128, 128);
  }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const shade = (hex: string, k: number) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
  const floorAt = (x0: number, x1: number, z0: number, z1: number, y: number, t: THREE.Texture, rough: number, scale = 2) => {
    t.repeat.set((x1 - x0) / scale, (z1 - z0) / scale);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, roughness: rough }));
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); m.receiveShadow = true; scene.add(m); return m;
  };
  floorAt(-HALF_W, HALF_W, -HALF_D, HALF_D, 0, tileTex('#faeed9', '#f3e0c3', 'rgba(160,115,70,.14)'), 0.5);
  const woods = canvasTex(256, 256, (g) => { for (let i = 0; i < 4; i++) { g.fillStyle = ['#dcae7c', '#d3a26d', '#e2b888', '#cf9c66'][i]; g.fillRect(0, i * 64, 256, 64); g.fillStyle = 'rgba(90,50,20,.25)'; g.fillRect(0, i * 64, 256, 2); g.fillRect((i * 97) % 256, i * 64, 2, 64); } });
  woods.wrapS = woods.wrapT = THREE.RepeatWrapping;
  const puzzle = canvasTex(256, 256, (g) => { const q = ['#ffd257', '#ff9d8a', '#7fd6c9', '#a9c4ff']; for (let i = 0; i < 4; i++) { g.fillStyle = q[i]; g.fillRect((i % 2) * 128, i >> 1 << 7, 128, 128); } g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.65)'; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc((i % 2) * 128 + 64, (i >> 1) * 128, 16, 0, 7); g.stroke(); g.beginPath(); g.arc((i % 2) * 128, (i >> 1) * 128 + 64, 16, 0, 7); g.stroke(); } });
  puzzle.wrapS = puzzle.wrapT = THREE.RepeatWrapping;
  for (const q of ZONES) floorAt(q.x0, q.x1, q.z0, q.z1, 0.004, q.id === 'taste' ? woods.clone() : q.id === 'toys' ? puzzle.clone() : tileTex(q.floor, shade(q.floor, q.id === 'dry' ? 0.93 : 0.88), 'rgba(255,255,255,.3)'), q.id === 'fish' ? 0.12 : 0.5, q.id === 'tech' ? 3 : q.id === 'clothes' ? 4 : 2);

  const wallTex = canvasTex(64, 256, (g) => { g.fillStyle = '#ffdfae'; g.fillRect(0, 0, 64, 256); g.fillStyle = '#e8483f'; g.fillRect(0, 26, 64, 16); g.fillStyle = '#37b5a6'; g.fillRect(0, 176, 64, 80); g.fillStyle = '#fff4dd'; g.fillRect(0, 168, 64, 9); g.fillStyle = '#2b978b'; g.fillRect(0, 240, 64, 16); });
  const wallM = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.85 });
  const wall = (x: number, z: number, w: number, ry: number, y0 = 0, y1 = CEILING) => { const g = new THREE.PlaneGeometry(w, y1 - y0); if (y0) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, y0 / CEILING + u.getY(i) * (1 - y0 / CEILING)); } const m = new THREE.Mesh(g, wallM); m.position.set(x, (y0 + y1) / 2, z); m.rotation.y = ry; m.receiveShadow = true; scene.add(m); };
  wall(0, -HALF_D, HALF_W * 2, 0); wall(-HALF_W, 0, HALF_D * 2, Math.PI / 2); wall(HALF_W, 0, HALF_D * 2, -Math.PI / 2);
  wall((EXIT.x0 - HALF_W) / 2, HALF_D, EXIT.x0 + HALF_W, Math.PI); wall((EXIT.x1 + HALF_W) / 2, HALF_D, HALF_W - EXIT.x1, Math.PI); wall(EXIT.x, HALF_D, EXIT.x1 - EXIT.x0, Math.PI, 2.7);
  const sky = canvasTex(256, 128, (g) => { const q = g.createLinearGradient(0, 0, 0, 128); q.addColorStop(0, '#8fd3f4'); q.addColorStop(0.62, '#e6f7ff'); q.addColorStop(0.63, '#9bd47a'); q.addColorStop(1, '#7ec262'); g.fillStyle = q; g.fillRect(0, 0, 256, 128); g.fillStyle = '#fff'; for (const [x, y] of [[50, 30], [66, 26], [80, 32], [180, 44], [196, 40]]) { g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill(); } });
  plane(sky, 9, 4.6, EXIT.x, 1.9, HALF_D + 1.6, Math.PI, true);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, HALF_D * 2).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#e9dcc8', roughness: 0.95, emissive: '#6a6052', emissiveIntensity: 0.5 }));
  ceil.position.y = CEILING; scene.add(ceil);
  const lamps: THREE.Mesh[] = [];
  const lampM = new THREE.MeshBasicMaterial({ color: '#fffbee' });
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) { const lx = -20 + i * 8, lz = -14 + j * 7; if (LAMPS.some((q) => Math.hypot(q[0] - lx, q[1] - lz) < 4)) continue; const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.36).rotateX(Math.PI / 2), lampM); m.position.set(-20 + i * 8, CEILING - 0.06, -14 + j * 7); scene.add(m); lamps.push(m); }
  // painted beams break up the ceiling without blocking the view from above
  const beam = new THREE.MeshStandardMaterial({ color: '#cdb795', roughness: 0.9 });
  for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.3, HALF_D * 2).rotateX(Math.PI / 2), beam); m.position.set(-20 + i * 8 + 4, CEILING - 0.04, 0); scene.add(m); }

  plane(text('SIÊU THỊ HÊN XUI', '#e8483f', '#fff3c4'), 6.4, 1.6, 14.5, 3.75, HALF_D - 0.06, Math.PI);
  hang('QUẦY THỊT', -17.4, -12.6, 2.9, '#b7343c'); hang('HẢI SẢN', -4, -13.6, 2.7, '#2f7fc9'); hang('ĂN THỬ MIỄN PHÍ', 9, -13.8, 3.2, '#c94f86'); hang('PHÒNG LOA', 16.6, -12.4, 2.4, '#3f5573', Math.PI / 2, 3.45);
  hang('QUẦN ÁO', -17.4, -3.8, 2.8, '#7c5cc4'); hang('HÀNG KHÔ', -2.4, -1.1, 2.6, '#d9862f', 0, 3.9); hang('ĐIỆN TỬ', 16.6, -0.6, 2.8, '#2b4a86'); hang('ĐỒ CHƠI', -17.6, 9.2, 2.7, '#f08a24', Math.PI / 2); hang('CHỢ HOA QUẢ', 13, 6.4, 3.1, '#4e9d3a');
  hang('THU NGÂN', -2.7, 11.4, 2.8, '#e0a526', 0, 3.4); plane(text('GỬI ĐỒ', '#2b978b'), 2.4, 0.6, -13, 2.75, HALF_D - 0.05, Math.PI); plane(text('PHÒNG THỬ ĐỒ', '#7c5cc4'), 2.8, 0.7, -21.96, 3.15, 2, Math.PI / 2); plane(text('BẢO VỆ', '#2c5fae'), 2.0, 0.5, HALF_W - 0.05, 2.9, 12.6, -Math.PI / 2);
  const exitSign = plane(text('LỐI RA', '#3aa657'), 2.8, 0.7, EXIT.x, 2.98, HALF_D - 0.07, Math.PI, true);

  // ---------- goods ----------
  const goods: { g: 'box' | 'ball' | 'cloth'; x: number; y: number; z: number; w: number; h: number; d: number; c: string; ry: number }[] = [];
  const gb = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, ry = 0) => goods.push({ g: 'box', x, y: y + h / 2, z, w, h, d, c, ry });
  const gs = (x: number, y: number, z: number, rad: number, c: string, sy = 1, sx = 1) => goods.push({ g: 'ball', x, y, z, w: rad * sx, h: rad * sy, d: rad, c, ry: 0 });
  /** Something on a hanger: thin along its own z. */
  const gc = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, ry = 0) => goods.push({ g: 'cloth', x, y: y + h / 2, z, w, h, d, c, ry });
  const pickC = (a: string[]) => a[Math.floor(r() * a.length)];
  const mid = (b: Box) => [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, b.x1 - b.x0, b.z1 - b.z0] as const;
  let shelfN = 0; const wares = new Goods();
  const DRY = [['#e8483f', '#ffc93c', '#fff6e0'], ['#37c5b4', '#5a8dee', '#fff6e0'], ['#ff9a4d', '#8ed16f', '#ffe9a8'], ['#a07be0', '#ff9ec4', '#fff6e0'], ['#d9483b', '#8c5a34', '#ffd9a0'], ['#5a8dee', '#ffc93c', '#e6f1ff'], ['#8ed16f', '#37c5b4', '#fff6e0'], ['#ff6b5e', '#ff9ec4', '#ffe0d6']];
  const DNAMES = ['MÌ GÓI', 'SỮA', 'BÁNH KẸO', 'GIẤY', 'NƯỚC MẮM', 'NƯỚC NGỌT', 'GẠO', 'DẦU GỘI'];

  for (const b of BOXES) {
    const [x, z, w, d] = mid(b);
    switch (b.kind) {
      case 'shelf': case 'shelfz': {
        const zz = b.kind === 'shelfz', L = zz ? d : w, D = zz ? w : d, set = DRY[shelfN % 8], frame = ['#b97b45', '#a9683c', '#7d8fa6', '#c08c4c'][shelfN % 4], line = AISLES[shelfN % 8], tiers = [0.16, 0.74, 1.3, 1.86, 2.42];
        /** Darker towards the middle and up under the next board, where lamplight cannot reach. */
        const dim = (px: number, py: number, pz: number) => { const v = Math.abs(zz ? px - x : pz - z) / (D / 2); let k = 1; for (let i = 0; i < 5; i++) { const y0 = tiers[i], y1 = tiers[i + 1] ?? SHELF_H; if (py >= y0 - 0.02 && py < y1) { const q = (py - y0) / (y1 - y0); k = 0.42 + 0.58 * (1 - q) ** 0.8; } } return Math.min(1, k + (1 - k) * v ** 3); };
        const put = (u: number, y: number, v: number, a: number, h: number, dd: number, c: string, rad = 0.03, look: Look = 'matte', shade?: typeof dim) => { const [bw, bd] = zz ? [dd, a] : [a, dd]; batch.add(place(new RoundedBoxGeometry(bw, h, bd, 1, Math.min(rad, bw / 2.02, h / 2.02, bd / 2.02)), zz ? x + v : x + u, y + h / 2, zz ? z + u : z + v), c, look, shade); };
        put(0, 0, 0, L - 0.04, 0.1, D - 0.1, '#5b4636'); put(0, 0.09, 0, L, 0.07, D, frame); put(0, SHELF_H - 0.1, 0, L + 0.06, 0.1, D + 0.06, frame, 0.04);
        for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const y0 = tiers[i], y1 = tiers[i + 1] ?? SHELF_H - 0.05, g = new THREE.PlaneGeometry(L - 0.1, y1 - y0, 1, 4).rotateY(s > 0 ? 0 : Math.PI); batch.add(place(g, zz ? x + s * 0.035 : x, (y0 + y1) / 2, zz ? z : z + s * 0.035, 0, zz ? Math.PI / 2 : 0), '#ffe7bf', 'matte', dim); }
        for (const s of [-1, 1]) { put(s * (L / 2 - 0.045), 0, 0, 0.09, SHELF_H, D, frame); put(s * (L / 2 + 0.005), 0.35, 0, 0.02, SHELF_H - 0.8, D - 0.22, shade(frame, 0.8), 0.01); }
        for (const y of tiers.slice(1)) put(0, y - 0.05, 0, L - 0.1, 0.05, D - 0.04, '#ffe9c6', 0.01);
        tiers.forEach((y, tier) => { for (const s of [-1, 1]) {
          put(0, y - 0.085, s * (D / 2 - 0.005), L - 0.18, 0.1, 0.03, set[0], 0.012); put(0, y + 0.012, s * (D / 2 - 0.005), L - 0.18, 0.012, 0.034, '#fff3dc', 0.004);
          let u = -L / 2 + 0.17, last = -1; const ry = zz ? (s > 0 ? Math.PI / 2 : -Math.PI / 2) : s > 0 ? 0 : Math.PI;
          while (u < L / 2 - 0.3) {
            let pi = Math.floor(r() * line.length); if (pi === last) pi = (pi + 1) % line.length; last = pi; const p = line[pi], room = (tiers[tier + 1] ?? SHELF_H - 0.1) - y - 0.09, k = Math.min(tier === 4 ? 1.12 : 1.06, room / p.h), gw = p.w * k, n = 2 + Math.floor(r() * 4), u0 = u;
            for (let i = 0; i < n && u + gw < L / 2 - 0.11; i++, u += gw + 0.018) {
              if (r() < 0.045) continue; // somebody bought it
              const v = s * (D / 2 - 0.05 - (p.d * k) / 2 - r() * 0.02), c = u + gw / 2, turn = (r() - 0.5) * 0.12; let y1 = y; const low = p.h * k < room * 0.46 ? 2 : 1;
              for (let q = 0; q < low; q++, y1 += p.h * k) wares.add(p, zz ? x + v : x + c, y1, zz ? z + c : z + v, ry + turn, k);
            }
            if (u > u0 + 0.1) { const c = (u0 + u) / 2, v = s * (D / 2 + 0.012); wares.price(zz ? x + v : x + c, y - 0.078, zz ? z + c : z + v, ry); }
            u += 0.05; if (u + 0.14 > L / 2 - 0.11) break;
          }
        } });
        const t = text(DNAMES[shelfN % 8], set[0]);
        for (const s of [-1, 1]) zz ? plane(t, 1.3, 0.325, x, 3.2, z + s * (d / 2 + 0.01), s > 0 ? 0 : Math.PI) : plane(t, 1.3, 0.325, x + s * (w / 2 + 0.01), 3.2, z, s * Math.PI / 2);
        shelfN++; break;
      }
      case 'meat': case 'seafood': case 'sample': {
        const col = b.kind === 'meat' ? '#c9444b' : b.kind === 'seafood' ? '#3f8fd6' : '#d8659a', zz = d > w;
        B(x, 0, z, w, b.h - 0.08, d, col, 'matte', 0.09); B(x, b.h - 0.08, z, w + 0.08, 0.08, d + 0.08, '#fff3dc', 'gloss', 0.03);
        if (!zz) for (let i = 0; i < Math.round(w / 0.8); i++) B(x - w / 2 + 0.4 + i * 0.8, 0.18, z + d / 2, 0.4, 0.55, 0.03, i % 2 ? '#ffffff' : shade(col, 0.82), 'matte', 0.02);
        if (b.kind === 'meat' && !zz) for (let i = 0; i < 9; i++) { const px = x - w / 2 + 0.5 + i * 0.93; if (Math.abs(px - x) < 0.6) continue; C(px, b.h, z, 0.27, 0.2, 0.04, '#fff8ea', 'gloss'); if (i % 2) { S(px, b.h + 0.13, z, 0.16, '#c46a28', 1.1, 0.8, 1.25); for (const s of [-1, 1]) S(px + s * 0.1, b.h + 0.14, z + 0.16, 0.06, '#b45c20', 1, 1, 1.4); } else for (let k = 0; k < 4; k++) S(px - 0.12 + k * 0.08, b.h + 0.08, z + 0.02 * k, 0.12, k % 2 ? '#e8707a' : '#d14d58', 0.3, 0.7, 1); }
        if (b.kind === 'meat' && zz) for (let i = 0; i < 4; i++) for (let k = 0; k < 5; k++) S(x - 0.3 + k * 0.15, b.h + 0.07, z - 1.3 + i * 0.85, 0.05, i % 2 ? '#c9483a' : '#a93640', 0.9, 0.9, 4.4);
        if (b.kind === 'seafood') { B(x, b.h - 0.02, z, w - 0.4, 0.07, d - 0.3, '#eaf7ff', 'gloss', 0.03); for (let i = 0; i < 9; i++) { const px = x - w / 2 + 0.6 + i * 0.85; if (Math.abs(px - x) < 0.9) continue; S(px, b.h + 0.12, z, 0.13, pickC(['#8fb7d8', '#ff8f7a', '#b8c7d6']), 0.7, 0.55, 2.4); S(px, b.h + 0.12, z - 0.33, 0.1, '#7fa6c6', 0.35, 0.8, 0.7); S(px + 0.05, b.h + 0.15, z + 0.2, 0.022, '#1d1a24'); } }
        if (b.kind === 'sample') for (let i = 0; i < 4; i++) { const px = x - 2.8 + (i > 1 ? i + 3.2 : i * 1.1); C(px, b.h, z, 0.3, 0.12, 0.05, '#fff'); for (let k = 0; k < 6; k++) S(px + Math.cos(k) * 0.14, b.h + 0.11, z + Math.sin(k) * 0.14, 0.07, pickC(PAL)); }
        break;
      }
      case 'block': B(x, 0, z, w, b.h - 0.12, d, '#b07a4b', 'matte', 0.08); B(x, b.h - 0.12, z, w + 0.12, 0.14, d + 0.12, '#e3bd8c', 'matte', 0.04); S(x - 0.4, b.h + 0.13, z, 0.2, '#d14d58', 1.3, 0.7, 1); S(x - 0.4, b.h + 0.14, z, 0.08, '#fff1e6', 1, 1, 2.9); B(x + 0.45, b.h + 0.02, z, 0.3, 0.02, 0.2, '#dfe6ec', 'metal', 0.01, 0.4); B(x + 0.62, b.h + 0.01, z - 0.12, 0.26, 0.05, 0.05, '#5e3a26', 'matte', 0.02, 0.4); break;
      case 'freezer': B(x, 0, z, w, b.h - 0.1, d, '#eef6fb', 'gloss', 0.1); B(x, 0.12, z, w + 0.02, 0.16, d + 0.02, '#4aa3df', 'gloss', 0.04); B(x, b.h - 0.12, z, w - 0.2, 0.08, d - 0.2, '#cfeaf7', 'glow', 0.03); break;
      case 'tank': { B(x, 0, z, w, 0.6, d, '#2f6fa8', 'matte', 0.05); B(x, 0.6, z, w - 0.08, 1.2, d - 0.08, '#7fd3ee', 'glass', 0.02); B(x, 1.8, z, w, 0.1, d, '#2f6fa8', 'matte', 0.03); B(x, 0.6, z, w - 0.1, 0.1, d - 0.1, '#f1dfae'); for (let i = 0; i < 7; i++) S(x + (r() - 0.5) * 0.5, 0.95 + r() * 0.6, z - d / 2 + 0.5 + i * 0.6, 0.11, pickC(['#ff9a4d', '#ffc93c', '#ff6b5e', '#e6f1ff']), 0.5, 0.9, 1.6); for (let i = 0; i < 6; i++) C(x + (r() - 0.5) * 0.6, 0.7, z - d / 2 + 0.5 + i * 0.7, 0.02, 0.07, 0.4 + r() * 0.4, '#4fae6a', 'matte', 6); break; }
      case 'ice': B(x, 0, z, w, 0.7, d, '#5fb0dd', 'matte', 0.1); B(x, 0.62, z, w - 0.1, 0.3, d - 0.1, '#effaff', 'gloss', 0.12); for (let i = 0; i < 6; i++) S(x - 1 + i * 0.4, 0.98, z + (i % 2 ? 0.25 : -0.25), 0.13, pickC(['#8fb7d8', '#ff8f7a', '#c4b5e0']), 2.1, 0.5, 0.7); S(x, 1.05, z, 0.18, '#ff6a4d', 1.4, 0.5, 1); break;
      case 'table': C(x, 0.72, z, 0.6, 0.6, 0.07, '#fff3dc', 'gloss', 26); C(x, 0.03, z, 0.05, 0.05, 0.7, '#8b8f99', 'metal'); C(x, 0, z, 0.3, 0.34, 0.05, '#8b8f99', 'metal'); C(x + 0.2, 0.79, z, 0.05, 0.04, 0.12, pickC(PAL)); C(x - 0.18, 0.79, z + 0.12, 0.14, 0.09, 0.03, '#fff'); S(x - 0.18, 0.85, z + 0.12, 0.06, '#c9483a'); for (let i = 0; i < 3; i++) { const a = i * 2.1 + x, sx = x + Math.cos(a) * 0.62, sz = z + Math.sin(a) * 0.62; C(sx, 0.4, sz, 0.17, 0.17, 0.07, ['#ff9ec4', '#ffc93c', '#8ed16f'][i]); C(sx, 0, sz, 0.03, 0.1, 0.4, '#8b8f99', 'metal', 8); } break;
      case 'wall': B(x, 0, z, w, b.h, d, '#4f6d8f', 'matte', 0.04); B(x, b.h, z, w + 0.06, 0.06, d + 0.06, '#fff3dc', 'matte', 0.02); break;
      case 'console': B(x, 0, z, w, b.h, d, '#33445e', 'matte', 0.08); B(x, b.h, z, w - 0.2, 0.04, d - 0.3, '#1d2333', 'gloss', 0.02); for (let i = 0; i < 8; i++) { C(x - 0.2, b.h + 0.03, z - 0.75 + i * 0.21, 0.05, 0.05, 0.05, PAL[i], 'gloss', 10); B(x + 0.08, b.h + 0.04, z - 0.75 + i * 0.21, 0.24, 0.015, 0.03, '#8b8f99', 'metal', 0.005); B(x + 0.02 + r() * 0.15, b.h + 0.05, z - 0.75 + i * 0.21, 0.04, 0.03, 0.07, '#fff'); } break;
      case 'speaker': B(x, 0, z, w, b.h, d, '#22283a', 'matte', 0.08); break; // cones are animated below
      case 'round': case 'rail': {
        const steel = '#cfd9e0', cols = [PAL[Math.floor(r() * 10)], PAL[Math.floor(r() * 10)], '#fff6e0'];
        if (b.kind === 'round') { C(x, 0, z, 0.4, 0.46, 0.06, steel, 'metal'); C(x, 0, z, 0.03, 0.03, 1.55, steel, 'metal', 8); batch.add(place(new THREE.TorusGeometry(0.55, 0.02, 6, 26).rotateX(Math.PI / 2), x, 1.5, z), steel, 'metal'); for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; gc(x + Math.cos(a) * 0.5, 0.6 + (i % 3) * 0.04, z + Math.sin(a) * 0.5, 0.52, 0.86 - (i % 3) * 0.04, 0.1, cols[i % 3], -a); } S(x, 1.62, z, 0.07, '#ffc93c'); }
        else { B(x, b.h - 0.12, z, w, 0.06, 0.06, steel, 'metal'); for (const s of [-1, 1]) B(x + s * (w / 2 - 0.05), 0, z, 0.07, b.h - 0.08, 0.5, steel, 'metal'); for (let i = 0; i < 22; i++) gc(x - w / 2 + 0.25 + (i * (w - 0.5)) / 21, 0.6 + (i % 4) * 0.05, z, 0.62, 0.98 - (i % 4) * 0.05, 0.1, PAL[(i * 3 + 2) % 10], Math.PI / 2 + (r() - 0.5) * 0.24); }
        break;
      }
      case 'shoes': B(x, 0, z, 0.1, b.h, d, '#f1e6ff', 'matte', 0.02); for (let t = 0; t < 4; t++) { B(x, 0.12 + t * 0.48, z, w, 0.05, d, '#a48ad4', 'matte', 0.02); for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const c = pickC(PAL); gs(x + s * 0.25, 0.23 + t * 0.48, z - d / 2 + 0.3 + i * 0.45, 0.075, c, 0.75, 2); gs(x + s * 0.17, 0.27 + t * 0.48, z - d / 2 + 0.3 + i * 0.45, 0.065, c, 1.1); } } break;
      case 'booth': B(x - w / 2 + 0.05, 0, z, 0.1, b.h, d, '#8f73d1'); B(x, b.h - 0.1, z, w, 0.12, d + 0.08, '#6b4fb5', 'matte', 0.04); for (let i = 0; i < 4; i++) B(x, 0, z - d / 2 + (i * d) / 3, w, b.h, 0.08, '#a48ad4', 'matte', 0.03); break;
      case 'podium': C(x, 0, z, 0.55, 0.62, 0.18, '#fff3dc', 'gloss', 28); C(x, 0.0, z, 0.63, 0.63, 0.05, '#ffc93c', 'gloss', 28); break;
      case 'cans': B(x, 0, z, w, 0.12, d, '#c98d57'); break;
      case 'tvwall': B(x, 0, z, w, 0.5, d, '#2b3550', 'matte', 0.05); B(x + 0.2, 0.5, z, 0.5, 2.5, d, '#39466b', 'matte', 0.03); break;
      case 'tvtower': B(x, 0, z, w, 0.45, d, '#2b3550', 'matte', 0.08); B(x, 0.45, z, w - 0.5, 2.7, d - 0.5, '#39466b'); B(x, 3.1, z, w - 0.2, 0.1, d - 0.2, '#5a8dee', 'glow', 0.03); break;
      case 'gadget': { B(x, 0.05, z, w - 0.25, 0.75, d - 0.25, '#dfe6f2', 'matte', 0.08); B(x, 0.8, z, w, 0.1, d, '#ffffff', 'gloss', 0.05); B(x, 0.74, z, w - 0.05, 0.05, d - 0.05, '#7fd3ee', 'glow', 0.02); const nx = Math.max(2, Math.round(w / 0.55)), nz = Math.max(2, Math.round(d / 0.6)); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const px = x - w / 2 + ((i + 0.5) * w) / nx, pz = z - d / 2 + ((j + 0.5) * d) / nz, c = pickC(['#22283a', '#5a8dee', '#ff9ec4', '#37c5b4']); if ((i + j) % 3 === 0) { gb(px, 0.9, pz, 0.36, 0.03, 0.26, '#8b8f99'); gb(px, 0.93, pz - 0.12, 0.36, 0.25, 0.03, c); } else { gb(px, 0.9, pz, 0.12, 0.05, 0.1, '#fff'); gb(px, 0.94, pz, 0.13, 0.22, 0.03, c); } } break; }
      case 'washer': for (let i = 0; i < 5; i++) { const px = x - w / 2 + 0.5 + i; B(px, 0, z, 0.94, b.h, d, '#f4f8fb', 'gloss', 0.07); batch.add(place(new THREE.TorusGeometry(0.27, 0.05, 8, 24), px, 0.5, z + d / 2 + 0.01), '#8b98a8', 'metal'); batch.add(place(new THREE.CircleGeometry(0.25, 24), px, 0.5, z + d / 2 + 0.012), '#33506e', 'gloss'); B(px - 0.2, 0.93, z + d / 2, 0.3, 0.09, 0.03, '#5a8dee', 'glow', 0.01); S(px + 0.25, 0.97, z + d / 2, 0.05, '#ff6b5e'); } break;
      case 'hifi': B(x, 0, z, w, 0.4, d, '#39466b'); for (let i = 0; i < 4; i++) { const h = 1.1 + (i % 3) * 0.4; B(x, 0.4, z - d / 2 + 0.45 + i * 0.9, 0.7, h, 0.7, ['#8c5a34', '#22283a', '#d9483b', '#22283a'][i], 'gloss', 0.05); for (const s of [-1, 1]) for (const [y, q] of [[0.4, 0.22], [0.85, 0.13]]) batch.add(place(new THREE.CylinderGeometry(q, q * 0.8, 0.05, 20).rotateZ(Math.PI / 2), x + s * 0.36, 0.4 + y, z - d / 2 + 0.45 + i * 0.9), '#f4e8cf', 'matte'); } break;
      case 'toys': for (let t = 0; t < 4; t++) { B(x, t * 0.6, z, w, 0.08, d, ['#ff6b5e', '#ffc93c', '#5a8dee', '#8ed16f'][t], 'gloss', 0.03); } for (const s of [-1, 1]) B(x, 0, z + s * (d / 2 - 0.04), w, 1.9, 0.08, '#fff6e0', 'matte', 0.03); break;
      case 'bear': { const c = '#b97a45', l = '#e9bf8d'; S(x, 0.8, z, 0.72, c, 1, 1.05, 0.9, 'matte'); S(x + 0.1, 0.75, z + 0.3, 0.5, l, 0.95, 1, 0.8, 'matte'); S(x, 1.75, z + 0.05, 0.52, c, 1, 0.95, 0.95, 'matte'); S(x + 0.03, 1.63, z + 0.46, 0.22, l, 1.1, 0.8, 0.8, 'matte'); S(x + 0.04, 1.72, z + 0.62, 0.07, '#33241f', 1.2, 0.9, 1); for (const s of [-1, 1]) { S(x + s * 0.38, 2.15, z, 0.19, c, 1, 1, 0.6, 'matte'); S(x + s * 0.2, 1.86, z + 0.47, 0.06, '#1d1a24'); S(x + s * 0.7, 0.95, z + 0.2, 0.25, c, 0.9, 1.5, 0.9, 'matte'); S(x + s * 0.45, 0.24, z + 0.5, 0.26, c, 0.95, 0.9, 1.4, 'matte'); S(x + s * 0.45, 0.24, z + 0.85, 0.16, l, 1, 1, 0.4, 'matte'); } B(x, 1.28, z + 0.42, 0.5, 0.2, 0.14, '#e8483f', 'matte', 0.08); break; }
      case 'castle': for (const [a, q, c, h] of [[-1, -1, '#ff6b5e', 1.7], [1, -1, '#5a8dee', 1.7], [-1, 1, '#ffc93c', 1.45], [1, 1, '#8ed16f', 1.45]] as [number, number, string, number][]) { C(x + a * 0.62, 0, z + q * 0.62, 0.27, 0.27, h, c, 'gloss', 20); C(x + a * 0.62, h, z + q * 0.62, 0.0, 0.36, 0.5, shade(c, 0.85), 'gloss', 20); } B(x, 0, z, 1.4, 1.05, 1.4, '#ffe0a8', 'matte', 0.05); for (const a of [-0.4, 0, 0.4]) for (const s of [-1, 1]) { B(x + a, 1.05, z + s * 0.62, 0.22, 0.2, 0.16, '#ffe0a8'); B(x + s * 0.62, 1.05, z + a, 0.16, 0.2, 0.22, '#ffe0a8'); } B(x, 0, z - 0.7, 0.5, 0.65, 0.06, '#8c5a34', 'matte', 0.2); break;
      case 'stall': case 'pile': {
        const F = [['#ff8a3c', 0.12, 1], ['#e8433f', 0.12, 0.95], ['#8ed16f', 0.13, 1], ['#ffd447', 0.11, 1.3], ['#7c4bb0', 0.09, 1], ['#ff6f91', 0.12, 1]] as [string, number, number][];
        if (b.kind === 'stall') {
          const zz = d > w; B(x, 0, z, w - 0.1, 0.62, d - 0.1, '#b9824f', 'matte', 0.04); const n = 3; for (let i = 0; i < n; i++) { const px = zz ? x : x - w / 2 + ((i + 0.5) * w) / n, pz = zz ? z - d / 2 + ((i + 0.5) * d) / n : z, f = F[Math.floor(r() * 6)], cw = zz ? w : w / n, cd = zz ? d / n : d; B(px, 0.6, pz, cw - 0.05, 0.2, cd - 0.05, '#dcae7c', 'matte', 0.03); for (let k = 0; k < 26; k++) { const fx = px + (r() - 0.5) * (cw - 0.36), fy = 0.82 + (k > 15 ? 0.13 : 0) + r() * 0.03, fz = pz + (r() - 0.5) * (cd - 0.36); wares.add(fruit(f[1], r() < 0.12 ? '#8ed16f' : f[0], f[2]), fx, fy - f[1] * f[2], fz, zz ? (fx < x ? -Math.PI / 2 : Math.PI / 2) : fz < z ? Math.PI : 0); } }
          for (const [a, q] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) C(x + a * (w / 2 - 0.08), 0, z + q * (d / 2 - 0.08), 0.035, 0.035, 2.35, '#fff3dc', 'matte', 8);
          const stripes = zz ? 7 : 7, c1 = pickC(['#e8483f', '#4e9d3a', '#ff9a4d']); for (let i = 0; i < stripes; i++) { const o = ((i + 0.5) / stripes - 0.5) * ((zz ? d : w) + 0.4), sz = ((zz ? d : w) + 0.4) / stripes; for (const s of [-1, 1]) zz ? B(x + s * 0.38, 2.33, z + o, 0.86, 0.05, sz, i % 2 ? '#fff6e0' : c1, 'matte', 0.01, 0, -s * 0.32) : batch.add(place(new THREE.BoxGeometry(sz, 0.05, 0.86), x + o, 2.35, z + s * 0.38, s * 0.32, 0, 0), i % 2 ? '#fff6e0' : c1); }
        } else { C(x, 0, z, 1.05, 1.1, 0.4, '#b9824f', 'matte', 28); for (let l = 0; l < 4; l++) { const R = 0.82 - l * 0.24, n = Math.max(3, Math.round(R * 14)); for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + l; S(x + Math.cos(a) * R, 0.55 + l * 0.27, z + Math.sin(a) * R, 0.2, l % 2 ? '#4e9d3a' : '#5fb548', 1, 1, 1); } } S(x, 1.62, z, 0.2, '#ffc93c', 0.9, 1.3, 0.9); for (let i = 0; i < 6; i++) batch.add(place(new THREE.ConeGeometry(0.05, 0.3, 5).translate(0, 0.15, 0).rotateZ(0.5).rotateY(i), x, 1.82, z), '#4e9d3a'); }
        break;
      }
      case 'cashier': B(x, 0, z, w, b.h, d, '#ffb63d', 'matte', 0.09); B(x, b.h, z - 0.25, w - 0.25, 0.04, d - 0.8, '#3a3f4d', 'matte', 0.02); B(x, b.h, z + 0.85, 0.45, 0.35, 0.35, '#f5f1e6', 'matte', 0.05); B(x, b.h + 0.3, z + 0.7, 0.4, 0.28, 0.05, '#7fd3ee', 'glow', 0.02); B(x, 0.35, z + 1.31, 0.7, 0.3, 0.02, '#e8483f'); C(x + 0.42, b.h, z - 1.1, 0.02, 0.02, 0.62, '#cfd9e0', 'metal', 8); S(x + 0.42, b.h + 0.68, z - 1.1, 0.08, '#8ed16f', 1, 1, 1, 'glow'); for (let i = 0; i < 4; i++) gb(x + (r() - 0.5) * 0.3, b.h + 0.04, z - 0.95 + i * 0.35, 0.2, 0.12 + r() * 0.16, 0.18, pickC(PAL), r()); break;
      case 'locker': for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) { const c = ['#37b5a6', '#ffc93c', '#ff8a6b'][(i + j) % 3]; if (i === 3 && j === 1) { B(x, 0.7, z + 0.2, 0.96, 0.68, 0.5, '#5a3a2a'); continue; } B(x - w / 2 + 0.5 + i, j * 0.7, z, 0.96, 0.68, d, c, 'matte', 0.05); S(x - w / 2 + 0.85 + i, j * 0.7 + 0.35, z - d / 2 - 0.01, 0.035, '#fff'); } break;
      case 'desk': B(x, 0, z, w, 0.85, d, '#2c5fae', 'matte', 0.06); B(x, 0.85, z, w + 0.1, 0.08, d + 0.1, '#e3bd8c', 'matte', 0.03); for (const o of [-1, 0, 1]) { B(x + 0.25, 0.93, z + o * 0.9, 0.12, 0.2, 0.2, '#22283a'); B(x + 0.2, 1.05, z + o * 0.9, 0.08, 0.6, 0.82, '#22283a', 'gloss', 0.03); } C(x - 0.3, 0.93, z + 0.45, 0.06, 0.05, 0.13, '#fff'); S(x - 0.3, 0.98, z - 0.5, 0.14, '#ff9ec4', 1, 0.45, 1); break;
      case 'gumball': C(x, 0, z, 0.2, 0.3, 0.75, '#e8483f', 'gloss'); S(x, 1.08, z, 0.38, '#dff4ff', 1, 1, 1, 'glass'); for (let i = 0; i < 34; i++) { const a = r() * 6.3, q = Math.sqrt(r()) * 0.27; gs(x + Math.cos(a) * q, 0.86 + r() * 0.26, z + Math.sin(a) * q, 0.06, pickC(PAL)); } C(x, 1.42, z, 0.12, 0.24, 0.14, '#e8483f', 'gloss'); break;
      case 'plant': C(x, 0, z, 0.34, 0.24, 0.5, '#e07a4f'); for (let i = 0; i < 11; i++) { const a = i * 2.4; batch.add(place(new THREE.SphereGeometry(0.3, 8, 6).scale(0.35, 1.5, 0.16).translate(0, 0.42, 0).rotateX(0.35 + (i % 3) * 0.22).rotateY(a), x, 0.5, z), i % 2 ? '#4fae6a' : '#3b9159'); } break;
      case 'carts': for (let i = 0; i < 5; i++) { const px = x - w / 2 + 0.6 + i * 0.72; for (const s of [-1, 1]) { B(px, 0.42, z + s * 0.32, 0.9, 0.42, 0.03, '#cfd9e0', 'metal', 0.01); for (const q of [-0.35, 0.35]) S(px + q, 0.07, z + s * 0.28, 0.07, '#33445e', 0.6); } B(px, 0.4, z, 0.9, 0.03, 0.62, '#cfd9e0', 'metal', 0.01); B(px + 0.44, 0.42, z, 0.03, 0.42, 0.62, '#cfd9e0', 'metal', 0.01); B(px - 0.52, 0.92, z, 0.06, 0.06, 0.66, '#e8483f', 'gloss', 0.03); } break;
      case 'sofa': B(x, 0.1, z, w, 0.38, d, '#ff8a6b', 'matte', 0.14); B(x, 0.3, z + 0.42, w, 0.6, 0.34, '#f0745a', 'matte', 0.14); for (const s of [-1, 1]) B(x + s * (w / 2 - 0.14), 0.2, z, 0.3, 0.48, d, '#f0745a', 'matte', 0.13); B(x - 0.6, 0.45, z + 0.1, 0.42, 0.4, 0.16, '#ffc93c', 'matte', 0.08, 0.2, 0.2); break;
      case 'fridge': B(x + 0.1, 0, z, w - 0.2, b.h, d, '#e8483f', 'gloss', 0.06); B(x - 0.42, 0.25, z, 0.06, b.h - 0.5, d - 0.2, '#dff4ff', 'glow', 0.02); for (let t = 0; t < 4; t++) for (let i = 0; i < 6; i++) gb(x - 0.46, 0.35 + t * 0.47, z - 0.62 + i * 0.25, 0.1, 0.32, 0.14, PAL[(t + i * 2) % 10]); break;
    }
  }
  // hanging meat, cured hams and sausage strings over the butcher's counter
  for (let i = 0; i < 10; i++) { const px = -21.8 + i * 0.95, h = 2.5 + (i % 3) * 0.14; C(px, h + 0.3, -15.6, 0.012, 0.012, CEILING - h - 0.3, '#8b8f99', 'metal', 5); if (i % 3 === 0) S(px, h, -15.6, 0.21, '#a93640', 0.85, 1.7, 0.7); else if (i % 3 === 1) for (let k = 0; k < 5; k++) S(px + Math.sin(k * 2) * 0.03, h + 0.25 - k * 0.17, -15.6, 0.07, '#c9483a', 0.8, 1.25, 0.8); else { S(px, h, -15.6, 0.2, '#e8a07a', 0.8, 1.5, 0.7); S(px, h + 0.32, -15.6, 0.05, '#fff1e6', 1, 2, 1); } }
  B(-18, 4.1, -15.6, 9, 0.06, 0.06, '#8b8f99', 'metal');
  // seafood: nets and lifebuoys on the wall; tasting: bunting; tech: neon strips; toys: balloons
  for (let i = 0; i < 4; i++) batch.add(place(new THREE.TorusGeometry(0.38, 0.11, 8, 22), -8 + i * 2.7, 2.9, -16.9), i % 2 ? '#fff6e0' : '#e8483f');
  for (let i = 0; i < 26; i++) batch.add(place(new THREE.ConeGeometry(0.15, 0.32, 3).rotateX(Math.PI), 3.6 + i * 0.46, 3.55 - Math.sin((i / 25) * Math.PI) * 0.35, -14.2), PAL[i % 8]);
  for (const zz of [-7.2, 2.8]) B(15, 4.35, zz, 17.6, 0.07, 0.07, '#5a8dee', 'glow', 0.02);
  for (let i = 0; i < 9; i++) { const px = -23 + i * 1.3, y = 3.5 + (i % 3) * 0.3, pz = 6 + (i % 2) * 6.6; S(px, y, pz, 0.26, PAL[i % 8], 0.9, 1.12, 0.9); C(px, y - 1.3, pz, 0.006, 0.006, 1.05, '#fff', 'matte', 4); }
  // ball pit rim, low enough to step over
  for (const [x, z, w, d, c] of [[(PIT.x0 + PIT.x1) / 2, PIT.z0, PIT.x1 - PIT.x0, 0.22, '#ff6b5e'], [(PIT.x0 + PIT.x1) / 2, PIT.z1, PIT.x1 - PIT.x0, 0.22, '#5a8dee'], [PIT.x0, (PIT.z0 + PIT.z1) / 2, 0.22, PIT.z1 - PIT.z0, '#ffc93c'], [PIT.x1, (PIT.z0 + PIT.z1) / 2, 0.22, PIT.z1 - PIT.z0, '#8ed16f']] as [number, number, number, number, string][]) B(x, 0, z, w, 0.3, d, c, 'gloss', 0.1);
  // wet floor boards
  const wetT = text('SÀN ƯỚT!', '#ffd447', '#33241f', 512, 256, false);
  for (const [x, z] of [[WET.x0 + 0.5, WET.z1 + 0.35], [WET.x1 - 0.5, WET.z1 + 0.35]]) { for (const s of [-1, 1]) { batch.add(place(new THREE.BoxGeometry(0.5, 0.72, 0.03), x, 0.35, z + s * 0.12, -s * 0.33, 0, 0), '#ffd447'); } const m = plane(wetT, 0.44, 0.22, x, 0.45, z + 0.115); m.rotation.x = -0.33; const n = plane(wetT, 0.44, 0.22, x, 0.45, z - 0.115, Math.PI); n.rotation.set(0.33, Math.PI, 0, 'YXZ'); }
  const puddle = new THREE.MeshStandardMaterial({ color: '#8fd0ea', roughness: 0.03, transparent: true, opacity: 0.55, depthWrite: false });
  for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.CircleGeometry(0.5 + r() * 0.6, 22).rotateX(-Math.PI / 2), puddle); m.scale.set(1, 1, 0.6 + r() * 0.5); m.position.set(WET.x0 + 0.8 + r() * 6.4, 0.008 + i * 0.0006, WET.z0 + 0.9 + r() * 4.4); scene.add(m); }
  decorate({ scene, wares, r, font: FONT, tex: canvasTex, B, S, C, plane, geo: (g, x, y, z, rx, ry, rz, c, look = 'matte', sh) => batch.add(place(g, x, y, z, rx, ry, rz), c, look, sh) });
  // staff doors: a dark opening with rubber flaps
  for (const q of DOORS) { const s = Math.sign(q.x); B(s * (HALF_W - 0.03), 0, q.z, 0.1, 2.3, 1.5, '#5c6b80', 'metal', 0.03); }
  hang('CỬA KHO', -23.4, -9.4, 1.1, '#5c6b80', Math.PI / 2, 2.6); hang('CỬA KHO', 23.4, 5.6, 1.1, '#5c6b80', Math.PI / 2, 2.6); hang('CỬA KHO', -23.4, 14.6, 1.1, '#5c6b80', Math.PI / 2, 2.6);
  // doormat
  B(EXIT.x, 0, 15.9, 4.2, 0.02, 1.5, '#b5533c', 'matte', 0.01);
  // pendant lamps with a soft shaft of light
  const shaft = canvasTex(4, 128, (g) => { const q = g.createLinearGradient(0, 0, 0, 128); q.addColorStop(0, 'rgba(255,226,170,.55)'); q.addColorStop(0.45, 'rgba(255,220,160,.16)'); q.addColorStop(1, 'rgba(255,220,160,0)'); g.fillStyle = q; g.fillRect(0, 0, 4, 128); }), shaftM = new THREE.MeshBasicMaterial({ map: shaft, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0.5 });
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 12, 8), lampM, LAMPS.length), shafts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 1.25, 2.9, 24, 1, true).translate(0, -1.45, 0), shaftM, LAMPS.length); shafts.renderOrder = 3; shafts.frustumCulled = false; scene.add(bulbs, shafts);
  LAMPS.forEach(([x, z], i) => { C(x, 3.72, z, 0.012, 0.012, CEILING - 3.72, '#5b4636', 'matte', 6); C(x, 3.66, z, 0.05, 0.07, 0.1, '#ffc93c', 'gloss', 12); batch.add(place(new THREE.LatheGeometry([[0.06, 0.2], [0.1, 0.17], [0.2, 0.1], [0.28, 0], [0.27, 0], [0.19, 0.08], [0.05, 0.16]].map(([a, h]) => new THREE.Vector2(a, h)), 22), x, 3.48, z), ['#e8483f', '#37b5a6', '#ffb92e'][i % 3], 'gloss'); const m = new THREE.Matrix4().makeTranslation(x, 3.53, z); bulbs.setMatrixAt(i, m); shafts.setMatrixAt(i, m.makeTranslation(x, 3.47, z)); });
  batch.build(scene); wares.build(scene);

  // goods, instanced by area so off-screen shelves cost nothing
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), C1 = new THREE.Color();
  const groups = new Map<string, typeof goods>();
  for (const q of goods) { const k = `${q.g}|${Math.floor(q.x / 12)}|${Math.floor(q.z / 12)}`; const l = groups.get(k); if (l) l.push(q); else groups.set(k, [q]); }
  const bg = new RoundedBoxGeometry(1, 1, 1, 1, 0.09), sg = new THREE.SphereGeometry(1, 10, 7), cg = (() => { // a shirt with sleeves, one unit across and high
    const q = new THREE.Shape(); q.moveTo(-0.27, -0.5); q.quadraticCurveTo(0, -0.54, 0.27, -0.5); q.lineTo(0.25, 0.12); q.lineTo(0.38, -0.02); q.lineTo(0.5, 0.1); q.quadraticCurveTo(0.36, 0.4, 0.14, 0.45); q.quadraticCurveTo(0, 0.33, -0.14, 0.45); q.quadraticCurveTo(-0.36, 0.4, -0.5, 0.1); q.lineTo(-0.38, -0.02); q.lineTo(-0.25, 0.12); q.closePath();
    const g = new THREE.ExtrudeGeometry(q, { depth: 0.6, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.025, bevelSegments: 1, curveSegments: 4 }).translate(0, 0, -0.3); return g; })();
  const bm = porthole(new THREE.MeshStandardMaterial({ roughness: 0.55 })), sm = porthole(new THREE.MeshStandardMaterial({ roughness: 0.4 }));
  for (const [k, l] of groups) {
    const im = new THREE.InstancedMesh(k[1] === 'o' ? bg : k[1] === 'l' ? cg : sg, k[1] === 'a' ? sm : bm, l.length);
    l.forEach((q, i) => { im.setMatrixAt(i, M.compose(new THREE.Vector3(q.x, q.y, q.z), Q.setFromEuler(E.set(0, q.ry, 0)), new THREE.Vector3(q.w, q.h, q.d))); im.setColorAt(i, C1.set(q.c)); });
    im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
  }

  // where mischief can be done; only shown to the actors
  const markers = STATIONS.map((s, i) => {
    const t = canvasTex(160, 160, (g) => {
      g.fillStyle = '#fff'; g.beginPath(); g.arc(80, 72, 62, 0, 7); g.fill(); g.beginPath(); g.moveTo(55, 120); g.lineTo(105, 120); g.lineTo(80, 156); g.fill();
      g.fillStyle = '#e8483f'; g.beginPath(); g.arc(80, 72, 52, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = `800 78px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), 80, 79);
    });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false })); sp.position.set(s.x + Math.sin(s.yaw) * 0.7, 2.15, s.z + Math.cos(s.yaw) * 0.7); sp.renderOrder = 5; sp.visible = false; scene.add(sp);
    return sp;
  });
  return { scene, markers, hemi, sun, lampM, shaftM, shafts, wares, exitSign, plane, text };
}
export type Built = ReturnType<typeof buildScene>;

/** What shiny things reflect: a warm room with bright panels overhead. */
export function studio(renderer: THREE.WebGLRenderer) {
  const s = new THREE.Scene(), box = (c: string, k: number, x: number, y: number, z: number, w: number, h: number, d: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); };
  box('#d9b48c', 0.75, 0, 0, 0, 20, 10, 20); box('#fff3dc', 9, -4, 4.9, 0, 1.2, 0.1, 9); box('#fff3dc', 9, 4, 4.9, 0, 1.2, 0.1, 9); box('#ffd9a0', 3, 0, 1, 9.8, 7, 4, 0.1); box('#a9d4ff', 2.2, 9.8, 1, 0, 0.1, 4, 7); box('#8a5a3c', 0.6, 0, -4.9, 0, 20, 0.1, 20);
  const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(s, 0.04).texture; g.dispose(); return t;
}
