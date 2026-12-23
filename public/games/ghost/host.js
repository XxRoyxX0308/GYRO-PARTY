/* 鬼屋手電筒 — 主畫面（電腦 / 電視）；由 GYRO PARTY 平台載入
 *
 * 畫法：先畫房間（全亮），再乘上一張「光照圖」（環境光 + 每個人的手電筒 + 蠟燭 + 月光），
 * 最後畫自己會發光的東西（鬼的眼睛、封印、符文、光圈外框）。
 */
import './lang.js';
import { LEVELS, LEVEL_BY_ID, compileLevel, VW, VH, GHOST_EMOJI } from './levels.js';
import { createSim, KID } from './sim.js';
import * as ART from './art.js';
import { warmer } from '../../js/warm2d.js';

const { t: tr } = window.I18N;

let cssLoaded = false;
function loadCss() {
  if (cssLoaded) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./ghost.css', import.meta.url).href;
  document.head.appendChild(l);
  cssLoaded = true;
}

const TEMPLATE = `
  <canvas class="gh-cv" id="gh-cv"></canvas>
  <div id="gh-lobby" class="layer lobby">
    <div class="lobby-left sheet">
      <h1 class="title"><span class="t1">GHOST</span><span class="t2" data-i18n="ghost.t2"></span></h1>
      <p class="tagline" data-i18n="ghost.tagline"></p>
      <div id="gh-join"></div>
      <ul class="gh-how">
        <li data-i18n-html="ghost.how1"></li>
        <li data-i18n-html="ghost.how2"></li>
        <li data-i18n-html="ghost.how3"></li>
        <li data-i18n-html="ghost.how4"></li>
        <li data-i18n-html="ghost.how5"></li>
      </ul>
    </div>
    <div class="lobby-right sheet">
      <h2 data-i18n="hub.players"></h2>
      <div class="slots" id="gh-slots"></div>
      <h2 data-i18n="ghost.levels"></h2>
      <div class="gh-levels" id="gh-levels"></div>
      <button id="gh-start" class="btn-primary" disabled></button>
      <div class="gh-row">
        <button id="gh-bot" class="btn-ghost"></button>
        <button id="gh-back" class="btn-ghost" data-i18n="ghost.otherGame"></button>
      </div>
    </div>
  </div>
  <div id="gh-hud" class="layer hidden">
    <div class="gh-top">
      <div class="gh-panel gh-lv"><div class="gh-lvname" id="gh-lvname"></div><div class="gh-hearts" id="gh-hearts"></div></div>
      <div class="gh-timer" id="gh-timer">0:00</div>
      <div class="gh-panel gh-seals" id="gh-seals"></div>
    </div>
    <div class="gh-warn hidden" id="gh-warn"></div>
    <div class="gh-bats" id="gh-bats"></div>
    <div class="gh-toasts" id="gh-toasts"></div>
  </div>
  <div id="gh-center" class="layer"></div>
  <div id="gh-results" class="layer hidden">
    <div class="results-box sheet gh-res">
      <h2 id="gh-res-title"></h2>
      <div class="gh-res-sub" id="gh-res-sub"></div>
      <div class="gh-stars" id="gh-stars"></div>
      <div class="gh-res-stats" id="gh-res-stats"></div>
      <div class="gh-res-players" id="gh-res-players"></div>
      <div class="res-btns">
        <button id="gh-next" class="btn-primary"></button>
        <button id="gh-again" class="btn-ghost" data-i18n="common.again"></button>
        <button id="gh-levels-btn" class="btn-ghost" data-i18n="ghost.res.levels"></button>
        <button id="gh-hub2" class="btn-ghost" data-i18n="common.switchGame"></button>
      </div>
    </div>
  </div>
`;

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
  const tintOf = (slot) => {
    const rgb = (api.colors[slot] ? api.colors[slot].rgb : '255,255,255').split(',').map(Number);
    return rgb.map((c) => Math.round(c * 0.34 + 255 * 0.66));
  };
  const colName = (slot) => `<b style="color:${colOf(slot)}">${tr('ghost.col.' + slot)}</b>`;
  const NOTES = [523.25, 659.25, 783.99, 987.77, 1174.66]; // 記憶符文：每一個有自己的音
  const nameOf = (slot) => {
    const hp = api.players[slot];
    return hp ? hp.name : `P${slot + 1}`;
  };

  /* ------------------------------------------------------------------ */
  /* 畫布                                                                 */
  /* ------------------------------------------------------------------ */
  const cv = $('gh-cv');
  const g = cv.getContext('2d');
  const bgC = document.createElement('canvas');
  const bg = bgC.getContext('2d');
  const lightC = document.createElement('canvas');
  const lg = lightC.getContext('2d');
  const slC = document.createElement('canvas');
  const sl = slC.getContext('2d');
  const vigC = document.createElement('canvas');
  const LQ = 0.5; // 光照圖解析度（模糊一點反而好看）
  let W = 1, H = 1, DPR = 1, SC = 1, OX = 0, OY = 0;

  function setWorld(ctx, k, sx = 0, sy = 0) {
    ctx.setTransform(SC * k, 0, 0, SC * k, (OX + sx) * k, (OY + sy) * k);
  }
  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    cv.width = bgC.width = vigC.width = Math.max(1, Math.round(W * DPR));
    cv.height = bgC.height = vigC.height = Math.max(1, Math.round(H * DPR));
    lightC.width = slC.width = Math.max(1, Math.round(W * DPR * LQ));
    lightC.height = slC.height = Math.max(1, Math.round(H * DPR * LQ));
    SC = Math.min(W / VW, H / VH);
    OX = (W - VW * SC) / 2;
    OY = (H - VH * SC) / 2;
    const vg = vigC.getContext('2d');
    const v = vg.createRadialGradient(vigC.width / 2, vigC.height / 2, Math.min(vigC.width, vigC.height) * 0.35, vigC.width / 2, vigC.height / 2, Math.max(vigC.width, vigC.height) * 0.72);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.55)');
    vg.clearRect(0, 0, vigC.width, vigC.height);
    vg.fillStyle = v;
    vg.fillRect(0, 0, vigC.width, vigC.height);
    renderStatic();
  }
  function renderStatic() {
    if (!R.lv) return;
    bg.setTransform(1, 0, 0, 1, 0, 0);
    bg.fillStyle = '#000';
    bg.fillRect(0, 0, bgC.width, bgC.height);
    setWorld(bg, DPR);
    ART.drawRoom(bg, R.lv);
    sl.setTransform(1, 0, 0, 1, 0, 0);
    sl.globalCompositeOperation = 'source-over';
    sl.fillStyle = '#000';
    sl.fillRect(0, 0, slC.width, slC.height);
    setWorld(sl, DPR * LQ);
    ART.staticLights(sl, R.lv);
    R.fire = R.lv.def.props.find((p) => p.k === 'fireplace') || null;
  }

  /* ------------------------------------------------------------------ */
  /* 狀態                                                                 */
  /* ------------------------------------------------------------------ */
  let best = {};
  try {
    best = JSON.parse(localStorage.getItem('gp-ghost-best') || '{}') || {};
  } catch (e) {
    best = {};
  }
  const savedLv = localStorage.getItem('gp-ghost-level');
  const R = {
    phase: 'lobby',
    phaseT: 0,
    levelId: LEVEL_BY_ID[savedLv] ? savedLv : LEVELS[0].id,
    lv: null,
    sim: null,
    team: [],
    teamKey: '',
    cdShown: -1,
    endT: 0,
    exitT: 0,
    flashT: 9,
    flash: 0,
    shake: 0,
    exitHint: 0,
    ambT: 6,
    fire: null,
    hurt: 0,
    lampA: 0,
  };

  // 遊戲這邊的玩家輸入（連線、名單由平台負責）
  const players = [null, null, null, null];
  function ppOf(hp) {
    let p = players[hp.slot];
    if (!p || p.hub !== hp) {
      p = players[hp.slot] = { hub: hp, slot: hp.slot, tx: VW / 2, ty: VH / 2, has: false, lastIn: 0, mem: { x: VW / 2, y: VH / 2, chg: 0 }, rmb: false };
      if (hp.virtual) p.has = true;
    }
    return p;
  }
  const hubPlayers = () => api.players.filter(Boolean);
  const isActive = (hp) => hp && (hp.connected || hp.virtual);
  const activeHub = () => hubPlayers().filter(isActive);

  /* ------------------------------------------------------------------ */
  /* 建立一局（大廳也是一局，只是凍結：可以先試手電筒）                          */
  /* ------------------------------------------------------------------ */
  const motes = Array.from({ length: 80 }, () => ({ x: rand(0, VW), y: rand(0, VH), vx: rand(-7, 7), vy: rand(-5, 3), s: rand(1, 2.6), ph: rand(0, 6) }));
  const parts = []; // 火花（自己發光）
  const smoke = []; // 黑煙（被光照到才看得到）
  const rings = [];
  const flashes = []; // 一閃即逝的光
  const hearts = []; // 小孩被嚇到：裂開的心

  function buildRound(frozen) {
    const def = LEVEL_BY_ID[R.levelId] || LEVELS[0];
    if (!R.lv || R.lv.def !== def) {
      R.lv = compileLevel(def);
      renderStatic();
    }
    R.team = activeHub()
      .map((hp) => hp.slot)
      .sort((a, b) => a - b);
    R.teamKey = R.team.join(',');
    R.sim = createSim(R.lv, R.team);
    R.sim.S.frozen = frozen;
    for (const hp of hubPlayers()) {
      const p = ppOf(hp);
      p.mem = { x: p.tx, y: p.ty, chg: 0 };
      if (p.has) R.sim.setAim(hp.slot, p.tx, p.ty, true);
    }
    parts.length = smoke.length = rings.length = flashes.length = hearts.length = 0;
    R.exitT = 0;
    R.hurt = 0;
    R.flash = 0;
    R.flashT = 9;
    R.shake = 0;
    R.exitHint = 0;
    buildSeals();
    renderLevelCards();
  }

  /* ------------------------------------------------------------------ */
  /* 輸入                                                                 */
  /* ------------------------------------------------------------------ */
  const keys = new Set();
  function readInputs(dt) {
    const S = R.sim.S;
    for (const hp of hubPlayers()) {
      const p = ppOf(hp);
      const b = S.beams[hp.slot] || R.sim.addBeam(hp.slot); // 中途加入也有手電筒
      if (hp.virtual === 'bot') {
        b.active = true;
        const tg = R.sim.botTarget(hp.slot, p.mem, dt);
        const k = 1 - Math.exp(-dt * (tg.charge ? 10 : 3.2));
        p.mem.x += (tg.x - p.mem.x) * k + (tg.charge ? rand(-26, 26) : rand(-1.2, 1.2));
        p.mem.y += (tg.y - p.mem.y) * k + (tg.charge ? rand(-26, 26) : rand(-1.2, 1.2));
        p.tx = clamp(p.mem.x, 0, VW);
        p.ty = clamp(p.mem.y, 0, VH);
        R.sim.setAim(hp.slot, p.tx, p.ty);
        if (tg.charge) R.sim.charge(hp.slot, dt * 0.42);
      } else if (hp.virtual === 'test') {
        b.active = true;
        R.sim.setAim(hp.slot, p.tx, p.ty);
        if (keys.has('r') || p.rmb) R.sim.charge(hp.slot, dt * 0.55);
      } else {
        b.active = !!hp.connected && now() - p.lastIn < 3;
        if (p.has) R.sim.setAim(hp.slot, p.tx, p.ty);
      }
    }
    for (const k of Object.keys(S.beams)) if (!api.players[k]) R.sim.removeBeam(+k);
    S.bots = hubPlayers()
      .filter((hp) => hp.virtual === 'bot')
      .map((hp) => hp.slot);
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
    moan(type) {
      if (!snd('moan', 0.6)) return;
      if (type === 'bat') {
        for (let i = 0; i < 3; i++) syn.tone(2600 + Math.random() * 900, 0.05, { type: 'square', gain: 0.025, delay: i * 0.07 });
        return;
      }
      const b = type === 'big' ? 98 : 300;
      syn.tone(b, 1.1, { type: 'sine', gain: type === 'big' ? 0.16 : 0.07, to: b * 1.45 });
      syn.tone(b * 1.5, 0.9, { type: 'triangle', gain: 0.04, to: b * 0.85, delay: 0.35 });
      if (type === 'big') syn.noise({ dur: 1.2, type: 'lowpass', freq: 400, to: 150, gain: 0.12 });
    },
    zap() {
      if (!snd('zap', 0.13)) return;
      syn.noise({ dur: 0.1, type: 'bandpass', freq: 3200 + Math.random() * 1500, q: 4, gain: 0.07 });
    },
    banish(type) {
      if (!snd('banish', 0.06)) return;
      const base = type === 'big' ? 523 : type === 'bat' ? 1318 : 880;
      [1, 1.25, 1.5, 2].forEach((m, i) => syn.tone(base * m, 0.22, { type: 'triangle', gain: 0.09, delay: i * 0.045 }));
      syn.noise({ dur: 0.3, type: 'highpass', freq: 4000, to: 9000, gain: 0.12 });
      if (type === 'big') syn.tone(130, 0.6, { type: 'sine', gain: 0.25, to: 50 });
    },
    scare() {
      if (!snd('scare', 0.3)) return;
      syn.tone(233, 0.7, { type: 'sawtooth', gain: 0.13 });
      syn.tone(247, 0.7, { type: 'sawtooth', gain: 0.13 });
      syn.tone(349, 0.5, { type: 'square', gain: 0.05, delay: 0.05 });
      syn.noise({ dur: 0.5, type: 'bandpass', freq: 1900, to: 900, q: 2, gain: 0.22 });
      syn.tone(1200, 0.35, { type: 'triangle', gain: 0.06, to: 1700, delay: 0.08 });
    },
    found() {
      if (!snd('found', 0.4)) return;
      syn.tone(1318, 0.5, { type: 'triangle', gain: 0.12 });
      syn.tone(1975, 0.6, { type: 'sine', gain: 0.08, delay: 0.08 });
    },
    runeTick(k) {
      if (!snd('rune', 0.11)) return;
      syn.tone(420 + k * 700, 0.09, { type: 'square', gain: 0.035 });
    },
    open() {
      if (!snd('open', 0.4)) return;
      syn.noise({ dur: 0.8, type: 'bandpass', freq: 600, to: 4000, q: 1.2, gain: 0.25 });
      [523, 659, 784, 1046].forEach((f, i) => syn.tone(f, 0.6, { type: 'triangle', gain: 0.1, delay: 0.1 + i * 0.06 }));
    },
    thunder() {
      if (!syn.ready()) return;
      syn.noise({ dur: 0.3, type: 'highpass', freq: 1800, gain: 0.35, attack: 0.002 });
      syn.noise({ dur: 2.4, type: 'lowpass', freq: 700, to: 55, gain: 0.9, delay: 0.12 });
      syn.tone(55, 1.6, { type: 'sine', gain: 0.3, to: 35, delay: 0.15 });
    },
    step() {
      if (!snd('step', 0.18)) return;
      syn.noise({ dur: 0.05, type: 'bandpass', freq: 900 + Math.random() * 300, q: 3, gain: 0.05 });
    },
    crank() {
      if (!snd('crank', 0.07)) return;
      syn.noise({ dur: 0.025, type: 'bandpass', freq: 3000 + Math.random() * 800, q: 6, gain: 0.1 });
    },
    empty() {
      if (!snd('empty', 0.3)) return;
      syn.tone(660, 0.12, { type: 'square', gain: 0.06, to: 220 });
    },
    wind() {
      if (!syn.ready()) return;
      syn.noise({ dur: 3.2, type: 'bandpass', freq: 300, to: 900, q: 3, gain: 0.07, attack: 1.2 });
    },
    creak() {
      if (!syn.ready()) return;
      syn.tone(170, 0.5, { type: 'sawtooth', gain: 0.03, to: 130 });
      syn.tone(240, 0.4, { type: 'sawtooth', gain: 0.02, to: 210, delay: 0.15 });
    },
    heart(k) {
      // 有鬼快要嚇到小孩：心跳（越危險越快）
      if (!snd('heart', 0.95 - k * 0.45)) return;
      syn.tone(62, 0.16, { type: 'sine', gain: 0.35, to: 40 });
      syn.tone(58, 0.18, { type: 'sine', gain: 0.28, to: 38, delay: 0.17 });
    },
    blocked() {
      if (!snd('blocked', 0.5)) return;
      syn.tone(196, 0.4, { type: 'triangle', gain: 0.12 });
      syn.tone(185, 0.5, { type: 'triangle', gain: 0.1, delay: 0.12 });
    },
    // 鬼往後縮、準備撲過去：吸一口氣
    windup() {
      if (!snd('gwind', 0.3)) return;
      syn.noise({ dur: 0.6, type: 'bandpass', freq: 500, to: 2600, q: 3, gain: 0.16, attack: 0.4 });
      syn.tone(180, 0.6, { type: 'sawtooth', gain: 0.05, to: 420 });
    },
    dash() {
      if (!snd('dash', 0.2)) return;
      syn.noise({ dur: 0.35, type: 'bandpass', freq: 2400, to: 400, q: 1.5, gain: 0.3 });
    },
    foil() {
      if (!snd('foil', 0.2)) return;
      syn.tone(880, 0.15, { type: 'square', gain: 0.06, to: 1760 });
      syn.noise({ dur: 0.2, type: 'highpass', freq: 3000, gain: 0.12 });
    },
    heartBreak() {
      if (!syn.ready()) return;
      syn.tone(660, 0.18, { type: 'triangle', gain: 0.12, delay: 0.18 });
      syn.tone(440, 0.4, { type: 'triangle', gain: 0.12, delay: 0.3, to: 330 });
      syn.noise({ dur: 0.08, type: 'highpass', freq: 2500, gain: 0.2, delay: 0.27 });
    },
    candle(on) {
      if (!snd('candle', 0.08)) return;
      if (on) syn.noise({ dur: 0.35, type: 'lowpass', freq: 300, to: 1400, gain: 0.25 });
      else syn.noise({ dur: 0.18, type: 'bandpass', freq: 1200, to: 500, q: 1, gain: 0.18 });
    },
    tick() {
      if (!snd('tick', 0.04)) return;
      syn.noise({ dur: 0.03, type: 'bandpass', freq: 4200, q: 8, gain: 0.18 });
    },
    note(j, gain = 0.13) {
      if (!syn.ready()) return;
      const f = NOTES[j % NOTES.length];
      syn.tone(f, 0.7, { type: 'triangle', gain });
      syn.tone(f * 2, 0.5, { type: 'sine', gain: gain * 0.35, delay: 0.02 });
    },
    buzz() {
      if (!snd('buzz', 0.3)) return;
      syn.tone(110, 0.45, { type: 'sawtooth', gain: 0.12 });
      syn.tone(116, 0.45, { type: 'square', gain: 0.06 });
    },
    star(n) {
      if (!snd('star', 0.05)) return;
      const f = 880 * Math.pow(2, n / 6);
      syn.tone(f, 0.4, { type: 'sine', gain: 0.1 });
      syn.tone(f * 1.5, 0.3, { type: 'triangle', gain: 0.05, delay: 0.06 });
    },
    crack() {
      if (!snd('crack', 0.3)) return;
      syn.noise({ dur: 0.25, type: 'bandpass', freq: 900, q: 0.8, gain: 0.35 });
      syn.tone(90, 0.5, { type: 'sawtooth', gain: 0.1, to: 50 });
    },
  };

  /* ------------------------------------------------------------------ */
  /* 粒子                                                                 */
  /* ------------------------------------------------------------------ */
  function burst(x, y, col, n, spd = 220, life = 0.8, sz = 4) {
    for (let i = 0; i < n; i++) {
      if (parts.length > 320) parts.shift();
      const a = Math.random() * Math.PI * 2, v = spd * rand(0.3, 1);
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: life * rand(0.6, 1.2), max: life, col, sz: sz * rand(0.6, 1.3) });
    }
  }
  function puff(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      smoke.push({ x, y, vx: Math.cos(a) * rand(20, 90), vy: Math.sin(a) * rand(20, 60) - 30, r: rand(14, 30), life: rand(0.8, 1.4), max: 1.4 });
    }
  }
  function ring(x, y, col, r1 = 120, life = 0.5) {
    rings.push({ x, y, r1, life, max: life, col });
  }
  function lightFlash(x, y, r, rgb, a, life) {
    flashes.push({ x, y, r, rgb, a, life, max: life });
  }
  function stepParticles(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        parts.splice(i, 1);
        continue;
      }
      if (p.soul) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        continue;
      }
      p.vx *= 1 - dt * 2.2;
      p.vy = p.vy * (1 - dt * 2.2) + 60 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = hearts.length - 1; i >= 0; i--) {
      hearts[i].k += dt / 1.2;
      if (hearts[i].k >= 1) hearts.splice(i, 1);
    }
    for (let i = smoke.length - 1; i >= 0; i--) {
      const p = smoke[i];
      p.life -= dt;
      if (p.life <= 0) {
        smoke.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += dt * 20;
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      rings[i].life -= dt;
      if (rings[i].life <= 0) rings.splice(i, 1);
    }
    for (let i = flashes.length - 1; i >= 0; i--) {
      flashes[i].life -= dt;
      if (flashes[i].life <= 0) flashes.splice(i, 1);
    }
  }

  /* ------------------------------------------------------------------ */
  /* 事件 → 畫面、聲音、手機                                                */
  /* ------------------------------------------------------------------ */
  function phones(msg) {
    for (const hp of hubPlayers()) api.send(hp, msg);
  }
  function sendTo(slot, msg) {
    const hp = api.players[slot];
    if (hp) api.send(hp, msg);
  }
  function handleEvents() {
    const S = R.sim.S;
    for (const e of S.events) {
      switch (e.k) {
        case 'spawn':
          if (R.phase !== 'playing') break;
          if (e.pen) {
            // 解錯了：鬼從那裡冒出來
            puff(e.x, e.y, 12);
            burst(e.x, e.y, '#ff4d6d', 14, 200, 0.7, 4);
            S_.moan(e.type);
          } else if (!e.quiet) S_.moan(e.type);
          break;
        case 'banish': {
          // 被光照散：亮亮的光點往外噴、一縷白色的魂往上飄
          const col = ART.GHOST_COL[e.type];
          burst(e.x, e.y, col, e.type === 'big' ? 40 : 22, e.type === 'big' ? 320 : 220, 0.9, e.type === 'big' ? 6 : 4);
          for (const sl of e.by) burst(e.x, e.y, colOf(sl), 6, 160, 0.7, 3);
          for (let i = 0; i < (e.type === 'big' ? 3 : 1); i++) parts.push({ soul: true, x: e.x + rand(-20, 20), y: e.y, vx: rand(-15, 15), vy: -rand(70, 110), life: 1.4, max: 1.4, sz: e.type === 'bat' ? 0.6 : 1 });
          ring(e.x, e.y, '#e8f6ff', e.type === 'big' ? 200 : 110);
          lightFlash(e.x, e.y, e.type === 'big' ? 260 : 170, [190, 230, 255], 0.6, 0.35);
          S_.banish(e.type);
          for (const sl of e.by) sendTo(sl, { t: 'ev', k: 'banish', g: e.type });
          break;
        }
        case 'wind':
          S_.windup();
          phones({ t: 'ev', k: 'wind' });
          break;
        case 'dash':
          S_.dash();
          break;
        case 'foil':
          ring(e.x, e.y, '#ffffff', 140, 0.45);
          burst(e.x, e.y, '#e8f6ff', 14, 200, 0.6, 3);
          S_.foil();
          break;
        case 'scare': {
          // 鬼撲進小孩身上：黑煙、心裂成兩半、畫面邊緣一紅
          puff(e.x, e.y, 18);
          burst(e.x, e.y, '#ff3355', 10, 180, 0.5, 3);
          hearts.push({ x: e.x, y: e.y - 70, k: 0 });
          R.hurt = 1;
          R.shake = Math.max(R.shake, 1);
          S_.scare();
          S_.heartBreak();
          const hEl = $('gh-hearts');
          hEl.classList.remove('hit');
          void hEl.offsetWidth;
          hEl.classList.add('hit');
          phones({ t: 'ev', k: 'scare', h: e.hearts });
          break;
        }
        case 'found':
          burst(e.x, e.y, '#ffe9a8', 16, 160, 0.8, 3);
          ring(e.x, e.y, '#ffe9a8', 90, 0.6);
          S_.found();
          break;
        case 'runeBad':
          burst(e.x, e.y, '#ff4d6d', 24, 240, 0.8, 4);
          ring(e.x, e.y, '#ff4d6d', 120, 0.5);
          S_.crack();
          phones({ t: 'ev', k: 'bad' });
          break;
        case 'candle':
          if (e.on) {
            burst(e.x, e.y, '#ffd27a', 10, 120, 0.5, 3);
            lightFlash(e.x, e.y, 150, [255, 190, 110], 0.5, 0.4);
          } else puff(e.x, e.y - 6, 3);
          S_.candle(e.on);
          break;
        case 'grab':
          S_.tick();
          break;
        case 'tick':
          S_.tick();
          break;
        case 'seqFlash':
          S_.note(e.j);
          break;
        case 'seqOk':
          burst(e.x, e.y, '#ffe9a8', 18, 180, 0.7, 3);
          ring(e.x, e.y, '#ffe9a8', 90, 0.5);
          S_.note(e.j);
          break;
        case 'seqBad':
          burst(e.x, e.y, '#ff4d6d', 18, 200, 0.7, 3);
          S_.buzz();
          phones({ t: 'ev', k: 'bad' });
          break;
        case 'star':
          burst(e.x, e.y, '#ffe9a8', 14, 150, 0.7, 3);
          ring(e.x, e.y, '#ffe9a8', 60, 0.45);
          S_.star(e.n);
          break;
        case 'starBad':
          burst(e.x, e.y, '#ff4d6d', 10, 140, 0.5, 3);
          S_.buzz();
          break;
        case 'open': {
          const b = S.barriers[e.i];
          burst(b.x, b.y - 130, '#c9a2ff', 40, 300, 1.1, 5);
          burst(b.x, b.y - 130, '#ffe9a8', 20, 220, 1, 4);
          ring(b.x, b.y - 130, '#d8b8ff', 220, 0.7);
          lightFlash(b.x, b.y - 110, 300, [200, 150, 255], 0.7, 0.6);
          S_.open();
          phones({ t: 'ev', k: 'open' });
          if (e.last) R.exitHint = 5;
          break;
        }
        case 'blocked':
          S_.blocked();
          break;
        case 'thunder':
          R.flashT = 0;
          S_.thunder();
          phones({ t: 'ev', k: 'thunder' });
          break;
        case 'step':
          S_.step();
          break;
        case 'low':
          sendTo(e.slot, { t: 'ev', k: 'low' });
          break;
        case 'empty':
          S_.empty();
          toast(tr('ghost.e.empty', { who: nameOf(e.slot) }), '#ff9f1c', '🪫');
          sendTo(e.slot, { t: 'ev', k: 'empty' });
          break;
        case 'clear':
          SFX.fanfare();
          center(tr('ghost.clear'), 'good', 1900);
          lightFlash(R.lv.exit.x, R.lv.exit.y - 80, 320, [255, 210, 140], 0.8, 1.4);
          phones({ t: 'ev', k: 'clear' });
          break;
        case 'fail':
          SFX.end();
          S_.scare();
          R.shake = 1.2;
          center(tr('ghost.fail'), 'bad', 2000);
          phones({ t: 'ev', k: 'fail' });
          break;
        default:
          break;
      }
    }
    S.events.length = 0;
  }

  /* ------------------------------------------------------------------ */
  /* 畫面                                                                 */
  /* ------------------------------------------------------------------ */
  function flashCurve(t) {
    if (t < 0.07) return 0.95;
    if (t < 0.15) return 0.12;
    if (t < 0.24) return 0.75;
    const v = 0.75 * Math.exp(-(t - 0.24) * 4.5);
    return v < 0.01 ? 0 : v;
  }
  function kidView() {
    const S = R.sim.S;
    const K = S.kid;
    // 被嚇到：跳起來
    const hop = K.scared > 0 ? Math.sin(clamp((1.4 - K.scared) / 0.4, 0, 1) * Math.PI) * 26 : 0;
    const v = { x: K.x, y: K.y - hop, dir: K.dir, walk: K.walk, stepPh: K.stepPh, scared: K.scared, alpha: 1 };
    if (S.cleared) {
      const ex = R.lv.exit;
      const k = clamp(R.exitT / 0.9, 0, 1);
      v.x = lerp(R.lv.end.x, ex.x, k);
      v.dir = Math.sign(ex.x - R.lv.end.x) || 1;
      v.walk = k < 1 ? 1 : 0;
      v.stepPh = K.stepPh + R.exitT * 9.5;
      v.alpha = 1 - clamp((R.exitT - 0.7) / 0.5, 0, 1);
    } else if (S.failed) {
      const k = R.exitT;
      v.dir = -K.dir;
      v.x = K.x - K.dir * k * 170;
      v.walk = 1;
      v.stepPh = k * 15;
      v.scared = 1;
      v.alpha = 1 - clamp((k - 0.5) / 0.8, 0, 1);
    }
    return v.alpha > 0 ? v : null;
  }
  function drawExitOpen(ctx) {
    const S = R.sim.S;
    if (!S.cleared) return;
    const ex = R.lv.exit;
    const k = clamp(R.exitT / 0.4, 0, 1);
    const x0 = ex.x0, y0 = ex.y - ex.h;
    const gr = ctx.createLinearGradient(0, y0, 0, ex.y);
    gr.addColorStop(0, '#ffd9a0');
    gr.addColorStop(1, '#ff9a50');
    ctx.fillStyle = gr;
    ctx.fillRect(x0, y0, ex.w * k, ex.h);
    ctx.fillStyle = '#3a2214';
    ctx.fillRect(x0 + ex.w * k - 6, y0, 8, ex.h);
  }
  // 解開之後：謎題的光慢慢淡掉（蠟燭、時鐘、星星留著）
  const pzFade = (B) => (B.open ? clamp(1 - (B.openT - 1.2) / 1.5, 0, 1) : 1);
  function buildLight(t, kv, flame, sx, sy) {
    const S = R.sim.S;
    lg.setTransform(1, 0, 0, 1, 0, 0);
    lg.globalCompositeOperation = 'copy';
    lg.drawImage(slC, 0, 0);
    lg.globalCompositeOperation = 'lighter';
    setWorld(lg, DPR * LQ, sx, sy);
    for (const b of Object.values(S.beams)) if (b.on) ART.radial(lg, b.x, b.y, b.r * 1.08, tintOf(b.slot), 1);
    if (kv && flame) ART.radial(lg, flame.x, flame.y + 8, 100 + Math.sin(t * 13) * 4 + Math.sin(t * 7) * 3, [255, 175, 105], 0.6 * kv.alpha);
    for (const b of S.barriers) {
      const P = b.pz;
      if (!(b.open && b.openT > 1.2)) ART.radial(lg, b.x, b.y - 110, 170, [150, 90, 255], 0.28 * (b.open ? 1 - b.openT / 1.2 : 1));
      const fa = pzFade(b);
      if (P.type === 'candles') {
        for (const c of P.items) {
          if (!c.on) continue;
          const p = ART.candleTop(c, P.holder);
          ART.radial(lg, p.x, p.y + 6, 130 + Math.sin(t * 11 + c.bx) * 5, [255, 180, 100], 0.5 + (c.fl || 0) * 0.3);
        }
      } else if (P.type === 'rune') {
        for (const r of P.items) if (r.prog > 0 && fa > 0) ART.radial(lg, r.x, r.y, 130, [255, 220, 140], 0.5 * r.prog * fa);
      } else if (P.type === 'seq' && fa > 0) {
        for (const it of P.items) {
          const k = Math.max(it.flash, it.lit ? 0.3 : 0);
          if (k > 0.01) ART.radial(lg, it.x, it.y, 190, [255, 225, 150], 0.85 * k * fa);
        }
      }
    }
    if (S.barriers.length && S.barriers.every((b) => b.open) && R.phase !== 'lobby') {
      const ex = R.lv.exit;
      ART.radial(lg, ex.x, ex.y - ex.h * 0.5, 170, [255, 200, 120], 0.3 + Math.sin(t * 3) * 0.07 + (S.cleared ? 0.3 : 0));
    }
    if (R.fire) ART.radial(lg, R.fire.x, R.fire.y - 40, 170, [255, 120, 50], 0.1 + 0.07 * Math.sin(t * 9) + 0.05 * Math.sin(t * 23));
    for (const f of flashes) ART.radial(lg, f.x, f.y, f.r, f.rgb, f.a * (f.life / f.max));
    if (R.flash > 0.005) {
      lg.setTransform(1, 0, 0, 1, 0, 0);
      lg.fillStyle = `rgba(200,210,255,${R.flash})`;
      lg.fillRect(0, 0, lightC.width, lightC.height);
    }
    lg.globalCompositeOperation = 'source-over';
  }

  // 謎題裡會被光照到的東西（燭身、時鐘）
  function drawPzBodies(ctx) {
    for (const B of R.sim.S.barriers) {
      const P = B.pz;
      if (P.type === 'candles') for (const c of P.items) ART.drawCandleBody(ctx, c, P.holder);
      else if (P.type === 'clock') ART.drawClock(ctx, P);
    }
  }
  // 謎題裡自己會發光的東西（符文、星星、火焰、指著的進度圈）
  function drawPzGlow(ctx, t, lobby) {
    const S = R.sim.S;
    const tm = R.sim.teamSlots();
    const tcols = tm.map(colOf);
    const dwell = (it, r) => {
      if (it.pr > 0 && it.pk >= 0) ART.drawDwell(ctx, it.x, it.y, r, it.pr, colOf(it.pk));
    };
    for (const B of S.barriers) {
      const P = B.pz;
      const fa = pzFade(B);
      const cur = S.cur === B.i && !B.open;
      if (P.type === 'candles') {
        for (const c of P.items) {
          ART.drawCandleFlame(ctx, c, P.holder, t);
          if (cur) dwell(c, 34);
        }
      } else if (P.type === 'clock') {
        if (cur) ART.drawClockGrab(ctx, P, colOf);
      } else if (P.type === 'stars') {
        ART.drawSkyStars(ctx, P, t);
        if (cur) for (const s of P.items) dwell(s, 24);
      } else if (lobby || fa <= 0 || (!B.open && !cur)) {
        // 符文只在輪到這道封印的時候才出現（免得跟下一道封印的符文搞混）
        continue;
      } else if (P.type === 'rune') {
        for (const r of P.items) {
          if (r.dead > 0) {
            ART.drawRune(ctx, r, t, clamp(1 - r.dead / 1.4, 0, 1), { red: 1, crack: true });
            continue;
          }
          const vis = clamp(R.sim.illum(r.x, r.y, 24) * 1.3 + R.flash * 0.8, 0, 1);
          const gold = B.open && r.target;
          const a = gold ? fa : Math.max(vis, r.found ? 0.22 : 0) * fa;
          ART.drawRune(ctx, r, t, a, { prog: B.open ? 0 : r.prog, gold });
          if (cur && r.on.length) ART.drawLamps(ctx, r.x, r.y + 68, tcols, tm.map((s) => r.on.includes(s)), t, Math.min(1, a + 0.3));
        }
      } else if (P.type === 'seq') {
        for (const it of P.items) {
          const vis = clamp(R.sim.illum(it.x, it.y, 24) * 1.3 + R.flash * 0.8, 0, 1);
          const a = Math.max(vis, it.flash, it.lit ? 0.9 : 0, it.badT || 0) * fa;
          ART.drawRune(ctx, it, t, a, { gold: it.lit, flash: it.flash, red: it.badT });
          if (cur) dwell(it, 50);
        }
        if (cur) dwell(P.plq, 48);
      }
    }
  }

  // 封印解開、鬼現形時才會用到的畫法，先在大廳準備好
  const warm = warmer([
    ['rect', 'linear', 1], ['rect', 'ring', 1], ['rect', 'radial', 1], ['star', 'linear', 1],
    ['star', 'ring', 1], ['oval', 'ring', 1], ['star', 'ring', 0], ['oval', 'ring', 0],
  ]);
  function render(t, dt) {
    const S = R.sim.S;
    R.shake = Math.max(0, R.shake - dt * 1.8);
    R.hurt = Math.max(0, R.hurt - dt * 1.4);
    const sx = R.shake > 0 ? (Math.random() - 0.5) * R.shake * 16 : 0;
    const sy = R.shake > 0 ? (Math.random() - 0.5) * R.shake * 16 : 0;
    R.flashT += dt;
    R.flash = flashCurve(R.flashT);
    const lobby = R.phase === 'lobby';
    const K = S.kid;

    // 1. 房間與會被照亮的東西
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = '#000';
    g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(bgC, sx * DPR, sy * DPR);
    setWorld(g, DPR, sx, sy);
    drawExitOpen(g);
    for (const b of S.barriers) ART.drawBarrierPosts(g, b);
    drawPzBodies(g);
    const kv = kidView();
    const flame = kv ? ART.drawKid(g, kv, t) : null;
    for (const p of smoke) {
      g.globalAlpha = (p.life / p.max) * 0.55;
      g.fillStyle = '#120a18';
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;

    // 2. 乘上光照圖
    buildLight(t, kv, flame, sx, sy);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'multiply';
    g.drawImage(lightC, 0, 0, lightC.width, lightC.height, 0, 0, cv.width, cv.height);
    g.globalCompositeOperation = 'source-over';

    // 3. 自己會發光的東西
    setWorld(g, DPR, sx, sy);
    // 光束裡的灰塵
    g.fillStyle = '#fff6e0';
    for (const m of motes) {
      m.x += (m.vx + Math.sin(t * 0.6 + m.ph) * 5) * dt;
      m.y += (m.vy + Math.cos(t * 0.5 + m.ph) * 3) * dt;
      if (m.x < 0) m.x += VW;
      if (m.x > VW) m.x -= VW;
      if (m.y < 0) m.y += VH;
      if (m.y > VH) m.y -= VH;
      const a = Math.min(1, R.sim.illum(m.x, m.y)) * 0.5;
      if (a < 0.03) continue;
      g.globalAlpha = a;
      g.fillRect(m.x, m.y, m.s, m.s);
    }
    g.globalAlpha = 1;
    drawPzGlow(g, t, lobby);
    for (const b of S.barriers) ART.drawBarrier(g, b, t);
    // 鬼
    const kc = R.sim.kidC();
    const tm = R.sim.teamSlots();
    const tcols = tm.map(colOf);
    for (const gh of S.ghosts) {
      if (gh.born <= 0) continue;
      const fade = gh.born * gh.fade;
      if (gh.mode === 'dash') {
        gh.trail = gh.trail || [];
        gh.trail.push({ x: gh.x, y: gh.y });
        if (gh.trail.length > 9) gh.trail.shift();
        ART.drawDashTrail(g, gh, gh.trail);
      }
      // 要撲過去的鬼會現形（大家才看得到是誰嚇到小孩）
      const strike = gh.mode === 'wind' || gh.mode === 'dash';
      const vis = strike ? fade : clamp(R.sim.illum(gh.x, gh.y, gh.r * 0.6) * 1.4 + R.flash, 0, 1) * fade;
      ART.drawThreat(g, gh, kc, t, fade);
      if (vis > 0.02) ART.drawGhost(g, gh, t, vis);
      if (vis < 0.95) ART.drawEyes(g, gh, t, (1 - vis) * fade);
      // 要所有人一起照的鬼：頭上的燈號告訴大家還差誰
      if (gh.need > 1 && gh.cov.length && !strike) ART.drawLamps(g, gh.x, gh.y - gh.r * 1.3 - 30, tcols, tm.map((s) => gh.cov.includes(s)), t, fade);
    }
    // 小孩頭上的燈號：誰的光還沒照到他
    const wantLamps = !lobby && R.phase !== 'countdown' && !S.done && K.wait < 0 && tm.length > 0;
    R.lampA += ((wantLamps ? (K.lit ? 0.45 : 1) : 0) - R.lampA) * Math.min(1, dt * 8);
    if (kv && R.lampA > 0.02) {
      // 走到封印旁邊時，頭上會擋到封印上的圖：改放在腳下
      const nb = S.cur >= 0 ? S.barriers[S.cur] : null;
      const low = nb && !nb.open && K.s > nb.s - 170;
      ART.drawLamps(g, kv.x, low ? kv.y + 24 : kv.y - 138, tcols, tm.map((s) => K.cov.includes(s)), t, R.lampA);
    }
    if (flame) ART.drawFlame(g, flame.x, flame.y, t, kv.alpha);
    // 火花
    g.globalCompositeOperation = 'lighter';
    for (const p of parts) {
      if (p.soul) continue;
      g.globalAlpha = clamp(p.life / p.max, 0, 1);
      g.fillStyle = p.col;
      g.beginPath();
      g.arc(p.x, p.y, p.sz, 0, Math.PI * 2);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    // 被照散的鬼：一縷白色的魂往上飄
    for (const p of parts) {
      if (!p.soul) continue;
      const k = clamp(p.life / p.max, 0, 1);
      g.save();
      g.globalAlpha = k * 0.8;
      g.translate(p.x + Math.sin((1 - k) * 9) * 6, p.y);
      g.scale(p.sz, p.sz);
      const gl = g.createRadialGradient(0, -6, 2, 0, -6, 26);
      gl.addColorStop(0, 'rgba(235,250,255,0.7)');
      gl.addColorStop(1, 'rgba(235,250,255,0)');
      g.fillStyle = gl;
      g.fillRect(-26, -32, 52, 52);
      g.fillStyle = '#f4fbff';
      g.beginPath();
      g.arc(0, -8, 9, Math.PI, 0);
      g.quadraticCurveTo(9, 8, 0, 18);
      g.quadraticCurveTo(-9, 8, -9, -8);
      g.fill();
      g.restore();
    }
    for (const rg of rings) {
      const k = 1 - rg.life / rg.max;
      g.globalAlpha = 1 - k;
      g.strokeStyle = rg.col;
      g.lineWidth = 4 * (1 - k) + 1;
      g.beginPath();
      g.arc(rg.x, rg.y, rg.r1 * (0.2 + 0.8 * k), 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;
    for (const h of hearts) ART.drawHeartBreak(g, h.x, h.y, h.k);
    // 光圈外框
    for (const b of Object.values(S.beams)) {
      if (!b.has || !api.players[b.slot]) continue;
      const col = colOf(b.slot);
      if (b.on) ART.drawBeamRim(g, b, col, `P${b.slot + 1}`, t);
      else if (b.active && b.bat <= 0) ART.drawDeadBeam(g, b, col, `P${b.slot + 1}`, t);
    }

    warm(g, VW / 2, VH / 2);

    // 4. 暗角；小孩被嚇到時邊緣一紅
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(vigC, 0, 0);
    if (R.hurt > 0.01) {
      const w = cv.width, h = cv.height;
      const rg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.7);
      rg.addColorStop(0, 'rgba(255,20,50,0)');
      rg.addColorStop(1, `rgba(255,20,50,${0.5 * R.hurt})`);
      g.fillStyle = rg;
      g.fillRect(0, 0, w, h);
    }
  }

  /* ------------------------------------------------------------------ */
  /* HUD                                                                  */
  /* ------------------------------------------------------------------ */
  // 封印：一個鎖一道（只有圖：鎖著／打開）
  const sealEls = [];
  function buildSeals() {
    const wrap = $('gh-seals');
    const S = R.sim.S;
    wrap.innerHTML = '';
    sealEls.length = 0;
    for (let i = 0; i < S.barriers.length; i++) {
      const d = document.createElement('span');
      d.className = 'gh-lock';
      wrap.appendChild(d);
      sealEls.push(d);
    }
    $('gh-lvname').textContent = `${R.lv.def.icon} ${tr('ghost.lv.' + R.lv.def.id)}`;
  }
  function updateHud() {
    const S = R.sim.S;
    const K = S.kid;
    $('gh-timer').textContent = fmtT(S.t);
    let hh = '';
    for (let i = 0; i < KID.hearts; i++) hh += `<i class="${i < K.hearts ? 'on' : ''}">♥</i>`;
    if ($('gh-hearts').innerHTML !== hh) $('gh-hearts').innerHTML = hh;
    S.barriers.forEach((b, i) => {
      const d = sealEls[i];
      if (!d) return;
      const cls = `gh-lock${b.open ? ' open' : S.cur === i ? ' cur' : ''}${K.wait === i ? ' wait' : ''}`;
      if (d.className !== cls) d.className = cls;
      const ic = b.open ? '🔓' : '🔒';
      if (d.textContent !== ic) d.textContent = ic;
    });
    // 電量
    let bh = '';
    for (const b of Object.values(S.beams)) {
      const hp = api.players[b.slot];
      if (!hp) continue;
      const pct = Math.round(b.bat * 100);
      const cls = !b.active ? 'off' : b.bat <= 0 ? 'empty' : b.bat < 0.2 ? 'low' : '';
      const tail = b.chg > 0 ? '⚡' : b.bat <= 0 ? tr('ghost.shake') : `${pct}%`;
      bh += `<div class="gh-bchip ${cls}${b.chg > 0 ? ' chg' : ''}" style="--c:${hp.col.hex}"><b>P${b.slot + 1}</b><span class="nm">${esc(hp.name)}</span><span class="bar"><i style="width:${pct}%"></i></span><em>${tail}</em></div>`;
    }
    if ($('gh-bats').innerHTML !== bh) $('gh-bats').innerHTML = bh;
    // 提示
    const w = R.phase === 'playing' ? currentWarn() : null;
    const el = $('gh-warn');
    const key = w ? w.cls + w.html : '';
    if (el.dataset.k !== key) {
      el.dataset.k = key;
      el.classList.toggle('hidden', !w);
      if (w) {
        el.className = 'gh-warn ' + w.cls;
        el.innerHTML = w.html;
      }
    }
  }
  // 遊戲中只剩「誰沒電了」會用文字；鬼、封印、小孩都只用畫面上的圖表示
  function currentWarn() {
    const S = R.sim.S;
    const empty = Object.values(S.beams).filter((b) => b.active && b.bat <= 0 && api.players[b.slot]);
    if (empty.length) return { cls: 'bad', html: tr('ghost.w.empty', { who: empty.map((b) => colName(b.slot)).join(' + ') }) };
    return null;
  }

  let ctTimer = 0;
  function center(html, cls = '', dur = 900) {
    const el = $('gh-center');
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
    const wrap = $('gh-toasts');
    const d = document.createElement('div');
    d.className = 'gh-toast';
    d.style.setProperty('--tc', col || '#fff');
    d.innerHTML = `<span class="ic">${icon || ''}</span><span></span>`;
    d.lastChild.textContent = text;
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
    api.send(hp, { t: 'aspect', a: VW / VH });
  }
  function sendAllState() {
    for (const hp of hubPlayers()) sendState(hp);
  }
  function sendTelemetry() {
    const S = R.sim.S;
    for (const hp of hubPlayers()) {
      if (hp.virtual) continue;
      const b = S.beams[hp.slot];
      api.send(hp, {
        t: 'bat',
        v: b ? Math.round(b.bat * 100) : 100,
        on: b && b.on ? 1 : 0,
        ch: b && b.chg > 0 ? 1 : 0,
        h: S.kid.hearts,
        kid: b && S.kid.cov.includes(hp.slot) ? 1 : 0,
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
    if (R.sim) R.sim.removeBeam(hp.slot);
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
    if (key !== R.teamKey) buildRound(true);
  }

  function onMessage(hp, m) {
    const p = ppOf(hp);
    switch (m.t) {
      case 'sync':
        sendState(hp);
        break;
      case 'p': {
        const x = +m.x, y = +m.y;
        if (!isFinite(x) || !isFinite(y)) return;
        p.tx = clamp(x, 0, 1) * VW;
        p.ty = clamp(y, 0, 1) * VH;
        p.lastIn = now();
        if (!p.has) {
          p.has = true;
          if (R.sim) R.sim.setAim(hp.slot, p.tx, p.ty, true);
          renderSlots();
        }
        break;
      }
      case 'sh': {
        const e = +m.e;
        p.lastIn = now();
        if (R.sim && isFinite(e) && e > 0) {
          R.sim.charge(hp.slot, Math.min(e * 0.08, 0.16));
          S_.crank();
        }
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
    const wrap = $('gh-slots');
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
              ? tr('ghost.mouse')
              : p && p.has
                ? '✔ ' + tr('ghost.gyroOk')
                : tr('ghost.gyroWait');
      d.querySelector('.rl').textContent = hp ? `🔦 ${tr('ghost.col.' + i)}` : '';
    }
    const n = activeHub().length;
    const b = $('gh-start');
    b.disabled = n === 0;
    b.textContent = n ? tr('ghost.startN', { n }) : tr('ghost.waiting');
    $('gh-bot').textContent = tr('ghost.addBot') + ' (B)';
    $('gh-bot').disabled = hubPlayers().length >= 4;
  }
  function renderLevelCards() {
    const wrap = $('gh-levels');
    wrap.innerHTML = '';
    LEVELS.forEach((L, i) => {
      const b = document.createElement('button');
      b.className = 'gh-lvc' + (L.id === R.levelId ? ' on' : '');
      const bs = best[L.id];
      const stars = bs ? '★'.repeat(bs.stars) + '☆'.repeat(3 - bs.stars) : '☆☆☆';
      b.innerHTML = `<span class="k">${i + 1}</span><span class="ic">${L.icon}</span><span class="tx"><b></b><small></small><em>${L.ghosts.map((k) => GHOST_EMOJI[k]).join('')} ${'🔒'.repeat(L.barriers.length)}</em></span><span class="st${bs ? ' got' : ''}">${stars}</span>`;
      b.querySelector('b').textContent = tr('ghost.lv.' + L.id);
      b.querySelector('small').textContent = tr('ghost.lvd.' + L.id);
      b.onclick = () => pickLevel(L.id);
      wrap.appendChild(b);
    });
  }
  function pickLevel(id) {
    if (!LEVEL_BY_ID[id] || R.phase !== 'lobby') return;
    R.levelId = id;
    localStorage.setItem('gp-ghost-level', id);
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
    $('gh-lobby').classList.toggle('hidden', ph !== 'lobby');
    $('gh-hud').classList.toggle('hidden', !(ph === 'countdown' || ph === 'playing' || ph === 'ending'));
    $('gh-results').classList.toggle('hidden', ph !== 'results');
    if (ph === 'lobby') api.dockJoin($('gh-join'), true);
    sendAllState();
  }
  function requestStart(levelId) {
    if (R.phase !== 'lobby' && R.phase !== 'results') return;
    for (const hp of hubPlayers()) if (!isActive(hp)) api.removePlayer(hp);
    if (!activeHub().length) return;
    if (levelId && LEVEL_BY_ID[levelId]) {
      R.levelId = levelId;
      localStorage.setItem('gp-ghost-level', levelId);
    }
    buildRound(true);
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
    const cleared = sc.cleared && !aborted;
    const stars = cleared ? sc.stars : 0;
    const L = R.lv.def;
    const fast = cleared && S.t <= L.par;
    const prev = best[L.id];
    if (cleared && (!prev || stars > prev.stars || (stars === prev.stars && S.t < prev.time))) {
      best[L.id] = { stars, time: Math.round(S.t) };
      localStorage.setItem('gp-ghost-best', JSON.stringify(best));
    }
    setPhase('results');
    $('gh-res-title').textContent = `${tr('ghost.res.title')} · ${L.icon} ${tr('ghost.lv.' + L.id)}`;
    const sub = $('gh-res-sub');
    sub.textContent = tr(cleared ? 'ghost.res.cleared' : 'ghost.res.failed');
    sub.className = 'gh-res-sub ' + (cleared ? 'good' : 'bad');
    $('gh-stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.2 + i * 0.25}s">★</span>`).join('');
    $('gh-res-stats').innerHTML =
      `<div><small>${tr('ghost.res.time')}</small><b>${fmtT(S.t)}</b><span>${tr('ghost.res.par', { t: fmtT(L.par) })}${fast ? ' · ' + tr('ghost.res.fast') : ''}</span></div>` +
      `<div><small>${tr('ghost.res.hearts')}</small><b class="hearts">${'♥'.repeat(Math.max(0, S.kid.hearts))}<i>${'♥'.repeat(KID.hearts - Math.max(0, S.kid.hearts))}</i></b></div>` +
      `<div><small>${tr('ghost.res.ban')}</small><b>${S.banished}</b></div>`;
    const rows = Object.values(S.beams)
      .map((b) => {
        const hp = api.players[b.slot];
        return hp ? { b, hp } : null;
      })
      .filter(Boolean)
      .sort((a, c) => a.b.slot - c.b.slot);
    const awards = {};
    const give = (slot, txt) => (awards[slot] = awards[slot] || []).push(txt);
    if (rows.length > 1) {
      const top = (f, min) => {
        const r = rows.reduce((a, c) => (f(c) > f(a) ? c : a));
        return f(r) > min ? r : null;
      };
      const a1 = top((r) => r.b.st.dmg, 0.1);
      const a2 = top((r) => r.b.st.kid, 1);
      const a3 = top((r) => r.b.st.pz, 0);
      const a4 = top((r) => r.b.st.charge, 0.05);
      if (a1) give(a1.b.slot, tr('ghost.aw.ban'));
      if (a2) give(a2.b.slot, tr('ghost.aw.kid'));
      if (a3) give(a3.b.slot, tr('ghost.aw.found'));
      if (a4) give(a4.b.slot, tr('ghost.aw.charge'));
    }
    $('gh-res-players').innerHTML = rows
      .map(({ b, hp }) => {
        const st = b.st;
        const line = tr('ghost.stat', { b: st.ban, k: Math.round(st.kid), f: st.pz, c: Math.round(st.charge * 100) });
        return `<div class="res-row" style="--c:${hp.col.hex}"><div class="pn">P${hp.slot + 1}</div><div><div class="nm">${esc(hp.name)} <small>🔦 ${tr('ghost.col.' + hp.slot)}</small></div><div class="stats">${esc(line)}</div></div><div class="aw">${(awards[hp.slot] || []).join('<br>')}</div></div>`;
      })
      .join('');
    $('gh-next').textContent = tr('ghost.res.next');
    $('gh-next').classList.toggle('hidden', !cleared);
    for (const { hp } of rows) api.send(hp, { t: 'result', stars, cleared: cleared ? 1 : 0 });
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

    if (R.phase === 'countdown') {
      const left = 3 - R.phaseT;
      const n = Math.ceil(left);
      if (n !== R.cdShown && n > 0) {
        R.cdShown = n;
        center(String(n), '', 700);
        SFX.tick();
      }
      if (left <= 0) {
        S.frozen = false;
        setPhase('playing');
        center(tr('ghost.go'), 'good', 800);
        SFX.go();
      }
    }

    readInputs(dt);
    R.sim.step(dt);
    if (R.phase === 'playing' || R.phase === 'ending') handleEvents();
    else S.events.length = 0;

    if (R.phase === 'playing') {
      if (S.ghosts.some((gh) => gh.frozen)) S_.zap();
      const danger = S.ghosts.reduce((m, gh) => Math.max(m, gh.haunt || 0), 0);
      if (danger > 0.55) S_.heart(danger);
      const nAll = R.sim.needAll();
      for (const b of S.barriers) {
        if (b.open) continue;
        const P = b.pz;
        if (P.type === 'rune') {
          for (const r of P.items) if (r.prog > 0 && r.on.length >= nAll) S_.runeTick(r.prog);
        } else if (P.ok > 0) S_.runeTick(Math.min(1, P.ok / 0.6));
      }
      R.exitHint = Math.max(0, R.exitHint - dt);
      if (S.done) {
        setPhase('ending');
        R.endT = 0;
      }
    }
    if (R.phase === 'ending' || R.phase === 'results') R.exitT += dt;
    if (R.phase === 'ending') {
      R.endT += dt;
      if (R.endT > 2.3) showResults(false);
    }
    // 環境音：風聲、木頭嘎吱
    if (R.phase === 'playing' || R.phase === 'lobby') {
      R.ambT -= dt;
      if (R.ambT <= 0) {
        R.ambT = rand(8, 15);
        if (Math.random() < 0.6) S_.wind();
        else S_.creak();
      }
    }

    stepParticles(dt);
    render(t, dt);

    hudT -= dt;
    if (hudT <= 0 && (R.phase === 'countdown' || R.phase === 'playing' || R.phase === 'ending')) {
      hudT = 1 / 15;
      updateHud();
    }
    telT -= dt;
    if (telT <= 0) {
      telT = 0.15;
      sendTelemetry();
    }
  }

  /* ------------------------------------------------------------------ */
  /* 鍵盤、滑鼠（測試玩家）                                                  */
  /* ------------------------------------------------------------------ */
  const testP = () => {
    const hp = hubPlayers().find((x) => x.virtual === 'test');
    return hp ? ppOf(hp) : null;
  };
  function onKey(e) {
    const k = e.key.toLowerCase();
    if (e.type === 'keyup') {
      keys.delete(k);
      return false;
    }
    if (k === 'r' && testP()) {
      keys.add(k);
      return true;
    }
    if (k === 'enter' || k === ' ') {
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
  $('gh-start').onclick = () => requestStart();
  $('gh-bot').onclick = () => addBot();
  $('gh-back').onclick = () => api.toHub();
  $('gh-next').onclick = () => requestStart(nextLevelId());
  $('gh-again').onclick = () => requestStart();
  $('gh-levels-btn').onclick = () => toLobby();
  $('gh-hub2').onclick = () => api.toHub();
  on(window, 'resize', resize);
  on(window, 'blur', () => {
    keys.clear();
    const p = testP();
    if (p) p.rmb = false;
  });
  on(window, 'pointermove', (e) => {
    const p = testP();
    if (!p) return;
    p.tx = clamp((e.clientX - OX) / SC, 0, VW);
    p.ty = clamp((e.clientY - OY) / SC, 0, VH);
  });
  on(window, 'pointerdown', (e) => {
    const p = testP();
    if (p && e.button === 2) p.rmb = true;
  });
  on(window, 'pointerup', (e) => {
    const p = testP();
    if (p && e.button === 2) p.rmb = false;
  });
  on(cv, 'contextmenu', (e) => {
    if (testP()) e.preventDefault();
  });

  for (const hp of hubPlayers()) ppOf(hp);
  initSlots();
  R.lv = compileLevel(LEVEL_BY_ID[R.levelId]);
  resize();
  buildRound(true);
  renderSlots();
  setPhase('lobby');
  raf = requestAnimationFrame(frame);

  // 測試用掛勾
  window.__ghost = { R, players, requestStart, pickLevel, toLobby, showResults, bg: bgC };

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
      delete window.__ghost;
    },
  };
}
