/*
 * 網路層：同一套 API，兩種傳輸方式
 *   local：連到本機 node 伺服器（WebSocket，手機端失敗時自動退回 SSE + POST）
 *   peer ：純靜態網站（Vercel）→ 用 PeerJS（WebRTC）點對點連線
 */
(function () {
  'use strict';

  const PEER_PREFIX = 'gyroparty-v1-';
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function randomCode(n = 4) {
    let s = '';
    for (let i = 0; i < n; i++) s += CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0];
    return s;
  }

  async function detectMode() {
    const q = new URLSearchParams(location.search);
    if (q.get('mode') === 'peer') return { mode: 'peer' };
    if (location.protocol === 'file:') return { mode: 'file' };
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 2500);
      const r = await fetch('api/info', { cache: 'no-store', signal: ctl.signal });
      clearTimeout(t);
      if (r.ok) {
        const j = await r.json();
        if (j && j.mode === 'local') return j;
      }
    } catch (e) { /* 不是本機伺服器 */ }
    return { mode: 'peer' };
  }

  function baseDir() {
    return location.origin + location.pathname.replace(/[^/]*$/, '');
  }

  /* ================================================================== */
  /* Host（電腦主畫面）                                                   */
  /* ================================================================== */

  /**
   * handlers: { onStatus(text, level), onRoom(code), onConnect(id), onMessage(id, data), onDisconnect(id) }
   */
  class HostNet {
    constructor(info, handlers) {
      this.info = info;
      this.mode = info.mode;
      this.h = handlers;
      this.code = null;
      this.ip = info.ips && info.ips[0] ? info.ips[0].address : location.hostname;
    }

    joinUrl() {
      if (!this.code) return '';
      if (this.mode === 'local') {
        return `https://${this.ip}:${this.info.httpsPort}/controller.html?room=${this.code}`;
      }
      return `${baseDir()}controller.html?room=${this.code}&mode=peer`;
    }

    start() {
      if (this.mode === 'local') this._startLocal();
      else this._startPeer();
    }

    send(id, data) {
      if (this.mode === 'local') {
        if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ to: id, d: data }));
      } else {
        const c = this.conns && this.conns.get(id);
        if (c && c.open) {
          try { c.send(data); } catch (e) { /* */ }
        }
      }
    }

    broadcast(data) {
      if (this.mode === 'local') {
        if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ to: '*', d: data }));
      } else if (this.conns) {
        for (const c of this.conns.values()) {
          if (c.open) {
            try { c.send(data); } catch (e) { /* */ }
          }
        }
      }
    }

    kick(id) {
      if (this.mode === 'local') {
        if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ kick: id }));
      } else {
        const c = this.conns && this.conns.get(id);
        if (c) c.close();
      }
    }

    /* ---------------- local ---------------- */
    _startLocal() {
      const saved = sessionStorage.getItem('gp-room') || '';
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const url = `${proto}://${location.host}/ws?role=host&room=${encodeURIComponent(this.code || saved)}`;
      this.h.onStatus('連線本機伺服器中…', 'wait');
      const ws = new WebSocket(url);
      this.ws = ws;
      ws.onmessage = (ev) => {
        let m;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.e === 'room') {
          this.code = m.code;
          sessionStorage.setItem('gp-room', m.code);
          this.h.onStatus('本機伺服器已連線', 'ok');
          this.h.onRoom(m.code);
        } else if (m.e === 'c') this.h.onConnect(m.id);
        else if (m.e === 'm') this.h.onMessage(m.id, m.d);
        else if (m.e === 'd') this.h.onDisconnect(m.id);
      };
      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.h.onStatus('與本機伺服器斷線，重新連線中…（請確認 npm start 仍在執行）', 'err');
        setTimeout(() => this._startLocal(), 1500);
      };
    }

    /* ---------------- peer (WebRTC) ---------------- */
    _startPeer() {
      if (typeof Peer === 'undefined') {
        this.h.onStatus('PeerJS 載入失敗', 'err');
        return;
      }
      this.conns = this.conns || new Map();
      const code = this.code || sessionStorage.getItem('gp-room-peer') || randomCode();
      this.h.onStatus('連線配對伺服器中…', 'wait');
      const peer = new Peer(PEER_PREFIX + code.toLowerCase(), { debug: 1 });
      this.peer = peer;

      peer.on('open', () => {
        this.code = code;
        sessionStorage.setItem('gp-room-peer', code);
        this.h.onStatus('配對伺服器已連線（WebRTC）', 'ok');
        this.h.onRoom(code);
      });

      peer.on('connection', (conn) => {
        const id = (conn.metadata && String(conn.metadata.cid).slice(0, 40)) || conn.peer;
        conn.on('open', () => {
          const old = this.conns.get(id);
          this.conns.set(id, conn);
          if (old && old !== conn) old.close();
          this.h.onConnect(id);
        });
        conn.on('data', (d) => {
          if (this.conns.get(id) === conn) this.h.onMessage(id, d);
        });
        const gone = () => {
          if (this.conns.get(id) === conn) {
            this.conns.delete(id);
            this.h.onDisconnect(id);
          }
        };
        conn.on('close', gone);
        conn.on('error', gone);
      });

      peer.on('disconnected', () => {
        // 與配對伺服器斷線（已建立的 P2P 連線不受影響），嘗試重連
        this.h.onStatus('配對伺服器斷線，重新連線中…', 'wait');
        setTimeout(() => {
          if (!peer.destroyed) peer.reconnect();
        }, 1500);
      });

      peer.on('error', (err) => {
        const type = err && err.type;
        if (type === 'unavailable-id') {
          // 房號被占用 → 換一個
          peer.destroy();
          sessionStorage.removeItem('gp-room-peer');
          this.code = null;
          setTimeout(() => this._startPeer(), 200);
          return;
        }
        if (type === 'peer-unavailable') return;
        if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') {
          this.h.onStatus('無法連到 PeerJS 配對伺服器（0.peerjs.com），重試中…', 'err');
          if (!this.code || peer.destroyed) {
            peer.destroy();
            setTimeout(() => this._startPeer(), 3000);
          }
          return;
        }
        if (type === 'browser-incompatible') {
          this.h.onStatus('此瀏覽器不支援 WebRTC', 'err');
          return;
        }
        console.warn('peer error', err);
      });
    }
  }

  /* ================================================================== */
  /* Controller（手機）                                                   */
  /* ================================================================== */

  /**
   * opts: { room, mode, cid, onOpen(), onMessage(data), onClose(reason), onStatus(text) }
   */
  class CtrlNet {
    constructor(opts) {
      this.o = opts;
      this.open = false;
      this.closedByUser = false;
      this.transport = null; // 'ws' | 'http' | 'peer'
      this.retry = 0;
    }

    connect() {
      this.closedByUser = false;
      if (this.o.mode === 'peer') this._peer();
      else if (sessionStorage.getItem('gp-http-fallback') === '1') this._http();
      else this._ws();
    }

    send(data) {
      if (!this.open) return false;
      if (this.transport === 'ws') {
        if (this.ws.readyState === 1) this.ws.send(JSON.stringify(data));
      } else if (this.transport === 'peer') {
        try { this.conn.send(data); } catch (e) { /* */ }
      } else if (this.transport === 'http') {
        this._httpQueue(data);
      }
      return true;
    }

    _opened(kind) {
      this.transport = kind;
      this.open = true;
      this.retry = 0;
      this.o.onOpen(kind);
    }

    _closed(reason) {
      const was = this.open;
      this.open = false;
      if (this.closedByUser) return;
      this.o.onClose(reason, was);
      this.retry++;
      const slow = reason === 'noroom' || reason === 'noroom-peer';
      clearTimeout(this.retryTimer);
      this.retryTimer = setTimeout(() => this.connect(), slow ? 3000 : Math.min(4000, 800 + this.retry * 400));
    }

    _handle(m) {
      if (m && m.t === 'err' && m.code === 'noroom') {
        this.fatal = 'noroom';
        return;
      }
      this.o.onMessage(m);
    }

    /* ---------------- WebSocket ---------------- */
    _ws() {
      const { room, cid } = this.o;
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      let ws;
      try {
        ws = new WebSocket(`${proto}://${location.host}/ws?role=ctrl&room=${encodeURIComponent(room)}&cid=${encodeURIComponent(cid)}`);
      } catch (e) {
        this._fallback();
        return;
      }
      this.ws = ws;
      this.fatal = null;
      let opened = false;
      const timer = setTimeout(() => {
        if (!opened) {
          ws.onclose = null;
          try { ws.close(); } catch (e) { /* */ }
          this._fallback();
        }
      }, 3500);
      ws.onopen = () => {
        opened = true;
        clearTimeout(timer);
        this._opened('ws');
      };
      ws.onmessage = (ev) => {
        let m;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        this._handle(m);
      };
      ws.onclose = () => {
        clearTimeout(timer);
        if (this.ws !== ws) return;
        if (!opened) {
          this._fallback();
          return;
        }
        this._closed(this.fatal || 'closed');
      };
    }

    _fallback() {
      // 部分 iOS Safari 不允許 wss 連自簽憑證 → 改用 HTTP（SSE + POST）
      sessionStorage.setItem('gp-http-fallback', '1');
      this.o.onStatus && this.o.onStatus('改用 HTTP 備援連線…');
      this._http();
    }

    /* ---------------- HTTP fallback ---------------- */
    _http() {
      const { room, cid } = this.o;
      const qs = `room=${encodeURIComponent(room)}&cid=${encodeURIComponent(cid)}`;
      this.postUrl = `rt/send?${qs}`;
      this.fatal = null;
      const es = new EventSource(`rt/sse?${qs}`);
      this.es = es;
      let opened = false;
      es.onopen = () => {
        if (opened) return;
        opened = true;
        this.queue = [];
        this.inflight = false;
        this._opened('http');
      };
      es.onmessage = (ev) => {
        let m;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        this._handle(m);
      };
      es.onerror = () => {
        if (this.es !== es) return;
        es.close();
        this._closed(this.fatal || 'closed');
      };
    }

    _httpQueue(data) {
      // 位置訊息只保留最新一筆，其他訊息照順序送
      if (data.t === 'p') {
        const i = this.queue.findIndex((x) => x.t === 'p');
        if (i >= 0) this.queue[i] = data;
        else this.queue.push(data);
      } else this.queue.push(data);
      this._httpFlush();
    }

    _httpFlush() {
      if (this.inflight || !this.queue.length || !this.open) return;
      const batch = this.queue;
      this.queue = [];
      this.inflight = true;
      fetch(this.postUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(batch),
        keepalive: false,
      })
        .then((r) => {
          if (r.status === 410 && this.es) {
            this.es.close();
            this._closed('closed');
          }
        })
        .catch(() => {})
        .finally(() => {
          this.inflight = false;
          if (this.queue.length) this._httpFlush();
        });
    }

    /* ---------------- PeerJS ---------------- */
    _peer() {
      if (typeof Peer === 'undefined') {
        this.o.onStatus && this.o.onStatus('PeerJS 載入失敗');
        return;
      }
      if (this.peer && !this.peer.destroyed) {
        try { this.peer.destroy(); } catch (e) { /* */ }
      }
      this.fatal = null;
      const peer = new Peer({ debug: 1 });
      this.peer = peer;
      let done = false;
      const fail = (reason) => {
        if (done) return;
        done = true;
        try { peer.destroy(); } catch (e) { /* */ }
        this._closed(reason);
      };
      const connTimer = setTimeout(() => fail('timeout'), 15000);
      peer.on('open', () => {
        const conn = peer.connect(PEER_PREFIX + this.o.room.toLowerCase(), {
          metadata: { cid: this.o.cid },
          serialization: 'json',
          reliable: true,
        });
        this.conn = conn;
        conn.on('open', () => {
          clearTimeout(connTimer);
          this._opened('peer');
        });
        conn.on('data', (d) => this._handle(d));
        conn.on('close', () => fail(this.fatal || 'closed'));
        conn.on('error', () => fail('closed'));
      });
      peer.on('error', (err) => {
        clearTimeout(connTimer);
        if (err && err.type === 'peer-unavailable') fail('noroom-peer');
        else fail('closed');
      });
    }
  }

  window.SPNet = { detectMode, HostNet, CtrlNet, randomCode };
})();
