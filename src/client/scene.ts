import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BOXES, HALF_D, HALF_W, STATIONS, type Box } from '../shared/map.ts';

/** Screen-space porthole: shelves between the camera and you dissolve around your character. */
export const hole = { uHole: { value: new THREE.Vector4(0, 0, 0, 0) } }; // x, y, radius in pixels; w = distance to you
const mat = (c: string, roughness = 0.75) => {
  const m = new THREE.MeshStandardMaterial({ color: c, roughness });
  m.onBeforeCompile = (s) => {
    s.uniforms.uHole = hole.uHole;
    s.fragmentShader = 'uniform vec4 uHole;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (uHole.z > 0.0 && vViewPosition.z < uHole.w - 0.12) {
        float open = 1.0 - smoothstep(0.72, 1.0, distance(gl_FragCoord.xy, uHole.xy) / uHole.z);
        float grain = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
        if (open * 0.93 > grain) discard;
      }`);
  };
  return m;
};
const FONT = '"Baloo 2", system-ui, sans-serif';

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function rnd(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }

export function buildScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffe3bd');
  scene.add(new THREE.HemisphereLight('#fff6e6', '#dba987', 1.75));
  const sun = new THREE.DirectionalLight('#fff0d6', 2.3);
  sun.position.set(-7, 17, 9); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 5;
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 15, bottom: -15, near: 2, far: 40 });
  scene.add(sun);

  const box = (x: number, y: number, z: number, w: number, h: number, d: number, m: THREE.Material, r = 0.05) => {
    const me = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), m);
    me.position.set(x, y + h / 2, z); me.castShadow = me.receiveShadow = true; scene.add(me);
    return me;
  };
  const sign = (text: string, x: number, y: number, z: number, w: number, bg: string, fg = '#fff', ry = 0) => {
    const t = canvasTex(1024, 256, (g) => {
      g.fillStyle = bg; g.beginPath(); g.roundRect(8, 8, 1008, 240, 60); g.fill();
      g.lineWidth = 10; g.strokeStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.roundRect(24, 24, 976, 208, 48); g.stroke();
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      let s = 150; do g.font = `800 ${s}px ${FONT}`; while (g.measureText(text).width > 920 && (s -= 6) > 40);
      g.fillText(text, 512, 140);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6 }));
    m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; scene.add(m);
  };

  // floor and walls (walls only show their inside, so the camera can look in from outside)
  const tile = canvasTex(256, 256, (g) => {
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#f7e8cf' : '#efd9b8'; g.fillRect(i * 128, j * 128, 128, 128); }
    g.strokeStyle = 'rgba(160,115,70,.16)'; g.lineWidth = 3; g.strokeRect(0, 0, 128, 128); g.strokeRect(128, 128, 128, 128);
  });
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping; tile.repeat.set(HALF_W, HALF_D);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, HALF_D * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tile, roughness: 0.55 }));
  floor.receiveShadow = true; scene.add(floor);
  const wallTex = canvasTex(64, 256, (g) => { g.fillStyle = '#ffd9a0'; g.fillRect(0, 0, 64, 256); g.fillStyle = '#37b5a6'; g.fillRect(0, 150, 64, 106); g.fillStyle = '#fff4dd'; g.fillRect(0, 138, 64, 14); g.fillStyle = '#2b978b'; g.fillRect(0, 236, 64, 20); });
  const wallM = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.85 });
  for (const [x, z, w, r] of [[0, -HALF_D, HALF_W * 2, 0], [0, HALF_D, HALF_W * 2, Math.PI], [-HALF_W, 0, HALF_D * 2, Math.PI / 2], [HALF_W, 0, HALF_D * 2, -Math.PI / 2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.6), wallM); m.position.set(x, 1.8, z); m.rotation.y = r; m.receiveShadow = true; scene.add(m);
  }
  sign('SIÊU THỊ HÊN XUI', 0, 3.0, -HALF_D + 0.06, 5.2, '#e8483f', '#fff3c4');
  sign('GÀ QUAY', -10, 2.35, -HALF_D + 0.08, 3.4, '#e07a2f');
  sign('HẢI SẢN', 0, 1.85, -HALF_D + 0.08, 2.6, '#2f7fc9');
  sign('ĂN THỬ MIỄN PHÍ', 10, 2.35, -HALF_D + 0.08, 3.8, '#c94f86');
  sign('QUẦN ÁO', -HALF_W + 0.06, 2.5, -3, 3, '#7c5cc4', '#fff', Math.PI / 2);
  sign('PHÒNG LOA', HALF_W - 0.06, 2.5, -1.5, 3, '#3f5573', '#fff', -Math.PI / 2);
  sign('GỬI ĐỒ', -HALF_W + 0.06, 2.4, 8, 2.4, '#2b978b', '#fff', Math.PI / 2);
  sign('LỐI RA', 11, 2.75, HALF_D - 0.06, 2.6, '#3aa657', '#fff', Math.PI);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.4), new THREE.MeshStandardMaterial({ color: '#bfe9f5', roughness: 0.15 }));
  door.position.set(11, 1.2, HALF_D - 0.04); door.rotation.y = Math.PI; scene.add(door);
  box(11, 0, 9.9, 3.4, 0.03, 1.5, mat('#b5533c', 0.95), 0.01);

  // goods: one instanced mesh for boxes, one for round things
  const r = rnd(11), boxes: [number, number, number, number, number, number, string, number][] = [], balls: [number, number, number, number, string, number][] = [];
  const pal = ['#ff6b5e', '#ffc93c', '#37c5b4', '#5a8dee', '#ff9ec4', '#8ed16f', '#a07be0', '#ff9a4d', '#fff6e0', '#d9483b'];
  const wood = mat('#c98d57'), cream = mat('#fff3dc'), steel = mat('#cfd9e0', 0.35);
  const mid = (b: Box) => [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, b.x1 - b.x0, b.z1 - b.z0];
  for (const b of BOXES) {
    const [x, z, w, d] = mid(b);
    if (b.kind === 'shelf') {
      box(x, 0, z, w, 0.14, d, wood); box(x, 0.1, z, w - 0.05, 1.42, 0.08, cream, 0.02);
      for (const s of [-1, 1]) box(x + s * (w / 2 - 0.05), 0, z, 0.1, b.h, d, wood);
      for (const y of [0.6, 1.08]) box(x, y, z, w - 0.1, 0.05, d - 0.06, cream, 0.02);
      for (const y of [0.14, 0.65, 1.13]) for (const s of [-1, 1]) {
        let px = x - w / 2 + 0.16;
        while (px < x + w / 2 - 0.25) {
          const c = pal[Math.floor(r() * pal.length)], n = 2 + Math.floor(r() * 3), gw = 0.13 + r() * 0.12, h = 0.2 + r() * 0.16, round = r() < 0.25;
          for (let i = 0; i < n && px < x + w / 2 - 0.25; i++, px += gw + 0.025)
            if (round) balls.push([px + gw / 2, y + gw / 2, z + s * 0.32, gw / 2, c, 1.25]); else boxes.push([px + gw / 2, y + h / 2, z + s * (0.3 + r() * 0.04), gw, h, 0.2, c, (r() - 0.5) * 0.12]);
          px += 0.05;
        }
      }
    } else if (['chicken', 'seafood', 'sample'].includes(b.kind)) {
      const c = b.kind === 'chicken' ? '#e07a2f' : b.kind === 'seafood' ? '#3f8fd6' : '#d8659a';
      box(x, 0, z, w, b.h - 0.08, d, mat(c), 0.09); box(x, b.h - 0.08, z, w + 0.08, 0.08, d + 0.08, cream, 0.03);
      box(x, 0.12, z + d / 2 - 0.01, w - 0.4, 0.12, 0.05, cream, 0.02);
      for (let i = 0; i < 12; i++) {
        const px = x - w / 2 + 0.5 + (i * (w - 1)) / 11, pz = z + (r() - 0.5) * 0.5;
        if (b.kind === 'chicken') { balls.push([px, b.h + 0.1, pz, 0.16, '#c46a28', 0.8], [px + 0.13, b.h + 0.1, pz + 0.12, 0.065, '#b45c20', 1], [px - 0.13, b.h + 0.1, pz + 0.12, 0.065, '#b45c20', 1]); }
        else if (b.kind === 'seafood') { balls.push([px, b.h + 0.06, pz, 0.13, i % 3 ? '#ff6a4d' : '#8fb7d8', 0.6], [px + 0.14, b.h + 0.06, pz + 0.08, 0.05, '#ff6a4d', 1], [px - 0.14, b.h + 0.06, pz + 0.08, 0.05, '#ff6a4d', 1]); }
        else { boxes.push([px, b.h + 0.02, pz, 0.42, 0.04, 0.32, '#fff6e0', 0]); for (let k = 0; k < 4; k++) balls.push([px - 0.12 + k * 0.08, b.h + 0.08, pz, 0.04, '#c9483a', 1.2]); }
      }
    } else if (b.kind === 'rack') {
      box(x, b.h - 0.12, z, w, 0.06, 0.06, steel); for (const s of [-1, 1]) box(x + s * (w / 2 - 0.05), 0, z, 0.07, b.h - 0.08, 0.5, steel);
      for (let i = 0; i < 15; i++) boxes.push([x - w / 2 + 0.25 + i * ((w - 0.5) / 14), b.h - 0.56, z, 0.08, 0.8, 0.5, pal[(i * 3 + 2) % 10], (r() - 0.5) * 0.2]);
    } else if (b.kind === 'mannequin') {
      box(x, 0, z, 0.9, 0.16, 0.9, cream, 0.06);
      const m = mat('#eee2d2', 0.35);
      for (const [y, rad, sy] of [[0.55, 0.2, 1.4], [0.98, 0.24, 1.15], [1.42, 0.17, 1.1]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(rad, 20, 16), m); s.scale.y = sy; s.position.set(x, y + 0.1, z); s.castShadow = true; scene.add(s); }
    } else if (b.kind === 'wall') { box(x, 0, z, w, b.h, d, mat('#4f6d8f'), 0.04); box(x, b.h, z, w + 0.06, 0.06, d + 0.06, cream, 0.02); }
    else if (b.kind === 'console') {
      box(x, 0, z, w, b.h, d, mat('#33445e'), 0.08);
      for (let i = 0; i < 9; i++) balls.push([x - 0.2, b.h + 0.02, z - 0.8 + i * 0.2, 0.05, pal[i % 10], 0.7]);
      box(x + 0.1, b.h, z - 0.7, 0.4, 0.7, 0.45, mat('#22283a'), 0.06); box(x + 0.1, b.h, z + 0.7, 0.4, 0.7, 0.45, mat('#22283a'), 0.06);
    } else if (b.kind === 'cans') {
      box(x, 0, z, w, 0.12, d, wood);
      for (let l = 0; l < 5; l++) for (let i = 0; i < 5 - l; i++) for (let j = 0; j < 5 - l; j++) boxes.push([x + (i - (4 - l) / 2) * 0.24, 0.27 + l * 0.29, z + (j - (4 - l) / 2) * 0.24, 0.2, 0.27, 0.2, (l + i + j) % 2 ? '#e8483f' : '#ffd447', 0]);
    } else if (b.kind === 'cashier') { box(x, 0, z, w, b.h, d, mat('#ffb63d'), 0.09); box(x, b.h, z - 0.2, w - 0.25, 0.04, d - 0.7, mat('#3a3f4d'), 0.02); box(x, b.h, z + 0.8, 0.45, 0.35, 0.35, mat('#f5f1e6'), 0.05); }
    else if (b.kind === 'locker') for (let i = 0; i < 7; i++) for (let j = 0; j < 2; j++) box(x - w / 2 + 0.36 + i * 0.714, j * 0.75, z, 0.68, 0.72, d, mat(['#37b5a6', '#ffc93c', '#ff8a6b'][(i + j) % 3]), 0.06);
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), C = new THREE.Color();
  const bi = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.09), mat('#fff', 0.6), boxes.length);
  boxes.forEach(([x, y, z, w, h, d, c, ry], i) => { bi.setMatrixAt(i, M.compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E.set(0, ry, 0)), new THREE.Vector3(w, h, d))); bi.setColorAt(i, C.set(c)); });
  const si = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), mat('#fff', 0.45), balls.length);
  balls.forEach(([x, y, z, rad, c, sy], i) => { si.setMatrixAt(i, M.compose(new THREE.Vector3(x, y, z), Q.identity(), new THREE.Vector3(rad, rad * sy, rad))); si.setColorAt(i, C.set(c)); });
  for (const m of [bi, si]) { m.receiveShadow = true; scene.add(m); } // shelves already cast the shadow that matters

  // where mischief can be done; only shown to the actors
  const markers = STATIONS.map((s, i) => {
    const t = canvasTex(160, 160, (g) => {
      g.fillStyle = '#fff'; g.beginPath(); g.arc(80, 72, 62, 0, 7); g.fill(); g.beginPath(); g.moveTo(55, 120); g.lineTo(105, 120); g.lineTo(80, 156); g.fill();
      g.fillStyle = '#e8483f'; g.beginPath(); g.arc(80, 72, 52, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = `800 78px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), 80, 79);
    });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false })); sp.scale.setScalar(0.62);
    sp.position.set(s.x + Math.sin(s.yaw) * 0.7, 2.15, s.z + Math.cos(s.yaw) * 0.7); sp.renderOrder = 5; sp.visible = false; scene.add(sp);
    return sp;
  });
  return { scene, markers };
}
