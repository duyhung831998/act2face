import './style.css';
import * as THREE from 'three';
import { buildScene, hole } from './scene.ts';
import { Crowd, type Actor } from './characters.ts';
import { Animator, P } from './pose.ts';
import { Predictor, Timeline } from './motionview.ts';
import { online, solo, type Link } from './net.ts';
import { sfx, unlock } from './audio.ts';
import { ACT, BTN_RUN, BTN_WORK, MODE, type Input } from '../shared/motion.ts';
import { encodeInputs, PHASE, type EntInfo, type ServerMsg, type Snap } from '../shared/protocol.ts';
import { STATIONS } from '../shared/map.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const q = new URLSearchParams(location.search);
const LAG = Number(q.get('lag')) || 0, JITTER = Number(q.get('jitter')) || 0, SOLO_ONLY = import.meta.env.VITE_SOLO === '1';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
type State = Extract<ServerMsg, { t: 'state' }>;

await Promise.all(['600', '800'].map((w) => document.fonts.load(`${w} 20px "Baloo 2"`, 'Siêu thị ạ')).map((p) => p.catch(() => 0)));

// ---------- picture ----------
const canvas = $<HTMLCanvasElement>('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.98;
const { scene, markers } = buildScene();
const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 90);
const crowd = new Crowd(scene);
// Only you see this ring: it answers "which one am I?" in a crowd of lookalikes.
const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.47, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }));
ring.position.y = 0.015; scene.add(ring);
let ratio = Math.min(devicePixelRatio, 1.75);
function resize() { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ---------- game state ----------
let link: Link | null = null, state: State | null = null, snap: Snap | null = null, me = 0, selfId = 0, room = '', soloMode = false;
let ents = new Map<number, EntInfo>();
const actors = new Map<number, Actor>(), time = new Timeline(), pred = new Predictor();
let result: Extract<ServerMsg, { t: 'result' }> | null = null;
const mine = () => state?.players.find((p) => p.pid === me);

const handlers = {
  status: (t: string) => { $('status').textContent = t; if (t) pred.reset(); },
  snap: (s: Snap) => { snap = s; time.push(s, performance.now() / 1000); pred.server(s); },
  msg: (m: ServerMsg) => {
    if (m.t === 'you') { me = m.pid; pred.reset(); pred.seq = 0; }
    else if (m.t === 'ents') {
      const next = new Map(m.ents.map((e) => [e.id, e]));
      // a new round re-deals ids: forget everyone whose looks changed
      const fresh = [...next.values()].filter((e) => ents.has(e.id) && JSON.stringify(ents.get(e.id)) !== JSON.stringify(e)).length > 2;
      if (fresh) { actors.clear(); time.reset(); pred.reset(); }
      ents = next; selfId = m.self;
    } else if (m.t === 'state') {
      const was = state?.phase; state = m; pred.guard = !!mine()?.guard;
      if (m.phase !== was) { if (m.phase !== PHASE.REVEAL) result = null; if (m.phase === PHASE.PREP) { actors.clear(); time.reset(); pred.reset(); } }
      ui();
    } else if (m.t === 'result') { result = m; ui(); }
    else if (m.t === 'error') { $('status').textContent = m.text; setTimeout(() => ($('status').textContent = ''), 3500); if (!state) menu(); }
    else if (m.t === 'fx') fx(m);
  },
};
function fx(m: Extract<ServerMsg, { t: 'fx' }>) {
  const v = Math.max(0.05, 1 - Math.hypot(m.x - focus.x, m.z - focus.z) / 16);
  if (m.kind === 'whistle') sfx.whistle(v);
  if (m.kind === 'push') sfx.push(v);
  if (m.kind === 'bell') { sfx.bell(); banner(mine()?.guard ? 'Tìm người thật giữa đám khách!' : 'Diễn cho khéo vào nhé!'); }
  if (m.kind === 'done') { sfx.done(); const s = STATIONS[Number(m.text)]; banner(mine()?.guard ? `Có chuyện ở ${s.name}!` : `Xong việc: ${s.doing}`); }
  if (m.kind === 'caught') { sfx.caught(); banner(`${m.text} đã bị tóm!`); }
  if (m.kind === 'scold') { sfx.scold(); banner(mine()?.guard ? 'Bắt nhầm khách rồi!' : 'Bảo vệ bắt nhầm, tranh thủ đi!'); }
}
let bannerT = 0;
function banner(t: string) { $('banner').textContent = t; $('banner').classList.add('on'); clearTimeout(bannerT); bannerT = window.setTimeout(() => $('banner').classList.remove('on'), 2600); }

// ---------- menus ----------
const panel = $('panel');
let myName = ''; try { myName = localStorage.getItem('ten') ?? ''; } catch { /* storage may be blocked */ }
function menu() {
  state = null; $('hud').hidden = true; $('cover').hidden = true;
  const asked = (q.get('room') ?? '').toUpperCase();
  panel.innerHTML = `<div class="card"><h1>Diễn Sâu</h1><p>Giả làm khách siêu thị, lén phá phách, đừng để bảo vệ tóm.</p>
    <label>Tên của bạn<input id="name" maxlength="16" value="${esc(myName)}" placeholder="Ví dụ: Tèo"></label>
    ${SOLO_ONLY ? '' : `<div class="row"><button class="main" id="go">${asked ? 'Vào phòng ' + esc(asked) : 'Tạo phòng'}</button></div>
    ${asked ? '' : '<div class="row" style="margin-top:10px"><input id="code" maxlength="8" placeholder="Mã phòng" style="flex:1 1 120px;width:120px"><button id="join">Vào bằng mã</button></div>'}<hr>`}
    <p>Chơi thử một mình với máy:</p><div class="row"><button class="teal" id="sa">Giả làm khách</button><button class="teal" id="sg">Làm bảo vệ</button></div></div>`;
  const name = () => { myName = $<HTMLInputElement>('name').value.trim() || 'Khách'; try { localStorage.setItem('ten', myName); } catch { /* fine */ } unlock(); return myName; };
  const enter = (code: string) => {
    if (!/^[A-Z0-9]{4,8}$/.test(code)) { $('status').textContent = 'Mã phòng gồm 4–8 chữ hoặc số.'; return; }
    room = code; soloMode = false; const n = name(); history.replaceState(null, '', `?room=${code}${LAG ? '&lag=' + LAG : ''}${JITTER ? '&jitter=' + JITTER : ''}`);
    panel.innerHTML = ''; link = online(code, n, handlers, LAG, JITTER);
  };
  const play = (g: boolean) => { soloMode = true; const n = name(); panel.innerHTML = ''; link = solo(n, g, handlers, LAG, JITTER); canvas.focus(); };
  $('sa').onclick = () => play(false); $('sg').onclick = () => play(true);
  if (!SOLO_ONLY) {
    $('go').onclick = () => enter(asked || Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join(''));
    if (!asked) $('join').onclick = () => enter($<HTMLInputElement>('code').value.trim().toUpperCase());
  }
}
const KEYS = {
  move: '<span><kbd>WASD</kbd>đi</span><span><kbd>Shift</kbd>chạy</span>', view: '<span><kbd>Chuột</kbd>nhìn quanh</span>',
  act: '<span><kbd>1</kbd>ngắm</span><span><kbd>2</kbd>gãi đầu</span><span><kbd>3</kbd>điện thoại</span><span><kbd>4</kbd>đứng đơ</span>',
};
function ui() {
  if (!state) return;
  const p = mine(), ph = state.phase, playing = ph === PHASE.PREP || ph === PHASE.PLAY;
  $('hud').hidden = false;
  $('cover').hidden = !(ph === PHASE.PREP && p?.guard);
  if (!$('cover').hidden) $('cover').innerHTML = '<div><b>Bạn là bảo vệ</b>Quay mặt đi chờ mọi người trà trộn vào đám khách…</div>';
  $('role').textContent = ph === PHASE.LOBBY ? `Phòng ${room}` : `Vòng ${state.round}/${state.rounds}: ${p?.guard ? 'Bảo vệ' : p?.caught ? 'Đã bị tóm' : 'Phe Diễn'}`;
  $('role').className = p?.guard && ph !== PHASE.LOBBY ? 'guard' : '';
  $('top').hidden = !playing;
  $('team').innerHTML = ph === PHASE.LOBBY || ph === PHASE.FINAL ? '' : state.players.map((x) => `<li class="${x.caught ? 'off' : ''}">${esc(x.name)}${x.guard ? ' (bảo vệ)' : ''}: ${x.score} điểm</li>`).join('');
  $('team').hidden = !$('team').innerHTML;
  $('keys').innerHTML = p?.caught && playing ? '<span>Bạn đang xem từ trên cao</span>' : p?.guard ? KEYS.move + KEYS.view + '<span><kbd>Chuột trái</kbd>hoặc <kbd>Space</kbd>thổi còi bắt</span>'
    : KEYS.move + KEYS.view + (ph === PHASE.LOBBY ? '' : '<span><kbd>E</kbd>giữ để làm việc xấu</span>') + '<span><kbd>F</kbd>xô</span>' + KEYS.act + (ph === PHASE.LOBBY ? '<span><kbd>5</kbd>nhảy</span>' : '');
  const board = [...state.players].sort((a, b) => b.score - a.score).map((x) => `<li><span>${esc(x.name)}${x.host ? ' (chủ phòng)' : ''}${x.online ? '' : ' (mất mạng)'}</span>${ph === PHASE.LOBBY ? '' : `<b>${x.score}</b>`}</li>`).join('');
  if (ph === PHASE.LOBBY) {
    const host = !!p?.host, n = state.players.length;
    panel.innerHTML = `<div class="card side"><h2>Phòng ${room}</h2><p>Gửi link cho bạn bè để vào cùng.</p><div class="row"><button class="teal" id="copy">Chép link mời</button></div>
      <ul class="list">${board}</ul>${host ? `<div class="row"><button id="bot" ${n >= 5 ? 'disabled' : ''}>Thêm máy</button><button id="nobot" ${state.players.some((x) => x.bot) ? '' : 'disabled'}>Bớt máy</button></div><div class="row" style="margin-top:10px"><button class="main" id="start" ${n < 2 ? 'disabled' : ''}>Bắt đầu</button></div>` : '<p>Chờ chủ phòng bắt đầu…</p>'}</div>`;
    $('copy').onclick = async () => { const u = `${location.origin}/?room=${room}`; try { await navigator.clipboard.writeText(u); $('copy').textContent = 'Đã chép!'; } catch { prompt('Link mời:', u); } };
    if (host) { $('bot').onclick = () => link!.json({ t: 'bot' }); $('nobot').onclick = () => link!.json({ t: 'nobot' }); $('start').onclick = () => { unlock(); link!.json({ t: 'start' }); }; }
  } else if (ph === PHASE.REVEAL && result) {
    document.exitPointerLock?.();
    panel.innerHTML = `<div class="card side"><h2>${result.winner === 'guard' ? 'Bảo vệ thắng!' : 'Phe Diễn thắng!'}</h2><p>${esc(result.reason)}.</p><ul class="list">${board}</ul><p>${state.round < state.rounds ? 'Sắp đổi bảo vệ…' : 'Đang tổng kết…'}</p></div>`;
  } else if (ph === PHASE.FINAL) {
    const top = [...state.players].sort((a, b) => b.score - a.score)[0];
    panel.innerHTML = `<div class="card"><h2>${esc(top.name)} thắng chung cuộc!</h2><ul class="list">${board}</ul><div class="row">${soloMode ? '<button class="main" id="again">Về màn hình chính</button>' : p?.host ? '<button class="main" id="again">Chơi ván mới</button>' : '<p>Chờ chủ phòng mở ván mới…</p>'}</div></div>`;
    if ($('again')) $('again').onclick = () => { if (soloMode) { link?.close(); link = null; actors.clear(); ents.clear(); time.reset(); pred.reset(); menu(); } else link!.json({ t: 'lobby' }); };
  } else panel.innerHTML = '';
}

// ---------- controls ----------
const down = new Set<string>();
let act = 0, camYaw = Math.PI, camPitch = 0.7, drag = false;
const canAct = () => link && state && state.phase !== PHASE.FINAL;
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat || !canAct()) return;
  down.add(e.code);
  const n = /^(?:Digit|Numpad)([1-5])$/.exec(e.code);
  if (n) act = n[1] === '5' ? (state!.phase === PHASE.LOBBY ? ACT.DANCE : 0) : Number(n[1]);
  if (e.code === 'KeyF') act = ACT.PUSH;
  if (e.code === 'Space' && mine()?.guard) act = ACT.WHISTLE;
  if (e.code === 'F3' || e.code === 'KeyP') $('fps').hidden = !$('fps').hidden;
});
addEventListener('keyup', (e) => down.delete(e.code));
addEventListener('blur', () => down.clear());
canvas.addEventListener('mousedown', (e) => {
  unlock(); drag = true;
  if (document.pointerLockElement === canvas) { if (e.button === 0 && mine()?.guard && state?.phase === PHASE.PLAY) act = ACT.WHISTLE; return; }
  if (state) try { (canvas.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => { /* not allowed here: dragging still works */ }); } catch { /* same */ }
});
addEventListener('mouseup', () => (drag = false));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas && !drag) return;
  camYaw -= Math.max(-120, Math.min(120, e.movementX)) * 0.0026; camPitch = Math.max(0.12, Math.min(1.25, camPitch + Math.max(-120, Math.min(120, e.movementY)) * 0.0022));
});
const held = (...c: string[]) => c.some((k) => down.has(k));
function readInput(): Input {
  const f = +held('KeyW', 'ArrowUp') - +held('KeyS', 'ArrowDown'), r = +held('KeyD', 'ArrowRight') - +held('KeyA', 'ArrowLeft');
  let mx = 0, mz = 0;
  if (f || r) { const a = camYaw + Math.atan2(-r, f); mx = Math.round(Math.sin(a) * 127); mz = Math.round(Math.cos(a) * 127); }
  const i = { mx, mz, btn: (held('ShiftLeft', 'ShiftRight') ? BTN_RUN : 0) | (held('KeyE') ? BTN_WORK : 0), act };
  act = 0; return i;
}

// ---------- every frame ----------
const focus = new THREE.Vector3(6, 0, 4), tmp = { x: 0, z: 0, yaw: 0, mode: 0 }, v3 = new THREE.Vector3();
const out: Input[] = []; let outFirst = 0;
const tags = new Map<string, HTMLSpanElement>();
function label(key: string, text: string, cls: string, x: number, y: number, z: number, used: Set<string>) {
  v3.set(x, y, z).project(camera); if (v3.z > 1) return;
  let s = tags.get(key); if (!s) { s = document.createElement('span'); tags.set(key, s); $('labels').append(s); }
  if (s.textContent !== text) s.textContent = text; if (s.className !== cls) s.className = cls;
  s.style.transform = `translate(${((v3.x + 1) / 2) * innerWidth}px,${((1 - v3.y) / 2) * innerHeight}px) translate(-50%,-100%)`; used.add(key);
}
let last = performance.now() / 1000, avg = 1 / 60, slow = 0, lastHud = 0, stepPhase = 0;
export function frame(nowMs: number, draw = true) {
  const now = nowMs / 1000, dt = Math.max(0, Math.min(0.25, now - last)); last = now;
  avg += (dt - avg) * 0.05;
  // Too slow for this machine? Draw fewer pixels rather than fewer frames.
  slow = avg > 1 / 48 ? slow + dt : 0; if (slow > 2 && ratio > 0.8) { ratio = Math.max(0.75, ratio * 0.82); resize(); slow = 0; avg = 1 / 60; }

  const sent = link ? pred.step(dt, readInput) : null;
  if (sent) { if (!out.length) outFirst = sent.first; out.push(...sent.inputs); if (out.length >= 3) { link!.bin(encodeInputs(outFirst, out.splice(0, 30))); out.length = 0; } }
  time.advance(now, dt);

  crowd.begin();
  for (const [id, info] of ents) {
    const own = id === selfId && pred.body;
    if (own) pred.view(tmp); else if (!time.sample(id, tmp)) continue;
    let a = actors.get(id);
    if (!a) { a = { x: tmp.x, z: tmp.z, yaw: tmp.yaw, look: info.look, guard: info.guard, anim: new Animator(id * 0.618 + 0.1) }; a.anim.yawPrev = tmp.yaw; actors.set(id, a); }
    let dx = tmp.x - a.x, dz = tmp.z - a.z; if (Math.hypot(dx, dz) > 2) dx = dz = 0;
    a.x = tmp.x; a.z = tmp.z; a.yaw = tmp.yaw;
    a.anim.update(dt, tmp.mode, dx, dz, tmp.yaw);
    crowd.draw(a);
  }
  for (const id of actors.keys()) if (!ents.has(id)) actors.delete(id);
  crowd.flush();

  // camera
  const self = actors.get(selfId), spectate = !self;
  if (self) { focus.x = self.x; focus.z = self.z; const s = Math.floor(self.anim.phase * 2); if (s !== stepPhase) { stepPhase = s; if (self.anim.speed > 0.8) sfx.step(self.anim.speed > 3 ? 0.16 : 0.07); } }
  else { const k = 1 - Math.exp(-dt * 2); focus.x += (0 - focus.x) * k; focus.z += (0 - focus.z) * k; if (!state) camYaw += dt * 0.08; }
  const dist = spectate ? 19 : 6, pitch = spectate ? Math.max(0.7, camPitch) : camPitch, fy = spectate ? 0 : 1.15;
  camera.position.set(focus.x - Math.sin(camYaw) * Math.cos(pitch) * dist, fy + Math.sin(pitch) * dist, focus.z - Math.cos(camYaw) * Math.cos(pitch) * dist);
  camera.lookAt(focus.x, fy, focus.z);
  camera.updateMatrixWorld();
  v3.set(focus.x, 0.8, focus.z).project(camera);
  const pw = innerWidth * ratio, ph = innerHeight * ratio;
  hole.uHole.value.set(((v3.x + 1) / 2) * pw, ((v3.y + 1) / 2) * ph, spectate ? 0 : ph * 0.19, dist);

  ring.visible = !!self; if (self) { ring.position.x = self.x; ring.position.z = self.z; }

  // labels, markers, HUD
  const used = new Set<string>(), p = mine();
  if (state && snap) {
    const secret = state.phase === PHASE.PREP || state.phase === PHASE.PLAY;
    for (const pl of state.players) { const a = pl.ent && pl.pid !== me ? actors.get(pl.ent) : null; if (a) label('p' + pl.pid, pl.name, secret && !pl.guard ? 'mate' : '', a.x, 1.72 + Math.max(0, a.anim.pose[P.rootY]), a.z, used); }
    if (p?.guard && snap.target && snap.target < 200) { const a = actors.get(snap.target); if (a) label('mark', '!', 'mark', a.x, 1.62, a.z, used); }
    markers.forEach((m, i) => { m.visible = secret && !p?.guard && !((snap!.done >> i) & 1); m.position.y = 2.15 + Math.sin(now * 2.2 + i) * 0.05; });
    if (now - lastHud > 0.08) {
      lastHud = now;
      const t = Math.ceil(snap.time); $('timer').textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; $('timer').className = state.phase === PHASE.PLAY && t <= 30 ? 'low' : '';
      const n = STATIONS.filter((_, i) => (snap!.done >> i) & 1).length;
      $('quota').textContent = state.phase === PHASE.PREP ? 'Hóa trang' : p?.guard ? `Còn ${snap.whistles} còi, bị phá ${n}/${state.quota}` : `Việc xấu ${n}/${state.quota}, bảo vệ còn ${snap.whistles} còi`;
      let h = '';
      if (state.phase === PHASE.PLAY && !p?.guard && !p?.caught && snap.target >= 200) h = snap.calm > 0 ? `<span class="p">Bảo vệ đang cảnh giác, giả vờ mua sắm ${snap.calm} giây</span>` : `<span class="p"><kbd>E</kbd> Giữ để: ${STATIONS[snap.target - 200].doing}</span>${snap.progress > 0 ? `<div class="bar"><i style="width:${snap.progress * 100}%"></i></div>` : ''}`;
      if (state.phase === PHASE.PREP && !p?.guard) h = '<span class="p">Bạn là nhân vật ở giữa màn hình. Hãy đi đứng như mọi vị khách khác!</span>';
      if ($('prompt').innerHTML !== h) $('prompt').innerHTML = h;
      if (!$('fps').hidden) $('fps').textContent = `${(1 / avg).toFixed(0)} fps  x${ratio.toFixed(2)}\nđệm ${(time.delay * 1000).toFixed(0)} ms\nvẽ ${renderer.info.render.calls} lệnh`;
    }
  } else markers.forEach((m) => (m.visible = false));
  for (const [k, s] of tags) if (!used.has(k)) { s.remove(); tags.delete(k); }
  if (draw) renderer.render(scene, camera);
}
menu();
// Hooks for automated checks (frame-by-frame capture).
const w = window as unknown as Record<string, unknown>;
w.__game = { frame, actors, time, pred, get state() { return state; }, get snap() { return snap; }, down, MODE, renderer, cam: (y: number, p: number) => { camYaw = y; camPitch = p; }, crowd, scene, camera, Animator };
if (!q.has('manual')) renderer.setAnimationLoop((t) => frame(t));
