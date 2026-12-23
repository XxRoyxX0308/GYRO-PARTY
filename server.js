#!/usr/bin/env node
/**
 * GYRO PARTY 體感派對 — 本機伺服器（多款手機體感遊戲）
 *
 *  - HTTP  :3000  給電腦（主畫面）用：http://localhost:3000
 *  - HTTPS :3443  給手機用（陀螺儀 API 必須在 HTTPS 下才能使用，所以會自動產生自簽憑證）
 *  - /ws          WebSocket 中繼：手機 <-> 主畫面
 *  - /rt/*        HTTP 備援通道（SSE + POST），給無法用 wss 連自簽憑證的瀏覽器（部分 iOS Safari）
 */
'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { exec } = require('child_process');
const { WebSocketServer } = require('ws');

const HTTP_PORT = Number(process.env.PORT) || 3000;
const HTTPS_PORT = Number(process.env.HTTPS_PORT) || 3443;
const PUBLIC_DIR = path.join(__dirname, 'public');
const CERT_DIR = path.join(__dirname, '.cert');
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_CTRLS_PER_ROOM = 12;
const HOST_GRACE_MS = 60_000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.map': 'application/json',
};

/* ------------------------------------------------------------------ */
/* 網路介面                                                             */
/* ------------------------------------------------------------------ */

function scoreIface(name, ip) {
  let s = 0;
  const n = name.toLowerCase();
  if (/virtual|vmware|vbox|vethernet|wsl|hyper-v|docker|loopback|tailscale|zerotier|hamachi|vpn|tap|tun|utun|bridge|br-/.test(n)) s -= 50;
  if (/wi-?fi|wlan|wireless|無線|airport/.test(n)) s += 20;
  if (/ethernet|乙太|以太|^eth|^en\d/.test(n)) s += 10;
  if (ip.startsWith('192.168.')) s += 15;
  else if (ip.startsWith('10.')) s += 10;
  else if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) s += 5;
  if (ip.startsWith('192.168.56.')) s -= 30; // VirtualBox host-only
  return s;
}

function getLanIPs() {
  const out = [];
  const ifs = os.networkInterfaces();
  for (const [name, addrs] of Object.entries(ifs)) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal || a.address.startsWith('169.254.')) continue;
      out.push({ name, address: a.address, score: scoreIface(name, a.address) });
    }
  }
  out.sort((a, b) => b.score - a.score);
  return out;
}

/* ------------------------------------------------------------------ */
/* Windows 防火牆檢查                                                   */
/* 手機掃了 QR 卻一直轉圈、連憑證警告都沒出現，幾乎都是防火牆擋掉了       */
/* （例如 Node.js 只被允許在「公用網路」，家裡 Wi-Fi 卻是「私人網路」）。   */
/* 檢查 firewall.bat 建立的規則，並記錄是否已有手機從區網連進來過。        */
/* ------------------------------------------------------------------ */

const FW_RULE = 'GYRO PARTY';
const FW_RULE_OLD = 'SLICE PARTY'; // 舊版名稱，已經開過的就不用再開一次
const fw = { rule: null, category: null, lanSeen: false, at: 0, busy: null };

function sh(cmd) {
  return new Promise((resolve) =>
    exec(cmd, { windowsHide: true, timeout: 15000 }, (err, out) =>
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: String(out || '') })));
}

function checkFirewall(force) {
  if (process.platform !== 'win32') return Promise.resolve();
  if (fw.busy) return fw.busy;
  if (!force && Date.now() - fw.at < 4000) return Promise.resolve();
  fw.busy = (async () => {
    const lan = getLanIPs()[0];
    const [rule, ruleOld, prof] = await Promise.all([
      sh(`netsh advfirewall firewall show rule name="${FW_RULE}" dir=in`),
      sh(`netsh advfirewall firewall show rule name="${FW_RULE_OLD}" dir=in`),
      sh('powershell -NoProfile -NonInteractive -Command "[Console]::OutputEncoding=[Text.Encoding]::UTF8; ' +
        'Get-NetConnectionProfile | ForEach-Object { $_.InterfaceAlias + [char]9 + $_.NetworkCategory }"'),
    ]);
    fw.rule = rule.code === 0 || ruleOld.code === 0;
    fw.category = null;
    if (lan) {
      for (const line of prof.out.split(/\r?\n/)) {
        const [alias, cat] = line.split('\t');
        if (alias === lan.name && cat) fw.category = cat.trim();
      }
    }
    fw.at = Date.now();
  })().catch(() => {}).finally(() => { fw.busy = null; });
  return fw.busy;
}

// 有非本機的裝置連進來 → 表示區網連得到，就不必再提示防火牆
function markLan(req) {
  if (fw.lanSeen) return;
  const ra = String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
  if (!ra || ra === '::1' || ra.startsWith('127.')) return;
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const a of addrs || []) if (a.address === ra) return; // 電腦自己用區網 IP 開的
  }
  fw.lanSeen = true;
}

function fwInfo() {
  if (process.platform !== 'win32') return null;
  return { rule: fw.rule, category: fw.category, lanSeen: fw.lanSeen };
}

/* ------------------------------------------------------------------ */
/* 自簽憑證（存在 .cert/，之後重複使用，手機只要接受一次）               */
/* ------------------------------------------------------------------ */

async function getCert(ips) {
  const keyFile = path.join(CERT_DIR, 'key.pem');
  const certFile = path.join(CERT_DIR, 'cert.pem');
  try {
    const key = fs.readFileSync(keyFile, 'utf8');
    const cert = fs.readFileSync(certFile, 'utf8');
    const x = new (require('crypto').X509Certificate)(cert);
    if (new Date(x.validTo) > new Date(Date.now() + 7 * 864e5)) return { key, cert };
  } catch { /* 沒有或過期 → 重新產生 */ }

  const selfsigned = require('selfsigned');
  const notBefore = new Date(Date.now() - 864e5);
  const notAfter = new Date(notBefore);
  notAfter.setFullYear(notAfter.getFullYear() + 2);
  const altNames = [
    { type: 2, value: 'localhost' },
    { type: 7, ip: '127.0.0.1' },
    ...ips.map((i) => ({ type: 7, ip: i.address })),
  ];
  const pems = await selfsigned.generate([{ name: 'commonName', value: 'gyro-party.local' }], {
    keySize: 2048,
    algorithm: 'sha256',
    notBeforeDate: notBefore,
    notAfterDate: notAfter,
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      { name: 'subjectAltName', altNames },
    ],
  });
  fs.mkdirSync(CERT_DIR, { recursive: true });
  fs.writeFileSync(keyFile, pems.private);
  fs.writeFileSync(certFile, pems.cert);
  return { key: pems.private, cert: pems.cert };
}

/* ------------------------------------------------------------------ */
/* 房間 / 中繼                                                          */
/* ------------------------------------------------------------------ */

/** code -> { code, host: WebSocket|null, ctrls: Map<cid, Conn>, timer } */
const rooms = new Map();

function newCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0];
    if (!rooms.has(c)) return c;
  }
}

function wsSend(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
}

function onHost(ws, url) {
  let code = (url.searchParams.get('room') || '').toUpperCase();
  const existing = rooms.get(code);
  if (!/^[A-Z0-9]{4,8}$/.test(code) || (existing && existing.host && existing.host.readyState === 1)) code = newCode();

  let room = rooms.get(code);
  if (!room) {
    room = { code, host: null, ctrls: new Map(), timer: null };
    rooms.set(code, room);
  }
  clearTimeout(room.timer);
  room.host = ws;
  wsSend(ws, { e: 'room', code });
  // 主畫面重新整理後：通知仍在線的手機重新報到
  for (const [cid, c] of room.ctrls) {
    wsSend(ws, { e: 'c', id: cid });
    c.sendRaw('{"t":"hostback"}');
  }

  ws.on('message', (buf) => {
    let m;
    try { m = JSON.parse(buf); } catch { return; }
    if (m.kick) {
      const c = room.ctrls.get(m.kick);
      if (c) c.close();
      return;
    }
    if (m.d === undefined) return;
    const data = JSON.stringify(m.d);
    if (m.to === '*') for (const c of room.ctrls.values()) c.sendRaw(data);
    else {
      const c = room.ctrls.get(m.to);
      if (c) c.sendRaw(data);
    }
  });

  ws.on('close', () => {
    if (room.host !== ws) return;
    room.host = null;
    for (const c of room.ctrls.values()) c.sendRaw('{"t":"hostgone"}');
    room.timer = setTimeout(() => {
      if (room.host) return;
      for (const c of room.ctrls.values()) c.close();
      rooms.delete(room.code);
    }, HOST_GRACE_MS);
  });
}

/**
 * Conn = { kind, sendRaw(str), close(), onMessage?(obj) }
 * 回傳 false 代表拒絕連線
 */
function attachCtrl(code, cid, conn) {
  const room = rooms.get(code);
  if (!room) {
    conn.sendRaw('{"t":"err","code":"noroom"}');
    setTimeout(() => conn.close(), 50);
    return null;
  }
  if (!room.ctrls.has(cid) && room.ctrls.size >= MAX_CTRLS_PER_ROOM) {
    conn.sendRaw('{"t":"full"}');
    setTimeout(() => conn.close(), 50);
    return null;
  }
  const old = room.ctrls.get(cid);
  room.ctrls.set(cid, conn);
  if (old && old !== conn) old.close();
  if (room.host) wsSend(room.host, { e: 'c', id: cid });
  else conn.sendRaw('{"t":"hostgone"}');

  conn.onMessage = (obj) => {
    if (room.host && room.ctrls.get(cid) === conn) wsSend(room.host, { e: 'm', id: cid, d: obj });
  };
  conn.onClose = () => {
    if (room.ctrls.get(cid) !== conn) return;
    room.ctrls.delete(cid);
    if (room.host) wsSend(room.host, { e: 'd', id: cid });
  };
  return room;
}

function onCtrlWs(ws, url) {
  const code = (url.searchParams.get('room') || '').toUpperCase();
  const cid = String(url.searchParams.get('cid') || '').slice(0, 40);
  if (!cid) return ws.close();
  const conn = {
    kind: 'ws',
    sendRaw: (s) => wsSend(ws, s),
    close: () => { try { ws.close(); } catch { /* */ } },
  };
  const room = attachCtrl(code, cid, conn);
  if (!room) return;
  ws.on('message', (buf) => {
    let m;
    try { m = JSON.parse(buf); } catch { return; }
    conn.onMessage(m);
  });
  ws.on('close', () => conn.onClose());
}

/* ---------------- HTTP 備援：SSE（下行）+ POST（上行） ---------------- */

function onSse(req, res, url) {
  const code = (url.searchParams.get('room') || '').toUpperCase();
  const cid = String(url.searchParams.get('cid') || '').slice(0, 40);
  if (!cid) { res.writeHead(400); return res.end(); }
  req.socket.setNoDelay(true);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 1500\n\n');
  let closed = false;
  const ping = setInterval(() => res.write(': ping\n\n'), 15000);
  const conn = {
    kind: 'sse',
    sendRaw: (s) => { if (!closed) res.write('data: ' + s + '\n\n'); },
    close: () => { if (!closed) { closed = true; clearInterval(ping); res.end(); } },
  };
  const room = attachCtrl(code, cid, conn);
  if (!room) return;
  req.on('close', () => {
    closed = true;
    clearInterval(ping);
    conn.onClose();
  });
}

function onPost(req, res, url) {
  const code = (url.searchParams.get('room') || '').toUpperCase();
  const cid = String(url.searchParams.get('cid') || '');
  let body = '';
  req.on('data', (c) => {
    body += c;
    if (body.length > 64 * 1024) req.destroy();
  });
  req.on('end', () => {
    const room = rooms.get(code);
    const conn = room && room.ctrls.get(cid);
    if (!conn || conn.kind !== 'sse') {
      res.writeHead(410, { 'Content-Type': 'text/plain' });
      return res.end('gone');
    }
    try {
      const m = JSON.parse(body);
      const list = Array.isArray(m) ? m : [m];
      for (const x of list) conn.onMessage(x);
    } catch { /* ignore */ }
    res.writeHead(204, { 'Cache-Control': 'no-store' });
    res.end();
  });
}

/* ------------------------------------------------------------------ */
/* HTTP handler                                                         */
/* ------------------------------------------------------------------ */

function makeHandler() {
  return (req, res) => {
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
    const p = url.pathname;
    markLan(req);

    if (p === '/api/info') {
      if (!fw.lanSeen) checkFirewall(); // 背景更新，下次輪詢就會拿到新狀態
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({
        mode: 'local',
        ips: getLanIPs().map(({ name, address }) => ({ name, address })),
        httpPort: HTTP_PORT,
        httpsPort: HTTPS_PORT,
        fw: fwInfo(),
      }));
    }
    if (p === '/rt/sse' && req.method === 'GET') return onSse(req, res, url);
    if (p === '/rt/send' && req.method === 'POST') return onPost(req, res, url);

    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }

    let rel;
    try { rel = decodeURIComponent(p); } catch { res.writeHead(400); return res.end(); }
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(PUBLIC_DIR, rel));
    if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end(); }

    fs.stat(file, (err, st) => {
      let target = file;
      if (!err && st.isDirectory()) target = path.join(file, 'index.html');
      else if (err && !path.extname(file)) target = file + '.html';
      fs.readFile(target, (err2, buf) => {
        if (err2) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('404 Not Found');
        }
        res.writeHead(200, {
          'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'no-cache',
        });
        res.end(req.method === 'HEAD' ? undefined : buf);
      });
    });
  };
}

function attachWs(server) {
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 64 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { return socket.destroy(); }
    if (url.pathname !== '/ws') return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => {
      // noServer 模式下 ws 不會自動觸發 'connection'，心跳要在這裡掛上
      ws._dead = false;
      ws.on('pong', () => { ws._dead = false; });
      if (ws._socket) ws._socket.setNoDelay(true);
      const role = url.searchParams.get('role');
      if (role === 'host') onHost(ws, url);
      else if (role === 'ctrl') onCtrlWs(ws, url);
      else ws.close();
    });
  });
  // 心跳：清掉殭屍連線
  setInterval(() => {
    for (const ws of wss.clients) {
      if (ws._dead) { ws.terminate(); continue; }
      ws._dead = true;
      ws.ping();
    }
  }, 10000).unref();
  return wss;
}

function listen(server, port, label) {
  return new Promise((resolve, reject) => {
    server.once('error', (e) => {
      if (e.code === 'EADDRINUSE') {
        console.error(`\n✖ ${label} 連接埠 ${port} 已被占用。請關閉其他程式，或改用：  PORT=xxxx HTTPS_PORT=yyyy npm start\n`);
      }
      reject(e);
    });
    server.listen(port, '0.0.0.0', resolve);
  });
}

async function main() {
  const ips = getLanIPs();
  const fwCheck = checkFirewall(true);
  const { key, cert } = await getCert(ips);
  const handler = makeHandler();

  const httpServer = http.createServer(handler);
  const httpsServer = https.createServer({ key, cert }, handler);
  for (const s of [httpServer, httpsServer]) attachWs(s);

  await listen(httpServer, HTTP_PORT, 'HTTP');
  await listen(httpsServer, HTTPS_PORT, 'HTTPS');

  const lan = ips[0] ? ips[0].address : '（找不到區網 IP）';
  const line = '─'.repeat(58);
  console.log(`\n${line}`);
  console.log('  🎮  GYRO PARTY 體感派對 — 本機伺服器已啟動');
  console.log(line);
  console.log(`  電腦主畫面：   http://localhost:${HTTP_PORT}`);
  console.log(`  手機（掃 QR）：https://${lan}:${HTTPS_PORT}/controller.html`);
  if (ips.length > 1) console.log(`  其他網卡：     ${ips.slice(1).map((i) => `${i.address} (${i.name})`).join(', ')}`);
  console.log('');
  console.log('  ‧ 手機與電腦需在同一個 Wi-Fi / 區網');
  console.log('  ‧ 手機第一次開啟會出現「憑證不安全」警告 → 進階 → 繼續前往');
  console.log('    （陀螺儀只能在 HTTPS 使用，所以用了自簽憑證）');
  console.log('  ‧ 按 Ctrl+C 結束');
  await fwCheck;
  if (process.platform === 'win32' && (!fw.rule || fw.category === 'Public')) {
    console.log('');
    console.log('  ⚠ 手機掃 QR 後一直轉圈、連憑證警告都沒出現？那是 Windows 防火牆擋住了');
    if (!fw.rule) console.log('    → 雙擊資料夾裡的 firewall.bat，按「是」即可（遊戲不用重開）');
    if (fw.category === 'Public') {
      console.log('    → 這個 Wi-Fi 被設成「公用網路」，請到 設定 → 網路和網際網路 → Wi-Fi');
      console.log('      → 這個網路的內容，改成「私人網路」');
    }
  }
  console.log(`${line}\n`);

  if (!process.env.NO_OPEN && !process.argv.includes('--no-open')) {
    const u = `http://localhost:${HTTP_PORT}`;
    const cmd = process.platform === 'win32' ? `start "" "${u}"` : process.platform === 'darwin' ? `open "${u}"` : `xdg-open "${u}"`;
    exec(cmd, () => {});
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
