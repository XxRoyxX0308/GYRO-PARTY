/*
 * 賽道資料與編譯（純數學，不依賴 three.js；node 也能直接載入測試）
 *
 * 每條賽道先產生一串「密集中心線點」{x, y, z, w, gap, kick}，
 * 再以固定間距 DS 重新取樣成陣列，提供：
 *   locate(x, z, y, hint) 找出最近的賽道位置（以上一次的索引為起點，立體交叉也不會跳錯層）
 *   surface(loc)          該點路面高度與法向量（含彎道傾斜）
 */

export const DS = 1.25; // 取樣間距（公尺）

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth01 = (k) => k * k * (3 - 2 * k);
const wrapPi = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};

/* ------------------------------------------------------------------ */
/* 賽道定義                                                             */
/* ------------------------------------------------------------------ */

// 8 字形 + 立體交叉 + 一個小跳台
function denseHills() {
  const N = 3000;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const t = (i / N) * TAU;
    const x = 175 * Math.sin(t) - 24 * Math.sin(3 * t);
    const z = 66 * Math.sin(2 * t) + 10 * Math.sin(t);
    const bump = (c, wd, h) => h * Math.exp(-(((wrapPi(t - c)) / wd) ** 2));
    const y =
      8 + 8 * Math.cos(t) + // t=0 時在橋上（16m），t=π 從橋下穿過（0m）
      4 * Math.sin(2 * t) ** 2 * Math.sin(t + 0.6) +
      bump(1.75, 0.1, 3) + // 右邊彎前的小山丘（高速會飛起來）
      bump(4.3, 0.18, 3.5);
    pts.push({ x, y, z });
  }
  return pts;
}

// 沙漠：起伏很大的大環道，有連續小坡（whoops）
function denseCanyon() {
  const N = 3600;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const t = (i / N) * TAU;
    const r = 205 + 48 * Math.cos(2 * t + 0.4) + 30 * Math.sin(3 * t + 0.5);
    const x = r * Math.cos(t);
    const z = r * Math.sin(t) * 0.78;
    let y = 12 + 13 * Math.sin(t - 0.3) + 5 * Math.cos(2 * t + 1.2);
    // 一段連續小坡
    const wh = wrapPi(t - 3.6);
    if (Math.abs(wh) < 0.32) y += 1.2 * Math.sin(wh * 30) * Math.cos((wh / 0.32) * Math.PI * 0.5) ** 2;
    pts.push({ x, y, z });
  }
  return pts;
}

/*
 * 跑酷：用「烏龜繪圖」一段一段接起來
 *   ['S', 長度, 升高, opts]     直線（升高用 smoothstep 過渡）
 *   ['T', 角度, 半徑, 升高]      轉彎（正 = 左轉）
 *   ['R', 長度, 升高]           跳台（越到尾端越陡，最後接缺口）
 *   ['G', 長度, 升高]           缺口（沒有路，一定要跳）
 *   ['W', 長度, 高度, 個數]      連續小坡
 *   ['CP']                    存檔點
 * opts: { w } 路寬
 */
const SKY_COURSE = [
  ['S', 46, 0],
  ['S', 34, 3.5],
  ['S', 30, -2],
  ['S', 18, 0],
  ['G', 9, 0],
  ['S', 24, 0],
  ['T', -90, 34, 2],
  ['S', 16, 0],
  ['CP'],
  ['S', 18, 0],
  ['R', 10, 0.9],
  ['G', 15, -3],
  ['S', 24, 0],
  ['S', 32, 5],
  ['S', 10, 0],
  ['G', 10, 1.4],
  ['S', 22, 0],
  ['T', 115, 30, -2],
  ['CP'],
  ['S', 16, 0, { w: 9 }],
  ['T', -55, 26, 3, { w: 9 }],
  ['T', 55, 26, -3, { w: 9 }],
  ['S', 18, 0],
  ['R', 10, 1],
  ['G', 19, 0],
  ['S', 28, 0],
  ['CP'],
  ['T', -250, 34, 17],
  ['S', 22, 0],
  ['G', 15, -7],
  ['S', 16, 0],
  ['W', 64, 2.0, 3],
  ['S', 10, 0],
  ['CP'],
  ['S', 14, 0],
  ['G', 8, 0],
  ['S', 13, 0],
  ['G', 9, 0],
  ['S', 13, 0],
  ['G', 10, 1],
  ['S', 26, 0],
  ['T', 95, 30, -4],
  ['S', 14, 0],
  ['R', 12, 1.2],
  ['G', 22, -3],
  ['S', 58, 0],
];

function turtle(course, start) {
  let x = start.x, y = start.y, z = start.z, h = start.h;
  const W0 = start.w;
  const pts = [];
  const cpS = [];
  let s = 0;
  const push = (gap, w, kick) => pts.push({ x, y, z, w, gap, kick });
  for (const seg of course) {
    const [type] = seg;
    if (type === 'CP') {
      cpS.push(s);
      continue;
    }
    const opts = (typeof seg[seg.length - 1] === 'object' ? seg[seg.length - 1] : null) || {};
    const w = opts.w || W0;
    if (type === 'S' || type === 'G' || type === 'R' || type === 'W') {
      const len = seg[1];
      const rise = type === 'W' ? 0 : seg[2];
      const n = Math.max(1, Math.round(len));
      const y0 = y;
      const fx = Math.sin(h), fz = Math.cos(h);
      for (let k = 0; k < n; k++) {
        const u = k / n;
        let yy;
        if (type === 'S') yy = y0 + rise * smooth01(u);
        else if (type === 'R') yy = y0 + rise * u * u;
        else if (type === 'W') yy = y0 + seg[2] * Math.sin(u * Math.PI * seg[3]) ** 2;
        else yy = y0 + rise * u;
        y = yy;
        push(type === 'G', w, type === 'R');
        x += fx * (len / n);
        z += fz * (len / n);
        s += len / n;
      }
      y = y0 + rise;
    } else if (type === 'T') {
      const ang = (seg[1] * Math.PI) / 180;
      const r = seg[2];
      const rise = seg[3] || 0;
      const len = Math.abs(ang) * r;
      const n = Math.max(2, Math.round(len));
      const y0 = y;
      const sgn = Math.sign(ang);
      // 圓心在左邊（左轉）或右邊（右轉）
      const lx = Math.cos(h), lz = -Math.sin(h);
      const cx = x + lx * r * sgn, cz = z + lz * r * sgn;
      const h0 = h;
      for (let k = 0; k < n; k++) {
        const u = k / n;
        const hh = h0 + ang * u;
        const llx = Math.cos(hh), llz = -Math.sin(hh);
        x = cx - llx * r * sgn;
        z = cz - llz * r * sgn;
        y = y0 + rise * smooth01(u);
        h = hh;
        push(false, w, false);
        s += len / n;
      }
      h = h0 + ang;
      const llx = Math.cos(h), llz = -Math.sin(h);
      x = cx - llx * r * sgn;
      z = cz - llz * r * sgn;
      y = y0 + rise;
    }
  }
  push(false, W0, false);
  return { pts, cpS, length: s };
}

export const TRACKS = [
  {
    id: 'hills',
    name: '綠野 8 字環道',
    mode: 'race',
    theme: 'grass',
    loop: true,
    width: 17,
    desc: '8 字形賽道，一段從橋上飛過、一段從橋下鑽過',
    dense: denseHills,
    boxes: [0.16, 0.42, 0.66, 0.9],
    bankK: 7,
  },
  {
    id: 'canyon',
    name: '沙漠大峽谷',
    mode: 'race',
    theme: 'desert',
    loop: true,
    width: 17,
    desc: '大起大落的長賽道，還有一段連續小坡',
    dense: denseCanyon,
    boxes: [0.1, 0.32, 0.55, 0.78],
    bankK: 8,
  },
  {
    id: 'sky',
    name: '天空跑酷',
    mode: 'parkour',
    theme: 'sky',
    loop: false,
    width: 12,
    desc: '漂浮在雲上的跑道，到處都是要跳過去的缺口',
    course: SKY_COURSE,
    bankK: 4,
  },
];

/* ------------------------------------------------------------------ */
/* 編譯                                                                 */
/* ------------------------------------------------------------------ */

export function compileTrack(def) {
  let dense, cpDense = [];
  if (def.course) {
    const r = turtle(def.course, { x: 0, y: 30, z: 0, h: 0, w: def.width });
    dense = r.pts;
    cpDense = r.cpS;
  } else {
    dense = def.dense().map((p) => ({ ...p, w: p.w || def.width, gap: false, kick: false }));
  }
  const closed = !!def.loop;
  const m = dense.length;

  // 密集點的累積弧長
  const segCount = closed ? m : m - 1;
  const cum = new Float64Array(segCount + 1);
  for (let k = 0; k < segCount; k++) {
    const a = dense[k], b = dense[(k + 1) % m];
    cum[k + 1] = cum[k] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  const total = cum[segCount];
  const n = closed ? Math.round(total / DS) : Math.floor(total / DS) + 1;
  const ds = closed ? total / n : DS;

  const px = new Float32Array(n), py = new Float32Array(n), pz = new Float32Array(n);
  const w = new Float32Array(n);
  const gap = new Uint8Array(n);
  const kick = new Uint8Array(n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const s = Math.min(i * ds, total - 1e-6);
    while (k < segCount - 1 && cum[k + 1] < s) k++;
    const a = dense[k], b = dense[(k + 1) % m];
    const f = (s - cum[k]) / Math.max(1e-9, cum[k + 1] - cum[k]);
    px[i] = a.x + (b.x - a.x) * f;
    py[i] = a.y + (b.y - a.y) * f;
    pz[i] = a.z + (b.z - a.z) * f;
    w[i] = a.w + (b.w - a.w) * f;
    gap[i] = a.gap ? 1 : 0;
    kick[i] = a.kick ? 1 : 0;
  }
  // 缺口的頭尾要確實是「有路」的點（避免路面少一格）
  const T = {
    def, closed, n, ds, L: closed ? n * ds : (n - 1) * ds,
    px, py, pz, w, gap, kick,
    tx: new Float32Array(n), tz: new Float32Array(n),
    lx: new Float32Array(n), lz: new Float32Array(n),
    sl: new Float32Array(n), kap: new Float32Array(n), bank: new Float32Array(n),
    hl: new Float32Array(n), // i → i+1 的水平長度
  };
  const idx = (i) => (closed ? ((i % n) + n) % n : clamp(i, 0, n - 1));
  T.idx = idx;

  for (let i = 0; i < n; i++) {
    const a = idx(i - 1), b = idx(i + 1);
    let dx = px[b] - px[a], dz = pz[b] - pz[a];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    T.tx[i] = dx;
    T.tz[i] = dz;
    T.lx[i] = dz;
    T.lz[i] = -dx;
    const j = idx(i + 1);
    T.hl[i] = Math.hypot(px[j] - px[i], pz[j] - pz[i]) || ds;
  }
  // 坡度：缺口邊緣用單邊差分（跳台尾端才會夠陡）
  for (let i = 0; i < n; i++) {
    let a = idx(i - 1), b = idx(i + 1);
    if (!closed && i === 0) a = 0;
    if (!closed && i === n - 1) b = n - 1;
    if (gap[b] && !gap[i]) b = i;
    if (gap[a] && !gap[i]) a = i;
    if (a === b) {
      T.sl[i] = 0;
      continue;
    }
    const hd = Math.hypot(px[b] - px[a], pz[b] - pz[a]) || 1;
    T.sl[i] = (py[b] - py[a]) / hd;
  }
  // 曲率（正 = 左彎）
  const K = 4;
  for (let i = 0; i < n; i++) {
    const a = idx(i - K), b = idx(i + K);
    const ha = Math.atan2(T.tx[a], T.tz[a]);
    const hb = Math.atan2(T.tx[b], T.tz[b]);
    const span = Math.max(ds, (closed ? 2 * K : b - a) * ds);
    T.kap[i] = wrapPi(hb - ha) / span;
  }
  // 彎道傾斜（平滑過）
  const rawBank = new Float32Array(n);
  for (let i = 0; i < n; i++) rawBank[i] = clamp(T.kap[i] * (def.bankK || 6), -0.2, 0.2);
  const BW = 10;
  for (let i = 0; i < n; i++) {
    let sum = 0, c = 0;
    for (let j = -BW; j <= BW; j++) {
      const q = closed ? idx(i + j) : i + j;
      if (q < 0 || q >= n) continue;
      sum += rawBank[q];
      c++;
    }
    T.bank[i] = sum / c;
  }

  // 起點、存檔點、終點、道具箱
  if (closed) {
    T.startS = 0;
    T.cps = [];
    T.finishS = null;
    T.boxes = (def.boxes || []).map((f) => f * T.L);
  } else {
    T.startS = 14;
    T.cps = cpDense.map((s) => s);
    T.finishS = T.L - 26;
    T.boxes = [];
  }

  T.locate = (x, z, y, hint) => locate(T, x, z, y, hint);
  T.surface = (loc) => surface(T, loc);
  T.indexAt = (s) => idx(Math.round(s / ds));
  T.wrapS = (s) => (closed ? ((s % T.L) + T.L) % T.L : clamp(s, 0, T.L));
  T.isGapAt = (s) => {
    const i = Math.floor(T.wrapS(s) / ds);
    return !!(gap[idx(i)] || gap[idx(i + 1)]);
  };
  return T;
}

/* 找最近的賽道位置：只在 hint 附近搜尋，立體交叉時不會跳到另一層 */
const LOC = { i: 0, j: 1, f: 0, s: 0, lat: 0, hole: false };
function locate(T, x, z, y, hint, out = LOC) {
  const { n, px, py, pz, closed } = T;
  const WIN = 26;
  let best = hint | 0, bd = Infinity;
  for (let k = -WIN; k <= WIN; k++) {
    let i = (hint | 0) + k;
    if (closed) i = ((i % n) + n) % n;
    else if (i < 0 || i >= n) continue;
    const dx = px[i] - x, dz = pz[i] - z, dy = py[i] - y;
    const d = dx * dx + dz * dz + dy * dy * 0.3;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  // 投影到相鄰線段
  let a = best, b = T.idx(best + 1);
  if (!closed && best === n - 1) {
    a = n - 2;
    b = n - 1;
  }
  let f = proj(T, a, b, x, z);
  if (f < 0 && (closed || a > 0)) {
    const a2 = T.idx(a - 1);
    const f2 = proj(T, a2, a, x, z);
    if (f2 <= 1) {
      b = a;
      a = a2;
      f = f2;
    }
  }
  const fc = clamp(f, 0, 1);
  const cx = px[a] + (px[b] - px[a]) * fc;
  const cz = pz[a] + (pz[b] - pz[a]) * fc;
  const lx = T.lx[a] + (T.lx[b] - T.lx[a]) * fc;
  const lz = T.lz[a] + (T.lz[b] - T.lz[a]) * fc;
  const ll = Math.hypot(lx, lz) || 1;
  out.i = a;
  out.j = b;
  out.f = fc;
  out.lat = ((x - cx) * lx + (z - cz) * lz) / ll;
  let s = a * T.ds + f * T.ds;
  if (closed) s = ((s % T.L) + T.L) % T.L;
  out.s = s;
  out.out = !closed && ((a === 0 && f < 0) || (b === n - 1 && f > 1));
  out.hole = !!(T.gap[a] || T.gap[b]);
  out.halfW = (T.w[a] + (T.w[b] - T.w[a]) * fc) * 0.5;
  return out;
}

function proj(T, a, b, x, z) {
  const ax = T.px[a], az = T.pz[a];
  const dx = T.px[b] - ax, dz = T.pz[b] - az;
  const l2 = dx * dx + dz * dz || 1;
  return ((x - ax) * dx + (z - az) * dz) / l2;
}

/* 路面高度與法向量（Hermite 內插，坡度變化連續，過坡頂才不會亂飛） */
const SURF = { h: 0, nx: 0, ny: 1, nz: 0, slope: 0 };
function surface(T, loc, out = SURF) {
  const { a, b } = { a: loc.i, b: loc.j };
  const f = loc.f;
  const hl = T.hl[a];
  const y0 = T.py[a], y1 = T.py[b];
  const m0 = T.sl[a] * hl, m1 = T.sl[b] * hl;
  const f2 = f * f, f3 = f2 * f;
  const hc = (2 * f3 - 3 * f2 + 1) * y0 + (f3 - 2 * f2 + f) * m0 + (-2 * f3 + 3 * f2) * y1 + (f3 - f2) * m1;
  const d = ((6 * f2 - 6 * f) * y0 + (3 * f2 - 4 * f + 1) * m0 + (-6 * f2 + 6 * f) * y1 + (3 * f2 - 2 * f) * m1) / hl;
  const bank = T.bank[a] + (T.bank[b] - T.bank[a]) * f;
  const tb = Math.tan(bank);
  out.h = hc - loc.lat * tb;
  out.slope = d;
  // 法向量 = 切線 × 傾斜後的左向量
  const tx = T.tx[a] + (T.tx[b] - T.tx[a]) * f;
  const tz = T.tz[a] + (T.tz[b] - T.tz[a]) * f;
  const cb = Math.cos(bank), sb = Math.sin(bank);
  const Tx = tx, Ty = d, Tz = tz;
  const Lx = tz * cb, Ly = -sb, Lz = -tx * cb;
  let nx = Ty * Lz - Tz * Ly;
  let ny = Tz * Lx - Tx * Lz;
  let nz = Tx * Ly - Ty * Lx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  out.nx = nx / nl;
  out.ny = ny / nl;
  out.nz = nz / nl;
  return out;
}

/* ------------------------------------------------------------------ */
/* 等待區（上帝視角的有限場地）                                          */
/* ------------------------------------------------------------------ */
export const ARENA = {
  hx: 46,
  hz: 30,
  mounds: [
    { x: -22, z: -8, r: 9, h: 2.6 },
    { x: 20, z: 10, r: 11, h: 3.2 },
    { x: 4, z: -16, r: 6, h: 1.4 },
  ],
  // 跳台：從 (x,z) 沿 dir 方向長 len，寬 w，越往前越高
  ramps: [
    { x: -6, z: 12, dir: Math.PI / 2, len: 12, w: 7, h: 2.2 },
    { x: 30, z: -14, dir: -Math.PI * 0.8, len: 10, w: 6, h: 1.8 },
  ],
  height(x, z) {
    let h = 0;
    for (const m of this.mounds) {
      const d2 = (x - m.x) ** 2 + (z - m.z) ** 2;
      h += m.h * Math.exp(-d2 / (m.r * m.r));
    }
    for (const r of this.ramps) {
      const fx = Math.sin(r.dir), fz = Math.cos(r.dir);
      const u = (x - r.x) * fx + (z - r.z) * fz;
      const v = (x - r.x) * fz - (z - r.z) * fx;
      if (u >= 0 && u <= r.len && Math.abs(v) <= r.w / 2) h = Math.max(h, r.h * (u / r.len) ** 1.6);
    }
    return h;
  },
};

/* ------------------------------------------------------------------ */
/* 給物理用的世界介面                                                     */
/* ------------------------------------------------------------------ */
export function trackWorld(T) {
  const sf = { h: 0, nx: 0, ny: 1, nz: 0, hole: false };
  return {
    kind: 'track',
    T,
    probe(c, x, y, z) {
      const loc = T.locate(x, z, y, c.ti);
      c.ti = loc.i;
      if (loc.hole) {
        sf.hole = true;
        return sf;
      }
      const s = T.surface(loc);
      sf.h = s.h;
      sf.nx = s.nx;
      sf.ny = s.ny;
      sf.nz = s.nz;
      sf.hole = false;
      return sf;
    },
    // 側牆（缺口上方也有看不見的牆，不會從旁邊掉下去）＋開放賽道的頭尾
    walls(c) {
      const loc = T.locate(c.x, c.z, c.y, c.ti);
      c.ti = loc.i;
      c.s = loc.s;
      c.lat = loc.lat;
      c.halfW = loc.halfW;
      let hit = 0;
      const lim = loc.halfW - c.st.radius * 0.7;
      if (Math.abs(loc.lat) > lim) {
        const sg = Math.sign(loc.lat);
        const over = Math.abs(loc.lat) - lim;
        const lx = T.lx[loc.i], lz = T.lz[loc.i];
        c.x -= lx * over * sg;
        c.z -= lz * over * sg;
        const vOut = (c.vx * lx + c.vz * lz) * sg;
        if (vOut > 0) {
          c.vx -= lx * sg * vOut * 1.3;
          c.vz -= lz * sg * vOut * 1.3;
          const k = 1 - Math.min(0.12, vOut * 0.008);
          c.vx *= k;
          c.vz *= k;
          hit = vOut;
        }
        c.lat = sg * lim;
      }
      if (!T.closed) {
        const tx = T.tx[loc.i], tz = T.tz[loc.i];
        const vt = c.vx * tx + c.vz * tz;
        if (loc.s < 1.5 && vt < 0) {
          c.vx -= tx * vt * 1.3;
          c.vz -= tz * vt * 1.3;
          hit = Math.max(hit, -vt);
        } else if (loc.s > T.L - 2 && vt > 0) {
          c.vx -= tx * vt * 1.3;
          c.vz -= tz * vt * 1.3;
          hit = Math.max(hit, vt);
        }
      }
      return hit;
    },
  };
}

export function arenaWorld(A = ARENA) {
  const sf = { h: 0, nx: 0, ny: 1, nz: 0, hole: false };
  return {
    kind: 'arena',
    A,
    probe(c, x, y, z) {
      const e = 0.6;
      const h = A.height(x, z);
      const hx = A.height(x + e, z) - A.height(x - e, z);
      const hz = A.height(x, z + e) - A.height(x, z - e);
      let nx = -hx / (2 * e), nz = -hz / (2 * e);
      // 跳台尾端是垂直面，法向量不要被那一格帶歪
      if (Math.abs(nx) > 1.2 || Math.abs(nz) > 1.2) {
        nx = 0;
        nz = 0;
      }
      const l = Math.hypot(nx, 1, nz);
      sf.h = h;
      sf.nx = nx / l;
      sf.ny = 1 / l;
      sf.nz = nz / l;
      sf.hole = false;
      return sf;
    },
    walls(c) {
      let hit = 0;
      const r = c.st.radius;
      const lx = A.hx - r, lz = A.hz - r;
      if (c.x > lx || c.x < -lx) {
        const sg = Math.sign(c.x);
        c.x = sg * lx;
        if (c.vx * sg > 0) {
          hit = Math.abs(c.vx);
          c.vx = -c.vx * 0.45;
        }
      }
      if (c.z > lz || c.z < -lz) {
        const sg = Math.sign(c.z);
        c.z = sg * lz;
        if (c.vz * sg > 0) {
          hit = Math.max(hit, Math.abs(c.vz));
          c.vz = -c.vz * 0.45;
        }
      }
      return hit;
    },
  };
}
