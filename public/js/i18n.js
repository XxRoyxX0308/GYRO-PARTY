/*
 * GYRO PARTY — 多語系（繁體中文 / English）
 *
 *   I18N.t(key, vars)        取字串；vars 會代入 {name} 這類位置
 *   I18N.pick(v)             v 可以是字串或 { zh, en }
 *   I18N.add({ zh, en })     各遊戲把自己的字串加進來
 *   I18N.setLang('en')       切換語言（存在 localStorage，每台裝置各自記住）
 *   I18N.onChange(fn)        語言改變時呼叫，回傳取消訂閱的函式
 *   I18N.apply(root)         套用 data-i18n / data-i18n-html / data-i18n-title / data-i18n-ph
 *   I18N.switcher()          產生「中 / EN」切換按鈕
 *
 * 預設語言：自己選過的 > 網址 ?lang= （QR code 會帶主畫面的語言）> 瀏覽器語言
 */
(function () {
  'use strict';

  const LANGS = ['zh', 'en'];
  const dict = { zh: {}, en: {} };
  const subs = new Set();

  const norm = (l) => {
    l = String(l || '').toLowerCase();
    if (l.startsWith('zh')) return 'zh';
    if (l.startsWith('en')) return 'en';
    return null;
  };
  function detect() {
    let saved = null;
    try {
      saved = norm(localStorage.getItem('gp-lang'));
    } catch (e) { /* */ }
    if (saved) return saved;
    const q = norm(new URLSearchParams(location.search).get('lang'));
    if (q) return q;
    const list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
    for (const l of list) {
      const n = norm(l);
      if (n) return n;
    }
    return 'en';
  }
  let lang = detect();

  function add(d) {
    for (const l of LANGS) Object.assign(dict[l], (d && d[l]) || {});
  }

  function fill(s, vars) {
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
  }

  function t(key, vars, l) {
    const L = dict[l] ? l : lang;
    let s = dict[L][key];
    if (s == null) s = dict.en[key] != null ? dict.en[key] : dict.zh[key];
    if (s == null) return key;
    if (typeof s === 'function') return s(vars || {});
    return fill(s, vars);
  }

  function pick(v, l) {
    if (v == null) return '';
    if (typeof v !== 'object') return String(v);
    const L = l || lang;
    return v[L] != null ? v[L] : v.en != null ? v.en : v.zh != null ? v.zh : '';
  }

  function apply(root) {
    root = root || document;
    root.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
    root.querySelectorAll('[data-i18n-html]').forEach((el) => (el.innerHTML = t(el.dataset.i18nHtml)));
    root.querySelectorAll('[data-i18n-title]').forEach((el) => (el.title = t(el.dataset.i18nTitle)));
    root.querySelectorAll('[data-i18n-ph]').forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
    const tk = document.documentElement.dataset.titleKey;
    if (tk) document.title = t(tk);
  }

  function setLang(l) {
    l = norm(l);
    if (!l) return;
    try {
      localStorage.setItem('gp-lang', l);
    } catch (e) { /* */ }
    if (l === lang) return;
    lang = l;
    document.documentElement.lang = l === 'zh' ? 'zh-Hant' : 'en';
    document.documentElement.dataset.lang = l;
    apply();
    for (const fn of [...subs]) {
      try {
        fn(lang);
      } catch (e) {
        console.error(e);
      }
    }
  }

  function onChange(fn) {
    subs.add(fn);
    return () => subs.delete(fn);
  }

  // 「中 / EN」切換按鈕
  function switcher(cls) {
    const wrap = document.createElement('div');
    wrap.className = 'lang-switch' + (cls ? ' ' + cls : '');
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', 'Language');
    const btns = [
      ['zh', '中'],
      ['en', 'EN'],
    ].map(([l, label]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.dataset.lang = l;
      b.onclick = (e) => {
        e.stopPropagation();
        setLang(l);
      };
      wrap.appendChild(b);
      return b;
    });
    const sync = () => btns.forEach((b) => b.classList.toggle('on', b.dataset.lang === lang));
    sync();
    onChange(sync);
    return wrap;
  }

  /* ------------------------------------------------------------------ */
  /* 平台共用字串                                                          */
  /* ------------------------------------------------------------------ */
  add({
    zh: {
      'doc.hub': 'GYRO PARTY 體感派對',
      'doc.pad': 'GYRO PARTY 手機控制器',

      'hub.tagline': '體感派對 · 手機就是控制器',
      'hub.scan': '手機掃描加入',
      'hub.room': '房號',
      'hub.preparing': '準備中…',
      'hub.noQr': '無法產生 QR code',
      'hub.netIf': '網路介面',
      'hub.players': '玩家',
      'hub.pickGame': '選擇遊戲',
      'hub.play': '開始',
      'hub.meta': '{p} 人，手機{hold}',
      'hub.open': '等待加入',
      'hub.disc': '斷線中',
      'hub.bot': '電腦',
      'hub.test': '測試',
      'hub.online': '已連線',
      'hub.kick': '移除玩家',
      'hub.loading': '載入遊戲中…',
      'hub.loadFail': '「{name}」載入失敗：{err}',
      'hub.startFail': '「{name}」啟動失敗：{err}',
      'hub.fs': '全螢幕 (F)',
      'hub.soundOff': '點一下畫面開啟音效',
      'hub.fileMode': '請用 npm start 啟動，或部署到 Vercel 後再開啟',
      'hub.peerFail': 'PeerJS 載入失敗',
      'note.local': '手機與電腦連<b>同一個 Wi-Fi</b>，出現憑證警告時點<b>「進階 → 繼續前往」</b>',
      'note.noIp': '⚠️ 找不到區網 IP，請確認電腦已連上網路後重新啟動。',
      'fw.public': '⚠️ 這個 Wi-Fi 被設成<b>「公用網路」</b>，手機可能連不進來。請到 <b>設定 → 網路和網際網路 → Wi-Fi</b> 改成<b>「私人網路」</b>。',
      'fw.publicBat': '⚠️ 這個 Wi-Fi 被設成<b>「公用網路」</b>，手機可能連不進來。請到 <b>設定 → 網路和網際網路 → Wi-Fi</b> 改成<b>「私人網路」</b>，再雙擊 <code>firewall.bat</code>。',
      'fw.rule': '⚠️ 手機一直轉圈連不進來？雙擊遊戲資料夾裡的 <code>firewall.bat</code>，按<b>「是」</b>即可。',
      'players.n': '{n} 人',
      'name.player': '玩家{n}',
      'name.bot': '電腦{n}',
      'name.keys': '鍵盤',
      'name.mouse': '滑鼠',

      'net.local.connecting': '連線本機伺服器中…',
      'net.local.ok': '本機伺服器已連線',
      'net.local.lost': '與本機伺服器斷線，重新連線中…',
      'net.peer.fail': 'PeerJS 載入失敗',
      'net.peer.connecting': '連線配對伺服器中…',
      'net.peer.ok': '已連線（WebRTC）',
      'net.peer.lost': '配對伺服器斷線，重新連線中…',
      'net.peer.unreachable': '無法連到配對伺服器，重試中…',
      'net.peer.noRtc': '此瀏覽器不支援 WebRTC',
      'net.http': '改用 HTTP 備援連線…',

      'pad.sub': '手機控制器',
      'pad.name': '你的名字',
      'pad.namePh': '輸入暱稱',
      'pad.join': '加入遊戲',
      'pad.pick': '選擇遊戲',
      'pad.vib': '震動回饋',
      'pad.connecting': '連線中…',
      'pad.conn': '已連線',
      'pad.connHttp': '已連線 (HTTP)',
      'pad.disc': '斷線',
      'pad.loadingPad': '載入控制器…',
      'pad.padLoadFail': '控制器載入失敗',
      'pad.padStartFail': '控制器啟動失敗，請重新整理',
      'pad.reload': '重新整理',
      'pad.peerFail': 'PeerJS 載入失敗，請檢查網路後重新整理。',
      'pad.noRoom': '找不到房間 <b>{room}</b><br>請確認電腦上的遊戲畫面還開著<br><small>持續重試中…</small>',
      'pad.lost': '連線中斷，重新連線中…',
      'pad.full': '房間已滿（最多 4 人）<br><small>有人離開時會自動加入</small>',
      'pad.hostGone': '主畫面離線了<br>等待重新連線…',
      'pad.kicked': '你已被主畫面移出',
      'pad.rejoin': '重新加入',
      'pad.noRoomUrl': '❌ 網址缺少房號，請重新掃描 QR code。',
      'pad.noHttps': '⚠️ 目前不是 HTTPS 連線，手機會封鎖陀螺儀。請用電腦畫面上的 QR code 開啟。',
      'pad.noOri': '⚠️ 這個瀏覽器不支援方向感測器。',
      'pad.permDenied': '❌ 沒有取得「動作與方向」權限。<br>請<b>關閉這個分頁</b>，重新掃描 QR code，詢問時按<b>「允許」</b>。',
      'pad.noSensor': '⚠️ 收不到陀螺儀資料<br>‧ <b>iPhone</b>：詢問時要按「允許」，曾拒絕請關閉分頁重新掃描<br>‧ <b>Android</b>：Chrome → 網站設定 → <b>動作感應器</b> → 允許',

      'common.start': '開始遊戲',
      'common.again': '再玩一次',
      'common.lobby': '回大廳',
      'common.switchGame': '換遊戲',
      'common.results': '結算',
      'common.settings': '設定',
      'common.sens': '靈敏度',
      'common.sec': '{n} 秒',
      'common.min': '{n} 分',
    },
    en: {
      'doc.hub': 'GYRO PARTY',
      'doc.pad': 'GYRO PARTY Controller',

      'hub.tagline': 'Motion party · your phone is the controller',
      'hub.scan': 'Scan to join',
      'hub.room': 'Room',
      'hub.preparing': 'Preparing…',
      'hub.noQr': 'QR code unavailable',
      'hub.netIf': 'Network',
      'hub.players': 'Players',
      'hub.pickGame': 'Choose a game',
      'hub.play': 'Play',
      'hub.meta': (v) => `${v.p} players, phone ${v.hold.toLowerCase()}`,
      'hub.open': 'Open slot',
      'hub.disc': 'Offline',
      'hub.bot': 'CPU',
      'hub.test': 'Test',
      'hub.online': 'Connected',
      'hub.kick': 'Remove player',
      'hub.loading': 'Loading…',
      'hub.loadFail': 'Couldn’t load {name}: {err}',
      'hub.startFail': 'Couldn’t start {name}: {err}',
      'hub.fs': 'Fullscreen (F)',
      'hub.soundOff': 'Click anywhere to turn on sound',
      'hub.fileMode': 'Start with npm start, or open the deployed site (not the html file directly)',
      'hub.peerFail': 'Couldn’t load PeerJS',
      'note.local': 'Put phones on the <b>same Wi-Fi</b>. At the certificate warning, tap <b>Advanced → Proceed</b>.',
      'note.noIp': '⚠️ No local network IP found. Connect this computer to a network and restart.',
      'fw.public': '⚠️ Windows treats this Wi-Fi as a <b>Public network</b>, so phones may not get in. Switch it to <b>Private</b> in <b>Settings → Network &amp; internet → Wi-Fi</b>.',
      'fw.publicBat': '⚠️ Windows treats this Wi-Fi as a <b>Public network</b>, so phones may not get in. Switch it to <b>Private</b> in <b>Settings → Network &amp; internet → Wi-Fi</b>, then run <code>firewall.bat</code>.',
      'fw.rule': '⚠️ Phones stuck loading? Double-click <code>firewall.bat</code> in the game folder and choose <b>Yes</b>.',
      'players.n': (v) => `${v.n} player${v.n === 1 ? '' : 's'}`,
      'name.player': 'Player {n}',
      'name.bot': 'CPU {n}',
      'name.keys': 'Keys',
      'name.mouse': 'Mouse',

      'net.local.connecting': 'Connecting to local server…',
      'net.local.ok': 'Local server connected',
      'net.local.lost': 'Lost the local server, reconnecting…',
      'net.peer.fail': 'Couldn’t load PeerJS',
      'net.peer.connecting': 'Connecting to match server…',
      'net.peer.ok': 'Connected (WebRTC)',
      'net.peer.lost': 'Match server dropped, reconnecting…',
      'net.peer.unreachable': 'Can’t reach the match server, retrying…',
      'net.peer.noRtc': 'This browser doesn’t support WebRTC',
      'net.http': 'Switching to HTTP fallback…',

      'pad.sub': 'Controller',
      'pad.name': 'Your name',
      'pad.namePh': 'Nickname',
      'pad.join': 'Join',
      'pad.pick': 'Choose a game',
      'pad.vib': 'Vibration',
      'pad.connecting': 'Connecting…',
      'pad.conn': 'Connected',
      'pad.connHttp': 'Connected (HTTP)',
      'pad.disc': 'Offline',
      'pad.loadingPad': 'Loading controller…',
      'pad.padLoadFail': 'Controller failed to load',
      'pad.padStartFail': 'Controller failed to start. Please reload.',
      'pad.reload': 'Reload',
      'pad.peerFail': 'Couldn’t load PeerJS. Check your connection and reload.',
      'pad.noRoom': 'Room <b>{room}</b> not found<br>Make sure the game is still open on the computer<br><small>Retrying…</small>',
      'pad.lost': 'Connection lost, reconnecting…',
      'pad.full': 'The room is full (4 max)<br><small>You’ll join as soon as a spot opens</small>',
      'pad.hostGone': 'The main screen went offline<br>Waiting for it to come back…',
      'pad.kicked': 'You were removed from the game',
      'pad.rejoin': 'Rejoin',
      'pad.noRoomUrl': '❌ This link has no room code. Scan the QR code again.',
      'pad.noHttps': '⚠️ This page isn’t on HTTPS, so the browser blocks the gyroscope. Open it from the QR code on the computer.',
      'pad.noOri': '⚠️ This browser doesn’t support motion sensors.',
      'pad.permDenied': '❌ Motion access was denied.<br><b>Close this tab</b>, scan the QR code again and tap <b>Allow</b>.',
      'pad.noSensor': '⚠️ No gyroscope data<br>‧ <b>iPhone</b>: tap Allow when asked. If you denied it, close this tab and scan again<br>‧ <b>Android</b>: Chrome → Site settings → <b>Motion sensors</b> → Allow',

      'common.start': 'Start',
      'common.again': 'Play again',
      'common.lobby': 'Lobby',
      'common.switchGame': 'Switch game',
      'common.results': 'Results',
      'common.settings': 'Settings',
      'common.sens': 'Sensitivity',
      'common.sec': '{n}s',
      'common.min': '{n} min',
    },
  });

  document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : 'en';
  document.documentElement.dataset.lang = lang;

  window.I18N = {
    t,
    pick,
    add,
    apply,
    setLang,
    onChange,
    switcher,
    get lang() {
      return lang;
    },
  };
})();
