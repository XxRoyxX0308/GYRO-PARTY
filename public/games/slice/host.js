/* 切水果 — 主畫面（電腦 / 電視）；由 GYRO PARTY 平台載入 */
import './sprites.js';

let cssLoaded = false;
function loadCss() {
  if (cssLoaded) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./slice.css', import.meta.url).href;
  document.head.appendChild(l);
  cssLoaded = true;
}

const TEMPLATE = `
  <canvas id="bg" class="full"></canvas>
  <canvas id="game" class="full"></canvas>
  <div id="lobby" class="layer lobby">
    <div class="lobby-left glass">
      <h1 class="title"><span class="t1">SLICE</span><span class="t2">切水果</span></h1>
      <p class="tagline">手機就是你的刀 · 最多 4 人體感切水果</p>
      <div id="slice-join"></div>
    </div>
    <div class="lobby-right glass">
      <h2>玩家</h2>
      <div class="slots" id="slots"></div>
      <ol class="steps">
        <li>用手機相機<b>掃描 QR code</b> 加入</li>
        <li>像拿遙控器一樣握住手機，<b>頂端對準螢幕</b></li>
        <li><b>揮動手機</b>移動刀子，快速劃過水果就能切開</li>
        <li>多切連斬有加分、金色星果 +5、<b>碰到炸彈扣分又暈眩</b></li>
        <li>發光的 <b>🎁 寶箱果</b>要砍很多下才會打開，<b>切到掉出來的道具</b>就會直接使用</li>
      </ol>
      <div class="round-pick" id="round-pick">回合時間
        <div class="seg" id="round-seg"></div>
      </div>
      <button id="btn-start" class="btn-primary" disabled>等待玩家加入…</button>
      <button id="btn-hub" class="btn-ghost slice-hub">← 選擇其他遊戲</button>
      <div class="sub-hint">手機上也可以按「開始遊戲」 · <kbd>Space</kbd> 開始 · <kbd>M</kbd> 加入滑鼠玩家 · <kbd>Esc</kbd> 結束這局</div>
    </div>
  </div>
  <div id="hud" class="layer hidden">
    <div class="hud-cards" id="hud-cards"></div>
    <div class="hud-timer" id="hud-timer">90</div>
    <div class="toasts" id="toasts"></div>
  </div>
  <div id="center-text" class="layer"></div>
  <div id="results" class="layer hidden">
    <div class="results-box glass">
      <h2>🏆 結算</h2>
      <div id="res-list" class="res-list"></div>
      <div class="res-btns">
        <button id="btn-again" class="btn-primary">再玩一次</button>
        <button id="btn-lobby" class="btn-ghost">回大廳</button>
        <button id="btn-hub2" class="btn-ghost">換遊戲</button>
      </div>
      <div class="sub-hint">手機上也可以按「再玩一次」 · <kbd>Esc</kbd> 回大廳</div>
    </div>
  </div>
  <canvas id="fx" class="full fx"></canvas>
`;

export function create(api) {
  loadCss();
  api.root.innerHTML = TEMPLATE;
  const { TYPES, FRUITS, SCALE } = window.SPSprites;
  const $ = (id) => document.getElementById(id);
  const listeners = [];
  const onEv = (t, ev, fn) => {
    t.addEventListener(ev, fn);
    listeners.push([t, ev, fn]);
  };
  let raf = 0;
  const TAU = Math.PI * 2;

  /* ------------------------------------------------------------------ */
  /* 參數                                                                 */
  /* ------------------------------------------------------------------ */
  const MAX_PLAYERS = 4;
  const ROUND_CHOICES = [60, 90, 120, 180];
  const FRENZY_TIME = 10;
  const CHEST_FIRST = 9; // 開局幾秒後出現第一個寶箱果
  const CHEST_EVERY = [12, 17]; // 之後每隔幾秒
  const CHEST_BREAK_PTS = 3;
  const ITEM_GRACE = 0.3; // 道具掉出後多久才能被切到（避免打開的人順手直接拿走）
  const BOMB_PENALTY = 10;
  const STUN_TIME = 1.6;
  const TRAIL_TIME = 0.14;
  const SLICE_SPEED = 0.65; // 每秒移動多少「畫面高度」才算揮刀
  const COMBO_MIN = 3;

  /* 道具：self＝自己變強、others＝整其他人、all＝全場效果 */
  const ITEMS = {
    big: { icon: '🗡️', name: '巨刃', col: '#ff9f1c', dur: 8, kind: 'self', desc: '刀變超大' },
    double: { icon: '×2', name: '雙倍分數', col: '#ffd23f', dur: 10, kind: 'self', desc: '得分加倍', text: true },
    magnet: { icon: '🧲', name: '磁鐵', col: '#ff5d7a', dur: 8, kind: 'self', desc: '水果被刀吸過來、炸彈被推開' },
    chain: { icon: '⚡', name: '連鎖閃電', col: '#7df9ff', dur: 8, kind: 'self', desc: '切一顆會電到旁邊的水果' },
    shield: { icon: '🛡️', name: '護盾', col: '#46e08a', dur: 12, kind: 'self', desc: '不怕炸彈和別人的道具' },
    freeze: { icon: '❄️', name: '冰凍', col: '#9be7ff', dur: 3.5, kind: 'others', desc: '其他人被凍在原地' },
    flip: { icon: '🔄', name: '左右顛倒', col: '#c77dff', dur: 6, kind: 'others', desc: '其他人的刀左右相反' },
    steal: { icon: '💰', name: '小偷', col: '#ffe066', dur: 0, kind: 'others', desc: '從領先的人偷分數' },
    slow: { icon: '🐢', name: '慢動作', col: '#80ffdb', dur: 6, kind: 'all', desc: '全場水果變慢' },
    rain: { icon: '🌈', name: '水果雨', col: '#ff77e1', dur: 0, kind: 'all', desc: '一大波水果湧出' },
  };
  for (const [id, D] of Object.entries(ITEMS)) D.id = id;
  const ITEM_WEIGHTS = { big: 12, double: 10, magnet: 9, chain: 9, shield: 8, freeze: 12, flip: 9, steal: 8, slow: 8, rain: 8 };
  const TIMED_FX = ['big', 'double', 'magnet', 'chain', 'shield', 'freeze', 'flip'];

  const PLAYER_COLORS = [
    { hex: '#ff4d6d', rgb: '255,77,109' },
    { hex: '#3fa9ff', rgb: '63,169,255' },
    { hex: '#46e08a', rgb: '70,224,138' },
    { hex: '#ffc83d', rgb: '255,200,61' },
  ];

  /* ------------------------------------------------------------------ */
  /* 工具                                                                 */
  /* ------------------------------------------------------------------ */
  const now = () => performance.now() / 1000;
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, k) => a + (b - a) * k;
  const hexRgb = (h) => {
    const n = parseInt(h.slice(1), 16);
    if (h.length === 4) return [(n >> 8) * 17, ((n >> 4) & 15) * 17, (n & 15) * 17].join(',');
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(',');
  };
  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let k = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    k = clamp(k, 0, 1);
    const x = ax + dx * k - px, y = ay + dy * k - py;
    return Math.sqrt(x * x + y * y);
  }
  function seeded(s) {
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = rej;
      document.head.appendChild(s);
    });
  }

  /* ------------------------------------------------------------------ */
  /* 畫布                                                                 */
  /* ------------------------------------------------------------------ */
  const cBg = $('bg'), cGame = $('game'), cFx = $('fx');
  const gb = cBg.getContext('2d');
  const g = cGame.getContext('2d');
  const gx = cFx.getContext('2d');
  let W = 0, H = 0, DPR = 1, R0 = 50, GRAV = 1000;
  let aspectTimer = null;

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    for (const c of [cBg, cGame, cFx]) {
      c.width = Math.round(W * DPR);
      c.height = Math.round(H * DPR);
    }
    R0 = Math.max(26, Math.min(W, H * 1.6) * 0.042);
    GRAV = H * 1.0;
    drawBackground();
    clearTimeout(aspectTimer);
    aspectTimer = setTimeout(() => net.broadcast({ t: 'aspect', a: W / H }), 300);
  }

  function drawBackground() {
    const c = gb;
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    const rnd = seeded(7);
    const pw = Math.max(110, W / 8);
    for (let x = -rnd() * pw * 0.5; x < W; x += pw) {
      const l = 14 + rnd() * 6;
      const hue = 20 + rnd() * 10;
      const grd = c.createLinearGradient(x, 0, x + pw, 0);
      grd.addColorStop(0, `hsl(${hue},36%,${l - 3}%)`);
      grd.addColorStop(0.5, `hsl(${hue},40%,${l + 2}%)`);
      grd.addColorStop(1, `hsl(${hue},36%,${l - 4}%)`);
      c.fillStyle = grd;
      c.fillRect(x, 0, pw, H);
      c.lineWidth = 1;
      for (let k = 0; k < 22; k++) {
        const x0 = x + rnd() * pw;
        const amp = 3 + rnd() * 9;
        const fq = 0.003 + rnd() * 0.01;
        const ph = rnd() * 6;
        c.strokeStyle = rnd() < 0.55 ? `rgba(0,0,0,${0.06 + rnd() * 0.08})` : `rgba(255,220,180,${0.03 + rnd() * 0.05})`;
        c.beginPath();
        for (let y = 0; y <= H + 12; y += 12) {
          const xx = x0 + Math.sin(y * fq + ph) * amp;
          if (y === 0) c.moveTo(xx, y);
          else c.lineTo(xx, y);
        }
        c.stroke();
      }
      if (rnd() < 0.7) {
        const ky = rnd() * H, kx = x + pw * (0.3 + rnd() * 0.4);
        c.fillStyle = 'rgba(0,0,0,0.18)';
        c.beginPath();
        c.ellipse(kx, ky, 5, 9, 0, 0, TAU);
        c.fill();
        for (let k = 1; k < 6; k++) {
          c.strokeStyle = `rgba(0,0,0,${0.13 - k * 0.015})`;
          c.beginPath();
          c.ellipse(kx, ky, 5 + k * 5, 9 + k * 9, 0, 0, TAU);
          c.stroke();
        }
      }
      c.fillStyle = 'rgba(0,0,0,0.6)';
      c.fillRect(x - 1.5, 0, 3, H);
      c.fillStyle = 'rgba(255,220,180,0.07)';
      c.fillRect(x + 1.5, 0, 1, H);
    }
    const v = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.7)');
    c.fillStyle = v;
    c.fillRect(0, 0, W, H);
  }

  /* ------------------------------------------------------------------ */
  /* 狀態                                                                 */
  /* ------------------------------------------------------------------ */
  const players = [null, null, null, null];
  const byCid = new Map();
  let mouseP = null;

  const savedRound = +localStorage.getItem('sp-round');
  const G = {
    phase: 'lobby',
    phaseT: 0,
    clock: 0,
    roundTime: ROUND_CHOICES.includes(savedRound) ? savedRound : 90,
    timeLeft: 90,
    timerShown: -1,
    spawnT: 1,
    practiceT: 1.5,
    chestT: CHEST_FIRST,
    slowUntil: 0,
    queue: [],
    fruits: [],
    items: [],
    bolts: [],
    halves: [],
    parts: [],
    stains: [],
    popups: [],
    rings: [],
    slashes: [],
    shake: 0,
    flash: 0,
    flashCol: '255,255,255',
    frenzyShown: false,
    cdShown: -1,
  };

  const net = { send: (cid, d) => api.send(cid, d), broadcast: (d) => api.broadcast(d) };

  /* ------------------------------------------------------------------ */
  /* 玩家（連線、名單由平台負責，這裡只管遊戲裡的狀態）                          */
  /* ------------------------------------------------------------------ */
  function makePlayer(slot, cid, name) {
    return {
      slot,
      cid,
      name,
      col: PLAYER_COLORS[slot],
      connected: true,
      lastMsg: now(),
      discAt: 0,
      tx: 0.5,
      ty: 0.5,
      x: W * 0.5,
      y: H * 0.5,
      px: W * 0.5,
      py: H * 0.5,
      hasPos: false,
      speed: 0,
      trail: [],
      score: 0,
      sliced: 0,
      bombs: 0,
      maxCombo: 0,
      swipeOn: false,
      swipeN: 0,
      lastFast: 0,
      lastSwish: 0,
      stunUntil: 0,
      fx: {}, // 道具效果：id → 到期時間
      items: 0,
      isMouse: false,
      el: null,
      fxShown: '',
    };
  }

  const has = (p, id, t) => !!p && (p.fx[id] || 0) > t;

  function activeCount() {
    return players.filter((p) => p && p.connected).length;
  }

  // 平台玩家 → 遊戲玩家
  function syncPlayer(hp) {
    let p = players[hp.slot];
    if (!p || p.hub !== hp) {
      if (p) byCid.delete(p.cid);
      p = makePlayer(hp.slot, hp.cid, hp.name);
      p.hub = hp;
      p.isMouse = hp.virtual === 'test';
      if (p.isMouse) {
        p.hasPos = true;
        mouseP = p;
      }
      players[hp.slot] = p;
      byCid.set(hp.cid, p);
    }
    p.name = hp.name;
    p.col = hp.col;
    p.connected = hp.connected || !!hp.virtual;
    return p;
  }
  function sendState(p) {
    if (p.hub.virtual) return;
    net.send(p.cid, { t: 'phase', phase: G.phase });
    net.send(p.cid, { t: 'aspect', a: W / H });
    net.send(p.cid, { t: 'score', score: p.score });
  }
  function onJoin(hp) {
    const p = syncPlayer(hp);
    renderSlots();
    buildHud();
    sendState(p);
  }
  function onLeave(hp) {
    const p = players[hp.slot];
    if (!p || p.hub !== hp) return;
    players[hp.slot] = null;
    byCid.delete(p.cid);
    if (p === mouseP) mouseP = null;
    renderSlots();
    buildHud();
  }
  function onUpdate(hp) {
    const p = players[hp.slot];
    if (p && p.hub === hp) {
      p.connected = hp.connected || !!hp.virtual;
      p.name = hp.name;
    }
    renderSlots();
    buildHud();
  }
  function removePlayer(p) {
    if (p && p.hub) api.removePlayer(p.hub);
  }

  function onMessage(hp, m) {
    const p = players[hp.slot];
    if (!p) return;
    switch (m.t) {
      case 'sync':
        sendState(p);
        break;
      case 'p': {
        const x = +m.x, y = +m.y;
        if (!isFinite(x) || !isFinite(y)) return;
        p.tx = clamp(x, 0, 1);
        p.ty = clamp(y, 0, 1);
        if (!p.hasPos) {
          p.hasPos = true;
          p.x = p.px = p.tx * W;
          p.y = p.py = p.ty * H;
          renderSlots();
        }
        break;
      }
      case 'start':
        requestStart();
        break;
      case 'lobby':
        if (G.phase === 'results') toLobby();
        break;
      case 'hub':
        if (G.phase === 'lobby' || G.phase === 'results') api.toHub();
        break;
      default:
        break;
    }
  }

  /* ------------------------------------------------------------------ */
  /* UI：大廳 / HUD / 結算                                                */
  /* ------------------------------------------------------------------ */
  const slotEls = [];
  function initSlots() {
    const wrap = $('slots');
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const d = document.createElement('div');
      d.className = 'slot';
      d.style.setProperty('--c', PLAYER_COLORS[i].hex);
      d.innerHTML = `<button class="kick" title="移除玩家">✕</button><div class="pn">P${i + 1}</div><div class="nm"></div><div class="st"></div>`;
      d.querySelector('.kick').onclick = () => {
        const p = players[i];
        if (p) api.kick(p.hub);
      };
      wrap.appendChild(d);
      slotEls.push(d);
    }
    renderSlots();
  }

  function renderSlots() {
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const p = players[i];
      const d = slotEls[i];
      if (!d) continue;
      d.classList.toggle('on', !!p);
      d.classList.toggle('off', !!p && !p.connected);
      d.querySelector('.nm').textContent = p ? p.name : '等待加入';
      d.querySelector('.st').textContent = !p
        ? '掃描 QR code'
        : !p.connected
          ? '斷線中…'
          : p.isMouse
            ? '滑鼠控制'
            : p.hasPos
              ? '✔ 已連線 · 陀螺儀 OK'
              : '已連線 · 等待陀螺儀…';
    }
    const n = activeCount();
    const b = $('btn-start');
    b.disabled = n === 0;
    b.textContent = n ? `開始遊戲 ▶（${n} 人）` : '等待玩家加入…';
  }

  function buildHud() {
    const wrap = $('hud-cards');
    wrap.innerHTML = '';
    const groups = [document.createElement('div'), document.createElement('div')];
    groups.forEach((gEl) => {
      gEl.style.display = 'flex';
      gEl.style.gap = '14px';
    });
    for (const p of players) {
      if (!p) continue;
      const d = document.createElement('div');
      d.className = 'hud-card' + (p.connected ? '' : ' off');
      d.style.setProperty('--c', p.col.hex);
      d.innerHTML = `<div class="pn">P${p.slot + 1}</div><div><div class="nm"></div><div class="sc">0</div><div class="tag"></div></div><div class="fxs"></div>`;
      d.querySelector('.nm').textContent = p.name;
      d.querySelector('.sc').textContent = p.score;
      d.querySelector('.tag').textContent = p.connected ? '' : '訊號中斷';
      p.el = d;
      p.fxShown = '';
      groups[p.slot < 2 ? 0 : 1].appendChild(d);
    }
    wrap.appendChild(groups[0]);
    wrap.appendChild(groups[1]);
  }

  function updateScore(p, hurt) {
    if (!p.el) return;
    p.el.querySelector('.sc').textContent = p.score;
    const cls = hurt ? 'hurt' : 'bump';
    p.el.classList.remove('bump', 'hurt');
    void p.el.offsetWidth;
    p.el.classList.add(cls);
  }

  let ctTimer = null;
  function showCenter(html, cls = '', dur = 850) {
    const el = $('center-text');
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

  function setPhase(ph) {
    G.phase = ph;
    G.phaseT = 0;
    api.setPhase(ph);
    $('lobby').classList.toggle('hidden', ph !== 'lobby');
    $('hud').classList.toggle('hidden', !(ph === 'countdown' || ph === 'playing' || ph === 'ending'));
    $('results').classList.toggle('hidden', ph !== 'results');
    net.broadcast({ t: 'phase', phase: ph });
  }

  function requestStart() {
    if (G.phase !== 'lobby' && G.phase !== 'results') return;
    for (const p of players) if (p && !p.connected) removePlayer(p);
    if (!activeCount()) return;
    for (const p of players) {
      if (!p) continue;
      p.score = 0;
      p.sliced = 0;
      p.bombs = 0;
      p.maxCombo = 0;
      p.stunUntil = 0;
      p.swipeOn = false;
      p.swipeN = 0;
      p.fx = {};
      p.items = 0;
      net.send(p.cid, { t: 'score', score: 0 });
    }
    G.timeLeft = G.roundTime;
    G.timerShown = -1;
    G.frenzyShown = false;
    G.spawnT = 0.4;
    G.chestT = CHEST_FIRST;
    G.slowUntil = 0;
    G.queue = [];
    G.cdShown = -1;
    for (const f of G.fruits) f.practice = true;
    buildHud();
    setPhase('countdown');
  }

  function endRound() {
    setPhase('ending');
    showCenter('時間到！', '', 1600);
    SFX.end();
    G.queue = [];
    for (const f of G.fruits) {
      f.practice = true;
      if ((f.T.bomb || f.T.chest) && f.alive) {
        f.alive = false;
        puff(f.x, f.y, f.r);
      }
    }
    for (const it of G.items) puff(it.x, it.y, it.r);
    G.items = [];
    G.slowUntil = 0;
    for (const p of players) {
      if (!p) continue;
      endSwipe(p);
      p.fx = {};
    }
  }

  function showResults() {
    setPhase('results');
    const list = players.filter(Boolean).sort((a, b) => b.score - a.score || b.sliced - a.sliced);
    const el = $('res-list');
    el.innerHTML = '';
    let prev = null, rank = 0;
    list.forEach((p, i) => {
      if (p.score !== prev) {
        rank = i + 1;
        prev = p.score;
      }
      const medal = ['🥇', '🥈', '🥉'][rank - 1] || String(rank);
      const row = document.createElement('div');
      row.className = 'res-row' + (rank === 1 ? ' first' : '');
      row.style.setProperty('--c', p.col.hex);
      row.style.animationDelay = `${i * 0.12}s`;
      row.innerHTML = `<div class="rk">${medal}</div><div class="pn">P${p.slot + 1}</div><div><div class="nm"></div><div class="stats"></div></div><div class="sc">${p.score}</div>`;
      row.querySelector('.nm').textContent = p.name;
      row.querySelector('.stats').textContent = `切了 ${p.sliced} 個 · 最高 ${p.maxCombo} 連斬 · 道具 ${p.items} 個 · 炸彈 ${p.bombs} 次`;
      el.appendChild(row);
      net.send(p.cid, { t: 'result', rank, score: p.score, of: list.length });
    });
    SFX.fanfare();
    const winner = list[0];
    confetti(winner ? winner.col.rgb : '255,255,255');
  }

  function toLobby() {
    for (const p of players) if (p && !p.connected) removePlayer(p);
    setPhase('lobby');
    renderSlots();
  }

  /* ------------------------------------------------------------------ */
  /* 生成水果                                                             */
  /* ------------------------------------------------------------------ */
  // 最近發射過的頂點位置（x、高度都是 0~1），新水果會盡量避開，避免擠成一團
  let recentSpots = [];
  const SPOT_MEMORY = 1.3; // 秒

  function spotScore(xn, hn) {
    const ar = W / H; // 用螢幕實際比例算距離，橫向不會被低估
    let best = 9;
    for (const s of recentSpots) {
      const dx = (xn - s.x) * ar, dy = hn - s.h;
      // 越久以前發射的越不重要（它已經在下墜了）
      const age = (G.clock - s.t) / SPOT_MEMORY;
      best = Math.min(best, Math.hypot(dx, dy) + age * 0.35);
    }
    return best;
  }

  /* spec 省略 = 隨機散開；也可指定 { x0, xp, h, g }（x 為 0~1、h 為頂點高度佔畫面比例） */
  function launch(kind, spec, practice) {
    const T = TYPES[kind];
    const r = R0 * T.size;
    let x0, xp, hf, g;
    if (spec) {
      ({ x0, xp, h: hf, g } = spec);
    } else {
      // 抽好幾個候選位置，挑離最近其他水果最遠的那個
      let best = null, bestS = -1;
      for (let c = 0; c < 6; c++) {
        const cxp = rand(0.08, 0.92);
        const cx0 = clamp(cxp + rand(-0.32, 0.32), 0.03, 0.97); // 起點在畫面下方外，夾住也看不出來
        const ch = rand(0.34, 0.88);
        const s = spotScore(cxp, ch) + Math.random() * 0.05;
        if (s > bestS) { bestS = s; best = [cx0, cxp, ch]; }
      }
      [x0, xp, hf] = best;
    }
    g = g || GRAV * rand(0.8, 1.2); // 每顆輕重不同：有的慢慢飄、有的一閃而過
    const vy = -Math.sqrt(2 * g * H * hf);
    const tp = -vy / g;
    recentSpots.push({ x: xp, h: hf, t: G.clock });
    recentSpots = recentSpots.filter((s) => G.clock - s.t < SPOT_MEMORY);
    const f = {
      kind,
      T,
      x: W * x0,
      y: H + r,
      vx: (W * (xp - x0)) / tp,
      vy,
      g,
      r,
      rot: rand(0, TAU),
      vr: rand(-2.5, 2.5),
      alive: true,
      practice: !!practice,
    };
    G.fruits.push(f);
    return f;
  }

  /* ---------------- 寶箱果 ---------------- */
  function chestHp() {
    return 8 + 3 * (Math.max(1, activeCount()) - 1);
  }

  function makeCracks(seedN) {
    const rnd = seeded(seedN);
    const out = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + rnd() * 0.6;
      let x = Math.cos(a) * 0.95, y = Math.sin(a) * 0.95;
      const pts = [[x, y]];
      let dir = a + Math.PI + (rnd() - 0.5) * 0.8;
      const steps = 3 + ((rnd() * 3) | 0);
      for (let k = 0; k < steps; k++) {
        const l = 0.12 + rnd() * 0.16;
        dir += (rnd() - 0.5) * 1.1;
        x += Math.cos(dir) * l;
        y += Math.sin(dir) * l;
        pts.push([x, y]);
      }
      out.push(pts);
    }
    return out;
  }

  // 限制往上的速度，讓最高點不超過 minY（避免飛出畫面上緣）
  function capRise(o, gv, minY) {
    const room = Math.max(0, o.y - minY);
    const vmax = Math.sqrt(2 * gv * room);
    if (o.vy < -vmax) o.vy = -vmax;
  }

  function launchChest() {
    const f = launch('chest', { x0: rand(0.25, 0.75), xp: rand(0.3, 0.7), h: rand(0.62, 0.76), g: GRAV * 0.3 }, false);
    f.vr = rand(-0.9, 0.9);
    f.hp = f.maxHp = chestHp();
    f.lastHit = {};
    f.hitT = 0;
    f.cracks = makeCracks((Math.random() * 1e9) | 0);
    toast(`🎁 寶箱果來了！砍 ${f.hp} 下打開，切到道具就能使用`, '#d78bff');
    SFX.chestAppear();
    return f;
  }

  function chestHit(f, p, ang, t) {
    f.lastHit[p.slot] = t;
    f.hp--;
    f.hitT = 0.12;
    // 被砍會往刀的方向晃、再往上彈一點，讓它停留在空中久一點
    f.vx = clamp(f.vx + Math.cos(ang) * H * 0.1, -H * 0.3, H * 0.3);
    f.vy = Math.min(f.vy, -H * 0.16); // 小跳一下（不會越砍越往上衝）
    capRise(f, f.g, H * 0.2 + f.r * 0.6);
    f.vr += rand(-1.5, 1.5);
    G.shake = Math.max(G.shake, 0.12);
    for (let i = 0; i < 10; i++) {
      const a = ang + rand(-0.9, 0.9) + (Math.random() < 0.5 ? Math.PI : 0);
      const sp = H * rand(0.2, 0.6);
      G.parts.push({ x: f.x, y: f.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: rand(0.25, 0.5), size: f.r * rand(0.03, 0.07), col: pick(['255,230,140', '255,255,255', '220,150,255']), grav: 0.8 });
    }
    G.slashes.push({ x: f.x, y: f.y, ang, len: f.r * 2.6, life: 0, max: 0.18, col: p.col.rgb });
    SFX.chestHit(1 - f.hp / f.maxHp);
    if (f.hp <= 0) openChest(f, p, ang, t);
    else net.send(p.cid, { t: 'hit', k: 'chest', score: p.score });
  }

  function openChest(f, p, ang, t) {
    f.alive = false;
    const T = f.T;
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    for (const s of [-1, 1]) {
      G.halves.push({ T, x: f.x, y: f.y, vx: nx * s * H * 0.25, vy: ny * s * H * 0.25 - H * 0.2, rot: ang, skin: f.rot - ang, vr: s * rand(2, 4), side: s, r: f.r });
    }
    juice(f.x, f.y, f.r, hexRgb(T.juice), 36, ang);
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * TAU, sp = H * rand(0.2, 0.8);
      G.parts.push({ x: f.x, y: f.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: rand(0.6, 1.2), size: R0 * rand(0.08, 0.16), col: pick(['255,77,109', '63,169,255', '70,224,138', '255,200,61', '215,139,255']), grav: 0.5, kind: 'rect', rot: rand(0, TAU), vrot: rand(-10, 10) });
    }
    G.rings.push({ x: f.x, y: f.y, life: 0, max: 0.6, r0: f.r, r1: H * 0.5, col: '255,225,140', w: 14 });
    G.flash = 0.3;
    G.flashCol = '255,240,200';
    SFX.chestOpen();
    if (G.phase === 'playing') {
      const pts = CHEST_BREAK_PTS * (has(p, 'double', t) ? 2 : 1);
      p.score += pts;
      updateScore(p);
      popup(f.x, f.y - f.r, `破殼 +${pts}`, p.col.hex, 1.4, true);
    }
    net.send(p.cid, { t: 'hit', k: 'chestopen', score: p.score });
    // 掉出道具（3 人以上掉 2 個）
    const n = activeCount() >= 3 ? 2 : 1;
    const ids = pickItems(n);
    ids.forEach((id, i) => {
      const side = n === 1 ? rand(-1, 1) : i === 0 ? -1 : 1;
      const it = {
        id,
        D: ITEMS[id],
        x: clamp(f.x, W * 0.08, W * 0.92),
        y: Math.max(f.y, H * 0.22),
        vx: side * H * rand(0.12, 0.22),
        vy: -H * rand(0.3, 0.4),
        g: GRAV * 0.32,
        r: Math.max(24, R0 * 0.95),
        born: G.clock,
        alive: true,
      };
      capRise(it, it.g, H * 0.12 + it.r);
      G.items.push(it);
    });
  }

  function pickItems(n) {
    const solo = activeCount() <= 1;
    const pool = Object.keys(ITEM_WEIGHTS).filter((id) => !(solo && ITEMS[id].kind === 'others'));
    const out = [];
    for (let k = 0; k < n; k++) {
      const cand = pool.filter((id) => !out.includes(id));
      let sum = 0;
      for (const id of cand) sum += ITEM_WEIGHTS[id];
      let r = Math.random() * sum;
      for (const id of cand) {
        r -= ITEM_WEIGHTS[id];
        if (r <= 0) {
          out.push(id);
          break;
        }
      }
    }
    return out;
  }

  /* ---------------- 道具效果 ---------------- */
  // 通知手機：dur > 0 時手機會顯示倒數
  function itemMsg(o, D, good, text, dur = 0) {
    net.send(o.cid, { t: 'fx', id: D.id, icon: D.icon, name: D.name, col: D.col, dur, good, text });
  }

  function collectItem(it, p, t) {
    it.alive = false;
    const D = it.D;
    p.items++;
    G.rings.push({ x: it.x, y: it.y, life: 0, max: 0.5, r0: it.r, r1: it.r * 4, col: hexRgb(D.col), w: 10 });
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * TAU, sp = H * rand(0.15, 0.5);
      G.parts.push({ x: it.x, y: it.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: rand(0.4, 0.8), size: R0 * rand(0.05, 0.1), col: hexRgb(D.col), grav: 0.3 });
    }
    SFX.item();
    applyItem(it.id, p, t);
  }

  function applyItem(id, p, t) {
    const D = ITEMS[id];
    const tag = `P${p.slot + 1} ${p.name}`;
    const others = players.filter((o) => o && o !== p && o.connected);
    switch (id) {
      case 'big':
      case 'double':
      case 'magnet':
      case 'chain':
      case 'shield':
        p.fx[id] = t + D.dur;
        toast(`${tag} 拿到 <b>${D.icon} ${D.name}</b>：${D.desc} ${D.dur} 秒`, D.col);
        itemMsg(p, D, true, `${D.desc} ${D.dur} 秒！`, D.dur);
        popup(p.x, p.y - R0, `${D.icon} ${D.name}`, D.col, 1.2, true);
        break;
      case 'freeze':
      case 'flip': {
        const hit = [];
        for (const o of others) {
          if (has(o, 'shield', t)) {
            popup(o.x, o.y - R0, '🛡️ 擋下！', '#46e08a', 1.1, true);
            itemMsg(o, D, true, `護盾擋下了 P${p.slot + 1} 的${D.name}！`);
            SFX.block();
            continue;
          }
          o.fx[id] = t + D.dur;
          if (id === 'freeze') {
            endSwipe(o);
            o.trail = [];
          }
          hit.push(o);
          itemMsg(o, D, false, id === 'freeze' ? `被 P${p.slot + 1} 冰凍了！` : `被 P${p.slot + 1} 弄得左右顛倒！`, D.dur);
        }
        toast(`${tag} 使用 <b>${D.icon} ${D.name}</b>：${hit.length ? `${hit.map((o) => `P${o.slot + 1}`).join('、')} ${D.desc.replace('其他人', '')} ${D.dur} 秒` : '可惜全被擋下'}`, D.col);
        itemMsg(p, D, true, hit.length ? `${D.name}成功！影響 ${hit.length} 人` : '被護盾擋下了…');
        if (id === 'freeze') SFX.freeze();
        else SFX.flip();
        break;
      }
      case 'steal': {
        const cand = others.filter((o) => !has(o, 'shield', t) && o.score > 0).sort((a, b) => b.score - a.score);
        const v = cand[0];
        if (!v) {
          toast(`${tag} 使用 <b>💰 小偷</b>：沒有東西可以偷 😅`, D.col);
          itemMsg(p, D, true, '沒有東西可以偷 😅');
          break;
        }
        const amt = Math.min(v.score, clamp(Math.round(v.score * 0.25), 3, 15));
        v.score -= amt;
        p.score += amt;
        updateScore(v, true);
        updateScore(p);
        popup(v.x, v.y - R0, `💸 -${amt}`, '#ff5470', 1.2, true);
        popup(p.x, p.y - R0, `💰 +${amt}`, p.col.hex, 1.4, true);
        net.send(v.cid, { t: 'score', score: v.score });
        net.send(p.cid, { t: 'score', score: p.score });
        itemMsg(v, D, false, `被 P${p.slot + 1} 偷走 ${amt} 分！`);
        itemMsg(p, D, true, `從 P${v.slot + 1} 偷到 ${amt} 分！`);
        toast(`${tag} 使用 <b>💰 小偷</b>：從 P${v.slot + 1} 偷走 ${amt} 分！`, D.col);
        SFX.steal();
        break;
      }
      case 'slow':
        G.slowUntil = G.clock + D.dur;
        toast(`${tag} 使用 <b>🐢 慢動作</b>：全場水果變慢 ${D.dur} 秒`, D.col);
        for (const o of players) if (o) itemMsg(o, D, true, o === p ? `全場慢動作 ${D.dur} 秒！` : `P${p.slot + 1} 開了慢動作`, D.dur);
        SFX.slow();
        break;
      case 'rain':
        for (let i = 0; i < 14; i++) {
          const kind = Math.random() < 0.18 ? 'gold' : pick(FRUITS);
          G.queue.push({ at: G.clock + i * 0.1 + rand(0, 0.1), fn: () => launch(kind, null, false) });
        }
        toast(`${tag} 使用 <b>🌈 水果雨</b>！`, D.col);
        itemMsg(p, D, true, '水果雨來了，快切！');
        SFX.frenzy();
        break;
      default:
        break;
    }
  }

  /* ---------------- 畫面下方的道具通知 ---------------- */
  function toast(html, col) {
    const wrap = $('toasts');
    if (!wrap) return;
    const d = document.createElement('div');
    d.className = 'toast';
    d.style.setProperty('--tc', col || '#fff');
    d.innerHTML = html;
    wrap.appendChild(d);
    while (wrap.children.length > 3) wrap.removeChild(wrap.firstChild);
    setTimeout(() => d.classList.add('out'), 2800);
    setTimeout(() => d.remove(), 3200);
  }

  function spawnWave() {
    const prog = clamp(1 - G.timeLeft / G.roundTime, 0, 1);
    const np = Math.max(1, activeCount());
    const frenzy = G.timeLeft <= FRENZY_TIME;
    let n = randInt(1, 2 + Math.floor(prog * 2.5)) + Math.round((np - 1) * rand(0.5, 1));
    if (frenzy) n += randInt(1, 2);
    n = Math.min(n, 9);
    const bombChance = frenzy || G.timeLeft > G.roundTime - 4 ? 0 : lerp(0.08, 0.2, prog) * (n === 1 ? 0.5 : 1);
    const maxBombs = 1 + Math.floor(n / 4);
    let bombs = 0;
    // 大多是隨機散開；偶爾來一排斜線（可以一刀連斬）或從兩側交叉飛出
    const roll = Math.random();
    const pattern = n >= 3 && roll < 0.15 ? 'line' : n >= 2 && roll < 0.32 ? 'sides' : 'scatter';
    // 整波水果在這段時間內陸續丟出，而不是同一瞬間
    const spread = clamp(G.spawnT * 0.9, 0.2, 1.3);
    const line = {
      g: GRAV * rand(0.85, 1.1),
      a: rand(0.1, 0.3),
      b: rand(0.7, 0.9),
      h0: rand(0.36, 0.5),
      h1: rand(0.65, 0.85),
    };
    if (Math.random() < 0.5) [line.h0, line.h1] = [line.h1, line.h0];
    const lineT = Math.random() * 0.1;
    for (let i = 0; i < n; i++) {
      let kind;
      if (Math.random() < bombChance && bombs < maxBombs) {
        kind = 'bomb';
        bombs++;
      } else if (Math.random() < (frenzy ? 0.07 : 0.035)) kind = 'gold';
      else kind = pick(FRUITS);
      let spec = null, delay;
      const k = n > 1 ? i / (n - 1) : 0.5;
      if (pattern === 'line') {
        const xp = lerp(line.a, line.b, k) + rand(-0.02, 0.02);
        spec = { x0: clamp(xp + rand(-0.06, 0.06), 0.05, 0.95), xp, h: lerp(line.h0, line.h1, k), g: line.g };
        delay = lineT + rand(0, 0.04);
      } else if (pattern === 'sides') {
        const left = (i + (Math.random() < 0.5 ? 1 : 0)) % 2 === 0;
        spec = {
          x0: left ? rand(-0.02, 0.12) : rand(0.88, 1.02),
          xp: left ? rand(0.3, 0.85) : rand(0.15, 0.7),
          h: rand(0.34, 0.85),
        };
        delay = rand(0, spread);
      } else {
        delay = rand(0, spread);
      }
      G.queue.push({ at: G.clock + delay, fn: () => launch(kind, spec, false) });
    }
  }

  /* ------------------------------------------------------------------ */
  /* 切水果 / 炸彈                                                        */
  /* ------------------------------------------------------------------ */
  function popup(x, y, text, col, scale = 1, big = false) {
    G.popups.push({ x: clamp(x, W * 0.08, W * 0.92), y: clamp(y, H * 0.12, H * 0.9), text, col, scale, big, life: 0, max: big ? 1.3 : 0.9 });
  }

  function juice(x, y, r, rgb, n, ang) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = H * rand(0.12, 0.6);
      const push = H * 0.35 * Math.random();
      G.parts.push({
        x, y,
        vx: Math.cos(a) * sp + Math.cos(ang) * push,
        vy: Math.sin(a) * sp + Math.sin(ang) * push - H * 0.15,
        life: 0,
        max: rand(0.45, 0.95),
        size: r * rand(0.05, 0.13),
        col: rgb,
        grav: 1,
      });
    }
  }

  function puff(x, y, r) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU;
      G.parts.push({ x, y, vx: Math.cos(a) * H * 0.08, vy: Math.sin(a) * H * 0.08, life: 0, max: rand(0.5, 0.9), size: r * rand(0.2, 0.4), col: '120,120,130', grav: -0.05, kind: 'smoke' });
    }
  }

  function sliceFruit(f, p, ang, t, chained) {
    f.alive = false;
    const T = f.T;
    if (T.bomb) {
      bombHit(f, p, t);
      return;
    }
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    const sep = H * 0.16;
    for (const s of [-1, 1]) {
      G.halves.push({
        T,
        x: f.x + nx * s * f.r * 0.08,
        y: f.y + ny * s * f.r * 0.08,
        vx: f.vx * 0.5 + nx * s * sep + Math.cos(ang) * H * 0.08,
        vy: Math.min(f.vy, 0) * 0.35 + ny * s * sep - H * 0.12,
        rot: ang,
        skin: f.rot - ang,
        vr: s * rand(1.5, 4.5),
        side: s,
        r: f.r,
      });
    }
    const rgb = hexRgb(T.juice);
    juice(f.x, f.y, f.r, rgb, T.special ? 30 : 18, ang);
    if (T.splats.length) {
      G.stains.push({ x: f.x, y: f.y, img: pick(T.splats), rot: rand(0, TAU), size: f.r * SCALE * rand(1.1, 1.5), life: 0, max: 7 });
      if (G.stains.length > 40) G.stains.shift();
    }
    G.slashes.push({ x: f.x, y: f.y, ang, len: f.r * 3, life: 0, max: 0.2, col: p.col.rgb });

    const scoring = !f.practice && G.phase === 'playing';
    if (T.special) {
      SFX.golden();
      G.rings.push({ x: f.x, y: f.y, life: 0, max: 0.5, r0: f.r, r1: f.r * 4, col: '255,215,80', w: 6 });
    } else SFX.slice();

    if (scoring) {
      const pts = T.pts * (has(p, 'double', t) ? 2 : 1);
      p.score += pts;
      p.sliced++;
      p.swipeN++;
      popup(f.x, f.y - f.r, `+${pts}`, p.col.hex, T.special || pts > 1 ? 1.5 : 1);
      updateScore(p);
    }
    net.send(p.cid, { t: 'hit', k: T.special ? 'gold' : 'fruit', score: p.score });

    // 連鎖閃電：電到附近最多 2 顆水果（不會再往下連）
    if (!chained && has(p, 'chain', t)) {
      const reach = Math.max(H * 0.28, R0 * 5);
      const near = G.fruits
        .filter((o) => o.alive && !o.T.bomb && !o.T.chest && Math.hypot(o.x - f.x, o.y - f.y) < reach)
        .sort((a, b) => Math.hypot(a.x - f.x, a.y - f.y) - Math.hypot(b.x - f.x, b.y - f.y))
        .slice(0, 2);
      for (const o of near) {
        addBolt(f.x, f.y, o.x, o.y);
        sliceFruit(o, p, Math.atan2(o.y - f.y, o.x - f.x), t, true);
      }
      if (near.length) SFX.zap();
    }
  }

  function addBolt(x1, y1, x2, y2) {
    const pts = [[x1, y1]];
    const n = 7;
    const len = Math.hypot(x2 - x1, y2 - y1);
    const nx = -(y2 - y1) / (len || 1), ny = (x2 - x1) / (len || 1);
    for (let i = 1; i < n; i++) {
      const k = i / n;
      const off = rand(-1, 1) * len * 0.12;
      pts.push([lerp(x1, x2, k) + nx * off, lerp(y1, y2, k) + ny * off]);
    }
    pts.push([x2, y2]);
    G.bolts.push({ pts, life: 0, max: 0.28 });
  }

  function bombHit(f, p, t) {
    G.rings.push({ x: f.x, y: f.y, life: 0, max: 0.55, r0: f.r, r1: H * 0.7, col: '255,210,140', w: 18 });
    G.rings.push({ x: f.x, y: f.y, life: -0.08, max: 0.5, r0: f.r, r1: H * 0.45, col: '255,120,60', w: 10 });
    G.flash = 0.75;
    G.flashCol = '255,236,210';
    G.shake = Math.max(G.shake, 0.55);
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * TAU;
      const sp = H * rand(0.2, 0.9);
      G.parts.push({ x: f.x, y: f.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: rand(0.3, 0.7), size: f.r * rand(0.06, 0.16), col: pick(['255,220,120', '255,150,50', '255,90,40']), grav: 0.6 });
    }
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * TAU;
      G.parts.push({ x: f.x, y: f.y, vx: Math.cos(a) * H * rand(0.05, 0.2), vy: Math.sin(a) * H * rand(0.05, 0.2), life: 0, max: rand(0.8, 1.5), size: f.r * rand(0.3, 0.6), col: '70,70,80', grav: -0.08, kind: 'smoke' });
    }
    const scoring = !f.practice && G.phase === 'playing';
    if (scoring && has(p, 'shield', t)) {
      // 護盾擋下炸彈：只有爆炸特效，不扣分不暈眩
      G.flash = 0.35;
      SFX.bomb();
      SFX.block();
      popup(f.x, f.y, '🛡️ 擋下！', '#46e08a', 1.5, true);
      net.send(p.cid, { t: 'hit', k: 'block', score: p.score });
      return;
    }
    SFX.bomb();
    if (scoring) {
      const loss = Math.min(p.score, BOMB_PENALTY);
      p.score -= loss;
      p.bombs++;
      p.stunUntil = t + STUN_TIME;
      popup(f.x, f.y, `💥 -${loss}`, '#ff5470', 1.5, true);
      updateScore(p, true);
    } else {
      p.stunUntil = t + 0.6;
    }
    p.swipeOn = false;
    p.swipeN = 0;
    net.send(p.cid, { t: 'hit', k: 'bomb', score: p.score, stun: scoring ? STUN_TIME : 0.6 });
  }

  function endSwipe(p) {
    p.swipeOn = false;
    const n = p.swipeN;
    p.swipeN = 0;
    if (G.phase !== 'playing' || n <= 0) return;
    p.maxCombo = Math.max(p.maxCombo, n);
    if (n >= COMBO_MIN) {
      const bonus = n * (has(p, 'double', now()) ? 2 : 1);
      p.score += bonus;
      updateScore(p);
      popup(p.x, p.y - R0, `${n} 連斬！+${bonus}`, p.col.hex, 1.5, true);
      SFX.combo(n);
      net.send(p.cid, { t: 'hit', k: 'combo', n, score: p.score });
    }
  }

  function confetti(rgb) {
    const cols = [rgb, '255,77,109', '63,169,255', '70,224,138', '255,200,61', '255,255,255'];
    for (let i = 0; i < 140; i++) {
      G.parts.push({
        x: rand(0, W),
        y: rand(-H * 0.3, -10),
        vx: rand(-0.1, 0.1) * H,
        vy: rand(0, 0.3) * H,
        life: 0,
        max: rand(2.5, 4.5),
        size: R0 * rand(0.1, 0.2),
        col: pick(cols),
        grav: 0.25,
        kind: 'rect',
        rot: rand(0, TAU),
        vrot: rand(-8, 8),
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* 更新                                                                 */
  /* ------------------------------------------------------------------ */
  // 巨刃：刀的判定範圍變大
  function bladeR(p, t) {
    return has(p, 'big', t) ? R0 * 1.1 : 0;
  }

  function updatePlayers(dt, t) {
    const k = 1 - Math.exp(-dt * 30);
    for (const p of players) {
      if (!p) continue;
      p.px = p.x;
      p.py = p.y;
      const frozen = has(p, 'freeze', t);
      if (!frozen) {
        // 左右顛倒：目標位置鏡像
        const tx = has(p, 'flip', t) ? 1 - p.tx : p.tx;
        p.x += (tx * W - p.x) * k;
        p.y += (p.ty * H - p.y) * k;
      }
      const dist = Math.hypot(p.x - p.px, p.y - p.py);
      p.speed = p.speed * 0.4 + (dist / Math.max(dt, 1e-3)) * 0.6;
      if (!frozen) p.trail.push({ x: p.x, y: p.y, t });
      while (p.trail.length > (frozen ? 0 : 2) && t - p.trail[0].t > TRAIL_TIME) p.trail.shift();

      const stunned = t < p.stunUntil;
      const fast = p.hasPos && p.connected && !stunned && !frozen && p.speed > H * SLICE_SPEED;
      if (fast) {
        if (!p.swipeOn) {
          p.swipeOn = true;
          p.swipeN = 0;
        }
        if (p.speed > H * 2.2 && t - p.lastSwish > 0.3) {
          p.lastSwish = t;
          SFX.swish();
        }
        p.lastFast = t;
        const ang = Math.atan2(p.y - p.py, p.x - p.px);
        const blade = bladeR(p, t);
        for (const f of G.fruits) {
          if (!f.alive || segDist(f.x, f.y, p.px, p.py, p.x, p.y) >= f.r * 0.95 + blade) continue;
          if (f.T.chest) {
            // 寶箱果：同一個人每 0.16 秒最多算一刀
            if (t - (f.lastHit[p.slot] || 0) > 0.16) chestHit(f, p, ang, t);
            continue;
          }
          sliceFruit(f, p, ang, t);
          if (t < p.stunUntil) break;
        }
        if (G.phase === 'playing') {
          for (const it of G.items) {
            if (it.alive && G.clock - it.born > ITEM_GRACE && segDist(it.x, it.y, p.px, p.py, p.x, p.y) < it.r * 1.1 + blade) {
              collectItem(it, p, t);
            }
          }
        }
      } else if (p.swipeOn && t - p.lastFast > 0.22) {
        endSwipe(p);
      }
    }
  }

  function update(dt, t) {
    G.clock += dt;
    G.phaseT += dt;

    updatePlayers(dt, t);

    if (G.phase === 'lobby') {
      if (players.some((p) => p && p.hasPos)) {
        G.practiceT -= dt;
        if (G.practiceT <= 0 && G.fruits.length < 4) {
          G.practiceT = rand(1.6, 2.6);
          launch(pick(FRUITS), null, true);
        }
      }
    } else if (G.phase === 'countdown') {
      const n = Math.ceil(3 - G.phaseT);
      if (n > 0 && n !== G.cdShown) {
        G.cdShown = n;
        showCenter(String(n), '', 700);
        SFX.tick();
      }
      if (G.phaseT >= 3) {
        setPhase('playing');
        showCenter('開始！', '', 600);
        SFX.go();
      }
    } else if (G.phase === 'playing') {
      G.timeLeft -= dt;
      if (G.timeLeft <= FRENZY_TIME && !G.frenzyShown) {
        G.frenzyShown = true;
        showCenter('狂熱時間！<small>最後 10 秒 · 沒有炸彈</small>', 'frenzy', 1400);
        SFX.frenzy();
        net.broadcast({ t: 'frenzy' });
      }
      const slowNow = G.clock < G.slowUntil;
      G.spawnT -= dt * (slowNow ? 0.7 : 1);
      // 寶箱果：同一時間只會有一個（連同還沒被拿走的道具）
      G.chestT -= dt;
      if (G.chestT <= 0) {
        if (G.timeLeft < 6) G.chestT = 999;
        else if (G.fruits.some((f) => f.T.chest) || G.items.length) G.chestT = 2;
        else {
          launchChest();
          G.chestT = rand(CHEST_EVERY[0], CHEST_EVERY[1]);
        }
      }
      if (G.spawnT <= 0 && G.fruits.length < 20) {
        const prog = clamp(1 - G.timeLeft / G.roundTime, 0, 1);
        let iv = lerp(1.6, 0.95, prog);
        if (G.timeLeft <= FRENZY_TIME) iv *= 0.45;
        G.spawnT = iv * rand(0.8, 1.2);
        spawnWave();
      }
      if (G.timeLeft <= 0) {
        G.timeLeft = 0;
        endRound();
      }
    } else if (G.phase === 'ending') {
      if (G.phaseT > 2.4) showResults();
    }

    const sec = Math.ceil(G.timeLeft);
    if (sec !== G.timerShown) {
      G.timerShown = sec;
      const el = $('hud-timer');
      el.textContent = sec;
      el.classList.toggle('warn', sec <= FRENZY_TIME && G.phase === 'playing');
    }

    // 延遲生成
    if (G.queue.length) {
      const due = G.queue.filter((q) => q.at <= G.clock);
      if (due.length) {
        G.queue = G.queue.filter((q) => q.at > G.clock);
        if (G.phase === 'playing') due.forEach((q) => q.fn());
      }
    }

    // 慢動作：水果、道具、碎片都變慢（玩家的刀不受影響）
    const pdt = G.clock < G.slowUntil ? dt * 0.4 : dt;
    const magnets = players.filter((p) => p && p.hasPos && has(p, 'magnet', t));
    const magR = H * 0.42;
    for (const f of G.fruits) {
      // 磁鐵：吸水果、推炸彈（寶箱果太重吸不動）
      if (magnets.length && !f.T.chest && !f.practice) {
        for (const p of magnets) {
          const dx = p.x - f.x, dy = p.y - f.y;
          const d = Math.hypot(dx, dy);
          if (d > magR || d < 1) continue;
          const pull = H * 4.5 * (1 - d / magR) * (f.T.bomb ? -0.8 : 1);
          f.vx += (dx / d) * pull * pdt;
          f.vy += (dy / d) * pull * pdt;
          f.vx *= 1 - 1.8 * pdt;
          f.vy *= 1 - 1.2 * pdt;
        }
      }
      f.vy += (f.g || GRAV) * pdt;
      f.x += f.vx * pdt;
      f.y += f.vy * pdt;
      f.rot += f.vr * pdt;
      if (f.T.chest) {
        // 寶箱果碰到左右邊緣會彈回來
        if ((f.x < f.r && f.vx < 0) || (f.x > W - f.r && f.vx > 0)) f.vx *= -0.7;
        if (f.y < f.r * 0.8 && f.vy < 0) f.vy *= -0.3;
        f.hitT = Math.max(0, f.hitT - dt);
      }
      if (f.vy > 0 && f.y > H + f.r * 2) f.alive = false;
    }
    G.fruits = G.fruits.filter((f) => f.alive);

    for (const it of G.items) {
      it.vy += it.g * pdt;
      it.vy = Math.min(it.vy, H * 0.32); // 慢慢飄下來
      it.x += it.vx * pdt;
      it.y += it.vy * pdt;
      it.vx *= 1 - 0.6 * pdt;
      if ((it.x < it.r && it.vx < 0) || (it.x > W - it.r && it.vx > 0)) it.vx *= -0.8;
      if (it.y > H + it.r * 2) it.alive = false;
    }
    G.items = G.items.filter((it) => it.alive);
    for (const b of G.bolts) b.life += dt;
    G.bolts = G.bolts.filter((b) => b.life < b.max);

    for (const h of G.halves) {
      h.vy += GRAV * pdt;
      h.x += h.vx * pdt;
      h.y += h.vy * pdt;
      h.rot += h.vr * pdt;
    }
    G.halves = G.halves.filter((h) => h.y < H + h.r * 2.5);

    for (const q of G.parts) {
      q.life += dt;
      q.vy += GRAV * q.grav * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      if (q.kind === 'smoke') {
        q.vx *= 1 - 2 * dt;
        q.vy *= 1 - 2 * dt;
      } else if (q.kind === 'rect') {
        q.rot += q.vrot * dt;
        q.vx *= 1 - 0.8 * dt;
        q.vy = Math.min(q.vy, H * 0.35);
      }
    }
    G.parts = G.parts.filter((q) => q.life < q.max);
    if (G.parts.length > 900) G.parts.splice(0, G.parts.length - 900);

    for (const s of G.stains) s.life += dt;
    G.stains = G.stains.filter((s) => s.life < s.max);
    for (const o of G.popups) o.life += dt;
    G.popups = G.popups.filter((o) => o.life < o.max);
    for (const o of G.rings) o.life += dt;
    G.rings = G.rings.filter((o) => o.life < o.max);
    for (const o of G.slashes) o.life += dt;
    G.slashes = G.slashes.filter((o) => o.life < o.max);

    G.shake = Math.max(0, G.shake - dt * 1.4);
    G.flash = Math.max(0, G.flash - dt * 1.6);
  }

  /* ------------------------------------------------------------------ */
  /* 繪製                                                                 */
  /* ------------------------------------------------------------------ */
  function drawChest(f, t) {
    const size = f.r * SCALE;
    // 彩虹光暈
    const pulse = 0.7 + 0.3 * Math.sin(t * 5);
    const hue = (t * 120) % 360;
    const gr = g.createRadialGradient(f.x, f.y, f.r * 0.7, f.x, f.y, f.r * 1.8);
    gr.addColorStop(0, `hsla(${hue},100%,70%,${0.55 * pulse})`);
    gr.addColorStop(1, `hsla(${hue + 60},100%,60%,0)`);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(f.x, f.y, f.r * 1.8, 0, TAU);
    g.fill();
    const sq = 1 + f.hitT * 1.2; // 被砍時抖一下
    g.save();
    g.translate(f.x, f.y);
    g.rotate(f.rot);
    g.scale(sq, 2 - sq);
    g.drawImage(f.T.whole, -size / 2, -size / 2, size, size);
    // 裂痕：越接近打開越多
    const dmg = 1 - f.hp / f.maxHp;
    const shown = Math.floor(dmg * f.cracks.length + 0.001);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 0; i < shown; i++) {
      const c = f.cracks[i];
      for (const [w, col] of [[f.r * 0.09, 'rgba(255,240,180,0.85)'], [f.r * 0.04, 'rgba(40,0,60,0.95)']]) {
        g.lineWidth = w;
        g.strokeStyle = col;
        g.beginPath();
        c.forEach(([x, y], k) => (k ? g.lineTo(x * f.r, y * f.r) : g.moveTo(x * f.r, y * f.r)));
        g.stroke();
      }
    }
    if (f.hitT > 0) {
      g.globalAlpha = f.hitT / 0.12 * 0.6;
      g.globalCompositeOperation = 'lighter';
      g.drawImage(f.T.whole, -size / 2, -size / 2, size, size);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
    }
    g.restore();
    // 剩餘血量環＋數字
    const rr = f.r * 1.22;
    g.lineWidth = Math.max(4, f.r * 0.09);
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(0,0,0,0.45)';
    g.beginPath();
    g.arc(f.x, f.y, rr, 0, TAU);
    g.stroke();
    g.strokeStyle = `hsl(${lerp(120, 0, dmg)},90%,60%)`;
    g.beginPath();
    g.arc(f.x, f.y, rr, -Math.PI / 2, -Math.PI / 2 + TAU * (f.hp / f.maxHp));
    g.stroke();
    const fs = Math.round(f.r * 0.5);
    g.font = `900 ${fs}px "Arial Black", "Microsoft JhengHei", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = Math.max(3, fs * 0.18);
    g.strokeStyle = 'rgba(20,0,30,0.9)';
    g.strokeText(`×${f.hp}`, f.x, f.y - rr - fs * 0.55);
    g.fillStyle = '#fff';
    g.fillText(`×${f.hp}`, f.x, f.y - rr - fs * 0.55);
  }

  function drawIcon(c, D, x, y, size) {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (D.text) {
      c.font = `900 ${Math.round(size * 0.8)}px "Arial Black", sans-serif`;
      c.lineWidth = Math.max(3, size * 0.12);
      c.strokeStyle = 'rgba(60,30,0,0.9)';
      c.strokeText(D.icon, x, y + size * 0.04);
      c.fillStyle = D.col;
      c.fillText(D.icon, x, y + size * 0.04);
    } else {
      c.font = `${Math.round(size)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
      c.fillStyle = '#fff';
      c.fillText(D.icon, x, y + size * 0.06);
    }
  }

  function drawItem(it, t) {
    const D = it.D;
    const rgb = hexRgb(D.col);
    const bob = Math.sin(t * 4 + it.born) * it.r * 0.06;
    const x = it.x, y = it.y + bob;
    const ready = G.clock - it.born > ITEM_GRACE;
    const gr = g.createRadialGradient(x, y, it.r * 0.5, x, y, it.r * 2);
    gr.addColorStop(0, `rgba(${rgb},0.6)`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, it.r * 2, 0, TAU);
    g.fill();
    // 泡泡
    g.beginPath();
    g.arc(x, y, it.r, 0, TAU);
    const bg = g.createRadialGradient(x - it.r * 0.3, y - it.r * 0.35, it.r * 0.1, x, y, it.r);
    bg.addColorStop(0, 'rgba(255,255,255,0.55)');
    bg.addColorStop(0.5, `rgba(${rgb},0.35)`);
    bg.addColorStop(1, 'rgba(20,10,30,0.75)');
    g.fillStyle = bg;
    g.fill();
    g.lineWidth = Math.max(3, it.r * 0.1);
    g.strokeStyle = ready ? `rgba(${rgb},${0.75 + 0.25 * Math.sin(t * 10)})` : 'rgba(255,255,255,0.4)';
    g.stroke();
    drawIcon(g, D, x, y, it.r * 1.05);
    // 名稱
    const fs = Math.max(13, Math.round(it.r * 0.42));
    g.font = `900 ${fs}px "Microsoft JhengHei", "PingFang TC", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    g.lineWidth = Math.max(3, fs * 0.22);
    g.strokeStyle = 'rgba(15,5,20,0.9)';
    g.strokeText(D.name, x, y + it.r * 1.12);
    g.fillStyle = D.col;
    g.fillText(D.name, x, y + it.r * 1.12);
  }

  function drawFruit(f, t) {
    if (f.T.chest) return drawChest(f, t);
    const size = f.r * SCALE;
    if (f.T.special || f.T.bomb) {
      const pulse = 0.75 + 0.25 * Math.sin(t * (f.T.bomb ? 14 : 6));
      const col = f.T.bomb ? '255,40,60' : '255,215,80';
      const gr = g.createRadialGradient(f.x, f.y, f.r * 0.6, f.x, f.y, f.r * 1.9);
      gr.addColorStop(0, `rgba(${col},${0.45 * pulse})`);
      gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr;
      g.beginPath();
      g.arc(f.x, f.y, f.r * 1.9, 0, TAU);
      g.fill();
    }
    g.save();
    g.translate(f.x, f.y);
    g.rotate(f.rot);
    g.drawImage(f.T.whole, -size / 2, -size / 2, size, size);
    g.restore();
    if (f.T.bomb) {
      // 引信火花
      const lx = f.r * 0.92, ly = -f.r * 0.92;
      const c = Math.cos(f.rot), s = Math.sin(f.rot);
      const sx = f.x + lx * c - ly * s, sy = f.y + lx * s + ly * c;
      const gr = g.createRadialGradient(sx, sy, 0, sx, sy, f.r * 0.45);
      gr.addColorStop(0, 'rgba(255,255,220,1)');
      gr.addColorStop(0.3, 'rgba(255,200,60,0.8)');
      gr.addColorStop(1, 'rgba(255,120,0,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(sx, sy, f.r * 0.45, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(255,240,180,0.9)';
      g.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * TAU;
        const l = f.r * rand(0.15, 0.4);
        g.beginPath();
        g.moveTo(sx, sy);
        g.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l);
        g.stroke();
      }
    }
  }

  function drawHalf(h) {
    const size = h.r * SCALE;
    g.save();
    g.translate(h.x, h.y);
    g.rotate(h.rot);
    g.beginPath();
    if (h.side > 0) g.rect(-size / 2, 0, size, size / 2);
    else g.rect(-size / 2, -size / 2, size, size / 2);
    g.clip();
    g.save();
    g.rotate(h.skin);
    g.drawImage(h.T.whole, -size / 2, -size / 2, size, size);
    g.restore();
    g.scale(1, 0.5);
    g.drawImage(h.T.cross, -size / 2, -size / 2, size, size);
    g.restore();
  }

  // Catmull-Rom 細分，讓刀光平滑
  function smoothTrail(tr) {
    const out = [];
    const n = tr.length;
    for (let i = 0; i < n - 1; i++) {
      const p0 = tr[Math.max(0, i - 1)], p1 = tr[i], p2 = tr[i + 1], p3 = tr[Math.min(n - 1, i + 2)];
      for (let s = 0; s < 3; s++) {
        const u = s / 3, u2 = u * u, u3 = u2 * u;
        out.push({
          x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * u + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3),
          y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * u + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3),
        });
      }
    }
    out.push(tr[n - 1]);
    return out;
  }

  // 由尾到頭逐漸變粗的刀光帶
  function ribbon(pts, width, c0, c1) {
    const n = pts.length;
    if (n < 2) return;
    const L = [], Rr = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let dx = b.x - a.x, dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      dx /= l;
      dy /= l;
      const w = (width / 2) * (0.06 + 0.94 * (i / (n - 1)));
      L.push(pts[i].x - dy * w, pts[i].y + dx * w);
      Rr.push(pts[i].x + dy * w, pts[i].y - dx * w);
    }
    const head = pts[n - 1], tail = pts[0];
    const gr = gx.createLinearGradient(tail.x, tail.y, head.x, head.y);
    gr.addColorStop(0, c0);
    gr.addColorStop(1, c1);
    gx.fillStyle = gr;
    gx.beginPath();
    gx.moveTo(L[0], L[1]);
    for (let i = 2; i < L.length; i += 2) gx.lineTo(L[i], L[i + 1]);
    const hx = pts[n - 1].x - pts[n - 2].x, hy = pts[n - 1].y - pts[n - 2].y;
    const ha = Math.atan2(hy, hx);
    gx.arc(head.x, head.y, width / 2, ha + Math.PI / 2, ha - Math.PI / 2, true);
    for (let i = Rr.length - 2; i >= 0; i -= 2) gx.lineTo(Rr[i], Rr[i + 1]);
    gx.closePath();
    gx.fill();
  }

  function drawPlayer(p, t) {
    if (!p.hasPos) return;
    const stunned = t < p.stunUntil;
    const frozen = has(p, 'freeze', t);
    const big = has(p, 'big', t);
    const rgb = frozen ? '155,231,255' : stunned ? '150,150,160' : p.col.rgb;
    const tr = p.trail;
    let len = 0;
    for (let i = 1; i < tr.length; i++) len += Math.hypot(tr[i].x - tr[i - 1].x, tr[i].y - tr[i - 1].y);
    const wMax = Math.max(10, R0 * 0.3) * (big ? 2.6 : 1);
    if (tr.length > 1 && len > R0 * 0.4 && !stunned && !frozen && p.connected) {
      const pts = smoothTrail(tr);
      gx.save();
      gx.globalCompositeOperation = 'lighter';
      if (big) ribbon(pts, wMax * 2.4, 'rgba(255,159,28,0)', 'rgba(255,159,28,0.45)');
      ribbon(pts, wMax * 1.9, `rgba(${rgb},0)`, `rgba(${rgb},0.6)`);
      ribbon(pts, wMax * 0.55, 'rgba(255,255,255,0)', 'rgba(255,255,255,0.95)');
      gx.restore();
    }
    const cr = Math.max(10, R0 * 0.22) * (big ? 1.8 : 1);
    gx.save();
    gx.globalAlpha = p.connected ? 1 : 0.35;

    // 磁鐵：旋轉的虛線圈
    if (has(p, 'magnet', t)) {
      const mr = H * 0.42;
      gx.save();
      gx.setLineDash([R0 * 0.3, R0 * 0.25]);
      gx.lineDashOffset = -t * 60;
      gx.lineWidth = 3;
      gx.strokeStyle = 'rgba(255,93,122,0.45)';
      gx.beginPath();
      gx.arc(p.x, p.y, mr * (0.96 + 0.04 * Math.sin(t * 6)), 0, TAU);
      gx.stroke();
      gx.strokeStyle = 'rgba(120,170,255,0.35)';
      gx.lineDashOffset = t * 60;
      gx.beginPath();
      gx.arc(p.x, p.y, mr * 0.6, 0, TAU);
      gx.stroke();
      gx.restore();
    }
    // 護盾：綠色泡泡
    if (has(p, 'shield', t)) {
      const sr = cr * 2.3 + Math.sin(t * 5) * cr * 0.12;
      const gr = gx.createRadialGradient(p.x, p.y, sr * 0.5, p.x, p.y, sr);
      gr.addColorStop(0, 'rgba(70,224,138,0)');
      gr.addColorStop(1, 'rgba(70,224,138,0.4)');
      gx.fillStyle = gr;
      gx.beginPath();
      gx.arc(p.x, p.y, sr, 0, TAU);
      gx.fill();
      gx.lineWidth = 3;
      gx.strokeStyle = 'rgba(140,255,190,0.9)';
      gx.stroke();
    }
    // 連鎖閃電：游標旁的小電弧
    if (has(p, 'chain', t)) {
      gx.save();
      gx.globalCompositeOperation = 'lighter';
      gx.strokeStyle = 'rgba(125,249,255,0.9)';
      gx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * TAU;
        let x = p.x + Math.cos(a) * cr, y = p.y + Math.sin(a) * cr;
        gx.beginPath();
        gx.moveTo(x, y);
        for (let k = 0; k < 3; k++) {
          x += Math.cos(a + rand(-0.8, 0.8)) * cr * 0.5;
          y += Math.sin(a + rand(-0.8, 0.8)) * cr * 0.5;
          gx.lineTo(x, y);
        }
        gx.stroke();
      }
      gx.restore();
    }
    if (big) {
      gx.beginPath();
      gx.arc(p.x, p.y, cr * 1.25, 0, TAU);
      gx.lineWidth = 4;
      gx.strokeStyle = `rgba(255,159,28,${0.6 + 0.4 * Math.sin(t * 12)})`;
      gx.stroke();
    }

    // 游標
    gx.beginPath();
    gx.arc(p.x, p.y, cr, 0, TAU);
    gx.fillStyle = `rgba(${rgb},0.25)`;
    gx.fill();
    gx.lineWidth = 3;
    gx.strokeStyle = `rgb(${rgb})`;
    gx.stroke();
    gx.beginPath();
    gx.arc(p.x, p.y, cr * 0.32, 0, TAU);
    gx.fillStyle = '#fff';
    gx.fill();

    // 冰凍：冰塊包住游標
    if (frozen) {
      const ir = cr * 2;
      gx.save();
      gx.translate(p.x, p.y);
      gx.rotate(0.15);
      gx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        const rr = ir * (i % 2 ? 0.9 : 1.05);
        if (i === 0) gx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else gx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      gx.closePath();
      gx.fillStyle = 'rgba(190,240,255,0.55)';
      gx.fill();
      gx.lineWidth = 3;
      gx.strokeStyle = 'rgba(235,252,255,0.95)';
      gx.stroke();
      gx.strokeStyle = 'rgba(255,255,255,0.8)';
      gx.lineWidth = 2;
      gx.beginPath();
      gx.moveTo(-ir * 0.55, -ir * 0.2);
      gx.lineTo(-ir * 0.2, -ir * 0.6);
      gx.moveTo(-ir * 0.4, ir * 0.05);
      gx.lineTo(-ir * 0.05, -ir * 0.35);
      gx.stroke();
      gx.restore();
    }

    gx.font = `900 ${Math.round(Math.max(10, R0 * 0.22) * 1.05)}px "Arial Black", "Microsoft JhengHei", sans-serif`;
    gx.textAlign = 'left';
    gx.textBaseline = 'middle';
    gx.lineWidth = 4;
    gx.strokeStyle = 'rgba(0,0,0,0.7)';
    let label = `P${p.slot + 1}`;
    if (has(p, 'double', t)) label += ' ×2';
    gx.strokeText(label, p.x + cr * 1.25, p.y - cr * 1.1);
    gx.fillStyle = `rgb(${rgb})`;
    gx.fillText(label, p.x + cr * 1.25, p.y - cr * 1.1);
    if (has(p, 'flip', t)) {
      gx.save();
      gx.translate(p.x, p.y - cr * 2.3);
      gx.scale(Math.cos(t * 8), 1);
      drawIcon(gx, ITEMS.flip, 0, 0, cr * 1.3);
      gx.restore();
    }
    if (stunned) {
      gx.fillStyle = '#ffe680';
      gx.textAlign = 'center';
      for (let i = 0; i < 3; i++) {
        const a = t * 6 + (i * TAU) / 3;
        gx.fillText('★', p.x + Math.cos(a) * cr * 1.6, p.y - cr * 1.6 + Math.sin(a) * cr * 0.5);
      }
    }
    if (!p.connected) {
      gx.textAlign = 'center';
      gx.fillStyle = '#fff';
      gx.fillText('⚠', p.x, p.y + cr * 2);
    }
    gx.restore();
  }

  // HUD 卡片上的道具效果倒數
  function updateHudFx(t) {
    for (const p of players) {
      if (!p || !p.el) continue;
      const parts = [];
      for (const id of TIMED_FX) {
        const left = (p.fx[id] || 0) - t;
        if (left > 0) parts.push(`<span style="--ic:${ITEMS[id].col}">${ITEMS[id].icon}<b>${Math.ceil(left)}</b></span>`);
      }
      const html = parts.join('');
      if (html !== p.fxShown) {
        p.fxShown = html;
        const el = p.el.querySelector('.fxs');
        if (el) el.innerHTML = html;
      }
    }
  }

  function render(t) {
    // 遊戲層
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.clearRect(0, 0, W, H);
    if (G.shake > 0) {
      const s = G.shake * H * 0.03;
      g.translate(rand(-s, s), rand(-s, s));
    }
    for (const s of G.stains) {
      const fadeIn = Math.min(1, s.life / 0.12);
      const fadeOut = Math.min(1, (s.max - s.life) / 2.5);
      g.globalAlpha = 0.5 * fadeIn * fadeOut;
      g.save();
      g.translate(s.x, s.y);
      g.rotate(s.rot);
      g.drawImage(s.img, -s.size / 2, -s.size / 2, s.size, s.size);
      g.restore();
    }
    g.globalAlpha = 1;
    for (const h of G.halves) drawHalf(h);
    for (const f of G.fruits) drawFruit(f, t);
    for (const it of G.items) drawItem(it, t);
    for (const q of G.parts) {
      const k = 1 - q.life / q.max;
      if (q.kind === 'smoke') {
        g.globalAlpha = 0.45 * k;
        g.fillStyle = `rgb(${q.col})`;
        g.beginPath();
        g.arc(q.x, q.y, q.size * (1.6 - k * 0.6), 0, TAU);
        g.fill();
      } else if (q.kind === 'rect') {
        g.globalAlpha = Math.min(1, k * 3);
        g.fillStyle = `rgb(${q.col})`;
        g.save();
        g.translate(q.x, q.y);
        g.rotate(q.rot);
        g.fillRect(-q.size / 2, -q.size / 4, q.size, q.size / 2);
        g.restore();
      } else {
        g.globalAlpha = Math.min(1, k * 1.6);
        g.fillStyle = `rgb(${q.col})`;
        g.beginPath();
        g.arc(q.x, q.y, q.size * (0.45 + 0.55 * k), 0, TAU);
        g.fill();
      }
    }
    g.globalAlpha = 1;

    // 特效層（在 UI 之上）
    gx.setTransform(DPR, 0, 0, DPR, 0, 0);
    gx.clearRect(0, 0, W, H);
    for (const o of G.rings) {
      if (o.life < 0) continue;
      const k = o.life / o.max;
      gx.beginPath();
      gx.arc(o.x, o.y, lerp(o.r0, o.r1, 1 - Math.pow(1 - k, 3)), 0, TAU);
      gx.lineWidth = o.w * (1 - k) + 1;
      gx.strokeStyle = `rgba(${o.col},${1 - k})`;
      gx.stroke();
    }
    for (const o of G.slashes) {
      const k = o.life / o.max;
      const l = o.len * (0.6 + 0.4 * k);
      const c = Math.cos(o.ang), s = Math.sin(o.ang);
      gx.save();
      gx.globalCompositeOperation = 'lighter';
      gx.lineCap = 'round';
      gx.strokeStyle = `rgba(255,255,255,${1 - k})`;
      gx.lineWidth = R0 * 0.12 * (1 - k) + 1;
      gx.beginPath();
      gx.moveTo(o.x - c * l / 2, o.y - s * l / 2);
      gx.lineTo(o.x + c * l / 2, o.y + s * l / 2);
      gx.stroke();
      gx.restore();
    }
    for (const b of G.bolts) {
      const k = b.life / b.max;
      gx.save();
      gx.globalCompositeOperation = 'lighter';
      gx.lineJoin = 'round';
      for (const [w, col] of [[R0 * 0.28, `rgba(125,249,255,${0.35 * (1 - k)})`], [R0 * 0.07, `rgba(255,255,255,${1 - k})`]]) {
        gx.lineWidth = w;
        gx.strokeStyle = col;
        gx.beginPath();
        b.pts.forEach(([x, y], i) => (i ? gx.lineTo(x, y) : gx.moveTo(x, y)));
        gx.stroke();
      }
      gx.restore();
    }
    for (const p of players) if (p) drawPlayer(p, t);
    if (G.clock < G.slowUntil) {
      // 慢動作：畫面四周偏藍綠
      const left = G.slowUntil - G.clock;
      const a = Math.min(1, left * 2, (ITEMS.slow.dur - left) * 4);
      const v = gx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7);
      v.addColorStop(0, 'rgba(128,255,219,0)');
      v.addColorStop(1, `rgba(60,200,180,${0.35 * a})`);
      gx.fillStyle = v;
      gx.fillRect(0, 0, W, H);
      gx.globalAlpha = a;
      gx.font = `900 ${Math.round(R0 * 0.45)}px "Microsoft JhengHei", sans-serif`;
      gx.textAlign = 'center';
      gx.textBaseline = 'top';
      gx.fillStyle = '#80ffdb';
      gx.fillText(`🐢 慢動作 ${Math.ceil(left)}`, W / 2, Math.max(70, H * 0.11));
      gx.globalAlpha = 1;
    }
    for (const o of G.popups) {
      const k = o.life / o.max;
      const fs = Math.round(R0 * 0.62 * o.scale * (o.big ? 1 + 0.25 * Math.max(0, 1 - k * 5) : 1));
      gx.save();
      gx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      gx.font = `900 ${fs}px "Arial Black", "Microsoft JhengHei", "PingFang TC", sans-serif`;
      gx.textAlign = 'center';
      gx.textBaseline = 'middle';
      const y = o.y - k * R0 * (o.big ? 0.8 : 1.4);
      gx.lineWidth = Math.max(4, fs * 0.16);
      gx.strokeStyle = 'rgba(20,8,10,0.85)';
      gx.strokeText(o.text, o.x, y);
      gx.fillStyle = o.col;
      gx.fillText(o.text, o.x, y);
      gx.restore();
    }
    if (G.flash > 0) {
      gx.fillStyle = `rgba(${G.flashCol},${Math.min(1, G.flash)})`;
      gx.fillRect(0, 0, W, H);
    }
  }

  /* ------------------------------------------------------------------ */
  /* 主迴圈與輸入                                                         */
  /* ------------------------------------------------------------------ */
  let last = now();
  function frame() {
    const t = now();
    let dt = t - last;
    last = t;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    update(dt, t);
    render(t);
    updateHudFx(t);
    raf = requestAnimationFrame(frame);
  }

  onEv(window, 'resize', resize);
  onEv(window, 'pointermove', (e) => {
    if (!mouseP) return;
    mouseP.tx = clamp(e.clientX / W, 0, 1);
    mouseP.ty = clamp(e.clientY / H, 0, 1);
    mouseP.lastMsg = now();
  });
  function onKey(e) {
    if (e.type !== 'keydown') return false;
    const k = e.key.toLowerCase();
    if (k === ' ' || k === 'enter') {
      e.preventDefault();
      requestStart();
      return true;
    }
    return false;
  }
  // Esc：遊戲中 → 直接結束這局；結算 → 回大廳；大廳 → 回遊戲選單
  function onEscape() {
    if (G.phase === 'countdown') toLobby();
    else if (G.phase === 'playing') {
      G.timeLeft = 0;
      endRound();
    } else if (G.phase === 'ending') showResults();
    else if (G.phase === 'results') toLobby();
    else api.toHub();
    return true;
  }
  // 大廳：回合時間
  function initRoundPick() {
    const seg = $('round-seg');
    seg.innerHTML = '';
    for (const sec of ROUND_CHOICES) {
      const b = document.createElement('button');
      b.textContent = sec >= 120 ? `${sec / 60} 分` : `${sec} 秒`;
      b.classList.toggle('on', sec === G.roundTime);
      b.onclick = () => {
        G.roundTime = sec;
        localStorage.setItem('sp-round', String(sec));
        initRoundPick();
      };
      seg.appendChild(b);
    }
    if (G.phase === 'lobby') {
      G.timeLeft = G.roundTime;
      G.timerShown = -1;
    }
  }
  initRoundPick();

  $('btn-start').onclick = () => requestStart();
  $('btn-again').onclick = () => requestStart();
  $('btn-lobby').onclick = () => toLobby();
  $('btn-hub').onclick = () => api.toHub();
  $('btn-hub2').onclick = () => api.toHub();

  // 測試用掛勾
  window.__slice = {
    G, players, requestStart, ITEMS,
    spawnChest: () => launchChest(),
    giveItem: (slot, id) => players[slot] && applyItem(id, players[slot], now()),
  };

  resize();
  for (const hp of api.players) if (hp) syncPlayer(hp);
  initSlots();
  buildHud();
  setPhase('lobby');
  api.dockJoin($('slice-join'));
  raf = requestAnimationFrame(frame);

  return {
    onJoin,
    onLeave,
    onUpdate,
    onMessage,
    onKey,
    onEscape,
    canDrop: () => G.phase === 'lobby' || G.phase === 'results',
    destroy() {
      cancelAnimationFrame(raf);
      clearTimeout(aspectTimer);
      clearTimeout(ctTimer);
      for (const [t, ev, fn] of listeners) t.removeEventListener(ev, fn);
      delete window.__slice;
    },
  };
}
