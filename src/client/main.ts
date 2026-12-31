import './style.css';
import * as THREE from 'three';
import './light.ts';
import { porthole, buildScene, hole, inside, studio } from './scene.ts';
import { CCTV, drawMap, World, type Ctx } from './world.ts';
import { Crowd, type Actor } from './characters.ts';
import { Animator, gaitOf, P } from './pose.ts';
import { around, Rig } from './rig.ts';
import { DISPLAY, Stage } from './stage.ts';
import { Sample } from './sample.ts';
import { Fx as Dust } from './fx.ts';
import { Predictor, Timeline } from './motionview.ts';
import { online, solo, type Link } from './net.ts';
import { announce, chatter, listen, play, setVolume, sfx, unlock, volume } from './audio.ts';
import { ACT, ZIP, BTN_RUN, BTN_WORK, isWork, MODE, type Input } from '../shared/motion.ts';
import { LETTERS, QUIZ } from '../shared/quiz.ts';
import { encodeInputs, EV, EVENTS, isLive, PHASE, PROMPT, type EntInfo, type RoomInfo, type ServerMsg, type Snap } from '../shared/protocol.ts';
import { RIM, RIM_AT, type Rims } from './outline.ts';
import { icon, ITEMS, Things } from './items.ts';
import { crateAt, CRATES, FITTING, BOXES, CHICKEN_DROP, DOORS, EXIT, free, HALF_D, HALF_W, inPit, inWet, lineClear, DROPS, SALES, ST, STATIONS, tally, zoneAt } from '../shared/map.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const q = new URLSearchParams(location.search);
const LAG = Number(q.get('lag')) || 0, JITTER = Number(q.get('jitter')) || 0, SOLO_ONLY = import.meta.env.VITE_SOLO === '1', MAU = import.meta.env.VITE_MAU === '1' ? new Sample() : null;
if (MAU) document.body.classList.add('mau');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
type State = Extract<ServerMsg, { t: 'state' }>; type Fx = Extract<ServerMsg, { t: 'fx' }>;
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage may be blocked */ } } };
const opt = { sfx: 80, music: 50, sens: 100, sharp: 1, ...(() => { try { return JSON.parse(store.get('caidat') ?? '{}'); } catch { return {}; } })() } as { sfx: number; music: number; sens: number; sharp: number };
const applyOpt = () => { volume.sfx = opt.sfx / 100; volume.music = opt.music / 100; setVolume(); store.set('caidat', JSON.stringify(opt)); };
applyOpt();

await Promise.all(['600', '800'].map((w) => document.fonts.load(`${w} 20px "Baloo 2"`, 'Siêu thị ạ')).concat(document.fonts.load(`20px ${DISPLAY}`, 'Siêu thị ạ')).map((p) => p.catch(() => 0)));

// ---------- picture ----------
const canvas = $<HTMLCanvasElement>('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
const built = buildScene(), { scene, markers } = built, world = new World(built);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 90);
const crowd = new Crowd(scene), dust = new Dust(scene), wares = built.wares; scene.environment = studio(renderer);
// Only you see this ring: it answers "which one am I?" in a crowd of lookalikes.
const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.47, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }));
ring.position.y = 0.02; scene.add(ring);
let ratio = Math.min(devicePixelRatio, 1.75) * opt.sharp;
function resize() { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
renderer.compile(scene, camera);
const stage = MAU ? null : new Stage(scene.environment);

// ---------- game state ----------
let link: Link | null = null, state: State | null = null, snap: Snap | null = null, me = 0, selfId = 0, room = '', soloMode = false;
let ents = new Map<number, EntInfo>(), flags = new Map<number, number>();
let actors = new Map<number, Actor>(); const modes = new Map<number, number>(), time = new Timeline(), pred = new Predictor();
let result: Extract<ServerMsg, { t: 'result' }> | null = null, secret: { text: string; done: boolean } | null = null, choice: { options: number[]; chosen: number } | null = null;
let sale: { x: number; z: number } | null = null, starAt = { x: 0, z: 0 }, evTotal = 1;
let pins: { x: number; z: number; text: string; until: number }[] = [];
/** Clips of whistle moments, played back while the round is being unmasked. */
interface Clip { frames: Timeline['frames']; ents: Map<number, EntInfo>; x: number; z: number; text: string; wrong: boolean }
let clips: Clip[] = [], replay: { clip: Clip; tl: Timeline; actors: Map<number, Actor> } | null = null, queue: Clip[] = [];
const mine = () => state?.players.find((p) => p.pid === me);
const amGuard = () => !!mine()?.guard;
const fresh = () => { actors.clear(); modes.clear(); time.reset(); pred.reset(); };

const handlers = {
  status: (t: string) => { $('status').textContent = t; if (t) pred.reset(); },
  snap: (s: Snap) => { snap = s; for (const e of s.ents) flags.set(e.id, e.flags); time.push(s, performance.now() / 1000); pred.server(s); },
  msg: (m: ServerMsg) => {
    if (m.t === 'you') { me = m.pid; pred.reset(); pred.seq = 0; }
    else if (m.t === 'ents') {
      const next = new Map(m.ents.map((e) => [e.id, e]));
      // a new round re-deals ids: forget everyone whose looks changed
      if ([...next.values()].filter((e) => ents.has(e.id) && JSON.stringify(ents.get(e.id)) !== JSON.stringify(e)).length > 3) fresh();
      ents = next; selfId = m.self;
    } else if (m.t === 'state') {
      const was = state?.phase; if (was === PHASE.LOBBY && m.phase === was) arrivals(state!, m); state = m; pred.guard = amGuard();
      if (m.phase !== was) phaseChanged(m.phase);
      ui();
    } else if (m.t === 'world') { world.chicken = m.chicken; world.mannequin = m.mannequin; things.sync(m.things, m.peels, performance.now() / 1000); }
    else if (m.t === 'mission') { if (m.done && !secret?.done) { sfx.mission(); banner('Xong nhiệm vụ bí mật, thêm 2 điểm!', 'good'); } secret = m; ui(); }
    else if (m.t === 'pick') { choice = m; ui(); }
    else if (m.t === 'quiz') { quiz = { who: m.who, q: m.q, a: m.a, at: performance.now() / 1000, mine: 0, pick: 0, right: 0, until: 0 }; if (m.who === selfId) sfx.prompt(); }
    else if (m.t === 'quizend') { if (quiz?.who === m.who) Object.assign(quiz, { pick: m.pick, right: m.right, until: performance.now() / 1000 + 4 }); }
    else if (m.t === 'event') { sale = m.id === EV.SALE ? { x: SALES[m.at].x, z: SALES[m.at].z } : null; starAt = m; evTotal = EVENTS[m.id].seconds; announce(m.id === EV.SALE ? `${EVENTS[m.id].call} ở ${SALES[m.at].name}` : EVENTS[m.id].call); }
    else if (m.t === 'result') { result = m; ui(); }
    else if (m.t === 'error') { $('status').textContent = m.text; setTimeout(() => ($('status').textContent = ''), 3500); if (!state) { link?.close(); link = null; q.delete('room'); history.replaceState(null, '', location.pathname); menu(); } }
    else if (m.t === 'fx') fx(m);
  },
};
/** Rings for people who come in while the room is waiting, not for computer players or a connection that only blinked. */
const leftAt = new Map<string, number>();
function arrivals(old: State, now: State) {
  const t = performance.now(), people = (s: State) => s.players.filter((p) => p.online && !p.bot && p.pid !== me), was = people(old), here = people(now);
  // by seat to see who is new, by name to know them again: leaving the waiting room gives the seat up
  for (const p of was) if (!here.some((n) => n.pid === p.pid)) leftAt.set(p.name, t);
  if (here.some((n) => !was.some((p) => p.pid === n.pid) && t - (leftAt.get(n.name) ?? -1e9) > 4000)) sfx.ting();
}
function phaseChanged(ph: number) {
  if (ph !== PHASE.REVEAL) { result = null; replay = null; queue = []; }
  if (overlay === 'name') show('');
  if (ph === PHASE.PREP) { fresh(); world.reset(); things.reset(); slipped.clear(); clips = []; pins = []; secret = choice = null; follow = -1; tips.clear(); camPitch = 0.3; startDraw(); } else endDraw();
  if (ph === PHASE.LOBBY) { fresh(); world.reset(); things.reset(); slipped.clear(); }
  if (ph === PHASE.REVEAL) { queue = [...clips].sort((a, b) => +b.wrong - +a.wrong).slice(0, 2); camT = 0; follow = -1; choice = null; }
}
function keep(m: Fx, text: string, wrong: boolean) {
  const was = ents; setTimeout(() => { if (time.frames.length > 30 && state && isLive(state.phase) || state?.phase === PHASE.REVEAL) clips.push({ frames: time.frames.slice(-54), ents: was, x: m.x, z: m.z, text, wrong }); }, wrong ? 1500 : 60);
}
function fx(m: Fx) {
  const g = amGuard(), { x, z } = m, now = performance.now() / 1000;
  switch (m.kind) {
    case 'whistle': sfx.whistle(x, z); break;
    case 'push': sfx.push(x, z, !!m.n); break;
    case 'bell': sfx.bell(); banner(g ? 'Tìm người thật giữa đám khách!' : 'Giả vờ cho khéo vào nhé!'); break;
    case 'done': sfx.mischief(m.n!, x, z); if (!g) { setTimeout(sfx.done, 250); banner(m.n === ST.STICKER ? 'Đã dán! Ai cũng có cớ đá bảo vệ rồi' : `Xong việc: ${STATIONS[m.n!].doing}`, 'good'); } break;
    case 'noise': sfx.mischief(m.n!, x, z); if (m.n === ST.CANS || m.n === ST.MUSIC) banner('Nghe thấy tiếng gì đó…'); break;
    case 'alarm': sfx.alarm(); banner(`${STATIONS[m.n!].area}: ${STATIONS[m.n!].alarm}`, 'bad'); pins.push({ x, z, text: STATIONS[m.n!].area, until: now + 16 }); break;
    case 'caught': sfx.caught(); banner(`${m.text} đã bị tóm!`, g ? 'good' : 'bad'); keep(m, `${m.text} bị tóm`, false); break;
    case 'scold': sfx.scold(x, z); banner(g ? 'Bắt nhầm khách rồi!' : 'Bảo vệ bắt nhầm khách!', g ? 'bad' : 'good'); keep(m, 'Bắt oan khách vô tội', true); break;
    case 'ask': sfx.ask(x, z); break;
    case 'reply': sfx.reply(x, z, !!m.n, 220 + ((m.b ?? 0) * 37) % 160); break;
    case 'pass': sfx.pass(x, z); if (m.b === selfId) banner('Bạn đang ôm con gà!'); break;
    case 'pick': sfx.pick(x, z); if (m.b === selfId) banner(`${ITEMS[m.n!].name}: ${ITEMS[m.n!].tip}`); break;
    case 'sip': sfx.sip(x, z); break;
    case 'hic': sfx.hic(x, z, 300 + ((m.b ?? 0) * 37) % 190); { const a = actors.get(m.b!); if (a) a.anim.hicT = 0; } break;
    case 'box': case 'unbox': sfx.box(x, z, m.kind === 'box'); break;
    case 'drop': sfx.box(x, z, false); { const me = actors.get(selfId); if (!g && me && Math.hypot(me.x - x, me.z - z) < 4) banner('Đã thả ma nơ canh xuống. Hai người giữ E để khiêng tiếp.'); } break;
    case 'lamp': sfx.lamp(x, z); if (g) banner('Đèn soi đang bật: tìm bàn tay phát sáng!'); else banner('Bảo vệ bật đèn soi, ai vừa phá đồ thì tránh xa!', 'bad'); break;
    case 'slip': slipped.set(m.b!, now); things.slip(m.n!, x, z); sfx.slip(x, z); if (m.b === selfId) banner('Giẫm phải vỏ chuối!', 'bad'); break;
    case 'crash': { // into the shelves at a run
      const far = Math.hypot(x - focus.x, z - focus.z); wares.knock(x, z, m.n ?? 1); dust.smack(x, 0.9, z, 1); sfx.crash(x, z); if (far < 6) dust.shake = Math.max(dust.shake, (1 - far / 6) * 0.9); break; }
    case 'bump': { const far = Math.hypot(x - focus.x, z - focus.z); dust.smack(x, 0.8, z, 1); sfx.push(x, z, true); if (far < 5) dust.shake = Math.max(dust.shake, (1 - far / 5) * 0.7); break; }
    case 'door': world.door(x, z, now); sfx.door(x, z); break;
    case 'dress': world.dress(now); sfx.curtain(x, z); break;
    case 'open': announce('Siêu thị sắp đóng cửa, mời quý khách ra về'); banner(g ? 'Chúng nó phá đủ rồi! Chặn ở cửa ra!' : 'Phá đủ rồi! Đi ra cửa như khách bình thường', g ? 'bad' : 'good'); break;
    case 'escape': sfx.escape(); banner(`${m.text} đã thoát!`, g ? 'bad' : 'good'); break;
  }
}
const things = new Things(scene, porthole), slipped = new Map<number, number>();
let bannerT = 0;
function banner(t: string, cls = '') { const b = $('banner'); b.textContent = t; b.className = 'on ' + cls; clearTimeout(bannerT); bannerT = window.setTimeout(() => (b.className = cls), 3000); }

// ---------- menus ----------
const panel = $('panel');
let myName = store.get('ten') ?? '', overlay = '';
const newCode = () => Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
let listT = 0;
/** The front of the game: a title card, then price tags to pick from. ?menu=solo opens a page directly. */
let opened = q.has('menu') || q.has('room'), page = q.get('menu') || 'home', fromKeys = false;
const tag = (id: string, text: string, note = '', cls = '') => `<button class="tag ${cls}" id="${id}"><b>${text}</b>${note ? `<small>${note}</small>` : ''}</button>`;
function menu(to = page) {
  const was = page; page = to; state = null; $('hud').hidden = true; $('cover').hidden = true; endDraw(); play('lobby'); chatter(false); clearInterval(listT);
  if (MAU) {
    panel.innerHTML = `<div class="card"><h1>Góc mẫu</h1><p>Khu Hàng khô với ánh sáng, nhân vật, cú ngã và hàng hóa làm mới. Không tính giờ, không bị bắt: cứ đi lại và xô người vào kệ.</p><div class="row"><button class="main" id="sa">Vào xem</button></div><div class="row gap"><button id="set">Cài đặt</button></div></div>`;
    $('sa').onclick = () => { unlock(); soloMode = true; panel.innerHTML = ''; link = solo('Khách', false, handlers, LAG, JITTER); canvas.focus(); }; $('set').onclick = () => { unlock(); show('set'); }; return;
  }
  stage!.open = opened ? 1 : 0;
  if (!opened) { panel.innerHTML = '<button class="press" id="press">Bấm phím bất kỳ để bắt đầu</button>'; return; }
  const asked = (q.get('room') ?? '').toUpperCase(), typed = $<HTMLInputElement>('name')?.value; if (typed !== undefined) myName = typed.trim() || myName;
  const extra = tag('how', 'Cách chơi', '', 'thin') + tag('set', 'Cài đặt', '', 'thin'), solos = tag('sa', 'Làm kẻ phá hoại', 'Trà trộn vào đám khách rồi quậy', 'red') + tag('sg', 'Làm bảo vệ', 'Tìm người thật và thổi còi', 'blue'), goBack = '<button class="back" id="back">Quay lại</button>';
  const pages: Record<string, string> = {
    home: SOLO_ONLY ? solos + extra : (asked ? tag('go', `Vào phòng ${esc(asked)}`, 'Bạn bè đang chờ', 'red') + tag('other', 'Phòng khác', '', 'yellow') : tag('make', 'Tạo phòng', 'Rủ bạn bè, tối đa 7 người', 'red') + tag('find', 'Tìm phòng', 'Nhập mã hoặc vào phòng đang mở', 'yellow')) + tag('bots', 'Tập với máy', '', 'blue') + extra,
    create: tag('priv', 'Riêng tư', 'Chỉ vào được bằng mã hoặc link', 'red') + tag('pub', 'Công khai', 'Ai cũng thấy và vào được', 'yellow') + goBack,
    solo: solos + goBack,
    find: `<div class="bill"><h2>Tìm phòng</h2><form class="row" id="byCode"><input id="code" maxlength="8" placeholder="Mã phòng" aria-label="Mã phòng" autocomplete="off"><button class="main">Vào</button></form><h3>Phòng đang mở</h3><div id="rooms"><p>Đang tìm phòng…</p></div></div>${goBack}`,
  };
  if (!pages[page] || (SOLO_ONLY && page !== 'home')) page = 'home';
  panel.innerHTML = `<nav class="front ${was === page ? 'in' : ''}"><label class="badge"><span>Xin chào, tôi là</span><input id="name" maxlength="16" value="${esc(myName)}" placeholder="Tên của bạn" autocomplete="off"></label><div class="tags">${pages[page]}</div></nav>`;
  const name = () => { myName = $<HTMLInputElement>('name').value.trim() || 'Khách'; store.set('ten', myName); unlock(); return myName; };
  const enter = (code: string, pub?: boolean) => {
    if (!/^[A-Z0-9]{4,8}$/.test(code)) { $('status').textContent = 'Mã phòng gồm 4–8 chữ hoặc số.'; return; }
    clearInterval(listT); $('status').textContent = '';
    if ($('name')) name(); room = code; soloMode = false; history.replaceState(null, '', `?room=${code}${LAG ? '&lag=' + LAG : ''}${JITTER ? '&jitter=' + JITTER : ''}`);
    panel.innerHTML = '<p class="wait alone">Đang vào phòng…</p>'; link = online(code, () => myName, handlers, LAG, JITTER, pub, () => enter(newCode(), pub));
  };
  const start = (g: boolean) => { clearInterval(listT); soloMode = true; const n = name(); panel.innerHTML = ''; link = solo(n, g, handlers, LAG, JITTER); canvas.focus(); };
  const on = (id: string, f: () => void) => { const b = $(id); if (b) b.onclick = () => { unlock(); sfx.beep(); f(); }; };
  on('make', () => menu('create')); on('find', () => menu('find')); on('bots', () => menu('solo')); on('back', () => menu('home'));
  on('sa', () => start(false)); on('sg', () => start(true)); on('how', () => show('how')); on('set', () => show('set'));
  on('go', () => enter(asked)); on('other', () => { q.delete('room'); history.replaceState(null, '', location.pathname); menu('home'); });
  on('pub', () => enter(newCode(), true)); on('priv', () => enter(newCode(), false));
  for (const b of panel.querySelectorAll<HTMLElement>('.tag')) b.onpointerenter = () => sfx.beep();
  if (page === 'find') $('code').focus(); else if (fromKeys) panel.querySelector<HTMLElement>('.tag')?.focus();
  if (page !== 'find') return;
  $('byCode').onsubmit = (e) => { e.preventDefault(); enter($<HTMLInputElement>('code').value.trim().toUpperCase()); };
  const list = async () => {
    let html = '<p>Không tải được danh sách phòng.</p>';
    try {
      const rs = await (await fetch('/api/rooms')).json() as RoomInfo[];
      html = rs.length ? `<ul class="list rooms">${rs.map((r) => `<li><span><b>${esc(r.host || r.code)}</b><small>${esc(r.code)}, ${r.players}/${r.max} người${r.playing ? ', đang chơi' : ''}</small></span><button data-code="${esc(r.code)}" ${r.players >= r.max ? 'disabled' : ''}>${r.players >= r.max ? 'Đầy' : 'Vào'}</button></li>`).join('')}</ul>` : '<p>Chưa có phòng nào đang mở. Bạn tạo phòng đầu tiên đi!</p>';
    } catch { /* shown below */ }
    const box = $('rooms'); if (!box || box.dataset.h === html) return;
    box.dataset.h = html; box.innerHTML = html;
    for (const b of box.querySelectorAll<HTMLButtonElement>('[data-code]')) b.onclick = () => enter(b.dataset.code!);
  };
  void list(); listT = window.setInterval(() => { if (!document.hidden) void list(); }, 4000);
}
/** Any key or click lifts the title card; then arrows, Enter and Esc work the menu. */
const openUp = (keys: boolean) => { if (opened || MAU) return false; opened = true; fromKeys = keys; unlock(); sfx.whistle(0, 0); menu('home'); return true; };
addEventListener('pointerdown', () => { if (!openUp(false)) fromKeys = false; });
addEventListener('keydown', (e) => {
  if (MAU || (state && state.phase !== PHASE.LOBBY) || e.repeat && e.code !== 'ArrowDown' && e.code !== 'ArrowUp') return;
  if (!opened) { if (!['Tab', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'AltLeft', 'MetaLeft', 'F5', 'F11', 'F12'].includes(e.code) && !e.ctrlKey && !e.metaKey) { e.preventDefault(); openUp(true); } return; }
  if (e.code === 'Escape') { if (overlay) show(''); else if (!state && $('back')) $('back').click(); return; }
  if (state || overlay || (e.code !== 'ArrowDown' && e.code !== 'ArrowUp')) return;
  const l = [...panel.querySelectorAll<HTMLElement>('#name, .tag, #code, .bill button, .back')], i = l.indexOf(document.activeElement as HTMLElement); e.preventDefault(); fromKeys = true;
  l[(i + (e.code === 'ArrowDown' ? 1 : l.length - 1) + (i < 0 && e.code === 'ArrowUp' ? 1 : 0)) % l.length]?.focus(); sfx.beep();
});

// ---------- drawing lots: who is the guard this round? ----------
let drawT = 0;
function endDraw() { clearTimeout(drawT); $('draw').hidden = true; }
function startDraw() {
  const st = state!, el = $('draw'), names = st.players, wins = names.flatMap((p, i) => (p.guard ? [i] : [])), win = wins[0] ?? -1, g = amGuard();
  if (mine()?.late || win < 0) return endDraw();
  clearTimeout(drawT); down.clear(); el.hidden = false;
  const card = () => {
    const boss = wins.map((i) => names[i].name).join(' và '), pal = wins.map((i) => names[i]).find((p) => p.pid !== me)?.name;
    el.innerHTML = `<div class="you ${g ? 'g' : 'a'}"><span>Bạn là</span><b>${g ? 'Bảo vệ' : 'Kẻ phá hoại'}</b><p>${g ? `Tìm người thật giữa đám khách và thổi còi bắt.${pal ? ` Bạn trực cùng ${esc(pal)}, dùng chung số còi.` : ''}` : `Trà trộn vào đám khách, phá ${st.quota} việc rồi đi ra cửa. Bảo vệ là ${esc(boss)}.`}</p></div>`;
    if (g) sfx.bell(); else sfx.mission();
    drawT = window.setTimeout(endDraw, 2000);
  };
  if (soloMode && st.round === 1) return card(); // practice: you picked your side yourself
  el.innerHTML = `<div class="lots"><h2>Bốc thăm bảo vệ</h2><ul>${names.map((p) => `<li>${esc(p.name)}</li>`).join('')}</ul></div>`;
  const li = [...el.querySelectorAll('li')], n = li.length, total = n * Math.max(2, Math.round(11 / n)) + win; let i = 0;
  const hop = () => {
    li.forEach((x, c) => (x.className = c === i % n ? 'on' : ''));
    if (i === total) { wins.forEach((w) => (li[w].className = 'on win')); sfx.done(); drawT = window.setTimeout(card, 800); return; }
    sfx.beep(); const left = total - i++; drawT = window.setTimeout(hop, left > 5 ? 85 : 85 + (6 - left) * 48);
  };
  hop();
}
const MAX = 7; // seats in a room
const k = (s: string) => `<kbd>${s}</kbd>`;
function show(what: string) {
  overlay = what; const o = $('over'); o.hidden = !what; if (!what) return;
  document.exitPointerLock?.();
  if (what === 'how') o.innerHTML = `<div class="card wide"><h2>Cách chơi</h2><p class="tight">Lại gần thứ gì mà nó sáng viền là dùng được: viền vàng là chỗ phá, viền xanh là đồ nhặt, cửa kho, phòng thử và bàn camera. Chỉ bảo vệ chạy được. Bảo vệ đang chạy mà đâm vào ai thì người đó ngã, húc vào kệ thì hàng đổ đầy sàn.</p><div class="cols">
    <section><h3 class="t">Kẻ phá hoại</h3><ol><li>Đi đứng y như khách thường. Không ai chạy được ngoài bảo vệ, nên phá xong phải lẫn vào đám đông cho khéo.</li><li>Tới chỗ có số đỏ, giữ ${k('E')} để phá. Đủ số việc thì cửa ra mở.</li><li>Bảo vệ hỏi thì chọn đáp án A, B, C, D bằng phím ${k('1')} đến ${k('4')} trong 12 giây. Chỉ được chọn một lần. Sai hoặc hết giờ thì nhân vật lúng túng.</li><li>Loa thông báo gì, cả siêu thị làm theo. Bạn cũng phải làm theo.</li><li>Đi bộ ra cửa. Chỉ cần một người thoát là thắng.</li></ol></section>
    <section><h3 class="b">Bảo vệ</h3><ol><li>Khách do máy điều khiển cũng ngớ ngẩn, nên đừng vội.</li><li>Lại gần và bấm ${k('E')}, rồi chọn loại câu hỏi. Bạn sẽ thấy khách chọn đáp án nào. Khách máy cũng có lúc trả lời sai. Có câu trả lời rồi phải đợi 15 giây mới hỏi tiếp được.</li><li>Chắc chắn rồi thì ${k('Chuột trái')} để thổi còi. Bắt oan mất một còi, hết còi là thua.</li><li>Có chuông báo thì chạy tới, thủ phạm còn quanh đó.</li><li>Bàn bảo vệ xem được camera, nhưng lúc đó bạn đứng yên.</li></ol></section></div>
    <h3>Đồ nhặt được</h3><p class="tight">Bấm ${k('R')} để nhặt, bấm lần nữa để dùng, mỗi lần giữ một món. Dùng xong phải đợi 30 giây mới nhặt được món mới. Bục vàng là đồ cho kẻ phá hoại, bục xanh là đồ cho bảo vệ. ${Object.values(ITEMS).map((i) => `<b>${i.name}</b>: ${i.tip}`).join('. ')}. Khách máy cũng dùng đồ, và ai tay dính màu mà xô người khác thì người đó cũng dính.</p>
    <h3>Mỗi khu một kiểu</h3><p class="tight">Hải sản sàn ướt, bảo vệ chạy là ngã. Nhà bóng đi chậm nhưng che nửa người. Phòng thử giúp đổi quần áo, mỗi vòng một lần. Tường TV khu điện tử chiếu chỗ bảo vệ đứng. Kẻ phá hoại đi tắt được qua cửa kho. Ma-nơ-canh phải hai người khiêng, mỗi vòng tới một điểm khác nhau mà bảo vệ không biết. Đưa tới nơi thì mỗi người được 3 điểm và tính là 2 việc.</p>
    <div class="row gap"><button class="main" id="ok">Hiểu rồi</button></div></div>`;
  else if (what === 'name') {
    o.innerHTML = `<form class="card" id="nameForm"><h2>Đổi tên</h2><label>Tên của bạn<input id="newName" maxlength="16" value="${esc(mine()?.name ?? myName)}" autocomplete="off"></label><div class="row"><button class="main">Lưu</button><button type="button" id="ok">Thôi</button></div></form>`;
    $<HTMLInputElement>('newName').select();
    $('nameForm').onsubmit = (e) => { e.preventDefault(); const n = $<HTMLInputElement>('newName').value.trim(); if (!n) return $('newName').focus(); myName = n; store.set('ten', n); link?.json({ t: 'name', name: n }); show(''); };
  } else {
    const sl = (id: keyof typeof opt, t: string, a: number, b: number) => `<label class="sl"><span>${t}</span><input type="range" id="o_${id}" min="${a}" max="${b}" value="${opt[id]}"></label>`;
    o.innerHTML = `<div class="card"><h2>Cài đặt</h2>${sl('sfx', 'Tiếng động', 0, 100)}${sl('music', 'Nhạc', 0, 100)}${sl('sens', 'Độ nhạy chuột', 30, 220)}
      <label class="sl"><span>Hình ảnh</span><select id="o_sharp"><option value="1">Nét</option><option value="0.75">Vừa</option><option value="0.55">Nhẹ máy</option></select></label>
      <div class="row gap"><button class="main" id="ok">Xong</button>${state ? '<button id="quit">Rời phòng</button>' : ''}</div></div>`;
    for (const id of ['sfx', 'music', 'sens'] as const) $<HTMLInputElement>('o_' + id).oninput = (e) => { opt[id] = Number((e.target as HTMLInputElement).value); applyOpt(); if (id === 'sfx') sfx.beep(); };
    const s = $<HTMLSelectElement>('o_sharp'); s.value = String(opt.sharp); s.onchange = () => { opt.sharp = Number(s.value); ratio = Math.min(devicePixelRatio, 1.75) * opt.sharp; resize(); applyOpt(); };
    if ($('quit')) $('quit').onclick = leave;
  }
  $('ok').onclick = () => show('');
}
function leave() { show(''); link?.close(); link = null; snap = null; ents.clear(); fresh(); world.reset(); things.reset(); slipped.clear(); if (!soloMode) history.replaceState(null, '', location.pathname); q.delete('room'); fromKeys = false; menu('home'); }
$('gear').onclick = () => show('set');

const KEYS = {
  move: `<span>${k('WASD')}đi</span>`, run: `<span>${k('Shift')}chạy</span>`,
  act: `<span>${k('1')}ngắm</span><span>${k('2')}gãi đầu</span><span>${k('3')}điện thoại</span><span>${k('4')}đơ</span>`,
};
/** Name plates stand under the people they belong to. */
function place() {
  const l = panel.querySelectorAll<HTMLElement>('.seats li'); l.forEach((li, i) => { const p = stage!.plate(i); li.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translateX(-50%)`; li.style.width = `${Math.min(170, p.w - 6).toFixed(0)}px`; });
}
function ui() {
  if (!state) return;
  const p = mine(), ph = state.phase, live = isLive(ph), playing = ph === PHASE.PREP || live, out = !!(p?.caught || p?.escaped);
  $('hud').hidden = ph === PHASE.LOBBY; // the waiting room is a plain screen, the shop opens when the round starts
  $('cover').hidden = !(ph === PHASE.PREP && p?.guard);
  if (!$('cover').hidden) $('cover').innerHTML = '<div><b>Bạn là bảo vệ</b>Quay mặt đi chờ mọi người trà trộn vào đám khách…</div>';
  $('role').textContent = `Vòng ${state.round}/${state.rounds}: ${p?.guard ? 'Bảo vệ' : p?.late ? 'Vòng sau bạn vào chơi' : p?.escaped ? 'Đã thoát' : p?.caught ? 'Đã bị tóm' : 'Kẻ phá hoại'}`;
  $('role').className = p?.guard ? 'guard' : '';
  $('top').hidden = !playing; $('mini').hidden = !live && ph !== PHASE.PREP;
  $('team').innerHTML = ph === PHASE.FINAL ? '' : state.players.map((x) => `<li class="${x.late ? '' : x.caught ? 'off' : x.escaped ? 'win' : ''}">${esc(x.name)}${x.guard ? ' (bảo vệ)' : x.late ? ' (đang xem)' : x.escaped ? ' (đã thoát)' : ''}: ${x.score}</li>`).join('');
  $('team').hidden = !$('team').innerHTML;
  $('secret').hidden = !secret || !playing || !!p?.guard; if (secret) $('secret').innerHTML = `<b>${secret.done ? 'Xong! +2' : 'Nhiệm vụ bí mật'}</b>${esc(secret.text)}`; $('secret').className = secret?.done ? 'done' : '';
  $('keys').hidden = ph === PHASE.REVEAL || ph === PHASE.FINAL;
  $('keys').innerHTML = MAU ? KEYS.move + `<span>${k('F')}xô người trước mặt</span><span>${k('R')}tự ngã</span><span>${k('1')}${k('2')}${k('3')}${k('4')}diễn</span><span>${k('P')}đo khung hình</span>` : out && playing ? `<span>${k('Chuột trái')}đổi người để xem</span>` : p?.guard ? KEYS.move + KEYS.run + `<span>${k('Chuột trái')}thổi còi bắt</span><span>${k('E')}hỏi thăm</span><span>${k('R')}nhặt, dùng đồ</span>`
    : KEYS.move + `<span>${k('E')}phá</span><span>${k('R')}nhặt, dùng đồ</span><span>${k('Q')}chuyền gà</span><span>${k('F')}xô</span>` + KEYS.act;
  const board = [...state.players].sort((a, b) => b.score - a.score).map((x, i) => `<li><span>${ph === PHASE.FINAL ? `${i + 1}. ` : ''}${esc(x.name)}${x.host ? ' (chủ phòng)' : ''}${x.online ? '' : ' (mất mạng)'}</span><b>${x.score}</b></li>`).join('');
  if (ph === PHASE.LOBBY) {
    document.exitPointerLock?.();
    if (soloMode || MAU) { panel.innerHTML = ''; return; } // practice goes straight into the round
    const host = !!p?.host, n = state.players.length, lastBot = state.players.findLast((x) => x.bot);
    const seats = Array.from({ length: MAX }, (_, i) => {
      const x = state!.players[i];
      if (!x) return `<li class="free">${host && i === n ? '<button id="bot">Thêm máy</button>' : ''}</li>`;
      const tag = [x.pid === me ? 'bạn' : '', x.host ? 'chủ phòng' : '', x.bot ? 'máy' : ''].filter(Boolean).join(', ');
      return `<li style="--c:${Stage.ink(i)}" class="${x.pid === me ? 'me' : ''}"><b>${esc(x.name)}</b>${tag ? `<small>${tag}</small>` : ''}${x.pid === me ? '<button id="rename">Đổi tên</button>' : ''}${host && x === lastBot ? '<button id="nobot">Bớt máy</button>' : ''}</li>`;
    }).join('');
    const hadFocus = document.activeElement?.id;
    panel.innerHTML = `<div class="room"><header><div class="ticket"><span>Mã phòng</span><b class="bigcode">${room}</b><button id="copy">Chép link mời</button></div>
      <div class="vis">${host ? `<div class="seg"><button id="vis1" class="${state.pub ? 'on' : ''}" aria-pressed="${state.pub}">Công khai</button><button id="vis0" class="${state.pub ? '' : 'on'}" aria-pressed="${!state.pub}">Riêng tư</button></div>` : ''}<p>${state.pub ? 'Phòng công khai: ai cũng thấy và vào được.' : 'Phòng riêng tư: chỉ vào bằng mã hoặc link.'}</p></div>
      <div class="tools"><button id="how2">Cách chơi</button><button id="set2">Cài đặt</button><button id="out2">Rời phòng</button></div></header>
      <ul class="seats">${seats}</ul>
      <footer>${host ? `<button class="go" id="start" ${n < 2 ? 'disabled' : ''}>Chơi!</button>` : '<p class="wait">Chờ chủ phòng bấm Chơi…</p>'}<p class="note">${n < 2 ? 'Cần ít nhất 2 người. Rủ thêm bạn hoặc thêm máy.' : `Vào trận, ngoại hình mỗi người được bốc ngẫu nhiên. Chỉ đồng đội nhận ra nhau.${n >= MAX ? ' Đủ 7 người nên có 2 bảo vệ.' : ''}`}</p></footer></div>`;
    place(); if (hadFocus) $(hadFocus)?.focus();
    $('copy').onclick = async () => { const u = `${location.origin}/?room=${room}`; try { await navigator.clipboard.writeText(u); $('copy').textContent = 'Đã chép!'; } catch { $('status').textContent = 'Link mời: ' + u; } };
    $('rename').onclick = () => show('name'); $('how2').onclick = () => show('how'); $('set2').onclick = () => show('set'); $('out2').onclick = leave;
    if (host) {
      $('vis1').onclick = () => link!.json({ t: 'pub', on: true }); $('vis0').onclick = () => link!.json({ t: 'pub', on: false });
      if ($('bot')) $('bot').onclick = () => link!.json({ t: 'bot' });
      if ($('nobot')) $('nobot').onclick = () => link!.json({ t: 'nobot' });
      $('start').onclick = () => { unlock(); link!.json({ t: 'start' }); };
    }
  } else if (ph === PHASE.REVEAL && result) {
    document.exitPointerLock?.();
    panel.innerHTML = `<div class="card side"><h2 class="${result.winner === 'guard' ? 'b' : 't'}">${result.winner === 'guard' ? 'Bảo vệ thắng!' : 'Phe Phá Hoại thắng!'}</h2><p>${esc(result.reason)}.</p>
      ${result.awards.map((a, i) => `<div class="award" style="animation-delay:${0.5 + i * 0.5}s"><b>${esc(a.title)}</b><span>${esc(a.name)}, ${esc(a.detail)}</span></div>`).join('')}<ul class="list">${board}</ul><p class="tight">${state.round < state.rounds ? 'Sắp đổi bảo vệ…' : 'Đang tổng kết…'}</p></div>`;
  } else if (ph === PHASE.FINAL) {
    const top = [...state.players].sort((a, b) => b.score - a.score)[0];
    panel.innerHTML = `<div class="card"><h2>${esc(top.name)} thắng chung cuộc!</h2><ul class="list">${board}</ul><div class="row">${soloMode ? '<button class="main" id="again">Về màn hình chính</button>' : p?.host ? '<button class="main" id="again">Chơi ván mới</button>' : '<p>Chờ chủ phòng mở ván mới…</p>'}</div></div>`;
    if ($('again')) $('again').onclick = () => { if (soloMode) leave(); else link!.json({ t: 'lobby' }); };
  } else if (ph === PHASE.PLAY && p?.caught && !p.late && choice?.options.length === 2) {
    document.exitPointerLock?.();
    panel.innerHTML = `<div class="card bottom"><h3>Bạn giữ phòng loa. Chọn sự kiện sắp tới:</h3><div class="row">${choice.options.map((o, i) => `<button class="${choice!.chosen === i ? 'main' : ''}" data-n="${i}" ${choice!.chosen >= 0 ? 'disabled' : ''}>${EVENTS[o].name}</button>`).join('')}</div></div>`;
    for (const b of panel.querySelectorAll<HTMLButtonElement>('[data-n]')) b.onclick = () => { sfx.beep(); link!.json({ t: 'pick', n: Number(b.dataset.n) }); };
  } else panel.innerHTML = '';
}

// ---------- controls ----------
const down = new Set<string>();
/** The question on the table, whether put to you or by you. mine: what you chose, shown at once rather than after the round trip. */
let quiz: { who: number; q: string; a: string[]; at: number; mine: number; pick: number; right: number; until: number } | null = null, asking = false;
let act = 0, camYaw = Math.PI, camPitch = 0.3, drag = false, tv = 0, follow = -1, camT = 0;
const canAct = () => link && state && $('draw').hidden && state.phase !== PHASE.LOBBY && state.phase !== PHASE.FINAL && !overlay;
const watching = () => amGuard() && pred.body?.mode === MODE.WATCH;
const spectating = () => !!state && isLive(state.phase) && !!(mine()?.caught || mine()?.escaped);
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyO' && !e.repeat && state) return show(overlay ? '' : 'set');
  if (e.code === 'KeyH' && !e.repeat && state) return show(overlay ? '' : 'how');
  if (e.repeat || !canAct()) return;
  down.add(e.code);
  let n = Number(/^(?:Digit|Numpad)([1-5])$/.exec(e.code)?.[1] ?? 0); const g = amGuard();
  if (snap?.asked && quiz?.who === selfId) {
    if (!n && performance.now() / 1000 - quiz.at > 0.9) n = LETTERS.indexOf(e.code.replace('Key', '')) + 1; // the letters too, once fingers are off the walking keys
    if (n && n < 5 && !quiz.mine && !quiz.right) { quiz.mine = n; act = ACT.REPLY + n; sfx.beep(); }
    return;
  }
  if (n && n < 5 && snap?.key) act = ACT.REPLY + n;
  else if (n && n < 5 && asking) { if (snap?.target && snap.target < PROMPT.STATION && snap.target !== PROMPT.DESK) { act = ACT.ASK + n; asking = false; } else sfx.beep(false); }
  else if (n) act = n === 5 ? (isLive(state!.phase) ? 0 : ACT.DANCE) : n;
  if (e.code === 'KeyF') act = ACT.PUSH;
  if (e.code === 'KeyQ' && !g) act = ACT.PASS;
  if (e.code === 'KeyR' && !MAU) act = ACT.USE;
  if (e.code === 'KeyE' && g) {
    if (watching()) tv = (tv + 1) % CCTV.length;
    else if (snap?.target === PROMPT.DESK) act = ACT.WATCH;
    else if (snap && snap.ask > 0) { sfx.beep(false); } else if (asking || snap?.target) { asking = !asking; sfx.beep(); }
  }
  if (e.code === 'Space' && g) act = ACT.WHISTLE;
  if (MAU && e.code === 'KeyR' && !e.repeat) MAU.trip(me);
  if (e.code === 'F3' || e.code === 'KeyP') $('fps').hidden = !$('fps').hidden;
});
addEventListener('keyup', (e) => down.delete(e.code));
addEventListener('blur', () => down.clear());
canvas.addEventListener('mousedown', (e) => {
  unlock(); drag = true; if (overlay) return;
  if (spectating()) { const l = mates(); follow = follow + 1 >= l.length ? -1 : follow + 1; return; }
  if (watching()) { tv = (tv + 1) % CCTV.length; return; }
  if (document.pointerLockElement === canvas) { if (e.button === 0 && amGuard() && isLive(state?.phase ?? 0)) act = ACT.WHISTLE; return; }
  if (canAct()) try { (canvas.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => { /* not allowed here: dragging still works */ }); } catch { /* same */ }
});
addEventListener('mouseup', () => (drag = false));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas && !drag) return;
  const c = (v: number) => Math.max(-120, Math.min(120, v)) * (opt.sens / 100);
  camYaw -= c(e.movementX) * 0.0026; camPitch = Math.max(-0.12, Math.min(0.62, camPitch + c(e.movementY) * 0.0022));
});
const held = (...c: string[]) => c.some((x) => down.has(x));
function readInput(): Input {
  const f = +held('KeyW', 'ArrowUp') - +held('KeyS', 'ArrowDown'), r = +held('KeyD', 'ArrowRight') - +held('KeyA', 'ArrowLeft');
  let mx = 0, mz = 0;
  if (f || r) { const a = camYaw + Math.atan2(-r, f); mx = Math.round(Math.sin(a) * 127); mz = Math.round(Math.cos(a) * 127); }
  const i = { mx, mz, btn: (held('ShiftLeft', 'ShiftRight') ? BTN_RUN : 0) | (held('KeyE') && !amGuard() ? BTN_WORK : 0), act };
  act = 0; return i;
}
const mates = () => (state?.players ?? []).filter((x) => x.ent && x.pid !== me && actors.has(x.ent) && !x.guard);

// ---------- camera ----------
const focus = new THREE.Vector3(14, 0, 12), eye = new THREE.Vector3(), look = new THREE.Vector3(14, 1.35, 12), v3 = new THREE.Vector3();
let arm = 4.4, inShelf = 0, camCut = true, lean = 0, leanTo = 1;
const TALL = BOXES.filter((b) => b.h > 1.5);
/** Third person at head height. The view never climbs over the shelves: turn a corner to see round it. */
function chase(x: number, z: number, yaw: number, pitch: number, want: number, dt: number) {
  const cp = Math.cos(pitch), bx = -Math.sin(yaw) * cp, bz = -Math.cos(yaw) * cp, by = Math.sin(pitch), y0 = 1.32;
  let hard = want, soft = want, buried = 0, wall: (typeof TALL)[number] | undefined;
  for (let d = 0.3; d <= want; d += 0.1) {
    const px = x + bx * d, pz = z + bz * d, py = Math.min(2.72, y0 + by * d);
    if (Math.abs(px) > HALF_W - 0.25 || Math.abs(pz) > HALF_D - 0.25) { hard = Math.max(0.7, d - 0.1); break; }
    if (soft === want && (wall = TALL.find((b) => py < b.h + 0.1 && px > b.x0 - 0.14 && px < b.x1 + 0.14 && pz > b.z0 - 0.14 && pz < b.z1 + 0.14))) soft = d - 0.12;
  }
  const aim = Math.min(hard, Math.max(2.1, soft)); if (aim > soft + 0.05) buried = 1;
  arm += (aim - arm) * (1 - Math.exp(-dt * (aim < arm ? 16 : 3.2))); if (arm > hard) arm = hard;
  if (buried && wall) inside.uBox.value.set(wall.x0 - 0.12, wall.z0 - 0.12, wall.x1 + 0.12, wall.z1 + 0.12);
  inShelf += (buried - inShelf) * (1 - Math.exp(-dt * 9));
  inside.uIn.value = inShelf < 0.02 ? 0 : inShelf;
  // Squeezed against a shelf, look past the shoulder instead of at the back of a head.
  const tight = Math.max(0, Math.min(1, (3.5 - arm) / 1.3)), rx = Math.cos(yaw), rz = -Math.sin(yaw), ex = x + bx * arm, ez = z + bz * arm, room = (s: number) => { let d = 0; while (d < 0.62 && free(ex + rx * s * (d + 0.1), ez + rz * s * (d + 0.1), 0.12) && free(x + rx * s * (d + 0.1), z + rz * s * (d + 0.1), 0.1)) d += 0.06; return d; };
  const a = room(1), b = room(-1); if ((leanTo > 0 ? a : b) < 0.3 && (leanTo > 0 ? b : a) > 0.45) leanTo = -leanTo;
  lean += (leanTo * Math.min(0.58, leanTo > 0 ? a : b) * tight * tight * (3 - 2 * tight) - lean) * (1 - Math.exp(-dt * 4.5));
  eye.set(ex + rx * lean, Math.max(0.35, Math.min(2.72, y0 + by * arm + 0.18 * tight + Math.max(0, 1.9 - arm) * 1.05)), ez + rz * lean); const over = Math.max(0, 1.9 - arm) * 0.6; look.set(x + rx * lean * 1.15 + Math.sin(yaw) * over, y0 + 0.05, z + rz * lean * 1.15 + Math.cos(yaw) * over);
}
const SPEC = { x: 0, z: 0 };

// ---------- every frame ----------
const tmp = { x: 0, z: 0, yaw: 0, mode: 0 }, frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 2.2);
const out: Input[] = []; let outFirst = 0;
const tags = new Map<string, HTMLSpanElement>();
function label(key: string, text: string, cls: string, x: number, y: number, z: number, used: Set<string>, edge = false) {
  v3.set(x, y, z).project(camera); const behind = v3.z > 1; if (behind && !edge) return;
  let sx = ((v3.x + 1) / 2) * innerWidth, sy = ((1 - v3.y) / 2) * innerHeight;
  if (edge) { if (behind) { sx = innerWidth - sx; sy = innerHeight; if (Math.abs(v3.x) < 1) sx = v3.x > 0 ? 0 : innerWidth; } sx = Math.max(76, Math.min(innerWidth - 76, sx)); sy = Math.max(150, Math.min(innerHeight - 120, sy)); }
  let s = tags.get(key); if (!s) { s = document.createElement('span'); tags.set(key, s); $('labels').append(s); }
  if (s.textContent !== text) s.textContent = text; if (s.className !== cls) s.className = cls;
  s.style.transform = `translate(${sx}px,${sy}px) translate(-50%,-100%)`; used.add(key);
}
const mapC = $<HTMLCanvasElement>('mini'), mapG = mapC.getContext('2d')!, mapBase = document.createElement('canvas'); mapC.width = mapBase.width = 432; mapC.height = mapBase.height = 306; drawMap(mapBase.getContext('2d')!, 432, 306);
const MX = (x: number) => ((x + HALF_W) / (HALF_W * 2)) * 432, MZ = (z: number) => ((z + HALF_D) / (HALF_D * 2)) * 306;
function minimap(now: number) {
  const g = mapG, guard = amGuard(); g.drawImage(mapBase, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle';
  const dot = (x: number, z: number, r: number, c: string, t = '') => { g.fillStyle = '#fff'; g.beginPath(); g.arc(MX(x), MZ(z), r + 3, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.arc(MX(x), MZ(z), r, 0, 7); g.fill(); if (t) { g.fillStyle = '#fff'; g.font = `800 ${r * 1.7}px "Baloo 2"`; g.fillText(t, MX(x), MZ(z) + 1.5); } };
  { const d = DROPS[world.mannequin.to]; if (!guard && d && world.mannequin.s === 'carry') dot(d.x, d.z, 15, '#d99a00', '★'); }
  if (!guard && state) { STATIONS.forEach((s, i) => { if (i < 7 && !((snap!.done >> i) & 1)) { const m = i === ST.MANNEQUIN ? world.mannequin : s; dot(m.x, m.z, 12, '#e8483f', String(i + 1)); } }); for (const p of state.players) { const a = p.pid !== me && p.ent ? actors.get(p.ent) : null; if (a && !p.guard) dot(a.x, a.z, 8, '#178048'); } }
  for (const p of pins) { g.strokeStyle = '#e8483f'; g.lineWidth = 6; g.beginPath(); g.arc(MX(p.x), MZ(p.z), 12 + ((now * 22) % 20), 0, 7); g.stroke(); dot(p.x, p.z, 9, '#e8483f', '!'); }
  const a = actors.get(selfId); if (a) { g.save(); g.translate(MX(a.x), MZ(a.z)); g.rotate(Math.PI - a.yaw); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -17); g.lineTo(12, 13); g.lineTo(-12, 13); g.fill(); g.fillStyle = guard ? '#2c5fae' : '#33241f'; g.beginPath(); g.moveTo(0, -10); g.lineTo(7, 9); g.lineTo(-7, 9); g.fill(); g.restore(); }
}
const put = (id: string, h: string) => { const e = $(id); if (e.dataset.h !== h) { e.dataset.h = h; e.innerHTML = h; } };
const tips = new Set<string>(); let zone = '', zoneT = 0, lastKey = 0, wasDark = false;
let calmAt = 0, calmPh = -1, toldAt = -99;
/** What lies within reach, or nearly: shown with a bright rim. */
function rims(self: Actor | null): Rims {
  const b = pred.body, s = snap, r: Rims = { near: [], use: -1 }; if (!self || !b || !s || !state || MAU || b.load === 2 || b.mode === MODE.BOX || b.mode === MODE.CAUGHT) return r;
  const g = amGuard(), to = s.target, by = (i: number, d: number, at: { x: number; z: number } = RIM_AT[i]) => { if (Math.hypot(at.x - self.x, at.z - self.z) < d) r.near.push(i); };
  if (g) { by(RIM.DESK, 3); if (to === PROMPT.DESK) r.use = RIM.DESK; return r; }
  if (state.phase === PHASE.PLAY) for (let i = 0; i < 7; i++) if (!((s.done >> i) & 1) && !(i === ST.CHICKEN && world.chicken) && !(i === ST.MANNEQUIN && world.mannequin.s === 'carry')) by(i, 2.8, i === ST.MANNEQUIN ? world.mannequin : undefined);
  if (b.load === 1) by(RIM.DROP, 4); else DOORS.forEach((_, i) => by(RIM.DOOR + i, 2.6));
  if (!s.dressed) by(RIM.FITTING, 2.6);
  if (to >= PROMPT.STATION && to < PROMPT.STATION + 7) r.use = to - PROMPT.STATION; else if (to === PROMPT.PARTNER) r.use = ST.MANNEQUIN; else if (to === PROMPT.DROP) r.use = RIM.DROP;
  else if (to === PROMPT.DRESS) r.use = RIM.FITTING; else if (to === PROMPT.DOOR) r.use = r.near.find((i) => i >= RIM.DOOR && i < RIM.FITTING) ?? -1;
  return r;
}
/** The question, big for whoever has to answer it, and at the side for the guard who asked. */
function quizCard(s: Snap, g: boolean, live: boolean, now: number) {
  const z = quiz; if (z && (!live || (z.right ? now > z.until : now - z.at > 13 || (!g && now - z.at > 0.6 && !s.asked)))) quiz = null;
  const card = $('quiz'); card.hidden = !quiz; if (!quiz || !z) return;
  card.className = g ? 'side' : ''; const said = z.pick || z.mine;
  const note = !z.right ? (g ? 'Khách đang nghĩ…' : z.mine ? 'Đã chốt đáp án' : 'Bảo vệ hỏi bạn!') : z.pick === z.right ? (g ? 'Khách trả lời đúng' : 'Đúng rồi!') : z.pick ? (g ? 'Khách trả lời sai!' : 'Sai mất rồi!') : 'Hết giờ, không trả lời!';
  put('quiz', `<p>${note}</p><h3>${esc(z.q)}</h3><div class="opts">${z.a.map((t, i) => `<div class="${z.right === i + 1 ? 'ok' : said === i + 1 ? (z.right ? 'no' : 'on') : ''}"><b>${LETTERS[i]}</b><span>${esc(t)}</span>${g ? '' : k(String(i + 1))}</div>`).join('')}</div><div class="bar"><i></i></div>`);
  card.querySelector<HTMLElement>('.bar i')!.style.width = `${z.right ? 0 : g ? Math.max(0, 100 - (now - z.at) / 0.12) : s.keyT * 100}%`;
}
function hud(now: number) {
  const s = snap!, st = state!, p = mine(), ph = st.phase, live = isLive(ph), g = !!p?.guard, self = actors.get(selfId), t = Math.ceil(s.time);
  // once a round is under way, leave the picture alone; Tab brings the notes back
  if (ph !== calmPh) { calmPh = ph; if (ph === PHASE.PLAY) calmAt = now + 14; } if (secret?.done) { if (toldAt < -1) toldAt = now + 5; } else toldAt = -99;
  $('hud').classList.toggle('calm', live && !!self && now > calmAt && now > toldAt && !down.has('Tab'));
  put('timer', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`); $('timer').className = (ph === PHASE.PLAY && t <= 30) || ph === PHASE.ESCAPE ? 'low' : '';
  const n = tally(s.done), pips = Array.from({ length: st.quota }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
  put('quota', ph === PHASE.PREP ? 'Hóa trang' : ph === PHASE.ESCAPE ? (g ? `Chặn cửa ra! Còn ${s.whistles} còi` : 'Ra cửa đi, đừng chạy!') : `<span>${g ? 'Bị phá' : 'Việc xấu'}</span><span class="pips">${pips}</span><span>${s.whistles} còi</span>`);
  let h = ''; const bar = s.progress > 0 ? `<div class="bar"><i style="width:${s.progress * 100}%"></i></div>` : '', chip = (x: string) => `<span class="p">${x}</span>`;
  if (live && self && !g) {
    const o = s.target, belly = pred.body?.load === 1;
    if (pred.body?.load === 2) h = `${chip(`Đưa tới ${DROPS[world.mannequin.to]?.name ?? ''}`)}<br>${chip(`${k('E')} Thả ma nơ canh xuống`)}`;
    else if (o >= 200 && o < 208) h = s.calm > 0 && o !== PROMPT.STATION + ST.MANNEQUIN ? chip(`Bảo vệ đang cảnh giác, giả vờ mua sắm ${s.calm} giây`) : chip(`${k('E')} Giữ để ${STATIONS[o - 200].doing}${o === PROMPT.STATION + ST.MANNEQUIN ? ` tới ${DROPS[world.mannequin.to]?.name ?? ''} (+3 điểm mỗi người, tính 2 việc)` : ''}`) + bar;
    else if (o === PROMPT.PARTNER) h = chip('Cần thêm một người khiêng. Giữ E và chờ đồng đội!');
    else if (o === PROMPT.DROP) h = chip(`${k('E')} Giữ để nhét gà vào tủ`) + bar;
    else if (o === PROMPT.DOOR) h = chip(`${k('E')} Chui qua cửa kho`); else if (o === PROMPT.DRESS) h = chip(`${k('E')} Thay đồ khác (mỗi vòng một lần)`); else if (s.dressed && Math.hypot(FITTING.x - self.x, FITTING.z - self.z) < 1.1) h = chip('Vòng này bạn đã thay đồ rồi');
    else if (belly) h = chip('Mang gà tới tủ gửi đồ. Đi bộ thôi!');
    if (s.pass) h += `<br>${chip(`${k('Q')} ${s.pass === 1 ? 'Dúi con gà cho người này' : 'Lấy con gà'}`)}`;
  } else if (live && self && g) {
    if (watching()) h = chip(`${k('E')} đổi camera, ${k('WASD')} rời bàn`); else if (s.target === PROMPT.DESK) h = chip(`${k('E')} Xem camera an ninh`);
    else if (asking) h = `<div class="asks"><p>${s.target ? 'Hỏi khách câu gì?' : 'Lại gần một vị khách'}</p>${QUIZ.slice(1).map((a, i) => `<span>${k(String(i + 1))}${a}</span>`).join('')}<small>${k('E')} Thôi</small></div>`;
    else { const cool = quiz && !quiz.right ? 'Đang chờ khách trả lời' : s.ask > 0 ? `Hỏi thăm lại sau ${s.ask} giây` : ''; if (s.target) h = chip(`${cool || `${k('E')} Hỏi thăm`} &nbsp; ${k('Chuột trái')} Bắt`); else if (cool) h = chip(cool); }
  } else if (ph === PHASE.PREP && !g) h = chip('Bạn là người có vòng trắng dưới chân. Đi đứng như mọi vị khách khác!');
  const body = pred.body, boxed = body?.mode === MODE.BOX;
  if (live && self && body && !watching()) {
    const t = !body.item && !boxed && body.load !== 2 ? things.near(self.x, self.z, g, 1.1) : null;
    if (boxed) h = chip(`${k('R')} Bỏ thùng ra. Đứng im thì chẳng ai biết!`); else if (t) h = `${chip(s.wait ? `Đợi ${s.wait} giây nữa mới nhặt được đồ mới` : `${k('R')} Nhặt ${ITEMS[t.k].name.toLowerCase()}`)}${h ? '<br>' + h : ''}`;
  }
  put('prompt', h);
  { const it = live && self ? body?.item ?? 0 : 0, zip = live && self && body ? (g ? body.zip / ZIP.COFFEE : Math.max(0, body.zip - ZIP.HIC) / (ZIP.SODA - ZIP.HIC)) : 0, hic = live && !g && !!body && body.zip > 0 && body.zip <= ZIP.HIC;
    $('item').hidden = !it && zip <= 0 && !hic; put('item', it ? `${icon(it)}<span><b>${ITEMS[it].name}</b>${ITEMS[it].tip}</span>${k('R')}` : hic ? '<span><b>Hức!</b>Đang nấc cụt, đừng lại gần bảo vệ</span>' : `<span><b>${g ? 'Chạy nhanh!' : 'Đi nhanh hơn!'}</b><i class="zip"></i></span>`);
    if (zip > 0 && !it) { const z = $('item').querySelector<HTMLElement>('.zip'); if (z) z.style.width = `${zip * 130}px`; } }
  // loudspeaker
  const ev = s.ev && live ? EVENTS[s.ev] : null; $('event').hidden = !ev;
  if (ev) { put('event', `<b>${ev.name}</b><span>${s.evWarn ? 'Chuẩn bị…' : g ? 'Khách máy làm theo hết. Ai làm khác là người thật!' : ev.actor}</span><div class="bar"><i></i></div>`); ($('event').querySelector('.bar i') as HTMLElement).style.width = `${s.evWarn ? 100 : Math.min(100, (s.evT / evTotal) * 100)}%`; }
  $('event').classList.toggle('warn', s.evWarn);
  // answer, quick!
  if (asking && (!g || !live || s.ask > 0 || watching() || pred.body?.mode === MODE.FALL)) asking = false;
  $('qte').hidden = !s.key || g; if (s.key && !g) { if (s.key !== lastKey) sfx.prompt(); const kind = s.ev === EV.DANCE ? 'để nhảy theo' : 'để tạo dáng'; put('qte', `<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52"/><circle class="c" cx="60" cy="60" r="52" pathLength="100"/></svg><b>${s.key}</b><span>${kind}</span>`); ($('qte').querySelector('.c') as SVGElement).style.strokeDashoffset = String(100 - s.keyT * 100); }
  lastKey = s.key; quizCard(s, g, live, now);
  $('watched').hidden = !(s.watched && live && !g);
  $('cctv').hidden = !watching(); if (watching()) put('cctv', `<b>CAM ${tv + 1}</b><span>${CCTV[tv].name}</span><i>REC</i>`);
  const zn = self && live ? zoneAt(self.x, self.z) : null; if (zn && zn.id !== zone) { zone = zn.id; zoneT = now; put('zone', `<b>${zn.name}</b><span>${zn.hint}</span>`); } else if (!zn) zone = '';
  $('zone').classList.toggle('on', !!zn && now - zoneT < 3.6 && !ev);
  const dark = s.ev === EV.DARK && !s.evWarn; if (dark !== wasDark) { sfx.lights(!dark); wasDark = dark; }
  minimap(now);
}

let clack = 0, last = performance.now() / 1000, avg = 1 / 60, slow = 0, lastHud = 0, workT = 0;
const steps = new Map<number, number>();
function drawActor(a: Actor, dt: number, mode: number, flag: number, x: number, z: number, yaw: number, slippy = false) {
  let dx = x - a.x, dz = z - a.z; if (Math.hypot(dx, dz) > 2) dx = dz = 0;
  a.x = x; a.z = z; a.yaw = yaw; a.paper = !!(flag & 2);
  a.anim.gait = gaitOf(a); a.anim.update(dt, mode, dx, dz, yaw, { belly: !!(flag & 1), haul: !!(flag & 8), pit: inPit(a), cheeks: ((flag >> 4) & 7) / 7, lamp: !!(flag & 256) }); a.lit = !!(flag & 128); if (!a.anim.box) a.crate = undefined; else a.crate ??= CRATES[crateAt(a.x, a.z)]; // seen or not, it keeps the look of where it was put on
  const rig = (a.rig ??= new Rig()); rig.update(a, dt, dx, dz, inWet(a) || slippy);
  const e = rig.event, far = Math.hypot(a.x - focus.x, a.z - focus.z); // bodies raise dust and empty shelves
  if (e.thud) { dust.thud(e.x, e.z, e.thud); dust.smack(e.x, 0.45, e.z, e.thud * 0.7); wares.knock(e.x, e.z, e.thud * 0.22); if (far < 9) sfx.thud(e.x, e.z, 0.5); if (far < 5) dust.shake = Math.max(dust.shake, (1 - far / 5) * 0.8 * e.thud); }
  else if (e.bump) { dust.smack(e.x, 0.95, e.z, e.bump); wares.knock(e.x, e.z, 0.35 + e.bump * 0.65); if (far < 9) sfx.thud(e.x, e.z, 0.4); if (far < 5) dust.shake = Math.max(dust.shake, 0.6 * e.bump); }
  if (mode === MODE.FALL) { const t = a.anim.tm[MODE.FALL]; const k = Math.max(0, Math.min(1, (t - 0.55) / 0.2, (1.95 - t) / 0.3)), h = rig.head.elements; if (k > 0) dust.stars(h[12], h[13] + 0.36, h[14], t, k); }
}
const newActor = (id: number, info: EntInfo, t: typeof tmp): Actor => { const a: Actor = { x: t.x, z: t.z, yaw: t.yaw, look: info.look, guard: info.guard, anim: new Animator(id * 0.618 + 0.1) }; a.anim.yawPrev = t.yaw; return a; };
/** One step down in cost: first fewer pixels, then plainer light, then fewer pixels again. */
let lite = 0;
function lighter() {
  lite++; const { sun, shafts } = built;
  if (lite === 2) { shafts.visible = false; sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  else if (ratio > 0.55) { ratio = Math.max(0.55, ratio * 0.8); resize(); } else if (lite >= 4) sun.castShadow = false;
}
export function frame(nowMs: number, draw = true) {
  const now = nowMs / 1000, dt = Math.max(0, Math.min(0.25, now - last)); last = now;
  avg += (dt - avg) * 0.05;
  // Too slow for this machine? Draw fewer pixels rather than fewer frames.
  slow = avg > 1 / 48 ? slow + dt : 0; if (slow > 2 && lite < 5) { lighter(); slow = 0; avg = 1 / 60; }

  const sent = link ? pred.step(dt, readInput) : null;
  if (sent) { if (!out.length) outFirst = sent.first; out.push(...sent.inputs); if (out.length >= 3) { link!.bin(encodeInputs(outFirst, out.splice(0, 30))); out.length = 0; } }
  MAU?.update(dt, me); time.advance(now, dt);
  const ph = state?.phase ?? -1, live = isLive(ph);

  if (stage && (!state || (ph === PHASE.LOBBY && !soloMode))) { // outside a round there is no shop to look at
    stage.frame(dt, state ? state.players.map((p) => ({ pid: p.pid, me: p.pid === me })) : null); if (state) place();
    for (const [key, el] of tags) { el.remove(); tags.delete(key); } play('lobby'); chatter(false); if (draw) stage.render(renderer); return;
  }

  // replay of whistle moments, during the reveal
  if (ph === PHASE.REVEAL && !replay && queue.length) { const clip = queue.shift()!; if (clip.frames.length > 10) { const tl = new Timeline(); tl.frames = clip.frames; tl.clock = clip.frames[0].t; replay = { clip, tl, actors: new Map() }; camCut = true; } }
  if (replay) { replay.tl.clock += dt * 0.85; if (replay.tl.clock > replay.clip.frames.at(-1)!.t + 0.4) { replay = null; camCut = true; } }

  around.length = 0; for (const a of (replay ? replay.actors : actors).values()) if (!a.rig?.limp && a.anim.box === 0) around.push({ x: a.x, z: a.z, r: a.guard ? 0.27 : 0.24, id: a });
  for (const [id, info] of ents) {
    const own = id === selfId && pred.body;
    if (own) pred.view(tmp); else if (!time.sample(id, tmp)) continue;
    let a = actors.get(id); if (!a) actors.set(id, (a = newActor(id, info, tmp))); a.look = info.look;
    drawActor(a, dt, tmp.mode, flags.get(id) ?? 0, tmp.x, tmp.z, tmp.yaw, now - (slipped.get(id) ?? -9) < 1.2); modes.set(id, tmp.mode);
    if (tmp.mode === MODE.FALL && a.anim.tm[MODE.FALL] < dt * 1.5 && inWet(a)) sfx.slip(a.x, a.z);
  }
  for (const id of actors.keys()) if (!ents.has(id)) { actors.delete(id); modes.delete(id); steps.delete(id); }
  if (replay) for (const [id, info] of replay.clip.ents) { if (!replay.tl.sample(id, tmp)) continue; let a = replay.actors.get(id); if (!a) replay.actors.set(id, (a = newActor(id, info, tmp))); drawActor(a, dt * 0.85, tmp.mode, 0, tmp.x, tmp.z, tmp.yaw); }

  // camera
  const self = actors.get(selfId), cctv = watching() && live, spec = spectating(); let overview = false; camT += dt;
  hole.uHole.value.z = 0; let fov = 55;
  if (replay) { chase(replay.clip.x, replay.clip.z, 0.9 + camT * 0.16, 0.24, 4.6, camCut ? 1 : dt); }
  else if (ph === PHASE.REVEAL) { const w = (state!.players.find((p) => p.ent && actors.has(p.ent) && p.guard === (result?.winner === 'guard')) ?? state!.players.find((p) => p.ent && actors.has(p.ent))), a = w && actors.get(w.ent); if (a) chase(a.x, a.z, camT * 0.3, 0.2, 4.2, dt); }
  else if (cctv) { const c = CCTV[tv]; eye.set(c.x, c.y, c.z); look.set(c.tx + Math.sin(now * 0.35) * 1.6, 0.6, c.tz); fov = 66; camCut = true; }
  else if (spec || !state || (!self && ph !== PHASE.PREP)) {
    const l = mates(); if (follow >= l.length) follow = -1;
    if (spec && follow >= 0) { const a = actors.get(l[follow].ent)!; chase(a.x, a.z, camYaw, camPitch, 4.4, dt); }
    else { overview = true; if (!state || ph === PHASE.LOBBY) { const u = now * 0.05; eye.set(Math.sin(u) * 19, 15.5, Math.cos(u) * 17 + 4); look.set(0, 0, -1); } else { eye.set(SPEC.x - Math.sin(camYaw) * 18, 27, SPEC.z - Math.cos(camYaw) * 18); look.set(0, 0, 0); } fov = 52; }
  } else if (self) {
    chase(self.x, self.z, camYaw, camPitch, 4.4, camCut ? 1 : dt); camCut = false;
    hole.uHole.value.z = innerHeight * ratio * (0.2 + inShelf * 1.6);
  }
  if (spec && follow >= 0) hole.uHole.value.z = innerHeight * ratio * (0.2 + inShelf * 1.6);
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  if (dust.shake > 0) { const k = dust.shake ** 2 * 0.07; eye.x += Math.sin(now * 51) * k; eye.y += Math.sin(now * 63 + 1) * k; look.x += Math.sin(now * 47 + 2) * k * 0.6; }
  camera.position.copy(eye); camera.lookAt(look); camera.updateMatrixWorld();
  focus.set(self && !spec && !replay ? self.x : look.x, 0, self && !spec && !replay ? self.z : look.z); if (cctv) focus.set(look.x, 0, look.z);
  v3.set(look.x, 0.8, look.z).project(camera); const u = hole.uHole.value; u.x = ((v3.x + 1) / 2) * innerWidth * ratio; u.y = ((v3.y + 1) / 2) * innerHeight * ratio; u.w = eye.distanceTo(look);
  listen(focus.x, focus.z, camYaw);

  frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const cast = replay ? replay.actors : actors; let shown = 0;
  for (const [id, a] of cast) { ball.center.set(a.x, 0.8, a.z); if (!frustum.intersectsSphere(ball)) continue; if (Math.hypot(a.x - eye.x, a.z - eye.z) < 0.95 && eye.y < 2) continue; // somebody is standing in the lens
     crowd.draw(a); shown++; }
  crowd.flush();
  ring.visible = !!self && !replay && !cctv && (live || ph === PHASE.PREP); if (self) { ring.position.x = self.x; ring.position.z = self.z; }

  const s = snap, guardsA = [...actors.values()].filter((a) => a.guard).sort((a, b) => Math.hypot(a.x - focus.x, a.z - focus.z) - Math.hypot(b.x - focus.x, b.z - focus.z)), guardA = guardsA[0] ?? null;
  const star = s?.ev === EV.STAR ? [...actors.entries()].find(([id]) => (flags.get(id) ?? 0) & 4)?.[1] ?? null : null;
  const ctx: Ctx = { dt, now, done: s && state && (live || ph === PHASE.REVEAL) ? s.done : 0, playing: live, escape: ph === PHASE.ESCAPE || ph === PHASE.REVEAL && !!s && s.done > 0 && result?.winner === 'actors', ev: live && s ? s.ev : 0, evWarn: !!s?.evWarn, sale: live && s?.ev === EV.SALE ? sale : null, star, guard: guardA, guards: guardsA, actors, modes, watched: !!s?.watched, focus, overview };
  { const a = guardsA.find((q) => q.anim.lamp > 0.3 && q.rig), g = a ? { hand: a.rig!.hand[1], yaw: a.yaw } : null; things.update(dt, now, !!mine()?.guard, live && !cctv ? g : null, live && self && !cctv && pred.body && !pred.body.item && pred.body.load !== 2 && pred.body.mode !== MODE.BOX ? things.near(self.x, self.z, !!mine()?.guard, 2.4) : null, eye); }

  world.update(ctx);
  world.outline(dt, now, rims(self && live && !cctv ? self : null)); dust.update(dt, eye); { const n = wares.update(dt, cast.values()); if (n && now - clack > 0.07) { clack = now; sfx.clack(focus.x, focus.z, n); } }

  // sounds of people nearby
  for (const [id, a] of actors) {
    const f = Math.floor(a.anim.phase * 2); if (steps.get(id) === f) continue; steps.set(id, f);
    if (a.anim.speed > 0.8 && Math.hypot(a.x - focus.x, a.z - focus.z) < (id === selfId ? 99 : 7)) sfx.step(a.x, a.z, a.anim.speed > 3, inWet(a));
    if (a.anim.speed > 3 && Math.hypot(a.x - focus.x, a.z - focus.z) < 12 && !inWet(a)) dust.step(a.x, a.z, a.anim.vx, a.anim.vz);
  }
  if (now - workT > 0.36) { workT = now; for (const [id, m] of modes) if (isWork(m)) { const a = actors.get(id); if (a) sfx.work(m - MODE.GRAB, a.x, a.z); } }
  play(ph === PHASE.ESCAPE ? 'chase' : s && (s.done >> ST.MUSIC) & 1 && (live || ph === PHASE.REVEAL) ? 'party' : s && s.ev === EV.DARK && !s.evWarn && live ? 'off' : ph === PHASE.LOBBY ? 'lobby' : 'shop'); chatter(ph !== PHASE.LOBBY && ph !== PHASE.FINAL && !!s);

  // labels, markers, HUD
  const used = new Set<string>(), p = mine();
  if (state && snap) {
    const hidden = ph === PHASE.PREP || live;
    if (replay) label('re', replay.clip.text, replay.clip.wrong ? 'bad' : 'good', replay.clip.x, 2.2, replay.clip.z, used);
    else if (!MAU) for (const pl of state.players) { const a = pl.ent && pl.pid !== me ? actors.get(pl.ent) : null; if (a && !cctv && !(pl.guard && self && live && (Math.hypot(a.x - self.x, a.z - self.z) > 13 || !lineClear(a.x, a.z, self.x, self.z, 0.02)))) label('p' + pl.pid, pl.name, hidden && !pl.guard ? 'mate' : ph === PHASE.REVEAL && !pl.guard ? 'mate big' : '', a.x, 1.78 + Math.max(0, a.anim.pose[P.rootY]), a.z, used); }
    if (p?.guard && live && !cctv && snap.target && snap.target < 200) { const a = actors.get(snap.target); if (a) label('mark', '!', 'mark', a.x, 1.66, a.z, used); }
    const dropTo = DROPS[world.mannequin.to];
    if (self && live && !p?.guard && !MAU) {
      const b = pred.body, far = (x: number, z: number) => Math.round(Math.hypot(x - self.x, z - self.z));
      if (ph === PHASE.ESCAPE) label('goal', `Lối ra ${far(EXIT.x, EXIT.z)} m`, 'goal', EXIT.x, 2.4, EXIT.z, used, true);
      else if (b?.load === 1) label('goal', `Tủ gửi đồ ${far(CHICKEN_DROP.x, CHICKEN_DROP.z)} m`, 'goal', CHICKEN_DROP.x, 2, CHICKEN_DROP.z, used, true);
      else if (b?.load === 2 && dropTo) label('goal', `${dropTo.name} ${far(dropTo.x, dropTo.z)} m`, 'goal', dropTo.x, 2, dropTo.z, used, true);
      else if (ctx.sale) label('goal', `Giảm giá ${far(ctx.sale.x, ctx.sale.z)} m`, 'goal', ctx.sale.x, 2.6, ctx.sale.z, used, true);
      else if (star && star !== self) label('goal', 'Người nổi tiếng', 'goal', star.x, 2.3, star.z, used, true);
      for (const d of DOORS) if (Math.hypot(d.x - self.x, d.z - self.z) < 9 && !b?.load) label('d' + d.z, 'Cửa kho', 'small', d.x, 2.35, d.z, used);
    }
    pins = pins.filter((x) => x.until > now); if (live && p?.guard && !cctv) pins.forEach((x, i) => label('pin' + i, x.text, 'bad', x.x, 2.3, x.z, used, true));
    markers.forEach((m, i) => {
      m.visible = !MAU && i < 7 && live && !p?.guard && !((snap!.done >> i) & 1) && !(i === ST.CHICKEN && world.chicken === 1) && !(i === ST.MANNEQUIN && world.mannequin.s === 'carry');
      if (!m.visible) return; if (i === ST.MANNEQUIN) { m.position.x = world.mannequin.x; m.position.z = world.mannequin.z; }
      const d = m.position.distanceTo(camera.position); m.position.y = 2.25 + Math.sin(now * 2.2 + i) * 0.05; m.scale.setScalar(overview ? 1.6 : Math.max(0.42, Math.min(1.5, d * 0.055))); m.material.opacity = d > 14 && !overview ? 0.55 : 1;
    });
    if (now - lastHud > 0.08) {
      lastHud = now; hud(now);
      if (!$('fps').hidden) $('fps').textContent = `${(1 / avg).toFixed(0)} fps  x${ratio.toFixed(2)}\nđệm ${(time.delay * 1000).toFixed(0)} ms\nvẽ ${renderer.info.render.calls} lệnh, ${(renderer.info.render.triangles / 1000).toFixed(0)}k\n${shown} người`;
    }
  } else markers.forEach((m) => (m.visible = false));
  for (const [key, el] of tags) if (!used.has(key)) { el.remove(); tags.delete(key); }
  if (draw) renderer.render(scene, camera);
}
menu(); void starAt;
// Hooks for automated checks (frame-by-frame capture).
const w = window as unknown as Record<string, unknown>;
w.__game = { inside, stage, lighter, frame, get actors() { return actors; }, time, pred, get state() { return state; }, get snap() { return snap; }, get link() { return link; }, down, MODE, renderer, cam: (y: number, p: number) => { camYaw = y; camPitch = p; }, crowd, scene, camera, world, Animator, Rig, dust, wares, eye, look };
if (!q.has('manual')) renderer.setAnimationLoop((t) => frame(t));
