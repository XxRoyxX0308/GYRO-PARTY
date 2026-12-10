/*
 * 體感賽車 — 手機控制器（橫拿，像方向盤）
 *   左右轉（像轉方向盤）＝ 轉向
 *   往前傾 ＝ 油門、往後傾 ＝ 煞車，停下來後繼續往後傾就直接倒車
 *   左半邊按住 ＝ 甩尾、右半邊 ＝ 道具 / 跳躍（按住蓄力）
 */
import * as THREE from '../../vendor/three.module.min.js';
import { CARS, CAR_BY_ID, buildCar } from './cars.js';
import { ITEM_INFO } from './items.js';
import { trackName } from './lang.js';

const { t: tr } = window.I18N;

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const RANK_SFX = ['', 'st', 'nd', 'rd', 'th'];
const STAT_KEYS = ['spd', 'acc', 'hdl', 'wt'];
const DRIFT_COL = ['#ffffff', '#46b0ff', '#ffa030', '#d070ff'];

function fmtTime(t) {
  if (!(t > 0)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}

let cssLoaded = false;
function loadCss() {
  if (cssLoaded) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./pad.css', import.meta.url).href;
  document.head.appendChild(l);
  cssLoaded = true;
}

export function create(api) {
  loadCss();
  api.orient('landscape');
  const root = api.root;
  root.innerHTML = `
  <div class="rpad" id="rpad">
    <section class="rp-scr" id="r-sel">
      <div class="sel-view" id="r-view">
        <canvas id="r-prev"></canvas>
        <button class="sel-arrow l" id="r-prevb">◀</button>
        <button class="sel-arrow r" id="r-nextb">▶</button>
        <div class="sel-dots" id="r-dots"></div>
      </div>
      <div class="sel-info">
        <div class="sel-top">${api.headerHTML()}</div>
        <div class="sel-title">${tr('race.pickCar')} <small id="r-mode-t"></small></div>
        <div class="sel-name"><b id="r-name"></b><small id="r-en"></small></div>
        <div class="sel-desc" id="r-desc"></div>
        <div class="sel-stats" id="r-stats"></div>
        <button class="big-btn" id="r-pick"></button>
        <div class="sel-note" id="r-note"></div>
      </div>
    </section>

    <section class="rp-scr" id="r-drive">
      <div class="pad-l" id="r-drift">
        <div class="pl-ic">↯</div><b>${tr('race.drift')}</b>
        <div class="dl" id="r-dl"></div>
      </div>
      <div class="pad-c">
        <div class="c-top" id="r-ctop"></div>
        <div class="c-rank" id="r-rank"></div>
        <div class="c-lap" id="r-lap"></div>
        <div class="c-ind">
          <div class="wheel-w"><div class="wheel" id="r-wheel"><i></i><i></i></div></div>
          <div class="pedal">
            <div class="pz gas"></div><div class="pz coast"></div><div class="pz brake"></div>
            <div class="pm" id="r-pm"></div>
          </div>
        </div>
        <div class="c-msg" id="r-msg"></div>
      </div>
      <div class="pad-r" id="r-act">
        <div class="pr-ic" id="r-act-ic">🦘</div>
        <b id="r-act-name">${tr('race.jump')}</b>
        <div class="ammo" id="r-ammo"></div>
        <div class="charge" id="r-charge"><i></i></div>
      </div>
    </section>

    <section class="rp-scr" id="r-wait">
      <div class="wait-box">
        <div class="wait-ic">🏁</div>
        <div class="wait-t" id="r-wait-t">${tr('race.inProgress')}</div>
        <div class="wait-s" id="r-wait-s">${tr('race.nextYou')}</div>
        <button class="big-btn sm" id="r-wait-car">${tr('race.changeCar')}</button>
      </div>
    </section>

    <section class="rp-scr" id="r-res">
      <div class="res-box">
        <div class="res-rank" id="r-res-rank"></div>
        <div class="res-time" id="r-res-time"></div>
        <div class="res-btns">
          <button class="big-btn" id="r-again">${tr('race.againSel')}</button>
          <button class="ghost-btn" id="r-hub">${tr('common.switchGame')}</button>
        </div>
      </div>
    </section>

    <div class="r-modal hidden" id="r-set">
      <div class="r-modal-box">
        <div class="rm-h"><b>⚙️ ${tr('common.settings')}</b><button id="r-set-x">✕</button></div>
        <div class="rm-race" id="r-set-race">
          <div class="rm-row"><span>${tr('race.mode')}</span><div class="rm-seg" id="r-set-mode"></div></div>
          <div class="rm-row"><span>${tr('race.track')}</span><div class="rm-seg" id="r-set-track"></div></div>
          <div class="rm-row" id="r-set-laps-row"><span>${tr('race.laps')}</span><div class="rm-seg" id="r-set-laps"></div></div>
        </div>
        <div class="rm-row"><span>${tr('race.steerSens')}</span><input type="range" id="r-sens" min="1" max="10" step="1"><b id="r-sens-v"></b></div>
        <label class="rm-row"><span>${tr('race.invert')}</span><input type="checkbox" id="r-inv"></label>
        <label class="rm-row"><span>${tr('pad.vib')}</span><input type="checkbox" id="r-vib"></label>
        <button class="ghost-btn" id="r-cal2">${tr('race.setNeutral')}</button>
        <button class="ghost-btn" id="r-tohub">${tr('race.toHub')}</button>
        <div class="rm-dbg" id="r-dbg"></div>
      </div>
    </div>
  </div>`;
  const $ = (id) => root.querySelector('#' + id);

  /* ---------------- 狀態 ---------------- */
  const S = {
    sens: clamp(Number(localStorage.getItem('gp-race-sens')) || 5, 1, 10),
    inv: localStorage.getItem('gp-race-inv') === '1',
  };
  let st = { phase: 'select', mode: 'race', track: 'hills', laps: 3, tracks: [], taken: {}, names: {}, canStart: false, my: { car: null, racing: false } };
  let hudS = null;
  let result = null;
  let scr = '';
  let selIdx = Math.max(0, CARS.findIndex((c) => c.id === localStorage.getItem('gp-race-car')));
  let neutral = Number(localStorage.getItem('gp-race-neutral')) || 35;
  let calibrated = false;
  let steerDeg = 0, pitchDeg = 35;
  let steer = 0, pedal = 0, rev = false;
  let drift = false, btn = false;
  let btnDownT = 0;
  let lastOriT = 0;
  let lastSend = 0, lastSent = '';
  let msgT = 0;
  const timers = [];
  let alive = true;

  /* ---------------- 畫面切換 ---------------- */
  function showScr(id) {
    if (scr === id) return;
    scr = id;
    root.querySelectorAll('.rp-scr').forEach((s) => s.classList.toggle('on', s.id === 'r-' + id));
    if (id === 'sel') startPreview();
    else stopPreview();
    if (id !== 'drive') releaseAll();
    if (id === 'drive' && !calibrated) calibrate(true);
    api.refreshHeader();
  }
  function route() {
    const ph = st.phase;
    if (ph === 'results') return showScr(result ? 'res' : 'wait');
    if (ph === 'countdown' || ph === 'race' || ph === 'done') return showScr(st.my.racing ? 'drive' : st.my.car ? 'wait' : 'sel');
    showScr(st.my.car ? 'drive' : 'sel');
  }

  /* ---------------- 選車：3D 預覽 ---------------- */
  let R3 = null;
  function startPreview() {
    if (!R3) {
      const canvas = $('r-prev');
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffffff, 0x404060, 1.6));
      const sun = new THREE.DirectionalLight(0xffffff, 2.2);
      sun.position.set(3, 6, 4);
      scene.add(sun);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.8, 0.2, 40), new THREE.MeshStandardMaterial({ color: 0x2a2236, roughness: 0.6 }));
      disc.position.y = -0.1;
      scene.add(disc);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.7, 0.06, 6, 60), new THREE.MeshBasicMaterial({ color: new THREE.Color(api.me.color) }));
      ring.rotation.x = Math.PI / 2;
      scene.add(ring);
      const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
      const turn = new THREE.Group();
      scene.add(turn);
      R3 = { renderer, scene, cam, turn, car: null, carId: null, color: null, raf: 0, ang: 0.6, last: performance.now() };
    }
    if (!R3.raf) R3.raf = requestAnimationFrame(drawPreview);
    renderSel();
  }
  function stopPreview() {
    if (R3 && R3.raf) {
      cancelAnimationFrame(R3.raf);
      R3.raf = 0;
    }
  }
  function drawPreview() {
    if (!R3 || !alive) return;
    R3.raf = requestAnimationFrame(drawPreview);
    const canvas = R3.renderer.domElement;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * R3.renderer.getPixelRatio()) || canvas.height !== Math.round(h * R3.renderer.getPixelRatio())) R3.renderer.setSize(w, h, false);
    const id = CARS[selIdx].id;
    if (R3.carId !== id || R3.color !== api.me.color) {
      if (R3.car) {
        R3.turn.remove(R3.car.group);
        R3.car.dispose();
      }
      R3.car = buildCar(id, api.me.color);
      R3.turn.add(R3.car.group);
      R3.carId = id;
      R3.color = api.me.color;
    }
    const now = performance.now();
    const dt = Math.min(0.05, (now - R3.last) / 1000);
    R3.last = now;
    R3.ang += dt * 0.7;
    R3.turn.rotation.y = R3.ang;
    for (const wh of R3.car.wheels) wh.spin.rotation.x += dt * 4;
    const A = R3.car.anchors;
    const size = Math.max(A.len, A.hgt * 1.5);
    const d = 3.2 + size * 1.75;
    R3.cam.aspect = w / h;
    R3.cam.position.set(d * 0.8, d * 0.42 + A.hgt * 0.2, d * 0.75);
    R3.cam.lookAt(0, A.hgt * 0.38, 0);
    R3.cam.updateProjectionMatrix();
    R3.renderer.render(R3.scene, R3.cam);
  }

  function renderSel() {
    const c = CARS[selIdx];
    $('r-name').textContent = c.name;
    $('r-desc').textContent = c.desc;
    $('r-en').textContent = I18N.lang === 'zh' ? c.en : '';
    $('r-stats').innerHTML = STAT_KEYS.map((k) => {
      let pips = '';
      for (let i = 1; i <= 5; i++) pips += `<i class="${i <= c[k] ? 'on' : ''}"></i>`;
      return `<div class="stat"><span>${tr('race.stat.' + k)}</span><div class="pips">${pips}</div></div>`;
    }).join('');
    $('r-dots').innerHTML = CARS.map((x, i) => {
      const t = st.taken[x.id];
      const mine = t === api.me.slot;
      const col = t != null && st.names[t] ? st.names[t][1] : '';
      return `<i class="${i === selIdx ? 'cur' : ''}${t != null && !mine ? ' taken' : ''}" style="${col ? '--tc:' + col : ''}"></i>`;
    }).join('');
    const t = st.taken[c.id];
    const pick = $('r-pick');
    const racingNow = st.phase === 'countdown' || st.phase === 'race' || st.phase === 'done';
    if (t != null && t !== api.me.slot) {
      const n = st.names[t] ? st.names[t][0] : `P${t + 1}`;
      pick.disabled = true;
      pick.textContent = tr('race.takenBy', { n: t + 1, name: n });
    } else {
      pick.disabled = false;
      pick.textContent = tr('race.pickThis');
    }
    const trId = st.now || st.track;
    $('r-mode-t').textContent = `${tr(st.mode === 'race' ? 'race.modeRaceS' : 'race.modeParkourS')} · ${trId ? trackName(trId) : ''}${st.mode === 'race' ? ` · ${tr('race.lapsN', { n: st.laps })}` : ''}`;
    $('r-note').textContent = racingNow ? tr('race.joinNext') : '';
  }
  function step(d) {
    selIdx = (selIdx + d + CARS.length) % CARS.length;
    renderSel();
    api.vibrate(8);
  }
  $('r-prevb').onclick = () => step(-1);
  $('r-nextb').onclick = () => step(1);
  {
    let sx = null;
    const v = $('r-view');
    v.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      sx = e.clientX;
    });
    v.addEventListener('pointerup', (e) => {
      if (sx == null) return;
      const dx = e.clientX - sx;
      sx = null;
      if (Math.abs(dx) > 30) step(dx < 0 ? 1 : -1);
    });
  }
  $('r-pick').onclick = () => {
    const id = CARS[selIdx].id;
    localStorage.setItem('gp-race-car', id);
    api.send({ t: 'car', id });
    api.vibrate([20, 30, 40]);
  };

  /* ---------------- 駕駛：按鈕 ---------------- */
  function bindPad(el, onDown, onUp) {
    let pid = null;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (pid != null) return;
      pid = e.pointerId;
      try {
        el.setPointerCapture(pid);
      } catch (x) { /* */ }
      el.classList.add('on');
      onDown();
    });
    const up = (e) => {
      if (pid == null || e.pointerId !== pid) return;
      pid = null;
      el.classList.remove('on');
      onUp();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.release = () => {
      if (pid == null) return;
      pid = null;
      el.classList.remove('on');
      onUp();
    };
  }
  bindPad($('r-drift'), () => {
    drift = true;
    api.send({ t: 'btn', k: 'd', on: 1 });
    api.vibrate(10);
  }, () => {
    drift = false;
    api.send({ t: 'btn', k: 'd', on: 0 });
  });
  bindPad($('r-act'), () => {
    btn = true;
    btnDownT = performance.now();
    api.send({ t: 'btn', k: 'b', on: 1 });
    api.vibrate(12);
  }, () => {
    btn = false;
    api.send({ t: 'btn', k: 'b', on: 0 });
  });
  function releaseAll() {
    $('r-drift').release && $('r-drift').release();
    $('r-act').release && $('r-act').release();
  }

  /* ---------------- 陀螺儀 → 方向盤 / 油門 ---------------- */
  function rangeDeg() {
    return 44 - (S.sens - 1) * 3; // 靈敏度 1~10 → 打到底需要 44°~17°
  }
  function calibrate(quiet) {
    if (!lastOriT) return;
    neutral = clamp(pitchDeg, 5, 62);
    calibrated = true;
    localStorage.setItem('gp-race-neutral', String(Math.round(neutral)));
    if (!quiet) {
      say(tr('race.calibrated'), 1.8);
      api.vibrate([20, 40, 20]);
    }
  }
  function onOri(e, up) {
    const a = api.angle() * D2R;
    const usx = up.x * Math.cos(a) - up.y * Math.sin(a);
    const usy = up.x * Math.sin(a) + up.y * Math.cos(a);
    const usz = up.z;
    // 轉方向盤有兩種轉法：繞螢幕法線轉（像真的方向盤）或繞視線的水平軸轉。
    // 只用其中一種算法，另一種轉法就會讓「前後傾」跟著變 → 轉彎時油門突然斷掉。
    // 兩種算法各取一半，轉彎時前後傾角幾乎不受影響，方向盤也不會因為前傾而變鈍。
    const sAsin = Math.asin(clamp(-usx, -1, 1));
    const sWheel = Math.atan2(-usx, Math.max(0.05, usy));
    steerDeg = (sAsin + sWheel) * 0.5 * R2D;
    const pAsin = Math.asin(clamp(usz, -1, 1));
    const pRoll = Math.atan2(usz, Math.max(0.05, usy));
    pitchDeg = (pAsin + pRoll) * 0.5 * R2D;
    lastOriT = performance.now();
    // 方向盤（小死區）
    const R = rangeDeg();
    const dz = 2.5;
    const ad = Math.max(0, Math.abs(steerDeg) - dz);
    steer = clamp((Math.sign(steerDeg) * ad) / (R - dz), -1, 1);
    // 油門 / 煞車：油門踩下去後有遲滯，轉彎時手稍微回正也不會斷油（要回到中立點以下才放開）
    const d = (pitchDeg - neutral) * (S.inv ? -1 : 1);
    if (d > 3 || (pedal > 0 && d > -4)) pedal = clamp((d - 2) / 14, 0.15, 1);
    else if (d < -8) pedal = -clamp((-d - 8) / 12, 0, 1);
    else pedal = 0;
    // 往後傾 = 煞車；停下來後直接倒車（不用等）
    rev = pedal < 0;
    sendInput(false);
    if (scr === 'drive') drawIndicators(d);
  }
  function sendInput(force) {
    const now = performance.now();
    if (!force && now - lastSend < 33) return;
    const msg = { t: 'p', s: Math.round(steer * 100) / 100, g: Math.round(pedal * 100) / 100, r: rev ? 1 : 0, d: drift ? 1 : 0, b: btn ? 1 : 0 };
    const key = `${msg.s},${msg.g},${msg.r},${msg.d},${msg.b}`;
    if (!force && key === lastSent && now - lastSend < 250) return;
    lastSent = key;
    lastSend = now;
    api.send(msg);
  }
  timers.push(setInterval(() => sendInput(false), 120));

  let indRaf = 0;
  function drawIndicators(d) {
    if (indRaf) return;
    indRaf = requestAnimationFrame(() => {
      indRaf = 0;
      $('r-wheel').style.transform = `rotate(${steer * 100}deg)`;
      // 刻度：+25（上）~ -35（下）
      const pct = clamp((25 - d) / 60, 0, 1) * 100;
      $('r-pm').style.top = pct + '%';
      if (performance.now() > msgT) $('r-msg').textContent = rev && hudS && hudS.rv ? tr('race.reversing') : '';
    });
  }
  function say(text, dur = 1.6) {
    $('r-msg').textContent = text;
    msgT = performance.now() + dur * 1000;
  }

  /* ---------------- 駕駛畫面內容 ---------------- */
  function renderTop() {
    const top = $('r-ctop');
    if (st.phase === 'select') {
      top.innerHTML = `<button class="tb" id="r-tb-car">${tr('race.tbCar')}</button><button class="tb go" id="r-tb-go" ${st.canStart ? '' : 'disabled'}>${tr('race.tbGo')}</button><button class="tb" id="r-tb-set">⚙</button>`;
      $('r-tb-car').onclick = () => api.send({ t: 'unpick' });
      $('r-tb-go').onclick = () => {
        api.send({ t: 'start' });
        api.vibrate(30);
      };
    } else {
      top.innerHTML = `<button class="tb" id="r-tb-cal">${tr('race.tbCal')}</button><button class="tb" id="r-tb-set">⚙</button>`;
      $('r-tb-cal').onclick = () => calibrate(false);
    }
    $('r-tb-set').onclick = openSettings;
  }
  function renderDrive() {
    const jump = st.phase === 'select' || st.mode === 'parkour';
    const H = hudS;
    const act = $('r-act');
    act.classList.toggle('jump', jump);
    if (jump) {
      $('r-act-ic').textContent = '🦘';
      $('r-act-name').textContent = tr('race.jump');
      $('r-ammo').innerHTML = '';
      act.style.removeProperty('--ic');
      act.classList.remove('empty');
    } else {
      const it = H && H.item ? ITEM_INFO[H.item] : null;
      act.classList.toggle('empty', !it);
      if (it) {
        act.style.setProperty('--ic', it.col);
        $('r-act-ic').textContent = it.icon;
        $('r-act-name').textContent = it.name;
        $('r-ammo').innerHTML = Array.from({ length: (H.ammo | 0) }, () => '<i></i>').join('');
      } else {
        act.style.removeProperty('--ic');
        $('r-act-ic').textContent = '❓';
        $('r-act-name').textContent = tr('race.noItem');
        $('r-ammo').innerHTML = '';
      }
    }
    if (st.phase === 'select') {
      $('r-rank').innerHTML = `<span class="wz">${tr('race.zone')}</span>`;
      $('r-lap').textContent = H && H.sq ? tr('race.squashN', { n: H.sq }) : '';
    } else if (H) {
      const sfx = RANK_SFX[Math.min(4, H.rank)] || '';
      $('r-rank').innerHTML = `<b>${H.rank}</b><small>${sfx}/${H.of}</small>`;
      if (H.fin) $('r-lap').textContent = tr('race.finish', { n: H.fin });
      else $('r-lap').textContent = H.mode === 'race' ? `LAP ${H.lap}/${H.laps} · ${H.spd} km/h` : `${tr('race.cpOf', { cp: H.cp, cps: H.cps })} · ${H.spd} km/h`;
    }
    const dl = H ? H.dl : -1;
    $('r-dl').textContent = dl >= 0 ? (dl ? '★'.repeat(dl) : tr('race.drifting')) : '';
    $('r-drift').style.setProperty('--dc', DRIFT_COL[Math.max(0, dl)]);
    $('r-drift').classList.toggle('drifting', dl >= 0);
    renderTop();
  }
  // 蓄力條
  timers.push(
    setInterval(() => {
      if (scr !== 'drive') return;
      const jump = st.phase === 'select' || st.mode === 'parkour';
      const ch = jump && btn ? clamp((performance.now() - btnDownT) / 700, 0, 1) : 0;
      const bar = $('r-charge');
      bar.style.setProperty('--ch', ch);
      bar.classList.toggle('show', jump && btn);
      bar.classList.toggle('full', ch >= 1);
    }, 40)
  );

  /* ---------------- 結果 ---------------- */
  function renderRes() {
    if (!result) return;
    const r = result;
    $('r-res-rank').innerHTML = r.fin ? (r.rank === 1 ? tr('race.rank1') : tr('race.rankN', { n: r.rank })) + `<small> / ${r.of}</small>` : tr('race.dnfRank', { n: r.rank });
    $('r-res-time').textContent = r.fin ? tr('race.time', { t: fmtTime(r.time) }) + (r.best ? ` · ${tr('race.bestLap', { t: fmtTime(r.best) })}` : '') : '';
  }
  $('r-again').onclick = () => api.send({ t: 'again' });
  $('r-hub').onclick = () => api.send({ t: 'hub' });
  $('r-wait-car').onclick = () => {
    api.send({ t: 'unpick' });
  };

  /* ---------------- 設定 ---------------- */
  function openSettings() {
    $('r-set').classList.remove('hidden');
    renderSettings();
  }
  function renderSettings() {
    const canSet = st.phase === 'select';
    $('r-set-race').classList.toggle('disabled', !canSet);
    const seg = (el, items, cur, fn) => {
      el.innerHTML = '';
      for (const [v, label] of items) {
        const b = document.createElement('button');
        b.textContent = label;
        b.classList.toggle('on', v === cur);
        b.disabled = !canSet;
        b.onclick = () => fn(v);
        el.appendChild(b);
      }
    };
    seg($('r-set-mode'), [['race', tr('race.modeRaceS')], ['parkour', tr('race.modeParkourS')]], st.mode, (v) => api.send({ t: 'set', mode: v }));
    seg($('r-set-track'), st.tracks.filter((t) => t.mode === st.mode).map((t) => [t.id, trackName(t.id)]), st.track, (v) => api.send({ t: 'set', track: v }));
    seg($('r-set-laps'), [1, 2, 3, 4, 5].map((n) => [n, String(n)]), st.laps, (v) => api.send({ t: 'set', laps: v }));
    $('r-set-laps-row').classList.toggle('hidden', st.mode !== 'race');
    $('r-tohub').classList.toggle('hidden', !(st.phase === 'select' || st.phase === 'results'));
  }
  $('r-set-x').onclick = () => $('r-set').classList.add('hidden');
  $('r-set').addEventListener('pointerdown', (e) => {
    if (e.target.id === 'r-set') $('r-set').classList.add('hidden');
  });
  $('r-sens').value = S.sens;
  $('r-sens-v').textContent = S.sens;
  $('r-sens').oninput = () => {
    S.sens = Number($('r-sens').value);
    $('r-sens-v').textContent = S.sens;
    localStorage.setItem('gp-race-sens', String(S.sens));
  };
  $('r-inv').checked = S.inv;
  $('r-inv').onchange = () => {
    S.inv = $('r-inv').checked;
    localStorage.setItem('gp-race-inv', S.inv ? '1' : '0');
  };
  $('r-vib').checked = api.settings.vib;
  $('r-vib').onchange = () => api.setVib($('r-vib').checked);
  $('r-cal2').onclick = () => calibrate(false);
  $('r-tohub').onclick = () => api.send({ t: 'hub' });
  timers.push(
    setInterval(() => {
      if ($('r-set').classList.contains('hidden')) return;
      $('r-dbg').textContent = `net:${api.transport()} ev:${api.oriCount()} rot:${api.angle()}° steer:${steerDeg.toFixed(0)}° pitch:${pitchDeg.toFixed(0)}° (neutral ${neutral.toFixed(0)}°)`;
    }, 250)
  );

  /* ---------------- 訊息 ---------------- */
  function onMessage(m) {
    switch (m.t) {
      case 'rs': {
        const prevPhase = st.phase;
        st = m;
        st.taken = st.taken || {};
        st.names = st.names || {};
        st.my = st.my || { car: null, racing: false };
        if (st.phase === 'select') result = null;
        if (st.my.car) {
          const i = CARS.findIndex((c) => c.id === st.my.car);
          if (i >= 0 && scr !== 'sel') selIdx = i;
        }
        if (prevPhase !== st.phase && st.phase === 'countdown') hudS = null;
        route();
        if (scr === 'sel') renderSel();
        if (scr === 'drive') renderDrive();
        if (!$('r-set').classList.contains('hidden')) renderSettings();
        break;
      }
      case 'rh':
        hudS = m;
        if (scr === 'drive') renderDrive();
        break;
      case 're':
        onEvent(m);
        break;
      case 'rr':
        result = m;
        renderRes();
        route();
        api.vibrate(m.rank === 1 && m.fin ? [80, 60, 80, 60, 240] : 150);
        break;
      default:
        break;
    }
  }
  function onEvent(e) {
    switch (e.k) {
      case 'cd':
        if (e.n === 3) calibrate(true);
        api.vibrate(40);
        break;
      case 'go':
        say('GO!', 1.5);
        api.vibrate(200);
        api.flash('go');
        break;
      case 'item': {
        const it = ITEM_INFO[e.id];
        if (!it) break;
        api.toast({ icon: it.icon, name: it.name, text: it.desc, col: it.col, good: true, dur: 2200 });
        document.documentElement.style.setProperty('--ic', it.col);
        api.flash('item');
        api.vibrate([30, 40, 60]);
        break;
      }
      case 'use':
        api.vibrate(15);
        break;
      case 'hit':
        api.vibrate([220, 60, 220]);
        api.flash('bomb');
        say(tr('race.hit.' + (['spin', 'zap', 'blast', 'punch', 'squash'].includes(e.kind) ? e.kind : 'spin')));
        break;
      case 'score':
        api.vibrate([20, 30, 20]);
        api.flash('gold');
        say(tr('race.scored'));
        break;
      case 'block':
        api.vibrate([20, 20, 20]);
        api.flash('go');
        break;
      case 'lap':
        api.vibrate(e.final ? [60, 50, 60, 50, 120] : 60);
        say(e.final ? tr('race.finalLap') : tr('race.lapN', { n: e.lap }), 2);
        if (e.final) api.flash('gold');
        break;
      case 'finish':
        api.vibrate([100, 60, 100, 60, 300]);
        api.flash('gold');
        say(tr('race.finish', { n: e.rank }), 4);
        break;
      case 'cp':
        api.vibrate([30, 30, 60]);
        api.flash('go');
        say(tr('race.cp', { n: e.cp + 1 }));
        break;
      case 'fall':
        api.vibrate([300]);
        api.flash('bomb');
        say(tr('race.fell'));
        break;
      case 'squash':
        api.vibrate([40, 30, 80]);
        api.flash('gold');
        say(tr('race.squashOther'));
        break;
      case 'squashed':
        api.vibrate([300, 60, 100]);
        api.flash('bomb');
        say(tr('race.squashed'));
        break;
      case 'dlv':
        api.vibrate(14);
        break;
      case 'boost':
        api.vibrate(60);
        say(tr(e.lv >= 2 ? 'race.boostBig' : 'race.boost'), 1);
        break;
      default:
        break;
    }
  }

  route();
  api.send({ t: 'sync' });

  return {
    onMessage,
    onOri,
    onLayout: () => {},
    onWelcome: () => api.send({ t: 'sync' }),
    destroy() {
      alive = false;
      timers.forEach(clearInterval);
      stopPreview();
      if (R3) {
        if (R3.car) R3.car.dispose();
        R3.renderer.dispose();
      }
      api.orient('portrait');
    },
  };
}
