/* 划龍舟 — 主畫面（電腦 / 電視）；由 GYRO PARTY 平台載入
 *
 * 俯視、船往上划。鏡頭跟著我們的船；下方有節奏條（鼓點 + 每個人划槳的時間點）。
 */
import './lang.js';
import { LEVELS, LEVEL_BY_ID, compileCourse, RIVAL_IDS } from './course.js';
import { createSim, BOAT, LAT, SURGE_T, wrapA } from './sim.js';
import * as ART from './art.js';
import { warmer } from '../../js/warm2d.js';

const { t: tr } = window.I18N;

let cssLoaded = false;
function loadCss() {
  if (cssLoaded) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./row.css', import.meta.url).href;
  document.head.appendChild(l);
  cssLoaded = true;
}

const TEMPLATE = `
  <canvas class="rw-cv" id="rw-cv"></canvas>
  <div id="rw-lobby" class="layer lobby">
    <div class="lobby-left sheet">
      <h1 class="title"><span class="t1">DRAGON</span><span class="t2" data-i18n="row.t2"></span></h1>
      <p class="tagline" data-i18n="row.tagline"></p>
      <div id="rw-join"></div>
      <ul class="rw-how">
        <li data-i18n-html="row.how1"></li>
        <li data-i18n-html="row.how2"></li>
        <li data-i18n-html="row.how3"></li>
        <li data-i18n-html="row.how4"></li>
        <li data-i18n-html="row.how5"></li>
      </ul>
    </div>
    <div class="lobby-right sheet">
      <h2 data-i18n="hub.players"></h2>
      <div class="slots" id="rw-slots"></div>
      <h2 data-i18n="row.levels"></h2>
      <div class="rw-levels" id="rw-levels"></div>
      <button id="rw-start" class="btn-primary" disabled></button>
      <div class="rw-row">
        <button id="rw-bot" class="btn-ghost"></button>
        <button id="rw-back" class="btn-ghost" data-i18n="row.otherGame"></button>
      </div>
    </div>
  </div>
  <div id="rw-hud" class="layer hidden">
    <div class="rw-top">
      <div class="rw-panel rw-lv"><div class="rw-lvname" id="rw-lvname"></div><div class="rw-rank" id="rw-rank"></div></div>
      <div class="rw-timer" id="rw-timer">0:00</div>
      <div class="rw-panel rw-dragon" id="rw-dragon">
        <div class="rw-mh"><span data-i18n="row.meter"></span><b id="rw-combo"></b></div>
        <div class="rw-meter"><i id="rw-meter"></i></div>
      </div>
    </div>
    <div class="rw-track" id="rw-track"><div class="rw-tr-line"></div><div class="rw-tr-fin">🏁</div></div>
    <div class="rw-warn hidden" id="rw-warn"></div>
    <div class="rw-toasts" id="rw-toasts"></div>
  </div>
  <div class="rw-crew" id="rw-crew"></div>
  <div id="rw-center" class="layer"></div>
  <div id="rw-results" class="layer hidden">
    <div class="results-box sheet rw-res">
      <h2 id="rw-res-title"></h2>
      <div class="rw-res-sub" id="rw-res-sub"></div>
      <div class="rw-stars" id="rw-stars"></div>
      <div class="rw-res-stats" id="rw-res-stats"></div>
      <div class="rw-res-players" id="rw-res-players"></div>
      <div class="res-btns">
        <button id="rw-next" class="btn-primary"></button>
        <button id="rw-again" class="btn-ghost" data-i18n="common.again"></button>
        <button id="rw-levels-btn" class="btn-ghost" data-i18n="row.res.levels"></button>
        <button id="rw-hub2" class="btn-ghost" data-i18n="common.switchGame"></button>
      </div>
    </div>
  </div>
`;

const VHW = 1350; // 鏡頭看得到的世界高度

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

  const now = () => performance.now() / 1000;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  const lerp = (a, b, k) => a + (b - a) * k;
  const esc = (x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const fmtT = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const colOf = (slot) => (api.colors[slot] ? api.colors[slot].hex : '#ffffff');
  const nameOf = (slot) => {
    const hp = api.players[slot];
    return hp ? hp.name : `P${slot + 1}`;
  };
  const boatName = (b) => tr('row.boat.' + (b.rival ? RIVAL_IDS[b.id] : 'me'));
  const ord = (n) => tr('row.ord.' + clamp(n, 1, 4));

  /* ------------------------------------------------------------------ */
  /* 畫布                                                                 */
  /* ------------------------------------------------------------------ */
  const cv = $('rw-cv');
  const g = cv.getContext('2d');
  let W = 1, H = 1, DPR = 1;
  const cam = { x: 0, d: 0, s: 1, zoom: 1.35, by: 0.56, shake: 0 };
  let tex = null, texTheme = '', pats = null;
  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    cv.width = Math.max(1, Math.round(W * DPR));
    cv.height = Math.max(1, Math.round(H * DPR));
  }
  function ensureTex() {
    const th = R.C.def.theme;
    if (texTheme === th) return;
    texTheme = th;
    tex = ART.makeTextures(th);
    pats = { ground: g.createPattern(tex.ground, 'repeat'), ripple: g.createPattern(tex.ripple, 'repeat') };
  }

  /* ------------------------------------------------------------------ */
  /* 狀態                                                                 */
  /* ------------------------------------------------------------------ */
  let best = {};
  try {
    best = JSON.parse(localStorage.getItem('gp-row-best') || '{}') || {};
  } catch (e) {
    best = {};
  }
  const savedLv = localStorage.getItem('gp-row-level');
  const R = {
    phase: 'lobby',
    phaseT: 0,
    levelId: LEVEL_BY_ID[savedLv] ? savedLv : LEVELS[0].id,
    C: null,
    sim: null,
    team: [],
    teamKey: '',
    sides: {},
    endT: 0,
    beatAt: -9,
    glow: 0,
    rank: 0,
    rankT: 0,
    lastStrokeT: 0,
    ambT: 2,
    cdBeat: 0,
  };

  const players = [null, null, null, null];
  function ppOf(hp) {
    let p = players[hp.slot];
    if (!p || p.hub !== hp) {
      p = players[hp.slot] = { hub: hp, slot: hp.slot, has: !!hp.virtual, lastIn: 0, last: null };
    }
    return p;
  }
  const hubPlayers = () => api.players.filter(Boolean);
  const isActive = (hp) => hp && (hp.connected || hp.virtual);
  const activeHub = () => hubPlayers().filter(isActive);

  /* ------------------------------------------------------------------ */
  /* 建立一局（大廳也是一局，只是船停著：可以先練習節奏）                      */
  /* ------------------------------------------------------------------ */
  const parts = []; // 水花、浪花
  const floats = []; // 飄起來的字
  const strokesLog = []; // 節奏條上的點
  const fireworks = [];

  function sideFor(i, n) {
    return n === 1 ? 0 : i % 2 === 0 ? -1 : 1;
  }
  function buildRound() {
    const def = LEVEL_BY_ID[R.levelId] || LEVELS[0];
    if (!R.C || R.C.def !== def) R.C = compileCourse(def);
    ensureTex();
    R.team = activeHub()
      .map((hp) => hp.slot)
      .sort((a, b) => a - b);
    R.teamKey = R.team.join(',');
    R.sides = {};
    const crew = R.team.map((slot, i) => {
      R.sides[slot] = sideFor(i, R.team.length);
      return { slot, side: R.sides[slot], bot: api.players[slot] && api.players[slot].virtual === 'bot' ? 'bot' : null };
    });
    R.sim = createSim(R.C, crew);
    R.sim.S.frozen = true;
    parts.length = floats.length = strokesLog.length = fireworks.length = 0;
    R.glow = 0;
    R.beatAt = -9;
    R.rank = 0;
    R.endT = 0;
    R.lastStrokeT = 0;
    const me = R.sim.S.me;
    cam.x = me.x;
    cam.d = me.d;
    renderLevelCards();
    renderSlots();
    $('rw-lvname').textContent = `${def.icon} ${tr('row.lv.' + def.id)}`;
    buildTrack();
  }
  // 中途加入：排到人少的那一邊
  function ensureCrew(hp) {
    const S = R.sim.S;
    if (S.crew[hp.slot]) return;
    const cnt = { '-1': 0, 1: 0 };
    for (const c of Object.values(S.crew)) {
      if (c.side) cnt[c.side]++;
      else {
        cnt[-1]++;
        cnt[1]++;
      }
    }
    const side = cnt[-1] <= cnt[1] ? -1 : 1;
    R.sides[hp.slot] = side;
    R.sim.addCrew({ slot: hp.slot, side, bot: hp.virtual === 'bot' ? 'bot' : null });
  }

  /* ------------------------------------------------------------------ */
  /* 輸入                                                                 */
  /* ------------------------------------------------------------------ */
  const keys = new Set();
  function readInputs() {
    const S = R.sim.S;
    for (const hp of hubPlayers()) {
      const p = ppOf(hp);
      if (R.phase === 'countdown' || R.phase === 'playing') ensureCrew(hp);
      if (!S.crew[hp.slot]) continue;
      let act;
      if (hp.virtual) act = true;
      else act = !!hp.connected && now() - p.lastIn < 4;
      R.sim.setActive(hp.slot, act);
      if (hp.virtual === 'test') {
        const l = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
        R.sim.setLean(hp.slot, l);
      }
    }
    for (const k of Object.keys(S.crew)) if (!api.players[k]) R.sim.removeCrew(+k);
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
    drum(acc, soft) {
      if (!syn.ready()) return;
      const k = soft ? 0.4 : 1;
      syn.tone(acc ? 74 : 66, 0.32, { type: 'sine', gain: 0.55 * k, to: 44 });
      syn.noise({ dur: 0.09, type: 'lowpass', freq: 1100, to: 180, gain: 0.32 * k, attack: 0.002 });
      if (acc) syn.tone(150, 0.08, { type: 'square', gain: 0.05 * k, to: 110 });
    },
    splash(q) {
      if (!snd('splash', 0.05)) return;
      const p = 0.85 + Math.random() * 0.3;
      syn.noise({ dur: 0.2, type: 'bandpass', freq: 1500 * p, to: 450, q: 1.3, gain: 0.14 });
      if (q === 'p') syn.tone(1568, 0.14, { type: 'triangle', gain: 0.035 });
    },
    unison(n) {
      if (!snd('uni', 0.3)) return;
      const b = 392 * Math.pow(2, Math.min(n, 12) / 24);
      syn.tone(b, 0.14, { type: 'sawtooth', gain: 0.05 });
      syn.tone(b * 1.5, 0.14, { type: 'triangle', gain: 0.06 });
      syn.noise({ dur: 0.12, type: 'bandpass', freq: 900, q: 3, gain: 0.06 });
      if (n > 0 && n % 5 === 0) [1, 1.25, 1.5, 2].forEach((m, i) => syn.tone(b * 2 * m, 0.2, { type: 'triangle', gain: 0.07, delay: 0.06 + i * 0.05 }));
    },
    surge() {
      if (!syn.ready()) return;
      syn.tone(260, 1.1, { type: 'sawtooth', gain: 0.12, to: 70 });
      syn.noise({ dur: 1.3, type: 'lowpass', freq: 1400, to: 150, gain: 0.3 });
      syn.tone(160, 2.4, { type: 'sine', gain: 0.25, delay: 0.1 });
      syn.tone(243, 2.0, { type: 'sine', gain: 0.12, delay: 0.1 });
      syn.tone(403, 1.6, { type: 'triangle', gain: 0.05, delay: 0.1 });
    },
    gong() {
      if (!syn.ready()) return;
      syn.tone(150, 2.6, { type: 'sine', gain: 0.3 });
      syn.tone(226, 2.2, { type: 'sine', gain: 0.14 });
      syn.tone(371, 1.6, { type: 'triangle', gain: 0.06 });
      syn.noise({ dur: 0.4, type: 'bandpass', freq: 2400, to: 900, q: 1.5, gain: 0.12 });
    },
    bump(kind, big) {
      if (!snd('bump', 0.15)) return;
      syn.noise({ dur: 0.32, type: 'lowpass', freq: 700, to: 90, gain: big ? 0.6 : 0.4, attack: 0.002 });
      syn.tone(95, 0.28, { type: 'sine', gain: big ? 0.45 : 0.3, to: 45 });
      if (kind === 'rock') syn.noise({ dur: 0.12, type: 'highpass', freq: 2200, gain: 0.18 });
      if (kind === 'log' || kind === 'boat') syn.tone(180, 0.12, { type: 'square', gain: 0.06, to: 120 });
    },
    zong() {
      if (!snd('zong', 0.2)) return;
      [1046, 1318, 1568, 2093].forEach((f, i) => syn.tone(f, 0.22, { type: 'triangle', gain: 0.09, delay: i * 0.05 }));
    },
    whirl() {
      if (!snd('whirl', 1)) return;
      syn.noise({ dur: 1.4, type: 'bandpass', freq: 300, to: 1400, q: 2, gain: 0.16, attack: 0.2 });
      syn.tone(200, 1.2, { type: 'sine', gain: 0.05, to: 120 });
    },
    pass(good) {
      if (!snd('pass', 0.4)) return;
      if (good) {
        syn.tone(880, 0.16, { type: 'triangle', gain: 0.09 });
        syn.tone(1175, 0.24, { type: 'triangle', gain: 0.09, delay: 0.1 });
      } else {
        syn.tone(523, 0.18, { type: 'triangle', gain: 0.07 });
        syn.tone(392, 0.26, { type: 'triangle', gain: 0.07, delay: 0.12 });
      }
    },
    cheer(k = 1) {
      if (!syn.ready()) return;
      for (let i = 0; i < 14; i++) syn.noise({ dur: 0.5 + Math.random() * 0.6, type: 'bandpass', freq: 1200 + Math.random() * 2200, q: 1.2, gain: 0.05 * k, delay: Math.random() * 1.6, attack: 0.08 });
    },
    roll() {
      if (!syn.ready()) return;
      for (let i = 0; i < 12; i++) syn.noise({ dur: 0.06, type: 'lowpass', freq: 1200, to: 300, gain: 0.12 + i * 0.015, delay: i * 0.055 });
    },
    water(rapid) {
      if (!syn.ready()) return;
      if (rapid) syn.noise({ dur: 2.6, type: 'highpass', freq: 900, gain: 0.07, attack: 0.6 });
      else syn.noise({ dur: 2.8, type: 'lowpass', freq: 520, to: 300, gain: 0.07, attack: 1 });
    },
    pole() {
      if (!snd('pole', 1)) return;
      syn.tone(220, 0.1, { type: 'square', gain: 0.05 });
      syn.noise({ dur: 0.3, type: 'bandpass', freq: 800, q: 2, gain: 0.12, delay: 0.05 });
    },
  };

  /* ------------------------------------------------------------------ */
  /* 粒子                                                                 */
  /* ------------------------------------------------------------------ */
  function droplet(x, d, n, spd = 90, col = '#ffffff', life = 0.55, sz = 3.5) {
    for (let i = 0; i < n; i++) {
      if (parts.length > 700) parts.shift();
      const a = Math.random() * Math.PI * 2, v = spd * rand(0.3, 1);
      parts.push({ x, d, vx: Math.cos(a) * v, vd: Math.sin(a) * v, life: life * rand(0.6, 1.2), max: life, col, sz: sz * rand(0.6, 1.4), k: 'drop' });
    }
  }
  function foam(x, d, vx, vd, life, sz) {
    if (parts.length > 700) parts.shift();
    parts.push({ x, d, vx, vd, life, max: life, col: '#ffffff', sz, k: 'foam' });
  }
  function floatText(x, d, text, col, size = 34, life = 1.1) {
    floats.push({ x, d, text, col, size, life, max: life });
    if (floats.length > 12) floats.shift();
  }
  function stepParticles(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        parts.splice(i, 1);
        continue;
      }
      const damp = p.k === 'foam' ? 1.5 : 3.5;
      p.vx *= 1 - dt * damp;
      p.vd *= 1 - dt * damp;
      p.x += p.vx * dt;
      p.d += p.vd * dt;
      if (p.k === 'foam') p.sz += dt * 6;
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      floats[i].life -= dt;
      floats[i].d += dt * 40;
      if (floats[i].life <= 0) floats.splice(i, 1);
    }
    for (let i = fireworks.length - 1; i >= 0; i--) {
      const f = fireworks[i];
      f.life -= dt;
      f.vd -= 120 * dt;
      f.x += f.vx * dt;
      f.d += f.vd * dt;
      if (f.life <= 0) fireworks.splice(i, 1);
    }
    const cl = R.sim.S.clock;
    while (strokesLog.length && cl - strokesLog[0].t > 3) strokesLog.shift();
  }
  // 船尾的浪、船頭的水花
  function wakes(dt) {
    for (const b of R.sim.S.boats) {
      const sp = Math.abs(b.v);
      if (sp < 40) continue;
      let n = sp * dt * 0.09;
      for (let i = 0; i < 6 && n > 0; i++, n--) {
        if (n < 1 && Math.random() > n) break;
        const st = ART.boatPoint(b, rand(-14, 14), BOAT.L / 2 + 6);
        const side = Math.random() < 0.5 ? -1 : 1;
        const sv = ART.boatPoint(b, side * 30, 0);
        const vx = (sv.x - b.x) * 0.9, vd = (sv.d - b.d) * 0.9;
        foam(st.x, st.d, vx + rand(-10, 10), vd + rand(-10, 10), rand(0.9, 1.6), rand(4, 7));
        if (Math.random() < 0.5) {
          const bow = ART.boatPoint(b, side * 12, -BOAT.L / 2 - 30);
          const out = ART.boatPoint(b, side * 60, -BOAT.L / 2);
          foam(bow.x, bow.d, (out.x - bow.x) * 1.2, (out.d - bow.d) * 1.2 - sp * 0.15, rand(0.4, 0.8), rand(3, 5));
        }
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 事件 → 畫面、聲音、手機                                                */
  /* ------------------------------------------------------------------ */
  function phones(msg) {
    for (const hp of hubPlayers()) if (!hp.virtual) api.send(hp, msg);
  }
  function sendTo(slot, msg) {
    const hp = api.players[slot];
    if (hp && !hp.virtual) api.send(hp, msg);
  }
  function seatsFor(b, S) {
    // 槳手座位：左邊、右邊各 4 排；玩家先坐前面
    const seats = [];
    if (b.rival) {
      const sc = ART.SCHEMES[RIVAL_IDS[b.id]];
      for (const side of [-1, 1]) for (let r = 0; r < 4; r++) seats.push({ side, row: r, shirt: sc.crew, band: sc.band, tau: (side < 0 ? b.padL : b.padR) + r * 0.03 });
      return seats;
    }
    const sc = ART.SCHEMES.me;
    const taken = { '-1': [], 1: [] };
    const crew = Object.values(S.crew).sort((a, c) => a.slot - c.slot);
    for (const c of crew) {
      const side = c.side === 0 ? -1 : c.side;
      const row = taken[side].length;
      if (row >= 4) continue;
      taken[side].push(c);
      const tau = c.padSide === 0 || c.padSide === side ? c.pad : 9;
      seats.push({ side, row, shirt: colOf(c.slot), band: '#ffffff', tau, mark: c.slot, slot: c.slot });
    }
    for (const side of [-1, 1]) {
      for (let r = taken[side].length; r < 4; r++) seats.push({ side, row: r, shirt: sc.crew, band: sc.band, tau: (side < 0 ? b.padL : b.padR) + r * 0.03 });
    }
    return seats;
  }
  function handleEvents() {
    const S = R.sim.S;
    const playing = R.phase === 'playing' || R.phase === 'ending';
    for (const e of S.events) {
      switch (e.k) {
        case 'beat':
          R.beatAt = S.clock;
          if (R.phase === 'countdown') {
            R.cdBeat++;
            if (R.cdBeat <= 3) {
              center(String(4 - R.cdBeat), '', 600);
              S_.drum(true);
            } else {
              S.frozen = false;
              setPhase('playing');
              center(tr('row.go'), 'good', 800);
              S_.gong();
              S_.drum(true);
            }
          } else if (R.phase === 'playing' || R.phase === 'ending' || S.clock - R.lastStrokeT < 6) S_.drum(e.acc, R.phase !== 'playing'); // 大廳：有人在練習才打鼓
          phones({ t: 'b', n: e.n, a: e.acc ? 1 : 0 });
          break;
        case 'stroke': {
          const c = S.crew[e.slot];
          strokesLog.push({ t: S.clock - (api.players[e.slot] && !api.players[e.slot].virtual ? LAT : 0), slot: e.slot, q: e.q });
          if (c) {
            const me = S.me;
            const sides = e.side === 0 ? [-1, 1] : [e.side];
            for (const sd of sides) {
              const bw = ART.bladeWorld(me, sd, 0);
              droplet(bw.x, bw.d, 4, 80);
              const bw2 = ART.bladeWorld(me, sd, 3);
              droplet(bw2.x, bw2.d, 3, 70);
            }
          }
          S_.splash(e.q);
          sendTo(e.slot, { t: 'h', q: e.q });
          R.lastStrokeT = S.clock;
          const p = players[e.slot];
          if (p && !p.has) {
            p.has = true;
            renderSlots();
          }
          break;
        }
        case 'unison': {
          R.glow = 1;
          const me = S.me;
          if (e.n >= 2) floatText(me.x, me.d + BOAT.L / 2 + 50, tr('row.combo', { n: e.n }), '#ffd84d', 30 + Math.min(e.n, 20), 0.9);
          S_.unison(e.n);
          phones({ t: 'ev', k: 'uni', n: e.n });
          break;
        }
        case 'break':
          if (playing) floatText(S.me.x, S.me.d + BOAT.L / 2 + 40, tr('row.e.break', { n: e.n }), '#ff8fa3', 24, 1);
          break;
        case 'surge':
          center(tr('row.surge'), 'gold', 1100);
          S_.surge();
          cam.shake = Math.max(cam.shake, 0.5);
          phones({ t: 'ev', k: 'surge' });
          break;
        case 'sprint':
          toast(tr('row.sprint'), '#ffc83d', '🥁');
          S_.roll();
          break;
        case 'bump': {
          if (!e.me) {
            if (Math.random() < 0.5) droplet(e.x, e.d, 6, 120);
            break;
          }
          droplet(e.x, e.d, e.big ? 18 : 10, e.big ? 220 : 150, '#ffffff', 0.7, 4.5);
          cam.shake = Math.max(cam.shake, e.big ? 0.9 : 0.5);
          S_.bump(e.kind, e.big);
          let txt;
          if (e.kind === 'boat') {
            const o = S.boats.find((b) => b !== S.me && Math.hypot(b.x - e.x, b.d - e.d) < 300);
            txt = tr('row.e.boat', { name: o ? boatName(o) : '' });
          } else txt = tr('row.e.' + e.kind);
          toast(txt, '#ff8fa3', e.kind === 'rock' ? '🪨' : e.kind === 'log' ? '🪵' : e.kind === 'boat' ? '🐉' : '💥');
          phones({ t: 'ev', k: 'bump', b: e.big ? 1 : 0 });
          break;
        }
        case 'zong':
          droplet(e.x, e.d, 16, 160, '#ffe36b', 0.8, 4);
          floatText(e.x, e.d + 40, '+🐉', '#ffe36b', 30, 0.9);
          S_.zong();
          toast(tr('row.e.zong'), '#9dffc4', '🍙');
          phones({ t: 'ev', k: 'zong' });
          break;
        case 'whirl':
          S_.whirl();
          break;
        case 'pole':
          S_.pole();
          toast(tr('row.e.pole'), '#9fe8ff', '🛶');
          break;
        case 'rivalFin': {
          const b = S.boats.find((x) => x.rival && x.id === e.id);
          if (b && playing) toast(`${tr('row.e.rivalFin', { name: boatName(b) })} · ${ord(e.place)}`, ART.SCHEME_HEX[RIVAL_IDS[b.id]], '🏁');
          break;
        }
        case 'finish': {
          const win = e.place === 1;
          center(tr(win ? 'row.finishWin' : 'row.finish'), win ? 'gold' : 'good', 1900);
          S_.gong();
          S_.cheer(win ? 1.4 : 0.8);
          if (win) SFX.fanfare();
          const c = R.C.center(R.C.len);
          for (let i = 0; i < (win ? 7 : 3); i++) {
            setTimeout(() => boom(c + rand(-500, 500), R.C.len + rand(80, 520)), i * 260);
          }
          phones({ t: 'ev', k: 'finish', p: e.place });
          break;
        }
        case 'timeup':
          SFX.end();
          center(tr('row.timeup'), 'bad', 1800);
          phones({ t: 'ev', k: 'timeup' });
          break;
        default:
          break;
      }
    }
    S.events.length = 0;
  }
  function boom(x, d) {
    const cols = ['#ffd84d', '#ff4d6d', '#3fa9ff', '#46e08a', '#ffffff', '#ff9f1c'];
    const col = cols[(Math.random() * cols.length) | 0];
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2, v = rand(90, 300);
      fireworks.push({ x, d, vx: Math.cos(a) * v, vd: Math.sin(a) * v, life: rand(0.9, 1.5), max: 1.5, col });
    }
    if (syn.ready()) syn.noise({ dur: 0.5, type: 'lowpass', freq: 900, to: 120, gain: 0.3 });
  }

  /* ------------------------------------------------------------------ */
  /* 畫面                                                                 */
  /* ------------------------------------------------------------------ */
  function updateCamera(dt) {
    const S = R.sim.S;
    const me = S.me;
    const lobby = R.phase === 'lobby';
    const zt = lobby ? 1.35 : 1;
    const bt = lobby ? 0.56 : 0.64;
    const k = 1 - Math.exp(-dt * 2.2);
    cam.zoom += (zt - cam.zoom) * k;
    cam.by += (bt - cam.by) * k;
    cam.s = Math.min((H * DPR) / VHW, (W * DPR) / 1500) * cam.zoom;
    const look = lobby ? S.boats.reduce((a, b) => a + b.x, 0) / S.boats.length : lerp(me.x, R.C.center(me.d + 500), 0.35);
    cam.x += (look - cam.x) * (1 - Math.exp(-dt * 3));
    cam.d = me.d + ((cam.by - 0.5) * H * DPR) / cam.s;
    cam.shake = Math.max(0, cam.shake - dt * 2);
  }
  function viewBox() {
    const hw = (W * DPR) / 2 / cam.s, hh = (H * DPR) / 2 / cam.s;
    return { xA: cam.x - hw, xB: cam.x + hw, dA: cam.d - hh, dB: cam.d + hh };
  }
  function setWorld(sx = 0, sy = 0) {
    const s = cam.s;
    g.setTransform(s, 0, 0, s, (W * DPR) / 2 - cam.x * s + sx, (H * DPR) / 2 + cam.d * s + sy);
  }
  function toScreen(x, d) {
    return { x: (W * DPR) / 2 + (x - cam.x) * cam.s, y: (H * DPR) / 2 + (cam.d - d) * cam.s };
  }

  // 「龍騰」的光暈、煙火才會用到的畫法，先在大廳準備好
  const warm = warmer([['oval', 'ring', 0], ['star', 'linear', 0], ['oval', 'radial', 0]]);
  function render(t, dt) {
    const S = R.sim.S;
    const C = R.C;
    const th = C.def.theme;
    const sx = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake * 18 : 0;
    const sy = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake * 18 : 0;
    const view = viewBox();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = '#20301c';
    g.fillRect(0, 0, cv.width, cv.height);
    setWorld(sx, sy);
    ART.drawLand(g, C, view, tex, pats, t);
    ART.drawDecor(g, C, view, t, true);
    for (const w of C.whirls) if (w.d > view.dA - 200 && w.d < view.dB + 200) ART.drawWhirl(g, w, t);
    ART.drawStartLine(g, C, t);
    if (C.len > view.dA - 200 && C.len < view.dB + 200) ART.drawFinish(g, C, t, S.flagBy !== -1);
    for (const bd of C.bridges) if (bd > view.dA - 200 && bd < view.dB + 200) ART.drawBridgeShadow(g, C, bd);
    // 浪花（在船下面）
    for (const p of parts) {
      if (p.k !== 'foam') continue;
      g.globalAlpha = clamp(p.life / p.max, 0, 1) * 0.55;
      g.fillStyle = p.col;
      g.beginPath();
      g.arc(p.x, -p.d, p.sz, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    for (const r of C.rocks) if (r.d > view.dA - 100 && r.d < view.dB + 100) ART.drawRock(g, r, t, th);
    for (const l of S.logs) if (l.d > view.dA - 100 && l.d < view.dB + 100) ART.drawLog(g, l, t);
    for (const z of S.zong) if (!z.got && z.d > view.dA - 60 && z.d < view.dB + 60) ART.drawZong(g, z, t);
    // 船（遠的先畫）
    const order = S.boats.slice().sort((a, b) => b.d - a.d);
    const drumT = S.clock - R.beatAt;
    for (const b of order) {
      if (b.d < view.dA - 300 || b.d > view.dB + 300) continue;
      const sc = ART.SCHEMES[b.rival ? RIVAL_IDS[b.id] : 'me'];
      const holds = S.flagBy === (b.rival ? b.id : 'me');
      ART.drawBoat(g, b, sc, seatsFor(b, S), t, {
        glow: b.rival ? 0 : R.glow,
        surge: !b.rival && S.surge > 0,
        flag: holds,
        drum: b.rival ? (t * 1.7 + b.id) % 1 : drumT,
      });
    }
    // 水花
    for (const p of parts) {
      if (p.k === 'foam') continue;
      g.globalAlpha = clamp(p.life / p.max, 0, 1);
      g.fillStyle = p.col;
      g.beginPath();
      g.arc(p.x, -p.d, p.sz, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    ART.drawDecor(g, C, view, t, false);
    for (const bd of C.bridges) if (bd > view.dA - 200 && bd < view.dB + 200) ART.drawBridge(g, C, bd, th);
    if (C.len > view.dA - 200 && C.len < view.dB + 200) ART.drawFinishGate(g, C, t, tr('row.gate'));
    if (THEME_SUNSET[th]) ART.drawLanternGlow(g, C, view, t);
    // 煙火
    g.globalCompositeOperation = 'lighter';
    for (const f of fireworks) {
      g.globalAlpha = clamp(f.life / f.max, 0, 1);
      g.fillStyle = f.col;
      g.beginPath();
      g.arc(f.x, -f.d, 5, 0, Math.PI * 2);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;

    // 螢幕座標：名牌、飄字、節奏條
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (THEME_SUNSET[th]) {
      g.globalCompositeOperation = 'soft-light';
      g.fillStyle = 'rgba(255,150,70,0.32)';
      g.fillRect(0, 0, cv.width, cv.height);
      g.globalCompositeOperation = 'source-over';
    }
    drawTags(S);
    for (const f of floats) {
      const p = toScreen(f.x, f.d);
      const k = f.life / f.max;
      g.globalAlpha = clamp(k * 2, 0, 1);
      g.font = `900 ${Math.round(f.size * DPR * (1.25 - k * 0.25))}px "GP Display", "GP Display Ext", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 5 * DPR;
      g.strokeStyle = 'rgba(0,0,0,0.6)';
      g.strokeText(f.text, p.x, p.y);
      g.fillStyle = f.col;
      g.fillText(f.text, p.x, p.y);
    }
    g.globalAlpha = 1;
    if (R.phase !== 'results') drawLane(S);
    warm(g, cv.width / 2, cv.height / 2);
  }
  const THEME_SUNSET = { festival: true };

  // 對手船的名牌
  function drawTags(S) {
    const fs = Math.round(15 * DPR);
    g.font = `900 ${fs}px "GP Display", "GP Display Ext", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const b of S.boats) {
      if (!b.rival) continue;
      const p = toScreen(b.x, b.d - BOAT.L / 2 - 60);
      if (p.y < -20 || p.y > cv.height + 20) continue;
      const txt = boatName(b) + (b.fin ? ` · ${ord(b.place)}` : '');
      const w = g.measureText(txt).width + 18 * DPR;
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.beginPath();
      g.roundRect(p.x - w / 2, p.y - fs * 0.85, w, fs * 1.7, fs * 0.85);
      g.fill();
      g.fillStyle = ART.SCHEME_HEX[RIVAL_IDS[b.id]];
      g.fillText(txt, p.x, p.y + 1);
    }
  }

  // 節奏條：鼓點從右邊流過來，每個人划的時間點變成彩色的點
  function drawLane(S) {
    const crew = Object.values(S.crew).sort((a, c) => a.slot - c.slot);
    const lw = Math.min(W * 0.34, 520) * DPR;
    const rowH = 14 * DPR;
    const lh = Math.max(46 * DPR, rowH * crew.length + 22 * DPR);
    const x0 = (W * DPR - lw) / 2;
    const y0 = H * DPR - lh - (R.phase === 'lobby' ? 18 : 74) * DPR;
    const hitX = x0 + lw * 0.24;
    const pxs = (lw * 0.6) / S.period; // 1 拍 = 6 成寬
    g.fillStyle = 'rgba(10,14,28,0.72)';
    g.strokeStyle = R.glow > 0.05 ? `rgba(255,214,90,${0.4 + R.glow * 0.6})` : 'rgba(255,255,255,0.18)';
    g.lineWidth = 2 * DPR;
    g.beginPath();
    g.roundRect(x0, y0, lw, lh, 14 * DPR);
    g.fill();
    g.stroke();
    g.save();
    g.beginPath();
    g.roundRect(x0, y0, lw, lh, 14 * DPR);
    g.clip();
    // 鼓點
    for (let k = -2; k <= 3; k++) {
      const tb = S.beatT + k * S.period;
      const x = hitX + (tb - S.clock) * pxs;
      if (x < x0 - 20 || x > x0 + lw + 20) continue;
      const n = S.beatN + k;
      const acc = n % 4 === 1;
      g.fillStyle = acc ? 'rgba(255,214,90,0.85)' : 'rgba(255,255,255,0.45)';
      g.fillRect(x - (acc ? 3 : 2) * DPR, y0 + 6 * DPR, (acc ? 6 : 4) * DPR, lh - 12 * DPR);
    }
    // 每個人的划槳
    const rowOf = {};
    crew.forEach((c, i) => (rowOf[c.slot] = i));
    for (const s of strokesLog) {
      const x = hitX + (s.t - S.clock) * pxs;
      if (x < x0 - 10) continue;
      const r = rowOf[s.slot];
      if (r == null) continue;
      const y = y0 + 11 * DPR + r * rowH + rowH / 2;
      g.fillStyle = s.q === 'o' ? 'rgba(255,255,255,0.35)' : colOf(s.slot);
      g.beginPath();
      g.arc(x, y, (s.q === 'p' ? 6.5 : 5) * DPR, 0, Math.PI * 2);
      g.fill();
      if (s.q === 'p') {
        g.strokeStyle = '#fff';
        g.lineWidth = 1.5 * DPR;
        g.stroke();
      }
    }
    g.restore();
    // 打擊線（鼓）
    const dk = S.clock >= R.beatAt ? clamp(1 - (S.clock - R.beatAt) / 0.2, 0, 1) : 0;
    g.strokeStyle = `rgba(255,255,255,${0.5 + dk * 0.5})`;
    g.lineWidth = 2 * DPR;
    g.beginPath();
    g.moveTo(hitX, y0 + 3 * DPR);
    g.lineTo(hitX, y0 + lh - 3 * DPR);
    g.stroke();
    const dr = (15 + dk * 5) * DPR;
    g.fillStyle = '#8a1d14';
    g.beginPath();
    g.arc(hitX, y0, dr, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = dk > 0.3 ? '#fff3d0' : '#e8cfa0';
    g.beginPath();
    g.arc(hitX, y0, dr * 0.72, 0, Math.PI * 2);
    g.fill();
    g.font = `${Math.round(dr * 1.1)}px sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('🥁', hitX, y0 + 1);
    if (R.phase === 'lobby') {
      g.font = `900 ${Math.round(16 * DPR)}px "GP Display", "GP Display Ext", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
      g.fillStyle = '#fff';
      g.textAlign = 'left';
      g.fillText(tr('row.practice'), x0 + 4 * DPR, y0 - 28 * DPR);
    }
    if (S.combo >= 2 && R.phase !== 'lobby') {
      g.font = `900 ${Math.round(18 * DPR)}px "GP Display", "GP Display Ext", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
      g.fillStyle = '#ffd84d';
      g.textAlign = 'right';
      g.fillText(tr('row.combo', { n: S.combo }), x0 + lw - 10 * DPR, y0 - 12 * DPR);
    }
  }

  /* ------------------------------------------------------------------ */
  /* HUD                                                                  */
  /* ------------------------------------------------------------------ */
  const trackEls = new Map();
  function buildTrack() {
    const wrap = $('rw-track');
    wrap.querySelectorAll('.rw-tr-b').forEach((e) => e.remove());
    trackEls.clear();
    for (const b of R.sim.S.boats) {
      const d = document.createElement('div');
      d.className = 'rw-tr-b' + (b.rival ? '' : ' me');
      d.style.setProperty('--c', ART.SCHEME_HEX[b.rival ? RIVAL_IDS[b.id] : 'me']);
      d.textContent = b.rival ? '' : '🐉';
      wrap.appendChild(d);
      trackEls.set(b, d);
    }
  }
  function updateHud() {
    const S = R.sim.S;
    $('rw-timer').textContent = fmtT(S.t);
    const rk = R.sim.myRank();
    const rkTxt = ord(rk);
    const rEl = $('rw-rank');
    if (rEl.textContent !== rkTxt) {
      rEl.textContent = rkTxt;
      rEl.className = 'rw-rank r' + rk;
      rEl.classList.remove('pop');
      void rEl.offsetWidth;
      rEl.classList.add('pop');
    }
    $('rw-meter').style.width = Math.round(S.meter * 100) + '%';
    $('rw-dragon').classList.toggle('surge', S.surge > 0);
    $('rw-dragon').classList.toggle('full', S.meter > 0.8 && S.surge <= 0);
    $('rw-combo').textContent = S.combo >= 2 ? tr('row.combo', { n: S.combo }) : '';
    for (const [b, el] of trackEls) {
      const f = clamp(R.sim.bowD(b) / R.C.len, 0, 1);
      el.style.bottom = (f * 100).toFixed(2) + '%';
    }
    renderCrew();
    const w = R.phase === 'playing' ? currentWarn() : null;
    const el = $('rw-warn');
    const key = w ? w.cls + w.html : '';
    if (el.dataset.k !== key) {
      el.dataset.k = key;
      el.classList.toggle('hidden', !w);
      if (w) {
        el.className = 'rw-warn ' + w.cls;
        el.innerHTML = w.html;
      }
    }
  }
  function currentWarn() {
    const S = R.sim.S;
    if (S.me.whirl >= 0) return { cls: 'bad', html: esc(tr('row.w.whirl')) };
    const solo = R.sim.solo();
    if (S.cue > 0) return { cls: 'go', html: tr(solo ? 'row.w.rightSolo' : 'row.w.right') };
    if (S.cue < 0) return { cls: 'go', html: tr(solo ? 'row.w.leftSolo' : 'row.w.left') };
    if (S.clock - R.lastStrokeT > 3 && S.t > 3) return { cls: 'warn', html: esc(tr('row.w.idle')) };
    if (R.C.rapid(S.me.d + 300) > 60) return { cls: 'warn', html: esc(tr('row.w.rapids')) };
    return null;
  }
  // 下方的隊員列：左邊的人在左、右邊的人在右
  function renderCrew() {
    const S = R.sim.S;
    const crew = Object.values(S.crew).sort((a, c) => a.side - c.side || a.slot - c.slot);
    const hs = R.sim.holdSide();
    let h = '';
    for (const c of crew) {
      const hp = api.players[c.slot];
      if (!hp) continue;
      const last = strokesLog.filter((s) => s.slot === c.slot).pop();
      const q = last && S.clock - last.t < 0.6 ? last.q : '';
      const hold = R.phase === 'playing' && hs && c.side === hs;
      const sideTxt = tr('row.side.' + c.side);
      h += `<div class="rw-chip${c.active ? '' : ' off'}${hold ? ' hold' : ''}${q ? ' q' + q : ''}" style="--c:${hp.col.hex}"><b>P${c.slot + 1}</b><span class="nm">${esc(hp.name)}</span><em>${c.side < 0 ? '⬅ ' : ''}${sideTxt}${c.side > 0 ? ' ➡' : ''}</em></div>`;
    }
    const el = $('rw-crew');
    if (el.innerHTML !== h) el.innerHTML = h;
  }

  let ctTimer = 0;
  function center(html, cls = '', dur = 900) {
    const el = $('rw-center');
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
  function toast(text, col, icon) {
    const wrap = $('rw-toasts');
    const d = document.createElement('div');
    d.className = 'rw-toast';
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

  /* ------------------------------------------------------------------ */
  /* 手機                                                                 */
  /* ------------------------------------------------------------------ */
  function sendState(hp) {
    if (!hp || hp.virtual) return;
    const side = R.sides[hp.slot];
    api.send(hp, { t: 'state', phase: R.phase, lvl: R.levelId, side: side == null ? -9 : side, n: R.sim ? R.sim.S.boats.length : 0 });
  }
  function sendAllState() {
    for (const hp of hubPlayers()) sendState(hp);
  }
  function sendTelemetry() {
    const S = R.sim.S;
    const hs = R.sim.holdSide();
    const rk = R.sim.myRank();
    for (const hp of hubPlayers()) {
      if (hp.virtual) continue;
      const c = S.crew[hp.slot];
      let cue = '';
      if (c && R.phase === 'playing') {
        if (S.cueAll) cue = 'all';
        else if (c.side === 0) cue = S.cue > 0 ? 'R' : S.cue < 0 ? 'L' : 'row';
        else cue = hs && c.side === hs ? 'hold' : 'row';
      }
      api.send(hp, {
        t: 'tel',
        cue,
        rk,
        n: S.boats.length,
        cb: S.combo,
        m: Math.round(S.meter * 100),
        sg: S.surge > 0 ? 1 : 0,
        side: c ? c.side : -9,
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
    if (R.sim) R.sim.removeCrew(hp.slot);
    renderSlots();
    if (R.phase === 'lobby') maybeRebuildLobby();
    else if ((R.phase === 'countdown' || R.phase === 'playing') && !activeHub().length) toLobby();
  }
  function onUpdate() {
    renderSlots();
    if (R.phase === 'lobby') maybeRebuildLobby();
  }
  function maybeRebuildLobby() {
    const key = activeHub()
      .map((hp) => hp.slot)
      .sort((a, b) => a - b)
      .join(',');
    if (key !== R.teamKey) {
      buildRound();
      sendAllState();
    }
  }

  function onMessage(hp, m) {
    const p = ppOf(hp);
    switch (m.t) {
      case 'sync':
        sendState(hp);
        break;
      case 'st': {
        p.lastIn = now();
        if (R.sim && R.sim.S.crew[hp.slot] && R.phase !== 'results' && R.phase !== 'ending') R.sim.stroke(hp.slot, LAT);
        break;
      }
      case 'k': {
        p.lastIn = now();
        const l = +m.l;
        if (R.sim && isFinite(l)) R.sim.setLean(hp.slot, l);
        break;
      }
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
    const wrap = $('rw-slots');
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
              ? tr('row.keys')
              : p && p.has
                ? '✔ ' + tr('row.strokeOk')
                : tr('row.strokeWait');
      const sd = R.sides[i];
      d.querySelector('.rl').textContent = hp && sd != null ? `🛶 ${sd < 0 ? '⬅ ' : ''}${tr('row.side.' + sd)}${sd > 0 ? ' ➡' : ''}` : '';
    }
    const n = activeHub().length;
    const b = $('rw-start');
    b.disabled = n === 0;
    b.textContent = n ? tr('row.startN', { n }) : tr('row.waiting');
    $('rw-bot').textContent = tr('row.addBot') + ' (B)';
    $('rw-bot').disabled = hubPlayers().length >= 4;
  }
  function renderLevelCards() {
    const wrap = $('rw-levels');
    wrap.innerHTML = '';
    LEVELS.forEach((L, i) => {
      const b = document.createElement('button');
      b.className = 'rw-lvc' + (L.id === R.levelId ? ' on' : '');
      const bs = best[L.id];
      const stars = bs ? '★'.repeat(bs.stars) + '☆'.repeat(3 - bs.stars) : '☆☆☆';
      const feats = `🐉×${L.rivals.length} 🪨×${L.rocks.length}${L.logs.length ? ' 🪵×' + L.logs.length : ''}${L.whirls.length ? ' 🌀×' + L.whirls.length : ''}${L.rapids.length ? ' 🌊' : ''}`;
      b.innerHTML = `<span class="k">${i + 1}</span><span class="ic">${L.icon}</span><span class="tx"><b></b><small></small><em>${feats}</em></span><span class="st${bs ? ' got' : ''}">${stars}</span>`;
      b.querySelector('b').textContent = tr('row.lv.' + L.id);
      b.querySelector('small').textContent = tr('row.lvd.' + L.id);
      b.onclick = () => pickLevel(L.id);
      wrap.appendChild(b);
    });
  }
  function pickLevel(id) {
    if (!LEVEL_BY_ID[id] || R.phase !== 'lobby') return;
    R.levelId = id;
    localStorage.setItem('gp-row-level', id);
    buildRound();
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
    $('rw-lobby').classList.toggle('hidden', ph !== 'lobby');
    $('rw-hud').classList.toggle('hidden', !(ph === 'countdown' || ph === 'playing' || ph === 'ending'));
    $('rw-crew').classList.toggle('hidden', !(ph === 'countdown' || ph === 'playing' || ph === 'ending'));
    $('rw-results').classList.toggle('hidden', ph !== 'results');
    if (ph === 'lobby') api.dockJoin($('rw-join'), true);
    sendAllState();
  }
  function requestStart(levelId) {
    if (R.phase !== 'lobby' && R.phase !== 'results') return;
    for (const hp of hubPlayers()) if (!isActive(hp)) api.removePlayer(hp);
    if (!activeHub().length) return;
    if (levelId && LEVEL_BY_ID[levelId]) {
      R.levelId = levelId;
      localStorage.setItem('gp-row-level', levelId);
    }
    buildRound();
    R.cdBeat = 0;
    setPhase('countdown');
    S_.roll();
  }
  function toLobby() {
    for (const hp of hubPlayers()) if (!isActive(hp)) api.removePlayer(hp);
    buildRound();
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
    const cleared = sc.cleared && !aborted;
    const stars = cleared ? sc.stars : 0;
    const L = R.C.def;
    const prev = best[L.id];
    if (cleared && (!prev || stars > prev.stars || (stars === prev.stars && S.t < prev.time))) {
      best[L.id] = { stars, time: Math.round(S.t) };
      localStorage.setItem('gp-row-best', JSON.stringify(best));
    }
    setPhase('results');
    $('rw-res-title').textContent = `${tr('row.res.title')} · ${L.icon} ${tr('row.lv.' + L.id)}`;
    const sub = $('rw-res-sub');
    sub.textContent = !cleared ? tr('row.res.fail') : sc.place === 1 ? tr('row.res.win') : tr('row.res.place', { n: sc.place, ord: ord(sc.place) });
    sub.className = 'rw-res-sub ' + (!cleared ? 'bad' : sc.place === 1 ? 'gold' : 'good');
    $('rw-stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.2 + i * 0.25}s">★</span>`).join('');
    const syncPct = S.beatsJudged ? Math.round((S.unisons / S.beatsJudged) * 100) : 0;
    $('rw-res-stats').innerHTML =
      `<div><small>${tr('row.res.time')}</small><b>${fmtT(S.t)}</b><span>${tr('row.res.par', { t: fmtT(L.par) })}</span></div>` +
      `<div><small>${tr('row.res.combo')}</small><b>×${S.maxCombo}</b><span>${tr('row.res.sync')} ${syncPct}%</span></div>` +
      `<div><small>${tr('row.res.zong')}</small><b>${S.zongGot}<i>/${S.zong.length}</i></b></div>` +
      `<div><small>${tr('row.res.bumps')}</small><b>${S.bumps}</b></div>`;
    const rows = Object.values(S.crew)
      .map((c) => ({ c, hp: api.players[c.slot] }))
      .filter((r) => r.hp)
      .sort((a, b) => a.c.slot - b.c.slot);
    const onBeat = (st) => (st.strokes ? (st.p + st.g) / st.strokes : 0);
    const awards = {};
    const give = (slot, txt) => (awards[slot] = awards[slot] || []).push(txt);
    if (rows.length > 1) {
      const top = (f, min) => {
        const r = rows.reduce((a, c) => (f(c) > f(a) ? c : a));
        return f(r) > min ? r : null;
      };
      const a1 = top((r) => onBeat(r.c.st) + r.c.st.p * 0.001, 0.2);
      const a2 = top((r) => r.c.st.strokes, 5);
      const a3 = top((r) => (r.c.st.holdBeats ? r.c.st.held / r.c.st.holdBeats + r.c.st.held * 0.001 : 0), 0.3);
      if (a1) give(a1.c.slot, tr('row.aw.beat'));
      if (a2) give(a2.c.slot, tr('row.aw.work'));
      if (a3) give(a3.c.slot, tr('row.aw.hold'));
    }
    $('rw-res-players').innerHTML = rows
      .map(({ c, hp }) => {
        const st = c.st;
        const line = tr('row.stat', { s: st.strokes, b: Math.round(onBeat(st) * 100), p: st.strokes ? Math.round((st.p / st.strokes) * 100) : 0 });
        return `<div class="res-row" style="--c:${hp.col.hex}"><div class="pn">P${hp.slot + 1}</div><div><div class="nm">${esc(hp.name)} <small>🛶 ${tr('row.side.' + c.side)}</small></div><div class="stats">${esc(line)}</div></div><div class="aw">${(awards[hp.slot] || []).join('<br>')}</div></div>`;
      })
      .join('');
    $('rw-next').textContent = tr('row.res.next');
    $('rw-next').classList.toggle('hidden', !cleared);
    for (const { hp } of rows) if (!hp.virtual) api.send(hp, { t: 'result', stars, cleared: cleared ? 1 : 0, place: sc.place });
    if (stars === 3) SFX.fanfare();
  }

  /* ------------------------------------------------------------------ */
  /* 主迴圈                                                               */
  /* ------------------------------------------------------------------ */
  let last = now();
  let raf = 0;
  let hudT = 0, telT = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    const t = now();
    let dt = t - last;
    last = t;
    if (dt > 0.1) dt = 0.1;
    if (dt < 0) dt = 0;
    R.phaseT += dt;
    if (!R.sim) return;
    const S = R.sim.S;

    readInputs();
    R.sim.step(dt);
    handleEvents();
    R.glow = Math.max(0, R.glow - dt * 2.2);

    if (R.phase === 'playing') {
      if (S.done) {
        setPhase('ending');
        R.endT = 0;
      }
      // 名次變化
      R.rankT -= dt;
      if (R.rankT <= 0) {
        R.rankT = 0.4;
        const order = R.sim.rank();
        const rk = order.indexOf(S.me) + 1;
        if (R.rank && rk !== R.rank && S.t > 4) {
          if (rk < R.rank) {
            const o = order[rk];
            if (o) toast(tr('row.e.pass', { name: boatName(o) }), '#9dffc4', '⬆️');
            S_.pass(true);
          } else {
            const o = order[rk - 2];
            if (o) toast(tr('row.e.passed', { name: boatName(o) }), '#ff8fa3', '⬇️');
            S_.pass(false);
          }
        }
        R.rank = rk;
      }
    }
    if (R.phase === 'ending') {
      R.endT += dt;
      if (R.endT > 3.2) showResults(false);
    }
    // 水聲
    if (R.phase !== 'results') {
      R.ambT -= dt;
      if (R.ambT <= 0) {
        const rap = R.C.rapid(S.me.d) > 40;
        R.ambT = rap ? rand(1.6, 2.4) : rand(3, 5);
        S_.water(rap);
      }
    }

    wakes(dt);
    stepParticles(dt);
    updateCamera(dt);
    render(t, dt);

    hudT -= dt;
    if (hudT <= 0 && (R.phase === 'countdown' || R.phase === 'playing' || R.phase === 'ending')) {
      hudT = 1 / 12;
      updateHud();
    }
    telT -= dt;
    if (telT <= 0) {
      telT = 0.2;
      sendTelemetry();
    }
  }

  /* ------------------------------------------------------------------ */
  /* 鍵盤（測試玩家：空白鍵划、A / D 左右傾）                                  */
  /* ------------------------------------------------------------------ */
  const testHp = () => hubPlayers().find((x) => x.virtual === 'test');
  function onKey(e) {
    const k = e.key.toLowerCase();
    if (e.type === 'keyup') {
      keys.delete(k);
      return false;
    }
    const tp = testHp();
    if (tp && (k === ' ' || k === 'arrowup' || k === 'w')) {
      e.preventDefault();
      if (!e.repeat && R.sim && R.sim.S.crew[tp.slot] && R.phase !== 'results' && R.phase !== 'ending') R.sim.stroke(tp.slot, 0);
      return true;
    }
    if (tp && ['a', 'd', 'arrowleft', 'arrowright'].includes(k)) {
      keys.add(k);
      e.preventDefault();
      return true;
    }
    if (k === 'enter' || (k === ' ' && !tp)) {
      e.preventDefault();
      if (R.phase === 'lobby') requestStart();
      else if (R.phase === 'results') requestStart(R.sim.S.cleared ? nextLevelId() : undefined);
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
  $('rw-start').onclick = () => requestStart();
  $('rw-bot').onclick = () => addBot();
  $('rw-back').onclick = () => api.toHub();
  $('rw-next').onclick = () => requestStart(nextLevelId());
  $('rw-again').onclick = () => requestStart();
  $('rw-levels-btn').onclick = () => toLobby();
  $('rw-hub2').onclick = () => api.toHub();
  on(window, 'resize', resize);
  on(window, 'blur', () => keys.clear());

  for (const hp of hubPlayers()) ppOf(hp);
  initSlots();
  resize();
  buildRound();
  setPhase('lobby');
  raf = requestAnimationFrame(frame);

  // 測試用掛勾
  window.__row = { R, players, requestStart, pickLevel, toLobby, showResults };

  return {
    onJoin,
    onLeave,
    onUpdate,
    onMessage,
    onKey,
    onEscape,
    canDrop: () => R.phase === 'lobby' || R.phase === 'results',
    destroy() {
      cancelAnimationFrame(raf);
      clearTimeout(ctTimer);
      for (const [t, ev, fn, opt] of listeners) t.removeEventListener(ev, fn, opt);
      delete window.__row;
    },
  };
}
