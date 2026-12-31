// Contact sheet: every action at several moments. usage: node tools/sheet.mjs mode,mode,... t0,t1,... out [speed]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
const [modes, times, out, speed = '0', cam = '0.5', extra = '{}'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const M = modes.split(',').map(Number), T = times.split(',').map(Number);
const p = await b.newPage({ viewport: { width: T.length * 190, height: M.length * 230 } });
p.on('pageerror', (e) => console.log('PAGEERR', e.message));  p.on('console', (m) => ['error','warning'].includes(m.type()) && !m.text().includes('GL Driver') && console.log(m.text().slice(0, 900)));
await p.goto(pathToFileURL('dist-solo/index.html').href + '?manual&menu=home'); await p.waitForSelector('#sa');
await p.evaluate(([M, T, speed, cam, extra]) => {
  document.getElementById('panel').innerHTML = '';
  const g = window.__game, { camera, crowd, renderer, scene } = g, W = innerWidth, H = innerHeight;
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.autoClear = false; renderer.setScissorTest(true);
  M.forEach((mode, r) => T.forEach((t, c) => {
    const a = { x: 8, z: 13, yaw: Math.PI + cam, look: { kind: extra.kind ?? (r + (extra.from12 ?? 0)) % 12, shirt: (r * 3 + (extra.shirt ?? 0)) % 5, extra: extra.extra ?? 0, pattern: 0, skirt: !!extra.skirt, gait: r % 5 }, guard: extra.guard ?? [8, 9, 13, 28].includes(mode), anim: new g.Animator(0.3 + (extra.seed ?? 0) + r), rig: new g.Rig() };
    a.anim.gait = extra.gait ? r : 0; a.anim.yawPrev = a.yaw; const h = 1 / 60;
    for (let i = 0; i < 40; i++) { a.anim.update(h, 0, 0, -speed * h, a.yaw, extra); a.rig.update(a, h, 0, -speed * h); }
    for (let k = 0; k < t - 1e-6; k += h) { a.anim.update(Math.min(h, t - k), mode, 0, -speed * h, a.yaw, extra); a.rig.update(a, Math.min(h, t - k), k === 0 && extra.from !== undefined ? Math.sin(a.yaw + extra.from) * 0.05 : 0, k === 0 && extra.from !== undefined ? Math.cos(a.yaw + extra.from) * 0.05 : -speed * h); }
    crowd.draw(a); crowd.flush();
    camera.fov = 30; camera.aspect = 190 / 230; camera.updateProjectionMatrix(); camera.position.set(8, 1.5, 9.2); camera.lookAt(8, 0.72, 13); a.paper = !!extra.paper; g.world.built.sun.target.position.set(8, 0, 13); g.world.built.sun.position.set(0, 19, 22);
    renderer.setViewport(c * 190, H - (r + 1) * 230, 190, 230); renderer.setScissor(c * 190, H - (r + 1) * 230, 190, 230);
    renderer.clear(); renderer.render(scene, camera);
  }));
}, [M, T, Number(speed), Number(cam), JSON.parse(extra)]);
await p.screenshot({ path: `shots/${out}.jpg`, type: 'jpeg', quality: 88 });
await b.close();
