/*
 * GYRO PARTY — 主畫面平台
 *   連線（本機伺服器 / PeerJS）、QR code、玩家名單、遊戲選單、載入各遊戲模組
 *
 * 遊戲模組（games/<id>/host.js）匯出 create(api)，回傳：
 *   { onJoin(p), onLeave(p), onUpdate(p), onMessage(p, msg), onKey(e), onEscape(), canDrop(), destroy() }
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const MAX_PLAYERS = 4;
  const SIGNAL_TIMEOUT = 6; // 秒沒收到訊息 → 視為斷線
  const DROP_AFTER = 20; // 斷線多久移除（只在遊戲允許的時候）
  const PLAYER_COLORS = [
    { hex: '#ff4d6d', rgb: '255,77,109' },
    { hex: '#3fa9ff', rgb: '63,169,255' },
    { hex: '#46e08a', rgb: '70,224,138' },
    { hex: '#ffc83d', rgb: '255,200,61' },
  ];
  const GAMES = window.GAMES || [];
  const { t, pick } = window.I18N;
  const now = () => performance.now() / 1000;

  const players = [null, null, null, null];
  const byCid = new Map();
  let net = { send() {}, broadcast() {}, kick() {}, joinUrl: () => '', code: null };
  let game = null; // { id, meta, inst }
  let loading = null;
  const mods = {};
  const fontsReady = Promise.race([
    Promise.all(['700 20px "GP Round"', '900 20px "GP Display"'].map((f) => document.fonts.load(f))).catch(() => {}),
    new Promise((res) => setTimeout(res, 3000)),
  ]);

  /* ------------------------------------------------------------------ */
  /* 連線                                                                 */
  /* ------------------------------------------------------------------ */
  // text 是字串 key（net.js 傳進來的），語言切換時重畫
  let statusKey = '';
  function setStatus(key, level) {
    const el = $('net-status');
    if (level !== undefined) el.className = 'net-status ' + (level || '');
    statusKey = key;
    el.querySelector('span').textContent = t(key);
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

  async function initNet() {
    const info = await SPNet.detectMode();
    if (info.mode === 'file') {
      setStatus('hub.fileMode', 'err');
      $('qr-wait').dataset.i18n = 'hub.noQr';
      $('qr-wait').textContent = t('hub.noQr');
      return;
    }
    if (info.mode === 'peer') {
      try {
        await loadScript('vendor/peerjs.min.js');
      } catch (e) {
        setStatus('hub.peerFail', 'err');
        return;
      }
    }
    const hn = new SPNet.HostNet(info, {
      onStatus: setStatus,
      onRoom: () => renderQR(),
      onConnect: () => {},
      onMessage,
      onDisconnect,
    });
    net = hn;
    setupModeUi(info);
    hn.start();
  }

  let netInfo = null;
  function renderModeNote() {
    const note = $('mode-note');
    if (!netInfo || netInfo.mode !== 'local') {
      note.innerHTML = '';
      return;
    }
    note.innerHTML = (netInfo.ips || []).length ? t('note.local') : t('note.noIp');
  }

  function setupModeUi(info) {
    netInfo = info;
    renderModeNote();
    if (info.mode === 'local') {
      const ips = info.ips || [];
      if (ips.length > 1) {
        const sel = $('ip-select');
        sel.innerHTML = '';
        const saved = localStorage.getItem('gp-ip');
        ips.forEach((ip) => {
          const o = document.createElement('option');
          o.value = ip.address;
          o.textContent = `${ip.address} (${ip.name})`;
          sel.appendChild(o);
        });
        if (saved && ips.some((i) => i.address === saved)) {
          sel.value = saved;
          net.ip = saved;
        }
        sel.onchange = () => {
          net.ip = sel.value;
          localStorage.setItem('gp-ip', sel.value);
          renderQR();
        };
        $('ip-pick').classList.remove('hidden');
      }
      renderFw(info.fw);
    }
  }

  // Windows 防火牆提示：有手機從區網連進來、或規則建好後自動消失
  let fwTimer = 0;
  let lastFw = null;
  function renderFw(fw) {
    lastFw = fw;
    const el = $('fw-note');
    let html = '';
    if (fw && !fw.lanSeen) {
      if (fw.category === 'Public') html = t(fw.rule ? 'fw.public' : 'fw.publicBat');
      else if (fw.rule === false) html = t('fw.rule');
    }
    el.innerHTML = html;
    el.classList.toggle('hidden', !html);
    clearTimeout(fwTimer);
    if (html) {
      fwTimer = setTimeout(async () => {
        try {
          const r = await fetch('api/info', { cache: 'no-store' });
          renderFw((await r.json()).fw);
        } catch (e) {
          renderFw(fw);
        }
      }, 5000);
    }
  }

  function renderQR() {
    const base = net.joinUrl();
    if (!base) return;
    const url = base + (base.includes('?') ? '&' : '?') + 'lang=' + I18N.lang; // 手機預設跟主畫面同一種語言
    $('room-code').textContent = net.code;
    $('join-url').innerHTML = base.replace(/&/g, '&amp;').replace('/controller', '/<wbr>controller'); // 太長時在這裡換行，不要把房號切斷
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    const n = qr.getModuleCount();
    const cell = 8;
    const cv = $('qr');
    cv.width = cv.height = (n + 2) * cell;
    const c = cv.getContext('2d');
    c.fillStyle = '#fff';
    c.fillRect(0, 0, cv.width, cv.height);
    c.fillStyle = '#16181d';
    for (let r = 0; r < n; r++) {
      for (let k = 0; k < n; k++) {
        if (qr.isDark(r, k)) c.fillRect((k + 1) * cell, (r + 1) * cell, cell, cell);
      }
    }
    $('qr-wait').classList.add('hidden');
  }

  /* ------------------------------------------------------------------ */
  /* 玩家                                                                 */
  /* ------------------------------------------------------------------ */
  function cleanName(s) {
    return String(s || '')
      .replace(/[\u0000-\u001f<>&"'`]/g, '')
      .trim()
      .slice(0, 10);
  }

  function makePlayer(slot, cid, name, virtual) {
    return {
      slot,
      cid,
      name,
      col: PLAYER_COLORS[slot],
      connected: true,
      lastMsg: now(),
      discAt: 0,
      virtual: virtual || null, // null = 手機；'test' = 鍵盤/滑鼠測試；'bot' = 電腦
    };
  }

  const activeCount = () => players.filter((p) => p && p.connected).length;

  function gameCall(fn, ...args) {
    if (!game || !game.inst || typeof game.inst[fn] !== 'function') return undefined;
    try {
      return game.inst[fn](...args);
    } catch (e) {
      console.error(`[${game.id}] ${fn}`, e);
      return undefined;
    }
  }

  // 主畫面重新整理時保留玩家（手機用同一個 cid 回來就拿回原本的 P 編號）
  function saveRoster() {
    const data = players.filter((p) => p && !p.virtual).map((p) => ({ cid: p.cid, name: p.name, slot: p.slot }));
    try {
      sessionStorage.setItem('gp-roster', JSON.stringify(data));
    } catch (e) { /* */ }
  }
  function restoreRoster() {
    let data = [];
    try {
      data = JSON.parse(sessionStorage.getItem('gp-roster') || '[]');
    } catch (e) { /* */ }
    for (const d of data) {
      if (!d || typeof d.slot !== 'number' || d.slot < 0 || d.slot >= MAX_PLAYERS || players[d.slot]) continue;
      const p = makePlayer(d.slot, String(d.cid), cleanName(d.name) || t('name.player', { n: d.slot + 1 }));
      p.connected = false;
      p.discAt = now();
      players[d.slot] = p;
      byCid.set(p.cid, p);
    }
  }

  function sendTo(p, msg) {
    if (typeof p === 'string') p = byCid.get(p);
    if (p && !p.virtual) net.send(p.cid, msg);
  }

  function welcome(p) {
    net.send(p.cid, { t: 'welcome', slot: p.slot, color: p.col.hex, name: p.name, game: game ? game.id : null });
  }

  function handleJoin(cid, m) {
    const name = cleanName(m.name);
    let p = byCid.get(cid);
    if (p) {
      p.connected = true;
      p.lastMsg = now();
      if (name) p.name = name;
      saveRoster();
      welcome(p);
      renderSlots();
      gameCall('onJoin', p, false);
      return;
    }
    const slot = players.findIndex((x) => !x);
    if (slot < 0) {
      net.send(cid, { t: 'full' });
      return;
    }
    p = makePlayer(slot, cid, name || t('name.player', { n: slot + 1 }));
    players[slot] = p;
    byCid.set(cid, p);
    saveRoster();
    welcome(p);
    renderSlots();
    SFX.join();
    gameCall('onJoin', p, true);
  }

  function removePlayer(p) {
    if (!p || players[p.slot] !== p) return;
    players[p.slot] = null;
    byCid.delete(p.cid);
    saveRoster();
    renderSlots();
    gameCall('onLeave', p);
  }

  function kickPlayer(p) {
    if (!p) return;
    if (!p.virtual) {
      net.send(p.cid, { t: 'kicked' });
      setTimeout(() => net.kick(p.cid), 100);
    }
    removePlayer(p);
  }

  function addVirtual(kind, name) {
    const slot = players.findIndex((x) => !x);
    if (slot < 0) return null;
    const cid = `v-${kind}-${slot}-${Math.random().toString(36).slice(2, 6)}`;
    const p = makePlayer(slot, cid, name || (kind === 'bot' ? t('name.bot', { n: slot + 1 }) : t('name.keys')), kind);
    players[slot] = p;
    byCid.set(cid, p);
    renderSlots();
    SFX.join();
    gameCall('onJoin', p, true);
    return p;
  }

  function toggleTest() {
    const tp = players.find((p) => p && p.virtual === 'test');
    if (tp) removePlayer(tp);
    else addVirtual('test', t(game && game.meta.mouse ? 'name.mouse' : 'name.keys'));
  }

  function onMessage(cid, m) {
    if (!m || typeof m !== 'object') return;
    const p = byCid.get(cid);
    if (p) {
      p.lastMsg = now();
      if (!p.connected) {
        p.connected = true;
        renderSlots();
        gameCall('onUpdate', p);
      }
    }
    switch (m.t) {
      case 'join':
        handleJoin(cid, m);
        return;
      case 'hb':
        return;
      case 'pick':
        if (p && !game) startGame(String(m.id || ''));
        return;
      default:
        if (p && game && game.inst) gameCall('onMessage', p, m);
    }
  }

  function onDisconnect(cid) {
    const p = byCid.get(cid);
    if (!p) return;
    p.connected = false;
    p.discAt = now();
    renderSlots();
    gameCall('onUpdate', p);
  }

  // 心跳逾時 / 斷線太久移除
  setInterval(() => {
    const t = now();
    for (const p of players) {
      if (!p || p.virtual) continue;
      if (p.connected && t - p.lastMsg > SIGNAL_TIMEOUT) {
        p.connected = false;
        p.discAt = t;
        renderSlots();
        gameCall('onUpdate', p);
      }
      if (!p.connected && t - p.discAt > DROP_AFTER) {
        const ok = !game || gameCall('canDrop') !== false;
        if (ok) removePlayer(p);
      }
    }
  }, 500);

  /* ------------------------------------------------------------------ */
  /* 大廳畫面                                                             */
  /* ------------------------------------------------------------------ */
  const slotEls = [];
  function initSlots() {
    const wrap = $('hub-slots');
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const d = document.createElement('div');
      d.className = 'pl';
      d.style.setProperty('--c', PLAYER_COLORS[i].hex);
      d.innerHTML = `<div class="av">P${i + 1}</div><div class="who"><div class="nm"></div><div class="st"></div></div><button class="kick">✕</button>`;
      d.querySelector('.kick').onclick = () => kickPlayer(players[i]);
      wrap.appendChild(d);
      slotEls.push(d);
    }
    renderSlots();
  }

  function renderSlots() {
    const next = players.findIndex((x) => !x);
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const p = players[i];
      const d = slotEls[i];
      if (!d) continue;
      d.classList.toggle('on', !!p);
      d.classList.toggle('off', !!p && !p.connected);
      d.classList.toggle('next', i === next);
      d.querySelector('.kick').title = t('hub.kick');
      d.querySelector('.nm').textContent = p ? p.name : t('hub.open');
      d.querySelector('.st').textContent = !p ? '' : !p.connected ? t('hub.disc') : p.virtual === 'bot' ? t('hub.bot') : p.virtual ? t('hub.test') : t('hub.online');
    }
    const n = players.filter(Boolean).length;
    $('hub-count').textContent = `${n}/${MAX_PLAYERS}`;
    document.body.classList.toggle('has-players', n > 0);
  }

  // 選單：上面是選到的遊戲，下面一排縮圖。滑過去或按方向鍵＝選，點下去或 Enter＝開始
  let selId = null;
  const gameById = (id) => GAMES.find((g) => g.id === id);
  function initCards() {
    const art = $('st-art');
    const wrap = $('game-cards');
    art.innerHTML = '';
    wrap.innerHTML = '';
    GAMES.forEach((g, i) => {
      const im = document.createElement('img');
      im.src = `img/${g.id}.webp`;
      im.alt = '';
      im.dataset.id = g.id;
      if (g.artY != null) im.style.setProperty('--py', g.artY + '%');
      art.appendChild(im);

      const b = document.createElement('button');
      b.className = 'tile';
      b.dataset.id = g.id;
      b.innerHTML = `<span class="im"><img src="img/${g.id}-s.webp" alt=""></span><span class="nm">${i < 9 ? `<i>${i + 1}</i>` : ''}<span></span></span>`;
      b.querySelector('.nm span').textContent = pick(g.name);
      b.onpointerenter = (e) => {
        if (e.pointerType === 'mouse') selectGame(g.id);
      };
      b.onfocus = () => {
        if (b.matches(':focus-visible')) selectGame(g.id);
      };
      // 觸控螢幕沒有「滑過去」：第一下選、第二下開始
      b.onclick = () => (selId === g.id ? startGame(g.id) : selectGame(g.id));
      wrap.appendChild(b);
    });
    const keep = selId || sessionStorage.getItem('gp-sel');
    selId = null;
    selectGame(gameById(keep) ? keep : GAMES[0].id);
  }

  function setAccent(color) {
    document.documentElement.style.setProperty('--gc', color);
  }

  function selectGame(id) {
    const g = gameById(id);
    if (!g || selId === id) return;
    const from = GAMES.findIndex((x) => x.id === selId);
    const dir = GAMES.indexOf(g) >= from ? 1 : -1;
    selId = id;
    sessionStorage.setItem('gp-sel', id);
    if (!game) setAccent(g.color);
    $('st-art').querySelectorAll('img').forEach((im) => im.classList.toggle('on', im.dataset.id === id));
    $('game-cards').querySelectorAll('.tile').forEach((b) => b.classList.toggle('sel', b.dataset.id === id));
    $('st-name').textContent = pick(g.name);
    $('st-desc').textContent = pick(g.desc);
    $('st-meta').textContent = t('hub.meta', { p: g.players, hold: pick(g.hold) });
    // 斜邊像水平儀一樣晃一下再回正
    if (from >= 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const at = (d) => ({ transform: `rotate(${d}deg)` });
      $('st-band').animate([at(-2.2), at(-2.2 + 2.6 * dir), at(-2.2 - 1.3 * dir), at(-2.2 + 0.6 * dir), at(-2.2)], { duration: 720, easing: 'ease-in-out' });
    }
  }
  function stepGame(d) {
    const i = GAMES.findIndex((g) => g.id === selId);
    selectGame(GAMES[(i + d + GAMES.length) % GAMES.length].id);
  }

  /* ---- 加入方式（QR code 卡片）可以被遊戲借去放在自己的畫面裡 ---- */
  function dockJoin(el, compact) {
    const j = $('join');
    if (!el) el = $('join-home');
    el.appendChild(j);
    j.classList.toggle('compact', !!compact);
  }

  /* ------------------------------------------------------------------ */
  /* 切換遊戲                                                             */
  /* ------------------------------------------------------------------ */
  let toastTimer = 0;
  function hubToast(text) {
    const el = $('hub-toast');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 3500);
  }

  async function startGame(id) {
    const meta = GAMES.find((g) => g.id === id);
    if (!meta || loading) return;
    if (game) exitGame(true);
    loading = id;
    selectGame(id);
    setAccent(meta.color);
    $('hub-loading').classList.remove('hidden');
    let mod = mods[id];
    try {
      await fontsReady; // 遊戲會把字畫進 canvas，要等字體好
      if (!mod) mod = mods[id] = await import(new URL(`games/${id}/host.js`, document.baseURI).href);
    } catch (e) {
      console.error(e);
      loading = null;
      $('hub-loading').classList.add('hidden');
      hubToast(t('hub.loadFail', { name: pick(meta.name), err: e.message || e }));
      return;
    }
    loading = null;
    $('hub-loading').classList.add('hidden');
    $('hub').classList.add('hidden');
    document.body.classList.add('in-game');
    document.body.appendChild($('corner-tools'));
    const root = $('game-root');
    root.innerHTML = '';
    root.className = 'g-' + id;
    game = { id, meta, inst: null };
    sessionStorage.setItem('gp-game', id);
    net.broadcast({ t: 'game', id });
    try {
      game.inst = mod.create(makeApi(meta, root));
    } catch (e) {
      console.error(e);
      hubToast(t('hub.startFail', { name: pick(meta.name), err: e.message || e }));
      game = null;
      exitGame();
      return;
    }
    // 先前已經在的電腦/測試玩家，讓遊戲知道
  }

  function exitGame(switching) {
    // 先把 QR code 卡片收回來（它可能被放在遊戲畫面裡，等一下會被清掉）
    dockJoin(null, false);
    if (game) {
      const g = game;
      try {
        if (g.inst && g.inst.destroy) g.inst.destroy();
      } catch (e) {
        console.error(e);
      }
      game = null;
      // 電腦玩家是遊戲專屬的
      for (const p of players) if (p && p.virtual === 'bot') removePlayer(p);
    }
    const root = $('game-root');
    dockJoin(null, false);
    root.innerHTML = '';
    root.className = '';
    delete document.body.dataset.phase;
    sessionStorage.removeItem('gp-game');
    if (switching) return;
    document.body.classList.remove('in-game');
    if (gameById(selId)) setAccent(gameById(selId).color);
    $('hub-top').appendChild($('corner-tools'));
    $('hub').classList.remove('hidden');
    net.broadcast({ t: 'game', id: null });
    renderSlots();
  }

  function makeApi(meta, root) {
    return {
      meta,
      root,
      players,
      maxPlayers: MAX_PLAYERS,
      colors: PLAYER_COLORS,
      send: sendTo,
      broadcast: (msg) => net.broadcast(msg),
      toHub: () => setTimeout(() => exitGame(false), 0),
      dockJoin,
      addVirtual,
      removePlayer,
      kick: kickPlayer,
      setPhase: (ph) => {
        document.body.dataset.phase = ph;
      },
    };
  }

  /* ------------------------------------------------------------------ */
  /* 鍵盤、全螢幕                                                          */
  /* ------------------------------------------------------------------ */
  function toggleFs() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  }

  window.addEventListener('pointerdown', () => SFX.unlock());
  window.addEventListener('keydown', (e) => {
    SFX.unlock();
    if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT')) return;
    const k = e.key.toLowerCase();
    if (game && gameCall('onKey', e) === true) return;
    if (k === 'f') toggleFs();
    else if (k === 'm') toggleTest();
    else if (k === 'escape') {
      if (game) {
        if (gameCall('onEscape') !== true) exitGame(false);
      }
    } else if (!game && !loading && (k === 'arrowleft' || k === 'arrowright')) {
      e.preventDefault();
      stepGame(k === 'arrowleft' ? -1 : 1);
    } else if (!game && k === 'enter' && !(e.target && e.target.closest && e.target.closest('button'))) startGame(selId);
    else if (!game && /^[1-9]$/.test(k) && GAMES[+k - 1]) startGame(GAMES[+k - 1].id);
  });
  window.addEventListener('keyup', (e) => {
    if (game) gameCall('onKey', e);
  });

  setInterval(() => {
    $('sound-hint').classList.toggle('hidden', SFX.isOn());
  }, 500);

  $('btn-fs').onclick = () => toggleFs();
  $('st-start').onclick = () => startGame(selId);

  // 語言：只在大廳切換（遊戲重新進入時就會用新的語言）
  $('corner-tools').prepend(I18N.switcher());
  I18N.onChange(() => {
    if (statusKey) setStatus(statusKey);
    renderModeNote();
    if (lastFw !== null) renderFw(lastFw);
    renderSlots();
    initCards();
    renderQR();
  });

  // 測試用掛勾
  window.__hub = {
    players,
    startGame,
    exitGame: () => exitGame(false),
    addVirtual,
    removePlayer,
    get game() { return game; },
    get net() { return net; },
  };

  I18N.apply();
  restoreRoster();
  initSlots();
  initCards();
  initNet();
  const resume = sessionStorage.getItem('gp-game');
  if (resume && GAMES.some((g) => g.id === resume)) startGame(resume);
})();
