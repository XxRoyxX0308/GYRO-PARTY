/* 搬家大作戰 — 手機控制器：手機平放，前端往上翹＝抬高、往下壓＝放低；按住螢幕＝走路 */
import './lang.js';

const { t } = window.I18N;
const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

let cssLoaded = false;
function loadCss() {
  if (cssLoaded) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./pad.css', import.meta.url).href;
  document.head.appendChild(l);
  cssLoaded = true;
}

// 每個位置對應板子的哪幾個角（0 左前、1 右前、2 左後、3 右後）
const ROLE_CORNERS = { FL: [0], FR: [1], BL: [2], BR: [3], F: [0, 1], B: [2, 3], solo: [0, 1, 2, 3] };

export function create(api) {
  loadCss();
  api.orient('portrait');
  const root = api.root;
  root.innerHTML = `
  <div class="mvp" id="mvp">
    ${api.headerHTML()}
    <div class="mvp-role">
      <div class="mvp-board" id="mvp-board">
        <i class="c0"></i><i class="c1"></i><i class="c2"></i><i class="c3"></i>
        <span class="fw">▲</span>
      </div>
      <div class="mvp-role-t">
        <small>${t('move.p.role')}</small>
        <b id="mvp-role">—</b>
        <span id="mvp-phase"></span>
      </div>
    </div>
    <div class="mvp-mid">
      <div class="mvp-hcol">
        <small>${t('move.p.height')}</small>
        <div class="mvp-hbar" id="mvp-hbar">
          <div class="mid"></div>
          <div class="mk" id="mvp-hmk"></div>
          <div class="lvh" id="mvp-lvh"></div>
        </div>
      </div>
      <div class="mvp-bcol">
        <div class="mvp-bubble" id="mvp-bubble">
          <div class="ring"></div>
          <div class="dot" id="mvp-dot"></div>
          <span class="fw">▲</span>
        </div>
        <div class="mvp-deg" id="mvp-deg">0°</div>
      </div>
    </div>
    <div class="mvp-hint hidden" id="mvp-hint"></div>
    <div class="mvp-tip" id="mvp-tip"></div>
    <button class="mvp-walk" id="mvp-walk"><span class="ic">👣</span><b id="mvp-walk-t">${t('move.p.walk')}</b><small id="mvp-wk"></small></button>
    <div class="mvp-actions" id="mvp-actions">
      <button id="mvp-start" class="big-btn">${t('common.start')}</button>
      <button id="mvp-next" class="big-btn hidden">${t('move.res.next')}</button>
      <button id="mvp-hub" class="mvp-ghost">← ${t('common.switchGame')}</button>
    </div>
    <div class="mvp-row">
      <button id="mvp-cal" class="mvp-ghost">${t('move.p.cal')}</button>
    </div>
    <details class="mvp-settings" id="mvp-settings">
      <summary>⚙️ ${t('common.settings')}</summary>
      <label class="row">${t('common.sens')}
        <input type="range" id="mvp-sens" min="1" max="10" step="1">
        <span id="mvp-sens-v"></span>
      </label>
      <label class="row"><input type="checkbox" id="mvp-inv"> ${t('move.p.inv')}</label>
      <label class="row"><input type="checkbox" id="mvp-vib"> ${t('pad.vib')}</label>
      <div class="row dbg" id="mvp-dbg"></div>
    </details>
  </div>`;
  const $ = (id) => root.querySelector('#' + id);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const S = {
    sens: Number(localStorage.getItem('gp-move-sens')) || 5,
    inv: localStorage.getItem('gp-move-inv') === '1',
  };
  let phase = 'lobby';
  let role = null;
  let spect = false;
  let resultText = '';
  let arrived = false;
  let neutralP = Number(localStorage.getItem('gp-move-np'));
  let neutralR = 0;
  let calibrated = isFinite(neutralP) && localStorage.getItem('gp-move-np') !== null;
  if (!calibrated) neutralP = 0;
  let pitch = 0, roll = 0, h = 0, r = 0, walk = 0;
  let lastSend = 0, lastKey = '';
  let lastOriT = 0;
  const timers = [];

  /* ---------------- 陀螺儀 ---------------- */
  const rangeDeg = () => 30 - (clamp(S.sens, 1, 10) - 1) * 2; // 靈敏度 1~10 → 打到底要 30°~12°
  function calibrate(quiet) {
    if (!lastOriT) return;
    neutralP = clamp(pitch, -30, 60);
    neutralR = clamp(roll, -25, 25);
    calibrated = true;
    localStorage.setItem('gp-move-np', String(Math.round(neutralP)));
    if (!quiet) {
      api.toast({ icon: '🎯', name: t('move.p.cal'), text: t('move.p.calOk'), good: true, col: '#46e08a', dur: 1800 });
      api.vibrate([20, 40, 20]);
    }
  }
  function onOri(e, up) {
    const a = api.angle() * D2R;
    const usx = up.x * Math.cos(a) - up.y * Math.sin(a);
    const usy = up.x * Math.sin(a) + up.y * Math.cos(a);
    pitch = Math.asin(clamp(usy, -1, 1)) * R2D; // 前端往上翹＝正
    roll = Math.asin(clamp(-usx, -1, 1)) * R2D; // 左邊往上翹＝正
    lastOriT = performance.now();
    if (!calibrated) calibrate(true);
    const R = rangeDeg();
    h = clamp((pitch - neutralP) / R, -1, 1) * (S.inv ? -1 : 1);
    r = clamp((roll - neutralR) / R, -1, 1);
    send(false);
    drawH();
  }
  function send(force) {
    const n = performance.now();
    if (!force && n - lastSend < 40) return;
    const msg = { t: 'p', h: Math.round(h * 100) / 100, r: Math.round(r * 100) / 100, w: walk };
    const key = `${msg.h},${msg.r},${msg.w}`;
    if (!force && key === lastKey && n - lastSend < 250) return;
    lastKey = key;
    lastSend = n;
    api.send(msg);
  }
  timers.push(setInterval(() => send(false), 150));

  let hRaf = 0;
  function drawH() {
    if (hRaf) return;
    hRaf = requestAnimationFrame(() => {
      hRaf = 0;
      const mk = $('mvp-hmk');
      if (mk) mk.style.top = `${((1 - h) / 2) * 100}%`;
    });
  }

  /* ---------------- 走路（按住） ---------------- */
  const wb = $('mvp-walk');
  function setWalk(on) {
    const v = on ? 1 : 0;
    if (v === walk) return;
    walk = v;
    wb.classList.toggle('on', !!v);
    $('mvp-walk-t').textContent = t(v ? 'move.p.walking' : 'move.p.walk');
    api.send({ t: 'w', on: v });
    send(true);
    if (v) api.vibrate(15);
  }
  wb.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      wb.setPointerCapture(e.pointerId);
    } catch (err) { /* */ }
    setWalk(true);
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) wb.addEventListener(ev, () => setWalk(false));
  wb.addEventListener('contextmenu', (e) => e.preventDefault());

  /* ---------------- 畫面 ---------------- */
  function renderRole() {
    const cs = role ? ROLE_CORNERS[role] || [] : [];
    root.querySelectorAll('.mvp-board i').forEach((el, i) => el.classList.toggle('me', cs.includes(i)));
    $('mvp-role').textContent = role ? t('move.role.' + role) : '—';
    $('mvp-tip').innerHTML = !role
      ? t('move.p.hold')
      : role === 'solo'
        ? `${t('move.p.hold')}<br>${t('move.p.tiltSolo')}`
        : role === 'F' || role === 'B'
          ? `${t('move.p.tilt')}<br>${t('move.p.tilt2')}`
          : `${t('move.p.hold')}<br>${t('move.p.tilt')}`;
  }
  function renderPhase() {
    const ph = $('mvp-phase');
    const playing = phase === 'countdown' || phase === 'playing' || phase === 'ending';
    ph.textContent = phase === 'results' && resultText ? resultText : t('move.ph.' + phase);
    ph.classList.toggle('big', phase === 'results' && !!resultText);
    $('mvp-actions').classList.toggle('hidden', playing);
    $('mvp-start').textContent = t(phase === 'results' ? 'common.again' : 'common.start');
    $('mvp-start').className = phase === 'results' && arrived ? 'mvp-ghost' : 'big-btn';
    $('mvp-next').classList.toggle('hidden', !(phase === 'results' && arrived));
    wb.classList.toggle('idle', phase !== 'playing');
    if (phase === 'lobby') $('mvp-tip').innerHTML = `${t('move.p.lobby')}`;
    else renderRole();
    if (phase === 'lobby') {
      const cs = role ? ROLE_CORNERS[role] || [] : [];
      root.querySelectorAll('.mvp-board i').forEach((el, i) => el.classList.toggle('me', cs.includes(i)));
      $('mvp-role').textContent = role ? t('move.role.' + role) : '—';
    }
    if (spect) api.showOverlay('⏳', 'move.p.spect');
    else api.hideOverlay();
    if (phase !== 'playing') setWalk(false);
  }

  function onBoard(m) {
    const p = +m.p || 0, rr = +m.r || 0;
    const dot = $('mvp-dot');
    const K = 18;
    const x = -clamp(rr / K, -1, 1) * 42, y = -clamp(p / K, -1, 1) * 42;
    dot.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`;
    const tilt = Math.hypot(p, rr);
    dot.className = 'dot ' + (tilt < 3.5 ? 'ok' : tilt < 8.5 ? 'meh' : 'bad');
    $('mvp-deg').textContent = `${Math.round(tilt)}°`;
    // 障礙提示（大）
    const hint = $('mvp-hint');
    if (m.ob && phase === 'playing') {
      hint.className = 'mvp-hint ' + m.ob;
      hint.textContent = m.ob === 'up' ? `⬆ ${t('move.p.up')}` : `⬇ ${t('move.p.down')}`;
    } else hint.className = 'mvp-hint hidden';
    // 水平提示（小）
    const lv = $('mvp-lvh');
    lv.className = 'lvh ' + (m.lv || '');
    lv.textContent = m.lv === 'up' ? '▲' : m.lv === 'down' ? '▼' : '';
    if (m.n > 1) $('mvp-wk').textContent = `👣 ${m.wk | 0}/${m.n | 0}`;
    else $('mvp-wk').textContent = '';
  }

  /* ---------------- 訊息 ---------------- */
  function onMessage(m) {
    switch (m.t) {
      case 'state':
        phase = String(m.phase || 'lobby');
        role = m.role && ROLE_CORNERS[m.role] ? m.role : null;
        spect = !!m.spect;
        if (phase === 'countdown') {
          resultText = '';
          api.vibrate(40);
        }
        if (phase === 'playing') api.vibrate(120);
        renderRole();
        renderPhase();
        break;
      case 'cal':
        calibrate(true);
        break;
      case 'b':
        onBoard(m);
        break;
      case 'ev':
        switch (m.k) {
          case 'drop':
            api.vibrate([200, 80, 200]);
            api.flash('bomb');
            break;
          case 'break':
            api.vibrate([300]);
            api.flash('bomb');
            break;
          case 'bonk':
            api.vibrate([120, 40, 120]);
            api.flash('gold');
            break;
          case 'trip':
            api.vibrate([400, 60, 150]);
            api.flash('bomb');
            break;
          case 'jolt':
            api.vibrate(70);
            break;
          case 'bump':
            api.vibrate(25);
            break;
          case 'tip':
            api.vibrate([80, 40, 80]);
            break;
          case 'arrive':
            api.vibrate([60, 60, 60, 60, 200]);
            api.flash('go');
            break;
          default:
            break;
        }
        break;
      case 'result':
        arrived = !!m.arrived;
        resultText = `${'★'.repeat(m.stars | 0)}${'☆'.repeat(3 - (m.stars | 0))}  ${t('move.p.res', { pct: m.pct | 0 })}`;
        renderPhase();
        api.vibrate(m.stars >= 2 ? [80, 60, 80, 60, 200] : 120);
        break;
      default:
        break;
    }
  }

  /* ---------------- 設定 ---------------- */
  const sens = $('mvp-sens');
  sens.value = S.sens;
  $('mvp-sens-v').textContent = S.sens;
  sens.oninput = () => {
    S.sens = Number(sens.value);
    $('mvp-sens-v').textContent = S.sens;
    localStorage.setItem('gp-move-sens', S.sens);
  };
  const inv = $('mvp-inv');
  inv.checked = S.inv;
  inv.onchange = () => {
    S.inv = inv.checked;
    localStorage.setItem('gp-move-inv', S.inv ? '1' : '0');
  };
  const vib = $('mvp-vib');
  vib.checked = api.settings.vib;
  vib.onchange = () => api.setVib(vib.checked);
  timers.push(
    setInterval(() => {
      if (!$('mvp-settings').open) return;
      $('mvp-dbg').textContent = `net:${api.transport()} ev:${api.oriCount()} pitch:${pitch.toFixed(0)}° roll:${roll.toFixed(0)}° (0=${neutralP.toFixed(0)}°) h:${h.toFixed(2)} r:${r.toFixed(2)}`;
    }, 200)
  );
  $('mvp-cal').onclick = () => calibrate(false);
  $('mvp-start').onclick = () => {
    api.send({ t: 'start' });
    api.vibrate(30);
  };
  $('mvp-next').onclick = () => {
    api.send({ t: 'next' });
    api.vibrate(30);
  };
  $('mvp-hub').onclick = () => {
    api.send({ t: 'hub' });
    api.vibrate(30);
  };

  renderRole();
  renderPhase();
  api.send({ t: 'sync' });

  return {
    onMessage,
    onOri,
    onWelcome: () => api.send({ t: 'sync' }),
    destroy() {
      timers.forEach(clearInterval);
      cancelAnimationFrame(hRaf);
      api.hideOverlay();
    },
  };
}
