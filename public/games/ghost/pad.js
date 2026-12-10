/* 鬼屋手電筒 — 手機控制器：直拿，頂端指著電視＝手電筒；用力搖手機＝充電 */
import './lang.js';
import { SYM_EMOJI } from './levels.js';

const { t } = window.I18N;
const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const SHAKE_MIN = 8; // m/s²：超過才算在搖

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
  api.orient('portrait');
  const root = api.root;
  root.innerHTML = `
  <div class="ghp" id="ghp">
    ${api.headerHTML()}
    <div class="ghp-me">
      <div class="ghp-lamp"><i></i></div>
      <div class="ghp-me-t"><small>${t('ghost.p.your')}</small><b id="ghp-col"></b><span id="ghp-phase"></span></div>
      <div class="ghp-kid" id="ghp-kid"></div>
    </div>
    <div class="ghp-need hidden" id="ghp-need"></div>
    <div class="ghp-batw">
      <div class="ghp-bat" id="ghp-bat">
        <div class="ghp-cell"><div class="ghp-fill" id="ghp-fill"></div><b id="ghp-pct">100%</b></div>
        <div class="ghp-nub"></div>
      </div>
      <div class="ghp-btxt" id="ghp-btxt"></div>
    </div>
    <div class="ghp-aim" id="ghp-aim">
      <div class="ghp-screen"><div class="ghp-dot" id="ghp-dot"></div></div>
      <div class="ghp-rc"><b>${t('ghost.p.recenter')}</b><span>${t('ghost.p.aimTip')}</span></div>
    </div>
    <div class="ghp-actions" id="ghp-actions">
      <button id="ghp-start" class="big-btn">${t('common.start')}</button>
      <button id="ghp-next" class="big-btn hidden">${t('ghost.res.next')}</button>
      <button id="ghp-hub" class="ghp-ghost">← ${t('common.switchGame')}</button>
    </div>
    <details class="ghp-settings" id="ghp-settings">
      <summary>⚙️ ${t('common.settings')}</summary>
      <label class="row">${t('common.sens')}
        <input type="range" id="ghp-sens" min="1" max="10" step="1">
        <span id="ghp-sens-v"></span>
      </label>
      <div class="row grip">${t('ghost.p.grip')}
        <label><input type="radio" name="ghp-grip" value="top"> ${t('ghost.p.grip.top')}</label>
        <label><input type="radio" name="ghp-grip" value="back"> ${t('ghost.p.grip.back')}</label>
      </div>
      <label class="row"><input type="checkbox" id="ghp-vib"> ${t('pad.vib')}</label>
      <div class="row dbg" id="ghp-dbg"></div>
    </details>
  </div>`;
  const $ = (id) => root.querySelector('#' + id);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const nowMs = () => performance.now();

  const S = {
    sens: Number(localStorage.getItem('gp-ghost-sens')) || 6,
    grip: localStorage.getItem('gp-ghost-grip') || localStorage.getItem('sp-grip') || 'top',
  };
  let phase = 'lobby';
  let aspect = 16 / 9;
  let ref = null;
  let needRecenter = true;
  let gotOri = false;
  let lastYaw = 0, lastPitch = 0;
  let nx = 0.5, ny = 0.5;
  let lastSend = 0;
  let sendTimer = null;
  let aimQueued = false;
  let bat = 100, hearts = 3, need = '', needFound = 0, needOk = 0, chgUntil = 0;
  let resultText = '', cleared = false;
  const timers = [];

  /* ---------------- 搖手機充電 ---------------- */
  let motionT = 0, lastMotT = 0, grav = null;
  let shakeAcc = 0, lastShakeT = -1e9, shakeTotal = 0;
  let lastB = null, lastG = null, lastOriT = 0;
  const shaking = () => nowMs() - lastShakeT < 300;
  function onMotion(e) {
    const n = nowMs();
    const dt = lastMotT ? Math.min(0.1, (n - lastMotT) / 1000) : 0.016;
    lastMotT = n;
    let ax, ay, az;
    const a = e.acceleration;
    if (a && a.x != null) {
      ax = a.x;
      ay = a.y;
      az = a.z;
    } else {
      const ag = e.accelerationIncludingGravity;
      if (!ag || ag.x == null) return;
      if (!grav) grav = { x: ag.x, y: ag.y, z: ag.z };
      grav.x += (ag.x - grav.x) * 0.08;
      grav.y += (ag.y - grav.y) * 0.08;
      grav.z += (ag.z - grav.z) * 0.08;
      ax = ag.x - grav.x;
      ay = ag.y - grav.y;
      az = ag.z - grav.z;
    }
    motionT = n;
    const m = Math.hypot(ax || 0, ay || 0, az || 0);
    if (m > SHAKE_MIN) {
      shakeAcc += (Math.min(m, 40) - SHAKE_MIN) * dt;
      lastShakeT = n;
    }
  }
  window.addEventListener('devicemotion', onMotion);
  // 沒有加速度資料的手機：用方向變化的速度代替
  function oriShake(e) {
    const n = nowMs();
    if (n - motionT < 1500) return;
    if (lastB != null) {
      const dt = (n - lastOriT) / 1000;
      if (dt > 0 && dt < 0.2) {
        const w = (Math.abs(wrap180((e.beta || 0) - lastB)) + Math.abs(wrap180((e.gamma || 0) - lastG))) / dt;
        if (w > 280) {
          shakeAcc += ((Math.min(w, 1500) - 280) / 110) * dt;
          lastShakeT = n;
        }
      }
    }
    lastB = e.beta || 0;
    lastG = e.gamma || 0;
    lastOriT = n;
  }
  timers.push(
    setInterval(() => {
      if (shakeAcc > 0.02) {
        api.send({ t: 'sh', e: Math.round(shakeAcc * 100) / 100 });
        shakeTotal += shakeAcc;
      }
      shakeAcc = 0;
    }, 100)
  );

  /* ---------------- 陀螺儀 → 螢幕座標（跟切水果一樣） ---------------- */
  const wrap180 = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
  function rangeDeg() {
    const k = (clamp(S.sens, 1, 10) - 1) / 9;
    return 45 - 33 * k;
  }
  function onOri(e) {
    oriShake(e);
    const a = (e.alpha || 0) * D2R;
    const b = (e.beta || 0) * D2R;
    const g = (e.gamma || 0) * D2R;
    let dx, dy, dz;
    if (S.grip === 'back') {
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
      dx = -(ca * sg + sa * sb * cg);
      dy = -(sa * sg - ca * sb * cg);
      dz = -(cb * cg);
    } else {
      dx = -Math.sin(a) * Math.cos(b);
      dy = Math.cos(a) * Math.cos(b);
      dz = Math.sin(b);
    }
    lastYaw = Math.atan2(dx, dy) * R2D;
    lastPitch = Math.asin(clamp(dz, -1, 1)) * R2D;
    gotOri = true;
    mapToScreen(lastYaw, lastPitch);
  }
  function mapToScreen(yaw, pitch) {
    if (needRecenter || !ref) {
      ref = { yaw, pitch };
      needRecenter = false;
    }
    const rx = rangeDeg();
    const ry = rx / clamp(aspect, 0.5, 3);
    let dyaw = wrap180(yaw - ref.yaw);
    let dp = pitch - ref.pitch;
    // 指到邊邊外面：把中心跟著拖過去（搖手機充電時不拖，免得搖完方向跑掉）
    const drag = !shaking();
    if (dyaw > rx) {
      if (drag) ref.yaw = wrap180(ref.yaw + dyaw - rx);
      dyaw = rx;
    } else if (dyaw < -rx) {
      if (drag) ref.yaw = wrap180(ref.yaw + dyaw + rx);
      dyaw = -rx;
    }
    if (dp > ry) {
      if (drag) ref.pitch += dp - ry;
      dp = ry;
    } else if (dp < -ry) {
      if (drag) ref.pitch += dp + ry;
      dp = -ry;
    }
    nx = 0.5 + dyaw / (2 * rx);
    ny = 0.5 - dp / (2 * ry);
    queueSend();
    if (!aimQueued) {
      aimQueued = true;
      requestAnimationFrame(drawAim);
    }
  }
  function drawAim() {
    aimQueued = false;
    const d = $('ghp-dot');
    if (!d) return;
    d.style.left = (nx * 100).toFixed(1) + '%';
    d.style.top = (ny * 100).toFixed(1) + '%';
  }
  function queueSend() {
    const n = nowMs();
    const gap = n - lastSend;
    if (gap >= 15) doSend(n);
    else if (!sendTimer) {
      sendTimer = setTimeout(() => {
        sendTimer = null;
        doSend(nowMs());
      }, 15 - gap);
    }
  }
  function doSend(n) {
    lastSend = n;
    api.send({ t: 'p', x: Math.round(nx * 10000) / 10000, y: Math.round(ny * 10000) / 10000 });
  }
  // 手機拿著不動時也定期送，主畫面才知道你還在
  timers.push(
    setInterval(() => {
      if (gotOri && nowMs() - lastSend > 250) doSend(nowMs());
    }, 250)
  );
  function recenter() {
    needRecenter = true;
    api.vibrate(15);
    const r = $('ghp-aim');
    r.classList.remove('tapped');
    void r.offsetWidth;
    r.classList.add('tapped');
  }

  /* ---------------- 畫面 ---------------- */
  function renderMe() {
    $('ghp-col').textContent = t('ghost.col.' + (api.me.slot | 0));
  }
  function renderKid() {
    let h = `<small>🧒 ${t('ghost.p.kid')}</small><span>`;
    for (let i = 0; i < 3; i++) h += `<i class="${i < hearts ? 'on' : ''}">♥</i>`;
    $('ghp-kid').innerHTML = h + '</span>';
  }
  function renderBat() {
    const n = nowMs();
    const charging = n < chgUntil || shaking();
    const v = clamp(bat, 0, 100);
    const fill = $('ghp-fill');
    fill.style.width = v + '%';
    fill.className = 'ghp-fill ' + (v <= 0 ? 'e' : v < 20 ? 'l' : v < 50 ? 'm' : '');
    $('ghp-pct').textContent = v + '%';
    const box = $('ghp-bat');
    box.classList.toggle('chg', charging);
    box.classList.toggle('empty', v <= 0 && phase === 'playing');
    box.classList.toggle('low', v > 0 && v < 20 && phase === 'playing');
    let txt;
    if (charging) txt = v >= 100 ? t('ghost.p.full') : t('ghost.p.charging');
    else if (phase === 'playing' && v <= 0) txt = t('ghost.p.empty');
    else if (phase === 'playing' && v < 20) txt = t('ghost.p.low');
    else txt = t('ghost.p.bat', { n: v });
    const el = $('ghp-btxt');
    if (el.textContent !== txt) el.textContent = txt;
    el.className = 'ghp-btxt' + (charging ? ' chg' : phase === 'playing' && v < 20 ? ' bad' : '');
  }
  timers.push(setInterval(renderBat, 120));
  function renderNeed() {
    const el = $('ghp-need');
    if (!need || phase !== 'playing') {
      el.className = 'ghp-need hidden';
      return;
    }
    const e = SYM_EMOJI[need] || '✦';
    const name = t('ghost.sym.' + need);
    el.className = 'ghp-need ' + (needOk ? 'ok' : needFound ? 'go' : 'find');
    el.textContent = needOk ? t('ghost.p.needOk') : needFound ? t('ghost.p.needLight', { e, name }) : t('ghost.p.needFind', { e, name });
  }
  function renderPhase() {
    const ph = $('ghp-phase');
    const playing = phase === 'countdown' || phase === 'playing' || phase === 'ending';
    ph.textContent = phase === 'results' && resultText ? resultText : t('ghost.ph.' + phase);
    ph.classList.toggle('big', phase === 'results' && !!resultText);
    $('ghp-actions').classList.toggle('hidden', playing);
    $('ghp-start').textContent = t(phase === 'results' ? 'common.again' : 'common.start');
    $('ghp-start').className = phase === 'results' && cleared ? 'ghp-ghost' : 'big-btn';
    $('ghp-next').classList.toggle('hidden', !(phase === 'results' && cleared));
    $('ghp-kid').classList.toggle('hidden', phase === 'lobby');
    root.querySelector('.ghp-rc span').textContent = phase === 'lobby' ? t('ghost.p.lobby') : t('ghost.p.aimTip');
    renderNeed();
    renderBat();
  }

  /* ---------------- 訊息 ---------------- */
  function onMessage(m) {
    switch (m.t) {
      case 'state':
        phase = String(m.phase || 'lobby');
        if (phase === 'countdown') {
          resultText = '';
          needRecenter = true; // 每局開始自動置中
          hearts = 3;
          need = '';
          api.vibrate(40);
        }
        if (phase === 'playing') api.vibrate(120);
        renderMe();
        renderKid();
        renderPhase();
        break;
      case 'aspect':
        if (+m.a > 0) aspect = +m.a;
        break;
      case 'cal':
        needRecenter = true;
        break;
      case 'bat': {
        bat = clamp(m.v | 0, 0, 100);
        if (m.ch) chgUntil = nowMs() + 300;
        if ((m.h | 0) !== hearts) {
          hearts = m.h | 0;
          renderKid();
        }
        const nd = typeof m.need === 'string' ? m.need.replace(/[^a-z]/g, '') : '';
        if (nd && nd !== need && phase === 'playing') {
          api.vibrate([60, 40, 60, 40, 200]);
          api.flash('gold');
        }
        need = nd;
        needFound = m.nf ? 1 : 0;
        needOk = m.ok ? 1 : 0;
        renderNeed();
        break;
      }
      case 'ev':
        switch (m.k) {
          case 'banish':
            api.vibrate(m.g === 'big' ? [40, 30, 80] : 25);
            break;
          case 'scare':
            api.vibrate([300, 80, 200]);
            api.flash('bomb');
            break;
          case 'found':
            api.vibrate([30, 30, 30]);
            api.flash('gold');
            break;
          case 'open':
            api.vibrate([40, 30, 40, 30, 120]);
            api.flash('go');
            break;
          case 'low':
            api.vibrate([120, 80, 120]);
            break;
          case 'empty':
            api.vibrate(400);
            api.flash('bomb');
            break;
          case 'thunder':
            api.vibrate([30, 60, 160]);
            api.flash('ice');
            break;
          case 'clear':
            api.vibrate([60, 60, 60, 60, 200]);
            api.flash('gold');
            break;
          case 'fail':
            api.vibrate(500);
            api.flash('bomb');
            break;
          default:
            break;
        }
        break;
      case 'result': {
        cleared = !!m.cleared;
        const st = clamp(m.stars | 0, 0, 3);
        resultText = cleared ? `${'★'.repeat(st)}${'☆'.repeat(3 - st)} ${t('ghost.p.resWin')}` : t('ghost.p.resLose');
        renderPhase();
        api.vibrate(cleared && st >= 2 ? [80, 60, 80, 60, 200] : 120);
        break;
      }
      default:
        break;
    }
  }

  /* ---------------- 設定 ---------------- */
  const sens = $('ghp-sens');
  sens.value = S.sens;
  $('ghp-sens-v').textContent = S.sens;
  sens.oninput = () => {
    S.sens = Number(sens.value);
    $('ghp-sens-v').textContent = S.sens;
    localStorage.setItem('gp-ghost-sens', S.sens);
    needRecenter = true;
  };
  root.querySelectorAll('input[name="ghp-grip"]').forEach((r) => {
    r.checked = r.value === S.grip;
    r.onchange = () => {
      if (!r.checked) return;
      S.grip = r.value;
      localStorage.setItem('gp-ghost-grip', S.grip);
      needRecenter = true;
    };
  });
  const vib = $('ghp-vib');
  vib.checked = api.settings.vib;
  vib.onchange = () => api.setVib(vib.checked);
  timers.push(
    setInterval(() => {
      if (!$('ghp-settings').open) return;
      $('ghp-dbg').textContent =
        `net:${api.transport()} ev:${api.oriCount()} motion:${motionT ? 'yes' : 'no'}  ` +
        `yaw:${lastYaw.toFixed(1)} pitch:${lastPitch.toFixed(1)} x:${nx.toFixed(2)} y:${ny.toFixed(2)} shake:${shakeTotal.toFixed(1)}`;
    }, 200)
  );

  // 點畫面空白處＝重新置中
  $('ghp').addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, input, label, details, summary, a')) return;
    recenter();
  });
  $('ghp-start').onclick = () => {
    api.send({ t: 'start' });
    api.vibrate(30);
  };
  $('ghp-next').onclick = () => {
    api.send({ t: 'next' });
    api.vibrate(30);
  };
  $('ghp-hub').onclick = () => {
    api.send({ t: 'hub' });
    api.vibrate(30);
  };

  renderMe();
  renderKid();
  renderPhase();
  api.send({ t: 'sync' });

  return {
    onMessage,
    onOri,
    onWelcome: () => {
      renderMe();
      api.send({ t: 'sync' });
    },
    destroy() {
      timers.forEach(clearInterval);
      clearTimeout(sendTimer);
      window.removeEventListener('devicemotion', onMotion);
    },
  };
}
