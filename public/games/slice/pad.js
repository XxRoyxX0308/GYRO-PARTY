/* 切水果 — 手機控制器：陀螺儀 → 螢幕座標（直拿，頂端指向螢幕） */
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

export function create(api) {
  loadCss();
  api.orient('portrait');
  const root = api.root;
  root.innerHTML = `
  <div class="sp-wrap" id="sp">
    ${api.headerHTML()}
    <div class="score-wrap">
      <div class="score-label">${t('slice.score')}</div>
      <div class="score" id="sp-score">0</div>
      <div class="phase" id="sp-phase"></div>
      <div class="fx-list" id="sp-fx"></div>
    </div>
    <div class="recenter" id="sp-recenter">
      <div class="aim"><div class="dot" id="sp-dot"></div></div>
      <div class="rc-text"><b>${t('slice.recenter')}</b></div>
    </div>
    <div class="actions">
      <button id="sp-start" class="big-btn">${t('common.start')}</button>
    </div>
    <button id="sp-hub" class="sp-ghost">← ${t('common.switchGame')}</button>
    <details id="sp-settings" class="settings">
      <summary>⚙️ ${t('common.settings')}</summary>
      <label class="row">${t('common.sens')}
        <input type="range" id="sp-sens" min="1" max="10" step="1">
        <span id="sp-sens-val"></span>
      </label>
      <div class="row grip">${t('slice.grip')}
        <label><input type="radio" name="sp-grip" value="top"> ${t('slice.grip.top')}</label>
        <label><input type="radio" name="sp-grip" value="back"> ${t('slice.grip.back')}</label>
      </div>
      <label class="row"><input type="checkbox" id="sp-vib"> ${t('pad.vib')}</label>
      <div class="row dbg" id="sp-dbg"></div>
    </details>
  </div>`;
  const $ = (id) => root.querySelector('#' + id);

  const S = {
    sens: Number(localStorage.getItem('sp-sens2')) || 6,
    grip: localStorage.getItem('sp-grip') || 'top',
  };
  let phase = 'lobby';
  let aspect = 16 / 9;
  let score = 0;
  let rankText = '';
  let ref = null;
  let needRecenter = true;
  let lastYaw = 0, lastPitch = 0;
  let nx = 0.5, ny = 0.5;
  let lastSend = 0;
  let sendTimer = null;
  let aimQueued = false;
  let effects = {};
  const timers = [];

  function renderScore(bump) {
    const el = $('sp-score');
    el.textContent = score;
    if (bump) {
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
    }
  }
  function renderEffects() {
    const el = $('sp-fx');
    if (!el) return;
    const tm = performance.now() / 1000;
    let html = '';
    for (const [id, e] of Object.entries(effects)) {
      const left = e.until - tm;
      if (left <= 0) {
        delete effects[id];
        continue;
      }
      const esc = (x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
      html += `<span class="fx-chip${e.bad ? ' bad' : ''}" style="--ic:${esc(e.col)}">${esc(e.icon)} ${esc(e.name)} <b>${Math.ceil(left)}</b></span>`;
    }
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  timers.push(setInterval(renderEffects, 250));

  function renderPhase() {
    const el = $('sp-phase');
    const btn = $('sp-start');
    const hub = $('sp-hub');
    el.classList.remove('big');
    hub.classList.toggle('hidden', !(phase === 'lobby' || phase === 'results'));
    switch (phase) {
      case 'lobby':
        el.textContent = t('slice.ph.lobby');
        btn.textContent = t('common.start');
        btn.classList.remove('hidden');
        break;
      case 'countdown':
        el.textContent = t('slice.ph.countdown');
        btn.classList.add('hidden');
        break;
      case 'playing':
        el.textContent = t('slice.ph.playing');
        btn.classList.add('hidden');
        break;
      case 'ending':
        el.textContent = t('slice.ph.ending');
        btn.classList.add('hidden');
        break;
      case 'results':
        el.textContent = rankText || t('slice.ph.results');
        if (rankText) el.classList.add('big');
        btn.textContent = t('common.again');
        btn.classList.remove('hidden');
        break;
      default:
        break;
    }
  }

  /* ---------------- 陀螺儀 ---------------- */
  const wrap180 = (a) => ((a + 180) % 360 + 360) % 360 - 180;
  function rangeDeg() {
    const k = (Math.min(10, Math.max(1, S.sens)) - 1) / 9;
    return 45 - 33 * k;
  }
  function onOri(e) {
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
    const yaw = Math.atan2(dx, dy) * R2D;
    const pitch = Math.asin(Math.max(-1, Math.min(1, dz))) * R2D;
    lastYaw = yaw;
    lastPitch = pitch;
    mapToScreen(yaw, pitch);
  }
  function mapToScreen(yaw, pitch) {
    if (needRecenter || !ref) {
      ref = { yaw, pitch };
      needRecenter = false;
    }
    const rx = rangeDeg();
    const ry = rx / Math.max(0.5, Math.min(3, aspect));
    let dyaw = wrap180(yaw - ref.yaw);
    let dp = pitch - ref.pitch;
    if (dyaw > rx) {
      ref.yaw = wrap180(ref.yaw + dyaw - rx);
      dyaw = rx;
    } else if (dyaw < -rx) {
      ref.yaw = wrap180(ref.yaw + dyaw + rx);
      dyaw = -rx;
    }
    if (dp > ry) {
      ref.pitch += dp - ry;
      dp = ry;
    } else if (dp < -ry) {
      ref.pitch += dp + ry;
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
    const d = $('sp-dot');
    if (!d) return;
    d.style.left = (nx * 100).toFixed(1) + '%';
    d.style.top = (ny * 100).toFixed(1) + '%';
  }
  function queueSend() {
    const t = performance.now();
    const gap = t - lastSend;
    if (gap >= 15) doSend(t);
    else if (!sendTimer) {
      sendTimer = setTimeout(() => {
        sendTimer = null;
        doSend(performance.now());
      }, 15 - gap);
    }
  }
  function doSend(t) {
    lastSend = t;
    api.send({ t: 'p', x: Math.round(nx * 10000) / 10000, y: Math.round(ny * 10000) / 10000 });
  }
  function recenter() {
    needRecenter = true;
    api.vibrate(15);
    const r = $('sp-recenter');
    r.classList.remove('tapped');
    void r.offsetWidth;
    r.classList.add('tapped');
  }

  /* ---------------- 訊息 ---------------- */
  function onMessage(m) {
    switch (m.t) {
      case 'phase':
        phase = m.phase;
        if (phase !== 'playing') effects = {};
        if (phase === 'countdown') {
          rankText = '';
          needRecenter = true; // 每局開始自動置中
          api.vibrate(40);
        }
        if (phase === 'playing') api.vibrate(120);
        renderPhase();
        break;
      case 'aspect':
        if (m.a) aspect = m.a;
        break;
      case 'score':
        score = m.score | 0;
        renderScore(false);
        break;
      case 'hit':
        score = m.score | 0;
        renderScore(m.k !== 'bomb');
        if (m.k === 'bomb') {
          api.vibrate([280, 80, 280]);
          api.flash('bomb');
        } else if (m.k === 'combo') {
          api.vibrate([40, 30, 40, 30, 90]);
          api.flash('gold');
        } else if (m.k === 'gold') {
          api.vibrate([30, 30, 60]);
          api.flash('gold');
        } else if (m.k === 'chest') {
          api.vibrate(35);
        } else if (m.k === 'chestopen') {
          api.vibrate([40, 30, 40, 30, 120]);
          api.flash('gold');
        } else if (m.k === 'block') {
          api.vibrate([20, 20, 20]);
          api.flash('go');
        } else {
          api.vibrate(22);
          api.flash('go');
        }
        break;
      case 'fx': {
        const col = /^#[0-9a-f]{3,8}$/i.test(m.col || '') ? m.col : '#d78bff';
        const id = String(m.id || '').replace(/[^a-z]/g, '');
        const name = t('slice.item.' + id);
        const dur = Math.round(+m.dur * 10) / 10 || 0;
        const text = m.msg ? t('slice.m.' + String(m.msg).replace(/[^a-zA-Z]/g, ''), { p: `P${m.p | 0}`, n: m.n | 0, dur, name, desc: t('slice.desc.' + id) }) : '';
        api.toast({ icon: String(m.icon || ''), name, text, col, good: !!m.good });
        if (m.dur > 0) effects[id] = { icon: String(m.icon || ''), name, col, until: performance.now() / 1000 + +m.dur, bad: !m.good };
        renderEffects();
        document.documentElement.style.setProperty('--ic', col);
        if (m.id === 'freeze' && !m.good) {
          api.vibrate([400, 60, 200]);
          api.flash('ice');
        } else if (!m.good) {
          api.vibrate([200, 80, 200]);
          api.flash('bomb');
        } else {
          api.vibrate([30, 40, 30, 40, 80]);
          api.flash('item');
        }
        break;
      }
      case 'frenzy':
        api.vibrate([60, 60, 60]);
        api.flash('gold');
        break;
      case 'result':
        rankText = m.of > 1 ? t(m.rank === 1 ? 'slice.rank1' : 'slice.rank', { rank: m.rank, score: m.score }) : t('slice.solo', { score: m.score });
        renderPhase();
        api.vibrate(m.rank === 1 ? [80, 60, 80, 60, 200] : 120);
        break;
      default:
        break;
    }
  }

  /* ---------------- 設定 ---------------- */
  const sens = $('sp-sens');
  sens.value = S.sens;
  $('sp-sens-val').textContent = S.sens;
  sens.oninput = () => {
    S.sens = Number(sens.value);
    $('sp-sens-val').textContent = S.sens;
    localStorage.setItem('sp-sens2', S.sens);
    needRecenter = true;
  };
  root.querySelectorAll('input[name="sp-grip"]').forEach((r) => {
    r.checked = r.value === S.grip;
    r.onchange = () => {
      if (!r.checked) return;
      S.grip = r.value;
      localStorage.setItem('sp-grip', S.grip);
      needRecenter = true;
    };
  });
  const vib = $('sp-vib');
  vib.checked = api.settings.vib;
  vib.onchange = () => api.setVib(vib.checked);
  timers.push(
    setInterval(() => {
      if (!$('sp-settings').open) return;
      $('sp-dbg').textContent =
        `net:${api.transport()}  ev:${api.oriCount()}  ` +
        `yaw:${lastYaw.toFixed(1)} pitch:${lastPitch.toFixed(1)}  x:${nx.toFixed(2)} y:${ny.toFixed(2)}`;
    }, 200)
  );

  // 點畫面空白處 = 重新置中
  $('sp').addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, input, label, details, summary, a')) return;
    recenter();
  });
  $('sp-start').onclick = () => {
    api.send({ t: 'start' });
    api.vibrate(30);
  };
  $('sp-hub').onclick = () => {
    api.send({ t: 'hub' });
    api.vibrate(30);
  };

  renderScore(false);
  renderPhase();
  api.send({ t: 'sync' });

  return {
    onMessage,
    onOri,
    onWelcome: () => api.send({ t: 'sync' }),
    destroy() {
      timers.forEach(clearInterval);
      clearTimeout(sendTimer);
    },
  };
}
