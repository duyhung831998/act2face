// Painted-in light: a small picture of the whole shop, seen from above, says how bright and what
// colour each spot is, and how much the furniture around it blocks the light near the floor.
// It costs one texture read per pixel, so weak laptops get depth for free.
// Import this before any material is made.
import * as THREE from 'three';
import { BOXES, HALF_D, HALF_W, ZONES } from '../shared/map.ts';

const RES = 8, W = HALF_W * 2 * RES, H = HALF_D * 2 * RES;
/** Lamps that pool light on the floor: x, z, radius, strength. */
export const LAMPS: [number, number, number, number][] = [
  [-7.4, -4.4, 3.4, 0.62], [-3, -4.4, 3.4, 0.62], [1.8, -2.6, 3.4, 0.6], [-6.2, -0.7, 3.4, 0.66], [-2.6, -0.7, 3.4, 0.62], [-7.2, 2.9, 3.4, 0.62], [-2.9, 2.9, 3.6, 0.62], [2.2, 1.8, 3.4, 0.62], [-0.6, 5.6, 3.2, 0.45],
  [-21.2, -14.2, 3.4, 0.4], [-18.2, -14.2, 3.4, 0.45], [-15.2, -14.2, 3.4, 0.4], [-6.4, -13.8, 3.6, 0.42], [-1.6, -13.8, 3.6, 0.42],
  [5.4, -12.4, 3.0, 0.5], [8.6, -11.2, 3.0, 0.5], [11.8, -12.8, 3.0, 0.5], [13.8, -10.2, 3.0, 0.45],
  [-21.4, -5.6, 3.4, 0.45], [-17.6, -6, 3.4, 0.45], [-16.6, -1.8, 3.0, 0.6], [-20.4, -1.6, 3.4, 0.42], [-15.4, 3.2, 3.2, 0.42],
  [8.6, 7.2, 3.4, 0.4], [13, 8.2, 3.6, 0.45], [17.6, 7, 3.4, 0.4], [-8.4, 10.9, 3.0, 0.42], [-0.8, 11.4, 3.0, 0.42], [-4.6, 11.4, 3.0, 0.42], [3, 10.9, 3.0, 0.42],
];
const TINT: Record<string, [string, number]> = {
  meat: ['#ffdcd8', 0.8], fish: ['#cfeaff', 0.82], taste: ['#ffe4da', 0.8], music: ['#c9c4ff', 0.72], clothes: ['#f1e2ff', 0.8], dry: ['#ffecd2', 0.74], tech: ['#cfe0ff', 0.8], toys: ['#fff0cc', 0.92], fruit: ['#fff1d2', 0.88],
};
function blur(a: Float32Array, r: number) {
  const b = new Float32Array(a.length), pass = (src: Float32Array, dst: Float32Array, n: number, m: number, s: number, t: number) => { for (let j = 0; j < m; j++) { let sum = 0; for (let i = -r; i <= r; i++) sum += src[Math.max(0, Math.min(n - 1, i)) * s + j * t]; for (let i = 0; i < n; i++) { dst[i * s + j * t] = sum / (2 * r + 1); sum += src[Math.min(n - 1, i + r + 1) * s + j * t] - src[Math.max(0, i - r) * s + j * t]; } } };
  for (let k = 0; k < 2; k++) { pass(a, b, W, H, 1, W); pass(b, a, H, W, W, 1); }
  return a;
}
function paint() {
  const rgb = [0, 1, 2].map(() => new Float32Array(W * H).fill(0.86)), near = new Float32Array(W * H), wide = new Float32Array(W * H), px = (x: number) => Math.round((x + HALF_W) * RES), pz = (z: number) => Math.round((z + HALF_D) * RES), c = new THREE.Color();
  const rect = (a: Float32Array, x0: number, x1: number, z0: number, z1: number, v: number) => { for (let j = Math.max(0, pz(z0)); j < Math.min(H, pz(z1)); j++) for (let i = Math.max(0, px(x0)); i < Math.min(W, px(x1)); i++) a[j * W + i] = Math.max(a[j * W + i] * (v < 1.01 ? 1 : 0), v); };
  for (const q of ZONES) { const [t, k] = TINT[q.id] ?? ['#ffffff', 1]; c.set(t).convertLinearToSRGB(); [c.r, c.g, c.b].forEach((v, n) => { for (let j = pz(q.z0); j < pz(q.z1); j++) for (let i = px(q.x0); i < px(q.x1); i++) rgb[n][j * W + i] = v * k; }); }
  rgb.forEach((a) => blur(a, 6));
  for (const [x, z, rad, s] of LAMPS) for (let j = Math.max(0, pz(z - rad)); j < Math.min(H, pz(z + rad)); j++) for (let i = Math.max(0, px(x - rad)); i < Math.min(W, px(x + rad)); i++) { const d = Math.hypot((i + 0.5) / RES - HALF_W - x, (j + 0.5) / RES - HALF_D - z) / rad; if (d < 1) { const g = (1 - d * d) ** 2 * s; rgb[0][j * W + i] += g; rgb[1][j * W + i] += g * 0.92; rgb[2][j * W + i] += g * 0.74; } }
  for (const b of BOXES) { if (b.h < 0.3) continue; const k = Math.min(1, b.h / 1.2); rect(near, b.x0, b.x1, b.z0, b.z1, k); rect(wide, b.x0, b.x1, b.z0, b.z1, Math.min(1, b.h / 2.6)); }
  for (const a of [near, wide]) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (i < 2 || j < 2 || i >= W - 2 || j >= H - 2) a[j * W + i] = 1;
  blur(near, 2); blur(wide, 7);
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { for (let n = 0; n < 3; n++) out[i * 4 + n] = Math.max(0, Math.min(255, (rgb[n][i] / 1.6) * 255)); out[i * 4 + 3] = 255 * Math.max(0.2, (1 - 0.62 * near[i]) * (1 - 0.5 * wide[i])); }
  const t = new THREE.DataTexture(out, W, H); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

const L = THREE.ShaderLib.physical, C = THREE.ShaderChunk;
if (typeof document !== 'undefined' && !('uLight' in L.uniforms)) {
  L.uniforms.uLight = { value: paint() };
  L.vertexShader = 'varying vec3 vLW; varying vec3 vLN;\n' + L.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    { vec4 lw = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      lw = instanceMatrix * lw;
    #endif
    vLW = (modelMatrix * lw).xyz; vLN = inverseTransformDirection(transformedNormal, viewMatrix); }`);
  L.fragmentShader = 'uniform sampler2D uLight; varying vec3 vLW; varying vec3 vLN;\n' + L.fragmentShader.replace('#include <opaque_fragment>', `
    #ifndef STAGE
    { vec4 lm = texture2D(uLight, (vLW.xz + vLN.xz * 0.2) / vec2(${HALF_W * 2}.0, ${HALF_D * 2}.0) + 0.5);
      float occ = mix(lm.a, 1.0, smoothstep(0.0, 1.5, vLW.y)) * mix(1.0, 0.72, smoothstep(2.4, 4.6, vLW.y));
      outgoingLight = (outgoingLight - totalEmissiveRadiance) * lm.rgb * 1.6 * occ + totalEmissiveRadiance; }
    #endif
    #include <opaque_fragment>`);
  // Soft-edged shadows without grain: a 4x4 weighted grid of hardware-filtered reads.
  const s = C.shadowmap_pars_fragment, soft = s.replace(/float phi = [\s\S]*?\) \* 0\.2;/, `shadow = 0.0;
				for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) { vec2 o = vec2(float(i), float(j)) - 1.5; float w = (abs(o.x) < 1.0 ? 0.36 : 0.14) * (abs(o.y) < 1.0 ? 0.36 : 0.14);
					shadow += w * texture( shadowMap, vec3( shadowCoord.xy + o * radius * 0.5, shadowCoord.z ) ); }`);
  C.shadowmap_pars_fragment = soft; // unchanged if three.js ever rewrites this part: shadows then just get their usual grain
}

/** Anything about to fill the lens melts away instead of blocking the view. */
export const lens = { uLens: { value: 1 } };
export const LENS_PARS = 'uniform float uLens;\n', LENS = `{ float d = 1.0 / gl_FragCoord.w; float open = uLens * (1.0 - smoothstep(0.95, 1.55, d)); float grain = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (open > grain) discard; }\n`;
