/* 搬家大作戰 — 主畫面（電腦 / 電視）；由 GYRO PARTY 平台載入 */
import * as THREE from '../../vendor/three.module.min.js';
import './lang.js';
import { LEVELS, LEVEL_BY_ID, compileLevel } from './levels.js';
import { createSim, layoutFor, cornerInputs, roleInput, BOARD, CARGO, VMAX, CORNERS } from './sim.js';
import { releaseShared } from './build.js';
import { buildWorld, buildBoard, buildMover, buildCargo, themeAt, MOVER_H } from './world.js';

const { t: tr } = window.I18N;

let cssLoaded = false;
function loadCss() {
  if (cssLoaded) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./move.css', import.meta.url).href;
  document.head.appendChild(l);
  cssLoaded = true;
}

const TEMPLATE = `
  <canvas class="mv-gl"></canvas>
  <div class="mv-labels" id="mv-labels"></div>
  <div id="mv-lobby" class="layer lobby">
    <div class="lobby-left sheet">
      <h1 class="title"><span class="t1">MOVING</span><span class="t2" data-i18n="move.t2"></span></h1>
      <p class="tagline" data-i18n="move.tagline"></p>
      <div id="mv-join"></div>
      <ul class="mv-how">
        <li data-i18n-html="move.how1"></li>
        <li data-i18n-html="move.how2"></li>
        <li data-i18n-html="move.how3"></li>
        <li data-i18n-html="move.how4"></li>
      </ul>
    </div>
    <div class="lobby-right sheet">
      <h2 data-i18n="hub.players"></h2>
      <div class="slots" id="mv-slots"></div>
      <h2 data-i18n="move.levels"></h2>
      <div class="mv-levels" id="mv-levels"></div>
      <button id="mv-start" class="btn-primary" disabled></button>
      <div class="mv-row">
        <button id="mv-bot" class="btn-ghost"></button>
        <button id="mv-back" class="btn-ghost" data-i18n="move.otherGame"></button>
      </div>
    </div>
  </div>
  <div id="mv-hud" class="layer hidden">
    <div class="mv-top">
      <div class="mv-prog">
        <div class="mv-lvname" id="mv-lvname"></div>
        <div class="mv-bar" id="mv-bar"><div class="mv-fill" id="mv-fill"></div><div class="mv-marks" id="mv-marks"></div><div class="mv-me" id="mv-me"></div></div>
      </div>
      <div class="mv-timer" id="mv-timer">0:00</div>
      <div class="mv-cargo" id="mv-cargo"></div>
    </div>
    <div class="mv-warn hidden" id="mv-warn"></div>
    <div class="mv-gauge"><canvas id="mv-gauge"></canvas></div>
    <div class="mv-walk" id="mv-walk"></div>
    <div class="mv-toasts" id="mv-toasts"></div>
  </div>
  <div id="mv-center" class="layer"></div>
  <div id="mv-results" class="layer hidden">
    <div class="results-box sheet mv-res">
      <h2 id="mv-res-title"></h2>
      <div class="mv-stars" id="mv-stars"></div>
      <div class="mv-res-stats" id="mv-res-stats"></div>
      <div class="mv-res-cargo" id="mv-res-cargo"></div>
      <div class="mv-res-players" id="mv-res-players"></div>
      <div class="res-btns">
        <button id="mv-next" class="btn-primary"></button>
        <button id="mv-again" class="btn-ghost" data-i18n="common.again"></button>
        <button id="mv-levels-btn" class="btn-ghost" data-i18n="move.res.levels"></button>
        <button id="mv-hub2" class="btn-ghost" data-i18n="common.switchGame"></button>
      </div>
    </div>
  </div>
`;

const FEAT_ICON = { beam: '⬇️', door: '🚪', rail: '⬆️', bumpy: '🪨' };

export function create(api) {
  loadCss();
  const root = api.root;
  root.innerHTML = TEMPLATE;
  I18N.apply(root);
  const $ = (id) => root.querySelector('#' + id);
  const listeners = [];
  const on = (t, ev, fn, opt) => {
    t.addEventListener(ev, fn, opt);
    listeners.push([t, ev, fn, opt]);
  };
  const timers = [];

  const now = () => performance.now() / 1000;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  const smooth01 = (x) => {
    const k = clamp(x, 0, 1);
    return k * k * (3 - 2 * k);
  };
  const esc = (x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const fmtT = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const cargoName = (k) => tr('move.c.' + k);
  const obName = (f) => tr('move.ob.' + (f.skin && f.skin !== 'vac' && f.skin !== 'dog' ? f.skin : f.k === 'vac' ? f.skin || 'vac' : f.k));

  /* ------------------------------------------------------------------ */
  /* three.js                                                             */
  /* ------------------------------------------------------------------ */
  const cv = root.querySelector('.mv-gl');
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc4e6f7);
  scene.fog = new THREE.Fog(0xc4e6f7, 45, 130);
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 300);
  const hemi = new THREE.HemisphereLight(0xfff3e0, 0xc2a488, 1.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe9c6, 1.8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -9;
  sc.right = sc.top = 9;
  sc.near = 0.5;
  sc.far = 34;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.014;
  scene.add(sun);
  scene.add(sun.target);
  let W = 1, H = 1;
  let quality = 0; // 畫不動時往上加：1 = 解析度降低、2 = 再低一點、3 = 連影子也不畫
  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    // 最多畫大約 1920×1080 個點，4K 螢幕也一樣（內顯畫不動更多）
    const fit = Math.sqrt(2.1e6 / (W * H));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, fit) * [1, 0.8, 0.62, 0.62][quality]);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }

  /* ------------------------------------------------------------------ */
  /* 狀態                                                                 */
  /* ------------------------------------------------------------------ */
  const saved = (k, d) => localStorage.getItem('gp-move-' + k) || d;
  let best = {};
  try {
    best = JSON.parse(saved('best', '{}')) || {};
  } catch (e) {
    best = {};
  }
  const R = {
    phase: 'lobby',
    phaseT: 0,
    levelId: LEVEL_BY_ID[saved('level', 'home')] ? saved('level', 'home') : 'home',
    lv: null,
    sim: null,
    world: null,
    team: [], // [{ slot, role }]
    teamKey: '',
    cdShown: -1,
    result: null,
    endT: 0,
  };

  /* ---- 玩家（連線、名單由平台負責，這裡只管輸入） ---- */
  const players = [null, null, null, null];
  function ppOf(hp) {
    let p = players[hp.slot];
    if (!p || p.hub !== hp) {
      p = players[hp.slot] = {
        hub: hp,
        slot: hp.slot,
        h: 0,
        r: 0,
        w: 0,
        lastIn: 0,
        gotOri: false,
        stat: null,
        botNoise: Math.random() * 10,
        stall: 0,
      };
    }
    return p;
  }
  const hubPlayers = () => api.players.filter(Boolean);
  const isActive = (hp) => hp && (hp.connected || hp.virtual);
  const activeHub = () => hubPlayers().filter(isActive);

  /* ------------------------------------------------------------------ */
  /* 建立一局（大廳預覽也是一局，只是凍結）                                    */
  /* ------------------------------------------------------------------ */
  const board = buildBoard();
  board.rotation.order = 'YZX';
  scene.add(board);
  let movers = []; // { m (sim mover), mesh, label, ph, trip }
  let cargoMeshes = []; // 依 cargo id
  let falling = [];

  function disposeObj(o) {
    o.traverse((x) => {
      if (x.isInstancedMesh) x.dispose();
      if (x.geometry && !x.geometry.userData.keep) x.geometry.dispose();
      if (x.material) {
        const ms = Array.isArray(x.material) ? x.material : [x.material];
        ms.forEach((m) => m.userData.keep || m.dispose()); // keep = 共用的，下一關還要用
      }
    });
  }

  function teamFromPlayers() {
    const act = activeHub().sort((a, b) => a.slot - b.slot);
    const roles = layoutFor(Math.max(1, act.length));
    if (!act.length) return [{ slot: -1, role: 'solo' }];
    return act.map((hp, i) => ({ slot: hp.slot, role: roles[i] }));
  }

  function buildRound(frozen) {
    const def = LEVEL_BY_ID[R.levelId] || LEVELS[0];
    if (!R.lv || R.lv.def !== def) {
      if (R.world) {
        scene.remove(R.world.root);
        disposeObj(R.world.root);
        R.world.dispose();
      }
      R.lv = compileLevel(def);
      R.world = buildWorld(R.lv);
      scene.add(R.world.root);
      R.warm = 'new'; // 下一格先暖身（編譯、上傳），才不會玩到一半卡住
    }
    R.team = teamFromPlayers();
    R.teamKey = R.team.map((x) => x.slot + x.role).join(',');
    R.sim = createSim(R.lv, R.team.map((x) => x.role));
    R.sim.S.frozen = frozen;
    // 工人
    for (const mv of movers) {
      scene.remove(mv.mesh.obj);
      mv.mesh.dispose();
      mv.label.remove();
    }
    movers = R.sim.S.movers.map((m) => {
      const tm = R.team[m.idx];
      const hp = tm && tm.slot >= 0 ? api.players[tm.slot] : null;
      const col = hp ? hp.col.hex : '#9aa4ad';
      // 一個人玩時前後兩個工人長得不一樣
      const mesh = buildMover(col, (hp ? hp.slot : 0) + (tm && tm.role === 'solo' && m.role === 'B' ? 1 : 0));
      scene.add(mesh.obj);
      const label = document.createElement('div');
      label.className = 'mv-label';
      label.style.setProperty('--c', col);
      const showLabel = hp && !(tm.role === 'solo' && m.role === 'B');
      label.innerHTML = showLabel ? `<b>P${hp.slot + 1}</b><span></span><i></i>` : '';
      if (showLabel) label.querySelector('span').textContent = hp.name;
      label.classList.toggle('hidden', !showLabel);
      $('mv-labels').appendChild(label);
      return { m, mesh, label, ph: Math.random() * 6, trip: 0, hp, handL: [new THREE.Vector3(), new THREE.Vector3()], headW: new THREE.Vector3() };
    });
    // 貨物
    for (const c of cargoMeshes) {
      if (c.obj.parent) c.obj.parent.remove(c.obj);
      disposeObj(c.obj);
    }
    for (const f of falling) {
      scene.remove(f.c.obj);
      disposeObj(f.c.obj);
    }
    falling = [];
    cargoMeshes = R.sim.S.cargo.map((it) => {
      const c = buildCargo(it.k);
      board.add(c.obj);
      return c;
    });
    clearParticles();
    // 每個玩家的統計
    for (const p of players) if (p) p.stat = { jit: 0, ema: p.h, time: 0, sync: 0, syncT: 0, hSum: 0 };
    buildMarks();
    buildCargoPanel();
    renderLevelCards();
    camInit = false;
  }

  /* ------------------------------------------------------------------ */
  /* 輸入                                                                 */
  /* ------------------------------------------------------------------ */
  const keys = new Set();
  function readInputs(dt) {
    const S = R.sim.S;
    const ideal = R.sim.idealCorners();
    const hazard = R.sim.hazardSoon();
    const bumpy = R.lv.feats.some((f) => f.k === 'bumpy' && S.s > f.s - 1.5 && S.s < f.s + f.len + 1);
    const humans = R.team.filter((tm) => tm.slot >= 0 && api.players[tm.slot] && api.players[tm.slot].virtual !== 'bot');
    const humanWalk = humans.length ? humans.reduce((a, tm) => a + (players[tm.slot] ? players[tm.slot].w : 0), 0) / humans.length : 1;
    const inp = [];
    let wsum = 0;
    R.team.forEach((tm, i) => {
      const hp = tm.slot >= 0 ? api.players[tm.slot] : null;
      const p = hp ? ppOf(hp) : null;
      if (!p) {
        inp[i] = { h: 0, r: 0 };
        return;
      }
      if (hp.virtual === 'bot') {
        const want = roleInput(tm.role, ideal);
        p.botNoise += dt;
        const n1 = Math.sin(p.botNoise * 1.7) * 0.05 + Math.sin(p.botNoise * 4.3) * 0.025;
        const k = Math.min(1, dt / 0.3);
        p.h += (want.h + n1 - p.h) * k;
        p.r += (want.r - p.r) * k;
        p.stall = hazard ? p.stall + dt : 0;
        let w = humans.length ? (humanWalk >= 0.5 ? 1 : 0) : 1;
        if (hazard && p.stall < 4) w = 0;
        if (bumpy && w) w = 0.55;
        p.w = w;
      } else if (hp.virtual === 'test') {
        const up = keys.has('arrowup') || keys.has('w'), dn = keys.has('arrowdown') || keys.has('s');
        const lf = keys.has('arrowleft') || keys.has('a'), rt = keys.has('arrowright') || keys.has('d');
        if (up) p.h = Math.min(1, p.h + dt * 1.4);
        if (dn) p.h = Math.max(-1, p.h - dt * 1.4);
        if (lf) p.r = Math.min(1, p.r + dt * 1.4);
        if (rt) p.r = Math.max(-1, p.r - dt * 1.4);
        if (!lf && !rt) p.r *= Math.max(0, 1 - dt * 3);
        p.w = keys.has(' ') ? 1 : 0;
        p.gotOri = true;
      } else if (!hp.connected || now() - p.lastIn > 2.5) {
        p.h *= Math.max(0, 1 - dt * 2);
        p.r *= Math.max(0, 1 - dt * 2);
        p.w = 0;
      }
      inp[i] = { h: p.h, r: p.r };
      wsum += p.w;
      // 統計
      if (p.stat && R.phase === 'playing') {
        const st = p.stat;
        st.ema += (p.h - st.ema) * Math.min(1, dt * 4);
        st.jit += Math.abs(p.h - st.ema) * dt;
        st.time += dt;
        st.hSum += p.h * dt;
      }
    });
    const walkFrac = R.phase === 'playing' ? wsum / R.team.length : 0;
    // 步伐同步：自己跟大多數人一樣（都在走 / 都停）
    if (R.phase === 'playing' && R.team.length > 1) {
      const maj = walkFrac >= 0.5;
      R.team.forEach((tm) => {
        const p = tm.slot >= 0 ? players[tm.slot] : null;
        if (!p || !p.stat) return;
        p.stat.syncT += dt;
        if (p.w >= 0.5 === maj) p.stat.sync += dt;
      });
    }
    return { H: cornerInputs(R.team.map((x) => x.role), inp), walkFrac };
  }

  /* ------------------------------------------------------------------ */
  /* 音效                                                                 */
  /* ------------------------------------------------------------------ */
  const syn = SFX.synth;
  const lastSnd = {};
  function snd(k, gap = 0.08) {
    if (!syn.ready()) return false;
    const t = now();
    if (lastSnd[k] && t - lastSnd[k] < gap) return false;
    lastSnd[k] = t;
    return true;
  }
  const S_ = {
    bonk() {
      if (!snd('bonk', 0.2)) return;
      syn.tone(120, 0.3, { type: 'triangle', gain: 0.5, to: 55 });
      syn.noise({ dur: 0.25, type: 'lowpass', freq: 600, to: 120, gain: 0.5 });
    },
    thud() {
      if (!snd('thud', 0.1)) return;
      syn.tone(95, 0.22, { type: 'sine', gain: 0.5, to: 45 });
      syn.noise({ dur: 0.18, type: 'lowpass', freq: 500, gain: 0.35 });
    },
    crash() {
      if (!snd('crash', 0.08)) return;
      syn.noise({ dur: 0.45, type: 'highpass', freq: 2500, to: 7000, gain: 0.45, attack: 0.002 });
      for (let i = 0; i < 5; i++) syn.tone(2000 + Math.random() * 3000, 0.08, { type: 'triangle', gain: 0.08, delay: i * 0.035 + Math.random() * 0.02 });
    },
    clink() {
      if (!snd('clink', 0.12)) return;
      syn.tone(2600 + Math.random() * 600, 0.1, { type: 'sine', gain: 0.1 });
    },
    splash() {
      if (!snd('splash', 0.25)) return;
      syn.noise({ dur: 0.35, type: 'bandpass', freq: 1400, to: 300, q: 1.2, gain: 0.35 });
    },
    meow() {
      if (!snd('meow', 0.6)) return;
      syn.tone(650, 0.18, { type: 'triangle', gain: 0.16, to: 1050 });
      syn.tone(1050, 0.3, { type: 'triangle', gain: 0.14, to: 560, delay: 0.17 });
    },
    bump() {
      if (!snd('bump', 0.12)) return;
      syn.noise({ dur: 0.09, type: 'bandpass', freq: 700, q: 1.5, gain: 0.22 });
    },
    creak() {
      if (!snd('creak', 0.5)) return;
      syn.tone(190, 0.35, { type: 'sawtooth', gain: 0.05, to: 150 });
      syn.tone(260, 0.3, { type: 'sawtooth', gain: 0.03, to: 230, delay: 0.1 });
    },
    trip() {
      if (!snd('trip', 0.3)) return;
      syn.noise({ dur: 0.25, type: 'bandpass', freq: 1500, to: 400, q: 1, gain: 0.25 });
      syn.tone(330, 0.2, { type: 'square', gain: 0.06, to: 180, delay: 0.05 });
      setTimeout(() => S_.thud(), 180);
    },
    beep() {
      if (!snd('beep', 0.4)) return;
      syn.tone(1500, 0.07, { type: 'square', gain: 0.05 });
      syn.tone(1900, 0.07, { type: 'square', gain: 0.05, delay: 0.09 });
    },
    bark() {
      if (!snd('bark', 0.5)) return;
      syn.noise({ dur: 0.12, type: 'bandpass', freq: 900, q: 2, gain: 0.3 });
      syn.tone(420, 0.12, { type: 'sawtooth', gain: 0.08, to: 300 });
    },
    drop() {
      if (!snd('drop', 0.15)) return;
      syn.tone(700, 0.35, { type: 'sine', gain: 0.12, to: 180 });
    },
  };

  /* ------------------------------------------------------------------ */
  /* 粒子                                                                 */
  /* ------------------------------------------------------------------ */
  const partGeo = new THREE.BoxGeometry(1, 1, 1);
  const parts = [];
  function spawn(pos, n, col, spd = 2, size = 0.04, life = 1, up = 2) {
    for (let i = 0; i < n; i++) {
      if (parts.length > 260) {
        const old = parts.shift();
        scene.remove(old.mesh);
        old.mesh.material.dispose();
      }
      const m = new THREE.Mesh(partGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true }));
      const s = size * rand(0.6, 1.4);
      m.scale.set(s, s, s);
      m.position.copy(pos);
      scene.add(m);
      const a = Math.random() * Math.PI * 2;
      parts.push({
        mesh: m,
        v: new THREE.Vector3(Math.cos(a) * spd * Math.random(), up * rand(0.4, 1.2), Math.sin(a) * spd * Math.random()),
        life,
        max: life,
        floor: pos.y - 2,
      });
    }
  }
  function updateParticles(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        scene.remove(p.mesh);
        p.mesh.material.dispose();
        parts.splice(i, 1);
        continue;
      }
      p.v.y -= 9.8 * dt;
      p.mesh.position.addScaledVector(p.v, dt);
      p.mesh.rotation.x += dt * 5;
      p.mesh.rotation.y += dt * 4;
      p.mesh.material.opacity = Math.min(1, (p.life / p.max) * 2);
    }
  }
  function clearParticles() {
    for (const p of parts) {
      scene.remove(p.mesh);
      p.mesh.material.dispose();
    }
    parts.length = 0;
  }
  function confetti() {
    const c = board.getWorldPosition(new THREE.Vector3());
    c.y += 1.2;
    const cols = [0xff4d6d, 0x3fa9ff, 0x46e08a, 0xffc83d, 0xc77dff];
    for (let i = 0; i < 5; i++) spawn(c, 16, cols[i], 3.5, 0.05, 2.4, 6);
  }

  /* ------------------------------------------------------------------ */
  /* 事件 → 畫面、聲音、手機                                                  */
  /* ------------------------------------------------------------------ */
  const v3 = new THREE.Vector3();
  function itemWorld(it) {
    return board.localToWorld(v3.set(it.u, BOARD.T / 2 + 0.15, -it.v)).clone();
  }
  function shatterCol(k) {
    return k === 'vase' ? 0x2756a8 : k === 'lamp' ? 0xfff1c1 : k === 'fish' ? 0xcfefff : 0xffffff;
  }
  function handleEvents() {
    const S = R.sim.S;
    for (const e of S.events) {
      const it = e.id != null ? S.cargo[e.id] : null;
      switch (e.k) {
        case 'drop': {
          startFall(it);
          S_.drop();
          toast(tr('move.e.drop', { item: cargoName(e.item) }), '#ff4d6d', CARGO[e.item].emoji);
          phones({ t: 'ev', k: 'drop' });
          break;
        }
        case 'catgone':
          startFall(it, true);
          S_.meow();
          toast(tr('move.e.catgone'), '#ff9f1c', '🐈');
          phones({ t: 'ev', k: 'drop' });
          break;
        case 'break':
          S_.crash();
          spawn(itemWorld(it), 14, shatterCol(it.k), 1.6, 0.035, 1);
          toast(tr('move.e.break', { item: cargoName(e.item) }), '#ff4d6d', '💥');
          phones({ t: 'ev', k: 'break' });
          break;
        case 'crack':
          S_.clink();
          toast(tr('move.e.crack', { item: cargoName(e.item) }), '#ffc83d', '⚡');
          break;
        case 'tip':
          if (e.broke) S_.crash();
          else S_.thud();
          if (it.k === 'plant') spawn(itemWorld(it), 10, 0x4a3222, 1.2, 0.04, 1);
          if (e.broke) spawn(itemWorld(it), 12, shatterCol(it.k), 1.4, 0.035, 1);
          toast(tr('move.e.tip', { item: cargoName(e.item) }), '#ffc83d', CARGO[e.item].emoji);
          phones({ t: 'ev', k: 'tip' });
          break;
        case 'knock': {
          S_.bonk();
          const f = R.lv.feats.find((x) => (x.skin || x.k) === e.skin) || { k: e.skin };
          toast(tr('move.e.knock', { item: cargoName(e.item), what: obName(f) }), '#ff9f1c', '💢');
          phones({ t: 'ev', k: 'bonk' });
          break;
        }
        case 'bonk': {
          S_.bonk();
          const f = (S.blocked && S.blocked.f) || { k: e.fk };
          toast(tr('move.e.bonk', { what: obName(f) }), '#ff9f1c', '💢');
          phones({ t: 'ev', k: 'bonk' });
          shakeCam(0.25);
          break;
        }
        case 'trip': {
          S_.trip();
          if (e.skin === 'dog') S_.bark();
          const tm = R.team[e.idx];
          const hp = tm && tm.slot >= 0 ? api.players[tm.slot] : null;
          for (const mv of movers) if (mv.m.idx === e.idx && mv.m.role === e.role) mv.trip = 0.8;
          toast(tr('move.e.trip', { who: hp ? hp.name : '?', what: tr('move.ob.' + (e.skin || 'vac')) }), '#ff4d6d', '🤕');
          if (hp) api.send(hp, { t: 'ev', k: 'trip' });
          phones({ t: 'ev', k: 'jolt' });
          shakeCam(0.35);
          break;
        }
        case 'bumpvac':
          if (e.skin === 'dog') S_.bark();
          else S_.beep();
          break;
        case 'splash':
          S_.splash();
          spawn(itemWorld(it), 8, 0x3fa9ff, 1.2, 0.03, 0.8);
          if (lastToastK !== 'splash' || now() - lastToastT > 3) toast(tr('move.e.splash'), '#3fa9ff', '💦', 'splash');
          break;
        case 'plate':
          plateFall(it);
          toast(tr('move.e.plate', { n: e.left }), '#ffc83d', '🍽️');
          phones({ t: 'ev', k: 'tip' });
          break;
        case 'meow':
          S_.meow();
          toast(tr('move.e.meow'), '#ff9f1c', '🙀');
          break;
        case 'clink':
          S_.clink();
          break;
        case 'bump':
          S_.bump();
          phones({ t: 'ev', k: 'bump' });
          break;
        case 'creak':
          S_.creak();
          break;
        case 'arrive':
          SFX.fanfare();
          center(tr('move.arrive'), 'good', 1600);
          confetti();
          phones({ t: 'ev', k: 'arrive' });
          break;
        case 'wreck':
          SFX.end();
          center(tr('move.wreck'), 'bad', 1800);
          break;
        default:
          break;
      }
    }
    S.events.length = 0;
    if (S.cargo.length) updateCargoPanel();
  }

  /* ---- 掉下去的貨物 ---- */
  const q1 = new THREE.Quaternion();
  function startFall(it, isCat) {
    const c = cargoMeshes[it.id];
    if (!c) return;
    const S = R.sim.S;
    const a = R.lv.at(S.s);
    const dir = new THREE.Vector3(Math.cos(a.th), 0, -Math.sin(a.th));
    const vel = dir.clone().multiplyScalar(S.v);
    board.getWorldQuaternion(q1);
    vel.add(new THREE.Vector3(it.vu, 0, -it.vv).applyQuaternion(q1));
    vel.y = 0.6;
    scene.attach(c.obj);
    falling.push({
      it,
      c,
      vel,
      spin: new THREE.Vector3(rand(-4, 4), rand(-2, 2), rand(-4, 4)),
      ground: R.lv.gStep(S.s + it.u),
      landed: false,
      cat: !!isCat,
      t: 0,
      dir,
    });
  }
  function plateFall(it) {
    const c = cargoMeshes[it.id];
    if (!c || !c.plates) return;
    const pl = c.plates[it.plates];
    if (!pl) return;
    const wp = pl.getWorldPosition(new THREE.Vector3());
    const m = pl.clone();
    pl.visible = false;
    m.position.copy(wp);
    scene.add(m);
    const S = R.sim.S;
    const a = R.lv.at(S.s);
    const side = Math.random() < 0.5 ? 1 : -1;
    falling.push({
      it: null,
      c: { obj: m, inner: m },
      vel: new THREE.Vector3(Math.cos(a.th) * S.v - Math.sin(a.th) * side * 1.2, 0.8, -Math.sin(a.th) * S.v - Math.cos(a.th) * side * 1.2),
      spin: new THREE.Vector3(rand(-6, 6), 0, rand(-6, 6)),
      ground: R.lv.gStep(S.s),
      landed: false,
      plate: true,
      t: 0,
    });
  }
  function updateFalling(dt) {
    for (let i = falling.length - 1; i >= 0; i--) {
      const f = falling[i];
      f.t += dt;
      const o = f.c.obj;
      if (f.cat && f.landed) {
        // 貓咪跑掉
        o.position.addScaledVector(f.run, dt);
        o.rotation.y = Math.atan2(-f.run.z, f.run.x);
        if (f.c.cat) f.c.cat.pose(f.t, 1, 0);
        if (f.t > 3.5) {
          scene.remove(o);
          disposeObj(o);
          falling.splice(i, 1);
        }
        continue;
      }
      if (f.landed) {
        if (f.remove && f.t > f.remove) {
          scene.remove(o);
          disposeObj(o);
          falling.splice(i, 1);
        }
        continue;
      }
      f.vel.y -= 9.8 * dt;
      o.position.addScaledVector(f.vel, dt);
      if (!f.cat) {
        o.rotation.x += f.spin.x * dt;
        o.rotation.z += f.spin.z * dt;
      }
      if (o.position.y <= f.ground) {
        o.position.y = f.ground;
        if (Math.abs(f.vel.y) > 1.6 && !f.bounced) {
          f.bounced = true;
          f.vel.y = -f.vel.y * 0.3;
          f.vel.x *= 0.5;
          f.vel.z *= 0.5;
          continue;
        }
        f.landed = true;
        f.t = 0;
        const k = f.it ? f.it.k : 'plates';
        const fragile = f.plate || k === 'vase' || k === 'lamp' || k === 'fish' || k === 'plates';
        if (f.cat) {
          o.rotation.set(0, 0, 0);
          f.c.inner.rotation.set(0, 0, 0);
          const side = new THREE.Vector3(f.vel.x, 0, f.vel.z);
          if (side.lengthSq() < 0.01) side.set(1, 0, 0);
          f.run = side.normalize().multiplyScalar(3);
        } else if (fragile) {
          S_.crash();
          spawn(o.position.clone().add(new THREE.Vector3(0, 0.1, 0)), 18, f.plate ? 0xffffff : shatterCol(k), 2.2, 0.035, 1.2, 2.4);
          if (k === 'fish') spawn(o.position.clone(), 16, 0x3fa9ff, 2, 0.03, 1, 2);
          f.remove = 0.05;
        } else {
          S_.thud();
          spawn(o.position.clone(), 8, 0xb8a58c, 1.2, 0.05, 0.7, 1);
          // 平躺在地上
          o.rotation.x = Math.round(o.rotation.x / (Math.PI / 2)) * (Math.PI / 2);
          o.rotation.z = Math.round(o.rotation.z / (Math.PI / 2)) * (Math.PI / 2);
        }
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 畫面同步                                                             */
  /* ------------------------------------------------------------------ */
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  let camInit = false;
  let camYaw = 0;
  let camShake = 0;
  function shakeCam(a) {
    camShake = Math.max(camShake, a);
  }
  const tmpV = new THREE.Vector3();
  const occTargets = []; // 鏡頭要看得到的點：木板、每個工人的頭（擋住的牆會變透明）
  const bgCol = new THREE.Color(), fogCol = new THREE.Color();

  function syncScene(t, dt) {
    const S = R.sim.S;
    const lv = R.lv;
    const a = lv.at(S.s);
    const P = S.plane;
    board.position.set(a.x, P.zc, a.z);
    board.rotation.set(Math.atan(P.r), a.th, Math.atan(P.p));

    // 貨物
    S.cargo.forEach((it, i) => {
      const c = cargoMeshes[i];
      if (!c || it.state !== 'on') return;
      c.obj.position.set(it.u, BOARD.T / 2, -it.v);
      c.obj.rotation.set(0, it.yaw, 0);
      if (it.tipped) {
        const d = it.tipDir - it.yaw;
        const ax = Math.sin(d), az = Math.cos(d);
        c.inner.quaternion.setFromAxisAngle(tmpV.set(-ax, 0, -az).normalize(), Math.PI / 2);
        c.inner.position.y = c.lie || it.D.r * 0.85;
      } else {
        c.inner.quaternion.identity();
        c.inner.position.y = 0;
      }
      if (c.ball) c.ball.rotation.set(-it.rollZ, 0, -it.rollX);
      if (c.setWater) {
        const w = Math.max(0.04, it.water);
        c.setWater(w);
        const fy = w > 0.25 ? 0.05 + 0.11 * w : 0.055;
        c.fish.position.set(Math.cos(t * 1.4) * 0.05, fy + Math.sin(t * 3) * 0.01, Math.sin(t * 1.4) * 0.05);
        c.fish.rotation.set(w > 0.25 ? Math.sin(t * 9) * 0.08 : Math.PI / 2, -t * 1.4 - Math.PI / 2, w > 0.25 ? 0 : Math.sin(t * 12) * 0.4);
      }
      if (c.plates) c.plates.forEach((pl, k) => (pl.visible = k < it.plates));
      if (c.cat) {
        // 自己走、或木板太斜正在滑的時候站起來，不然就坐著
        const walk = it.scared < 0.5 && (it.catWalk || Math.hypot(it.vu, it.vv) > 0.12);
        c.cat.pose(t, walk ? 0.4 : 0, it.scared);
      }
      if (c.shade) c.shade.material.emissiveIntensity = it.dmg > 0.3 ? (Math.random() < 0.5 ? 0.1 : 0.7) : 0.6;
    });

    // 工人
    board.updateMatrixWorld(true);
    const walk = clamp(S.v / 0.5, 0, 1);
    const { L: BL, W: BW, T: BT } = BOARD;
    occTargets.length = 0;
    occTargets.push(board.position);
    movers.forEach((mv) => {
      const m = mv.m;
      const sm = S.s + m.u;
      const dirU = m.u > 0 ? 1 : -1;
      // 站在中間的人（前、後）：地上有障礙時繞到旁邊走，不要穿過去
      let side = 0;
      if (Math.abs(m.v) < 0.5) {
        for (const f of lv.feats) {
          if (f.k !== 'rail') continue;
          const d = Math.abs(sm - f.s) - f.len / 2;
          side = Math.max(side, 1 - smooth01((d - 0.25) / 0.9));
        }
      }
      const sideV = dirU; // 前面的人往左、後面的人往右繞
      const vPos = Math.abs(m.v) < 0.5 ? m.v + sideV * 0.95 * side : m.v - Math.sign(m.v) * 0.05;
      const p = lv.toWorld(S.s, 0);
      const ca = Math.cos(a.th), sa = Math.sin(a.th);
      // 板子座標 (u, -v) 繞 y 轉 th
      const lx = m.u, lz = -vPos;
      const wx = p.x + lx * ca + lz * sa;
      const wz = p.z - lx * sa + lz * ca;
      const feet = lv.gStep(sm);
      // 頭頂上有低的橫樑 / 門框：蹲低、彎腰鑽過去
      let duck = 0;
      for (const f of lv.feats) {
        if (f.k !== 'beam' && f.k !== 'door') continue;
        const d = Math.abs(sm - f.s);
        if (d > 1.1) continue;
        const need = MOVER_H + 0.04 - (lv.gLin(f.s) + f.clear - feet);
        if (need > 0) duck = Math.max(duck, need * (1 - smooth01((d - 0.3) / 0.7)));
      }
      const o = mv.mesh.obj;
      o.position.set(wx, feet, wz);
      o.rotation.set(0, a.th, 0);
      mv.trip = Math.max(0, mv.trip - dt);
      o.rotation.z = mv.trip > 0 ? -Math.sin((mv.trip / 0.8) * Math.PI) * 0.5 : 0;
      mv.ph += S.v * dt * 6;
      o.updateMatrixWorld(true);
      // 手：托在木板邊緣的底下（不插進板子裡）；繞路時改抓靠自己這邊的角
      const hands = mv.handL;
      m.hands.forEach(([hu, hv], k) => {
        let u = clamp(hu, -BL / 2 + 0.02, BL / 2 - 0.02);
        let v = clamp(hv, -BW / 2 + 0.02, BW / 2 - 0.02);
        if (side > 0) {
          const near = Math.sign(hv) === sideV;
          const cu = dirU * (near ? BL / 2 - 0.06 : BL / 2 - 0.34);
          const cv = sideV * (near ? BW / 2 - 0.14 : BW / 2 - 0.02);
          u += (cu - u) * side;
          v += (cv - v) * side;
        }
        board.localToWorld(hands[k].set(u, -BT / 2 - 0.04, -v));
        o.worldToLocal(hands[k]);
      });
      mv.mesh.pose({
        hands,
        ground: (dx) => lv.gStep(sm + dx) - feet,
        ph: mv.ph,
        walk,
        duck,
        dt,
      });
      const head = mv.mesh.top.getWorldPosition(mv.headW);
      occTargets.push(head);
      // 名牌
      if (mv.hp && !mv.label.classList.contains('hidden')) {
        tmpV.copy(head).project(camera);
        const vis = tmpV.z < 1;
        mv.label.style.transform = `translate(${((tmpV.x + 1) / 2) * W}px, ${((1 - tmpV.y) / 2) * H}px) translate(-50%, -100%)`;
        mv.label.style.opacity = vis ? 1 : 0;
        const pp = players[mv.hp.slot];
        const i = mv.label.querySelector('i');
        const txt = pp && pp.w > 0.5 && R.phase === 'playing' ? '👣' : '';
        if (i.textContent !== txt) i.textContent = txt;
      }
    });

    // 鏡頭
    const desired = new THREE.Vector3();
    const look = new THREE.Vector3();
    if (R.phase === 'lobby') {
      const ang = t * 0.12;
      const c = board.position;
      desired.set(c.x + Math.cos(ang) * 5.3, c.y + 3.9, c.z + Math.sin(ang) * 5.3); // 要比牆高
      look.set(c.x, c.y + 0.2, c.z);
    } else {
      // 在木板正後方偏右一點，跟著木板的方向（平滑轉過去）
      if (!camInit) camYaw = a.th;
      let dy = a.th - camYaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      camYaw += dy * Math.min(1, dt * 2.2);
      const fx = Math.cos(camYaw), fz = -Math.sin(camYaw);
      const rx = Math.sin(camYaw), rz = Math.cos(camYaw);
      const bp = board.position;
      desired.set(bp.x - fx * 4.9 + rx * 1.1, P.zc + 4.1, bp.z - fz * 4.9 + rz * 1.1);
      look.set(bp.x + fx * 1.2, P.zc - 0.1, bp.z + fz * 1.2);
    }
    if (!camInit) {
      camPos.copy(desired);
      camLook.copy(look);
      camInit = true;
    }
    const k = Math.min(1, dt * (R.phase === 'lobby' ? 1.5 : 3));
    camPos.lerp(desired, k);
    camLook.lerp(look, Math.min(1, dt * 5));
    camera.position.copy(camPos);
    if (camShake > 0) {
      camShake = Math.max(0, camShake - dt);
      camera.position.x += (Math.random() - 0.5) * camShake * 0.4;
      camera.position.y += (Math.random() - 0.5) * camShake * 0.4;
    }
    camera.lookAt(camLook);

    // 光、背景
    const th = themeAt(lv, S.s);
    bgCol.setHex(th.bg);
    scene.background.lerp(bgCol, Math.min(1, dt * 2));
    fogCol.setHex(th.fog[0]);
    scene.fog.color.lerp(fogCol, Math.min(1, dt * 2));
    scene.fog.near += (th.fog[1] - scene.fog.near) * Math.min(1, dt * 2);
    scene.fog.far += (th.fog[2] - scene.fog.far) * Math.min(1, dt * 2);
    hemi.color.lerp(tmpColor(th.hemi[0]), Math.min(1, dt * 2));
    hemi.groundColor.lerp(tmpColor(th.hemi[1]), Math.min(1, dt * 2));
    hemi.intensity += (th.hemi[2] - hemi.intensity) * Math.min(1, dt * 2);
    sun.color.lerp(tmpColor(th.sun[0]), Math.min(1, dt * 2));
    sun.intensity += (th.sun[1] - sun.intensity) * Math.min(1, dt * 2);
    sun.position.set(board.position.x + 4, board.position.y + 10, board.position.z + 3);
    sun.target.position.copy(board.position);

    R.world.update(t, dt, R.sim, camera.position, occTargets);
  }
  const _c = new THREE.Color();
  const tmpColor = (h) => _c.setHex(h);

  /* ------------------------------------------------------------------ */
  /* HUD                                                                  */
  /* ------------------------------------------------------------------ */
  function buildMarks() {
    const wrap = $('mv-marks');
    if (!wrap || !R.lv) return;
    let html = '';
    const tot = R.lv.total;
    for (const P of R.lv.pieces) {
      if (P.stairs && P.len > 1) html += `<span style="left:${((P.s0 + P.len / 2) / tot) * 100}%">🪜</span>`;
    }
    for (const f of R.lv.feats) {
      const ic = f.k === 'vac' ? (f.skin === 'dog' ? '🐕' : '🤖') : FEAT_ICON[f.k];
      if (!ic) continue;
      html += `<span style="left:${((f.s + (f.len || 0) / 2) / tot) * 100}%">${ic}</span>`;
    }
    html += `<span class="goal" style="left:100%">🏁</span>`;
    wrap.innerHTML = html;
    $('mv-lvname').textContent = `${R.lv.def.icon} ${tr('move.lv.' + R.lv.def.id)}`;
  }

  function buildCargoPanel() {
    const wrap = $('mv-cargo');
    wrap.innerHTML = '';
    if (!R.sim) return;
    R.sim.S.cargo.forEach((it) => {
      const d = document.createElement('div');
      d.className = 'mv-ci';
      d.innerHTML = `<span class="em">${it.D.emoji}</span><span class="nm"></span><span class="bar"><i></i></span>`;
      d.querySelector('.nm').textContent = cargoName(it.k);
      wrap.appendChild(d);
      it.el = d;
    });
  }
  function updateCargoPanel() {
    for (const it of R.sim.S.cargo) {
      if (!it.el) continue;
      const max = it.D.val;
      const v = R.sim.itemValue(it) / max;
      const bar = it.el.querySelector('.bar i');
      bar.style.width = `${Math.round(v * 100)}%`;
      bar.style.background = v > 0.7 ? '#46e08a' : v > 0.35 ? '#ffc83d' : '#ff4d6d';
      it.el.classList.toggle('lost', it.state !== 'on' || v <= 0);
    }
  }

  let lastToastT = 0, lastToastK = '';
  function toast(text, col, icon, key) {
    lastToastT = now();
    lastToastK = key || text;
    const wrap = $('mv-toasts');
    const d = document.createElement('div');
    d.className = 'mv-toast';
    d.style.setProperty('--tc', col || '#fff');
    d.innerHTML = `<span class="ic">${icon || ''}</span><span></span>`;
    d.lastChild.textContent = text;
    wrap.appendChild(d);
    while (wrap.children.length > 4) wrap.firstChild.remove();
    setTimeout(() => {
      d.classList.add('out');
      setTimeout(() => d.remove(), 400);
    }, 2600);
  }

  let ctTimer = 0;
  function center(html, cls = '', dur = 900) {
    const el = $('mv-center');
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

  /* 提示：前方障礙 / 碎石 / 樓梯 / 斜坡 … */
  function currentWarn() {
    const S = R.sim.S, lv = R.lv;
    if (S.blocked) return { cls: 'bad', text: tr(S.blocked.need === 'up' ? 'move.w.bonkUp' : 'move.w.bonkDown') };
    const w = S.warn;
    if (w && !w.ok) return { cls: 'warn', text: tr(w.need === 'up' ? 'move.w.up' : 'move.w.down', { what: obName(w.f) }) };
    for (const vc of S.vacs) {
      const d = vc.f.s - S.s;
      if (d > -BOARD.L / 2 - 0.6 && d < BOARD.L / 2 + 3) return { cls: 'warn', text: tr('move.w.vac', { what: tr('move.ob.' + (vc.f.skin || 'vac')) }) };
    }
    for (const f of lv.feats) {
      if (f.k === 'bumpy' && S.s > f.s - 3 && S.s < f.s + f.len + 1) return { cls: 'warn', text: tr('move.w.bumpy') };
    }
    if (w && w.ok) return { cls: 'ok', text: tr('move.w.ok', { what: obName(w.f) }) };
    const P = lv.pieceAt(S.s + 1.5);
    const P2 = lv.pieceAt(S.s);
    const st = P.stairs && P.len > 1 ? P : P2.stairs && P2.len > 1 ? P2 : null;
    if (st && Math.abs(S.plane.p) > 0.07) return { cls: 'warn', text: tr(st.rise < 0 ? 'move.w.stairsDown' : 'move.w.stairsUp') };
    const cant = lv.cantAt(S.s);
    if (Math.abs(cant) > 0.08 && Math.abs(S.plane.r) > 0.06) return { cls: 'warn', text: tr(cant > 0 ? 'move.w.cantL' : 'move.w.cantR') };
    if (Math.abs(S.plane.tw) > 0.07) return { cls: 'warn', text: tr('move.w.twist') };
    return null;
  }
  let warnShown = '';
  function updateHud(t) {
    const S = R.sim.S, lv = R.lv;
    const pct = clamp(S.s / lv.total, 0, 1);
    $('mv-fill').style.width = `${pct * 100}%`;
    $('mv-me').style.left = `${pct * 100}%`;
    $('mv-me').textContent = '🛻';
    $('mv-timer').textContent = fmtT(S.t);
    const w = R.phase === 'playing' ? currentWarn() : null;
    const key = w ? w.cls + w.text : '';
    if (key !== warnShown) {
      warnShown = key;
      const el = $('mv-warn');
      el.classList.toggle('hidden', !w);
      if (w) {
        el.className = 'mv-warn ' + w.cls;
        el.textContent = w.text;
      }
    }
    // 走路的人
    let html = '';
    let k = 0;
    R.team.forEach((tm) => {
      const hp = tm.slot >= 0 ? api.players[tm.slot] : null;
      if (!hp) return;
      const p = players[hp.slot];
      const on = p && p.w > 0.5;
      if (on) k++;
      html += `<span class="mv-wchip${on ? ' on' : ''}" style="--c:${hp.col.hex}"><b>P${hp.slot + 1}</b>${on ? '👣' : '✋'}</span>`;
    });
    const n = R.team.filter((tm) => tm.slot >= 0).length || 1;
    html += `<span class="mv-wtxt">${S.v > 0.05 ? tr('move.walkN', { k, n }) : tr('move.stop')}</span>`;
    html += `<span class="mv-speed"><i style="width:${Math.round((S.v / VMAX) * 100)}%"></i></span>`;
    const wEl = $('mv-walk');
    if (wEl.innerHTML !== html) wEl.innerHTML = html;
    drawGauge();
  }

  /* 水平儀：上面＝前方。氣泡會跑到比較高的那一邊 */
  function levelHints() {
    // 每個角：相對於中心高多少 → 太高要放低、太低要抬高
    const P = R.sim.S.plane;
    return CORNERS.map((c) => P.p * c.u + P.r * c.v);
  }
  function drawGauge() {
    const cvs = $('mv-gauge');
    const dpr0 = Math.min(window.devicePixelRatio || 1, 2);
    const cw0 = cvs.clientWidth || 210, ch0 = cvs.clientHeight || 260;
    if (cvs.width !== Math.round(cw0 * dpr0) || cvs.height !== Math.round(ch0 * dpr0)) {
      cvs.width = Math.round(cw0 * dpr0);
      cvs.height = Math.round(ch0 * dpr0);
    }
    const g = cvs.getContext('2d');
    const w = cvs.width, h = cvs.height;
    const dpr = dpr0;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.scale(dpr, dpr);
    const cw = w / dpr, ch = h / dpr;
    const S = R.sim.S;
    const P = S.plane;
    const k = Math.min((cw - 70) / BOARD.W, (ch - 70) / BOARD.L);
    const bw = BOARD.W * k, bh = BOARD.L * k;
    const cx = cw / 2, cy = ch / 2 + 6;
    // 板子
    const tilt = S.tilt;
    const col = tilt < 0.06 ? '#46e08a' : tilt < 0.15 ? '#ffc83d' : '#ff4d6d';
    g.fillStyle = 'rgba(217,168,108,0.92)';
    g.strokeStyle = 'rgba(80,40,10,0.9)';
    g.lineWidth = 3;
    roundRect(g, cx - bw / 2, cy - bh / 2, bw, bh, 8);
    g.fill();
    g.stroke();
    // 前方箭頭
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.beginPath();
    g.moveTo(cx, cy - bh / 2 - 16);
    g.lineTo(cx - 8, cy - bh / 2 - 6);
    g.lineTo(cx + 8, cy - bh / 2 - 6);
    g.fill();
    // 貨物
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const it of S.cargo) {
      if (it.state !== 'on') continue;
      const x = cx - it.v * k, y = cy - it.u * k;
      g.font = `${Math.round(it.D.r * k * 1.5)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
      g.globalAlpha = it.dmg > 0.5 ? 0.55 : 1;
      g.fillText(it.D.emoji, x, y);
    }
    g.globalAlpha = 1;
    // 氣泡
    const R0 = Math.min(bw, bh) * 0.32;
    const bx = cx - clamp(P.r / 0.3, -1, 1) * R0;
    const by = cy - clamp(P.p / 0.3, -1, 1) * R0 * 1.5;
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx, cy, 10, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = col;
    g.globalAlpha = 0.85;
    g.beginPath();
    g.arc(bx, by, 9, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = '#fff';
    g.stroke();
    // 每個角的玩家與提示箭頭
    const dev = levelHints();
    const spots = {
      FL: [[0]],
      FR: [[1]],
      BL: [[2]],
      BR: [[3]],
      F: [[0, 1]],
      B: [[2, 3]],
      solo: [[0, 1, 2, 3]],
    };
    g.font = '900 13px "GP Display", "Arial Black", sans-serif';
    R.team.forEach((tm) => {
      const hp = tm.slot >= 0 ? api.players[tm.slot] : null;
      const cs = spots[tm.role][0];
      let u = 0, v = 0, d = 0;
      for (const i of cs) {
        u += CORNERS[i].u;
        v += CORNERS[i].v;
        d += dev[i];
      }
      u /= cs.length;
      v /= cs.length;
      d /= cs.length;
      let x = cx - v * k * 1.25, y = cy - u * k * 1.12;
      if (tm.role === 'solo') {
        x = cx;
        y = cy + bh / 2 + 18;
      }
      g.fillStyle = hp ? hp.col.hex : '#9aa4ad';
      g.beginPath();
      g.arc(x, y, 14, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#1a0f12';
      g.fillText(hp ? 'P' + (hp.slot + 1) : '?', x, y + 1);
      if (tm.role !== 'solo' && Math.abs(d) > 0.05) {
        const up = d < 0;
        const ax = x + (v > 0 ? -1 : v < 0 ? 1 : 0) * 0 + (cs.length === 2 ? 26 : v > 0 ? -24 : 24) * (cs.length === 2 ? 1 : 1);
        g.fillStyle = up ? '#46e08a' : '#3fa9ff';
        g.font = '900 18px sans-serif';
        g.fillText(up ? '▲' : '▼', ax, y + 1);
        g.font = '900 13px "GP Display", "Arial Black", sans-serif';
      }
    });
    // 角度
    const deg = Math.round(Math.atan(tilt) * 57.3);
    g.fillStyle = col;
    g.font = '900 16px "GP Display", "Arial Black", sans-serif';
    g.fillText(`${deg}°`, cx, 12);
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

  /* ------------------------------------------------------------------ */
  /* 手機                                                                 */
  /* ------------------------------------------------------------------ */
  function phones(msg) {
    for (const hp of hubPlayers()) api.send(hp, msg);
  }
  function roleOf(slot) {
    const tm = R.team.find((x) => x.slot === slot);
    return tm ? tm.role : null;
  }
  function sendState(hp) {
    if (!hp || hp.virtual) return;
    const role = roleOf(hp.slot);
    api.send(hp, {
      t: 'state',
      phase: R.phase,
      role,
      n: R.team.length,
      lvl: R.levelId,
      spect: !role && R.phase !== 'lobby' && R.phase !== 'results',
    });
  }
  function sendAllState() {
    for (const hp of hubPlayers()) sendState(hp);
  }
  // 約 10 次/秒：木板傾斜、你這角的高度、提示
  function sendTelemetry() {
    const S = R.sim.S;
    const P = S.plane;
    const dev = levelHints();
    const w = S.blocked ? { need: S.blocked.need, ok: false } : S.warn;
    const idx = { FL: [0], FR: [1], BL: [2], BR: [3], F: [0, 1], B: [2, 3], solo: [0, 1, 2, 3] };
    for (const hp of hubPlayers()) {
      if (hp.virtual) continue;
      const role = roleOf(hp.slot);
      if (!role) continue;
      const cs = idx[role];
      const d = cs.reduce((a, i) => a + dev[i], 0) / cs.length;
      api.send(hp, {
        t: 'b',
        p: Math.round(Math.atan(P.p) * 573) / 10,
        r: Math.round(Math.atan(P.r) * 573) / 10,
        lv: role === 'solo' ? '' : d > 0.05 ? 'down' : d < -0.05 ? 'up' : '',
        ob: w && !w.ok && R.phase === 'playing' ? w.need : '',
        wk: R.team.reduce((a, tm) => a + (tm.slot >= 0 && players[tm.slot] && players[tm.slot].w > 0.5 ? 1 : 0), 0),
        n: R.team.length,
      });
    }
  }

  function onJoin(hp) {
    ppOf(hp);
    renderSlots();
    if (R.phase === 'lobby') maybeRebuildLobby();
    sendState(hp);
  }
  function onLeave(hp) {
    const p = players[hp.slot];
    if (p && p.hub === hp) players[hp.slot] = null;
    renderSlots();
    if (R.phase === 'lobby') maybeRebuildLobby();
    else if ((R.phase === 'countdown' || R.phase === 'playing') && !R.team.some((tm) => tm.slot >= 0 && api.players[tm.slot])) toLobby();
  }
  function onUpdate(hp) {
    renderSlots();
    if (R.phase === 'lobby') maybeRebuildLobby();
  }
  function maybeRebuildLobby() {
    const team = teamFromPlayers();
    const key = team.map((x) => x.slot + x.role).join(',');
    if (key !== R.teamKey) {
      buildRound(true);
      sendAllState();
    }
  }

  function onMessage(hp, m) {
    const p = ppOf(hp);
    switch (m.t) {
      case 'sync':
        sendState(hp);
        break;
      case 'p': {
        const h = +m.h, r = +m.r;
        if (isFinite(h)) p.h = clamp(h, -1.2, 1.2);
        if (isFinite(r)) p.r = clamp(r, -1.2, 1.2);
        if (m.w !== undefined) p.w = m.w ? 1 : 0;
        p.lastIn = now();
        if (!p.gotOri) {
          p.gotOri = true;
          renderSlots();
        }
        break;
      }
      case 'w':
        p.w = m.on ? 1 : 0;
        p.lastIn = now();
        break;
      case 'start':
        if (R.phase === 'lobby' || R.phase === 'results') requestStart();
        break;
      case 'next':
        if (R.phase === 'results') requestStart(nextLevelId());
        break;
      case 'lobby':
        if (R.phase === 'results') toLobby();
        break;
      case 'hub':
        if (R.phase === 'lobby' || R.phase === 'results') api.toHub();
        break;
      default:
        break;
    }
  }

  /* ------------------------------------------------------------------ */
  /* 大廳                                                                 */
  /* ------------------------------------------------------------------ */
  const slotEls = [];
  function initSlots() {
    const wrap = $('mv-slots');
    for (let i = 0; i < 4; i++) {
      const d = document.createElement('div');
      d.className = 'slot';
      d.style.setProperty('--c', api.colors[i].hex);
      d.innerHTML = `<button class="kick" title="${tr('hub.kick')}">✕</button><div class="pn">P${i + 1}</div><div class="nm"></div><div class="st"></div><div class="rl"></div>`;
      d.querySelector('.kick').onclick = () => {
        const hp = api.players[i];
        if (hp) api.kick(hp);
      };
      wrap.appendChild(d);
      slotEls.push(d);
    }
  }
  function renderSlots() {
    const team = teamFromPlayers();
    for (let i = 0; i < 4; i++) {
      const hp = api.players[i];
      const d = slotEls[i];
      if (!d) continue;
      const p = hp ? players[i] : null;
      d.classList.toggle('on', !!hp);
      d.classList.toggle('off', !!hp && !isActive(hp));
      d.querySelector('.nm').textContent = hp ? hp.name : tr('hub.open');
      d.querySelector('.st').textContent = !hp
        ? ''
        : !isActive(hp)
          ? tr('hub.disc')
          : hp.virtual === 'bot'
            ? tr('hub.bot')
            : hp.virtual
              ? tr('move.keys')
              : p && p.gotOri
                ? '✔ ' + tr('move.gyroOk')
                : tr('move.gyroWait');
      const tm = team.find((x) => x.slot === i);
      d.querySelector('.rl').textContent = tm ? tr('move.role.' + tm.role) : '';
    }
    const n = activeHub().length;
    const b = $('mv-start');
    b.disabled = n === 0;
    b.textContent = n ? tr('move.startN', { n }) : tr('move.waiting');
    $('mv-bot').textContent = tr('move.addBot') + ' (B)';
    $('mv-bot').disabled = hubPlayers().length >= 4;
  }
  function renderLevelCards() {
    const wrap = $('mv-levels');
    wrap.innerHTML = '';
    LEVELS.forEach((L, i) => {
      const b = document.createElement('button');
      b.className = 'mv-lv' + (L.id === R.levelId ? ' on' : '');
      const bs = best[L.id];
      const stars = bs ? '★'.repeat(bs.stars) + '☆'.repeat(3 - bs.stars) : '☆☆☆';
      b.innerHTML = `<span class="k">${i + 1}</span><span class="ic">${L.icon}</span><span class="tx"><b></b><small></small><em>${L.cargo.map((c) => CARGO[c.k].emoji).join('')}</em></span><span class="st${bs ? ' got' : ''}">${stars}</span>`;
      b.querySelector('b').textContent = tr('move.lv.' + L.id);
      b.querySelector('small').textContent = tr('move.lvd.' + L.id);
      b.onclick = () => pickLevel(L.id);
      wrap.appendChild(b);
    });
  }
  function pickLevel(id) {
    if (!LEVEL_BY_ID[id] || R.phase !== 'lobby') return;
    R.levelId = id;
    localStorage.setItem('gp-move-level', id);
    buildRound(true);
    sendAllState();
  }
  function addBot() {
    if (R.phase !== 'lobby') return;
    const n = hubPlayers().filter((p) => p.virtual === 'bot').length + 1;
    api.addVirtual('bot', tr('name.bot', { n }));
  }

  /* ------------------------------------------------------------------ */
  /* 流程                                                                 */
  /* ------------------------------------------------------------------ */
  function setPhase(ph) {
    R.phase = ph;
    R.phaseT = 0;
    api.setPhase(ph);
    $('mv-lobby').classList.toggle('hidden', ph !== 'lobby');
    $('mv-hud').classList.toggle('hidden', !(ph === 'countdown' || ph === 'playing' || ph === 'ending'));
    $('mv-results').classList.toggle('hidden', ph !== 'results');
    $('mv-labels').classList.toggle('hidden', ph === 'results');
    if (ph === 'lobby') api.dockJoin($('mv-join'), true);
    sendAllState();
  }

  function requestStart(levelId) {
    if (R.phase !== 'lobby' && R.phase !== 'results') return;
    for (const hp of hubPlayers()) if (!isActive(hp)) api.removePlayer(hp);
    if (!activeHub().length) return;
    if (levelId) {
      R.levelId = levelId;
      localStorage.setItem('gp-move-level', levelId);
    }
    buildRound(true);
    for (const p of players) if (p) p.w = 0;
    R.cdShown = -1;
    setPhase('countdown');
    phones({ t: 'cal' });
  }
  function toLobby() {
    for (const hp of hubPlayers()) if (!isActive(hp)) api.removePlayer(hp);
    buildRound(true);
    setPhase('lobby');
    renderSlots();
  }
  function nextLevelId() {
    const i = LEVELS.findIndex((l) => l.id === R.levelId);
    return LEVELS[(i + 1) % LEVELS.length].id;
  }

  function showResults(aborted) {
    const S = R.sim.S;
    const sc = R.sim.score();
    const arrived = S.arrived && !aborted;
    const pct = arrived ? sc.pct : 0;
    const stars = !arrived ? 0 : pct >= 0.9 ? 3 : pct >= 0.65 ? 2 : pct >= 0.35 ? 1 : 0;
    const par = R.lv.def.par;
    const fast = arrived && S.t <= par;
    const L = R.lv.def;
    // 最佳紀錄
    const prev = best[L.id];
    if (arrived && (!prev || stars > prev.stars || (stars === prev.stars && pct > prev.pct))) {
      best[L.id] = { stars, pct: Math.round(pct * 100) / 100, time: Math.round(S.t) };
      localStorage.setItem('gp-move-best', JSON.stringify(best));
    }
    setPhase('results');
    $('mv-res-title').textContent = `${tr('move.res.title')} · ${L.icon} ${tr('move.lv.' + L.id)}`;
    $('mv-stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.2 + i * 0.25}s">★</span>`).join('');
    $('mv-res-stats').innerHTML =
      `<div><small>${tr('move.res.pct')}</small><b>${Math.round(pct * 100)}%</b>${S.wrecked ? `<span>${tr('move.res.wreck')}</span>` : ''}</div>` +
      `<div><small>${tr('move.res.time')}</small><b>${fmtT(S.t)}</b><span>${tr('move.res.par', { t: fmtT(par) })}${fast ? ' · ' + tr('move.res.fast') : ''}</span></div>`;
    $('mv-res-cargo').innerHTML = S.cargo
      .map((it) => {
        const v = R.sim.itemValue(it) / it.D.val;
        const cls = it.state !== 'on' || v <= 0 ? 'lost' : v < 0.7 ? 'hurt' : 'ok';
        return `<span class="mv-rc ${cls}"><i>${it.D.emoji}</i>${esc(cargoName(it.k))}<b>${cls === 'lost' ? tr('move.res.lost') : Math.round(v * 100) + '%'}</b></span>`;
      })
      .join('');
    // 玩家
    const rows = R.team
      .map((tm) => {
        const hp = tm.slot >= 0 ? api.players[tm.slot] : null;
        const p = hp ? players[tm.slot] : null;
        if (!hp || !p || !p.stat) return null;
        const st = p.stat;
        const jit = st.time > 0 ? (st.jit / st.time) * 100 : 0;
        const sync = st.syncT > 0 ? (st.sync / st.syncT) * 100 : 100;
        return { tm, hp, jit, sync };
      })
      .filter(Boolean);
    const awards = {};
    if (rows.length > 1) {
      const steady = rows.reduce((a, b) => (b.jit < a.jit ? b : a));
      const shaky = rows.reduce((a, b) => (b.jit > a.jit ? b : a));
      const sync = rows.reduce((a, b) => (b.sync > a.sync ? b : a));
      awards[steady.hp.slot] = [tr('move.aw.steady')];
      if (shaky !== steady) (awards[shaky.hp.slot] = awards[shaky.hp.slot] || []).push(tr('move.aw.shaky'));
      (awards[sync.hp.slot] = awards[sync.hp.slot] || []).push(tr('move.aw.sync'));
    }
    $('mv-res-players').innerHTML = rows
      .map(
        (r) =>
          `<div class="res-row" style="--c:${r.hp.col.hex}"><div class="pn">P${r.hp.slot + 1}</div><div><div class="nm">${esc(r.hp.name)} <small>${tr('move.role.' + r.tm.role)}</small></div><div class="stats">${tr('move.stat', { j: r.jit.toFixed(1), s: Math.round(r.sync) })}</div></div><div class="aw">${(awards[r.hp.slot] || []).join('<br>')}</div></div>`
      )
      .join('');
    $('mv-next').textContent = tr('move.res.next');
    $('mv-next').classList.toggle('hidden', !arrived);
    for (const r of rows) api.send(r.hp, { t: 'result', stars, pct: Math.round(pct * 100), arrived });
    if (stars === 3) SFX.fanfare();
  }

  /* ------------------------------------------------------------------ */
  /* 主迴圈                                                               */
  /* ------------------------------------------------------------------ */
  let last = now();
  let raf = 0;
  let alive = true;
  let slow = 0; // 連續幾秒畫不到 45 格
  let acc = 0;
  let telT = 0, hudT = 0;
  const STEP = 1 / 60;
  function frame() {
    raf = requestAnimationFrame(frame);
    const t = now();
    let dt = t - last;
    last = t;
    if (dt > 0.1) dt = 0.1;
    if (dt < 0) dt = 0;
    // 電腦太慢：大約 1.5 秒畫不到 45 格就先降解析度，最後才關影子
    slow = dt > 1 / 45 && dt < 0.1 ? slow + dt : Math.max(0, slow - dt * 2);
    if (slow > 1.5 && quality < 3) {
      quality++;
      slow = 0;
      if (quality === 3) sun.castShadow = false;
      resize();
    }
    R.phaseT += dt;
    if (!R.sim) return;

    if (R.phase === 'countdown') {
      const left = 3 - R.phaseT;
      const n = Math.ceil(left);
      if (n !== R.cdShown && n > 0) {
        R.cdShown = n;
        center(String(n), '', 700);
        SFX.tick();
      }
      if (left <= 0) {
        R.sim.S.frozen = false;
        setPhase('playing');
        center(tr('move.go'), 'good', 800);
        SFX.go();
      }
    }

    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 6) {
      acc -= STEP;
      steps++;
      const { H, walkFrac } = readInputs(STEP);
      R.sim.step(STEP, H, walkFrac);
    }
    if (steps >= 6) acc = 0;
    if (R.phase === 'playing' || R.phase === 'ending') handleEvents();
    else R.sim.S.events.length = 0;

    if (R.phase === 'playing' && R.sim.S.done) {
      setPhase('ending');
      R.endT = 0;
    }
    if (R.phase === 'ending') {
      R.endT += dt;
      if (R.endT > 0.9) showResults(false);
    }

    updateFalling(dt);
    updateParticles(dt);
    syncScene(t, dt);
    if (R.warm === 'new') {
      const w = R.world;
      R.warm = 'busy';
      w.warm(renderer, scene, camera, () => alive && R.world === w).then(() => {
        if (R.world === w) R.warm = '';
      });
    }
    if (!R.warm) renderer.render(scene, camera);

    hudT -= dt;
    if (hudT <= 0 && (R.phase === 'countdown' || R.phase === 'playing' || R.phase === 'ending')) {
      hudT = 1 / 20;
      updateHud(t);
    }
    telT -= dt;
    if (telT <= 0 && R.phase !== 'results') {
      telT = 0.1;
      sendTelemetry();
    }
  }

  /* ------------------------------------------------------------------ */
  /* 鍵盤                                                                 */
  /* ------------------------------------------------------------------ */
  function onKey(e) {
    const k = e.key.toLowerCase();
    if (e.type === 'keyup') {
      keys.delete(k);
      return false;
    }
    const testOn = hubPlayers().some((p) => p.virtual === 'test');
    if (testOn && ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's', ' '].includes(k)) {
      keys.add(k);
      e.preventDefault();
      return true;
    }
    if (k === 'enter' || (k === ' ' && !testOn)) {
      e.preventDefault();
      if (R.phase === 'lobby') requestStart();
      else if (R.phase === 'results') requestStart(R.sim.S.arrived ? nextLevelId() : undefined);
      return true;
    }
    if (k === 'b') {
      addBot();
      return true;
    }
    if (k === 'n') {
      const bots = hubPlayers().filter((p) => p.virtual === 'bot');
      if (bots.length && R.phase === 'lobby') api.removePlayer(bots[bots.length - 1]);
      return true;
    }
    if (R.phase === 'lobby' && /^[1-9]$/.test(k) && LEVELS[+k - 1]) {
      pickLevel(LEVELS[+k - 1].id);
      return true;
    }
    return false;
  }
  // Esc：遊戲中 → 直接結束這局；結算 → 回大廳；大廳 → 回遊戲選單
  function onEscape() {
    if (R.phase === 'countdown') toLobby();
    else if (R.phase === 'playing') showResults(true);
    else if (R.phase === 'ending') showResults(false);
    else if (R.phase === 'results') toLobby();
    else api.toHub();
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* 啟動                                                                 */
  /* ------------------------------------------------------------------ */
  $('mv-start').onclick = () => requestStart();
  $('mv-bot').onclick = () => addBot();
  $('mv-back').onclick = () => api.toHub();
  $('mv-next').onclick = () => requestStart(nextLevelId());
  $('mv-again').onclick = () => requestStart();
  $('mv-levels-btn').onclick = () => toLobby();
  $('mv-hub2').onclick = () => api.toHub();
  on(window, 'resize', resize);
  on(window, 'blur', () => keys.clear());

  for (const hp of hubPlayers()) ppOf(hp);
  initSlots();
  resize();
  buildRound(true);
  renderSlots();
  setPhase('lobby');
  raf = requestAnimationFrame(frame);

  // 測試用掛勾
  window.__move = { R, players, requestStart, pickLevel, toLobby, showResults, renderer, scene, camera };

  return {
    onJoin,
    onLeave,
    onUpdate,
    onMessage,
    onKey,
    onEscape,
    canDrop: () => R.phase === 'lobby' || R.phase === 'results',
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      clearTimeout(ctTimer);
      timers.forEach(clearInterval);
      for (const [t, ev, fn, opt] of listeners) t.removeEventListener(ev, fn, opt);
      if (R.world) R.world.dispose();
      disposeObj(scene);
      releaseShared();
      renderer.dispose();
      delete window.__move;
    },
  };
}
