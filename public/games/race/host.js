/* 體感賽車 — 主畫面（電腦 / 電視） */
import * as THREE from '../../vendor/three.module.min.js';
import { TRACKS, compileTrack } from './tracks.js';
import { createSim } from './sim.js';
import { CARS, CAR_BY_ID, buildCar } from './cars.js';
import { ITEM_INFO, makeProp, missileModel, mineModel, bulletModel, itemBoxModel, setItemEnv } from './items.js';
import { buildTrackScene, buildArenaScene } from './world.js';
import { CHARGE_T, forwardSpeed } from './physics.js';
import { trackName } from './lang.js';

const { t: tr } = window.I18N; // 這個檔案裡 t 常常是別的東西，翻譯用 tr

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapPi = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};
const now = () => performance.now() / 1000;
const LAP_CHOICES = [1, 2, 3, 4, 5];
const END_WAIT = { race: 30, parkour: 45 };
const RANDOM = 'random';
const MAX_RACE = 600;
const ITEM_DUR = { rocket: 2.6, shield: 9, tesla: 1.8 };
const DRIFT_COL = [null, [70, 176, 255], [255, 160, 48], [208, 112, 255]];

function fmtTime(t) {
  if (!(t > 0)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

let cssLoaded = false;
function loadCss() {
  if (cssLoaded) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./race.css', import.meta.url).href;
  document.head.appendChild(l);
  cssLoaded = true;
}

const TEMPLATE = `
<div class="race">
  <canvas class="race-gl"></canvas>
  <canvas class="race-hud"></canvas>
  <aside class="race-panel sheet" id="rp">
    <div class="rp-join" id="rp-join"></div>
    <div class="rp-title"><span class="ic">🏎️</span><div><b data-i18n="race.title"></b><small data-i18n="race.tag"></small></div></div>
    <div class="rp-row"><span data-i18n="race.mode"></span><div class="seg" id="rp-mode"></div></div>
    <div class="rp-row rp-row-top"><span data-i18n="race.track"></span><div class="rp-tracks" id="rp-tracks"></div></div>
    <div class="rp-row" id="rp-laps-row"><span data-i18n="race.laps"></span><div class="seg" id="rp-laps"></div></div>
    <div class="rp-players" id="rp-players"></div>
    <div class="rp-bottom">
      <button class="btn-primary" id="rp-start" disabled></button>
      <div class="rp-btns">
        <button class="btn-ghost" id="rp-bot" data-i18n="race.addBot"></button>
        <button class="btn-ghost" id="rp-back" data-i18n="race.back"></button>
      </div>
    </div>
  </aside>
  <div class="race-center" id="rc"></div>
  <div class="race-results hidden" id="rr">
    <div class="results-box sheet">
      <h2 id="rr-title"></h2>
      <div class="res-list" id="rr-list"></div>
      <div class="res-btns">
        <button class="btn-primary" id="rr-again" data-i18n="race.againSel"></button>
        <button class="btn-ghost" id="rr-hub" data-i18n="common.switchGame"></button>
      </div>
    </div>
  </div>
  <div class="race-load hidden" id="rload"></div>
</div>`;

/* ------------------------------------------------------------------ */
/* 粒子（煙、火花、灰塵）                                                  */
/* ------------------------------------------------------------------ */
const PVS = `
attribute float size;
attribute vec4 rgba;
uniform float uScale;
varying vec4 vC;
void main() {
  vC = rgba;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * uScale / max(0.2, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const PFS = `
varying vec4 vC;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  if (r > 0.5) discard;
  gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(0.5, 0.12, r));
}`;
function makeParticles(cap, additive) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(cap * 3), col = new Float32Array(cap * 4), size = new Float32Array(cap);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('rgba', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 400 } },
    vertexShader: PVS,
    fragmentShader: PFS,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  const list = [];
  return {
    pts,
    mat,
    add(x, y, z, vx, vy, vz, life, s0, s1, rgb, a0, grav = 0, drag = 0) {
      if (list.length >= cap) list.shift();
      list.push({ x, y, z, vx, vy, vz, life, max: life, s0, s1, r: rgb[0] / 255, g: rgb[1] / 255, b: rgb[2] / 255, a0, grav, drag });
    },
    update(dt) {
      let n = 0;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        p.life -= dt;
        if (p.life <= 0) continue;
        p.vy -= p.grav * dt;
        if (p.drag) {
          const k = Math.exp(-p.drag * dt);
          p.vx *= k;
          p.vy *= k;
          p.vz *= k;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const u = 1 - p.life / p.max;
        pos[n * 3] = p.x;
        pos[n * 3 + 1] = p.y;
        pos[n * 3 + 2] = p.z;
        col[n * 4] = p.r;
        col[n * 4 + 1] = p.g;
        col[n * 4 + 2] = p.b;
        col[n * 4 + 3] = p.a0 * (1 - u) * Math.min(1, u * 8 + 0.2);
        size[n] = p.s0 + (p.s1 - p.s0) * u;
        list[n++] = p;
      }
      list.length = n;
      geo.setDrawRange(0, n);
      geo.attributes.position.needsUpdate = true;
      geo.attributes.rgba.needsUpdate = true;
      geo.attributes.size.needsUpdate = true;
    },
    clear() {
      list.length = 0;
    },
  };
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 4, 32, 32, 31);
  grd.addColorStop(0, 'rgba(0,0,0,0.75)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/* ================================================================== */
export function create(api) {
  loadCss();
  const SFX = window.SFX;
  const root = api.root;
  root.innerHTML = TEMPLATE;
  I18N.apply(root);
  const $ = (id) => root.querySelector('#' + id);
  const cvGL = root.querySelector('.race-gl');
  const cvHud = root.querySelector('.race-hud');
  const hud = cvHud.getContext('2d');
  const listeners = [];
  const on = (t, ev, fn, opt) => {
    t.addEventListener(ev, fn, opt);
    listeners.push([t, ev, fn, opt]);
  };

  const renderer = new THREE.WebGLRenderer({ canvas: cvGL, antialias: true, powerPreference: 'high-performance' });
  renderer.setScissorTest(true);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  let W = 0, H = 0, DPR = 1;
  let glScale = 1; // 3D 畫面實際的解析度倍率
  let quality = 0; // 畫不動時往上加：1、2 = 解析度降低、3 = 再低一點而且不畫影子
  const pace = []; // 最近 90 格各花多久
  let slow = 0; // 連續幾次檢查都畫不滿

  /* ---------------- 狀態 ---------------- */
  const saved = (k, d) => localStorage.getItem('gp-race-' + k) || d;
  const R = {
    phase: 'select',
    phaseT: 0,
    mode: saved('mode', 'race') === 'parkour' ? 'parkour' : 'race',
    // 每個模式選的賽道（'random' = 每場隨機抽一條）
    trackBy: { race: saved('pick-race', RANDOM), parkour: saved('pick-parkour', RANDOM) },
    lastTrack: { race: null, parkour: null },
    curTrack: null, // 這一場實際在跑的賽道
    laps: clamp(+saved('laps', 3) || 3, 1, 5),
    sim: null,
    arena: null,
    world: null, // { scene, ... }
    trackT: null,
    racers: [],
    endT: 0,
    results: null,
    cdShown: -1,
  };
  for (const m of ['race', 'parkour']) if (R.trackBy[m] !== RANDOM && !TRACKS.some((t) => t.id === R.trackBy[m] && t.mode === m)) R.trackBy[m] = RANDOM;
  // 這一場要跑哪條：選了隨機就從同模式的賽道裡抽（不會連續兩場一樣）
  function pickTrack() {
    const pool = TRACKS.filter((t) => t.mode === R.mode);
    const want = R.trackBy[R.mode];
    let def = want === RANDOM ? null : pool.find((t) => t.id === want);
    if (!def) {
      const last = R.lastTrack[R.mode];
      const cand = pool.length > 1 ? pool.filter((t) => t.id !== last) : pool;
      def = cand[(Math.random() * cand.length) | 0];
    }
    R.lastTrack[R.mode] = def.id;
    return def;
  }
  const PP = new Map(); // slot → 玩家的賽車資料
  const cache = new Map(); // 賽道 id → { T, W }（最多留 3 條，舊的釋放掉）

  const arenaWorld = buildArenaScene();
  const fxRoot = new THREE.Group();
  const smoke = makeParticles(1600, false);
  const glow = makeParticles(1600, true);
  fxRoot.add(smoke.pts, glow.pts);
  const shadowTex = shadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.5 });
  const shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const flameGeo = new THREE.ConeGeometry(0.22, 1.2, 10).rotateX(-Math.PI / 2).translate(0, 0, -0.6);
  const boltMat = new THREE.LineBasicMaterial({ color: 0xf0e4ff, transparent: true });
  const godCam = new THREE.PerspectiveCamera(42, 1, 1, 1500);
  let bolts = []; // 電擊閃電 { line, life }
  let shotVis = new Map();
  let mineVis = new Map();
  let boxVis = [];

  /* ---------------- 玩家 ---------------- */
  function ppOf(hub) {
    let pp = PP.get(hub.slot);
    if (!pp || pp.hub !== hub) {
      if (pp) dropPP(pp);
      pp = {
        hub,
        carId: null,
        in: { s: 0, g: 0, r: 0 },
        drift: false,
        btn: false,
        btnQ: [],
        lastBtn: 0,
        vis: null,
        cam: null,
        msgs: [],
        hudT: 0,
        wins: 0,
      };
      PP.set(hub.slot, pp);
    }
    return pp;
  }
  function dropPP(pp) {
    if (pp.vis) {
      pp.vis.model.group.removeFromParent();
      pp.vis.shadow.removeFromParent();
      pp.vis.model.dispose();
      pp.vis = null;
    }
    for (const S of [R.arena, R.sim]) if (S) S.removeCar(pp.hub.slot);
    R.racers = R.racers.filter((x) => x !== pp);
    PP.delete(pp.hub.slot);
  }
  const hubPlayers = () => api.players.filter(Boolean);
  const carOf = (pp) => (R.sim ? R.sim.car(pp.hub.slot) : null);

  function takenBy(carId, except) {
    for (const pp of PP.values()) if (pp !== except && pp.carId === carId) return pp;
    return null;
  }
  function freeCar(prefer) {
    const ids = CARS.map((c) => c.id).filter((id) => !takenBy(id));
    if (prefer && ids.includes(prefer)) return prefer;
    return ids.length ? ids[(Math.random() * ids.length) | 0] : null;
  }

  function ensureVis(pp) {
    if (pp.vis && pp.vis.carId === pp.carId && pp.vis.hex === pp.hub.col.hex) return pp.vis;
    if (pp.vis) {
      pp.vis.model.group.removeFromParent();
      pp.vis.shadow.removeFromParent();
      pp.vis.model.dispose();
    }
    const model = buildCar(pp.carId, pp.hub.col.hex);
    const flames = model.anchors.exhaust.map((p) => {
      const f = new THREE.Mesh(flameGeo, flameMat);
      f.position.copy(p);
      f.scale.setScalar(model.anchors.jet ? 2.2 : 1);
      f.visible = false;
      model.body.add(f);
      return f;
    });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat.clone());
    pp.vis = {
      carId: pp.carId,
      hex: pp.hub.col.hex,
      model,
      flames,
      shadow,
      props: {},
      pitch: 0,
      roll: 0,
      dyaw: 0,
      sq: 0,
      fireT: -9,
      probe: { ti: 0, st: { radius: 1 } },
    };
    return pp.vis;
  }

  function chooseCar(pp, id) {
    if (!CAR_BY_ID[id]) return;
    if (takenBy(id, pp)) return;
    if (pp.carId === id) return;
    pp.carId = id;
    ensureVis(pp);
    if (R.phase === 'select') spawnInArena(pp);
    renderPanel();
    pushState();
    SFX.join();
  }
  function unpick(pp) {
    if (isRacing(pp)) return;
    pp.carId = null;
    if (R.arena) R.arena.removeCar(pp.hub.slot);
    if (pp.vis) {
      pp.vis.model.group.removeFromParent();
      pp.vis.shadow.removeFromParent();
    }
    renderPanel();
    pushState();
  }
  const racingPhase = () => R.phase === 'countdown' || R.phase === 'race' || R.phase === 'done' || R.phase === 'results';
  const isRacing = (pp) => R.racers.includes(pp) && (R.phase === 'countdown' || R.phase === 'race' || R.phase === 'done');

  /* ---------------- 等待區 ---------------- */
  function spawnInArena(pp) {
    if (!R.arena || !pp.carId) return;
    R.arena.removeCar(pp.hub.slot);
    const c = R.arena.addCar(pp.hub.slot, CAR_BY_ID[pp.carId]);
    c.bot = pp.hub.virtual === 'bot';
    c.auto = c.bot;
    R.arena.dropInArena(c);
    const v = ensureVis(pp);
    v.model.setEnv(arenaWorld.env);
    arenaWorld.scene.add(v.model.group, v.shadow);
  }

  function enterSelect() {
    stopEngine();
    R.warming = null;
    $('rload').classList.add('hidden');
    R.phase = 'select';
    R.phaseT = 0;
    R.racers = [];
    R.results = null;
    if (R.sim && R.sim !== R.arena) clearRaceVisuals();
    if (!R.arena) R.arena = createSim({ kind: 'arena' });
    R.sim = R.arena;
    R.world = arenaWorld;
    setItemEnv(arenaWorld.env);
    arenaWorld.scene.add(fxRoot);
    smoke.clear();
    glow.clear();
    for (const pp of PP.values()) {
      pp.msgs = [];
      if (pp.carId) spawnInArena(pp);
    }
    $('rp').classList.remove('hidden');
    $('rr').classList.add('hidden');
    api.dockJoin($('rp-join'), true);
    renderPanel();
    pushState();
  }

  /* ---------------- 開始比賽 ---------------- */
  function readyState() {
    const list = hubPlayers();
    const withCar = list.filter((p) => ppOf(p).carId);
    const waiting = list.filter((p) => p.connected && !ppOf(p).carId);
    return { n: withCar.length, waiting: waiting.length, ok: withCar.length > 0 && waiting.length === 0 };
  }

  function getTrack(def) {
    let e = cache.get(def.id);
    if (e) cache.delete(def.id);
    else {
      const T = compileTrack(def);
      e = { T, W: buildTrackScene(T) };
    }
    cache.set(def.id, e);
    while (cache.size > 3) {
      const [id, old] = cache.entries().next().value;
      cache.delete(id);
      old.W.scene.remove(fxRoot);
      old.W.dispose();
    }
    return e;
  }

  function requestStart() {
    if (R.phase !== 'select') return;
    if (!readyState().ok) return;
    R.curTrack = pickTrack();
    $('rload').innerHTML = `<small>${tr('race.thisTrack')}</small>${esc(trackName(R.curTrack.id))}<small>${tr('race.building')}</small>`;
    $('rload').classList.remove('hidden');
    // 讓「建造賽道中」先畫出來
    setTimeout(startRace, 30);
    R.phase = 'loading';
  }

  function startRace() {
    const def = R.curTrack || pickTrack();
    const { T, W: world } = getTrack(def);
    if (quality === 3) world.scene.traverse((o) => o.isDirectionalLight && (o.castShadow = false));
    // 把等待區的車收起來
    for (const pp of PP.values()) {
      if (pp.vis) {
        pp.vis.model.group.removeFromParent();
        pp.vis.shadow.removeFromParent();
      }
    }
    const S = createSim({ kind: 'track', T, mode: def.mode, laps: R.laps });
    R.sim = S;
    R.trackT = T;
    R.world = world;
    setItemEnv(world.env);
    world.scene.add(fxRoot);
    smoke.clear();
    glow.clear();
    R.racers = hubPlayers().map(ppOf).filter((pp) => pp.carId);
    // 排位：隨機
    const order = R.racers.slice().sort(() => Math.random() - 0.5);
    const cars = order.map((pp) => {
      const c = S.addCar(pp.hub.slot, CAR_BY_ID[pp.carId]);
      c.bot = pp.hub.virtual === 'bot';
      return c;
    });
    S.placeGrid(cars);
    S.running = false;
    for (const pp of R.racers) {
      const v = ensureVis(pp);
      for (const k of Object.keys(v.props)) {
        v.props[k].obj.removeFromParent();
      }
      v.props = {};
      v.model.setEnv(world.env);
      world.scene.add(v.model.group, v.shadow);
      pp.cam = null;
      pp.msgs = [];
      pp.btnQ = [];
    }
    // 道具箱
    boxVis = S.boxes.map((b) => {
      const m = itemBoxModel();
      m.position.set(b.x, b.y, b.z);
      fxRoot.add(m);
      return m;
    });
    R.phase = 'countdown';
    R.phaseT = 0;
    R.cdShown = -1;
    R.endT = 0;
    warmUp(world);
    $('rp').classList.add('hidden');
    $('rr').classList.add('hidden');
    buildMinimap();
    pushState();
    startEngine();
  }

  /*
   * 開跑前把所有材質（包含道具）先在背景編譯好、模型上傳，比賽中才不會突然卡一下。
   * 這段時間「建造賽道中」還蓋著，畫面先不更新（最多等 3 秒）
   */
  async function warmUp(world) {
    R.warming = world;
    const hold = new THREE.Group(), pp = R.racers[0];
    for (const id of ['rocket', 'shield', 'tesla']) hold.add(makeProp(id, pp.vis.model.anchors).obj);
    hold.add(missileModel(1), bulletModel(), mineModel(), new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]), boltMat));
    const c = R.sim.car(pp.hub.slot), cam = new THREE.PerspectiveCamera(68, W / H, 0.4, 2600);
    hold.position.set(c.x, c.y, c.z);
    cam.position.set(c.x, c.y + 4, c.z - 9);
    cam.lookAt(c.x, c.y, c.z);
    world.scene.add(hold);
    try {
      await Promise.race([renderer.compileAsync(world.scene, cam), new Promise((r) => setTimeout(r, 3000))]);
      if (R.warming === world) {
        // 全部畫一次（包括鏡頭外、還沒輪到的遠近版本），模型才會先上傳好
        const old = [];
        world.scene.traverse((o) => {
          if (!o.isMesh) return;
          old.push([o, o.frustumCulled, o.visible]);
          o.frustumCulled = false;
          o.visible = true;
        });
        renderer.setViewport(0, 0, W, H);
        renderer.setScissor(0, 0, W, H);
        renderer.render(world.scene, cam);
        for (const [o, f, v] of old) {
          o.frustumCulled = f;
          o.visible = v;
        }
      }
    } finally {
      world.scene.remove(hold);
      hold.traverse((o) => o.isLine && !o.geometry.userData.keep && o.geometry.dispose());
      if (R.warming === world) {
        R.warming = null;
        R.phaseT = 0;
        $('rload').classList.add('hidden');
      }
    }
  }

  function clearRaceVisuals() {
    for (const m of boxVis) m.removeFromParent();
    boxVis = [];
    for (const m of shotVis.values()) m.removeFromParent();
    for (const m of mineVis.values()) m.removeFromParent();
    shotVis = new Map();
    mineVis = new Map();
    for (const b of bolts) b.line.removeFromParent();
    bolts = [];
  }

  function endRace(forced) {
    if (!(R.phase === 'race' || R.phase === 'countdown')) return;
    const S = R.sim;
    R.phase = 'done';
    R.phaseT = 0;
    S.running = true;
    for (const c of S.cars) c.auto = true;
    const list = S.rankList();
    R.results = list.map((c) => ({
      slot: c.slot,
      pp: PP.get(c.slot),
      rank: c.rank,
      fin: c.fin,
      time: c.fin ? c.finT : 0,
      best: c.best,
      falls: c.stats.falls,
      hits: c.stats.hits,
      items: c.stats.items,
      squash: c.stats.squash,
      lap: c.lap,
      cp: c.cp,
    }));
    showCenter(tr(forced ? 'race.aborted' : 'race.over'), '', 1500);
    SFX.end();
    stopEngine();
    pushState();
  }

  function showResults() {
    R.phase = 'results';
    R.phaseT = 0;
    const el = $('rr-list');
    el.innerHTML = '';
    const of = R.results.length;
    R.results.forEach((r, i) => {
      const pp = r.pp;
      if (!pp) return;
      const medal = ['🥇', '🥈', '🥉'][r.rank - 1] || String(r.rank);
      const row = document.createElement('div');
      row.className = 'res-row' + (r.rank === 1 ? ' first' : '');
      row.style.setProperty('--c', pp.hub.col.hex);
      row.style.animationDelay = `${i * 0.12}s`;
      const car = CAR_BY_ID[pp.carId] || CARS[0];
      let stats;
      if (R.sim.mode === 'race') stats = tr('race.stats', { car: car.name, best: fmtTime(r.best), items: r.items, hits: r.hits });
      else stats = tr('race.statsPk', { car: car.name, falls: r.falls, cp: r.cp + 1, cps: R.trackT.cps.length });
      row.innerHTML = `<div class="rk">${medal}</div><div class="pn">P${pp.hub.slot + 1}</div><div><div class="nm"></div><div class="stats"></div></div><div class="sc">${r.fin ? fmtTime(r.time) : `<small>${tr('race.dnf')}</small>`}</div>`;
      row.querySelector('.nm').textContent = pp.hub.name;
      row.querySelector('.stats').textContent = stats;
      el.appendChild(row);
      api.send(pp.hub, { t: 'rr', rank: r.rank, of, time: r.time, fin: r.fin, best: r.best });
    });
    $('rr-title').textContent = tr(R.sim.mode === 'race' ? 'race.results' : 'race.resultsPk');
    $('rr').classList.remove('hidden');
    SFX.fanfare();
    pushState();
  }

  /* ---------------- 側邊面板（選車階段） ---------------- */
  function renderPanel() {
    const mode = $('rp-mode');
    mode.innerHTML = '';
    for (const [id, label] of [['race', tr('race.modeRace')], ['parkour', tr('race.modeParkour')]]) {
      const b = document.createElement('button');
      b.textContent = label;
      b.classList.toggle('on', R.mode === id);
      b.onclick = () => setSettings({ mode: id });
      mode.appendChild(b);
    }
    const trEl = $('rp-tracks');
    trEl.innerHTML = '';
    const pool = TRACKS.filter((x) => x.mode === R.mode);
    for (const t of [{ id: RANDOM }, ...pool]) {
      const b = document.createElement('button');
      b.className = 'rp-track' + (R.trackBy[R.mode] === t.id ? ' on' : '') + (t.id === RANDOM ? ' rnd' : '');
      b.textContent = trackName(t.id);
      b.onclick = () => setSettings({ track: t.id });
      trEl.appendChild(b);
    }
    $('rp-laps-row').classList.toggle('hidden', R.mode !== 'race');
    const laps = $('rp-laps');
    laps.innerHTML = '';
    for (const n of LAP_CHOICES) {
      const b = document.createElement('button');
      b.textContent = n;
      b.classList.toggle('on', R.laps === n);
      b.onclick = () => setSettings({ laps: n });
      laps.appendChild(b);
    }
    const pl = $('rp-players');
    pl.innerHTML = '';
    for (const p of hubPlayers()) {
      const pp = ppOf(p);
      const car = pp.carId ? CAR_BY_ID[pp.carId] : null;
      const d = document.createElement('div');
      d.className = 'rp-pl' + (p.connected ? '' : ' off') + (car ? ' ready' : '');
      d.style.setProperty('--c', p.col.hex);
      d.innerHTML = `<i>P${p.slot + 1}</i><div><b></b><span></span></div>${p.virtual ? `<button title="${tr('race.remove')}">✕</button>` : ''}`;
      d.querySelector('b').textContent = p.name;
      d.querySelector('span').textContent = !p.connected ? tr('hub.disc') : car ? `✔ ${car.name}` : tr('race.picking');
      const x = d.querySelector('button');
      if (x) x.onclick = () => api.removePlayer(p);
      pl.appendChild(d);
    }
    if (!hubPlayers().length) pl.innerHTML = `<div class="rp-empty">${tr('race.empty')}</div>`;
    const rs = readyState();
    const b = $('rp-start');
    b.disabled = !rs.ok;
    b.textContent = rs.ok ? tr('race.startN', { n: rs.n }) : rs.n ? tr('race.waitN', { n: rs.waiting }) : tr('race.waitCars');
  }

  function setSettings(m) {
    if (R.phase !== 'select') return;
    if (m.mode === 'race' || m.mode === 'parkour') {
      R.mode = m.mode;
      localStorage.setItem('gp-race-mode', R.mode);
    }
    if (m.track === RANDOM) {
      R.trackBy[R.mode] = RANDOM;
      localStorage.setItem('gp-race-pick-' + R.mode, RANDOM);
    } else if (m.track) {
      const t = TRACKS.find((x) => x.id === m.track);
      if (t) {
        R.mode = t.mode;
        R.trackBy[t.mode] = t.id;
        localStorage.setItem('gp-race-pick-' + t.mode, t.id);
        localStorage.setItem('gp-race-mode', R.mode);
      }
    }
    if (m.laps) {
      R.laps = clamp(m.laps | 0, 1, 5);
      localStorage.setItem('gp-race-laps', String(R.laps));
    }
    renderPanel();
    pushState();
  }

  /* ---------------- 傳給手機 ---------------- */
  function pushState(only) {
    const taken = {};
    const names = {};
    for (const pp of PP.values()) {
      if (pp.carId) taken[pp.carId] = pp.hub.slot;
      names[pp.hub.slot] = [pp.hub.name, pp.hub.col.hex];
    }
    const rs = readyState();
    const base = {
      t: 'rs',
      phase: R.phase === 'loading' ? 'select' : R.phase,
      mode: R.mode,
      track: R.trackBy[R.mode],
      now: racingPhase() && R.curTrack ? R.curTrack.id : null, // 名字由手機依自己的語言顯示
      laps: R.laps,
      tracks: [
        { id: RANDOM, mode: 'race' },
        { id: RANDOM, mode: 'parkour' },
        ...TRACKS.map((t) => ({ id: t.id, mode: t.mode })),
      ],
      taken,
      names,
      canStart: rs.ok && R.phase === 'select',
      waiting: rs.waiting,
    };
    for (const p of only ? [only] : hubPlayers()) {
      if (p.virtual) continue;
      const pp = ppOf(p);
      api.send(p, { ...base, my: { car: pp.carId, racing: isRacing(pp) } });
    }
  }
  function sendEv(pp, ev) {
    if (pp && !pp.hub.virtual) api.send(pp.hub, { t: 're', ...ev });
  }
  function sendHud(pp, c, S) {
    const m = {
      t: 'rh',
      rank: c.rank,
      of: S.cars.length,
      lap: clamp(c.lap, 1, S.laps),
      laps: S.laps,
      cp: c.cp + 1,
      cps: S.T ? S.T.cps.length : 0,
      fin: c.fin,
      item: c.held ? c.held.id : null,
      ammo: c.held ? c.held.ammo : 0,
      spd: Math.round(c.speed * 3.6),
      rv: forwardSpeed(c) < -1 ? 1 : 0,
      dl: c.driftOn ? c.driftLv : -1,
      wrong: c.wrongT > 1 ? 1 : 0,
      mode: S.mode,
      fx: ['rocket', 'shield', 'tesla'].filter((id) => (c.fx[id] || 0) > S.t),
      sq: c.stats.squash,
    };
    api.send(pp.hub, m);
  }

  /* ---------------- 每個畫面的訊息 ---------------- */
  function say(pp, text, col = '#fff', dur = 1.6, big = false) {
    if (!pp) return;
    pp.msgs.push({ text, col, t: now(), dur, big });
    if (pp.msgs.length > 3) pp.msgs.shift();
  }
  let ctTimer = 0;
  function showCenter(html, cls = '', dur = 900) {
    const el = $('rc');
    el.innerHTML = `<div class="ct ${cls}">${html}</div>`;
    clearTimeout(ctTimer);
    ctTimer = setTimeout(() => {
      const c = el.firstChild;
      if (!c) return;
      c.classList.add('out');
      setTimeout(() => {
        if (el.firstChild === c) el.innerHTML = '';
      }, 350);
    }, dur);
  }

  /* ---------------- 音效 ---------------- */
  const syn = SFX.synth;
  const snd = {
    fire() {
      if (!syn.ok()) return;
      syn.noise({ dur: 0.09, type: 'bandpass', freq: 2600, to: 700, q: 2, gain: 0.35 });
      syn.tone(180, 0.08, { type: 'square', gain: 0.1, to: 90 });
    },
    launch() {
      if (!syn.ok()) return;
      syn.noise({ dur: 0.6, type: 'bandpass', freq: 600, to: 3000, q: 1.2, gain: 0.3 });
    },
    boom() {
      SFX.bomb();
    },
    hit() {
      SFX.zap();
      if (syn.ok()) syn.tone(500, 0.4, { type: 'sawtooth', gain: 0.08, to: 120 });
    },
    boost() {
      if (!syn.ok()) return;
      syn.noise({ dur: 0.5, type: 'bandpass', freq: 400, to: 2400, q: 1, gain: 0.3 });
      syn.tone(220, 0.4, { type: 'sawtooth', gain: 0.06, to: 660 });
    },
    level(lv) {
      if (!syn.ok()) return;
      syn.tone(660 * Math.pow(1.26, lv), 0.15, { type: 'triangle', gain: 0.12 });
    },
    jump(p) {
      if (!syn.ok()) return;
      syn.tone(240 + p * 200, 0.25, { type: 'sine', gain: 0.22, to: 700 + p * 500 });
    },
    land() {
      if (!syn.ok()) return;
      syn.tone(90, 0.18, { type: 'sine', gain: 0.35, to: 45 });
      syn.noise({ dur: 0.12, type: 'lowpass', freq: 600, to: 150, gain: 0.25 });
    },
    squash() {
      if (!syn.ok()) return;
      syn.tone(500, 0.35, { type: 'square', gain: 0.1, to: 80 });
      syn.noise({ dur: 0.2, type: 'lowpass', freq: 1200, to: 200, gain: 0.4 });
    },
    bump() {
      if (!syn.ok()) return;
      syn.noise({ dur: 0.12, type: 'lowpass', freq: 900, to: 200, gain: 0.3 });
    },
    lap(final) {
      if (!syn.ok()) return;
      (final ? [784, 988, 1175, 1568] : [880, 1318]).forEach((f, i) => syn.tone(f, 0.25, { type: 'triangle', gain: 0.14, delay: i * 0.09 }));
    },
    cp() {
      if (!syn.ok()) return;
      [1046, 1568].forEach((f, i) => syn.tone(f, 0.2, { type: 'sine', gain: 0.16, delay: i * 0.07 }));
    },
    fall() {
      if (!syn.ok()) return;
      syn.tone(700, 0.8, { type: 'sine', gain: 0.12, to: 120 });
    },
  };
  // 引擎聲：所有比賽中的車平均速度
  const eng = { on: false };
  function startEngine() {
    if (eng.on || !syn.ok()) return;
    const ctx = syn.ctx();
    eng.o1 = ctx.createOscillator();
    eng.o2 = ctx.createOscillator();
    eng.o1.type = 'sawtooth';
    eng.o2.type = 'square';
    eng.f = ctx.createBiquadFilter();
    eng.f.type = 'lowpass';
    eng.f.frequency.value = 500;
    eng.g = ctx.createGain();
    eng.g.gain.value = 0;
    eng.o1.connect(eng.f);
    eng.o2.connect(eng.f);
    eng.f.connect(eng.g);
    eng.g.connect(syn.out());
    eng.o1.start();
    eng.o2.start();
    eng.on = true;
  }
  function updateEngine(v) {
    if (!eng.on) return;
    const ctx = syn.ctx();
    const t = ctx.currentTime;
    const f = 45 + v * 3.2;
    eng.o1.frequency.setTargetAtTime(f, t, 0.08);
    eng.o2.frequency.setTargetAtTime(f * 0.5, t, 0.08);
    eng.f.frequency.setTargetAtTime(300 + v * 30, t, 0.1);
    eng.g.gain.setTargetAtTime(R.phase === 'race' || R.phase === 'countdown' ? 0.035 + v * 0.0012 : 0, t, 0.2);
  }
  function stopEngine() {
    if (!eng.on) return;
    try {
      eng.g.gain.setTargetAtTime(0, syn.ctx().currentTime, 0.1);
      const o1 = eng.o1, o2 = eng.o2;
      setTimeout(() => {
        try {
          o1.stop();
          o2.stop();
        } catch (e) { /* */ }
      }, 500);
    } catch (e) { /* */ }
    eng.on = false;
  }

  /* ---------------- 模擬事件 → 畫面、聲音、手機 ---------------- */
  let wallSndT = 0;
  function burst(sys, x, y, z, n, spd, life, s0, s1, rgb, a, grav = 0, drag = 1.5, up = 0) {
    for (let k = 0; k < n; k++) {
      const a1 = Math.random() * TAU, a2 = Math.random() * Math.PI - Math.PI / 2;
      const v = spd * (0.4 + Math.random() * 0.6);
      sys.add(x, y, z, Math.cos(a1) * Math.cos(a2) * v, Math.abs(Math.sin(a2)) * v + up, Math.sin(a1) * Math.cos(a2) * v, life * (0.6 + Math.random() * 0.6), s0, s1, rgb, a, grav, drag);
    }
  }
  function handleEvents(S) {
    for (const e of S.events) {
      const pp = e.slot != null ? PP.get(e.slot) : null;
      const c = pp ? S.car(e.slot) : null;
      switch (e.k) {
        case 'item': {
          const I = ITEM_INFO[e.id];
          say(pp, `${I.icon} ${I.name}!`, I.col, 1.8, true);
          sendEv(pp, { k: 'item', id: e.id });
          SFX.item();
          if (c) burst(glow, c.x, c.y + 1.5, c.z, 18, 8, 0.5, 0.5, 0.1, [255, 230, 120], 0.9);
          if (e.id === 'rocket') snd.boost();
          break;
        }
        case 'use':
          if (pp && pp.vis) pp.vis.fireT = S.t;
          if (e.id === 'turret') snd.fire();
          else if (e.id === 'missile') snd.launch();
          else if (e.id === 'glove') snd.bump();
          else if (e.id === 'mine') snd.bump();
          sendEv(pp, { k: 'use', id: e.id, ammo: e.ammo });
          break;
        case 'hit': {
          const by = PP.get(e.by);
          const kind = ['spin', 'zap', 'blast', 'punch', 'squash'].includes(e.kind) ? e.kind : 'spin';
          say(pp, tr('race.hit.' + kind), '#ff5d6d', 1.5, true);
          if (by && by !== pp) say(by, tr('race.hitName', { name: pp ? pp.hub.name : '' }), '#ffd23f', 1.4);
          sendEv(pp, { k: 'hit', kind: e.kind });
          if (by && by !== pp) sendEv(by, { k: 'score', kind: e.kind });
          if (e.kind !== 'squash') snd.hit();
          burst(glow, e.x, e.y + 1, e.z, 16, 10, 0.4, 0.4, 0.1, [255, 240, 160], 1, 14);
          break;
        }
        case 'block':
          say(pp, tr('race.blocked'), '#46e0ff', 1.2);
          SFX.block();
          burst(glow, e.x, e.y + 1.2, e.z, 20, 9, 0.4, 0.5, 0.1, [120, 230, 255], 1);
          break;
        case 'box':
          burst(glow, e.x, e.y, e.z, 22, 9, 0.6, 0.6, 0.1, [255, 210, 120], 1, 6);
          break;
        case 'zap': {
          const from = S.car(e.slot);
          if (from) {
            for (const s of e.to) {
              const to = S.car(s);
              if (to) addBolt(from.x, from.y + 2.6, from.z, to.x, to.y + 1, to.z);
            }
            burst(glow, from.x, from.y + 2.6, from.z, 30, 14, 0.5, 0.8, 0.1, [200, 160, 255], 1);
          }
          SFX.zap();
          if (e.to.length) say(pp, tr('race.zapped', { n: e.to.length }), '#c9a2ff', 1.4);
          break;
        }
        case 'boom':
          snd.boom();
          burst(glow, e.x, e.y + 0.5, e.z, 40, 16, 0.6, 1.6, 0.4, [255, 150, 40], 1, -2);
          burst(smoke, e.x, e.y + 0.8, e.z, 22, 6, 1.6, 2, 5, [70, 66, 64], 0.7, -1.5);
          break;
        case 'pop':
          burst(glow, e.x, e.y, e.z, 12, 8, 0.3, 0.4, 0.1, [255, 230, 120], 1);
          break;
        case 'poof':
          burst(smoke, e.x, e.y, e.z, e.big ? 10 : 4, 3, 0.6, 0.6, 1.6, [180, 180, 180], 0.6);
          break;
        case 'lap':
          say(pp, e.final ? tr('race.finalLap') : tr('race.lapN', { n: e.lap }), e.final ? '#ffd23f' : '#fff', 1.8, true);
          sendEv(pp, { k: 'lap', lap: e.lap, final: e.final });
          snd.lap(e.final);
          break;
        case 'finish':
          say(pp, tr('race.finish', { n: e.rank }), '#ffd23f', 4, true);
          sendEv(pp, { k: 'finish', rank: e.rank, time: e.time });
          if (e.rank === 1) {
            SFX.fanfare();
            if (pp) pp.wins++;
          } else snd.lap(true);
          if (pp && pp.hub.virtual !== 'bot') pp.finishedT = now();
          break;
        case 'cp':
          say(pp, tr('race.cp', { n: e.cp + 1 }), '#7dff9b', 1.4, true);
          sendEv(pp, { k: 'cp', cp: e.cp });
          snd.cp();
          break;
        case 'fall':
          say(pp, tr('race.fell'), '#ff9f6d', 1.4);
          sendEv(pp, { k: 'fall' });
          snd.fall();
          break;
        case 'jump':
          snd.jump(e.p);
          if (c) burst(smoke, c.x, c.y + 0.2, c.z, 10, 4, 0.5, 0.6, 1.8, [230, 230, 230], 0.6);
          break;
        case 'land':
          if (e.v > 12) snd.land();
          burst(smoke, e.x, e.y + 0.2, e.z, Math.min(16, e.v | 0), 4, 0.6, 0.7, 2.2, R.sim.T && R.sim.T.def.theme === 'desert' ? [210, 170, 120] : [220, 220, 220], 0.6);
          break;
        case 'wall':
          if (now() - wallSndT > 0.15) {
            wallSndT = now();
            snd.bump();
          }
          burst(glow, e.x, e.y + 0.6, e.z, 8, 7, 0.3, 0.3, 0.1, [255, 220, 140], 1, 15);
          break;
        case 'bump':
          snd.bump();
          burst(glow, e.x, e.y, e.z, 10, 7, 0.3, 0.35, 0.1, [255, 230, 160], 1, 12);
          break;
        case 'squash': {
          const v = PP.get(e.victim);
          say(pp, tr('race.squashName', { name: v ? v.hub.name : '' }), '#ffd23f', 1.6, true);
          say(v, tr('race.squashed'), '#ff5d6d', 1.6, true);
          sendEv(pp, { k: 'squash' });
          sendEv(v, { k: 'squashed' });
          snd.squash();
          burst(glow, e.x, e.y + 0.6, e.z, 24, 10, 0.45, 0.5, 0.1, [255, 220, 90], 1, 10);
          break;
        }
        case 'dlv':
          snd.level(e.lv);
          sendEv(pp, { k: 'dlv', lv: e.lv });
          break;
        case 'dboost':
          snd.boost();
          sendEv(pp, { k: 'boost', lv: e.lv });
          break;
        default:
          break;
      }
    }
    S.events.length = 0;
  }

  function addBolt(x1, y1, z1, x2, y2, z2) {
    const pts = [];
    const n = 10;
    for (let k = 0; k <= n; k++) {
      const u = k / n;
      const j = k === 0 || k === n ? 0 : 1.6;
      pts.push(new THREE.Vector3(x1 + (x2 - x1) * u + (Math.random() - 0.5) * j, y1 + (y2 - y1) * u + (Math.random() - 0.5) * j, z1 + (z2 - z1) * u + (Math.random() - 0.5) * j));
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), boltMat.clone());
    fxRoot.add(line);
    bolts.push({ line, life: 0.4 });
  }

  /* ---------------- 輸入 ---------------- */
  const keys = new Set();
  function applyInputs(S, dt) {
    for (const c of S.cars) {
      const pp = PP.get(c.slot);
      if (!pp) continue;
      const hub = pp.hub;
      if (hub.virtual === 'bot') {
        c.auto = true;
        continue;
      }
      if (c.fin && S.kind === 'track') {
        c.auto = true;
        continue;
      }
      if (hub.virtual === 'test') {
        const L = keys.has('arrowleft') || keys.has('a'), Rr = keys.has('arrowright') || keys.has('d');
        const up = keys.has('arrowup') || keys.has('w'), dn = keys.has('arrowdown') || keys.has('s');
        c.inp = { steer: (Rr ? 1 : 0) - (L ? 1 : 0), gas: up ? 1 : 0, brake: dn ? 1 : 0, rev: dn && !up, drift: keys.has('shift') };
        const sp = keys.has(' ');
        if (sp !== pp.btn) {
          pp.btn = sp;
          S.setBtn(c, sp);
        }
        c.auto = false;
        continue;
      }
      // 斷線：自動駕駛（不會因為斷線就停在路中間）
      c.auto = !hub.connected;
      if (c.auto) continue;
      const g = pp.in.g || 0;
      // 往後傾就是煞車＋倒車：停下來直接往後退
      c.inp = { steer: pp.in.s || 0, gas: Math.max(0, g), brake: Math.max(0, -g), rev: g < 0 || !!pp.in.r, drift: pp.drift };
      while (pp.btnQ.length) S.setBtn(c, pp.btnQ.shift());
      if (c.btnHeld !== pp.btn && now() - pp.lastBtn > 0.5) S.setBtn(c, pp.btn);
    }
  }

  /* ---------------- 畫面配置 ---------------- */
  function views() {
    const list = R.racers.filter((pp) => R.sim && R.sim.car(pp.hub.slot));
    const n = list.length;
    const out = [];
    if (n <= 1) out.push({ x: 0, y: 0, w: W, h: H });
    else if (n === 2) out.push({ x: 0, y: 0, w: W / 2, h: H }, { x: W / 2, y: 0, w: W / 2, h: H });
    else for (let k = 0; k < 4; k++) out.push({ x: (k % 2) * (W / 2), y: ((k / 2) | 0) * (H / 2), w: W / 2, h: H / 2 });
    list.forEach((pp, k) => (out[k].pp = pp));
    let map;
    if (n <= 1) map = { x: W - H * 0.3 - 16, y: H - H * 0.3 - 16, w: H * 0.3, h: H * 0.3, list: false };
    else if (n === 2) map = { x: W / 2 - H * 0.16, y: H - H * 0.33 - 10, w: H * 0.32, h: H * 0.32, list: false };
    else if (n === 3) map = { x: W / 2 + 20, y: H / 2 + 20, w: W / 2 - 40, h: H / 2 - 40, list: true, big: true };
    else map = { x: W / 2 - H * 0.15, y: H / 2 - H * 0.15, w: H * 0.3, h: H * 0.3, list: false, center: true };
    return { list: out.filter((v) => v.pp), map, n };
  }

  /* ---------------- 小地圖 ---------------- */
  let mm = null; // { canvas, size, bounds }
  function buildMinimap() {
    const S = R.sim;
    if (!S || !S.T) {
      mm = null;
      return;
    }
    const pts = R.world.mapPts;
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity, miny = Infinity, maxy = -Infinity;
    for (const p of pts) {
      minx = Math.min(minx, p.x);
      maxx = Math.max(maxx, p.x);
      minz = Math.min(minz, p.z);
      maxz = Math.max(maxz, p.z);
      miny = Math.min(miny, p.y);
      maxy = Math.max(maxy, p.y);
    }
    mm = { pts, minx, maxx, minz, maxz, miny, maxy, img: null, key: '' };
  }
  function mmXY(m, box, x, z) {
    const sw = box.w - 24, sh = box.h - 24;
    const sx = maxW(m), sz = m.maxz - m.minz;
    const k = Math.min(sw / sx, sh / sz);
    const ox = box.x + 12 + (sw - sx * k) / 2, oy = box.y + 12 + (sh - sz * k) / 2;
    // 地圖：x 向右、z 向上
    return [ox + (x - m.minx) * k, oy + (m.maxz - z) * k, k];
  }
  const maxW = (m) => m.maxx - m.minx || 1;
  function drawMinimap(box) {
    const S = R.sim;
    if (!mm || !S) return;
    const g = hud;
    const key = `${box.x},${box.y},${box.w},${box.h}`;
    if (mm.key !== key) {
      // 路線圖先畫在離屏畫布，比較高的路段畫在上面（立體交叉看得出來）
      const c = document.createElement('canvas');
      c.width = Math.ceil(box.w * DPR);
      c.height = Math.ceil(box.h * DPR);
      const q = c.getContext('2d');
      q.scale(DPR, DPR);
      q.translate(-box.x, -box.y);
      q.fillStyle = box.big ? 'rgba(14,10,26,0.82)' : 'rgba(14,10,26,0.55)';
      roundRect(q, box.x, box.y, box.w, box.h, 14);
      q.fill();
      // 路線切成小段；先畫全部的外框、再畫全部的路面，最後把「橋」那幾段重畫在最上面
      const P = mm.pts;
      const n = P.length;
      const CH = 8;
      const chunks = [];
      for (let i = 0; i < n; i += CH) {
        const pts = [];
        for (let k = 0; k <= CH; k++) {
          const j = i + k;
          if (j >= n && !S.T.closed) break;
          const p = P[j % n];
          if (p.gap) {
            if (pts.length > 1) chunks.push({ pts: pts.splice(0), i });
            pts.length = 0;
            continue;
          }
          pts.push(p);
        }
        if (pts.length > 1) chunks.push({ pts, i });
      }
      for (const c of chunks) c.y = c.pts.reduce((s, p) => s + p.y, 0) / c.pts.length;
      // 跨在別段路上方的就是橋
      for (const c of chunks) {
        c.bridge = chunks.some((o) => {
          if (o === c || Math.abs(o.i - c.i) < CH * 3 || c.y - o.y < 4) return false;
          return o.pts.some((p) => c.pts.some((r) => Math.hypot(p.x - r.x, p.z - r.z) < 12));
        });
      }
      const pathOf = (c) => {
        q.beginPath();
        c.pts.forEach((p, k) => {
          const [x, y] = mmXY(mm, box, p.x, p.z);
          if (k) q.lineTo(x, y);
          else q.moveTo(x, y);
        });
      };
      const outW = box.big ? 12 : 8, inW = box.big ? 7 : 4.5;
      const light = (c) => `hsl(215, 25%, ${64 + ((c.y - mm.miny) / Math.max(1, mm.maxy - mm.miny)) * 30}%)`;
      q.lineCap = 'round';
      q.lineJoin = 'round';
      // 捷徑：細一點的黃色虛線
      const brPath = (pts) => {
        q.beginPath();
        pts.forEach((p, k) => {
          const [x, y] = mmXY(mm, box, p.x, p.z);
          if (k) q.lineTo(x, y);
          else q.moveTo(x, y);
        });
      };
      for (const pts of R.world.mapBranches || []) {
        brPath(pts);
        q.strokeStyle = 'rgba(10,8,20,0.92)';
        q.lineWidth = outW * 0.6;
        q.stroke();
      }
      for (const c of chunks) {
        pathOf(c);
        q.strokeStyle = 'rgba(10,8,20,0.92)';
        q.lineWidth = outW;
        q.stroke();
      }
      for (const pts of R.world.mapBranches || []) {
        brPath(pts);
        q.setLineDash([3, 3]);
        q.strokeStyle = '#ffd23f';
        q.lineWidth = Math.max(2, inW * 0.55);
        q.stroke();
        q.setLineDash([]);
      }
      for (const c of chunks) {
        pathOf(c);
        q.strokeStyle = light(c);
        q.lineWidth = inW;
        q.stroke();
      }
      q.lineCap = 'butt';
      for (const c of chunks.filter((x) => x.bridge)) {
        pathOf(c);
        q.strokeStyle = 'rgba(10,8,20,0.92)';
        q.lineWidth = outW;
        q.stroke();
        pathOf(c);
        q.strokeStyle = light(c);
        q.lineWidth = inW;
        q.stroke();
      }
      // 起點 / 存檔點 / 終點
      const mark = (s, col, r) => {
        const i = S.T.indexAt(s);
        const [x, y] = mmXY(mm, box, S.T.px[i], S.T.pz[i]);
        q.fillStyle = col;
        q.strokeStyle = '#111';
        q.lineWidth = 2;
        q.beginPath();
        q.arc(x, y, r, 0, TAU);
        q.fill();
        q.stroke();
      };
      if (S.T.closed) mark(0, '#fff', 4);
      else {
        mark(S.T.startS, '#fff', 4);
        for (const s of S.T.cps) mark(s, '#7dff9b', 3.5);
        mark(S.T.finishS, '#ffd23f', 5);
      }
      mm.img = c;
      mm.key = key;
    }
    g.save();
    g.drawImage(mm.img, box.x, box.y, box.w, box.h);
    // 車的位置（依名次由後往前畫，第一名在最上面）
    const list = S.rankList().slice().reverse();
    for (const c of list) {
      const pp = PP.get(c.slot);
      if (!pp) continue;
      const [x, y] = mmXY(mm, box, c.x, c.z);
      const r = box.big ? 9 : 6.5, key = `dot|${pp.hub.col.hex}|${r}`;
      put(stamps.get(key) || stamp(key, -r - 2, -r - 2, r * 2 + 4, r * 2 + 4, (q) => {
        q.fillStyle = pp.hub.col.hex;
        q.strokeStyle = '#fff';
        q.lineWidth = 2.5;
        q.beginPath();
        q.arc(0, 0, r, 0, TAU);
        q.fill();
        q.stroke();
      }), x, y);
      // 車頭方向
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.sin(c.yaw) * r * 1.7, y - Math.cos(c.yaw) * r * 1.7);
      g.stroke();
      label(String(c.rank), x, y + 0.5, box.big ? 11 : 9, { fill: '#111', base: 'middle' }, 0.5);
    }
    if (box.list) {
      // 名次表
      const rows = S.rankList();
      const lh = Math.min(34, (box.h - 30) / 5);
      rows.forEach((c, i) => {
        const pp = PP.get(c.slot);
        if (!pp) return;
        const y = box.y + 22 + i * lh;
        chip(box.x + 14, y - lh * 0.4, 30, lh * 0.8, 6, pp.hub.col.hex);
        label(String(c.rank), box.x + 29, y, lh * 0.5, { fill: '#111', base: 'middle' }, 0.5);
        label(`${pp.hub.name}${c.fin ? ' 🏁' : ''}`, box.x + 52, y, lh * 0.46, { fill: '#fff', base: 'middle' });
      });
    }
    g.restore();
  }
  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  /* ---------------- 相機 ---------------- */
  const tmpV = new THREE.Vector3();
  function chaseCam(pp, c, dt, aspect, snap) {
    if (!pp.cam) {
      pp.cam = { cam: new THREE.PerspectiveCamera(68, aspect, 0.4, 2600), yaw: c.yaw, pos: new THREE.Vector3(), look: new THREE.Vector3(), init: false };
      snap = true;
    }
    const C = pp.cam;
    // 打滑 / 被打轉時，鏡頭跟著行進方向，不跟車頭亂轉
    let want = c.yaw;
    if (c.spinT > 0 || c.squashT > 0) want = c.speed > 3 ? Math.atan2(c.vx, c.vz) : C.yaw;
    else if (c.driftOn && c.speed > 4) want = c.yaw + wrapPi(Math.atan2(c.vx, c.vz) - c.yaw) * 0.6;
    else if (c.speed > 2 && Math.cos(Math.atan2(c.vx, c.vz) - c.yaw) < -0.3) want = c.yaw; // 倒車
    C.yaw += wrapPi(want - C.yaw) * (snap ? 1 : 1 - Math.exp(-dt * 5));
    const fx = Math.sin(C.yaw), fz = Math.cos(C.yaw);
    const back = 7.6 + Math.min(c.speed, 45) * 0.05, up = 3.1;
    let tx = c.x - fx * back, ty = c.y + up, tz = c.z - fz * back;
    if (R.phase === 'countdown') {
      // 倒數時從上方慢慢降下來
      const k = clamp(1 - R.phaseT / 2.6, 0, 1);
      ty += k * k * 14;
      tx -= fx * k * 10;
      tz -= fz * k * 10;
    }
    const gnd = R.world.ground ? R.world.ground(tx, tz) : -1e9;
    if (ty < gnd + 1.6) ty = gnd + 1.6;
    if (snap || !C.init) {
      C.pos.set(tx, ty, tz);
      C.init = true;
    } else {
      const k = 1 - Math.exp(-dt * 9);
      C.pos.x += (tx - C.pos.x) * k;
      C.pos.z += (tz - C.pos.z) * k;
      C.pos.y += (ty - C.pos.y) * (1 - Math.exp(-dt * 6));
    }
    C.look.set(c.x + fx * 4, c.y + 1.3, c.z + fz * 4);
    C.cam.position.copy(C.pos);
    C.cam.lookAt(C.look);
    const boost = c.boostT > 0 ? 9 : 0;
    const fov = 66 + Math.min(c.speed, 45) * 0.14 + boost;
    C.cam.fov += (fov - C.cam.fov) * (1 - Math.exp(-dt * 4));
    C.cam.aspect = aspect;
    C.cam.updateProjectionMatrix();
    return C.cam;
  }

  /* ---------------- 車子外觀更新 ---------------- */
  const jumpProp = (S) => S.mode !== 'race';
  function updateCarVis(pp, c, S, dt) {
    const v = pp.vis;
    if (!v) return;
    const m = v.model;
    const g = m.group;
    if (!g.parent) {
      m.setEnv(R.world.env);
      R.world.scene.add(g, v.shadow);
    }
    if (c.respawnT > 0) {
      g.visible = false;
      v.shadow.visible = false;
      return;
    }
    g.visible = !(S.t < c.invulnUntil && Math.floor(S.t * 14) % 2 === 0);
    g.position.set(c.x, c.y, c.z);
    g.rotation.y = c.yaw;
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    const nf = c.nx * fx + c.nz * fz, nl = c.nx * fz - c.nz * fx;
    const k = 1 - Math.exp(-dt * 14);
    v.pitch += (Math.atan2(nf, c.ny) - v.pitch) * k;
    v.roll += (-Math.atan2(nl, c.ny) - v.roll) * k;
    const dyaw = c.driftOn ? -c.driftDir * 0.25 : 0;
    v.dyaw += (dyaw - v.dyaw) * (1 - Math.exp(-dt * 8));
    const lean = (c.steerVis || 0) * 0.05 * Math.min(1, c.speed / 20) * (c.grounded ? 1 : 0);
    m.tilt.rotation.set(v.pitch, v.dyaw, v.roll + lean);
    const charge = c.charging ? Math.min(1, c.charge / CHARGE_T) : 0;
    const sq = c.squashT > 0 ? 1 : 0;
    v.sq += (sq - v.sq) * (1 - Math.exp(-dt * (sq ? 25 : 5)));
    m.body.scale.set(1 + v.sq * 0.3, Math.max(0.2, 1 - v.sq * 0.62 - charge * 0.12), 1 + v.sq * 0.3);
    m.body.position.y = -charge * 0.22;
    const vf = c.vx * fx + c.vz * fz;
    for (const w of m.wheels) {
      w.spin.rotation.x += (vf * dt) / w.r;
      if (w.front) w.pivot.rotation.y = -(c.steerVis || 0) * 0.42;
    }
    const boosting = c.boostT > 0;
    for (const f of v.flames) {
      f.visible = boosting;
      if (boosting) f.scale.z = (m.anchors.jet ? 2.2 : 1) * (0.7 + Math.random() * 0.7);
    }

    // 道具模型
    const want = new Set();
    if (jumpProp(S)) want.add('spring');
    if (c.held) want.add(c.held.id);
    if (c.fx.punch != null && S.t - c.fx.punch < 0.5) want.add('glove');
    for (const id of ['rocket', 'shield', 'tesla']) if ((c.fx[id] || 0) > S.t) want.add(id);
    for (const [id, p] of Object.entries(v.props)) if (!want.has(id) && p.obj.parent) p.obj.removeFromParent();
    for (const id of want) {
      let p = v.props[id];
      if (!p) p = v.props[id] = makeProp(id, m.anchors);
      if (!p.obj.parent) m.body.add(p.obj);
      const held = c.held && c.held.id === id ? c.held : null;
      p.update({
        ammo: held ? held.ammo : 0,
        max: held ? held.max : 0,
        charge,
        t: S.t,
        punchAge: c.fx.punch != null ? S.t - c.fx.punch : 9,
        fireAge: S.t - v.fireT,
        left: (c.fx[id] || 0) - S.t,
        age: ITEM_DUR[id] ? S.t - ((c.fx[id] || 0) - ITEM_DUR[id]) : 0,
        air: !c.grounded,
      });
    }

    // 影子（跳起來時影子留在地上，看得出高度，方便壓人）
    let gy = c.y;
    let show = true;
    if (!c.grounded) {
      v.probe.ti = c.ti;
      v.probe.st = c.st;
      const pr = S.world.probe(v.probe, c.x, c.y, c.z);
      if (pr.hole) show = false;
      else gy = pr.h;
    }
    const hgt = Math.max(0, c.y - gy);
    v.shadow.visible = show && hgt < 40;
    const ss = (m.anchors.len * 0.9 + 0.6) / (1 + hgt * 0.06);
    v.shadow.scale.set(ss * 0.7, 1, ss);
    v.shadow.rotation.y = c.yaw;
    v.shadow.position.set(c.x, gy + 0.08, c.z);
    // 著地時真正的影子由太陽算，這裡只補車底的暗部；跳起來才加深，看得出落點
    v.shadow.material.opacity = (c.grounded ? 0.5 : 0.6) / (1 + hgt * 0.15);

    // 甩尾火花、輪胎煙、加速尾焰
    if (c.grounded && c.driftOn && c.speed > 6) {
      const lv = c.driftLv;
      for (const w of m.wheels) {
        if (w.front) continue;
        tmpV.copy(w.pivot.position);
        tmpV.y = 0.1;
        m.body.localToWorld(tmpV);
        if (Math.random() < 0.5) smoke.add(tmpV.x, tmpV.y + 0.2, tmpV.z, (Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2, 0.7, 0.8, 2.6, [210, 210, 215], 0.35, -0.5, 1);
        if (lv > 0) {
          const col = DRIFT_COL[lv];
          for (let q = 0; q < 2; q++) glow.add(tmpV.x, tmpV.y + 0.1, tmpV.z, (Math.random() - 0.5) * 6 - fx * 3, 2 + Math.random() * 4, (Math.random() - 0.5) * 6 - fz * 3, 0.25, 0.35, 0.08, col, 1, 18, 0.5);
        }
      }
    }
    if (boosting) {
      for (const p of m.anchors.exhaust) {
        tmpV.copy(p);
        tmpV.z -= 0.6;
        m.body.localToWorld(tmpV);
        glow.add(tmpV.x, tmpV.y, tmpV.z, -fx * 8 + (Math.random() - 0.5) * 2, Math.random(), -fz * 8 + (Math.random() - 0.5) * 2, 0.18, 0.9, 0.2, [255, 150, 50], 0.9);
      }
    }
    if ((c.fx.rocket || 0) > S.t && Math.random() < 0.7) {
      tmpV.set(m.anchors.roof.x, m.anchors.roof.y + 0.38, m.anchors.roof.z - 2.2);
      m.body.localToWorld(tmpV);
      smoke.add(tmpV.x, tmpV.y, tmpV.z, -fx * 4, 0.5, -fz * 4, 0.9, 0.8, 2.6, [200, 200, 200], 0.4, -0.6, 0.8);
    }
  }

  function updateProjectiles(S, dt) {
    const seen = new Set();
    for (const b of S.shots) {
      seen.add(b.id);
      let m = shotVis.get(b.id);
      if (!m) {
        m = b.kind === 'missile' ? missileModel(1.3) : bulletModel();
        fxRoot.add(m);
        shotVis.set(b.id, m);
      }
      m.position.set(b.x, b.y, b.z);
      m.rotation.set(0, b.yaw, 0);
      if (b.kind === 'missile') {
        smoke.add(b.x - Math.sin(b.yaw) * 0.8, b.y, b.z - Math.cos(b.yaw) * 0.8, (Math.random() - 0.5), 0.6, (Math.random() - 0.5), 0.8, 0.6, 2.0, [220, 220, 220], 0.5, -0.5, 1);
        glow.add(b.x - Math.sin(b.yaw) * 0.8, b.y, b.z - Math.cos(b.yaw) * 0.8, 0, 0, 0, 0.1, 0.8, 0.3, [255, 160, 60], 1);
      }
    }
    for (const [id, m] of shotVis) if (!seen.has(id)) {
      m.removeFromParent();
      shotVis.delete(id);
    }
    const seenM = new Set();
    for (const mn of S.mines) {
      seenM.add(mn.id);
      let m = mineVis.get(mn.id);
      if (!m) {
        m = mineModel();
        m.scale.setScalar(1.6);
        fxRoot.add(m);
        mineVis.set(mn.id, m);
      }
      m.position.set(mn.x, mn.y + 0.05, mn.z);
      m.getObjectByName('light').visible = Math.sin(S.t * (mn.arm > 0 ? 8 : 16)) > 0;
    }
    for (const [id, m] of mineVis) if (!seenM.has(id)) {
      m.removeFromParent();
      mineVis.delete(id);
    }
    S.boxes.forEach((b, i) => {
      const m = boxVis[i];
      if (!m) return;
      m.visible = b.on;
      m.rotation.y = S.t * 1.6 + i;
      m.rotation.x = Math.sin(S.t * 1.3 + i) * 0.3;
      m.position.y = b.y + Math.sin(S.t * 2.5 + i) * 0.18;
    });
    for (const bo of bolts) {
      bo.life -= dt;
      bo.line.material.opacity = Math.max(0, bo.life / 0.4);
    }
    bolts = bolts.filter((bo) => {
      if (bo.life > 0) return true;
      bo.line.removeFromParent();
      bo.line.geometry.dispose();
      return false;
    });
  }

  /* ---------------- HUD ---------------- */
  const RANK_SFX = ['', 'st', 'nd', 'rd', 'th'];
  /*
   * HUD 的文字和小圖：畫一次存成小圖（stamp），之後每格直接貼。
   * 每格重新描邊、重畫幾十個字比畫 3D 還容易掉格，尤其是大小一直變的名牌
   */
  const stamps = new Map();
  const HF = '"GP Display", "GP Display Ext", "Microsoft JhengHei", "Arial Black", Arial, sans-serif', EMOJI = '"Segoe UI Emoji", "Apple Color Emoji", sans-serif';
  if (document.fonts) on(document.fonts, 'loadingdone', () => stamps.clear()); // 字體晚一點才到：重畫
  // 以 (0, 0) 為基準，畫出 (x0, y0) 起、w×h 這一塊
  function stamp(key, x0, y0, w, h, draw, adv = 0) {
    if (stamps.size > 500) stamps.clear();
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * DPR));
    c.height = Math.max(1, Math.ceil(h * DPR));
    const q = c.getContext('2d');
    q.scale(DPR, DPR);
    q.translate(-x0, -y0);
    q.lineJoin = 'round';
    draw(q);
    const o = { c, x0, y0, w: c.width / DPR, h: c.height / DPR, adv };
    stamps.set(key, o);
    return o;
  }
  function put(o, x, y, k = 1) {
    x += o.x0 * k;
    y += o.y0 * k;
    if (k === 1) {
      // 對齊像素才不會糊
      x = Math.round(x * DPR) / DPR;
      y = Math.round(y * DPR) / DPR;
    }
    hud.drawImage(o.c, x, y, o.w * k, o.h * k);
  }
  // o：{ fill, stroke, lw, base, fam }
  function textStamp(text, size, o) {
    const key = `${text}|${size.toFixed(1)}|${o.fill || ''}|${o.stroke || ''}|${o.lw || 0}|${o.base || ''}|${o.fam ? 1 : 0}`;
    const old = stamps.get(key);
    if (old) return old;
    const set = (q) => {
      q.font = `900 ${size}px ${o.fam || HF}`;
      q.textBaseline = o.base || 'alphabetic';
      q.textAlign = 'left';
    };
    hud.save();
    set(hud);
    const m = hud.measureText(text);
    hud.restore();
    const p = (o.lw || 0) / 2 + 2, x0 = -m.actualBoundingBoxLeft - p, y0 = -m.actualBoundingBoxAscent - p;
    return stamp(key, x0, y0, m.actualBoundingBoxRight + p - x0, m.actualBoundingBoxDescent + p - y0, (q) => {
      set(q);
      if (o.stroke) {
        q.lineWidth = o.lw;
        q.strokeStyle = o.stroke;
        q.strokeText(text, 0, 0);
      }
      if (o.fill) {
        q.fillStyle = o.fill;
        q.fillText(text, 0, 0);
      }
    }, m.width);
  }
  const INK = 'rgba(0,0,0,0.6)';
  // align：0 靠左、0.5 置中、1 靠右；回傳寬度
  function label(text, x, y, size, o, align = 0, k = 1) {
    const t = textStamp(text, size, o);
    put(t, x - t.adv * align * k, y, k);
    return t.adv;
  }
  // 一直在變的數字（時間、時速）：一個字一張小圖，靠右對齊
  function digits(text, x, y, size, fill, lw) {
    const chars = [...text], w = chars.map((ch) => textStamp(ch, size, { fill }).adv);
    x -= w.reduce((a, q) => a + q, 0);
    for (const o of [{ stroke: INK, lw }, { fill }]) {
      let cx = x;
      chars.forEach((ch, i) => {
        put(textStamp(ch, size, o), cx, y);
        cx += w[i];
      });
    }
  }
  // 名牌：圓角底色 + 字；k = 縮放
  function tag(text, col, x, y, fs, k = 1) {
    const key = `tag|${text}|${col}|${fs.toFixed(1)}`;
    let t = stamps.get(key);
    if (!t) {
      const w = textStamp(text, fs, { fill: '#111', base: 'middle' });
      t = stamp(key, -w.adv / 2 - 7, -fs * 0.75 - 1, w.adv + 14, fs * 1.5 + 2, (q) => {
        q.fillStyle = col;
        roundRect(q, -w.adv / 2 - 6, -fs * 0.75, w.adv + 12, fs * 1.5, fs * 0.4);
        q.fill();
        q.fillStyle = '#111';
        q.font = `900 ${fs}px ${HF}`;
        q.textAlign = 'center';
        q.textBaseline = 'middle';
        q.fillText(text, 0, 1);
      });
    }
    put(t, x, y, k);
  }
  // 圓角方塊
  function chip(x, y, w, h, rad, fill, line, lw = 0) {
    const key = `chip|${w.toFixed(1)}|${h.toFixed(1)}|${rad.toFixed(1)}|${fill}|${line || ''}`;
    const t = stamps.get(key) || stamp(key, -lw, -lw, w + lw * 2, h + lw * 2, (q) => {
      q.fillStyle = fill;
      roundRect(q, 0, 0, w, h, rad);
      q.fill();
      if (line) {
        q.lineWidth = lw;
        q.strokeStyle = line;
        q.stroke();
      }
    });
    put(t, x, y);
  }

  function drawView(v, S, cam) {
    const g = hud;
    const pp = v.pp;
    const c = S.car(pp.hub.slot);
    if (!c) return;
    const col = pp.hub.col.hex;
    const s = Math.min(v.w / 640, v.h / 360) * 1.0 + 0.25;
    g.save();
    g.beginPath();
    g.rect(v.x, v.y, v.w, v.h);
    g.clip();

    // 其他車的名牌
    for (const o of S.cars) {
      if (o === c || o.respawnT > 0) continue;
      const op = PP.get(o.slot);
      if (!op) continue;
      tmpV.set(o.x, o.y + (op.vis ? op.vis.model.anchors.hgt : 2) + 1.1, o.z);
      const d = tmpV.distanceTo(cam.position);
      if (d > 160) continue;
      tmpV.project(cam);
      if (tmpV.z > 1 || Math.abs(tmpV.x) > 1.1 || Math.abs(tmpV.y) > 1.1) continue;
      const x = v.x + (tmpV.x * 0.5 + 0.5) * v.w, y = v.y + (-tmpV.y * 0.5 + 0.5) * v.h;
      const fs = clamp(16 * s * (40 / Math.max(20, d)), 9, 18 * s);
      g.globalAlpha = clamp(1.6 - d / 110, 0.35, 1);
      tag(`P${o.slot + 1} ${op.hub.name}`, op.hub.col.hex, x, y, 18 * s, fs / (18 * s));
      g.globalAlpha = 1;
    }

    // 名次
    const pad = 14 * s;
    const out = (fill, lw) => ({ fill, stroke: INK, lw: lw * s });
    const rw = label(String(c.rank), v.x + pad, v.y + pad + 56 * s, 64 * s, out(col, 7));
    label(`${RANK_SFX[Math.min(4, c.rank)]}/${S.cars.length}`, v.x + pad + rw + 4, v.y + pad + 56 * s, 24 * s, out('#fff', 7));
    // 名字
    const nm = `P${pp.hub.slot + 1} ${pp.hub.name}`;
    chip(v.x + pad, v.y + pad + 66 * s, textStamp(nm, 15 * s, { fill: '#111' }).adv + 16 * s, 24 * s, 8 * s, col);
    label(nm, v.x + pad + 8 * s, v.y + pad + 83 * s, 15 * s, { fill: '#111' });

    // 圈數 / 存檔點 / 時間
    label(S.mode === 'race' ? `LAP ${clamp(c.lap, 1, S.laps)}/${S.laps}` : `🚩 ${c.cp + 1}/${S.T.cps.length}`, v.x + v.w - pad, v.y + pad + 30 * s, 30 * s, out('#fff', 6), 1);
    digits(fmtTime(c.fin ? c.finT : S.raceT), v.x + v.w - pad, v.y + pad + 56 * s, 18 * s, c.fin ? '#ffd23f' : '#fff', 6 * s);

    // 速度
    digits(String(Math.round(c.speed * 3.6)), v.x + v.w - pad - 52 * s, v.y + v.h - pad, 38 * s, c.boostT > 0 ? '#ffb040' : '#fff', 6 * s);
    label('km/h', v.x + v.w - pad, v.y + v.h - pad, 14 * s, { fill: '#fff' }, 1);

    // 甩尾段數
    if (c.driftOn) {
      const lv = c.driftLv;
      label(lv ? `DRIFT ${'★'.repeat(lv)}` : 'DRIFT', v.x + v.w / 2, v.y + v.h - pad - 70 * s, 20 * s, { fill: lv ? `rgb(${DRIFT_COL[lv].join(',')})` : 'rgba(255,255,255,0.7)' }, 0.5);
    }

    // 道具 / 跳躍
    const bx = v.x + pad, by = v.y + v.h - pad - 64 * s;
    if (S.mode === 'race') {
      const it = c.held ? ITEM_INFO[c.held.id] : null;
      chip(bx, by, 64 * s, 64 * s, 14 * s, 'rgba(10,8,20,0.65)', it ? it.col : 'rgba(255,255,255,0.25)', 3 * s);
      label(it ? it.icon : '❓', bx + 32 * s, by + 34 * s, 36 * s, { fill: '#fff', base: 'middle', fam: EMOJI }, 0.5);
      if (it) {
        label(it.name, bx + 74 * s, by + 24 * s, 16 * s, { fill: it.col });
        for (let k = 0; k < c.held.max; k++) chip(bx + 74 * s + k * 13 * s, by + 34 * s, 9 * s, 16 * s, 3 * s, k < c.held.ammo ? it.col : 'rgba(255,255,255,0.18)');
      }
      // 自動道具剩餘時間
      let ax = bx;
      for (const id of ['rocket', 'shield', 'tesla']) {
        if ((c.fx[id] || 0) <= S.t) continue;
        label(ITEM_INFO[id].icon, ax, by - 10 * s, 20 * s, { fill: '#fff', fam: EMOJI });
        ax += 30 * s;
      }
    } else {
      const ch = c.charging ? Math.min(1, c.charge / CHARGE_T) : 0;
      chip(bx, by + 20 * s, 180 * s, 34 * s, 10 * s, 'rgba(10,8,20,0.65)');
      if (ch > 0) {
        g.fillStyle = ch >= 1 ? '#ffd23f' : '#7dff9b';
        g.fillRect(bx + 4 * s, by + 24 * s, 172 * s * ch, 26 * s);
      }
      label(ch >= 1 ? '🦘 MAX!' : '🦘', bx + 10 * s, by + 43 * s, 15 * s, { fill: '#fff' });
    }

    // 逆向
    if (c.wrongT > 1 && Math.sin(now() * 8) > -0.3) {
      label(tr('race.wrongWay'), v.x + v.w / 2, v.y + v.h * 0.32, 34 * s, out('#ff5d6d', 6), 0.5);
    }

    // 訊息
    const tnow = now();
    pp.msgs = pp.msgs.filter((m) => tnow - m.t < m.dur);
    pp.msgs.forEach((m, i) => {
      const age = tnow - m.t;
      const a = Math.min(1, (m.dur - age) / 0.3);
      const pop = Math.min(1, age / 0.15);
      g.globalAlpha = a;
      label(m.text, v.x + v.w / 2, v.y + v.h * 0.42 + i * 42 * s, (m.big ? 34 : 24) * s, out(m.col, 6), 0.5, 0.7 + 0.3 * pop);
      g.globalAlpha = 1;
    });

    // 完成
    if (c.fin) {
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(v.x, v.y + v.h * 0.18, v.w, 70 * s);
      label(`FINISH ${c.fin}${RANK_SFX[Math.min(4, c.fin)]}`, v.x + v.w / 2, v.y + v.h * 0.18 + 50 * s, 42 * s, { fill: '#ffd23f' }, 0.5);
    }

    // 重生淡出
    if (c.respawnT > 0) {
      g.fillStyle = `rgba(0,0,0,${clamp(1 - c.respawnT, 0, 1) * 0.9 + 0.1})`;
      g.fillRect(v.x, v.y, v.w, v.h);
    }
    // 斷線
    if (!pp.hub.connected && !pp.hub.virtual) {
      label(tr('race.autopilot'), v.x + v.w / 2, v.y + v.h - pad - 10 * s, 18 * s, { fill: '#ffb3c0' }, 0.5);
    }
    g.restore();
    // 邊框
    g.lineWidth = 4;
    g.strokeStyle = col;
    g.strokeRect(v.x + 2, v.y + 2, v.w - 4, v.h - 4);
  }

  function drawArenaLabels(S, cam, vp) {
    const g = hud;
    for (const c of S.cars) {
      const pp = PP.get(c.slot);
      if (!pp || c.respawnT > 0) continue;
      tmpV.set(c.x, c.y + (pp.vis ? pp.vis.model.anchors.hgt : 2) + 1.4, c.z);
      tmpV.project(cam);
      const x = vp.x + (tmpV.x * 0.5 + 0.5) * vp.w, y = vp.y + (-tmpV.y * 0.5 + 0.5) * vp.h;
      tag(`P${c.slot + 1} ${pp.hub.name}${c.stats.squash ? '  🥞×' + c.stats.squash : ''}`, pp.hub.col.hex, x, y, 15.5);
      // 蓄力條
      if (c.charging) {
        const ch = Math.min(1, c.charge / CHARGE_T);
        g.fillStyle = 'rgba(0,0,0,0.6)';
        g.fillRect(x - 24, y + 14, 48, 7);
        g.fillStyle = ch >= 1 ? '#ffd23f' : '#7dff9b';
        g.fillRect(x - 24, y + 14, 48 * ch, 7);
      }
      const msgs = pp.msgs.filter((m) => now() - m.t < m.dur);
      if (msgs.length) {
        const m = msgs[msgs.length - 1];
        label(m.text, x, y - 26, 18, { fill: m.col, stroke: INK, lw: 5 }, 0.5);
      }
    }
  }

  /* ---------------- 主迴圈 ---------------- */
  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    // 最多畫大約 1920×1080 個點，4K 螢幕也一樣（內顯畫不動更多）
    glScale = Math.min(DPR, Math.sqrt(2.1e6 / (W * H))) * [1, 0.85, 0.7, 0.6][quality];
    renderer.setPixelRatio(glScale);
    renderer.setSize(W, H, false);
    cvHud.width = Math.round(W * DPR);
    cvHud.height = Math.round(H * DPR);
    if (mm) mm.key = '';
    stamps.clear();
  }

  let last = now();
  let raf = 0;
  let hudSendT = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    const t = now();
    let dt = t - last;
    last = t;
    checkPace(dt);
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    if (R.warming) return;
    R.phaseT += dt;
    const S = R.sim;
    if (!S) return;

    // 階段
    if (R.phase === 'countdown') {
      const n = Math.ceil(3 - (R.phaseT - 0.6));
      if (R.phaseT < 0.6 && R.cdShown === -1 && R.curTrack) {
        R.cdShown = 9;
        showCenter(`<small>${esc(R.curTrack.name)}</small>`, 'small', 600);
      }
      if (R.phaseT >= 0.6 && n > 0 && n !== R.cdShown) {
        R.cdShown = n;
        showCenter(String(n), '', 700);
        SFX.tick();
        for (const pp of R.racers) sendEv(pp, { k: 'cd', n });
      }
      if (R.phaseT >= 3.6) {
        R.phase = 'race';
        R.phaseT = 0;
        S.running = true;
        showCenter('GO!', 'go', 700);
        SFX.go();
        for (const pp of R.racers) sendEv(pp, { k: 'go' });
        pushState();
      }
    } else if (R.phase === 'race') {
      const allDone = S.cars.length && S.cars.every((c) => c.fin);
      const humansDone = S.cars.every((c) => c.fin || PP.get(c.slot)?.hub.virtual === 'bot');
      const wait = END_WAIT[S.mode] || 30;
      if (allDone || (S.firstFinT != null && S.raceT - S.firstFinT > wait) || (humansDone && S.firstFinT != null && S.raceT - S.firstFinT > 4) || S.raceT > MAX_RACE) endRace(false);
      else if (S.firstFinT != null) {
        const left = Math.ceil(wait - (S.raceT - S.firstFinT));
        if (left <= 10 && left !== R.cdShown) {
          R.cdShown = left;
          showCenter(`<small>${tr('race.left')}</small>${left}`, 'small', 600);
        }
      }
    } else if (R.phase === 'done') {
      if (R.phaseT > 2.6) showResults();
    }

    applyInputs(S, dt);
    S.step(dt);
    handleEvents(S);
    smoke.update(dt);
    glow.update(dt);

    // 手機上的 HUD
    hudSendT -= dt;
    if (hudSendT <= 0) {
      hudSendT = 0.2;
      for (const c of S.cars) {
        const pp = PP.get(c.slot);
        if (pp && !pp.hub.virtual) sendHud(pp, c, S);
      }
    }

    // 外觀
    for (const c of S.cars) {
      const pp = PP.get(c.slot);
      if (pp) updateCarVis(pp, c, S, dt);
    }
    updateProjectiles(S, dt);
    if (R.world.update) R.world.update(dt);
    let vsum = 0;
    for (const c of S.cars) vsum += c.speed;
    updateEngine(S.cars.length ? vsum / S.cars.length : 0);

    // 繪製
    hud.setTransform(DPR, 0, 0, DPR, 0, 0);
    hud.clearRect(0, 0, W, H);
    const scene = R.world.scene;
    if (R.phase === 'select' || R.phase === 'loading') {
      const panelW = $('rp').offsetWidth + 24;
      const vp = { x: 0, y: 0, w: Math.max(200, W - panelW), h: H };
      const aspect = vp.w / vp.h;
      const dist = Math.max(0.9, 1.5 / aspect);
      godCam.aspect = aspect;
      godCam.fov = 42;
      godCam.position.set(0, 72 * dist, 46 * dist);
      godCam.lookAt(0, 0, 3);
      godCam.updateProjectionMatrix();
      renderer.setViewport(0, 0, W, H);
      renderer.setScissor(0, 0, W, H);
      renderer.setClearColor(0x2a2140);
      renderer.clear();
      renderer.setViewport(vp.x, H - vp.y - vp.h, vp.w, vp.h);
      renderer.setScissor(vp.x, H - vp.y - vp.h, vp.w, vp.h);
      setParticleScale(godCam, vp.h);
      setCarLod(godCam, 70);
      renderer.render(scene, godCam);
      drawArenaLabels(S, godCam, vp);
    } else {
      const L = views();
      renderer.setViewport(0, 0, W, H);
      renderer.setScissor(0, 0, W, H);
      renderer.setClearColor(0x0c0a14);
      renderer.clear();
      const cams = [];
      for (const v of L.list) {
        const c = S.car(v.pp.hub.slot);
        const cam = chaseCam(v.pp, c, dt, v.w / v.h, false);
        cams.push(cam);
        renderer.setViewport(v.x, H - v.y - v.h, v.w, v.h);
        renderer.setScissor(v.x, H - v.y - v.h, v.w, v.h);
        setParticleScale(cam, v.h);
        const f = 9; // 陰影範圍的中心放在車子前面一點
        const y = v.pp.cam.yaw;
        const near = [1, 1, 0.8, 0.6, 0.6][L.n]; // 畫面切越小，越近就換成簡化的模型
        R.world.aimSun(c.x + Math.sin(y) * f, c.y, c.z + Math.cos(y) * f, near);
        setCarLod(cam, [32, 32, 22, 14, 14][L.n]);
        renderer.render(scene, cam);
      }
      L.list.forEach((v, k) => drawView(v, S, cams[k]));
      if (L.n === 3) {
        hud.fillStyle = 'rgba(12,10,20,1)';
        hud.fillRect(W / 2, H / 2, W / 2, H / 2);
      }
      drawMinimap(L.map);
    }
  }
  /*
   * 電腦太慢：每 90 格檢查一次，連續兩次跟不上螢幕的更新率（掉超過 8% 的格子）就降一級
   * 螢幕的更新率 = 最快那一成的格子；一直都不到 45 格也算太慢
   */
  function checkPace(dt) {
    if (R.phase !== 'race' || dt > 0.25) return;
    pace.push(dt);
    if (pace.length < 90) return;
    const mean = pace.reduce((a, x) => a + x, 0) / pace.length, best = pace.sort((a, b) => a - b)[9];
    pace.length = 0;
    slow = mean > 1 / 45 || (mean > best * 1.08 && mean > 0.0172) ? slow + 1 : 0;
    if (slow < 2 || quality >= 3) return;
    quality++;
    slow = 0;
    if (quality === 3) R.world.scene.traverse((o) => o.isDirectionalLight && (o.castShadow = false));
    resize();
  }
  function setCarLod(cam, far) {
    for (const pp of PP.values()) if (pp.vis) pp.vis.model.setFar(pp.vis.model.group.position.distanceTo(cam.position) > far);
  }
  function setParticleScale(cam, hpx) {
    const k = (hpx * glScale) / (2 * Math.tan((cam.fov * Math.PI) / 360));
    smoke.mat.uniforms.uScale.value = k;
    glow.mat.uniforms.uScale.value = k;
  }

  /* ---------------- 平台事件 ---------------- */
  function onJoin(p) {
    const pp = ppOf(p);
    if (p.virtual && !pp.carId) {
      // 電腦 / 鍵盤玩家自動選車
      const id = freeCar();
      if (id) chooseCar(pp, id);
    }
    renderPanel();
    pushState(p);
  }
  function onLeave(p) {
    const pp = PP.get(p.slot);
    if (pp && pp.hub === p) dropPP(pp);
    renderPanel();
    pushState();
    if ((R.phase === 'race' || R.phase === 'countdown') && !R.racers.length) endRace(true);
  }
  function onUpdate() {
    renderPanel();
    pushState();
  }
  function onMessage(p, m) {
    const pp = ppOf(p);
    switch (m.t) {
      case 'sync':
        pushState(p);
        break;
      case 'car':
        if (!isRacing(pp)) chooseCar(pp, String(m.id || ''));
        break;
      case 'unpick':
        unpick(pp);
        break;
      case 'set':
        setSettings(m);
        break;
      case 'start':
        requestStart();
        break;
      case 'p': {
        const s = +m.s, g = +m.g;
        if (isFinite(s)) pp.in.s = clamp(s, -1, 1);
        if (isFinite(g)) pp.in.g = clamp(g, -1, 1);
        pp.in.r = m.r ? 1 : 0;
        if (now() - pp.lastBtn > 0.5) {
          pp.drift = !!m.d;
          pp.btn = !!m.b;
        }
        break;
      }
      case 'btn':
        pp.lastBtn = now();
        if (m.k === 'd') pp.drift = !!m.on;
        else if (m.k === 'b') {
          pp.btn = !!m.on;
          pp.btnQ.push(!!m.on);
          if (pp.btnQ.length > 8) pp.btnQ.splice(0, pp.btnQ.length - 8);
        }
        break;
      case 'again':
        if (R.phase === 'results') enterSelect();
        break;
      case 'hub':
        if (R.phase === 'select' || R.phase === 'results') api.toHub();
        break;
      default:
        break;
    }
  }
  function onKey(e) {
    const k = e.key.toLowerCase();
    if (e.type === 'keyup') {
      keys.delete(k);
      return false;
    }
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return false;
    const testOn = hubPlayers().some((p) => p.virtual === 'test');
    if (testOn && ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's', ' ', 'shift'].includes(k)) {
      keys.add(k);
      e.preventDefault();
      return true;
    }
    if (k === 'enter') {
      if (R.phase === 'select') requestStart();
      else if (R.phase === 'results') enterSelect();
      return true;
    }
    if (k === 'b') {
      if (R.phase === 'select') addBot();
      return true;
    }
    if (k === 'n') {
      const bots = hubPlayers().filter((p) => p.virtual === 'bot');
      if (bots.length && R.phase === 'select') api.removePlayer(bots[bots.length - 1]);
      return true;
    }
    return false;
  }
  function onEscape() {
    if (R.phase === 'countdown' || R.phase === 'race') {
      endRace(true);
      return true;
    }
    if (R.phase === 'done') {
      showResults();
      return true;
    }
    if (R.phase === 'results') {
      enterSelect();
      return true;
    }
    if (R.phase === 'select') {
      api.toHub();
      return true;
    }
    return true;
  }
  function addBot() {
    const n = hubPlayers().filter((p) => p.virtual === 'bot').length + 1;
    api.addVirtual('bot', tr('name.bot', { n }));
  }

  /* ---------------- 啟動 ---------------- */
  $('rp-start').onclick = () => requestStart();
  $('rp-bot').onclick = () => addBot();
  $('rp-back').onclick = () => api.toHub();
  $('rr-again').onclick = () => enterSelect();
  $('rr-hub').onclick = () => api.toHub();
  on(window, 'resize', resize);
  on(window, 'keyup', (e) => keys.delete(e.key.toLowerCase()));
  on(window, 'blur', () => keys.clear());
  resize();
  for (const p of hubPlayers()) ppOf(p);
  enterSelect();
  for (const p of hubPlayers()) if (p.virtual) onJoin(p);
  raf = requestAnimationFrame(frame);

  // 測試用
  window.__race = { renderer, R, PP, get sim() { return R.sim; }, requestStart, endRace, addBot, setSettings };

  return {
    onJoin,
    onLeave,
    onUpdate,
    onMessage,
    onKey,
    onEscape,
    canDrop: () => R.phase === 'select' || R.phase === 'results',
    destroy() {
      R.warming = null;
      cancelAnimationFrame(raf);
      stopEngine();
      for (const [t, ev, fn, opt] of listeners) t.removeEventListener(ev, fn, opt);
      for (const pp of PP.values()) if (pp.vis) pp.vis.model.dispose();
      renderer.dispose();
      delete window.__race;
    },
  };
}
