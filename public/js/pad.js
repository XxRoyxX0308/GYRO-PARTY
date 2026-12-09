/*
 * GYRO PARTY — 手機控制器平台
 *   加入、連線、陀螺儀權限、選遊戲、載入各遊戲的控制器（games/<id>/pad.js）
 *
 * 控制器模組匯出 create(api)，回傳 { onMessage(m), onOri(e, up), onWelcome(), destroy() }
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const D2R = Math.PI / 180;
  const GAMES = window.GAMES || [];

  const q = new URLSearchParams(location.search);
  const room = (q.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const mode = q.get('mode') === 'peer' ? 'peer' : 'local';

  let cid = sessionStorage.getItem('gp-cid');
  if (!cid) {
    cid = 'c' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    sessionStorage.setItem('gp-cid', cid);
  }

  const S = {
    name: localStorage.getItem('gp-name') || localStorage.getItem('sp-name') || '',
    vib: localStorage.getItem('gp-vib') !== '0',
  };

  let net = null;
  let welcomed = false;
  let joinTimer = null;
  let hbTimer = null;
  const me = { slot: 0, color: '#ffb020', name: '' };

  // 目前的遊戲控制器
  let pad = null;
  let padId = null;
  let padToken = 0;
  let queue = [];

  // 感測器
  let oriCount = 0;
  const up = { x: 0, y: 1, z: 0 }; // 「上」在手機座標裡的方向（x = 右邊、y = 頂端、z = 螢幕外）
  let wantLand = false;
  let virtAngle = 90;
  let curRot = 0;

  /* ------------------------------------------------------------------ */
  /* 畫面工具                                                             */
  /* ------------------------------------------------------------------ */
  function show(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  }
  function showOverlay(icon, html, btn) {
    $('ov-icon').textContent = icon;
    $('ov-text').innerHTML = html;
    const b = $('ov-btn');
    if (btn) {
      b.textContent = btn.text;
      b.onclick = btn.onClick;
      b.classList.remove('hidden');
    } else b.classList.add('hidden');
    $('overlay').classList.remove('hidden');
  }
  function hideOverlay() {
    $('overlay').classList.add('hidden');
  }
  function warn(el, html) {
    const w = $(el);
    if (!html) w.classList.add('hidden');
    else {
      w.innerHTML = html;
      w.classList.remove('hidden');
    }
  }
  function flash(kind) {
    const f = $('flash');
    f.className = 'flash';
    void f.offsetWidth;
    f.className = 'flash ' + kind;
  }
  function vibrate(p) {
    if (S.vib && navigator.vibrate) {
      try {
        navigator.vibrate(p);
      } catch (e) { /* */ }
    }
  }
  function setColor(c) {
    document.documentElement.style.setProperty('--c', c);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', c);
  }
  let itTimer = null;
  function toast(m) {
    const el = $('item-toast');
    const col = /^#[0-9a-f]{3,8}$/i.test(m.col || '') ? m.col : '#d78bff';
    el.style.setProperty('--ic', col);
    el.classList.toggle('bad', !m.good);
    $('it-icon').textContent = m.icon || '🎁';
    $('it-name').textContent = m.name || '';
    $('it-msg').textContent = m.text || '';
    el.classList.remove('hidden');
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    clearTimeout(itTimer);
    itTimer = setTimeout(() => el.classList.add('hidden'), m.dur || 2600);
  }
  function refreshHeader() {
    document.querySelectorAll('.js-badge').forEach((e) => (e.textContent = 'P' + (me.slot + 1)));
    document.querySelectorAll('.js-name').forEach((e) => (e.textContent = me.name || ''));
    const ok = !!(net && net.open && welcomed);
    document.querySelectorAll('.js-conn').forEach((c) => {
      c.classList.toggle('bad', !ok);
      c.querySelector('span').textContent = ok ? (net.transport === 'http' ? '已連線(HTTP)' : '已連線') : '斷線';
    });
  }
  const headerHTML = () =>
    '<header class="top"><div class="badge js-badge"></div><div class="pname js-name"></div><div class="conn js-conn"><i></i><span></span></div></header>';

  /* ------------------------------------------------------------------ */
  /* 方向：直拿 / 橫拿（手機鎖定直向時，用 CSS 把畫面轉成橫的）                 */
  /* ------------------------------------------------------------------ */
  function setOrient(o) {
    wantLand = o === 'landscape';
    document.body.classList.toggle('want-land', wantLand);
    try {
      if (document.fullscreenElement && screen.orientation && screen.orientation.lock) {
        screen.orientation.lock(wantLand ? 'landscape' : 'portrait').catch(() => {});
      }
    } catch (e) { /* */ }
    layoutVp();
  }
  function layoutVp() {
    const portrait = window.innerHeight > window.innerWidth;
    const rot = wantLand && portrait ? (virtAngle === 270 ? -90 : 90) : 0;
    const vp = $('vp');
    if (rot) {
      const w = window.innerWidth, h = window.innerHeight;
      vp.style.width = h + 'px';
      vp.style.height = w + 'px';
      vp.style.transform = rot === 90 ? `translateX(${w}px) rotate(90deg)` : `translateY(${h}px) rotate(-90deg)`;
    } else {
      vp.style.width = '';
      vp.style.height = '';
      vp.style.transform = '';
    }
    vp.classList.toggle('rotated', !!rot);
    if (rot !== curRot) {
      curRot = rot;
      if (pad && pad.onLayout) pad.onLayout();
    }
  }
  // 目前「畫面」相對手機本身轉了幾度（0 / 90 / 270）
  function screenAngle() {
    if (wantLand && window.innerHeight > window.innerWidth) return virtAngle;
    let a = 0;
    if (screen.orientation && typeof screen.orientation.angle === 'number') a = screen.orientation.angle;
    else if (typeof window.orientation === 'number') a = window.orientation;
    return ((a % 360) + 360) % 360;
  }

  function onOri(e) {
    if (e.beta == null && e.gamma == null) return;
    oriCount++;
    const b = (e.beta || 0) * D2R, g = (e.gamma || 0) * D2R;
    up.x = -Math.cos(b) * Math.sin(g);
    up.y = Math.sin(b);
    up.z = Math.cos(b) * Math.cos(g);
    if (wantLand && window.innerHeight > window.innerWidth) {
      // 依手機往哪邊轉，決定畫面要轉 90° 還是 -90°
      const want = up.x > 0.45 ? 90 : up.x < -0.45 ? 270 : virtAngle;
      if (want !== virtAngle) {
        virtAngle = want;
        layoutVp();
      }
    }
    if (pad && pad.onOri) pad.onOri(e, up);
  }

  function checkSensor() {
    if (oriCount > 0) {
      warn('sensor-warn', '');
      return;
    }
    if (!window.isSecureContext) {
      warn('sensor-warn', '⚠️ 目前不是 <b>HTTPS</b> 連線，手機瀏覽器會封鎖陀螺儀。請用主畫面上的 QR code（https:// 開頭）開啟。');
    } else {
      warn(
        'sensor-warn',
        '⚠️ 收不到陀螺儀資料，請確認：<br>' +
          '‧ <b>iPhone</b>：詢問時要按「允許」。若曾拒絕，請關閉這個分頁後重新掃描 QR code。<br>' +
          '‧ <b>Android</b>：Chrome → 設定 → 網站設定 → <b>動作感應器</b> → 允許。<br>' +
          '‧ 這支手機可能沒有陀螺儀。'
      );
    }
  }

  /* ------------------------------------------------------------------ */
  /* 遊戲控制器                                                           */
  /* ------------------------------------------------------------------ */
  const api = {
    me,
    games: GAMES,
    root: $('pad-root'),
    send: (m) => (net && welcomed ? net.send(m) : false),
    vibrate,
    flash,
    toast,
    showOverlay,
    hideOverlay,
    headerHTML,
    refreshHeader,
    orient: setOrient,
    angle: screenAngle,
    up: () => up,
    oriCount: () => oriCount,
    settings: S,
    setVib(v) {
      S.vib = !!v;
      localStorage.setItem('gp-vib', S.vib ? '1' : '0');
      $('vib').checked = S.vib;
    },
    transport: () => (net ? net.transport : '-'),
  };

  function setGame(id) {
    if (!id) {
      unmountPad();
      showHub();
    } else mountPad(id);
  }

  async function mountPad(id) {
    if (padId === id && pad) {
      if (pad.onWelcome) pad.onWelcome();
      return;
    }
    unmountPad();
    padId = id;
    const token = ++padToken;
    queue = [];
    show('scr-game');
    api.root.innerHTML = '<div class="pad-loading"><div class="spin"></div>載入控制器…</div>';
    let mod;
    try {
      mod = await import(new URL(`games/${id}/pad.js`, document.baseURI).href);
    } catch (e) {
      if (token !== padToken) return;
      console.error(e);
      showOverlay('⚠️', `控制器載入失敗<br><small>${String(e.message || e).replace(/[<>&]/g, '')}</small>`, { text: '重新整理', onClick: () => location.reload() });
      return;
    }
    if (token !== padToken) return;
    api.root.innerHTML = '';
    try {
      pad = mod.create(api);
    } catch (e) {
      console.error(e);
      showOverlay('⚠️', '控制器啟動失敗，請重新整理', { text: '重新整理', onClick: () => location.reload() });
      return;
    }
    refreshHeader();
    const qd = queue;
    queue = [];
    for (const m of qd) pad.onMessage(m);
  }

  function unmountPad() {
    padToken++;
    if (pad) {
      try {
        pad.destroy();
      } catch (e) { /* */ }
    }
    pad = null;
    padId = null;
    queue = [];
    api.root.innerHTML = '';
    setOrient('portrait');
  }

  function showHub() {
    show('scr-hub');
    const wrap = $('hub-games');
    wrap.innerHTML = '';
    for (const g of GAMES) {
      const b = document.createElement('button');
      b.className = 'hub-game';
      b.style.setProperty('--gc', g.color);
      b.innerHTML = `<span class="hg-ic">${g.icon}</span><span class="hg-t"><b></b><small></small></span><span class="hg-go">▶</span>`;
      b.querySelector('b').textContent = g.name;
      b.querySelector('small').textContent = g.hold;
      b.onclick = () => {
        api.send({ t: 'pick', id: g.id });
        vibrate(30);
        b.classList.add('picked');
      };
      wrap.appendChild(b);
    }
    refreshHeader();
  }

  /* ------------------------------------------------------------------ */
  /* 網路                                                                 */
  /* ------------------------------------------------------------------ */
  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = rej;
      document.head.appendChild(s);
    });
  }

  function sendJoin() {
    clearInterval(joinTimer);
    const doJoin = () => {
      if (net) net.send({ t: 'join', name: S.name });
    };
    doJoin();
    joinTimer = setInterval(() => {
      if (welcomed) clearInterval(joinTimer);
      else doJoin();
    }, 1500);
  }

  async function connect() {
    showOverlay('⏳', '連線中…');
    if (mode === 'peer' && typeof Peer === 'undefined') {
      try {
        await loadScript('vendor/peerjs.min.js');
      } catch (e) {
        showOverlay('⚠️', 'PeerJS 載入失敗，請檢查網路後重新整理。');
        return;
      }
    }
    net = new SPNet.CtrlNet({
      room,
      mode,
      cid,
      onOpen() {
        refreshHeader();
        sendJoin();
      },
      onMessage: handleMsg,
      onClose(reason) {
        welcomed = false;
        clearInterval(joinTimer);
        refreshHeader();
        if (reason === 'noroom' || reason === 'noroom-peer') {
          showOverlay('🔍', `找不到房間 <b>${room}</b><br>請確認電腦上的遊戲畫面還開著，<br>或重新掃描 QR code。<br><small>持續重試中…</small>`);
        } else {
          showOverlay('📡', '連線中斷，重新連線中…');
        }
      },
      onStatus(text) {
        $('ov-text').textContent = text;
      },
    });
    net.connect();
    clearInterval(hbTimer);
    hbTimer = setInterval(() => {
      if (net && net.open && welcomed) net.send({ t: 'hb' });
    }, 1000);
  }

  function handleMsg(m) {
    if (!m || typeof m !== 'object') return;
    switch (m.t) {
      case 'welcome':
        welcomed = true;
        clearInterval(joinTimer);
        hideOverlay();
        me.slot = m.slot | 0;
        me.color = /^#[0-9a-f]{3,8}$/i.test(m.color || '') ? m.color : '#ffb020';
        me.name = String(m.name || '');
        setColor(me.color);
        refreshHeader();
        vibrate([30, 40, 30]);
        flash('go');
        setGame(m.game || null);
        return;
      case 'game':
        setGame(m.id || null);
        return;
      case 'full':
        showOverlay('🙅', '房間已滿（最多 4 人）<br><small>有人離開時會自動加入</small>');
        return;
      case 'hostgone':
        welcomed = false;
        refreshHeader();
        showOverlay('🖥️', '電腦主畫面離線了<br>等待它重新連線…');
        return;
      case 'hostback':
        welcomed = false;
        sendJoin();
        return;
      case 'kicked':
        if (net) net.closedByUser = true;
        welcomed = false;
        unmountPad();
        showOverlay('👋', '你已被主畫面移出', { text: '重新加入', onClick: () => location.reload() });
        return;
      default:
        if (pad) pad.onMessage(m);
        else if (padId) queue.push(m);
    }
  }

  /* ------------------------------------------------------------------ */
  /* 啟動                                                                 */
  /* ------------------------------------------------------------------ */
  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator) await navigator.wakeLock.request('screen');
    } catch (e) { /* */ }
  }

  async function onJoin() {
    // iOS 13+：必須在使用者點擊時要求權限，而且要第一個執行
    let permOk = true;
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        permOk = (await DeviceOrientationEvent.requestPermission()) === 'granted';
      } catch (e) {
        permOk = false;
      }
    } else {
      // Android：順便進全螢幕（之後各遊戲可以鎖定直向/橫向）
      const el = document.documentElement;
      if (el.requestFullscreen) {
        el.requestFullscreen({ navigationUI: 'hide' })
          .then(() => setOrient(wantLand ? 'landscape' : 'portrait'))
          .catch(() => {});
      }
    }
    if (!permOk) {
      warn('setup-warn', '❌ 沒有取得「動作與方向」權限。<br>請<b>關閉這個分頁</b>，重新掃描 QR code，並在詢問時按<b>「允許」</b>。');
      return;
    }
    S.name = $('name').value.trim().slice(0, 8);
    localStorage.setItem('gp-name', S.name);

    window.addEventListener('deviceorientation', onOri, true);
    requestWakeLock();
    show('scr-hub');
    connect();
    setTimeout(checkSensor, 2500);
    setInterval(() => {
      if (oriCount > 0) warn('sensor-warn', '');
    }, 2000);
  }

  function init() {
    $('room-code').textContent = room || '----';
    $('name').value = S.name;
    $('vib').checked = S.vib;
    $('vib').onchange = () => api.setVib($('vib').checked);

    if (!room) {
      warn('setup-warn', '❌ 網址缺少房號，請重新掃描電腦畫面上的 QR code。');
      $('btn-join').disabled = true;
    } else if (!window.isSecureContext) {
      warn('setup-warn', '⚠️ 目前不是 HTTPS 連線，手機會封鎖陀螺儀。請用電腦畫面上的 QR code（https:// 開頭）開啟。');
    } else if (typeof DeviceOrientationEvent === 'undefined') {
      warn('setup-warn', '⚠️ 這個瀏覽器不支援方向感測器。');
    }

    $('btn-join').addEventListener('click', onJoin);
    $('name').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') e.target.blur();
    });
    window.addEventListener('resize', layoutVp);
    window.addEventListener('orientationchange', () => setTimeout(layoutVp, 200));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && net) requestWakeLock();
    });
    // 測試用
    window.__pad = { api, handleMsg, onOri, get pad() { return pad; }, get padId() { return padId; } };
  }

  init();
})();
