/* 打鐵舖 — 主畫面（電腦 / 電視）；由 GYRO PARTY 平台載入
 *
 * 側面的打鐵舖：左邊爐子、中間鐵砧（師傅站在後面）、玩家拿大鎚圍著鐵砧、右邊櫃台排著客人。
 * 下方節奏條：左半是師傅示範的小節，右半是大家照敲的小節。
 */
import './lang.js';
import { LEVELS, LEVEL_BY_ID, ITEMS } from './chart.js';
import { createSim, LAT, gradeOf } from './sim.js';
import * as ART from './art.js';

const { t: tr } = window.I18N;

let cssLoaded = false;
function loadCss() {
  if (cssLoaded) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./forge.css', import.meta.url).href;
  document.head.appendChild(l);
  cssLoaded = true;
}

const TEMPLATE = `
  <canvas class="fg-cv" id="fg-cv"></canvas>
  <div id="fg-lobby" class="layer lobby">
    <div class="lobby-left sheet">
      <h1 class="title"><span class="t1">FORGE</span><span class="t2" data-i18n="fg.t2"></span></h1>
      <p class="tagline" data-i18n="fg.tagline"></p>
      <div id="fg-join"></div>
      <ul class="fg-how">
        <li data-i18n-html="fg.how1"></li>
        <li data-i18n-html="fg.how2"></li>
        <li data-i18n-html="fg.how3"></li>
        <li data-i18n-html="fg.how4"></li>
        <li data-i18n-html="fg.how5"></li>
      </ul>
    </div>
    <div class="lobby-right sheet">
      <h2 data-i18n="hub.players"></h2>
      <div class="slots" id="fg-slots"></div>
      <h2 data-i18n="fg.levels"></h2>
      <div class="fg-levels" id="fg-levels"></div>
      <button id="fg-start" class="btn-primary" disabled></button>
      <div class="fg-row">
        <button id="fg-bot" class="btn-ghost"></button>
        <button id="fg-back" class="btn-ghost" data-i18n="fg.otherGame"></button>
      </div>
    </div>
  </div>
  <div id="fg-hud" class="layer hidden">
    <div class="fg-top">
      <div class="fg-panel fg-lv">
        <div class="fg-lvname" id="fg-lvname"></div>
        <div class="fg-coins"><span data-i18n="fg.coins"></span><b id="fg-coin">0</b><small id="fg-goal"></small></div>
        <div class="fg-cbar" id="fg-cbarw"><i id="fg-cbar"></i></div>
      </div>
      <div class="fg-combo" id="fg-combo"></div>
      <div class="fg-panel fg-ord" id="fg-ord">
        <div class="fg-oh"><span id="fg-ordn"></span><b id="fg-oname"></b></div>
        <div class="fg-orow"><span data-i18n="fg.quality"></span><b id="fg-qual">—</b></div>
        <div class="fg-crack" id="fg-crack"><span data-i18n="fg.crack"></span><div class="fg-crbar"><i id="fg-crbar"></i></div></div>
      </div>
    </div>
    <div class="fg-warn hidden" id="fg-warn"></div>
    <div class="fg-toasts" id="fg-toasts"></div>
  </div>
  <div id="fg-center" class="layer"></div>
  <div id="fg-results" class="layer hidden">
    <div class="results-box sheet fg-res">
      <h2 id="fg-res-title"></h2>
      <div class="fg-res-sub" id="fg-res-sub"></div>
      <div class="fg-stars" id="fg-stars"></div>
      <div class="fg-goals" id="fg-goals"></div>
      <div class="fg-res-stats" id="fg-res-stats"></div>
      <div class="fg-works" id="fg-works"></div>
      <div class="fg-res-players" id="fg-res-players"></div>
      <div class="res-btns">
        <button id="fg-next" class="btn-primary"></button>
        <button id="fg-again" class="btn-ghost" data-i18n="common.again"></button>
        <button id="fg-levels-btn" class="btn-ghost" data-i18n="fg.res.levels"></button>
        <button id="fg-hub2" class="btn-ghost" data-i18n="common.switchGame"></button>
      </div>
    </div>
  </div>
`;

const FONT = '"GP Round", "GP Round Ext", "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
const GRADE_COL = { S: '#ffd84d', A: '#7dff9e', B: '#7cc8ff', C: '#d9d2c4', D: '#c9925a', X: '#ff6b81' };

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
  const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
  const esc = (x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const colOf = (slot) => (api.colors[slot] ? api.colors[slot].hex : '#ffffff');
  const itemName = (id) => tr('fg.it.' + id);
  const font = (w, px) => `${w} ${px}px ${FONT}`;

  /* ------------------------------------------------------------------ */
  /* 畫布                                                                 */
  /* ------------------------------------------------------------------ */
  const cv = $('fg-cv');
  const g = cv.getContext('2d');
  let W = 1, H = 1, DPR = 1;
  const V = { s: 1, ox: 0, oy: 0, xA: 0, xB: ART.VW, yA: 0, yB: ART.VH };
  let bgCanvas = null, bgKey = '';
  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    cv.width = Math.max(1, Math.round(W * DPR));
    cv.height = Math.max(1, Math.round(H * DPR));
    V.s = Math.min(H / ART.VH, W / 1300);
    V.ox = (W - ART.VW * V.s) / 2;
    V.oy = (H - ART.VH * V.s) / 2;
    V.xA = -V.ox / V.s;
    V.xB = (W - V.ox) / V.s;
    V.yA = -V.oy / V.s;
    V.yB = (H - V.oy) / V.s;
    bgKey = '';
  }
  function ensureBg() {
    const key = `${R.def.sky}|${cv.width}x${cv.height}`;
    if (key === bgKey && bgCanvas) return;
    bgKey = key;
    bgCanvas = document.createElement('canvas');
    bgCanvas.width = cv.width;
    bgCanvas.height = cv.height;
    const b = bgCanvas.getContext('2d');
    b.setTransform(V.s * DPR, 0, 0, V.s * DPR, V.ox * DPR, V.oy * DPR);
    ART.drawBackground(b, R.def.sky, tr('fg.sign'), V.xA, V.xB, V.yA, V.yB);
  }
  function setV(sx = 0, sy = 0) {
    g.setTransform(V.s * DPR, 0, 0, V.s * DPR, V.ox * DPR + sx, V.oy * DPR + sy);
  }

  /* ------------------------------------------------------------------ */
  /* 狀態                                                                 */
  /* ------------------------------------------------------------------ */
  let best = {};
  try {
    best = JSON.parse(localStorage.getItem('gp-forge-best') || '{}') || {};
  } catch (e) {
    best = {};
  }
  const savedLv = localStorage.getItem('gp-forge-level');
  const R = {
    phase: 'lobby',
    phaseT: 0,
    levelId: LEVEL_BY_ID[savedLv] ? savedLv : LEVELS[0].id,
    def: LEVELS[0],
    sim: null,
    team: [],
    teamKey: '',
    audT: 0,
    lastPracT: -99,
    endT: 0,
    shake: 0,
    deliver: null,
    custs: [],
    goalHit: false,
    qres: {},
    masterTapT: -9,
    beatFlashT: -9,
    beatN: 0,
  };

  const players = [null, null, null, null];
  function ppOf(hp) {
    let p = players[hp.slot];
    if (!p || p.hub !== hp) {
      p = players[hp.slot] = { hub: hp, slot: hp.slot, has: !!hp.virtual, lastIn: 0, a: null, aT: 0, raise: 0.35, slamT: -9, cal: 0, judgeT: -9 };
    }
    return p;
  }
  const hubPlayers = () => api.players.filter(Boolean);
  const isActive = (hp) => hp && (hp.connected || hp.virtual);
  const activeHub = () => hubPlayers().filter(isActive);

  /* ------------------------------------------------------------------ */
  /* 建立一局（大廳是練習：只有拍子）                                        */
  /* ------------------------------------------------------------------ */
  const parts = [];
  const floats = [];
  const marks = []; // 練習的早晚記號
  function saveCal() {
    if (!R.sim) return;
    for (const c of Object.values(R.sim.S.crew)) {
      const p = players[c.slot];
      if (p && !c.bot) p.cal = c.cal;
    }
  }
  function buildRound(practice) {
    R.def = LEVEL_BY_ID[R.levelId] || LEVELS[0];
    saveCal();
    R.team = activeHub()
      .map((hp) => hp.slot)
      .sort((a, b) => a - b);
    R.teamKey = R.team.join(',');
    const crew = R.team.map((slot) => {
      const hp = api.players[slot];
      return { slot, bot: !!(hp && hp.virtual === 'bot'), cal: players[slot] ? players[slot].cal : 0 };
    });
    R.sim = createSim(R.def, crew, { practice, lead: practice ? 0 : 0.6 });
    R.audT = R.sim.S.clock;
    parts.length = floats.length = marks.length = 0;
    R.deliver = null;
    R.goalHit = false;
    R.qres = {};
    initCustomers();
    ensureBg();
    renderLevelCards();
    renderSlots();
    $('fg-lvname').textContent = `${R.def.icon} ${tr('fg.lv.' + R.def.id)}`;
  }
  function ensureCrew(hp) {
    if (R.sim.S.crew[hp.slot]) return;
    const p = ppOf(hp);
    R.sim.addCrew({ slot: hp.slot, bot: hp.virtual === 'bot', cal: p.cal });
  }

  /* ---------------- 客人 ---------------- */
  function initCustomers() {
    R.custs = R.def.items.map((it, i) => ({ i, kind: it.who, x: ART.CUST_X + 30 + i * 118, tx: 0, mood: 'wait', leave: false, leaveAt: 0, carry: null }));
  }
  function currentItemIdx() {
    const S = R.sim.S;
    if (S.practice) return 0;
    const b = R.sim.bar();
    if (b && b.item != null && b.k !== 'broke') return b.item;
    const k = S.items.findIndex((it) => !it.done);
    return k < 0 ? S.items.length - 1 : k;
  }
  function updateCustomers(dt, t) {
    let k = 0;
    for (const c of R.custs) {
      if (c.leave) c.tx = V.xB + 160;
      else {
        if (c.leaveAt && t >= c.leaveAt) c.leave = true;
        c.tx = ART.CUST_X + k * 118;
        k++;
      }
      c.x += (c.tx - c.x) * (1 - Math.exp(-dt * (c.leave ? 1.6 : 2.6)));
    }
  }

  /* ------------------------------------------------------------------ */
  /* 輸入                                                                 */
  /* ------------------------------------------------------------------ */
  function readInputs() {
    const S = R.sim.S;
    for (const hp of hubPlayers()) {
      const p = ppOf(hp);
      if (R.phase === 'countdown' || R.phase === 'playing') ensureCrew(hp);
      if (!S.crew[hp.slot]) continue;
      const act = hp.virtual ? true : !!hp.connected && now() - p.lastIn < 4;
      R.sim.setActive(hp.slot, act);
    }
    for (const k of Object.keys(S.crew)) if (!api.players[k]) R.sim.removeCrew(+k);
  }
  const canHit = () => R.phase === 'lobby' || R.phase === 'countdown' || R.phase === 'playing';

  /* ------------------------------------------------------------------ */
  /* 音效（全部合成；拍子提早排好，聽起來才會準）                              */
  /* ------------------------------------------------------------------ */
  const syn = SFX.synth;
  const lastSnd = {};
  function snd(k, gap = 0.06) {
    if (!syn.ready()) return false;
    const t = now();
    if (lastSnd[k] && t - lastSnd[k] < gap) return false;
    lastSnd[k] = t;
    return true;
  }
  const PROG = [0, -4, 3, -2]; // i – VI – III – VII
  const S_ = {
    kick(d, k = 1) {
      syn.tone(120, 0.28, { type: 'sine', gain: 0.42 * k, to: 42, delay: d });
      syn.noise({ dur: 0.04, type: 'lowpass', freq: 900, gain: 0.12 * k, delay: d });
    },
    clap(d) {
      syn.noise({ dur: 0.14, type: 'bandpass', freq: 1700, q: 0.9, gain: 0.13, delay: d, attack: 0.003 });
    },
    hat(d, acc) {
      syn.noise({ dur: acc ? 0.06 : 0.035, type: 'highpass', freq: 7200, gain: acc ? 0.05 : 0.03, delay: d });
    },
    bass(f, d, len) {
      syn.tone(f, len, { type: 'triangle', gain: 0.17, delay: d, attack: 0.01 });
      syn.tone(f * 2, len * 0.6, { type: 'square', gain: 0.018, delay: d });
    },
    lead(f, d) {
      syn.tone(f, 0.16, { type: 'triangle', gain: 0.045, delay: d });
    },
    stab(f, d) {
      for (const m of [1, 1.19, 1.5]) syn.tone(f * m, 0.5, { type: 'sawtooth', gain: 0.018, delay: d, attack: 0.02 });
    },
    sticks(d, acc) {
      syn.tone(acc ? 2600 : 2200, 0.05, { type: 'square', gain: 0.06, delay: d });
      syn.noise({ dur: 0.03, type: 'highpass', freq: 4000, gain: 0.12, delay: d });
    },
    // 師傅的小鎚：叮！（重擊的示範比較低、比較響）
    tap(h, d) {
      const f = h ? 1650 : 2250;
      syn.tone(f, h ? 0.32 : 0.22, { type: 'triangle', gain: h ? 0.16 : 0.11, delay: d });
      syn.tone(f * 2.71, 0.12, { type: 'sine', gain: 0.04, delay: d });
      syn.noise({ dur: 0.03, type: 'highpass', freq: 5000, gain: h ? 0.14 : 0.08, delay: d });
      if (h) syn.tone(180, 0.12, { type: 'sine', gain: 0.18, to: 90, delay: d });
    },
    // 大鎚敲在鐵上：鏘！
    clang(heavy, q) {
      if (!snd('clang' + (heavy ? 'h' : 'l'), 0.04)) return;
      const f = heavy ? 820 : 1280;
      const p = 0.97 + Math.random() * 0.06;
      syn.tone(f * p, heavy ? 0.6 : 0.42, { type: 'sine', gain: heavy ? 0.2 : 0.15 });
      syn.tone(f * 2.76 * p, 0.3, { type: 'sine', gain: 0.07 });
      syn.tone(f * 5.4 * p, 0.16, { type: 'sine', gain: 0.035 });
      syn.noise({ dur: 0.06, type: 'bandpass', freq: 3200, q: 1.2, gain: heavy ? 0.3 : 0.18 });
      if (heavy) syn.tone(130, 0.22, { type: 'sine', gain: 0.32, to: 55 });
      if (q === 'p') syn.tone(2637, 0.12, { type: 'triangle', gain: 0.03, delay: 0.02 });
    },
    thunk() {
      if (!snd('thunk', 0.1)) return;
      syn.noise({ dur: 0.12, type: 'lowpass', freq: 600, gain: 0.25 });
      syn.tone(200, 0.1, { type: 'square', gain: 0.04, to: 120 });
    },
    hiss(d = 0, k = 1) {
      syn.noise({ dur: 1.4, type: 'highpass', freq: 2400, to: 6000, gain: 0.22 * k, attack: 0.02, delay: d });
      syn.noise({ dur: 0.5, type: 'lowpass', freq: 600, to: 200, gain: 0.2 * k, delay: d });
      syn.tone(1900, 0.5, { type: 'sine', gain: 0.03, to: 500, delay: d });
    },
    bellows() {
      if (!snd('bel', 0.5)) return;
      syn.noise({ dur: 0.7, type: 'lowpass', freq: 380, to: 1000, gain: 0.16, attack: 0.25 });
    },
    whoosh() {
      if (!snd('whoosh', 0.2)) return;
      syn.noise({ dur: 0.35, type: 'bandpass', freq: 600, to: 2400, q: 1.5, gain: 0.1, attack: 0.08 });
    },
    shatter() {
      if (!syn.ready()) return;
      for (let i = 0; i < 7; i++) syn.tone(1800 + Math.random() * 2400, 0.25, { type: 'triangle', gain: 0.05, delay: i * 0.035 });
      syn.noise({ dur: 0.5, type: 'highpass', freq: 2500, gain: 0.35 });
      syn.noise({ dur: 0.4, type: 'lowpass', freq: 700, to: 120, gain: 0.35 });
      [392, 330, 262].forEach((f, i) => syn.tone(f, 0.35, { type: 'square', gain: 0.05, delay: 0.25 + i * 0.14 }));
    },
    coins() {
      if (!syn.ready()) return;
      [1568, 2093, 2637, 3136].forEach((f, i) => syn.tone(f, 0.18, { type: 'triangle', gain: 0.08, delay: i * 0.06 }));
    },
    chime() {
      if (!snd('chime', 0.3)) return;
      [1046, 1318, 1568].forEach((f, i) => syn.tone(f, 0.25, { type: 'triangle', gain: 0.06, delay: i * 0.04 }));
    },
    crackle() {
      if (!syn.ready()) return;
      syn.noise({ dur: 0.03 + Math.random() * 0.04, type: 'bandpass', freq: 1500 + Math.random() * 2500, q: 2, gain: 0.03 + Math.random() * 0.03 });
    },
    cheer(k = 1) {
      if (!syn.ready()) return;
      for (let i = 0; i < 14; i++) syn.noise({ dur: 0.5 + Math.random() * 0.6, type: 'bandpass', freq: 1200 + Math.random() * 2200, q: 1.2, gain: 0.05 * k, delay: Math.random() * 1.6, attack: 0.08 });
    },
  };
  // 每個八分音符排一次：鼓、低音、（連擊高時）旋律
  function music(e, d) {
    const def = R.def;
    const bar = e.bar || 0;
    const root = def.key * Math.pow(2, PROG[bar % 4] / 12);
    const s = e.s;
    if (e.bk === 'count') {
      if (s % 2 === 0) S_.sticks(d, s === 0);
      return;
    }
    if (e.bk === 'practice') {
      if (s % 2 === 0) {
        S_.kick(d, s === 0 ? 0.9 : 0.55);
        S_.sticks(d, s === 0);
      }
      return;
    }
    if (e.bk === 'quench') {
      if (s % 2 === 0 && s < 6) {
        S_.kick(d, 0.6 + s * 0.08);
        S_.sticks(d, false);
      }
      if (s >= 4 && s < 6) S_.hat(d, true);
      if (s === 6) S_.kick(d, 1.1);
      return;
    }
    if (e.bk === 'outro') {
      if (s === 0) {
        S_.kick(d, 1.1);
        S_.stab(def.key * 2, d);
        S_.bass(def.key / 2, d, 1.6);
      }
      return;
    }
    // 一般的節奏
    if (s === 0 || s === 4) S_.kick(d);
    if (s === 2 || s === 6) S_.clap(d);
    S_.hat(d, s % 2 === 1);
    if (s === 0) S_.bass(root, d, 0.32);
    if (s === 3) S_.bass(root, d, 0.18);
    if (s === 4) S_.bass(root * 1.5, d, 0.3);
    if (s === 6) S_.bass(root * 2, d, 0.2);
    if (s === 0 && e.bk === 'intro') S_.stab(root * 2, d);
    const combo = R.sim.S.combo;
    if (combo >= 8 && (e.bk === 'call' || e.bk === 'resp')) S_.lead(root * 4 * [1, 1.19, 1.5, 2][s % 4], d);
  }
  function scheduleAudio() {
    const S = R.sim.S;
    const until = S.clock + 0.12;
    if (R.audT < S.clock) R.audT = S.clock;
    if (!syn.ready()) {
      R.audT = until;
      return;
    }
    const evs = R.sim.upcoming(R.audT, until);
    R.audT = until;
    const practiceOn = S.practice && S.clock - R.lastPracT < 6;
    for (const e of evs) {
      const d = Math.max(0, e.t - S.clock);
      if (e.k === 'step') {
        if (e.bk === 'practice' && !practiceOn) continue;
        music(e, d);
      } else if (e.k === 'tap') S_.tap(e.h, d);
    }
  }

  /* ------------------------------------------------------------------ */
  /* 粒子、飄字                                                           */
  /* ------------------------------------------------------------------ */
  function sparks(x, y, n, spd, life = 0.55) {
    for (let i = 0; i < n; i++) {
      if (parts.length > 900) parts.shift();
      const a = -Math.PI / 2 + rand(-1.35, 1.35);
      const v = spd * rand(0.35, 1);
      parts.push({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * rand(0.5, 1.2), max: life });
    }
  }
  function steam(x, y, n, k = 1) {
    for (let i = 0; i < n; i++) {
      if (parts.length > 900) parts.shift();
      parts.push({ k: 'steam', x: x + rand(-36, 36), y: y + rand(-6, 6), vx: rand(-40, 40), vy: -rand(60, 170) * k, life: rand(0.9, 1.7), max: 1.7, sz: rand(10, 22) });
    }
  }
  function shards(x, y) {
    for (let i = 0; i < 18; i++) {
      parts.push({ k: 'shard', x, y, vx: rand(-420, 420), vy: rand(-620, -150), life: rand(0.9, 1.4), max: 1.4, rot: rand(0, 6), vr: rand(-12, 12), sz: rand(8, 18) });
    }
    for (let i = 0; i < 14; i++) parts.push({ k: 'steam', x: x + rand(-30, 30), y, vx: rand(-60, 60), vy: -rand(30, 90), life: rand(0.6, 1.1), max: 1.1, sz: rand(12, 26), dust: true });
  }
  function coins(x, y, n) {
    for (let i = 0; i < n; i++) parts.push({ k: 'coin', x: x + rand(-20, 20), y, vx: rand(-160, 160), vy: rand(-520, -300), life: rand(0.9, 1.3), max: 1.3, rot: rand(0, 6) });
  }
  function ember() {
    parts.push({ k: 'ember', x: ART.MOUTH.x + rand(-60, 60), y: ART.MOUTH.y + rand(-10, 30), vx: rand(-14, 14), vy: -rand(40, 90), life: rand(1.6, 3), max: 3, ph: rand(0, 6) });
  }
  function floatText(x, y, text, col, size = 30, life = 1, vy = -50) {
    floats.push({ x, y, text, col, size, life, max: life, vy });
    if (floats.length > 24) floats.shift();
  }
  function stepParticles(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        parts.splice(i, 1);
        continue;
      }
      if (p.k === 'spark') {
        p.vy += 1500 * dt;
        p.vx *= 1 - dt * 1.2;
      } else if (p.k === 'steam') {
        p.vx *= 1 - dt * 1.5;
        p.vy *= 1 - dt * 0.8;
        p.sz += dt * 34;
      } else if (p.k === 'shard' || p.k === 'coin') {
        p.vy += 1500 * dt;
        p.rot += (p.vr || 8) * dt;
        if (p.y > ART.FLOOR + 10 && p.vy > 0) {
          p.vy *= -0.35;
          p.vx *= 0.6;
        }
      } else if (p.k === 'ember') {
        p.vx += Math.sin(p.life * 3 + p.ph) * 20 * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life -= dt;
      f.y += f.vy * dt;
      if (f.life <= 0) floats.splice(i, 1);
    }
    const cl = R.sim.S.clock;
    while (marks.length && cl - marks[0].t > 3) marks.shift();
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
  const spot = (slot) => ART.SPOTS[slot] || ART.SPOTS[0];
  // 飄字的位置：前後排錯開，旁邊的人的字才不會疊在一起
  const FLOAT_AT = [
    { dx: 30, dy: 0 },
    { dx: -30, dy: 0 },
    { dx: -60, dy: -46 },
    { dx: 60, dy: -46 },
  ];
  const headY = (slot) => spot(slot).y - 222 * spot(slot).sc + (FLOAT_AT[slot] || FLOAT_AT[0]).dy;
  const headX = (slot) => spot(slot).x + (FLOAT_AT[slot] || FLOAT_AT[0]).dx;
  function onBar(e) {
    const S = R.sim.S;
    const b = S.bars[e.i];
    if (R.phase === 'countdown' && e.bk !== 'count') setPhase('playing');
    if (e.bk === 'intro') {
      S_.bellows();
      S_.whoosh();
      const it = R.def.items[e.item];
      if (it && it.bpm && it.bpm !== R.def.bpm) {
        center(tr('fg.fast'), 'gold', 1600);
        toast(tr('fg.fast'), '#ffc83d', '🔥');
      }
    } else if (e.bk === 'quench') {
      R.qres = {};
    } else if (e.bk === 'outro') {
      center(tr('fg.closing'), 'gold', 1600);
    }
    sendBar(b, e);
  }
  function barMsg(b, e, slot) {
    const S = R.sim.S;
    const item = b && b.item != null ? S.items[b.item] : null;
    const msg = { t: 'bar', k: b ? b.k : '', it: item ? item.id : '', i: b && b.item != null ? b.item : -1, ph: b && b.ph != null ? b.ph : -1, P: item ? item.P : 0, dur: b ? b.dur : 0, blind: b && b.blind ? 1 : 0, el: e ? 0 : b ? Math.max(0, S.clock - b.t0) : 0 };
    if (b && (b.k === 'call' || b.k === 'resp') && b.phrase) {
      msg.notes = b.phrase.notes.filter((nt) => nt.owners.includes(slot)).map((nt) => [nt.pos, nt.h ? 1 : 0]);
    }
    return msg;
  }
  function sendBar(b, e) {
    for (const hp of hubPlayers()) if (!hp.virtual) api.send(hp, barMsg(b, e, hp.slot));
  }
  function handleEvents() {
    const S = R.sim.S;
    for (const e of S.events) {
      switch (e.k) {
        case 'beat':
          R.beatFlashT = S.clock;
          R.beatN = e.n;
          if (e.bk === 'count' && R.phase === 'countdown') center(e.n < 3 ? String(3 - e.n) : tr('fg.go'), e.n < 3 ? '' : 'good', 480);
          if (e.bk === 'quench' && e.n < 3) floatText(ART.ANVIL.x, ART.ANVIL.top - 120, String(3 - e.n), '#9fe8ff', 64, 0.5, -30);
          if (e.bk !== 'practice' || S.clock - R.lastPracT < 6) phones({ t: 'b', n: e.n, k: e.bk });
          break;
        case 'bar':
          onBar(e);
          break;
        case 'tap': {
          R.masterTapT = S.clock;
          sparks(ART.ANVIL.x + 22, ART.ANVIL.top - 4, e.h ? 7 : 4, e.h ? 320 : 220, 0.35);
          for (const s of e.owners) sendTo(s, { t: 'v', h: e.h ? 1 : 0 });
          break;
        }
        case 'strike': {
          const p = players[e.slot];
          if (p) {
            p.slamT = now();
            if (!p.has) {
              p.has = true;
              renderSlots();
            }
          }
          const sp = spot(e.slot);
          sparks(sp.tx, sp.ty, e.heavy ? 26 : 12, e.heavy ? 720 : 470);
          if (e.heavy) R.shake = Math.max(R.shake, 0.35);
          S_.clang(e.heavy);
          if (S.practice) R.lastPracT = S.clock;
          break;
        }
        case 'pjudge': {
          marks.push({ slot: e.slot, off: e.off, t: S.clock, q: e.q });
          floatText(headX(e.slot), headY(e.slot), tr('fg.q.' + e.q), e.q === 'p' ? '#ffd84d' : e.q === 'g' ? '#9dffc4' : '#ffffff', 26, 0.7);
          sendTo(e.slot, { t: 'h', q: e.q, f: e.heavy ? 'H' : 'L', off: Math.round(e.off * 1000) });
          break;
        }
        case 'judge': {
          const p = players[e.slot];
          if (p) p.judgeT = now();
          const col = e.q === 'p' ? '#ffd84d' : e.q === 'g' ? '#9dffc4' : e.q === 'b' ? '#ffffff' : '#ff8fa3';
          let txt = tr('fg.q.' + e.q);
          if (e.f && e.q !== 'm') txt += ' · ' + tr('fg.f.' + e.f);
          floatText(headX(e.slot), headY(e.slot), txt, e.f === 'w' || e.f === 's' ? '#ffb070' : col, e.q === 'p' ? 30 : 25, 0.8);
          sendTo(e.slot, { t: 'h', q: e.q, f: e.f });
          if (e.q === 'm') S_.thunk();
          if (e.f === 'w') setWarn('fg.w.weak', 'warn');
          if (e.combo > 0 && e.combo % 10 === 0) {
            floatText(ART.ANVIL.x, ART.ANVIL.top - 150, tr('fg.combo', { n: e.combo }), '#ffd84d', 40, 1.1);
            phones({ t: 'ev', k: 'combo', n: e.combo });
          }
          break;
        }
        case 'extra': {
          floatText(headX(e.slot), headY(e.slot), tr(e.call ? 'fg.q.xc' : 'fg.q.x'), '#ff8fa3', 24, 0.9);
          sendTo(e.slot, { t: 'h', q: 'x', c: e.call ? 1 : 0 });
          setWarn(e.call ? 'fg.w.early' : 'fg.w.extra', 'bad');
          break;
        }
        case 'phrase':
          if (e.clean) {
            floatText(ART.ANVIL.x, ART.ANVIL.top - 170, tr('fg.clean'), '#ffd84d', 44, 1.1, -40);
            S_.chime();
          }
          break;
        case 'comboBreak':
          floatText(ART.ANVIL.x, ART.ANVIL.top - 140, `× ${e.n}`, '#ff8fa3', 28, 0.8);
          break;
        case 'break': {
          shards(ART.ANVIL.x, ART.ANVIL.top - 8);
          S_.shatter();
          R.shake = 1;
          center(tr('fg.broke'), 'bad', 1300);
          toast(`${ITEMS[S.items[e.i].id].icon} ${itemName(S.items[e.i].id)} · ${tr('fg.brokeSub')}`, '#ff6b81', '💔');
          const c = R.custs[e.i];
          if (c) {
            c.mood = 'angry';
            c.leaveAt = now() + 1.3;
          }
          phones({ t: 'ev', k: 'break' });
          break;
        }
        case 'dunk':
          R.qres[e.slot] = e.q;
          if (e.q !== 'e') floatText(headX(e.slot), headY(e.slot), tr('fg.dk.' + e.q), e.q === 'm' ? '#ff8fa3' : '#9fe8ff', 26, 0.9);
          sendTo(e.slot, { t: 'h', q: 'dk', r: e.q });
          break;
        case 'quench':
          steam(ART.BARREL.x, ART.BARREL.top, 10 + Math.round(e.score * 14), 1.2);
          break;
        case 'item': {
          const it = S.items[e.i];
          R.deliver = { id: it.id, i: e.i, grade: e.grade, coins: e.coins, t: 0 };
          steam(ART.BARREL.x, ART.BARREL.top, 10);
          const c = R.custs[e.i];
          if (c) {
            c.mood = e.grade === 'D' ? 'wait' : 'happy';
            c.leaveAt = now() + 2;
          }
          toast(`${ITEMS[it.id].icon} ${itemName(it.id)} · ${e.grade} · +${e.coins}`, GRADE_COL[e.grade], '💰');
          phones({ t: 'ev', k: 'item', g: e.grade, c: e.coins });
          if (!R.goalHit && S.coins >= S.target) {
            R.goalHit = true;
            setTimeout(() => {
              if (R.phase === 'playing') {
                toast(tr('fg.goalHit'), '#ffd84d', '🎯');
                SFX.fanfare();
              }
            }, 700);
            phones({ t: 'ev', k: 'goal' });
          }
          break;
        }
        default:
          break;
      }
    }
    S.events.length = 0;
  }

  /* ------------------------------------------------------------------ */
  /* 動畫：每個人的大鎚、師傅、作品的位置                                      */
  /* ------------------------------------------------------------------ */
  function updateAnim(dt) {
    const S = R.sim.S;
    const t = now();
    for (const hp of hubPlayers()) {
      const p = ppOf(hp);
      let target = 0.35;
      if (p.a != null && t - p.aT < 0.6) target = clamp((25 - p.a) / 70, 0, 1);
      else if (hp.virtual === 'bot') {
        const c = S.crew[hp.slot];
        const nh = c ? c.q.find((e) => e.k === 'hit') : null;
        const nx = nh ? nh.t - S.clock : 9;
        if (nx < 0.32) target = clamp(1 - nx / 0.32, 0, 1) * 0.6 + 0.4;
      }
      const since = t - p.slamT;
      if (since < 0.1) p.raise = 0;
      else p.raise += (target - p.raise) * (1 - Math.exp(-dt * (since < 0.3 ? 9 : 16)));
    }
    if (R.deliver) R.deliver.t += dt;
    R.shake = Math.max(0, R.shake - dt * 2.5);
  }
  // 師傅的小鎚：下一下快到了就舉起來
  function masterRaise() {
    const S = R.sim.S;
    let dtn = 9;
    for (const ph of S.phrases) {
      if (ph.cancel) continue;
      for (const nt of ph.notes) if (nt.tc >= S.clock - 0.02) dtn = Math.min(dtn, nt.tc - S.clock);
    }
    if (dtn < 0.26) return Math.sin(Math.PI * clamp(1 - dtn / 0.26, 0, 1));
    const since = S.clock - R.masterTapT;
    return since < 0.15 ? 0 : 0.25;
  }
  // 作品現在在哪裡、長怎樣
  function pieceNow() {
    const S = R.sim.S;
    const anvil = { x: ART.ANVIL.x - 8, y: ART.ANVIL.top - 5 };
    if (S.practice) return { id: R.def.items[0].it, p: 0.15, heat: 0.75 + Math.sin(now() * 2) * 0.08, mode: 'flat', ...anvil };
    const b = R.sim.bar();
    if (!b || b.item == null || b.k === 'broke') return null;
    const item = S.items[b.item];
    if (item.broken) return null;
    const f = clamp((S.clock - b.t0) / b.dur, 0, 1);
    if (b.k === 'intro') {
      const k = ease(clamp(f / 0.55, 0, 1));
      if (k >= 1) return { id: item.id, p: 0, heat: 1, mode: 'flat', ...anvil };
      return { id: item.id, p: 0, heat: 1, mode: 'held', sc: 0.55, rot: k * 6.3, x: lerp(ART.MOUTH.x, anvil.x, k), y: lerp(ART.MOUTH.y, anvil.y, k) - Math.sin(k * Math.PI) * 220 };
    }
    if (b.k === 'call' || b.k === 'resp') {
      const ph = b.phrase;
      const hf = ph ? clamp((S.clock - ph.callT0) / (b.dur * 2), 0, 1) : 0;
      return { id: item.id, p: R.sim.progress().p, heat: 1 - 0.62 * hf, mode: 'flat', ...anvil };
    }
    if (b.k === 'quench') {
      if (f < 0.72) return { id: item.id, p: 1, heat: 0.55 + Math.sin(S.clock * 12) * 0.08, mode: 'flat', ...anvil };
      const k = clamp((f - 0.72) / 0.06, 0, 1);
      if (k < 1) {
        return { id: item.id, p: 1, heat: 0.5, mode: 'held', sc: 0.6, rot: -k * 1.4, x: lerp(anvil.x, ART.BARREL.x, k), y: lerp(anvil.y, ART.BARREL.top - 40, k) - Math.sin(k * Math.PI) * 120 };
      }
      const k2 = clamp((f - 0.78) / 0.05, 0, 1);
      return { id: item.id, p: 1, heat: 0.4 * (1 - k2), mode: 'held', sc: 0.6, rot: -1.4 - k2 * 0.17, x: ART.BARREL.x, y: ART.BARREL.top - 40 + k2 * 90, inBarrel: true };
    }
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* 畫面                                                                 */
  /* ------------------------------------------------------------------ */
  function render(t) {
    const S = R.sim.S;
    const sx = R.shake > 0 ? (Math.random() - 0.5) * R.shake * 16 * DPR : 0;
    const sy = R.shake > 0 ? (Math.random() - 0.5) * R.shake * 16 * DPR : 0;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    ensureBg();
    g.drawImage(bgCanvas, sx, sy);
    setV(sx, sy);
    const flick = 0.85 + Math.sin(t * 9) * 0.06 + Math.sin(t * 23) * 0.04;
    ART.drawFire(g, t, flick);

    // 客人（櫃台後面）
    g.save();
    g.beginPath();
    g.rect(ART.WINDOW.x0, ART.WINDOW.y0 + 30, V.xB - ART.WINDOW.x0 + 40, ART.COUNTER_Y + 30 - ART.WINDOW.y0);
    g.clip();
    const cur = currentItemIdx();
    const vis = R.custs.filter((c) => c.x < V.xB + 120).sort((a, b) => b.x - a.x);
    for (const c of vis) {
      const front = Math.abs(c.x - ART.CUST_X) < 40 && !c.leave;
      const walking = Math.abs(c.tx - c.x) > 3;
      const yy = ART.COUNTER_Y + 14 + (walking ? -Math.abs(Math.sin(t * 9 + c.i)) * 6 : 0);
      ART.drawCustomer(g, c.kind, c.x, yy - (front ? 0 : 10), front ? 1 : 0.85, t + c.i, c.mood);
      if (c.leave && c.carry) ART.drawItemIcon(g, c.carry, c.x - 30, yy - 70, 70);
    }
    g.restore();
    ART.drawCounter(g, V.xB);
    drawDelivery(t);
    drawBubble(cur, t);

    // 後排、師傅、鐵砧、作品、水桶、前排
    const pc = pieceNow();
    drawStrikers([2, 3], t);
    const hold = pc && pc.mode === 'flat' ? { x: pc.x - 40, y: pc.y } : null;
    ART.drawMaster(g, { x: ART.MASTER.x, y: ART.MASTER.y, sc: ART.MASTER.sc, t, raise: R.phase === 'lobby' ? 0.3 : masterRaise(), hold, tap: { x: ART.ANVIL.x + 26, y: ART.ANVIL.top - 6 } });
    ART.drawAnvil(g);
    if (pc && !pc.inBarrel) ART.drawPiece(g, pc.x, pc.y, pc.id, pc.p, pc.heat, pc.mode, pc.sc || 1, pc.rot || 0);
    if (pc && pc.inBarrel) {
      g.save();
      g.beginPath();
      g.rect(ART.BARREL.x - 200, 0, 400, ART.BARREL.top + 2);
      g.clip();
      ART.drawPiece(g, pc.x, pc.y, pc.id, pc.p, pc.heat, pc.mode, pc.sc || 1, pc.rot || 0);
      g.restore();
    }
    ART.drawBarrel(g, t, pc && pc.inBarrel ? 1 : 0);
    drawStrikers([0, 1], t);

    // 粒子
    g.globalCompositeOperation = 'lighter';
    for (const p of parts) {
      const a = clamp(p.life / p.max, 0, 1);
      if (p.k === 'spark') {
        g.strokeStyle = a > 0.5 ? `rgba(255,230,150,${a})` : `rgba(255,140,50,${a * 1.6})`;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025);
        g.stroke();
      } else if (p.k === 'ember') {
        g.fillStyle = `rgba(255,${120 + 80 * a | 0},40,${a * 0.9})`;
        g.beginPath();
        g.arc(p.x, p.y, 2.4, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalCompositeOperation = 'source-over';
    for (const p of parts) {
      const a = clamp(p.life / p.max, 0, 1);
      if (p.k === 'steam') {
        g.fillStyle = p.dust ? `rgba(90,80,70,${a * 0.35})` : `rgba(240,245,250,${a * 0.42})`;
        g.beginPath();
        g.arc(p.x, p.y, p.sz, 0, Math.PI * 2);
        g.fill();
      } else if (p.k === 'shard') {
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.fillStyle = `rgba(255,140,60,${a})`;
        g.beginPath();
        g.moveTo(-p.sz / 2, -p.sz / 3);
        g.lineTo(p.sz / 2, 0);
        g.lineTo(-p.sz / 4, p.sz / 2);
        g.fill();
        g.restore();
      } else if (p.k === 'coin') {
        g.save();
        g.translate(p.x, p.y);
        g.scale(Math.cos(p.rot), 1);
        g.globalAlpha = a;
        g.fillStyle = '#ffd84d';
        g.beginPath();
        g.arc(0, 0, 11, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#b8862a';
        g.lineWidth = 3;
        g.stroke();
        g.restore();
      }
    }
    g.globalAlpha = 1;

    // 光：爐火、熱鐵
    g.globalCompositeOperation = 'lighter';
    const fl = g.createRadialGradient(ART.MOUTH.x, ART.MOUTH.y, 20, ART.MOUTH.x, ART.MOUTH.y, 560);
    fl.addColorStop(0, `rgba(255,130,40,${0.26 * flick})`);
    fl.addColorStop(1, 'rgba(255,90,20,0)');
    g.fillStyle = fl;
    g.fillRect(V.xA, V.yA, 900, V.yB - V.yA);
    if (pc && pc.heat > 0.1) {
      const hl = g.createRadialGradient(pc.x, pc.y, 10, pc.x, pc.y, 330);
      hl.addColorStop(0, `rgba(255,150,50,${0.22 * pc.heat})`);
      hl.addColorStop(1, 'rgba(255,100,30,0)');
      g.fillStyle = hl;
      g.fillRect(pc.x - 340, pc.y - 340, 680, 680);
    }
    g.globalCompositeOperation = 'source-over';
    if (R.def.sky === 'night') {
      g.fillStyle = 'rgba(8,12,40,0.22)';
      g.fillRect(V.xA, V.yA, V.xB - V.xA, V.yB - V.yA);
    }
    const vg = g.createRadialGradient(800, 430, 380, 800, 450, 1100);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = vg;
    g.fillRect(V.xA, V.yA, V.xB - V.xA, V.yB - V.yA);

    drawTags();
    for (const f of floats) {
      const k = f.life / f.max;
      g.globalAlpha = clamp(k * 2.2, 0, 1);
      g.font = font(900, Math.round(f.size * (1.2 - k * 0.2)));
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 6;
      g.strokeStyle = 'rgba(0,0,0,0.65)';
      g.strokeText(f.text, f.x, f.y);
      g.fillStyle = f.col;
      g.fillText(f.text, f.x, f.y);
    }
    g.globalAlpha = 1;
    if (R.phase !== 'results') drawRhythm();
  }

  function drawStrikers(slots, t) {
    const S = R.sim.S;
    for (const slot of slots) {
      const hp = api.players[slot];
      if (!hp || !S.crew[slot]) continue;
      const p = ppOf(hp);
      const sp = ART.SPOTS[slot];
      g.globalAlpha = S.crew[slot].active ? 1 : 0.45;
      ART.drawStriker(g, { ...sp, color: hp.col.hex, raise: p.raise, t, bot: hp.virtual === 'bot', hair: ['#3a2618', '#1d1d1d', '#6a4426', '#2a1a10'][slot] });
      g.globalAlpha = 1;
    }
  }
  function drawTags() {
    const S = R.sim.S;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const hp of hubPlayers()) {
      if (!S.crew[hp.slot]) continue;
      const sp = ART.SPOTS[hp.slot];
      const txt = `P${hp.slot + 1} ${hp.name}`;
      g.font = font(900, 19);
      const w = g.measureText(txt).width + 22;
      const y = sp.y + 22 * sp.sc;
      g.fillStyle = 'rgba(0,0,0,0.6)';
      g.beginPath();
      g.roundRect(sp.x - w / 2, y - 14, w, 28, 14);
      g.fill();
      g.strokeStyle = colOf(hp.slot);
      g.lineWidth = 2.5;
      g.stroke();
      g.fillStyle = colOf(hp.slot);
      g.fillText(txt, sp.x, y + 1);
    }
  }
  // 交貨：成品從水桶飛到客人面前
  function drawDelivery(t) {
    const d = R.deliver;
    if (!d) return;
    const k = clamp(d.t / 0.6, 0, 1);
    const c = R.custs[d.i];
    const tx = (c ? c.x : ART.CUST_X) - 40, ty = ART.COUNTER_Y - 30;
    if (k < 1) {
      const x = lerp(ART.BARREL.x, tx, ease(k)), y = lerp(ART.BARREL.top - 40, ty, k) - Math.sin(k * Math.PI) * 200;
      ART.drawItemIcon(g, d.id, x, y, 90);
      return;
    }
    if (!d.paid) {
      d.paid = true;
      coins(tx, ty - 20, 8 + Math.round(d.coins / 60));
      floatText(tx, ty - 120, tr('fg.paid', { n: d.coins }), '#ffd84d', 40, 1.4, -40);
      S_.coins();
      if (c) c.carry = d.id;
    }
    if (d.t < 2.2 && !(c && c.leave)) {
      ART.drawItemIcon(g, d.id, tx, ty, 90);
      // 品質章
      const gk = clamp((d.t - 0.6) / 0.25, 0, 1);
      g.save();
      g.translate(tx + 50, ty - 50);
      g.rotate(-0.25);
      g.scale(2 - gk, 2 - gk);
      g.globalAlpha = gk;
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.beginPath();
      g.arc(0, 0, 30, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = GRADE_COL[d.grade];
      g.lineWidth = 5;
      g.stroke();
      g.fillStyle = GRADE_COL[d.grade];
      g.font = '900 38px "GP Display", "Arial Black", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(d.grade, 0, 2);
      g.restore();
    }
  }
  // 客人頭上的訂單泡泡
  function drawBubble(idx, t) {
    const S = R.sim.S;
    if (R.phase === 'results' || R.phase === 'ending') return;
    const c = R.custs[idx];
    if (!c || c.leave || c.mood !== 'wait' || Math.abs(c.x - ART.CUST_X) > 60) return;
    const it = S.practice ? null : S.items[idx];
    const id = it ? it.id : R.def.items[0].it;
    const x = c.x - 6, y = 296 + Math.sin(t * 2) * 4;
    g.fillStyle = 'rgba(255,250,240,0.95)';
    g.beginPath();
    g.roundRect(x - 100, y - 70, 200, 128, 22);
    g.fill();
    g.beginPath();
    g.moveTo(x - 14, y + 56);
    g.lineTo(x + 4, y + 84);
    g.lineTo(x + 18, y + 56);
    g.fill();
    ART.drawItemIcon(g, id, x, y - 14, 118);
    const P = it ? it.P : R.def.items[0].pats.length;
    const done = it ? it.phDone : 0;
    for (let i = 0; i < P; i++) {
      g.fillStyle = i < done ? '#ff8a2a' : 'rgba(0,0,0,0.18)';
      g.beginPath();
      g.arc(x + (i - (P - 1) / 2) * 22, y + 40, 7, 0, Math.PI * 2);
      g.fill();
    }
  }

  /* ---------------- 節奏條 ---------------- */
  const PX = 330, PW = 940, PY = 708, PH = 168;
  function panel(border, x = PX, y = PY, w = PW, h = PH) {
    g.fillStyle = 'rgba(18,11,8,0.88)';
    g.beginPath();
    g.roundRect(x, y, w, h, 22);
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = border;
    g.stroke();
  }
  function text(s, x, y, size, col, align = 'center', w = 900) {
    g.font = font(w, size);
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillStyle = col;
    g.fillText(s, x, y);
  }
  function drawRhythm() {
    const S = R.sim.S;
    if (S.practice) {
      drawPractice();
      return;
    }
    const b = R.sim.bar();
    if (!b) return;
    const f = clamp((S.clock - b.t0) / b.dur, 0, 0.999);
    const bk = Math.floor(f * 4);
    switch (b.k) {
      case 'count': {
        panel('rgba(255,216,77,0.7)');
        const labels = ['3', '2', '1', '🔨'];
        for (let i = 0; i < 4; i++) beatBox(PX + 170 + i * 200, PY + PH / 2, labels[i], i === bk, i < bk, '#ffd84d');
        break;
      }
      case 'intro': {
        const it = S.items[b.item];
        panel('rgba(255,170,80,0.6)');
        ART.drawItemIcon(g, it.id, PX + 120, PY + PH / 2, 150);
        text(tr('fg.next'), PX + 240, PY + 38, 22, 'rgba(255,255,255,0.6)', 'left', 700);
        text(`${itemName(it.id)}`, PX + 240, PY + 82, 46, '#ffe2b0', 'left');
        text(`${tr('fg.forItem', { who: tr('fg.cu.' + it.who), it: itemName(it.id) })} · ${tr('fg.heats', { n: it.P })}`, PX + 240, PY + 128, 22, 'rgba(255,255,255,0.75)', 'left', 700);
        text(`💰 ${ITEMS[it.id].price}`, PX + PW - 40, PY + 84, 40, '#ffd84d', 'right');
        if (S.items.length) text(tr('fg.order', { i: b.item + 1, n: S.items.length }), PX + PW - 40, PY + 36, 20, 'rgba(255,255,255,0.55)', 'right', 700);
        break;
      }
      case 'call':
      case 'resp':
        drawPhrase(b, f);
        break;
      case 'quench': {
        panel('rgba(120,220,255,0.8)');
        text(tr('fg.quenchGet'), PX + 28, PY + 32, 22, '#bdefff', 'left');
        const labels = ['3', '2', '1', '💧'];
        for (let i = 0; i < 4; i++) beatBox(PX + 170 + i * 200, PY + PH / 2 + 4, i === 3 ? tr('fg.quench') : labels[i], i === bk, i < bk, '#7fd8ff', i === 3);
        // 誰插了
        const slots = Object.keys(S.crew).map(Number).sort((a, c) => a - c);
        slots.forEach((s, i) => {
          const r = R.qres[s];
          const x = PX + 770 + (i - (slots.length - 1) / 2) * 30, y = PY + PH - 10;
          g.fillStyle = r === 'p' || r === 'g' ? colOf(s) : 'rgba(255,255,255,0.15)';
          g.beginPath();
          g.arc(x, y, 9, 0, Math.PI * 2);
          g.fill();
          if (r === 'm') text('✕', x, y + 1, 16, '#ff6b81');
        });
        break;
      }
      case 'broke':
        panel('rgba(255,90,110,0.8)');
        text(tr('fg.broke'), PX + PW / 2, PY + 70, 54, '#ff8fa3');
        text(tr('fg.brokeSub'), PX + PW / 2, PY + 128, 24, 'rgba(255,255,255,0.75)', 'center', 700);
        break;
      case 'outro':
        panel('rgba(255,216,77,0.8)');
        text(tr('fg.closing'), PX + PW / 2, PY + 72, 54, '#ffd84d');
        text(`💰 ${S.coins} / ${S.target}`, PX + PW / 2, PY + 130, 30, S.coins >= S.target ? '#9dffc4' : '#ffffff');
        break;
      default:
        break;
    }
  }
  function beatBox(x, y, label, cur, past, col, big) {
    const w = big ? 190 : 150, h = 96;
    g.fillStyle = cur ? col : past ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.05)';
    g.beginPath();
    g.roundRect(x - w / 2, y - h / 2, w, h, 18);
    g.fill();
    g.strokeStyle = col;
    g.lineWidth = cur ? 4 : 2;
    g.stroke();
    text(label, x, y + 2, big ? 40 : 54, cur ? '#1a0f08' : past ? 'rgba(255,255,255,0.4)' : '#ffffff');
  }
  function drawPhrase(b, f) {
    const S = R.sim.S;
    const ph = b.phrase;
    if (!ph) return;
    const item = S.items[ph.item];
    const isCall = b.k === 'call';
    panel(isCall ? 'rgba(130,190,255,0.75)' : 'rgba(255,160,60,0.9)');
    text(isCall ? tr('fg.watch') : ph.blind ? tr('fg.remember') : tr('fg.yourTurn'), PX + 26, PY + 26, 24, isCall ? '#cfe6ff' : '#ffd08a', 'left');
    text(`${ITEMS[item.id].icon} ${itemName(item.id)} · ${tr('fg.heat', { i: ph.ph + 1, n: item.P })}`, PX + PW - 26, PY + 26, 20, 'rgba(255,255,255,0.6)', 'right', 700);
    const BW = 430, GAP = 34;
    const L = PX + (PW - (2 * BW + GAP)) / 2, RX = L + BW + GAP;
    const y = PY + 106;
    barFrame(L, y, BW, tr('fg.master'), isCall, '#8fc4ff');
    barFrame(RX, y, BW, tr('fg.you'), !isCall, '#ffb050');
    const xOf = (x0, pos) => x0 + 22 + (pos / 4) * (BW - 44);
    for (const nt of ph.notes) {
      const played = S.clock >= nt.tc;
      const sinceTap = S.clock - nt.tc;
      // 憑記憶的段落：師傅敲到才看得到，換你們敲的時候兩邊都藏起來
      if (!ph.blind || (isCall && played)) note(xOf(L, nt.pos), y, nt, played ? (isCall ? 1 : 0.5) : 0.25, played && sinceTap < 0.2 ? 1 + (0.2 - sinceTap) * 2 : 1, false, false);
      else if (!isCall) {
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.beginPath();
        g.arc(xOf(L, nt.pos), y, 13, 0, Math.PI * 2);
        g.fill();
        text('?', xOf(L, nt.pos), y + 1, 18, 'rgba(255,255,255,0.35)');
      }
      note(xOf(RX, nt.pos), y, nt, isCall ? 0.55 : 1, 1, true, ph.blind);
    }
    for (const e of ph.extras) {
      const x0 = e.call ? L : RX, t0 = e.call ? ph.callT0 : ph.respT0;
      const x = xOf(x0, (e.t - t0) / ph.beat);
      text('✕', x, y + 34, 20, colOf(e.slot));
    }
    // 播放線
    const hx = xOf(isCall ? L : RX, f * 4);
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 3;
    g.shadowColor = '#ffffff';
    g.shadowBlur = 10;
    g.beginPath();
    g.moveTo(hx, y - 42);
    g.lineTo(hx, y + 42);
    g.stroke();
    g.shadowBlur = 0;
  }
  function barFrame(x, y, w, label, active, col) {
    g.fillStyle = active ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.03)';
    g.beginPath();
    g.roundRect(x, y - 44, w, 88, 16);
    g.fill();
    if (active) {
      g.strokeStyle = col;
      g.lineWidth = 2;
      g.stroke();
    }
    for (let k = 0; k <= 7; k++) {
      const bx = x + 22 + (k / 8) * (w - 44);
      g.strokeStyle = k % 2 ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.22)';
      g.lineWidth = k % 2 ? 1 : 2;
      g.beginPath();
      g.moveTo(bx, y - (k % 2 ? 18 : 32));
      g.lineTo(bx, y + (k % 2 ? 18 : 32));
      g.stroke();
    }
    text(label, x + 14, y - 54, 16, active ? col : 'rgba(255,255,255,0.4)', 'left');
  }
  function note(x, y, nt, alpha, scale, resp, blind) {
    const own = nt.owners;
    const r = (nt.h ? 19 : 12) * scale;
    const res = resp ? own.map((s) => nt.res[s]) : [];
    const judged = resp && res.every(Boolean);
    const anyHit = resp && res.some((q) => q && q.q !== 'm' && q.q !== 'skip');
    g.globalAlpha = alpha;
    if (resp && blind && !res.some(Boolean)) {
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.beginPath();
      g.arc(x, y, 14, 0, Math.PI * 2);
      g.fill();
      text('?', x, y + 1, 20, 'rgba(255,255,255,0.6)');
      g.globalAlpha = 1;
      return;
    }
    if (nt.all) {
      g.fillStyle = '#ffd84d';
      g.beginPath();
      g.arc(x, y, r + 6, 0, Math.PI * 2);
      g.fill();
    }
    // 主人的顏色（多人的音符切成幾塊）
    const solid = !resp || anyHit;
    own.forEach((s, i) => {
      const a0 = -Math.PI / 2 + (i * Math.PI * 2) / own.length, a1 = a0 + (Math.PI * 2) / own.length;
      g.fillStyle = solid ? colOf(s) : 'rgba(10,6,4,0.85)';
      g.beginPath();
      g.moveTo(x, y);
      g.arc(x, y, r, a0, a1);
      g.closePath();
      g.fill();
      if (!solid) {
        g.strokeStyle = colOf(s);
        g.lineWidth = 4;
        g.beginPath();
        g.arc(x, y, r - 2, a0, a1);
        g.stroke();
      }
    });
    if (nt.h) {
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(x, y, r + 1, 0, Math.PI * 2);
      g.stroke();
    }
    if (judged && res.every((q) => q.q === 'p')) {
      g.strokeStyle = '#fff6c0';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(x, y, r + 10, 0, Math.PI * 2);
      g.stroke();
    }
    // 每個人的結果
    if (resp) {
      own.forEach((s, i) => {
        const q = nt.res[s];
        if (!q) return;
        const dx = x + (i - (own.length - 1) / 2) * 16, dy = y + r + 14;
        if (q.q === 'm') text('✕', dx, dy, 18, '#ff6b81');
        else if (q.q !== 'skip') {
          g.fillStyle = q.q === 'p' ? '#ffd84d' : q.q === 'g' ? '#9dffc4' : 'rgba(255,255,255,0.5)';
          g.beginPath();
          g.arc(dx, dy, q.f ? 4 : 6, 0, Math.PI * 2);
          g.fill();
          if (q.f) {
            g.strokeStyle = '#ffb070';
            g.lineWidth = 2;
            g.stroke();
          }
        }
      });
    }
    g.globalAlpha = 1;
  }
  // 大廳：跟著拍子敲，看看自己是早還是晚
  function drawPractice() {
    const S = R.sim.S;
    const x0 = 500, w = 600, y0 = 724, h = 140;
    panel('rgba(255,255,255,0.25)', x0, y0, w, h);
    text(tr('fg.practice'), x0 + 24, y0 + 28, 20, 'rgba(255,255,255,0.8)', 'left');
    const flash = clamp(1 - (S.clock - R.beatFlashT) / 0.25, 0, 1);
    for (let i = 0; i < 4; i++) {
      const on = i === R.beatN && S.clock - R.lastPracT < 6;
      g.fillStyle = on ? `rgba(255,216,77,${0.4 + flash * 0.6})` : 'rgba(255,255,255,0.12)';
      g.beginPath();
      g.arc(x0 + w - 130 + i * 30, y0 + 28, on ? 9 + flash * 3 : 8, 0, Math.PI * 2);
      g.fill();
    }
    const mx0 = x0 + 60, mx1 = x0 + w - 60, my = y0 + 88;
    const X = (off) => lerp(mx0, mx1, (clamp(off, -0.25, 0.25) + 0.25) / 0.5);
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fillRect(mx0, my - 24, mx1 - mx0, 48);
    g.fillStyle = 'rgba(157,255,196,0.16)';
    g.fillRect(X(-0.15), my - 24, X(0.15) - X(-0.15), 48);
    g.fillStyle = 'rgba(255,216,77,0.25)';
    g.fillRect(X(-0.075), my - 24, X(0.075) - X(-0.075), 48);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(X(0), my - 30);
    g.lineTo(X(0), my + 30);
    g.stroke();
    text(tr('fg.early'), mx0 - 10, my, 18, 'rgba(255,255,255,0.6)', 'right', 700);
    text(tr('fg.late'), mx1 + 10, my, 18, 'rgba(255,255,255,0.6)', 'left', 700);
    for (const m of marks) {
      const a = clamp(1 - (S.clock - m.t) / 3, 0, 1);
      g.globalAlpha = a;
      g.fillStyle = colOf(m.slot);
      g.fillRect(X(m.off) - 3, my - 20, 6, 40);
      g.globalAlpha = 1;
    }
  }

  /* ------------------------------------------------------------------ */
  /* HUD                                                                  */
  /* ------------------------------------------------------------------ */
  function updateHud() {
    const S = R.sim.S;
    $('fg-coin').textContent = S.coins;
    $('fg-goal').textContent = S.coins >= S.target ? tr('fg.goalHit') : tr('fg.goal', { n: S.target });
    $('fg-cbar').style.width = Math.round(clamp(S.coins / Math.max(1, S.target), 0, 1) * 100) + '%';
    $('fg-cbarw').classList.toggle('hit', S.coins >= S.target);
    const idx = currentItemIdx();
    const it = S.items[idx];
    if (it) {
      $('fg-ordn').textContent = tr('fg.order', { i: idx + 1, n: S.items.length });
      $('fg-oname').textContent = `${ITEMS[it.id].icon} ${itemName(it.id)}`;
      const q = it.done ? it.quality : it.n ? it.sum / it.n : null;
      const qEl = $('fg-qual');
      if (it.broken) {
        qEl.textContent = '✕';
        qEl.style.color = GRADE_COL.X;
      } else if (q == null) {
        qEl.textContent = '—';
        qEl.style.color = '';
      } else {
        const gr = gradeOf(q).g;
        qEl.textContent = `${gr} · ${Math.round(q * 100)}%`;
        qEl.style.color = GRADE_COL[gr];
      }
      $('fg-crbar').style.width = Math.round(it.crack) + '%';
      $('fg-crack').classList.toggle('danger', it.crack > 65 && !it.done);
      if (it.crack > 70 && !it.done) setWarn('fg.w.crack', 'bad');
    }
    const cb = $('fg-combo');
    const ct = S.combo >= 3 ? tr('fg.combo', { n: S.combo }) : '';
    if (cb.textContent !== ct) {
      cb.textContent = ct;
      cb.classList.remove('pop');
      void cb.offsetWidth;
      if (ct) cb.classList.add('pop');
    }
  }
  let warnTimer = 0, warnKey = '';
  function setWarn(key, cls) {
    const el = $('fg-warn');
    if (warnKey === key && !el.classList.contains('hidden')) {
      clearTimeout(warnTimer);
    } else {
      warnKey = key;
      el.className = 'fg-warn ' + cls;
      el.textContent = tr(key);
    }
    warnTimer = setTimeout(() => {
      el.classList.add('hidden');
      warnKey = '';
    }, 2400);
  }
  let ctTimer = 0;
  function center(html, cls = '', dur = 900) {
    const el = $('fg-center');
    el.innerHTML = `<div class="ct ${cls}">${esc(html)}</div>`;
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
  function toast(txt, col, icon) {
    const wrap = $('fg-toasts');
    const d = document.createElement('div');
    d.className = 'fg-toast';
    d.style.setProperty('--tc', col || '#fff');
    d.innerHTML = `<span class="ic">${icon || ''}</span><span></span>`;
    d.lastChild.textContent = txt;
    wrap.appendChild(d);
    while (wrap.children.length > 4) wrap.firstChild.remove();
    setTimeout(() => {
      d.classList.add('out');
      setTimeout(() => d.remove(), 400);
    }, 2800);
  }

  /* ------------------------------------------------------------------ */
  /* 手機                                                                 */
  /* ------------------------------------------------------------------ */
  function sendState(hp) {
    if (!hp || hp.virtual) return;
    api.send(hp, { t: 'state', phase: R.phase, lvl: R.levelId });
  }
  function sendAllState() {
    for (const hp of hubPlayers()) sendState(hp);
  }
  function sendTelemetry() {
    const S = R.sim.S;
    if (S.practice) return;
    const it = S.items[currentItemIdx()];
    phones({ t: 'tel', cb: S.combo, cr: it ? Math.round(it.crack) : 0, q: it && it.n ? Math.round((it.sum / it.n) * 100) : -1, co: S.coins, tg: S.target, it: it ? it.id : '' });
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
      buildRound(true);
      sendAllState();
    }
  }

  function onMessage(hp, m) {
    const p = ppOf(hp);
    switch (m.t) {
      case 'sync':
        sendState(hp);
        if (R.sim && !R.sim.S.practice) api.send(hp, barMsg(R.sim.bar(), null, hp.slot));
        break;
      case 'k': {
        p.lastIn = now();
        const a = +m.a;
        if (isFinite(a)) {
          p.a = clamp(a, -90, 90);
          p.aT = now();
        }
        break;
      }
      case 'hit': {
        p.lastIn = now();
        const s = clamp(+m.s || 0, 0, 5);
        if (R.sim && R.sim.S.crew[hp.slot] && canHit()) R.sim.strike(hp.slot, s, LAT);
        break;
      }
      case 'dk':
        p.lastIn = now();
        if (R.sim && R.phase === 'playing') R.sim.dunk(hp.slot, LAT);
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
    const wrap = $('fg-slots');
    for (let i = 0; i < 4; i++) {
      const d = document.createElement('div');
      d.className = 'slot';
      d.style.setProperty('--c', api.colors[i].hex);
      d.innerHTML = `<button class="kick" title="${tr('hub.kick')}">✕</button><div class="pn">P${i + 1}</div><div class="nm"></div><div class="st"></div>`;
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
              ? tr('fg.keys')
              : p && p.has
                ? '✔ ' + tr('fg.hitOk')
                : tr('fg.hitWait');
    }
    const n = activeHub().length;
    const b = $('fg-start');
    b.disabled = n === 0;
    b.textContent = n ? tr('fg.startN', { n }) : tr('fg.waiting');
    $('fg-bot').textContent = tr('fg.addBot') + ' (B)';
    $('fg-bot').disabled = hubPlayers().length >= 4;
  }
  function renderLevelCards() {
    const wrap = $('fg-levels');
    wrap.innerHTML = '';
    LEVELS.forEach((L, i) => {
      const b = document.createElement('button');
      b.className = 'fg-lvc' + (L.id === R.levelId ? ' on' : '');
      const bs = best[L.id];
      const stars = bs ? '★'.repeat(bs.stars) + '☆'.repeat(3 - bs.stars) : '☆☆☆';
      const feats = L.items.map((it) => ITEMS[it.it].icon).join('') + ` · ♩=${L.bpm}`;
      b.innerHTML = `<span class="k">${i + 1}</span><span class="ic">${L.icon}</span><span class="tx"><b></b><small></small><em>${feats}</em></span><span class="st${bs ? ' got' : ''}">${stars}</span>`;
      b.querySelector('b').textContent = tr('fg.lv.' + L.id);
      b.querySelector('small').textContent = tr('fg.lvd.' + L.id);
      b.onclick = () => pickLevel(L.id);
      wrap.appendChild(b);
    });
  }
  function pickLevel(id) {
    if (!LEVEL_BY_ID[id] || R.phase !== 'lobby') return;
    R.levelId = id;
    localStorage.setItem('gp-forge-level', id);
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
    $('fg-lobby').classList.toggle('hidden', ph !== 'lobby');
    $('fg-hud').classList.toggle('hidden', !(ph === 'countdown' || ph === 'playing' || ph === 'ending'));
    $('fg-results').classList.toggle('hidden', ph !== 'results');
    if (ph === 'lobby') api.dockJoin($('fg-join'), true);
    if (ph !== 'playing') $('fg-warn').classList.add('hidden');
    sendAllState();
  }
  function requestStart(levelId) {
    if (R.phase !== 'lobby' && R.phase !== 'results') return;
    for (const hp of hubPlayers()) if (!isActive(hp)) api.removePlayer(hp);
    if (!activeHub().length) return;
    if (levelId && LEVEL_BY_ID[levelId]) {
      R.levelId = levelId;
      localStorage.setItem('gp-forge-level', levelId);
    }
    buildRound(false);
    setPhase('countdown');
    updateHud();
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
    const res = R.sim.result();
    const cleared = res.cleared && !aborted;
    const stars = cleared ? res.stars : 0;
    const L = R.def;
    const prev = best[L.id];
    if (cleared && (!prev || stars > prev.stars || (stars === prev.stars && res.coins > prev.coins))) {
      best[L.id] = { stars, coins: res.coins };
      localStorage.setItem('gp-forge-best', JSON.stringify(best));
    }
    saveCal();
    setPhase('results');
    $('fg-res-title').textContent = `${tr('fg.res.title')} · ${L.icon} ${tr('fg.lv.' + L.id)}`;
    const sub = $('fg-res-sub');
    sub.textContent = cleared ? tr('fg.res.win') : tr('fg.res.fail');
    sub.className = 'fg-res-sub ' + (cleared ? (stars === 3 ? 'gold' : 'good') : 'bad');
    $('fg-stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.2 + i * 0.25}s">★</span>`).join('');
    const conds = [res.cleared && !aborted, res.broken === 0 && !aborted, res.avg >= 0.82 && !aborted];
    $('fg-goals').innerHTML = ['fg.res.s1', 'fg.res.s2', 'fg.res.s3'].map((k, i) => `<span class="${conds[i] ? 'ok' : ''}">${conds[i] ? '✔' : '✕'} ${esc(tr(k))}</span>`).join('');
    const crew = Object.values(S.crew);
    const tot = crew.reduce((a, c) => a + c.st.n, 0);
    const good = crew.reduce((a, c) => a + c.st.p + c.st.g, 0);
    $('fg-res-stats').innerHTML =
      `<div><small>${tr('fg.res.coins')}</small><b>💰${S.coins}</b><span>${tr('fg.res.target', { n: S.target })}</span></div>` +
      `<div><small>${tr('fg.res.combo')}</small><b>×${S.maxCombo}</b></div>` +
      `<div><small>${tr('fg.res.acc')}</small><b>${tot ? Math.round((good / tot) * 100) : 0}%</b></div>`;
    $('fg-works').innerHTML = S.items
      .map((it) => {
        const gr = it.done ? it.grade : '—';
        return `<div class="fg-work" style="--gc:${GRADE_COL[gr] || '#666'}"><span class="ic">${ITEMS[it.id].icon}</span><span class="nm">${esc(itemName(it.id))}</span><b>${gr === 'X' ? '✕' : gr}</b><em>${it.done && !it.broken ? '+' + it.coins : ''}</em></div>`;
      })
      .join('');
    const rows = crew
      .map((c) => ({ c, hp: api.players[c.slot] }))
      .filter((r) => r.hp)
      .sort((a, b) => a.c.slot - b.c.slot);
    const acc = (st) => (st.n ? (st.p + st.g * 0.6) / st.n : 0);
    const awards = {};
    const give = (slot, txt) => (awards[slot] = awards[slot] || []).push(txt);
    if (rows.length > 1) {
      const got = new Set();
      const top = (f, min) => {
        const pool = rows.filter((r) => f(r) > min);
        if (!pool.length) return null;
        const fresh = pool.filter((r) => !got.has(r.c.slot));
        const r = (fresh.length ? fresh : pool).reduce((a, c) => (f(c) > f(a) ? c : a));
        got.add(r.c.slot);
        return r;
      };
      const a1 = top((r) => acc(r.c.st) + r.c.st.p * 0.001, 0.2);
      const a2 = top((r) => r.c.st.hv, 2);
      const a3 = top((r) => (r.c.st.n >= 5 ? 10 - r.c.st.x - r.c.st.m * 0.5 + acc(r.c.st) * 0.01 : -99), -50);
      if (a1) give(a1.c.slot, tr('fg.aw.acc'));
      if (a2) give(a2.c.slot, tr('fg.aw.power'));
      if (a3) give(a3.c.slot, tr('fg.aw.calm'));
    }
    $('fg-res-players').innerHTML = rows
      .map(({ c, hp }) => {
        const st = c.st;
        const line = tr('fg.stat', { n: st.n - st.m, p: st.n ? Math.round((st.p / st.n) * 100) : 0, m: st.m, x: st.x });
        return `<div class="res-row" style="--c:${hp.col.hex}"><div class="pn">P${hp.slot + 1}</div><div><div class="nm">${esc(hp.name)}</div><div class="stats">${esc(line)}</div></div><div class="aw">${(awards[hp.slot] || []).join('<br>')}</div></div>`;
      })
      .join('');
    $('fg-next').textContent = tr('fg.res.next');
    $('fg-next').classList.toggle('hidden', !cleared);
    for (const { hp } of rows) if (!hp.virtual) api.send(hp, { t: 'result', stars, cleared: cleared ? 1 : 0, coins: res.coins, target: res.target });
    if (cleared) {
      S_.cheer(stars === 3 ? 1.4 : 0.9);
      if (stars === 3) SFX.fanfare();
    } else SFX.end();
  }

  /* ------------------------------------------------------------------ */
  /* 主迴圈                                                               */
  /* ------------------------------------------------------------------ */
  let last = now();
  let raf = 0;
  let hudT = 0, telT = 0, emberT = 0, crackT = 0;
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
    scheduleAudio();
    if ((R.phase === 'playing' || R.phase === 'countdown') && S.done) {
      setPhase('ending');
      R.endT = 0;
    }
    if (R.phase === 'ending') {
      R.endT += dt;
      if (R.endT > 2.4) showResults(false);
    }
    emberT -= dt;
    if (emberT <= 0) {
      emberT = rand(0.15, 0.4);
      ember();
    }
    crackT -= dt;
    if (crackT <= 0) {
      crackT = rand(0.25, 0.9);
      if (R.phase !== 'results') S_.crackle();
    }
    updateAnim(dt);
    updateCustomers(dt, t);
    stepParticles(dt);
    render(t);
    hudT -= dt;
    if (hudT <= 0 && (R.phase === 'countdown' || R.phase === 'playing' || R.phase === 'ending')) {
      hudT = 1 / 12;
      updateHud();
    }
    telT -= dt;
    if (telT <= 0) {
      telT = 0.25;
      sendTelemetry();
    }
  }

  /* ------------------------------------------------------------------ */
  /* 鍵盤（測試玩家：J / 空白鍵 輕敲、K 重擊、L 淬火）                          */
  /* ------------------------------------------------------------------ */
  const testHp = () => hubPlayers().find((x) => x.virtual === 'test');
  function onKey(e) {
    if (e.type === 'keyup') return false;
    const k = e.key.toLowerCase();
    const tp = testHp();
    if (tp && (k === 'j' || k === ' ' || k === 'k')) {
      e.preventDefault();
      if (!e.repeat && R.sim && R.sim.S.crew[tp.slot] && canHit()) R.sim.strike(tp.slot, k === 'k' ? 1.4 : 0.6, 0);
      return true;
    }
    if (tp && k === 'l') {
      e.preventDefault();
      if (!e.repeat && R.sim && R.phase === 'playing') R.sim.dunk(tp.slot, 0);
      return true;
    }
    if (k === 'enter' || (k === ' ' && !tp)) {
      e.preventDefault();
      if (R.phase === 'lobby') requestStart();
      else if (R.phase === 'results') requestStart(R.sim.result().cleared ? nextLevelId() : undefined);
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
  $('fg-start').onclick = () => requestStart();
  $('fg-bot').onclick = () => addBot();
  $('fg-back').onclick = () => api.toHub();
  $('fg-next').onclick = () => requestStart(nextLevelId());
  $('fg-again').onclick = () => requestStart();
  $('fg-levels-btn').onclick = () => toLobby();
  $('fg-hub2').onclick = () => api.toHub();
  on(window, 'resize', resize);

  for (const hp of hubPlayers()) ppOf(hp);
  initSlots();
  resize();
  buildRound(true);
  setPhase('lobby');
  raf = requestAnimationFrame(frame);

  // 測試用掛勾
  window.__forge = { R, players, requestStart, pickLevel, toLobby, showResults };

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
      clearTimeout(warnTimer);
      for (const [t, ev, fn, opt] of listeners) t.removeEventListener(ev, fn, opt);
      delete window.__forge;
    },
  };
}
